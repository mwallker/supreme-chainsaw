// Frozen: cannot act, and hits shatter it.
//   a  a block of clear ice that follows the shape of the body, which is cold and frosted inside
//   b  a crust of ice on the body itself, with icicles below its edges and crystals round its feet
import * as THREE from 'three';
import { hash } from '../../../rng.js';
import { prism } from '../frost.js';
import { MIST, GLINT, DOT } from './sprites.js';
import { frozenHead, frozenCrustVertex, frozenColdColor, frozenColdShine, frozenCrustColor, frozenCrustShine, frozenIceVertex, frozenIceFragment } from '../../shaders/status-frozen.glsl.js';

const AIR = new THREE.Color().setRGB(0.80, 0.90, 0.95), WHITE = new THREE.Color().setRGB(1, 1, 1);
const SIDES = 9, LEVELS = [0, 0.15, 0.42, 0.68, 0.9]; // those of `reach`, see bodies.js

function iceGeometry(vertices, corners) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('corner', new THREE.Float32BufferAttribute(corners, 3)); // tells the shader how far an edge is
  geometry.computeVertexNormals();
  return geometry;
}

/** An uneven block that follows the body from its feet to its head, with a few crystals at its foot. */
function block({ x, z, high, reach, widest }, seed) {
  const vertices = [], corners = [], margin = 0.03 + 0.025 * high, top = high + margin;
  const rings = LEVELS.map((level, l) => reach[l].map((own, k) => {
    // Ice bridges the gaps: what is wide above or below fills up what is narrow, less so towards the head.
    const near = Math.max(...reach.map((ring, m) => ring[k] * (1 - 0.6 * Math.abs(LEVELS[m] - level) - (level > 0.6 ? 0.24 : 0.08) * (m !== l))));
    const r = (Math.max(own, near, widest * 0.42) + margin) * (0.98 + 0.11 * hash(k, l, seed)) * (l ? 1 : 1.05), a = (k + 0.22 * (hash(k, l, seed + 3) - 0.5)) * 2 * Math.PI / SIDES;
    return [x + r * Math.cos(a), l ? top * (level + 0.05 * (hash(k, l, seed + 7) - 0.5)) : 0, z + r * Math.sin(a)];
  }));
  const lean = hash(1, 2, seed) * 6.28, last = rings.at(-1);
  rings.push(last.map(([px, , pz], k) => [x + (px - x) * 0.58, top * (1.015 + 0.05 * Math.cos(k * 2 * Math.PI / SIDES - lean)), z + (pz - z) * 0.58]));
  const tip = [x + 0.12 * widest * Math.cos(lean), top * 1.075, z + 0.12 * widest * Math.sin(lean)];
  const face = (a, b, c, ...marks) => { vertices.push(...a, ...b, ...c); corners.push(...marks); };
  for (let k = 0; k < SIDES; k++) {
    const j = (k + 1) % SIDES;
    for (let l = 0; l + 1 < rings.length; l++) {
      const [a, b, c, d] = [rings[l][k], rings[l + 1][k], rings[l][j], rings[l + 1][j]];
      // The shape of an edge is wanted, but not the diagonal inside a side.
      face(a, b, c, 1, 0, 0, 1, 1, 0, 1, 0, 1);
      face(c, b, d, 1, 0, 1, 0, 1, 1, 0, 0, 1);
    }
    face(rings.at(-1)[k], tip, rings.at(-1)[j], 1, 0, 0, 0, 1, 0, 0, 0, 1);
  }
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4 + hash(i, 0, seed), k = Math.round(a / (2 * Math.PI) * SIDES) % SIDES, [px, , pz] = rings[0][k], size = 0.6 + 0.8 * hash(i, 1, seed);
    prism(vertices, corners, x + (px - x) * 0.93, z + (pz - z) * 0.93, 0.055 * size * (0.5 + high * 0.5), (0.10 + 0.13 * size) * (0.4 + high * 0.6), 0.07 * size, 5, a);
  }
  return iceGeometry(vertices, corners);
}

/** Crystals that hold the feet, and icicles below whatever sticks out. */
function shards({ x, z, high, reach, widest, eaves, hands, head }, seed) {
  const vertices = [], corners = [], scale = 0.4 + high * 0.6;
  // A low, uneven sheet of ice holds them together.
  const foot = (r, y, n) => Array.from({ length: SIDES }, (_, k) => {
    const a = k * 2 * Math.PI / SIDES, d = Math.max(reach[0][k], widest * 0.45) * r * (0.85 + 0.35 * hash(k, n, seed));
    return [x + d * Math.cos(a), y, z + d * Math.sin(a)];
  });
  const rim = foot(1.24, 0.005, 6), mound = foot(0.95, 0.06 * scale, 7);
  for (let k = 0; k < SIDES; k++) {
    const j = (k + 1) % SIDES;
    vertices.push(...rim[k], ...mound[k], ...rim[j], ...rim[j], ...mound[k], ...mound[j], ...mound[k], x, 0.08 * scale, z, ...mound[j]);
    corners.push(1, 0, 1, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 1);
  }
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4 + 0.5 * hash(i, 0, seed), k = Math.round(a / (2 * Math.PI) * SIDES) % SIDES, inner = i % 3 === 2, size = hash(i, 1, seed);
    const edge = Math.min(...[k + SIDES - 1, k, k + 1].map((n) => Math.hypot(rim[n % SIDES][0] - x, rim[n % SIDES][2] - z))); // they stand on the ice, not beside it
    const r = edge * (inner ? 0.60 : 0.78 + 0.08 * hash(i, 2, seed));
    prism(vertices, corners, x + r * Math.cos(a), z + r * Math.sin(a), (0.030 + 0.034 * size) * scale, (inner ? 0.24 + 0.14 * size : 0.10 + 0.17 * size) * scale, (inner ? 0.03 : 0.10) * scale, 5, a);
  }
  // Icicles: a broad root inside the crust, then long and thin, and a little crooked.
  const hung = [], ROUND = 5, tip_ = hands[hands.length - 1], armed = Math.abs(tip_[1] - hands[0][1]) > 0.08 * high; // none hang from a weapon or a head
  for (const i of eaves.keys()) {
    const [ex, ey, ez] = eaves[Math.floor(hash(i, 5, seed) * eaves.length)];
    if (hung.length >= 8) break;
    if (ey < high * 0.24 || (ey > head.y - 1.2 * head.r && Math.hypot(head.x - ex, head.z - ez) < 1.8 * head.r) || (armed && Math.hypot(tip_[0] - ex, tip_[1] - ey, tip_[2] - ez) < 0.34 * scale) || hung.some((h) => Math.hypot(h[0] - ex, h[1] - ey, h[2] - ez) < 0.12 * scale)) continue;
    hung.push([ex, ey, ez]);
    const n = hung.length, w = (0.013 + 0.007 * hash(n, 3, seed)) * scale, long = Math.min((0.07 + 0.10 * hash(n, 4, seed) ** 1.4) * scale, ey - 0.03), out = Math.hypot(ex - x, ez - z) || 1, ix = (x - ex) / out, iz = (z - ez) / out, bend = 0.10 * long * (hash(n, 6, seed) - 0.5);
    const ring = [[0.014 * scale, 1.15], [-0.10 * long, 1.0], [-0.38 * long, 0.66], [-0.72 * long, 0.36]].map(([dy, wide], l) => Array.from({ length: ROUND }, (_, s) => { const a = (s + 0.3 * n) / ROUND * 2 * Math.PI, r = w * wide * (0.9 + 0.2 * hash(s, n, seed)); return [ex + ix * w * 0.8 + bend * l * l * 0.2 + r * Math.cos(a), ey + dy, ez + iz * w * 0.8 + r * Math.sin(a)]; }));
    const tip = [ex + ix * w * 0.8 + bend * 2.2, ey - long, ez + iz * w * 0.8];
    for (let s = 0; s < ROUND; s++) {
      const q = (s + 1) % ROUND;
      for (let l = 0; l < 3; l++) { vertices.push(...ring[l][s], ...ring[l][q], ...ring[l + 1][s], ...ring[l][q], ...ring[l + 1][q], ...ring[l + 1][s]); for (let c = 0; c < 18; c++) corners.push(2); }
      vertices.push(...ring[3][s], ...ring[3][q], ...tip); for (let c = 0; c < 9; c++) corners.push(2);
    }
  }
  return iceGeometry(vertices, corners);
}

const icy = (geometry, body, layer, dense) => {
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, forceSinglePass: true,
    uniforms: { ...body.shared, grow: layer.k, high: { value: body.high }, dense: { value: dense } }, vertexShader: frozenIceVertex, fragmentShader: frozenIceFragment,
  }));
  mesh.renderOrder = 3;
  return mesh;
};

/** Cold air sinks: it creeps outwards over the ground and thins. Now and then a glint flares where an edge catches the light. */
function cold({ x, z, high, widest }, k, t, air, seed, puffs, reach) {
  const size = 0.5 + 0.5 * high;
  for (let i = 0; i < puffs; i++) {
    const u = (t * (0.13 + 0.03 * (i % 3)) + i * 0.37 + seed * 0.17) % 1, a = i * 2.4 + seed, r = widest * (0.7 + 0.8 * u), h = (0.34 + 0.34 * u) * size;
    air.sprite(MIST, x + r * Math.cos(a), h * 0.46, z + r * Math.sin(a), h * 1.9, h, AIR, 0.42 * k * Math.sin(Math.PI * u), (i * 0.137 + seed * 0.31) % 1);
  }
  for (let i = 0; i < 5; i++) {
    const u = t * (0.31 + 0.05 * i) + i * 0.43 + seed * 0.29, turn = Math.floor(u), flare = Math.max(0, Math.sin(Math.PI * (u - turn))) ** 10;
    if (flare < 0.05) continue;
    const a = hash(i, turn, seed) * 6.28, w = 0.17 * flare * size;
    air.sprite(GLINT, x + widest * reach * Math.cos(a), high * (0.25 + 0.7 * hash(i, turn, seed + 5)), z + widest * reach * Math.sin(a), w, w, WHITE, k);
  }
}

export default {
  a: {
    name: 'block of ice', grow: 0.7, fade: 0.5, still: true, // nothing moves inside the ice
    skin: { head: frozenHead, color: frozenColdColor, shine: frozenColdShine },
    build: (body, layer) => icy(block(body, layer.seed), body, layer, 1),
    air(body, k, t, air, layer) { cold(body, k, t, air, layer.seed, 9, 0.95); },
  },
  b: {
    name: 'crust of ice', grow: 0.7, fade: 0.5, still: true,
    skin: { head: frozenHead, vertex: frozenCrustVertex, color: frozenCrustColor, shine: frozenCrustShine },
    build: (body, layer) => icy(shards(body, layer.seed), body, layer, 1.7),
    air(body, k, t, air, layer) {
      const { x, z, high, widest } = body, { seed } = layer;
      cold(body, k, t, air, seed, 6, 0.65);
      for (let i = 0; i < 12; i++) { // it sheds a little ice dust
        const u = (t * (0.24 + 0.05 * (i % 4)) + i * 0.39) % 1, size = 0.012 + 0.006 * (i % 3), a = i * 2.4 + u, r = widest * (0.55 + 0.35 * hash(i, 3, seed) + 0.15 * u);
        air.sprite(DOT, x + r * Math.cos(a), high * (0.92 - 0.25 * hash(i, 4, seed)) * (1 - u * u), z + r * Math.sin(a), size, size * 1.6, WHITE, 0.8 * k * Math.sin(Math.PI * u));
      }
    },
  },
};
