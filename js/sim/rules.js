// Core interaction rules: statuses, surfaces & elements, damage, death.
// All functions take the host Game `G` and mutate authoritative state.
import { ITEM } from '../data/items.js';
import { BARREL, DAMAGE, ELEMENT, EVENT, KIND, LIQUID, STATUS_ID, WEATHER } from '../data/enums.js';
import { FX, GROUND_ID, REACTION, SURFACE, TONE, TRAP, WHEN } from './enums.js';
import { T, TILES } from '../data/tiles.js';
import { ENEMY, ENEMIES } from '../data/enemies.js';
import { OBJECT, OBJECTS, objName } from '../data/objects.js';
import { blocks } from '../data/blocking.js';
import { ri, chance, circleTiles, withinRange, dist, cellNear } from '../util.js';
import { neighbors, hx, hz, CELL, worldToHex, floodNear } from './hex.js';
import { CLASSES } from '../data/classes.js';
import { armorOf, armorMat, resistOf, maxHp, addItem } from './entities.js';
import { isCreature, isDamageableCreature, walkable, isBridge } from './map.js';
import { ELEMENT_COLOR } from './elements.js';
import { weatherAt, windAt, climate, windBias } from './weather.js';
import { FLOW, SLOPE, BURN_MIN, BURN_RATE, slopeCost, dryRate, DEFAULT_QL, clampQl, qualMult, qualName, reachOf, spreadRate, durScale, barrelVolume } from '../data/liquids.js';

// ---------------- statuses ----------------
export const STATUS = {
  wet: { n: 'Wet', c: '#4aa3df', d: 'Lightning damage +50%. Frost will freeze. Immune to burning.' },
  burning: { n: 'Burning', c: '#ff7b29', d: 'Takes fire damage each turn.' },
  chilled: { n: 'Chilled', c: '#9fd8ff', d: '-1 AP per turn. More frost freezes.' },
  frozen: { n: 'Frozen', c: '#e0f6ff', d: 'Cannot act. Physical hits shatter for +50%.' },
  shocked: { n: 'Shocked', c: '#f5e663', d: 'More lightning stuns.' },
  stunned: { n: 'Stunned', c: '#ffe14d', d: 'Cannot act.' },
  poisoned: { n: 'Poisoned', c: '#7bd34a', d: 'Takes poison damage each turn.' },
  oiled: { n: 'Oiled', c: '#9a7a45', d: 'Movement halved. Fire flares up.' },
  resolute: { n: 'Resolute', c: '#d9c3a0', d: 'Just shook off a stun or freeze: immune to both for now.' },
  rooted: { n: 'Rooted', c: '#7cc35a', d: 'Cannot move. Fire frees you; frost makes you brittle.' },
  singed: { n: 'Singed', c: '#b5651d', d: 'Scorched by flames: the next fire hit does 50% more.' },
  static: { n: 'Static', c: '#e8e27a', d: 'Charge is building. At 3 stacks it discharges into everyone adjacent.' },
  slippery: { n: 'Slippery', c: '#bfe3ff', d: 'Chance to lose your footing as you move.' },
  blinded: { n: 'Blinded', c: '#8a8a8a', d: '-25 to hit.' },
  corroded: { n: 'Corroded', c: '#a3b84a', d: 'Armour eaten away (-1 per stack). Repair at a lit forge or rest at a campfire.' },
  mired: { n: 'Mired', c: '#8a6a3a', d: 'Movement halved. Mud smothers flames.' },
  nightsight: { n: 'Nightsight', c: '#b48cff', d: 'Sees in the dark: darkness counts as dim, dim as lit.' },
};
const STATUS_IMMUNITY = { burning: DAMAGE.fire, chilled: DAMAGE.frost, frozen: DAMAGE.frost, shocked: DAMAGE.shock, poisoned: DAMAGE.poison };

export function addStatus(G, e, s, turns = 2, o = {}) {
  if (!isDamageableCreature(e) || e.dead) return;
  const imm = STATUS_IMMUNITY[s];
  if (imm && resistOf(e, imm) >= 100) return;
  const st = e.st;
  if (e.kind === KIND.enemy && ENEMIES[e.type]?.boss && (s === STATUS_ID.rooted || s === STATUS_ID.frozen || s === STATUS_ID.stunned)) turns = Math.min(turns, 1); // bosses shake off the worst of it
  switch (s) {
    case STATUS_ID.corroded:
      if (armorOf(e) <= 0) return;
      st.corroded = Math.min(3, (st.corroded || 0) + 1); G.float(e, 'Corroded', STATUS.corroded.c);
      return;
    case STATUS_ID.rooted: {
      if (e.flying) return;
      e.mp = 0; const r = G.rtOf(e.id); r.path = []; r.queued = null;
      break;
    }
    case STATUS_ID.burning:
      if (st.rooted) { delete st.rooted; G.float(e, 'Vines burn!', '#ffb347'); }
      if (st.wet) { delete st.wet; react(G, ELEMENT.fire, REACTION.steam, e.x, e.y); G.float(e, 'Sizzle', '#ddd'); return; }
      if (st.frozen) { delete st.frozen; G.float(e, 'Thawed', '#cdefff'); return; }
      if (st.oiled) {
        delete st.oiled; turns += 1;
        G.log(`${e.name}'s oil flares up!`, TONE.fire);
        dealDamage(G, e, ri(3, 5), DAMAGE.fire, null, { noStatus: true });
      }
      break;
    case STATUS_ID.wet:
      delete st.burning;
      if (e.eq?.offhand?.id === ITEM.lit_torch) { e.eq.offhand = { id: ITEM.torch, q: 1 }; G.log(`${e.name}'s torch sputters out.`); G.fx({ type: FX.puff, x: e.x, y: e.y }); }
      if (st.chilled) { delete st.chilled; s = STATUS_ID.frozen; turns = 1; }
      break;
    case STATUS_ID.chilled:
      delete st.burning;
      if (!o.noEscalate && (st.wet || st.chilled)) { delete st.wet; delete st.chilled; s = STATUS_ID.frozen; turns = 1; }
      break;
    case STATUS_ID.shocked:
      if (st.wet || st.shocked) { delete st.shocked; s = STATUS_ID.stunned; turns = 1; }
      break;
    case STATUS_ID.frozen:
      delete st.burning; delete st.wet;
      break;
  }
  if (s === STATUS_ID.frozen || s === STATUS_ID.stunned) {
    if (st.resolute) { G.float(e, 'Resisted', '#d9c3a0'); return; }
    if (!st[s]) G.float(e, STATUS[s].n + '!', STATUS[s].c);
    if (G.state.combat?.active === e.id) {
      // stunned/frozen mid-turn: the rest of this turn is lost (and the status is spent)
      st.resolute = 2;
      G.log(`${e.name} is ${s} and loses the rest of the turn.`);
      const r = G.rtOf(e.id); r.path = []; r.queued = null;
      G.later(500, () => G.endTurn(e.id));
      return;
    }
  }
  if (s === STATUS_ID.poisoned) {
    // how strong the poison is (a Virulent brew bites harder than a Weak one); the strongest dose wins while it lasts
    const pw = o.pw ?? 1;
    (e.stp ||= {}).poisoned = st.poisoned ? Math.max(e.stp.poisoned ?? 1, pw) : pw;
  }
  st[s] = Math.max(st[s] || 0, turns);
}

/** Damage-over-time and duration countdown; called at turn start (combat) or each realtime round. */
export function tickStatuses(G, e) {
  const st = e.st;
  if (st.burning) dealDamage(G, e, ri(3, 5), DAMAGE.fire, null, { noStatus: true, dot: true });
  if (st.poisoned && !e.dead && !e.downed) dealDamage(G, e, ri(2, 4) * (e.stp?.poisoned ?? 1), DAMAGE.poison, null, { noStatus: true, dot: true });
  for (const k of Object.keys(st)) {
    if (k === STATUS_ID.corroded) continue; // stacks, not turns: lasts until repaired
    st[k]--;
    if (st[k] <= 0) {
      delete st[k];
      if (k === STATUS_ID.poisoned) delete e.stp;
      if (k === STATUS_ID.static) delete e.sta;
      if (k === STATUS_ID.burning && resistOf(e, DAMAGE.fire) < 100) st.singed = 3; // the scorching lingers
    }
  }
}

const ELEMENT_STATUS = { fire: STATUS_ID.burning, frost: STATUS_ID.chilled, shock: STATUS_ID.shocked, poison: STATUS_ID.poisoned, water: STATUS_ID.wet, oil: STATUS_ID.oiled };
/** Shock builds charge; the third stack discharges into everyone adjacent (S6). */
function addStatic(G, e) {
  if (!isCreature(e) || e.dead || resistOf(e, DAMAGE.shock) >= 100) return;
  e.sta = (e.sta || 0) + 1;
  e.st.static = 3;
  if (e.sta < 3) { G.float(e, `Static ${e.sta}`, STATUS.static.c); return; }
  e.sta = 0; delete e.st.static;
  G.float(e, 'Discharge!', '#fff59a');
  G.fx({ type: FX.zap, tiles: circleTiles(e.x, e.y, 1) });
  for (const [x, y] of circleTiles(e.x, e.y, 1)) for (const c of G.creaturesAt(x, y)) if (c !== e) dealDamage(G, c, ri(3, 5), DAMAGE.shock, null, { noStatus: true });
}
export function elementHit(G, e, el, turns = 2) {
  if (el === ELEMENT.shock) addStatic(G, e);
  const s = ELEMENT_STATUS[el];
  if (s) addStatus(G, e, s, s === STATUS_ID.shocked || s === STATUS_ID.chilled ? 1 : turns);
}

// ---------------- surfaces ----------------
export const SURF = {
  water: { n: 'Water', c: 'rgba(70,150,225,0.5)' },
  blood: { n: 'Blood', c: 'rgba(150,20,25,0.55)' },
  oil: { n: 'Oil', c: 'rgba(45,32,16,0.75)' },
  poison: { n: 'Poison', c: 'rgba(100,205,60,0.5)' },
  fire: { n: 'Fire', c: 'rgba(255,110,30,0.45)' },
  ice: { n: 'Ice', c: 'rgba(205,238,255,0.75)' },
  steam: { n: 'Steam', c: 'rgba(235,240,245,0.4)' },
  smoke: { n: 'Smoke', c: 'rgba(60,60,60,0.6)' },
};
const BASE_WATER = Object.freeze({ type: SURFACE.water, t: -1, base: true });

/** Surface at tile key (works on any state + map; shallows are permanent water). */
export function surfaceAt(state, map, k) {
  const s = state.surfaces[k];
  if (s) return s;
  return map.tiles[k] === T.SHALLOW ? BASE_WATER : null;
}
export function surfaceName(s) {
  if (!s) return '';
  const q = s.ql != null && (s.type === SURFACE.poison || s.type === SURFACE.oil) ? ` (${qualName(s.ql)})` : '';
  return (s.e ? 'Electrified ' : '') + (s.type === SURFACE.poison && s.m ? 'Toxic Water' : SURF[s.type].n) + q;
}
/** Poison dissolved in a pool: still water as far as wading, conducting, freezing and boiling go. */
export const isToxicWater = (s) => s?.type === SURFACE.poison && !!s.m;

function setSurf(G, k, type, t, e = 0, extra = null) {
  const shallow = G.map.tiles[k] === T.SHALLOW;
  if (!type) {
    delete G.state.surfaces[k];
    return;
  }
  if (shallow && type === SURFACE.water && !e) { delete G.state.surfaces[k]; return; }
  const s = e ? { type, t, e } : { type, t };
  if (extra) Object.assign(s, extra);
  G.state.surfaces[k] = s;
}

const DUR = { water: 6, blood: 6, oil: 7, poison: 5, fire: 3, ice: 4, steam: 3, smoke: 4, crust: 5 };
const TOXIC_DUR = 8; // poison lingers longer dissolved in a pool than as a puddle
const round = (v, n) => Math.round(v * 10 ** n) / 10 ** n;
/** Rounds a surface lasts: base, stronger stuff lasts longer, and so do bigger spills (`ds` = durScale of the volume). */
const life = (base, pw = 1, ds = 1) => Math.max(1, Math.round(base * pw * ds));
/** Quality of a dose of liquid -> the fields it leaves on a surface (nothing for plain, standard stuff). */
function potencyOf(o) {
  const ql = o.ql != null ? clampQl(o.ql) : null;
  return { ql, pw: o.pw ?? (ql != null ? qualMult(ql) : 1) };
}
const potExtra = (pt) => (pt.ql != null ? { ql: pt.ql, pw: round(pt.pw, 2) } : pt.pw !== 1 ? { pw: round(pt.pw, 2) } : null);
/** How long a poisoning lasts for a given potency. */
export const poisonTurns = (pw = 1) => Math.max(1, Math.round(2 * pw));

function floodSame(G, x, y, pred, limit) {
  const { map, state } = G;
  // limits were set for 1 m tiles; cells are 0.6 m. Nearest first, so a big pool is taken as a circle
  return floodNear(x, y, (nx, ny) => pred(surfaceAt(state, map, map.idx(nx, ny))), { limit: limit * 4, inb: (a, b) => map.inb(a, b) });
}

/** Names a reaction in the log so players learn the combos (F1). */
const combo = (G, name, text, cls = '') => {
  const who = G.actor?.kind === KIND.player ? G.actor : null; // credit the player whose action set it off (G15)
  if (who) who.combos = (who.combos || 0) + 1;
  G.log(`✦ ${name}! ${text}${who ? ` (${who.name})` : ''}`, cls);
};
const CONGEAL_ROUNDS = 3; // frost stiffens oil for this long (R3)
const SMOKE_FIRE = 0.12, SMOKE_TREE = 0.5; // per round: a burning cell / tree puffs smoke onto a free neighbour (T2)
const sparkable = (ob) => ob.type === OBJECT.barrel && (ob.liquid === BARREL.oil || ob.liquid === BARREL.powder);

// ---------------- ground: longer-lived states of the terrain itself (state.ground[cell]) ----------------
// Surfaces are things lying on the ground; `ground` is the ground itself: scorched earth after a fire (permanent
// for the level) and mud where a puddle has dried (dries out after a while). One entry per cell: { type, t? }.
export const GROUND = {
  crater: { n: 'Crater', c: '#2a211a' },
  snow: { n: 'Snow', c: '#eef4f8' },
  rime: { n: 'Frozen Ground', c: '#cfe8f2' },
  scorch: { n: 'Scorched Ground', c: '#17120f' },
  mud: { n: 'Mud', c: '#7a5a34' },
  vines: { n: 'Thorny Vines', c: '#3f7d2c' },
  resin: { n: 'Resin', c: '#c98a2e' },
  gas: { n: 'Swamp Gas', c: '#8fbf6a' },
};
const VINE_ROUNDS = 8, RESIN_ROUNDS = 10;
const MUD_ROUNDS = 8;
const GRASS_FIRE = { [T.GRASS]: 0.18, [T.FOREST]: 0.22 }; // per burning neighbour per round (T1)
const GRASS_FIRE_CAP = 400; // burning cells at once; keeps a meadow fire from swallowing the level
export const groundAt = (state, k) => state.ground?.[k] || null;
export function setGround(G, k, type, t) {
  const g = (G.state.ground ||= {});
  if (!type) delete g[k]; else g[k] = t ? { type, t } : { type };
}
/** Grass and forest floor are fuel (until they are scorched or sodden). */
/** How readily the ground at a cell takes fire, per burning neighbour per round (0: not at all). Vines and resin burn like tinder. */
const GROUND_FUEL = { vines: 0.4, resin: 0.5 };
const fuelOf = (G, k) => { const g = groundAt(G.state, k); return g ? GROUND_FUEL[g.type] || 0 : GRASS_FIRE[G.map.tiles[k]] || 0; };
const isFuel = (G, k) => fuelOf(G, k) > 0;
/** Is there dry fuel at (x, y) that a spark could light (grass, forest floor, vines, resin; nothing lying on it)? */
export const canKindle = (G, x, y) => { const k = G.map.idx(x, y); return isFuel(G, k) && !G.state.surfaces[k]; };
/** Cells where fire will not spread by itself: the village hub and the area around campfires and forges (Part 5, Q4). */
function fireSafe(G) {
  const zones = [...(G.state.levelInfo?.safe || [])];
  for (const o of Object.values(G.state.entities)) if (o.kind === KIND.object && (o.type === OBJECT.campfire || o.type === OBJECT.forge)) zones.push([o.x, o.y, 3]);
  return (x, y) => zones.some(([zx, zy, r]) => dist(zx, zy, x, y) <= r);
}

const isWaterish = (s) => s && (s.type === SURFACE.water || s.type === SURFACE.blood || isToxicWater(s));

/** Pockets of swamp gas (H1): any flame or spark sets the whole connected pocket off in a rolling fireball. */
export function igniteGas(G, x, y, src) {
  const { map, state } = G, isGas = (a, b) => map.inb(a, b) && groundAt(state, map.idx(a, b))?.type === GROUND_ID.gas;
  if (!isGas(x, y)) return false;
  const cells = floodNear(x, y, isGas, { limit: 160 });
  for (const [cx, cy] of cells) setGround(G, map.idx(cx, cy), null);
  G.fx({ type: FX.boom, element: ELEMENT.explosion, variant: ELEMENT.fire, x, y, r: Math.min(3, 1 + cells.length / 25), c: '#9ae04a' });
  combo(G, 'Marsh Gas', 'the swamp gas ignites in a rolling fireball!', TONE.fire);
  const hit = new Set();
  for (const [cx, cy] of cells) {
    applyElement(G, cx, cy, ELEMENT.fire, { ignite: true, src });
    for (const [tx, ty] of circleTiles(cx, cy, 0.5)) for (const c of G.creaturesAt(tx, ty)) if (!hit.has(c.id)) { hit.add(c.id); dealDamage(G, c, ri(4, 8), DAMAGE.fire, src, {}); }
  }
  return true;
}

/**
 * Element-keyed visual event. `reaction` names what happened (steam, freeze, melt, ignite, explode, smother, blow, grow, shatter);
 * the renderer looks up ELEMENT_FX[element][reaction] and otherwise falls back to the generic fx named by `as`.
 */
export function react(G, element, reaction, x, y, o = {}) { G.fx({ type: FX.react, element, reaction, x, y, as: FX.puff, ...o }); }

/** Tells the quests about a surface reaction. `quantity` counts the affected cells. */
function questReaction(G, name, x, y, element, surface, src, quantity) {
  G.questEvent?.(EVENT.surface_reacted, name, { actor: src?.kind === KIND.player ? src : undefined, quantity, data: { x, y, element, surface } });
}

/**
 * Applies an element to a tile. Liquids (water, oil, poison, blood) create surfaces;
 * energies (fire, frost, shock) transform them. This is where the combo magic lives.
 */
export function applyElement(G, x, y, el, o = {}) {
  const { map, state } = G;
  if (!map.inb(x, y)) return;
  const tile = map.tile(x, y);
  if (tile === T.LAVA) { // cooling lava forms a crust you can cross for a few rounds; water boils off in a scalding burst (L1)
    const lk = map.idx(x, y), ls = state.surfaces[lk];
    if ((el === ELEMENT.frost || el === ELEMENT.water) && !ls) {
      state.surfaces[lk] = { type: SURFACE.crust, t: el === ELEMENT.frost ? DUR.crust + 2 : DUR.crust - 1 }; G.dirtyIndex = true; react(G, el, el === ELEMENT.frost ? REACTION.freeze : REACTION.steam, x, y);
      if (el === ELEMENT.water) for (const [nx, ny] of neighbors(x, y)) if (map.inb(nx, ny) && map.tilePass(nx, ny) && !state.surfaces[map.idx(nx, ny)]) state.surfaces[map.idx(nx, ny)] = { type: SURFACE.steam, t: DUR.steam };
      if (!G._crustLog || G._crustLog < state.round) { G._crustLog = state.round + 2; combo(G, 'Lava Crust', el === ELEMENT.frost ? 'the lava skins over with black crust; it will bear weight for a few rounds.' : 'the water flashes to steam and chills the lava into a thin crust.', el === ELEMENT.frost ? TONE.frost : TONE.fire); }
    } else if (el === ELEMENT.fire && ls?.type === SURFACE.crust) { ls.t = Math.min(ls.t, 1); }
    return;
  }
  if (TILES[tile].block) { // deep water: frost bridges it, fire and blasts take the bridge away again (M2)
    if (tile === T.DEEP) {
      const dk = map.idx(x, y), ds = state.surfaces[dk];
      if (el === ELEMENT.frost && !ds) { state.surfaces[dk] = { type: SURFACE.ice, t: DUR.ice + 3 }; G.dirtyIndex = true; react(G, ELEMENT.frost, REACTION.freeze, x, y); if (!G._bridgeLog || G._bridgeLog < G.state.round) { G._bridgeLog = G.state.round + 2; combo(G, 'Ice Bridge', 'the deep water freezes over; it will bear weight for a few rounds.', TONE.frost); } }
      else if (el === ELEMENT.fire && ds?.type === SURFACE.ice) { delete state.surfaces[dk]; G.dirtyIndex = true; react(G, ELEMENT.fire, REACTION.melt, x, y); }
    }
    return;
  }
  const k = map.idx(x, y);
  if ((el === ELEMENT.fire || el === ELEMENT.shock) && groundAt(state, k)?.type === GROUND_ID.gas && igniteGas(G, x, y, o.src)) return;
  const s = surfaceAt(state, map, k);
  const cur = s?.type || null;
  const here = () => G.creaturesAt(x, y);
  const signal = (name, quantity) => questReaction(G, name, x, y, el, cur, o.src, quantity);
  if (el === ELEMENT.fire && groundAt(state, k)?.type === GROUND_ID.snow) { setGround(G, k, null); react(G, ELEMENT.fire, REACTION.melt, x, y); if (!s) state.surfaces[k] = { type: SURFACE.water, t: 2 }; return; } // snow smothers the flame and melts

  switch (el) {
    case ELEMENT.water:
    case ELEMENT.blood:
      if (cur === SURFACE.fire) { setSurf(G, k, SURFACE.steam, DUR.steam); react(G, el, REACTION.steam, x, y); }
      else if (cur === SURFACE.smoke) setSurf(G, k, el, DUR[el]); // water knocks the smoke down
      else if (cur === SURFACE.ice || cur === SURFACE.oil) { /* water slides off */ }
      else if (isToxicWater(s)) { s.pw = Math.max(0.25, round((s.pw ?? 1) * 0.85, 2)); s.t = Math.max(s.t, life(DUR.water, 1, durScale(o.vol))); } // clean water dilutes it
      else if (cur === SURFACE.water || cur === SURFACE.blood) setSurf(G, k, cur, Math.max(s.t, life(DUR[cur], 1, durScale(o.vol))), s.e || 0);
      else setSurf(G, k, el, life(DUR[el], 1, durScale(o.vol)));
      for (const c of here()) addStatus(G, c, STATUS_ID.wet, 2);
      for (const ob of G.objectsAt(x, y)) if ((ob.type === OBJECT.campfire || ob.type === OBJECT.forge) && ob.lit) { ob.lit = false; G.log(`The ${OBJECTS[ob.type].n.toLowerCase()} is doused.`); }
      for (const ob of G.objectsAt(x, y)) if (ob.type === OBJECT.burning_tree) { ob.type = OBJECT.burnt_tree; delete ob.burn; }
      break;
    case ELEMENT.oil: {
      const pt = potencyOf(o);
      if (cur === SURFACE.fire) setSurf(G, k, SURFACE.fire, DUR.fire + 1);
      else if (cur !== SURFACE.ice) setSurf(G, k, SURFACE.oil, life(DUR.oil, 1, durScale(o.vol)), 0, potExtra(pt));
      for (const c of here()) addStatus(G, c, cur === SURFACE.fire ? STATUS_ID.burning : STATUS_ID.oiled, 2);
      break;
    }
    case ELEMENT.smoke:
      if (cur !== SURFACE.fire) setSurf(G, k, SURFACE.smoke, DUR.smoke);
      G.fx({ type: FX.puff, x, y });
      break;
    case ELEMENT.poison: {
      const pt = potencyOf(o), ds = durScale(o.vol);
      let pw = pt.pw;
      if (cur === SURFACE.fire) { poisonBlast(G, x, y, pw); setSurf(G, k, SURFACE.fire, DUR.fire); }
      else if (cur === SURFACE.water || isToxicWater(s)) {
        // poured into a pool it dissolves: the water stays water, only fouled, and the poison spreads through it
        if (cur === SURFACE.poison) pw = Math.max(pw, s.pw ?? 1);
        setSurf(G, k, SURFACE.poison, life(TOXIC_DUR, pw, ds), s.e || 0, { m: 1, ...potExtra({ ql: pt.ql, pw }) });
        for (const c of here()) addStatus(G, c, STATUS_ID.wet, 2);
      } else if (cur !== SURFACE.ice) {
        if (cur === SURFACE.poison) pw = Math.max(pw, s.pw ?? 1);
        setSurf(G, k, SURFACE.poison, life(DUR.poison, pw, ds), 0, potExtra({ ql: pt.ql, pw }));
      }
      if (cur !== SURFACE.fire) for (const c of here()) addStatus(G, c, STATUS_ID.poisoned, poisonTurns(pw), { pw });
      else signal('poison_ignited', 1);
      break;
    }
    case ELEMENT.fire: {
      if (cur === SURFACE.oil && s.c) { delete s.c; react(G, ELEMENT.fire, REACTION.melt, x, y); return; } // cold oil only thaws; the next flame catches it
      if (cur === SURFACE.oil) { igniteOil(G, x, y, o.src); return; } // the flames then run along the slick, round by round
      if (cur === SURFACE.poison && !s.m) {
        if ((s.pw ?? 1) < BURN_MIN) return; // too thin to catch
        const tiles = floodSame(G, x, y, (q) => q?.type === SURFACE.poison && !q.m && (q.pw ?? 1) >= BURN_MIN, 150);
        // one blast per square metre of poison (cells are 0.6 m; blasts overlap anyway)
        const blasted = new Set();
        tiles.forEach(([tx, ty]) => {
          const kk = map.idx(tx, ty), pw = state.surfaces[kk]?.pw ?? 1;
          setSurf(G, kk, SURFACE.fire, DUR.fire);
          const b = Math.floor(hx(tx, ty)) + ',' + Math.floor(hz(tx, ty));
          if (!blasted.has(b)) { blasted.add(b); poisonBlast(G, tx, ty, pw); }
        });
        combo(G, 'Toxic Blast', 'the poison cloud explodes!', TONE.fire);
        signal('poison_ignited', tiles.length);
        return;
      }
      if (isWaterish(s)) {
        setSurf(G, k, SURFACE.steam, DUR.steam); react(G, ELEMENT.fire, REACTION.steam, x, y);
        if (here().length) combo(G, 'Steam Burst', 'scalding steam boils up!', TONE.fire);
        for (const c of here()) addStatus(G, c, STATUS_ID.wet, 2);
      } else if (cur === SURFACE.ice) setSurf(G, k, SURFACE.water, DUR.water);
      else if (cur === SURFACE.fire) s.t = Math.max(s.t, DUR.fire);
      else if (cur === SURFACE.steam) { /* nothing */ }
      else if (o.ignite) setSurf(G, k, SURFACE.fire, 2);
      if (cur !== SURFACE.steam && !isWaterish(s) && cur !== SURFACE.ice && (cur === SURFACE.fire || o.ignite)) for (const c of here()) addStatus(G, c, STATUS_ID.burning, 2);
      burnObjects(G, x, y, o.src);
      break;
    }
    case ELEMENT.wind: { // gusts shove thin things downwind, fan flames, dry puddles and blow out torches
      const dir = o.dir || [1, 0], moved = (o.moved ||= new Set());
      if (!o.drift) for (const c of here()) if (c.eq?.offhand?.id === ITEM.lit_torch) { c.eq.offhand = { id: ITEM.torch, q: 1 }; G.log(`The wind blows out ${c.name}'s torch.`); react(G, ELEMENT.wind, REACTION.blow, x, y); }
      if (moved.has(k)) break;
      const [nx, ny] = worldToHex(hx(x, y) + dir[0] * CELL, hz(x, y) + dir[1] * CELL), nk = map.inb(nx, ny) ? map.idx(nx, ny) : -1;
      if (cur === SURFACE.smoke || cur === SURFACE.steam) {
        delete state.surfaces[k]; // blown along; blown out of existence against a wall
        const land = () => { if (nk >= 0 && map.tilePass(nx, ny) && !surfaceAt(state, map, nk)) { state.surfaces[nk] = { ...s }; moved.add(nk); } };
        if (o.later) o.later.push(land); else land(); // a whole cloud is lifted first and set down after, so it travels as one
      } else if (cur === SURFACE.fire) {
        s.t = Math.max(s.t, DUR.fire);
        if (nk >= 0 && !moved.has(nk) && chance(0.6)) { applyElement(G, nx, ny, ELEMENT.fire, { ignite: true, src: o.src }); moved.add(nk); } // fanned flames jump downwind
      } else if ((cur === SURFACE.water || cur === SURFACE.blood) && !s.base && !s.e) {
        s.t -= 2; if (s.t <= 0) delete state.surfaces[k]; // the wind dries puddles
      } else if (cur === SURFACE.poison && !s.m) s.pw = Math.max(0.25, round((s.pw ?? 1) * 0.8, 2)); // thins gas
      break;
    }
    case ELEMENT.earth: { // buries and smothers
      if (cur === SURFACE.fire) { setSurf(G, k, null); react(G, ELEMENT.earth, REACTION.smother, x, y); }
      else if ((cur === SURFACE.water || cur === SURFACE.blood) && !s.base && map.tiles[k] !== T.SHALLOW) {
        setSurf(G, k, null);
        if (!groundAt(state, k) && [T.GRASS, T.FOREST, T.DIRT].includes(map.tiles[k])) setGround(G, k, GROUND_ID.mud, MUD_ROUNDS);
      } else if (cur === SURFACE.oil || (cur === SURFACE.poison && !s.m)) { setSurf(G, k, null); react(G, ELEMENT.earth, REACTION.smother, x, y); }
      else if (cur === SURFACE.ice) { if (!crackIce(G, x, y)) setSurf(G, k, SURFACE.water, DUR.water); }
      for (const ob of G.objectsAt(x, y)) if ((ob.type === OBJECT.campfire || ob.type === OBJECT.forge) && ob.lit) { ob.lit = false; G.log(`The ${OBJECTS[ob.type].n.toLowerCase()} is smothered.`); }
      break;
    }
    case ELEMENT.nature: { // life: vines take hold, scorched ground and burnt trees recover
      if (o.regrow) {
        if (groundAt(state, k)?.type === GROUND_ID.scorch) { setGround(G, k, null); react(G, ELEMENT.nature, REACTION.grow, x, y); }
        for (const ob of G.objectsAt(x, y)) if (ob.type === OBJECT.burnt_tree || ob.type === OBJECT.stump) { ob.type = OBJECT.tree; delete ob.uses; G.dirtyIndex = true; G.log('A tree grows back.', TONE.good); }
        break;
      }
      if (!s && [T.GRASS, T.FOREST, T.DIRT, T.SAND].includes(map.tiles[k]) && groundAt(state, k)?.type !== GROUND_ID.scorch) setGround(G, k, GROUND_ID.vines, VINE_ROUNDS);
      for (const c of here()) if (!o.src || G.hostile(o.src, c)) addStatus(G, c, STATUS_ID.rooted, 2);
      break;
    }
    case ELEMENT.resin: { // sticky and flammable
      if (!s) setGround(G, k, GROUND_ID.resin, RESIN_ROUNDS);
      for (const c of here()) addStatus(G, c, STATUS_ID.mired, 2);
      break;
    }
    case ELEMENT.salt: { // melts ice, withers vines, dries mud and keeps oil from spreading
      if (cur === SURFACE.ice) { setSurf(G, k, SURFACE.water, DUR.water); react(G, ELEMENT.salt, REACTION.melt, x, y); }
      else if (cur === SURFACE.oil) delete s.s;
      if ([GROUND_ID.vines, GROUND_ID.mud].includes(groundAt(state, k)?.type)) setGround(G, k, null);
      break;
    }
    case ELEMENT.frost: {
      if (isWaterish(s)) {
        const tiles = floodSame(G, x, y, isWaterish, 40);
        for (const [tx, ty] of tiles) {
          const kk = map.idx(tx, ty);
          setSurf(G, kk, SURFACE.ice, DUR.ice);
          if (map.tiles[kk] === T.SHALLOW && !groundAt(state, kk)) setGround(G, kk, GROUND_ID.rime); // a frozen pond stays frosted for the level (F4)
          for (const c of G.creaturesAt(tx, ty)) addStatus(G, c, STATUS_ID.frozen, 1);
        }
        if (tiles.length > 1) combo(G, 'Flash Freeze', 'the water freezes solid!', TONE.frost);
        signal('water_frozen', tiles.length);
      } else if (cur === SURFACE.oil && !s.c) {
        // cold stiffens oil: no Oiled slow and it will not catch until it thaws
        const tiles = floodSame(G, x, y, (q) => q?.type === SURFACE.oil, 40);
        for (const [tx, ty] of tiles) state.surfaces[map.idx(tx, ty)].c = CONGEAL_ROUNDS;
        if (tiles.length > 1 || here().length) combo(G, 'Congealed Oil', 'the cold stiffens the slick; it will not burn until it thaws.', TONE.frost);
      } else if (cur === SURFACE.fire) { setSurf(G, k, null); react(G, ELEMENT.frost, REACTION.freeze, x, y); }
      else if (cur === SURFACE.steam) setSurf(G, k, SURFACE.water, DUR.water);
      if (groundAt(state, k)?.type === GROUND_ID.mud) { setGround(G, k, null); react(G, ELEMENT.frost, REACTION.freeze, x, y); } // frost hardens the mud
      for (const c of here()) addStatus(G, c, STATUS_ID.chilled, 1);
      for (const ob of G.objectsAt(x, y)) if ((ob.type === OBJECT.campfire || ob.type === OBJECT.forge) && ob.lit) ob.lit = false;
      break;
    }
    case ELEMENT.shock: {
      // sparks light what burns (R1): oil, strong poison clouds and powder
      for (const ob of G.objectsAt(x, y)) if (sparkable(ob)) { combo(G, 'Detonation', `the spark sets off the ${objName(ob).toLowerCase()}!`, TONE.fire); G.later(180, () => damageObject(G, ob, 99, DAMAGE.fire, o.src)); }
      if (cur === SURFACE.oil ? !s.c : cur === SURFACE.poison && !s.m && (s.pw ?? 1) >= BURN_MIN) {
        if (cur === SURFACE.oil) combo(G, 'Spark Ignition', 'the lightning sets the oil alight!', TONE.fire);
        applyElement(G, x, y, ELEMENT.fire, { ignite: true, src: o.src });
        break;
      }
      if (isWaterish(s) || cur === SURFACE.steam) {
        const pred = cur === SURFACE.steam ? (q) => q?.type === SURFACE.steam : isWaterish;
        const tiles = floodSame(G, x, y, pred, 60);
        let newlyCharged = 0;
        for (const [tx, ty] of tiles) {
          const kk = map.idx(tx, ty);
          const sv = surfaceAt(state, map, kk);
          if (!sv.e) newlyCharged++;
          const live = { ...sv, t: sv.t < 0 ? -1 : Math.max(sv.t, 2), e: 2 }; // toxic water stays toxic while it conducts
          delete live.base;
          state.surfaces[kk] = live;
          for (const c of G.creaturesAt(tx, ty)) {
            dealDamage(G, c, ri(3, 6), DAMAGE.shock, o.src, { noStatus: true });
            addStatus(G, c, STATUS_ID.shocked, 1);
          }
        }
        G.fx({ type: FX.zap, tiles: tiles.slice(0, 30) });
        if (tiles.length > 1) combo(G, 'Chain Lightning', 'electricity arcs through the water!', TONE.shock);
        if (newlyCharged) signal(cur === SURFACE.steam ? 'steam_charged' : 'water_charged', newlyCharged);
      }
      break;
    }
  }
}

/** A gust over an area: every cell is pushed the same way, and each thin surface moves only once. */
export function windCells(G, cells, dirOf, src, drift = false) {
  const moved = new Set(), later = [];
  for (const [tx, ty] of cells) applyElement(G, tx, ty, ELEMENT.wind, { dir: dirOf(tx, ty), src, moved, later, drift });
  for (const land of later) land();
}
export const windArea = (G, x, y, r, dir, src) => windCells(G, circleTiles(x, y, r), () => dir, src);
/** Washes a creature clean: poison, oil, burning and corrosion (Cleansing Rain). */
export function cleanse(G, c) {
  let any = false;
  for (const k of [STATUS_ID.poisoned, STATUS_ID.oiled, STATUS_ID.burning, STATUS_ID.corroded]) if (c.st[k]) { delete c.st[k]; any = true; }
  delete c.stp;
  if (any) G.float(c, 'Cleansed', '#9be36b');
}
export function applyArea(G, x, y, r, el, o) {
  for (const [tx, ty] of circleTiles(x, y, r)) applyElement(G, tx, ty, el, o);
}

// ---------------- spills: volume and quality ----------------
// A spill lands in a splash (radius r) and then keeps creeping outwards on its own, round by round.
// How far and how fast depend on how much there is (`vol`: a flask is 1, a barrel 10) and how strong
// it is (`ql`, tiers 1-5). See data/liquids.js for the numbers.
//
// Each spill is a record in state.spills: where it started, the radius its edge has reached (`p`, in
// cells), the radius it will stop at (`R`) and how fast the edge moves (`rate` cells per round). Its
// cells carry `s` = the record's id. Every round the edge moves out by `rate` and claims every cell
// within the new radius that it can flow into. Distance is the real (Euclidean) distance from where
// it started, plus a penalty for every cell of dry ground it had to cross (`x`), so a spill grows as a
// round blot, not as a hexagon of the grid underneath. Fire spreading along oil is the same kind of
// record (type 'burn') that only enters oil cells.
const HOP_MS_COMBAT = 450, HOP_MS_FREE = 1100; // time the edge takes to cross one cell, as shown on screen
const minCost = (liquid) => Math.min(...Object.values(FLOW[liquid]));
/** Distance in cells between the centres of two cells. */
const cellsApart = (ax, ay, bx, by) => Math.hypot(hx(ax, ay) - hx(bx, by), hz(ax, ay) - hz(bx, by)) / CELL;

/** Which way the ground falls at (x, y), as [dx, dz] in levels per cell: a plane fitted to the heights within 1.5 m. */
function fallLine(map, x, y, cache) {
  const key = map.idx(x, y);
  let g = cache.get(key);
  if (g) return g;
  const e0 = map.elev[key], cx = hx(x, y), cz = hz(x, y);
  let sxx = 0, szz = 0, sxz = 0, sxe = 0, sze = 0;
  for (const [a, b] of withinRange(x, y, 1.5)) {
    if (!map.inb(a, b)) continue;
    const dx = (hx(a, b) - cx) / CELL, dz = (hz(a, b) - cz) / CELL, de = map.elev[map.idx(a, b)] - e0;
    sxx += dx * dx; szz += dz * dz; sxz += dx * dz; sxe += dx * de; sze += dz * de;
  }
  const det = sxx * szz - sxz * sxz;
  g = det > 1e-6 ? [-(sxe * szz - sze * sxz) / det, -(sze * sxx - sxe * sxz) / det] : [0, 0]; // minus the gradient: the way water would run
  cache.set(key, g);
  return g;
}
/** How steeply the step (x, y) -> (nx, ny) goes down the local slope, in levels per cell (negative: uphill). */
function stepDescent(map, x, y, nx, ny, cache) {
  const [gx, gz] = fallLine(map, x, y, cache);
  const dx = hx(nx, ny) - hx(x, y), dz = hz(nx, ny) - hz(x, y), len = Math.hypot(dx, dz) || 1;
  return (gx * dx + gz * dz) / len;
}
/** How much the step runs across a steep slope, 0 (along the fall line, or level ground) to 1 (sideways on a steep one). */
function stepCross(map, x, y, nx, ny, cache) {
  const [gx, gz] = fallLine(map, x, y, cache), g = Math.hypot(gx, gz);
  if (g < 1e-6) return 0;
  const dx = hx(nx, ny) - hx(x, y), dz = hz(nx, ny) - hz(x, y), len = Math.hypot(dx, dz) || 1;
  const perp = Math.abs(gx * dz - gz * dx) / (g * len); // sine of the angle between step and fall line
  return perp * Math.min(1, Math.max(0, g / SLOPE.gentle - 1)); // only slopes steeper than 'gentle' channel the flow
}

/** What kind of ground a cell is for a spreading liquid, or null if it cannot go there. */
function flowMedium(G, k, from) {
  const { map, state } = G;
  const x = k % map.W, y = (k / map.W) | 0;
  if (!map.tilePass(x, y)) return null;
  if (map.elev[k] - map.elev[from] >= 2) return null; // liquids don't climb cliffs (they do pour down them)
  const s = surfaceAt(state, map, k);
  if (!s) return 'ground';
  return s.type === SURFACE.water ? SURFACE.water : null; // anything else (oil, ice, fire, blood...) is in the way
}

function newSpill(G, rec) {
  const S = G.state;
  S.spills ||= {};
  const id = (S.sseq = (S.sseq || 0) + 1);
  S.spills[id] = { id, ...rec };
  return id;
}

/**
 * Pours `vol` of `liquid` of quality `ql` onto (x, y): a splash of radius r now (r: null = the single
 * cell), then a creep outwards where the liquid can flow. Poison and oil run far through water, hardly
 * at all over dry ground; with no `vol` it is a plain splash.
 */
export function spill(G, x, y, liquid, o = {}) {
  const { map, state } = G;
  const vol = o.vol ?? 1, r = o.r === undefined ? 1 : o.r;
  const here = map.elev[map.idx(x, y)];
  const cells = r === null ? [[x, y]] : circleTiles(x, y, r).filter(([a, b]) => map.inb(a, b) && map.elev[map.idx(a, b)] - here < 2); // a splash does not reach up a cliff face
  const inWater = cells.some(([a, b]) => surfaceAt(state, map, map.idx(a, b))?.type === SURFACE.water);
  for (const [tx, ty] of cells) applyElement(G, tx, ty, liquid, { src: o.src, ql: o.ql, vol });
  if (!FLOW[liquid]) return;
  const ql = o.ql != null ? clampQl(o.ql) : DEFAULT_QL;
  const pw0 = liquid === LIQUID.water ? 1 : qualMult(ql);
  const reach = reachOf(vol, ql);
  if (reach < minCost(liquid)) return;
  const mine = cells.filter(([a, b]) => state.surfaces[map.idx(a, b)]?.type === liquid); // some may have burned, frozen...
  if (!mine.length) return;
  const p = Math.max(...mine.map(([a, b]) => cellsApart(x, y, a, b)));
  const id = newSpill(G, { type: liquid, ox: x, oy: y, p: round(p, 2), p0: round(p, 2), R: round(p + reach, 2), rate: round(spreadRate(vol, ql), 2), ql: o.ql != null ? ql : null, pw0: round(pw0, 2), d: round((0.5 * pw0) / reach, 3), ds: round(durScale(vol), 2) });
  for (const [a, b] of mine) state.surfaces[map.idx(a, b)].s = id;
  if (inWater && liquid === LIQUID.poison) G.log(`The poison clouds the water and begins to spread${vol >= 5 ? ' — fast' : ''}.`, TONE.bad);
  else if (inWater && liquid === LIQUID.oil) G.log('The oil spreads out across the water.');
}

const FLOW_LIFE = { poison: { water: TOXIC_DUR, ground: DUR.poison }, oil: { water: DUR.oil, ground: DUR.oil }, water: { ground: DUR.water } };
const BURN_R = 400; // a fire front keeps going for as long as there is oil to burn

/** Moves a spill's edge out to radius `pNew`: claims every cell it can reach within it. */
function creepWave(G, sp, cells, pNew, gap, ignite) {
  const { map, state } = G;
  const flow = FLOW[sp.type];
  const member = new Set(cells), queue = cells.slice(), slopes = new Map();
  const span = Math.max(1e-6, pNew - sp.p), wave = gap * Math.max(1, Math.round(span)); // how long this round's wave takes
  for (let qi = 0; qi < queue.length; qi++) {
    const k = queue[qi], c = state.surfaces[k];
    if (!c || c.s !== sp.id) continue;
    const x = k % map.W, y = (k / map.W) | 0;
    for (const [nx, ny] of neighbors(x, y)) {
      if (!map.inb(nx, ny)) continue;
      const nk = map.idx(nx, ny);
      if (member.has(nk)) continue;
      const there = state.surfaces[nk];
      if (there?.type === SURFACE.fire) { if (sp.type === SURFACE.oil || (sp.type === SURFACE.poison && !c.m)) ignite.push([x, y]); continue; } // a slick reaching a flame catches
      const med = flowMedium(G, nk, k);
      const base = med && flow[med];
      if (!base) continue;
      const cost = slopeCost(base, med, stepDescent(map, x, y, nx, ny, slopes), stepCross(map, x, y, nx, ny, slopes)); // down the fall line is easy, uphill is not
      const pen = (c.x || 0) + cost - 1; // dry ground slows it: every cell of it counts as extra distance
      const de = cellsApart(sp.ox, sp.oy, nx, ny) + pen;
      if (de > pNew) continue;
      const pw = sp.type === SURFACE.water ? null : Math.max(0.25, round(sp.pw0 - sp.d * Math.max(0, de - sp.p0), 2)); // thinner the further it has run
      const n = { type: sp.type, t: life(FLOW_LIFE[sp.type][med], pw ?? 1, sp.ds), s: sp.id };
      const h = Math.round(Math.min(1, Math.max(0, (de - sp.p) / span)) * wave);
      if (h) n.h = h;
      if (pen > 0) n.x = round(pen, 1);
      if (pNew - de < 1) n.f = round(0.5 + 0.5 * (pNew - de), 2); // a cell the edge only just reached is part full: the renderer draws the outline through it, not around the whole cell
      if (sp.type === SURFACE.poison && med === SURFACE.water) n.m = 1;
      if (there?.e) n.e = there.e; // an electrified pool stays electrified
      if (sp.ql != null) n.ql = sp.ql;
      if (pw != null) n.pw = pw;
      state.surfaces[nk] = n;
      member.add(nk); queue.push(nk);
      // anyone standing there is caught when the edge reaches them, not before
      const type = sp.type;
      const reach = () => {
        if (state.surfaces[nk]?.type !== type) return;
        for (const cr of G.creaturesAt(nx, ny)) {
          if (type === SURFACE.poison) addStatus(G, cr, STATUS_ID.poisoned, poisonTurns(pw), { pw });
          else if (type === SURFACE.oil) addStatus(G, cr, STATUS_ID.oiled, 2);
          else addStatus(G, cr, STATUS_ID.wet, 2);
        }
      };
      if (G.creaturesAt(nx, ny).length) { if (h > 0) G.later(h, reach); else reach(); } // (nobody there: nothing to catch)
    }
  }
}

/** Sets an oil cell alight and keeps the fire going outwards from it (`h`: ms until the flames get there on screen). */
function igniteOil(G, x, y, src, h = 0, fire = null) {
  const { map, state } = G;
  const k = map.idx(x, y), oil = state.surfaces[k];
  if (oil?.type !== SURFACE.oil || oil.c) return false;
  const pw = oil.pw ?? 1; // strong oil burns hotter, longer and its flames run faster
  let id = fire?.id;
  if (!fire) {
    for (const [nx, ny] of neighbors(x, y)) { // join a fire that is already running next door
      const f = map.inb(nx, ny) && state.surfaces[map.idx(nx, ny)];
      const rec = f?.type === SURFACE.fire && f.s !== undefined && state.spills?.[f.s];
      if (rec?.type === 'burn') { id = rec.id; rec.p = Math.max(rec.p, cellsApart(rec.ox, rec.oy, x, y)); break; }
    }
    if (id === undefined) {
      id = newSpill(G, { type: 'burn', ox: x, oy: y, p: 0, p0: 0, R: BURN_R, rate: round(BURN_RATE * pw, 2), pw0: pw, ds: 1 });
      if (neighbors(x, y).some(([nx, ny]) => map.inb(nx, ny) && state.surfaces[map.idx(nx, ny)]?.type === SURFACE.oil)) G.log('The oil catches fire — the flames start to spread!', TONE.fire);
      questReaction(G, 'oil_ignited', x, y, ELEMENT.fire, SURFACE.oil, src, floodSame(G, x, y, (q) => q?.type === SURFACE.oil && !q.c, 80).length); // the whole slick will burn
    }
  }
  const c = { type: SURFACE.fire, t: life(DUR.fire + 1, pw), s: id };
  if (pw !== 1) c.pw = pw;
  if (h) c.h = h;
  state.surfaces[k] = c;
  if ((x + y) % 3 === 0) react(G, ELEMENT.fire, REACTION.ignite, x, y, { as: FX.flare, delay: h }); // a puff of sparks every few cells is plenty
  const hit = () => {
    for (const cr of G.creaturesAt(x, y)) { addStatus(G, cr, STATUS_ID.burning, 3); dealDamage(G, cr, ri(3, 6) * pw, DAMAGE.fire, src, { noStatus: true }); }
    burnObjects(G, x, y, src);
  };
  if (G.creaturesAt(x, y).length || G.objectsAt(x, y).length) { if (h > 0) G.later(h, hit); else hit(); } // only where something stands
  return true;
}

/** The fire front moves out through connected oil. */
function burnWave(G, sp, cells, pNew, gap) {
  const { map, state } = G;
  const member = new Set(cells), queue = cells.slice();
  const span = Math.max(1e-6, pNew - sp.p), wave = gap * Math.max(1, Math.round(span));
  for (let qi = 0; qi < queue.length; qi++) {
    const k = queue[qi];
    if (state.surfaces[k]?.s !== sp.id) continue;
    const x = k % map.W, y = (k / map.W) | 0;
    for (const [nx, ny] of neighbors(x, y)) {
      if (!map.inb(nx, ny)) continue;
      const nk = map.idx(nx, ny);
      if (member.has(nk) || state.surfaces[nk]?.type !== SURFACE.oil) continue;
      const de = cellsApart(sp.ox, sp.oy, nx, ny);
      if (de > pNew) continue;
      member.add(nk);
      if (igniteOil(G, nx, ny, null, Math.round(Math.min(1, Math.max(0, (de - sp.p) / span)) * wave), sp)) queue.push(nk);
    }
  }
}

/** Moves every spill's and fire's leading edge on by this round's share. */
function advanceSpills(G) {
  const { state } = G;
  const groups = {};
  for (const k in state.surfaces) {
    const c = state.surfaces[k];
    if (c.h !== undefined) delete c.h; // last round's arrival stagger has been played
    if (c.s === undefined) continue;
    if (!state.spills?.[c.s]) delete c.s; // its spill is over
    else (groups[c.s] ||= []).push(+k);
  }
  const gap = state.combat ? HOP_MS_COMBAT : HOP_MS_FREE;
  const ignite = [];
  for (const sp of Object.values(state.spills || {})) {
    const cells = groups[sp.id];
    if (!cells) { delete state.spills[sp.id]; continue; } // nothing of it is left
    const pNew = Math.min(sp.R, sp.p + sp.rate);
    if (sp.type === 'burn') burnWave(G, sp, cells, pNew, gap);
    else creepWave(G, sp, cells, pNew, gap, ignite);
    sp.p = round(pNew, 2);
    if (sp.p >= sp.R) { // it has gone as far as it will
      for (const k in state.surfaces) if (state.surfaces[k].s === sp.id) delete state.surfaces[k].s;
      delete state.spills[sp.id];
    }
  }
  for (const [x, y] of ignite) applyElement(G, x, y, ELEMENT.fire, { ignite: true });
}

function poisonBlast(G, x, y, pw = 1) {
  G.fx({ type: FX.boom, element: ELEMENT.explosion, variant: ELEMENT.poison, x, y, r: 1, c: '#a6e34a' });
  for (const [tx, ty] of circleTiles(x, y, 1)) for (const c of G.creaturesAt(tx, ty)) dealDamage(G, c, ri(4, 7) * pw, DAMAGE.fire, null, {});
}

function burnObjects(G, x, y, source) {
  for (const ob of G.objectsAt(x, y)) {
    if (ob.type === OBJECT.tree) { ob.type = OBJECT.burning_tree; ob.burn = 3; G.log('A tree catches fire!', TONE.fire); }
    else if (ob.type === OBJECT.scaffold) { ob.type = OBJECT.burning_scaffold; ob.burn = 2; G.dirtyIndex = true; G.log('The scaffold catches fire!', TONE.fire); }
    else if ((ob.type === OBJECT.campfire || ob.type === OBJECT.forge) && !ob.lit) { ob.lit = true; G.log(`The ${OBJECTS[ob.type].n.toLowerCase()} is lit.`); }
    else if (ob.type === OBJECT.barrel && (ob.liquid === BARREL.oil || ob.liquid === BARREL.powder)) G.later(180, () => damageObject(G, ob, 99, DAMAGE.fire, source));
    else if (ob.type === OBJECT.crate) G.later(200, () => damageObject(G, ob, 99, DAMAGE.fire, source));
    else if (ob.type === OBJECT.bush && !ob.picked) { ob.picked = 12; }
  }
}

/** Fire creeps across grass and forest floor (T1): each burning cell may light the fuel beside it. */
function spreadGrassFire(G) {
  const { state, map } = G;
  const fires = Object.entries(state.surfaces).filter(([, s]) => s.type === SURFACE.fire);
  if (!fires.length || fires.length >= GRASS_FIRE_CAP) return;
  const cl = climate(state), wind = windAt(state);
  const heat = new Map(); // fuel cell -> chance it stays unlit so far (one factor per burning neighbour)
  for (const [k] of fires) {
    const x = +k % map.W, y = (+k / map.W) | 0;
    for (const [nx, ny] of neighbors(x, y)) {
      if (!map.inb(nx, ny)) continue;
      const nk = map.idx(nx, ny);
      if (state.surfaces[nk] || !isFuel(G, nk)) continue; // anything lying on it (water, oil, ice...) keeps it from catching
      // weather and time of day scale it; the wind carries flames downwind and holds them back upwind (W2)
      const p = Math.min(0.95, fuelOf(G, nk) * cl.fire * windBias(wind, hx(nx, ny) - hx(x, y), hz(nx, ny) - hz(x, y)));
      heat.set(nk, (heat.get(nk) ?? 1) * (1 - p));
    }
  }
  for (const [k] of fires) { // flames reaching a pocket of swamp gas set it off
    const x = +k % map.W, y = (+k / map.W) | 0;
    for (const [nx, ny] of neighbors(x, y)) if (map.inb(nx, ny) && groundAt(state, map.idx(nx, ny))?.type === GROUND_ID.gas && chance(0.6)) igniteGas(G, nx, ny, null);
  }
  if (!heat.size) return;
  const safe = fireSafe(G), lit = [];
  for (const [nk, calm] of heat) {
    const x = nk % map.W, y = (nk / map.W) | 0;
    if (safe(x, y)) continue;
    if (chance(1 - calm)) lit.push([x, y]);
  }
  for (const [x, y] of lit) {
    applyElement(G, x, y, ELEMENT.fire, { ignite: true }); // trees, bushes and creatures there catch too
    const f = state.surfaces[map.idx(x, y)];
    if (f?.type === SURFACE.fire) f.t = DUR.fire;
  }
}
/** A burning creature runs and leaves flames on whatever will burn (C2). */
export function burnTrail(G, x, y) {
  const { state, map } = G;
  const k = map.idx(x, y), s = state.surfaces[k];
  if (s?.type === SURFACE.oil && !s.c) applyElement(G, x, y, ELEMENT.fire, { ignite: true });
  else if (!s && isFuel(G, k) && !fireSafe(G)(x, y) && chance(0.5)) applyElement(G, x, y, ELEMENT.fire, { ignite: true });
}
/** Heavy creatures break thin ice (ice over shallows) and explosions shatter it (M3). */
export const isHeavy = (e) => e.kind === KIND.enemy ? !!(ENEMIES[e.type].boss || ENEMIES[e.type].armor >= 3) : armorOf(e) >= 3;
function crackIce(G, x, y) {
  const k = G.map.idx(x, y);
  if (G.state.surfaces[k]?.type !== SURFACE.ice || (G.map.tiles[k] !== T.SHALLOW && G.map.tiles[k] !== T.DEEP)) return false;
  delete G.state.surfaces[k];
  if (G.map.tiles[k] === T.DEEP) G.dirtyIndex = true;
  react(G, ELEMENT.earth, REACTION.shatter, x, y);
  for (const c of G.creaturesAt(x, y)) { addStatus(G, c, STATUS_ID.wet, 2); G.float(c, 'Crack!', '#cdefff'); }
  return true;
}

/** Fires and burning trees puff smoke onto a free neighbouring cell, which blocks light (T2). */
function emitSmoke(G) {
  const { state, map } = G;
  const puff = (x, y) => {
    const free = neighbors(x, y).filter(([nx, ny]) => map.inb(nx, ny) && map.tilePass(nx, ny) && !surfaceAt(state, map, map.idx(nx, ny)));
    if (!free.length) return;
    const [nx, ny] = free[ri(0, free.length - 1)];
    state.surfaces[map.idx(nx, ny)] = { type: SURFACE.smoke, t: DUR.smoke };
  };
  for (const [k, s] of Object.entries(state.surfaces)) if (s.type === SURFACE.fire && chance(SMOKE_FIRE)) puff(+k % map.W, (+k / map.W) | 0);
  for (const ob of Object.values(state.entities)) if ((ob.type === OBJECT.burning_tree || ob.type === OBJECT.burning_scaffold) && chance(SMOKE_TREE)) puff(ob.x, ob.y);
}

// ---------------- traps, bees and other set pieces (Phase E) ----------------
/** A trap goes off under the first enemy to step on it (I6): powder bursts, frost snares freeze, oil catches fire. */
function springTrap(G, trap, victim) {
  if (trap.gone) return;
  trap.gone = true;
  const { x, y } = trap;
  G.removeEnt(trap.id);
  G.log(`${victim.name} triggers a ${{ powder: 'powder tripwire', frost: 'frost snare', oil: 'oil and spark trap' }[trap.tk] || 'trap'}!`, TONE.good);
  if (trap.tk === TRAP.powder) explosion(G, x, y, 1.5, [7, 11], DAMAGE.physical, null);
  else if (trap.tk === TRAP.frost) { applyArea(G, x, y, 1, ELEMENT.frost); addStatus(G, victim, STATUS_ID.frozen, 1); addStatus(G, victim, STATUS_ID.chilled, 2); }
  else if (trap.tk === TRAP.oil) { spill(G, x, y, LIQUID.oil, { r: 1, vol: 1 }); applyElement(G, x, y, ELEMENT.fire, { ignite: true }); }
}
/** Beehives and bee swarms (H8). */
function hiveBroken(G, ob) {
  const { x, y } = ob;
  const smoky = circleTiles(x, y, 2).some(([a, b]) => G.state.surfaces[G.map.idx(a, b)]?.type === SURFACE.smoke);
  G.fx({ type: FX.debris, x, y });
  if (smoky) { G.log('The smoke keeps the bees drowsy. You take the honey!', TONE.good); G.dropItems(x, y, [{ id: ITEM.honeycomb, q: ri(1, 2) }]); }
  else { G.log('The hive splits open and an angry swarm pours out!', TONE.bad); G.addEnt({ kind: KIND.object, type: OBJECT.bee_swarm, x, y, life: 6 }); }
}
function swarmTick(G, sw) {
  const { map, state } = G;
  if (--sw.life <= 0) { G.removeEnt(sw.id); return; }
  const k = map.idx(sw.x, sw.y), here = state.surfaces[k];
  const smoke = circleTiles(sw.x, sw.y, 1.5).some(([a, b]) => state.surfaces[map.idx(a, b)]?.type === SURFACE.smoke);
  if (smoke || here?.type === SURFACE.water) { G.log('The bees are driven off.', TONE.good); G.removeEnt(sw.id); return; }
  if (here?.type === SURFACE.fire || circleTiles(sw.x, sw.y, 1).some(([a, b]) => state.surfaces[map.idx(a, b)]?.type === SURFACE.fire)) { G.log('The swarm is scattered by the flames.', TONE.good); G.removeEnt(sw.id); return; }
  const prey = Object.values(state.entities).filter((c) => isCreature(c) && !c.dead && !c.downed && c.kind !== KIND.npc && dist(c.x, c.y, sw.x, sw.y) <= 8);
  prey.sort((a, b) => dist(a.x, a.y, sw.x, sw.y) - dist(b.x, b.y, sw.x, sw.y));
  const t = prey[0];
  if (t && dist(t.x, t.y, sw.x, sw.y) > 1) { // drift one cell towards the nearest creature
    const next = neighbors(sw.x, sw.y).filter(([a, b]) => map.inb(a, b) && map.tilePass(a, b)).sort((p, q) => dist(p[0], p[1], t.x, t.y) - dist(q[0], q[1], t.x, t.y))[0];
    if (next) { sw.x = next[0]; sw.y = next[1]; G.dirtyIndex = true; }
  }
  for (const [a, b] of circleTiles(sw.x, sw.y, 1)) for (const c of G.creaturesAt(a, b)) if (c.kind !== KIND.npc) { dealDamage(G, c, ri(1, 2), DAMAGE.physical, null, { noStatus: true }); G.float(c, 'Stung', '#e8b830'); }
}
/** Loosened rock, frozen waterfalls and the like release their load when they break. */
function releaseWater(G, x, y, vol, text) {
  react(G, ELEMENT.frost, REACTION.melt, x, y, { as: FX.boom, r: 2, c: '#cdefff' });
  G.log(text, TONE.frost);
  spill(G, x, y, LIQUID.water, { r: 1, vol });
}
/** Raises one piece of a stone wall out of the ground. */
export function raiseStone(G, x, y, src) {
  applyElement(G, x, y, ELEMENT.earth, { src });
  G.addEnt({ kind: KIND.object, type: OBJECT.stone_wall, x, y, hp: OBJECTS.stone_wall.hp, life: 6 });
  G.fx({ type: FX.debris, x, y });
}
function rockfall(G, ob) {
  const tx = ob.tx ?? ob.x, ty = ob.ty ?? ob.y;
  G.fx({ type: FX.debris, x: ob.x, y: ob.y }); G.fx({ type: FX.boom, x: tx, y: ty, r: 1, c: '#a89878' }); G.fx({ type: FX.shake, p: 6 });
  G.log('The loosened boulders crash down!', TONE.bad);
  for (const [a, b] of circleTiles(tx, ty, 1.5)) for (const c of G.creaturesAt(a, b)) { dealDamage(G, c, ri(8, 12), DAMAGE.physical, null, {}); if (!c.dead && chance(0.4)) addStatus(G, c, STATUS_ID.stunned, 1); }
  applyArea(G, tx, ty, 1.5, ELEMENT.earth);
  const spot = [[tx, ty], ...neighbors(tx, ty)].find(([a, b]) => G.map.inb(a, b) && G.map.tilePass(a, b) && !G.objectsAt(a, b).some(blocks) && !G.creaturesAt(a, b).length);
  if (spot) G.addEnt({ kind: KIND.object, type: OBJECT.rock, x: spot[0], y: spot[1] }); // the rubble stays behind
}

// ---------------- weather & wind (Phase D) ----------------
const RAIN_PUDDLES = 3, STRIKE = 0.15;
const state_round = (G) => G.state.round ?? 0;
const outdoors = (G, e) => G.map.tiles[G.map.idx(e.x, e.y)] !== T.FLOOR;
/** Cells near the party where the weather does its work (it is only played out where someone can see it). */
function nearParty(G, r = 22) {
  const ps = G.players();
  return (x, y) => ps.some((p) => dist(p.x, p.y, x, y) <= r);
}
/** Lightning is drawn to the tallest, wettest and most metallic thing in reach (W3). */
export function pickStrike(G) {
  const near = nearParty(G), { state, map } = G, pool = [];
  for (const e of Object.values(state.entities)) {
    if (e.kind === KIND.object) {
      if ((e.type === OBJECT.tree || e.type === OBJECT.burning_tree) && near(e.x, e.y)) pool.push([e, 1.5]);
      else if (e.type === OBJECT.lightning_rod && near(e.x, e.y)) pool.push([e, 12]); // the tallest iron thing around
    } else if (isCreature(e) && !e.dead && !e.downed && e.kind !== KIND.npc && !e.flying && near(e.x, e.y) && outdoors(G, e)) {
      let w = 1;
      if (armorMat(e).metal) w *= 3;
      w *= 1 + 0.2 * Math.max(0, map.el(e.x, e.y) - 4); // the high ground draws the bolt
      if (e.st.wet) w *= 2;
      if (surfaceAt(state, map, map.idx(e.x, e.y))?.type === SURFACE.water) w *= 2;
      pool.push([e, w]);
    }
  }
  const total = pool.reduce((a, [, w]) => a + w, 0);
  if (!total) return null;
  let r = Math.random() * total;
  for (const [e, w] of pool) if ((r -= w) <= 0) return e;
  return pool[pool.length - 1][0];
}
/** Geysers and steam vents erupt on a schedule, with a rumble the round before (H2). */
const GEYSER_EVERY = 6;
/** L3: the hydra grows its heads back every round unless fire has touched it since (it is burning, or took fire damage last round). */
function hydraTick(G, t) {
  if (t.hp >= maxHp(t)) return;
  if (t.st.burning || state_round(G) - (t.sear ?? -9) <= 1) { if (!t.seared) { t.seared = 1; G.log('The flames cauterise the hydra\'s necks: it cannot regrow!', TONE.fire); } return; }
  t.seared = 0;
  heal(G, t, 8, true);
  G.float(t, 'Regrows a head!', '#8ee05a');
}
/** L3: the Storm Giant calls rain on the party, then a round later brings a bolt down on the wettest, most metallic target (or the nearest lightning rod). */
function giantTick(G, t) {
  if (t.pending) {
    const tgt = G.state.entities[t.pending]; delete t.pending;
    if (tgt && !tgt.dead) lightningStrike(G, tgt);
    return;
  }
  t.sc = (t.sc || 0) + 1;
  if (t.sc < 4) return;
  t.sc = 0;
  G.log('The Storm Giant raises its arms: black cloud gathers and rain pours down!', TONE.shock);
  const pool = [];
  for (const e of G.players()) {
    if (e.dead || e.downed || dist(e.x, e.y, t.x, t.y) > 14) continue;
    applyArea(G, e.x, e.y, 1, ELEMENT.water, { src: t });
    for (const c of G.creaturesAt(e.x, e.y)) addStatus(G, c, STATUS_ID.wet, 3);
    pool.push([e, (armorMat(e).metal ? 3 : 1) * 2]);
  }
  for (const ob of Object.values(G.state.entities)) if (ob.type === OBJECT.lightning_rod && dist(ob.x, ob.y, t.x, t.y) <= 16) pool.push([ob, 12]);
  const total = pool.reduce((a, [, w]) => a + w, 0);
  if (!total) return;
  let roll = Math.random() * total, pick = pool[pool.length - 1][0];
  for (const [e, w] of pool) if ((roll -= w) <= 0) { pick = e; break; }
  t.pending = pick.id;
  G.fx({ type: FX.boom, x: pick.x, y: pick.y, r: 1, c: '#d8e6ff' });
  G.log('Thunder rolls — a bolt is about to come down!', TONE.shock);
}
/** Fire fissures crack open on a schedule, the same rumble-then-burst rhythm as a geyser (L1). */
function fissureTick(G, ob) {
  ob.cd = (ob.cd ?? 2 + ((ob.x * 5 + ob.y * 3) % 4)) - 1;
  if (ob.cd === 1) { G.fx({ type: FX.puff, x: ob.x, y: ob.y }); G.log('The ground glows and cracks...', TONE.sys); }
  else if (ob.cd <= 0) {
    ob.cd = 5;
    G.fx({ type: FX.boom, x: ob.x, y: ob.y, r: 1, c: '#ff7a2e' });
    G.log('A fissure bursts open in a jet of flame!', TONE.fire);
    for (const [tx, ty] of circleTiles(ob.x, ob.y, 1.5)) {
      if (!G.map.tilePass(tx, ty)) continue;
      applyElement(G, tx, ty, ELEMENT.fire, { ignite: true });
      for (const c of G.creaturesAt(tx, ty)) if (resistOf(c, DAMAGE.fire) < 100 && !c.dead) dealDamage(G, c, ri(3, 5), DAMAGE.fire, null, { noStatus: true });
    }
  }
}
/** Lava boils water off and sets spilled oil and dry fuel alight around its edges (L1). */
function lavaTick(G) {
  const { map, state } = G, near = nearParty(G, 18);
  if (!G._lava) { G._lava = []; for (let i = 0; i < map.tiles.length; i++) if (map.tiles[i] === T.LAVA) G._lava.push(i); }
  if (!G._lava.length) return;
  for (const i of G._lava) {
    const x = i % map.W, y = (i / map.W) | 0;
    if (!near(x, y) || state.surfaces[i]?.type === SURFACE.crust) continue;
    for (const [nx, ny] of neighbors(x, y)) {
      if (!map.inb(nx, ny) || !map.tilePass(nx, ny)) continue;
      const k = map.idx(nx, ny), s = state.surfaces[k];
      if (s?.type === SURFACE.oil) applyElement(G, nx, ny, ELEMENT.fire, { ignite: true });
      else if (s?.type === SURFACE.water && !s.base && !s.m) state.surfaces[k] = { type: SURFACE.steam, t: DUR.steam };
      else if (!s && isFuel(G, k) && chance(0.01)) applyElement(G, nx, ny, ELEMENT.fire, { ignite: true });
    }
  }
}
/** Lightning fuses sand into glass (L2). */
function fuseSand(G, x, y) {
  const { map } = G;
  const cells = [[x, y], ...neighbors(x, y)].filter(([a, b]) => map.inb(a, b) && [T.SAND, T.ASH].includes(map.tile(a, b)) && !G.objectsAt(a, b).length);
  if (!cells.length) return;
  const [a, b] = cells[ri(0, cells.length - 1)];
  G.addEnt({ kind: KIND.object, type: OBJECT.fulgurite, x: a, y: b });
  G.log('The strike fuses the sand into glass.', TONE.sys);
}
function geyserTick(G, ob) {
  ob.cd = (ob.cd ?? 1 + ((ob.x * 7 + ob.y * 3) % GEYSER_EVERY)) - 1;
  if (ob.cd === 1) { G.fx({ type: FX.puff, x: ob.x, y: ob.y }); G.log('The ground rumbles and hisses...', TONE.sys); }
  else if (ob.cd <= 0) {
    ob.cd = GEYSER_EVERY;
    G.fx({ type: FX.boom, x: ob.x, y: ob.y, r: 1, c: '#e6f4ff' });
    G.log('A geyser erupts in a column of scalding steam!', TONE.fire);
    for (const [tx, ty] of circleTiles(ob.x, ob.y, 1.5)) {
      if (!G.map.tilePass(tx, ty)) continue;
      const k = G.map.idx(tx, ty), cur = G.state.surfaces[k];
      if (cur?.type === SURFACE.fire) delete G.state.surfaces[k];
      G.state.surfaces[k] = { type: SURFACE.steam, t: DUR.steam + 1 };
      for (const c of G.creaturesAt(tx, ty)) { addStatus(G, c, STATUS_ID.wet, 2); if (resistOf(c, DAMAGE.fire) < 100) dealDamage(G, c, ri(3, 5), DAMAGE.fire, null, { noStatus: true }); }
    }
  }
}
export function lightningStrike(G, tgt) {
  const { x, y } = tgt;
  if (tgt.type === OBJECT.lightning_rod) { // the rod takes it (I4)
    G.fx({ type: FX.bolt, fx: x, fy: y, fh: 14, tx: x, ty: y, c: '#e8f0ff' });
    G.log('Lightning strikes the lightning rod and runs harmlessly into the ground!', TONE.good);
    return;
  }
  G.fx({ type: FX.bolt, fx: x, fy: y, fh: 14, tx: x, ty: y, c: '#e8f0ff' });
  G.log(tgt.kind === KIND.object ? 'Lightning strikes a tree!' : `Lightning strikes ${tgt.name}!`, TONE.shock);
  if (tgt.kind !== KIND.object) dealDamage(G, tgt, ri(6, 11), DAMAGE.shock, null, {});
  applyElement(G, x, y, ELEMENT.shock, {});
  fuseSand(G, x, y);
  if (!G.state.surfaces[G.map.idx(x, y)] || tgt.kind === KIND.object) applyElement(G, x, y, ELEMENT.fire, { ignite: true }); // trees and dry ground catch
}
/** Rain, snow, storms and wind act once per round (W1-W3). */
function weatherTick(G) {
  const { state, map } = G, kind = weatherAt(state), wind = windAt(state);
  const near = nearParty(G, 30);
  const ice = (k) => ({ type: SURFACE.ice, t: DUR.ice });
  // the wind drifts smoke and steam along, a cloud at a time; a gale also snuffs torches
  if (wind.str) {
    const cells = [];
    for (const k in state.surfaces) { const t = state.surfaces[k].type; if (t === SURFACE.smoke || t === SURFACE.steam) { const x = +k % map.W, y = (+k / map.W) | 0; if (near(x, y)) cells.push([x, y]); } }
    if (cells.length && (wind.str >= 2 || chance(0.5))) windCells(G, cells, () => [wind.dx, wind.dz], null, true);
    if (wind.str >= 2) for (const e of G.players()) if (e.eq?.offhand?.id === ITEM.lit_torch && outdoors(G, e) && chance(0.08)) { e.eq.offhand = { id: ITEM.torch, q: 1 }; G.log(`The gale blows out ${e.name}'s torch.`); react(G, ELEMENT.wind, REACTION.blow, e.x, e.y); }
  }
  if (kind === WEATHER.ash || kind === WEATHER.dust) { // the air is thick with grit: it blinds anyone out in it, and sand buries puddles
    for (const e of Object.values(state.entities)) if (isCreature(e) && !e.dead && e.kind !== KIND.npc && near(e.x, e.y) && outdoors(G, e) && !e.st.blinded && chance(wind.str >= 2 ? 0.3 : 0.15)) { addStatus(G, e, STATUS_ID.blinded, 2); if (e.kind === KIND.player) G.float(e, 'Grit in your eyes', '#bbb'); }
    if (kind === WEATHER.dust) for (const [k, s] of Object.entries(state.surfaces)) if (s.type === SURFACE.water && !s.base && map.tiles[k] === T.SAND && chance(0.35)) delete state.surfaces[k];
  }
  if (kind === WEATHER.clear || kind === WEATHER.fog || kind === WEATHER.heat || kind === WEATHER.ash || kind === WEATHER.dust) { // nothing falls from the sky
    if (kind === WEATHER.heat) for (const [k, s] of Object.entries(state.surfaces)) if (s.type === SURFACE.water && s.rain) delete state.surfaces[k];
    return;
  }
  const wet = kind === WEATHER.rain || kind === WEATHER.storm;
  for (const [k, s] of Object.entries(state.surfaces)) {
    const x = +k % map.W, y = (+k / map.W) | 0;
    if (s.type === SURFACE.fire && chance(wet ? 0.35 : 0.1) && map.tiles[k] !== T.FLOOR) { delete state.surfaces[k]; react(G, ELEMENT.water, REACTION.wash, x, y); if (isFuel(G, +k) && !groundAt(state, +k)) setGround(G, +k, GROUND_ID.scorch); }
    else if (kind === WEATHER.snow && (s.type === SURFACE.water || s.type === SURFACE.blood) && !s.base && !s.e && !s.m && map.tiles[k] !== T.SHALLOW && chance(0.2)) state.surfaces[k] = ice(k); // puddles freeze
  }
  for (const ob of Object.values(state.entities)) if (ob.type === OBJECT.burning_tree && wet && chance(0.15)) { ob.type = OBJECT.tree; delete ob.burn; G.dirtyIndex = true; G.log('The rain puts out a burning tree.'); }
  for (const e of Object.values(state.entities)) {
    if (!isCreature(e) || e.dead || e.kind === KIND.npc || !outdoors(G, e)) continue;
    if (wet) {
      if (chance(0.2)) addStatus(G, e, STATUS_ID.wet, 2);
      if (e.st.burning && chance(0.25)) { delete e.st.burning; G.float(e, 'Doused', '#9fd8ff'); }
    } else if (kind === WEATHER.snow && e.st.burning && chance(0.1)) { delete e.st.burning; G.float(e, 'Smothered', '#ddd'); }
  }
  if (kind === WEATHER.snow) { // snow settles on open ground (and smothers fire there) until it melts (G11)
    const ps = G.players();
    for (let n = 0; n < 6 && ps.length; n++) {
      const p = ps[ri(0, ps.length - 1)], [x, y] = cellNear(p.x, p.y, 6);
      if (!map.inb(x, y) || !map.tilePass(x, y) || ![T.GRASS, T.FOREST, T.DIRT, T.SAND, T.ROCKY, T.ASH].includes(map.tile(x, y))) continue;
      const k = map.idx(x, y);
      if (!state.surfaces[k] && !groundAt(state, k)) setGround(G, k, GROUND_ID.snow, 40);
    }
  }
  if (wet) { // the rain fills hollows with puddles (low ground first)
    const ps = G.players();
    for (let n = 0; n < RAIN_PUDDLES && ps.length; n++) {
      const p = ps[ri(0, ps.length - 1)], [x, y] = cellNear(p.x, p.y, 7);
      if (!map.inb(x, y) || !map.tilePass(x, y) || ![T.GRASS, T.FOREST, T.DIRT, T.SAND].includes(map.tile(x, y))) continue;
      const k = map.idx(x, y);
      if (state.surfaces[k] || groundAt(state, k)) continue;
      const nb = neighbors(x, y).filter(([a, b]) => map.inb(a, b));
      if (!nb.length || nb.reduce((a, [q, r]) => a + map.elev[map.idx(q, r)], 0) / nb.length < map.elev[k]) continue; // not on a rise: water gathers in hollows and on flats
      if (chance(kind === WEATHER.storm ? 0.6 : 0.35)) state.surfaces[k] = { type: SURFACE.water, t: 3, rain: 1 };
    }
  }
  if (kind === WEATHER.storm && chance(0.4)) { // storm water pours into hollows and floods them (H5)
    const ps = G.players();
    if (ps.length) {
      const p = ps[ri(0, ps.length - 1)], [x, y] = cellNear(p.x, p.y, 7);
      if (map.inb(x, y) && map.tilePass(x, y) && [T.GRASS, T.FOREST, T.DIRT, T.SAND].includes(map.tile(x, y)) && !state.surfaces[map.idx(x, y)]) {
        const nb = neighbors(x, y).filter(([a, b]) => map.inb(a, b));
        if (nb.length && nb.reduce((q, [a, b]) => q + map.elev[map.idx(a, b)], 0) / nb.length >= map.elev[map.idx(x, y)] + 0.5) spill(G, x, y, LIQUID.water, { r: 1, vol: 1.5 });
      }
    }
  }
  if (kind === WEATHER.storm) {
    const pending = state.strike;
    if (pending) { // last round's warning comes down (the sky flashes first; this is the telegraph)
      delete state.strike;
      const tgt = state.entities[pending];
      if (tgt && !tgt.dead && near(tgt.x, tgt.y)) lightningStrike(G, tgt);
    } else if (chance(STRIKE)) {
      const tgt = pickStrike(G);
      if (tgt) { state.strike = tgt.id; react(G, ELEMENT.shock, REACTION.shock, tgt.x, tgt.y, { as: FX.boom, r: 1, c: '#d8e6ff' }); G.log('The air crackles — lightning is about to strike!', TONE.shock); }
    }
  }
}

/** Per-round surface aging and burning trees. */
const RIM_DRY = 0.1; // extra evaporation per open side of a liquid cell
const LIQUIDS = new Set([SURFACE.water, SURFACE.blood, SURFACE.oil, SURFACE.poison]);
export function tickSurfaces(G) {
  const { state, map } = G;
  const cl = climate(state);
  spreadGrassFire(G); // before the flames age, so every burning cell gets its full run of chances
  // a puddle dries from its rim inwards: a cell with open sides (thin edges, narrow tongues) evaporates faster than one in the middle
  const rim = new Map();
  for (const [k, s] of Object.entries(state.surfaces)) {
    if (!LIQUIDS.has(s.type)) continue;
    const x = +k % map.W, y = (+k / map.W) | 0;
    let open = 0;
    for (const [nx, ny] of neighbors(x, y)) { const o = map.inb(nx, ny) && state.surfaces[map.idx(nx, ny)]; if (!o || !LIQUIDS.has(o.type)) open++; }
    rim.set(k, open);
  }
  for (const [k, s] of Object.entries(state.surfaces)) {
    if (s.e) { s.e--; if (!s.e) delete s.e; }
    if (s.c && !--s.c) delete s.c; // oil thaws
    if (s.t > 0) {
      // liquids dry up faster the higher they lie (fire, ice, steam and smoke have their own clocks)
      s.t = LIQUIDS.has(s.type) ? round(s.t - dryRate(map.elev[k]) * (1 + RIM_DRY * (rim.get(k) || 0)) * cl.dry, 2)
        : s.type === SURFACE.ice ? round(s.t - cl.ice, 2) // frost lingers at night and under snow, melts fast by day or in the heat (W4)
        : s.t - 1;
      if (s.t <= 0) {
        delete state.surfaces[k];
        if (s.type === SURFACE.fire && isFuel(G, k)) setGround(G, k, GROUND_ID.scorch); // the grass has burnt
        else if (s.type === SURFACE.water && !s.base && !s.m && !s.rain && !groundAt(state, k) && [T.GRASS, T.FOREST, T.DIRT].includes(map.tiles[k])) setGround(G, k, GROUND_ID.mud, MUD_ROUNDS); // the puddle soaks in
        // the poison fades from a pool: the water is left (shallows are always water)
        if (s.type === SURFACE.steam && chance(0.5) && map.tiles[k] !== T.SHALLOW) state.surfaces[k] = { type: SURFACE.water, t: 2 };
        else if (isToxicWater(s) && map.tiles[k] !== T.SHALLOW) state.surfaces[k] = s.e ? { type: SURFACE.water, t: 2, e: s.e } : { type: SURFACE.water, t: 2 };
        continue;
      }
    }
    if (map.tiles[k] === T.SHALLOW && s.type === SURFACE.water && !s.e) delete state.surfaces[k];
  }
  advanceSpills(G);
  emitSmoke(G);
  weatherTick(G);
  lavaTick(G);
  for (const k in state.ground || {}) { const g = state.ground[k]; if (g.t && (g.type === GROUND_ID.snow && cl.ice >= 1.2 ? (g.t -= 3) : --g.t) <= 0) delete state.ground[k]; } // snow melts fast in the sun
  for (const ob of Object.values(state.entities)) {
    if (ob.type === OBJECT.burning_tree) {
      // spread to neighbours
      for (const [nx, ny] of withinRange(ob.x, ob.y, 1.5)) {
        if (nx === ob.x && ny === ob.y) continue;
        if (chance(0.14)) for (const n of G.objectsAt(nx, ny)) if (n.type === OBJECT.tree || n.type === OBJECT.scaffold) { n.type = n.type === OBJECT.tree ? OBJECT.burning_tree : OBJECT.burning_scaffold; n.burn = 3; G.dirtyIndex = true; }
        if (chance(0.05)) applyElement(G, nx, ny, ELEMENT.fire, { ignite: true });
      }
      if (--ob.burn <= 0) { ob.type = OBJECT.burnt_tree; delete ob.burn; }
    }
    if (ob.type === OBJECT.oil_seep && chance(0.35)) { // tar pits and oil seeps never run dry (H3)
      const free = [[ob.x, ob.y], ...neighbors(ob.x, ob.y)].filter(([nx, ny]) => map.inb(nx, ny) && map.tilePass(nx, ny) && !surfaceAt(state, map, map.idx(nx, ny)));
      if (free.length) { const [nx, ny] = free[ri(0, free.length - 1)]; state.surfaces[map.idx(nx, ny)] = { type: SURFACE.oil, t: 6 }; }
    }
    if (ob.type === OBJECT.geyser && nearParty(G, 25)(ob.x, ob.y)) geyserTick(G, ob);
    if (ob.type === OBJECT.fissure && nearParty(G, 25)(ob.x, ob.y)) fissureTick(G, ob);
    if (ob.type === OBJECT.bee_swarm) swarmTick(G, ob);
    if (ob.kind === KIND.enemy && !ob.dead && (ob.type === ENEMY.hydra || ob.type === ENEMY.storm_giant) && nearParty(G, 25)(ob.x, ob.y)) (ob.type === ENEMY.hydra ? hydraTick : giantTick)(G, ob);
    if (ob.type === OBJECT.stone_wall && --ob.life <= 0) { G.removeEnt(ob.id); G.fx({ type: FX.debris, x: ob.x, y: ob.y }); continue; }
    if (ob.type === OBJECT.burning_scaffold && --ob.burn <= 0) { G.removeEnt(ob.id); G.log('The scaffold collapses.'); continue; }
    if (ob.type === OBJECT.bush && ob.picked) { if (--ob.picked <= 0) delete ob.picked; }
  }
  // ice bridges over deep water: when one melts or is shattered, anyone still on it goes into the water (M2)
  let sig = 0;
  for (const k in state.surfaces) if (isBridge(state.surfaces[k], map.tiles[k])) sig = (sig * 31 + +k) | 0;
  if (sig !== (G._bridgeSig ?? 0)) { G._bridgeSig = sig; G.dirtyIndex = true; }
  plungeStranded(G);
}
function plungeStranded(G) {
  for (const e of Object.values(G.state.entities)) plungeCreature(G, e);
}
/** Anyone standing in deep water or lava with no ice or crust under them is pulled out, hurt (L1, M2). Returns true when they were. */
export function plungeCreature(G, e) {
  const { map, state } = G;
  if (!isCreature(e) || e.dead || e.kind === KIND.npc || e.flying) return false;
  const tl = map.tiles[map.idx(e.x, e.y)], su = state.surfaces[map.idx(e.x, e.y)];
  if ((tl !== T.DEEP && tl !== T.LAVA) || su?.type === SURFACE.ice || su?.type === SURFACE.crust) return false;
  const spot = withinRange(e.x, e.y, 8).filter(([x, y]) => walkable(map, G.index, x, y) && !G.creaturesAt(x, y).length && map.tiles[map.idx(x, y)] !== T.DEEP && map.tiles[map.idx(x, y)] !== T.LAVA).sort((a, b) => dist(a[0], a[1], e.x, e.y) - dist(b[0], b[1], e.x, e.y))[0];
  if (!spot) return false;
  if (tl === T.LAVA) {
    G.log(`${e.name} plunges into the lava and scrambles out, burning!`, TONE.fire);
    G.place(e, spot[0], spot[1]);
    if (!e.dead && resistOf(e, DAMAGE.fire) < 100) { addStatus(G, e, STATUS_ID.burning, 2); dealDamage(G, e, ri(10, 14), DAMAGE.fire, null, { noStatus: true }); }
    return true;
  }
  G.log(`${e.name} plunges into the freezing water and scrambles ashore!`, TONE.frost);
  G.place(e, spot[0], spot[1]);
  addStatus(G, e, STATUS_ID.wet, 2);
  if (!e.dead) dealDamage(G, e, ri(2, 4), DAMAGE.frost, null, { noStatus: true });
  return true;
}

/** Effects of the surface a creature stands on. when: 'enter' | 'turn' */
export function surfaceEffect(G, e, when) {
  if (e.dead || !isDamageableCreature(e) || e.flying) return;
  const k = G.map.idx(e.x, e.y), s = surfaceAt(G.state, G.map, k);
  const gt = groundAt(G.state, k)?.type;
  if (e.kind === KIND.enemy) for (const ob of G.objectsAt(e.x, e.y)) if (ob.type === OBJECT.trap) springTrap(G, ob, e); // hidden traps (I6)
  if (gt === GROUND_ID.gas && e.st.burning) { igniteGas(G, e.x, e.y, null); return; }
  if (gt === GROUND_ID.mud && (!s || s.type !== SURFACE.water)) { // mud drags at the feet and smothers flames (T3)
    addStatus(G, e, STATUS_ID.mired, 2);
    if (e.st.burning) { delete e.st.burning; G.float(e, 'Smothered', '#ddd'); }
  } else if (gt === GROUND_ID.resin || gt === GROUND_ID.crater) addStatus(G, e, STATUS_ID.mired, 1);
  else if (gt === GROUND_ID.rime && !(s && s.type !== SURFACE.ice)) addStatus(G, e, STATUS_ID.slippery, 1);
  else if (gt === GROUND_ID.vines && when === WHEN.enter) addStatus(G, e, STATUS_ID.rooted, 2); // thorny vines grab whoever walks in
  if (!s) return;
  switch (s.type) {
    case SURFACE.water: case SURFACE.blood: case SURFACE.steam:
      addStatus(G, e, STATUS_ID.wet, 2);
      if (s.type === SURFACE.steam && when === WHEN.turn && resistOf(e, DAMAGE.fire) < 100 && !e.dead && !e.downed) dealDamage(G, e, ri(1, 2), DAMAGE.fire, null, { noStatus: true }); // steam scalds (R2)
      if (s.e) { dealDamage(G, e, ri(3, 5), DAMAGE.shock, null, { noStatus: true }); addStatus(G, e, STATUS_ID.shocked, 1); }
      break;
    case SURFACE.ice:
      if (G.map.tiles[k] === T.SHALLOW && isHeavy(e) && crackIce(G, e.x, e.y)) { G.log(`The ice cracks under ${e.name}!`, TONE.frost); break; }
      addStatus(G, e, STATUS_ID.slippery, 2);
      if (!e.st.chilled && !e.st.frozen) addStatus(G, e, STATUS_ID.chilled, 1, { noEscalate: true });
      break;
    case SURFACE.oil: if (!s.c) { addStatus(G, e, STATUS_ID.oiled, 2); addStatus(G, e, STATUS_ID.slippery, 2); } break; // congealed oil does not cling
    case SURFACE.smoke: addStatus(G, e, STATUS_ID.blinded, 2); break; // choking smoke (S8)
    case SURFACE.fire:
      addStatus(G, e, STATUS_ID.burning, 2);
      if (!e.dead && !e.downed) dealDamage(G, e, ri(2, 4) * (s.pw ?? 1), DAMAGE.fire, null, { noStatus: true });
      break;
    case SURFACE.poison: {
      const pw = s.pw ?? 1; // quality, thinned out the further it has spread
      if (s.m) { // wading through fouled water
        addStatus(G, e, STATUS_ID.wet, 2);
        if (s.e) { dealDamage(G, e, ri(3, 5), DAMAGE.shock, null, { noStatus: true }); addStatus(G, e, STATUS_ID.shocked, 1); }
      }
      addStatus(G, e, STATUS_ID.poisoned, poisonTurns(pw), { pw });
      if (!e.dead && !e.downed) dealDamage(G, e, ri(1, 3) * pw, DAMAGE.poison, null, { noStatus: true });
      break;
    }
  }
}

// ---------------- damage ----------------
/** Riders that travel with an element's hit on a creature (the status the element itself brings is handled by elementHit). */
const RIDERS = {
  poison(G, c, o) { if ((o.riderChance == null || chance(o.riderChance)) && armorOf(c) > 0) addStatus(G, c, STATUS_ID.corroded); }, // acid eats armour
};

/** How the gear a creature wears changes the damage it takes (S10): metal conducts lightning and heats up when you burn; leather and wood insulate. */
export function gearMult(e, type) {
  const m = armorMat(e);
  if (!m.metal && !m.insulator) return 1;
  if (type === DAMAGE.shock) return m.metal ? 1.25 : 0.85;
  if (type === DAMAGE.fire && e.st?.burning) return m.metal ? 1.25 : 0.9;
  return 1;
}

export function dealDamage(G, t, amount, type, src, o = {}) {
  if (!t || t.dead) return 0;
  if (src?.dm && !o.dot) amount *= src.dm; // per-encounter enemy damage tuning
  if (t.kind === KIND.object) return damageObject(G, t, amount, type, src);
  if (!isDamageableCreature(t) || t.downed) return 0;
  const res = resistOf(t, type);
  if (res >= 100) {
    G.float(t, 'Immune', '#aaa');
    if (type === DAMAGE.poison && t.kind === KIND.enemy) heal(G, t, Math.ceil(amount / 2), true);
    return 0;
  }
  let mult = 1 - res / 100;
  if (type === DAMAGE.shock && t.st.wet) mult *= 1.5;
  if (type === DAMAGE.physical && t.st.frozen) { mult *= 1.5; delete t.st.frozen; G.float(t, 'Shatter!', '#e0f6ff'); }
  if (type === DAMAGE.fire && t.st.frozen) delete t.st.frozen;
  if (type === DAMAGE.fire && t.st.singed && !o.dot) { mult *= 1.5; delete t.st.singed; G.float(t, 'Singed!', STATUS.singed.c); }
  if (type === DAMAGE.physical && t.st.rooted && t.st.chilled) { mult *= 1.5; delete t.st.rooted; delete t.st.chilled; G.float(t, 'Brittle!', '#d6f2e0'); }
  mult *= gearMult(t, type);
  if (t.type === ENEMY.hydra && type === DAMAGE.fire) t.sear = state_round(G); // flames cauterise the stumps (L3)
  const viaEnv = !src || !!o.dot || !!o.env || (type === DAMAGE.shock && !!t.st.wet) || (type === DAMAGE.physical && (!!t.st.frozen || (!!t.st.rooted && !!t.st.chilled))); // the world did the work (F3)
  let dmg = amount;
  if (type === DAMAGE.physical) dmg = Math.max(1, dmg - armorOf(t));
  dmg = Math.max(0, Math.round(dmg * mult * (o.crit ? 1.5 : 1)));
  t.hp -= dmg;
  G.onDamage?.(src, t, dmg, type);
  if (t.kind === KIND.enemy && t.type === ENEMY.barrow_king && t.hp > 0) bossPhase(G, t);
  G.float(t, (o.crit ? 'Crit ' : '') + dmg, ELEMENT_COLOR[type] || '#fff');
  if (src && src !== t && !o.dot) G.fx({ type: FX.hit, x: t.x, y: t.y, to: t.id, fx: src.x, fy: src.y, id: G.ability });
  if (t.kind === KIND.enemy && (src?.kind === KIND.player || G.players().some((p) => dist(p.x, p.y, t.x, t.y) <= 12))) G.aggro(t);
  if (!o.noStatus && type !== DAMAGE.physical) elementHit(G, t, type);
  if (type === DAMAGE.physical && dmg >= 4 && chance(0.35) && !ENEMIES[t.type]?.res?.poison) {
    // bleeding creatures splash blood (which conducts and freezes!)
    const k = G.map.idx(t.x, t.y);
    if (!surfaceAt(G.state, G.map, k)) G.state.surfaces[k] = { type: SURFACE.blood, t: 4 };
  }
  if (t.hp <= 0 && !t.dead) {
    t.hp = 0;
    if (t.kind === KIND.player) downPlayer(G, t);
    else if (t.kind === KIND.npc) {
      t.dead = true;
      t.st = {};
      G.log(`${t.name} dies.`, TONE.bad);
      G.npcDefeated?.(t);
    } else killEnemy(G, t, src, viaEnv);
  }
  return dmg;
}

/** The Barrow King's court grows colder as he weakens: at two thirds and one third of his health the arena's water freezes over (L3). */
const KING_PHASES = [[2 / 3, 7], [1 / 3, 11]];
function bossPhase(G, t) {
  const ph = t.ph || 0;
  if (ph >= KING_PHASES.length || t.hp / maxHp(t) > KING_PHASES[ph][0]) return;
  t.ph = ph + 1;
  const r = KING_PHASES[ph][1];
  G.log(ph === 0 ? 'The Barrow King slams his blade down: the air turns to ice!' : 'The Barrow King howls — winter takes the whole barrow!', TONE.frost);
  G.fx({ type: FX.boom, x: t.x, y: t.y, r: 3, c: '#bfe8ff' });
  G.fx({ type: FX.shake, p: 8 });
  for (const [tx, ty] of circleTiles(t.x, t.y, r)) {
    const k = G.map.idx(tx, ty), s = G.state.surfaces[k];
    if (isWaterish(surfaceAt(G.state, G.map, k)) || G.map.tiles[k] === T.DEEP || s?.type === SURFACE.oil) applyElement(G, tx, ty, ELEMENT.frost, { src: t });
  }
  for (const p of G.players()) if (dist(p.x, p.y, t.x, t.y) <= r && !p.downed) addStatus(G, p, STATUS_ID.chilled, ph === 0 ? 1 : 2);
}

export function heal(G, t, amount, quiet, source) {
  if (!t || t.dead) return;
  const revived = t.downed;
  if (t.downed) { t.downed = false; G.log(`${t.name} is back on their feet!`, TONE.good); }
  const before = t.hp;
  t.hp = Math.min(maxHp(t), t.hp + amount);
  if (!quiet || t.hp > before) G.float(t, '+' + (t.hp - before), '#6ee07a');
  if (revived && t.kind === KIND.player && source?.kind === KIND.player && source !== t) {
    G.questEvent?.(EVENT.ally_revived, t.cls, { actor: source, data: { recipientId: t.id } });
  }
}

function downPlayer(G, t) {
  t.downed = true;
  t.st = {};
  G.log(`${t.name} is down!`, TONE.bad);
  G.fx({ type: FX.boom, x: t.x, y: t.y, r: 0, c: '#a00' });
}

/** F3: kills the environment did (surfaces, burning, lightning, shattering, shock on the wet) pay half as much XP again and are counted per level. */
const ENV_XP = 0.5;
function killEnemy(G, t, src, env = false) {
  const def = ENEMIES[t.type];
  t.dead = true;
  t.st = {};
  t.items = [];
  for (const [id, a, b, p] of def.loot) if (chance(p)) { const q = ri(a, b); if (q > 0) t.items.push({ id, q }); }
  G.log(`${t.name} dies.`, TONE.good);
  if (def.deathEl) applyElement(G, t.x, t.y, def.deathEl, { ignite: true });
  // XP to the whole party
  const bonus = env && !def.boss ? Math.max(1, Math.round(def.xp * ENV_XP)) : 0;
  if (bonus) {
    G.state.envKills = (G.state.envKills || 0) + 1;
    G.log(`✦ Elemental kill! +${bonus} XP (${G.state.envKills} this level)`, TONE.good);
    G.float(t, `+${bonus} XP`, '#ffd86b');
  }
  for (const p of G.players()) {
    p.xp += def.xp + bonus;
    while (p.xp >= p.level * 100) {
      p.xp -= p.level * 100;
      p.level++;
      p.pts += 2;
      p.maxHp = maxHp(p);
      p.hp = p.maxHp;
      G.log(`${p.name} reached level ${p.level}! (+2 attribute points)`, TONE.good);
      for (const id of CLASSES[p.cls]?.learn?.[p.level] || []) if (!p.skills.some((sk) => sk.id === id)) { p.skills.push({ id, cd: 0 }); G.log(`${p.name} learns ${id.replace(/_/g, ' ')}!`, TONE.good); }
      G.fx({ type: FX.levelup, x: p.x, y: p.y });
      G.questEvent?.(EVENT.player_level_up, p.cls, { actor: p, data: { level: p.level } });
    }
  }
  G.dirtyIndex = true;
  G.enemyDefeated?.(t, src);
}

export function damageObject(G, ob, amount, type, source) {
  const d = OBJECTS[ob.type];
  if (!d?.destructible || ob.gone) return 0;
  if (ob.type === OBJECT.barrel && type === DAMAGE.fire && (ob.liquid === BARREL.oil || ob.liquid === BARREL.powder)) amount = 99;
  if (ob.type === OBJECT.frozen_falls && type === DAMAGE.fire) amount *= 3; // flames melt it fast
  ob.hp = (ob.hp ?? d.hp) - amount;
  G.float(ob, String(amount > 50 ? '' : amount), '#ddd');
  if (ob.hp > 0) return amount;
  ob.gone = true;
  G.removeEnt(ob.id);
  const { x, y } = ob;
  if (ob.type === OBJECT.stone_wall) {
    G.fx({ type: FX.debris, x, y });
    G.log('The stone wall crumbles.');
  } else if (ob.type === OBJECT.hive) hiveBroken(G, ob);
  else if (ob.type === OBJECT.frozen_falls) releaseWater(G, x, y, 8, 'The ice wall shatters and the water behind it comes roaring out!');
  else if (ob.type === OBJECT.loose_rock) rockfall(G, ob);
  else if (ob.type === OBJECT.lantern) { // a lit lantern falls and spills its oil, which catches (H7)
    G.fx({ type: FX.debris, x, y });
    G.log('The lantern crashes down and its burning oil splashes out!', TONE.fire);
    spill(G, x, y, LIQUID.oil, { r: 1, vol: 1 });
    applyElement(G, x, y, ELEMENT.fire, { ignite: true });
  } else if (ob.type === OBJECT.crate) {
    G.fx({ type: FX.debris, x, y });
    if (ob.items?.length) G.dropItems(x, y, ob.items);
    G.log('The crate splinters.');
  } else if (ob.type === OBJECT.barrel) {
    switch (ob.liquid) {
      case BARREL.oil:
        if (type === DAMAGE.fire) {
          G.log('The oil barrel explodes!', TONE.fire);
          G.fx({ type: FX.boom, element: ELEMENT.explosion, variant: ELEMENT.fire, x, y, r: 2, c: '#ff7a2e' });
          applyArea(G, x, y, 2, ELEMENT.oil);
          applyArea(G, x, y, 2, ELEMENT.fire, { ignite: true });
          for (const [tx, ty] of circleTiles(x, y, 1)) for (const c of G.creaturesAt(tx, ty)) dealDamage(G, c, ri(5, 9), DAMAGE.fire, null);
        } else { spill(G, x, y, LIQUID.oil, { r: 1, vol: barrelVolume(ob.uses), ql: ob.ql }); G.log('Oil spills everywhere.'); }
        break;
      case BARREL.powder:
        G.log('The powder keg EXPLODES!', TONE.fire);
        G.fx({ type: FX.boom, element: ELEMENT.explosion, variant: ELEMENT.fire, x, y, r: 3, c: '#ffcf4a' });
        G.fx({ type: FX.shake, p: 10 });
        for (const [tx, ty] of circleTiles(x, y, 2)) {
          crackIce(G, tx, ty);
          for (const c of G.creaturesAt(tx, ty)) dealDamage(G, c, ri(10, 16), DAMAGE.physical, null);
          for (const o2 of G.objectsAt(tx, ty)) if (OBJECTS[o2.type]?.destructible) G.later(150, () => damageObject(G, o2, 99, DAMAGE.fire, source));
        }
        applyArea(G, x, y, 1, ELEMENT.fire, { ignite: true });
        blastTerrain(G, x, y, 3);
        break;
      default:
        G.log(`The ${objName(ob).toLowerCase()} bursts.`);
        spill(G, x, y, ob.liquid, { r: 1, vol: barrelVolume(ob.uses), ql: ob.ql });
    }
  }
  G.questEvent?.(EVENT.object_destroyed, ob.type, { actor: source?.kind === KIND.player ? source : undefined,
    data: { entityId: ob.id, site: ob.questSite, x, y, damageType: type } });
  return amount;
}

/** Blasts change the land (R5): trees are felled, boulders shattered into stone, locked chests burst open. */
/** R5: a big blast brings down the free-standing walls of ruins and camps (not building walls, not mountains). */
function breachWalls(G, x, y, r) {
  const info = G.state.levelInfo, walls = info?.walls;
  if (!walls?.length) return 0;
  const cx = hx(x, y), cz = hz(x, y), inBuilding = (px, pz) => (info.buildings || []).some((b) => px >= b.ax - 0.4 && px <= b.bx + 0.4 && pz >= b.az - 0.4 && pz <= b.bz + 0.4);
  const gone = walls.filter(([ax, az, bx, bz, , , ofHouse]) => {
    if (ofHouse || inBuilding((ax + bx) / 2, (az + bz) / 2)) return false;
    const l2 = (bx - ax) ** 2 + (bz - az) ** 2, t = l2 ? Math.max(0, Math.min(1, ((cx - ax) * (bx - ax) + (cz - az) * (bz - az)) / l2)) : 0;
    return Math.hypot(cx - (ax + (bx - ax) * t), cz - (az + (bz - az) * t)) <= r;
  });
  if (!gone.length) return 0;
  info.walls = walls.filter((w) => !gone.includes(w));
  info.wallRev = (info.wallRev || 0) + 1;
  const br = (info.breaches ||= []);
  for (const [tx, ty] of circleTiles(x, y, r + 0.5)) if (G.map.inb(tx, ty) && G.map.tile(tx, ty) === T.WALL && !br.includes(G.map.idx(tx, ty))) br.push(G.map.idx(tx, ty));
  G.dirtyIndex = true;
  return gone.length;
}
export function blastTerrain(G, x, y, r) {
  let felled = 0, shattered = 0;
  for (const [tx, ty] of circleTiles(x, y, r)) {
    for (const ob of G.objectsAt(tx, ty)) {
      if (ob.type === OBJECT.tree || ob.type === OBJECT.burning_tree || ob.type === OBJECT.burnt_tree) {
        G.dropItems(tx, ty, ob.type === OBJECT.burnt_tree ? [{ id: ITEM.charcoal, q: ri(1, 2) }] : [{ id: ITEM.wood, q: ri(1, 2) }]);
        ob.type = OBJECT.stump; delete ob.uses; delete ob.burn; G.dirtyIndex = true; felled++;
      } else if (ob.type === OBJECT.rock) {
        G.dropItems(tx, ty, [{ id: ITEM.stone, q: ri(1, 2) }]);
        G.removeEnt(ob.id); shattered++;
      } else if (ob.type === OBJECT.chest && ob.locked) { ob.locked = false; G.log('The blast bursts the lock open.', TONE.good); }
    }
  }
  const breached = breachWalls(G, x, y, r);
  if (felled || shattered || breached) {
    G.fx({ type: FX.debris, x, y });
    if (breached) G.log('The blast brings down a section of wall!', TONE.good);
    G.log(`The blast ${felled ? `fells ${felled} tree${felled > 1 ? 's' : ''}` : ''}${felled && shattered ? ' and ' : ''}${shattered ? `shatters ${shattered} boulder${shattered > 1 ? 's' : ''}` : ''}.`, TONE.sys);
  }
}
/** F4: a big blast scars the ground for the rest of the level: rubble that drags at the feet (and is no fuel for fire). */
const CRATERABLE = [T.GRASS, T.FOREST, T.DIRT, T.SAND, T.ASH, T.ROCKY];
function leaveCrater(G, x, y, r) {
  for (const [tx, ty] of circleTiles(x, y, r * 0.6)) {
    if (!G.map.inb(tx, ty) || !CRATERABLE.includes(G.map.tile(tx, ty))) continue;
    const k = G.map.idx(tx, ty), g = groundAt(G.state, k);
    if (!g || g.type === GROUND_ID.scorch || g.type === GROUND_ID.mud) setGround(G, k, GROUND_ID.crater);
  }
}
export function explosion(G, x, y, r, dmg, type, src) {
  for (const [tx, ty] of circleTiles(x, y, r)) crackIce(G, tx, ty);
  if (r >= 2) { blastTerrain(G, x, y, r); leaveCrater(G, x, y, r); }
  G.fx({ type: FX.boom, element: ELEMENT.explosion, variant: ELEMENT.fire, x, y, r, c: type === DAMAGE.fire ? '#ff7a2e' : '#ffcf4a' });
  if (r >= 2) G.fx({ type: FX.shake, p: 8 });
  for (const [tx, ty] of circleTiles(x, y, r)) {
    for (const c of G.creaturesAt(tx, ty)) dealDamage(G, c, ri(dmg[0], dmg[1]), type, src);
    for (const ob of G.objectsAt(tx, ty)) if (OBJECTS[ob.type]?.destructible) G.later(150, () => damageObject(G, ob, ri(dmg[0], dmg[1]), type === DAMAGE.physical ? DAMAGE.fire : type, src));
  }
}

export { addItem };

/**
 * One elemental hit on a tile: damages every creature standing there, applies the element to the tile
 * (always with `src`) and any element-tied rider (poison corrodes armour). Abilities, weapon coats and
 * thrown items all go through this so they stay in step with the interaction rules.
 * dmg: a number, or a function called once per creature (so each rolls its own damage); null/undefined = no damage.
 * o: { miss, type (damage type if not el), crit, noStatus, riders:false, riderChance, tile:false | applyElement opts, targets }
 */
export function strike(G, src, x, y, el, dmg, o = {}) {
  const hit = [];
  if (dmg != null && !o.miss) {
    for (const c of o.targets || G.creaturesAt(x, y)) {
      const n = typeof dmg === 'function' ? dmg(c) : dmg;
      dealDamage(G, c, n, o.type || el, src, { crit: o.crit, noStatus: o.noStatus });
      if (o.riders !== false) RIDERS[el]?.(G, c, o);
      hit.push(c);
    }
  }
  if (o.tile !== false) applyElement(G, x, y, el, { src, ...(o.tile || null) });
  return hit;
}
