// @ts-check
// Grid map, spatial index, pathfinding and line of sight. Shared by host and clients.
import { KIND } from '../data/enums.js';
import { SURFACE } from './enums.js';
import { T, TILES } from '../data/tiles.js';
import { OBJECT, OBJECTS } from '../data/objects.js';
import { neighbors, nbOffsets, hexRange, hexDist, hx, hz, worldToHex, CELL, ROW, STEPS } from './hex.js';
import { blocks } from '../data/blocking.js';
import { stairBlocks } from './stairs.js';
import { houseBlocks } from './houses.js';

/** @import { AnyEntity, GameState, Surface, Wall } from './types.js' */
/** @import { Cell } from './hex.js' */
/** A spatial index of what stands where, see buildIndex(). @typedef {{ at: Map<number, AnyEntity[]>, blockers: Set<number>, sight: Map<number, number>, creatures: Map<number, AnyEntity>, climb: Set<number> }} Index */
/** [x, y], or [x, y, wx, wz] for an exact spot inside the cell. @typedef {number[]} Waypoint */
/** @typedef {Waypoint[] & { start: Cell, steps: number }} Path */
/** What blocks more than the terrain: the keys of cells. @typedef {{ has: (k: number) => boolean }} Taken */

// Elevation: every cell has an integer height level. Neighbours more than CLIMB levels apart are a
// cliff: you can't step across unless a climbing aid (a scaffold or rock ledges) stands on one of
// the two cells, which lets you scale up to CLIMB_AID levels. Line of sight is traced in 3D over the
// terrain and obstacles.
export const ELEV = 0.45; // world units per level (renderer)
export const CLIMB = 1;
export const CLIMB_AID = 6;
export const CLIMB_STEPS = 2; // a climb costs this many extra steps of movement (and time)
/** @type {Set<string>} */
export const CLIMBERS = new Set([OBJECT.SCAFFOLD, OBJECT.LEDGE]);
export const EYE = 2; // eye height of a viewer, in levels
export const BODY = 1.5; // height aimed at on a target, in levels
/** @type {Record<number, number>} */
const TILE_SIGHT_H = { [T.MOUNTAIN]: 3, [T.WALL]: 5 }; // obstacle height above the tile's ground
/** @type {Record<string, number>} */
const OBJ_SIGHT_H = { tree: 7, burning_tree: 7, rock: 2, ore: 2, stone_wall: 3 };

export class WorldMap {
  /** @param {number} W @param {number} H @param {Uint8Array} tiles @param {Uint8Array} [elev] */
  constructor(W, H, tiles, elev) {
    /** @type {NavGrid | null | undefined} */
    this.nav = undefined;
    /** 1 for the copy that is the upper floor */
    this.level = 0;
    /** cells that stairs and furniture block */
    /** @type {number[] | undefined} */
    this.extra = undefined;
    /** how many breaches of the walls are already made in the tiles */
    this.breached = 0;
    /** @type {Wall[] | null | undefined} */
    this.walls = undefined;
    /** @type {Map<number, Wall[]> | null | undefined} */
    this.wallGrid = undefined;
    /** cells close to a wall */
    /** @type {Uint8Array | null | undefined} */
    this.tight = undefined;
    this.W = W; this.H = H; this.tiles = tiles;
    this.elev = elev || new Uint8Array(W * H);
    this.changes = 0; // how often the ground that can be walked on has changed, see NavGrid
  }
  /** @param {number} x @param {number} y */
  idx(x, y) { return x + y * this.W; }
  /** @param {number} x @param {number} y */
  inb(x, y) { return x >= 0 && y >= 0 && x < this.W && y < this.H; }
  /** @param {number} x @param {number} y */
  tile(x, y) { return this.inb(x, y) ? this.tiles[x + y * this.W] : T.MOUNTAIN; }
  /** @param {number} x @param {number} y */
  el(x, y) { return this.inb(x, y) ? this.elev[x + y * this.W] : 0; }
  /** @param {number} x @param {number} y */
  tilePass(x, y) { return this.inb(x, y) && !TILES[this.tiles[x + y * this.W]].block; }
  /** @param {number} x @param {number} y */
  tileSight(x, y) { return !this.inb(x, y) || !!TILES[this.tiles[x + y * this.W]].sight; }
  /** Height (in levels) of whatever stands on a tile for sight purposes. */
  /** @param {number} x @param {number} y */
  sightTop(x, y) {
    if (!this.inb(x, y)) return 99;
    const i = x + y * this.W;
    return this.elev[i] + (TILE_SIGHT_H[this.tiles[i]] || 0);
  }
  /** Can a creature step from a cell to a neighbouring one? Reads the baked navigation grid. */
  /** @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 */
  canStep(x0, y0, x1, y1) {
    if (!this.nav || !this.inb(x0, y0)) return false;
    const o = nbOffsets(y0);
    for (let d = 0; d < 6; d++) if (x0 + o[d][0] === x1 && y0 + o[d][1] === y1) return !!(this.nav.moves[this.idx(x0, y0)] & (1 << d));
    return false;
  }
  /** Terrain or elevation changed outside the normal object flow (editors, tests): bake again. */
  invalidateNav() { this.nav = null; }
  /** Tiles and elevation packed into a versioned string (tile + 16 × level per char). */
  encode() {
    let s = '\0';
    for (let i = 0; i < this.tiles.length; i += 4096) s += String.fromCharCode(...Array.from(this.tiles.subarray(i, i + 4096), (t, j) => 48 + t + 16 * this.elev[i + j]));
    return s;
  }
  /** @param {number} W @param {number} H @param {string} s */
  static decode(W, H, s) {
    const size = W * H, current = s.length === size + 1 && s[0] === '\0';
    if (!current && s.length !== size) throw new Error('Invalid encoded map length');
    const tiles = new Uint8Array(size), elev = new Uint8Array(size), radix = current ? 16 : 10, offset = current ? 1 : 0;
    for (let i = 0; i < size; i++) { const v = s.charCodeAt(i + offset) - 48; tiles[i] = v % radix; elev[i] = (v / radix) | 0; }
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
  /** @param {WorldMap} map */
  constructor(map) {
    const N = map.W * map.H;
    this.map = map;
    this.walk = new Uint8Array(N); this.moves = new Uint8Array(N); this.climbs = new Uint8Array(N);
    this.obj = new Uint8Array(N); // object flags baked in: 1 blocks, 2 climbing aid
    /** @type {Set<number>} */
    this.objCells = new Set();
    this.bakes = 0;
    /** @type {Set<number> | undefined} */
    this.bridge = undefined;
  }
  /** @param {AnyEntity} e */
  static flagsOf(e) {
    return (blocks(e) ? 1 : 0) | (e.kind === KIND.OBJECT && CLIMBERS.has(e.type) ? 2 : 0);
  }
  /** Full bake from the map and the static objects. */
  /** @param {AnyEntity[]} entities */
  bake(entities) {
    const { map } = this, N = map.W * map.H;
    this.obj.fill(0); this.objCells.clear();
    for (const e of entities) { const f = NavGrid.flagsOf(e); if (f && map.inb(e.x, e.y)) { const k = map.idx(e.x, e.y); this.obj[k] |= f; this.objCells.add(k); } }
    for (const k of map.extra || []) { this.obj[k] |= 1; this.objCells.add(k); }
    for (let i = 0; i < N; i++) this.bakeWalk(i);
    for (let i = 0; i < N; i++) this.bakeMoves(i);
    this.bakes++; map.changes++;
  }
  /** @param {number} i */
  bakeWalk(i) { this.walk[i] = (!TILES[this.map.tiles[i]].block || this.bridge?.has(i)) && !(this.obj[i] & 1) ? 1 : 0; }
  /** Deep-water cells with ice on them can be walked across (M2). */
  /** @param {Set<number>} want */
  syncBridge(want) {
    const old = this.bridge || /** @type {Set<number>} */ (new Set());
    this.bridge = want;
    for (const k of old) if (!want.has(k)) this.rebake(k);
    for (const k of want) if (!old.has(k)) this.rebake(k);
  }
  /** @param {number} i */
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
  /** @param {number} k */
  rebake(k) {
    const { map } = this;
    map.changes++;
    this.bakeWalk(k);
    this.bakeMoves(k);
    for (const [nx, ny] of neighbors(k % map.W, (k / map.W) | 0)) if (map.inb(nx, ny)) this.bakeMoves(map.idx(nx, ny));
  }
  /** Bring the baked object flags in line with the current objects; re-bake only what changed. */
  /** @param {AnyEntity[]} entities */
  sync(entities) {
    const { map } = this, now = new Map();
    for (const e of entities) { const f = NavGrid.flagsOf(e); if (f && map.inb(e.x, e.y)) { const k = map.idx(e.x, e.y); now.set(k, (now.get(k) || 0) | f); } }
    for (const k of map.extra || []) now.set(k, (now.get(k) || 0) | 1);
    for (const k of this.objCells) if (!now.has(k)) { this.obj[k] = 0; this.objCells.delete(k); this.rebake(k); }
    for (const [k, f] of now) if (this.obj[k] !== f) { this.obj[k] = f; this.objCells.add(k); this.rebake(k); }
  }
}

// Walls are free geometry (straight segments with a thickness), while the cell grid only blocks the
// cells under them. A body is wider than the gap a walkable cell can leave to a wall, so routes also
// keep their distance from the real wall surfaces.
export const BODY_R = 0.28; // m: how close a creature's centre may come to a wall's surface on a straight leg
const BUCKET = 2; // m
/** @param {number} x @param {number} z */
const bucket = (x, z) => (Math.floor(x / BUCKET) + 8) * 4096 + (Math.floor(z / BUCKET) + 8);
/** Index the level's wall segments [ax, az, bx, bz, height, thickness] and mark the cells that sit close to one. @param {WorldMap} map @param {Wall[] | null} walls */
function bakeWalls(map, walls) {
  map.walls = walls;
  map.wallGrid = null; map.tight = null;
  if (!walls?.length) return;
  const grid = /** @type {Map<number, Wall[]>} */ (new Map());
  for (const w of walls) {
    const pad = w[5] / 2 + BODY_R + 0.3;
    for (let i = Math.floor((Math.min(w[0], w[2]) - pad) / BUCKET); i <= Math.floor((Math.max(w[0], w[2]) + pad) / BUCKET); i++)
      for (let j = Math.floor((Math.min(w[1], w[3]) - pad) / BUCKET); j <= Math.floor((Math.max(w[1], w[3]) + pad) / BUCKET); j++) {
        const k = (i + 8) * 4096 + (j + 8);
        let a = grid.get(k);
        if (!a) grid.set(k, (a = []));
        a.push(w);
      }
  }
  map.wallGrid = grid;
  const tight = (map.tight = new Uint8Array(map.W * map.H));
  for (let y = 0; y < map.H; y++) for (let x = 0; x < map.W; x++) if (grid.has(bucket(hx(x, y), hz(x, y))) && wallClearance(map, hx(x, y), hz(x, y)) < BODY_R + 0.05) tight[x + y * map.W] = 1;
}
/**
 * Does a wall [ax, az, bx, bz, height, thickness] close a cell with its middle at this point? That takes a band wide enough that no step leads through it.
 * It reaches less far beyond the end of the wall, or a doorway of 1.2 m would close up.
 * @param {Wall} wall @param {number} px @param {number} pz
 */
export function wallCloses([ax, az, bx, bz, , th], px, pz) {
  const t = ((px - ax) * (bx - ax) + (pz - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2), on = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + (bx - ax) * on), pz - (az + (bz - az) * on)) <= th / 2 + (t === on ? 0.2 : 0.15);
}
/** Marks every cell whose middle lies under a wall as wall, which blocks movement and sight. Leaves out the cells in `taken`. @param {{ W: number, H: number, tiles: Uint8Array }} map @param {Wall[]} walls @param {Taken} [taken] */
export function stampWalls({ W, H, tiles }, walls, taken = new Set()) {
  for (const wall of walls) {
    const [ax, az, bx, bz] = wall;
    const [c0x, c0y] = worldToHex(Math.min(ax, bx) - 1, Math.min(az, bz) - 1), [c1x, c1y] = worldToHex(Math.max(ax, bx) + 1, Math.max(az, bz) + 1);
    for (let y = Math.max(0, c0y); y <= Math.min(H - 1, c1y); y++)
      for (let x = Math.max(0, c0x - 1); x <= Math.min(W - 1, c1x + 1); x++) {
        if (wallCloses(wall, hx(x, y), hz(x, y)) && !taken.has(x + y * W) && !TILES[tiles[x + y * W]].block) tiles[x + y * W] = T.WALL;
      }
  }
}
/** Distance from a world point to the nearest wall surface (9 when none is close). @param {WorldMap} map @param {number} wx @param {number} wz */
export function wallClearance(map, wx, wz) {
  const list = map.wallGrid?.get(bucket(wx, wz));
  if (!list) return 9;
  let m = 9;
  for (const [ax, az, bx, bz, , th] of list) {
    const l2 = (bx - ax) ** 2 + (bz - az) ** 2, t = l2 ? Math.max(0, Math.min(1, ((wx - ax) * (bx - ax) + (wz - az) * (bz - az)) / l2)) : 0;
    m = Math.min(m, Math.hypot(wx - (ax + (bx - ax) * t), wz - (az + (bz - az) * t)) - th / 2);
  }
  return m;
}

export const isCreature = (/** @type {AnyEntity} */ e) => e.kind === KIND.PLAYER || e.kind === KIND.ENEMY || e.kind === KIND.NPC;
export const isDamageableCreature = (/** @type {AnyEntity} */ e) => isCreature(e) && (e.kind !== KIND.NPC || !!e.vulnerable);
export const isAlive = (/** @type {AnyEntity} */ e) => isCreature(e) && !e.dead && !e.downed;

/** Ice over deep water and a cooled crust over lava can be walked on for a while (M2, L1). */
export const isBridge = (/** @type {Surface} */ s, /** @type {number} */ tile) => (s.type === SURFACE.ICE && tile === T.DEEP) || (s.type === SURFACE.CRUST && tile === T.LAVA);

/** Builds lookups: entities per tile, tiles blocked by objects, tiles blocking sight, tiles held by living creatures. @param {Pick<GameState, 'entities'> & Partial<Pick<GameState, 'surfaces'>> & { levelInfo?: Partial<import('./types.js').LevelInfo> }} state @param {WorldMap} map @returns {Index} */
export function buildIndex(state, map) {
  const at = /** @type {Index['at']} */ (new Map()), blockers = /** @type {Index['blockers']} */ (new Set()), sight = /** @type {Index['sight']} */ (new Map()), creatures = /** @type {Index['creatures']} */ (new Map()), climb = /** @type {Index['climb']} */ (new Set());
  const br = state.levelInfo?.breaches; // wall cells brought down by blasts (R5): every copy of the world applies them the same way
  if (br?.length && br.length !== (map.breached || 0)) { for (const k of br) if (map.tiles[k] === T.WALL) map.tiles[k] = T.FLOOR; map.breached = br.length; map.nav = null; }
  const ents = Object.values(state.entities);
  if (!map.nav) { map.extra = [...stairBlocks(state.levelInfo, map), ...houseBlocks(state.levelInfo, map)]; map.nav = new NavGrid(map); map.nav.bake(ents); } // level load: bake the walkable grid
  else map.nav.sync(ents);
  const bridge = new Set();
  for (const k in state.surfaces) if (isBridge(state.surfaces[+k], map.tiles[+k])) bridge.add(+k);
  if (bridge.size || map.nav.bridge?.size) map.nav.syncBridge(bridge);
  const ws = state.levelInfo?.walls || null;
  if (ws !== (map.walls || null)) bakeWalls(map, ws);
  for (const e of ents) {
    const k = map.idx(e.x, e.y);
    let a = at.get(k);
    if (!a) at.set(k, (a = []));
    a.push(e);
    if (blocks(e)) blockers.add(k);
    if (e.kind === KIND.OBJECT) {
      const d = OBJECTS[e.type];
      if (d?.sight) sight.set(k, Math.max(sight.get(k) || 0, OBJ_SIGHT_H[e.type] ?? 4));
      if (CLIMBERS.has(e.type)) climb.add(k);
    } else if (e.kind !== KIND.NPC && isCreature(e) && !e.dead && !e.downed) creatures.set(k, e);
  }
  return { at, blockers, sight, creatures, climb };
}

/** Cells a creature's body takes up: only the one it stands on. */
export function footprint(/** @type {WorldMap} */ map, /** @type {number} */ x, /** @type {number} */ y, out = /** @type {Set<number>} */ (new Set())) {
  out.add(map.idx(x, y));
  return out;
}
/** Is (x, y) inside the body of a living creature other than `except`? @param {WorldMap} map @param {Index} index @param {number} x @param {number} y @param {AnyEntity} [except] */
export function crowded(map, index, x, y, except) {
  const c = index.creatures.get(map.idx(x, y));
  return !!c && c !== except;
}

/** Can a creature stand on (x, y)? Reads the baked navigation grid. @param {WorldMap} map @param {Index} index @param {number} x @param {number} y */
export function walkable(map, index, x, y) {
  return map.inb(x, y) && !!map.nav?.walk[map.idx(x, y)];
}

const LOS_STEP = 0.2; // metres between samples along a sight line (a cell is 0.6 m wide)
/**
 * 3D line of sight along the real straight line between two points: from the eyes of a viewer to
 * the body of a target. Terrain (hills, cliffs), walls, mountains and obstacles block it when they
 * rise above the sight line, so high ground sees over boulders and low ridges. The line is walked in
 * world space, not cell by cell, so it is the same in every direction. Cells k0 (viewer) and k1
 * (target) themselves never block.
 * @param {WorldMap} map @param {Index} index @param {number} k0 @param {number} ax @param {number} az @param {number} a @param {number} k1 @param {number} bx @param {number} bz @param {number} b
 */
function sightClear(map, index, k0, ax, az, a, k1, bx, bz, b) {
  const S = Math.hypot(bx - ax, bz - az);
  if (S <= CELL * 1.01) return true;
  const n = Math.ceil(S / LOS_STEP);
  let lastK = -1;
  for (let i = 1; i < n; i++) {
    const t = i / n, [x, y] = worldToHex(ax + (bx - ax) * t, az + (bz - az) * t);
    if (!map.inb(x, y)) return false;
    const k = x + y * map.W;
    if (k === lastK || k === k0 || k === k1) { lastK = k; continue; }
    lastK = k;
    let top = map.sightTop(x, y);
    const o = index.sight.get(k);
    if (o) top = Math.max(top, map.el(x, y) + o);
    if (top >= a + (b - a) * t) return false;
  }
  return true;
}
/** Can the viewer on cell (x0, y0) see the body of whatever stands on cell (x1, y1)? @param {WorldMap} map @param {Index} index @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 */
export function los(map, index, x0, y0, x1, y1) {
  if (x0 === x1 && y0 === y1) return true;
  return sightClear(map, index, x0 + y0 * map.W, hx(x0, y0), hz(x0, y0), map.el(x0, y0) + EYE, x1 + y1 * map.W, hx(x1, y1), hz(x1, y1), map.el(x1, y1) + BODY);
}
/** Same, towards an arbitrary point of the ground (overlays shade what the viewer can't see). @param {WorldMap} map @param {Index} index @param {number} x0 @param {number} y0 @param {number} wx @param {number} wz */
export function losPoint(map, index, x0, y0, wx, wz) {
  const [x1, y1] = worldToHex(wx, wz);
  if (!map.inb(x1, y1)) return false;
  return sightClear(map, index, x0 + y0 * map.W, hx(x0, y0), hz(x0, y0), map.el(x0, y0) + EYE, x1 + y1 * map.W, wx, wz, map.el(x1, y1) + BODY);
}

// Binary heap keyed by f
/** @typedef {{ k: number, x: number, y: number, f: number }} Open */
class Heap {
  constructor() {
    /** @type {Open[]} */
    this.a = [];
  }
  /** @param {Open} n */
  push(n) { const a = this.a; a.push(n); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p].f <= a[i].f) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() {
    const a = this.a, top = a[0], last = /** @type {Open} */ (a.pop());
    if (a.length) {
      a[0] = last; let i = 0;
      for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l].f < a[m].f) m = l; if (r < a.length && a[r].f < a[m].f) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; }
    }
    return top;
  }
  get size() { return this.a.length; }
}

// ---------------------------------------------------------------- paths
//
// A path is a list of waypoints, each a cell [x, y] (a truncated path may end on an exact point
// [x, y, wx, wz] inside its cell). Consecutive waypoints are joined by straight segments in any
// direction: the search runs on the cell grid, then the route is pulled taut (see `smooth`), so
// creatures walk straight lines and round corners instead of zig-zagging along hex edges.
// A climb is a short step up or down a cliff followed by the same waypoint repeated CLIMB_STEPS
// times: the creature pauses there (that is what the climb costs).
// Paths carry `start` (the cell they begin on) and `steps`, their real length in steps of one cell.

const BODY_MARGIN = 0.34; // clearance (m) a straight leg keeps from blocked cells: a hex cell is 0.6 m but a crate is drawn 0.7 m wide, and a body has width
const LEG_STEP = 0.15; // sampling interval (m) when testing a straight leg
export const pathMetres = (/** @type {Path | null} */ path) => (path ? path.steps * CELL : 0);

/** Can a creature walk the straight line between two cell centres? Every cell it crosses must be
 * a legal step (no cliffs, no climbs), free of `block`, with room to either side.
 * @param {WorldMap} map @param {NavGrid} nav @param {number} sx @param {number} sy @param {number} tx @param {number} ty @param {Taken | null} [block] */
function legClear(map, nav, sx, sy, tx, ty, block) {
  const ax = hx(sx, sy), az = hz(sx, sy), bx = hx(tx, ty), bz = hz(tx, ty);
  const S = Math.hypot(bx - ax, bz - az);
  if (S < 1e-6) return true;
  const ux = (bx - ax) / S, uz = (bz - az) / S, n = Math.ceil(S / LEG_STEP), W = map.W;
  let px = sx, py = sy;
  for (let i = 1; i <= n; i++) {
    const t = Math.min(S, i * LEG_STEP), wx = ax + ux * t, wz = az + uz * t;
    const [x, y] = worldToHex(wx, wz);
    if (x !== px || y !== py) {
      if (!map.inb(x, y) || hexDist(px, py, x, y) !== 1) return false;
      const o = nbOffsets(py);
      let d = 0;
      while (d < 6 && !(px + o[d][0] === x && py + o[d][1] === y)) d++;
      const pk = px + py * W;
      if (!(nav.moves[pk] & (1 << d)) || (nav.climbs[pk] & (1 << d)) || (block && block.has(x + y * W))) return false;
      px = x; py = y;
    }
    // room to either side of the line, and a body's width from real walls, except right at its ends where the creature is already standing
    if (t > 0.29 && t < S - 0.29 && wallClearance(map, wx, wz) < BODY_R) return false;
    if (t > 0.3 && t < S - 0.3) for (const side of [-BODY_MARGIN, BODY_MARGIN]) {
      const [lx, ly] = worldToHex(wx - uz * side, wz + ux * side);
      if (!map.inb(lx, ly) || !nav.walk[lx + ly * W]) return false;
    }
  }
  return true;
}

/** Pull a cell-by-cell route taut: keep only the corners that are really needed. @param {WorldMap} map @param {NavGrid} nav @param {Waypoint} start @param {Waypoint[]} cells @param {boolean[]} climbed @param {Taken | null} [block] */
function smooth(map, nav, start, cells, climbed, block) {
  const pts = [start, ...cells], n = pts.length, out = /** @type {Waypoint[]} */ ([]);
  let i = 0;
  while (i < n - 1) {
    let lo = i + 1;
    if (!climbed[lo]) {
      // furthest cell on this stretch that can be walked to in a straight line (binary search; every
      // accepted leg has been checked in full, so a non-monotonic miss only costs a corner)
      let hi = n - 1;
      for (let k = i + 2; k < n; k++) if (climbed[k]) { hi = k - 1; break; }
      if (hi > lo) {
        if (legClear(map, nav, pts[i][0], pts[i][1], pts[hi][0], pts[hi][1], block)) lo = hi;
        else {
          let h = hi;
          while (h - lo > 1) {
            const m = (lo + h) >> 1;
            if (legClear(map, nav, pts[i][0], pts[i][1], pts[m][0], pts[m][1], block)) lo = m; else h = m;
          }
        }
      }
    }
    out.push(pts[lo]);
    if (climbed[lo]) for (let c = 0; c < CLIMB_STEPS; c++) out.push(pts[lo]);
    i = lo;
  }
  return out;
}

/** Wrap waypoints with the cell they start from and their real length in steps. @param {Cell} start @param {Waypoint[]} way @returns {Path} */
export function makePath(start, way) {
  let steps = 0, px = hx(start[0], start[1]), pz = hz(start[0], start[1]);
  for (const w of way) {
    const wx = w[2] ?? hx(w[0], w[1]), wz = w[3] ?? hz(w[0], w[1]);
    const d = Math.hypot(wx - px, wz - pz);
    steps += d < 1e-6 ? 1 : d * STEPS; // standing still on a waypoint is a pause on a climb: one step each
    px = wx; pz = wz;
  }
  const path = /** @type {Path} */ (way);
  path.start = start; path.steps = steps;
  return path;
}
/**
 * The first `maxSteps` steps (cells) of a path: the last leg is cut where the budget runs out,
 * so a creature stops exactly as far as it can afford, not on the cell centre before. A climb is
 * never cut: it is done with its pause or not at all.
 * @param {Path} path @param {number} maxSteps @returns {Path}
 */
export function truncatePath(path, maxSteps) {
  if (path.steps <= maxSteps + 1e-9) return path;
  const out = /** @type {Waypoint[]} */ ([]);
  let px = hx(path.start[0], path.start[1]), pz = hz(path.start[0], path.start[1]), left = maxSteps;
  for (let i = 0; i < path.length; i++) {
    const w = path[i];
    const wx = w[2] ?? hx(w[0], w[1]), wz = w[3] ?? hz(w[0], w[1]);
    const d = Math.hypot(wx - px, wz - pz), len = d < 1e-6 ? 1 : d * STEPS;
    if (len <= left + 1e-9) { out.push(w); left -= len; px = wx; pz = wz; continue; }
    if (out.length && out[out.length - 1] === w) { const c = w; while (out.length && out[out.length - 1] === c) out.pop(); } // unpaid climb: not made
    else if (d >= 1e-6 && path[i + 1] !== w && left > 0.2) { // cut a straight leg part-way
      const f = left / len, cx = px + (wx - px) * f, cz = pz + (wz - pz) * f, [x, y] = worldToHex(cx, cz);
      out.push([x, y, +cx.toFixed(3), +cz.toFixed(3)]);
    }
    break;
  }
  return makePath(path.start, out);
}

/**
 * A* on the cell grid, then pulled taut into straight legs. Cliffs can only be crossed at climbing
 * aids; going uphill is slightly dearer so routes prefer level ground. Returns the waypoints (see
 * above, excluding the start) or null.
 * opts.range: stop within this many metres of the target (the target cell may be blocked)
 * opts.blockCreatures: Set/Map of cell keys taken up by creatures
 * opts.cost(x,y): extra cost for a tile (AI hazard avoidance)
 * opts.needLos: goal tile must have LOS to target
 * opts.raw: skip the straightening and return the cell-by-cell route
 * @param {WorldMap} map @param {Index | null | undefined} index @param {number} sx @param {number} sy @param {number} tx @param {number} ty
 * @param {{ range?: number, maxNodes?: number, blockCreatures?: Taken | null, cost?: (x: number, y: number) => number, needLos?: boolean, raw?: boolean }} [opts]
 * @returns {Path | null}
 */
export function findPath(map, index, sx, sy, tx, ty, opts = {}) {
  const range = opts.range || 0; // metres
  const maxNodes = (opts.maxNodes || 6000) * 4; // finer grid: more nodes for the same distance
  const W = map.W, nav = map.nav;
  if (!nav) return null;
  const gx = hx(tx, ty), gz = hz(tx, ty);
  const dTo = (/** @type {number} */ x, /** @type {number} */ y) => Math.hypot(hx(x, y) - gx, hz(x, y) - gz);
  const goal = (/** @type {number} */ x, /** @type {number} */ y) => dTo(x, y) <= range + 1e-9 && (!opts.needLos || los(map, /** @type {Index} */ (index), x, y, tx, ty));
  if (goal(sx, sy)) return makePath([sx, sy], []);
  const blockC = opts.blockCreatures;
  const h = (/** @type {number} */ x, /** @type {number} */ y) => Math.max(0, (dTo(x, y) - range) * STEPS);
  const el = map.elev, moves = nav.moves, climbs = nav.climbs, tight = map.tight;
  // A cell right beside a solid object (a crate is drawn wider than its cell) is a poor place to walk when there is room to spare.
  const solid = index?.blockers, near = /** @type {Map<number, boolean>} */ (new Map());
  const nearSolid = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ k) => {
    if (!solid?.size) return false;
    let v = near.get(k);
    if (v === undefined) { v = false; for (const [ox, oy] of nbOffsets(y)) if (solid.has(x + ox + (y + oy) * W)) { v = true; break; } near.set(k, v); }
    return v;
  };
  const start = sx + sy * W;
  const g = new Map([[start, 0]]), came = /** @type {Map<number, number>} */ (new Map());
  const open = new Heap();
  open.push({ k: start, x: sx, y: sy, f: h(sx, sy) });
  let n = 0;
  while (open.size && n++ < maxNodes) {
    const cur = /** @type {Open} */ (open.pop());
    if (goal(cur.x, cur.y)) {
      const cells = /** @type {Cell[]} */ ([]), up = /** @type {boolean[]} */ ([]);
      let k = cur.k;
      while (k !== start) {
        const p = /** @type {number} */ (came.get(k));
        cells.push([k % W, (k / W) | 0]);
        up.push(Math.abs(el[k] - el[p]) > CLIMB);
        k = p;
      }
      cells.reverse(); up.reverse();
      const climbed = [false, ...up]; // climbed[i]: the step into route cell i (0 = start) is a climb
      const way = opts.raw ? rawWay(cells, climbed) : smooth(map, nav, [sx, sy], cells, climbed, blockC);
      return makePath([sx, sy], way);
    }
    const gc = /** @type {number} */ (g.get(cur.k)), m = moves[cur.k], cm = climbs[cur.k], o = nbOffsets(cur.y), ce = el[cur.k];
    if (!m) continue;
    for (let d = 0; d < 6; d++) {
      if (!(m & (1 << d))) continue;
      const nx = cur.x + o[d][0], ny = cur.y + o[d][1], nk = nx + ny * W;
      if (blockC && blockC.has(nk)) continue;
      const extra = (cm & (1 << d) ? CLIMB_STEPS + 0.5 : el[nk] > ce ? 0.25 : 0) + (tight && tight[nk] ? 0.6 : 0) + (nearSolid(nx, ny, nk) ? 0.5 : 0); // keep clear of walls and solid objects where there is room
      const ng = gc + 1 + extra + (opts.cost ? opts.cost(nx, ny) : 0);
      if (ng < (g.get(nk) ?? Infinity)) {
        g.set(nk, ng); came.set(nk, cur.k);
        open.push({ k: nk, x: nx, y: ny, f: ng + h(nx, ny) });
      }
    }
  }
  return null;
}
function rawWay(/** @type {Waypoint[]} */ cells, /** @type {boolean[]} */ climbed) {
  const out = /** @type {Waypoint[]} */ ([]);
  cells.forEach((c, i) => { out.push(c); if (climbed[i + 1]) for (let j = 0; j < CLIMB_STEPS; j++) out.push(c); });
  return out;
}

// ---------------------------------------------------------------- reachable area
/**
 * Everything a creature can walk to within `budget` steps (cells) of movement: for every cell the
 * length of the shortest any-angle route there, or Infinity. It is a Dijkstra search in which a cell may
 * also be reached by a straight leg from its parent's parent (the same legs `findPath` straightens
 * routes into: no walls, cliffs, climbs or blocked cells, a body's width of room), so the area bends
 * round obstacles exactly as real routes do. Climbs cost their pause.
 * block: Set of cell keys taken up by other creatures.
 * @param {WorldMap} map @param {Index | null | undefined} index @param {number} sx @param {number} sy @param {number} budget @param {Taken | null} [block]
 */
export function reachField(map, index, sx, sy, budget, block) {
  const search = reachSearch(map, sx, sy, budget, block);
  for (;;) { const { done, value } = search.next(); if (done) return value; }
}
/** The same as a generator, for those who spread it over several frames. @param {WorldMap} map @param {number} sx @param {number} sy @param {number} budget @param {Taken | null} [block] @returns {Generator<undefined, Float64Array, unknown>} */
export function* reachSearch(map, sx, sy, budget, block) {
  const nav = map.nav, W = map.W, N = W * map.H;
  const g = new Float64Array(N).fill(Infinity), par = new Int32Array(N).fill(-1), done = new Uint8Array(N);
  const start = sx + sy * W;
  if (!nav || !map.inb(sx, sy)) return g;
  g[start] = 0; par[start] = start;
  const open = new Heap();
  open.push({ k: start, x: sx, y: sy, f: 0 });
  for (let count = 1; open.size; count++) {
    const cur = /** @type {Open} */ (open.pop());
    if (done[cur.k]) continue;
    if (count % 8 === 0) yield;
    done[cur.k] = 1;
    const m = nav.moves[cur.k], cm = nav.climbs[cur.k], o = nbOffsets(cur.y), pk = par[cur.k], px = pk % W, py = (pk / W) | 0;
    if (!m) continue;
    for (let d = 0; d < 6; d++) {
      if (!(m & (1 << d))) continue;
      const nx = cur.x + o[d][0], ny = cur.y + o[d][1], nk = nx + ny * W;
      if (done[nk] || (block && block.has(nk))) continue;
      let cand = g[cur.k] + 1, via = cur.k;
      if (cm & (1 << d)) cand += CLIMB_STEPS;
      else if (pk !== cur.k) { // a straight leg from the parent's parent, when it is shorter and clear
        const c2 = g[pk] + Math.hypot(hx(nx, ny) - hx(px, py), hz(nx, ny) - hz(px, py)) * STEPS;
        if (c2 < cand - 1e-6 && c2 <= budget && legClear(map, nav, px, py, nx, ny, block)) { cand = c2; via = pk; }
      }
      if (cand > budget + 1e-6 || cand >= g[nk]) continue;
      g[nk] = cand; par[nk] = via;
      open.push({ k: nk, x: nx, y: ny, f: cand });
    }
  }
  return g;
}
const WALL_CELL = 0.35; // m: an unwalkable cell this close to a wall surface is the wall's own footprint
const WALL_EDGE = 0.2; // m: how far the edge keeps from a wall: as far as the wall closes cells, see wallCloses
const EVEN = 0.5; // m: how far the edge of blocked ground is evened out, so that it runs along the obstacle and not round its cells
/** Distance (m) from a point to the stretch between two others. */
const HOLD = 0.2; // m: evened out or not, the edge keeps this far from the middle of every cell, on the side that the cell is on, and from the line between two that touch

const toStretch = (/** @type {number} */ px, /** @type {number} */ pz, /** @type {number} */ ax, /** @type {number} */ az, /** @type {number} */ bx, /** @type {number} */ bz) => {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
};
/**
 * The outline of all ground within `radius` metres of (wx, wz) that can't be stood on: water, lava, cliffs, boulders, barrels, walls.
 * `gap(x, z)` is the signed distance (m) to it: positive on open ground, negative inside. Walls are measured to their surface. A wide
 * obstacle gets an evened edge, a narrow one a band through the middles of its cells, and a single cell a disc, whatever it is made of.
 * `inside(x, y)` says whether a cell belongs to an obstacle other than a wall: the evened edge may leave a corner of such a cell open.
 * @param {WorldMap} map @param {number} wx @param {number} wz @param {number} radius
 */
export function blockedOutline(map, wx, wz, radius) {
  const [mx, my] = worldToHex(wx, wz), n = Math.ceil(radius / CELL / ROW) + 5, x0 = mx - n, y0 = my - n, w = 2 * n + 1, K = 16;
  const kind = new Uint8Array(w * w); // 0 open, 1 narrow, 2 wide
  const at = (/** @type {number} */ x, /** @type {number} */ y) => (x < x0 || y < y0 || x >= x0 + w || y >= y0 + w ? 0 : kind[x - x0 + (y - y0) * w]);
  // cells that are only unwalkable because a wall stands on them are left out: the wall's own surface is straight, but furniture beside a wall counts
  for (let y = y0; y < y0 + w; y++) for (let x = x0; x < x0 + w; x++)
    if (!map.inb(x, y) || (!/** @type {NavGrid} */ (map.nav).walk[x + y * map.W] && (map.tiles[x + y * map.W] !== T.WALL || wallClearance(map, hx(x, y), hz(x, y)) > WALL_CELL))) kind[x - x0 + (y - y0) * w] = 1;
  for (let y = y0; y < y0 + w; y++) for (let x = x0; x < x0 + w; x++)
    if (at(x, y) && neighbors(x, y).filter(([a, b]) => at(a, b)).length > 2) kind[x - x0 + (y - y0) * w] = 2;
  const near = new Uint8Array(w * w); // is there anything blocked within three cells? 0 not looked up yet, 1 no, 2 yes
  const openGround = (/** @type {number} */ x, /** @type {number} */ y) => {
    if (x < x0 || y < y0 || x >= x0 + w || y >= y0 + w) return false;
    const i = x - x0 + (y - y0) * w;
    return (near[i] ||= hexRange(x, y, 3).some(([a, b]) => at(a, b)) ? 2 : 1) === 1;
  };
  const FAR = -Math.log(2 * Math.exp(-K)) / K; // what the soft minimum below comes to where nothing is near
  const gap = (/** @type {number} */ px, /** @type {number} */ pz) => {
    const [cx, cy] = worldToHex(px, pz);
    if (openGround(cx, cy) && wallClearance(map, px, pz) - WALL_EDGE >= 1) return FAR; // most of an area
    // a soft minimum, so neighbouring obstacles blend into one rounded outline
    let sum = Math.exp(-K * Math.min(1, wallClearance(map, px, pz) - WALL_EDGE)) + Math.exp(-K), blocked = 0, all = 0, wide = false, narrow = Infinity;
    for (const [x, y] of hexRange(cx, cy, 3)) {
      const k = at(x, y), ax = hx(x, y), az = hz(x, y), f = Math.exp(-((px - ax) ** 2 + (pz - az) ** 2) / (2 * EVEN * EVEN));
      all += f;
      if (!k) continue;
      blocked += f;
      if (k === 2) { wide = true; continue; }
      narrow = Math.min(narrow, Math.hypot(px - ax, pz - az));
      for (const [a, b] of neighbors(x, y)) if (at(a, b)) narrow = Math.min(narrow, toStretch(px, pz, ax, az, hx(a, b), hz(a, b)));
    }
    if (narrow < 2) sum += Math.exp(-K * (narrow - 0.4 * CELL));
    // the line where 0.42 of what lies around is blocked: a little under half, or a channel two cells wide would close up
    if (wide) sum += Math.exp(-K * (0.42 - blocked / all) * EVEN * Math.sqrt(2 * Math.PI));
    // The cells have the last word: no gap that one can walk through closes, and nothing that is in the way is covered.
    let open = Infinity, shut = Infinity;
    for (const [x, y] of [[cx, cy], ...neighbors(cx, cy)]) {
      const k = at(x, y), free = !k && map.inb(x, y) && /** @type {NavGrid} */ (map.nav).walk[x + y * map.W];
      if (!k && !free) continue; // the cell of a wall
      const ax = hx(x, y), az = hz(x, y), moves = free ? /** @type {NavGrid} */ (map.nav).moves[x + y * map.W] : 0;
      let d = Math.hypot(px - ax, pz - az);
      neighbors(x, y).forEach(([a, b], n) => { if (k ? at(a, b) : moves & (1 << n)) d = Math.min(d, toStretch(px, pz, ax, az, hx(a, b), hz(a, b))); });
      if (k) shut = Math.min(shut, d); else open = Math.min(open, d);
    }
    return Math.min(Math.max(-Math.log(sum) / K, Math.min(HOLD - open, wallClearance(map, px, pz) - 0.12)), shut - HOLD);
  };
  return { gap, inside: (/** @type {number} */ x, /** @type {number} */ y) => at(x, y) > 0 };
}
/**
 * Movement (metres) that would be left on reaching the world point (wx, wz): negative beyond the edge of
 * what `budget` steps allow, and -99 where it can't be walked at all (walls, cliffs, nothing reachable
 * nearby, except in the cells that `open(x, y)` lets through). Smooth across cells (each reachable cell nearby counts, plus the walk from it), so the edge
 * of the area is a clean curve and not a staircase of cells.
 * @param {WorldMap} map @param {ArrayLike<number>} g @param {number} budget @param {number} wx @param {number} wz @param {((x: number, y: number) => boolean) | null} [open]
 */
export function reachLeft(map, g, budget, wx, wz, open = null) {
  const [cx, cy] = worldToHex(wx, wz);
  const wc = wallClearance(map, wx, wz);
  if (!map.inb(cx, cy) || wc < 0.12 || (!/** @type {NavGrid} */ (map.nav).walk[cx + cy * map.W] && !open?.(cx, cy) && wallClearance(map, hx(cx, cy), hz(cx, cy)) > WALL_CELL)) return -99;
  let best = Infinity;
  const o = nbOffsets(cy);
  for (let i = -1; i < 6; i++) { // the cell and its neighbours. Asked for a hundred thousand times for one area, so it makes no lists
    const x = i < 0 ? cx : cx + o[i][0], y = i < 0 ? cy : cy + o[i][1];
    if (!map.inb(x, y)) continue;
    const c = g[x + y * map.W];
    if (c === Infinity) continue;
    const dx = wx - hx(x, y), dz = wz - hz(x, y), d = c * CELL + Math.sqrt(dx * dx + dz * dz);
    if (d < best) best = d;
  }
  return best === Infinity ? -99 : budget * CELL - best;
}
