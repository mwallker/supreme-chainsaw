// Authoritative host simulation: state, movement, combat turns, player actions.
import { COATING, DAMAGE, EVENT, KIND, NPC, SLOT, STATUS_ID, TRAIL } from '../data/enums.js';
import { ACTION, AIM, ATTACK, BRAIN, FX, GROUND_ID, OPTION, SURFACE, TONE, WHEN } from './enums.js';
import { Emitter, dist, circleTiles, discTiles, clamp } from '../util.js';
import { stepAway, hexDist, hexLine, entPos, hx, hz, worldToHex, CELL } from './hex.js';
import { T } from '../data/tiles.js';
import { ITEM, ITEMS, SHOP, sellPrice, itemName } from '../data/items.js';
import { ENEMIES } from '../data/enemies.js';
import { OBJECT, OBJECTS } from '../data/objects.js';
import { blocks, rowOf } from '../data/blocking.js';
import { ATTRS, CLASSES } from '../data/classes.js';
import { sanitizeChar, characterNameKey } from '../data/heroes.js';
import { STARTING_RECIPES } from '../data/recipes.js';
import { WorldMap, buildIndex, isBridge, findPath, truncatePath, los, walkable, isCreature, isDamageableCreature, footprint, crowded, CLIMB, CLIMBERS } from './map.js';
import { generateLevel } from './worldgen.js';
import { validateLevelDocument, worldFromDocument } from './level-document.js';
import { LEVELS, SIZE_HP } from '../data/levels.js';
import { AUTHORED_LEVELS } from '../data/authored-levels.js';
import { makeEnemy } from './entities.js';
import { SKILL, castTiming } from '../data/casts.js';
import { makePlayer, weaponOf, ammoOf, statMult, critChance, moveRange, maxAp, apRegen, throwRange, throwAp, objectReach, objectThrowRange, objectThrowAp, addItem, takeFromSlot, maxHp } from './entities.js';
import { burnTrail, isHeavy, dealDamage, addStatus, tickStatuses, tickSurfaces, surfaceEffect, applyElement, applyArea, spill, heal, explosion, elementHit, strike, damageObject, plungeCreature } from './rules.js';
import { ELEMENT_COLOR } from './elements.js';
import { SKILLS, skillError } from './skills.js';
import { doCombine, craftRecipe, stackAt } from './crafting.js';
import { applyRulesFor, makeCtx, defaultOptions, runDefault, useConsumable } from './interact.js';
import { aiStep } from './ai.js';
import { Dice, randomSeed } from './dice.js';
import { botStep } from './bots.js';
import { hitChance } from './light.js';
import { START_TIME } from './weather.js';
import { PAUSE, WALK } from '../data/pace.js';
import { stairGeom, onFlight, flightFloor, upperCost, isHead } from './stairs.js';
import { setDialogueDefinitions, talksFor } from './talks.js';
import { installQuestSites, isQuestAction, performQuestAction, questEncounter, setQuestDefinitions, signalQuestEvent, visitQuestRegions } from './quests.js';

/** @import { AnyEntity, GameState, Player, Runtime } from './types.js' */

const ROUND_MS = 4000;
const GRAZE = 0.04; // m

export class Game {
  constructor(opts = {}) {
    if (opts.levelDocument && opts.save) throw new Error('A draft cannot be combined with a campaign save');
    this.levelDocument = opts.levelDocument ? structuredClone(validateLevelDocument(opts.levelDocument)) : null;
    this.events = new Emitter();
    this.rt = new Map();
    this.timers = [];
    this.outLog = []; this.outFx = []; this.outPriv = [];
    this.pendingAggro = new Set();
    this.trailed = new Set(); // creatures whose corner trail (`tr`) was sent this tick
    this.routed = new Set(); // players whose remaining route (`route`) is published while they walk
    this.clock = opts.clock || (() => performance.now());
    this.timeScale = opts.timeScale ?? 1; // <1 speeds up animations/delays
    this.headless = !!opts.headless; // bots/balance: instant movement, no timers, turn-driven combat
    this.enemyBrain = opts.enemyBrain || BRAIN.SMART;
    this.botPlayers = new Set(); // player entity ids driven by the player bot
    this.maxPlayers = opts.maxPlayers || 4; // solo campaigns use 1; multiplayer: 1 + invited players
    if (opts.save) {
      const s = opts.save;
      this.map = WorldMap.decode(s.W, s.H, s.tiles);
      this.state = /** @type {GameState} */ (s.state);
      this.state.players = {};
      this.state.combat = null;
      this.state.talks = {};
      for (const e of Object.values(this.state.entities)) if (e.kind === KIND.PLAYER) { e.online = false; delete e.pid; }
      this.migrateStairs();
      this.startDice(opts.seed); // a save from before the dice were seeded has none
      const restoring = !!this.state.quests;
      this.state.quests ||= {};
      installQuestSites(this, { restoring });
    } else {
      this.state = /** @type {GameState} */ ({ nextId: 1, entities: {}, surfaces: {}, ground: {}, combat: null, players: {}, quests: {}, talks: {}, recipes: [...STARTING_RECIPES], round: 0 });
      this.startDice(opts.seed);
      if (this.levelDocument) {
        setQuestDefinitions(this.state, this.levelDocument.quests);
        setDialogueDefinitions(this.state, this.levelDocument.dialogues);
      }
      this.loadLevel(opts.level ?? 0);
    }
    if (this.state.time == null) this.state.time = START_TIME;
    for (const progress of Object.values(this.state.quests)) progress.startedAt ??= this.state.time;
    this.dirtyIndex = true;
    this.lastRound = this.now();
    this.lastWander = 0;
  }

  /** The dice of the rules, from where the save left them; else from the seed, else from anywhere. */
  startDice(seed) {
    this.state.dice ??= (seed ?? randomSeed()) >>> 0;
    this.dice = new Dice(this.state);
  }

  /**
   * Saves from before the stairs were walkable ground lack the flight's layout (and have it in the old,
   * unusable place): move the stairs to where the level now puts them and clear whatever stands on the flight.
   */
  migrateStairs() {
    const S = this.state, info = S.levelInfo;
    if (!info?.buildings?.some((b) => b.splitLevel) || info.stairs) return;
    const fresh = generateLevel(S.level ?? 0).info;
    if (!fresh.stairs) return;
    info.stairs = { ...fresh.stairs };
    const ents = Object.values(S.entities);
    const st = ents.find((e) => e.type === OBJECT.VILLAGE_STAIRS);
    if (st) { st.x = fresh.stairs.x; st.y = fresh.stairs.y; } else this.addEnt({ kind: KIND.OBJECT, type: OBJECT.VILLAGE_STAIRS, ...fresh.stairs });
    const g = stairGeom(info), W = this.map.W;
    const used = new Set(ents.filter((e) => e.kind !== KIND.PLAYER).map((e) => e.x + e.y * W));
    const reserved = (x, y) => y === g.cy && x >= g.cx - 3 && x <= g.cx + 3 || Math.abs(y - g.cy) === 1 && Math.abs(hx(x, y) - g.sx) <= 1.3;
    for (const o of ents) {
      if (o.kind !== KIND.OBJECT || o === st || !reserved(o.x, o.y)) continue;
      const to = discTiles(o.x, o.y, 2).find(([x, y]) => this.map.tilePass(x, y) && !reserved(x, y) && !used.has(x + y * W) && upperCost(info, x, y) !== Infinity);
      if (to) { o.x = to[0]; o.y = to[1]; used.add(to[0] + to[1] * W); }
    }
    for (const e of ents) if (e.kind === KIND.PLAYER) e.floor = 0;
  }

  // ---------- levels ----------
  /** Builds level i. Player characters (with gear and levels) travel along; everything else is replaced. */
  loadLevel(i) {
    const def = this.levelDocument?.definition || LEVELS[i];
    this.currentAuthoredDocument = this.levelDocument || AUTHORED_LEVELS.find((document) => document.definition.id === def.id);
    const w = this.levelDocument ? worldFromDocument(this.levelDocument) : generateLevel(i);
    const S = this.state;
    if (i !== S.level) this.questEvent(EVENT.LEAVE_LEVEL);
    const players = Object.values(S.entities).filter((e) => e.kind === KIND.PLAYER);
    this.map = new WorldMap(w.W, w.H, w.tiles, w.elev);
    S.entities = {};
    S.envKills = 0;
    S.surfaces = {};
    S.ground = {};
    S.combat = null;
    S.talks = {};
    S.level = i;
    S.seed = def.seed;
    if (this.levelDocument) { S.light = def.light; S.editorLevelDefinition = def; }
    S.spawn = w.spawn;
    S.levelInfo = w.info;
    S.activated = {};
    S.time = START_TIME;
    S.cleared = [];
    this.rt.clear();
    this.timers = [];
    this.pendingAggro.clear();
    for (const e of w.entities) this.addEnt(e);
    installQuestSites(this);
    for (const [x, y, r] of w.info.oil || []) for (const [ox, oy] of circleTiles(x, y, r)) if (this.map.tilePass(ox, oy)) S.surfaces[this.map.idx(ox, oy)] = { type: SURFACE.OIL, t: -1 };
    for (const [x, y, r] of w.info.gas || []) for (const [ox, oy] of circleTiles(x, y, r)) if (this.map.inb(ox, oy) && this.map.tiles[this.map.idx(ox, oy)] !== 0) S.ground[this.map.idx(ox, oy)] = { type: GROUND_ID.GAS };
    this.dirtyIndex = true;
    for (const p of players) {
      const sp = this.freeTileNear(S.spawn.x, S.spawn.y);
      p.x = sp[0]; p.y = sp[1]; p.floor = 0; delete p.wx; delete p.wz; delete p.tr; delete p.route;
      p.hp = p.maxHp; p.st = {}; p.downed = false; p.ap = 0; p.mp = 0;
      S.entities[p.id] = p;
      this.dirtyIndex = true;
    }
    this._pk = -1; // players() cache
    this.outFx.length = 0; // guests get them after the new map, where they have no place
    this.events.emit('level', i);
    this.fx({ type: FX.BANNER, text: def.name });
    this.log(`— ${def.name} — ${def.blurb}`, TONE.SYS);
  }
  partySize() { return Math.max(1, this.players().filter((p) => p.online).length); }
  /** The first time an encounter fights, add per-player extras and apply its balance multipliers. */
  activateEncounter(grp) {
    const S = this.state;
    if (!grp || S.activated[grp]) return;
    const def = (this.levelDocument?.definition || LEVELS[S.level])?.encounters.find((e) => e.id === grp) || questEncounter(S.level, grp, S);
    if (!def) return;
    S.activated[grp] = true;
    const n = this.partySize();
    if (def.perPlayer?.length && n > 1) {
      const info = S.levelInfo.encounters.find((e) => e.id === grp) ||
        Object.values(S.entities).find((e) => e.kind === KIND.ENEMY && e.grp === grp);
      if (info) for (let k = 1; k < n; k++) for (const type of def.perPlayer) {
        const [x, y] = this.freeTileNear(...this.dice.cellNear(info.x, info.y, 2));
        this.addEnt(makeEnemy(type, x, y, grp, { enc: grp }));
      }
    }
    const hpMul = (def.hpMul ?? 1) * (SIZE_HP[n] ?? 1);
    for (const e of Object.values(S.entities)) if (e.kind === KIND.ENEMY && e.grp === grp && !e.dead) {
      e.maxHp = Math.max(1, Math.round(ENEMIES[e.type].hp * hpMul));
      e.hp = e.maxHp;
      e.dm = (def.dmgMul ?? 1) * Math.sqrt(SIZE_HP[n] ?? 1);
    }
    this.questEvent(EVENT.ENCOUNTER_ALERTED, grp);
  }
  encounterCleared(grp) {
    return !Object.values(this.state.entities).some((e) => e.kind === KIND.ENEMY && e.grp === grp && !e.dead);
  }
  questEvent(on, target, context) {
    signalQuestEvent(this, on, target, context);
  }
  enemyDefeated(enemy, source) {
    const actor = source?.kind === KIND.PLAYER ? source : undefined;
    this.questEvent(EVENT.ENEMY_DEFEATED, enemy.type, { actor });
    if (enemy.grp && this.encounterCleared(enemy.grp)) this.questEvent(EVENT.ENCOUNTER_CLEARED, enemy.grp, { actor });
  }
  npcDefeated(npc) {
    if (npc.questId && npc.questSite) this.questEvent(EVENT.SITE_DIED, npc.questSite, { questId: npc.questId });
  }
  travel(pid, e) {
    const S = this.state, info = S.levelInfo;
    if (S.combat) return this.tell(pid, 'Not during a fight.');
    const boss = info.encounters.find((x) => x.boss);
    if (boss && !this.encounterCleared(boss.id)) return this.tell(pid, `The waygate is dark. ${boss.name} still guards it.`);
    const away = this.players().filter((p) => p.online && dist(p.x, p.y, info.exit.x, info.exit.y) > 5);
    if (away.length) return this.tell(pid, `Gather the party first (waiting for ${away.map((p) => p.name).join(', ')}).`);
    if (this.levelDocument) {
      if (!S.victory) { S.victory = true; this.log('The level is complete.', TONE.GOOD); this.fx({ type: FX.BANNER, text: 'Level complete' }); }
      return;
    }
    if (S.level + 1 >= LEVELS.length) {
      if (!S.victory) { S.victory = true; this.log('✦ The Barrow King is no more. You have completed all three levels of the prototype!', TONE.GOOD); this.fx({ type: FX.BANNER, text: 'Victory' }); }
      return;
    }
    this.loadLevel(S.level + 1);
  }

  // ---------- infrastructure ----------
  now() { return this.clock(); }
  ms(x) { return x * this.timeScale; }
  get index() {
    if (this.dirtyIndex) { this._index = buildIndex(this.state, this.map); this.dirtyIndex = false; }
    return this._index;
  }
  newId(p) { return p + (this.state.nextId++).toString(36); }
  /** @param {string} id @returns {AnyEntity} */
  ent(id) { return this.state.entities[id]; }
  addEnt(e) {
    e.id = this.newId(e.kind[0]);
    this.state.entities[e.id] = e;
    this.dirtyIndex = true;
    return e;
  }
  removeEnt(id) { delete this.state.entities[id]; this.rt.delete(id); this.dirtyIndex = true; }
  /** @param {string} id @returns {Runtime} */
  rtOf(id) {
    let r = this.rt.get(id);
    if (!r) this.rt.set(id, (r = { path: [], queued: null, next: 0, mt: 0, hold: 0, aiNext: 0, aiSteps: 0 }));
    return r;
  }
  /**
   * Move an entity to cell (x, y); keeps the spatial index up to date incrementally (no full rebuild
   * per tile). (wx, wz) is the exact spot inside the cell, for creatures walking in a straight line.
   */
  place(e, x, y, wx, wz) {
    const ix = this._index;
    if (wx !== undefined) { e.wx = Math.round(wx * 1000) / 1000; e.wz = Math.round(wz * 1000) / 1000; } else if (e.wx !== undefined) { delete e.wx; delete e.wz; }
    if (ix && !this.dirtyIndex && e.kind !== KIND.OBJECT && e.kind !== KIND.NPC) {
      const ok = this.map.idx(e.x, e.y), nk = this.map.idx(x, y);
      const a = ix.at.get(ok);
      if (a) { const i = a.indexOf(e); if (i >= 0) a.splice(i, 1); if (!a.length) ix.at.delete(ok); }
      let b = ix.at.get(nk);
      if (!b) ix.at.set(nk, (b = []));
      b.push(e);
      if (ix.creatures.get(ok) === e) {
        ix.creatures.delete(ok);
        // another living creature may share the old tile (out of combat)
        for (const o of ix.at.get(ok) || []) if (isCreature(o) && !o.dead && !o.downed && o.kind !== KIND.NPC) { ix.creatures.set(ok, o); break; }
      }
      e.x = x; e.y = y;
      if (isCreature(e) && !e.dead && !e.downed) ix.creatures.set(nk, e);
      return;
    }
    e.x = x; e.y = y; this.dirtyIndex = true;
  }
  log(text, cls = '') { const m = { text, cls }; this.outLog.push(m); this.events.emit('log', m); }
  fx(o) { this.outFx.push(o); this.events.emit('fx', o); }
  float(e, text, c) { this.fx({ type: FX.FLOAT, x: e.x, y: e.y, text, c }); }
  tell(pid, msg) { if (pid) { this.outPriv.push({ pid, msg }); this.events.emit('priv', { pid, msg }); } }
  later(ms, fn) { this.timers.push({ at: this.headless ? 0 : this.now() + this.ms(ms), fn }); }
  /** Headless: run every queued delayed effect now, in order (effects may queue more). */
  flushTimers() {
    for (let guard = 0; this.timers.length && guard < 500; guard++) {
      const t = this.timers.shift();
      try { t.fn(); } catch (err) { console.error(err); }
    }
  }
  /**
   * Headless: resolve the current fight to the end with bots/AI on every turn — no clock, no
   * animation waits. Returns the number of rounds fought (or null if a human player's turn came up).
   */
  runCombat(maxRounds = 40) {
    for (let steps = 0; this.state.combat && steps < 20000; steps++) {
      this.flushTimers();
      if (this.pendingAggro.size) { const ids = [...this.pendingAggro]; this.pendingAggro.clear(); this.startCombat(ids); }
      if (this.checkCombatEnd()) break;
      const c = this.state.combat;
      if (c.round > maxRounds) { this.lastRounds = c.round; this.state.combat = null; return c.round; }
      const a = this.ent(c.active);
      if (!a || a.dead || a.downed || (a.kind === KIND.PLAYER && !a.online)) { this.endTurn(c.active); continue; }
      if (a.kind === KIND.PLAYER && !this.botPlayers.has(a.id)) return null;
      const r = this.rtOf(a.id);
      if (r.waitEnd) { this.endTurn(a.id); continue; }
      let res = null;
      try { res = a.kind === KIND.ENEMY && this.enemyBrain !== BRAIN.SMART ? aiStep(this, a) : botStep(this, a); } catch (err) { console.error(err); }
      if (res == null && this.state.combat?.active === a.id) this.endTurn(a.id);
    }
    this.flushTimers();
    return this.lastRounds || 0;
  }
  /** @returns {Player[]} */
  players() {
    // cached: player entities only appear via addPlayer/loadLevel (both bump nextId or swap the entity table)
    const S = this.state;
    if (this._pk !== S.nextId || this._pe !== S.entities) { this._pk = S.nextId; this._pe = S.entities; this._players = Object.values(S.entities).filter((e) => e.kind === KIND.PLAYER); }
    return this._players;
  }
  creaturesAt(x, y) {
    const a = this.index.at.get(this.map.idx(x, y));
    return a ? a.filter((e) => isDamageableCreature(e) && !e.dead && !e.downed && !e.floor) : [];
  }
  objectsAt(x, y) {
    const a = this.index.at.get(this.map.idx(x, y));
    return a ? a.filter((e) => e.kind === KIND.OBJECT) : [];
  }
  /** Cells taken up by the bodies of living creatures (each blocks its cell and the ring around it). */
  creatureKeys(except) {
    const s = new Set();
    for (const c of Object.values(this.state.entities)) if (isCreature(c) && !c.dead && !c.downed && c !== except && (c.floor || 0) === (except.floor || 0)) footprint(this.map, c.x, c.y, s);
    return s;
  }
  /**
   * Cells other creatures' bodies block while `e` walks outside combat: each body is its cell and the ring around it.
   * One that already overlaps `e` (a friend standing close) blocks only its own cell, so nobody can box him in.
   */
  walkBlockers(e) {
    const s = new Set(), mine = this.map.idx(e.x, e.y);
    for (const c of Object.values(this.state.entities)) {
      if (!isCreature(c) || c.dead || c.downed || c === e || (c.floor || 0) !== (e.floor || 0)) continue;
      const body = footprint(this.map, c.x, c.y);
      if (body.has(mine)) s.add(this.map.idx(c.x, c.y)); else for (const k of body) s.add(k);
    }
    return s;
  }
  /** What the rest of `r`'s route runs into: a solid 'object' (or an NPC), a 'creature' body, or null. */
  routeBlockedBy(e, r) {
    const map = this.map, index = this.index, bodies = this.walkBlockers(e);
    let px = r.px, pz = r.pz, last = map.idx(e.x, e.y);
    for (const w of r.path) {
      const tx = w[2] ?? hx(w[0], w[1]), tz = w[3] ?? hz(w[0], w[1]), d = Math.hypot(tx - px, tz - pz);
      if (d < 1e-6) continue;
      const n = Math.ceil(d / 0.2);
      for (let i = 1; i <= n; i++) {
        const [cx, cy] = worldToHex(px + ((tx - px) * i) / n, pz + ((tz - pz) * i) / n);
        if (!map.inb(cx, cy)) continue;
        const k = map.idx(cx, cy);
        if (k === last) continue;
        last = k;
        if (index.blockers.has(k)) return 'object';
        if (bodies.has(k)) return 'creature';
      }
      px = tx; pz = tz;
    }
    return null;
  }
  /**
   * The route for `e` to (x, y). Creatures are obstacles (in combat as before, outside it with `walkBlockers`).
   * When they leave no way through, a free walk may still go straight through them unless `strict`.
   * opts: findPath's options (range, needLos, cost, maxNodes).
   */
  pathTo(e, x, y, opts = {}, strict = false) {
    const map = e.floor ? this.upperMap() : this.map;
    if (this.inCombat(e)) return findPath(map, this.index, e.x, e.y, x, y, { ...opts, blockCreatures: this.creatureKeys(e) });
    return findPath(map, this.index, e.x, e.y, x, y, { ...opts, blockCreatures: this.walkBlockers(e) }) || (strict ? null : findPath(map, this.index, e.x, e.y, x, y, opts));
  }
  hostile(a, b) { return (a.floor || 0) === (b.floor || 0) && isCreature(b) && b.kind !== KIND.NPC && !b.dead && (a.kind === KIND.PLAYER) !== (b.kind === KIND.PLAYER); }
  inCombat(e) { return !!(this.state.combat && this.state.combat.order.includes(e.id)); }
  aggro(e) { if (e.kind === KIND.ENEMY && !e.dead && !this.inCombat(e)) this.pendingAggro.add(e.id); }

  dropItems(x, y, items) {
    if (!items?.length) return;
    let pile = this.objectsAt(x, y).find((o) => o.type === OBJECT.PILE);
    if (!pile) pile = this.addEnt({ kind: KIND.OBJECT, type: OBJECT.PILE, x, y, items: [] });
    for (const it of items) {
      const ex = !it.d && ITEMS[it.id].stack > 1 && pile.items.find((s) => s.id === it.id && !s.d);
      if (ex) ex.q += it.q; else pile.items.push({ ...it });
    }
  }

  serialize() {
    return { v: 1, W: this.map.W, H: this.map.H, tiles: this.map.encode(), state: this.state };
  }

  // ---------- players ----------
  /**
   * Put a player in control of a character.
   * - opts.eid: take over that existing (offline) character — used when the host knows who owns it.
   * - opts.fresh: always create a new character (no takeover of an offline one with the same name).
   * - otherwise an offline character with the same name is resumed (legacy behaviour, used by tools/tests).
   */
  addPlayer(pid, char, opts = {}) {
    const online = this.players().filter((p) => p.online);
    let e = null;
    if (opts.eid != null) {
      e = this.ent(opts.eid);
      if (!e || e.kind !== KIND.PLAYER) return { error: 'That character is not in this world.' };
      if (e.online) return { error: `${e.name} is already being played.` };
    } else {
      char = sanitizeChar(char);
      const name = char.name;
      const key = characterNameKey(name);
      const taken = opts.fresh ? this.players() : online;
      if (taken.some((p) => characterNameKey(p.name) === key)) return { error: `A character named ${name} already exists in this world.` };
      if (char.hero && this.players().some((p) => p.hero === char.hero)) return { error: `${name} is already part of this party.` };
      if (!opts.fresh) e = this.players().find((p) => !p.online && characterNameKey(p.name) === key);
    }
    if (online.length >= this.maxPlayers) return { error: `Game is full (${this.maxPlayers} player${this.maxPlayers === 1 ? '' : 's'} max).` };
    if (!e) {
      const sp = this.freeTileNear(this.state.spawn.x, this.state.spawn.y);
      e = this.addEnt(makePlayer(char, sp[0], sp[1]));
      this.log(`${e.name} the ${CLASSES[e.cls].n} joins the party.`, TONE.GOOD);
    } else this.log(`${e.name} has returned.`, TONE.GOOD);
    e.online = true; e.pid = pid;
    this.state.players[pid] = { eid: e.id, name: e.name };
    if (this.state.combat && !this.inCombat(e)) { this.state.combat.order.push(e.id); e.ap = 0; }
    return { eid: e.id };
  }
  removePlayer(pid) {
    const p = this.state.players[pid];
    if (!p) return;
    delete this.state.players[pid];
    const e = this.ent(p.eid);
    if (e) {
      e.online = false; delete e.pid;
      delete this.rtOf(e.id).orders; // whoever plays this character next did not give them
      this.log(`${e.name} left the game.`);
      if (this.state.combat?.active === e.id) this.endTurn(e.id);
    }
  }
  /** The nearest walkable cell to (x, y) with room for a body. */
  freeTileNear(x, y) {
    for (const [nx, ny] of discTiles(x, y, 8))
      if (walkable(this.map, this.index, nx, ny) && !crowded(this.map, this.index, nx, ny)) return [nx, ny];
    return [x, y];
  }

  // ---------- movement ----------
  // Creatures walk in real space: along the straight legs of a path, at a steady speed, in any
  // direction. The cell they stand on is simply whichever one contains them.
  // Walking costs no AP: every turn starts with `moveRange(e)` steps of movement (see speedOf) in `e.mp`.
  /** Spend n steps (cells, fractions allowed) of the movement left this turn. */
  payMove(e, n) { e.mp = Math.max(0, e.mp - n); }
  /** Steps (cells) e can still walk this turn. */
  moveBudget(e) { return e.mp; }
  /** `replan()` (free walks only) finds a fresh route to the same goal from wherever `e` stands, when the way gets blocked. */
  startPath(e, path, queued, replan = null) {
    const r = this.rtOf(e.id);
    r.path = path.slice();
    r.queued = queued;
    r.replan = replan; r.replans = 0; r.thru = false;
    r.hold = 0;
    r.rtLen = 0; // the route has to be published anew
    [r.px, r.pz] = entPos(e); // exact position while walking (the entity publishes it rounded)
    if (r.path.length && this.inCombat(e) && !e.floor && !this.legFree(e, r.path[0])) r.path.unshift([e.x, e.y]); // the way was worked out from the middle of the cell
    r.next = this.now() + this.ms(30);
    r.mt = r.next;
    if (this.headless) this.advance(e, r, Infinity); else if (r.path.length) this.publishRoute(e, r); // at once, so that no screen takes him for standing still with his movement spent
  }
  /** The corners still ahead, as `route`, so the player's screen can draw the route being walked (players only: it is for the camera and HUD). */
  publishRoute(e, r) {
    if (e.kind !== KIND.PLAYER) return;
    this.routed.add(e.id);
    if (r.rtLen === r.path.length) return;
    r.rtLen = r.path.length;
    const rt = [];
    for (const w of r.path) {
      const pt = [+(w[2] ?? hx(w[0], w[1])).toFixed(2), +(w[3] ?? hz(w[0], w[1])).toFixed(2)], l = rt[rt.length - 1];
      if (!l || l[0] !== pt[0] || l[1] !== pt[1]) rt.push(pt); // a climb repeats its waypoint: one point is enough
    }
    e.route = rt;
  }
  /**
   * The cell at (wx, wz) for e, who walks in the direction (dx, dz). A leg can run exactly along the border of two cells. If a body takes up
   * the one that rounding happens to choose, he is on the other.
   */
  cellOnLeg(e, wx, wz, dx, dz) {
    const cell = worldToHex(wx, wz);
    if (e.floor || !crowded(this.map, this.index, cell[0], cell[1], e)) return cell;
    for (const side of [GRAZE, -GRAZE]) {
      const other = worldToHex(wx - dz * side, wz + dx * side);
      if (walkable(this.map, this.index, other[0], other[1]) && !crowded(this.map, this.index, other[0], other[1], e)) return other;
    }
    return cell;
  }
  /** Can e go straight from where in its cell it stands to a waypoint, past the bodies of others? */
  legFree(e, w) {
    const [x, z] = entPos(e), dx = (w[2] ?? hx(w[0], w[1])) - x, dz = (w[3] ?? hz(w[0], w[1])) - z, n = Math.ceil(Math.hypot(dx, dz) / 0.1);
    let cx = e.x, cy = e.y;
    for (let i = 1; i <= n; i++) {
      const l = Math.hypot(dx, dz), [nx, ny] = this.cellOnLeg(e, x + (dx * i) / n, z + (dz * i) / n, dx / l, dz / l);
      if (nx === cx && ny === cy) continue;
      if (!walkable(this.map, this.index, nx, ny) || !this.map.canStep(cx, cy, nx, ny) || crowded(this.map, this.index, nx, ny, e)) return false;
      cx = nx; cy = ny;
    }
    return true;
  }
  /**
   * Walk e along its path for dtMs milliseconds. Sub-steps of at most 20 cm make sure every cell on the
   * way is entered, so surface effects and blocking work as they would cell by cell. Returns false when
   * movement was cut short.
   */
  advance(e, r, dtMs) {
    const combat = this.inCombat(e);
    const stepMs = this.ms((combat ? WALK.fight : WALK.free) * CELL); // time to cover one step
    const trail = e.kind === KIND.ENEMY && ENEMIES[e.type].trail;
    const corners = this.headless ? null : [];
    let t = dtMs, ok = true;
    const stop = () => { r.path = []; r.queued = null; r.hold = 0; ok = false; };
    let blockers = null; // creature cells for this call, worked out when first needed
    // Free walks keep checking the road ahead: a box or a creature that lands on the route means a new route now,
    // not when he gets there (the trail on screen would otherwise run through it all the while).
    if (!combat && !this.headless && r.replan && !r.thru && r.path.length && this.now() >= (r.checkAt || 0)) {
      r.checkAt = this.now() + this.ms(150);
      const hit = this.routeBlockedBy(e, r);
      if (hit) {
        const fresh = r.replans < 8 ? (r.replans++, r.replan()) : null;
        if (fresh?.length) { r.path = [...fresh]; r.hold = 0; r.rtLen = 0; }
        else if (hit === 'creature') r.thru = true; // no way round a creature: walk on through as before
        else { this.tell(e.pid, 'The way is blocked.'); stop(); } // a solid object with no way round: stand and wait here
      }
    }
    outer: while (r.path.length && t > 0) {
      if (e.dead || e.downed || e.st.frozen || e.st.stunned) { stop(); break; }
      const w = r.path[0], tx = w[2] ?? hx(w[0], w[1]), tz = w[3] ?? hz(w[0], w[1]);
      const cx = r.px, cz = r.pz, d = Math.hypot(tx - cx, tz - cz);
      if (d < 0.002) { // standing on the waypoint: a repeated one is the pause of a climb
        const u = Math.min(stepMs - r.hold, t);
        r.hold += u; t -= u;
        if (r.hold < stepMs - 1e-6) break;
        r.hold = 0; r.path.shift();
        continue;
      }
      const speed = CELL / stepMs, move = Math.min(d, t * speed), n = Math.max(1, Math.ceil(move / 0.2 - 1e-9));
      let okx = r.px, okz = r.pz; // the last spot that was accepted
      for (let s = 1; s <= n; s++) {
        const f = (move * s) / n / d, wx = s === n && move >= d ? tx : cx + (tx - cx) * f, wz = s === n && move >= d ? tz : cz + (tz - cz) * f;
        okx = r.px; okz = r.pz;
        r.px = wx; r.pz = wz;
        this.stairFloor(e, wx, wz);
        const [nx, ny] = combat ? this.cellOnLeg(e, wx, wz, (tx - cx) / d, (tz - cz) / d) : worldToHex(wx, wz);
        if (nx !== e.x || ny !== e.y) {
          // a straight leg may clip the corner where three cells meet, skipping the one between two others
          const moveMap = e.floor ? this.upperMap() : this.map;
          const hop = walkable(moveMap, this.index, nx, ny) && hexDist(e.x, e.y, nx, ny) === 1 && (moveMap.canStep(e.x, e.y, nx, ny) || Math.abs(moveMap.el(nx, ny) - moveMap.el(e.x, e.y)) <= 2);
          // Free walks: a creature that has stepped into the way, or ground that is no longer passable, means a new route
          // from here. With no way round, a creature is walked through as before; blocked ground ends the walk.
          const bump = !combat && r.replan && !r.thru && hop && (blockers ||= this.walkBlockers(e)).has(this.map.idx(nx, ny));
          if (!combat && r.replan && !r.thru && (bump || !hop) && r.replans < 8) {
            r.replans++;
            const fresh = r.replan();
            if (fresh?.length) { r.path = [...fresh]; r.hold = 0; r.rtLen = 0; r.px = okx; r.pz = okz; blockers = null; continue outer; }
          }
          if (bump) r.thru = true;
          else if (!hop || (combat && crowded(this.map, this.index, nx, ny, e))) { stop(); break; }
          const px = e.x, py = e.y;
          this.place(e, nx, ny, wx, wz);
          if (trail && combat) this.leaveTrail(trail, px, py);
          if (e.kind === KIND.ENEMY && e.st.burning && !e.floor) burnTrail(this, px, py); // a burning creature sets what it runs over alight
          if (!e.floor) {
            surfaceEffect(this, e, WHEN.ENTER);
            visitQuestRegions(this, e, px, py);
            if (e.kind === KIND.PLAYER) {
              const rise = this.map.el(nx, ny) - this.map.el(px, py);
              if (rise > CLIMB) {
                const aid = [...this.objectsAt(px, py), ...this.objectsAt(nx, ny)].find((obj) => CLIMBERS.has(obj.type));
                if (aid) this.questEvent(EVENT.TERRAIN_CLIMBED, aid.type, { actor: e, data: { x: nx, y: ny, rise } });
              }
            }
          }
          if (e.dead || e.downed || e.st.frozen || e.st.stunned) { stop(); break; }
          if (!e.floor && this.slip(e, px, py)) { stop(); break; }
        } else { e.wx = Math.round(wx * 1000) / 1000; e.wz = Math.round(wz * 1000) / 1000; }
      }
      if (!ok) break;
      t -= move / speed;
      if (move >= d - 1e-9) { r.path.shift(); corners?.push([+tx.toFixed(2), +tz.toFixed(2)]); } else break;
    }
    // the corners passed this tick travel with the creature, so every screen can draw the turn smoothly
    if (corners?.length) { e.tr = corners; this.trailed.add(e.id); } else if (e.tr) delete e.tr;
    if (!this.headless && e.kind === KIND.PLAYER) {
      if (r.path.length) this.publishRoute(e, r);
      else if (e.route) { delete e.route; r.rtLen = 0; this.routed.delete(e.id); }
    }
    if (ok && !r.path.length && r.queued) {
      const q = r.queued, act = () => { r.queued = null; if (q.pid) this.handleAction(q.pid, q.a); };
      if (!combat || this.headless) act();
      else this.later(PAUSE.strike, () => { if (r.queued === q && !r.path.length && this.state.combat?.active === e.id) act(); }); // unless there is another order by then
    }
    return ok;
  }
  /**
   * The stairs are plain ground: a player's floor changes only when their centre crosses the threshold on
   * the flight (up past it, down before it). Checked before the next cell is entered, so that step is
   * validated against the floor they are now on.
   */
  stairFloor(e, wx, wz) {
    if (e.kind !== KIND.PLAYER) return;
    const g = stairGeom(this.state.levelInfo);
    if (!g || !onFlight(g, wx, wz)) return;
    const f = flightFloor(g, wx);
    if (!!e.floor !== !!f) e.floor = f;
  }
  /** Ensure e is within range of (x,y); if not, walk there and re-issue the action. Returns true if ready now. */
  approach(pid, e, a, x, y, range, cost = 0, needLos = false) {
    const ok = () => dist(e.x, e.y, x, y) <= range + 1e-6 && (!needLos || los(this.map, this.index, e.x, e.y, x, y));
    if (ok()) return true;
    if (e.st?.rooted) { this.tell(pid, 'You are rooted in place!'); return false; }
    if (a._arrived) { this.tell(pid, "Can't reach that from here."); return false; }
    const combat = this.inCombat(e);
    const info = this.state.levelInfo;
    const find = (strict) => this.pathTo(e, x, y, { range, needLos, cost: e.floor ? (cx, cy) => upperCost(info, cx, cy) : undefined, maxNodes: combat ? 3000 : 9000 }, strict);
    const path = find();
    if (!path || !path.length) { this.tell(pid, 'No path there.'); return false; }
    if (combat) {
      if (cost > e.ap) { this.tell(pid, `Not enough AP (need ${cost}).`); return false; }
      if (path.steps > this.moveBudget(e) + 1e-6) { this.tell(pid, `Too far to reach this turn (${(path.steps * CELL).toFixed(1)} m, can move ${(this.moveBudget(e) * CELL).toFixed(1)} m).`); return false; }
      this.payMove(e, path.steps);
    }
    this.startPath(e, path, { pid, a: { ...a, _arrived: true } }, combat ? null : () => find(true));
    return false;
  }
  /** What a creature leaves on the cell it just left: poison from slimes, flames (only where they can burn) from imps, frost from wisps. */
  leaveTrail(trail, x, y) {
    if (trail === TRAIL.FIRE) { const k = this.map.idx(x, y), s = this.state.surfaces[k]; if (s?.type === SURFACE.OIL || (!s && (this.map.tiles[k] === T.GRASS || this.map.tiles[k] === T.FOREST) && !this.state.ground?.[k])) burnTrail(this, x, y); }
    else applyElement(this, x, y, trail);
  }
  /** Stepping onto ice from firm ground sends you sliding one more metre the way you were going; the heavy come down hard (M1). */
  slip(e, fromX, fromY) {
    if (e.kind === KIND.NPC || e.flying || e.floor) return false;
    if (e.st.slippery && !e.st.frozen && this.dice.chance(0.06)) { // a slippery creature may lose its footing (S7)
      this.float(e, 'Slipped!', '#cdefff'); dealDamage(this, e, 1, DAMAGE.PHYSICAL, null); e.mp = 0;
      return true;
    }
    const here = this.state.surfaces[this.map.idx(e.x, e.y)], was = this.state.surfaces[this.map.idx(fromX, fromY)];
    if (here?.type !== SURFACE.ICE || was?.type === SURFACE.ICE || e.st.frozen) return false;
    this.float(e, 'Slip!', '#cdefff');
    this.knockback(e, fromX, fromY, 1, { slide: true });
    if (!e.dead && !e.downed && isHeavy(e)) { dealDamage(this, e, this.dice.int(1, 3), DAMAGE.PHYSICAL, null); e.mp = 0; this.float(e, 'Fell!', '#ffd27f'); }
    return true;
  }
  /** Shove t n metres straight away from the centre of cell (fx, fy). Ice is slippery: a shove from ice goes a metre further. */
  knockback(t, fx, fy, n, o = {}) {
    if (!o.slide && this.state.surfaces[this.map.idx(t.x, t.y)]?.type === SURFACE.ICE) n += 1;
    let [px, pz] = entPos(t);
    let dx = px - hx(fx, fy), dz = pz - hz(fx, fy);
    const L = Math.hypot(dx, dz);
    if (L < 1e-6) { dx = 1; dz = 0; } else { dx /= L; dz /= L; }
    for (let moved = 0; moved < n - 1e-9;) {
      const len = Math.min(0.2, n - moved);
      moved += len; px += dx * len; pz += dz * len;
      const [nx, ny] = worldToHex(px, pz);
      if (nx === t.x && ny === t.y) { this.place(t, nx, ny, px, pz); continue; }
      const rise = this.map.el(nx, ny) - this.map.el(t.x, t.y);
      const nt = this.map.tile(nx, ny), bridged = isBridge(this.state.surfaces[this.map.idx(nx, ny)] || /** @type {import('./types.js').Surface} */ ({}), nt);
      if ((nt === T.LAVA || nt === T.DEEP) && !bridged && !t.flying && Math.abs(rise) <= 1 && !crowded(this.map, this.index, nx, ny, t)) { // shoved into lava or deep water
        this.place(t, nx, ny, px, pz);
        plungeCreature(this, t);
        break;
      }
      if (!walkable(this.map, this.index, nx, ny) || rise > 1 || crowded(this.map, this.index, nx, ny, t)) {
        dealDamage(this, t, this.dice.int(2, 4), DAMAGE.PHYSICAL, null);
        this.float(t, 'Slammed!', '#ffd27f');
        break;
      }
      this.place(t, nx, ny, px, pz);
      if (rise < -1) { // shoved off a ledge
        dealDamage(this, t, this.dice.int(2, 3) * -rise, DAMAGE.PHYSICAL, null);
        this.float(t, 'Fell!', '#ffd27f');
        surfaceEffect(this, t, WHEN.ENTER);
        break;
      }
      surfaceEffect(this, t, WHEN.ENTER);
      if (t.dead || t.downed) break;
    }
    const r = this.rtOf(t.id); r.path = []; r.queued = null;
  }

  // ---------- combat ----------
  startCombat(enemyIds, firstId) {
    const S = this.state;
    const set = new Set();
    const live = (e) => e && e.kind === KIND.ENEMY && !e.dead;
    for (const id of enemyIds) this.activateEncounter(this.ent(id)?.grp);
    for (const id of enemyIds) if (live(this.ent(id))) set.add(id);
    if (!set.size) return;
    for (const id of [...set]) { const a = this.ent(id); for (const o of Object.values(S.entities)) if (live(o) && o.grp && o.grp !== a.grp && dist(o.x, o.y, a.x, a.y) <= 6) this.activateEncounter(o.grp); }
    const all = Object.values(S.entities).filter((e) => live(e) && !this.inCombat(e));
    for (const id of [...set]) {
      const a = this.ent(id);
      for (const o of all) if (o.grp === a.grp || dist(o.x, o.y, a.x, a.y) <= 6) set.add(o.id);
    }
    const newcomers = [...set].filter((id) => !S.combat || !S.combat.order.includes(id)).map((id) => this.ent(id));
    for (const e of newcomers) { e.ap = 0; e.mp = 0; const r = this.rtOf(e.id); r.path = []; r.queued = null; }
    if (S.combat) {
      for (const e of newcomers) { S.combat.order.push(e.id); this.log(`${e.name} joins the fight!`, TONE.BAD); }
      for (const p of this.players()) if (!this.inCombat(p)) S.combat.order.push(p.id);
      return;
    }
    const parts = [...this.players(), ...newcomers];
    const init = new Map(parts.map((e) => [e.id, e.id === firstId ? 999 : (e.attrs?.finesse || 3) * 2 + this.dice.int(0, 6)]));
    parts.sort((a, b) => init.get(b.id) - init.get(a.id));
    for (const p of parts) {
      p.ap = 0; p.mp = 0;
      const r = this.rtOf(p.id); r.path = []; r.queued = null;
    }
    S.combat = { order: parts.map((p) => p.id), idx: 0, round: 1, active: null };
    this.log('⚔ Combat begins!', TONE.BAD);
    this.fx({ type: FX.BANNER, text: 'Combat!' });
    this.startTurn(0);
  }

  startTurn(idx) {
    const c = this.state.combat;
    if (!c) return;
    c.idx = idx;
    const e = this.ent(c.order[idx]);
    c.active = e?.id || null;
    if (!e || e.dead || e.downed || (e.kind === KIND.PLAYER && !e.online)) {
      // skip silently (offline players lose their turn)
      return this.later(e && e.kind === KIND.PLAYER && !e.online ? 300 : 0, () => { if (this.state.combat === c && c.active === (e?.id || null)) this.nextTurn(); });
    }
    e.ap = Math.min(maxAp(e), e.ap + apRegen(e) - (e.st.chilled ? 1 : 0));
    for (const sk of e.skills || []) if (sk.cd > 0) sk.cd--;
    // a stun/freeze applied since your last turn costs this turn; afterwards you are briefly Resolute
    const skip = e.st.frozen ? STATUS_ID.FROZEN : e.st.stunned ? STATUS_ID.STUNNED : null;
    tickStatuses(this, e);
    if (skip) { delete e.st.frozen; delete e.st.stunned; e.st.resolute = 2; }
    e.mp = moveRange(e); // after the statuses tick: Oiled halves your speed only while it lasts
    if (!e.floor && !e.dead && !e.downed) surfaceEffect(this, e, WHEN.TURN);
    const r = this.rtOf(e.id);
    r.aiSteps = 0; r.moved = 0; r.closing = false; r.waitEnd = false; r.botSteps = 0; r.banned = new Set();
    if (e.dead || e.downed) return this.later(600, () => this.endTurn(e.id));
    if (skip) {
      this.log(`${e.name} is ${skip} and loses the turn.`);
      this.float(e, 'Skip', '#ffe14d');
      return this.later(900, () => this.endTurn(e.id));
    }
    if (e.kind === KIND.ENEMY || this.botPlayers.has(e.id)) r.aiNext = this.now() + this.ms(PAUSE.begin);
  }
  endTurn(id) {
    const c = this.state.combat;
    if (!c || c.active !== id) return;
    const e = this.ent(id);
    if (e) e.mp = 0;
    this.nextTurn();
  }
  nextTurn() {
    const c = this.state.combat;
    if (!c) return;
    if (this.checkCombatEnd()) return;
    let idx = c.idx + 1;
    if (idx >= c.order.length) {
      idx = 0;
      c.round++;
      this.state.time += 1;
      for (const e of Object.values(this.state.entities)) {
        if (e.kind !== KIND.NPC || !e.vulnerable || e.dead) continue;
        tickStatuses(this, e);
        if (!e.dead && !e.floor) surfaceEffect(this, e, WHEN.TURN);
      }
      tickSurfaces(this);
      // prune the dead
      c.order = c.order.filter((id) => { const e = this.ent(id); return e && !(e.kind === KIND.ENEMY && e.dead); });
      if (this.checkCombatEnd()) return;
    }
    this.startTurn(idx);
  }
  checkCombatEnd() {
    const c = this.state.combat;
    if (!c) return true;
    const ents = c.order.map((id) => this.ent(id)).filter(Boolean);
    const foes = ents.filter((e) => e.kind === KIND.ENEMY && !e.dead);
    const friends = ents.filter((e) => e.kind === KIND.PLAYER && !e.downed);
    if (foes.length && friends.length) return false;
    this.lastRounds = c.round;
    this.state.combat = null;
    if (!foes.length) {
      this.log('✦ Victory! The fight is over.', TONE.GOOD);
      this.fx({ type: FX.BANNER, text: 'Victory' });
      for (const p of this.players()) if (p.downed) { p.downed = false; p.hp = Math.max(1, Math.floor(p.maxHp * 0.25)); this.log(`${p.name} staggers back up.`); }
    } else {
      this.log('☠ The party has fallen... You wake up in the village.', TONE.BAD);
      this.fx({ type: FX.BANNER, text: 'Defeated' });
      for (const p of this.players()) {
        const sp = this.freeTileNear(this.state.spawn.x, this.state.spawn.y);
        this.place(p, sp[0], sp[1]);
        p.floor = 0;
        p.downed = false; p.st = {}; p.hp = Math.ceil(p.maxHp / 2);
      }
      for (const e of foes) { e.hp = e.maxHp; e.st = {}; this.place(e, e.hx, e.hy); }
    }
    for (const e of ents) { e.ap = 0; e.mp = 0; }
    this.lastRound = this.now();
    if (foes.length) this.questEvent(EVENT.PARTY_WIPED, (this.levelDocument?.definition || LEVELS[this.state.level]).id, { data: { round: c.round } });
    return true;
  }
  spendAp(pid, e, n) {
    if (!this.inCombat(e)) return true;
    if (e.ap < n) { this.tell(pid, `Not enough AP (need ${n}).`); return false; }
    e.ap -= n;
    return true;
  }

  // ---------- attacks & skills ----------
  /** Roll to hit a creature; light, finesse and statuses all count. Returns true on hit. */
  rollHit(e, t, kind, what) {
    if (!t || !isCreature(t) || t.kind === KIND.NPC) return true;
    const h = hitChance(this.state, this.map, e, t, kind);
    const r = this.dice.next() * 100;
    if (r < h.chance) return true;
    this.float(t, 'Miss', '#c9c9c9');
    this.log(`${e.name}'s ${what} misses ${t.name} (${h.chance}% to hit${h.light < 2 ? ', target in ' + (h.light ? 'dim light' : 'darkness') : ''}).`, TONE.SYS);
    return false;
  }
  /**
   * Carries out an ability of data/casts.js: tells the renderer that it begins, and applies its rules with `land()` once the
   * wind-up and the flight are over. Until then the creature does nothing else, and a player's next orders wait for it.
   * `at`: { x, y, target, r (metres), c (colour) }, by default the creature's own cell.
   */
  perform(e, id, /** @type {{ x?: number, y?: number, target?: any, r?: number, c?: string }} */ { x = e.x, y = e.y, target, r, c }, land) {
    const { windup, flight } = castTiming(id, dist(e.x, e.y, x, y)), wait = this.ms(windup + flight);
    const f = { id, by: e.id, to: target?.id, fx: e.x, fy: e.y, tx: x, ty: y, r, c };
    this.fx({ type: FX.CAST, ...f, windup: this.ms(windup), flight: this.ms(flight) });
    const impact = () => {
      if (e.kind === KIND.PLAYER) this.actor = e;
      this.fx({ type: FX.IMPACT, ...f });
      this.ability = id; // whoever is hurt by it reacts in its way
      try { land(); } finally { this.ability = undefined; }
    };
    if (this.headless || !wait) return impact();
    const rt = this.rtOf(e.id);
    rt.path = []; rt.queued = null;
    rt.casting = true;
    this.later(windup + flight, () => {
      rt.casting = false;
      rt.aiNext = Math.max(rt.aiNext, this.now() + this.ms(PAUSE.blow)); // let the blow be seen before the next one
      const orders = rt.orders?.splice(0);
      if (orders?.length) this.later(0, () => { for (const a of orders) this.handleAction(e.pid, a); });
      if (this.ent(e.id) === e) impact();
    });
  }
  /** The colour of what this creature's weapon shoots. */
  shotColor(e) { return ELEMENT_COLOR[ammoOf(e)?.d?.coat] || weaponOf(e).proj; }
  /** A basic attack, from the wind-up to the blow. */
  weaponAttack(e, t) {
    const w = weaponOf(e);
    this.perform(e, w.ammo ? 'shot' : w.ranged ? 'spark' : 'strike', { x: t.x, y: t.y, target: t, c: this.shotColor(e) }, () => {
      if (!t.dead && this.ent(t.id)) this.weaponStrike(e, t, 1);
    });
  }
  /** The rules of one blow or shot with the weapon in hand, at the moment it lands. */
  weaponStrike(e, t, mult) {
    const w = weaponOf(e);
    let ammo = null;
    if (w.ammo) {
      ammo = ammoOf(e);
      if (!ammo) { this.float(e, 'No arrows!', '#f66'); return 'Out of arrows'; }
      ammo.q--;
      if (ammo.q <= 0) e.inv.splice(e.inv.indexOf(ammo), 1);
    }
    if (!this.rollHit(e, t, w.ranged ? ATTACK.RANGED : ATTACK.MELEE, mult > 1 ? 'aimed shot' : w.n || 'attack')) return null;
    const crit = this.dice.chance(critChance(e) + (w.crit || 0) / 100);
    const dmg = Math.round((this.dice.roll(w.dmg) + (w.stack?.d?.temp || 0)) * statMult(e, w.stat) * mult);
    dealDamage(this, t, dmg, w.type || DAMAGE.PHYSICAL, e, { crit, noStatus: !w.el });
    if (w.el) applyElement(this, t.x, t.y, w.el, { src: e });
    const coat = ammo?.d?.coat || w.stack?.d?.coat;
    if (coat && !t.dead) {
      if (coat === COATING.OIL) { if (isCreature(t)) addStatus(this, t, STATUS_ID.OILED, 2); }
      else strike(this, e, t.x, t.y, coat, () => this.dice.int(2, 4), { targets: [t], riders: false, tile: coat === COATING.POISON ? false : undefined });
      if (!ammo && w.stack?.d) { w.stack.d.ch--; if (w.stack.d.ch <= 0) delete w.stack.d; }
    }
    return null;
  }
  attack(pid, e, t, a = {}) {
    if (!t || t.dead || t.gone) return this.tell(pid, 'Invalid target.');
    const destructible = t.kind === KIND.OBJECT && OBJECTS[t.type]?.destructible;
    if (!destructible && t.kind !== KIND.ENEMY) return this.tell(pid, "You can't attack that.");
    if (t.kind === KIND.ENEMY && !this.inCombat(e)) {
      this.startCombat([t.id], e.id);
      if (!this.inCombat(e) || this.state.combat.active !== e.id) return;
    }
    const w = weaponOf(e);
    if (!this.approach(pid, e, { ...a, type: ACTION.ATTACK, target: t.id }, t.x, t.y, w.range, w.ap, w.range > 1)) return;
    if (w.ammo && !e.inv.some((s) => s.id === w.ammo)) return this.tell(pid, 'Out of arrows! Craft some (stick + feather + flint).');
    if (!this.spendAp(pid, e, w.ap)) return;
    this.weaponAttack(e, t);
  }
  /** Uses a skill, from the wind-up to the moment it lands. */
  castSkill(e, sk, args) {
    const s = SKILLS[sk.id], { target } = args, self = s.target === AIM.SELF;
    if (e.kind === KIND.ENEMY) e.ap -= s.ap;
    sk.cd = s.cd;
    this.log(`${e.name} uses ${s.n}.`, TONE.SKILL);
    const at = self ? {} : { x: target?.x ?? args.x, y: target?.y ?? args.y, target };
    if (s.target === AIM.TILE && args.x != null) { at.x = args.x; at.y = args.y; }
    this.perform(e, s.id, { ...at, r: s.aoe, c: s.damageType === DAMAGE.WEAPON ? this.shotColor(e) : undefined }, () => {
      const res = this.resolveSkill(e, s, args);
      if (e.kind === KIND.PLAYER) this.questEvent(EVENT.SKILL_CAST, s.id, { actor: e });
      if (typeof res === 'string') this.tell(e.pid, res);
    });
  }
  /** The rules of a skill at the moment it lands: whether it hits, and what it does. Returns why nothing happened, if so. */
  resolveSkill(e, s, args) {
    if (args.target && (args.target.dead || !this.ent(args.target.id))) { // gone while the skill was on its way
      if (s.target !== AIM.TILE) return null;
      args = { ...args, target: null };
    }
    let miss = false;
    if (s.attack) {
      const tgt = args.target && isCreature(args.target) ? args.target : this.creaturesAt(args.x, args.y)[0];
      if (tgt && this.hostile(e, tgt)) miss = !this.rollHit(e, tgt, ATTACK.SPELL, s.n);
    }
    return s.cast(this, e, { ...args, miss });
  }
  cmdSkill(pid, e, a) {
    const sk = e.skills.find((s) => s.id === a.id);
    if (!sk) return this.tell(pid, "You don't know that skill.");
    const s = SKILLS[a.id];
    const target = a.target ? this.ent(a.target) : null;
    const losFn = (x0, y0, x1, y1) => los(this.map, this.index, x0, y0, x1, y1);
    const err = skillError(this.state, this.map, this.index, e, sk, { x: a.x, y: a.y, target }, losFn);
    if (err) return this.tell(pid, err);
    if (!this.inCombat(e)) {
      let foes = [];
      if (target?.kind === KIND.ENEMY) foes = [target];
      else if (s.target === AIM.TILE) foes = this.creaturesAt(a.x, a.y).filter((c) => c.kind === KIND.ENEMY);
      else if (s.id === SKILL.CLEAVE) for (const [cx, cy] of circleTiles(e.x, e.y, 1)) foes.push(...this.creaturesAt(cx, cy).filter((c) => c.kind === KIND.ENEMY));
      if (foes.length && s.id !== SKILL.RAIN) {
        this.startCombat(foes.map((f) => f.id), e.id);
        if (this.state.combat?.active !== e.id) return;
      }
    }
    if (!this.spendAp(pid, e, s.ap)) return;
    this.castSkill(e, sk, { x: a.x, y: a.y, target });
  }
  cmdThrow(pid, e, a) {
    const s = stackAt(e, a.ref);
    if (!s || String(a.ref).startsWith('eq:')) return this.tell(pid, 'Pick an item from your bags to throw.');
    if (!this.map.inb(a.x, a.y)) return;
    const range = throwRange(e);
    if (dist(e.x, e.y, a.x, a.y) > range) {
      if (this.inCombat(e)) return this.tell(pid, `Out of throwing range (${range}).`);
      if (!this.approach(pid, e, a, a.x, a.y, range)) return;
    }
    if (!this.inCombat(e)) {
      const r = ITEMS[s.id].throw?.r || 0;
      const foes = [];
      for (const [cx, cy] of circleTiles(a.x, a.y, r)) foes.push(...this.creaturesAt(cx, cy).filter((c) => c.kind === KIND.ENEMY));
      if (foes.length) { this.startCombat(foes.map((f) => f.id), e.id); if (this.state.combat?.active !== e.id) return; }
    }
    if (!this.spendAp(pid, e, throwAp(e))) return;
    const item = takeFromSlot(e, +a.ref, 1);
    this.log(`${e.name} throws ${itemName(item)}.`);
    this.resolveThrow(e, item, a.x, a.y);
  }
  resolveThrow(e, item, x, y) {
    const def = ITEMS[item.id];
    const t = def.throw;
    this.perform(e, t ? 'throw' : 'toss', { x, y, r: t?.r, c: def.c }, () => {
      if (t) {
        if (t.explosion) explosion(this, x, y, t.r, t.dmg, t.type, e);
        else if (t.dmg) {
          for (const [ax, ay] of circleTiles(x, y, t.r || 0)) {
            for (const o of this.objectsAt(ax, ay)) if (OBJECTS[o.type]?.destructible) damageObject(this, o, this.dice.roll(t.dmg), t.type, e);
            // a damaging element-throw (flask of spirits) strikes tile by tile; plain throws only hurt
            strike(this, e, ax, ay, t.el || t.type, () => this.dice.roll(t.dmg), { type: t.type, noStatus: !!t.el, riders: false, tile: t.el ? { ignite: true } : false });
          }
        }
        if (t.liquid) spill(this, x, y, t.liquid, { r: t.r, vol: t.vol ?? 1, ql: item.d?.ql, src: e });
        if (t.el && !t.dmg) applyArea(this, x, y, t.r, t.el, { ignite: true, src: e });
        if (t.heal) for (const [ax, ay] of circleTiles(x, y, t.r)) for (const c of this.creaturesAt(ax, ay)) heal(this, c, this.dice.roll(t.heal));
        if (t.heal) for (const p of this.players()) if (p.downed && dist(p.x, p.y, x, y) <= t.r) heal(this, p, this.dice.roll(t.heal), false, e);
      } else {
        const c = this.creaturesAt(x, y)[0];
        if (c) dealDamage(this, c, this.dice.roll(def.throwDmg || [1, 1]), DAMAGE.PHYSICAL, e);
        for (const o of this.objectsAt(x, y)) if (OBJECTS[o.type]?.destructible) damageObject(this, o, this.dice.roll(def.throwDmg || [1, 1]), DAMAGE.PHYSICAL, e);
        const [px, py] = walkable(this.map, this.index, x, y) ? [x, y] : [e.x, e.y];
        this.dropItems(px, py, [item]);
      }
    });
  }

  // ---------- action dispatch ----------
  handleAction(pid, a) {
    const pl = this.state.players[pid];
    if (!pl || !a || typeof a !== 'object') return;
    const e = this.ent(pl.eid);
    if (!e) return;
    try { this.act(pid, e, a); }
    catch (err) { console.error(err); this.tell(pid, 'Error: ' + /** @type {Error} */ (err).message); }
    if (this.pendingAggro.size) { const ids = [...this.pendingAggro]; this.pendingAggro.clear(); this.startCombat(ids); }
    this.checkCombatEnd();
    talksFor(this.state).tidy(this);
  }
  act(pid, e, a) {
    switch (a.type) {
      case ACTION.CHAT: {
        const text = String(a.text || '').slice(0, 200).trim();
        if (text) this.log(`${e.name}: ${text}`, TONE.CHAT);
        return;
      }
      case ACTION.ALLOCATE:
        if (e.pts > 0 && ATTRS[a.attr]) {
          e.attrs[a.attr]++; e.pts--;
          const m = maxHp(e);
          e.hp += m - e.maxHp; e.maxHp = m;
        }
        return;
      case ACTION.LEARN_TELEKINESIS:
        if (!e.telekinesis && e.pts > 0) { e.pts--; e.telekinesis = true; this.log(`${e.name} learns Telekinesis.`); }
        return;
      case ACTION.SWAP: {
        const i = +a.from, j = +a.to;
        if (e.inv[i] && j >= 0 && j < e.inv.length) [e.inv[i], e.inv[j]] = [e.inv[j], e.inv[i]];
        return;
      }
      case ACTION.PING: this.fx({ type: FX.PING, x: a.x, y: a.y, c: e.color }); return;
      case ACTION.TALK: return talksFor(this.state).act(this, e, a);
    }
    if (e.downed) return this.tell(pid, 'You are down! An ally can revive you with a healing potion or Mend.');
    const r = this.rtOf(e.id);
    const combat = this.inCombat(e);
    if (combat) {
      if (this.state.combat.active !== e.id) return this.tell(pid, "It's not your turn.");
      if (r.path.length && a.type !== ACTION.END_TURN) return this.tell(pid, 'Wait until you finish moving.');
      if ((e.st.frozen || e.st.stunned) && a.type !== ACTION.END_TURN) return;
    }
    if (r.casting) { // an order given meanwhile is carried out right after
      if (a.ref != null || a.refs) return this.tell(pid, 'Wait until your attack lands.'); // (it may use up an item, and the places in the bags shift)
      r.orders ||= [];
      if (r.orders.length < 4) r.orders.push(a);
      return;
    }
    if (e.floor && [ACTION.ATTACK, ACTION.SKILL, ACTION.THROW, ACTION.APPLY].includes(a.type)) return this.tell(pid, 'Cannot target another floor.');
    if (a.target && this.ent(a.target)?.floor && !e.floor) return this.tell(pid, 'Target is on another floor.');
    this.actor = e; // who gets the credit for any reaction this action sets off
    switch (a.type) {
      case ACTION.MOVE: return this.cmdMove(pid, e, a);
      case ACTION.JUMP: return this.cmdJump(pid, e, a);
      case ACTION.PUSH_OBJECT: return this.cmdObjectMove(pid, e, a, false);
      case ACTION.DRAG_OBJECT: return this.cmdObjectMove(pid, e, a, false, true);
      case ACTION.THROW_OBJECT: return this.cmdObjectMove(pid, e, a, true);
      case ACTION.ATTACK: return this.attack(pid, e, this.ent(a.target), a);
      case ACTION.SKILL: return this.cmdSkill(pid, e, a);
      case ACTION.THROW: return this.cmdThrow(pid, e, a);
      case ACTION.USE: {
        const s = stackAt(e, a.ref);
        if (!s || !ITEMS[s.id].use) return this.tell(pid, "That can't be used like that.");
        if (!this.spendAp(pid, e, 1)) return;
        useConsumable(this, e, s);
        return;
      }
      case ACTION.APPLY: {
        const s = stackAt(e, a.ref);
        if (!s) return;
        const t = a.target ? this.ent(a.target) : null;
        const x = t ? t.x : a.x, y = t ? t.y : a.y;
        const rules = applyRulesFor(this.state, this.map, e, s, t, x, y);
        const rule = a.rule ? rules.find((q) => q.id === a.rule) : rules[0];
        if (!rule) return this.tell(pid, `Using ${ITEMS[s.id].n} there does nothing.`);
        if (!this.approach(pid, e, a, x, y, 1, 1)) return;
        if (!this.spendAp(pid, e, 1)) return;
        const msg = rule.run(this, makeCtx(this.state, this.map, e, s, t, x, y));
        if (msg) this.log(msg);
        return;
      }
      case ACTION.INTERACT: {
        const t = this.ent(a.target);
        if (!t) return;
        if (e.floor) return this.tell(pid, 'That is on another floor.');
        const opts = defaultOptions(this.state, e, t);
        const opt = a.opt || opts[0]?.id;
        if (!opt) return this.tell(pid, 'Nothing to do here.');
        if (!opts.some((option) => option.id === opt)) return this.tell(pid, 'That interaction is no longer available.');
        if (isQuestAction(opt)) {
          if (this.state.combat) return this.tell(pid, 'Deal with the fight first.');
          if (!this.approach(pid, e, { ...a, opt }, t.x, t.y, 1, 0, true)) return;
          return talksFor(this.state).tell(this, e, t, performQuestAction(this, pid, e, t, opt));
        }
        if (opt === OPTION.ATTACK) return this.attack(pid, e, t, a);
        if (opt === OPTION.SMASH && combat) return this.attack(pid, e, t, a);
        if (!this.approach(pid, e, a, t.x, t.y, 1, opt === OPTION.OPEN || opt === OPTION.GATHER ? 1 : 0, opt === OPTION.TALK)) return;
        return runDefault(this, pid, e, t, opt);
      }
      case ACTION.COMBINE: return doCombine(this, pid, e, (a.refs || []).slice(0, 3));
      case ACTION.CRAFT: return craftRecipe(this, pid, e, a.recipe);
      case ACTION.EQUIP: return this.cmdEquip(pid, e, a);
      case ACTION.UNEQUIP: {
        const s = e.eq[a.slot];
        if (!s) return;
        if (!this.spendAp(pid, e, 1)) return;
        e.eq[a.slot] = null;
        if (addItem(e, s.id, 1, s.d)) this.dropItems(e.x, e.y, [s]);
        return;
      }
      case ACTION.DROP: {
        const it = takeFromSlot(e, +a.ref, a.all ? 9999 : 1);
        if (it) { this.dropItems(e.x, e.y, [it]); }
        return;
      }
      case ACTION.TAKE: return this.cmdTake(pid, e, a);
      case ACTION.GIVE: {
        const t = this.ent(a.to);
        if (!t || t.kind !== KIND.PLAYER || t === e) return;
        if (dist(e.x, e.y, t.x, t.y) > 6) return this.tell(pid, 'Too far away to hand that over.');
        const it = takeFromSlot(e, +a.ref, 9999);
        if (!it) return;
        const left = addItem(t, it.id, it.q, it.d);
        if (left) this.dropItems(t.x, t.y, [{ ...it, q: left }]);
        this.log(`${e.name} gives ${it.q > 1 ? it.q + '× ' : ''}${itemName(it)} to ${t.name}.`);
        if (left < it.q) this.questEvent(EVENT.ITEM_TRANSFERRED, it.id, { actor: e, quantity: it.q - left, data: { recipientId: t.id } });
        return;
      }
      case ACTION.BUY: {
        const npc = this.ent(a.npc);
        if (npc?.type !== NPC.MERCHANT || dist(npc.x, npc.y, e.x, e.y) > 2) return this.tell(pid, 'Get closer to the merchant.');
        const entry = SHOP.find(([id]) => id === a.id);
        if (!entry) return;
        const q = clamp(Math.trunc(+a.q) || 1, 1, 20), cost = entry[1] * q;
        if (!this.payGold(e, cost)) return this.tell(pid, `Not enough gold (${cost}).`);
        const left = addItem(e, a.id, q);
        if (left) this.dropItems(e.x, e.y, [{ id: a.id, q: left }]);
        this.log(`${e.name} buys ${q > 1 ? q + '× ' : ''}${ITEMS[a.id].n}.`);
        this.questEvent(EVENT.ITEM_PURCHASED, a.id, { actor: e, quantity: q, data: { cost, merchantId: npc.id } });
        return;
      }
      case ACTION.SELL: {
        const npc = this.ent(a.npc);
        if (npc?.type !== NPC.MERCHANT || dist(npc.x, npc.y, e.x, e.y) > 2) return this.tell(pid, 'Get closer to the merchant.');
        const s = e.inv[+a.ref];
        if (!s || s.id === ITEM.GOLD) return;
        const it = takeFromSlot(e, +a.ref, a.all ? 9999 : 1);
        addItem(e, ITEM.GOLD, sellPrice(it.id) * it.q);
        return;
      }
      case ACTION.END_TURN: if (combat) this.endTurn(e.id); return;
      case ACTION.STOP: r.path = []; r.queued = null; return;
    }
  }
  payGold(e, n) {
    const have = e.inv.reduce((a, s) => a + (s.id === ITEM.GOLD ? s.q : 0), 0);
    if (have < n) return false;
    let left = n;
    for (const s of e.inv) if (s.id === ITEM.GOLD && left) { const k = Math.min(s.q, left); s.q -= k; left -= k; }
    e.inv = e.inv.filter((s) => s.q > 0);
    return true;
  }
  upperMap() {
    if (!this._upperMap || this._upperSource !== this.map) {
      this._upperSource = this.map;
      this._upperMap = new WorldMap(this.map.W, this.map.H, this.map.tiles, this.map.elev);
      /** @type {any} */ (this._upperMap).level = 1;
      buildIndex({ entities: {}, levelInfo: this.state.levelInfo }, this._upperMap);
    }
    return this._upperMap;
  }
  // Jump across a short gap or low obstacle, without bypassing walls or steep terrain.
  cmdJump(pid, e, a) {
    if (e.floor) return this.tell(pid, 'Use the stairs to leave this floor.');
    const { x, y } = a;
    if (!Number.isInteger(x) || !Number.isInteger(y) || !this.map.inb(x, y)) return;
    const [wx, wz] = entPos(e);
    const n = Math.hypot(hx(x, y) - wx, hz(x, y) - wz) / CELL, index = this.index;
    if (n < 2 - 1e-6 || n > 4 + 1e-6) return this.tell(pid, 'Jump to a spot between 1 and 2 metres away.');
    if (!walkable(this.map, index, x, y) || crowded(this.map, index, x, y, e)) return this.tell(pid, 'There is no room to land.');
    const sg = stairGeom(this.state.levelInfo);
    if (sg && (onFlight(sg, hx(x, y), hz(x, y)) || onFlight(sg, wx, wz))) return this.tell(pid, "You can't jump on or off the stairs.");
    const startHeight = this.map.el(e.x, e.y);
    if (Math.abs(this.map.el(x, y) - startHeight) > 1) return this.tell(pid, 'That landing is too steep.');
    for (const [cx, cy] of hexLine(e.x, e.y, x, y).slice(1, -1)) {
      const tile = this.map.tile(cx, cy);
      const blockers = index.at.get(this.map.idx(cx, cy)) || [];
      if (tile === T.WALL || tile === T.MOUNTAIN || this.map.el(cx, cy) > startHeight + 1 ||
          blockers.some(t => blocks(t) && !(/** @type {any} */ (rowOf(t)).movable)))
        return this.tell(pid, 'That obstacle is too high to jump.');
    }
    if (this.inCombat(e)) {
      if (n > this.moveBudget(e) + 1e-6) return this.tell(pid, 'Not enough movement to jump.');
      this.payMove(e, n);
    }
    const r = this.rtOf(e.id); r.path = []; r.queued = null;
    this.place(e, x, y);
    this.float(e, 'Jump!', '#ffe09a');
    surfaceEffect(this, e, WHEN.ENTER);
    this.log(`${e.name} jumps across.`);
  }
  cmdObjectMove(pid, e, a, throwing, dragging = false) {
    if (e.floor) return this.tell(pid, 'That is on another floor.');
    const t = this.ent(a.target);
    if (!t || t.kind !== KIND.OBJECT || !OBJECTS[t.type]?.movable) return this.tell(pid, 'That object cannot be moved.');
    const reach = objectReach(e);
    if (dist(e.x, e.y, t.x, t.y) > reach) return this.tell(pid, `Object is out of reach (${reach} m).`);
    if (!los(this.map, this.index, e.x, e.y, t.x, t.y)) return this.tell(pid, 'The object is out of sight.');
    let x, y;
    if (throwing || dragging) {
      x = a.x; y = a.y;
      if (!Number.isInteger(x) || !Number.isInteger(y) || !this.map.inb(x, y)) return;
    } else [x, y] = stepAway(t.x, t.y, e.x, e.y);
    const distance = dist(t.x, t.y, x, y);
    if (!distance) return;
    if (throwing && distance > objectThrowRange(e)) return this.tell(pid, `Throw is out of range (${objectThrowRange(e)} m from the object).`);
    if (dragging && dist(e.x, e.y, x, y) > reach) return this.tell(pid, `Destination is out of reach (${reach} m).`);
    if (throwing && !los(this.map, this.index, t.x, t.y, x, y)) return this.tell(pid, 'The throw is blocked.');
    if (!walkable(this.map, this.index, x, y) || crowded(this.map, this.index, x, y, null) ||
        Math.abs(this.map.el(x, y) - this.map.el(t.x, t.y)) > 1)
      return this.tell(pid, 'There is no clear, level space for it there.');
    if (!throwing) {
      let px = t.x, py = t.y;
      for (const [cx, cy] of hexLine(t.x, t.y, x, y).slice(1)) {
        if (!walkable(this.map, this.index, cx, cy) || crowded(this.map, this.index, cx, cy, null) || Math.abs(this.map.el(cx, cy) - this.map.el(px, py)) > 1)
          return this.tell(pid, 'The object cannot move through that space.');
        px = cx; py = cy;
      }
    }
    if (!this.spendAp(pid, e, throwing ? objectThrowAp(e) : 1)) return;
    const ox = t.x, oy = t.y;
    this.place(t, x, y);
    if (throwing) this.fx({ type: FX.THROW, fx: ox, fy: oy, tx: x, ty: y, c: '#b98650', ms: 350 });
    this.log(`${e.name} ${throwing ? 'throws' : dragging ? 'moves' : 'pushes'} the ${t.type}.`);
  }
  cmdMove(pid, e, a) {
    if (e.st?.rooted) return this.tell(pid, 'You are rooted in place!');
    const { x, y } = a;
    const info = this.state.levelInfo, g = stairGeom(info);
    const head = !e.floor && isHead(info, x, y); // upstairs, beyond the top of the flight: reached by climbing it
    if (!head && !walkable(e.floor ? this.upperMap() : this.map, this.index, x, y)) return this.tell(pid, "Can't walk there.");
    const combat = this.inCombat(e);
    let next = null; // heading off the upper floor: walk down the stairs first, then carry on from the foot of the flight
    let tx = x, ty = y;
    if (e.floor && upperCost(info, x, y) === Infinity) {
      if (!g || a._viaStairs) return this.tell(pid, 'Use the stairs to leave this floor.');
      next = { pid, a: { ...a, _viaStairs: true } };
      [tx, ty] = [g.cx - 1, g.cy]; // low enough on the flight to be back on the ground floor
    }
    const find = (px, py, strict) => this.pathTo(e, px, py, { cost: e.floor ? (cx, cy) => upperCost(info, cx, cy) : undefined, maxNodes: combat ? 3000 : 12000 }, strict);
    let goal = [tx, ty];
    // Standing on the flight, a spot beyond its head in the hall is upstairs: climb on rather than walk back down and round.
    const climb = !e.floor && g && !a._viaStairs && upperCost(info, x, y) !== Infinity && (head || (onFlight(g, ...entPos(e)) && hx(x, y) > g.xf && !onFlight(g, hx(x, y), hz(x, y))));
    let path = climb ? null : find(tx, ty);
    if (!path && !e.floor && g && !a._viaStairs && upperCost(info, x, y) !== Infinity) {
      goal = [g.cx + 2, g.cy];
      path = find(...goal);
      next = { pid, a: { ...a, _viaStairs: true } };
    }
    if (!path) return this.tell(pid, 'No path.');
    if (combat) {
      path = truncatePath(path, this.moveBudget(e));
      if (!path.length) return this.tell(pid, 'No movement left this turn.');
      this.payMove(e, path.steps);
    }
    this.startPath(e, path, next, combat ? null : () => find(goal[0], goal[1], true));
  }
  cmdEquip(pid, e, a) {
    const s = e.inv[+a.ref];
    if (!s) return;
    const def = ITEMS[s.id];
    if (!def.slot) return this.tell(pid, "That can't be equipped.");
    if (!this.spendAp(pid, e, 1)) return;
    const item = takeFromSlot(e, +a.ref, 1);
    const back = [];
    if (e.eq[def.slot]) back.push(e.eq[def.slot]);
    if (def.slot === SLOT.WEAPON && def.weapon.twoHanded && e.eq.offhand) { back.push(e.eq.offhand); e.eq.offhand = null; }
    if (def.slot === SLOT.OFFHAND && e.eq.weapon && ITEMS[e.eq.weapon.id].weapon.twoHanded) { back.push(e.eq.weapon); e.eq.weapon = null; }
    e.eq[def.slot] = item;
    for (const b of back) if (addItem(e, b.id, b.q, b.d)) this.dropItems(e.x, e.y, [b]);
    this.questEvent(EVENT.ITEM_EQUIPPED, item.id, { actor: e });
  }
  cmdTake(pid, e, a) {
    const t = this.ent(a.from);
    if (!t || !t.items) return;
    if (dist(t.x, t.y, e.x, e.y) > 1) return this.tell(pid, 'Too far away.');
    if (t.locked) return;
    const idxs = a.all ? t.items.map((_, i) => i) : [+a.idx];
    const collected = new Map();
    for (const i of idxs) {
      const it = t.items[i];
      if (!it) continue;
      const left = addItem(e, it.id, it.q, it.d);
      if (left < it.q) collected.set(it.id, (collected.get(it.id) || 0) + it.q - left);
      it.q = left;
      if (left) this.tell(pid, 'Your bags are full.');
    }
    t.items = t.items.filter((s) => s.q > 0);
    if (t.type === OBJECT.PILE && !t.items.length) this.removeEnt(t.id);
    for (const [id, quantity] of collected) this.questEvent(EVENT.ITEM_COLLECTED, id, { actor: e, quantity });
  }

  // ---------- main loop ----------
  tick(now = this.now()) {
    // timers
    if (this.timers.length) {
      const due = this.timers.filter((t) => t.at <= now);
      this.timers = this.timers.filter((t) => t.at > now);
      for (const t of due) { try { t.fn(); } catch (err) { console.error(err); } }
    }
    // movement
    const moved = new Set();
    for (const [id, r] of this.rt) {
      if (!r.path.length || now < r.next) continue;
      const e = this.ent(id);
      if (!e) { r.path = []; r.queued = null; continue; }
      const dt = Math.min(now - r.mt, this.ms(300));
      r.mt = now;
      moved.add(id);
      this.advance(e, r, dt);
      if (!r.path.length) r.aiNext = Math.max(r.aiNext, now + this.ms(PAUSE.arrive)); // come to a stand before the blow
    }
    for (const id of this.trailed) if (!moved.has(id)) { const e = this.ent(id); if (e) delete e.tr; this.trailed.delete(id); }
    for (const id of this.routed) if (!this.rt.get(id)?.path.length) { const e = this.ent(id); if (e) delete e.route; const r = this.rt.get(id); if (r) r.rtLen = 0; this.routed.delete(id); } // path cleared by a stop, a new order or a death
    // AI turn
    const c = this.state.combat;
    if (c) {
      const a = this.ent(c.active);
      // whoever's turn it is may die / go down / disconnect mid-turn: move on
      if (a && (a.dead || a.downed || (a.kind === KIND.PLAYER && !a.online))) {
        const r = this.rtOf(a.id);
        if (!r.waitEnd && !r.path.length) { r.waitEnd = true; this.later(400, () => this.endTurn(a.id)); }
      }
      const botPlayer = a && a.kind === KIND.PLAYER && this.botPlayers.has(a.id) && !a.downed && !a.st.frozen && !a.st.stunned;
      if (a && ((a.kind === KIND.ENEMY && !a.dead) || botPlayer)) {
        const r = this.rtOf(a.id);
        if (!r.path.length && !r.waitEnd && !r.casting && now >= r.aiNext) {
          let delay = null;
          try { delay = a.kind === KIND.ENEMY && this.enemyBrain !== BRAIN.SMART ? aiStep(this, a) : botStep(this, a); } catch (err) { console.error(err); }
          if (delay == null) { r.waitEnd = true; this.later(PAUSE.end, () => this.endTurn(a.id)); }
          else r.aiNext = now + this.ms(delay);
        }
      }
    }
    // aggro: enemies notice players
    {
      const ps = this.players().filter((p) => !p.downed && p.online);
      for (const e of Object.values(this.state.entities)) {
        if (e.kind !== KIND.ENEMY || e.dead || this.inCombat(e)) continue;
        const range = e.noticeRange ?? (ENEMIES[e.type].aggro || 5);
        for (const p of ps) if (dist(p.x, p.y, e.x, e.y) <= range && los(this.map, this.index, e.x, e.y, p.x, p.y)) { this.pendingAggro.add(e.id); break; }
      }
    }
    if (this.pendingAggro.size) { const ids = [...this.pendingAggro]; this.pendingAggro.clear(); this.startCombat(ids); }
    talksFor(this.state).tidy(this);
    // real-time rounds outside combat
    if (!this.state.combat && now - this.lastRound > this.ms(ROUND_MS)) {
      this.lastRound = now;
      this.realtimeRound();
    }
    // idle wandering
    if (now - this.lastWander > this.ms(1500)) {
      this.lastWander = now;
      for (const e of Object.values(this.state.entities)) {
        if (e.kind !== KIND.ENEMY || e.dead || e.stationary || this.inCombat(e) || !this.dice.chance(0.2)) continue;
        const r = this.rtOf(e.id);
        if (r.path.length) continue;
        const [tx, ty] = this.dice.cellNear(e.hx, e.hy, 3);
        if (!walkable(this.map, this.index, tx, ty)) continue;
        const p = findPath(this.map, this.index, e.x, e.y, tx, ty, { maxNodes: 200 });
        if (p && p.length && p.steps <= 12) this.startPath(e, p, null);
      }
    }
    if (this.state.combat) this.checkCombatEnd();
  }
  realtimeRound() {
    this.state.round++;
    this.state.time += 10;
    for (const e of Object.values(this.state.entities)) {
      if (!isDamageableCreature(e) || e.dead) continue;
      if (e.kind === KIND.PLAYER && e.downed) { e.downed = false; e.hp = 1; this.log(`${e.name} comes to.`); continue; }
      if (Object.keys(e.st).length) tickStatuses(this, e);
      if (!e.floor && !e.dead && !e.downed) surfaceEffect(this, e, WHEN.TURN);
      for (const sk of e.skills || []) if (sk.cd > 0) sk.cd--;
      if (e.kind === KIND.ENEMY && !e.dead && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + 2);
      if (e.kind === KIND.PLAYER && !e.downed && e.hp < e.maxHp && !e.st.burning && !e.st.poisoned) e.hp = Math.min(e.maxHp, e.hp + 1);
    }
    tickSurfaces(this);
    if (this.pendingAggro.size) { const ids = [...this.pendingAggro]; this.pendingAggro.clear(); this.startCombat(ids); }
  }
  /** Drain outbound queues (for the network layer). */
  drain() {
    const out = { log: this.outLog, fx: this.outFx, priv: this.outPriv };
    this.outLog = []; this.outFx = []; this.outPriv = [];
    return out;
  }
}
export { elementHit };
