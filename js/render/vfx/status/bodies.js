// Draws the statuses of creatures and objects. Each status is a module of its own in this folder, in the table of ../statuses.js; here is what
// they share: the shape of a body, one shader for all statuses, their growth and fading, and their particles.
//
// The shader pieces of all statuses are joined into one shader, and each piece runs only on a body that has the status. So it is compiled once, in
// the background when a level begins, and nothing is compiled in a fight: not when a status comes or goes, nor when several meet on a body.
// Graphics drivers compile a shader once more, by themselves, after the browser says that it is ready. Whoever draws with it before they are done
// waits for them, and the picture stands still for up to half a second. That is why #want() gives them time.
import * as THREE from 'three';
import { ENEMY } from '../../../data/enemies.js';
import { KIND } from '../../../data/enums.js';
import { hash } from '../../../rng.js';
import { isReady } from '../../status.js';
import { isStill } from '../../stillness.js';
import { STATUSES, lookOf } from '../statuses.js';
import { LIT, GLOWING } from '../../models/merge-parts.js';
import { buildCreature, creatureKey } from '../../models/creatures.js';
import { workshop } from '../../buildings/workshop.js';
import { StatusSprites } from './sprites.js';
import { cuttable } from '../../fall-cut.js';
import { showLevel } from './detail.js';
import { addMotion } from '../../motions.js';
import { SHEETS, SIZE, perform } from './sheets.js';
import { skinBaseVertex, skinBasePlace, skinBasePlaced, skinBaseFragment, skinBaseColor, skinBaseShine } from '../../shaders/status-skin.glsl.js';
import { after } from '../../../platform/time.js';

const IDS = Object.keys(STATUSES), KEYS = Object.fromEntries(IDS.map((id) => [id, `status:${id}`]));
const SIDES = 9, LEVELS = [0, 0.15, 0.42, 0.68, 0.9], STEP = 2 * Math.PI / SIDES;
const MIDDLES = Array.from({ length: SIDES }, (_, k) => (k + 0.5) * STEP), SIDE_X = MIDDLES.map(Math.cos), SIDE_Z = MIDDLES.map(Math.sin), SIDE_IN = Math.cos(STEP / 2);
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3();

// ------------------------------------------------------------ the painted sheets
let sheets = null; // the same in every world
/** Charcoal, mud, bark and the like, one layer for each. A worker paints them when they are first wanted; `ready` tells when they are there. */
function paintedSheets() {
  if (sheets) return sheets;
  const map = new THREE.DataArrayTexture(new Uint8Array(SIZE * SIZE * 4 * SHEETS.length), SIZE, SIZE, SHEETS.length);
  Object.assign(map, { format: THREE.RGBAFormat, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8 });
  let ready = null;
  return sheets = {
    map,
    get ready() {
      if (ready) return ready;
      const shop = workshop(null, { thread: new URL('./sheet-thread.js', import.meta.url), act: perform, most: 2, what: 'Sheets of the statuses' });
      return ready = shop.run(SHEETS.map((name) => ({ name }))).ready.then((done) => {
        shop.dispose();
        done.forEach((data, i) => map.image.data.set(data, i * data.length));
        map.needsUpdate = true;
      });
    },
  };
}

// ------------------------------------------------------------ the shape of a body
/** The meshes of a body, each with its place in the frame of `g`. */
function partsOf(g) {
  const parts = [];
  const visit = (o, frame) => {
    for (const child of o.children) {
      if (child.userData.status) continue; // what a status has put there
      child.updateMatrix();
      const at = frame.clone().multiply(child.matrix);
      // What only glows round a body is light, and has no surface.
      if (child.isMesh && child.material.blending !== THREE.AdditiveBlending) parts.push({ mesh: child, own: child.material, frame: at });
      visit(child, at);
    }
  };
  visit(g, new THREE.Matrix4());
  return parts;
}

/** Points along all edges, places that something can hang from, and `spots` spread evenly over the surface. */
function sample(parts) {
  const points = [], eaves = [], faces = [], spots = [];
  let area = 0;
  for (const { mesh: { geometry: drawn }, frame } of parts) {
    const geometry = drawn.userData.coarse || drawn; // the outline of a detailed body needs only its simplest level
    const { position, normal } = geometry.attributes, index = geometry.index, n = index ? index.count : position.count;
    const corner = (i, to) => to.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(frame);
    for (let i = 0; i < n; i += 3) {
      for (let j = 0; j < 3; j++) {
        corner(i + j, A); corner(i + (j + 1) % 3, B);
        for (let k = 0; k < 5; k++) points.push(A.x + (B.x - A.x) * k / 5, A.y + (B.y - A.y) * k / 5, A.z + (B.z - A.z) * k / 5);
      }
      corner(i, A); corner(i + 1, B); corner(i + 2, C);
      N.copy(B).sub(A).cross(C.clone().sub(A));
      area += N.length();
      faces.push({ upTo: area, a: A.toArray(), b: B.toArray(), c: C.toArray(), n: N.clone().normalize() });
    }
    const used = geometry === drawn ? null : new Set(index.array);
    if (normal) for (let i = 0; i < position.count; i++) {
      if (used && !used.has(i)) continue;
      if (N.fromBufferAttribute(normal, i).transformDirection(frame).y > -0.45) continue;
      eaves.push(A.fromBufferAttribute(position, i).applyMatrix4(frame).toArray());
    }
  }
  for (let i = 0; i < 64; i++) {
    const at = (i + hash(i, 1, 9)) / 64 * area, { a, b, c, n } = faces.find((f) => f.upTo >= at) || faces.at(-1);
    let u = hash(i, 2, 9), v = hash(i, 3, 9);
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const [x, y, z] = a.map((p, k) => p + (b[k] - p) * u + (c[k] - p) * v);
    spots.push({ x, y, z, nx: n.x, ny: n.y, nz: n.z });
  }
  // In an order that jumps about, so that the first few are spread over the body too.
  return { points, eaves, spots: spots.map((_, i) => spots[i * 27 % 64]) };
}

/** How far the body reaches to each side at each level, from its middle. */
function outline(points) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, high = 0.05;
  for (let i = 0; i < points.length; i += 3) {
    x0 = Math.min(x0, points[i]); x1 = Math.max(x1, points[i]);
    z0 = Math.min(z0, points[i + 2]); z1 = Math.max(z1, points[i + 2]);
    high = Math.max(high, points[i + 1]);
  }
  const x = (x0 + x1) / 2, z = (z0 + z1) / 2, reach = LEVELS.map(() => new Array(SIDES).fill(0));
  // A point lies behind one side of the outline. Both corners of that side have to be far enough out for the side to pass outside it.
  for (let i = 0; i < points.length; i += 3) {
    const px = points[i] - x, pz = points[i + 2] - z, k = Math.floor((Math.atan2(pz, px) + 2 * Math.PI) / STEP) % SIDES, j = (k + 1) % SIDES;
    const far = (px * SIDE_X[k] + pz * SIDE_Z[k]) / SIDE_IN;
    for (let l = 0; l < LEVELS.length; l++) if (Math.abs(points[i + 1] / high - LEVELS[l]) < 0.17) { reach[l][k] = Math.max(reach[l][k], far); reach[l][j] = Math.max(reach[l][j], far); }
  }
  return { x, z, high, reach, widest: Math.max(...reach.flat()) };
}

/** Where each corner moves when something thickens the surface. Corners in one place move together, or it would tear along the edges. */
function swellOf(geometry) {
  if (geometry.attributes.swell) return;
  const { position, normal } = geometry.attributes, sums = new Map(), out = new Float32Array(position.count * 3);
  const keyOf = (i) => `${Math.round(position.getX(i) * 1e4)},${Math.round(position.getY(i) * 1e4)},${Math.round(position.getZ(i) * 1e4)}`;
  for (let i = 0; i < position.count; i++) {
    const key = keyOf(i);
    if (!sums.has(key)) sums.set(key, new THREE.Vector3());
    if (normal) sums.get(key).add(A.fromBufferAttribute(normal, i));
  }
  for (const sum of sums.values()) sum.normalize();
  for (let i = 0; i < position.count; i++) sums.get(keyOf(i)).toArray(out, i * 3);
  geometry.setAttribute('swell', new THREE.BufferAttribute(out, 3));
}

/** Gives a shape of one colour vertices of white, so that it can share the shader of those that have a colour at each vertex. */
function whiten({ attributes: { color, position }, attributes }) {
  if (!color) attributes.color = new THREE.BufferAttribute(new Uint8Array(position.count * 3).fill(255), 3, true);
}

/** Whether all statuses of a body have come or gone completely, so that nothing is left to grow or to be taken off. */
function settled({ list }) {
  for (const { placed, on, k } of list) if (!placed || !on || k.value !== 1) return false;
  return true;
}

let serial = 0;
/** What the statuses know about a body, in metres in its own frame: feet at 0, front to +z. `r` is its record in the renderer. */
class Body {
  constructor(r, e, shared, renderer) {
    this.r = r;
    const { g, inner } = r, rest = inner && [inner.position.clone(), inner.rotation.clone(), inner.scale.clone()];
    if (inner) { // measure it as it stands, not in the middle of a step or a fall
      inner.position.set(0, r.float ? 0.35 : 0, 0); inner.rotation.set(0, 0, 0);
      if (r.squash) inner.scale.setScalar(1);
      inner.updateMatrix();
      this.rest = inner.matrix.clone().invert();
    }
    const size = inner ? inner.scale.x : 1, low = inner ? inner.position.y : 0, at = ([x, y, z]) => [x * size, y * size + low, z * size];
    shared = { ...shared, seconds: { value: shared.seconds.value } }; // a clock of its own, which stops when it is far away
    Object.assign(this, { r, g, inner, e, shared, renderer, seed: ++serial, parts: partsOf(g) });
    const { points, eaves, spots } = sample(this.parts);
    Object.assign(this, outline(points), { eaves, spots });
    if (inner) { inner.position.copy(rest[0]); inner.rotation.copy(rest[1]); inner.scale.copy(rest[2]); inner.updateMatrix(); }
    this.scale = size * Math.max(0.6, Math.min(1, this.high / size / 1.28)); // a bandit is 1.28 m high
    const [hx, hy, hz, hr] = r.head || [this.x, this.high * 0.8, this.z, this.widest * 0.6], head = at([hx, hy, hz]);
    this.head = { x: head[0], y: head[1], z: head[2], r: hr * size };
    this.eyes = (r.eyes || [[hx - hr * 0.35, hy, hz + hr], [hx + hr * 0.35, hy, hz + hr]]).map(at);
    this.hands = (r.hands || [[this.x - this.widest, this.high * 0.5, this.z], [this.x + this.widest, this.high * 0.5, this.z]]).map(at);
    const [thick, tall] = r.leg || [0.07, 0.32];
    this.legs = (r.legs || []).map(([x, z]) => ({ x: x * size, z: z * size, r: thick * size, tall: tall * size }));
    this.move = { x: 0, z: 0 }; this.pace = 0; this.slope = { x: 0, z: 0 }; this.day = 1; this.under = undefined;
    this.px = g.position.x; this.pz = g.position.z;
    this.list = []; this.token = 0; this.looks = '';
    this.held = new THREE.Group(); // moves with the body when it sways
    this.ground = new THREE.Group(); // stands where the body stands
    this.held.matrixAutoUpdate = false;
    for (const group of [this.held, this.ground]) { group.userData.status = true; g.add(group); }
    for (const { mesh, own } of this.parts) { swellOf(mesh.geometry); if (!own.vertexColors) whiten(mesh.geometry); }
    const { x, y, z } = this.head;
    this.uniforms = {
      skinNoise: shared.noiseMap, skinCracks: shared.cracks, skinSheets: shared.sheets, skinWay: { value: new THREE.Vector2(1, 0) }, skinDay: shared.daylight, skinSun: shared.sun, skinTime: shared.seconds,
      skinHigh: { value: this.high }, skinScale: { value: this.scale }, skinHead: { value: new THREE.Vector4(x, y, z, this.head.r) },
      skinEyeL: { value: new THREE.Vector3(...this.eyes[0]) }, skinEyeR: { value: new THREE.Vector3(...this.eyes[1]) },
    };
  }
  /** How far the body reaches at a level from 0 (feet) to 1 (top) towards an angle: 0 is +x, a quarter turn is +z. */
  reachAt(level, angle) {
    let l = 0;
    while (l < LEVELS.length - 2 && LEVELS[l + 1] < level) l++;
    const u = Math.max(0, Math.min(1, (level - LEVELS[l]) / (LEVELS[l + 1] - LEVELS[l]))), turn = (((angle / STEP) % SIDES) + SIDES) % SIDES, k = Math.floor(turn), j = (k + 1) % SIDES, v = turn - k;
    const at = (ring) => ring[k % SIDES] * (1 - v) + ring[j] * v;
    return at(this.reach[l]) * (1 - u) + at(this.reach[l + 1]) * u;
  }
  /** Height of the ground at a place, above the feet. */
  gy(x, z) {
    const { position: p, rotation, scale } = this.g, c = Math.cos(rotation.y) * scale.x, s = Math.sin(rotation.y) * scale.x;
    return (this.renderer.gy(p.x + x * c + z * s, p.z + z * c - x * s) - p.y) / scale.x;
  }
}

// ------------------------------------------------------------ the material of a body with statuses
// The looks that a shader is joined from are written as one letter for each status, in the order of IDS; '-' leaves a status out.
const pick = (choose) => IDS.map((id, i) => choose(id, i)).join('');
const kindOf = (m) => [m.type, m.flatShading, m.side, m.transparent, !!m.map, m.customProgramCacheKey()].join(' ');
const BUDGET = 4; // milliseconds of a frame for dressing bodies. A shower wets everybody at once, and roots take a while to make.
const pause = (ms) => new Promise((done) => after(ms, done));

/** The material of a mesh with the statuses in `looks`. What is in `uniforms` can be replaced at any time. */
function joined(material, looks, uniforms) {
  const own = material.clone(), { onBeforeCompile } = material, key = `${material.customProgramCacheKey()}|status ${looks}`;
  const skins = IDS.map((id, i) => ({ id, skin: STATUSES[id][looks[i]]?.skin })).filter(({ skin }) => skin);
  const pieces = (part) => skins.map(({ id, skin }) => (skin[part] ? `if (k_${id} > 0.0) {\n${skin[part]}\n}\n` : '')).join('');
  const strengths = skins.map(({ id }) => `uniform float k_${id}, n_${id};\n`).join(''), glows = material.isMeshBasicMaterial ? '#define SKIN_GLOWS\n' : '';
  own.onBeforeCompile = (shader, gl) => {
    onBeforeCompile.call(own, shader, gl);
    shader.uniforms = Object.assign(uniforms, shader.uniforms);
    shader.vertexShader = glows + shader.vertexShader.replace('#include <common>', '#include <common>\n' + skinBaseVertex + strengths)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + skinBasePlace + pieces('vertex') + skinBasePlaced);
    shader.fragmentShader = glows + shader.fragmentShader.replace('#include <common>', '#include <common>\n' + skinBaseFragment + strengths + skins.map(({ skin }) => skin.head || '').join('\n'))
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + skinBaseColor + pieces('color'))
      .replace('#include <opaque_fragment>', skinBaseShine + pieces('shine') + '\n#include <opaque_fragment>');
  };
  own.customProgramCacheKey = () => key;
  own.vertexColors = true;
  return own;
}

// ------------------------------------------------------------ all bodies of a renderer
export class StatusBodies {
  #late = new Map(); #spent = 0; #all = new Set(); #kept = new Map(); #pending = new Set(); #made = new Map(); #blanks = new Map(); #met = new Set(); #sample = null; #begun = null;
  /** `ice` are the uniforms of the ice on the ground: its textures and its daylight are used here. */
  constructor(renderer, ice) {
    this.renderer = renderer;
    this.shared = { noiseMap: ice.noiseMap, cracks: ice.cracks, daylight: ice.daylight, sheets: { value: paintedSheets().map }, sun: { value: new THREE.Vector3() }, seconds: { value: 0 } };
    this.sets = [pick((id) => lookOf({}, id))]; // the looks to prepare a shader for
    this.air = new StatusSprites(renderer.scene, this.shared);
    cuttable(this.air.mesh.material);
    renderer.fallCut?.add(this.air.mesh);
    // Hands out the game's own flames and bubbles, in the frame of the body whose turn it is.
    const spot = (x, y, z) => { const { position: p, rotation, scale } = this.now.g, c = Math.cos(rotation.y) * scale.x, s = Math.sin(rotation.y) * scale.x; return A.set(p.x + x * c + z * s, p.y + y * scale.x, p.z + z * c - x * s); };
    this.flame = (x, y, z, size, tall = 1, turn = 0) => { spot(x, y, z); renderer.p.flame.add(A.x, A.y, A.z, size, size * tall * this.heightScale, size, turn); };
    this.bubble = (x, y, z, radius) => { if (radius > 0.002) { spot(x, y, z); renderer.p.bubbles.add(A.x, A.y, A.z, radius, radius, radius); } };
  }

  // ---------------------------------------------------------- shaders
  /** Makes everything in the background that a status can need in this level. The game does not wait for it. */
  prepare() { return this.#begun ||= this.#prepare(); }
  /** Creatures that a page will show later, to be prepared like those of the level. */
  cast = [];
  /** A level begins, or the world has changed: there may be creatures that have never been seen. */
  renew() { this.#begun = null; }
  async #prepare() {
    const { p, view } = this.renderer, extras = [], shape = this.#body().parts[0].mesh.geometry;
    await Promise.all([this.#wantSheets(), this.#want('air', () => this.air.mesh), ...[LIT, GLOWING].map((own, i) => this.#want(`plain ${i}`, () => new THREE.Mesh(shape, own))), ...[p.flame, p.bubbles].map((pool, i) => this.#want(`pool ${i}`, () => pool.mesh)),
      ...this.sets.flatMap((looks) => [LIT, GLOWING].map((own) => this.#wantSkin(own, looks)))]);
    for (const looks of this.sets) IDS.forEach((id, i) => { if (STATUSES[id][looks[i]].build) extras.push([id, looks[i]]); });
    // A few at a time, to leave the processor to the game.
    while (extras.length) await Promise.all(extras.splice(0, 4).map(([id, look]) => this.#want(`${id}.${look}`, () => this.#sampleMesh(id, look))));
    for (const e of [...Object.values(view.state.entities), ...this.cast]) {
      if (e.kind === KIND.OBJECT || this.#met.has(creatureKey(e))) continue;
      const r = buildCreature(e);
      await this.renderer.warm(r.g);
      await this.meet(e, r);
    }
  }
  /** A creature has come into the world. Most are made of what is prepared anyway, but a slime is not. */
  async meet(e, { g }) {
    const key = creatureKey(e);
    if (!this.#begun || this.#met.has(key)) return;
    this.#met.add(key);
    const parts = partsOf(g);
    await pause(500); // its own shaders go first
    for (const { own, mesh } of parts) for (const looks of this.sets) await this.#wantSkin(own, looks, mesh.skeleton);
  }

  /** The painted sheets, on the graphics card. */
  #wantSheets() {
    if (this.#made.get('sheets') === true) return null;
    if (!this.#made.has('sheets')) this.#made.set('sheets', paintedSheets().ready.then(() => { this.renderer.gl.initTexture(paintedSheets().map); this.#made.set('sheets', true); }));
    return this.#made.get('sheets');
  }
  #wantSkin(own, looks, skeleton) {
    return this.#want(`${skeleton ? 'jointed ' : ''}${kindOf(own)}|${looks}`, () => { // a body with joints has shaders of its own
      const shape = this.#body().parts[0].mesh.geometry, material = joined(own, looks, this.#blank(looks));
      if (!skeleton) return new THREE.Mesh(shape, material);
      const mesh = new THREE.SkinnedMesh(shape, material);
      mesh.bind(skeleton, new THREE.Matrix4());
      return mesh;
    });
  }
  /** Compiles the shaders of what `make` returns. Gives a promise until they can be used, and null from then on. */
  #want(name, make) {
    const had = this.#made.get(name);
    if (had) return had === true ? null : had;
    const work = (async () => {
      const object = make(), start = performance.now();
      await this.renderer.warm(object);
      await pause(Math.max(300, 0.5 * (performance.now() - start)));
      if (!object.parent) object.traverse((o) => { if (o.material) this.#free(o); });
      this.#made.set(name, true);
    })();
    this.#made.set(name, work);
    return work;
  }
  /** A body that is never seen, to make shaders and empty values with. */
  #body() {
    const e = { id: 'sample', kind: KIND.ENEMY, type: ENEMY.BANDIT, x: 0, y: 0 };
    return this.#sample ||= new Body(buildCreature(e), e, this.shared, this.renderer);
  }
  #sampleMesh(id, look) { const body = this.#body(); return this.#meshOf(body, this.#layer(body, id, look, body.e)); }
  /** Uniforms for statuses that a body does not have. three.js leaves out the values that need no update, for they are never read. */
  #blank(looks) {
    const all = {};
    IDS.forEach((id, i) => { if (looks[i] !== '-') Object.assign(all, this.#blankOf(id, looks[i])); });
    return Object.assign(all, this.#body().uniforms, { skinFrame: { value: this.#body().parts[0].frame } });
  }
  #blankOf(id, look) {
    const key = `${id}.${look}`;
    if (!this.#blanks.has(key)) {
      const none = {}, body = this.#body();
      for (const [name, { value }] of Object.entries(this.#layer(body, id, look, body.e).uniforms)) none[name] = { value, needsUpdate: !!value?.isTexture };
      this.#blanks.set(key, Object.assign(none, { [`k_${id}`]: { value: 0 } }));
    }
    return this.#blanks.get(key);
  }

  // ---------------------------------------------------------- bodies
  /** Says what a creature or an object has right now: `st` is status → turns, or null for nothing. `r` is its record: { g, inner, … }. */
  hold(r, e, st) {
    let body = r.g.userData.statusBody;
    if (this.#late.size) this.#late.delete(r);
    if (!st && !body) return;
    let changed = false, start = 0;
    for (const id of IDS) {
      const n = st ? st[id] : 0, on = (n > 0 || n === true) && isReady(KEYS[id]);
      if (!on && !body) continue;
      const layer = body?.list.find((l) => l.id === id);
      if (!on) { if (layer) layer.on = false; continue; }
      const look = lookOf(e, id);
      if (layer?.look !== look) {
        // Enough done for this frame: the rest comes in the next ones.
        if (this.#spent > BUDGET) { this.#late.set(r, { e, st }); continue; }
        start ||= performance.now();
      }
      if (!body) { body = r.g.userData.statusBody = new Body(r, e, this.shared, this.renderer); this.#all.add(body); }
      if (layer && layer.look === look) { layer.on = true; layer.n.value = STATUSES[id].level?.(e) || 1; continue; }
      if (layer) this.#remove(body, layer);
      this.#add(body, id, look, e);
      changed = true;
    }
    if (body) { body.e = e; body.still = body.list.some((l) => l.on && l.def.still); }
    if (changed) this.#dress(body);
    if (start) this.#spent += performance.now() - start;
  }
  /** Goes on with the bodies that had to wait, for as long as `budget` allows. */
  #catchUp(budget) {
    for (const [r, { e, st }] of this.#late) {
      if (this.#spent > budget) break;
      if (r.g.parent) this.hold(r, e, st); else this.#late.delete(r); // it may have gone from the world
    }
  }

  #layer(body, id, look, e) {
    const def = STATUSES[id][look], layer = { id, look, def, on: true, placed: false, k: { value: 0 }, n: { value: STATUSES[id].level?.(e) || 1 }, seed: body.seed * 7 + IDS.indexOf(id), data: {}, mesh: null };
    layer.uniforms = { [`k_${id}`]: layer.k, [`n_${id}`]: layer.n, ...def.skin?.uniforms?.(body, layer) };
    return layer;
  }
  /** What stands or lies about the body, or hangs on it. Not all statuses have that. */
  #meshOf(body, layer) {
    const mesh = layer.def.build?.(body, layer) || null;
    mesh?.traverse((o) => { o.raycast = () => {}; if (o.material?.transparent) cuttable(o.material); });
    if (mesh) mesh.name = `Effects/${layer.id[0].toUpperCase()}${layer.id.slice(1)}`;
    return mesh;
  }
  #add(body, id, look, e) {
    const layer = this.#layer(body, id, look, e);
    layer.mesh = this.#meshOf(body, layer);
    body.list.push(layer);
    body.list.sort((a, b) => IDS.indexOf(a.id) - IDS.indexOf(b.id));
  }
  #remove(body, layer) {
    body.list.splice(body.list.indexOf(layer), 1);
    for (const { uniforms } of body.parts) if (uniforms) Object.assign(uniforms, this.#blankOf(layer.id, layer.look));
    layer.mesh?.removeFromParent();
    layer.mesh?.traverse((o) => { this.renderer.fallCut?.remove(o); o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.material) this.#free(o); });
  }

  /** The looks to join for a body: what it wears already if that will do, or else what is prepared. */
  #looksFor(body) {
    const fits = (looks) => body.list.every((l) => looks[IDS.indexOf(l.id)] === l.look), own = (id) => body.list.find((l) => l.id === id)?.look;
    // An object can only be frozen, and may be made of anything.
    if (!body.inner && !body.parts.every(({ own: m }) => this.#made.has(`${kindOf(m)}|${this.sets[0]}`))) return pick((id) => own(id) || '-');
    return [body.looks, ...this.sets].find((looks) => looks && fits(looks)) || pick((id, i) => own(id) || this.sets[0][i]);
  }

  /** Gives the body what its statuses need, at once if the shaders are there. */
  #dress(body) {
    const token = ++body.token, looks = this.#looksFor(body);
    const waits = [this.#wantSheets(), this.#want('air', () => this.air.mesh), ...body.parts.map(({ own, mesh }) => this.#wantSkin(own, looks, mesh.skeleton))];
    for (const { mesh, placed, id, look } of body.list) if (mesh && !placed) waits.push(this.#want(`${id}.${look}`, () => this.#sampleMesh(id, look)));
    const place = () => {
      if (token !== body.token || body.gone) return;
      for (const part of body.parts) {
        if (looks !== body.looks) {
          if (part.mesh.material !== part.own) this.#free(part.mesh);
          part.uniforms = Object.assign(this.#blank(looks), body.uniforms, { skinFrame: { value: part.frame } });
          part.mesh.material = joined(part.own, looks, part.uniforms);
        }
        for (const layer of body.list) Object.assign(part.uniforms, layer.uniforms);
      }
      body.looks = looks;
      for (const layer of body.list) if (!layer.placed) { layer.placed = true; if (!layer.mesh) continue; (layer.mesh.userData.follow ? body.held : body.ground).add(layer.mesh); layer.mesh.traverse((o) => { if (o.material?.transparent) this.renderer.fallCut?.add(o); }); }
    };
    const left = waits.filter(Boolean);
    if (!left.length) return place();
    const work = Promise.all(left).then(place).finally(() => this.#pending.delete(work));
    this.#pending.add(work);
  }

  /**
   * Lets go of the material of a mesh. The first of each kind stays: three.js drops a shader with its last material, and would compile it
   * again in the next fight. With joints or instances the same material has another shader.
   */
  #free({ material, isSkinnedMesh, isInstancedMesh }) {
    const key = [!!isSkinnedMesh, !!isInstancedMesh, kindOf(material), material.vertexShader, material.fragmentShader, JSON.stringify(material.defines)].join('|');
    if (!this.#kept.has(key)) this.#kept.set(key, material); else if (this.#kept.get(key) !== material) material.dispose();
  }

  /** Takes everything off a body at once, when it goes from the world or its last status has faded. */
  leave(body) {
    if (body.gone) return;
    body.gone = true;
    while (body.list.length) this.#remove(body, body.list[0]);
    for (const part of body.parts) if (part.mesh.material !== part.own) { this.#free(part.mesh); part.mesh.material = part.own; }
    body.held.removeFromParent(); body.ground.removeFromParent();
    if (body.inner) { body.inner.rotation.x = body.inner.rotation.y = 0; body.inner.position.x = body.inner.position.z = 0; }
    delete body.g.userData.statusBody;
    this.#all.delete(body);
  }

  /** Once all statuses are on their bodies. For pictures: the game does not wait. */
  async ready() {
    while (this.#late.size) { this.#spent = 0; this.#catchUp(BUDGET); }
    while (this.#pending.size) await Promise.all(this.#pending);
  }

  /** Once a frame, when all bodies stand where they belong. */
  step(t, dt, day, sun) {
    const { air, shared } = this;
    shared.sun.value.copy(sun).normalize();
    shared.seconds.value = t;
    this.#catchUp(BUDGET);
    this.#spent = 0;
    air.begin();
    const { camera, size } = this.renderer, metre = size.height * camera.projectionMatrix.elements[5] / 2; // pixels of a metre at a distance of one
    for (const body of this.#all) {
      const { g, inner, list, move } = body;
      body.far = isStill(this.renderer, g.position.x, g.position.z);
      if (dt > 0) {
        const wx = (g.position.x - body.px) / dt, wz = (g.position.z - body.pz) / dt, c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y), ease = 1 - Math.exp(-dt * 8), far = Math.hypot(wx, wz) > 12;
        move.x += ((far ? 0 : wx * c - wz * s) - move.x) * ease; move.z += ((far ? 0 : wx * s + wz * c) - move.z) * ease;
        body.pace = Math.hypot(move.x, move.z);
        body.px = g.position.x; body.pz = g.position.z;
      }
      body.day = day;
      if (body.far && list.length && settled(body)) { // it keeps its pose, and what is in the air hangs there
        const { value: then } = body.shared.seconds;
        air.at(body);
        for (let i = list.length - 1; i >= 0; i--) {
          const layer = list[i], { mesh, def } = layer;
          def.air?.(body, 1, then, air, layer);
          if (mesh) showLevel(mesh, metre * body.scale * g.scale.x / camera.position.distanceTo(g.position));
        }
        if (inner) { inner.updateMatrix(); body.held.matrix.copy(inner.matrix).multiply(body.rest); body.held.matrixWorldNeedsUpdate = true; }
        continue;
      }
      if (!body.far) body.shared.seconds.value = t;
      const at = body.shared.seconds.value;
      body.uniforms.skinWay.value.set(Math.cos(g.rotation.y), Math.sin(g.rotation.y));
      const e = 0.3 * body.scale;
      body.slope.x = Math.max(-0.8, Math.min(0.8, (body.gy(e, 0) - body.gy(-e, 0)) / (2 * e)));
      body.slope.z = Math.max(-0.8, Math.min(0.8, (body.gy(0, e) - body.gy(0, -e)) / (2 * e)));
      if (inner) { inner.rotation.x = inner.rotation.y = 0; inner.position.x = inner.position.z = 0; }
      air.at(body);
      for (let i = list.length - 1; i >= 0; i--) {
        const layer = list[i], { def, k } = layer;
        // The mixer can add a status while paused at any frame of an action.
        if (layer.placed && body.e.previewStatuses) k.value = Number(layer.on);
        else if (layer.placed) k.value = Math.max(0, Math.min(1, k.value + (layer.on ? dt / (def.grow || 0.6) : -dt / (def.fade || 0.5))));
        if (!layer.on && k.value === 0) { this.#remove(body, layer); continue; }
        if (layer.mesh) showLevel(layer.mesh, metre * body.scale * g.scale.x / camera.position.distanceTo(g.position));
        def.update?.(body, k.value, at, dt, layer);
        if (inner) def.pose?.(body, k.value, at, inner, layer);
        if (k.value > 0) def.air?.(body, k.value, at, air, layer);
      }
      if (inner) { addMotion(body.r); inner.updateMatrix(); body.held.matrix.copy(inner.matrix).multiply(body.rest); body.held.matrixWorldNeedsUpdate = true; }
      if (!list.length) this.leave(body);
    }
    air.end();
    if (!this.#begun) after(0, () => this.prepare()); // when this first frame has been drawn
  }

  /** While the pool of flames is open. `lights` takes [x, y, z, strength]. */
  flames(heightScale, lights) {
    this.heightScale = heightScale;
    for (const body of this.#all) for (const layer of body.list) {
      const { def, k: { value: k } } = layer;
      if (!k) continue;
      this.now = body;
      def.flames?.(body, k, body.shared.seconds.value, this.flame, layer);
      const light = def.light?.(body, k, body.shared.seconds.value, layer);
      if (light > 0) lights.push([body.g.position.x, body.g.position.y + body.high * 0.6, body.g.position.z, light]);
    }
  }
  /** While the pool of bubbles is open. */
  liquids() {
    for (const body of this.#all) for (const layer of body.list) {
      const { def, k: { value: k } } = layer;
      if (!k) continue;
      this.now = body;
      def.bubbles?.(body, k, body.shared.seconds.value, this.bubble, layer);
    }
  }
}
