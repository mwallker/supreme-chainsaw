// Mouse, touch and keyboard: what the player does with the world, turned into actions. It walks, attacks and interacts, aims, opens the
// menu of a tile, moves the camera, and tells the renderer what to show under the pointer (`hover` and `overlay`).
import { ITEMS, itemName } from '../../data/items.js';
import { OBJECTS, objName } from '../../data/objects.js';
import { blocks } from '../../data/blocking.js';
import { TILES } from '../../data/tiles.js';
import { surfaceAt, surfaceName } from '../../gameplay/rules.js';
import { SKILLS, skillError, skillRange } from '../../gameplay/skills.js';
import { weaponOf, moveRange, throwRange, objectReach, objectThrowRange, objectThrowAp } from '../../gameplay/entities.js';
import { los, walkable, isCreature } from '../../gameplay/map.js';
import { searchArea, walkRoute } from '../../gameplay/walking.js';
import { stackAt } from '../../gameplay/crafting.js';
import { applyRulesFor, defaultOptions } from '../../gameplay/interact.js';
import { isHead } from '../../gameplay/stairs.js';
import { dist, areaRadius, workOn } from '../../util.js';
import { hx, hz, CELL, entPos, stepAway } from '../../gameplay/hex.js';
import { previewElement, elementOf, elementOfThrow } from '../../gameplay/preview.js';
import { hitChance, describeHit, lightAt, LIGHT_NAMES, LIGHT_ICONS, LIGHT_PENALTY } from '../../gameplay/light.js';
import { itemArt } from '../item-art.js';
import { el, pack } from '../rich.js';
import { ELEMENT } from '../../platform/enums.js';
import { OUT_OF_REACH } from '../cursors.js';
import { $, make } from '../dom.js';
import { Part } from './part.js';
import { TIP_DELAY } from './popups.js';
import { creatureLines } from './tips.js';

const SLICE = 3; // ms in one frame for the area one can walk to
const CALM = 200; // ms: longer than a creature takes from one cell to the next, so nobody is on the way any more
const LEAVING = 400; // ms after an order to walk: the simulation says with its next report that the character is on the way
const GATHER_RULES = ['chop', 'mine', 'skin', 'fill', 'light', 'unlock', 'harvest'];

// What the lines of a tooltip are made of, and what a menu shows of an item and of whom it is for.
const span = (classes, ...children) => el(ELEMENT.TEXT, { classes }, ...children);
const tinted = (kind, color, ...children) => el(kind, { style: { color } }, ...children);
const heading = (content) => el(ELEMENT.MINOR_HEADING, {}, content);
const sign = (s) => ({ art: itemArt(s.id) ?? undefined, glyph: ITEMS[s.id].i });
const whom = (target) => target && (target.kind === 'object' ? objName(target) : target.name);

export class Input extends Part {
  /**
   * @param {any} view
   * @param {import('./popups.js').Popups} popups
   * @param {any} renderer { cam, cv, hover, target, overlay, showLight, screenToTile(), targetAt(), pan(), prepareArea(), isWalking() }
   * @param {{ panels: import('./panels.js').Panels, bar: import('./combat-bar.js').CombatBar, talk: import('./talk.js').Talk, cursor?: (kind: string | null) => void }} parts the keys work the
   *   first two as well, and the world waits while the player speaks in the third; `cursor` is set() of cursors.js
   */
  constructor(view, popups, renderer, { panels, bar, talk, cursor = () => {} }) {
    super(view, popups);
    this.r = renderer;
    this.panels = panels;
    this.bar = bar;
    this.cursor = cursor;
    this.talk = talk;
    this.targeting = null;
    this.keys = new Set();
    this.bindInput();
  }

  // ================================================================ targeting
  startTargeting(t) {
    if (this.inCombat() && !this.myTurn()) return this.toast("It's not your turn.");
    if (this.walking()) return this.toast('Wait until you finish moving.');
    this.targeting = t;
    let hint = '';
    if (t.kind === 'attack') hint = 'Click an enemy (or barrel/crate) to attack';
    if (t.kind === 'skill') hint = SKILLS[t.id].n + (SKILLS[t.id].target === 'self' ? ': click anywhere or press it again to use it' : ': pick a target');
    if (t.kind === 'throwObject') hint = 'Choose a clear landing for the object';
    if (t.kind === 'throw') hint = `Throw ${itemName(stackAt(this.me(), t.ref))}: pick a tile`;
    if (t.kind === 'apply') hint = `Use ${itemName(stackAt(this.me(), t.ref))} on…`;
    this.setHint(hint + ' — right-click / Esc to cancel');
    this.popups.hideCtx();
    this.bar.renderActions();
  }
  cancelTargeting() {
    this.targeting = this.r.overlay = this.ovKey = this.rangeKey = null; // the next aim draws its circle anew, also over the same cell
    this.setHint('');
    this.bar.renderActions();
  }
  setHint(text) {
    let h = $('.targeting-hint');
    if (!text) { h?.remove(); return; }
    if (!h) { h = make('div', { className: 'targeting-hint' }); $('#game').appendChild(h); }
    h.textContent = text;
  }
  useSkill(id) {
    const s = SKILLS[id];
    const learned = this.me().skills.find((sk) => sk.id === id);
    if (learned?.cd > 0) return this.toast(`${s.n} is on cooldown (${learned.cd}).`);
    if (s.target === 'self' && (!s.aoe || this.targeting?.id === id)) { // nothing to show, or its circle is on the ground already
      this.send({ type: 'skill', id });
      if (this.targeting) this.cancelTargeting();
      return;
    }
    this.startTargeting({ kind: 'skill', id });
  }
  targetSpec() {
    const t = this.targeting, me = this.me();
    if (!t) return null;
    if (t.kind === 'attack') { const w = weaponOf(me); return { range: w.range, aoe: 0, los: w.range > 1 }; }
    if (t.kind === 'skill') { const s = SKILLS[t.id]; return { range: skillRange(me, t.id), aoe: s.aoe || 0, los: !!s.los, self: s.target === 'self' }; }
    if (t.kind === 'throwObject') { const object = this.S.entities[t.target]; return object ? { range: objectThrowRange(me), aoe: 0, los: true, origin: object } : null; }
    if (t.kind === 'throw') { const s = stackAt(me, t.ref); return { range: throwRange(me), aoe: ITEMS[s?.id]?.throw?.r || 0, los: false }; }
    if (t.kind === 'apply') return { range: 1, aoe: 0, los: false };
  }
  /** Shows how far the aim reaches, and what it would cover on `cell`, unless the pointer is not over the ground (null). */
  showAim(spec, cell) {
    const { targeting: t, v } = this, { x, y } = spec.origin || this.me();
    const key = `${cell},${x},${y},${t.kind},${t.id || t.ref || t.target}`;
    if (key === this.ovKey) return;
    this.ovKey = key;
    this.ovValid = '';
    if (spec.self) { this.r.overlay = { aoe: { x, y, r: areaRadius(spec.aoe) }, valid: true }; return; }
    const rk = `${x},${y},${spec.range},${spec.los}`;
    if (rk !== this.rangeKey) { this.rangeKey = rk; this.rangeOv = { x, y, r: spec.range, los: spec.los, light: true }; }
    this.r.overlay = { range: this.rangeOv };
    if (!cell) return;
    if (dist(x, y, ...cell) > spec.range) this.ovValid = 'Out of range';
    else if (spec.los && !los(v.map, v.index, x, y, ...cell)) this.ovValid = 'No line of sight';
    Object.assign(this.r.overlay, { aoe: { x: cell[0], y: cell[1], r: areaRadius(spec.aoe) }, valid: !this.ovValid });
  }
  confirmTarget(x, y, sx, sy) {
    const t = this.targeting, me = this.me(), v = this.v;
    if (t.kind === 'skill' && SKILLS[t.id].target === 'self') return this.useSkill(t.id);
    const at = (v.index.at.get(v.map.idx(x, y)) || []).filter((e) => e.id !== me.id || (t.kind === 'skill' && SKILLS[t.id].target === 'ally'));
    const creature = at.find((e) => isCreature(e) && !e.dead && e.kind !== 'npc');
    if (t.kind === 'attack') {
      const tgt = at.find((e) => (e.kind === 'enemy' && !e.dead) || (e.kind === 'object' && OBJECTS[e.type]?.destructible));
      if (!tgt) return this.toast('Pick an enemy or a breakable object.');
      this.send({ type: 'attack', target: tgt.id });
    } else if (t.kind === 'skill') {
      const s = SKILLS[t.id];
      const target = s.target === 'enemy' ? at.find((e) => e.kind === 'enemy' && !e.dead) : s.target === 'ally' ? at.find((e) => e.kind === 'player') : creature;
      const sk = me.skills.find((q) => q.id === t.id);
      const err = skillError(this.S, v.map, v.index, me, sk, { x, y, target }, (a, b, c, d) => los(v.map, v.index, a, b, c, d));
      if (err) return this.toast(err);
      this.send({ type: 'skill', id: t.id, x, y, target: target?.id });
    } else if (t.kind === 'throwObject') {
      this.send({ type: 'throwObject', target: t.target, x, y });
    } else if (t.kind === 'throw') {
      this.send({ type: 'throw', ref: t.ref, x, y });
    } else if (t.kind === 'apply') {
      const s = stackAt(me, t.ref);
      const opts = [];
      for (const tg of [...at.filter((e) => e.kind !== 'npc'), null]) for (const rule of applyRulesFor(this.S, v.map, me, s, tg, x, y)) opts.push({ rule, tg });
      if (!opts.length) { this.toast(`Using ${itemName(s)} there does nothing.`); return; }
      if (opts.length === 1) this.send({ type: 'apply', ref: t.ref, target: opts[0].tg?.id, x, y, rule: opts[0].rule.id });
      else this.popups.showCtx(sx, sy, `Use ${itemName(s)}`, opts.map(({ rule, tg }) => ({ ...sign(s), text: rule.label, note: whom(tg), fn: () => this.send({ type: 'apply', ref: t.ref, target: tg?.id, x, y, rule: rule.id }) })));
    }
    this.cancelTargeting();
  }

  hostileAt(x, y) {
    const at = this.v.index.at.get(this.v.map.idx(x, y)) || [];
    return at.find((e) => e.kind === 'enemy' && !e.dead);
  }
  /** The chance to hit, as parts of a line of a tooltip. */
  hitLine(att, tgt, kind) {
    const h = hitChance(this.S, this.v.map, att, tgt, kind);
    const col = h.chance >= 75 ? '#6ee07a' : h.chance >= 50 ? '#f2c94c' : '#ff6b6b';
    return [tinted(ELEMENT.STRONG, col, `${h.chance}% to hit`), ' ', span('d', `(${describeHit(h) || 'no modifiers'})`)];
  }
  /**
   * Looks for the ground within `steps` of the player's character, a little in each frame, or the picture would stand still when the turn
   * begins. The last area stays until the next one is found.
   */
  searchReach(me, steps) {
    const { map, index } = this.v;
    // whoever stands out of reach changes nothing, however much it wanders
    const others = [...index.creatures.values()].filter((c) => c !== me && Math.hypot(hx(c.x, c.y) - hx(me.x, me.y), hz(c.x, c.y) - hz(me.x, me.y)) < (steps + 3) * CELL).map((c) => c.x + ',' + c.y).sort().join(';');
    const key = `${me.x},${me.y},${steps},${map.changes},${others}`;
    if (key !== this.areaKey) {
      this.areaKey = key;
      if (!this.r.overlay?.area) this.areaOv = null;
      this.areaJob = searchArea(map, index, me, steps);
    }
    const found = this.areaJob && workOn(this.areaJob, SLICE);
    if (found) { this.areaJob = null; this.areaOv = found.value; this.ovKey = null; }
  }
  send(action) {
    if (action.type === 'move') this.leavingUntil = performance.now() + LEAVING;
    super.send(action);
  }
  /** Also when the player's character is about to set off, and while the drawn figure has yet to catch up with the simulation. */
  walking() {
    if (!this.inCombat()) return false;
    if (super.walking()) { this.leavingUntil = 0; return true; }
    return performance.now() < this.leavingUntil || this.r.isWalking(this.v.myEid);
  }
  /** Finds out how far the player can walk: in this turn, or in the next one while others have theirs and stand still. */
  updateReach(me) {
    if (this.myTurn()) return this.searchReach(me, me.mp);
    const now = performance.now(), places = [...this.v.index.creatures.values()].map((c) => c.x + ',' + c.y).sort().join(';');
    if (places !== this.places) { this.places = places; this.placesAt = now; }
    if (now - this.placesAt < CALM) return;
    this.searchReach(me, moveRange(me));
    if (!this.areaJob) this.r.prepareArea(this.areaOv);
  }
  /** Points at a cell, or at nothing: the light on the ground, or the ring round what is there, and the pointer of the mouse. `far`: the aim does not get there. */
  pointAt(cell, far = false) {
    this.r.hover = cell;
    const target = cell && this.r.targetAt(...cell);
    this.r.target = target?.id ?? null;
    this.cursor(far ? OUT_OF_REACH : target?.kind ?? null);
  }
  /** Called every frame: hover info, path preview, targeting overlay. */
  frame() {
    const me = this.me(), v = this.v;
    if (!me) return;
    if (this.targeting && this.inCombat() && !this.myTurn()) this.cancelTargeting(); // the turn is over
    const spec = this.targetSpec();
    const choosing = this.inCombat() && this.myTurn() && !this.walking(); // where to walk: on the way the area is gone, and one sees the route
    if (!spec && this.r.overlay && !choosing) this.r.overlay = this.ovKey = this.areaKey = null;
    if (this.walking()) { // nothing to point at until he stands
      this.pointAt(null);
      this.hideTileTip();
      this.tipKey = this.armed = null;
      return;
    }
    if (this.inCombat() && !me.dead && !me.downed && (choosing || !this.myTurn())) this.updateReach(me);
    // the pointer may be over a panel or button that sits on top of the canvas: then there is no tile under it. So it is right after a skill
    // has been chosen on the bar, and its reach is shown all the same
    if (!this.mouse || (!this.touchMode && this.ptr && document.elementFromPoint(this.ptr.x, this.ptr.y) !== this.r.cv)) {
      if (spec) this.showAim(spec, null);
      this.pointAt(null);
      this.hideTileTip();
      this.tipKey = null;
      if (choosing && !spec && !this.areaJob && this.ovKey == null) { this.ovKey = this.areaKey; this.r.overlay = { area: this.areaOv }; } // he may arrive while one points at the bar
      return;
    }
    const [x, y] = this.r.screenToTile(this.mouse.x, this.mouse.y);
    if (spec) this.showAim(spec, [x, y]);
    this.pointAt([x, y], !!spec && !!this.ovValid);
    this.pathInfo = this.targetInfo = null;
    if (spec) {
      const t = this.targeting, [ex, ey] = spec.self ? [me.x, me.y] : [x, y];
      const rolls = t.kind === 'attack' || (t.kind === 'skill' && (SKILLS[t.id].attack || t.id === 'aimed_shot'));
      const foe = rolls && this.hostileAt(x, y);
      // F2: what will this do to the ground, the water and the creatures there?
      const pk = `${ex},${ey},${t.kind},${t.id || t.ref},${v.state.round},${v.state.time}`;
      if (pk !== this.prevKey) {
        this.prevKey = pk;
        const ev = t.kind === 'throw' ? elementOfThrow(stackAt(me, t.ref)) : elementOf(t);
        this.prevLines = ev && !this.ovValid ? previewElement(v.state, v.map, v.index, ex, ey, ev.el, ev.r, me) : [];
      }
      const br = () => el(ELEMENT.BREAK);
      const prev = this.prevLines?.length ? [this.ovValid && br(), span('d', this.prevLines.flatMap((line, i) => (i ? [br(), line] : [line]))), br()] : [];
      this.targetInfo = [this.ovValid && span('need', this.ovValid), ...prev, ...(foe ? [this.ovValid && br(), ...this.hitLine(me, foe, t.kind === 'skill' && t.id !== 'aimed_shot' ? 'spell' : weaponOf(me).ranged ? 'ranged' : 'melee')] : [])].filter(Boolean);
    } else if (choosing) {
      // where can I get to? Everything my movement points reach, bending round walls, cliffs and bodies
      const reach = me.mp;
      const key = `${x},${y},${me.x},${me.y},${me.mp},${this.areaKey}`;
      if (key !== this.ovKey) {
        this.ovKey = key;
        const path = walkRoute(v.map, v.index, me, x, y);
        this.r.overlay = { area: this.areaOv, path: path || undefined, from: entPos(me) };
        if (path) {
          const m = (n) => (n * CELL).toFixed(1).replace(/\.0$/, '') + ' m';
          this.pathPreviewInfo = !path.length ? [span('need', 'No path')] : path.steps > reach + 1e-6 ? [span('need', `Too far (${m(path.steps)}, can move ${m(reach)})`)]
            : [`Move ${m(path.steps)}: `, el(ELEMENT.STRONG, {}, 'free'), ` (${m(Math.max(0, reach - path.steps))} left)`];
        } else this.pathPreviewInfo = '';
      }
      this.pathInfo = this.pathPreviewInfo;
    }
    if (!spec && this.canAct()) {
      const foe = this.hostileAt(x, y);
      // `true` stands for the words that say how one attacks: they differ by touch
      if (foe) this.targetInfo = [true, ' · ', ...this.hitLine(me, foe, weaponOf(me).ranged ? 'ranged' : 'melee')];
    }
    if (this.touchMode && !this.armed && performance.now() > (this.tipUntil || 0) && this.mouseOnCanvas) {
      this.mouseOnCanvas = false; this.pointAt(null); $('#tip').classList.add('hidden');
    }
    if (this.mouseOnCanvas && $('#ctx').classList.contains('hidden')) {
      const k = `${x},${y}`;
      const now = performance.now();
      // pointing at a new tile starts the hover clock; the tip appears once the pointer has rested there
      // for TIP_DELAY (touch: at once) and stays where it appeared instead of chasing the cursor
      if (k !== this.tipKey) { this.hideTileTip(); this.tipKey = k; this.tipSince = now; this.tipAt = 0; this.tipPos = null; }
      if (now - this.tipSince >= (this.touchMode ? 0 : TIP_DELAY) && now - this.tipAt > 250) {
        this.tipAt = now;
        const html = this.tileTip(x, y);
        if (html) {
          this.tipPos ||= { x: this.mouse.x, y: this.mouse.y };
          this.popups.showTip(html, this.tipPos.x, this.tipPos.y);
          this.tileTipHtml = html;
        } else this.hideTileTip();
      }
    }
  }
  hideTileTip() {
    const tip = $('#tip');
    if (this.tileTipHtml && tip.dataset.html === this.tileTipHtml) tip.classList.add('hidden');
    this.tileTipHtml = null;
  }

  tileTip(x, y) {
    const v = this.v;
    if (!v.map.inb(x, y)) return '';
    const L = [];
    const at = v.index.at.get(v.map.idx(x, y)) || [];
    for (const e of at) {
      if (isCreature(e) && !e.dead) L.push(creatureLines(e));
      else if (e.kind === 'enemy' && e.dead) L.push([heading(`${e.name} (dead)`), e.items?.length ? 'Has loot.' : '']);
      else if (e.kind === 'npc' && e.vulnerable && e.dead) L.push([heading(`${e.name} (dead)`)]);
      else if (e.kind === 'object') L.push([heading(objName(e)), e.type === 'pile' ? e.items.map((s) => itemName(s) + (s.q > 1 ? ' ×' + s.q : '')).join(', ') : span('d', OBJECTS[e.type].d || '')]);
    }
    const s = surfaceAt(v.state, v.map, v.map.idx(x, y));
    if (s && !(s.base && !s.e)) L.push([el(ELEMENT.STRONG, {}, surfaceName(s)),
      ...(s.pw != null ? [' ', span('d', `strength ${Math.round(s.pw * 100)}%`)] : []),
      ...(s.t > 0 ? [' ', span('d', `(${Math.ceil(s.t)} rounds${['water', 'blood', 'oil', 'poison'].includes(s.type) && v.map.el(x, y) >= 4 ? ', drying fast up here' : ''})`)] : []),
      ...(s.s !== undefined ? [' ', span('d', '· spreading')] : [])]);
    const lv = lightAt(v.state, v.map, x, y);
    const me = this.me(), de = me ? v.map.el(x, y) - v.map.el(me.x, me.y) : 0;
    const elev = `height ${v.map.el(x, y)}${de ? ` (${de > 0 ? '+' : ''}${de})` : ''}`;
    L.push([span('d', `${TILES[v.map.tile(x, y)].n}${s?.base && !s.e ? ' (water)' : ''} · ${elev}`), ' · ', tinted(ELEMENT.TEXT, ['#7f8cff', '#c9b98a', '#ffe08a'][lv], `${LIGHT_ICONS[lv]} ${LIGHT_NAMES[lv]}${lv < 2 ? ` (${LIGHT_PENALTY[lv]}% to hit targets here)` : ''}`)]);
    if (this.pathInfo?.length) L.push(this.pathInfo);
    if (this.targetInfo?.length) L.push(this.targetInfo.map((part) => (part === true ? (this.touchMode ? 'Tap again: attack' : 'Left-click: attack') : part)));
    if (this.touchMode && this.armed === `${x},${y}`) L.push([tinted(ELEMENT.STRONG, '#ffd86b', `Tap again to ${this.targeting ? 'confirm' : 'do it'} · long-press for options`)]);
    const line = () => el(ELEMENT.RULE, { style: { border: '0', borderTop: '1px solid #5b4a36', margin: '4px 0' } });
    return pack(...L.flatMap((parts, i) => (i ? [line(), ...parts] : parts)));
  }

  worldMenu(sx, sy, x, y) {
    const v = this.v, me = this.me();
    if (!v.map.inb(x, y)) return;
    const at = (v.index.at.get(v.map.idx(x, y)) || []).filter((e) => e.id !== me.id);
    const o = [];
    for (const t of at) {
      for (const d of defaultOptions(this.S, me, t)) o.push({ glyph: '◆', text: d.label, note: whom(t), fn: () => this.send({ type: 'interact', target: t.id, opt: d.id }) });
      if (t.kind === 'object' && OBJECTS[t.type]?.movable) {
        const reach = objectReach(me), [px, py] = stepAway(t.x, t.y, me.x, me.y);
        const outOfReach = dist(me.x, me.y, t.x, t.y) > reach;
        const pushOutOfReach = outOfReach || dist(me.x, me.y, px, py) > reach;
        o.push({ glyph: '➜', dis: pushOutOfReach, reason: `Object or destination is beyond ${reach} m reach`, text: `Push ${objName(t)} (1 AP)`, fn: () => this.send({ type: 'pushObject', target: t.id }) });
        o.push({ glyph: '➚', dis: outOfReach, reason: `Object is beyond ${reach} m reach`, text: `Throw ${objName(t)} (${objectThrowAp(me)} AP, ${objectThrowRange(me)} m)…`, fn: () => this.startTargeting({ kind: 'throwObject', target: t.id }) });
      }
      if (t.kind === 'object' && OBJECTS[t.type]?.destructible && this.inCombat()) o.push({ glyph: '⚔', text: `Attack ${objName(t)}`, fn: () => this.send({ type: 'attack', target: t.id }) });
    }
    let n = 0;
    const tileFree = !at.some(blocks);
    for (const t of [...at.filter((e) => e.kind !== 'npc'), ...(tileFree ? [null] : [])]) {
      for (const { ref, s } of this.usableStacks()) {
        for (const rule of applyRulesFor(this.S, v.map, me, s, t, x, y)) {
          if (n++ > 14) break;
          o.push({ ...sign(s), color: ITEMS[s.id].c, text: rule.label, note: `with ${itemName(s)}`, fn: () => this.send({ type: 'apply', ref, target: t?.id, x, y, rule: rule.id }) });
        }
      }
    }
    const throwables = this.usableStacks().filter(({ ref, s }) => !ref.startsWith('eq:') && s.id !== 'gold' && (ITEMS[s.id].throw || ITEMS[s.id].throwDmg));
    if (throwables.length) o.push({ glyph: '➚', dis: this.inCombat() && dist(me.x, me.y, x, y) > throwRange(me), reason: `Beyond ${throwRange(me)} m throw range`, text: 'Throw here ▸', fn: () => this.popups.showCtx(sx, sy, 'Throw what?', throwables.map(({ ref, s }) => ({ ...sign(s), color: ITEMS[s.id].c, text: `${itemName(s)}${s.q > 1 ? ' ×' + s.q : ''}`, fn: () => this.send({ type: 'throw', ref, x, y }) }))) });
    const [wx, wz] = entPos(me);
    const jumpSteps = Math.hypot(hx(x, y) - wx, hz(x, y) - wz) / CELL;
    const jumpOutOfReach = jumpSteps < 2 - 1e-6 || jumpSteps > 4 + 1e-6;
    const jumpOutOfMovement = this.inCombat() && jumpSteps > me.mp + 1e-6;
    if (walkable(v.map, v.index, x, y)) o.push({ glyph: '⬈', dis: jumpOutOfReach || jumpOutOfMovement, reason: jumpOutOfReach ? 'Jump to a spot between 1 and 2 m away' : 'Not enough movement to jump', text: 'Jump here (uses movement)', fn: () => this.send({ type: 'jump', x, y }) });
    if (this.canWalk(x, y)) o.push({ glyph: '➜', text: 'Move here', fn: () => this.send({ type: 'move', x, y }) });
    o.push({ glyph: '◎', text: 'Ping (mark for party)', fn: () => this.send({ type: 'ping', x, y }) });
    const title = at[0] ? (at[0].kind === 'object' ? objName(at[0]) : at[0].name) : TILES[v.map.tile(x, y)].n;
    this.popups.showCtx(sx, sy, title, o, this.touchMode ? this.tileTip(x, y) : null);
  }

  // ================================================================ touch
  /** The limits of the camera in the game: from a good part of the land to a single character. */
  zoomTo(zoom) { this.r.cam.zoom = Math.max(0.3, Math.min(4, zoom)); }
  bindTouch() {
    const cv = this.r.cv;
    let t0 = null, longTimer = null, pinch = null, panned = false;
    const pt = (t) => ({ x: t.clientX, y: t.clientY });
    cv.addEventListener('touchstart', (ev) => {
      ev.preventDefault(); // no emulated mouse events, no page zoom
      if (!this.touchMode) { this.popups.touchMode = true; document.body.classList.add('touch'); }
      this.popups.hideCtx();
      clearTimeout(longTimer);
      if (ev.touches.length === 1) {
        const p = pt(ev.touches[0]);
        t0 = { ...p, last: p };
        panned = false;
        longTimer = setTimeout(() => { if (t0 && !panned) { t0.long = true; this.longPress(t0.x, t0.y); } }, 480);
      } else if (ev.touches.length === 2) {
        t0 = null;
        const a = pt(ev.touches[0]), b = pt(ev.touches[1]);
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), ang: Math.atan2(b.y - a.y, b.x - a.x), zoom: this.r.cam.zoom, yaw: this.r.cam.yaw };
      }
    }, { passive: false });
    cv.addEventListener('touchmove', (ev) => {
      ev.preventDefault();
      if (ev.touches.length === 2 && pinch) {
        const a = pt(ev.touches[0]), b = pt(ev.touches[1]);
        this.zoomTo((pinch.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.d);
        this.r.cam.yaw = pinch.yaw - (Math.atan2(b.y - a.y, b.x - a.x) - pinch.ang);
        return;
      }
      if (ev.touches.length === 1 && t0) {
        const p = pt(ev.touches[0]);
        if (!panned && Math.hypot(p.x - t0.x, p.y - t0.y) > 12) { panned = true; clearTimeout(longTimer); }
        if (panned) {
          const k = 13 / innerHeight / this.r.cam.zoom;
          this.r.pan(-(p.x - t0.last.x) * k, -(p.y - t0.last.y) * k);
          t0.last = p;
        }
      }
    }, { passive: false });
    cv.addEventListener('touchend', (ev) => {
      ev.preventDefault();
      clearTimeout(longTimer);
      if (!ev.touches.length) pinch = null;
      if (!t0 || panned || t0.long || ev.touches.length) { if (!ev.touches.length) t0 = null; return; }
      const { x, y } = t0;
      t0 = null;
      this.tap(x, y);
    }, { passive: false });
    cv.addEventListener('touchcancel', () => { clearTimeout(longTimer); t0 = null; pinch = null; });
  }
  /** Tap = click. In combat (your turn) and while targeting, the first tap previews (path, AP, hit %), the second confirms. */
  tap(sx, sy) {
    if (this.talk.speaks()) return;
    if (this.walking()) return;
    const [x, y] = this.r.screenToTile(sx, sy);
    this.mouse = { x: sx, y: sy };
    this.mouseOnCanvas = true;
    this.tipKey = null;
    this.tipUntil = performance.now() + 2500;
    this.panels.stopPicking();
    const key = `${x},${y}`;
    const needsConfirm = this.targeting ? !this.targetSpec()?.self : (this.inCombat() && this.myTurn());
    if (needsConfirm && this.armed !== key) { this.armed = key; return; }
    this.armed = null;
    if (this.targeting) return this.confirmTarget(x, y, sx, sy);
    this.defaultClick(x, y, sx, sy);
  }
  longPress(sx, sy) {
    if (this.talk.speaks()) return;
    this.armed = null;
    if (this.walking()) return;
    if (navigator.vibrate) try { navigator.vibrate(15); } catch { /* ignore */ }
    if (this.targeting) { this.cancelTargeting(); this.toast('Targeting cancelled.', 'info'); return; }
    const [x, y] = this.r.screenToTile(sx, sy);
    this.mouse = { x: sx, y: sy };
    this.worldMenu(sx, sy, x, y);
  }

  // ================================================================ input
  bindInput() {
    this.bindTouch();
    const cv = this.r.cv;
    document.addEventListener('mousemove', (ev) => { this.ptr = { x: ev.clientX, y: ev.clientY }; }, true); // where the pointer really is, over the canvas or not
    cv.addEventListener('mousemove', (ev) => { this.mouse = { x: ev.clientX, y: ev.clientY }; this.mouseOnCanvas = true; });
    cv.addEventListener('mouseleave', () => { this.mouseOnCanvas = false; this.tipKey = null; this.hideTileTip(); $('#tip').classList.add('hidden'); });
    cv.addEventListener('mousedown', (ev) => {
      this.popups.hideCtx();
      this.tipKey = null; // a click dismisses the tip; resting on a tile again brings it back
      this.hideTileTip();
      if (this.walking()) return;
      const [x, y] = this.r.screenToTile(ev.clientX, ev.clientY);
      if (this.talk.speaks()) return;
      if (ev.button === 2) {
        if (this.targeting) { this.cancelTargeting(); return; }
        this.worldMenu(ev.clientX, ev.clientY, x, y);
        return;
      }
      if (ev.button !== 0) return;
      this.panels.stopPicking();
      if (this.targeting) return this.confirmTarget(x, y, ev.clientX, ev.clientY);
      const object = (this.v.index.at.get(this.v.map.idx(x, y)) || []).find(t => t.kind === 'object' && OBJECTS[t.type]?.movable);
      if (object) { this.objectDrag = { id: object.id, x: ev.clientX, y: ev.clientY, tileX: x, tileY: y }; this.setHint(`Drag to move · reach ${objectReach(this.me())} m · 1 AP in combat`); return; }
      this.defaultClick(x, y, ev.clientX, ev.clientY);
    });
    addEventListener('mouseup', (ev) => {
      const drag = this.objectDrag;
      if (!drag || ev.button !== 0) return;
      this.objectDrag = null;
      this.setHint('');
      if (this.walking()) return;
      if (Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < 6) return this.defaultClick(drag.tileX, drag.tileY, ev.clientX, ev.clientY);
      const rect = cv.getBoundingClientRect();
      if (ev.clientX < rect.left || ev.clientX > rect.right || ev.clientY < rect.top || ev.clientY > rect.bottom) return;
      const [x, y] = this.r.screenToTile(ev.clientX, ev.clientY);
      this.send({ type: 'dragObject', target: drag.id, x, y });
    });
    cv.addEventListener('contextmenu', (ev) => ev.preventDefault());
    cv.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      this.zoomTo(this.r.cam.zoom * (ev.deltaY > 0 ? 0.9 : 1.1));
    }, { passive: false });
    cv.addEventListener('dragover', (ev) => ev.preventDefault());
    cv.addEventListener('drop', (ev) => {
      ev.preventDefault();
      const ref = ev.dataTransfer.getData('text/plain');
      if (ref === '' || this.walking()) return;
      const [x, y] = this.r.screenToTile(ev.clientX, ev.clientY);
      this.dropOnWorld(ref, x, y, ev.clientX, ev.clientY);
    });
    document.addEventListener('mousedown', (ev) => { if (!ev.target.closest('#ctx') && ev.target !== cv) this.popups.hideCtx(); });

    const chat = $('#chat');
    chat.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') { const t = chat.value.trim(); if (t) this.send({ type: 'chat', text: t }); chat.value = ''; chat.blur(); }
      if (ev.key === 'Escape') chat.blur();
    });
    addEventListener('keydown', (ev) => {
      if (!this.me() || ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA') return;
      const k = ev.key.toLowerCase();
      if (ev.target.tagName === 'BUTTON' && (k === 'enter' || k === ' ')) {
        if (ev.repeat) ev.preventDefault();
        return;
      }
      this.keys.add(k);
      if (k === 'enter') { this.panels.setLogOpen(true); chat.focus(); ev.preventDefault(); return; }
      if (k === 'escape') {
        if (this.targeting) return this.cancelTargeting();
        if (!$('#ctx').classList.contains('hidden')) return this.popups.hideCtx();
        if (this.panels.stopPicking()) return;
        this.panels.hideLast();
        return;
      }
      if (k === 'i') this.panels.toggle('inventory');
      else if (k === 'c') this.panels.toggle('craft');
      else if (k === 'p') this.panels.toggle('character');
      else if (k === 'j') this.panels.toggle('journal');
      else if (k === 'n') this.panels.toggle('net');
      else if (k === 'f') this.lookAt();
      else if (k === 'l') this.toggleLight();
      else if (k === ' ') {
        ev.preventDefault();
        if (!ev.repeat && this.inCombat() && this.myTurn()) $('#endturn').click();
      }
      else if (k === '+' || k === '=') this.zoomTo(this.r.cam.zoom * 1.1);
      else if (k === '-') this.zoomTo(this.r.cam.zoom / 1.1);
      else if (/^[1-9]$/.test(k)) this.bar.activateAction(+k - 1);
    });
    addEventListener('keyup', (ev) => this.keys.delete(ev.key.toLowerCase()));
    addEventListener('blur', () => { this.keys.clear(); if (this.objectDrag) { this.objectDrag = null; this.setHint(''); } });
  }
  /** Moves the camera to a creature, or back to the player's own. */
  lookAt(e = null) {
    if (!e && this.inCombat() && !this.myTurn()) e = this.me(); // the camera is with somebody else
    if (e) this.r.lookAt(...entPos(e)); else this.r.lookAt();
  }
  /** Shows or hides the light map. Returns whether it is shown now. */
  toggleLight() {
    this.r.showLight = !this.r.showLight;
    this.toast(this.r.showLight ? 'Light map on: blue = dark, grey = dim.' : 'Light map off.', 'info');
    return this.r.showLight;
  }
  panCamera(dt) {
    const sp = 14 * dt / this.r.cam.zoom;
    let dx = 0, dy = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) dy -= sp;
    if (this.keys.has('s') || this.keys.has('arrowdown')) dy += sp;
    if (this.keys.has('a') || this.keys.has('arrowleft')) dx -= sp;
    if (this.keys.has('d') || this.keys.has('arrowright')) dx += sp;
    if (dx || dy) this.r.pan(dx, dy);
    if (this.keys.has('q')) this.r.cam.yaw += 1.8 * dt;
    if (this.keys.has('e')) this.r.cam.yaw -= 1.8 * dt;
  }
  /** Walkable for the selected character: the cell beyond the head of the hall stairs is upstairs: reached by climbing. */
  canWalk(x, y) { return walkable(this.v.map, this.v.index, x, y) || isHead(this.S.levelInfo, x, y); }
  defaultClick(x, y, sx, sy) {
    const v = this.v, me = this.me();
    if (!v.map.inb(x, y)) return;
    const at = (v.index.at.get(v.map.idx(x, y)) || []).filter((e) => e.id !== me.id);
    const enemy = at.find((e) => e.kind === 'enemy' && !e.dead);
    if (enemy) return this.send({ type: 'attack', target: enemy.id });
    for (const t of at) {
      const opts = defaultOptions(this.S, me, t).filter((o) => o.id !== 'smash');
      if (opts.length) return this.send({ type: 'interact', target: t.id, opt: opts[0].id });
      // auto-use a gathering tool (axe on tree, pickaxe on rock, knife on wolf...)
      for (const { ref, s } of this.usableStacks()) {
        const rule = applyRulesFor(this.S, v.map, me, s, t, x, y).find((r) => GATHER_RULES.includes(r.id));
        if (rule) return this.send({ type: 'apply', ref, target: t.id, x, y, rule: rule.id });
      }
    }
    if (this.canWalk(x, y)) return this.send({ type: 'move', x, y });
    const blocker = at.find((e) => e.kind === 'object');
    if (blocker) this.toast(`${objName(blocker)}: right-click for options.`);
  }
  dropOnWorld(ref, x, y, sx, sy) {
    const v = this.v, me = this.me();
    const s = stackAt(me, ref);
    if (!s) return;
    const at = (v.index.at.get(v.map.idx(x, y)) || []).filter((e) => e.id !== me.id && e.kind !== 'npc');
    const opts = [];
    for (const tg of [...at, null]) for (const rule of applyRulesFor(this.S, v.map, me, s, tg, x, y)) opts.push({ rule, tg });
    if (opts.length === 1) return this.send({ type: 'apply', ref, target: opts[0].tg?.id, x, y, rule: opts[0].rule.id });
    const menu = opts.map(({ rule, tg }) => ({ ...sign(s), text: rule.label, note: whom(tg), fn: () => this.send({ type: 'apply', ref, target: tg?.id, x, y, rule: rule.id }) }));
    if (!ref.startsWith('eq:') && s.id !== 'gold') menu.push({ glyph: '➚', text: 'Throw it here', fn: () => this.send({ type: 'throw', ref, x, y }) });
    if (!menu.length) return this.toast('Nothing to do with that there.');
    if (!opts.length) return menu[0].fn();
    this.popups.showCtx(sx, sy, itemName(s), menu);
  }
}
