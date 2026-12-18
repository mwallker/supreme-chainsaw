// Level generation: noise terrain themed per level, a road from the start camp to the exit gate,
// and designed encounter sites placed along the road (deterministic per level seed).
import { mulberry32, fbm } from '../rng.js';
import { T, TILES } from '../data/tiles.js';
import { OBJECTS } from '../data/objects.js';
import { LEVELS } from '../data/levels.js';
import { makeEnemy } from './entities.js';
import { hx1 as hx, hz1 as hz, hx as fx, hz as fz, hexRange, hexDist, neighbors, worldToHex, worldToHex1 } from './hex.js';
import { CLIMB, CLIMB_AID } from './map.js';

/** World-space distance between two tile centres of the coarse layout. */
const wd = (ax, ay, bx, by) => Math.hypot(hx(ax, ay) - hx(bx, by), hz(ax, ay) - hz(bx, by));
const LAND_LEVELS = 6; // elevation levels between the shore and the foothills

/**
 * A level is laid out on a coarse 1 m hex grid (roads, sites, scatter — the numbers the encounters
 * were designed with), then resampled onto the simulation's fine half-metre cell grid, where rock
 * outcrops with scaffolds and ledges are added.
 */
export function generateLevel(levelIdx) {
  const c = generateCoarse(levelIdx);
  const def = LEVELS[levelIdx];
  const W = 2 * c.W + 1, H = 2 * c.H, N = W * H;
  const tiles = new Uint8Array(N), elev = new Uint8Array(N), coarseOf = new Int32Array(N);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let [cx, cy] = worldToHex1(fx(x, y), fz(x, y));
      cx = Math.max(0, Math.min(c.W - 1, cx)); cy = Math.max(0, Math.min(c.H - 1, cy));
      const ci = cx + cy * c.W, i = x + y * W;
      coarseOf[i] = ci; tiles[i] = c.tiles[ci]; elev[i] = c.elev[ci];
    }
  const toFine = (x, y) => worldToHex(hx(x, y), hz(x, y));
  for (const e of c.entities) { [e.x, e.y] = toFine(e.x, e.y); if (e.hx != null) { e.hx = e.x; e.hy = e.y; } }
  const conv = (o) => { [o.x, o.y] = toFine(o.x, o.y); return o; };
  const info = c.info;
  info.encounters.forEach((en) => { conv(en); en.entry = toFine(...en.entry); });
  info.checkpoints.forEach(conv);
  conv(info.exit);
  if (info.oil) info.oil = info.oil.map(([x, y, r]) => [...toFine(x, y), r]);
  if (info.safe) info.safe = info.safe.map(([x, y, r]) => [...toFine(x, y), r]);
  const spawn = conv({ ...c.spawn });
  const roadF = new Uint8Array(N), resF = new Uint8Array(N);
  for (let i = 0; i < N; i++) { if (c.road.has(coarseOf[i])) roadF[i] = 1; if (c.reserved.has(coarseOf[i])) resF[i] = 1; }
  info.walls = buildWalls(W, H, tiles, c.shapes, roadF, c.entities);
  addClimbs({ W, H, tiles, elev, roadF, resF, entities: c.entities, info, seed: def.seed });
  // loose boulders (H4) sit on the highest ground near their site and fall onto it when they are knocked loose
  const taken = new Set(c.entities.map((e) => e.x + e.y * W));
  for (const enc of def.encounters) {
    if (!(enc.props || []).some((p) => p[0] === 'loose')) continue;
    const en = info.encounters.find((x) => x.id === enc.id);
    if (!en) continue;
    const base = elev[en.x + en.y * W];
    const hi = hexRange(en.x, en.y, 16).filter(([a, b]) => a > 2 && b > 2 && a < W - 3 && b < H - 3 && TILES[tiles[a + b * W]].pass && !taken.has(a + b * W) && elev[a + b * W] >= base + 2)
      .sort((p, q) => elev[q[0] + q[1] * W] - elev[p[0] + p[1] * W] || hexDist(p[0], p[1], en.x, en.y) - hexDist(q[0], q[1], en.x, en.y))[0];
    if (hi) c.entities.push({ kind: 'object', type: 'loose_rock', x: hi[0], y: hi[1], hp: 6, tx: en.x, ty: en.y });
  }
  info.buildings = c.shapes.filter((sh) => sh.type === 'rect');
  const st = c.entities.find((e) => e.type === 'village_stairs');
  if (st) info.stairs = { x: st.x, y: st.y };
  return { W, H, tiles, elev, entities: c.entities, spawn, info };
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
  const nearRoad = (x, z) => { const [cx, cy] = cellAt(x, z); return hexRange(cx, cy, 3).some(([ax, ay]) => ax >= 0 && ay >= 0 && ax < W && ay < H && roadF[ax + ay * W]); };
  for (const sh of shapes) {
    if (sh.type === 'rect') {
      const cx = (sh.ax + sh.bx) / 2, cz = (sh.az + sh.bz) / 2, hw = (sh.bx - sh.ax) / 2, hd = (sh.bz - sh.az) / 2;
      const c = Math.cos(sh.rot), s = Math.sin(sh.rot);
      const P = (u, v) => [cx + u * c - v * s, cz + u * s + v * c];
      // the door goes in the side nearest the door point, centred on it, 1.4 m wide
      const du = (sh.door[0] - cx) * c + (sh.door[1] - cz) * s, dv = -(sh.door[0] - cx) * s + (sh.door[1] - cz) * c;
      const sides = [[[-hw, -hd], [hw, -hd]], [[hw, -hd], [hw, hd]], [[hw, hd], [-hw, hd]], [[-hw, hd], [-hw, -hd]]];
      const dist = (sd) => { const [[u0, v0], [u1, v1]] = sd; return u0 === u1 ? Math.abs(du - u0) : Math.abs(dv - v0); };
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
  for (const [ax, az, bx, bz, , th] of segs) {
    const r = th / 2 + 0.2, len2 = (bx - ax) ** 2 + (bz - az) ** 2;
    const [c0x, c0y] = cellAt(Math.min(ax, bx) - 1, Math.min(az, bz) - 1), [c1x, c1y] = cellAt(Math.max(ax, bx) + 1, Math.max(az, bz) + 1);
    for (let y = Math.max(0, c0y); y <= Math.min(H - 1, c1y); y++)
      for (let x = Math.max(0, c0x - 1); x <= Math.min(W - 1, c1x + 1); x++) {
        const px = fx(x, y), pz = fz(x, y);
        const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (pz - az) * (bz - az)) / len2));
        if (Math.hypot(px - (ax + (bx - ax) * t), pz - (az + (bz - az) * t)) <= r && !taken.has(x + y * W) && TILES[tiles[x + y * W]].pass) tiles[x + y * W] = T.WALL;
      }
  }
  return segs.map((sg) => sg.map((v) => Math.round(v * 100) / 100));
}
const hash01 = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

function addClimbs({ W, H, tiles, elev, roadF, resF, entities, info, seed }) {
  const rng = mulberry32(seed + 31), R = () => rng();
  const inb = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  const idx = (x, y) => x + y * W;
  const used = new Set();
  for (const e of entities) for (const [x, y] of hexRange(e.x, e.y, e.kind === 'object' ? 1 : 2)) used.add(idx(x, y));
  const nearRoad = (x, y, r) => hexRange(x, y, r).some(([ax, ay]) => inb(ax, ay) && roadF[idx(ax, ay)]);
  const open = (x, y) => inb(x, y) && TILES[tiles[idx(x, y)]].pass && !TILES[tiles[idx(x, y)]].water;
  const aids = [];
  const aidNear = (x, y, r) => aids.some((a) => hexDist(a.x, a.y, x, y) <= r);
  const outcrop = (cx, cy, rad, rise, type, towardX, towardY) => {
    const disc = hexRange(cx, cy, rad);
    if (!disc.every(([x, y]) => open(x, y) && !used.has(idx(x, y)) && !roadF[idx(x, y)])) return false;
    if (nearRoad(cx, cy, rad + 2)) return false;
    const rim = hexRange(cx, cy, rad + 1).filter(([x, y]) => hexDist(x, y, cx, cy) === rad + 1);
    let base = 0;
    for (const [x, y] of [...disc, ...rim]) if (inb(x, y)) base = Math.max(base, elev[idx(x, y)]);
    const top = Math.min(20, base + rise);
    // the way up: the free rim cell nearest the given point, climbing onto the disc next to it
    const cand = rim.filter(([x, y]) => open(x, y) && !used.has(idx(x, y)) && top - elev[idx(x, y)] <= CLIMB_AID)
      .sort((a, b) => Math.hypot(fx(...a) - fx(towardX, towardY), fz(...a) - fz(towardX, towardY)) - Math.hypot(fx(...b) - fx(towardX, towardY), fz(...b) - fz(towardX, towardY)));
    if (!cand.length) return false;
    for (const [x, y] of disc) { elev[idx(x, y)] = top; if (hexDist(x, y, cx, cy) === rad && R() < 0.5) tiles[idx(x, y)] = T.ROCKY; used.add(idx(x, y)); }
    const [ax, ay] = cand[0];
    const e = { kind: 'object', type, x: ax, y: ay };
    entities.push(e); aids.push(e);
    for (const [x, y] of hexRange(ax, ay, 1)) used.add(idx(x, y));
    return true;
  };
  // one outcrop overlooking each encounter site, 4–5.5 m from its centre
  for (const en of info.encounters) {
    const def = LEVELS.flatMap((l) => l.encounters).find((d) => d.id === en.id);
    const type = def && ['camp', 'ruin', 'crypt'].includes(def.clear) ? 'scaffold' : 'ledge';
    for (let t = 0; t < 120; t++) {
      const a = R() * Math.PI * 2, d = 4 + R() * (1.5 + t / 40);
      const [cx, cy] = worldToHex(fx(en.x, en.y) + Math.cos(a) * d, fz(en.x, en.y) + Math.sin(a) * d);
      if (inb(cx, cy) && outcrop(cx, cy, 2 + (R() < 0.5 ? 1 : 0), 3 + (R() < 0.4 ? 1 : 0), type, en.x, en.y)) break;
    }
  }
  // more along the road (away from the village, camps and sites)
  for (let n = 0, t = 0; n < 14 && t < 600; t++) {
    const [x, y] = [3 + Math.floor(R() * (W - 6)), 3 + Math.floor(R() * (H - 6))];
    if (!nearRoad(x, y, 24) || hexRange(x, y, 6).some(([ax, ay]) => inb(ax, ay) && resF[idx(ax, ay)])) continue;
    if (outcrop(x, y, 2 + Math.floor(R() * 3), 3 + Math.floor(R() * 2), R() < 0.3 ? 'scaffold' : 'ledge', x + (R() < 0.5 ? -8 : 8), y)) n++;
  }
  // ledges up some of the natural cliffs
  for (let y = 2; y < H - 2; y++)
    for (let x = 2; x < W - 2; x++) {
      if (!open(x, y) || used.has(idx(x, y)) || R() > 0.08 || aidNear(x, y, 12)) continue;
      const e0 = elev[idx(x, y)];
      if (!neighbors(x, y).some(([nx, ny]) => open(nx, ny) && elev[idx(nx, ny)] - e0 > CLIMB && elev[idx(nx, ny)] - e0 <= CLIMB_AID)) continue;
      const e = { kind: 'object', type: 'ledge', x, y };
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
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = idx(x, y), edge = Math.min(x, y, W - 1 - x, H - 1 - y);
    let h = hs[i];
    if (edge < 2) { tiles[i] = T.MOUNTAIN; continue; }
    if (edge < 5) h = Math.max(h, th.rocky + (5 - edge) * 0.03);
    const base = h < th.deep ? T.DEEP : h < th.shallow ? T.SHALLOW : h < th.sand ? T.SAND : h > th.mount ? T.MOUNTAIN : h > th.rocky ? T.ROCKY : ms[i] > th.forest ? T.FOREST : T.GRASS;
    tiles[i] = pal ? (pal[base] ?? base) : base; // a level's palette re-skins the land (ash and lava, dunes)
  }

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
  const carve = (cx, cy) => { for (const [ox, oy] of [[0, 0], [0, 1]]) { const i = idx(cx + ox, cy + oy); const t = tiles[i]; tiles[i] = t === T.DEEP || t === T.SHALLOW || t === T.LAVA ? T.FLOOR : t === T.ASH ? T.ASH : T.DIRT; road.add(i); } };
  path.forEach(([px, py]) => carve(px, py));

  const entities = [];
  const occupied = new Set();
  const reserved = new Set(); // no scatter here
  const obj = (type, ox, oy, extra = {}) => { const e = { kind: 'object', type, x: ox, y: oy, ...extra }; entities.push(e); occupied.add(idx(ox, oy)); return e; };
  const reserve = (cx, cy, r) => { for (const [xx, yy] of hexRange(cx, cy, r + 1)) if (wd(xx, yy, cx, cy) <= r + 0.5) reserved.add(idx(xx, yy)); };
  const free = (fx, fy) => fx > 2 && fy > 2 && fx < W - 3 && fy < H - 3 && TILES[tiles[idx(fx, fy)]].pass && !occupied.has(idx(fx, fy));
  const near = (cx, cy, r, avoidRoad = true) => {
    for (let t = 0; t < 60; t++) {
      const nx = cx + RI(-r, r), ny = cy + RI(-r, r);
      if (free(nx, ny) && !(avoidRoad && road.has(idx(nx, ny)))) return [nx, ny];
    }
    for (let t = 0; t < 60; t++) { const nx = cx + RI(-r, r), ny = cy + RI(-r, r); if (free(nx, ny)) return [nx, ny]; }
    return null;
  };

  // ---------- start camp
  const [sx, sy] = path[0];
  if (def.village) buildVillage(tiles, W, sx, sy, obj, entities, occupied, flat, shapes);
  else {
    for (const [xx, yy] of hexRange(sx, sy, 5)) if (wd(xx, yy, sx, sy) < 4.6 && !road.has(idx(xx, yy))) { tiles[idx(xx, yy)] = T.DIRT; flat.push([idx(xx, yy), idx(sx, sy)]); }
    obj('campfire', sx, sy - 2, { lit: true });
    obj('alchemy', sx - 2, sy + 2);
    obj('workbench', sx + 2, sy + 2);
    obj('chest', sx - 3, sy - 1, { name: 'Expedition Supplies', items: (def.supplies || []).map(([id, q]) => ({ id, q })) });
    entities.push({ kind: 'npc', type: 'merchant', name: 'Merrin the Trader', x: sx + 2, y: sy - 2 });
    occupied.add(idx(sx + 2, sy - 2));
  }
  reserve(sx, sy, def.village ? 12 : 5);
  const spawn = { x: sx, y: sy + 1 };

  // ---------- encounters & checkpoints
  const info = { encounters: [], checkpoints: [], exit: null, name: def.name, weather: def.weather, wxOpen: def.weather && [def.weather[0], def.time] };
  info.safe = [[sx, sy, def.village ? 13 : 6]]; // no wildfire here (metres)
  const marshNoise = (xx, yy) => fbm(xx / 3, yy / 3, seed + 5, 2);
  for (const enc of def.encounters) {
    const pi = Math.min(path.length - 1, Math.floor(enc.at * path.length));
    const [cx, cy] = path[pi];
    if (enc.checkpoint) {
      const p = near(cx, cy - 2, 2) || [cx, cy - 2];
      obj('campfire', p[0], p[1], { lit: true });
      reserve(cx, cy, 3);
      info.checkpoints.push({ x: p[0], y: p[1] });
      continue;
    }
    const r = enc.boss ? 6 : 5;
    const flatSite = ['ruin', 'crypt', 'camp'].includes(enc.clear), wetSite = ['bog', 'marsh', 'icepool', 'oasis'].includes(enc.clear);
    for (const [xx, yy] of hexRange(cx, cy, r + 1)) {
      const d = wd(xx, yy, cx, cy), i = idx(xx, yy);
      if (d > r + 0.3) continue;
      smooth.add(i);
      if (flatSite) flat.push([i, idx(cx, cy)]);
      if (wetSite && d < 3) sink.add(i);
      if (road.has(i)) continue;
      let t = T.GRASS;
      switch (enc.clear) {
        case 'grass': t = R() < 0.15 ? T.DIRT : T.GRASS; break;
        case 'bog': t = d < 2.6 ? T.SHALLOW : T.GRASS; break;
        case 'camp': t = d < 3.5 ? T.DIRT : T.GRASS; break;
        case 'marsh': t = marshNoise(xx, yy) > 0.52 ? T.SHALLOW : R() < 0.5 ? T.SAND : T.GRASS; break;
        case 'ruin': t = T.FLOOR; break;
        case 'icepool': t = d < 2.4 ? T.SHALLOW : T.FLOOR; break;
        case 'crypt': t = T.FLOOR; break;
        case 'ash': t = d < 3.2 && R() < 0.3 ? T.ROCKY : T.ASH; break;
        case 'dune': t = T.SAND; break;
        case 'oasis': t = d < 1.9 ? T.SHALLOW : T.SAND; break;
      }
      tiles[i] = t;
    }
    // keep the road open through walls
    for (const [px, py] of path.slice(Math.max(0, pi - r - 2), pi + r + 3)) for (const [ox, oy] of [[0, 0], [0, 1], [0, -1]]) { const i = idx(px, py + oy); if (tiles[i] === T.WALL) tiles[i] = T.FLOOR; }
    reserve(cx, cy, r + 1);
    if (enc.clear === 'crypt' || enc.clear === 'ruin') shapes.push({ type: 'ring', x: hx(cx, cy), z: hz(cx, cy), r: r - 0.35, broken: enc.clear === 'ruin', rot: R() * Math.PI });
    const entry = path[Math.max(0, pi - r - 4)];
    info.encounters.push({ id: enc.id, name: enc.name, x: cx, y: cy, entry: [entry[0], entry[1]], boss: !!enc.boss });
    // enemies (base group; per-player extras are added when the fight begins)
    for (const type of enc.enemies) {
      const p = near(cx, cy, 2, false) || near(cx, cy, 4, false);
      if (p) { const e = makeEnemy(type, p[0], p[1], enc.id, { enc: enc.id }); entities.push(e); occupied.add(idx(p[0], p[1])); }
    }
    for (const pr of enc.props || []) {
      const [kind, arg] = pr;
      if (kind === 'barrel') { const p = near(cx, cy, 4); if (p) obj('barrel', p[0], p[1], { liquid: arg, hp: arg === 'powder' ? 4 : 6, uses: 6, ...(arg === 'poison' && { ql: Math.max(1, Math.min(5, 3 + levelIdx + ((cx + cy) % 3) - 1)) }) }); }
      else if (kind === 'chest' || kind === 'crate') { const p = near(cx, cy, r - 1); if (p) obj(kind, p[0], p[1], { hp: 8, items: arg.map(([id, q]) => ({ id, q })) }); }
      else if (kind === 'fissure' || kind === 'well' || kind === 'rod') { const p = near(cx, cy, 5); if (p) obj(kind === 'rod' ? 'lightning_rod' : kind, p[0], p[1]); }
      else if (kind === 'seep' || kind === 'geyser' || kind === 'lantern') { // set pieces (Phase E): tar pits, steam vents, hanging lanterns
        const p = near(cx, cy, 5);
        if (p) obj(kind === 'seep' ? 'oil_seep' : kind, p[0], p[1], kind === 'lantern' ? { hp: 3 } : {});
      }
      else if (kind === 'hive' || kind === 'sluice' || kind === 'falls') {
        const p = near(cx, cy, 6);
        if (p) obj(kind === 'falls' ? 'frozen_falls' : kind, p[0], p[1], kind === 'hive' ? { hp: 4 } : kind === 'falls' ? { hp: 12 } : {});
      } else if (kind === 'gas') { const p = near(cx, cy, 5, false); if (p) (info.gas ||= []).push([p[0], p[1], arg || 2]); }
      else if (kind === 'oil') {
        const p = near(cx, cy, 2, false);
        if (p) (info.oil ||= []).push([p[0], p[1], arg]);
      }
    }
  }

  // ---------- exit gate
  const [ex, ey] = path[path.length - 1];
  obj('exit', ex + 1, ey);
  info.exit = { x: ex + 1, y: ey };
  reserve(ex, ey, 2);

  // ---------- scatter resources
  const nearWater = (xx, yy) => { for (const [ax, ay] of hexRange(xx, yy, 2)) { const t = tiles[idx(ax, ay)]; if (t === T.SHALLOW || t === T.DEEP) return true; } return false; };
  for (let yy = 3; yy < H - 3; yy++) for (let xx = 3; xx < W - 3; xx++) {
    const i = idx(xx, yy);
    if (occupied.has(i) || reserved.has(i)) continue;
    let roadNear = false;
    for (const [ax, ay] of hexRange(xx, yy, 1)) if (road.has(idx(ax, ay))) { roadNear = true; break; }
    if (roadNear) continue;
    const t = tiles[i], r = R();
    if (t === T.FOREST) {
      if (r < 0.3) obj('tree', xx, yy);
      else if (r < 0.34) obj('bush', xx, yy, { herb: R() < 0.45 ? 'stormcap' : R() < 0.7 ? 'nightshade' : 'healroot' });
    } else if (t === T.GRASS) {
      if (nearWater(xx, yy) && r < 0.05) obj('bush', xx, yy, { herb: 'frostleaf' });
      else if (r < 0.05) obj('tree', xx, yy);
      else if (r < 0.075) obj('bush', xx, yy, { herb: R() < 0.7 ? 'healroot' : 'nightshade' });
      else if (r < 0.083) obj('rock', xx, yy, { uses: 3 });
    } else if (t === T.ROCKY) {
      if (r < 0.09) obj('rock', xx, yy, { uses: 3 });
      else if (r < 0.125) obj('ore', xx, yy, { uses: 3 });
      else if (r < 0.145) obj('sulfur_rock', xx, yy, { uses: 3 });
      else if (r < 0.16) obj('bush', xx, yy, { herb: 'emberroot' });
    } else if (t === T.ASH) {
      if (r < 0.035) obj('burnt_tree', xx, yy);
      else if (r < 0.06) obj('rock', xx, yy, { uses: 3 });
      else if (r < 0.08) obj('sulfur_rock', xx, yy, { uses: 3 });
      else if (r < 0.095) obj('bush', xx, yy, { herb: 'emberroot' });
    } else if (t === T.SAND) {
      if (r < 0.03) obj('rock', xx, yy, { uses: 3, flinty: true });
      else if (r < 0.07) obj('bush', xx, yy, { herb: nearWater(xx, yy) ? 'frostleaf' : 'emberroot' });
    }
  }
  for (const e of entities) if (e.kind === 'enemy') { e.hx = e.x; e.hy = e.y; }
  for (const i of road) smooth.add(i);
  for (const i of reserved) smooth.add(i);
  const elev = buildElevation(W, H, tiles, hs, th, { smooth, flat, sink, bridges: road });
  return { W, H, tiles, elev, entities, spawn, info, road, reserved, shapes };
}

/**
 * Integer height levels from the terrain noise: water at 0, land rising in terraces towards the
 * hills, mountains towering above. Gentle slopes (1 level per hex) are walkable, steeper steps are
 * cliffs. Roads, camps and encounter sites are relaxed so they never contain a cliff.
 */
function buildElevation(W, H, tiles, hs, th, { smooth, flat, sink, bridges }) {
  const N = W * H, el = new Uint8Array(N);
  const span = th.mount - th.sand;
  for (let i = 0; i < N; i++) {
    const t = tiles[i], h = hs[i];
    if (t === T.DEEP || t === T.SHALLOW || t === T.LAVA || h < th.sand) { el[i] = 0; continue; }
    // a slightly convex curve: flat lowlands, steeper hills
    const k = Math.min(1, Math.max(0, (h - th.sand) / span));
    el[i] = Math.round(Math.pow(k, 1.25) * LAND_LEVELS);
    if (t === T.MOUNTAIN) el[i] = Math.min(15, LAND_LEVELS + 2 + Math.round(Math.max(0, h - th.mount) * 40));
  }
  for (const i of bridges) if (hs[i] < th.shallow) el[i] = 0; // causeways across water stay low
  for (const i of sink) el[i] = 0;
  for (const [i, ref] of flat) el[i] = el[ref];
  // relax: inside the smooth area no neighbouring pair may differ by more than one level
  const pass = (i) => TILES[tiles[i]].pass;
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
  return el;
}

function buildVillage(tiles, W, cx, cy, obj, entities, occupied, flat, shapes) {
  const idx = (x, y) => x + y * W;
  for (const [x, y] of hexRange(cx, cy, 13)) {
    const d = wd(x, y, cx, cy);
    if (d <= 10.5 && x > 2 && y > 2) { tiles[idx(x, y)] = d <= 3.5 ? T.DIRT : T.GRASS; flat.push([idx(x, y), idx(cx, cy)]); }
  }
  // Paths radiate from the central square to the homes and the eastern road.
  for (const [x, y] of hexRange(cx, cy, 11)) {
    if (x < 3 || y < 3) continue;
    if ((Math.abs(x - cx) <= 1 || Math.abs(y - cy) <= 1) && wd(x, y, cx, cy) < 10)
      tiles[idx(x, y)] = T.DIRT;
  }
  let turn = 0;
  const house = (x0, y0, w, h, door, splitLevel = false) => {
    // walls are free geometry (see buildWalls); here the house only gets its floor
    shapes.push({ type: 'rect', ax: x0 + 0.75, bx: x0 + w - 0.25, az: hz(x0, y0), bz: hz(x0, y0 + h - 1), door: [hx(...door), hz(...door)], rot: splitLevel ? 0 : [0.1, -0.07, 0.05][turn++ % 3], splitLevel });
    for (let y = y0 - 1; y <= y0 + h; y++) for (let x = x0 - 1; x <= x0 + w; x++) tiles[idx(x, y)] = T.FLOOR;
  };
  house(cx - 10, cy - 9, 6, 5, [cx - 7, cy - 5]);
  house(cx + 3, cy - 10, 7, 5, [cx + 6, cy - 6], true);
  house(cx - 10, cy + 5, 6, 5, [cx - 7, cy + 5]);
  house(cx - 3, cy + 7, 5, 4, [cx - 1, cy + 7]);
  obj('village_stairs', cx + 6, cy - 8);
  obj('campfire', cx, cy - 1, { lit: true });
  obj('well', cx - 4, cy + 2);
  obj('workbench', cx + 4, cy + 4);
  obj('forge', cx + 6, cy + 4, { lit: false });
  obj('alchemy', cx - 4, cy - 2);
  obj('barrel', cx + 7, cy + 6, { liquid: 'oil', hp: 6, uses: 6 });
  obj('barrel', cx - 5, cy + 3, { liquid: 'water', hp: 6, uses: 6 });
  obj('chest', cx - 2, cy - 3, { name: 'Village Supply Chest', items: [
    { id: 'iron_axe', q: 1 }, { id: 'pickaxe', q: 1 }, { id: 'hammer', q: 1 }, { id: 'dagger', q: 1 },
    { id: 'mortar', q: 1 }, { id: 'empty_flask', q: 4 }, { id: 'cloth', q: 3 }, { id: 'stick', q: 4 }, { id: 'torch', q: 3 }, { id: 'nightsight', q: 1 }] });
  obj('chest', cx - 8, cy - 7, { items: [{ id: 'healing_potion', q: 2 }, { id: 'string', q: 3 }, { id: 'feather', q: 4 }, { id: 'gold', q: 10 }] });
  obj('chest', cx + 8, cy - 9, { items: [{ id: 'flask_oil', q: 2 }, { id: 'flint', q: 3 }, { id: 'leather', q: 2 }] });
  obj('crate', cx - 8, cy + 7, { hp: 8, items: [{ id: 'wood', q: 3 }, { id: 'raw_meat', q: 2 }] });
  obj('crate', cx - 7, cy + 7, { hp: 8, items: [{ id: 'stone', q: 3 }, { id: 'healroot', q: 2 }] });
  entities.push({ kind: 'npc', type: 'merchant', name: 'Merrin the Trader', x: cx + 2, y: cy - 2 });
  occupied.add(idx(cx + 2, cy - 2));
}
