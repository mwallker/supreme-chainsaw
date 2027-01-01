// Level generation: noise terrain themed per level, a road from the start camp to the exit gate,
// and designed encounter sites placed along the road (deterministic per level seed).
import { OBJECT } from '../data/objects.js';
import { ITEM } from '../data/items.js';
import { BARREL, CLEARING, KIND, NPC, PROP, WOOD } from '../data/enums.js';
import { FORM } from './enums.js';
import { START_TIME } from './weather.js';
import { mulberry32, fbm } from '../rng.js';
import { T, TILES } from '../data/tiles.js';
import { LEVELS } from '../data/levels.js';
import { makeEnemy } from './entities.js';
import { hx1 as hx, hz1 as hz, hx as fx, hz as fz, hexRange, neighbors, worldToHex, CELL, ROW } from './hex.js';
import { discTiles, dist } from '../util.js';
import { CLIMB, CLIMB_AID, stampWalls } from './map.js';
import { cellsRound, doorway, houseAt, houseRect, houseWalls, indoors, storeCells, underHouse } from './houses.js';

/** What shapes the ground of a level, one after the other: the `k` of its operations. */
const OP = Object.freeze({ CAMP: 'camp', VILLAGE: 'village', FLOOR: 'floor', SITE: 'site', RESERVE: 'reserve' });

/** World-space distance between two tile centres of the coarse layout. */
const wd = (ax, ay, bx, by) => Math.hypot(hx(ax, ay) - hx(bx, by), hz(ax, ay) - hz(bx, by));
/** The coarse cells whose centre lies within r metres of coarse cell (cx, cy): a true circle. */
const discC = (cx, cy, r) => hexRange(cx, cy, Math.ceil(r * 1.16) + 1).filter(([x, y]) => wd(x, y, cx, cy) <= r + 1e-6);
const LAND_LEVELS = 6; // elevation levels between the shore and the foothills
const SCATTER = new Set([OBJECT.TREE, OBJECT.BUSH, OBJECT.ROCK, OBJECT.ORE, OBJECT.SULFUR_ROCK, OBJECT.BURNT_TREE]);
const isWaterT = (t) => t === T.DEEP || t === T.SHALLOW || t === T.LAVA;

/**
 * A level is planned on a coarse 1 m hex grid (where the road runs, where sites, camps and scatter go:
 * the numbers the encounters were designed with). The ground itself is then painted straight onto the
 * simulation's fine cell grid from world positions: terrain noise per cell, and the road,
 * clearings and village drawn by real distances, so every border is a smooth curve and a round area
 * is a circle, never a hexagon of big cells. Rock outcrops with scaffolds and ledges are added last.
 */
export function generateLevel(levelIdx) {
  const c = generateCoarse(levelIdx);
  const def = LEVELS[levelIdx];
  const W = Math.round(c.W / CELL) + 1, H = Math.round(c.H / CELL), N = W * H;
  const tiles = new Uint8Array(N), elev = new Uint8Array(N), hsF = new Float32Array(N);
  const fidx = (x, y) => x + y * W, inbF = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  // ---- terrain, from the same noise sampled at every fine cell
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const wx = fx(x, y), wz = fz(x, y), i = fidx(x, y);
      const h = fbm(wx / 16, wz / 16, def.seed, 4), m = fbm(wx / 13 + 50, wz / 13 + 50, def.seed + 777, 3);
      // distance to the map border in coarse cells, wobbling a little so the rim of mountains is not a ruler line
      const ex = wx - 0.5, ey = (wz - 0.5) / ROW;
      const edge = Math.min(ex, ey, c.W - 1 - ex, c.H - 1 - ey) + (fbm(wx / 3, wz / 3, def.seed + 99, 2) - 0.5) * 1.2;
      hsF[i] = h; tiles[i] = c.terrainAt(h, m, edge);
    }
  // ---- the painted features, replayed in the order they were planned, measured in metres
  const each = (wx, wz, r, f) => { // every fine cell whose centre lies within r metres of (wx, wz)
    const [cx, cy] = worldToHex(wx, wz);
    for (const [x, y] of discTiles(cx, cy, r + 0.3)) {
      if (!inbF(x, y)) continue;
      const d = Math.hypot(fx(x, y) - wx, fz(x, y) - wz);
      if (d <= r) f(x, y, fidx(x, y), d);
    }
  };
  const spots = /** @type {Record<string, [number, number]>} */ ({ start: /** @type {[number, number]} */ (c.path[0]), exit: [c.info.exit.x, c.info.exit.y] });
  for (const en of c.info.encounters) spots[en.id] = [en.x, en.y];
  const roadF = new Uint8Array(N), resF = new Uint8Array(N), smoothF = new Uint8Array(N);
  const rnd = (x, y, k) => hash01(x * 1.37 + k * 17.3 + def.seed * 0.013, y * 2.11 + k * 5.9);
  // the road: a smoothed line through the planned path, a little under 2 m wide
  let line = c.path.map(([x, y]) => [(hx(x, y) + hx(x, y + 1)) / 2, hz(x, y) + ROW / 2]);
  for (let it = 0; it < 2; it++) { // Chaikin corner cutting: the planned path is a staircase of 1 m steps
    const nl = [line[0]];
    for (let k = 0; k < line.length - 1; k++) { const [ax, az] = line[k], [bx, bz] = line[k + 1]; nl.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]); }
    nl.push(line[line.length - 1]);
    line = nl;
  }
  const ROAD_HW = 0.9;
  for (let k = 0; k < line.length - 1; k++) {
    const [ax, az] = line[k], [bx, bz] = line[k + 1], len2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1e-9;
    const [x0, y0] = worldToHex(Math.min(ax, bx) - 1.2, Math.min(az, bz) - 1.2), [x1, y1] = worldToHex(Math.max(ax, bx) + 1.2, Math.max(az, bz) + 1.2);
    for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++)
      for (let x = Math.max(0, x0 - 1); x <= Math.min(W - 1, x1 + 1); x++) {
        const i = fidx(x, y);
        if (roadF[i]) continue;
        const px = fx(x, y), pz = fz(x, y), t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (pz - az) * (bz - az)) / len2));
        if (Math.hypot(px - (ax + (bx - ax) * t), pz - (az + (bz - az) * t)) > ROAD_HW) continue;
        const tt = tiles[i];
        tiles[i] = isWaterT(tt) ? T.FLOOR : tt === T.ASH ? T.ASH : T.DIRT;
        roadF[i] = smoothF[i] = 1;
      }
  }
  for (const op of c.ops) {
    const wx = hx(op.x, op.y), wz = hz(op.x, op.y);
    if (op.k === OP.CAMP) each(wx, wz, 4.6, (x, y, i) => { if (!roadF[i]) tiles[i] = T.DIRT; });
    else if (op.k === OP.VILLAGE) {
      const inside = (x, y) => fx(x, y) > 2.5 && fz(x, y) > 2.2 && !(tiles[fidx(x, y)] === T.MOUNTAIN && (fx(x, y) < 4 || fz(x, y) < 3.6)); // the border mountains keep their ragged rim
      each(wx, wz, 10.5, (x, y, i, d) => { if (inside(x, y)) tiles[i] = d <= 3.5 ? T.DIRT : T.GRASS; });
      // paths radiate from the central square to the homes and the eastern road
      each(wx, wz, 10, (x, y, i) => { if (inside(x, y) && (Math.abs(fx(x, y) - wx) <= 1.3 || Math.abs(fz(x, y) - wz) <= 1.1)) tiles[i] = T.DIRT; });
    } else if (op.k === OP.FLOOR) { // a house floor: a plain rectangle
      const y0 = Math.max(0, worldToHex(op.x0, op.z0)[1] - 1), y1 = Math.min(H - 1, worldToHex(op.x1, op.z1)[1] + 1);
      for (let y = y0; y <= y1; y++)
        for (let x = 0; x < W; x++) { const px = fx(x, y), pz = fz(x, y); if (px >= op.x0 && px <= op.x1 && pz >= op.z0 && pz <= op.z1) tiles[fidx(x, y)] = T.FLOOR; }
    } else if (op.k === OP.SITE) {
      each(wx, wz, op.r + 0.3, (x, y, i, d) => {
        smoothF[i] = 1;
        if (roadF[i]) return;
        tiles[i] = siteTile(op.clear, d, () => rnd(x, y, 1), () => fbm(fx(x, y) / 3, (fz(x, y) - 0.5) / ROW / 3, def.seed + 5, 2));
      });
    } else if (op.k === OP.RESERVE) each(wx, wz, op.r + 0.5, (x, y, i) => { resF[i] = smoothF[i] = 1; });
  }
  // Houses: a floor of wood, and a trodden way from the door. `wild` is the ground without them.
  const wild = Uint8Array.from(tiles), houses = [];
  for (const { near, x, z, stores, ...options } of def.houses || []) {
    const from = anchor(spots, near), house = from && { ...houseAt(from[0] + x, from[1] + z, options), stores };
    const why = !from ? `there is no "${near}"` : noRoom(house, { inbF, fidx, tiles, roadF, entities: c.entities, shapes: c.shapes, houses });
    if (why) console.warn(`data/levels.js: the house of ${def.id} at ${near ? near + ' ' : ''}${x}, ${z} is left out: ${why}`); else houses.push(house);
  }
  for (const house of houses) {
    const { at, front } = doorway(house, 2.6), [dx, dz] = [front[0] - at[0], front[1] - at[1]], long = Math.hypot(dx, dz);
    for (const [x, y, wx, wz] of cellsRound(house)) {
      if (!inbF(x, y)) continue;
      const i = fidx(x, y), t = ((wx - at[0]) * dx + (wz - at[1]) * dz) / long, side = Math.abs((wx - at[0]) * dz - (wz - at[1]) * dx) / long;
      if (underHouse(house, wx, wz, 0.8)) smoothF[i] = 1;
      if (indoors(house, wx, wz)) tiles[i] = T.FLOOR;
      else if (t > 0 && t < long && side < 0.6 && tiles[i] === T.GRASS) tiles[i] = T.DIRT;
    }
  }
  // ---- what stands in the world moves onto the fine grid; scatter that would now stand in water or rock is left out
  const toFine = (x, y) => worldToHex(hx(x, y), hz(x, y));
  const cut = []; // what a house has taken the place of
  c.entities = c.entities.filter((e) => {
    const ct = c.tiles[e.x + e.y * c.W];
    [e.x, e.y] = toFine(e.x, e.y);
    if (e.hx != null) { e.hx = e.x; e.hy = e.y; }
    const i = fidx(e.x, e.y), t = TILES[tiles[i]];
    if (SCATTER.has(e.type)) {
      if (TILES[wild[i]].block || TILES[wild[i]].water) return false;
      if (!houses.some((h) => underHouse(h, fx(e.x, e.y), fz(e.x, e.y), 0.5))) return true;
      cut.push(e);
      return false;
    }
    if (t.block && !TILES[ct].block) tiles[i] = ct; // a designed piece keeps the ground it was placed on
    return true;
  });
  const conv = (o) => { [o.x, o.y] = toFine(o.x, o.y); return o; };
  const info = c.info;
  info.encounters.forEach((en) => { conv(en); en.entry = toFine(...en.entry); });
  info.checkpoints.forEach(conv);
  conv(info.exit);
  if (info.oil) info.oil = info.oil.map(([x, y, r]) => [...toFine(x, y), r]);
  if (info.safe) info.safe = info.safe.map(([x, y, r]) => [...toFine(x, y), r]);
  const spawn = conv({ ...c.spawn });
  fineElevation({ W, H, tiles, elev, hsF, smoothF, roadF, c, each, houses });
  info.walls = buildWalls(W, H, tiles, [...houses.map((house) => ({ type: FORM.HOUSE, house })), ...c.shapes], roadF, c.entities);
  addClimbs({ W, H, tiles, elev, roadF, resF, entities: c.entities, info, seed: def.seed, wild, cut, built: (x, y) => houses.some((h) => underHouse(h, fx(x, y), fz(x, y), 0.8)) });
  stock({ tiles, W, houses, entities: c.entities, id: def.id }); // after the ledges, whose places depend on what stands there already
  // loose boulders (H4) sit on the highest ground near their site and fall onto it when they are knocked loose
  const taken = new Set(c.entities.map((e) => e.x + e.y * W));
  for (const enc of def.encounters) {
    if (!(enc.props || []).some((p) => p[0] === PROP.LOOSE)) continue;
    const en = info.encounters.find((x) => x.id === enc.id);
    if (!en) continue;
    const base = elev[en.x + en.y * W];
    const hi = discTiles(en.x, en.y, 8).filter(([a, b]) => a > 2 && b > 2 && a < W - 3 && b < H - 3 && !TILES[tiles[a + b * W]].block && !taken.has(a + b * W) && elev[a + b * W] >= base + 2)
      .sort((p, q) => elev[q[0] + q[1] * W] - elev[p[0] + p[1] * W] || dist(p[0], p[1], en.x, en.y) - dist(q[0], q[1], en.x, en.y))[0];
    if (hi) c.entities.push({ kind: KIND.OBJECT, type: OBJECT.LOOSE_ROCK, x: hi[0], y: hi[1], hp: 6, tx: en.x, ty: en.y });
  }
  plantSingles({ W, H, tiles, entities: c.entities, id: def.id, trees: def.trees, spots });
  info.buildings = [...houses.map(({ stores, ...house }) => houseRect(house)), ...c.shapes.filter((sh) => sh.type === FORM.RECT)];
  const st = c.entities.find((e) => e.type === OBJECT.VILLAGE_STAIRS);
  if (st) info.stairs = { x: st.x, y: st.y };
  return { W, H, tiles, elev, entities: c.entities, spawn, info };
}

/** The world position that data/levels.js measures from, or null if there is none of this name. `spots` has their coarse cells. */
const anchor = (/** @type {Record<string, [number, number]>} */ spots, /** @type {string | undefined} */ near) => (near ? spots[near] && [hx(...spots[near]), hz(...spots[near])] : [0, 0]);

/** Why a house cannot stand where data/levels.js wants it, or nothing if it can. */
function noRoom(house, { inbF, fidx, tiles, roadF, entities, shapes, houses }) {
  for (const [x, y, wx, wz] of cellsRound(house)) {
    if (!underHouse(house, wx, wz, 0.3)) continue;
    if (!inbF(x, y)) return 'it reaches off the map';
    const i = fidx(x, y), t = TILES[tiles[i]];
    if (t.block || t.water) return `there is ${t.n.toLowerCase()} below it`;
    if (roadF[i]) return 'it stands on the road';
    if (houses.some((h) => underHouse(h, wx, wz, 0.3)) || shapes.some((s) => s.type === FORM.RECT && wx > s.ax - 0.3 && wx < s.bx + 0.3 && wz > s.az - 0.3 && wz < s.bz + 0.3)) return 'another house stands there';
  }
  const e = entities.find((e) => !SCATTER.has(e.type) && underHouse(house, hx(e.x, e.y), hz(e.x, e.y), 0.3));
  return e && `there is a ${e.type} in the way`;
}

/** Puts what the houses of data/levels.js hold along their walls, away from the door. */
function stock({ tiles, W, houses, entities, id }) {
  for (const house of houses) {
    const free = storeCells(house).filter(([x, y]) => !TILES[tiles[x + y * W]].block);
    for (const { type, items, ...rest } of house.stores || []) {
      const i = free.findIndex(([x, y]) => !entities.some((e) => dist(e.x, e.y, x, y) < 0.7));
      if (i < 0) { console.warn(`data/levels.js: a ${type} of ${id} is left out: its house is full`); continue; }
      const [[x, y]] = free.splice(i, 1);
      entities.push({ kind: KIND.OBJECT, type, x, y, ...(type === OBJECT.CRATE && { hp: 8 }), ...rest, items: items.map(([item, q]) => ({ id: item, q })) });
    }
  }
}

/** The single trees of data/levels.js. */
function plantSingles({ W, H, tiles, entities, id, trees = [], spots }) {
  for (const { near, x, z, ...look } of trees) {
    const from = anchor(spots, near);
    const skip = (why) => console.warn(`data/levels.js: the ${look.species || 'tree'} of ${id} at ${near ? near + ' ' : ''}${x}, ${z} is left out: ${why}`);
    if (!from) { skip(`there is no "${near}"`); continue; }
    const [cx, cy] = worldToHex(from[0] + x, from[1] + z), t = cx >= 0 && cy >= 0 && cx < W && cy < H && TILES[tiles[cx + cy * W]];
    const there = entities.filter((e) => e.x === cx && e.y === cy), other = there.find((e) => !SCATTER.has(e.type));
    if (!t || t.block || t.water) { skip(`nothing can stand on ${t ? t.n.toLowerCase() : 'what is off the map'}`); continue; }
    if (other) { skip(`there is a ${other.type} already`); continue; }
    for (const e of there) entities.splice(entities.indexOf(e), 1);
    entities.push({ kind: KIND.OBJECT, type: OBJECT.TREE, x: cx, y: cy, look });
  }
}

/**
 * Heights on the fine grid, from the terrain noise at every cell, so terraces and cliff lines follow
 * the hills' own curves. Then the design: wet sites sink to water level, causeways across water stay
 * low, camps, ruins and the village are levelled to the height at their centre, and on roads, sites
 * and camps no two cells less than a metre apart differ by more than one level (a real-distance rule,
 * so a ramp around a raised spot is round, not a hexagonal cone).
 */
function fineElevation({ W, H, tiles, elev, hsF, smoothF, roadF, c, each, houses }) {
  const N = W * H;
  for (let i = 0; i < N; i++) elev[i] = c.levelOf(tiles[i], hsF[i]);
  for (let i = 0; i < N; i++) if (roadF[i] && hsF[i] < c.th.shallow) elev[i] = 0; // causeways across water stay low
  const flat = (op, r, skipRoad) => {
    const [cx, cy] = worldToHex(hx(op.x, op.y), hz(op.x, op.y)), ref = elev[cx + cy * W];
    each(hx(op.x, op.y), hz(op.x, op.y), r, (x, y, i) => { if (!(skipRoad && roadF[i]) && tiles[i] !== T.MOUNTAIN) elev[i] = ref; }); // mountains round it stay mountains
  };
  for (const op of c.ops) {
    if (op.k === OP.CAMP) flat(op, 4.6, true);
    else if (op.k === OP.VILLAGE) flat(op, 10.5, false);
    else if (op.k === OP.SITE && [CLEARING.RUIN, CLEARING.CRYPT, CLEARING.CAMP].includes(op.clear)) flat(op, op.r + 0.3, false);
    else if (op.k === OP.SITE && [CLEARING.BOG, CLEARING.MARSH, CLEARING.ICEPOOL, CLEARING.OASIS].includes(op.clear)) each(hx(op.x, op.y), hz(op.x, op.y), 3, (x, y, i) => { elev[i] = 0; });
  }
  const plots = houses.map((house) => cellsRound(house).filter(([x, y, wx, wz]) => x >= 0 && y >= 0 && x < W && y < H && underHouse(house, wx, wz, 0.8) && tiles[x + y * W] !== T.MOUNTAIN).map(([x, y]) => x + y * W));
  const pass = (i) => !TILES[tiles[i]].block;
  for (let iter = 0, changed = true; changed && iter < 60; iter++) {
    changed = false;
    for (const plot of plots) { // a house stands level, on the lowest ground below it
      const low = plot.reduce((least, i) => Math.min(least, elev[i]), Infinity);
      for (const i of plot) if (elev[i] !== low) { elev[i] = low; changed = true; }
    }
    for (let i = 0; i < N; i++) {
      if (!smoothF[i] || !pass(i)) continue;
      for (const [nx, ny] of discTiles(i % W, (i / W) | 0, 1)) {
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = nx + ny * W;
        if (j === i || !pass(j)) continue;
        if (elev[j] > elev[i] + 1) { elev[j] = elev[i] + 1; changed = true; }
        else if (elev[i] > elev[j] + 1) { elev[i] = elev[j] + 1; changed = true; }
      }
    }
  }
}

/** The ground of an encounter site at d metres from its centre (`rnd`: a 0..1 roll, `marsh`: the marsh noise there). */
function siteTile(clear, d, rnd, marsh) {
  switch (clear) {
    case CLEARING.GRASS: return rnd() < 0.15 ? T.DIRT : T.GRASS;
    case CLEARING.BOG: return d < 2.6 ? T.SHALLOW : T.GRASS;
    case CLEARING.CAMP: return d < 3.5 ? T.DIRT : T.GRASS;
    case CLEARING.MARSH: return marsh() > 0.52 ? T.SHALLOW : rnd() < 0.5 ? T.SAND : T.GRASS;
    case CLEARING.RUIN: case CLEARING.CRYPT: return T.FLOOR;
    case CLEARING.ICEPOOL: return d < 2.4 ? T.SHALLOW : T.FLOOR;
    case CLEARING.ASH: return d < 3.2 && rnd() < 0.3 ? T.ROCKY : T.ASH;
    case CLEARING.DUNE: return T.SAND;
    case CLEARING.OASIS: return d < 1.9 ? T.SHALLOW : T.SAND;
  }
  return T.GRASS;
}

/**
 * Rock outcrops: raised patches with cliff sides, each with one way up — a wooden scaffold (camps,
 * ruins; it burns) or rock ledges. One overlooks every encounter site (high ground for whoever
 * climbs it) and more stand along the road. Some of the natural cliffs also get ledges.
 */
/**
 * Walls are free 3D geometry: straight segments at any angle (house rectangles, slightly turned,
 * with a door; polygon rings for crypts and broken ruins). They are what you see. The cell grid
 * only follows from them: every cell whose centre lies under a wall is marked as wall, which
 * blocks movement and sight when the navigation grid is baked.
 * Returns the segments [ax, az, bx, bz, height, thickness] for the renderer.
 */
function buildWalls(W, H, tiles, shapes, roadF, entities) {
  const segs = [], T_ = 0.42;
  const cellAt = (x, z) => worldToHex(x, z);
  const nearRoad = (x, z) => { const [cx, cy] = cellAt(x, z); return discTiles(cx, cy, 1.5).some(([ax, ay]) => ax >= 0 && ay >= 0 && ax < W && ay < H && roadF[ax + ay * W]); };
  for (const sh of shapes) {
    if (sh.type === FORM.HOUSE) segs.push(...houseWalls(sh.house));
    else if (sh.type === FORM.RECT) {
      const cx = (sh.ax + sh.bx) / 2, cz = (sh.az + sh.bz) / 2, hw = (sh.bx - sh.ax) / 2, hd = (sh.bz - sh.az) / 2;
      const c = Math.cos(sh.rot), s = Math.sin(sh.rot);
      const P = (u, v) => [cx + u * c - v * s, cz + u * s + v * c];
      // the door goes in the side nearest the door point, centred on it, 1.4 m wide
      const du = (sh.door[0] - cx) * c + (sh.door[1] - cz) * s, dv = -(sh.door[0] - cx) * s + (sh.door[1] - cz) * c;
      const sides = [[[-hw, -hd], [hw, -hd]], [[hw, -hd], [hw, hd]], [[hw, hd], [-hw, hd]], [[-hw, hd], [-hw, -hd]]];
      const dist = (sd) => { const [[u0, v0], [u1]] = sd; return u0 === u1 ? Math.abs(du - u0) : Math.abs(dv - v0); };
      const doorSide = sides.reduce((a, b) => (dist(b) < dist(a) ? b : a));
      for (const sd of sides) {
        const [[u0, v0], [u1, v1]] = sd;
        if (sd !== doorSide) { segs.push([...P(u0, v0), ...P(u1, v1), 1.5, T_]); continue; }
        const along = u0 === u1 ? (dv - v0) / (v1 - v0) : (du - u0) / (u1 - u0), len = Math.hypot(u1 - u0, v1 - v0);
        const g0 = Math.max(0, along - 0.7 / len), g1 = Math.min(1, along + 0.7 / len);
        const L = (t) => P(u0 + (u1 - u0) * t, v0 + (v1 - v0) * t);
        if (g0 > 0.05) segs.push([...L(0), ...L(g0), 1.5, T_]);
        if (g1 < 0.95) segs.push([...L(g1), ...L(1), 1.5, T_]);
      }
    } else {
      // a polygon ring; segments the road runs through are left out (that's the way in)
      const n = Math.max(10, Math.round((2 * Math.PI * sh.r) / 1.25));
      for (let i = 0; i < n; i++) {
        const a0 = sh.rot + (i / n) * Math.PI * 2, a1 = sh.rot + ((i + 1) / n) * Math.PI * 2;
        const x0 = sh.x + Math.cos(a0) * sh.r, z0 = sh.z + Math.sin(a0) * sh.r, x1 = sh.x + Math.cos(a1) * sh.r, z1 = sh.z + Math.sin(a1) * sh.r;
        if (nearRoad((x0 + x1) / 2, (z0 + z1) / 2)) continue;
        const h = sh.broken ? 0.5 + hash01(i, sh.x) * 1.2 : 1.7;
        if (sh.broken && hash01(i + 7, sh.z) < 0.45) continue;
        segs.push([x0, z0, x1, z1, h, sh.broken ? 0.5 : T_]);
      }
    }
  }
  // rasterise: cells under a wall become wall; walls never swallow anything standing there
  const taken = new Set(entities.map((e) => e.x + e.y * W));
  stampWalls({ W, H, tiles }, segs, taken);
  return segs.map((sg) => sg.map((v) => Math.round(v * 100) / 100));
}
const hash01 = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

function addClimbs({ W, H, tiles, elev, roadF, resF, entities, info, seed, wild, cut, built }) {
  const rng = mulberry32(seed + 31), R = () => rng();
  const inb = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  const idx = (x, y) => x + y * W;
  const used = new Set();
  for (const e of [...entities, ...cut]) for (const [x, y] of discTiles(e.x, e.y, e.kind === KIND.OBJECT ? 0.5 : 1)) used.add(idx(x, y));
  const nearRoad = (x, y, r) => discTiles(x, y, r).some(([ax, ay]) => inb(ax, ay) && roadF[idx(ax, ay)]);
  const open = (x, y, ground = tiles) => inb(x, y) && !TILES[ground[idx(x, y)]].block && !TILES[ground[idx(x, y)]].water;
  const aids = [];
  const aidNear = (x, y, r) => aids.some((a) => dist(a.x, a.y, x, y) <= r);
  /**
   * A raised patch of radius `rad` metres (`over`: a level its top must rise above): a round top with a slightly irregular edge (a few slow
   * waves around it), its rim the ring of cells just outside, one of which gets the way up.
   */
  const outcrop = (cx, cy, rad, rise, type, towardX, towardY, over = 0, yields = false) => {
    const ph = R() * Math.PI * 2, amp = 0.08 + R() * 0.12, ox = fx(cx, cy), oz = fz(cx, cy);
    const edge = (x, y) => rad * (1 + amp * Math.sin(3 * Math.atan2(fz(x, y) - oz, fx(x, y) - ox) + ph));
    const near = discTiles(cx, cy, rad * (1 + amp) + CELL + 0.05);
    const disc = near.filter(([x, y]) => dist(x, y, cx, cy) <= edge(x, y));
    const inDisc = new Set(disc.map(([x, y]) => idx(x, y)));
    const housed = near.some(([x, y]) => built(x, y));
    if (housed && !yields || !disc.every(([x, y]) => open(x, y, housed ? wild : tiles) && !used.has(idx(x, y)) && !roadF[idx(x, y)])) return false;
    if (nearRoad(cx, cy, rad + 1)) return false;
    const rim = near.filter(([x, y]) => !inDisc.has(idx(x, y)) && neighbors(x, y).some(([a, b]) => inDisc.has(idx(a, b))));
    let base = over; // an outcrop over a site rises above the site, whatever ground it stands on
    for (const [x, y] of [...disc, ...rim]) if (inb(x, y)) base = Math.max(base, elev[idx(x, y)]);
    const top = Math.min(20, base + rise);
    // the way up: the free rim cell nearest the given point, climbing onto the disc next to it
    const cand = rim.filter(([x, y]) => open(x, y, housed ? wild : tiles) && !used.has(idx(x, y)) && top - elev[idx(x, y)] <= CLIMB_AID)
      .sort((a, b) => Math.hypot(fx(...a) - fx(towardX, towardY), fz(...a) - fz(towardX, towardY)) - Math.hypot(fx(...b) - fx(towardX, towardY), fz(...b) - fz(towardX, towardY)));
    if (!cand.length) return false;
    for (const [x, y] of disc) {
      const rocky = dist(x, y, cx, cy) > edge(x, y) - CELL && R() < 0.5;
      used.add(idx(x, y));
      if (housed) continue; // it gives way to the house, once it has taken its random numbers
      elev[idx(x, y)] = top;
      if (rocky) tiles[idx(x, y)] = T.ROCKY;
    }
    const [ax, ay] = cand[0];
    const e = { kind: KIND.OBJECT, type, x: ax, y: ay };
    if (!housed) { entities.push(e); aids.push(e); }
    for (const [x, y] of discTiles(ax, ay, CELL)) used.add(idx(x, y));
    return true;
  };
  // one outcrop overlooking each encounter site, 4–5.5 m from its centre
  for (const en of info.encounters) {
    const def = LEVELS.flatMap((l) => l.encounters).find((d) => d.id === en.id);
    const type = def && /** @type {string[]} */ ([CLEARING.CAMP, CLEARING.RUIN, CLEARING.CRYPT]).includes(def.clear) ? OBJECT.SCAFFOLD : OBJECT.LEDGE;
    for (let t = 0; t < 120; t++) {
      const a = R() * Math.PI * 2, d = 4 + R() * (1.5 + t / 40);
      const [cx, cy] = worldToHex(fx(en.x, en.y) + Math.cos(a) * d, fz(en.x, en.y) + Math.sin(a) * d);
      if (inb(cx, cy) && outcrop(cx, cy, 1.1 + (R() < 0.5 ? 0.5 : 0), 3 + (R() < 0.4 ? 1 : 0), type, en.x, en.y, elev[idx(en.x, en.y)])) break;
    }
  }
  // more along the road (away from the village, camps and sites)
  for (let n = 0, t = 0; n < 14 && t < 600; t++) {
    const [x, y] = [3 + Math.floor(R() * (W - 6)), 3 + Math.floor(R() * (H - 6))];
    if (!nearRoad(x, y, 12) || discTiles(x, y, 3).some(([ax, ay]) => inb(ax, ay) && resF[idx(ax, ay)])) continue;
    if (outcrop(x, y, 1.1 + Math.floor(R() * 3) * 0.5, 3 + Math.floor(R() * 2), R() < 0.3 ? OBJECT.SCAFFOLD : OBJECT.LEDGE, x + (R() < 0.5 ? -8 : 8), y, 0, true)) n++;
  }
  // ledges up some of the natural cliffs
  for (let y = 2; y < H - 2; y++)
    for (let x = 2; x < W - 2; x++) {
      const taken = built(x, y);
      // A house takes as many random numbers as the bare ground would, so that moving it leaves the ledges of the rest of the level alone.
      if (!(taken ? open(x, y, wild) : open(x, y)) || used.has(idx(x, y)) || R() > 0.08 || taken || aidNear(x, y, 6)) continue;
      const e0 = elev[idx(x, y)];
      if (!neighbors(x, y).some(([nx, ny]) => open(nx, ny) && elev[idx(nx, ny)] - e0 > CLIMB && elev[idx(nx, ny)] - e0 <= CLIMB_AID)) continue;
      const e = { kind: KIND.OBJECT, type: OBJECT.LEDGE, x, y };
      entities.push(e); aids.push(e); used.add(idx(x, y));
    }
}

function generateCoarse(levelIdx) {
  const def = LEVELS[levelIdx];
  const { W, H, seed } = def;
  const rng = mulberry32(seed);
  const R = () => rng();
  const RI = (a, b) => a + Math.floor(R() * (b - a + 1));
  const idx = (x, y) => x + y * W;
  const tiles = new Uint8Array(W * H);
  const tf = def.terrain;
  const pal = def.palette && Object.fromEntries(Object.entries(def.palette).map(([a, b]) => [T[a], T[b]]));

  // ---------- terrain
  const hs = new Float32Array(W * H), ms = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const wx = hx(x, y), wz = hz(x, y); hs[idx(x, y)] = fbm(wx / 16, wz / 16, seed, 4); ms[idx(x, y)] = fbm(wx / 13 + 50, wz / 13 + 50, seed + 777, 3); }
  const sorted = Array.from(hs).sort((a, b) => a - b), q = (p) => sorted[Math.floor(p * (sorted.length - 1))];
  const msorted = Array.from(ms).sort((a, b) => a - b);
  const th = { deep: q(tf.deep), shallow: q(tf.shallow), sand: q(tf.sand), rocky: q(tf.rocky), mount: q(tf.mount), forest: msorted[Math.floor(tf.forest * msorted.length)] };
  /** The ground for terrain noise h, moisture m, `edge` cells from the map border (also used on the fine grid). */
  const terrainAt = (h, m, edge) => {
    if (edge < 2) return T.MOUNTAIN;
    if (edge < 5) h = Math.max(h, th.rocky + (5 - edge) * 0.03);
    const base = h < th.deep ? T.DEEP : h < th.shallow ? T.SHALLOW : h < th.sand ? T.SAND : h > th.mount ? T.MOUNTAIN : h > th.rocky ? T.ROCKY : m > th.forest ? T.FOREST : T.GRASS;
    return pal ? (pal[base] ?? base) : base; // a level's palette re-skins the land (ash and lava, dunes)
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) tiles[idx(x, y)] = terrainAt(hs[idx(x, y)], ms[idx(x, y)], Math.min(x, y, W - 1 - x, H - 1 - y));

  // ---------- road: start (west) -> exit (east)
  const startX = def.village ? 16 : 8, endX = W - 8;
  let x = startX, y = Math.floor(H / 2) + RI(-4, 4);
  const endY = Math.floor(H / 2) + RI(-8, 8);
  const path = [[x, y]];
  while (x < endX) {
    if (R() < 0.68) x++;
    else {
      const want = Math.sign(endY - y + (R() - 0.5) * 18);
      y = Math.max(8, Math.min(H - 9, y + (want || 1)));
    }
    path.push([x, y]);
  }
  const road = new Set();
  const smooth = new Set(); // tiles that must stay walkable without cliffs (road, sites, camps)
  const flat = []; // [tile, reference tile]: levelled to the reference's height
  const sink = new Set(); // wet sites sit in a hollow at water level
  const shapes = []; // walled structures, redrawn straight on the fine grid
  const ops = []; // painted ground (camps, sites, the village), replayed in metres on the fine grid
  const carve = (cx, cy) => { for (const [ox, oy] of [[0, 0], [0, 1]]) { const i = idx(cx + ox, cy + oy); const t = tiles[i]; tiles[i] = t === T.DEEP || t === T.SHALLOW || t === T.LAVA ? T.FLOOR : t === T.ASH ? T.ASH : T.DIRT; road.add(i); } };
  path.forEach(([px, py]) => carve(px, py));

  const entities = [];
  const occupied = new Set();
  const reserved = new Set(); // no scatter here
  const obj = (type, ox, oy, extra = {}) => { const e = { kind: KIND.OBJECT, type, x: ox, y: oy, ...extra }; entities.push(e); occupied.add(idx(ox, oy)); return e; };
  const reserve = (cx, cy, r) => { for (const [xx, yy] of discC(cx, cy, r + 0.5)) reserved.add(idx(xx, yy)); ops.push({ k: OP.RESERVE, x: cx, y: cy, r }); };
  const free = (fx, fy) => fx > 2 && fy > 2 && fx < W - 3 && fy < H - 3 && !TILES[tiles[idx(fx, fy)]].block && !occupied.has(idx(fx, fy));
  const spot = (cx, cy, r) => { const d = discC(cx, cy, r); return d[Math.floor(R() * d.length)]; }; // a random cell within r metres
  const near = (cx, cy, r, avoidRoad = true) => {
    for (let t = 0; t < 60; t++) {
      const [nx, ny] = spot(cx, cy, r);
      if (free(nx, ny) && !(avoidRoad && road.has(idx(nx, ny)))) return [nx, ny];
    }
    for (let t = 0; t < 60; t++) { const [nx, ny] = spot(cx, cy, r); if (free(nx, ny)) return [nx, ny]; }
    return null;
  };

  // ---------- start camp
  const [sx, sy] = path[0];
  if (def.village) buildVillage(tiles, W, sx, sy, obj, entities, occupied, flat, shapes, ops);
  else {
    ops.push({ k: OP.CAMP, x: sx, y: sy });
    for (const [xx, yy] of discC(sx, sy, 4.6)) if (!road.has(idx(xx, yy))) { tiles[idx(xx, yy)] = T.DIRT; flat.push([idx(xx, yy), idx(sx, sy)]); }
    obj(OBJECT.CAMPFIRE, sx, sy - 2, { lit: true });
    obj(OBJECT.ALCHEMY, sx - 2, sy + 2);
    obj(OBJECT.WORKBENCH, sx + 2, sy + 2);
    obj(OBJECT.CHEST, sx - 3, sy - 1, { name: 'Expedition Supplies', items: (def.supplies || []).map(([id, q]) => ({ id, q })) });
    entities.push({ kind: KIND.NPC, type: NPC.MERCHANT, name: 'Merrin the Trader', x: sx + 2, y: sy - 2 });
    occupied.add(idx(sx + 2, sy - 2));
  }
  reserve(sx, sy, def.village ? 12 : 5);
  const spawn = { x: sx, y: sy + 1 };

  // ---------- encounters & checkpoints
  const info = { encounters: [], checkpoints: [], exit: null, name: def.name, weather: def.weather, wxOpen: def.weather && [def.weather[0], START_TIME] };
  info.safe = [[sx, sy, def.village ? 13 : 6]]; // no wildfire here (metres)
  const marshNoise = (xx, yy) => fbm(xx / 3, yy / 3, seed + 5, 2);
  for (const enc of def.encounters) {
    const pi = Math.min(path.length - 1, Math.floor(enc.at * path.length));
    const [cx, cy] = path[pi];
    if (enc.checkpoint) {
      const p = near(cx, cy - 2, 2) || [cx, cy - 2];
      obj(OBJECT.CAMPFIRE, p[0], p[1], { lit: true });
      reserve(cx, cy, 3);
      info.checkpoints.push({ x: p[0], y: p[1] });
      continue;
    }
    const r = enc.boss ? 6 : 5;
    const flatSite = /** @type {string[]} */ ([CLEARING.RUIN, CLEARING.CRYPT, CLEARING.CAMP]).includes(enc.clear), wetSite = /** @type {string[]} */ ([CLEARING.BOG, CLEARING.MARSH, CLEARING.ICEPOOL, CLEARING.OASIS]).includes(enc.clear);
    ops.push({ k: OP.SITE, x: cx, y: cy, r, clear: enc.clear });
    for (const [xx, yy] of discC(cx, cy, r + 0.3)) {
      const d = wd(xx, yy, cx, cy), i = idx(xx, yy);
      smooth.add(i);
      if (flatSite) flat.push([i, idx(cx, cy)]);
      if (wetSite && d < 3) sink.add(i);
      if (road.has(i)) continue;
      tiles[i] = siteTile(enc.clear, d, R, () => marshNoise(xx, yy));
    }
    // keep the road open through walls
    for (const [px, py] of path.slice(Math.max(0, pi - r - 2), pi + r + 3)) for (const oy of [0, 1, -1]) { const i = idx(px, py + oy); if (tiles[i] === T.WALL) tiles[i] = T.FLOOR; }
    reserve(cx, cy, r + 1);
    if (enc.clear === CLEARING.CRYPT || enc.clear === CLEARING.RUIN) shapes.push({ type: FORM.RING, x: hx(cx, cy), z: hz(cx, cy), r: r - 0.35, broken: enc.clear === CLEARING.RUIN, rot: R() * Math.PI });
    const entry = path[Math.max(0, pi - r - 4)];
    info.encounters.push({ id: enc.id, name: enc.name, x: cx, y: cy, entry: [entry[0], entry[1]], boss: !!enc.boss });
    // enemies (base group; per-player extras are added when the fight begins)
    for (const type of enc.enemies) {
      const p = near(cx, cy, 2, false) || near(cx, cy, 4, false);
      if (p) { const e = makeEnemy(type, p[0], p[1], enc.id, { enc: enc.id }); entities.push(e); occupied.add(idx(p[0], p[1])); }
    }
    for (const pr of enc.props || []) {
      const [kind, arg] = pr;
      if (kind === PROP.BARREL) { const p = near(cx, cy, 4); if (p) obj(OBJECT.BARREL, p[0], p[1], { liquid: arg, hp: arg === BARREL.POWDER ? 4 : 6, uses: 6, ...(arg === BARREL.POISON && { ql: Math.max(1, Math.min(5, 3 + levelIdx + ((cx + cy) % 3) - 1)) }) }); }
      else if (kind === PROP.CHEST || kind === PROP.CRATE) { const p = near(cx, cy, r - 1); if (p) obj(kind, p[0], p[1], { hp: 8, items: arg.map(([id, q]) => ({ id, q })) }); }
      else if (kind === PROP.FISSURE || kind === PROP.WELL || kind === PROP.ROD) { const p = near(cx, cy, 5); if (p) obj(kind === PROP.ROD ? OBJECT.LIGHTNING_ROD : kind, p[0], p[1]); }
      else if (kind === PROP.SEEP || kind === PROP.GEYSER || kind === PROP.LANTERN) { // set pieces (Phase E): tar pits, steam vents, hanging lanterns
        const p = near(cx, cy, 5);
        if (p) obj(kind === PROP.SEEP ? OBJECT.OIL_SEEP : kind, p[0], p[1], kind === PROP.LANTERN ? { hp: 3 } : {});
      }
      else if (kind === PROP.HIVE || kind === PROP.SLUICE || kind === PROP.FALLS) {
        const p = near(cx, cy, 6);
        if (p) obj(kind === PROP.FALLS ? OBJECT.FROZEN_FALLS : kind, p[0], p[1], kind === PROP.HIVE ? { hp: 4 } : kind === PROP.FALLS ? { hp: 12 } : {});
      } else if (kind === PROP.GAS) { const p = near(cx, cy, 5, false); if (p) (info.gas ||= []).push([p[0], p[1], arg || 2]); }
      else if (kind === PROP.OIL) {
        const p = near(cx, cy, 2, false);
        if (p) (info.oil ||= []).push([p[0], p[1], arg]);
      }
    }
  }

  // ---------- exit gate
  const [ex, ey] = path[path.length - 1];
  obj(OBJECT.EXIT, ex + 1, ey);
  info.exit = { x: ex + 1, y: ey };
  reserve(ex, ey, 2);

  // ---------- scatter resources
  const woods = def.woods || {}, many = (ground) => woods[ground]?.density || 0;
  const nearWater = (xx, yy) => { for (const [ax, ay] of discC(xx, yy, 2)) { const t = tiles[idx(ax, ay)]; if (t === T.SHALLOW || t === T.DEEP) return true; } return false; };
  for (let yy = 3; yy < H - 3; yy++) for (let xx = 3; xx < W - 3; xx++) {
    const i = idx(xx, yy);
    if (occupied.has(i) || reserved.has(i)) continue;
    let roadNear = false;
    for (const [ax, ay] of hexRange(xx, yy, 1)) if (road.has(idx(ax, ay))) { roadNear = true; break; }
    if (roadNear) continue;
    const t = tiles[i], r = R();
    if (t === T.FOREST) {
      if (r < many(WOOD.FOREST)) obj(OBJECT.TREE, xx, yy);
      else if (r < many(WOOD.FOREST) + 0.04) obj(OBJECT.BUSH, xx, yy, { herb: R() < 0.45 ? ITEM.STORMCAP : R() < 0.7 ? ITEM.NIGHTSHADE : ITEM.HEALROOT });
    } else if (t === T.GRASS) {
      if (nearWater(xx, yy) && r < 0.05) obj(OBJECT.BUSH, xx, yy, { herb: ITEM.FROSTLEAF });
      else if (r < many(WOOD.MEADOW)) obj(OBJECT.TREE, xx, yy);
      else if (r < many(WOOD.MEADOW) + 0.025) obj(OBJECT.BUSH, xx, yy, { herb: R() < 0.7 ? ITEM.HEALROOT : ITEM.NIGHTSHADE });
      else if (r < many(WOOD.MEADOW) + 0.033) obj(OBJECT.ROCK, xx, yy, { uses: 3 });
    } else if (t === T.ROCKY) {
      if (r < 0.09) obj(OBJECT.ROCK, xx, yy, { uses: 3 });
      else if (r < 0.125) obj(OBJECT.ORE, xx, yy, { uses: 3 });
      else if (r < 0.145) obj(OBJECT.SULFUR_ROCK, xx, yy, { uses: 3 });
      else if (r < 0.16) obj(OBJECT.BUSH, xx, yy, { herb: ITEM.EMBERROOT });
    } else if (t === T.ASH) {
      if (r < many(WOOD.ASH)) obj(OBJECT.BURNT_TREE, xx, yy);
      else if (r < many(WOOD.ASH) + 0.025) obj(OBJECT.ROCK, xx, yy, { uses: 3 });
      else if (r < many(WOOD.ASH) + 0.045) obj(OBJECT.SULFUR_ROCK, xx, yy, { uses: 3 });
      else if (r < many(WOOD.ASH) + 0.06) obj(OBJECT.BUSH, xx, yy, { herb: ITEM.EMBERROOT });
    } else if (t === T.SAND) {
      if (r < 0.03) obj(OBJECT.ROCK, xx, yy, { uses: 3, flinty: true });
      else if (r < 0.07) obj(OBJECT.BUSH, xx, yy, { herb: nearWater(xx, yy) ? ITEM.FROSTLEAF : ITEM.EMBERROOT });
    }
  }
  for (const e of entities) if (e.kind === KIND.ENEMY) { e.hx = e.x; e.hy = e.y; }
  for (const i of road) smooth.add(i);
  for (const i of reserved) smooth.add(i);
  const { el: elev, levelOf } = buildElevation(W, H, tiles, hs, th, { smooth, flat, sink, bridges: road });
  return { W, H, tiles, elev, entities, spawn, info, road, reserved, shapes, ops, path, smooth, terrainAt, levelOf, th };
}

/**
 * Integer height levels from the terrain noise: water at 0, land rising in terraces towards the
 * hills, mountains towering above. Gentle slopes (1 level per hex) are walkable, steeper steps are
 * cliffs. Roads, camps and encounter sites are relaxed so they never contain a cliff.
 */
function buildElevation(W, H, tiles, hs, th, { smooth, flat, sink, bridges }) {
  const N = W * H, el = new Uint8Array(N);
  const span = th.mount - th.sand;
  const levelOf = (t, h) => {
    if (t === T.DEEP || t === T.SHALLOW || t === T.LAVA || h < th.sand) return 0;
    if (t === T.MOUNTAIN) return Math.min(15, LAND_LEVELS + 2 + Math.round(Math.max(0, h - th.mount) * 40));
    // a slightly convex curve: flat lowlands, steeper hills
    return Math.round(Math.pow(Math.min(1, Math.max(0, (h - th.sand) / span)), 1.25) * LAND_LEVELS);
  };
  for (let i = 0; i < N; i++) el[i] = levelOf(tiles[i], hs[i]);
  for (const i of bridges) if (hs[i] < th.shallow) el[i] = 0; // causeways across water stay low
  for (const i of sink) el[i] = 0;
  for (const [i, ref] of flat) el[i] = el[ref];
  // relax: inside the smooth area no neighbouring pair may differ by more than one level
  const pass = (i) => !TILES[tiles[i]].block;
  for (let iter = 0, changed = true; changed && iter < 40; iter++) {
    changed = false;
    for (const i of smooth) {
      if (!pass(i)) continue;
      const x = i % W, y = (i / W) | 0;
      for (const [nx, ny] of neighbors(x, y)) {
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = nx + ny * W;
        if (!pass(j)) continue;
        if (el[j] > el[i] + 1) { el[j] = el[i] + 1; changed = true; }
        else if (el[i] > el[j] + 1) { el[i] = el[j] + 1; changed = true; }
      }
    }
  }
  return { el, levelOf };
}

function buildVillage(tiles, W, cx, cy, obj, entities, occupied, flat, shapes, ops) {
  const idx = (x, y) => x + y * W;
  ops.push({ k: OP.VILLAGE, x: cx, y: cy });
  for (const [x, y] of discC(cx, cy, 10.5)) {
    const d = wd(x, y, cx, cy);
    if (d <= 10.5 && x > 2 && y > 2) { tiles[idx(x, y)] = d <= 3.5 ? T.DIRT : T.GRASS; flat.push([idx(x, y), idx(cx, cy)]); }
  }
  // Paths radiate from the central square to the homes and the eastern road.
  for (const [x, y] of discC(cx, cy, 10)) {
    if (x < 3 || y < 3) continue;
    if ((Math.abs(x - cx) <= 1 || Math.abs(y - cy) <= 1) && wd(x, y, cx, cy) < 10)
      tiles[idx(x, y)] = T.DIRT;
  }
  const house = (x0, y0, w, h, /** @type {[number, number]} */ door, splitLevel = false) => {
    // walls are free geometry (see buildWalls); here the house only gets its floor
    shapes.push({ type: FORM.RECT, ax: x0 + 0.75, bx: x0 + w - 0.25, az: hz(x0, y0), bz: hz(x0, y0 + h - 1), door: [hx(...door), hz(...door)], rot: 0, splitLevel });
    for (let y = y0 - 1; y <= y0 + h; y++) for (let x = x0 - 1; x <= x0 + w; x++) tiles[idx(x, y)] = T.FLOOR;
    ops.push({ k: OP.FLOOR, x0: x0 - 1, z0: hz(x0, y0 - 1) - 0.45, x1: x0 + w + 1, z1: hz(x0, y0 + h) + 0.45 });
  };
  house(cx + 3, cy - 10, 7, 5, [cx + 6, cy - 6], true);
  obj(OBJECT.VILLAGE_STAIRS, cx + 6, cy - 8);
  obj(OBJECT.CAMPFIRE, cx, cy - 1, { lit: true });
  obj(OBJECT.WELL, cx - 4, cy + 2);
  obj(OBJECT.WORKBENCH, cx + 4, cy + 4);
  obj(OBJECT.FORGE, cx + 6, cy + 4, { lit: false });
  obj(OBJECT.ALCHEMY, cx - 4, cy - 2);
  obj(OBJECT.BARREL, cx + 7, cy + 6, { liquid: BARREL.OIL, hp: 6, uses: 6 });
  obj(OBJECT.BARREL, cx - 5, cy + 3, { liquid: BARREL.WATER, hp: 6, uses: 6 });
  obj(OBJECT.CHEST, cx - 2, cy - 3, { name: 'Village Supply Chest', items: [
    { id: ITEM.IRON_AXE, q: 1 }, { id: ITEM.PICKAXE, q: 1 }, { id: ITEM.HAMMER, q: 1 }, { id: ITEM.DAGGER, q: 1 },
    { id: ITEM.MORTAR, q: 1 }, { id: ITEM.EMPTY_FLASK, q: 4 }, { id: ITEM.CLOTH, q: 3 }, { id: ITEM.STICK, q: 4 }, { id: ITEM.TORCH, q: 3 }, { id: ITEM.NIGHTSIGHT, q: 1 }] });
  obj(OBJECT.CHEST, cx + 8, cy - 9, { items: [{ id: ITEM.FLASK_OIL, q: 2 }, { id: ITEM.FLINT, q: 3 }, { id: ITEM.LEATHER, q: 2 }] });
  entities.push({ kind: KIND.NPC, type: NPC.MERCHANT, name: 'Merrin the Trader', x: cx + 2, y: cy - 2 });
  occupied.add(idx(cx + 2, cy - 2));
}
