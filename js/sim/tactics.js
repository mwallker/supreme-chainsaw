// Elemental tactics for NPC and bot brains: pure, read-only helpers. Nothing here ever changes the game state;
// the bots call these many times a turn, so every search is bounded and the per-level scans are cached.
//   envSnapshot(G)            one cheap pass over surfaces, ground and objects: where fire will spread, which gas pockets are
//                             hot, which vents are about to burst, which crusts and bridges are failing, where barrels and lanterns hang
//   knockOutcome(G, t, ...)   where a shove ends (lava, deep water, a ledge, a wall, or just open ground), without moving anyone
//   isFuelCell, alongWind     small helpers for fire and wind reasoning
import { OBJECT } from '../data/objects.js';
import { BARREL, KIND } from '../data/enums.js';
import { GROUND_ID, SURFACE } from './enums.js';
import { T } from '../data/tiles.js';
import { surfaceAt, canKindle } from './rules.js';
import { isBridge, crowded, walkable } from './map.js';
import { entPos, hx, hz, worldToHex, neighbors, floodNear } from './hex.js';
import { circleTiles } from '../util.js';
import { windAt, climate, windBias } from './weather.js';

/** Where a shove ends, see knockOutcome(). */
export const KNOCK = Object.freeze({ LAVA: 'lava', DEEP: 'deep', FALL: 'fall', WALL: 'wall', NONE: 'none' });

const FIRE_SPREAD = 0.2; // a fresh flame lights a neighbouring fuel cell with about this chance a round (grass is 18%, forest 22%)
const waterish = (s) => s && (s.type === SURFACE.WATER || s.type === SURFACE.BLOOD || (s.type === SURFACE.POISON && s.m));

/** Cells (by index) within one and within two steps of lava, cached per map: shoves near lava are deadly, and lava lights oil. */
function lavaZones(G) {
  const { map } = G;
  if (G._lavaZones?.map === map) return G._lavaZones;
  const adj = new Set(), near = new Set();
  for (let i = 0; i < map.tiles.length; i++) {
    if (map.tiles[i] !== T.LAVA) continue;
    const x = i % map.W, y = (i / map.W) | 0;
    for (const [nx, ny] of neighbors(x, y)) {
      if (!map.inb(nx, ny)) continue;
      const k = map.idx(nx, ny);
      if (map.tiles[k] === T.LAVA) continue;
      adj.add(k);
      for (const [mx, my] of neighbors(nx, ny)) if (map.inb(mx, my)) near.add(map.idx(mx, my));
    }
  }
  return (G._lavaZones = { map, adj, near });
}

/** Connected cells around (x, y) whose surface is water-like, at most `limit` of them. */
function waterRegion(G, x, y, limit = 60) {
  const { map, state } = G;
  return new Set(floodNear(x, y, (nx, ny) => waterish(surfaceAt(state, map, map.idx(nx, ny))), { limit, inb: (a, b) => map.inb(a, b) }).map(([a, b]) => map.idx(a, b)));
}

/** Everything the risk model needs to know about the world right now. Cheap: one scan of surfaces, ground and objects. */
export function envSnapshot(G) {
  const { state, map } = G;
  const wind = windAt(state), clim = climate(state);
  const snap = { wind, clim, fireP: new Map(), gas: new Set(), gasHot: new Set(), burst: new Map(), crust: new Map(), strike: new Set(), powder: new Map(), oilBarrel: new Map(), lantern: new Set(), lava: lavaZones(G), fires: 0 };
  // fire: how likely each neighbouring fuel cell is to catch next round (downwind and in heat it is more, in rain less)
  const fireCells = [];
  for (const k in state.surfaces) {
    const s = state.surfaces[k];
    if (s.type === SURFACE.FIRE) fireCells.push(+k);
    else if (s.type === SURFACE.CRUST) snap.crust.set(+k, s.t);
    else if (s.type === SURFACE.ICE && map.tiles[k] === T.DEEP) snap.crust.set(+k, s.t); // an ice bridge is a crust too
  }
  snap.fires = fireCells.length;
  if (clim.fire > 0.05) for (const k of fireCells) {
    const x = k % map.W, y = (k / map.W) | 0;
    for (const [nx, ny] of neighbors(x, y)) {
      if (!map.inb(nx, ny) || !canKindle(G, nx, ny)) continue;
      const p = FIRE_SPREAD * clim.fire * windBias(wind, hx(nx, ny) - hx(x, y), hz(nx, ny) - hz(x, y)), nk = map.idx(nx, ny);
      snap.fireP.set(nk, Math.min(0.9, (snap.fireP.get(nk) || 0) + p));
    }
  }
  // gas pockets: a pocket is hot when a flame touches any cell of it
  for (const k in state.ground) if (state.ground[k].type === GROUND_ID.GAS) snap.gas.add(+k);
  if (snap.gas.size) {
    const hot = [];
    for (const k of snap.gas) {
      const x = k % map.W, y = (k / map.W) | 0;
      if (state.surfaces[k]?.type === SURFACE.FIRE || neighbors(x, y).some(([nx, ny]) => map.inb(nx, ny) && state.surfaces[map.idx(nx, ny)]?.type === SURFACE.FIRE)) hot.push(k);
    }
    const q = [...hot];
    for (const k of hot) snap.gasHot.add(k);
    while (q.length && snap.gasHot.size < 400) {
      const k = q.pop(), x = k % map.W, y = (k / map.W) | 0;
      for (const [nx, ny] of neighbors(x, y)) { const nk = map.inb(nx, ny) ? map.idx(nx, ny) : -1; if (nk >= 0 && snap.gas.has(nk) && !snap.gasHot.has(nk)) { snap.gasHot.add(nk); q.push(nk); } }
    }
  }
  // objects: vents about to burst, barrels, lanterns
  for (const o of Object.values(state.entities)) {
    if (o.kind !== KIND.OBJECT || o.gone || o.dead) continue;
    if (o.type === OBJECT.FISSURE || o.type === OBJECT.GEYSER) {
      const cd = o.cd ?? 9; // not started yet: it will rumble first
      const v = cd <= 1 ? 8 : cd <= 2 ? 3 : 0.8;
      for (const [tx, ty] of circleTiles(o.x, o.y, 1.5)) if (map.inb(tx, ty)) { const k = map.idx(tx, ty); snap.burst.set(k, Math.max(snap.burst.get(k) || 0, v)); }
    } else if (o.type === OBJECT.BARREL && (o.liquid === BARREL.POWDER || o.liquid === BARREL.OIL)) {
      const m = o.liquid === BARREL.POWDER ? snap.powder : snap.oilBarrel;
      for (const [tx, ty] of circleTiles(o.x, o.y, o.liquid === BARREL.POWDER ? 2 : 1)) if (map.inb(tx, ty)) m.set(map.idx(tx, ty), 1);
    } else if (o.type === OBJECT.LANTERN) {
      for (const [tx, ty] of circleTiles(o.x, o.y, 1.5)) if (map.inb(tx, ty)) snap.lantern.add(map.idx(tx, ty));
    }
  }
  // a bolt is about to land on someone: the pool they stand in will carry it
  const targets = [state.strike];
  for (const o of Object.values(state.entities)) if (o.pending) targets.push(o.pending);
  for (const id of targets) {
    const t = id && state.entities[id];
    if (!t || t.dead || t.kind === KIND.OBJECT) continue;
    if (waterish(surfaceAt(state, map, map.idx(t.x, t.y)))) for (const k of waterRegion(G, t.x, t.y)) snap.strike.add(k);
    snap.strikeTargets = (snap.strikeTargets || new Set()).add(t.id);
  }
  return snap;
}

/** Is this cell fuel for a grass fire (open grass or forest floor, not scorched, not under a surface)? */
export const isFuelCell = (G, x, y) => G.map.inb(x, y) && canKindle(G, x, y);

/** How much the wind carries something from (ax, ay) towards (bx, by): +1 straight downwind, -1 straight upwind, 0 with no wind. Scaled by wind strength / 2. */
export function alongWind(wind, ax, ay, bx, by) {
  if (!wind.str) return 0;
  const dx = hx(bx, by) - hx(ax, ay), dz = hz(bx, by) - hz(ax, ay), len = Math.hypot(dx, dz) || 1;
  return ((wind.dx * dx + wind.dz * dz) / len) * (wind.str / 2);
}

/**
 * Where a shove ends, replaying the walk of `Game.knockback` on paper: n metres straight away from the centre of cell (fx, fy).
 * Returns { kind: 'lava' | 'deep' | 'fall' | 'wall' | 'none', x, y, drop? } with the cell the creature would end on.
 */
export function knockOutcome(G, t, fx, fy, n) {
  const { map, state, index } = G;
  if (state.surfaces[map.idx(t.x, t.y)]?.type === SURFACE.ICE) n += 1;
  let [px, pz] = entPos(t);
  let dx = px - hx(fx, fy), dz = pz - hz(fx, fy);
  const L = Math.hypot(dx, dz);
  if (L < 1e-6) { dx = 1; dz = 0; } else { dx /= L; dz /= L; }
  let cx = t.x, cy = t.y;
  for (let moved = 0; moved < n - 1e-9;) {
    const len = Math.min(0.2, n - moved);
    moved += len; px += dx * len; pz += dz * len;
    const [nx, ny] = worldToHex(px, pz);
    if (nx === cx && ny === cy) continue;
    if (!map.inb(nx, ny)) return { kind: KNOCK.WALL, x: cx, y: cy };
    const rise = map.el(nx, ny) - map.el(cx, cy), nt = map.tile(nx, ny), bridged = isBridge(state.surfaces[map.idx(nx, ny)] || {}, nt);
    if ((nt === T.LAVA || nt === T.DEEP) && !bridged && !t.flying && Math.abs(rise) <= 1 && !crowded(map, index, nx, ny, t)) return { kind: nt === T.LAVA ? KNOCK.LAVA : KNOCK.DEEP, x: nx, y: ny };
    if (!walkable(map, index, nx, ny) || rise > 1 || crowded(map, index, nx, ny, t)) return { kind: KNOCK.WALL, x: cx, y: cy };
    cx = nx; cy = ny;
    if (rise < -1) return { kind: KNOCK.FALL, x: cx, y: cy, drop: -rise };
  }
  return { kind: KNOCK.NONE, x: cx, y: cy };
}
