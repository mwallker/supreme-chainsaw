// 3D renderer (Three.js). Same interface the UI expects from a renderer:
//   cam {x,y,zoom,yaw,pitch}, screenToTile(), tileToScreen(), hover, overlay, addFx(), frame(), pan(), lookAt(), cv
// The simulation is a hex grid (see gameplay/hex.js); tile (x,y) maps to world (hx(x,y), height, hz(x,y)).
// The grid itself is never drawn: terrain is one smooth mesh whose hex tops are flat and whose
// borders slope into the neighbours, with colours blended across tiles. cam.x / cam.y are world x / z.
import * as THREE from 'three';
import { ITEM } from '../data/items.js';
import { ELEMENT, KIND } from '../data/enums.js';
import { BIOME, CHANGE, GROUP } from './enums.js';
import { FX, REACTION, SURFACE } from '../gameplay/enums.js';
import { PostAA } from './post-aa.js';
import { PaintFilter } from './paint-filter.js';
import { STAGE, frameCost } from './measure.js';
import { named } from './named.js';
import { STATUS_HANDLED } from './vfx/statuses.js';
import { StatusBodies } from './vfx/status/bodies.js';
import { bubbleCycle, bubbleMaterial, rippleMaterial } from './vfx/poison.js';
import { electricWaterMaterial } from './vfx/electric-water.js';
import { loadEffects } from './vfx/settings.js';
import { flameGeometry, flameMaterial } from './vfx/fire.js';
import { iceChips, frostCast, fractureMap } from './vfx/frost.js';
import { levelScenery, dressBiome } from './vfx/land.js';
import { stoneMaterial } from './vfx/meadow.js';
import { stoneGeometry } from './vfx/stones.js';
import { blow, breeze } from './vfx/wind.js';
import { part } from './vfx/biome-parts.js';
import { SkyShade } from './vfx/sky-shade.js';
import { SunShade } from './vfx/sun-shade.js';
import { easeSteps, groundMesh, groundPieces, roundWalls, smoothShores } from './ground.js';
import { rockTone, wallRelief } from './vfx/cliffs.js';
import { shapeFalls } from './vfx/waterfalls.js';
import { FallCut, cuttable } from './fall-cut.js';
import { lam, basic } from './materials.js';
import { buildCreature } from './models/creatures.js';
import { buildObject, STATIC_PROPS } from './models/objects.js';
import { isGoods } from './goods/goods.js';
import { blockersOf, recordsOf, sunCastersOf, updateModels, yawOf } from './models/world-models.js';
import { isTree, syncWoods, treeSize } from './models/woods.js';
import { housesStand, openHouses, planHouses } from './models/houses.js';
import { prepareHouses, prepareTrees } from './models/world-models.js';
import { NEXT_FRAME, WorldLoader, nearFirst } from './world-loader.js';
import { FX_HANDLERS, ELEMENT_FX } from './fx.js';
import { STAGES, recoil } from './stages.js';
import { pose, endMotion, windingUp } from './motions.js';
import { CameraFollow, whoseView } from './camera-follow.js';
import { report, standing, stride } from './stride.js';
import { springAngle } from './spring.js';
import { WALK } from '../data/pace.js';
import { isStill } from './stillness.js';
import { blobCut, blobHead, blobMaskHead, blobMaskMain } from './shaders/blob.glsl.js';
import { fieldFragment, fieldVertex } from './shaders/field.glsl.js';
import { particleFragment, particleVertex } from './shaders/particles.glsl.js';
import { TERRAIN, tileKey, SURFACES, GROUND_LOOKS } from './surfaces.js';
import { PINK, MISSING, missingMaterial, missingPropGeometry, pinkOut } from './missing.js';
import { isReady } from './status.js';
import { WalkGrid } from './walk-grid.js';
import { TargetRing, beingReach, boxReach, footReach, treeReach } from './target-ring.js';
import { TARGETS, targetOf, topTarget } from '../data/targets.js';
import { T, TILES } from '../data/tiles.js';
import { ENEMIES } from '../data/enemies.js';
import { OBJECTS, OBJECT } from '../data/objects.js';
import { STATUS } from '../data/statuses.js';
import { hash } from '../rng.js';
import { esc, dist, discTiles, workOn } from '../util.js';
import { lightAt, lightMap } from '../gameplay/light.js';
import { lightingOf } from '../gameplay/daytime.js';
import { DARK, DIM, LIGHTING, LIT, SUNLESS, sunWay } from '../data/lighting.js';
import { weatherAt, windAt } from '../gameplay/weather.js';
import { hx, hz, HEX_R, CELL, ROW, worldToHex, entPos, neighbors } from '../gameplay/hex.js';
import { diff as diffSurfaces, plan as planTransitions, progress as transitionProgress, MAX_ANIMATED } from './vfx/surface-transitions.js';
import { ELEV, losPoint, wallClearance, crowded, BODY_R } from '../gameplay/map.js';
import { areaEdge } from '../gameplay/walking.js';
import { stairGeom, onFlight, rampH } from '../gameplay/stairs.js';

const INNER = 0.5; // decal patches: inner ring (fraction of the hex radius) at full strength, corners fade
const LATTICE = 0.34; // terrain mesh spacing (world units); unrelated to the hex layout so the grid never shows
// hex corner k sits at angle k·60° (x = sin, z = cos): pointy ends along ±z, like a 6-sided THREE cylinder
const CORNER = Array.from({ length: 6 }, (_, k) => [Math.sin((k * Math.PI) / 3) * HEX_R, Math.cos((k * Math.PI) / 3) * HEX_R]);
// tiles sharing corner k of a hex (besides itself), as neighbour indices into hex.neighbors (E, NE, NW, W, SW, SE)
const CORNER_NB = [[4, 5], [5, 0], [0, 1], [1, 2], [2, 3], [3, 4]];
const WATER_Y = -0.1;
/** How far to the side and how high the pointer finds these, in units. Of a trunk only the foot, for the rest may be seen through. */
const SLIGHT = { [OBJECT.TREE]: [0.22, 1.2], [OBJECT.BURNT_TREE]: [0.22, 1.2], [OBJECT.BURNING_TREE]: [0.22, 1.2], [OBJECT.BUSH]: [0.3, 0.4], [OBJECT.CAMPFIRE]: [0.32, 0.45] };
const PLACE = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), BOX = new THREE.Box3();
const posOf = (e) => { const [x, z] = entPos(e); return { x, z }; };
const STATIC = new Set(Object.keys(STATIC_PROPS));
const FIRELIGHT = new THREE.Color('#ff9a40');
const NEAR_LOAD = 60; // metres from the player within which the houses stand before the loading screen goes
const FREEZES = new Set([OBJECT.CRATE, OBJECT.CHEST, OBJECT.STRONGBOX, OBJECT.BARREL, OBJECT.PILE]), ICED = { frozen: 1 };
const STILL_POOLS = ['trunk', 'stump', 'rock', 'bush', 'herb', 'missing']; // what their builders draw with
const V = new THREE.Vector3(), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S3 = new THREE.Vector3(), E = new THREE.Euler(), C = new THREE.Color();

/** Sends only the first n items of a buffer to the card, not all that it has room for. With none there is nothing to send. */
function uploadFirst(attribute, n) {
  if (!n) return;
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0, n * attribute.itemSize);
  attribute.needsUpdate = true;
}

/** Where an instance stands, from the arguments of Pool.add(). The matrix is shared: use it at once. */
function poolMatrix(x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, color = null, id = null, rx = 0, rz = 0) {
  E.set(rx, ry, rz); Q.setFromEuler(E); V.set(x, y, z); S3.set(sx, sy, sz);
  return M4.compose(V, Q, S3);
}

const OPEN_SKY = { sun: 1, fill: 1 };
const SUN_AWAY = 44.15; // units from what the camera looks at to the lamp that is the sun
/** The marker where one points, by how light it is there: it glows only in full light. */
const MARKER = {
  [LIT]: { glow: '#ffcf70', core: '#fff6d8', line: '#ffd98a', blending: THREE.AdditiveBlending },
  [DIM]: { glow: '#a4a7ab', core: '#d3d6d9', line: '#b3b6ba', blending: THREE.NormalBlending },
  [DARK]: { glow: '#1d2f86', core: '#4460c4', line: '#2b43a6', blending: THREE.NormalBlending },
};

/** Fixed-capacity instanced pool, rebuilt in bulk. */
class Pool {
  constructor(scene, geo, mat, cap, { shadow = true, receive = false, pick = false, draw = true } = {}) {
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow;
    this.mesh.receiveShadow = receive;
    this.mesh.visible = draw; // the mouse finds it all the same
    this.cap = cap; this.n = 0; this.ids = [];
    this.tinted = false; // has any instance since begin() a colour of its own?
    this.pick = pick;
    scene.add(this.mesh);
  }
  begin() { this.n = 0; this.tinted = false; }
  add(x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, color = null, id = null, rx = 0, rz = 0) {
    if (this.n >= this.cap) return;
    this.mesh.setMatrixAt(this.n, poolMatrix(x, y, z, sx, sy, sz, ry, color, id, rx, rz));
    if (color) { this.mesh.setColorAt(this.n, C.set(color)); this.tinted = true; }
    this.ids[this.n] = id;
    this.n++;
  }
  end() {
    this.mesh.count = this.n;
    uploadFirst(this.mesh.instanceMatrix, this.n);
    if (this.tinted) uploadFirst(this.mesh.instanceColor, this.n);
    this.mesh.boundingSphere = null; this.mesh.boundingBox = null;
  }
}

/**
 * Terrain-hugging soft patches over a set of tiles (surfaces, range and light overlays). Each tile
 * becomes a hexagon that follows the ground; corners fade out where the neighbours aren't part of
 * the set, so puddles and highlights read as blobs rather than grid cells.
 */

const BLOB_K = 0.45; // colour blend width (cell spacings squared)
// The outline field: a wide blur (rounds off every corner of the cell set, like metaballs) plus a narrow one that keeps
// a lone cell visible. Widths are in cell spacings squared; the wide bump is normalised so a solid area sums to about 1.
const BLOB_KW = 2.2, BLOB_AW = 0.866 / (Math.PI * BLOB_KW), BLOB_KN = 0.3, BLOB_AN = 0.3;
const DRYING = new Set([SURFACE.WATER, SURFACE.BLOOD, SURFACE.OIL, SURFACE.POISON]); // liquids shrink away over their last rounds instead of vanishing cell by cell
const BLOB_T = 0.5; // the outline is where the summed field crosses this
const BLOB_TEX = 3; // field texels per cell
const BLOB_MAX = 1024; // texture side cap
const BLOB_REACH = 3.2; // cells: how far a cell's blur reaches
// The points of a cell's patch, from its middle: the middle, the inner ring, the corners. And how much each of them takes from the
// cell itself and its six neighbours: that depends on the distances alone, which are the same for every cell.
const PATCH = [[0, 0], ...CORNER.map(([x, z]) => [x * INNER, z * INNER]), ...CORNER];
const PATCH_W = PATCH.map(([px, pz]) => [[0, 0], ...neighbors(0, 0)].map(([nx, ny], i) => {
  const d = Math.hypot(px - (i ? hx(nx, ny) - hx(0, 0) : 0), pz - (i ? hz(nx, ny) - hz(0, 0) : 0)) / CELL;
  return Math.exp(-(d * d) / BLOB_K);
}));
/**
 * Cuts a liquid layer to the soft outline of its field texture (a blurred sum of the cells, in world space, see DecalLayer.setBlob),
 * roughened by noise fixed to the ground. The contour is found per pixel, on a grid much finer than the hex cells, so it is a smooth,
 * irregular curve with no trace of the lattice. Two kinds of material:
 *  - the surfaces' own ShaderMaterials (ice, oil, poison, charged water) already roughen their edge from a `mask` varying
 *    (the vertex alpha); the field replaces that mask with one that falls from the vertex alpha to nothing across the outline,
 *    so each surface keeps drawing its own rim (frost lip, oil film edge, poison foam) along the new organic contour;
 *  - standard materials (water, blood) are cut directly, chained after any shader patch they already carry (the water waves).
 */
function blobShader(mat, U) {
  if (mat.isShaderMaterial) return blobMask(mat, U);
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, renderer) => {
    prev.call(mat, sh, renderer);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = position.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', blobHead)
      .replace('#include <color_fragment>', blobCut(BLOB_T));
  };
  mat.customProgramCacheKey = () => prevKey + '|blob';
}
function blobMask(mat, U) {
  Object.assign(mat.uniforms, U);
  const swap = (src, from, to) => { if (!src.includes(from)) throw new Error('blob mask: shader has no "' + from + '"'); return src.replace(from, to); };
  mat.vertexShader = swap(swap(mat.vertexShader, 'varying float mask;', 'varying float maskRaw;\nvarying vec2 vWP;'), 'mask = color.a;', 'maskRaw = color.a;\n        vWP = position.xz;');
  mat.fragmentShader = swap(swap(mat.fragmentShader, 'varying float mask;', blobMaskHead), 'void main() {', blobMaskMain(BLOB_T));
  mat.needsUpdate = true;
}
class DecalLayer {
  constructor(scene, r, mat, lift = 0.03, blob = false) {
    this.r = r; this.lift = lift; this.blob = blob;
    if (blob) { this.U = { uField: { value: null }, uBox: { value: new THREE.Vector4(0, 0, 1, 1) } }; blobShader(mat, this.U); }
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -3.5; // on the ground: under waterfalls and effects
    scene.add(this.mesh);
  }
  /** items: [[x, y, colour (THREE.Color or css), alpha]] */
  set(items) {
    if (this.blob) return this.setBlob(items);
    const r = this.r, map = r.view.map, n = items.length;
    const pos = new Float32Array(n * 13 * 3), col = new Float32Array(n * 13 * 4), idx = new Uint32Array(n * 18 * 3);
    const member = new Map(); // tile → colour; corners blend the colours of the tiles meeting there
    for (const it of items) if (map.inb(it[0], it[1])) member.set(map.idx(it[0], it[1]), new THREE.Color(it[2]));
    let v = 0, t = 0;
    const B = new THREE.Color();
    this.start = new Map();
    for (const [x, y, , a = 1] of items) {
      if (!map.inb(x, y)) continue;
      this.start.set(map.idx(x, y), v);
      const own = member.get(map.idx(x, y));
      const cx = hx(x, y), cz = hz(x, y), nb = neighbors(x, y), base = v, lift = this.lift;
      const put = (px, pz, cc, al) => { pos.set([px, r.surfAt(px, pz) + lift, pz], v * 3); col.set([cc.r, cc.g, cc.b, al], v * 4); v++; };
      put(cx, cz, own, a);
      for (let k = 0; k < 6; k++) put(cx + CORNER[k][0] * INNER, cz + CORNER[k][1] * INNER, own, a);
      for (let k = 0; k < 6; k++) {
        let share = 1;
        B.copy(own);
        for (const j of CORNER_NB[k]) { const [nx, ny] = nb[j]; const o = map.inb(nx, ny) && member.get(map.idx(nx, ny)); if (o) { share++; B.add(o); } }
        B.multiplyScalar(1 / share);
        put(cx + CORNER[k][0], cz + CORNER[k][1], B, a * (share === 3 ? 1 : share === 2 ? 0.5 : 0));
      }
      for (let k = 0; k < 6; k++) {
        const k1 = (k + 1) % 6, i0 = base + 1 + k, i1 = base + 1 + k1, o0 = base + 7 + k, o1 = base + 7 + k1;
        idx.set([base, i0, i1, i0, o0, i1, i1, o0, o1], t); t += 9;
      }
    }
    const g = this.mesh.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, v * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(col.subarray(0, v * 4), 4));
    g.setIndex(new THREE.BufferAttribute(idx.subarray(0, t), 1));
    g.deleteAttribute('normal'); // three.js would refill the old buffer, which still has the previous size
    g.computeVertexNormals();
    this.mesh.visible = v > 0;
    this.baseA = new Float32Array(v);
    for (let i = 0; i < v; i++) this.baseA[i] = col[i * 4 + 3];
  }
  /**
   * Scales the opacity of tiles (tile index -> 0..1; absent = 1) without rebuilding the mesh: used to fade a spreading
   * spill in. A tile's corners take the average of the tiles that meet there, so the edge of a growing blot is a smooth
   * gradient rather than one hexagon switching on after another.
   */
  fade(factors) {
    if (this.blob) return this.fadeBlob(factors);
    const attr = this.mesh.geometry.getAttribute('color');
    if (!attr || !this.start) return;
    const map = this.r.view.map, W = map.W, a = attr.array, base0 = this.baseA;
    const F = (t) => factors.get(t) ?? 1;
    const touched = new Set();
    for (const t of factors.keys()) {
      touched.add(t);
      for (const [nx, ny] of neighbors(t % W, (t / W) | 0)) if (map.inb(nx, ny)) touched.add(map.idx(nx, ny));
    }
    for (const t of touched) {
      const base = this.start.get(t);
      if (base === undefined) continue;
      const nb = neighbors(t % W, (t / W) | 0), f0 = F(t);
      const fn = nb.map(([nx, ny]) => { if (!map.inb(nx, ny)) return null; const ti = map.idx(nx, ny); return this.start.has(ti) ? F(ti) : null; });
      let all = 0, cnt = 0;
      for (const f of fn) if (f !== null) { all += f; cnt++; }
      a[base * 4 + 3] = base0[base] * ((2 * f0 + all) / (2 + cnt)); // centre: mostly itself, a little of everything around it
      for (let k = 0; k < 6; k++) {
        let sum = 0, n = 0;
        for (const j of CORNER_NB[k]) if (fn[j] !== null) { sum += fn[j]; n++; }
        a[(base + 1 + k) * 4 + 3] = base0[base + 1 + k] * ((2 * f0 + sum) / (2 + n)); // inner ring
        a[(base + 7 + k) * 4 + 3] = base0[base + 7 + k] * ((f0 + sum) / (1 + n)); // outer corner: an even blend of the tiles that meet
      }
    }
    attr.needsUpdate = true;
  }

  /**
   * Blob mode: a liquid is not a set of hexagons but a soft field. Every cell adds a blurred bump (weighted by how full it
   * is) to a texture laid over the ground at several texels per cell; the shader cuts the surface where that field crosses
   * a threshold, roughened by noise. The mesh underneath only carries the ground's shape and the colours: it covers the
   * member cells plus a ring of empty ones, so the outline has room to bulge past the outermost cell.
   */
  setBlob(items) {
    const r = this.r, map = r.view.map, W = map.W;
    // The same cells on the same ground, and none of them half faded: what is there stays.
    const sig = `${r.groundRev}|${r.myFloor()}|${JSON.stringify(items)}`;
    if (sig === this.sig && !this.faded()) return;
    this.sig = sig;
    const col = new Map(), opa = new Map(), fill = new Map();
    for (const [x, y, c, a = 1, f = 1] of items) if (map.inb(x, y)) { const k = map.idx(x, y); col.set(k, new THREE.Color(c)); opa.set(k, a); fill.set(k, f); }
    const cells = new Map(); // tile -> [x, y]: members and the ring around them
    for (const k of col.keys()) {
      const x = k % W, y = (k / W) | 0;
      cells.set(k, [x, y]);
      for (const [nx, ny] of neighbors(x, y)) if (map.inb(nx, ny)) cells.set(map.idx(nx, ny), [nx, ny]);
    }
    this.col = col; this.fill = fill; this.F = new Map();
    this.buildField(col);
    const n = cells.size, pos = new Float32Array(n * 13 * 3), rgba = new Float32Array(n * 13 * 4), idx = new Uint32Array(n * 18 * 3);
    let v = 0, t = 0;
    const lift = this.lift, around = new Array(7), strength = new Float64Array(7); // the cell and its neighbours: colour and opacity of the members
    for (const [k, [x, y]] of cells) {
      const base = v, cx = hx(x, y), cz = hz(x, y), nb = neighbors(x, y);
      // an empty ring cell whose corners see no member takes the colour of the members next to it (never transparent: the outline decides where the puddle ends)
      let fr = 0, fg = 0, fb = 0, fa = 0, fn = 0;
      for (let i = 0; i < 7; i++) {
        const q = i === 0 ? k : map.inb(nb[i - 1][0], nb[i - 1][1]) ? map.idx(nb[i - 1][0], nb[i - 1][1]) : -1, c = around[i] = col.get(q);
        if (!c) continue;
        strength[i] = opa.get(q);
        if (i && around[0]) continue; // a member stands for itself
        fr += c.r; fg += c.g; fb += c.b; fa += strength[i]; fn++;
      }
      if (fn) { fr /= fn; fg /= fn; fb /= fn; fa /= fn; }
      for (let j = 0; j < 13; j++) {
        const px = cx + PATCH[j][0], pz = cz + PATCH[j][1], weights = PATCH_W[j];
        pos[v * 3] = px; pos[v * 3 + 1] = r.surfAt(px, pz) + lift; pos[v * 3 + 2] = pz;
        // colour and strength: the blend of the member cells around this point
        let R = 0, G = 0, B = 0, A = 0, ws = 0;
        for (let i = 0; i < 7; i++) { const c = around[i], w = weights[i]; if (c) { R += c.r * w; G += c.g * w; B += c.b * w; A += strength[i] * w; ws += w; } }
        if (ws > 0) { R /= ws; G /= ws; B /= ws; A /= ws; } else { R = fr; G = fg; B = fb; A = fa; }
        rgba[v * 4] = R; rgba[v * 4 + 1] = G; rgba[v * 4 + 2] = B; rgba[v * 4 + 3] = A;
        v++;
      }
      for (let j = 0; j < 6; j++) {
        const j1 = (j + 1) % 6, i0 = base + 1 + j, i1 = base + 1 + j1, o0 = base + 7 + j, o1 = base + 7 + j1;
        idx.set([base, i0, i1, i0, o0, i1, i1, o0, o1], t); t += 9;
      }
    }
    const g = this.mesh.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, v * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(rgba.subarray(0, v * 4), 4));
    g.setIndex(new THREE.BufferAttribute(idx.subarray(0, t), 1));
    g.deleteAttribute('normal'); // three.js would refill the old buffer, which still has the previous size
    g.computeVertexNormals();
    g.computeBoundingSphere();
    this.mesh.visible = v > 0;
  }
  /** (Re)creates the field texture over the cells and stamps every member into it. */
  buildField(col) {
    const map = this.r.view.map, W = map.W;
    this.field = null;
    if (!col.size) { this.U.uField.value = null; return; }
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const k of col.keys()) { const x = k % W, y = (k / W) | 0, wx = hx(x, y), wz = hz(x, y); x0 = Math.min(x0, wx); x1 = Math.max(x1, wx); z0 = Math.min(z0, wz); z1 = Math.max(z1, wz); }
    const m = (BLOB_REACH + 0.6) * CELL;
    x0 -= m; x1 += m; z0 -= m; z1 += m;
    const ts = Math.max(CELL / BLOB_TEX, Math.max(x1 - x0, z1 - z0) / BLOB_MAX);
    const tw = Math.ceil((x1 - x0) / ts), th = Math.ceil((z1 - z0) / ts);
    this.fx = { x0, z0, ts, tw, th, f: new Float32Array(tw * th), u8: new Uint8Array(tw * th) };
    for (const k of col.keys()) this.stamp(k, this.fill.get(k));
    const { f, u8 } = this.fx;
    for (let q = 0; q < f.length; q++) u8[q] = Math.min(255, Math.round((f[q] / 2) * 255));
    this.tex?.dispose();
    this.tex = new THREE.DataTexture(this.fx.u8, tw, th, THREE.RedFormat, THREE.UnsignedByteType);
    this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter;
    this.tex.wrapS = this.tex.wrapT = THREE.ClampToEdgeWrapping;
    this.tex.generateMipmaps = false;
    this.tex.needsUpdate = true;
    this.U.uField.value = this.tex;
    this.U.uBox.value.set(x0, z0, tw * ts, th * ts);
  }
  /** Adds amount x (a cell's blurred bump) to the field around cell k; returns nothing. Also refreshes the byte texture there. */
  stamp(k, amount, bytes = false) {
    const fx = this.fx, W = this.r.view.map.W, x = k % W, y = (k / W) | 0, cx = hx(x, y), cz = hz(x, y);
    const R = BLOB_REACH * CELL, i0 = Math.max(0, Math.floor((cx - R - fx.x0) / fx.ts)), i1 = Math.min(fx.tw - 1, Math.ceil((cx + R - fx.x0) / fx.ts));
    const j0 = Math.max(0, Math.floor((cz - R - fx.z0) / fx.ts)), j1 = Math.min(fx.th - 1, Math.ceil((cz + R - fx.z0) / fx.ts));
    const R2 = BLOB_REACH * BLOB_REACH, { f, u8, tw } = fx, n = i1 - i0 + 1;
    // exp(-(x² + z²)) = exp(-x²)·exp(-z²): one row and one column of factors serve all texels of the bump
    const xx = new Float64Array(n), wide = new Float64Array(n), narrow = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const dx = (fx.x0 + (i0 + i + 0.5) * fx.ts - cx) / CELL;
      xx[i] = dx * dx; wide[i] = Math.exp(-xx[i] / BLOB_KW); narrow[i] = Math.exp(-xx[i] / BLOB_KN);
    }
    for (let j = j0; j <= j1; j++) {
      const dz = (fx.z0 + (j + 0.5) * fx.ts - cz) / CELL, zz = dz * dz;
      const w = amount * BLOB_AW * Math.exp(-zz / BLOB_KW), s = amount * BLOB_AN * Math.exp(-zz / BLOB_KN);
      for (let i = 0; i < n; i++) {
        const d2 = xx[i] + zz;
        if (d2 > R2) continue;
        const q = j * tw + i0 + i, sum = (f[q] += w * wide[i] + (d2 < 1.5 ? s * narrow[i] : 0));
        if (bytes) u8[q] = Math.max(0, Math.min(255, Math.round((sum / 2) * 255)));
      }
    }
  }
  /** Is a cell drawn at less than its full strength? */
  faded() { for (const F of this.F?.values() || []) if (F < 1) return true; return false; }
  /** Fades cells in or out (tile -> 0..1): only the field around them changes, so a new cell swells the blob. */
  fadeBlob(factors) {
    const fx = this.fx;
    if (!fx || !this.tex) return;
    let changed = false;
    for (const [k, F] of factors) {
      if (!this.col.has(k)) continue;
      const was = this.F.get(k) ?? 1, d = (F - was) * this.fill.get(k);
      if (Math.abs(F - was) < 0.004) continue;
      this.F.set(k, F);
      this.stamp(k, d, true);
      changed = true;
    }
    if (changed) this.tex.needsUpdate = true;
  }
  clear() { if (this.mesh.visible) this.set([]); }
}
const STEAM_CHARGE_FILL = 0.8;
const SPILL_FADE_MS = 1800; // longer than the time the edge takes to cross a cell, so the edge reads as a smooth gradient
const decalMat = (o = {}) => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...o });

/**
 * A soft circle that follows the ground: a polar mesh around a point, fading out at its edge. Ranges
 * and blast areas are drawn with it, so they are true circles whatever the cell grid underneath.
 * shade(wx, wz) gives each vertex its colour and strength ({ c, a } or null for none), which is how
 * a range disc is tinted by light and dimmed where the viewer can't see.
 */
class DiscLayer {
  constructor(scene, r, mat, lift = 0.06) {
    this.r = r; this.lift = lift;
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
    scene.add(this.mesh);
    // the edge: a coloured band at exactly the radius over a wider dark one, so it reads on light and dark ground alike
    const band = (color, opacity, order) => {
      const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
      m.frustumCulled = false; m.renderOrder = order; m.visible = false;
      scene.add(m);
      return m;
    };
    this.rimDark = band('#000000', 0.45, 3);
    this.rim = band('#ffffff', 0.95, 4);
  }
  /** A ribbon of the given width around the circle, following the ground. */
  ribbon(mesh, x, z, radius, width, lift) {
    const r = this.r, m = Math.max(64, Math.min(192, Math.ceil(radius * 20))), pos = new Float32Array(m * 2 * 3), idx = new Uint32Array(m * 6);
    for (let j = 0; j < m; j++) {
      const a = (j / m) * Math.PI * 2, sx = Math.sin(a), cz = Math.cos(a);
      for (let k = 0; k < 2; k++) {
        const rho = radius + (k ? width / 2 : -width / 2), wx = x + sx * rho, wz = z + cz * rho;
        pos.set([wx, r.surfAt(wx, wz) + lift, wz], (j * 2 + k) * 3);
      }
      const j1 = (j + 1) % m;
      idx.set([j * 2, j * 2 + 1, j1 * 2, j * 2 + 1, j1 * 2 + 1, j1 * 2], j * 6);
    }
    const g = mesh.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
  }
  set({ x, z, radius, edge = 0.2, shade, rim = null }) {
    const r = this.r;
    // rings are laid out so one sits exactly on the radius (and is drawn stronger), with one more just outside to fade the edge
    const inner = Math.max(3, Math.ceil(radius / 0.35)), rings = inner + 1, sectors = Math.max(36, Math.min(120, Math.ceil(radius * 10)));
    const n = 1 + rings * sectors, pos = new Float32Array(n * 3), col = new Float32Array(n * 4), idx = new Uint32Array(sectors * (3 + (rings - 1) * 6));
    const put = (v, wx, wz, k) => {
      const sh = shade(wx, wz);
      const c = sh ? C.set(sh.c) : C.set('#ffffff');
      pos.set([wx, r.surfAt(wx, wz) + this.lift, wz], v * 3);
      col.set([c.r, c.g, c.b, sh ? Math.min(1, sh.a * k) : 0], v * 4);
    };
    put(0, x, z, 1);
    let t = 0;
    for (let i = 1; i <= rings; i++) {
      const rho = i <= inner ? (radius * i) / inner : radius + edge, k = i < inner ? 1 : i === inner ? 1.8 : 0;
      for (let j = 0; j < sectors; j++) {
        const a = (j / sectors) * Math.PI * 2;
        put(1 + (i - 1) * sectors + j, x + Math.sin(a) * rho, z + Math.cos(a) * rho, k);
      }
    }
    const at = (i, j) => 1 + (i - 1) * sectors + (j % sectors);
    for (let j = 0; j < sectors; j++) {
      idx.set([0, at(1, j), at(1, j + 1)], t); t += 3;
      for (let i = 1; i < rings; i++) { idx.set([at(i, j), at(i + 1, j), at(i, j + 1), at(i, j + 1), at(i + 1, j), at(i + 1, j + 1)], t); t += 6; }
    }
    const g = this.mesh.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    this.mesh.visible = true;
    this.rim.visible = this.rimDark.visible = !!rim;
    if (rim) {
      this.ribbon(this.rimDark, x, z, radius, 0.2, this.lift + 0.02);
      this.ribbon(this.rim, x, z, radius, 0.09, this.lift + 0.035);
      this.rim.material.color.set(rim);
    }
  }
  clear() { this.mesh.visible = false; this.rim.visible = false; this.rimDark.visible = false; }
}

/**
 * A shaded area on the ground defined by a function: value(wx, wz) gives the distance (m) inside its
 * edge, or a negative number outside. Sampled on a fine lattice and drawn with a bright strip along
 * the edge, so any shape (a movement range that bends round walls) gets a clean outline. That takes long, so it is spread over
 * several frames, or the picture would stand still when the player gets the turn. Until it is done the last area stays.
 */
const SLICE = 3; // ms in one frame

class FieldLayer {
  constructor(scene, r, lift = 0.05) {
    this.r = r; this.lift = lift;
    this.mat = new THREE.ShaderMaterial({ vertexShader: fieldVertex, fragmentShader: fieldFragment, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      uniforms: { uFill: { value: new THREE.Color().setStyle('#afe7ff', THREE.LinearSRGBColorSpace) }, uEdge: { value: new THREE.Color(1, 1, 1) }, uA: { value: 0.36 }, uBand: { value: 0.047 } } });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }
  /** Builds an area without showing it. `id` tells it from others, and `describe()` returns what build() takes. */
  prepare(id, describe) {
    if (id === this.id) return;
    this.id = id;
    this.job = this.build(describe());
  }
  set(id, describe) {
    this.shown = true;
    this.prepare(id, describe);
    if (!this.job) this.mesh.visible = this.any;
  }
  /** Goes on with the area that was asked for, for a few milliseconds. Called every frame. */
  work() { if (this.job && workOn(this.job, SLICE)) { this.job = null; this.mesh.visible = this.shown && this.any; } }
  *build({ x, z, radius, value, top = (wx, wz) => this.r.surfAt(wx, wz), solid = null }) {
    const S = 0.12, n = Math.ceil((2 * radius) / S) + 1, x0 = x - radius, z0 = z - radius;
    const pos = new Float32Array(n * n * 3), val = new Float32Array(n * n), on = new Uint8Array(n * n), blocked = new Uint8Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const wx = x0 + i * S, wz = z0 + j * S, k = j * n + i, raw = value(wx, wz);
      blocked[k] = raw <= -90 || solid?.(wx, wz) ? 1 : 0;
      // clamped, so the "can't be walked here" marker doesn't drag the interpolated edge about
      const v = Math.max(-0.5, Math.min(1, raw));
      pos.set([wx, top(wx, wz) + this.lift, wz], k * 3);
      val[k] = v;
      on[k] = v > -0.3 ? 1 : 0;
      if (i % 16 === 15) yield;
    }
    // how fast the value changes over a metre: it is slower between two obstacles and in bends, where the strip would come out thicker
    const slope = new Float32Array(n * n).fill(1), known = (k) => val[k] > -0.5 && val[k] < 1;
    const along = (k, step, low, high) => {
      const a = low && known(k - step) ? k - step : k, b = high && known(k + step) ? k + step : k;
      return a === b ? 0 : (val[b] - val[a]) / ((b - a) / step * S);
    };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (!i) yield;
      if (known(k)) slope[k] = Math.max(0.15, Math.min(1.2, Math.hypot(along(k, 1, i > 0, i < n - 1), along(k, n, j > 0, j < n - 1))));
    }
    // vertices on walls and cliffs take the height of the walkable ground beside them, so the surface doesn't climb the face
    const ys = new Float32Array(n * n);
    for (let k = 0; k < n * n; k++) ys[k] = pos[k * 3 + 1];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if (!i) yield;
      if (!blocked[j * n + i]) continue;
      let low = Infinity;
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
        const ii = i + di, jj = j + dj;
        if (ii >= 0 && jj >= 0 && ii < n && jj < n && !blocked[jj * n + ii]) low = Math.min(low, ys[jj * n + ii]);
      }
      if (low < Infinity) pos[(j * n + i) * 3 + 1] = Math.min(ys[j * n + i], low);
    }
    const idx = [], more = [];
    /** Splits a square of the lattice at the edge of a bridge that crosses it: one part lies on the bridge, one on the ground beside it. */
    const cut = (ring) => {
      const y = (k) => pos[k * 3 + 1], middle = (Math.max(...ring.map(y)) + Math.min(...ring.map(y))) / 2, parts = [[], []]; // below, above
      let edges = 0;
      for (let m = 0; m < 4; m++) {
        const k = ring[m], o = ring[(m + 1) % 4], up = +(y(k) > middle);
        parts[up].push([pos[k * 3], y(k), pos[k * 3 + 2], val[k], slope[k]]);
        if (up === +(y(o) > middle)) continue;
        const at = (t) => { const px = pos[k * 3] + (pos[o * 3] - pos[k * 3]) * t, pz = pos[k * 3 + 2] + (pos[o * 3 + 2] - pos[k * 3 + 2]) * t; return [px, top(px, pz) + this.lift, pz, val[k] + (val[o] - val[k]) * t, slope[k] + (slope[o] - slope[k]) * t]; };
        let near = 0, far = 1;
        for (let round = 0; round < 7; round++) { const t = (near + far) / 2; if (+(at(t)[1] > middle) === up) near = t; else far = t; }
        const own = at(near), other = at(far);
        if (Math.abs(own[1] - other[1]) < 0.15) return; // a steep slope, and no edge
        parts[up].push(own); parts[1 - up].push(other);
        edges++;
      }
      if (edges !== 2) return;
      for (const part of parts) {
        const first = n * n + more.length;
        more.push(...part);
        for (let m = 2; m < part.length; m++) idx.push(first, first + m - 1, first + m);
      }
    };
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = j * n + i, b = a + 1, d = a + n, e = d + 1;
      if (!i) yield;
      if (!(on[a] || on[b] || on[d] || on[e])) continue;
      // steep ground (cliff faces) is left unshaded: stretched over it the area would show as long spikes. Below a bridge it goes on.
      const ya = pos[a * 3 + 1], yb = pos[b * 3 + 1], yd = pos[d * 3 + 1], ye = pos[e * 3 + 1];
      if (Math.max(ya, yb, yd, ye) - Math.min(ya, yb, yd, ye) > 0.4) cut([a, d, e, b]); else idx.push(a, d, b, b, d, e);
    }
    yield;
    const g = this.mesh.geometry;
    g.dispose(); // the buffers of the last area
    const joined = (list, own) => { if (!more.length) return list; const all = new Float32Array(list.length + more.length * own.length); all.set(list); more.forEach((p, k) => own.forEach((c, m) => { all[list.length + k * own.length + m] = p[c]; })); return all; };
    g.setAttribute('position', new THREE.BufferAttribute(joined(pos, [0, 1, 2]), 3));
    g.setAttribute('val', new THREE.BufferAttribute(joined(val, [3]), 1));
    g.setAttribute('slope', new THREE.BufferAttribute(joined(slope, [4]), 1));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    g.computeBoundingSphere();
    this.any = idx.length > 0;
  }
  /** Colour and opacity (0..1) of the shading, and the colour of its edge. The area itself stays as it is. The shader puts colours out as they are, so they are not converted. */
  tint({ color, opacity, edge }) {
    const { uFill, uEdge, uA } = this.mat.uniforms;
    uFill.value.setStyle(color, THREE.LinearSRGBColorSpace); uEdge.value.setStyle(edge, THREE.LinearSRGBColorSpace); uA.value = opacity;
  }
  /** What tint() was last given. */
  get look() {
    const { uFill, uEdge, uA } = this.mat.uniforms, hex = (u) => '#' + u.value.getHexString(THREE.LinearSRGBColorSpace);
    return { color: hex(uFill), opacity: uA.value, edge: hex(uEdge) };
  }
  clear() {
    if (this.job) this.job = this.id = null;
    this.shown = this.mesh.visible = false;
  }
}

export class Renderer {
  constructor(canvas, view, { reduced = false, tools = {} } = {}) {
    this.cv = canvas;
    this.effects = loadEffects();
    this.view = view;
    this.cam = { x: 0, y: 0, zoom: 1, yaw: Math.PI * 0.25, pitch: 0.92 };
    this.follow = new CameraFollow();
    /** A place for the camera to show instead of the character, { x, z, cover }, in the middle of what the interface leaves free: `cover` is the share of
     * the picture that it hides from below. The camera glides there, and back once it is null. */
    this.focus = null;
    this.glide = { share: 0, x: 0, z: 0, cover: 0, dx: 0, dz: 0 };
    this.rpos = new Map();
    this.hover = null;
    this.target = null; // the id of what one points at: it gets a ring. targetAt() finds it
    this.overlay = null;
    this.shake = 0;
    this.shadowReach = null; // metres to each side of the middle, 26 if null: the showroom takes fewer close up
    this.wind = null; // the showroom sets its own; otherwise that of the world blows
    // phones/tablets: lower resolution, smaller shadow map, less grass
    this.lowPower = reduced || matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600;
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    tools.trackGpuMemory?.(this.gl.getContext()); // before anything is uploaded
    this.ratio = reduced ? 1 : Math.min(this.lowPower ? 1.5 : 2, devicePixelRatio || 1);
    this.gl.setPixelRatio(this.ratio);
    if (Math.min(innerWidth, innerHeight) < 600) this.cam.zoom = 0.8;
    this.gl.shadowMap.enabled = !reduced;
    this.gl.shadowMap.type = THREE.PCFSoftShadowMap;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.05;
    this.paint = new PaintFilter(this.gl, this.lowPower);
    this.postAA = new PostAA(this.gl);
    // The views of the developer tools, null if the page hands none in: see MeshView and OverdrawView. Both are off until someone sets `on`.
    this.meshView = tools.MeshView ? new tools.MeshView(this.gl) : null;
    this.overdraw = tools.OverdrawView ? new tools.OverdrawView(this.gl) : null;
    this.scene = new THREE.Scene();
    this.sky = new THREE.Color('#9bb7c9');
    this.scene.background = this.sky.clone();
    this.scene.fog = new THREE.Fog(this.sky.clone(), 30, 70);
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 250);
    this.hemi = new THREE.HemisphereLight('#dfeaff', '#5a4630', 1.5);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff0d8', 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(this.lowPower ? 1024 : 2048, this.lowPower ? 1024 : 2048);
    Object.assign(this.sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 100 });
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.shadedFrom = new THREE.Vector3(); // where the sun stood when its shadows were last asked for
    this.scene.add(this.sun, this.sun.target);
    // where the sun stands relative to the camera target, and scales for its light and the sky's
    // Every world has the sun of its lighting (data/lighting.js), and its shadows are baked for that.
    this.rig = { sun: new THREE.Vector3(-28, 29, 18), key: 1.5, fill: 0.56 };
    this.lights = [];
    for (let i = 0; i < 8; i++) { const l = new THREE.PointLight(FIRELIGHT, 0, 8, 1.5); this.scene.add(l); this.lights.push(l); }
    this.flash = new THREE.PointLight('#ffcf80', 0, 10, 1.5);
    this.scene.add(this.flash);
    this.skyShade = new SkyShade(this); // baked once `strength` is set; the playground does that
    this.sunShade = new SunShade(this); // the shadows of what stands still
    this.raycaster = new THREE.Raycaster();
    this.creatures = new Map();
    this.dyn = new Map();
    this.fx = [];
    this.fallCut = new FallCut(this.scene); // sorts what is see-through and a waterfall by their distance
    this.due = []; // what waits for its moment: { at, run }
    this.keptFx = new Map(); // shader program → the effect material that keeps it linked
    this.lastScan = 0;
    this.terrainBuilt = false;
    // A page with a loading screen sets `staged`: a new map is then built over several frames, near the player first, and
    // `loading` (see world-loader.js) says how far it has got. Nothing is drawn until the shaders are compiled.
    this.staged = false;
    this.loading = null;
    this.built = true; // false while a staged build has not made the ground yet
    this.drawing = true; // false until the shaders of a staged build are compiled
    this.initPools();
    for (const { mesh } of Object.values(this.p)) if (mesh?.receiveShadow) this.sunShade.shade(mesh.material);
    for (const { mesh } of [...Object.values(this.surf), this.groundL]) this.sunShade.shade(mesh.material);
    this.initParticles();
    this.initDom();
    this.bindRotate();
    this.resize();
    addEventListener('resize', () => this.resize());
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.cv.parentElement);
  }
  get dpr() { return 1; }
  /** How many pixels are drawn, as a part of what the screen has to each side: 1 for all of them. */
  setResolution(part) {
    if (this.gl.getPixelRatio() !== this.ratio * part) this.gl.setPixelRatio(this.ratio * part);
  }
  resize() {
    const width = this.cv.parentElement.clientWidth || innerWidth, height = this.cv.parentElement.clientHeight || innerHeight;
    this.gl.setSize(width, height, true);
    this.size = { width, height }; // asking the page for it after moving a label makes the browser lay out everything again
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
  bindRotate() {
    let drag = null;
    this.cv.addEventListener('mousedown', (ev) => { if (ev.button === 1) { ev.preventDefault(); drag = { x: ev.clientX, y: ev.clientY }; } });
    addEventListener('mousemove', (ev) => {
      if (!drag) return;
      this.cam.yaw -= (ev.clientX - drag.x) * 0.006;
      this.cam.pitch = Math.max(0.45, Math.min(1.4, this.cam.pitch + (ev.clientY - drag.y) * 0.004));
      drag = { x: ev.clientX, y: ev.clientY };
    });
    addEventListener('mouseup', (ev) => { if (ev.button === 1) drag = null; });
  }
  /** Pan in screen directions (tiles), relative to camera yaw. */
  pan(dx, dy) {
    this.lastPanAt = performance.now();
    const s = Math.sin(this.cam.yaw), c = Math.cos(this.cam.yaw);
    this.follow.pan({ x: this.cam.x - this.glide.dx, y: this.cam.y - this.glide.dz }, dx * c + dy * s, -dx * s + dy * c); // without the way to `focus`
  }
  /** Moves the camera to a place (world x, z), or back to whom it belongs to. */
  lookAt(x = null, z = null) {
    this.lastPanAt = x === null ? -Infinity : performance.now();
    if (x === null) this.follow.home(); else this.follow.lookAt(x, z);
  }

  // ------------------------------------------------------------ setup
  initPools() {
    const S = this.scene;
    const trunkG = new THREE.CylinderGeometry(0.07, 0.12, 1, 6).translate(0, 0.5, 0);
    const P = (g, m, cap, o) => new Pool(S, g, m, cap, o);
    // the same painted stone as the boulders of the biomes
    this.rockLook = stoneMaterial(718, { value: 0 });
    this.p = {
      // what the mouse finds of a tree. Its looks are in models/woods.js
      trunk: P(trunkG, basic('#ffffff'), 3000, { pick: true, draw: false }),
      stump: P(new THREE.CylinderGeometry(0.15, 0.17, 0.18, 7).translate(0, 0.09, 0), lam('#7a5230'), 2000),
      rock: P(stoneGeometry(718, 3), this.rockLook, 1500, { pick: true }),
      bush: P(new THREE.IcosahedronGeometry(0.3, 0), lam('#ffffff', { flatShading: true }), 1500),
      herb: P(new THREE.SphereGeometry(0.065, 6, 4), basic('#ffffff'), 4500, { shadow: false }),
      flame: P(flameGeometry(this.lowPower), flameMaterial(this.lowPower), 2500, { shadow: false }),
      iceChips: P(...iceChips(), 1400, { shadow:false }),
      snow: P(new THREE.OctahedronGeometry(1), basic('#ffffff'), 1200, { shadow:false }),
      bubbles: P(new THREE.SphereGeometry(1,12,8), bubbleMaterial(), 1200, { shadow:false }),
      ripples: P(new THREE.RingGeometry(0.91,1,24).rotateX(-Math.PI/2), rippleMaterial(), 500, { shadow:false }),
      steam: P(new THREE.SphereGeometry(0.32, 8, 6), new THREE.MeshLambertMaterial({ color: '#f2f6f8', transparent: true, opacity: 0.45, depthWrite: false }), 800, { shadow: false }),
      smoke: P(new THREE.SphereGeometry(0.42, 8, 6), new THREE.MeshLambertMaterial({ color: '#3d3b38', transparent: true, opacity: 0.72, depthWrite: false }), 800, { shadow: false }),
      // walls: a stone post on each wall tile, joined to neighbouring wall tiles by straight segments
      // walls: one block per wall segment, plus a round post at each joint
      wall: P(new THREE.CylinderGeometry(0.21, 0.21, 1, 12).translate(0, 0.5, 0), lam('#ffffff'), 600, { receive: true }),
      wallSeg: P(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), lam('#ffffff'), 300, { receive: true }),
      missing: P(missingPropGeometry(), MISSING, 1000, { pick: true }), // still objects that are not ready
    };
    // for the list of draw calls: the pools by what is in them
    const POOLS = { stump: 'Trees/Stumps', rock: 'Stones/Rocks', bush: 'Plants/Bushes', herb: 'Plants/Herbs to gather', flame: 'Surfaces/Flames', iceChips: 'Surfaces/Ice chips', snow: 'Effects/Gems of what is missing',
      bubbles: 'Surfaces/Poison bubbles', ripples: 'Surfaces/Poison ripples', steam: 'Surfaces/Steam', smoke: 'Surfaces/Smoke', wall: 'Buildings/Wall posts', wallSeg: 'Buildings/Walls', missing: 'Objects/Not ready' };
    for (const [id, pool] of Object.entries(this.p)) pool.mesh.name = POOLS[id] || named(GROUP.OBJECTS, id);
    this.sceneryMats = [['scenery:walls', 'wall'], ['scenery:walls', 'wallSeg']]
      .map(([key, name]) => ({ key, mesh: this.p[name].mesh, material: this.p[name].mesh.material }));
    this.p.flame.mesh.renderOrder = 3; // composite over surface decals
    this.p.iceChips.mesh.renderOrder = 3;
    this.p.bubbles.mesh.renderOrder = 4;
    this.p.ripples.mesh.renderOrder = 3;
    for (const id of ['iceChips', 'bubbles', 'ripples', 'steam', 'smoke', 'flame']) {
      const { mesh } = this.p[id];
      cuttable(mesh.material, id === 'flame' ? '1./gl_FragCoord.w+.45*length(footprint.zw)' : undefined); // a flame counts from its middle, not from the front of its box
      this.fallCut.add(mesh);
    }
    this.waterTime = { value: 0 };
    this.surf = {};
    this.born = new Map(); // tile → { t0, delay }: spill cells fading in, one hop after another
    this.trans = new Map(); // tile → { kind, from, t0, delay, dur }: live freeze / rain / ignition transitions (see vfx/surface-transitions.js)
    this.fireGrow = new Map(); // tile → 0..1: how far a flame has grown while its oil burns
    this.groundRev = 0; // counts up when the ground under the surfaces may have changed
    this.prevSurf = null; // tile → { type, s } at the last rebuild; null until the first one (a loaded level does not animate)
    this.reactLog = []; // recent rules-layer reactions, used as origins of a freeze front
    this.liveTransitions = true; // the showroom switches this off while one of its own transition demos is selected
    const shared = { waterTime: this.waterTime, flame: this.p.flame.mesh.material };
    for (const [type, look] of Object.entries(SURFACES)) {
      if (!look.material) continue; // drawn from a pool
      // every surface is drawn as a soft blob (field texture + each surface's own shader; fire's scorch included)
      this.surf[type] = new DecalLayer(this.scene, this, look.material(shared), look.lift ?? 0.03, true);
      this.surf[type].mesh.receiveShadow = true;
      this.surf[type].mesh.name = named(GROUP.SURFACES, type);
    }
    this.bodies = new StatusBodies(this, this.surf.ice.mesh.material.uniforms); // creatures and objects with a status
    // anything lying on the ground that has no look, or is not ready
    this.missingL = new DecalLayer(this.scene, this, missingMaterial({ vertexColors: false, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), 0.055, true);
    // scorched earth and mud: the ground itself, drawn as soft dark patches under every surface
    this.groundL = new DecalLayer(this.scene, this, new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 0.015, true); // soft blob outline like the liquids
    this.groundL.mesh.receiveShadow = true;
    this.chargedWater = new DecalLayer(this.scene, this, electricWaterMaterial(), 0.045, true); // follows the water's soft outline
    this.chargedWater.mesh.renderOrder = -3.4;
    this.elec = new DecalLayer(this.scene, this, decalMat({ blending: THREE.AdditiveBlending, opacity: 0.6 }), 0.05);
    this.rangeL = new DiscLayer(this.scene, this, decalMat(), 0.06);
    this.aoeL = new DiscLayer(this.scene, this, decalMat(), 0.07);
    this.areaL = new FieldLayer(this.scene, this, 0.045);
    this.walkGrid = new WalkGrid(this.scene);
    this.lightL = new DecalLayer(this.scene, this, decalMat(), 0.055);
    this.missingL.mesh.name = 'Surfaces/Not ready';
    this.groundL.mesh.name = 'Ground/Scorched earth and mud';
    this.chargedWater.mesh.name = 'Surfaces/Charged water';
    this.elec.mesh.name = 'Surfaces/Charge';
    for (const [layer, thing] of [[this.rangeL, 'Range'], [this.aoeL, 'Blast area']]) for (const m of [layer.mesh, layer.rim, layer.rimDark]) m.name = 'Markers/' + thing;
    this.areaL.mesh.name = 'Markers/Area';
    this.lightL.mesh.name = 'Markers/Light and shade';
    this.pickPools = [this.p.trunk, this.p.rock, this.p.missing];
    // hover outline (follows the ground) + active turn ring
    // hover marker: a small glowing point on the ground (or at a creature's feet) with a faint beam of light rising from it
    const glowTex = (w, h, alpha) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'), img = g.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) img.data.set([255, 255, 255, Math.round(255 * alpha(x / (w - 1), y / (h - 1)))], (y * w + x) * 4);
      g.putImageData(img, 0, 0);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };
    const glowOpts = (map, o = {}) => ({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, ...o });
    // ground glow: bright in the middle, falling off smoothly to nothing at the edge
    const pointTex = glowTex(64, 64, (u, v) => Math.pow(Math.max(0, 1 - Math.hypot(u - 0.5, v - 0.5) * 2), 2.2));
    // beam: soft across its width, strongest at the foot and fading out towards the top (canvas row 0 is the top)
    const beamTex = glowTex(32, 128, (u, v) => Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2), 1.6) * Math.pow(v, 1.8));
    const hover = this.hoverMesh = new THREE.Group();
    this.hoverGlow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), basic('#ffcf70', glowOpts(pointTex, { opacity: 0.95, depthTest: false })));
    this.hoverCore = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), basic('#fff6d8', { transparent: true, opacity: 0.95, depthTest: false, depthWrite: false, toneMapped: false }));
    this.hoverCore.position.y = 0.04;
    this.hoverBeam = new THREE.Group();
    const beamGeo = new THREE.PlaneGeometry(0.34, 1.7).translate(0, 0.85, 0);
    for (const a of [0, Math.PI / 2]) {
      const quad = new THREE.Mesh(beamGeo, basic('#ffd98a', glowOpts(beamTex, { opacity: 0.4 })));
      quad.rotation.y = a;
      quad.renderOrder = 5;
      this.hoverBeam.add(quad);
    }
    this.hoverGlow.renderOrder = 5; this.hoverCore.renderOrder = 6;
    hover.add(this.hoverGlow, this.hoverBeam, this.hoverCore);
    hover.frustumCulled = false;
    for (const m of hover.children) m.frustumCulled = false;
    this.hoverBeam.children.forEach((m) => { m.frustumCulled = false; });
    hover.visible = false;
    hover.name = 'Markers/Pointer';
    this.scene.add(hover);
    this.targetRing = new TargetRing(this.scene);
    // route being walked: a soft ribbon hugging the ground with pulses of light running along it, ending in a glow point
    const ribbonTex = glowTex(32, 64, (u, v) => Math.pow(Math.max(0, 1 - Math.abs(u - 0.5) * 2), 1.4) * (0.45 + 0.55 * Math.pow(v, 3))); // v: a short bright pulse trailing off behind it
    ribbonTex.wrapS = ribbonTex.wrapT = THREE.RepeatWrapping;
    this.ribbonTex = ribbonTex;
    const RIBBON_CAP = 1600;
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RIBBON_CAP * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    rg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(RIBBON_CAP * 2 * 2), 2).setUsage(THREE.DynamicDrawUsage));
    rg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(RIBBON_CAP * 2 * 4), 4).setUsage(THREE.DynamicDrawUsage));
    const idx = [];
    for (let i = 0; i < RIBBON_CAP - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    rg.setIndex(idx);
    rg.setDrawRange(0, 0);
    this.ribbonCap = RIBBON_CAP;
    // the way that is being chosen: a plain line on the ground, from the figure to the light of the pointer
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RIBBON_CAP * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    pg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(RIBBON_CAP * 2 * 4), 4).setUsage(THREE.DynamicDrawUsage));
    pg.setIndex(rg.index);
    this.pathLine = new THREE.Mesh(pg, basic('#ffffff', { vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    this.pathLine.frustumCulled = false; this.pathLine.renderOrder = 4; this.pathLine.visible = false;
    this.pathLine.name = 'Markers/Path';
    this.scene.add(this.pathLine);
    this.routeRibbon = new THREE.Mesh(rg, basic('#ffffff', glowOpts(ribbonTex, { vertexColors: true, opacity: 0.7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })));
    this.routeRibbon.frustumCulled = false; this.routeRibbon.renderOrder = 4; this.routeRibbon.visible = false;
    this.routeEnd = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), basic('#ffffff', glowOpts(pointTex, { opacity: 0.9, depthTest: false })));
    this.routeEnd.renderOrder = 4; this.routeEnd.visible = false;
    this.routeRibbon.name = this.routeEnd.name = 'Markers/Route';
    this.scene.add(this.routeRibbon, this.routeEnd);
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.035, 6, 28).rotateX(Math.PI / 2), basic('#ffd864'));
    this.ring.name = 'Markers/Active turn';
    this.scene.add(this.ring);
  }
  initParticles() {
    const N = 3000;
    this.parts = [];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('pcolor', new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(new Float32Array(N), 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(N), 1).setUsage(THREE.DynamicDrawUsage));
    this.pts = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: particleVertex, fragmentShader: particleFragment, transparent: true, depthWrite: false }));
    this.pts.frustumCulled = false;
    this.ptsCap = N;
    this.pts.name = 'Effects/Particles';
    this.scene.add(this.pts);
    cuttable(this.pts.material);
    this.fallCut.add(this.pts);
  }
  initDom() {
    const d = document.createElement('div');
    d.id = 'world-ui';
    this.cv.parentElement.insertBefore(d, this.cv.nextSibling);
    this.dom = d;
    this.plates = new Map();
    this.floats = [];
  }
  /** New level (new map): drop everything map-specific and rebuild. */
  /** Builds the world of the view's map at once: for a page that sets up its own world, and after a blast has brought a wall down. */
  resetWorld() {
    const from = frameCost.mark(), steps = this.buildWorld();
    while (!steps.next().done);
    frameCost.did('World built', from);
  }
  /** After `resetWorld()`, waits behind the loading screen for what comes later: shaders, effects, houses, trees and grass. */
  settleWorld() { this.startLoad(false); }
  /** Where the loading begins: the local player, or the middle of the view. */
  focusPoint() {
    const me = this.view.state?.entities[this.view.myEid];
    return me ? [hx(me.x, me.y), hz(me.x, me.y)] : [this.cam.x, this.cam.y];
  }
  /**
   * Loads the world behind the loading screen: the ground and all that is built on it over several frames if `build`, then the
   * things of the map near the player first, the shaders, and what is painted and grown in workers. Drawing starts once the shaders
   * are compiled; the screen goes once all of it stands and the frames are short.
   */
  startLoad(build) {
    this.loading?.cancel();
    const focus = this.focusPoint(), load = this.loading = new WorldLoader({ focus });
    prepareHouses(this); prepareTrees(this); // the painters begin in their workers now, while the ground is made
    this.drawing = false;
    if (build) { this.built = false; load.job(this.buildWorld(focus), 'Shaping the land'); }
    load.job(() => { this.built = true; this.lastScan = -Infinity; });
    load.job(function* () { do yield NEXT_FRAME; while (this.thingsLeft); }.call(this), 'Placing things');
    load.job(() => this.warm(), 'Preparing the light');
    load.job(() => {
      this.drawing = true;
      this.effectsReady ??= this.warmEffects();
      load.wait(this.effectsReady, 'Preparing the light');
      load.wait(housesStand(this, focus, NEAR_LOAD, true), 'Raising houses');
      load.wait(this.growWoods(), 'Growing trees');
      load.wait(this.bodies.ready(), 'Waking creatures');
      load.until(() => !this.land?.growing, 'Growing grass');
      load.until(() => !this.skyShade.busy, 'Preparing the light');
    });
    load.ready.then(() => { if (this.loading === load) this.loading = null; });
  }
  /**
   * Makes the world of the view's map, one piece for each step: a generator, which `rebuildWorld()` runs to the end at once and
   * `startLoad()` over several frames. Houses come one at a time, those near `focus` first.
   */
  *buildWorld(focus = null) {
    this.skyShade.touch(); // before the old world is freed
    this.water?.material.dispose();
    for (const roof of this.roofs || []) {
      for (const group of [roof.mesh, roof.upper, roof.stair, roof.ground]) if (group) { this.scene.remove(group); group.traverse((part) => { part.geometry?.dispose(); part.material?.dispose(); }); }
    }
    this.roofs = [];
    if (this.hallGroundWalls) { this.scene.remove(this.hallGroundWalls); this.hallGroundWalls.traverse((part) => { part.geometry?.dispose(); part.material?.dispose(); }); this.hallGroundWalls = null; }
    this.land?.dispose();
    this.land = null;
    for (const m of [this.ground, this.water]) if (m) { this.scene.remove(m); m.traverse((part) => part.geometry?.dispose()); }
    this.terrain?.geometry.dispose();
    this.terrain = this.ground = this.water = null;
    for (const r of this.creatures.values()) this.drop(r.g);
    for (const r of this.dyn.values()) this.drop(r.g);
    for (const pl of this.plates.values()) pl.d.remove();
    this.creatures.clear(); this.dyn.clear(); this.plates.clear(); this.rpos.clear();
    this.staticSig = this.surfSig = null; this.lastScan = -Infinity; this.lastOv = undefined; this.fireTiles = [];
    this.resetSurfaceHistory();
    this.poisonVents = [];
    this.bodies.renew();
    this.follow.reset();
    this.builtMap = this.view.map;
    this.wallRev = this.view.state.levelInfo?.wallRev || 0;
    const me = this.view.state.entities[this.view.myEid];
    if (me) { this.cam.x = hx(me.x, me.y); this.cam.y = hz(me.x, me.y); }
    // the playground names its scenery; a campaign level has the biome of the level
    const scenery = this.scenery || levelScenery(this.view.state);
    this.rig.sun.set(...sunWay(lightingOf(this.view.state).sun)).multiplyScalar(SUN_AWAY);
    this.clouds = null;
    yield* this.buildTerrain(scenery);
    this.sunShade.renew();
    if (focus) { this.growWoods(); yield 'Dressing the land'; } // the trees grow in workers while the rest is made
    this.land = dressBiome(this, scenery);
    this.deep = !!this.land?.air?.deep; // under solid rock nothing is lit by the sun but where it falls in, and the rock keeps its live shadow
    for (const m of [this.ground, this.hallGroundWalls]) m.traverse((part) => { if (part.isMesh) part.castShadow = this.deep || part.userData.hallWall === true; });
    this.sunShade.shadeAll(this.ground);
    this.skyShade.renew(scenery.biome);
    yield 'Raising houses';
    for (const house of nearFirst(planHouses(this), focus)) { house.make(); yield 'Raising houses'; }
    this.housesStand = housesStand(this);
  }
  /** Hands all that stands still and keeps the sky from other things to `to`, see SkyShade. */
  eachBlocker(to) {
    to.solid(this.terrain);
    this.land?.blockers?.(to);
    blockersOf(this, to);
  }
  /** Hands all whose shadow is baked to `to`, see SunShade. The stones of the land come from `land.sunStones`. */
  eachSunCaster(to) {
    if (!this.deep) to.solid(this.terrain);
    sunCastersOf(this, to);
  }
  /** Height of a tile's flat top (world units). */
  tileTop(map, x, y) {
    const t = map.tile(x, y);
    return map.el(x, y) * ELEV + (TERRAIN[t]?.h ?? 0) + (t === T.ROCKY ? hash(x, y, 9) * 0.1 : 0);
  }
  /**
   * The terrain is a fine regular lattice, unrelated to the hexes. Each lattice point blends the
   * heights and colours of the hexes around it with a smooth kernel that is exactly the tile's own
   * value at its centre and an even mix at shared edges and corners. Hills, slopes and cliffs follow
   * the simulation's elevation while the grid itself never shows. The mesh has a corner at every
   * lattice point where the ground has a shape and few where it is level (see ground.js).
   */
  *buildTerrain(scenery) {
    const map = this.view.map, W = map.W, H = map.H, N = W * H;
    const top = new Float32Array(N), cols = new Float32Array(N * 3), mtn = new Uint8Array(N);
    const look = scenery.biome?.look, stoneTone = look && rockTone(look), tint = new THREE.Color(); // bare rock is the same stone as the cliffs
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = map.idx(x, y), t = map.tile(x, y), h0 = hash(x, y, 9);
        top[i] = this.tileTop(map, x, y);
        mtn[i] = t === T.MOUNTAIN ? 1 : 0;
        const ready = TERRAIN[t] && isReady(tileKey(t));
        C.set(ready ? TERRAIN[t].color : PINK).multiplyScalar(t === T.MOUNTAIN || t === T.ROCKY || t === T.WALL ? 0.85 + h0 * 0.25 : 0.94 + h0 * 0.1);
        if (stoneTone && ready && (t === T.MOUNTAIN || t === T.ROCKY)) C.lerp(tint.copy(stoneTone).multiplyScalar(0.85 + h0 * 0.25), t === T.MOUNTAIN ? 1 : 0.6);
        if (ready && t === T.MOUNTAIN && map.el(x, y) >= 11) C.lerp(new THREE.Color('#e9edf0'), 0.4);
        if (ready && (t === T.GRASS || t === T.FOREST)) C.offsetHSL(-0.01 * Math.min(4, map.el(x, y)), 0, 0.012 * map.el(x, y)); // drier, lighter uplands
        cols.set([C.r, C.g, C.b], i * 3);
      }
    const aids = Object.values(this.view.state.entities || {}).filter((e) => [OBJECT.LEDGE, OBJECT.SCAFFOLD, OBJECT.BURNING_SCAFFOLD].includes(e.type)).map((e) => ({ x: hx(e.x, e.y), z: hz(e.x, e.y) }));
    // Water, mountains, what is built and the places where one climbs keep the height of their level, and so does the ground right beside them.
    const held = new Uint8Array(N), inside = (this.view.state.levelInfo?.buildings || []);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const t = map.tile(x, y), px = hx(x, y), pz = hz(x, y);
      if (t === T.MOUNTAIN) held[map.idx(x, y)] = 1;
      else if (TILES[t].water || t === T.LAVA || t === T.FLOOR || t === T.WALL) { held[map.idx(x, y)] = 1; for (const [a, b] of neighbors(x, y)) if (map.inb(a, b)) held[map.idx(a, b)] = 1; }
      else if (aids.some((e) => Math.hypot(e.x - px, e.z - pz) < 1.3) || inside.some((b) => px > b.ax - 0.6 && px < b.bx + 0.6 && pz > b.az - 0.6 && pz < b.bz + 0.6)) held[map.idx(x, y)] = 1;
    }
    easeSteps(map, held).forEach((up, i) => { top[i] += up * ELEV; });
    yield 'Shaping the land';
    // ---- lattice
    const S = this.lowPower ? LATTICE * 1.35 : LATTICE;
    const WX = (W + 1) * CELL, WZ = (H * ROW + 1) * CELL; // world extent
    const NX = Math.ceil(WX / S) + 1, NZ = Math.ceil(WZ / S) + 1;
    const LH = (this.lat = { S, NX, NZ, h: new Float32Array(NX * NZ) }).h;
    // the tiles' colours, what the painter must not paint over (rock, floor, wall) and where the road runs
    const { red, green, blue, stone: stony, road } = (this.lat.paint = Object.fromEntries(['red', 'green', 'blue', 'stone', 'road'].map((k) => [k, new Float32Array(NX * NZ)])));
    const sand = new Float32Array(NX * NZ), rugged = new Float32Array(NX * NZ); // where sand lies loose, and how far a point lies inside of a mountain
    // a campaign map is ringed by rock; the playground is an open plot, whose edge cells go on as they are
    const { clamp } = THREE.MathUtils, open = !!scenery.stage;
    for (let j = 0; j < NZ; j++)
      for (let i = 0; i < NX; i++) {
        const px = i * S, pz = j * S;
        const [cx, cy] = worldToHex(px, pz);
        let ws = 0, h = 0, r = 0, g = 0, b = 0, m = 0, ws0 = 0, h0 = 0, lo = 99, hi = -99, stone = 0, way = 0, loose = 0;
        // blend the cells within a metre so the grid never shows in the ground; where the
        // height jumps by a cliff, a tight kernel keeps the rock face steep instead of a soft mound
        // (every cell within a metre of the point: the point may lie anywhere in its own cell)
        for (const [tx, ty] of discTiles(cx, cy, 1 + HEX_R)) {
          const d2 = ((px - hx(tx, ty)) ** 2 + (pz - hz(tx, ty)) ** 2);
          if (d2 >= 1) continue;
          const w = (1 - d2) * (1 - d2);
          const k = map.inb(tx, ty) ? map.idx(tx, ty) : open ? map.idx(clamp(tx, 0, W - 1), clamp(ty, 0, H - 1)) : -1;
          const th = k >= 0 ? top[k] : 2.2, isM = k < 0 || mtn[k];
          ws += w; h += w * th; m += isM ? w : 0;
          const tile = k >= 0 ? map.tiles[k] : T.MOUNTAIN;
          if (tile === T.ROCKY || tile === T.MOUNTAIN || tile === T.WALL || tile === T.FLOOR) stone += w;
          else if (tile === T.DIRT) way += w;
          else if (tile === T.SAND) loose += w;
          if (k >= 0) { const e = map.elev[k]; if (e < lo) lo = e; if (e > hi) hi = e; }
          const d0 = d2 / 0.2;
          if (d0 < 1) { const w0 = (1 - d0) * (1 - d0); ws0 += w0; h0 += w0 * th; }
          if (k >= 0) { r += w * cols[k * 3]; g += w * cols[k * 3 + 1]; b += w * cols[k * 3 + 2]; } else { r += w * 0.4; g += w * 0.38; b += w * 0.35; }
        }
        if (!ws) { ws = 1; h = 0; }
        h /= ws; m /= ws;
        const cliff = Math.min(1, Math.max(0, hi - lo - 1.2));
        if (cliff && ws0) h += (h0 / ws0 - h) * cliff;
        // mountains get a rugged, peaky surface on top of their tile height
        if (m > 0) h += m * m * (0.4 + hash(i, j, 4) * 1.1);
        const n = (hash(i, j, 7) - 0.5) * 0.04;
        const vi = j * NX + i;
        LH[vi] = h;
        stony[vi] = stone / ws; road[vi] = way / ws; sand[vi] = loose / ws; rugged[vi] = m;
        red[vi] = r / ws + n; green[vi] = g / ws + n; blue[vi] = b / ws + n;
      }
    yield 'Shaping the land';
    // dunes: the playground ridges everything around its stage, a campaign map ridges its sand
    if (scenery.biome?.id === BIOME.DUNES) {
      const { stage } = scenery;
      part.dry?.shapeDunes(this.lat, scenery.seed, WATER_Y, stage
        ? (k, x, z) => THREE.MathUtils.smoothstep(Math.hypot(x - stage.x, z - stage.z), 2.7, 5.3)
        : (k) => sand[k]);
    }
    // the peaks of mountains stay jagged, and walls keep their place where one climbs
    roundWalls(this.lat, (k) => (rugged[k] > 0.1 || aids.some((e) => Math.hypot(e.x - (k % NX) * S, e.z - Math.floor(k / NX) * S) < 1.3) ? 0 : 1));
    smoothShores(this.lat, WATER_Y);
    if (scenery.falls) this.lat.falls = shapeFalls(this.lat, scenery.falls);
    const walls = wallRelief(this.lat, look, { aids, rugged, coarse: this.lowPower });
    yield 'Shaping the land';
    const { position, index, spots, normal } = groundMesh(this.lat, walls), geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
    const facing = new Float32Array(position.length); // for the paint of cliffs
    for (let k = 0; k < spots.length / 2; k++) facing.set(walls.facing(spots[k * 2], spots[k * 2 + 1]), k * 3);
    geo.setAttribute('groundWall', new THREE.BufferAttribute(facing, 3));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    geo.computeVertexNormals();
    for (let k = 0; k < normal.length; k += 3) if (normal[k + 1]) geo.attributes.normal.array.set(normal.subarray(k, k + 3), k);
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial()); // the biome painter gives it its look
    mesh.receiveShadow = true; mesh.castShadow = true;
    mesh.name = 'Ground/Ground';
    this.terrain = mesh;
    this.ground = open ? groundPieces(mesh) : mesh; // what stands in the scene
    this.scene.add(this.ground);
    // standing height at every hex centre, from the mesh itself
    this.hts = new Float32Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) this.hts[map.idx(x, y)] = this.gy(hx(x, y), hz(x, y));
    yield 'Building walls';
    // ---- walls and buildings (plants and ground paint come from the biome painter)
    for (const { key, mesh: pool, material } of this.sceneryMats) pool.material = isReady(key) ? material : MISSING;
    const wall = this.p.wall, seg = this.p.wallSeg;
    // walls: free geometry from the level (straight segments at any angle), not from the cells
    wall.begin(); seg.begin();
    const testHall = this.view.state.levelInfo?.buildings?.find((b) => b.splitLevel);
    this.hallGroundWalls = new THREE.Group(); this.hallGroundWalls.name = 'Buildings/Hall'; this.scene.add(this.hallGroundWalls);
    for (const [ax, az, bx, bz, h, th, ofHouse] of this.view.state.levelInfo?.walls || []) {
      if (ofHouse) continue; // models/houses.js draws the whole house
      const len = Math.hypot(bx - ax, bz - az);
      let lo = Infinity, hi = -Infinity;
      for (let k = 0; k <= 4; k++) { const g = this.gy(ax + ((bx - ax) * k) / 4, az + ((bz - az) * k) / 4); lo = Math.min(lo, g); hi = Math.max(hi, g); }
      const stone = C.set('#8a7f70').multiplyScalar(0.86 + hash(Math.round(ax * 7), Math.round(az * 7), 9) * 0.16).getHex();
      const isHall = testHall && [ax, bx].every((v) => v >= testHall.ax - .3 && v <= testHall.bx + .3) && [az, bz].every((v) => v >= testHall.az - .3 && v <= testHall.bz + .3);
      if (isHall) {
        const piece = new THREE.Mesh(new THREE.BoxGeometry(th, hi + 2.4 - lo + .4, len), new THREE.MeshLambertMaterial({color: stone}));
        piece.position.set((ax + bx) / 2, (lo + hi + 2.4 - .4) / 2, (az + bz) / 2); piece.rotation.y = Math.atan2(bx - ax, bz - az); piece.castShadow = true; piece.receiveShadow = true; piece.userData.hallWall = true; this.hallGroundWalls.add(piece);
        continue;
      }
      seg.add((ax + bx) / 2, lo - 0.4, (az + bz) / 2, th, hi + h - lo + 0.4, len, Math.atan2(bx - ax, bz - az), stone);
      for (const [px, pz] of [[ax, az], [bx, bz]]) wall.add(px, this.gy(px, pz) - 0.4, pz, th / 0.42, h + 0.4 + (hi - lo), th / 0.42, 0, stone);
    }
    wall.end(); seg.end();
    // Separate meshes let each client reveal only the building they occupy.
    for (const b of this.view.state.levelInfo?.buildings || []) {
      if (b.house) continue;
      const group = new THREE.Group(), width = b.bx - b.ax, depth = b.bz - b.az;
      group.name = 'Buildings/Roofs';
      const pitch = 0.42, slope = depth / 2 / Math.cos(pitch);
      for (const side of [-1, 1]) {
        const roof = new THREE.Mesh(new THREE.BoxGeometry(width + 0.5, 0.18, slope + 0.25), new THREE.MeshLambertMaterial({ color: b.splitLevel ? '#685954' : '#725044' }));
        roof.position.set(0, Math.sin(pitch) * slope / 2, side * depth / 4);
        roof.rotation.x = side * pitch;
        roof.castShadow = true;
        group.add(roof);
      }
      const x = (b.ax + b.bx) / 2, z = (b.az + b.bz) / 2;
      const base = this.gy(x, z);
      group.position.set(x, base + (b.splitLevel ? 4.8 : 1.65), z);
      group.rotation.y = -b.rot;
      this.scene.add(group);
      let upper = null, stair = null, ground = null;
      if (b.splitLevel) {
        ground = new THREE.Mesh(new THREE.BoxGeometry(width, .08, depth), new THREE.MeshLambertMaterial({ color: '#9e7447' }));
        ground.position.set(x, base + .04, z); ground.rotation.y = -b.rot; ground.receiveShadow = true;
        ground.name = 'Buildings/Hall';
        this.scene.add(ground);
        upper = new THREE.Group();
        upper.name = 'Buildings/Hall';
        const mat = new THREE.MeshLambertMaterial({ color: '#b88b54' });
        const wallMat = new THREE.MeshLambertMaterial({ color: '#b3a28b' });
        // The slab has an opening exactly over the flight (the stairs are plain ground that climbs up to it).
        const sg = stairGeom(this.view.state.levelInfo);
        const slabPart = (xa, xc, za, zc) => { if (xc - xa < 1e-3 || zc - za < 1e-3) return; const slab = new THREE.Mesh(new THREE.BoxGeometry(xc - xa, .18, zc - za), mat.clone()); slab.position.set((xa + xc) / 2, 2.31, (za + zc) / 2); slab.receiveShadow = true; upper.add(slab); };
        const hw = width / 2, hd = depth / 2;
        if (sg) {
          const ox0 = Math.max(-hw, sg.xb - x), ox1 = Math.min(hw, sg.xt - x), oz0 = Math.max(-hd, sg.sz - sg.hw - z), oz1 = Math.min(hd, sg.sz + sg.hw - z);
          slabPart(-hw, ox0, -hd, hd); slabPart(ox1, hw, -hd, hd); slabPart(ox0, ox1, -hd, oz0); slabPart(ox0, ox1, oz1, hd);
        } else slabPart(-hw, hw, -hd, hd);
        for (const [px, pz, sx, sz] of [[0,-depth/2,width,.2],[0,depth/2,width,.2],[-width/2,0,.2,depth],[width/2,0,.2,depth]]) {
          const wall = new THREE.Mesh(new THREE.BoxGeometry(sx, 2.4, sz), wallMat);
          wall.position.set(px, 3.6, pz); wall.userData.hallWall = true; upper.add(wall);
        }
        upper.position.set(x, base, z); upper.rotation.y = -b.rot; this.scene.add(upper);

      }
      if (!isReady('scenery:buildings')) for (const part of [group, upper, ground]) if (part) pinkOut(part);
      this.roofs.push({ mesh: group, b, upper, stair, ground, base });
    }
    // the biome painter gives the water its look; an open plot has it only where the ground lies below, or it would show past the edges
    const sea = new THREE.Box2(new THREE.Vector2(-20, -20), new THREE.Vector2(WX + 20, WZ + 20));
    if (open) {
      const at = new THREE.Vector2(), wet = new THREE.Box2();
      LH.forEach((h, vi) => { if (h < WATER_Y) wet.expandByPoint(at.set(vi % NX, Math.floor(vi / NX)).multiplyScalar(S)); });
      sea.min.set(0, 0); sea.max.set((NX - 1) * S, (NZ - 1) * S);
      if (!wet.isEmpty()) sea.intersect(wet.expandByScalar(S));
    }
    const { x: seaX, y: seaZ } = sea.getSize(new THREE.Vector2()), middle = sea.getCenter(new THREE.Vector2());
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(seaX, seaZ).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.86 })
    );
    water.position.set(middle.x, WATER_Y, middle.y);
    water.receiveShadow = true;
    water.name = 'Water/Water';
    this.scene.add(water);
    water.renderOrder = -5; // see-through, and under all else that is: shade on the ground, waterfalls, effects
    this.water = water;
    this.terrainBuilt = true;
  }
  /** Ground height at a hex centre. */
  th(x, y) {
    const m = this.view.map;
    return m.inb(x, y) && this.hts ? this.hts[m.idx(x, y)] ?? 0 : 0;
  }
  /** Height of the ground under an object: that of its cell, or of the exact spot where it stands. */
  footing(e) { return e.wx === undefined ? this.th(e.x, e.y) : this.gy(e.wx, e.wz); }
  /** Ground height at world position (wx, wz): exactly the terrain mesh's surface. */
  gy(wx, wz) {
    const L = this.lat;
    if (!L) return 0;
    const fx = Math.max(0, Math.min(L.NX - 1.001, wx / L.S)), fz = Math.max(0, Math.min(L.NZ - 1.001, wz / L.S));
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const a = L.h[j * L.NX + i], b = L.h[j * L.NX + i + 1], c = L.h[(j + 1) * L.NX + i], d = L.h[(j + 1) * L.NX + i + 1];
    // same split as the mesh: triangles (a, c, b) and (b, c, d)
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  /** The floor the local player stands on (what the camera shows). */
  myFloor() { return this.view.state?.entities[this.view.myEid]?.floor || 0; }
  /** Height of whatever is walked on at a world point, for the floor on view: upper floor, flight, water or ground. */
  surfAt(wx, wz) { return this.walkY(this.myFloor(), wx, wz) ?? Math.max(this.gy(wx, wz), WATER_Y); }
  hallBase() { return this.roofs?.find((r) => r.b.splitLevel)?.base; }
  /** Height of what is walked on above the ground at a world point: a bridge over lava or void, or the flight and the upper floor of the two-storey hall. Else null. */
  walkY(floor, wx, wz) {
    const deck = this.land?.deckAt?.(wx, wz);
    if (deck != null) return deck;
    const hall = this.roofs?.find((r) => r.b.splitLevel);
    if (!hall) return null;
    const g = stairGeom(this.view.state.levelInfo);
    if (g && onFlight(g, wx, wz)) return hall.base + rampH(g, wx);
    const b = hall.b;
    return floor === 1 && wx >= b.ax && wx <= b.bx && wz >= b.az && wz <= b.bz ? hall.base + 2.4 : null;
  }
  /** Where liquids and highlights lie on a tile. */
  surfTop(x, y) { return Math.max(this.th(x, y), WATER_Y); }
  surfY(x, y) { return this.surfTop(x, y) + 0.025; }

  /** Takes an object or a creature away and frees the shapes that only it had. Its materials may be in use elsewhere. */
  drop(group) {
    this.scene.remove(group);
    if (group.userData.statusBody) this.bodies.leave(group.userData.statusBody);
    group.userData.disposeRig?.();
    group.traverse(({ geometry }) => { if (geometry && !geometry.userData.shared) geometry.dispose(); });
  }

  // ------------------------------------------------------------ world objects
  scanObjects(S) {
    const map = this.view.map;
    const sig = [];
    const records = recordsOf(this, S);
    for (const e of records) if (e.kind === KIND.OBJECT && STATIC.has(e.type)) sig.push(e.id, e.type, e.picked ? 1 : 0, e.herb || '');
    const s = sig.join('|');
    if (s !== this.staticSig) { this.staticSig = s; this.rebuildStatic(S); }
    // dynamic (few, individually modelled). While the world loads, those near the player come first, a few each frame.
    const seen = new Set(), load = this.loading, until = load ? performance.now() + load.budget : Infinity;
    let made = 0;
    this.thingsLeft = false;
    for (const e of load ? nearFirst(records, load.focus, entPos) : records) {
      if (e.kind !== KIND.OBJECT || STATIC.has(e.type)) continue;
      seen.add(e.id);
      const open = e.type === OBJECT.EXIT ? this.exitOpen(S) : e.open;
      const frozen = FREEZES.has(e.type) && isReady('status:frozen') && !!(e.st?.frozen || S.surfaces[map.idx(e.x,e.y)]?.type === SURFACE.ICE);
      const key = [e.type, e.lit, e.liquid, e.locked, e.items?.[0]?.id, open].join('|');
      let r = this.dyn.get(e.id);
      if (r && r.key === key) {
        this.bodies.hold(r, e, frozen ? ICED : null);
        continue;
      }
      if (made++ && performance.now() > until) { this.thingsLeft = true; this.lastScan = -Infinity; continue; } // the next frame goes on
      if (r) this.drop(r.g);
      let climb = null;
      if (e.type === OBJECT.SCAFFOLD || e.type === OBJECT.BURNING_SCAFFOLD || e.type === OBJECT.LEDGE) {
        // face the highest neighbouring cell and reach up to it
        const map = this.view.map, base = this.th(e.x, e.y);
        let best = null;
        for (const [nx, ny] of neighbors(e.x, e.y)) if (map.inb(nx, ny) && (!best || this.th(nx, ny) > best[2])) best = [nx, ny, this.th(nx, ny)];
        climb = { h: Math.max(0.5, best[2] - base), yaw: Math.atan2(hx(best[0], best[1]) - hx(e.x, e.y), hz(best[0], best[1]) - hz(e.x, e.y)) };
      }
      const g = buildObject(e, open, climb, this);
      const { x, z } = posOf(e);
      g.position.set(x, e.type === OBJECT.VILLAGE_STAIRS ? this.hallBase() ?? this.th(e.x, e.y) : this.footing(e), z);
      // props of the simulation sit on their cell's centre; rotation and size are free
      if (climb) g.rotation.y = e.yaw ?? climb.yaw;
      else if (e.type !== OBJECT.EXIT && e.type !== OBJECT.VILLAGE_STAIRS) { g.rotation.y = yawOf(e, 5, Math.PI * 2); if (!isGoods(e.type)) g.scale.setScalar(0.92 + hash(e.x, e.y, 6) * 0.16); }
      else if (e.yaw !== undefined) g.rotation.y = e.yaw;
      g.userData.eid = e.id;
      g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      this.sunShade.shadeAll(g);
      g.name = named(GROUP.OBJECTS, OBJECTS[e.type]?.n || e.type);
      this.scene.add(g);
      this.dyn.set(e.id, { g, key, e });
      this.bodies.hold(this.dyn.get(e.id), e, frozen ? ICED : null);
    }
    for (const [id, r] of this.dyn) if (!seen.has(id)) { this.drop(r.g); this.dyn.delete(id); }
  }
  exitOpen(S) {
    const boss = S.levelInfo?.encounters.find((x) => x.boss);
    return !boss || !Object.values(S.entities).some((e) => e.kind === KIND.ENEMY && e.grp === boss.id && !e.dead);
  }
  rebuildStatic(S) {
    const p = this.p;
    for (const k of STILL_POOLS) p[k].begin();
    const look = (this.scenery || levelScenery(S)).biome?.look;
    for (const e of recordsOf(this, S)) if (e.kind === KIND.OBJECT && STATIC.has(e.type)) this.addStill(e, p, look);
    for (const k of STILL_POOLS) p[k].end();
    this.growWoods();
  }
  /** Draws the trees as their records say. Returns a promise for the moment when all of them stand. */
  growWoods() { return syncWoods(this, recordsOf(this, this.view.state)); }
  /** Adds the instances of one still object to the pools `p`. */
  addStill(e, p, look) {
    const { x, z } = posOf(e), y = this.footing(e), h = hash(e.x, e.y, 77), h2 = hash(e.x, e.y, 78);
    if (!isReady(`object:${e.type}`)) p.missing.add(x, y, z, 1, 1, 1, 0, null, e.id);
    else STATIC_PROPS[e.type](e, { p, look, x, y, z, h, h2, s: 0.85 + h * 0.45, tree: isTree(e.type) && treeSize(this, e) });
  }
  /** The box round one still object, which has no mesh of its own to measure. */
  stillBounds(e) {
    const box = new THREE.Box3(), part = new THREE.Box3(), pools = {};
    for (const k of STILL_POOLS) {
      const { geometry } = this.p[k].mesh;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      pools[k] = { add: (...at) => box.union(part.copy(geometry.boundingBox).applyMatrix4(poolMatrix(...at))) };
    }
    this.addStill(e, pools);
    return box;
  }
  /** One decal-layer item [x, y, colour, opacity, fill] for a surface cell. */
  surfItem(x, y, s) {
    return [x, y, C.set(s.type === SURFACE.FIRE ? '#e2440c' : s.type === SURFACE.OIL && s.c ? '#ffffff' : SURFACES[s.type].color).offsetHSL(0, 0, (hash(x, y, 31) - 0.5) * 0.05).getHex(), s.type === SURFACE.FIRE ? 1 : s.type === SURFACE.POISON ? Math.min(0.8, SURFACES.poison.opacity * (s.m ? 0.8 : 1) * (0.55 + 0.45 * (s.pw ?? 1))) : SURFACES[s.type].opacity, (s.f ?? 1) * (DRYING.has(s.type) ? Math.min(1, 0.3 + (0.7 * s.t) / 1.5) : 1)]; // stronger poison shows darker, diluted poison fades; the last element is how full the cell is (outline)
  }
  /** Forget what the surfaces looked like (new level, new showroom scene): the next rebuild shows them as they are. */
  resetSurfaceHistory() { this.groundRev++; this.prevSurf = null; this.trans.clear(); this.fireGrow.clear(); this.born.clear(); this.surfSig = null; }
  /**
   * Compares the surfaces with the last rebuild and starts a live transition for every cell that froze, caught fire
   * or got rained on, so the change runs as a front instead of a swap. Returns nothing; fills this.trans.
   */
  startTransitions(S) {
    const now = performance.now(), map = this.view.map;
    if (!this.prevSurf || !this.liveTransitions) { this.trans.clear(); return; }
    for (const [k, rec] of this.trans) if (S.surfaces[k]?.type !== rec.to) this.trans.delete(k); // changed again: drop it
    const changes = diffSurfaces(this.prevSurf, S.surfaces).filter((c) => !this.trans.has(c.tile));
    if (!changes.length || changes.length > MAX_ANIMATED) return;
    this.reactLog = this.reactLog.filter((r) => now - r.t < 3000);
    const origins = this.reactLog.filter((r) => r.reaction === REACTION.FREEZE).map((r) => [r.x, r.y]);
    for (const [k, p] of planTransitions(changes, { W: map.W, origins, dist: (x, y, ox, oy) => dist(x, y, ox, oy) / CELL, pos: (x, y) => [hx(x, y), hz(x, y)], hash })) {
      this.trans.set(k, { ...p, to: S.surfaces[k].type, t0: now });
      this.born.delete(k); // the transition owns this cell's fade
    }
  }

  rebuildSurfaces(S) {
    const map = this.view.map;
    const per = {}, elec = [], waterCharge = [], missing = [];
    this.startTransitions(S);
    const seen = new Map();
    this.p.steam.begin(); this.p.smoke.begin(); this.p.iceChips.begin();
    this.fireTiles = [];
    this.poisonVents = [];
    for (const [k, s] of Object.entries(S.surfaces)) {
      const x = k % map.W, y = (k / map.W) | 0, sy = this.surfY(x, y), wx = hx(x, y), wz = hz(x, y);
      if (this.surf[s.type]) seen.set(+k, { type: s.type, s: { ...s } });
      if (!SURFACES[s.type] || !isReady(`surface:${s.type}`)) { missing.push([x, y, PINK, 1, 1]); continue; }
      if (s.type === SURFACE.SMOKE) {
        for (let i = 0; i < 2; i++) this.p.smoke.add(wx + (hash(x, y, i) - 0.5) * 0.3, sy + 0.3 + i * 0.4, wz + (hash(x, y, i + 3) - 0.5) * 0.3, 0.75 + i * 0.2, 0.7, 0.75 + i * 0.2, hash(x, y, i + 7) * 6);
      } else if (s.type === SURFACE.STEAM) {
        if ((x + y) % 2 === 0) this.p.steam.add(wx + (hash(x, y, 1) - 0.5) * 0.3, sy + 0.4, wz + (hash(x, y, 3) - 0.5) * 0.3, 1, 0.8, 1);
      } else if (this.surf[s.type] && !(s.type === SURFACE.WATER && s.e && map.tiles[k] === T.SHALLOW)) (per[s.type] ||= []).push(this.surfItem(x, y, s)); // stronger poison shows darker, diluted poison fades; the last element is how full the cell is (outline)
      if (s.e && (s.type === SURFACE.WATER || s.type === SURFACE.BLOOD)) waterCharge.push([x, y, '#ffffff', 1, (s.f ?? 1) * Math.min(1, 0.3 + (0.7 * s.t) / 1.5)]); // same fill as the liquid under it, so the charge shares its outline
      else if (s.e && s.type === SURFACE.STEAM) waterCharge.push([x, y, '#ffffff', 1, STEAM_CHARGE_FILL]); // a charged cloud: the same arcs, a little smaller than a puddle
      else if (s.e) elec.push([x, y, '#8065ff', 1]);
      if (s.type === SURFACE.ICE && !this.trans.has(+k)) { // (a freezing cell gets its splinters when the front has passed)
        // Cluster small tilted splinters only along exposed banks.
        for (const [nx,nz] of neighbors(x,y)) {
          if (map.inb(nx,nz) && S.surfaces[map.idx(nx,nz)]?.type === SURFACE.ICE) continue;
          const seed = hash(nx+x,nz+y,87);
          if (seed < 0.69) continue;
          const dx = hx(nx,nz)-wx, dz = hz(nx,nz)-wz;
          for (let j=0;j<(this.lowPower ? 2 : 3);j++) {
            const px = wx+0.32*dx+0.13*(j-1)*dz;
            const pz = wz+0.32*dz-0.13*(j-1)*dx;
            const h = 0.056+0.13*hash(nx+x,nz+y,j+12);
            this.p.iceChips.add(px,Math.max(this.gy(px,pz),WATER_Y)+0.01,pz,
              0.045,h,0.034,Math.atan2(dx,dz),null,0.42+0.24*j,0.45*(j-1));
          }
        }
      }
      if (s.type === SURFACE.POISON) {
        const count = this.lowPower ? 1 : 1 + Math.floor(1.75*hash(x,y,62));
        for (let i=0; i<count; i++) {
          const angle = hash(x,y,64)*6.28+i*2.4;
          const radius = CELL*(0.05+0.17*hash(x,y,65+i));
          const px = wx+radius*Math.cos(angle), pz = wz+radius*Math.sin(angle);
          this.poisonVents.push([px,Math.max(this.gy(px,pz),WATER_Y)+0.036,pz,hash(x,y,70+i),CELL*0.41-radius]);
        }
      }
      if (s.type === SURFACE.FIRE) {
        let adjacent = 0;
        for (const [nx, ny] of neighbors(x, y)) {
          if (map.inb(nx, ny) && S.surfaces[map.idx(nx, ny)]?.type === SURFACE.FIRE) adjacent++;
        }
        const width = adjacent ? .82 + .36 * hash(x, y, 9) : 1.08;
        const height = adjacent ? .62 + .07 * adjacent : 1;
        this.fireTiles.push([wx, this.surfTop(x, y), wz, width, height, hash(x, y, 5) * 6.28, +k]);
      }
    }
    const ground = [];
    for (const [k, g] of Object.entries(S.ground || {})) {
      const x = k % map.W, y = (k / map.W) | 0, look = GROUND_LOOKS[g.type];
      if (!look || !isReady(`ground:${g.type}`)) missing.push([x, y, PINK, 1, 1]);
      // swamp gas is hidden: it is spread over whole bogs, and a field texture that wide would blur every other decal
      else if (!look.hidden) ground.push([x, y, C.set(look.color).offsetHSL(0, 0, (hash(x, y, 41) - 0.5) * 0.06).getHex(), look.opacity]);
    }
    ground.length ? this.groundL.set(ground) : this.groundL.clear();
    missing.length ? this.missingL.set(missing) : this.missingL.clear();
    this.prevSurf = seen;
    // the old surface stays under a transition and fades out while the new one fades in
    for (const [k, rec] of this.trans) if (rec.from && this.surf[rec.from.type]) (per[rec.from.type] ||= []).push(this.surfItem(k % map.W, (k / map.W) | 0, rec.from));
    for (const [type, layer] of Object.entries(this.surf)) per[type] ? layer.set(per[type]) : layer.clear();
    waterCharge.length ? this.chargedWater.set(waterCharge) : this.chargedWater.clear();
    const t0 = performance.now();
    for (const [k, s] of Object.entries(S.surfaces)) if (s.h !== undefined && !this.born.has(+k) && !this.trans.has(+k) && this.surf[s.type]) this.born.set(+k, { t0, delay: s.h, type: s.type });
    this.fadeSpills(S, t0);
    elec.length ? this.elec.set(elec) : this.elec.clear();
    this.p.steam.end(); this.p.smoke.end(); this.p.iceChips.end();
    this.land?.cover?.(S);
  }

  /** A creeping spill appears hop by hop: each new cell waits for its turn (`delay`), then fades in. */
  fadeSpills(S, now) {
    this.fireGrow.clear();
    if (!this.born.size && !this.trans.size) return;
    const per = {};
    for (const [k, b] of this.born) {
      const s = S.surfaces[k];
      if (!s || s.type !== b.type || !this.surf[s.type]) { this.born.delete(k); continue; } // gone, or turned into something else (a slick that caught fire is fire at once)
      const u = Math.min(1, Math.max(0, (now - b.t0 - b.delay) / SPILL_FADE_MS));
      (per[s.type] ||= new Map()).set(k, u * u * (3 - 2 * u));
      if (u >= 1) this.born.delete(k);
    }
    // live transitions: the new surface fades in, the old one (kept as a ghost by rebuildSurfaces) fades out
    const clock = performance.now(), finished = [];
    for (const [k, r] of this.trans) {
      const u = transitionProgress(r, clock);
      (per[r.to] ||= new Map()).set(k, u);
      if (r.from) (per[r.from.type] ||= new Map()).set(k, 1 - u);
      if (r.kind === CHANGE.IGNITE && u < 1) this.fireGrow.set(k, u);
      if (u >= 1) finished.push(k);
    }
    for (const [type, f] of Object.entries(per)) this.surf[type].fade(f);
    // The next scan rebuilds the surfaces without the ghosts, which are fully faded by now. The cells of a shower or a freeze finish one by
    // one, so rebuilding for each of them at once would do it on almost every frame.
    if (finished.length) { for (const k of finished) this.trans.delete(k); this.surfSig = null; }
    if (per.water || per.blood) this.chargedWater.fade(new Map([...(per.water || []), ...(per.blood || [])])); // the charge swells with the liquid it lies on
  }

  // ------------------------------------------------------------ creatures
  updateCreatures(S, t, dt) {
    this.p.snow.begin();
    const seen = new Set();
    const tx = this.cam.x, ty = this.cam.y;
    const active = S.combat?.active;
    let ringAt = null;
    const metre = this.size.height * this.camera.projectionMatrix.elements[5] / 2; // pixels of a metre at a distance of one
    for (const e of recordsOf(this, S)) {
      if (e.kind !== KIND.PLAYER && e.kind !== KIND.ENEMY && e.kind !== KIND.NPC) continue;
      const p = this.rpos.get(e.id) || posOf(e);
      if (Math.abs(p.x - tx) > 45 || Math.abs(p.z - ty) > 45) continue;
      seen.add(e.id);
      const key = [e.type, e.cls, e.color, e.eq?.weapon?.id, e.eq?.offhand?.id].join('|');
      let r = this.creatures.get(e.id);
      if (!r || r.key !== key) {
        if (r) this.drop(r.g);
        r = buildCreature(e, this.lowPower);
        r.key = key;
        r.g.userData.eid = e.id;
        r.g.name = named(GROUP.CREATURES, (e.kind === KIND.ENEMY ? ENEMIES[e.type]?.n : e.name) || e.type);
        r.y = this.gy(p.x, p.z);
        r.face = yawOf(e, 3, 6);
        this.sunShade.shadeAll(r.g);
        this.scene.add(r.g);
        this.creatures.set(e.id, r);
        this.bodies.meet(e, r);
      }
      r.e = e; // the simulation may have replaced the record
      const gx = p.x, gz = p.z;
      const ground = this.walkY(e.floor || 0, gx, gz) ?? Math.max(this.gy(gx, gz), r.float ? WATER_Y : -9);
      r.y += (ground - r.y) * Math.min(1, dt * 16);
      const mdx = gx - r.g.position.x, mdz = gz - r.g.position.z, speed = p.speed || 0;
      if (e.yaw != null) r.face = e.yaw;
      else if (speed > 0.4 && !p.thrown && !windingUp(r, t * 1000) && (mdx || mdz)) r.face = Math.atan2(mdx, mdz);
      [r.g.rotation.y, r.turning] = springAngle(r.g.rotation.y, r.turning || 0, r.face, 0.16, dt);
      r.g.position.set(gx, r.y, gz);
      const lying = e.dead || e.downed;
      r.inner.rotation.z += ((lying ? Math.PI / 2 : 0) - r.inner.rotation.z) * Math.min(1, dt * 6);
      const far = isStill(this, gx, gz), still = far || r.g.userData.statusBody?.still;
      if (still && !lying) r.inner.position.y = r.float ? 0.35 : 0; // it cannot move
      else r.inner.position.y = lying ? 0.2 : r.float ? 0.35 + Math.sin(t * 2.5 + e.x) * 0.12 : r.animate ? 0 : Math.abs(Math.sin(t * 9)) * 0.06 * Math.min(1, speed / 2); // it hops as fast as it goes
      if (r.squash && !still) r.inner.scale.set(1 + Math.sin(t * 4) * 0.06, 1 - Math.sin(t * 4) * 0.06, 1 + Math.sin(t * 4) * 0.06);
      pose(r, t * 1000, !lying && !still);
      this.bodies.hold(r, e, lying ? null : e.st);
      if (!far || !r.posed) { r.animate?.(e, t); r.posed = true; } // the first pose also puts the gear into the hands
      r.detail?.(metre * r.inner.scale.x / this.camera.position.distanceTo(r.g.position));
      if (r.g.userData.statusBody) r.g.userData.statusBody.under = S.surfaces[this.view.map.idx(e.x, e.y)]?.type;
      if (!lying && e.st) this.missingMotes(r, e.st, t);
      if (e.id === active && !e.dead) ringAt = [gx, r.y, gz];
    }
    this.p.snow.end();
    for (const [id, r] of this.creatures) if (!seen.has(id)) { this.drop(r.g); this.creatures.delete(id); }
    this.ring.visible = !!ringAt;
    if (ringAt) { this.ring.position.set(ringAt[0], ringAt[1] + 0.04, ringAt[2]); const s = 1 + Math.sin(t * 6) * 0.08; this.ring.scale.set(s, 1, s); }
  }

  /** A turning pink gem over a creature for every status it has that cannot be drawn. */
  missingMotes(r, st, t) {
    const { x, y, z } = r.g.position;
    let n = 0;
    for (const [name, on] of Object.entries(st)) {
      if (!on || (STATUS_HANDLED.includes(name) && isReady(`status:${name}`))) continue;
      this.p.snow.add(x, y + r.h + 0.2 + n++ * 0.22, z, 0.09, 0.09, 0.09, t * 3, PINK);
    }
  }

  updateLiquids(S, t, dl) {
    const { bubbles, ripples } = this.p;
    for (const layer of [this.surf.poison,this.surf.oil]) {
      const uniforms = layer.mesh.material.uniforms;
      uniforms.time.value = t;
      uniforms.daylight.value = dl;
    }
    bubbles.begin();
    ripples.begin();
    this.bodies.liquids();
    for (const [x,y,z,seed,limit] of this.poisonVents) {
      if (Math.abs(x-this.cam.x)<32 && Math.abs(z-this.cam.y)<32) bubbleCycle(bubbles,ripples,x,y,z,seed,limit,isStill(this,x,z) ? 0 : t);
    }
    bubbles.end();
    ripples.end();
  }

  // ------------------------------------------------------------ dynamic flames & lights
  updateFlames(S, t, houseFires) {
    const fl = this.p.flame;
    fl.begin();
    const near = (x, y) => Math.abs(hx(x, y) - this.cam.x) < 32 && Math.abs(hz(x, y) - this.cam.y) < 32;
    const uniforms = fl.mesh.material.uniforms;
    uniforms.seconds.value = t;
    uniforms.transparency.value = this.effects.transparency ?? 0.4;
    uniforms.opacityScale.value = this.effects.density;
    uniforms.brightness.value = this.effects.brightness;
    this.surf.fire.mesh.material.uniforms.strength.value = this.effects.scorch;
    // Scale each volume and its embers about their local base. At zero the
    // showroom hides the mesh, so keep its inverse transform nonsingular.
    const power = this.effects.intensity || 1;
    // Ease above normal so full power reaches 4/3 height without stretching the tips.
    const excess = Math.max(0, power - 1);
    const heightScale = power <= 1 ? power : 1 + excess / (1 + 2 * excess);
    const flame = (x, y, z, s, i) => fl.add(x, y, z, s, s * heightScale, s, i * 2.4);
    const lightCands = [];
    for (const [wx, sy, wz, scale, height, angle, tile] of this.fireTiles) {
      if (Math.abs(wx - this.cam.x) >= 32 || Math.abs(wz - this.cam.y) >= 32) continue;
      const growth = this.flameGrowth?.(wx,wz) ?? this.fireGrow.get(tile) ?? 1;
      if (growth < 0.001) continue;
      const width = scale * Math.sqrt(growth);
      fl.add(wx, sy, wz, width, height * heightScale * growth, width, angle);
      lightCands.push([wx, sy + 0.44 * growth, wz, 1.2 * growth]);
    }
    // Surface flames occupy the first instances, before props and creatures.
    uniforms.groundCount.value = fl.n;
    for (const e of recordsOf(this, S)) {
      const model = e.kind === KIND.OBJECT ? this.dyn.get(e.id) : this.creatures.get(e.id), shine = model && (model.glow || model.g.userData.glow);
      if (shine && model.g.visible && near(e.x, e.y)) { const at = model.g.position; lightCands.push([at.x, at.y + shine.y, at.z, shine.strength, e.id, shine]); }
      if (e.kind === KIND.OBJECT) {
        if ((e.type === OBJECT.BURNING_TREE || e.type === OBJECT.BURNING_SCAFFOLD) && near(e.x, e.y)) {
          const y = this.footing(e), { x: wx, z: wz } = posOf(e), k = e.type === OBJECT.BURNING_TREE ? Math.min(4, treeSize(this, e).high / 1.8) : 1; // a tall tree burns higher up, to where its crown begins
          for (let i = 0; i < 4; i++) flame(wx - 0.25 + hash(e.x, e.y, i) * 0.5, y + (e.type === OBJECT.BURNING_TREE ? 0.1 + i * 0.25 : 0.5 + hash(e.x, e.y, i + 2) * 0.7) * k, wz - 0.25 + hash(e.x, e.y, i + 4) * 0.5, 1.05, i);
          lightCands.push([wx, y + 1.2 * k, wz, 1.4]);
        } else if ((e.type === OBJECT.CAMPFIRE || e.type === OBJECT.FORGE) && e.lit && near(e.x, e.y)) {
          const y = this.footing(e) + (e.type === OBJECT.FORGE ? 0.32 : 0.08), { x: wx, z: wz } = posOf(e);
          flame(wx, y, wz, e.type === OBJECT.FORGE ? 0.5 : 0.95, 0);
          lightCands.push([wx, y + 0.6, wz, 1.3]);
        }
      } else if (e.eq?.offhand?.id === ITEM.LIT_TORCH && !e.dead && this.creatures.has(e.id)) {
        const r = this.creatures.get(e.id);
        r.torch.updateWorldMatrix(true, false);
        V.set(0, 0.3, 0).applyMatrix4(r.torch.matrixWorld);
        flame(V.x, V.y, V.z, 0.32, 1);
        lightCands.push([V.x, V.y + 0.3, V.z, 1.1, e.id]);
      }
    }
    this.bodies.flames(heightScale, lightCands);
    // fires and lamps that belong to houses: { x, y, z, light, flame }, with either strength left out
    for (const h of houseFires) {
      if (Math.abs(h.x - this.cam.x) >= 32 || Math.abs(h.z - this.cam.y) >= 32) continue;
      if (h.flame) flame(h.x, h.y, h.z, h.flame, 0);
      if (h.light) lightCands.push([h.x, h.y + (h.flame ? 0.4 : 0), h.z, h.light]);
    }
    fl.end();
    // assign point lights to nearest distinct sources
    if (this.flameGrowth || t - (this.lightT || 0) > 0.3) {
      this.lightT = t;
      lightCands.sort((a, b) => Math.hypot(a[0] - this.cam.x, a[2] - this.cam.y) - Math.hypot(b[0] - this.cam.x, b[2] - this.cam.y));
      const chosen = [];
      for (const c of lightCands) { if (chosen.length >= this.lights.length) break; if (chosen.every((o) => Math.hypot(o[0] - c[0], o[2] - c[2]) > 2.5)) chosen.push(c); }
      this.lightSrc = chosen;
    }
    this.lights.forEach((l, i) => {
      const c = this.lightSrc?.[i];
      if (!c) { l.intensity = 0; return; }
      const shine = c[5], carrier = c[4] && (this.creatures.get(c[4]) || this.dyn.get(c[4]));
      l.color.copy(shine ? shine.color : FIRELIGHT); l.distance = shine ? shine.reach : 8;
      if (shine) {
        if (carrier) l.position.set(carrier.g.position.x + shine.x, carrier.g.position.y + shine.y, carrier.g.position.z + shine.z);
        l.intensity = carrier ? shine.strength : 0;
        return;
      }
      if (carrier) l.position.copy(V.set(-0.3, 1.25, 0.12).applyEuler(carrier.g.rotation).add(carrier.g.position));
      else l.position.set(c[0], c[1], c[2]);
      const at = isStill(this, l.position.x, l.position.z) ? 0 : t; // the light of a still flame does not flicker
      l.intensity = (4 + Math.sin(at * 13 + i) * 0.8 + Math.sin(at * 7.3 + i * 2) * 0.6 + Math.sin(at * 23.7 + i) * 0.3) * c[3] * this.effects.fireLight;
    });
    const water = this.chargedWater.mesh.material.uniforms;
    water.time.value = t;
    water.glow.value = this.effects.glow;
    // electricity flicker
    this.elec.mesh.material.opacity = 0.16 + 0.14 * (1 + Math.sin(t * 15));
  }

  // ------------------------------------------------------------ overlays
  /**
   * overlay: { range: { x, y, r, los, light }, aoe: { x, y, r }, valid, path, from, reach }
   *   range  a circle of r metres around cell (x, y); shaded by light, dimmed where there is no line of sight
   *   aoe    the circle (radius r metres) an effect would cover
   *   area   where the creature on cell (x, y) can walk: walkArea() of gameplay/walking.js, on the map that it names
   *   floor  (x, z) => height of a floor that lies above the ground there, or null; for `area`, `ground` and `path`
   *   ground what the algorithm takes every cell for: walkGround() of gameplay/walking.js
   *   path   waypoints from `from` (world x, z), drawn as a white line that ends at the light of the pointer
   */
  updateOverlay() {
    const ov = this.overlay;
    if (ov !== this.lastOv || this.pickPt !== this.lastPick) this.drawPath(ov);
    this.lastPick = this.pickPt;
    this.areaL.work();
    if (ov === this.lastOv) return;
    this.lastOv = ov;
    const map = this.view.map;
    const top = (wx, wz) => Math.max(this.surfAt(wx, wz), ov.floor?.(wx, wz) ?? -Infinity);
    const ground = ov?.ground || null;
    if (ground !== this.lastGround) {
      this.lastGround = ground;
      if (ground) this.walkGrid.set(ground, top, { geometry: this.terrain.geometry, height: (wx, wz) => this.gy(wx, wz) }); else this.walkGrid.clear();
    }
    const rg = ov?.range || null;
    if (rg !== this.lastRange) { // the range circle only changes with the caster, not with the pointer
      this.lastRange = rg;
      if (!rg) this.rangeL.clear();
      else {
        const L = rg.light ? lightMap(this.view.state, map) : null, index = this.view.index;
        const palette = ['#2a3cff', '#8a94b8', '#fff2c0'];
        this.rangeL.set({
          x: hx(rg.x, rg.y), z: hz(rg.x, rg.y), radius: rg.r,
          shade: (wx, wz) => {
            const [cx, cy] = worldToHex(wx, wz);
            if (!map.inb(cx, cy) || !map.tilePass(cx, cy)) return null;
            const seen = !rg.los || !index || losPoint(map, index, rg.x, rg.y, wx, wz);
            return { c: L ? palette[L[map.idx(cx, cy)]] : '#ffffff', a: seen ? 0.34 : 0 };
          },
          rim: '#ffffff',
        });
      }
    }
    const ar = ov?.area || null;
    if (ar !== this.lastArea) { // the movement area only changes with the creature, its points and the others around it
      this.lastArea = ar;
      if (!ar) this.areaL.clear();
      else {
        this.areaL.set(ar, () => ({ ...areaEdge(ar), top }));
      }
    }
    if (ov?.aoe) this.aoeL.set({ x: hx(ov.aoe.x, ov.aoe.y), z: hz(ov.aoe.x, ov.aoe.y), radius: ov.aoe.r, edge: 0.3, shade: () => ({ c: ov.valid === false ? '#ff4040' : '#ffc850', a: 0.5 }), rim: ov.valid === false ? '#ff6060' : '#ffd878' });
    else this.aoeL.clear();
  }
  /** Builds an `overlay.area` that will be wanted soon, so that it shows at once. */
  prepareArea(area) { if (area && !this.lastArea) this.areaL.prepare(area, () => areaEdge(area)); }
  /** Lays the line of `overlay.path` on the ground. Only when the way or the pointer has changed. */
  drawPath(ov) {
    const line = this.pathLine;
    line.visible = !!(ov?.path?.length && ov.from);
    if (!line.visible) return;
    const pts = [ov.from, ...ov.path.map((w) => [w[2] ?? hx(w[0], w[1]), w[3] ?? hz(w[0], w[1])])], last = ov.path[ov.path.length - 1];
    if (this.pickPt) { // the way goes to the middle of the cell, and the line to where in the cell one points
      const [x, y] = worldToHex(...this.pickPt);
      if (x === last[0] && y === last[1]) pts[pts.length - 1] = this.pickPt;
    }
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const HALF = 0.045, n = Math.min(this.ribbonCap - 1, Math.max(1, Math.ceil(total / 0.1))), S = [];
    for (let k = 0, i = 1, along = 0; k <= n; k++) {
      const d = total * k / n;
      let len = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      while (i < pts.length - 1 && along + len < d) { along += len; i++; len = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); }
      const f = len ? Math.min(1, (d - along) / len) : 1;
      S.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f, d]);
    }
    const { position, color } = line.geometry.attributes, height = (x, z) => Math.max(this.surfAt(x, z), ov.floor?.(x, z) ?? -Infinity) + 0.05;
    S.forEach(([x, z, d], k) => {
      const a = S[Math.max(0, k - 1)], b = S[Math.min(n, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = -(b[1] - a[1]) / l * HALF, v = (b[0] - a[0]) / l * HALF;
      position.array.set([x + u, height(x + u, z + v), z + v, x - u, height(x - u, z - v), z - v], k * 6);
      const seen = Math.min(1, d / 0.5); // it begins under the feet
      color.array.set([1, 1, 1, seen, 1, 1, 1, seen], k * 8);
    });
    uploadFirst(position, (n + 1) * 2); uploadFirst(color, (n + 1) * 2);
    line.geometry.setDrawRange(0, n * 6);
  }

  /** Adds the way to `focus` to the place of the camera, a little more of it with each frame. */
  glideCamera(dt, dist) {
    const g = this.glide, { cam, focus } = this;
    if (focus) {
      const k = g.share ? 1 - Math.exp(-dt * 5) : 1;
      g.x += (focus.x - g.x) * k; g.z += (focus.z - g.z) * k; g.cover += (focus.cover - g.cover) * k;
    }
    g.share = Math.max(0, Math.min(1, g.share + (focus ? dt : -dt) / 0.7));
    if (!g.share) { g.dx = g.dz = 0; return; }
    // Where the ray through the middle of the free part of the picture meets the ground, as seen from where the camera is aimed.
    const down = cam.pitch - Math.atan(g.cover * Math.tan(this.camera.fov * Math.PI / 360));
    const ahead = dist * (Math.sin(cam.pitch) / Math.tan(Math.max(0.12, down)) - Math.cos(cam.pitch)), s = g.share * g.share * (3 - 2 * g.share);
    g.dx = (g.x + Math.sin(cam.yaw) * ahead - cam.x) * s; g.dz = (g.z + Math.cos(cam.yaw) * ahead - cam.y) * s;
    cam.x += g.dx; cam.y += g.dz;
  }
  /** Is the world point (a character standing at ground x, z) inside the visible part of the screen? */
  onScreen(p) {
    V.set(p.x, this.surfAt(p.x, p.z) + 0.9, p.z).project(this.camera);
    return V.z < 1 && Math.abs(V.x) < 0.92 && Math.abs(V.y) < 0.86;
  }
  /**
   * The route the selected character is walking, from where he is drawn now to the end of it: the corners the
   * simulation still has ahead (`route`), preceded by the points his drawn figure has yet to reach. Corners are
   * rounded off like the ease of his movement and drawn as dots that stay put on the ground, so they are
   * used up as he passes rather than crawling along with him.
   */
  /** Gives parts of a marker the colours of the light at a cell. `[mesh, part]` says which of its colours each has. */
  toneMarker(of, x, y, now, parts) {
    if (of.x === x && of.y === y && now - of.at < 250) return; // a torch may come by
    of.x = x; of.y = y; of.at = now;
    const tone = MARKER[lightAt(this.view.state, this.view.map, x, y)];
    if (of.tone === tone) return;
    of.tone = tone;
    for (const [{ material }, part] of parts) { material.color.set(tone[part]); if (part !== 'core') material.blending = tone.blending; }
  }
  updateRoute(me) {
    const hide = () => { this.routeRibbon.visible = this.routeEnd.visible = false; };
    const p = me?.route && this.rpos.get(me.id);
    if (!p) return hide();
    const pts = [[p.x, p.z]];
    const push = (x, z) => { const l = pts[pts.length - 1]; if (Math.hypot(x - l[0], z - l[1]) > 0.04) pts.push([x, z]); };
    for (const [x, z] of p.trail) push(x, z);
    push(p.cx, p.cz);
    for (const [x, z] of p.q) push(x, z);
    for (const [x, z] of me.route) push(x, z);
    if (pts.length < 2) return hide();
    // Round the corners with a quadratic curve, as wide as the ease of the real movement but never wider than the room there is:
    // every point of a curve must keep the clearance the pathfinder gives its straight legs (a body's width from walls, on
    // walkable ground, outside other creatures), or that corner stays sharp. A taut route bends round its obstacles, so
    // cutting a corner is exactly what could carry the curve into one.
    const map = this.view.map, index = this.view.index, walk = me.floor ? null : map.nav?.walk;
    const clear = (x, z) => {
      if (wallClearance(map, x, z) < BODY_R) return false;
      const [cx, cy] = worldToHex(x, z);
      if (!map.inb(cx, cy)) return false;
      if (walk && !walk[map.idx(cx, cy)]) return false;
      return !index || !crowded(map, index, cx, cy, me);
    };
    const line = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i], [cx, cz] = pts[i + 1];
      const l1 = Math.hypot(ax - bx, az - bz), l2 = Math.hypot(cx - bx, cz - bz);
      let curve = null;
      for (const want of [0.5, 0.35, 0.22, 0.12]) {
        const r = Math.min(want, l1 / 2, l2 / 2);
        const x0 = bx + ((ax - bx) / l1) * r, z0 = bz + ((az - bz) / l1) * r, x2 = bx + ((cx - bx) / l2) * r, z2 = bz + ((cz - bz) / l2) * r, c = [];
        for (let k = 0; k <= 6; k++) { const u = k / 6, w = 1 - u; c.push([w * w * x0 + 2 * w * u * bx + u * u * x2, w * w * z0 + 2 * w * u * bz + u * u * z2]); }
        if (c.every(([x, z]) => clear(x, z))) { curve = c; break; }
      }
      if (curve) line.push(...curve); else line.push([bx, bz]); // no room to round it: the corner stays
    }
    line.push(pts[pts.length - 1]);
    // sample every 0.2 m counted back from the destination (so the shape holds still while he walks), then lay a ribbon along the samples
    const step = 0.2, S = [];
    let total = 0;
    for (let i = 1; i < line.length; i++) total += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    const cum = new Float32Array(line.length); // distance from the end of each line point
    for (let i = line.length - 2; i >= 0; i--) cum[i] = cum[i + 1] + Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
    for (let d = 0, i = line.length - 1; d <= total + 1e-6 && S.length < this.ribbonCap; d += step) {
      while (i > 0 && cum[i - 1] < d) i--; // line[i-1]..line[i] holds distance d
      const [bx, bz] = line[i], [ax, az] = line[Math.max(0, i - 1)], len = Math.max(1e-6, cum[Math.max(0, i - 1)] - cum[i]), f = Math.min(1, Math.max(0, (d - cum[i]) / len));
      S.push({ x: bx + (ax - bx) * f, z: bz + (az - bz) * f, d });
    }
    if (S.length < 2) return hide();
    const g = this.routeRibbon.geometry, pos = g.attributes.position.array, uv = g.attributes.uv.array, col = g.attributes.color.array;
    const half = 0.15; // ribbon half-width
    for (let k = 0; k < S.length; k++) {
      const a = S[Math.max(0, k - 1)], b = S[Math.min(S.length - 1, k + 1)];
      let tx = b.x - a.x, tz = b.z - a.z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const nx = -tz * half, nz = tx * half, c = S[k];
      pos.set([c.x + nx, this.surfAt(c.x + nx, c.z + nz) + 0.07, c.z + nz, c.x - nx, this.surfAt(c.x - nx, c.z - nz) + 0.07, c.z - nz], k * 6);
      uv.set([0, c.d * 0.8, 1, c.d * 0.8], k * 4);
      const fromStart = total - c.d, alpha = Math.min(1, fromStart / 0.9); // starts invisible under his feet
      col.set([1, 1, 1, alpha, 1, 1, 1, alpha], k * 8);
    }
    g.attributes.position.needsUpdate = g.attributes.uv.needsUpdate = g.attributes.color.needsUpdate = true;
    g.setDrawRange(0, (S.length - 1) * 6);
    g.boundingSphere = null;
    this.ribbonTex.offset.y = (performance.now() / 1000) * 0.9 % 1; // the pulses run towards the destination
    this.routeRibbon.visible = true;
    const [ex, ez] = pts[pts.length - 1], pulse = 1 + Math.sin(performance.now() / 1000 * 4) * 0.1;
    this.routeEnd.visible = true;
    this.routeEnd.position.set(ex, this.surfAt(ex, ez) + 0.07, ez);
    this.routeEnd.scale.set(0.75 * pulse, 1, 0.75 * pulse);
  }

  // ------------------------------------------------------------ picking
  screenToTile(sx, sy) {
    const map = this.view.map;
    if (!map || !this.terrainBuilt) return [0, 0];
    const rect = this.cv.getBoundingClientRect();
    const nd = new THREE.Vector2(((sx - rect.left) / rect.width) * 2 - 1, -((sy - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(nd, this.camera);
    const objs = [...this.pickPools.map((p) => p.mesh), ...[...this.creatures.values()].map((r) => r.g), ...[...this.dyn.values()].map((r) => r.g)];
    const hits = this.raycaster.intersectObjects(objs, true);
    for (const h of hits) {
      if (h.instanceId != null) {
        const pool = this.pickPools.find((p) => p.mesh === h.object);
        const id = pool?.ids[h.instanceId];
        const e = id && this.view.state.entities[id];
        if (e) return [e.x, e.y];
      } else {
        let o = h.object;
        while (o && o.userData.eid == null) o = o.parent;
        const e = o && (this.view.state.entities[o.userData.eid] || recordsOf(this, this.view.state).find((c) => c.id === o.userData.eid));
        if (e && e.type !== OBJECT.VILLAGE_STAIRS) return [e.x, e.y]; // the stairs are ground: aim at the step, not the prop
      }
    }
    // march the ray over the height field (ground or water surface, whichever is higher), then refine
    const { origin: o, direction: d } = this.raycaster.ray;
    const player = this.view.state.entities[this.view.myEid];
    const above = (t) => {
      const x = o.x + d.x * t, z = o.z + d.z * t;
      return o.y + d.y * t - (this.walkY(player?.floor || 0, x, z) ?? Math.max(this.land?.seenAt?.(x, z, this.camera) ?? this.gy(x, z), WATER_Y));
    };
    let t0 = 0, t1 = 0;
    for (let t = 0.5; t < 250; t += 0.25) { if (above(t) <= 0) { t1 = t; break; } t0 = t; }
    if (!t1) { t1 = Math.max(0, (WATER_Y - o.y) / d.y); t0 = t1; }
    for (let k = 0; k < 12 && t1 - t0 > 1e-3; k++) { const m = (t0 + t1) / 2; if (above(m) > 0) t0 = m; else t1 = m; }
    const px = o.x + d.x * t1, pz = o.z + d.z * t1;
    this.pickPt = [px, pz];
    const slight = this.pickSlight(t1);
    if (slight) return [slight.x, slight.y];
    // pointing near a creature's feet counts as pointing at the creature (bodies are wider than a cell)
    let best = null, bd = 0.5;
    for (const [id, r] of this.creatures) {
      const e = this.view.state.entities[id] || r.e; // or it was made by the page, see world-models.js
      if (!e || e.dead) continue;
      const dd = Math.hypot(r.g.position.x - px, r.g.position.z - pz);
      if (dd < bd) { bd = dd; best = e; }
    }
    if (best) return [best.x, best.y];
    const sg = stairGeom(this.view.state.levelInfo);
    if (sg && onFlight(sg, px, pz)) return worldToHex(px, sg.sz); // a step: the flight is walked along its one row of cells
    return worldToHex(px, pz);
  }
  /** The nearest thing on the ray, before `far`, that a ray slips past too easily or that has no mesh to hit: a trunk, a bush, a campfire, the gap between two legs. */
  pickSlight(far) {
    const { ray } = this.raycaster;
    let best = null;
    const meet = (e, x, y, z, half, high) => {
      BOX.min.set(x - half, y, z - half); BOX.max.set(x + half, y + high, z + half);
      const d = ray.intersectBox(BOX, PLACE) ? PLACE.distanceTo(ray.origin) : Infinity;
      if (d < far) { far = d; best = e; }
    };
    for (const e of recordsOf(this, this.view.state)) if (e.kind === KIND.OBJECT && e.type in SLIGHT) { const { x, z } = posOf(e); meet(e, x, this.footing(e), z, ...SLIGHT[e.type]); }
    for (const { g, e, h } of this.creatures.values()) if (!e.dead && !e.downed) meet(e, g.position.x, g.position.y, g.position.z, 0.18, h * 0.8);
    return best;
  }
  /** What one points at on a cell, or null: the same that a click there would act on. `kind` is one of TARGET. */
  targetAt(x, y) {
    const { index, map, state, myEid } = this.view, here = index ? index.at.get(map.idx(x, y)) || [] : recordsOf(this, state).filter((o) => o.x === x && o.y === y);
    const e = here.length ? topTarget(here.filter((o) => o.id !== myEid)) : null;
    return e && { id: e.id, kind: targetOf(e) };
  }
  /** Draws the ring round `target`, and returns whether there is one. */
  updateTarget(dt) {
    const e = this.target != null && (this.view.state.entities[this.target] || recordsOf(this, this.view.state).find((o) => o.id === this.target)), kind = e && targetOf(e);
    if (!kind) { this.targetRing.hide(); return false; }
    const being = this.creatures.get(e.id), model = being || this.dyn.get(e.id), at = V.copy(model?.g.position || PLACE.set(posOf(e).x, 0, posOf(e).z)), lying = being && (e.dead || e.downed);
    if (lying) at.add(PLACE.set(-Math.sin(being.inner.rotation.z) * being.h / 2, 0, 0).applyAxisAngle(UP, being.g.rotation.y)); // the middle of the body, also while it falls
    const { x, z } = at;
    const metre = this.size.height * this.camera.projectionMatrix.elements[5] / 2;
    this.targetRing.show(e.id + (model?.key || e.type) + !!lying, x, z, () => being ? beingReach(being, lying) : model ? footReach(model.g) : isTree(e.type) ? treeReach(treeSize(this, e)) : boxReach(this.stillBounds(e)),
      TARGETS[kind].color, V.set(x, this.surfAt(x, z), z).distanceTo(this.camera.position) / metre, dt, this.ringTop ??= (wx, wz) => Math.max(this.surfAt(wx, wz), this.overlay?.floor?.(wx, wz) ?? -Infinity));
    return true;
  }
  /** Tile → CSS pixel position. */
  tileToScreen(x, y, lift = 0.5) {
    const wx = hx(x, y), wz = hz(x, y);
    V.set(wx, (this.walkY(this.myFloor(), wx, wz) ?? this.th(x, y)) + lift, wz).project(this.camera);
    const rect = this.cv.getBoundingClientRect();
    return [rect.left + (V.x + 1) / 2 * rect.width, rect.top + (1 - V.y) / 2 * rect.height, V.z < 1];
  }

  // ------------------------------------------------------------ effects
  clearFx() {
    this.parts.length = 0;
    this.chargedWater.mesh.material.uniforms.strike.value = -10;
    for (const f of this.fx) this.releaseFx(f);
    this.fx.length = this.due.length = 0;
    for (const r of this.creatures.values()) endMotion(r);
    this.flash.intensity = 0;
    this.flashOwner = null;
  }
  releaseFx({obj}) {
    if (!obj) return;
    obj.removeFromParent();
    obj.traverse(o => {
      this.fallCut.remove(o);
      if (o.isInstancedMesh) o.dispose();
      o.geometry?.dispose();
      if (o.material && !this.keepProgram(o)) o.material.dispose?.();
    });
  }
  /** three.js drops a shader program with its last material and links it again on the next cast,
   *  which can stall a frame. Keep one drawn material of each kind alive. */
  keepProgram({ material }) {
    const programs = this.gl.properties.get(material).programs; // by their settings; undefined for a material that was never drawn
    let keep = false;
    for (const program of programs?.values() || []) {
      if (!this.keptFx.has(program)) this.keptFx.set(program, material);
      keep ||= this.keptFx.get(program) === material;
    }
    return keep;
  }
  frostFx(f, W, add, ray) { // frost beam / nova: the shader cast from vfx/frost.js
    const origin = ray ? W(f.fx,f.fy,0.8) : W(f.x,f.y,0.045);
    const target = ray ? W(f.tx,f.ty,0.56) : null;
    const cast = frostCast(origin,target,f.r);
    this.flashAt(target || origin,'#93eaff',4*this.effects.flash);
    add(cast.mesh,ray ? 480 : 710,cast.update);
  }
  /** Runs something once the frames reach the time `at`, in ms; it gets that time. `by` is whose ability it belongs to. */
  later(at, run, by) { this.due.push({ at, run, by }); }
  /** Runs what still waits for the ability of `by`, now that it has landed: run(now, true). */
  hurry(by, now) {
    const late = this.due.filter((d) => d.by === by);
    if (!late.length) return;
    this.due = this.due.filter((d) => d.by !== by);
    for (const { run } of late) run(now, true);
  }
  runDue(now) {
    for (let i = 0; i < this.due.length;) {
      if (this.due[i].at > now) { i++; continue; }
      const [{ at, run }] = this.due.splice(i, 1);
      run(at);
    }
  }
  /** The middle of a cell in the world, as [x, z]. */
  spot(x, y) { return [hx(x, y), hz(x, y)]; }
  addFx(f, now = performance.now()) { // the showroom drives its own clock
    if (STAGES[f.type]) return STAGES[f.type](this, f, now);
    if (f.type === FX.HIT && f.to != null) recoil(this, f, now);
    const W = (x, y, lift = 0.8) => new THREE.Vector3(hx(x, y), Math.max(this.th(x, y), WATER_Y) + lift, hz(x, y));
    const add = (obj, dur, upd) => { if (obj) { obj.name = named(GROUP.EFFECTS, [f.element, f.reaction || f.type].filter(Boolean).join(' ')); this.scene.add(obj); obj.traverse((o) => { if (o.material && o.renderOrder > -2) { cuttable(o.material); this.fallCut.add(o); } }); } this.fx.push({ obj, t0: now, dur, upd }); };
    // Element-keyed visuals: ELEMENT_FX[element][kind] where kind is the fx type ('beam', 'boom') or, for rules-layer
    // reactions ({type:'react'}), the reaction name. Unknown combinations fall through to the generic FX of that type.
    if (f.type === FX.REACT && f.reaction === REACTION.FREEZE) this.reactLog.push({ reaction: REACTION.FREEZE, x: f.x, y: f.y, t: performance.now() });
    const kind = f.type === FX.REACT ? f.reaction : f.type;
    const own = f.element ? ELEMENT_FX[f.element]?.[kind] : null;
    if (!isReady(own || f.type === FX.REACT ? `fx:${f.element}.${kind}` : `fx:${f.type}`)) return this.missingFx(f, W, add);
    if (own && own.call(this, f, { W, add, now }) !== false) return;
    if (f.type === FX.REACT) return this.addFx({ ...f, type: f.as || FX.PUFF, element: undefined }, now);
    if (!FX_HANDLERS[f.type]) return this.missingFx(f, W, add);
    FX_HANDLERS[f.type].call(this, f, { W, add, now });
  }
  /**
   * Links the shaders of every effect in the background, once, so that the first blast, bolt or freeze of a session does not stop the
   * picture for it. Each handler runs on a stand-in for the renderer that keeps what it makes and has no light, particles or text.
   * Returns a promise.
   */
  async warmEffects() {
    const tile = [1, 1], none = () => {}, { map, state } = this.view, uniforms = { center: { value: new THREE.Vector2() }, strike: { value: 0 } };
    const stage = Object.assign(Object.create(this), {
      fx: [], reactLog: [], scene: { add: none }, chargedWater: { mesh: { material: { uniforms } } },
      particle: none, flashAt: none, addFloat: none, showBanner: none, flashOwner: null, lastScan: 0, shake: 0,
      view: { ...this.view, state: { ...state, surfaces: { [map.idx(...tile)]: { type: SURFACE.WATER } } } }, // a bolt into water has a spray of its own
    });
    const cast = { x: 1, y: 1, fx: 3, fy: 3, tx: 1, ty: 1, r: 1, p: 0, c: '#ffffff', tiles: [tile, [2, 1]] };
    for (const type of Object.keys(FX_HANDLERS)) stage.addFx({ ...cast, type });
    for (const [element, kinds] of Object.entries(ELEMENT_FX)) for (const kind of Object.keys(kinds)) {
      const cause = kind === FX.BEAM || kind === FX.BOOM ? { type: kind } : { type: FX.REACT, reaction: kind };
      for (const variant of element === ELEMENT.EXPLOSION ? [ELEMENT.FIRE, ELEMENT.POISON] : [undefined]) stage.addFx({ ...cast, ...cause, element, variant });
    }
    const made = stage.fx.filter((f) => f.obj), group = new THREE.Group().add(...made.map((f) => f.obj));
    this.gl.initTexture(fractureMap());
    try { await Promise.all([this.warm(), this.warm(group)]); } finally { for (const f of made) this.releaseFx(f); } // keepProgram() holds on to one of each kind
  }
  /** A pink gem where an effect without a handler was asked for. */
  missingFx(f, W, add) {
    const [x, y] = f.x != null ? [f.x, f.y] : f.tx != null ? [f.tx, f.ty] : f.tiles?.[0] || [];
    if (x == null) return console.warn('No render handler for effect', f.type);
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.4), missingMaterial({ transparent: true, depthWrite: false }));
    m.position.copy(W(x, y, 0.7));
    add(m, 900, (k) => { m.material.opacity = 1 - k * k; m.rotation.y = k * 6; m.scale.setScalar(0.8 + (f.r || 0) * 0.5 + k * 0.5); });
  }
  flashAt(v, color, intensity) { this.flashOwner = null; this.flash.position.copy(v).add(new THREE.Vector3(0, 0.6, 0)); this.flash.color.set(color); this.flash.intensity = intensity; }
  particle(pos, color, spread, life, vy, size, grav = -1.2) {
    if (this.parts.length >= this.ptsCap) return;
    const a = Math.random() * Math.PI * 2, sp = Math.random() * spread;
    this.parts.push({ p: pos, v: new THREE.Vector3(Math.cos(a) * sp, vy * (0.5 + Math.random() * 0.5), Math.sin(a) * sp), c: new THREE.Color(color), life, t: 0, size, grav });
  }
  updateParticles(dt) {
    const g = this.pts.geometry, P = g.attributes.position, Cc = g.attributes.pcolor, Sz = g.attributes.size, A = g.attributes.alpha;
    let n = 0;
    this.parts = this.parts.filter((q) => (q.t += dt) < q.life);
    for (const q of this.parts) {
      q.v.y += q.grav * dt;
      q.p.addScaledVector(q.v, dt);
      P.setXYZ(n, q.p.x, q.p.y, q.p.z); Cc.setXYZ(n, q.c.r, q.c.g, q.c.b); Sz.setX(n, q.size * 0.01); A.setX(n, 1 - q.t / q.life);
      n++;
    }
    // Drawing no particles would still be a draw call. The first one builds the shader, so that no blast has to wait for it.
    this.pts.visible = n > 0 || !this.gl.properties.get(this.pts.material).currentProgram;
    g.setDrawRange(0, n);
    for (const a of [P, Cc, Sz, A]) uploadFirst(a, n);
  }
  addFloat(f) {
    const d = document.createElement('div');
    d.className = 'wfloat';
    d.textContent = f.text;
    d.style.color = f.c || '#fff';
    this.dom.appendChild(d);
    this.floats.push({ d, x: hx(f.x, f.y), y: hz(f.x, f.y), t0: performance.now(), jitter: (Math.random() - 0.5) * 0.4 });
  }
  showBanner(text) {
    const b = document.createElement('div');
    b.className = 'wbanner ' + (text === 'Victory' ? 'win' : text === 'Defeated' ? 'lose' : '');
    b.textContent = text;
    this.dom.appendChild(b);
    setTimeout(() => b.remove(), 2000);
  }

  // ------------------------------------------------------------ DOM nameplates
  updatePlates(S) {
    const seen = new Set(), { width, height } = this.size;
    const myId = this.view.myEid;
    for (const [id, r] of this.creatures) {
      const e = S.entities[id];
      if (!e || e.dead) continue;
      const p = r.g.position;
      if (Math.abs(p.x - this.cam.x) > 22 / Math.min(1, this.cam.zoom) || Math.abs(p.z - this.cam.y) > 22 / Math.min(1, this.cam.zoom)) continue;
      V.set(p.x, r.y + r.h + 0.25, p.z).project(this.camera);
      if (V.z > 1 || Math.abs(V.x) > 1.1 || Math.abs(V.y) > 1.1) continue;
      seen.add(id);
      let pl = this.plates.get(id);
      if (!pl) { pl = { d: document.createElement('div'), key: '' }; pl.d.className = 'plate'; this.dom.appendChild(pl.d); this.plates.set(id, pl); }
      const key = [e.hp, e.maxHp, JSON.stringify(e.st || {}), e.downed, e.online, e.name, id === myId].join('|');
      if (key !== pl.key) {
        pl.key = key;
        const isP = e.kind === KIND.PLAYER, npc = e.kind === KIND.NPC;
        pl.d.className = 'plate ' + (isP ? 'pl' : npc ? 'np' : 'en') + (id === myId ? ' me' : '');
        pl.d.innerHTML = (isP || npc || ENEMIES[e.type]?.boss ? `<b>${esc(e.name)}${isP && !e.online ? ' (offline)' : ''}${e.downed ? ' — DOWN' : ''}</b>` : '') +
          (e.maxHp == null ? '' : `<i><s style="width:${(100 * Math.max(0, e.hp)) / e.maxHp}%"></s></i>`) +
          `<span>${Object.keys(e.st || {}).map((s) => `<em style="background:${STATUS[s]?.c || PINK}"></em>`).join('')}</span>`;
      }
      pl.d.style.transform = `translate(${((V.x + 1) / 2) * width}px, ${((1 - V.y) / 2) * height}px) translate(-50%, -100%)`;
    }
    for (const [id, pl] of this.plates) if (!seen.has(id)) { pl.d.remove(); this.plates.delete(id); }
    const now = performance.now();
    this.floats = this.floats.filter((f) => {
      const age = (now - f.t0) / 1000;
      if (age > 1.4) { f.d.remove(); return false; }
      V.set(f.x + f.jitter, this.surfAt(f.x, f.y) + 1.4 + age * 0.9, f.y).project(this.camera);
      f.d.style.transform = `translate(${((V.x + 1) / 2) * width}px, ${((1 - V.y) / 2) * height}px) translate(-50%, -50%)`;
      f.d.style.opacity = Math.min(1, 2 * (1.4 - age));
      return true;
    });
  }

  // ------------------------------------------------------------ smooth movement
  /**
   * The simulation moves creatures along straight legs and reports where they stand (`wx`, `wz`), plus the corners they turned at since the
   * last report (`tr`), in uneven 10 Hz bursts. See stride.js for how a figure is drawn between them.
   */
  moveCreatures(S, dt) {
    for (const e of Object.values(S.entities)) {
      if (e.kind === KIND.OBJECT) continue;
      const [tx, tz] = entPos(e);
      const p = this.rpos.get(e.id);
      if (!p) { this.rpos.set(e.id, standing(tx, tz)); continue; }
      const pace = 1000 / (S.combat?.order.includes(e.id) ? WALK.fight : WALK.free); // metres per second, as the host walks it
      report(p, tx, tz, e.tr, pace);
      stride(p, pace, dt);
    }
  }

  /** Is the drawn figure of a creature still on its way to where the simulation has it? It arrives a moment later. */
  isWalking(id) {
    const p = this.rpos.get(id);
    return !!p && (p.q.length > 0 || Math.hypot(p.cx - p.x, p.cz - p.z) > 0.03);
  }

  // ------------------------------------------------------------ main frame
  /**
   * Compile the shaders of everything in `object` before it is drawn, side by side and away from the page. The first frame
   * would compile them one after another and stand still meanwhile. Returns a promise.
   */
  warm(object = this.scene, scene = this.scene) {
    // Like compileAsync() of three, which never ends if a material is disposed of while it waits.
    const left = this.gl.compile(object, this.camera, scene);
    return new Promise(done => {
      const look = () => {
        for (const m of left) if (this.gl.properties.get(m).currentProgram?.isReady() !== false) left.delete(m);
        if (left.size) setTimeout(look, 10); else done();
      };
      look();
    });
  }
  frame(dt, now) {
    const v = this.view;
    if (!v.state || !v.map) return;
    if (v.map !== this.builtMap && v.map !== this.loadingMap) { // nothing goes on from one level to the next
      this.clearFx();
      this.loadingMap = v.map;
      if (this.staged) this.startLoad(true); else this.resetWorld();
    } else if (this.built && (v.state.levelInfo?.wallRev || 0) !== (this.wallRev || 0)) this.resetWorld(); // a blast has brought a wall down
    this.loading?.frame();
    if (!this.built) return; // the ground is still being made
    const S = v.state, t = now / 1000;
    frameCost.stage(STAGE.CREATURES);
    this.moveCreatures(S, dt);
    frameCost.stage(STAGE.REST);
    // Hide the roof only for the local player inside its rotated footprint.
    const me = S.entities[v.myEid];
    if (me) {
      const p = this.rpos.get(me.id) || posOf(me);
      for (const { mesh, b, upper, stair, ground } of this.roofs || []) {
        const dx = p.x - (b.ax + b.bx) / 2, dz = p.z - (b.az + b.bz) / 2;
        const c = Math.cos(b.rot), s = Math.sin(b.rot);
        const u = dx * c + dz * s, w = -dx * s + dz * c;
        const inside = Math.abs(u) < (b.bx - b.ax) / 2 && Math.abs(w) < (b.bz - b.az) / 2;
        mesh.visible = !inside;
        if (upper) upper.visible = !inside || me.floor === 1; // the walls of the floor below always stay
        if (ground) ground.visible = !(inside && me.floor === 1);
        if (stair) stair.visible = inside && !me.floor;
      }
    }
    this.cam.x -= this.glide.dx; this.cam.y -= this.glide.dz; // follow from where the camera would be without `focus`
    if (me) {
      const who = whoseView(S, me, this.follow.id), p = this.rpos.get(who.id) || posOf(who), panning = performance.now() - (this.lastPanAt ?? -Infinity) < 600;
      this.follow.update(this.cam, { id: who.id, x: p.x, z: p.z }, dt, { panning, seen: !this.follow.look || this.onScreen(p), own: who === me, zoom: this.cam.zoom });
    }
    const dist = 17 / this.cam.zoom;
    this.glideCamera(dt, dist);
    const gt = (this.land?.footAt?.(this.cam.x, this.cam.y) ?? this.surfAt(this.cam.x, this.cam.y)) * 0.8 + (this.cam.focusHeight ?? 0.3);
    this.camH = this.camH == null || Math.abs(gt - this.camH) > 6 ? gt : this.camH + (gt - this.camH) * Math.min(1, dt * 3);
    const ty = this.camH;
    const cp = Math.cos(this.cam.pitch);
    let sx = 0, sy = 0;
    if (this.shake > 0.005) { sx = Math.sin(t * 47) * this.shake * 0.4; sy = Math.sin(t * 61 + 1) * this.shake * 0.4; this.shake *= Math.exp(-dt * 6); } else this.shake = 0; // it sways and dies away
    this.camera.position.set(this.cam.x + Math.sin(this.cam.yaw) * cp * dist + sx, ty + Math.sin(this.cam.pitch) * dist + sy, this.cam.y + Math.cos(this.cam.yaw) * cp * dist);
    this.camera.lookAt(this.cam.x + sx, ty, this.cam.y);
    this.camera.updateMatrixWorld();
    frameCost.stage(STAGE.LAND);
    this.land?.update?.(this.camera); // grow what has come into view
    frameCost.stage(STAGE.REST);
    // Cut away walls facing the camera only while the selected character is inside.
    // Re-evaluate each frame so rotating the camera reveals the correct sides.
    const hall = this.roofs?.find((r) => r.b.splitLevel);
    if (hall) {
      const p = me && (this.rpos.get(me.id) || posOf(me)), b = hall.b;
      const inside = !!p && p.x > b.ax && p.x < b.bx && p.z > b.az && p.z < b.bz;
      const cx = (b.ax + b.bx) / 2, cz = (b.az + b.bz) / 2;
      const camX = this.camera.position.x - cx, camZ = this.camera.position.z - cz;
      const front = (dx, dz) => Math.abs(dx / (b.bx - b.ax)) > Math.abs(dz / (b.bz - b.az)) ? dx * camX > 0 : dz * camZ > 0;
      const upstairs = inside && me.floor === 1;
      for (const wall of this.hallGroundWalls?.children || []) wall.visible = !inside || upstairs || !front(wall.position.x - cx, wall.position.z - cz);
      if (hall.upper) for (const wall of hall.upper.children) if (wall.userData.hallWall) wall.visible = !inside || !front(wall.position.x, wall.position.z);
      for (const { g, e } of this.dyn.values()) {
        const x = hx(e.x, e.y), z = hz(e.x, e.y);
        const inHall = x > b.ax && x < b.bx && z > b.az && z < b.bz;
        g.visible = e.type === OBJECT.VILLAGE_STAIRS || !(upstairs && inHall && (e.floor || 0) === 0);
      }
    }
    const off = Math.max(1, dist / 34); // from zoom .5 outwards the fog and the shadows reach further, as more of the land is in view
    const air = this.land?.air, haze = off * (air?.haze ?? 1); // the mood of the biome, see data/palettes.js
    this.scene.fog.near = dist + 6 * haze; this.scene.fog.far = dist + 42 * haze;
    this.sun.target.position.set(this.cam.x, 0, this.cam.y);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.rig.sun, off);
    // The map lies around what the camera looks at. Whoever moves the camera need not know that.
    if (!this.shadedFrom.equals(this.sun.position)) { this.shadedFrom.copy(this.sun.position); this.gl.shadowMap.needsUpdate = true; }
    const reach = (this.shadowReach ?? 26) * off, box = this.sun.shadow.camera;
    if (box.right !== reach) { Object.assign(box, { left: -reach, right: reach, top: reach, bottom: -reach, far: 100 * off }); box.updateProjectionMatrix(); this.gl.shadowMap.needsUpdate = true; }
    // combat mood
    const inCombat = !!S.combat;
    this.cv.parentElement.classList.toggle('in-combat', inCombat);
    const light = air?.deep ? LIGHTING.cave : lightingOf(S), dl = light.day; // underground it is always as dark as its palette says
    const sky = new THREE.Color(light.sky);
    if (inCombat) sky.lerp(C.set('#a39a96'), dl);
    if (air) sky.set(air.sky).multiplyScalar(0.3 + 0.7 * dl);
    this.scene.background.lerp(sky, air === this.mood ? Math.min(1, dt * 2) : 1); // another land has its sky at once
    this.mood = air;
    this.scene.fog.color.copy(this.scene.background);
    const over = !air?.deep && SUNLESS[weatherAt(S)] || OPEN_SKY, clouds = this.clouds ??= { ...over }; // they draw up slowly, but a new world has them at once
    for (const part of ['sun', 'fill']) clouds[part] += (over[part] - clouds[part]) * Math.min(1, dt * 2);
    this.sun.intensity = light.sun.power * this.rig.key * clouds.sun;
    this.sun.color.set(light.sun.color);
    this.hemi.intensity = light.fill.power * this.rig.fill * clouds.fill;
    this.hemi.color.set(light.fill.color);
    if (air) {
      for (const [lamp, [color, left]] of [[this.sun, air.sun], [this.hemi, air.fill]]) { lamp.color.lerp(C.set(color), 0.8); lamp.intensity *= left; }
    }
    this.gl.toneMappingExposure = light.exposure;
    if (this.showLight && now - (this.lightOvT || 0) > 300) {
      this.lightOvT = now;
      const L = lightMap(S, v.map), items = [];
      const [cx, cy] = worldToHex(this.cam.x, this.cam.y);
      for (let y = Math.max(0, cy - 56); y < Math.min(v.map.H, cy + 56); y++)
        for (let x = Math.max(0, cx - 48); x < Math.min(v.map.W, cx + 48); x++) {
          const l = L[v.map.idx(x, y)];
          if (l < 2 && v.map.tilePass(x, y)) items.push([x, y, l ? '#5a6488' : '#1a2a9a', 0.45]);
        }
      this.lightL.set(items);
    } else if (!this.showLight) this.lightL.clear();

    frameCost.stage(STAGE.SURFACES);
    if (now - this.lastScan > 250) {
      this.lastScan = now;
      let from = frameCost.mark();
      this.scanObjects(S);
      frameCost.did('Objects updated', from);
      from = frameCost.mark();
      const ss = JSON.stringify(S.surfaces) + JSON.stringify(S.ground || 0);
      frameCost.did('Surfaces compared', from);
      if (ss !== this.surfSig) {
        this.surfSig = ss;
        from = frameCost.mark();
        this.rebuildSurfaces(S);
        frameCost.did('Surfaces rebuilt', from);
      }
    }
    this.fadeSpills(S, now);
    frameCost.stage(STAGE.CREATURES);
    this.updateCreatures(S, t, dt);
    this.bodies.step(t, dt, this.surf.ice.mesh.material.uniforms.daylight.value, this.rig.sun);
    frameCost.stage(STAGE.SURFACES);
    openHouses(this, me && (this.rpos.get(me.id) || posOf(me)), this.rpos, dt);
    this.updateFlames(S, t, updateModels(this, t, dl));
    this.updateLiquids(S, t, dl);
    this.surf.ice.mesh.material.uniforms.daylight.value = dl;
    frameCost.stage(STAGE.INTERFACE);
    this.updateOverlay();
    this.updateRoute(me);
    if (!this.updateTarget(dt) && this.hover && v.map.inb(...this.hover)) {
      const [x, y] = this.hover;
      const c = (v.index?.at.get(v.map.idx(x, y)) || []).find((e) => e.kind !== KIND.OBJECT && !e.dead);
      const r = c && this.creatures.get(c.id);
      // around a creature: follow its feet; on the ground: a small glowing point where you point
      const pp = !r && this.pickPt && worldToHex(...this.pickPt)[0] === x && worldToHex(...this.pickPt)[1] === y ? this.pickPt : null;
      const px = r ? r.g.position.x : pp ? pp[0] : hx(x, y), pz = r ? r.g.position.z : pp ? pp[1] : hz(x, y), rad = r ? 0.42 : 0.2;
      this.hoverMesh.visible = true;
      this.toneMarker(this.hoverTone ??= {}, x, y, now, [[this.hoverGlow, 'glow'], [this.hoverCore, 'core'], ...this.hoverBeam.children.map((q) => [q, 'line'])]);
      this.hoverMesh.position.set(px, (r ? r.y : Math.min(this.surfAt(px, pz), Math.max(this.land?.seenAt?.(px, pz, this.camera) ?? Infinity, WATER_Y))) + 0.06, pz);
      const breathe = Math.sin(t * 3);
      const gs = rad * 3.6 * (1 + breathe * 0.08); // glow diameter: small on open ground, wider around a creature's feet
      this.hoverGlow.scale.set(gs, 1, gs);
      this.hoverGlow.material.opacity = 0.85 + breathe * 0.12;
      this.hoverCore.scale.setScalar(r ? 1.5 : 1);
      this.hoverBeam.scale.set(r ? 1.6 : 1, r ? 1.3 : 1, r ? 1.6 : 1);
      for (const q of this.hoverBeam.children) q.material.opacity = 0.34 + breathe * 0.06;
    } else this.hoverMesh.visible = false;
    frameCost.stage(STAGE.EFFECTS);
    // pulse lit dynamic objects (forge glow) and steam drift
    this.p.steam.mesh.position.y = Math.sin(t * 1.5) * 0.05;
    this.waterTime.value = t;
    breeze.windFocus.value.set(this.cam.x, this.cam.y);
    blow(dt, this.wind ?? windAt(S));
    this.flash.intensity *= Math.pow(0.02, dt);
    // fx
    if (this.due.length) this.runDue(now);
    this.fx = this.fx.filter((f) => {
      const k = Math.min(1, (now - f.t0) / f.dur);
      f.upd?.(k, dt);
      if (k >= 1) { this.releaseFx(f); return false; }
      return true;
    });
    this.updateParticles(dt);
    if (this.drawing) { // a staged build draws nothing before its shaders are compiled, or the first picture compiles them all at once
      frameCost.stage(STAGE.LAND);
      this.skyShade.step();
      this.sunShade.step();
      frameCost.stage(STAGE.SCENE);
      this.gl.render(this.scene, this.camera);
      frameCost.stage(STAGE.PAINT);
      this.paint.grade = this.land?.grade ?? null;
      this.paint.render();
      frameCost.stage(STAGE.VIEW);
      if (!this.overdraw?.on) this.meshView?.render(this.scene, this.camera);
      frameCost.stage(STAGE.SMOOTHING);
      this.postAA.render();
      frameCost.stage(STAGE.VIEW);
      this.overdraw?.render(this.scene, this.camera);
    }
    frameCost.stage(STAGE.REST);
    if (!this.loading) this.effectsReady ??= this.warmEffects(); // after the first picture, so that it does not wait
    frameCost.stage(STAGE.INTERFACE);
    this.updatePlates(S);
    frameCost.stage(STAGE.REST);
  }
}
