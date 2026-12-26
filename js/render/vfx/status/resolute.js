// How a creature with the status "resolute" looks, in two variants. See statuses.js for the table.
//   a  a warm light climbs over it once, then lies on shoulders and back like a low sun, with a few golden specks
//   b  dust runs once round its feet and settles, and the lower body has the tone of sunlit stone
import * as THREE from 'three';
import { hash } from '../../../rng.js';
import { MIST, GLINT, DOT, CHIP } from './sprites.js';
import { resoluteSunHead, resoluteSunColor, resoluteSunShine, resoluteStoneHead, resoluteStoneColor, resoluteStoneShine } from '../../shaders/status-resolute.glsl.js';

const rgb = (r, g, b) => new THREE.Color().setRGB(r, g, b);
const GOLD = rgb(1, 0.82, 0.48), PALE = rgb(1, 0.94, 0.76), SAND = rgb(0.88, 0.75, 0.55), GRAIN = rgb(0.80, 0.67, 0.47), EARTH = rgb(0.60, 0.47, 0.31);
const TAU = Math.PI * 2, TURN = Math.PI * (3 - Math.sqrt(5)); // spreads any number of things evenly round a middle
const EDGES = 28; // of a body that catch the light; the shader looks at all of them
const { sin, cos, min, max, exp, floor } = Math;

/** What has left the body stays behind when it walks. */
const lag = (age) => 0.65 * (1 - exp(-0.45 * age));

/** How high the shoulders or the back are. */
function ledgeOf({ spots, head }) {
  const flat = spots.filter((p) => p.ny > 0.8).map((p) => p.y).sort((a, b) => a - b);
  return flat.length ? flat[flat.length >> 1] : head.y - head.r;
}
/** How high the stone climbs: over the flank of a wolf, but only to the hips of what stands upright, and to the knees of a robe. */
function stoneOf(body) {
  const { widest, high, legs, head } = body, ledge = min(ledgeOf(body), head.y);
  if (widest < 0.55 * high) return legs.length ? 0.80 * ledge : 0.60 * min(ledge, head.y - head.r);
  return legs.length ? 1.25 * ledge : ledge;
}

/** The hard edges that catch light from above, the longest first: of a back, the shoulders, a brim, but not of a hem. The weapon and unlit parts like eyes are left as they are. */
function edgesOf({ parts, hands, high, scale, r }) {
  const found = [], tip = r.hands && new THREE.Vector3(...hands.at(-1)), corners = [0, 1, 2].map(() => new THREE.Vector3()), side = new THREE.Vector3();
  const name = (p) => `${Math.round(p.x * 500)},${Math.round(p.y * 500)},${Math.round(p.z * 500)}`;
  for (const { mesh: { geometry }, own, frame } of parts) {
    if (own.isMeshBasicMaterial) continue;
    const { position } = geometry.attributes, { index } = geometry, n = index ? index.count : position.count, seen = new Map(), turned = Math.sign(frame.determinant());
    for (let i = 0; i + 2 < n; i += 3) {
      corners.forEach((c, j) => c.fromBufferAttribute(position, index ? index.getX(i + j) : i + j).applyMatrix4(frame));
      const face = corners[1].clone().sub(corners[0]).cross(side.copy(corners[2]).sub(corners[0])).multiplyScalar(turned);
      if (face.length() < 1e-9) continue;
      face.normalize();
      for (let j = 0; j < 3; j++) {
        const a = corners[j], b = corners[(j + 1) % 3], key = [name(a), name(b)].sort().join(' '), edge = seen.get(key);
        if (edge) edge.other = face; else seen.set(key, { from: a.clone(), way: b.clone().sub(a), face });
      }
    }
    for (const { from, way, face, other = face } of seen.values()) {
      const up = max(face.y, other.y);
      if (up < 0.3 || (face !== other && face.dot(other) > 0.6)) continue;
      side.copy(way).multiplyScalar(0.5).add(from);
      if (side.y < 0.35 * high || (tip && side.distanceTo(tip) < 0.33 * scale)) continue;
      found.push({ from, way, worth: way.length() * up * up });
    }
  }
  found.sort((a, b) => b.worth - a.worth);
  const round = found.length < 6 ? 1 : 0;
  while (found.length < EDGES) found.push({ from: new THREE.Vector3(0, -99, 0), way: new THREE.Vector3(0, 0.01, 0) });
  const edges = found.slice(0, EDGES);
  return { resolute_from: { value: edges.map((e) => e.from) }, resolute_way: { value: edges.map((e) => e.way) }, resolute_round: { value: round } };
}

const FROM = new THREE.Vector3(), TO = new THREE.Vector3();
/** A place on a scarf of dust: it winds outwards from its tail (0) to its head (1), and lifts a little there. */
function scarfAt(to, body, a, j, near, base, t) {
  const { x, z, scale, move } = body, r = base + (0.02 + (j ? 0.10 : 0.22) * near) * scale, back = lag(0.9 * (1 - near) + 0.15);
  to.set(x + r * cos(a) - move.x * back, 0, z + r * sin(a) - move.z * back);
  to.y = body.gy(to.x, to.z) + (0.11 + (j ? 0.06 : 0.14) * near + 0.03 * sin(a * 2 + t)) * scale;
  return to;
}

export default {
  a: {
    name: 'steadied',
    grow: 1.3, fade: 0.8,
    skin: {
      head: resoluteSunHead(EDGES), color: resoluteSunColor, shine: resoluteSunShine,
      uniforms(body, { data, seed }) {
        data.rise = { value: 0 };
        return { ...edgesOf(body), resolute_rise: data.rise, resolute_phase: { value: (seed * 0.37) % 1 } };
      },
    },
    update(body, k, t, dt, { on, data }) { if (on) data.rise.value = max(data.rise.value, k); },
    air(body, k, t, air, { seed }) {
      const { x, z, high, scale, move, head } = body;
      // Golden dust rises in no hurry, each speck at a pace and of a size of its own.
      for (let i = 0; i < 8; i++) {
        const rate = 0.15 + 0.07 * hash(i, 1, seed), life = t * rate + i * 0.381 + seed * 0.17, turn = floor(life), u = life - turn, a = i * TURN + turn * 1.9 + seed + 0.7 * u;
        const level = 0.12 + 0.5 * hash(i, turn, seed), r = body.reachAt(level, a) * (0.95 + 0.2 * u) + 0.06 * scale, late = lag(u / rate), size = (0.030 + 0.034 * hash(i, 2, seed) ** 2) * scale;
        const px = x + r * cos(a) + 0.03 * scale * sin(t * 1.3 + i * 2) - move.x * late, pz = z + r * sin(a) - move.z * late, py = high * (level + 0.62 * u);
        // None passes before the face.
        const bright = k * min(1, 5 * u, 3 * (1 - u)) * (1 - max(0, sin(a)) * max(0, 1 - Math.abs(py - head.y) / (1.6 * head.r)));
        air.sprite(DOT, px, py, pz, size * 2.6, size * 2.6, GOLD, 0.20 * bright, 0, 0, 0, 0.1);
        air.sprite(DOT, px, py, pz, size, size, i % 3 ? GOLD : PALE, 0.95 * bright, 0, 0, 0, 0.1);
        // Now and then one of them catches the light.
        const flare = max(0, sin(t * 1.1 + i * 2.7 + seed)) ** 14;
        if (flare > 0.05 && i % 2) air.sprite(GLINT, px, py, pz, 0.17 * flare * scale, 0.17 * flare * scale, PALE, 0.9 * bright, 0, 0, 0, 0.1);
      }
    },
  },
  b: {
    name: 'dust ring',
    grow: 1.1, fade: 0.8,
    skin: { head: resoluteStoneHead, color: resoluteStoneColor, shine: resoluteStoneShine, uniforms: (body) => ({ resolute_ledge: { value: stoneOf(body) } }) },
    update(body, k, t, dt, { data }) { data.age = k > 0 ? (data.age || 0) + dt : 0; },
    air(body, k, t, air, { seed, data }) {
      const { x, z, widest, scale, move } = body, age = data.age || 0, base = widest * 0.62 + 0.10 * scale, span = 0.6 * scale + 0.9 * widest;
      // A gust runs once round the feet, thick at its head and thin behind, and sinks.
      const run = min(1, age / 1.5), ahead = seed + TAU * 1.1 * (1 - (1 - run) ** 2);
      if (age < 2.8) for (let i = 0; i < 7; i++) {
        const back = i * 0.42, sunk = max(0, age - 0.5 - 0.12 * i) / 2.1, a = ahead - back;
        if (ahead - seed < back || sunk >= 1) continue;
        const r = base + (0.05 + 0.20 * sunk) * scale, size = (0.40 - 0.022 * i) * scale * (0.8 + 0.5 * sunk), px = x + r * cos(a), pz = z + r * sin(a);
        air.sprite(MIST, px, body.gy(px, pz) + size * (0.42 - 0.14 * sunk), pz, size * 1.5, size, SAND, 0.95 * k * (1 - i * 0.09) * (1 - sunk), i * 0.21 + seed * 0.13, 0.1 * sin(i), sunk * 0.5);
      }
      // What stays: two unequal scarfs of dust wind slowly round the feet, thick at the head and lost at the tail, each a chain of wisps.
      const calm = k * min(1, max(0, age - 0.8) / 1.2);
      for (let j = 0; j < 2; j++) {
        const steps = j ? 4 : 7, turn = t * (j ? 0.62 : 0.45) + seed + j * 3.6;
        for (let i = 0; i < steps; i++) {
          const near = 1 - i / steps;
          scarfAt(FROM, body, turn - 0.46 * (i + 1.6), j, 1 - (i + 1.6) / steps, base, t); scarfAt(TO, body, turn - 0.46 * (i - 0.6), j, 1 - (i - 0.6) / steps, base, t);
          air.line(MIST, FROM.x, FROM.y, FROM.z, TO.x, TO.y, TO.z, (0.11 + 0.23 * near) * span, SAND, calm * (0.35 + 0.55 * near), i * 0.23 + j * 0.4 + seed * 0.13, 0.15 * (1 - near));
        }
      }
      // Now and then a puff comes loose from them and is lost.
      for (let i = 0; i < 3; i++) {
        const rate = 0.17 + 0.03 * (i % 3), u = (t * rate + i * 0.37 + seed * 0.23) % 1, a = i * TURN + seed + t * 0.22 + 0.5 * u, late = lag(u / rate);
        const r = base + (0.06 + 0.20 * u) * scale, size = (0.30 + 0.20 * u) * scale, px = x + r * cos(a) - move.x * late, pz = z + r * sin(a) - move.z * late;
        air.sprite(MIST, px, body.gy(px, pz) + size * 0.42, pz, size * 1.8, size, SAND, 0.9 * calm * sin(Math.PI * u), i * 0.19 + seed * 0.13, 0, u * 0.35);
      }
      // Under it lies what has settled.
      const sheet = 1.9 * (base + 0.22 * scale);
      air.flat(MIST, x - move.x * 0.12, z - move.z * 0.12, sheet, sheet, SAND, 0.55 * calm, seed * 0.13, 0.05 * t);
      // Grains that still circle, low, each on a way of its own.
      for (let i = 0; i < 5; i++) {
        const own = hash(i, 5, seed), a = i * TURN + seed * 2 + t * (0.55 + 0.35 * own) + 5 * exp(-1.6 * age), r = base + (0.02 + 0.20 * hash(i, 6, seed) + 0.03 * sin(t * 0.9 + i * 2)) * scale;
        const px = x + r * cos(a) - move.x * 0.1, pz = z + r * sin(a) - move.z * 0.1, py = body.gy(px, pz) + (0.05 + 0.20 * hash(i, 7, seed) * (0.6 + 0.4 * sin(t * 1.1 + i * 1.7))) * scale, size = (0.028 + 0.034 * own * own) * scale;
        air.sprite(CHIP, px, py, pz, size, size * 0.85, i % 3 ? GRAIN : EARTH, k, i * 0.31, t * (0.5 + own) + i);
      }
    },
  },
};
