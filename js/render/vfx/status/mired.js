// How a creature with the status "mired" looks, in two variants. See statuses.js for the table.
//   a  thick mud up over the hem, with splashes above it and clods that drop off
//   b  a heap of mud that holds the feet: strands stretch from it to the body, bubbles swell and burst in it, and the body is spattered
// Mud comes from below, is brown and matt, and has a thickness. It never glows.
import * as THREE from 'three';
import { hash } from '../../../rng.js';
import { CHIP, STAIN } from './sprites.js';
import { withLevels } from './detail.js';
import {
  miredHead, miredColor, miredVertex, miredShine,
  miredHeapVertexHead, miredHeapVertex, miredHeapHead, miredHeapColor, miredHeapShine,
} from '../../shaders/status-mired.glsl.js';

const TAU = Math.PI * 2, SPATS = 24;
const CLODS = [[0.30, 0.215, 0.120], [0.37, 0.275, 0.160], [0.24, 0.168, 0.092]].map((c) => new THREE.Color().setRGB(...c));
const PRINT = new THREE.Color().setRGB(0.215, 0.150, 0.080);
const lerp = (a, b, u) => a + (b - a) * u, smooth = (a, b, u) => { const v = Math.max(0, Math.min(1, (u - a) / (b - a))); return v * v * (3 - 2 * v); };

// ------------------------------------------------------------ the shape of the body
const isPerson = ({ legs, inner }) => legs.length === 2 || !!inner?.userData.robe;
/** How far from the middle a person's own body reaches at most: what is farther out is held in a hand. */
const limitOf = (body) => (isPerson(body) ? 0.31 * body.scale : Infinity);

/** How high the mud stands: over the hem or the lower flanks, or it would be lost in the grass. */
function topOf(body) {
  const { legs, head, scale, inner } = body, tall = head.y + head.r;
  if (legs.length) return Math.max(...legs.map((l) => l.tall)) * 1.95 / scale;
  return (isPerson(body) ? 0.40 * tall : Math.min(0.55 * tall, 0.40 * (inner ? inner.scale.x : 1))) / scale; // a long neck does not count
}

/** What a person holds, from a little above the grip to the tip; far below the ground if there is nothing. It stays clean, to be read as a weapon. */
function heldBy(body) {
  const { scale, hands: [left, tip] } = body;
  const line = new THREE.Line3(new THREE.Vector3(-left[0], left[1], left[2]), new THREE.Vector3(...(tip || left)));
  if (!isPerson(body) || line.distance() < 0.12 * scale) return line.set(line.start.set(0, -9, 0), line.end.set(0, -10, 0));
  line.start.lerp(line.end, 0.15);
  return line;
}
/** Tells whether a splash would reach it. */
function heldNear(body) {
  const line = heldBy(body), at = new THREE.Vector3(), on = new THREE.Vector3(), { scale } = body;
  if (line.start.y < 0) return () => false;
  return (x, y, z, r) => line.closestPointToPoint(at.set(x, y, z), true, on).distanceTo(at) < r + 0.09 * scale;
}

/** Places of the splashes: large ones well apart, up to a height, then small ones beside them. Units of a body of common size. */
function spatsOf(body, seed, { many, ceiling, size }) {
  const { scale: S, spots, eyes, head } = body, limit = limitOf(body), low = topOf(body) * S * 0.8, large = [], out = [], held = heldNear(body);
  const eye = [0, 1, 2].map((i) => (eyes[0][i] + eyes[1][i]) / 2), high = Math.min(ceiling, 1) * (head.y + head.r);
  const free = spots.map((s, i) => ({ s, order: hash(i, 3, seed) + 0.5 * (s.y / high) - (s.ny > 0.7 ? 0.35 : 0) })).filter(({ s }) => s.y > low && s.y < high && s.ny > -0.5 && !held(s.x, s.y, s.z, size * S)
    && Math.hypot(s.x - body.x, s.z - body.z) < 0.82 * limit && Math.hypot(s.x - eye[0], s.y - eye[1], s.z - eye[2]) > 1.25 * head.r).sort((p, q) => p.order - q.order);
  for (const { s } of free) {
    if (large.length >= many) break;
    if (large.some((q) => Math.hypot(q.x - s.x, q.y - s.y, q.z - s.z) < 0.17 * S)) continue;
    large.push(s);
    out.push(new THREE.Vector4(s.x / S, s.y / S, s.z / S, size * lerp(1.15, 0.60, s.y / high) * (0.7 + 0.6 * hash(large.length, 4, seed))));
  }
  const n = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3();
  for (let i = 0; out.length < SPATS; i++) {
    if (!large.length) { out.push(new THREE.Vector4(0, -9, 0, 0)); continue; }
    const at = i % large.length, s = large[at], r = out[at].w, a = hash(i, 5, seed) * TAU, far = r * (1.5 + 1.5 * hash(i, 6, seed));
    n.set(s.nx, s.ny, s.nz); side.set(0, 1, 0).cross(n);
    if (side.lengthSq() < 0.01) side.set(1, 0, 0);
    up.copy(n).cross(side.normalize());
    side.multiplyScalar(Math.cos(a) * far).addScaledVector(up, Math.sin(a) * far);
    out.push(new THREE.Vector4(s.x / S + side.x, s.y / S + side.y, s.z / S + side.z, r * (0.20 + 0.32 * hash(i, 7, seed) ** 2)));
  }
  return out;
}

const skin = (top, rough, spats) => ({
  head: miredHead, vertex: miredVertex, color: miredColor, shine: miredShine,
  uniforms: (body, { seed }) => ({ mired_grip: { value: heldBy(body).start }, mired_tip: { value: heldBy(body).end }, mired_top: { value: top * topOf(body) }, mired_rough: { value: rough }, mired_seed: { value: seed * 1.3 % TAU }, mired_spat: { value: spatsOf(body, seed, spats) } }),
});

// ------------------------------------------------------------ particles
/** Clods that come off the hem and the legs, tumble, and lie there until they fade. When the body walks more of them fly, and stay behind. */
function clods(body, k, t, air, layer, n) {
  const { move, scale: S } = body, { data, seed } = layer, walk = Math.min(1, body.pace / 0.5);
  data.edges ||= body.eaves.filter((p) => p[1] > 0.10 * S && p[1] < topOf(body) * S * 1.05 && Math.hypot(p[0] - body.x, p[2] - body.z) > 0.13 * S && Math.hypot(p[0] - body.x, p[2] - body.z) < limitOf(body));
  const many = n + 3 * walk;
  for (let i = 0; i < many; i++) {
    const life = 1.9 + 0.5 * hash(i, 1, seed), u = t / life + i * 0.37 + seed * 0.17, turn = Math.floor(u), s = (u - turn) * life, h = hash(i, turn, seed), a = h * TAU * 5;
    const from = data.edges.length ? data.edges[Math.floor(h * data.edges.length)] : null;
    const x0 = from ? from[0] : body.x + body.reachAt(0.2, a) * Math.cos(a), z0 = from ? from[2] : body.z + body.reachAt(0.2, a) * Math.sin(a), y0 = from ? from[1] : 0.2 * body.high;
    const fall = Math.sqrt(y0 / 4.9), air_ = Math.min(s, fall), out = (0.14 + 0.25 * walk) * air_ * S / fall, x = x0 + out * Math.cos(a) - move.x * s, z = z0 + out * Math.sin(a) - move.z * s, size = (0.050 + 0.045 * hash(i, turn, seed + 1)) * S;
    air.sprite(CHIP, x, Math.max(body.gy(x, z) + 0.35 * size, y0 - 4.9 * air_ * air_), z, size, size * 0.85, CLODS[(i + turn) % 3], k * Math.min(1, s * 14) * (1 - smooth(0.75, 1, s / life)), h, h * 6 + 7 * air_);
  }
}

/** Muddy ground under the feet, and prints on the way it came. */
function prints(body, k, t, air, { seed }, wide) {
  const { move, scale: S } = body, walk = Math.min(1, body.pace / 0.4);
  if (wide) {
    air.flat(STAIN, body.x, body.z, wide * k, wide * 0.84 * k, PRINT, 0.90 * k * (1 - 0.6 * walk), seed * 0.31 % 1, seed, 0.10);
  }
  if (walk > 0.05) for (let i = 0; i < 6; i++) {
    const u = (t / 1.8 + i / 6) % 1, s = u * 1.8, side = (i % 2 ? 0.09 : -0.09) * S, pace = Math.max(0.05, body.pace), size = (0.17 + 0.05 * hash(i, 2, seed)) * S;
    air.flat(STAIN, body.x - move.x * s - side * move.z / pace, body.z - move.z * s + side * move.x / pace, size, size * 1.35, PRINT, 0.85 * k * walk * Math.min(1, u * 8) * (1 - smooth(0.6, 1, u)), hash(i, 3, seed), i * 2.1, 0.14);
  }
}

// ------------------------------------------------------------ b: the heap
/** The triangles of the body, to find its surface. */
function trianglesOf({ parts }) {
  const list = [];
  for (const { mesh: { geometry }, frame } of parts) {
    const { position } = geometry.attributes, index = geometry.index, n = index ? index.count : position.count;
    for (let i = 0; i + 2 < n; i += 3) list.push([0, 1, 2].map((j) => new THREE.Vector3().fromBufferAttribute(position, index ? index.getX(i + j) : i + j).applyMatrix4(frame)));
  }
  return list;
}
/** How far the body reaches from its middle towards an angle, at a height. What it holds in its hands does not count. */
function reachOf(triangles, { x, z }, limit) {
  const ray = new THREE.Ray(), hit = new THREE.Vector3(), levels = new Map(); // height → the triangles that get there
  return (a, y) => {
    let far = 0;
    if (!levels.has(y)) levels.set(y, triangles.filter((t) => Math.min(t[0].y, t[1].y, t[2].y) <= y && Math.max(t[0].y, t[1].y, t[2].y) >= y));
    ray.origin.set(x, y, z); ray.direction.set(Math.cos(a), 0, Math.sin(a));
    for (const [p, q, r] of levels.get(y)) if (ray.intersectTriangle(p, q, r, false, hit)) { const d = Math.hypot(hit.x - x, hit.z - z); if (d < limit) far = Math.max(far, d); }
    return far;
  };
}

const shared = (layer) => (layer.data.live ||= { hold: { value: 1 }, pull: { value: 0 }, slope: { value: new THREE.Vector2() }, drag: { value: new THREE.Vector2() } });
const RINGS = 16, SIDES = 52, COARSE = [2, 4]; // on the coarser levels of detail, only every second or fourth of them is drawn

function heapMesh(body, layer) {
  const { scale: S, legs } = body, { seed } = layer, h = (i, j) => hash(i, j, seed), reach = reachOf(trianglesOf(body), body, limitOf(body)), position = [], blob = [], toes = [], index = [], coarse = COARSE.map(() => []);
  const corner = (x, y, z, b, toe = 0) => { position.push(x, y, z); blob.push(...b); toes.push(toe); return position.length / 3 - 1; };
  // The outline: how far the body reaches there, seen from above, and a few unequal lobes.
  const foot = Array.from({ length: SIDES }, (_, i) => {
    const a = i / SIDES * TAU;
    let r = Math.max(reach(a, 0.05 * S), reach(a, 0.2 * S), reach(a, 0.36 * S), 0.1 * S);
    for (const l of legs) r = Math.max(r, (l.x - body.x) * Math.cos(a) + (l.z - body.z) * Math.sin(a) + l.r);
    return r;
  });
  const soft = foot.map((r, i) => (2 * r + foot[(i + 1) % SIDES] + foot[(i + SIDES - 1) % SIDES] + foot[(i + 2) % SIDES] + foot[(i + SIDES - 2) % SIDES]) / 6);
  const lobes = new Map();
  const lobe = (a) => {
    let far = lobes.get(a);
    if (far !== undefined) return far;
    far = 0; for (let j = 0; j < 5; j++) { const turn = Math.cos(a - (j + 0.7 * h(j, 1)) * TAU / 5); far = Math.max(far, (0.45 + 0.55 * h(j, 2)) * Math.max(0, turn) ** 5); }
    lobes.set(a, far);
    return far;
  };
  const lump = (x, z) => Math.sin(x * 19 / S + seed) * Math.sin(z * 17 / S + seed * 2) * 0.6 + Math.sin(x * 37 / S - z * 23 / S + seed) * 0.4;
  const edgeAt = (a, i) => soft[i] + S * (0.19 + 0.21 * lobe(a));
  const height = (a, r, i) => {
    const edge = edgeAt(a, i), inner = soft[i] + 0.01 * S, x = r * Math.cos(a), z = r * Math.sin(a), u = Math.max(0, Math.min(1, (r - inner) / (edge - inner)));
    const fall = 0.30 * (1 - u) + 0.70 * (1 - smooth(0.05, 0.80, u)); // it has slumped, and runs out thin
    return S * (fall * (0.118 + 0.05 * lobe(a) - 0.02 * smooth(inner, 0, r)) + 0.034 * lump(x, z) * Math.sqrt(fall));
  };
  const none = [0, 0, 0, -1], clod = [0, 0, 0, -1.3];
  const middle = corner(body.x, height(0, 0, 0), body.z, none);
  const rows = Array.from({ length: SIDES }, (_, i) => {
    const a = i / SIDES * TAU, edge = edgeAt(a, i);
    return Array.from({ length: RINGS }, (_, j) => {
      const u = (j + 1) / RINGS, r = edge * (1 - (1 - u) ** 1.25), last = j === RINGS - 1;
      return corner(body.x + r * Math.cos(a), last ? -0.012 * S : height(a, r, i), body.z + r * Math.sin(a), none, smooth(soft[i] + 0.35 * (edge - soft[i]), edge, r));
    });
  });
  for (let i = 0; i < SIDES; i++) {
    const p = rows[i], q = rows[(i + 1) % SIDES];
    index.push(middle, q[0], p[0]);
    for (let j = 0; j + 1 < RINGS; j++) index.push(p[j], q[j], p[j + 1], q[j], q[j + 1], p[j + 1]);
  }
  for (const [n, list] of coarse.entries()) {
    const step = COARSE[n], rings = [];
    for (let j = 0; j < RINGS - 1; j += step) rings.push(j);
    rings.push(RINGS - 1);
    for (let i = 0; i < SIDES; i += step) {
      const p = rows[i], q = rows[(i + step) % SIDES];
      list.push(middle, q[0], p[0]);
      for (let j = 1; j < rings.length; j++) { const [a, b] = [rings[j - 1], rings[j]]; list.push(p[a], q[a], p[b], q[a], q[b], p[b]); }
    }
  }
  /** The side of a strand or of a dome, for each level of detail: rows of corners, closed all round. */
  const wall = (ring) => {
    const n = ring[0].length;
    for (const [level, list] of [index, ...coarse].entries()) {
      const rows = level ? ring.filter((_, j) => j % 2 === 0 || j === ring.length - 1) : ring, sides = level > 1 ? Array.from({ length: Math.ceil(n / 2) }, (_, m) => m * 2) : Array.from({ length: n }, (_, m) => m);
      for (let j = 0; j + 1 < rows.length; j++) for (const [k, m] of sides.entries()) { const q = sides[(k + 1) % sides.length]; list.push(rows[j][m], rows[j + 1][m], rows[j][q], rows[j][q], rows[j + 1][m], rows[j + 1][q]); }
    }
  };
  const dome = (ring, tip) => {
    wall(ring);
    const top = ring.at(-1), n = top.length;
    for (const [level, list] of [index, ...coarse].entries()) for (let m = 0; m < n; m += level > 1 ? 2 : 1) list.push(top[m], tip, top[level > 1 ? (m + 2 >= n ? 0 : m + 2) : (m + 1) % n]);
  };
  // Strands from the heap to the hem or the flanks: wide at both ends, thin between.
  const at = new THREE.Vector3(), side = new THREE.Vector3(), way = new THREE.Vector3(), out = new THREE.Vector3(), STEPS = 9, ROUND = 6, top = topOf(body) * S;
  for (let n = 0; n < 5; n++) {
    const a = (n + 0.6 * h(n, 11)) * TAU / 5, i = Math.round(a / TAU * SIDES) % SIDES, y1 = top * (legs.length ? 0.62 + 0.24 * h(n, 12) : 0.45 + 0.2 * h(n, 12)), r1 = reach(a, y1);
    if (!r1) continue;
    const r0 = lerp(soft[i], edgeAt(a, i), 0.42), a0 = a + 0.5 * (h(n, 13) - 0.5), y0 = height(a0, r0, i) - 0.015 * S, thick = (0.038 + 0.018 * h(n, 14)) * S, ring = [];
    way.set((r1 - r0) * Math.cos(a), y1 - y0, (r1 - r0) * Math.sin(a)).normalize();
    side.set(-Math.sin(a), 0, Math.cos(a)); out.copy(side).cross(way);
    for (let j = 0; j <= STEPS; j++) {
      const u = j / STEPS, r = lerp(r1 + 0.016 * S, r0, (1 - u) ** 1.9) - (j === STEPS ? 0.045 * S : 0), b = lerp(a0, a, u), wide = thick * (0.30 + 1.8 * (1 - u) ** 3 + 0.9 * smooth(0.55, 1, u));
      at.set(body.x + r * Math.cos(b), lerp(y0, y1, u ** 1.35), body.z + r * Math.sin(b));
      ring.push(Array.from({ length: ROUND }, (_, m) => {
        const c = Math.cos(m / ROUND * TAU) * wide, s = Math.sin(m / ROUND * TAU) * wide;
        return corner(at.x + side.x * c + out.x * s, at.y + side.y * c + out.y * s, at.z + side.z * c + out.z * s, [at.x, at.y, at.z, -2]);
      }));
    }
    wall(ring);
  }
  // Clods that were kneaded into it, mostly along its rim.
  for (let n = 0; n < 18; n++) {
    const a = (n + 0.9 * h(n, 31)) * TAU / 18, i = Math.round(a / TAU * SIDES) % SIDES, r = lerp(soft[i], edgeAt(a, i), 0.20 + 0.78 * h(n, 32)), size = (0.020 + 0.034 * h(n, 33) ** 2) * S, ring = [];
    const x = body.x + r * Math.cos(a), z = body.z + r * Math.sin(a), y = height(a, r, i) - 0.25 * size;
    for (let j = 0; j < 3; j++) ring.push(Array.from({ length: 7 }, (_, m) => { const e = j * 0.5, c = m / 7 * TAU + n, w = size * Math.cos(e) * (0.8 + 0.45 * h(n * 7 + m, 34)); return corner(x + 1.25 * w * Math.cos(c), y + size * Math.sin(e) * (0.8 + 0.3 * h(n * 7 + m, 35)), z + w * Math.sin(c), clod); }));
    const tip = corner(x, y + size * 0.95, z, clod);
    dome(ring, tip);
  }
  // Bubbles on the rim of the heap.
  for (let n = 0; n < 6; n++) {
    const a = (n + 0.8 * h(n, 21)) * TAU / 6, i = Math.round(a / TAU * SIDES) % SIDES, r = lerp(soft[i], edgeAt(a, i), 0.35 + 0.3 * h(n, 22)), size = (0.034 + 0.030 * h(n, 23)) * S;
    const b = [body.x + r * Math.cos(a), height(a, r, i) - 0.004 * S, body.z + r * Math.sin(a), n * 0.37 + h(n, 24) * 0.2], ring = [];
    for (let j = 0; j < 3; j++) ring.push(Array.from({ length: 8 }, (_, m) => { const e = j * Math.PI / 6, c = m / 8 * TAU; return corner(b[0] + size * Math.cos(e) * Math.cos(c), b[1] + size * Math.sin(e), b[2] + size * Math.cos(e) * Math.sin(c), b); }));
    const tip = corner(b[0], b[1] + size, b[2], b);
    dome(ring, tip);
  }
  layer.data.wide = 2 * (soft.reduce((sum, r) => sum + r, 0) / SIDES + 0.24 * S);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('miredBlob', new THREE.Float32BufferAttribute(blob, 4));
  geometry.setAttribute('miredToe', new THREE.Float32BufferAttribute(toes, 1));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), live = shared(layer);
  const uniforms = {
    miredGrow: layer.k, miredHold: live.hold, miredPull: live.pull, miredSlope: live.slope, miredDrag: live.drag, miredFoot: { value: Math.max(...soft) + 0.2 * S }, miredSize: { value: S },
    miredSeconds: body.shared.seconds, miredNoise: body.shared.noiseMap, miredSheets: body.shared.sheets, miredWay: body.uniforms.skinWay, miredDay: body.shared.daylight, miredSun: body.shared.sun,
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + miredHeapVertexHead).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + miredHeapVertex);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + miredHeapHead)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + miredHeapColor).replace('#include <opaque_fragment>', miredHeapShine + '\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => 'status mired heap';
  const mesh = withLevels(new THREE.Mesh(geometry, material), [index, ...coarse]);
  mesh.receiveShadow = true;
  return mesh;
}

/** It heaves against the mud for a while, and sinks back. */
const heave = (t, seed) => { const u = (t / 4.4 + seed * 0.37) % 1; return smooth(0.15, 0.62, u) * (1 - smooth(0.66, 0.80, u)); };

export default {
  a: {
    name: 'mud to the knees',
    grow: 0.8, fade: 0.6,
    skin: skin(1, 1.05, { many: 8, ceiling: 0.86, size: 0.066 }),
    air(body, k, t, air, layer) {
      prints(body, k, t, air, layer, 2 * (isPerson(body) ? 0.42 * body.scale : body.widest * (body.legs.length ? 0.78 : 1.1)));
      clods(body, k, t, air, layer, 4);
    },
  },
  b: {
    name: 'sucking mud',
    grow: 0.9, fade: 0.7,
    skin: skin(0.70, 0.7, { many: 10, ceiling: 0.98, size: 0.060 }),
    build: heapMesh,
    /** The heap flattens while the body walks, trails behind it a little, and gathers again when it stands. */
    update(body, k, t, dt, layer) {
      const { hold, pull, slope, drag } = shared(layer), { move } = body, walk = Math.min(1, body.pace / 0.5);
      hold.value += (1 - walk - hold.value) * (1 - Math.exp(-dt * (walk > 0.3 ? 6 : 1.6)));
      pull.value = k * hold.value * heave(t, layer.seed);
      slope.value.set(body.slope.x, body.slope.z);
      drag.value.set(move.x, move.z).multiplyScalar(0.12 * k);
    },
    pose(body, k, t, inner, layer) {
      const pull = shared(layer).pull.value;
      inner.rotation.x -= 0.075 * pull;
      inner.rotation.y += 0.05 * pull * Math.sin(t * 2.1);
    },
    air(body, k, t, air, layer) {
      prints(body, k, t, air, layer, layer.data.wide * (0.8 + 0.2 * shared(layer).hold.value));
      clods(body, k, t, air, layer, 1);
    },
  },
};
