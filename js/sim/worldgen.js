// Level generation: noise terrain themed per level, a road from the start camp to the exit gate,
// and designed encounter sites placed along the road (deterministic per level seed).
import { mulberry32, fbm } from '../rng.js';
import { T, TILES } from '../data/tiles.js';
import { OBJECTS } from '../data/objects.js';
import { LEVELS } from '../data/levels.js';
import { makeEnemy } from './entities.js';
import { hx, hz, hexRange, neighbors } from './hex.js';

/** World-space distance between two tile centres (hex layout). */
const wd = (ax, ay, bx, by) => Math.hypot(hx(ax, ay) - hx(bx, by), hz(ax, ay) - hz(bx, by));
const LAND_LEVELS = 6; // elevation levels between the shore and the foothills

export function generateLevel(levelIdx) {
  const def = LEVELS[levelIdx];
  const { W, H, seed } = def;
  const rng = mulberry32(seed);
  const R = () => rng();
  const RI = (a, b) => a + Math.floor(R() * (b - a + 1));
  const idx = (x, y) => x + y * W;
  const tiles = new Uint8Array(W * H);
  const tf = def.terrain;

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
    tiles[i] = h < th.deep ? T.DEEP : h < th.shallow ? T.SHALLOW : h < th.sand ? T.SAND : h > th.mount ? T.MOUNTAIN : h > th.rocky ? T.ROCKY : ms[i] > th.forest ? T.FOREST : T.GRASS;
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
  const carve = (cx, cy) => { for (const [ox, oy] of [[0, 0], [0, 1]]) { const i = idx(cx + ox, cy + oy); const t = tiles[i]; tiles[i] = t === T.DEEP || t === T.SHALLOW ? T.FLOOR : T.DIRT; road.add(i); } };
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
  if (def.village) buildVillage(tiles, W, sx, sy, obj, entities, occupied, flat);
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
  const info = { encounters: [], checkpoints: [], exit: null, name: def.name };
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
    const flatSite = ['ruin', 'crypt', 'camp'].includes(enc.clear), wetSite = ['bog', 'marsh', 'icepool'].includes(enc.clear);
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
        case 'ruin': t = d > r - 0.8 && R() < 0.35 ? T.WALL : T.FLOOR; break;
        case 'icepool': t = d < 2.4 ? T.SHALLOW : T.FLOOR; break;
        case 'crypt': t = d > r - 0.7 ? T.WALL : T.FLOOR; break;
      }
      tiles[i] = t;
    }
    // keep the road open through walls
    for (const [px, py] of path.slice(Math.max(0, pi - r - 2), pi + r + 3)) for (const [ox, oy] of [[0, 0], [0, 1], [0, -1]]) { const i = idx(px, py + oy); if (tiles[i] === T.WALL) tiles[i] = T.FLOOR; }
    reserve(cx, cy, r + 1);
    const entry = path[Math.max(0, pi - r - 4)];
    info.encounters.push({ id: enc.id, name: enc.name, x: cx, y: cy, entry: [entry[0], entry[1]], boss: !!enc.boss });
    // enemies (base group; per-player extras are added when the fight begins)
    for (const type of enc.enemies) {
      const p = near(cx, cy, 2, false) || near(cx, cy, 4, false);
      if (p) { const e = makeEnemy(type, p[0], p[1], enc.id, { enc: enc.id }); entities.push(e); occupied.add(idx(p[0], p[1])); }
    }
    for (const pr of enc.props || []) {
      const [kind, arg] = pr;
      if (kind === 'barrel') { const p = near(cx, cy, 4); if (p) obj('barrel', p[0], p[1], { liquid: arg, hp: arg === 'powder' ? 4 : 6, uses: 6 }); }
      else if (kind === 'chest' || kind === 'crate') { const p = near(cx, cy, r - 1); if (p) obj(kind, p[0], p[1], { hp: 8, items: arg.map(([id, q]) => ({ id, q })) }); }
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
    } else if (t === T.SAND) {
      if (r < 0.03) obj('rock', xx, yy, { uses: 3, flinty: true });
      else if (r < 0.07) obj('bush', xx, yy, { herb: nearWater(xx, yy) ? 'frostleaf' : 'emberroot' });
    }
  }
  for (const e of entities) if (e.kind === 'enemy') { e.hx = e.x; e.hy = e.y; }
  for (const i of road) smooth.add(i);
  for (const i of reserved) smooth.add(i);
  const elev = buildElevation(W, H, tiles, hs, th, { smooth, flat, sink, bridges: road });
  return { W, H, tiles, elev, entities, spawn, info };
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
    if (t === T.DEEP || t === T.SHALLOW || h < th.sand) { el[i] = 0; continue; }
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

function buildVillage(tiles, W, cx, cy, obj, entities, occupied, flat) {
  const idx = (x, y) => x + y * W;
  for (const [x, y] of hexRange(cx, cy, 13)) {
    const d = wd(x, y, cx, cy);
    if (d <= 10.5 && x > 2 && y > 2) { tiles[idx(x, y)] = d <= 3.5 ? T.DIRT : T.GRASS; flat.push([idx(x, y), idx(cx, cy)]); }
  }
  const house = (x0, y0, w, h, door) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) tiles[idx(x, y)] = x === x0 || y === y0 || x === x0 + w - 1 || y === y0 + h - 1 ? T.WALL : T.FLOOR;
    tiles[idx(door[0], door[1])] = T.FLOOR;
  };
  house(cx - 10, cy - 9, 6, 5, [cx - 7, cy - 5]);
  house(cx + 3, cy - 10, 7, 5, [cx + 6, cy - 6]);
  house(cx - 10, cy + 5, 6, 5, [cx - 7, cy + 5]);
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
  obj('chest', cx + 7, cy - 8, { items: [{ id: 'flask_oil', q: 2 }, { id: 'flint', q: 3 }, { id: 'leather', q: 2 }] });
  obj('crate', cx - 8, cy + 7, { hp: 8, items: [{ id: 'wood', q: 3 }, { id: 'raw_meat', q: 2 }] });
  obj('crate', cx - 7, cy + 7, { hp: 8, items: [{ id: 'stone', q: 3 }, { id: 'healroot', q: 2 }] });
  entities.push({ kind: 'npc', type: 'merchant', name: 'Merrin the Trader', x: cx + 2, y: cy - 2 });
  occupied.add(idx(cx + 2, cy - 2));
}
