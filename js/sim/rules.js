// Core interaction rules: statuses, surfaces & elements, damage, death.
// All functions take the host Game `G` and mutate authoritative state.
import { T, TILES } from '../data/tiles.js';
import { ITEMS } from '../data/items.js';
import { ENEMIES } from '../data/enemies.js';
import { OBJECTS, objName } from '../data/objects.js';
import { ri, chance, circleTiles, withinRange, dist } from '../util.js';
import { neighbors, hx, hz } from './hex.js';
import { armorOf, resistOf, maxHp, addItem } from './entities.js';
import { isCreature } from './map.js';
import { FLOW, BURN_MIN, DEFAULT_QL, clampQl, qualMult, qualName, reachOf, spreadRate, durScale, hopsThisRound, barrelVolume } from '../data/liquids.js';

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
  nightsight: { n: 'Nightsight', c: '#b48cff', d: 'Sees in the dark: darkness counts as dim, dim as lit.' },
};
const STATUS_IMMUNITY = { burning: 'fire', chilled: 'frost', frozen: 'frost', shocked: 'shock', poisoned: 'poison' };

export function addStatus(G, e, s, turns = 2, o = {}) {
  if (!isCreature(e) || e.dead || e.kind === 'npc') return;
  const imm = STATUS_IMMUNITY[s];
  if (imm && resistOf(e, imm) >= 100) return;
  const st = e.st;
  switch (s) {
    case 'burning':
      if (st.wet) { delete st.wet; G.fx({ type: 'puff', x: e.x, y: e.y }); G.float(e, 'Sizzle', '#ddd'); return; }
      if (st.frozen) { delete st.frozen; G.float(e, 'Thawed', '#cdefff'); return; }
      if (st.oiled) {
        delete st.oiled; turns += 1;
        G.log(`${e.name}'s oil flares up!`, 'fire');
        dealDamage(G, e, ri(3, 5), 'fire', null, { noStatus: true });
      }
      break;
    case 'wet':
      delete st.burning;
      if (e.eq?.offhand?.id === 'lit_torch') { e.eq.offhand = { id: 'torch', q: 1 }; G.log(`${e.name}'s torch sputters out.`); G.fx({ type: 'puff', x: e.x, y: e.y }); }
      if (st.chilled) { delete st.chilled; s = 'frozen'; turns = 1; }
      break;
    case 'chilled':
      delete st.burning;
      if (!o.noEscalate && (st.wet || st.chilled)) { delete st.wet; delete st.chilled; s = 'frozen'; turns = 1; }
      break;
    case 'shocked':
      if (st.wet || st.shocked) { delete st.shocked; s = 'stunned'; turns = 1; }
      break;
    case 'frozen':
      delete st.burning; delete st.wet;
      break;
  }
  if (s === 'frozen' || s === 'stunned') {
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
  if (s === 'poisoned') {
    // how strong the poison is (a Virulent brew bites harder than a Weak one); the strongest dose wins while it lasts
    const pw = o.pw ?? 1;
    (e.stp ||= {}).poisoned = st.poisoned ? Math.max(e.stp.poisoned ?? 1, pw) : pw;
  }
  st[s] = Math.max(st[s] || 0, turns);
}

/** Damage-over-time and duration countdown; called at turn start (combat) or each realtime round. */
export function tickStatuses(G, e) {
  const st = e.st;
  if (st.burning) dealDamage(G, e, ri(3, 5), 'fire', null, { noStatus: true, dot: true });
  if (st.poisoned && !e.dead && !e.downed) dealDamage(G, e, ri(2, 4) * (e.stp?.poisoned ?? 1), 'poison', null, { noStatus: true, dot: true });
  for (const k of Object.keys(st)) {
    st[k]--;
    if (st[k] <= 0) { delete st[k]; if (k === 'poisoned') delete e.stp; }
  }
}

const ELEMENT_STATUS = { fire: 'burning', frost: 'chilled', shock: 'shocked', poison: 'poisoned', water: 'wet', oil: 'oiled' };
export function elementHit(G, e, el, turns = 2) {
  const s = ELEMENT_STATUS[el];
  if (s) addStatus(G, e, s, s === 'shocked' || s === 'chilled' ? 1 : turns);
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
const BASE_WATER = Object.freeze({ type: 'water', t: -1, base: true });

/** Surface at tile key (works on any state + map; shallows are permanent water). */
export function surfaceAt(state, map, k) {
  const s = state.surfaces[k];
  if (s) return s;
  return map.tiles[k] === T.SHALLOW ? BASE_WATER : null;
}
export function surfaceName(s) {
  if (!s) return '';
  const q = s.ql != null && (s.type === 'poison' || s.type === 'oil') ? ` (${qualName(s.ql)})` : '';
  return (s.e ? 'Electrified ' : '') + (s.type === 'poison' && s.m ? 'Toxic Water' : SURF[s.type].n) + q;
}
/** Poison dissolved in a pool: still water as far as wading, conducting, freezing and boiling go. */
export const isToxicWater = (s) => s?.type === 'poison' && !!s.m;

function setSurf(G, k, type, t, e = 0, extra = null) {
  const shallow = G.map.tiles[k] === T.SHALLOW;
  if (!type) {
    delete G.state.surfaces[k];
    return;
  }
  if (shallow && type === 'water' && !e) { delete G.state.surfaces[k]; return; }
  const s = e ? { type, t, e } : { type, t };
  if (extra) Object.assign(s, extra);
  G.state.surfaces[k] = s;
}

const DUR = { water: 6, blood: 6, oil: 7, poison: 5, fire: 3, ice: 4, steam: 3, smoke: 4 };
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
  limit *= 4; // limits were set for 1 m tiles; cells are half a metre
  const out = [], seen = new Set([map.idx(x, y)]), q = [[x, y]];
  while (q.length && out.length < limit) {
    const [cx, cy] = q.shift();
    out.push([cx, cy]);
    for (const [nx, ny] of neighbors(cx, cy)) {
        if (!map.inb(nx, ny)) continue;
        const k = map.idx(nx, ny);
        if (seen.has(k)) continue;
        seen.add(k);
        if (pred(surfaceAt(state, map, k))) q.push([nx, ny]);
      }
  }
  return out;
}

const isWaterish = (s) => s && (s.type === 'water' || s.type === 'blood' || isToxicWater(s));

/**
 * Applies an element to a tile. Liquids (water, oil, poison, blood) create surfaces;
 * energies (fire, frost, shock) transform them. This is where the combo magic lives.
 */
export function applyElement(G, x, y, el, o = {}) {
  const { map, state } = G;
  if (!map.inb(x, y)) return;
  const tile = map.tile(x, y);
  if (!TILES[tile].pass) return;
  const k = map.idx(x, y);
  const s = surfaceAt(state, map, k);
  const cur = s?.type || null;
  const here = () => G.creaturesAt(x, y);

  switch (el) {
    case 'water':
    case 'blood':
      if (cur === 'fire') { setSurf(G, k, 'steam', DUR.steam); G.fx({ type: 'puff', x, y }); }
      else if (cur === 'smoke') setSurf(G, k, el, DUR[el]); // water knocks the smoke down
      else if (cur === 'ice' || cur === 'oil') { /* water slides off */ }
      else if (isToxicWater(s)) { s.pw = Math.max(0.25, round((s.pw ?? 1) * 0.85, 2)); s.t = Math.max(s.t, life(DUR.water, 1, durScale(o.vol))); } // clean water dilutes it
      else if (cur === 'water' || cur === 'blood') setSurf(G, k, cur, Math.max(s.t, life(DUR[cur], 1, durScale(o.vol))), s.e || 0);
      else setSurf(G, k, el, life(DUR[el], 1, durScale(o.vol)));
      for (const c of here()) addStatus(G, c, 'wet', 2);
      for (const ob of G.objectsAt(x, y)) if ((ob.type === 'campfire' || ob.type === 'forge') && ob.lit) { ob.lit = false; G.log(`The ${OBJECTS[ob.type].n.toLowerCase()} is doused.`); }
      for (const ob of G.objectsAt(x, y)) if (ob.type === 'burning_tree') { ob.type = 'burnt_tree'; delete ob.burn; }
      break;
    case 'oil': {
      const pt = potencyOf(o);
      if (cur === 'fire') setSurf(G, k, 'fire', DUR.fire + 1);
      else if (cur !== 'ice') setSurf(G, k, 'oil', life(DUR.oil, 1, durScale(o.vol)), 0, potExtra(pt));
      for (const c of here()) addStatus(G, c, cur === 'fire' ? 'burning' : 'oiled', 2);
      break;
    }
    case 'smoke':
      if (cur !== 'fire') setSurf(G, k, 'smoke', DUR.smoke);
      G.fx({ type: 'puff', x, y });
      break;
    case 'poison': {
      const pt = potencyOf(o), ds = durScale(o.vol);
      let pw = pt.pw;
      if (cur === 'fire') { poisonBlast(G, x, y, pw); setSurf(G, k, 'fire', DUR.fire); }
      else if (cur === 'water' || isToxicWater(s)) {
        // poured into a pool it dissolves: the water stays water, only fouled, and the poison spreads through it
        if (cur === 'poison') pw = Math.max(pw, s.pw ?? 1);
        setSurf(G, k, 'poison', life(TOXIC_DUR, pw, ds), s.e || 0, { m: 1, ...potExtra({ ql: pt.ql, pw }) });
        for (const c of here()) addStatus(G, c, 'wet', 2);
      } else if (cur !== 'ice') {
        if (cur === 'poison') pw = Math.max(pw, s.pw ?? 1);
        setSurf(G, k, 'poison', life(DUR.poison, pw, ds), 0, potExtra({ ql: pt.ql, pw }));
      }
      if (cur !== 'fire') for (const c of here()) addStatus(G, c, 'poisoned', poisonTurns(pw), { pw });
      break;
    }
    case 'fire': {
      if (cur === 'oil') {
        const tiles = floodSame(G, x, y, (q) => q?.type === 'oil', 700);
        tiles.forEach(([tx, ty], i) => {
          const kk = map.idx(tx, ty);
          const pw = state.surfaces[kk]?.pw ?? 1; // strong oil burns longer and hotter
          setSurf(G, kk, 'fire', life(DUR.fire + 1, pw), 0, pw !== 1 ? { pw } : null);
          G.fx({ type: 'flare', x: tx, y: ty, delay: Math.min(i * 25, 200) }); // the whole slick goes up at once
          for (const c of G.creaturesAt(tx, ty)) { addStatus(G, c, 'burning', 3); dealDamage(G, c, ri(3, 6) * pw, 'fire', o.src, { noStatus: true }); }
          burnObjects(G, tx, ty);
        });
        if (tiles.length > 2) G.log(`The oil goes up in flames!`, 'fire');
        return;
      }
      if (cur === 'poison' && !s.m) {
        if ((s.pw ?? 1) < BURN_MIN) return; // too thin to catch
        const tiles = floodSame(G, x, y, (q) => q?.type === 'poison' && !q.m && (q.pw ?? 1) >= BURN_MIN, 150);
        // one blast per square metre of poison (cells are half a metre; blasts overlap anyway)
        const blasted = new Set();
        tiles.forEach(([tx, ty]) => {
          const kk = map.idx(tx, ty), pw = state.surfaces[kk]?.pw ?? 1;
          setSurf(G, kk, 'fire', DUR.fire);
          const b = Math.floor(hx(tx, ty)) + ',' + Math.floor(hz(tx, ty));
          if (!blasted.has(b)) { blasted.add(b); poisonBlast(G, tx, ty, pw); }
        });
        G.log(`The poison cloud explodes!`, 'fire');
        return;
      }
      if (isWaterish(s)) { setSurf(G, k, 'steam', DUR.steam); G.fx({ type: 'puff', x, y }); for (const c of here()) addStatus(G, c, 'wet', 2); }
      else if (cur === 'ice') setSurf(G, k, 'water', DUR.water);
      else if (cur === 'fire') s.t = Math.max(s.t, DUR.fire);
      else if (cur === 'steam') { /* nothing */ }
      else if (o.ignite) setSurf(G, k, 'fire', 2);
      if (cur !== 'steam' && !isWaterish(s) && cur !== 'ice' && (cur === 'fire' || o.ignite)) for (const c of here()) addStatus(G, c, 'burning', 2);
      burnObjects(G, x, y);
      break;
    }
    case 'frost': {
      if (isWaterish(s)) {
        const tiles = floodSame(G, x, y, isWaterish, 40);
        for (const [tx, ty] of tiles) {
          const kk = map.idx(tx, ty);
          setSurf(G, kk, 'ice', DUR.ice);
          for (const c of G.creaturesAt(tx, ty)) addStatus(G, c, 'frozen', 1);
        }
        if (tiles.length > 1) G.log('The water freezes solid!', 'frost');
      } else if (cur === 'fire') { setSurf(G, k, null); G.fx({ type: 'puff', x, y }); }
      else if (cur === 'steam') setSurf(G, k, 'water', DUR.water);
      for (const c of here()) addStatus(G, c, 'chilled', 1);
      for (const ob of G.objectsAt(x, y)) if ((ob.type === 'campfire' || ob.type === 'forge') && ob.lit) ob.lit = false;
      break;
    }
    case 'shock': {
      if (isWaterish(s) || cur === 'steam') {
        const pred = cur === 'steam' ? (q) => q?.type === 'steam' : isWaterish;
        const tiles = floodSame(G, x, y, pred, 60);
        for (const [tx, ty] of tiles) {
          const kk = map.idx(tx, ty);
          const sv = surfaceAt(state, map, kk);
          const live = { ...sv, t: sv.t < 0 ? -1 : Math.max(sv.t, 2), e: 2 }; // toxic water stays toxic while it conducts
          delete live.base;
          state.surfaces[kk] = live;
          for (const c of G.creaturesAt(tx, ty)) {
            dealDamage(G, c, ri(3, 6), 'shock', o.src, { noStatus: true });
            addStatus(G, c, 'shocked', 1);
          }
        }
        G.fx({ type: 'zap', tiles: tiles.slice(0, 30) });
        if (tiles.length > 1) G.log('Electricity arcs through the water!', 'shock');
      }
      break;
    }
  }
}

export function applyArea(G, x, y, r, el, o) {
  for (const [tx, ty] of circleTiles(x, y, r)) applyElement(G, tx, ty, el, o);
}

// ---------------- spills: volume and quality ----------------
// A spill lands in a splash (radius r) and then keeps creeping outwards on its own, round by round.
// How far and how fast depend on how much there is (`vol`: a flask is 1, a barrel 10) and how strong
// it is (`ql`, tiers 1-5). See data/liquids.js for the numbers. A cell on the leading edge carries the
// rest of the spill's journey: w = reach left, sp = cells per round, d = potency lost per cell,
// ds = duration scale of the volume.
const HOP_MS_COMBAT = 450, HOP_MS_FREE = 1100; // gap between the hops of one round, as shown
const minCost = (liquid) => Math.min(...Object.values(FLOW[liquid]));

/** What kind of ground a cell is for a spreading liquid, or null if it cannot go there. */
function flowMedium(G, k, from) {
  const { map, state } = G;
  const x = k % map.W, y = (k / map.W) | 0;
  if (!map.tilePass(x, y)) return null;
  if (Math.abs(map.elev[k] - map.elev[from]) >= 2) return null; // liquids don't climb cliffs
  const s = surfaceAt(state, map, k);
  if (!s) return 'ground';
  return s.type === 'water' ? 'water' : null; // anything else (oil, ice, fire, blood...) is in the way
}

/**
 * Pours `vol` of `liquid` of quality `ql` onto (x, y): a splash of radius r now (r: null = the single
 * cell), then a creep outwards where the liquid can flow. Poison and oil run far through water, hardly
 * at all over dry ground; with no `vol` it is a plain splash.
 */
export function spill(G, x, y, liquid, o = {}) {
  const { map, state } = G;
  const vol = o.vol ?? 1, r = o.r === undefined ? 1 : o.r;
  const cells = r === null ? [[x, y]] : circleTiles(x, y, r).filter(([a, b]) => map.inb(a, b));
  const inWater = cells.some(([a, b]) => surfaceAt(state, map, map.idx(a, b))?.type === 'water');
  for (const [tx, ty] of cells) applyElement(G, tx, ty, liquid, { src: o.src, ql: o.ql, vol });
  const flow = FLOW[liquid];
  if (!flow) return;
  const ql = o.ql != null ? clampQl(o.ql) : DEFAULT_QL;
  const pw0 = liquid === 'water' ? 1 : qualMult(ql);
  const reach = reachOf(vol, ql);
  if (reach < minCost(liquid)) return;
  const set = new Set(cells.map(([a, b]) => map.idx(a, b)));
  let seeded = 0;
  for (const [tx, ty] of cells) {
    const k = map.idx(tx, ty), sf = state.surfaces[k];
    if (sf?.type !== liquid) continue; // the cell did something else (it burned, froze...)
    if (!neighbors(tx, ty).some(([nx, ny]) => map.inb(nx, ny) && !set.has(map.idx(nx, ny)))) continue; // inside the splash
    sf.w = round(reach, 1); sf.sp = round(spreadRate(vol, ql), 2); sf.d = round((0.5 * pw0) / reach, 3); sf.ds = round(durScale(vol), 2);
    if (liquid !== 'water') sf.pw = sf.pw ?? round(pw0, 2);
    seeded++;
  }
  if (seeded && inWater && liquid === 'poison') G.log(`The poison clouds the water and begins to spread${vol >= 5 ? ' — fast' : ''}.`, 'bad');
  else if (seeded && inWater && liquid === 'oil') G.log('The oil spreads out across the water.');
}

const FLOW_LIFE = { poison: { water: TOXIC_DUR, ground: DUR.poison }, oil: { water: DUR.oil, ground: DUR.oil }, water: { ground: DUR.water } };

function creepFrom(G, k, s, tick) {
  const { map, state } = G;
  const x = k % map.W, y = (k / map.W) | 0;
  const flow = FLOW[s.type];
  let touchesFire = false;
  for (const [nx, ny] of neighbors(x, y)) {
    if (!map.inb(nx, ny)) continue;
    const nk = map.idx(nx, ny);
    const there = state.surfaces[nk];
    if (there?.type === 'fire') { touchesFire = true; continue; }
    const med = flowMedium(G, nk, k);
    const cost = med && flow[med];
    if (!cost || s.w < cost) continue;
    const pw = s.type === 'water' ? null : Math.max(0.25, round((s.pw ?? 1) - (s.d || 0), 2));
    const c = { type: s.type, t: life(FLOW_LIFE[s.type][med], pw ?? 1, s.ds), h: tick.step * tick.gap };
    if (s.type === 'poison' && med === 'water') c.m = 1;
    if (there?.e) c.e = there.e; // an electrified pool stays electrified
    if (s.ql != null) c.ql = s.ql;
    if (pw != null) c.pw = pw;
    const left = round(s.w - cost, 1);
    if (left >= minCost(s.type)) { c.w = left; c.sp = s.sp; c.d = s.d; c.ds = s.ds; }
    state.surfaces[nk] = c;
    // anyone standing there is caught when the wave reaches them, not before
    const type = s.type;
    const reach = () => {
      if (state.surfaces[nk]?.type !== type) return;
      for (const cr of G.creaturesAt(nx, ny)) {
        if (type === 'poison') addStatus(G, cr, 'poisoned', poisonTurns(pw), { pw });
        else if (type === 'oil') addStatus(G, cr, 'oiled', 2);
        else addStatus(G, cr, 'wet', 2);
      }
    };
    if (c.h > 0) G.later(c.h, reach); else reach();
    if (c.w) tick.next.push(nk);
  }
  delete s.w; delete s.sp; delete s.d; delete s.ds; // this cell has done its part
  // a slick that reaches a flame catches; a poison cloud that reaches one explodes
  if (touchesFire && (s.type === 'oil' || (s.type === 'poison' && !s.m))) tick.ignite.push([x, y]);
}

/** Moves every spill's leading edge on by this round's share of cells. */
function advanceSpills(G) {
  const { state } = G;
  const n = (state.stick = (state.stick || 0) + 1);
  let cur = [];
  for (const k in state.surfaces) {
    const s = state.surfaces[k];
    if (s.h !== undefined) delete s.h; // last round's arrival stagger has been played
    if (s.w > 0) cur.push(+k);
  }
  // the cells won by each hop of a round appear one after the other (the renderer fades them in by `h` ms)
  const gap = state.combat ? HOP_MS_COMBAT : HOP_MS_FREE;
  const tick = { next: [], ignite: [] };
  for (let step = 0; cur.length; step++) {
    tick.next = []; tick.step = step; tick.gap = gap;
    for (const k of cur) {
      const s = state.surfaces[k];
      if (!s || !(s.w > 0)) continue;
      if (hopsThisRound(s.sp ?? 1, n) <= step) continue; // slow spills wait for a later round (still a front)
      creepFrom(G, k, s, tick);
    }
    cur = tick.next;
  }
  for (const [x, y] of tick.ignite) applyElement(G, x, y, 'fire', { ignite: true });
}

function poisonBlast(G, x, y, pw = 1) {
  G.fx({ type: 'boom', x, y, r: 1, c: '#a6e34a' });
  for (const [tx, ty] of circleTiles(x, y, 1)) for (const c of G.creaturesAt(tx, ty)) dealDamage(G, c, ri(4, 7) * pw, 'fire', null, {});
}

function burnObjects(G, x, y) {
  for (const ob of G.objectsAt(x, y)) {
    if (ob.type === 'tree') { ob.type = 'burning_tree'; ob.burn = 3; G.log('A tree catches fire!', 'fire'); }
    else if (ob.type === 'scaffold') { ob.type = 'burning_scaffold'; ob.burn = 2; G.dirtyIndex = true; G.log('The scaffold catches fire!', 'fire'); }
    else if ((ob.type === 'campfire' || ob.type === 'forge') && !ob.lit) { ob.lit = true; G.log(`The ${OBJECTS[ob.type].n.toLowerCase()} is lit.`); }
    else if (ob.type === 'barrel' && (ob.liquid === 'oil' || ob.liquid === 'powder')) G.later(180, () => damageObject(G, ob, 99, 'fire'));
    else if (ob.type === 'crate') G.later(200, () => damageObject(G, ob, 99, 'fire'));
    else if (ob.type === 'bush' && !ob.picked) { ob.picked = 12; }
  }
}

/** Per-round surface aging and burning trees. */
export function tickSurfaces(G) {
  const { state, map } = G;
  for (const [k, s] of Object.entries(state.surfaces)) {
    if (s.e) { s.e--; if (!s.e) delete s.e; }
    if (s.t > 0) {
      s.t--;
      if (s.t <= 0) {
        delete state.surfaces[k];
        // the poison fades from a pool: the water is left (shallows are always water)
        if (s.type === 'steam' && chance(0.5) && map.tiles[k] !== T.SHALLOW) state.surfaces[k] = { type: 'water', t: 2 };
        else if (isToxicWater(s) && map.tiles[k] !== T.SHALLOW) state.surfaces[k] = s.e ? { type: 'water', t: 2, e: s.e } : { type: 'water', t: 2 };
        continue;
      }
    }
    if (map.tiles[k] === T.SHALLOW && s.type === 'water' && !s.e) delete state.surfaces[k];
  }
  advanceSpills(G);
  for (const ob of Object.values(state.entities)) {
    if (ob.type === 'burning_tree') {
      // spread to neighbours
      for (const [nx, ny] of withinRange(ob.x, ob.y, 1.5)) {
        if (nx === ob.x && ny === ob.y) continue;
        if (chance(0.14)) for (const n of G.objectsAt(nx, ny)) if (n.type === 'tree' || n.type === 'scaffold') { n.type = n.type === 'tree' ? 'burning_tree' : 'burning_scaffold'; n.burn = 3; G.dirtyIndex = true; }
        if (chance(0.05)) applyElement(G, nx, ny, 'fire', { ignite: true });
      }
      if (--ob.burn <= 0) { ob.type = 'burnt_tree'; delete ob.burn; }
    }
    if (ob.type === 'burning_scaffold' && --ob.burn <= 0) { G.removeEnt(ob.id); G.log('The scaffold collapses.'); continue; }
    if (ob.type === 'bush' && ob.picked) { if (--ob.picked <= 0) delete ob.picked; }
  }
}

/** Effects of the surface a creature stands on. when: 'enter' | 'turn' */
export function surfaceEffect(G, e, when) {
  if (e.dead || e.kind === 'npc' || e.flying) return;
  const s = surfaceAt(G.state, G.map, G.map.idx(e.x, e.y));
  if (!s) return;
  switch (s.type) {
    case 'water': case 'blood': case 'steam':
      addStatus(G, e, 'wet', 2);
      if (s.e) { dealDamage(G, e, ri(3, 5), 'shock', null, { noStatus: true }); addStatus(G, e, 'shocked', 1); }
      break;
    case 'ice': if (!e.st.chilled && !e.st.frozen) addStatus(G, e, 'chilled', 1, { noEscalate: true }); break;
    case 'oil': addStatus(G, e, 'oiled', 2); break;
    case 'fire':
      addStatus(G, e, 'burning', 2);
      if (!e.dead && !e.downed) dealDamage(G, e, ri(2, 4) * (s.pw ?? 1), 'fire', null, { noStatus: true });
      break;
    case 'poison': {
      const pw = s.pw ?? 1; // quality, thinned out the further it has spread
      if (s.m) { // wading through fouled water
        addStatus(G, e, 'wet', 2);
        if (s.e) { dealDamage(G, e, ri(3, 5), 'shock', null, { noStatus: true }); addStatus(G, e, 'shocked', 1); }
      }
      addStatus(G, e, 'poisoned', poisonTurns(pw), { pw });
      if (!e.dead && !e.downed) dealDamage(G, e, ri(1, 3) * pw, 'poison', null, { noStatus: true });
      break;
    }
  }
}

// ---------------- damage ----------------
const DMG_COLOR = { physical: '#ffffff', fire: '#ff8a3d', frost: '#9fe3ff', shock: '#f5e663', poison: '#8ee05a' };

export function dealDamage(G, t, amount, type, src, o = {}) {
  if (!t || t.dead) return 0;
  if (src?.dm && !o.dot) amount *= src.dm; // per-encounter enemy damage tuning
  if (t.kind === 'object') return damageObject(G, t, amount, type);
  if (!isCreature(t) || t.downed || t.kind === 'npc') return 0;
  const res = resistOf(t, type);
  if (res >= 100) {
    G.float(t, 'Immune', '#aaa');
    if (type === 'poison' && t.kind === 'enemy') heal(G, t, Math.ceil(amount / 2), true);
    return 0;
  }
  let mult = 1 - res / 100;
  if (type === 'shock' && t.st.wet) mult *= 1.5;
  if (type === 'physical' && t.st.frozen) { mult *= 1.5; delete t.st.frozen; G.float(t, 'Shatter!', '#e0f6ff'); }
  if (type === 'fire' && t.st.frozen) delete t.st.frozen;
  let dmg = amount;
  if (type === 'physical') dmg = Math.max(1, dmg - armorOf(t));
  dmg = Math.max(0, Math.round(dmg * mult * (o.crit ? 1.5 : 1)));
  t.hp -= dmg;
  G.onDamage?.(src, t, dmg, type);
  G.float(t, (o.crit ? 'Crit ' : '') + dmg, DMG_COLOR[type] || '#fff');
  if (src && src !== t && !o.dot) G.fx({ type: 'hit', x: t.x, y: t.y });
  if (t.kind === 'enemy' && (src?.kind === 'player' || G.players().some((p) => dist(p.x, p.y, t.x, t.y) <= 12))) G.aggro(t);
  if (!o.noStatus && type !== 'physical') elementHit(G, t, type);
  if (type === 'physical' && dmg >= 4 && chance(0.35) && !ENEMIES[t.type]?.res?.poison) {
    // bleeding creatures splash blood (which conducts and freezes!)
    const k = G.map.idx(t.x, t.y);
    if (!surfaceAt(G.state, G.map, k)) G.state.surfaces[k] = { type: 'blood', t: 4 };
  }
  if (t.hp <= 0) {
    t.hp = 0;
    if (t.kind === 'player') downPlayer(G, t);
    else killEnemy(G, t, src);
  }
  return dmg;
}

export function heal(G, t, amount, quiet) {
  if (!t || t.dead) return;
  if (t.downed) { t.downed = false; G.log(`${t.name} is back on their feet!`, 'good'); }
  const before = t.hp;
  t.hp = Math.min(maxHp(t), t.hp + amount);
  if (!quiet || t.hp > before) G.float(t, '+' + (t.hp - before), '#6ee07a');
}

function downPlayer(G, t) {
  t.downed = true;
  t.st = {};
  G.log(`${t.name} is down!`, 'bad');
  G.fx({ type: 'boom', x: t.x, y: t.y, r: 0, c: '#a00' });
}

function killEnemy(G, t, src) {
  const def = ENEMIES[t.type];
  t.dead = true;
  t.st = {};
  t.items = [];
  for (const [id, a, b, p] of def.loot) if (chance(p)) { const q = ri(a, b); if (q > 0) t.items.push({ id, q }); }
  G.log(`${t.name} dies.`, 'good');
  if (def.deathEl) applyElement(G, t.x, t.y, def.deathEl, { ignite: true });
  // XP to the whole party
  for (const p of G.players()) {
    p.xp += def.xp;
    while (p.xp >= p.level * 100) {
      p.xp -= p.level * 100;
      p.level++;
      p.pts += 2;
      p.maxHp = maxHp(p);
      p.hp = p.maxHp;
      G.log(`${p.name} reached level ${p.level}! (+2 attribute points)`, 'good');
      G.fx({ type: 'levelup', x: p.x, y: p.y });
    }
  }
  G.dirtyIndex = true;
}

export function damageObject(G, ob, amount, type) {
  const d = OBJECTS[ob.type];
  if (!d?.destructible || ob.gone) return 0;
  if (ob.type === 'barrel' && type === 'fire' && (ob.liquid === 'oil' || ob.liquid === 'powder')) amount = 99;
  ob.hp = (ob.hp ?? d.hp) - amount;
  G.float(ob, String(amount > 50 ? '' : amount), '#ddd');
  if (ob.hp > 0) return amount;
  ob.gone = true;
  G.removeEnt(ob.id);
  const { x, y } = ob;
  if (ob.type === 'crate') {
    G.fx({ type: 'debris', x, y });
    if (ob.items?.length) G.dropItems(x, y, ob.items);
    G.log('The crate splinters.');
  } else if (ob.type === 'barrel') {
    switch (ob.liquid) {
      case 'oil':
        if (type === 'fire') {
          G.log('The oil barrel explodes!', 'fire');
          G.fx({ type: 'boom', x, y, r: 2, c: '#ff7a2e' });
          applyArea(G, x, y, 2, 'oil');
          applyArea(G, x, y, 2, 'fire', { ignite: true });
          for (const [tx, ty] of circleTiles(x, y, 1)) for (const c of G.creaturesAt(tx, ty)) dealDamage(G, c, ri(5, 9), 'fire', null);
        } else { spill(G, x, y, 'oil', { r: 1, vol: barrelVolume(ob.uses), ql: ob.ql }); G.log('Oil spills everywhere.'); }
        break;
      case 'powder':
        G.log('The powder keg EXPLODES!', 'fire');
        G.fx({ type: 'boom', x, y, r: 3, c: '#ffcf4a' });
        G.fx({ type: 'shake', p: 10 });
        for (const [tx, ty] of circleTiles(x, y, 2)) {
          for (const c of G.creaturesAt(tx, ty)) dealDamage(G, c, ri(10, 16), 'physical', null);
          for (const o2 of G.objectsAt(tx, ty)) if (OBJECTS[o2.type]?.destructible) G.later(150, () => damageObject(G, o2, 99, 'fire'));
        }
        applyArea(G, x, y, 1, 'fire', { ignite: true });
        break;
      default:
        G.log(`The ${objName(ob).toLowerCase()} bursts.`);
        spill(G, x, y, ob.liquid, { r: 1, vol: barrelVolume(ob.uses), ql: ob.ql });
    }
  }
  return amount;
}

export function explosion(G, x, y, r, dmg, type, src) {
  G.fx({ type: 'boom', x, y, r, c: type === 'fire' ? '#ff7a2e' : '#ffcf4a' });
  if (r >= 2) G.fx({ type: 'shake', p: 8 });
  for (const [tx, ty] of circleTiles(x, y, r)) {
    for (const c of G.creaturesAt(tx, ty)) dealDamage(G, c, ri(dmg[0], dmg[1]), type, src);
    for (const ob of G.objectsAt(tx, ty)) if (OBJECTS[ob.type]?.destructible) G.later(150, () => damageObject(G, ob, ri(dmg[0], dmg[1]), type === 'physical' ? 'fire' : type));
  }
}

export { addItem };
