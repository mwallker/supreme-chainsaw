// 3D renderer (Three.js). Same interface the UI expects from a renderer:
//   cam {x,y,zoom,ox,oy,yaw,pitch}, screenToTile(), tileToScreen(), hover, overlay, addFx(), frame(), pan(), cv
// The simulation is a hex grid (see sim/hex.js); tile (x,y) maps to world (hx(x,y), height, hz(x,y)).
// The grid itself is never drawn: terrain is one smooth mesh whose hex tops are flat and whose
// borders slope into the neighbours, with colours blended across tiles. cam.x / cam.y are world x / z.
import * as THREE from 'three';
import { PostAA } from './post-aa.js';
import { iceMaterial, iceChips, frozenShell, chillMotes, frostCast } from './vfx/frost.js';
import { statusMotes } from './vfx/statuses.js';
import { oilMaterial, oilDropGeometry, oilDropMaterial, oilDrips } from './vfx/oil.js';
import { bubbleCycle, bubbleMaterial, poisonMaterial, rippleMaterial } from './vfx/poison.js';
import { openWater, shadeWater, waterSpray } from './vfx/water.js';
import { dischargePaths, electricWaterMaterial } from './vfx/electric-water.js';
import { lightning } from './vfx/lightning.js';
import { loadEffects } from './vfx/settings.js';
import { flameGeometry, flameMaterial, scorchMaterial } from './vfx/fire.js';
import { explosion } from './vfx/explosion.js';
import { plant, grassMaterial } from './vfx/grass.js';
import { blow } from './vfx/wind.js';
import { T, TILES } from '../data/tiles.js';
import { ITEMS } from '../data/items.js';
import { ENEMIES } from '../data/enemies.js';
import { STATUS, GROUND, surfaceAt } from '../sim/rules.js';
import { hash } from '../rng.js';
import { esc, dist, discTiles } from '../util.js';
import { lightMap, daylight } from '../sim/light.js';
import { windAt } from '../sim/weather.js';
import { hx, hz, HEX_R, CELL, ROW, worldToHex, entPos, neighbors } from '../sim/hex.js';
import { diff as diffSurfaces, plan as planTransitions, progress as transitionProgress, MAX_ANIMATED } from './vfx/surface-transitions.js';
import { ELEV, losPoint, reachLeft, blockedGap, wallClearance, crowded, BODY_R } from '../sim/map.js';
import { stairGeom, onFlight, rampH } from '../sim/stairs.js';

const TILE_H = { [T.DEEP]: -0.6, [T.SHALLOW]: -0.24, [T.SAND]: 0.0, [T.GRASS]: 0.05, [T.FOREST]: 0.07, [T.DIRT]: 0.03, [T.ROCKY]: 0.12, [T.MOUNTAIN]: 0.6, [T.FLOOR]: 0.1, [T.WALL]: 0.1, [T.ASH]: 0.06, [T.LAVA]: -0.02 };
const INNER = 0.5; // decal patches: inner ring (fraction of the hex radius) at full strength, corners fade
const LATTICE = 0.34; // terrain mesh spacing (world units); unrelated to the hex layout so the grid never shows
// hex corner k sits at angle k·60° (x = sin, z = cos): pointy ends along ±z, like a 6-sided THREE cylinder
const CORNER = Array.from({ length: 6 }, (_, k) => [Math.sin((k * Math.PI) / 3) * HEX_R, Math.cos((k * Math.PI) / 3) * HEX_R]);
// tiles sharing corner k of a hex (besides itself), as neighbour indices into hex.neighbors (E, NE, NW, W, SW, SE)
const CORNER_NB = [[4, 5], [5, 0], [0, 1], [1, 2], [2, 3], [3, 4]];
const TILE_COL = { [T.WALL]: '#857a6c', [T.MOUNTAIN]: '#6d665d', [T.FLOOR]: '#8a6440', [T.ASH]: '#58544f', [T.LAVA]: '#ff5a1c' };
const WATER_Y = -0.1;
const posOf = (e) => { const [x, z] = entPos(e); return { x, z }; };
const STATIC = new Set(['tree', 'burning_tree', 'burnt_tree', 'stump', 'rock', 'ore', 'sulfur_rock', 'bush', 'stone_wall']);
const SURF_COL = { water: '#3f8fd9', blood: '#8a1418', oil: '#21170b', poison: '#5bc43a', fire: '#ff6a1c', ice: '#d4f1ff', crust: '#2c2724' };
const SURF_OP = { water: 0.55, blood: 0.7, oil: 1, poison: 1, fire: 0.55, ice: 1, crust: 1 };
const V = new THREE.Vector3(), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S3 = new THREE.Vector3(), E = new THREE.Euler(), C = new THREE.Color();

const matCache = new Map();
function lam(color, o = {}) {
  const k = color + JSON.stringify(o);
  let m = matCache.get(k);
  if (!m) matCache.set(k, (m = new THREE.MeshLambertMaterial({ color, ...o })));
  return m;
}
const basic = (color, o = {}) => new THREE.MeshBasicMaterial({ color, ...o });

/** Fixed-capacity instanced pool, rebuilt in bulk. */
class Pool {
  constructor(scene, geo, mat, cap, { shadow = true, receive = false, pick = false } = {}) {
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow;
    this.mesh.receiveShadow = receive;
    this.cap = cap; this.n = 0; this.ids = [];
    this.pick = pick;
    scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  add(x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, color = null, id = null, rx = 0, rz = 0) {
    if (this.n >= this.cap) return;
    E.set(rx, ry, rz); Q.setFromEuler(E); V.set(x, y, z); S3.set(sx, sy, sz);
    M4.compose(V, Q, S3);
    this.mesh.setMatrixAt(this.n, M4);
    if (color) this.mesh.setColorAt(this.n, C.set(color));
    this.ids[this.n] = id;
    this.n++;
  }
  end() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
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
const DRYING = new Set(['water', 'blood', 'oil', 'poison']); // liquids shrink away over their last rounds instead of vanishing cell by cell
const BLOB_T = 0.5; // the outline is where the summed field crosses this
const BLOB_TEX = 3; // field texels per cell
const BLOB_MAX = 1024; // texture side cap
const BLOB_REACH = 3.2; // cells: how far a cell's blur reaches
/**
 * Makes a decal material cut its surface along the contour of a field texture (a blurred sum of the cells, in world
 * space), roughened by noise fixed to the ground. The contour is found per pixel, on a grid much finer than the hex
 * cells, so the outline is a smooth, irregular curve with no trace of the lattice.
 */
const BLOB_GLSL = `
float bh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float bn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(bh(i), bh(i + vec2(1, 0)), f.x), mix(bh(i + vec2(0, 1)), bh(i + vec2(1, 1)), f.x), f.y); }`;
/**
 * Cuts a liquid layer to the soft outline of its field texture (see DecalLayer.setBlob). Two kinds of material:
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
      .replace('#include <common>', `#include <common>
uniform sampler2D uField;
uniform vec4 uBox;
varying vec2 vWP;${BLOB_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec2 uv = (vWP - uBox.xy) / uBox.zw;
  float cover = texture2D(uField, uv).r * 2.0;
  float rough = bn(vWP * 2.5) * 0.75 + bn(vWP * 7.0) * 0.25 - 0.5;
  float edge = smoothstep(${BLOB_T.toFixed(2)} - 0.05, ${BLOB_T.toFixed(2)} + 0.05, cover + rough * 0.35);
  diffuseColor.a *= edge;
  if (diffuseColor.a < 0.01) discard;
}`);
  };
  mat.customProgramCacheKey = () => prevKey + '|blob';
}
function blobMask(mat, U) {
  Object.assign(mat.uniforms, U);
  const swap = (src, from, to) => { if (!src.includes(from)) throw new Error('blob mask: shader has no "' + from + '"'); return src.replace(from, to); };
  mat.vertexShader = swap(swap(mat.vertexShader, 'varying float mask;', 'varying float maskRaw;\nvarying vec2 vWP;'), 'mask = color.a;', 'maskRaw = color.a;\n        vWP = position.xz;');
  mat.fragmentShader = swap(swap(mat.fragmentShader, 'varying float mask;', `varying float maskRaw;
      varying vec2 vWP;
      uniform sampler2D uField;
      uniform vec4 uBox;`), 'void main() {', `void main() {
        float cover = texture2D(uField, (vWP - uBox.xy) / uBox.zw).r * 2.0;
        if (cover < ${(BLOB_T - 0.35).toFixed(2)}) discard;
        float mask = maskRaw * smoothstep(${(BLOB_T - 0.3).toFixed(2)}, ${(BLOB_T + 0.4).toFixed(2)}, cover);`);
  mat.needsUpdate = true;
}
class DecalLayer {
  constructor(scene, r, mat, lift = 0.03, blob = false) {
    this.r = r; this.lift = lift; this.blob = blob;
    if (blob) { this.U = { uField: { value: null }, uBox: { value: new THREE.Vector4(0, 0, 1, 1) } }; blobShader(mat, this.U); }
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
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
    for (const [x, y, c, a = 1] of items) {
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
    const lift = this.lift, B = new THREE.Color();
    const occ = (k) => (col.has(k) ? 1 : 0);
    const fallback = new THREE.Color();
    for (const [k, [x, y]] of cells) {
      const base = v, cx = hx(x, y), cz = hz(x, y);
      // an empty ring cell whose corners see no member takes the colour of the members next to it (never transparent: the outline decides where the puddle ends)
      let fa = 0, fn = 0; fallback.setRGB(0, 0, 0);
      for (const kk of col.has(k) ? [k] : neighbors(x, y).filter(([nx, ny]) => map.inb(nx, ny)).map(([nx, ny]) => map.idx(nx, ny)).filter((q) => col.has(q))) { fallback.add(col.get(kk)); fa += opa.get(kk); fn++; }
      if (fn) { fallback.multiplyScalar(1 / fn); fa /= fn; }
      for (let j = 0; j < 13; j++) {
        const [ox, oz] = j === 0 ? [0, 0] : j < 7 ? [CORNER[j - 1][0] * INNER, CORNER[j - 1][1] * INNER] : CORNER[j - 7];
        const px = cx + ox, pz = cz + oz;
        pos.set([px, r.surfAt(px, pz) + lift, pz], v * 3);
        // colour and strength: the blend of the member cells around this point
        this.blobField(x, y, px, pz, occ);
        const acc = this._acc;
        B.setRGB(0, 0, 0); let a = 0, ws = 0;
        for (let i = 0; i < acc.ci.length; i++) { const c = col.get(acc.ci[i]), w = acc.w[i]; B.r += c.r * w; B.g += c.g * w; B.b += c.b * w; a += opa.get(acc.ci[i]) * w; ws += w; }
        if (ws > 0) { B.multiplyScalar(1 / ws); a /= ws; } else { B.copy(fallback); a = fa; }
        rgba.set([B.r, B.g, B.b, a], v * 4);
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
  /** The cells around (x, y) that are members (weight by distance from (px, pz)), left in this._acc. */
  blobField(x, y, px, pz, occ) {
    const map = this.r.view.map;
    const out = this._acc || (this._acc = { ci: [], w: [] });
    out.ci.length = 0; out.w.length = 0;
    for (const [cx, cy] of [[x, y], ...neighbors(x, y)]) {
      if (!map.inb(cx, cy)) continue;
      const k = map.idx(cx, cy);
      if (!occ(k)) continue;
      const d = Math.hypot(px - hx(cx, cy), pz - hz(cx, cy)) / CELL;
      out.ci.push(k); out.w.push(Math.exp(-(d * d) / BLOB_K));
    }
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
    this.fx.u8.set(Uint8Array.from(this.fx.f, (f) => Math.min(255, Math.round((f / 2) * 255))));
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
    const R2 = BLOB_REACH * BLOB_REACH;
    for (let j = j0; j <= j1; j++) {
      const dz = (fx.z0 + (j + 0.5) * fx.ts - cz) / CELL;
      for (let i = i0; i <= i1; i++) {
        const dx = (fx.x0 + (i + 0.5) * fx.ts - cx) / CELL, d2 = dx * dx + dz * dz;
        if (d2 > R2) continue;
        const q = j * fx.tw + i, f = (fx.f[q] += amount * (BLOB_AW * Math.exp(-d2 / BLOB_KW) + (d2 < 1.5 ? BLOB_AN * Math.exp(-d2 / BLOB_KN) : 0)));
        if (bytes) fx.u8[q] = Math.max(0, Math.min(255, Math.round((f / 2) * 255)));
      }
    }
  }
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
 * the edge, so any shape (a movement range that bends round walls) gets a clean outline.
 */
const FIELD_VS = `attribute float val; varying float vV; void main(){ vV=val; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
// the edge is classified per pixel from the interpolated distance-to-edge, so it is a smooth curve however coarse the lattice is
const FIELD_FS = `uniform vec3 uFill; uniform float uA; uniform float uBand; varying float vV;
void main(){
  float w = 0.025, v = vV;
  float inM = smoothstep(-w, w, v);
  float fillM = smoothstep(uBand - w, uBand + w, v);
  float stripM = inM * (1.0 - fillM);
  float outM = (1.0 - inM) * smoothstep(-0.16 - 0.05, -0.16 + 0.05, v);
  float a = fillM * uA + stripM * 0.95 + outM * 0.5;
  if (a < 0.003) discard;
  vec3 c = (uFill * fillM * uA + vec3(1.0) * stripM * 0.95 + vec3(0.02, 0.03, 0.05) * outM * 0.5) / a;
  gl_FragColor = vec4(c, a);
}`;

class FieldLayer {
  constructor(scene, r, lift = 0.05) {
    this.r = r; this.lift = lift;
    this.mat = new THREE.ShaderMaterial({ vertexShader: FIELD_VS, fragmentShader: FIELD_FS, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      uniforms: { uFill: { value: new THREE.Vector3(1, 1, 1) }, uA: { value: 0.36 }, uBand: { value: 0.14 } } });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }
  set({ x, z, radius, value, color = '#d8f4ff', fill = 0.36, band = 0.14 }) {
    const r = this.r, S = 0.12, n = Math.ceil((2 * radius) / S) + 1, x0 = x - radius, z0 = z - radius;
    const pos = new Float32Array(n * n * 3), val = new Float32Array(n * n), on = new Uint8Array(n * n), blocked = new Uint8Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const wx = x0 + i * S, wz = z0 + j * S, k = j * n + i, raw = value(wx, wz);
      blocked[k] = raw <= -90 ? 1 : 0;
      // clamped, so the "can't be walked here" marker doesn't drag the interpolated edge about
      const v = Math.max(-0.5, Math.min(1, raw));
      pos.set([wx, r.surfAt(wx, wz) + this.lift, wz], k * 3);
      val[k] = v;
      on[k] = v > -0.3 ? 1 : 0;
    }
    // vertices on walls and cliffs take the height of the walkable ground beside them, so the surface doesn't climb the face
    const ys = new Float32Array(n * n);
    for (let k = 0; k < n * n; k++) ys[k] = pos[k * 3 + 1];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if (!blocked[j * n + i]) continue;
      let low = Infinity;
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
        const ii = i + di, jj = j + dj;
        if (ii >= 0 && jj >= 0 && ii < n && jj < n && !blocked[jj * n + ii]) low = Math.min(low, ys[jj * n + ii]);
      }
      if (low < Infinity) pos[(j * n + i) * 3 + 1] = Math.min(ys[j * n + i], low);
    }
    const idx = [];
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = j * n + i, b = a + 1, d = a + n, e = d + 1;
      if (!(on[a] || on[b] || on[d] || on[e])) continue;
      // steep ground (cliff faces) is left unshaded: stretched over it the area would show as long spikes
      const ya = pos[a * 3 + 1], yb = pos[b * 3 + 1], yd = pos[d * 3 + 1], ye = pos[e * 3 + 1];
      if (Math.max(ya, yb, yd, ye) - Math.min(ya, yb, yd, ye) > 0.4) continue;
      idx.push(a, d, b, b, d, e);
    }
    const c = C.set(color);
    this.mat.uniforms.uFill.value.set(c.r, c.g, c.b);
    this.mat.uniforms.uA.value = fill;
    this.mat.uniforms.uBand.value = band;
    const g = this.mesh.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('val', new THREE.BufferAttribute(val, 1));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    g.computeBoundingSphere();
    this.mesh.visible = idx.length > 0;
  }
  clear() { this.mesh.visible = false; }
}

const PARTICLE_VS = `attribute float size; attribute float alpha; attribute vec3 pcolor; varying vec3 vC; varying float vA;
void main(){ vC=pcolor; vA=alpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=size*(320.0/-mv.z); gl_Position=projectionMatrix*mv; }`;
const PARTICLE_FS = `varying vec3 vC; varying float vA; void main(){ vec2 c=gl_PointCoord-0.5; float d=length(c); if(d>0.5) discard; gl_FragColor=vec4(vC, vA*(1.0-d*1.6)); }`;


/** Dedicated element visuals, keyed [element][fx type or reaction]. Handlers run with the renderer as `this`; returning false falls back to the generic fx. */
const ELEMENT_FX = {
  explosion: {
    boom(f, { W, add }) {
      const origin = W(f.x, f.y, 0.075);
      const blast = explosion(origin, f.r ?? 1, f.variant === 'poison', this.p.flame.mesh.material.uniforms.noiseMap, this.lowPower, this.effects,
        Math.min(1, this.hemi.intensity / (1.5 * this.rig.fill))); // smoke darkens with the sky
      this.flashAt(W(f.x, f.y, 0.65), f.variant === 'poison' ? '#bcff58' : '#ffae52', (10 + 6 * (f.r ?? 1)) * this.effects.flash);
      add(blast.mesh, 800, blast.update);
    },
  },
  frost: {
    beam(f, { W, add, now }) { return this.frostFx(f, W, add, true); },
    boom(f, { W, add, now }) { return this.frostFx(f, W, add, false); },
    freeze(f, { W }) { for (let i = 0; i < 10; i++) this.particle(W(f.x, f.y, 0.25), i % 2 ? '#e6f8ff' : '#9fe3ff', 0.7, 0.8, 0.8, 12, -1.5); },
    melt(f, { W }) { for (let i = 0; i < 12; i++) this.particle(W(f.x, f.y, 0.3), '#bfe8ff', 1.0, 0.7, 1.0, 10, -4); },
  },
  fire: {
    steam(f, { W }) { for (let i = 0; i < 14; i++) this.particle(W(f.x, f.y, 0.3), '#f4f7fa', 0.7, 1.6, 1.2, 28, 0.6); },
    melt(f, { W }) { for (let i = 0; i < 8; i++) this.particle(W(f.x, f.y, 0.3), '#d8eaf5', 0.8, 1.2, 1.0, 20, 0.4); },
  },
  water: { steam(f, { W }) { ELEMENT_FX.fire.steam.call(this, f, { W }); }, wash(f, { W }) { for (let i = 0; i < 10; i++) this.particle(W(f.x, f.y, 0.3), '#9fd0ff', 1.0, 0.6, 1.4, 9, -6); } },
  wind: {
    beam(f, { W, add }) { // a streak of pale gusts blowing from caster to target
      const a = W(f.fx, f.fy, 0.8), b = W(f.tx, f.ty, 0.7), n = 22;
      for (let i = 0; i < n; i++) setTimeout(() => { const p = a.clone().lerp(b, i / n); this.particle(p, i % 2 ? '#ffffff' : '#cfe8ff', 0.5, 0.5, 0.2, 14, 0); }, i * 14);
    },
    boom(f, { W, add }) { // an expanding flat ring and outward swirling streaks; no fireball
      const c = W(f.x, f.y, 0.35), R = f.r + 0.8;
      const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 6, 32).rotateX(Math.PI / 2), basic(f.c || '#dff1ff', { transparent: true, depthWrite: false }));
      m.position.copy(c);
      add(m, 600, (k) => { const s = R * (0.2 + k * 0.9); m.scale.set(s, 1, s); m.material.opacity = 0.8 * (1 - k); });
      for (let i = 0; i < 18 + f.r * 8; i++) this.particle(c.clone(), i % 3 ? '#e8f4ff' : '#ffffff', 2.6 + f.r, 0.8, 0.2, 12, 0);
    },
    blow(f, { W }) { for (let i = 0; i < 8; i++) this.particle(W(f.x, f.y, 0.5), '#e8f4ff', 1.8, 0.6, 0.3, 10, 0); },
  },
  earth: {
    boom(f, { W, add }) { // a dust ring on the ground and falling grit; no fireball
      const c = W(f.x, f.y, 0.15), R = f.r + 0.7;
      const m = new THREE.Mesh(new THREE.RingGeometry(0.7, 1, 24).rotateX(-Math.PI / 2), basic(f.c || '#c9b48a', { transparent: true, side: THREE.DoubleSide, depthWrite: false }));
      m.position.copy(c);
      add(m, 600, (k) => { const s = R * (0.3 + k * 0.8); m.scale.set(s, 1, s); m.material.opacity = 0.9 * (1 - k); });
      for (let i = 0; i < 14 + f.r * 10; i++) this.particle(c.clone().setY(c.y + 1.2), i % 2 ? '#8a7a5a' : '#a89878', 1.2 + f.r * 0.6, 0.9, -1, 14, -9);
      for (let i = 0; i < 6 + f.r * 4; i++) this.particle(c.clone(), '#b8a888', 1.6 + f.r * 0.5, 1.1, 1.0, 26, 0.3);
    },
    smother(f, { W }) { for (let i = 0; i < 12; i++) this.particle(W(f.x, f.y, 0.9), '#8a7a5a', 0.6, 0.7, -1, 12, -8); },
    shatter(f, { W }) { for (let i = 0; i < 12; i++) this.particle(W(f.x, f.y, 0.3), i % 2 ? '#cdefff' : '#a89878', 1.6, 0.6, 1.6, 9, -7); },
  },
  nature: {
    boom(f, { W, add }) { // leaves and motes drifting up over a green ring
      const c = W(f.x, f.y, 0.15), R = f.r + 0.6;
      const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 24).rotateX(-Math.PI / 2), basic(f.c || '#8ee05a', { transparent: true, side: THREE.DoubleSide, depthWrite: false }));
      m.position.copy(c);
      add(m, 700, (k) => { const s = R * (0.2 + k * 0.9); m.scale.set(s, 1, s); m.material.opacity = 0.8 * (1 - k); });
      for (let i = 0; i < 16 + f.r * 10; i++) this.particle(c.clone(), i % 3 ? '#7ddc6a' : '#c8f08a', 1.0 + f.r * 0.6, 1.4, 1.6, 12, -0.4);
    },
    grow(f, { W }) { for (let i = 0; i < 10; i++) this.particle(W(f.x, f.y, 0.2), i % 2 ? '#7ddc6a' : '#c8f08a', 0.5, 1.2, 1.4, 11, -0.3); },
  },
  salt: { melt(f, { W }) { for (let i = 0; i < 10; i++) this.particle(W(f.x, f.y, 0.3), '#f4f4ef', 0.8, 0.8, 0.8, 9, -3); } },
};
export class Renderer {
  constructor(canvas, view, { reduced = false } = {}) {
    this.cv = canvas;
    this.effects = loadEffects();
    this.view = view;
    this.cam = { x: 0, y: 0, zoom: 1, ox: 0, oy: 0, yaw: Math.PI * 0.25, pitch: 0.92 };
    this.rpos = new Map();
    this.hover = null;
    this.overlay = null;
    this.shake = 0;
    this.wind = null; // the showroom sets its own; otherwise that of the world blows
    // phones/tablets: lower resolution, smaller shadow map, less grass
    this.lowPower = reduced || matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600;
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.gl.setPixelRatio(reduced ? 1 : Math.min(this.lowPower ? 1.5 : 2, devicePixelRatio || 1));
    if (Math.min(innerWidth, innerHeight) < 600) this.cam.zoom = 0.8;
    this.gl.shadowMap.enabled = !reduced;
    this.gl.shadowMap.type = THREE.PCFSoftShadowMap;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.05;
    this.postAA = new PostAA(this.gl);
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
    Object.assign(this.sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 80 });
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);
    // where the sun stands relative to the camera target, and scales for its light and the sky's
    this.rig = { sun: new THREE.Vector3(-14, 26, 9), key: 1, fill: 1 };
    this.lights = [];
    for (let i = 0; i < 8; i++) { const l = new THREE.PointLight('#ff9a40', 0, 8, 1.5); this.scene.add(l); this.lights.push(l); }
    this.flash = new THREE.PointLight('#ffcf80', 0, 10, 1.5);
    this.scene.add(this.flash);
    this.raycaster = new THREE.Raycaster();
    this.creatures = new Map();
    this.dyn = new Map();
    this.fx = [];
    this.keptFx = new Map(); // shader kind → one effect material that keeps its program linked
    this.lastScan = 0;
    this.terrainBuilt = false;
    this.initPools();
    this.initParticles();
    this.initDom();
    this.bindRotate();
    this.resize();
    addEventListener('resize', () => this.resize());
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.cv.parentElement);
  }
  get dpr() { return 1; }
  resize() {
    const width = this.cv.parentElement.clientWidth || innerWidth, height = this.cv.parentElement.clientHeight || innerHeight;
    this.gl.setSize(width, height, true);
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
    this.cam.ox += dx * c + dy * s;
    this.cam.oy += -dx * s + dy * c;
  }

  // ------------------------------------------------------------ setup
  initPools() {
    const S = this.scene;
    const trunkG = new THREE.CylinderGeometry(0.07, 0.12, 1, 6).translate(0, 0.5, 0);
    const roundG = new THREE.IcosahedronGeometry(0.5, 0);
    const pineG = new THREE.ConeGeometry(0.48, 1.2, 7).translate(0, 0.6, 0);
    const P = (g, m, cap, o) => new Pool(S, g, m, cap, o);
    this.p = {
      trunk: P(trunkG, lam('#ffffff'), 3000, { pick: true }),
      round: P(roundG, lam('#ffffff', { flatShading: true }), 2500, { pick: true }),
      pine: P(pineG, lam('#ffffff', { flatShading: true }), 2500, { pick: true }),
      stump: P(new THREE.CylinderGeometry(0.15, 0.17, 0.18, 7).translate(0, 0.09, 0), lam('#7a5230'), 2000),
      rock: P(new THREE.DodecahedronGeometry(0.38, 0), lam('#ffffff', { flatShading: true }), 1500, { pick: true }),
      bush: P(new THREE.IcosahedronGeometry(0.3, 0), lam('#ffffff', { flatShading: true }), 1500),
      herb: P(new THREE.SphereGeometry(0.065, 6, 4), basic('#ffffff'), 4500, { shadow: false }),
      tuft: P(plant('grass'), grassMaterial(), 9000, { shadow: false }),
      flower: P(new THREE.SphereGeometry(0.045, 5, 3), basic('#ffffff'), 2000, { shadow: false }),
      flame: P(flameGeometry(this.lowPower), flameMaterial(this.lowPower), 2500, { shadow: false }),
      iceChips: P(...iceChips(), 1400, { shadow:false }),
      snow: P(new THREE.OctahedronGeometry(1), basic('#ffffff'), 1200, { shadow:false }),
      oilDrops: P(oilDropGeometry(), oilDropMaterial(), 600, { shadow:false }),
      bubbles: P(new THREE.SphereGeometry(1,12,8), bubbleMaterial(), 1200, { shadow:false }),
      ripples: P(new THREE.RingGeometry(0.91,1,24).rotateX(-Math.PI/2), rippleMaterial(), 500, { shadow:false }),
      steam: P(new THREE.SphereGeometry(0.32, 8, 6), new THREE.MeshLambertMaterial({ color: '#f2f6f8', transparent: true, opacity: 0.45, depthWrite: false }), 800, { shadow: false }),
      smoke: P(new THREE.SphereGeometry(0.42, 8, 6), new THREE.MeshLambertMaterial({ color: '#3d3b38', transparent: true, opacity: 0.72, depthWrite: false }), 800, { shadow: false }),
      // walls: a stone post on each wall tile, joined to neighbouring wall tiles by straight segments
      // walls: one block per wall segment, plus a round post at each joint
      wall: P(new THREE.CylinderGeometry(0.21, 0.21, 1, 12).translate(0, 0.5, 0), lam('#ffffff'), 600, { receive: true }),
      wallSeg: P(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), lam('#ffffff'), 300, { receive: true }),
      path: P(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 10), basic('#ffffff'), 300, { shadow: false }),
    };
    this.p.flame.mesh.renderOrder = 3; // composite over surface decals
    this.p.iceChips.mesh.renderOrder = 3;
    this.p.bubbles.mesh.renderOrder = 4;
    this.p.ripples.mesh.renderOrder = 3;
    this.waterTime = { value: 0 };
    this.surf = {};
    this.born = new Map(); // tile → { t0, delay }: spill cells fading in, one hop after another
    this.trans = new Map(); // tile → { kind, from, t0, delay, dur }: live freeze / rain / ignition transitions (see vfx/surface-transitions.js)
    this.fireGrow = new Map(); // tile → 0..1: how far a flame has grown while its oil burns
    this.prevSurf = null; // tile → { type, s } at the last rebuild; null until the first one (a loaded level does not animate)
    this.reactLog = []; // recent rules-layer reactions, used as origins of a freeze front
    this.liveTransitions = true; // the showroom switches this off while one of its own transition demos is selected
    for (const type of Object.keys(SURF_COL)) {
      const m = type === 'fire'
        ? scorchMaterial(this.p.flame.mesh.material)
        : type === 'ice' ? iceMaterial(this.p.flame.mesh.material.uniforms.noiseMap)
        : type === 'oil' ? oilMaterial(this.p.flame.mesh.material.uniforms.noiseMap)
        : type === 'poison' ? poisonMaterial(this.p.flame.mesh.material.uniforms.noiseMap)
        : new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      if (type === 'water') shadeWater(m, this.waterTime);
      // every surface is drawn as a soft blob (field texture + each surface's own shader; fire's scorch included)
      this.surf[type] = new DecalLayer(this.scene, this, m, type === 'ice' ? 0.04 : 0.03, true);
      this.surf[type].mesh.receiveShadow = true;
    }
    // scorched earth and mud: the ground itself, drawn as soft dark patches under every surface
    this.groundL = new DecalLayer(this.scene, this, new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 0.015, true); // soft blob outline like the liquids
    this.groundL.mesh.receiveShadow = true;
    this.chargedWater = new DecalLayer(this.scene, this, electricWaterMaterial(), 0.045, true); // follows the water's soft outline
    this.chargedWater.mesh.renderOrder = 3;
    this.elec = new DecalLayer(this.scene, this, decalMat({ blending: THREE.AdditiveBlending, opacity: 0.6 }), 0.05);
    this.rangeL = new DiscLayer(this.scene, this, decalMat(), 0.06);
    this.aoeL = new DiscLayer(this.scene, this, decalMat(), 0.07);
    this.areaL = new FieldLayer(this.scene, this, 0.045);
    this.lightL = new DecalLayer(this.scene, this, decalMat(), 0.055);
    this.pickPools = [this.p.trunk, this.p.round, this.p.pine, this.p.rock];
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
    this.scene.add(hover);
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
    this.routeRibbon = new THREE.Mesh(rg, basic('#ffd98a', glowOpts(ribbonTex, { vertexColors: true, opacity: 0.7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })));
    this.routeRibbon.frustumCulled = false; this.routeRibbon.renderOrder = 4; this.routeRibbon.visible = false;
    this.routeEnd = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), basic('#ffd98a', glowOpts(pointTex, { opacity: 0.9, depthTest: false })));
    this.routeEnd.renderOrder = 4; this.routeEnd.visible = false;
    this.scene.add(this.routeRibbon, this.routeEnd);
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.035, 6, 28).rotateX(Math.PI / 2), basic('#ffd864'));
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
    this.pts = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: PARTICLE_VS, fragmentShader: PARTICLE_FS, transparent: true, depthWrite: false }));
    this.pts.frustumCulled = false;
    this.ptsCap = N;
    this.scene.add(this.pts);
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
  resetWorld() {
    this.water?.material.dispose();
    for (const roof of this.roofs || []) {
      for (const group of [roof.mesh, roof.upper, roof.stair, roof.ground]) if (group) { this.scene.remove(group); group.traverse((part) => { part.geometry?.dispose(); part.material?.dispose(); }); }
    }
    this.roofs = [];
    if (this.hallGroundWalls) { this.scene.remove(this.hallGroundWalls); this.hallGroundWalls.traverse((part) => { part.geometry?.dispose(); part.material?.dispose(); }); this.hallGroundWalls = null; }
    for (const m of [this.terrain, this.water]) if (m) { this.scene.remove(m); m.geometry.dispose(); }
    for (const r of this.creatures.values()) this.scene.remove(r.g);
    for (const r of this.dyn.values()) this.scene.remove(r.g);
    for (const pl of this.plates.values()) pl.d.remove();
    this.creatures.clear(); this.dyn.clear(); this.plates.clear(); this.rpos.clear();
    this.staticSig = this.surfSig = null; this.lastOv = undefined; this.fireTiles = [];
    this.resetSurfaceHistory();
    this.poisonVents = [];
    this.cam.ox = this.cam.oy = 0;
    this.builtMap = this.view.map;
    this.wallRev = this.view.state.levelInfo?.wallRev || 0;
    this.buildTerrain();
    const me = this.view.state.entities[this.view.myEid];
    if (me) { this.cam.x = hx(me.x, me.y); this.cam.y = hz(me.x, me.y); }
  }
  /** Height of a tile's flat top (world units). */
  tileTop(map, x, y) {
    const t = map.tile(x, y);
    return map.el(x, y) * ELEV + TILE_H[t] + (t === T.ROCKY ? hash(x, y, 9) * 0.1 : 0);
  }
  /**
   * The terrain is a fine regular lattice, unrelated to the hexes. Each lattice point blends the
   * heights and colours of the hexes around it with a smooth kernel that is exactly the tile's own
   * value at its centre and an even mix at shared edges and corners. Hills, slopes and cliffs follow
   * the simulation's elevation while the grid itself never shows.
   */
  buildTerrain() {
    const map = this.view.map, W = map.W, H = map.H, N = W * H;
    const top = new Float32Array(N), cols = new Float32Array(N * 3), mtn = new Uint8Array(N);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = map.idx(x, y), t = map.tile(x, y), h0 = hash(x, y, 9);
        top[i] = this.tileTop(map, x, y);
        mtn[i] = t === T.MOUNTAIN ? 1 : 0;
        C.set(TILE_COL[t] || TILES[t].c).multiplyScalar(t === T.MOUNTAIN || t === T.ROCKY || t === T.WALL ? 0.85 + h0 * 0.25 : 0.94 + h0 * 0.1);
        if (t === T.MOUNTAIN && map.el(x, y) >= 11) C.lerp(new THREE.Color('#e9edf0'), 0.4);
        if (t === T.GRASS || t === T.FOREST) C.offsetHSL(-0.01 * Math.min(4, map.el(x, y)), 0, 0.012 * map.el(x, y)); // drier, lighter uplands
        cols.set([C.r, C.g, C.b], i * 3);
      }
    // ---- lattice
    const S = this.lowPower ? LATTICE * 1.35 : LATTICE;
    const WX = (W + 1) * CELL, WZ = (H * ROW + 1) * CELL; // world extent
    const NX = Math.ceil(WX / S) + 1, NZ = Math.ceil(WZ / S) + 1;
    const LH = (this.lat = { S, NX, NZ, h: new Float32Array(NX * NZ) }).h;
    const pos = new Float32Array(NX * NZ * 3), col = new Float32Array(NX * NZ * 3), grass = new Float32Array(NX * NZ);
    for (let j = 0; j < NZ; j++)
      for (let i = 0; i < NX; i++) {
        const px = i * S, pz = j * S;
        const [cx, cy] = worldToHex(px, pz);
        let ws = 0, h = 0, r = 0, g = 0, b = 0, m = 0, turf = 0, ws0 = 0, h0 = 0, lo = 99, hi = -99;
        // blend the cells within a metre so the half-metre grid never shows in the ground; where the
        // height jumps by a cliff, a tight kernel keeps the rock face steep instead of a soft mound
        // (every cell within a metre of the point: the point may lie anywhere in its own cell)
        for (const [tx, ty] of discTiles(cx, cy, 1 + HEX_R)) {
          const d2 = ((px - hx(tx, ty)) ** 2 + (pz - hz(tx, ty)) ** 2);
          if (d2 >= 1) continue;
          const w = (1 - d2) * (1 - d2);
          const k = map.inb(tx, ty) ? map.idx(tx, ty) : -1;
          const th = k >= 0 ? top[k] : 2.2, isM = k < 0 || mtn[k];
          ws += w; h += w * th; m += isM ? w : 0;
          if (k >= 0 && (map.tiles[k] === T.GRASS || map.tiles[k] === T.FOREST)) turf += w;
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
        grass[vi] = turf / ws;
        pos.set([px, h, pz], vi * 3);
        col.set([r / ws + n, g / ws + n, b / ws + n], vi * 3);
      }
    // steep ground shows bare rock: cliffs and outcrop sides read as rock faces
    const rock = new THREE.Color('#77706a');
    for (let j = 1; j < NZ - 1; j++)
      for (let i = 1; i < NX - 1; i++) {
        const vi = j * NX + i;
        const gx = (LH[vi + 1] - LH[vi - 1]) / (2 * S), gz = (LH[vi + NX] - LH[vi - NX]) / (2 * S);
        const st = Math.min(1, Math.max(0, (Math.hypot(gx, gz) - 0.75) / 0.6));
        if (!st || LH[vi] < 0) continue;
        const k = st * st * (3 - 2 * st) * (0.85 + hash(i, j, 11) * 0.15);
        grass[vi] *= 1 - k;
        col[vi * 3] += (rock.r - col[vi * 3]) * k; col[vi * 3 + 1] += (rock.g - col[vi * 3 + 1]) * k; col[vi * 3 + 2] += (rock.b - col[vi * 3 + 2]) * k;
      }
    const idx = new Uint32Array((NX - 1) * (NZ - 1) * 6);
    let q = 0;
    for (let j = 0; j < NZ - 1; j++)
      for (let i = 0; i < NX - 1; i++) {
        const a = j * NX + i, b = a + 1, c = a + NX, d = c + 1;
        idx.set([a, c, b, b, c, d], q); q += 6;
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('grassCover', new THREE.BufferAttribute(grass, 1));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.receiveShadow = true; mesh.castShadow = true;
    this.scene.add(mesh);
    this.terrain = mesh;
    // standing height at every hex centre, from the mesh itself
    this.hts = new Float32Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) this.hts[map.idx(x, y)] = this.gy(hx(x, y), hz(x, y));
    // ---- grass, flowers, walls
    const tuft = this.p.tuft, flower = this.p.flower, wall = this.p.wall, seg = this.p.wallSeg, grassTint = new THREE.Color('#d7d2a4');
    tuft.begin(); flower.begin(); wall.begin(); seg.begin();
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = map.idx(x, y), t = map.tile(x, y), h0 = hash(x, y, 9), wx = hx(x, y), wz = hz(x, y), base = this.hts[i];
        if ((t === T.GRASS || t === T.FOREST) && h0 < (this.lowPower ? 0.08 : 0.15)) {
          const n = 1 + Math.floor(hash(x, y, 13) * 3);
          for (let k = 0; k < n; k++) {
            const px = wx + (hash(x, y, 20 + k) - 0.5) * 0.5, pz = wz + (hash(x, y, 30 + k) - 0.5) * 0.5;
            const size = 1.05 + hash(x, y, 40 + k) * 0.6;
            const tint = C.set(TILES[t].c).lerp(grassTint, 0.7).multiplyScalar(0.85 + hash(x, y, 50 + k) * 0.25).getHex();
            tuft.add(px, this.gy(px, pz), pz, size, size, size, hash(x, y, 60 + k) * Math.PI * 2, tint);
          }
          if (t === T.GRASS && hash(x, y, 21) < 0.3) { const px = wx + (hash(x, y, 22) - 0.5) * 0.4, pz = wz + (hash(x, y, 23) - 0.5) * 0.4; flower.add(px, this.gy(px, pz) + 0.08, pz, 1, 1, 1, 0, ['#f3e37a', '#f7a8c9', '#ffffff', '#b9a4ff'][Math.floor(hash(x, y, 24) * 4)]); }
        }
      }
    tuft.end(); flower.end();
    // walls: free geometry from the level (straight segments at any angle), not from the cells
    wall.begin(); seg.begin();
    const testHall = this.view.state.levelInfo?.buildings?.find((b) => b.splitLevel);
    this.hallGroundWalls = new THREE.Group(); this.scene.add(this.hallGroundWalls);
    for (const [ax, az, bx, bz, h, th] of this.view.state.levelInfo?.walls || []) {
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
      const group = new THREE.Group(), width = b.bx - b.ax, depth = b.bz - b.az;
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
        this.scene.add(ground);
        upper = new THREE.Group();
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
      this.roofs.push({ mesh: group, b, upper, stair, ground, base });
    }
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(WX + 40, WZ + 40).rotateX(-Math.PI / 2),
      openWater(this.waterTime,this.lat,WATER_Y)
    );
    water.position.set(WX / 2, WATER_Y, WZ / 2);
    water.receiveShadow = true;
    this.scene.add(water);
    this.water = water;
    this.terrainBuilt = true;
  }
  /** Ground height at a hex centre. */
  th(x, y) {
    const m = this.view.map;
    return m.inb(x, y) ? this.hts[m.idx(x, y)] : 0;
  }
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
  /** Height of the walking surface in the two-storey hall at a world point (the flight, or the upper floor), else null. */
  walkY(floor, wx, wz) {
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

  // ------------------------------------------------------------ world objects
  scanObjects(S) {
    const map = this.view.map;
    const sig = [];
    for (const e of Object.values(S.entities)) if (e.kind === 'object' && STATIC.has(e.type)) sig.push(e.id, e.type, e.picked ? 1 : 0, e.herb || '');
    const s = sig.join('|');
    if (s !== this.staticSig) { this.staticSig = s; this.rebuildStatic(S); }
    // dynamic (few, individually modelled)
    const seen = new Set();
    for (const e of Object.values(S.entities)) {
      if (e.kind !== 'object' || STATIC.has(e.type)) continue;
      seen.add(e.id);
      const open = e.type === 'exit' ? this.exitOpen(S) : null;
      const box = e.type === 'crate' || e.type === 'chest';
      const frozen = (box || e.type === 'barrel' || e.type === 'pile') &&
        (e.st?.frozen || S.surfaces[map.idx(e.x,e.y)]?.type === 'ice');
      const key = [e.type, e.lit, e.liquid, e.locked, e.items?.[0]?.id, open].join('|');
      let r = this.dyn.get(e.id);
      if (r && r.key === key) {
        if (frozen && !r.shell) {
          r.shell = frozenShell(r.g,box);
          r.g.add(r.shell);
        }
        if (r.shell) r.shell.visible = !!frozen;
        continue;
      }
      if (r) this.scene.remove(r.g);
      let climb = null;
      if (e.type === 'scaffold' || e.type === 'burning_scaffold' || e.type === 'ledge') {
        // face the highest neighbouring cell and reach up to it
        const map = this.view.map, base = this.th(e.x, e.y);
        let best = null;
        for (const [nx, ny] of neighbors(e.x, e.y)) if (map.inb(nx, ny) && (!best || this.th(nx, ny) > best[2])) best = [nx, ny, this.th(nx, ny)];
        climb = { h: Math.max(0.5, best[2] - base), yaw: Math.atan2(hx(best[0], best[1]) - hx(e.x, e.y), hz(best[0], best[1]) - hz(e.x, e.y)) };
      }
      const g = buildObject(e, open, climb);
      const shell = frozen ? frozenShell(g,box) : null;
      g.position.set(hx(e.x, e.y), e.type === 'village_stairs' ? this.hallBase() ?? this.th(e.x, e.y) : this.th(e.x, e.y), hz(e.x, e.y));
      // props sit on their cell's centre; rotation and size are free
      if (climb) g.rotation.y = climb.yaw;
      else if (e.type !== 'exit' && e.type !== 'village_stairs') { g.rotation.y = hash(e.x, e.y, 5) * Math.PI * 2; g.scale.setScalar(0.92 + hash(e.x, e.y, 6) * 0.16); }
      g.userData.eid = e.id;
      g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      if (shell) g.add(shell);
      this.scene.add(g);
      this.dyn.set(e.id, { g, key, e, shell });
    }
    for (const [id, r] of this.dyn) if (!seen.has(id)) { this.scene.remove(r.g); this.dyn.delete(id); }
  }
  exitOpen(S) {
    const boss = S.levelInfo?.encounters.find((x) => x.boss);
    return !boss || !Object.values(S.entities).some((e) => e.kind === 'enemy' && e.grp === boss.id && !e.dead);
  }
  rebuildStatic(S) {
    const p = this.p, map = this.view.map;
    for (const k of ['trunk', 'round', 'pine', 'stump', 'rock', 'bush', 'herb']) p[k].begin();
    for (const e of Object.values(S.entities)) {
      if (e.kind !== 'object' || !STATIC.has(e.type)) continue;
      const x = hx(e.x, e.y), z = hz(e.x, e.y), y = this.th(e.x, e.y), h = hash(e.x, e.y, 77), h2 = hash(e.x, e.y, 78);
      const s = 0.85 + h * 0.45;
      switch (e.type) {
        case 'tree': case 'burning_tree': {
          const burning = e.type === 'burning_tree';
          const pine = map.tile(e.x, e.y) === T.FOREST;
          p.trunk.add(x, y, z, s, pine ? 0.55 * s : 0.75 * s, s, 0, burning ? '#3b2a1a' : '#6b4526', e.id);
          if (pine) {
            const c = burning ? '#3d3020' : C.setHSL(0.33 + h2 * 0.05, 0.45, 0.22 + h * 0.06).getHex();
            p.pine.add(x, y + 0.4 * s, z, s, s, s, h * 6, c, e.id);
            p.pine.add(x, y + 0.85 * s, z, s * 0.72, s * 0.8, s * 0.72, h * 3, c, e.id);
          } else {
            const c = burning ? '#4a3a20' : C.setHSL(0.27 + h2 * 0.06, 0.5, 0.3 + h * 0.07).getHex();
            p.round.add(x, y + 0.95 * s, z, s * 1.05, s * 0.95, s * 1.05, h * 6, c, e.id);
            p.round.add(x + 0.18 * s, y + 0.75 * s, z - 0.1, s * 0.6, s * 0.6, s * 0.6, h2 * 6, c, e.id);
          }
          break;
        }
        case 'burnt_tree': p.trunk.add(x, y, z, s * 0.9, 0.85 * s, s * 0.9, 0, '#1f1a16', e.id); break;
        case 'stump': p.stump.add(x, y, z, 1, 1, 1, h * 6); break;
        case 'rock': case 'ore': case 'sulfur_rock': {
          const c = e.type === 'ore' ? '#9a7462' : e.type === 'sulfur_rock' ? '#b8ae62' : e.flinty ? '#7b858c' : '#8e9092';
          p.rock.add(x, y + 0.18, z, s, 0.75 * s, s, h * 6, c, e.id, h2, 0);
          break;
        }
        case 'stone_wall':
          p.rock.add(x, y + 0.3, z, 0.62, 1.25, 0.62, h * 6, '#aaa395', e.id, h2, 0);
          break;
        case 'bush':
          p.bush.add(x, y + 0.2, z, 1.1, 0.75, 1.1, h * 6, C.setHSL(0.3, 0.45, 0.28 + h * 0.06).getHex());
          if (!e.picked) for (let k = 0; k < 4; k++) p.herb.add(x + (hash(e.x, e.y, k) - 0.5) * 0.45, y + 0.28 + hash(e.x, e.y, k + 9) * 0.12, z + (hash(e.x, e.y, k + 4) - 0.5) * 0.45, 1, 1, 1, 0, ITEMS[e.herb]?.c || '#fff');
          break;
      }
    }
    for (const k of ['trunk', 'round', 'pine', 'stump', 'rock', 'bush', 'herb']) p[k].end();
  }
  /** One decal-layer item [x, y, colour, opacity, fill] for a surface cell. */
  surfItem(x, y, s) {
    return [x, y, C.set(s.type === 'fire' ? '#e2440c' : s.type === 'oil' && s.c ? '#ffffff' : SURF_COL[s.type]).offsetHSL(0, 0, (hash(x, y, 31) - 0.5) * 0.05).getHex(), s.type === 'fire' ? 1 : s.type === 'poison' ? Math.min(0.8, SURF_OP.poison * (s.m ? 0.8 : 1) * (0.55 + 0.45 * (s.pw ?? 1))) : SURF_OP[s.type], (s.f ?? 1) * (DRYING.has(s.type) ? Math.min(1, 0.3 + (0.7 * s.t) / 1.5) : 1)]; // stronger poison shows darker, diluted poison fades; the last element is how full the cell is (outline)
  }
  /** Forget what the surfaces looked like (new level, new showroom scene): the next rebuild shows them as they are. */
  resetSurfaceHistory() { this.prevSurf = null; this.trans.clear(); this.fireGrow.clear(); this.born.clear(); this.surfSig = null; }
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
    const origins = this.reactLog.filter((r) => r.reaction === 'freeze').map((r) => [r.x, r.y]);
    for (const [k, p] of planTransitions(changes, { W: map.W, origins, dist: (x, y, ox, oy) => dist(x, y, ox, oy) / CELL, pos: (x, y) => [hx(x, y), hz(x, y)], hash })) {
      this.trans.set(k, { ...p, to: S.surfaces[k].type, t0: now });
      this.born.delete(k); // the transition owns this cell's fade
    }
  }

  rebuildSurfaces(S) {
    const map = this.view.map;
    const per = {}, elec = [], waterCharge = [];
    this.startTransitions(S);
    const seen = new Map();
    this.p.steam.begin(); this.p.smoke.begin(); this.p.iceChips.begin();
    this.fireTiles = [];
    this.poisonVents = [];
    for (const [k, s] of Object.entries(S.surfaces)) {
      const x = k % map.W, y = (k / map.W) | 0, sy = this.surfY(x, y), wx = hx(x, y), wz = hz(x, y);
      if (this.surf[s.type]) seen.set(+k, { type: s.type, s: { ...s } });
      if (s.type === 'smoke') {
        for (let i = 0; i < 2; i++) this.p.smoke.add(wx + (hash(x, y, i) - 0.5) * 0.3, sy + 0.3 + i * 0.4, wz + (hash(x, y, i + 3) - 0.5) * 0.3, 0.75 + i * 0.2, 0.7, 0.75 + i * 0.2, hash(x, y, i + 7) * 6);
      } else if (s.type === 'steam') {
        if ((x + y) % 2 === 0) this.p.steam.add(wx + (hash(x, y, 1) - 0.5) * 0.3, sy + 0.4, wz + (hash(x, y, 3) - 0.5) * 0.3, 1, 0.8, 1);
      } else if (this.surf[s.type] && !(s.type === 'water' && s.e && map.tiles[k] === T.SHALLOW)) (per[s.type] ||= []).push(this.surfItem(x, y, s)); // stronger poison shows darker, diluted poison fades; the last element is how full the cell is (outline)
      if (s.e && (s.type === 'water' || s.type === 'blood')) waterCharge.push([x, y, '#ffffff', 1, (s.f ?? 1) * Math.min(1, 0.3 + (0.7 * s.t) / 1.5)]); // same fill as the liquid under it, so the charge shares its outline
      else if (s.e && s.type === 'steam') waterCharge.push([x, y, '#ffffff', 1, STEAM_CHARGE_FILL]); // a charged cloud: the same arcs, a little smaller than a puddle
      else if (s.e) elec.push([x, y, '#8065ff', 1]);
      if (s.type === 'ice' && !this.trans.has(+k)) { // (a freezing cell gets its splinters when the front has passed)
        // Cluster small tilted splinters only along exposed banks.
        for (const [nx,nz] of neighbors(x,y)) {
          if (map.inb(nx,nz) && S.surfaces[map.idx(nx,nz)]?.type === 'ice') continue;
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
      if (s.type === 'poison') {
        const count = this.lowPower ? 1 : 1 + Math.floor(1.75*hash(x,y,62));
        for (let i=0; i<count; i++) {
          const angle = hash(x,y,64)*6.28+i*2.4;
          const radius = CELL*(0.05+0.17*hash(x,y,65+i));
          const px = wx+radius*Math.cos(angle), pz = wz+radius*Math.sin(angle);
          this.poisonVents.push([px,Math.max(this.gy(px,pz),WATER_Y)+0.036,pz,hash(x,y,70+i),CELL*0.41-radius]);
        }
      }
      if (s.type === 'fire') {
        let adjacent = 0;
        for (const [nx, ny] of neighbors(x, y)) {
          if (map.inb(nx, ny) && S.surfaces[map.idx(nx, ny)]?.type === 'fire') adjacent++;
        }
        const width = adjacent ? .82 + .36 * hash(x, y, 9) : 1.08;
        const height = adjacent ? .62 + .07 * adjacent : 1;
        this.fireTiles.push([wx, this.surfTop(x, y), wz, width, height, hash(x, y, 5) * 6.28, +k]);
      }
    }
    // swamp gas is invisible (it is spread over whole bogs, and a field texture that wide would blur every other decal)
    const ground = Object.entries(S.ground || {}).filter(([, g]) => g.type !== 'gas').map(([k, g]) => { const x = k % map.W, y = (k / map.W) | 0; return [x, y, C.set(GROUND[g.type].c).offsetHSL(0, 0, (hash(x, y, 41) - 0.5) * 0.06).getHex(), g.type === 'mud' ? 0.85 : 0.8]; });
    ground.length ? this.groundL.set(ground) : this.groundL.clear();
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
      if (r.kind === 'ignite' && u < 1) this.fireGrow.set(k, u);
      if (u >= 1) finished.push(k);
    }
    for (const [type, f] of Object.entries(per)) this.surf[type].fade(f);
    if (finished.length) { for (const k of finished) this.trans.delete(k); this.surfSig = null; this.lastScan = -Infinity; } // rebuild now, dropping the ghosts
    if (per.water || per.blood) this.chargedWater.fade(new Map([...(per.water || []), ...(per.blood || [])])); // the charge swells with the liquid it lies on
  }

  // ------------------------------------------------------------ creatures
  updateCreatures(S, t, dt) {
    this.p.snow.begin();
    const seen = new Set();
    const tx = this.cam.x, ty = this.cam.y;
    const active = S.combat?.active;
    let ringAt = null;
    for (const e of Object.values(S.entities)) {
      if (e.kind !== 'player' && e.kind !== 'enemy' && e.kind !== 'npc') continue;
      const p = this.rpos.get(e.id) || posOf(e);
      if (Math.abs(p.x - tx) > 45 || Math.abs(p.z - ty) > 45) continue;
      seen.add(e.id);
      const key = [e.type, e.cls, e.color, e.eq?.offhand?.id].join('|');
      let r = this.creatures.get(e.id);
      if (!r || r.key !== key) {
        if (r) this.scene.remove(r.g);
        r = buildCreature(e);
        r.key = key;
        r.g.userData.eid = e.id;
        r.y = this.gy(p.x, p.z);
        r.face = hash(e.x, e.y, 3) * 6;
        this.scene.add(r.g);
        this.creatures.set(e.id, r);
      }
      const gx = p.x, gz = p.z;
      const ground = this.walkY(e.floor || 0, gx, gz) ?? Math.max(this.gy(gx, gz), r.float ? WATER_Y : -9);
      r.y += (ground - r.y) * Math.min(1, dt * 16);
      const mdx = gx - r.g.position.x, mdz = gz - r.g.position.z;
      if (mdx * mdx + mdz * mdz > 0.0004) r.face = Math.atan2(mdx, mdz);
      let da = r.face - r.g.rotation.y;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      r.g.rotation.y += da * Math.min(1, dt * 10);
      r.g.position.set(gx, r.y, gz);
      const lying = e.dead || e.downed;
      r.inner.rotation.z += ((lying ? Math.PI / 2 : 0) - r.inner.rotation.z) * Math.min(1, dt * 6);
      r.inner.position.y = lying ? 0.2 : r.float ? 0.35 + Math.sin(t * 2.5 + e.x) * 0.12 : Math.abs(Math.sin(t * 9)) * (mdx * mdx + mdz * mdz > 0.0004 ? 0.06 : 0);
      if (r.squash) r.inner.scale.set(1 + Math.sin(t * 4) * 0.06, 1 - Math.sin(t * 4) * 0.06, 1 + Math.sin(t * 4) * 0.06);
      if (!lying && e.st?.frozen && !r.ice) {
        r.ice = frozenShell(r.inner);
        r.g.add(r.ice);
      }
      if (r.ice) r.ice.visible = !lying && !!e.st?.frozen;
      if (!lying && e.st?.chilled && !e.st.frozen) chillMotes(this.p.snow,r,t);
      if (!lying && e.st) statusMotes(this.p.snow,r,e.st,t);
      if (e.id === active && !e.dead) ringAt = [gx, r.y, gz];
    }
    this.p.snow.end();
    for (const [id, r] of this.creatures) if (!seen.has(id)) { this.scene.remove(r.g); this.creatures.delete(id); }
    this.ring.visible = !!ringAt;
    if (ringAt) { this.ring.position.set(ringAt[0], ringAt[1] + 0.04, ringAt[2]); const s = 1 + Math.sin(t * 6) * 0.08; this.ring.scale.set(s, 1, s); }
  }

  updateLiquids(S, t, dl) {
    const { bubbles, ripples, oilDrops } = this.p;
    for (const layer of [this.surf.poison,this.surf.oil]) {
      const uniforms = layer.mesh.material.uniforms;
      uniforms.time.value = t;
      uniforms.daylight.value = dl;
    }
    oilDrops.begin();
    bubbles.begin();
    ripples.begin();
    for (const [id, r] of this.creatures) {
      const e = S.entities[id];
      if (!e?.st || e.dead || e.downed) continue;
      if (e.st.oiled) oilDrips(oilDrops,r,t);
      if (!e.st.poisoned) continue;
      const {x,y,z} = r.g.position;
      for (let i=0; i<7; i++) {
        const phase = (t*(0.62+0.04*i)+i*0.39)%1;
        const angle = i*2.4+phase*1.6;
        const size = (0.034+0.014*(i%3))*Math.sin(Math.PI*phase);
        if (size > 0.002) bubbles.add(x+0.33*Math.cos(angle),y+0.12+phase*1.15,z+0.33*Math.sin(angle),size,size,size);
      }
    }
    for (const [x,y,z,seed,limit] of this.poisonVents) {
      if (Math.abs(x-this.cam.x)<32 && Math.abs(z-this.cam.y)<32) bubbleCycle(bubbles,ripples,x,y,z,seed,limit,t);
    }
    oilDrops.end();
    bubbles.end();
    ripples.end();
  }

  // ------------------------------------------------------------ dynamic flames & lights
  updateFlames(S, t) {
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
    for (const e of Object.values(S.entities)) {
      if (e.kind === 'object') {
        if ((e.type === 'burning_tree' || e.type === 'burning_scaffold') && near(e.x, e.y)) {
          const y = this.th(e.x, e.y), wx = hx(e.x, e.y), wz = hz(e.x, e.y);
          for (let i = 0; i < 4; i++) flame(wx - 0.25 + hash(e.x, e.y, i) * 0.5, y + 0.5 + hash(e.x, e.y, i + 2) * 0.7, wz - 0.25 + hash(e.x, e.y, i + 4) * 0.5, 1.05, i);
          lightCands.push([wx, y + 1.2, wz, 1.4]);
        } else if ((e.type === 'campfire' || e.type === 'forge') && e.lit && near(e.x, e.y)) {
          const y = this.th(e.x, e.y) + (e.type === 'forge' ? 0.32 : 0.08), wx = hx(e.x, e.y), wz = hz(e.x, e.y);
          flame(wx, y, wz, e.type === 'forge' ? 0.5 : 0.95, 0);
          lightCands.push([wx, y + 0.6, wz, 1.3]);
        }
      } else if (e.eq?.offhand?.id === 'lit_torch' && !e.dead && this.creatures.has(e.id)) {
        const r = this.creatures.get(e.id);
        V.set(-0.3, 0.98, 0.12).applyEuler(r.g.rotation).add(r.g.position);
        flame(V.x, V.y, V.z, 0.43, 1);
        lightCands.push([V.x, V.y + 0.3, V.z, 1.1, e.id]);
      }
      if (e.kind !== 'object' && e.st?.burning && !e.dead) {
        const p = this.rpos.get(e.id) || posOf(e);
        const y = this.gy(p.x, p.z);
        for (let i = 0; i < 3; i++) flame(p.x + 0.19 * Math.cos(i * 2.1), y + 0.22 + i * 0.075, p.z + 0.19 * Math.sin(i * 2.1), 0.44, i);
        lightCands.push([p.x, y + 0.8, p.z, 0.8]);
      }
    }
    // fires and lamps that belong to buildings: { x, y, z, light, flame }, with either strength left out
    for (const h of this.hearths || []) {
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
      const carrier = c[4] && this.creatures.get(c[4]);
      if (carrier) l.position.copy(V.set(-0.3, 1.25, 0.12).applyEuler(carrier.g.rotation).add(carrier.g.position));
      else l.position.set(c[0], c[1], c[2]);
      l.intensity = (4 + Math.sin(t * 13 + i) * 0.8 + Math.sin(t * 7.3 + i * 2) * 0.6 + Math.sin(t * 23.7 + i) * 0.3) * c[3] * this.effects.fireLight;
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
   *   area   where the creature on cell (x, y) can walk: { x, y, g (cost per cell), budget (steps) }
   *   path   waypoints from `from` (world x, z), drawn as a dotted line; green up to `pathBudget` steps, red beyond
   */
  updateOverlay() {
    const ov = this.overlay;
    if (ov === this.lastOv) return;
    this.lastOv = ov;
    const map = this.view.map;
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
      else this.areaL.set({ x: hx(ar.x, ar.y), z: hz(ar.x, ar.y), radius: ar.budget * CELL + 0.6, value: (wx, wz) => {
        // averaged over a small neighbourhood (leaving out ground that can't be walked) so the edge is a smooth curve;
        // limited by the distance to anything solid, so tables, barrels and walls get an edge of their own
        const gap = blockedGap(map, wx, wz), c = reachLeft(map, ar.g, ar.budget, wx, wz);
        if (c <= -90) return gap < 0 ? Math.max(gap, -0.5) : -99;
        let sum = c, n = 1;
        for (const [dx, dz] of [[0.22, 0], [-0.22, 0], [0, 0.22], [0, -0.22]]) { const v = reachLeft(map, ar.g, ar.budget, wx + dx, wz + dz); if (v > -90) { sum += v; n++; } }
        return Math.min(sum / n, gap);
      } });
    }
    if (ov?.aoe) this.aoeL.set({ x: hx(ov.aoe.x, ov.aoe.y), z: hz(ov.aoe.x, ov.aoe.y), radius: ov.aoe.r, edge: 0.3, shade: () => ({ c: ov.valid === false ? '#ff4040' : '#ffc850', a: 0.5 }), rim: ov.valid === false ? '#ff6060' : '#ffd878' });
    else this.aoeL.clear();
    const { path } = this.p;
    path.begin();
    if (ov?.path && ov.from) {
      const pts = [ov.from, ...ov.path.map((w) => [w[2] ?? hx(w[0], w[1]), w[3] ?? hz(w[0], w[1])])];
      const dot = (px, pz, big, ok) => path.add(px, this.surfAt(px, pz) + 0.05, pz, big, 1, big, 0, ok ? '#78e68c' : '#ff5a5a');
      let along = 0, next = 0.2;
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1], [bx, bz] = pts[i], len = Math.hypot(bx - ax, bz - az);
        for (; next <= along + len; next += 0.34) { const f = (next - along) / len; dot(ax + (bx - ax) * f, az + (bz - az) * f, 1, next <= ov.pathBudget * CELL + 1e-6); }
        along += len;
      }
      const [ex, ez] = pts[pts.length - 1];
      dot(ex, ez, 1.9, along <= ov.pathBudget * CELL + 1e-6);
    }
    path.end();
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
  updateRoute(me) {
    const hide = () => { this.routeRibbon.visible = this.routeEnd.visible = false; };
    const p = me?.route && this.rpos.get(me.id);
    if (!p) return hide();
    const pts = [[p.x, p.z]];
    const push = (x, z) => { const l = pts[pts.length - 1]; if (Math.hypot(x - l[0], z - l[1]) > 0.04) pts.push([x, z]); };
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
        const e = o && this.view.state.entities[o.userData.eid];
        if (e && e.type !== 'village_stairs') return [e.x, e.y]; // the stairs are ground: aim at the step, not the prop
      }
    }
    // march the ray over the height field (ground or water surface, whichever is higher), then refine
    const { origin: o, direction: d } = this.raycaster.ray;
    const player = this.view.state.entities[this.view.myEid];
    const above = (t) => {
      const x = o.x + d.x * t, z = o.z + d.z * t;
      return o.y + d.y * t - (this.walkY(player?.floor || 0, x, z) ?? Math.max(this.gy(x, z), WATER_Y));
    };
    let t0 = 0, t1 = 0;
    for (let t = 0.5; t < 250; t += 0.25) { if (above(t) <= 0) { t1 = t; break; } t0 = t; }
    if (!t1) { t1 = Math.max(0, (WATER_Y - o.y) / d.y); t0 = t1; }
    for (let k = 0; k < 12 && t1 - t0 > 1e-3; k++) { const m = (t0 + t1) / 2; if (above(m) > 0) t0 = m; else t1 = m; }
    const px = o.x + d.x * t1, pz = o.z + d.z * t1;
    this.pickPt = [px, pz];
    // pointing near a creature's feet counts as pointing at the creature (bodies are wider than a cell)
    let best = null, bd = 0.5;
    for (const [id, r] of this.creatures) {
      const e = this.view.state.entities[id];
      if (!e || e.dead) continue;
      const dd = Math.hypot(r.g.position.x - px, r.g.position.z - pz);
      if (dd < bd) { bd = dd; best = e; }
    }
    if (best) return [best.x, best.y];
    const sg = stairGeom(this.view.state.levelInfo);
    if (sg && onFlight(sg, px, pz)) return worldToHex(px, sg.sz); // a step: the flight is walked along its one row of cells
    return worldToHex(px, pz);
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
    this.chargedWater.mesh.material.uniforms.strike.value = -10;
    for (const f of this.fx) this.releaseFx(f);
    this.fx.length = 0;
    this.flash.intensity = 0;
    this.flashOwner = null;
  }
  releaseFx({obj}) {
    if (!obj) return;
    this.scene.remove(obj);
    obj.traverse(o => {
      if (o.isInstancedMesh) o.dispose();
      o.geometry?.dispose();
      if (o.material && !this.keepProgram(o)) o.material.dispose?.();
    });
  }
  /** three.js drops a shader program with its last material and links it again on the next cast,
   *  which can stall a frame. Keep one drawn material of each kind alive. */
  keepProgram({ material: m, isInstancedMesh }) {
    if (!this.gl.properties.get(m).currentProgram) return false; // never drawn: holds no program
    const key = [m.type, isInstancedMesh, m.side, m.flatShading, !!m.map, JSON.stringify(m.defines), m.vertexShader, m.fragmentShader].join('|');
    if (!this.keptFx.has(key)) this.keptFx.set(key, m);
    return this.keptFx.get(key) === m;
  }
  frostFx(f, W, add, ray) { // frost beam / nova: the shader cast from vfx/frost.js
    const origin = ray ? W(f.fx,f.fy,0.8) : W(f.x,f.y,0.045);
    const target = ray ? W(f.tx,f.ty,0.56) : null;
    const cast = frostCast(origin,target,f.r);
    this.flashAt(target || origin,'#93eaff',4*this.effects.flash);
    add(cast.mesh,ray ? 480 : 710,cast.update);
  }
  addFx(f, now = performance.now()) { // the showroom drives its own clock
    const W = (x, y, lift = 0.8) => new THREE.Vector3(hx(x, y), Math.max(this.th(x, y), WATER_Y) + lift, hz(x, y));
    const add = (obj, dur, upd) => { if (obj) this.scene.add(obj); this.fx.push({ obj, t0: now, dur, upd }); };
    // Element-keyed visuals: ELEMENT_FX[element][kind] where kind is the fx type ('beam', 'boom') or, for rules-layer
    // reactions ({type:'react'}), the reaction name. Unknown combinations fall through to the generic fx below.
    if (f.type === 'react' && f.reaction === 'freeze') this.reactLog.push({ reaction: 'freeze', x: f.x, y: f.y, t: performance.now() });
    const handler = f.element && ELEMENT_FX[f.element]?.[f.type === 'react' ? f.reaction : f.type];
    if (handler && handler.call(this, f, { W, add, now }) !== false) return;
    if (f.type === 'react') { this.addFx({ ...f, type: f.as || 'puff', element: undefined }, now); return; }
    switch (f.type) {
      case 'float': this.addFloat(f); return;
      case 'banner': this.showBanner(f.text); return;
      case 'shake': this.shake = Math.max(this.shake, f.p * 0.012); return;
      case 'puff': for (let i = 0; i < 10; i++) this.particle(W(f.x, f.y, 0.3), '#f4f7fa', 0.8, 1.4, 0.6, 26); return;
      case 'flare': setTimeout(() => { for (let i = 0; i < 6; i++) this.particle(W(f.x, f.y, 0.2), i % 2 ? '#ffb347' : '#ff5a1f', 1.2, 0.7, 1.6, 18); }, f.delay || 0); return;
      case 'chips': for (let i = 0; i < 10; i++) this.particle(W(f.x, f.y, 0.5), f.c, 1.8, 0.6, 1.2, 9, -6); return;
      case 'debris': for (let i = 0; i < 16; i++) this.particle(W(f.x, f.y, 0.4), '#9a6a3a', 2.4, 0.8, 2, 12, -7); return;
      case 'craft': for (let i = 0; i < 14; i++) this.particle(W(f.x, f.y, 1), f.c || '#ffd86b', 0.9, 0.9, 1.2, 9); return;
      case 'levelup': for (let i = 0; i < 40; i++) this.particle(W(f.x, f.y, 0.2), '#ffd86b', 1.2, 1.4, 2.2, 10); return;
      case 'rain': for (let i = 0; i < 90; i++) setTimeout(() => this.particle(new THREE.Vector3(hx(f.x, f.y) + (Math.random() - 0.5) * 5, this.th(f.x, f.y) + 4, hz(f.x, f.y) + (Math.random() - 0.5) * 5), '#9fd0ff', 0.05, 0.6, -6, 7, 0), i * 8); return;
      case 'proj': case 'throw': {
        const a = W(f.fx, f.fy, 0.8), b = W(f.tx, f.ty, f.type === 'throw' ? 0.2 : 0.7);
        const dur = f.ms || 120 + a.distanceTo(b) * 40;
        const m = new THREE.Mesh(f.type === 'throw' ? new THREE.BoxGeometry(0.16, 0.2, 0.16) : new THREE.SphereGeometry(f.big ? 0.16 : 0.08, 8, 6), basic(f.c || '#fff'));
        add(m, dur, (k) => {
          m.position.lerpVectors(a, b, k);
          if (f.type === 'throw') { m.position.y += Math.sin(k * Math.PI) * 1.6; m.rotation.x += 0.3; m.rotation.z += 0.2; }
          else if (Math.random() < 0.6) this.particle(m.position.clone(), f.c || '#fff', 0.1, 0.25, 0, f.big ? 14 : 7, 0);
        });
        return;
      }
      case 'beam': {
        const a = W(f.fx, f.fy, 0.8), b = W(f.tx, f.ty, 0.6);
        const len = a.distanceTo(b);
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, len, 6).rotateX(Math.PI / 2), basic(f.c, { transparent: true, blending: THREE.AdditiveBlending }));
        m.position.lerpVectors(a, b, 0.5); m.lookAt(b);
        add(m, 350, (k) => { m.material.opacity = 1 - k; m.scale.set(1 - k * 0.5, 1 - k * 0.5, 1); });
        return;
      }
      case 'bolt': case 'zap': {
        const bolt = f.type === 'bolt';
        const tiles = (f.tiles || []).slice(0,30);
        const [tx,ty] = bolt ? [f.tx,f.ty] : tiles[0] || [];
        if (tx == null) return;
        const map = this.view.map;
        const water = surfaceAt(this.view.state,map,map.idx(tx,ty))?.type === 'water';
        let paths;
        if (bolt) {
          paths = [{start:W(f.fx,f.fy,f.fh), end:W(tx,ty,water ? 0.075 : 0.6)}];
        } else if (water) {
          const u = this.chargedWater.mesh.material.uniforms;
          u.center.value.set(hx(tx,ty),hz(tx,ty));
          u.strike.value = now/1000;
          const spray = waterSpray(W(tx,ty,0.05),now);
          add(spray.mesh,720,spray.update);
          this.lastScan = -Infinity; // Refresh the charged footprint on the impact frame.
          paths = dischargePaths(tiles, (x,y) => W(x,y,0.075));
        } else {
          paths = tiles.map(([x,y], i) => {
            const center = W(x,y,0.11);
            const offset = new THREE.Vector3(Math.cos(i*2.4),0,Math.sin(i*2.4)).multiplyScalar(0.26);
            return { start: center.clone().sub(offset), end: center.add(offset), surface: true };
          });
        }
        if (!paths.length) return;
        const arc = lightning(paths, now, this.effects);
        if (bolt) {
          this.flashAt(W(f.tx, f.ty, 0), '#ad8aff', 6*this.effects.flash);
          this.flashOwner = arc;
        }
        add(arc.mesh, bolt ? 420 : 500, k => {
          const intensity = arc.update(k);
          if (this.flashOwner === arc) {
            this.flash.intensity = intensity;
            if (k >= 1) this.flashOwner = null;
          }
        });
        return;
      }
      case 'boom': {
        const c = W(f.x, f.y, 0.4);
        const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), basic(f.c || '#ff7a2e', { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
        m.position.copy(c);
        const R = f.r + 0.7;
        add(m, 550, (k) => { const s = R * (0.25 + k * 0.9); m.scale.set(s, s * 0.7, s); m.material.opacity = 0.9 * (1 - k); });
        for (let i = 0; i < 12 + f.r * 14; i++) this.particle(c.clone(), i % 2 ? '#ffd27a' : f.c || '#ff6a1c', 1.6 + f.r, 0.7, 2.5, 16, -4);
        for (let i = 0; i < 6 + f.r * 5; i++) this.particle(c.clone(), '#555049', 0.8 + f.r * 0.5, 1.6, 1.4, 30, 0.6);
        this.flashAt(c, f.c || '#ffb060', 10 + f.r * 6);
        return;
      }
      case 'splash': {
        const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 24).rotateX(-Math.PI / 2), basic(f.c, { transparent: true, side: THREE.DoubleSide, depthWrite: false }));
        m.position.copy(W(f.x, f.y, 0.08));
        const R = (f.r || 0) + 0.5;
        add(m, 450, (k) => { const s = R * (0.3 + k); m.scale.set(s, 1, s); m.material.opacity = 1 - k; });
        for (let i = 0; i < 10; i++) this.particle(W(f.x, f.y, 0.2), f.c, 1.2, 0.5, 2, 10, -6);
        return;
      }
      case 'hit': {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), basic('#ffffff', { transparent: true, depthWrite: false }));
        m.position.copy(W(f.x, f.y, 0.6));
        add(m, 180, (k) => { m.material.opacity = 0.7 * (1 - k); m.scale.setScalar(1 + k); });
        return;
      }
      case 'swing': {
        const m = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.035, 4, 16, Math.PI * 0.9).rotateX(Math.PI / 2), basic('#ffffff', { transparent: true, depthWrite: false }));
        m.position.copy(W(f.x, f.y, 0.65));
        const ang = f.tx != null ? Math.atan2(hx(f.tx, f.ty) - hx(f.x, f.y), hz(f.tx, f.ty) - hz(f.x, f.y)) : 0;
        add(m, 220, (k) => { m.rotation.y = ang - 0.9 + k * 1.4; m.material.opacity = 1 - k; });
        return;
      }
      case 'ping': {
        const grp = new THREE.Group();
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.5, 24).rotateX(-Math.PI / 2), basic(f.c || '#fff', { transparent: true, side: THREE.DoubleSide, depthWrite: false }));
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 4, 6).translate(0, 2, 0), basic(f.c || '#fff', { transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending }));
        grp.add(ring, beam);
        grp.position.copy(W(f.x, f.y, 0.05));
        add(grp, 2500, (k) => { const s = 1 + ((k * 5) % 1) * 1.5; ring.scale.set(s, 1, s); ring.material.opacity = 1 - k; beam.material.opacity = 0.6 * (1 - k); });
        return;
      }
    }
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
    g.setDrawRange(0, n);
    P.needsUpdate = Cc.needsUpdate = Sz.needsUpdate = A.needsUpdate = true;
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
    const seen = new Set();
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
        const isP = e.kind === 'player', npc = e.kind === 'npc';
        pl.d.className = 'plate ' + (isP ? 'pl' : npc ? 'np' : 'en') + (id === myId ? ' me' : '');
        pl.d.innerHTML = (isP || npc || ENEMIES[e.type]?.boss ? `<b>${esc(e.name)}${isP && !e.online ? ' (offline)' : ''}${e.downed ? ' — DOWN' : ''}</b>` : '') +
          (npc ? '' : `<i><s style="width:${(100 * Math.max(0, e.hp)) / e.maxHp}%"></s></i>`) +
          `<span>${Object.keys(e.st || {}).map((s) => `<em style="background:${STATUS[s].c}"></em>`).join('')}</span>`;
      }
      pl.d.style.transform = `translate(${((V.x + 1) / 2) * this.cv.clientWidth}px, ${((1 - V.y) / 2) * this.cv.clientHeight}px) translate(-50%, -100%)`;
    }
    for (const [id, pl] of this.plates) if (!seen.has(id)) { pl.d.remove(); this.plates.delete(id); }
    const now = performance.now();
    this.floats = this.floats.filter((f) => {
      const age = (now - f.t0) / 1000;
      if (age > 1.4) { f.d.remove(); return false; }
      V.set(f.x + f.jitter, this.surfAt(f.x, f.y) + 1.4 + age * 0.9, f.y).project(this.camera);
      f.d.style.transform = `translate(${((V.x + 1) / 2) * this.cv.clientWidth}px, ${((1 - V.y) / 2) * this.cv.clientHeight}px) translate(-50%, -50%)`;
      f.d.style.opacity = Math.min(1, 2 * (1.4 - age));
      return true;
    });
  }

  // ------------------------------------------------------------ smooth movement
  /**
   * The simulation moves creatures along straight legs and reports where they stand (`wx`, `wz`), plus
   * the corners they turned at since the last report (`tr`). The network delivers those reports in
   * uneven 10 Hz bursts, so each creature's drawn position walks the queue of reported points at the
   * host's steady pace (a bit faster when it falls behind) and eases towards that point, which rounds
   * the corners a little instead of snapping to them.
   */
  moveCreatures(S, dt) {
    const combat = !!S.combat;
    const pace = (combat ? 1000 / 85 : 1000 / 68) * CELL; // metres per second, matching the host's walking speed
    for (const e of Object.values(S.entities)) {
      if (e.kind === 'object') continue;
      const [tx, tz] = entPos(e);
      let p = this.rpos.get(e.id);
      if (!p) { this.rpos.set(e.id, (p = { x: tx, z: tz, cx: tx, cz: tz, q: [], lx: tx, lz: tz })); continue; }
      if (tx !== p.lx || tz !== p.lz) {
        if (Math.hypot(tx - p.lx, tz - p.lz) > 6 || p.q.length > 40) { p.q = []; p.x = p.cx = tx; p.z = p.cz = tz; }
        else {
          if (e.tr) for (const pt of e.tr) p.q.push(pt);
          p.q.push([tx, tz]);
        }
        p.lx = tx; p.lz = tz;
      }
      let left = 0, qx = p.cx, qz = p.cz;
      for (const [x, z] of p.q) { left += Math.hypot(x - qx, z - qz); qx = x; qz = z; }
      let step = pace * (1 + 0.6 * Math.max(0, left - 1.2)) * dt;
      while (step > 0 && p.q.length) {
        const [qx, qz] = p.q[0], d = Math.hypot(qx - p.cx, qz - p.cz);
        if (d <= step) { p.cx = qx; p.cz = qz; step -= d; p.q.shift(); }
        else { p.cx += ((qx - p.cx) / d) * step; p.cz += ((qz - p.cz) / d) * step; step = 0; }
      }
      const k = 1 - Math.exp(-dt * 36); // a short ease: enough to hide the 10 Hz steps, too little to cut a corner through a wall
      p.x += (p.cx - p.x) * k; p.z += (p.cz - p.z) * k;
    }
  }

  // ------------------------------------------------------------ main frame
  /**
   * Compile the shaders of everything in `object` before it is drawn, side by side and away from the page. The first frame
   * would compile them one after another and stand still meanwhile. Returns a promise.
   */
  warm(object = this.scene) {
    // Like compileAsync() of three, which never ends if a material is disposed of while it waits.
    const left = this.gl.compile(object, this.camera, this.scene);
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
    if (v.map !== this.builtMap || (v.state.levelInfo?.wallRev || 0) !== (this.wallRev || 0)) this.resetWorld(); // (also when a blast has brought a wall down)
    const S = v.state, t = now / 1000;
    this.moveCreatures(S, dt);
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
    // camera: ox/oy is where the view is aimed relative to the selected character. While the character walks:
    //   - on screen: the camera follows and eases back onto him (a panned-away view drifts home instead of keeping its offset)
    //   - off screen (or while you are panning): the camera stays exactly where it is
    if (me) {
      const p = this.rpos.get(me.id) || posOf(me);
      const last = this.camLast;
      this.camLast = { x: p.x, z: p.z };
      if (last) {
        const dx = p.x - last.x, dz = p.z - last.z, moved = Math.hypot(dx, dz);
        if (moved > 3) this.cam.ox = this.cam.oy = 0; // teleported (stairs, level change): look at the new spot
        else if (moved > 1e-5) {
          const panning = performance.now() - (this.lastPanAt || -1e9) < 600;
          if (panning || !this.onScreen(p)) { this.cam.ox -= dx; this.cam.oy -= dz; } // the character leaves, the aim stays put
          else { const k = 1 - Math.exp(-dt * 4); this.cam.ox -= this.cam.ox * k; this.cam.oy -= this.cam.oy * k; }
        }
      }
      const tx = p.x + this.cam.ox, tz = p.z + this.cam.oy;
      const k = Math.hypot(tx - this.cam.x, tz - this.cam.y) > 12 ? 1 : Math.min(1, dt * 7);
      this.cam.x += (tx - this.cam.x) * k;
      this.cam.y += (tz - this.cam.y) * k;
    }
    const dist = 17 / this.cam.zoom;
    const gt = this.surfAt(this.cam.x, this.cam.y) * 0.8 + 0.3;
    this.camH = this.camH == null || Math.abs(gt - this.camH) > 6 ? gt : this.camH + (gt - this.camH) * Math.min(1, dt * 3);
    const ty = this.camH;
    const cp = Math.cos(this.cam.pitch);
    let sx = 0, sy = 0;
    if (this.shake > 0.005) { sx = (Math.random() - 0.5) * this.shake; sy = (Math.random() - 0.5) * this.shake; this.shake *= 0.88; } else this.shake = 0;
    this.camera.position.set(this.cam.x + Math.sin(this.cam.yaw) * cp * dist + sx, ty + Math.sin(this.cam.pitch) * dist + sy, this.cam.y + Math.cos(this.cam.yaw) * cp * dist);
    this.camera.lookAt(this.cam.x + sx, ty, this.cam.y);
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
        g.visible = e.type === 'village_stairs' || !(upstairs && inHall && (e.floor || 0) === 0);
      }
    }
    this.scene.fog.near = dist + 6; this.scene.fog.far = dist + 42;
    this.sun.position.set(this.cam.x, 0, this.cam.y).add(this.rig.sun);
    this.sun.target.position.set(this.cam.x, 0, this.cam.y);
    // combat mood
    const inCombat = !!S.combat;
    this.cv.parentElement.classList.toggle('in-combat', inCombat);
    const dl = daylight(S.time ?? 540);
    const sky = new THREE.Color('#0b1220').lerp(new THREE.Color(inCombat ? '#a39a96' : '#9bb7c9'), dl).lerp(new THREE.Color('#c9825a'), 4 * dl * (1 - dl) * 0.55);
    this.scene.background.lerp(sky, Math.min(1, dt * 2));
    this.scene.fog.color.copy(this.scene.background);
    this.sun.intensity = (0.45 + 2.15 * dl) * this.rig.key;
    this.sun.color.set('#7f98ff').lerp(C.set('#fff0d8'), dl).lerp(C.set('#ffad6b'), 4 * dl * (1 - dl) * 0.6);
    this.hemi.intensity = (0.55 + 0.95 * dl) * this.rig.fill;
    this.hemi.color.set('#5a6c9a').lerp(C.set('#dfeaff'), dl);
    this.gl.toneMappingExposure = 0.95 + 0.1 * dl;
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

    if (now - this.lastScan > 250) {
      this.lastScan = now;
      this.scanObjects(S);
      const ss = JSON.stringify(S.surfaces) + JSON.stringify(S.ground || 0);
      if (ss !== this.surfSig) { this.surfSig = ss; this.rebuildSurfaces(S); }
    }
    this.fadeSpills(S, now);
    this.updateCreatures(S, t, dt);
    this.updateFlames(S, t);
    this.updateLiquids(S, t, dl);
    this.surf.ice.mesh.material.uniforms.daylight.value = dl;
    this.updateOverlay();
    this.updateRoute(me);
    if (this.hover && v.map.inb(...this.hover)) {
      const [x, y] = this.hover;
      const c = (v.index?.at.get(v.map.idx(x, y)) || []).find((e) => e.kind !== 'object' && !e.dead);
      const r = c && this.creatures.get(c.id);
      // around a creature: follow its feet; on the ground: a small glowing point where you point
      const pp = !r && this.pickPt && worldToHex(...this.pickPt)[0] === x && worldToHex(...this.pickPt)[1] === y ? this.pickPt : null;
      const px = r ? r.g.position.x : pp ? pp[0] : hx(x, y), pz = r ? r.g.position.z : pp ? pp[1] : hz(x, y), rad = r ? 0.42 : 0.2;
      this.hoverMesh.visible = true;
      this.hoverMesh.position.set(px, (r ? r.y : this.surfAt(px, pz)) + 0.06, pz);
      const breathe = Math.sin(t * 3);
      const gs = rad * 3.6 * (1 + breathe * 0.08); // glow diameter: small on open ground, wider around a creature's feet
      this.hoverGlow.scale.set(gs, 1, gs);
      this.hoverGlow.material.opacity = 0.85 + breathe * 0.12;
      this.hoverCore.scale.setScalar(r ? 1.5 : 1);
      this.hoverBeam.scale.set(r ? 1.6 : 1, r ? 1.3 : 1, r ? 1.6 : 1);
      for (const q of this.hoverBeam.children) q.material.opacity = 0.34 + breathe * 0.06;
    } else this.hoverMesh.visible = false;
    // pulse lit dynamic objects (forge glow) and steam drift
    this.p.steam.mesh.position.y = Math.sin(t * 1.5) * 0.05;
    this.waterTime.value = t;
    blow(dt, this.wind ?? windAt(S));
    this.flash.intensity *= Math.pow(0.02, dt);
    // fx
    this.fx = this.fx.filter((f) => {
      const k = Math.min(1, (now - f.t0) / f.dur);
      f.upd?.(k, dt);
      if (k >= 1) { this.releaseFx(f); return false; }
      return true;
    });
    this.updateParticles(dt);
    this.gl.render(this.scene, this.camera);
    this.postAA.render();
    this.updatePlates(S);
  }
}

// ================================================================ model builders
const G = {
  torso: new THREE.CylinderGeometry(0.19, 0.24, 0.52, 10),
  robe: new THREE.ConeGeometry(0.3, 0.8, 10),
  head: new THREE.SphereGeometry(0.16, 12, 10),
  leg: new THREE.BoxGeometry(0.1, 0.32, 0.11),
  arm: new THREE.BoxGeometry(0.08, 0.38, 0.08),
  blade: new THREE.BoxGeometry(0.04, 0.6, 0.09),
  hood: new THREE.ConeGeometry(0.2, 0.32, 10),
  horn: new THREE.ConeGeometry(0.05, 0.22, 6),
  staff: new THREE.CylinderGeometry(0.025, 0.03, 1.2, 6),
  orb: new THREE.SphereGeometry(0.09, 10, 8),
  shield: new THREE.CylinderGeometry(0.22, 0.22, 0.05, 14),
  bow: new THREE.TorusGeometry(0.32, 0.018, 4, 16, Math.PI),
  flask: new THREE.SphereGeometry(0.06, 8, 6),
  pack: new THREE.BoxGeometry(0.3, 0.32, 0.16),
};
const mesh = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; return m; };

function humanoid(inner, { body, head = '#e3b48b', legs, robe = false }) {
  const legM = lam(legs || new THREE.Color(body).multiplyScalar(0.55).getStyle());
  if (robe) inner.add(mesh(G.robe, lam(body), 0, 0.42, 0));
  else {
    inner.add(mesh(G.leg, legM, -0.09, 0.16, 0), mesh(G.leg, legM, 0.09, 0.16, 0));
    inner.add(mesh(G.torso, lam(body), 0, 0.58, 0));
  }
  inner.add(mesh(G.arm, lam(body), -0.27, 0.6, 0, 0, 0, 0.15), mesh(G.arm, lam(body), 0.27, 0.6, 0, 0, 0, -0.15));
  inner.add(mesh(G.head, lam(head), 0, 0.98, 0));
}
const sword = (inner, c = '#d8dde2') => inner.add(mesh(G.blade, lam(c), 0.33, 0.62, 0.14, 0.9, 0, 0));
const staff = (inner, orb) => { inner.add(mesh(G.staff, lam('#7a5530'), 0.33, 0.62, 0.05)); inner.add(mesh(G.orb, basic(orb), 0.33, 1.24, 0.05)); };
const bow = (inner) => inner.add(mesh(G.bow, lam('#8a5a30'), -0.32, 0.65, 0.1, 0, Math.PI / 2, Math.PI / 2));

function buildCreature(e) {
  const g = new THREE.Group(), inner = new THREE.Group();
  g.add(inner);
  const r = { g, inner, h: 1.1, float: false, squash: false };
  if (e.kind === 'player') {
    humanoid(inner, { body: e.color, robe: e.cls === 'elementalist' });
    if (e.cls === 'sellsword') sword(inner);
    const off = e.eq?.offhand?.id;
    if (off === 'wooden_shield' || off === 'iron_shield') inner.add(mesh(G.shield, lam(off === 'iron_shield' ? '#b9c0c6' : '#8a5a30'), -0.32, 0.6, 0.05, Math.PI / 2, 0, 0.1));
    if (off === 'torch' || off === 'lit_torch') inner.add(mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.5, 6), lam('#6b4526'), -0.3, 0.75, 0.12, 0.25, 0, 0), mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.08, 6), lam(off === 'lit_torch' ? '#3a2a1a' : '#d9cfb8'), -0.3, 0.99, 0.12));
    if (e.cls === 'ranger') { bow(inner); inner.add(mesh(G.hood, lam('#3e5a2e'), 0, 1.12, 0)); inner.add(mesh(G.pack, lam('#6b4a2a'), 0, 0.62, -0.2)); }
    if (e.cls === 'alchemist') { inner.add(mesh(G.pack, lam('#6b4a2a'), 0, 0.62, -0.2)); ['#e8435a', '#6fcf3f', '#ff9a2e'].forEach((c, i) => inner.add(mesh(G.flask, basic(c), -0.12 + i * 0.12, 0.4, 0.22))); }
    if (e.cls === 'elementalist') { staff(inner, '#c3a6ff'); inner.add(mesh(G.hood, lam('#2c2a48'), 0, 1.15, 0, 0, 0, 0)); }
  } else if (e.kind === 'npc') {
    humanoid(inner, { body: '#c9a15e' });
    inner.add(mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.03, 14), lam('#5a3a1a'), 0, 1.1, 0), mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.2, 12), lam('#5a3a1a'), 0, 1.2, 0));
    inner.add(mesh(new THREE.BoxGeometry(0.4, 0.5, 0.25), lam('#7a5530'), 0, 0.68, -0.25));
  } else {
    const d = ENEMIES[e.type];
    switch (e.type) {
      case 'wolf': {
        const m = lam('#8d8d8d'), dk = lam('#6a6a6a');
        inner.add(mesh(new THREE.BoxGeometry(0.3, 0.28, 0.7), m, 0, 0.45, 0));
        inner.add(mesh(new THREE.BoxGeometry(0.24, 0.24, 0.3), m, 0, 0.58, 0.42), mesh(new THREE.BoxGeometry(0.12, 0.1, 0.16), dk, 0, 0.53, 0.62));
        inner.add(mesh(G.horn, dk, -0.08, 0.76, 0.38), mesh(G.horn, dk, 0.08, 0.76, 0.38));
        for (const [x, z] of [[-0.1, 0.25], [0.1, 0.25], [-0.1, -0.25], [0.1, -0.25]]) inner.add(mesh(new THREE.BoxGeometry(0.08, 0.32, 0.08), dk, x, 0.16, z));
        inner.add(mesh(new THREE.BoxGeometry(0.07, 0.07, 0.35), m, 0, 0.55, -0.48, 0.6, 0, 0));
        r.h = 0.8;
        break;
      }
      case 'slime': {
        inner.add(mesh(new THREE.SphereGeometry(0.4, 14, 10).scale(1, 0.75, 1).translate(0, 0.3, 0), new THREE.MeshStandardMaterial({ color: '#58b947', transparent: true, opacity: 0.75, roughness: 0.15 })));
        inner.add(mesh(new THREE.SphereGeometry(0.13, 8, 6), lam('#2e6b23'), 0, 0.3, 0));
        inner.add(mesh(new THREE.SphereGeometry(0.05, 6, 4), basic('#111'), -0.1, 0.42, 0.33), mesh(new THREE.SphereGeometry(0.05, 6, 4), basic('#111'), 0.1, 0.42, 0.33));
        r.squash = true; r.h = 0.7;
        break;
      }
      case 'frost_wisp': {
        inner.add(mesh(new THREE.SphereGeometry(0.2, 12, 10), basic('#e6f8ff'), 0, 0.5, 0));
        inner.add(mesh(new THREE.SphereGeometry(0.36, 12, 10), new THREE.MeshBasicMaterial({ color: '#8fdcff', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0.5, 0));
        const l = new THREE.PointLight('#8fdcff', 2, 4, 1.5); l.position.y = 0.5; inner.add(l);
        r.float = true; r.h = 0.9;
        break;
      }
      case 'fire_imp':
        humanoid(inner, { body: '#c9401f', head: '#e2552b' });
        inner.add(mesh(G.horn, lam('#2a1a10'), -0.08, 1.15, 0), mesh(G.horn, lam('#2a1a10'), 0.08, 1.15, 0));
        inner.scale.setScalar(0.72);
        { const l = new THREE.PointLight('#ff7a2e', 1.5, 3, 1.5); l.position.y = 0.8; inner.add(l); }
        r.h = 0.85;
        break;
      case 'storm_giant':
        humanoid(inner, { body: '#6f86b8', head: '#b9c6e6', legs: '#4d5f8a' });
        inner.add(mesh(new THREE.SphereGeometry(0.04, 6, 4), basic('#fff6a0'), -0.06, 1.0, 0.14), mesh(new THREE.SphereGeometry(0.04, 6, 4), basic('#fff6a0'), 0.06, 1.0, 0.14));
        inner.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.2, 6), lam('#c9b93a'), 0.4, 0.8, 0.1), mesh(new THREE.OctahedronGeometry(0.14), basic('#fff38a'), 0.4, 1.45, 0.1));
        inner.scale.setScalar(1.8);
        { const l = new THREE.PointLight('#bcd0ff', 1.6, 5, 1.5); l.position.y = 1; inner.add(l); }
        r.h = 2;
        break;
      case 'hydra': {
        const sk = lam('#4f8f4a');
        inner.add(mesh(new THREE.SphereGeometry(0.42, 10, 8).scale(1.1, 0.7, 1.4), sk, 0, 0.35, 0));
        for (const [ox, ang] of [[-0.25, -0.35], [0, 0], [0.25, 0.35]]) {
          inner.add(mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.85, 7), sk, ox, 0.8, 0.35, 0.45, 0, ang));
          inner.add(mesh(new THREE.SphereGeometry(0.12, 8, 6).scale(1, 0.8, 1.3), lam('#5fa55a'), ox + ang * 0.35, 1.2, 0.6));
          inner.add(mesh(new THREE.SphereGeometry(0.02, 5, 4), basic('#ffe45a'), ox + ang * 0.35 - 0.05, 1.24, 0.7), mesh(new THREE.SphereGeometry(0.02, 5, 4), basic('#ffe45a'), ox + ang * 0.35 + 0.05, 1.24, 0.7));
        }
        inner.scale.setScalar(1.3);
        r.h = 1.6;
        break;
      }
      case 'ash_husk':
        humanoid(inner, { body: '#56504b', head: '#6a635d', legs: '#3f3a36' });
        inner.add(mesh(new THREE.SphereGeometry(0.035, 6, 4), basic('#ff9a3a'), -0.06, 1.0, 0.14), mesh(new THREE.SphereGeometry(0.035, 6, 4), basic('#ff9a3a'), 0.06, 1.0, 0.14));
        sword(inner, '#3a3330');
        break;
      case 'magma_warden':
        humanoid(inner, { body: '#3a2a24', head: '#4a3228', legs: '#2a1f1a' });
        inner.add(mesh(G.horn, lam('#2a1a10'), -0.12, 1.12, 0, 0, 0, 0.5), mesh(G.horn, lam('#2a1a10'), 0.12, 1.12, 0, 0, 0, -0.5));
        inner.add(mesh(new THREE.BoxGeometry(0.34, 0.3, 0.2), basic('#ff6a1c'), 0, 0.78, 0.12));
        inner.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 6), lam('#3a2a20'), 0.38, 0.7, 0.1), mesh(new THREE.BoxGeometry(0.06, 0.4, 0.34), basic('#ff8a2e'), 0.38, 1.15, 0.22));
        inner.scale.setScalar(1.45);
        { const l = new THREE.PointLight('#ff6a1c', 2, 5, 1.5); l.position.y = 0.9; inner.add(l); }
        r.h = 1.6;
        break;
      case 'sand_scorpion': {
        const sh = lam('#b8914f');
        inner.add(mesh(new THREE.SphereGeometry(0.28, 8, 6).scale(1, 0.55, 1.4), sh, 0, 0.22, 0));
        inner.add(mesh(new THREE.SphereGeometry(0.14, 8, 6), sh, 0, 0.24, 0.36));
        for (const sx of [-1, 1]) inner.add(mesh(new THREE.BoxGeometry(0.06, 0.06, 0.34), sh, sx * 0.2, 0.2, 0.52, 0, sx * 0.4, 0), mesh(new THREE.SphereGeometry(0.07, 6, 4), lam('#8c6a34'), sx * 0.3, 0.2, 0.7));
        for (let i = 0; i < 4; i++) inner.add(mesh(new THREE.SphereGeometry(0.09 - i * 0.01, 6, 4), sh, 0, 0.3 + i * 0.12, -0.3 - i * 0.08));
        inner.add(mesh(new THREE.ConeGeometry(0.05, 0.14, 5), basic('#7a2a1a'), 0, 0.76, -0.55, 2.6, 0, 0));
        r.h = 0.6;
        break;
      }
      case 'glass_colossus':
        humanoid(inner, { body: '#9fd8c8', head: '#bfece0', legs: '#7ab8a8' });
        for (const [px, py, pz] of [[-0.25, 1.1, 0], [0.25, 1.1, 0], [0, 1.25, 0.1]]) inner.add(mesh(new THREE.ConeGeometry(0.07, 0.3, 5), lam('#d8f6ee'), px, py, pz));
        inner.add(mesh(new THREE.SphereGeometry(0.035, 6, 4), basic('#fff6a0'), -0.06, 1.0, 0.14), mesh(new THREE.SphereGeometry(0.035, 6, 4), basic('#fff6a0'), 0.06, 1.0, 0.14));
        inner.scale.setScalar(1.55);
        r.h = 1.7;
        break;
      case 'skeleton':
        humanoid(inner, { body: '#e8e2cf', head: '#f0ead8', legs: '#cfc8b2' });
        inner.add(mesh(new THREE.SphereGeometry(0.035, 6, 4), basic('#111'), -0.06, 1.0, 0.14), mesh(new THREE.SphereGeometry(0.035, 6, 4), basic('#111'), 0.06, 1.0, 0.14));
        sword(inner, '#9a7a5a');
        break;
      case 'storm_cultist':
        humanoid(inner, { body: '#c9b93a', robe: true });
        inner.add(mesh(G.hood, lam('#5a5320'), 0, 1.12, 0));
        staff(inner, '#fff38a');
        break;
      case 'bandit_archer':
        humanoid(inner, { body: '#b5651d' });
        inner.add(mesh(G.hood, lam('#5a3010'), 0, 1.12, 0));
        bow(inner);
        break;
      case 'warlord':
        humanoid(inner, { body: '#8f2424', legs: '#3a2a20' });
        inner.add(mesh(G.horn, lam('#e8e2cf'), -0.12, 1.12, 0, 0, 0, 0.5), mesh(G.horn, lam('#e8e2cf'), 0.12, 1.12, 0, 0, 0, -0.5));
        inner.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 6), lam('#5a3a1a'), 0.35, 0.7, 0.1), mesh(new THREE.BoxGeometry(0.05, 0.35, 0.3), lam('#c9cfd4'), 0.35, 1.15, 0.22));
        inner.scale.setScalar(1.35);
        r.h = 1.5;
        break;
      default: // bandit
        humanoid(inner, { body: d.color });
        inner.add(mesh(G.hood, lam('#5a1a10'), 0, 1.12, 0));
        sword(inner);
    }
  }
  return r;
}

function buildObject(e, open, climb) {
  const g = new THREE.Group();
  const stone = lam('#7d7a75'), wood = lam('#7a5130'), dark = lam('#3a2a1a');
  switch (e.type) {
    case 'village_stairs':
      for (let i = 0; i < 10; i++) g.add(mesh(new THREE.BoxGeometry(.24, .24 * (i + 1), 1), wood, -1.08 + i * .24, .12 * (i + 1), 0));
      break;
    case 'scaffold': case 'burning_scaffold': {
      // a timber frame against the rock face (+z points at the cliff), a ladder up the front
      const H = climb.h + 0.35, w = e.type === 'burning_scaffold' ? lam('#3b2a1a') : wood, plank = e.type === 'burning_scaffold' ? lam('#2d2016') : lam('#9a6b3e');
      for (const [px, pz] of [[-0.3, -0.15], [0.3, -0.15], [-0.3, 0.3], [0.3, 0.3]]) g.add(mesh(new THREE.BoxGeometry(0.07, H, 0.07), w, px, H / 2, pz));
      for (let y = 0.45; y < H; y += 0.45) {
        g.add(mesh(new THREE.BoxGeometry(0.66, 0.05, 0.05), w, 0, y, -0.15), mesh(new THREE.BoxGeometry(0.05, 0.05, 0.5), w, -0.3, y - 0.2, 0.08, 0.6, 0, 0));
      }
      g.add(mesh(new THREE.BoxGeometry(0.7, 0.05, 0.55), plank, 0, H - 0.3, 0.1)); // landing at the top
      for (let y = 0.2; y < H - 0.2; y += 0.22) g.add(mesh(new THREE.BoxGeometry(0.36, 0.035, 0.04), w, 0, y, -0.26)); // ladder rungs
      g.add(mesh(new THREE.BoxGeometry(0.04, H, 0.04), w, -0.18, H / 2, -0.27), mesh(new THREE.BoxGeometry(0.04, H, 0.04), w, 0.18, H / 2, -0.27));
      break;
    }
    case 'ledge': {
      // stone steps climbing into the rock face (+z)
      const n = Math.max(2, Math.round(climb.h / 0.3));
      for (let i = 0; i < n; i++) {
        const k = (i + 1) / n;
        g.add(mesh(new THREE.BoxGeometry(0.5 - i * 0.03, 0.14, 0.26), lam('#8d877e', { flatShading: true }), (hash(e.x, i, 3) - 0.5) * 0.12, k * climb.h - 0.05, -0.15 + k * 0.45, 0, (hash(e.x, e.y, i) - 0.5) * 0.4, 0));
      }
      break;
    }
    case 'well':
      g.add(mesh(new THREE.CylinderGeometry(0.42, 0.45, 0.5, 14, 1, true), lam('#8a8680', { side: THREE.DoubleSide }), 0, 0.25, 0));
      g.add(mesh(new THREE.CircleGeometry(0.4, 14).rotateX(-Math.PI / 2), lam('#1d4a70'), 0, 0.3, 0));
      g.add(mesh(new THREE.BoxGeometry(0.06, 1, 0.06), wood, -0.38, 0.5, 0), mesh(new THREE.BoxGeometry(0.06, 1, 0.06), wood, 0.38, 0.5, 0));
      g.add(mesh(new THREE.ConeGeometry(0.62, 0.35, 4), lam('#8b3a2a'), 0, 1.15, 0, 0, Math.PI / 4, 0));
      break;
    case 'trap': {
      const c = { powder: '#8a6a4a', frost: '#8fdcff', oil: '#d9a441' }[e.tk] || '#888';
      g.add(mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 8), lam('#4a4036'), 0, 0.02, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 6), basic(c), 0, 0.05, 0));
      g.add(mesh(new THREE.BoxGeometry(0.5, 0.012, 0.012), lam('#cfc4a8'), 0, 0.09, 0.0));
      break;
    }
    case 'hive':
      g.add(mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.3, 6), wood, 0, 0.65, 0));
      for (let i = 0; i < 4; i++) g.add(mesh(new THREE.CylinderGeometry(0.32 - i * 0.05, 0.36 - i * 0.05, 0.14, 10), lam(i % 2 ? '#c8962e' : '#e0b040'), 0, 1.38 + i * 0.13, 0));
      g.add(mesh(new THREE.CircleGeometry(0.06, 8), basic('#201208'), 0, 1.5, 0.33, 0, 0, 0));
      break;
    case 'bee_swarm':
      for (let i = 0; i < 14; i++) { const a = i * 2.4; g.add(mesh(new THREE.SphereGeometry(0.035, 5, 4), basic(i % 2 ? '#f1c232' : '#2a2014'), Math.cos(a) * (0.15 + (i % 4) * 0.08), 0.6 + (i % 5) * 0.12, Math.sin(a) * (0.15 + (i % 3) * 0.1))); }
      break;
    case 'sluice': case 'sluice_open': {
      const open = e.type === 'sluice_open';
      for (const px of [-0.6, 0.6]) g.add(mesh(new THREE.BoxGeometry(0.16, 1.5, 0.3), wood, px, 0.75, 0));
      g.add(mesh(new THREE.BoxGeometry(1.5, 0.14, 0.3), wood, 0, 1.5, 0));
      g.add(mesh(new THREE.BoxGeometry(1.1, 1.2, 0.1), lam('#5a4630'), 0, open ? 1.45 : 0.62, 0));
      g.add(mesh(new THREE.BoxGeometry(0.05, 0.5, 0.05), lam('#9aa3ab'), 0, 1.7, 0));
      break;
    }
    case 'frozen_falls': {
      const ice = lam('#bfe8ff', { flatShading: true, transparent: true, opacity: 0.85 });
      g.add(mesh(new THREE.BoxGeometry(1.1, 2.2, 0.5), ice, 0, 1.1, 0));
      for (const [px, h] of [[-0.35, 2.6], [0, 2.9], [0.35, 2.4]]) g.add(mesh(new THREE.ConeGeometry(0.18, h, 5), ice, px, h / 2, 0.15));
      for (const px of [-0.7, 0.7]) g.add(mesh(new THREE.DodecahedronGeometry(0.35), lam('#6f6a64', { flatShading: true }), px, 0.3, 0));
      break;
    }
    case 'loose_rock':
      for (const [px, py, pz, r] of [[0, 0.3, 0, 0.38], [0.35, 0.22, 0.1, 0.26], [-0.3, 0.2, 0.15, 0.24], [0.05, 0.62, -0.05, 0.22]]) g.add(mesh(new THREE.DodecahedronGeometry(r), lam('#8d877e', { flatShading: true }), px, py, pz));
      break;
    case 'lightning_rod': {
      const iron = lam('#9aa3ab');
      g.add(mesh(new THREE.CylinderGeometry(0.03, 0.05, 2.6, 6), iron, 0, 1.3, 0));
      g.add(mesh(new THREE.ConeGeometry(0.05, 0.3, 6), iron, 0, 2.75, 0));
      for (const a of [0, 2.1, 4.2]) g.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.45, 4), iron, Math.cos(a) * 0.1, 2.35, Math.sin(a) * 0.1, Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7));
      g.add(mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.12, 8), stone, 0, 0.06, 0));
      break;
    }
    case 'oil_seep':
      g.add(mesh(new THREE.CircleGeometry(0.62, 14).rotateX(-Math.PI / 2), basic('#15110d'), 0, 0.02, 0));
      g.add(mesh(new THREE.CircleGeometry(0.3, 12).rotateX(-Math.PI / 2), basic('#2b2217'), 0.12, 0.03, -0.08));
      for (const [px, pz] of [[0.5, 0.2], [-0.45, 0.3], [0.1, -0.55]]) g.add(mesh(new THREE.DodecahedronGeometry(0.1), stone, px, 0.06, pz));
      break;
    case 'fissure':
      g.add(mesh(new THREE.CircleGeometry(0.7, 12).rotateX(-Math.PI / 2), basic('#241a14'), 0, 0.015, 0));
      g.add(mesh(new THREE.BoxGeometry(1.1, 0.02, 0.1), basic('#ff6a1c'), 0, 0.03, 0, 0, 0.5, 0));
      g.add(mesh(new THREE.BoxGeometry(0.7, 0.02, 0.08), basic('#ff9a3a'), 0.1, 0.035, 0.1, 0, -0.7, 0));
      g.add(mesh(new THREE.BoxGeometry(0.6, 0.02, 0.07), basic('#ff6a1c'), -0.1, 0.03, -0.15, 0, 1.4, 0));
      break;
    case 'fulgurite':
      for (const [px, pz, h, rot] of [[0, 0, 0.5, 0.2], [0.18, 0.1, 0.32, -0.4], [-0.16, 0.12, 0.26, 0.5]]) g.add(mesh(new THREE.ConeGeometry(0.07, h, 5), lam('#c5eee2', { flatShading: true }), px, h / 2, pz, 0, rot, rot * 0.5));
      break;
    case 'geyser':
      g.add(mesh(new THREE.CylinderGeometry(0.5, 0.62, 0.22, 9), lam('#8d877e', { flatShading: true }), 0, 0.11, 0));
      g.add(mesh(new THREE.CircleGeometry(0.22, 10).rotateX(-Math.PI / 2), basic('#222a30'), 0, 0.23, 0));
      g.add(mesh(new THREE.CircleGeometry(0.62, 12).rotateX(-Math.PI / 2), basic('#d7c9a0'), 0, 0.015, 0));
      break;
    case 'lantern':
      g.add(mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.1, 6), wood, 0, 1.05, 0));
      g.add(mesh(new THREE.BoxGeometry(0.6, 0.05, 0.05), wood, 0.28, 2.05, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.35, 4), dark, 0.55, 1.85, 0));
      g.add(mesh(new THREE.BoxGeometry(0.2, 0.26, 0.2), lam('#2a2622'), 0.55, 1.58, 0));
      g.add(mesh(new THREE.BoxGeometry(0.13, 0.17, 0.13), basic('#ffb94a'), 0.55, 1.58, 0));
      g.add(mesh(new THREE.ConeGeometry(0.17, 0.1, 4), lam('#2a2622'), 0.55, 1.76, 0, 0, Math.PI / 4, 0));
      break;
    case 'campfire':
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.add(mesh(new THREE.DodecahedronGeometry(0.09), stone, Math.cos(a) * 0.32, 0.06, Math.sin(a) * 0.32)); }
      g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.55, 6), wood, 0, 0.1, 0, 0, 0.6, Math.PI / 2), mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.55, 6), wood, 0, 0.12, 0, 0, -0.6, Math.PI / 2));
      if (e.lit) g.add(mesh(new THREE.CircleGeometry(0.25, 12).rotateX(-Math.PI / 2), basic('#ff8a2e'), 0, 0.03, 0));
      break;
    case 'forge':
      g.add(mesh(new THREE.BoxGeometry(0.9, 0.7, 0.85), lam('#4a4540'), 0, 0.35, 0));
      g.add(mesh(new THREE.BoxGeometry(0.35, 0.9, 0.35), lam('#3a3632'), 0.22, 1.1, -0.2));
      g.add(mesh(new THREE.PlaneGeometry(0.45, 0.25), e.lit ? basic('#ff8a2e') : basic('#151210'), 0, 0.4, 0.43));
      g.add(mesh(new THREE.BoxGeometry(0.4, 0.18, 0.2), lam('#2a2a2a'), -0.6, 0.35, 0.2)); // anvil
      break;
    case 'workbench':
      g.add(mesh(new THREE.BoxGeometry(0.95, 0.08, 0.55), lam('#9a6a3d'), 0, 0.55, 0));
      for (const [x, z] of [[-0.4, -0.22], [0.4, -0.22], [-0.4, 0.22], [0.4, 0.22]]) g.add(mesh(new THREE.BoxGeometry(0.07, 0.55, 0.07), wood, x, 0.27, z));
      g.add(mesh(new THREE.BoxGeometry(0.3, 0.04, 0.08), lam('#c0c4c8'), 0.15, 0.61, 0.05), mesh(new THREE.BoxGeometry(0.25, 0.15, 0.15), wood, -0.2, 0.66, 0));
      break;
    case 'alchemy':
      g.add(mesh(new THREE.BoxGeometry(0.95, 0.08, 0.55), lam('#5b3f63'), 0, 0.55, 0));
      for (const [x, z] of [[-0.4, -0.22], [0.4, -0.22], [-0.4, 0.22], [0.4, 0.22]]) g.add(mesh(new THREE.BoxGeometry(0.07, 0.55, 0.07), dark, x, 0.27, z));
      ['#e8435a', '#6fcf3f', '#4aa3df'].forEach((c, i) => g.add(mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshStandardMaterial({ color: c, transparent: true, opacity: 0.8, emissive: c, emissiveIntensity: 0.3 }), -0.25 + i * 0.25, 0.68, 0)));
      break;
    case 'barrel': {
      g.add(mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.72, 14), wood, 0, 0.36, 0));
      const band = { oil: '#1d150b', water: '#3a85c9', poison: '#5bc43a', powder: '#d23c3c', empty: '#555' }[e.liquid] || '#555';
      g.add(mesh(new THREE.CylinderGeometry(0.295, 0.295, 0.12, 14), lam(band), 0, 0.36, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.03, 14), dark, 0, 0.12, 0), mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.03, 14), dark, 0, 0.6, 0));
      if (e.liquid === 'powder') g.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.2, 4), lam('#ddd'), 0.1, 0.8, 0));
      break;
    }
    case 'crate':
      g.add(mesh(new THREE.BoxGeometry(0.7, 0.65, 0.7), lam('#a0703d'), 0, 0.33, 0));
      g.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.71, 0.66, 0.71)), new THREE.LineBasicMaterial({ color: '#5a3a1a' })).translateY(0.33));
      break;
    case 'chest':
      g.add(mesh(new THREE.BoxGeometry(0.75, 0.4, 0.48), lam('#7a4a22'), 0, 0.2, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.75, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI / 2), lam('#93602f'), 0, 0.4, 0));
      g.add(mesh(new THREE.BoxGeometry(0.1, 0.14, 0.04), lam(e.locked ? '#c0392b' : '#e8c547'), 0, 0.38, 0.25));
      break;
    case 'exit': {
      const st = lam('#7a7d86', { flatShading: true });
      g.add(mesh(new THREE.BoxGeometry(0.35, 2.2, 0.45), st, -0.85, 1.1, 0), mesh(new THREE.BoxGeometry(0.35, 2.2, 0.45), st, 0.85, 1.1, 0));
      g.add(mesh(new THREE.BoxGeometry(2.2, 0.35, 0.55), st, 0, 2.35, 0));
      g.add(mesh(new THREE.PlaneGeometry(1.35, 2), open ? basic('#7fd8ff', { transparent: true, opacity: 0.75, side: THREE.DoubleSide, toneMapped: false }) : basic('#1a1d24', { side: THREE.DoubleSide }), 0, 1.1, 0));
      if (open) { const l = new THREE.PointLight('#7fd8ff', 4, 7, 1.5); l.position.set(0, 1.2, 0.6); g.add(l); }
      g.rotation.y = Math.PI / 2;
      break;
    }
    case 'pile': {
      g.add(mesh(new THREE.SphereGeometry(0.2, 10, 8).scale(1, 0.7, 1), lam('#8a6a43'), 0, 0.14, 0));
      const it = e.items?.[0];
      if (it) g.add(mesh(new THREE.OctahedronGeometry(0.1), basic(ITEMS[it.id]?.c || '#fff'), 0, 0.4, 0));
      break;
    }
  }
  return g;
}
