// Grid map, spatial index, pathfinding and line of sight. Shared by host and clients.
import { T, TILES } from '../data/tiles.js';
import { OBJECTS } from '../data/objects.js';
import { neighbors, nbOffsets, hexDist, hexLine, STEPS } from './hex.js';

// Elevation: every cell has an integer height level. Neighbours more than CLIMB levels apart are a
// cliff: you can't step across unless a climbing aid (a scaffold or rock ledges) stands on one of
// the two cells, which lets you scale up to CLIMB_AID levels. Line of sight is traced in 3D over the
// terrain and obstacles.
export const ELEV = 0.45; // world units per level (renderer)
export const CLIMB = 1;
export const CLIMB_AID = 6;
export const CLIMB_STEPS = 2; // a climb costs this many extra steps of movement (and time)
export const CLIMBERS = new Set(['scaffold', 'ledge']);
export const EYE = 2; // eye height of a viewer, in levels
export const BODY = 1.5; // height aimed at on a target, in levels
const TILE_SIGHT_H = { [T.MOUNTAIN]: 3, [T.WALL]: 5 }; // obstacle height above the tile's ground
const OBJ_SIGHT_H = { tree: 7, burning_tree: 7, rock: 2, ore: 2 };

export class WorldMap {
  constructor(W, H, tiles, elev) {
    this.W = W; this.H = H; this.tiles = tiles;
    this.elev = elev || new Uint8Array(W * H);
  }
  idx(x, y) { return x + y * this.W; }
  inb(x, y) { return x >= 0 && y >= 0 && x < this.W && y < this.H; }
  tile(x, y) { return this.inb(x, y) ? this.tiles[x + y * this.W] : T.MOUNTAIN; }
  el(x, y) { return this.inb(x, y) ? this.elev[x + y * this.W] : 0; }
  tilePass(x, y) { return this.inb(x, y) && TILES[this.tiles[x + y * this.W]].pass; }
  tileSight(x, y) { return !this.inb(x, y) || !!TILES[this.tiles[x + y * this.W]].sight; }
  /** Height (in levels) of whatever stands on a tile for sight purposes. */
  sightTop(x, y) {
    if (!this.inb(x, y)) return 99;
    const i = x + y * this.W;
    return this.elev[i] + (TILE_SIGHT_H[this.tiles[i]] || 0);
  }
  /** Can a creature step from a cell to a neighbouring one? Reads the baked navigation grid. */
  canStep(x0, y0, x1, y1) {
    if (!this.nav || !this.inb(x0, y0)) return false;
    const o = nbOffsets(y0);
    for (let d = 0; d < 6; d++) if (x0 + o[d][0] === x1 && y0 + o[d][1] === y1) return !!(this.nav.moves[this.idx(x0, y0)] & (1 << d));
    return false;
  }
  /** Terrain or elevation changed outside the normal object flow (editors, tests): bake again. */
  invalidateNav() { this.nav = null; }
  /** Tiles and elevation packed into one string (tile + 10 × level per char). */
  encode() {
    let s = '';
    for (let i = 0; i < this.tiles.length; i += 4096) s += String.fromCharCode(...Array.from(this.tiles.subarray(i, i + 4096), (t, j) => 48 + t + 10 * this.elev[i + j]));
    return s;
  }
  static decode(W, H, s) {
    const tiles = new Uint8Array(s.length), elev = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) { const v = s.charCodeAt(i) - 48; tiles[i] = v % 10; elev[i] = (v / 10) | 0; }
    return new WorldMap(W, H, tiles, elev);
  }
}

/**
 * The navigation grid, baked once when a level loads (from terrain, elevation and the static
 * objects that block or help climbing) instead of being worked out while searching paths:
 *   walk[i]   1 if a creature can stand on cell i
 *   moves[i]  bit d set if it can step from i to neighbour d (E, NE, NW, W, SW, SE)
 *   climbs[i] bit d set if that step is a climb (scaffold / ledges: costs extra movement)
 * When an object that blocks or helps climbing appears, disappears or changes (a tree is
 * felled, a scaffold burns), only the cells around it are baked again (see sync).
 */
export class NavGrid {
  constructor(map) {
    const N = map.W * map.H;
    this.map = map;
    this.walk = new Uint8Array(N); this.moves = new Uint8Array(N); this.climbs = new Uint8Array(N);
    this.obj = new Uint8Array(N); // object flags baked in: 1 blocks, 2 climbing aid
    this.objCells = new Set();
    this.bakes = 0;
  }
  static flagsOf(e) {
    if (e.kind === 'object') return (OBJECTS[e.type]?.block ? 1 : 0) | (CLIMBERS.has(e.type) ? 2 : 0);
    return e.kind === 'npc' ? 1 : 0;
  }
  /** Full bake from the map and the static objects. */
  bake(entities) {
    const { map } = this, N = map.W * map.H;
    this.obj.fill(0); this.objCells.clear();
    for (const e of entities) { const f = NavGrid.flagsOf(e); if (f && map.inb(e.x, e.y)) { const k = map.idx(e.x, e.y); this.obj[k] |= f; this.objCells.add(k); } }
    for (let i = 0; i < N; i++) this.bakeWalk(i);
    for (let i = 0; i < N; i++) this.bakeMoves(i);
    this.bakes++;
  }
  bakeWalk(i) { this.walk[i] = TILES[this.map.tiles[i]].pass && !(this.obj[i] & 1) ? 1 : 0; }
  bakeMoves(i) {
    const { map } = this, W = map.W, x = i % W, y = (i / W) | 0, o = nbOffsets(y), el = map.elev;
    let m = 0, c = 0;
    if (this.walk[i]) for (let d = 0; d < 6; d++) {
      const nx = x + o[d][0], ny = y + o[d][1];
      if (nx < 0 || ny < 0 || nx >= W || ny >= map.H) continue;
      const j = nx + ny * W;
      if (!this.walk[j]) continue;
      const de = Math.abs(el[j] - el[i]);
      if (de <= CLIMB) m |= 1 << d;
      else if (de <= CLIMB_AID && ((this.obj[i] | this.obj[j]) & 2)) { m |= 1 << d; c |= 1 << d; }
    }
    this.moves[i] = m; this.climbs[i] = c;
  }
  /** Re-bake one cell and the moves of its neighbours. */
  rebake(k) {
    const { map } = this;
    this.bakeWalk(k);
    this.bakeMoves(k);
    for (const [nx, ny] of neighbors(k % map.W, (k / map.W) | 0)) if (map.inb(nx, ny)) this.bakeMoves(map.idx(nx, ny));
  }
  /** Bring the baked object flags in line with the current objects; re-bake only what changed. */
  sync(entities) {
    const { map } = this, now = new Map();
    for (const e of entities) { const f = NavGrid.flagsOf(e); if (f && map.inb(e.x, e.y)) { const k = map.idx(e.x, e.y); now.set(k, (now.get(k) || 0) | f); } }
    for (const k of this.objCells) if (!now.has(k)) { this.obj[k] = 0; this.objCells.delete(k); this.rebake(k); }
    for (const [k, f] of now) if (this.obj[k] !== f) { this.obj[k] = f; this.objCells.add(k); this.rebake(k); }
  }
}

export const isCreature = (e) => e.kind === 'player' || e.kind === 'enemy' || e.kind === 'npc';
export const isAlive = (e) => isCreature(e) && !e.dead && !e.downed;

/** Builds lookups: entities per tile, tiles blocked by objects, tiles blocking sight, tiles held by living creatures. */
export function buildIndex(state, map) {
  const at = new Map(), blockers = new Set(), sight = new Map(), creatures = new Map(), climb = new Set();
  const ents = Object.values(state.entities);
  if (!map.nav) { map.nav = new NavGrid(map); map.nav.bake(ents); } // level load: bake the walkable grid
  else map.nav.sync(ents);
  for (const e of ents) {
    const k = map.idx(e.x, e.y);
    let a = at.get(k);
    if (!a) at.set(k, (a = []));
    a.push(e);
    if (e.kind === 'object') {
      const d = OBJECTS[e.type];
      if (d?.block) blockers.add(k);
      if (d?.sight) sight.set(k, Math.max(sight.get(k) || 0, OBJ_SIGHT_H[e.type] ?? 4));
      if (CLIMBERS.has(e.type)) climb.add(k);
    } else if (e.kind === 'npc') blockers.add(k);
    else if (isCreature(e) && !e.dead && !e.downed) creatures.set(k, e);
  }
  return { at, blockers, sight, creatures, climb };
}

/** Cells a creature's body takes up: its own and the ring around it (bodies are ~1 m wide). */
export function footprint(map, x, y, out = new Set()) {
  out.add(map.idx(x, y));
  for (const [nx, ny] of neighbors(x, y)) if (map.inb(nx, ny)) out.add(map.idx(nx, ny));
  return out;
}
/** Is (x, y) inside the body of a living creature other than `except`? */
export function crowded(map, index, x, y, except) {
  for (const [nx, ny] of [[x, y], ...neighbors(x, y)]) {
    const c = index.creatures.get(map.idx(nx, ny));
    if (c && c !== except) return true;
  }
  return false;
}

/** Can a creature stand on (x, y)? Reads the baked navigation grid. */
export function walkable(map, index, x, y) {
  return map.inb(x, y) && !!map.nav?.walk[map.idx(x, y)];
}

/**
 * 3D line of sight from the eyes of a viewer at tile 0 to the body of a target at tile 1. Terrain
 * (hills, cliffs), walls, mountains and obstacles block it when they rise above the sight line, so
 * high ground sees over boulders and low ridges.
 */
export function los(map, index, x0, y0, x1, y1) {
  const n = hexDist(x0, y0, x1, y1);
  if (n <= 1) return true;
  const a = map.el(x0, y0) + EYE, b = map.el(x1, y1) + BODY;
  const line = hexLine(x0, y0, x1, y1);
  for (let i = 1; i < n; i++) {
    const [x, y] = line[i];
    const h = a + ((b - a) * i) / n;
    let top = map.sightTop(x, y);
    const o = index.sight.get(map.idx(x, y));
    if (o) top = Math.max(top, map.el(x, y) + o);
    if (top >= h) return false;
  }
  return true;
}

// Binary heap keyed by f
class Heap {
  constructor() { this.a = []; }
  push(n) { const a = this.a; a.push(n); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p].f <= a[i].f) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last; let i = 0;
      for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l].f < a[m].f) m = l; if (r < a.length && a[r].f < a[m].f) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; }
    }
    return top;
  }
  get size() { return this.a.length; }
}

/**
 * A* on the cell grid. Cliffs can only be crossed at climbing aids; going uphill is slightly dearer so
 * paths prefer level ground. Returns the list of [x,y] steps (excluding start) or null. A climb
 * appears in the path as the same cell repeated CLIMB_STEPS extra times: it costs that much more
 * movement, and the climber pauses there.
 * opts.range: stop within this many metres of the target (the target cell may be blocked)
 * opts.blockCreatures: Set/Map of cell keys taken up by creatures
 * opts.cost(x,y): extra cost for a tile (AI hazard avoidance)
 * opts.needLos: goal tile must have LOS to target
 */
export function findPath(map, index, sx, sy, tx, ty, opts = {}) {
  const range = Math.floor((opts.range || 0) * STEPS + 1e-9); // metres → steps
  const maxNodes = (opts.maxNodes || 6000) * 4; // finer grid: more nodes for the same distance
  const W = map.W, nav = map.nav;
  if (!nav) return null;
  const goal = (x, y) => hexDist(x, y, tx, ty) <= range && (!opts.needLos || los(map, index, x, y, tx, ty));
  if (goal(sx, sy)) return [];
  const blockC = opts.blockCreatures;
  const h = (x, y) => Math.max(0, hexDist(x, y, tx, ty) - range);
  const el = map.elev, moves = nav.moves, climbs = nav.climbs;
  const start = sx + sy * W;
  const g = new Map([[start, 0]]), came = new Map();
  const open = new Heap();
  open.push({ k: start, x: sx, y: sy, f: h(sx, sy) });
  let n = 0;
  while (open.size && n++ < maxNodes) {
    const cur = open.pop();
    if (goal(cur.x, cur.y)) {
      const path = [];
      let k = cur.k;
      while (k !== start) {
        const p = came.get(k), c = [k % W, (k / W) | 0];
        path.push(c);
        if (Math.abs(el[k] - el[p]) > CLIMB) for (let i = 0; i < CLIMB_STEPS; i++) path.push(c);
        k = p;
      }
      return path.reverse();
    }
    const gc = g.get(cur.k), m = moves[cur.k], cm = climbs[cur.k], o = nbOffsets(cur.y), ce = el[cur.k];
    if (!m) continue;
    for (let d = 0; d < 6; d++) {
      if (!(m & (1 << d))) continue;
      const nx = cur.x + o[d][0], ny = cur.y + o[d][1], nk = nx + ny * W;
      if (blockC && blockC.has(nk)) continue;
      const extra = cm & (1 << d) ? CLIMB_STEPS + 0.5 : el[nk] > ce ? 0.25 : 0;
      const ng = gc + 1 + extra + (opts.cost ? opts.cost(nx, ny) : 0);
      if (ng < (g.get(nk) ?? Infinity)) {
        g.set(nk, ng); came.set(nk, cur.k);
        open.push({ k: nk, x: nx, y: ny, f: ng + h(nx, ny) });
      }
    }
  }
  return null;
}
