// How a creature with the status "burning" looks, in two variants. See statuses.js for the table.
//   a  fire all round: low in front, higher at the sides and the back, over charcoal with glowing seams; where it walks, small flames die down on scorched ground
//   b  the back and one side burn, and the fire streams behind when the creature walks
import * as THREE from 'three';
import { SURFACE } from '../../../gameplay/enums.js';
import { hash } from '../../../rng.js';
import { MIST, EMBER, STAIN, STREAK } from './sprites.js';
import { burningHead, burningColorA, burningShineA, burningHeadB, burningColorB, burningShineB } from '../../shaders/status-burning.glsl.js';

const SPARK = new THREE.Color().setRGB(1, 0.72, 0.30), COOL = new THREE.Color().setRGB(1, 0.36, 0.08), TAIL = new THREE.Color().setRGB(1, 0.42, 0.07);
const SOOT = new THREE.Color().setRGB(0.27, 0.215, 0.19), HAZE = new THREE.Color().setRGB(0.50, 0.48, 0.49), SCORCH = new THREE.Color().setRGB(0.085, 0.062, 0.052), C = new THREE.Color();
const clamp = (v) => Math.max(0, Math.min(1, v));

// Where the flames stand: angle round the body (PI/2 is its front), height 0..1, size and how tall.
const ROUND = [
  [-2.1, 0.04, 0.45, 1.75],
  [-0.45, 0.10, 0.38, 1.55],
  [2.95, 0.16, 0.36, 1.45],
  [1.0, 0.02, 0.28, 1.05],
  [-2.6, 0.62, 0.27, 1.40],
  [-1.2, 0.50, 0.30, 1.45],
];
// The same for the burning side. Its angles are counted from the middle of that side.
const BACK = [
  [0.15, 0.34, 0.42, 1.60],
  [-0.55, 0.05, 0.42, 1.35],
  [0.65, 0.18, 0.36, 1.30],
  [-0.15, 0.66, 0.27, 1.40],
];

/** The place on the body that suits each flame best: away from the face, the weapon and the other flames. Found once. */
function rootsOf(layer, key, body, wanted, turn) {
  const data = layer.data || (layer.data = {});
  if (data[key]) return data[key];
  const { head, hands, scale } = body, tip = hands?.[hands.length - 1], roots = [], squat = !body.legs.length && body.widest > 0.5 * body.high;
  for (const [angle, level, size, tall] of wanted) {
    let best = null, least = Infinity;
    for (const s of body.spots) {
      const x = s.x - body.x, z = s.z - body.z, off = Math.atan2(z, x) - angle - turn;
      let cost = 0.8 * (1 - Math.cos(off)) + 1.6 * Math.abs(s.y / body.high - level) + 0.35 * Math.hypot(x, z) / body.widest;
      cost += 2 * Math.max(0, 1 - Math.hypot(s.x - head.x, s.y - head.y, s.z - head.z) / (head.r * 1.4));
      if (tip) cost += 1.5 * Math.max(0, 1 - Math.hypot(s.x - tip[0], s.y - tip[1], s.z - tip[2]) / (0.4 * scale));
      for (const r of roots) cost += Math.max(0, 1 - Math.hypot(s.x - r.x, s.y - r.y, s.z - r.z) / (0.25 * scale));
      if (cost < least) { least = cost; best = s; }
    }
    // A root stands so far out that its flame passes the body and does not come out on the other side of it.
    const w = size * scale * (squat ? 1.35 : 1), x = best.x - body.x, z = best.z - body.z, far = Math.max(0.01, Math.hypot(x, z)), up = best.y / body.high;
    let out = Math.max(far - 0.06 * w, 0.60 * w), y = Math.max(-0.10 * w, best.y - 0.14 * w);
    // A slime bulges, and would hide a flame below its belly.
    if (squat) out = Math.max(out, 0.92 * body.reachAt(Math.max(up, 0.45), Math.atan2(z, x)));
    // Where the head sits on the shoulders, a flame up there stands on the outer end of the shoulder.
    if (up > 0.45 && best.y < head.y && Math.hypot(head.x - body.x, head.z - body.z) < 0.5 * head.r) {
      out = Math.max(out, Math.min(head.r + 0.55 * w, 0.96 * body.reachAt(up, Math.atan2(z, x))));
      y -= 0.16 * w;
    }
    const root = { x: body.x + x * out / far, y, z: body.z + z * out / far, level: up, size: w, tall };
    // Next to the head a flame ends at the chin.
    if (Math.hypot(root.x - head.x, root.z - head.z) < head.r + 0.35 * w) root.tall = Math.min(tall, Math.max(0.7, (head.y - 0.4 * head.r - root.y) / (1.25 * w)));
    roots.push(root);
  }
  return data[key] = roots;
}

/** The side that burns lies behind, away from the weapon. */
function sideOf(body) {
  const tip = body.hands?.[body.hands.length - 1];
  return tip && tip[0] < body.x ? -0.62 : -Math.PI + 0.62;
}

/** The end of the weapon stays clean, so that it can be read. */
function tipOf(body) {
  const { hands, high } = body, [x, y, z] = hands[hands.length - 1];
  // Bare hands are at one height.
  if (Math.abs(y - hands[0][1]) < 0.08 * high) return { value: new THREE.Vector4(0, -99, 0, 1) };
  return { value: new THREE.Vector4(x, y, z, 0.36 * body.scale) };
}

// Fire climbs, so the upper flames catch last. One shrinks while another stretches.
const breath = (t, i) => 1 + 0.10 * Math.sin(t * 1.9 + i * 2.1) + 0.05 * Math.sin(t * 4.7 + i * 5.3);
const caught = (k, level) => Math.sqrt(clamp(k * 1.7 - level * 0.7));

// ------------------------------------------------------------ the trail
const MARKS = 14, GLOW = 1.0, SCORCHED = 2.4; // how many steps are kept, and for how many seconds they burn and stay black
const here = { x: 0, y: 0, z: 0 };
/** Remembers where the body stepped, and when. */
function tread(body, t, { data, seed }) {
  const { position: p } = body.g, marks = data.marks ||= Array.from({ length: MARKS }, () => ({ x: 0, z: 0, at: -9, id: 0 })), last = marks[(data.steps ||= 0) % MARKS];
  if (data.from === undefined) { data.from = 0; last.x = p.x; last.z = p.z; }
  const far = Math.hypot(p.x - last.x, p.z - last.z);
  if (far < 0.27 * body.scale) return;
  const next = marks[++data.steps % MARKS], side = (data.steps % 2 ? 0.07 : -0.07) * body.scale * (0.6 + 0.8 * hash(data.steps, 1, seed));
  next.x = p.x; next.z = p.z; next.at = far < 1.5 ? t : -9; next.id = data.steps;
  next.sx = -(p.z - last.z) / far * side; next.sz = (p.x - last.x) / far * side;
}
/** A mark in the frame of the body. */
function markAt(body, m) {
  const { position: p, rotation, scale: { x: size } } = body.g, dx = (m.x + m.sx - p.x) / size, dz = (m.z + m.sz - p.z) / size, c = Math.cos(rotation.y), s = Math.sin(rotation.y);
  here.x = dx * c - dz * s; here.z = dx * s + dz * c; here.y = body.gy(here.x, here.z);
}

export default {
  a: {
    name: 'wrapped in fire',
    grow: 0.6, fade: 0.5,
    skin: { head: burningHead, color: burningColorA, shine: burningShineA, uniforms: (body) => ({ burning_tip: tipOf(body) }) },
    flames(body, k, t, flame, layer) {
      const roots = rootsOf(layer, 'round', body, ROUND, 0);
      for (let i = 0; i < roots.length; i++) {
        const r = roots[i], size = r.size * caught(k, r.level) * breath(t, i);
        if (size > 0.03) flame(r.x, r.y, r.z, size, r.tall * breath(t * 1.3, i + 9), i * 2.4 + layer.seed);
      }
      // Every second step leaves a small flame that soon dies down.
      if (layer.data.marks && body.under !== SURFACE.WATER) for (const m of layer.data.marks) {
        const u = (t - m.at) / GLOW, size = (0.20 + 0.08 * hash(m.id, 2, layer.seed)) * body.scale * k * (1 - u * u);
        if (m.id % 2 || !(u > 0.06 && u < 1) || size < 0.03) continue;
        markAt(body, m);
        flame(here.x, here.y - 0.12 * size, here.z, size, 0.95, m.id * 2.4);
      }
    },
    update(body, k, t, dt, layer) { tread(body, t, layer); },
    air(body, k, t, air, layer) {
      const { scale, move, high, spots } = body, { seed } = layer;
      for (let i = 0; i < 6; i++) {
        const c = t * (0.62 + 0.07 * i) + i * 0.37 + seed * 0.17, turn = Math.floor(c), u = c - turn, age = u * 1.4;
        const s = spots[Math.floor(hash(i, turn, seed) * spots.length)], size = (0.040 - 0.022 * u) * scale;
        const sway = 0.07 * scale * Math.sin(u * 7 + i * 2.3);
        air.sprite(EMBER, s.x * 1.1 + sway - move.x * age * 0.6, s.y * 0.7 + (0.15 + 0.95 * u) * scale, s.z * 1.1 + sway * 0.6 - move.z * age * 0.6,
          size, size * 1.5, C.lerpColors(SPARK, COOL, u), k * Math.min(1, 6 * u) * (1 - u * u), i, 0, u, 1);
      }
      for (let i = 0; i < 4; i++) {
        const c = t * (0.30 + 0.03 * i) + i * 0.27 + seed * 0.31, u = c - Math.floor(c), age = u * 1.8, size = (0.26 + 0.42 * u) * scale * (0.85 + 0.25 * (i % 2));
        air.sprite(MIST, body.x + (0.13 * Math.sin(i * 2.6) + 0.12 * u) * scale - move.x * age * 0.6, high * 0.86 + (0.10 + 0.72 * u) * scale, body.z - 0.12 * scale - move.z * age * 0.6,
          size, size * 1.25, C.lerpColors(SOOT, HAZE, u), 0.95 * k * Math.sin(Math.PI * Math.sqrt(u)), i * 0.23 + seed, 0, u, 0);
      }
      // The ground it has stepped on is scorched for a moment, with an ember here and there.
      if (layer.data.marks && body.under !== SURFACE.WATER) for (const m of layer.data.marks) {
        const age = t - m.at, u = age / SCORCHED;
        if (age < 0.25 || !(u < 1)) continue; // not under the fire of the body itself
        markAt(body, m);
        const wide = (0.40 + 0.14 * hash(m.id, 3, seed)) * scale;
        air.flat(STAIN, here.x, here.z, wide * 1.25, wide, SCORCH, 0.24 * k * Math.min(1, (age - 0.25) * 2.5) * Math.min(1, (1 - u) * 1.6), hash(m.id, 4, seed), m.id * 1.9, 0);
        if (age < 1.3 && m.id % 3) { const v = age / 1.3, spark = 0.030 * scale * (1 - 0.6 * v); air.sprite(EMBER, here.x + 0.05 * scale * Math.sin(m.id + age * 4), here.y + (0.03 + 0.34 * v) * scale, here.z, spark, spark, C.lerpColors(SPARK, COOL, v), k * (1 - v), 0, 0, 0, 1); }
      }
    },
    light(body, k) { return 0.85 * k; },
  },
  b: {
    name: 'burning back',
    grow: 0.7, fade: 0.5,
    skin: {
      head: burningHeadB, color: burningColorB, shine: burningShineB,
      uniforms(body) {
        const a = sideOf(body);
        return { burning_tip: tipOf(body), burning_side: { value: new THREE.Vector3(Math.cos(a), Math.sin(a), 1 / Math.max(0.12, body.reachAt(0.5, a))) }, burning_mid: { value: new THREE.Vector2(body.x, body.z) } };
      },
    },
    flames(body, k, t, flame, layer) {
      const roots = rootsOf(layer, 'back', body, BACK, sideOf(body)), { move, pace, scale } = body, rush = Math.min(1, pace);
      // Seconds of walking that the fire lags behind, and no more than half a metre for a man.
      const lag = pace > 0.05 ? Math.min(0.42, 0.48 * scale / pace) : 0;
      for (let i = 0; i < roots.length; i++) {
        const r = roots[i], size = r.size * caught(k, r.level * 0.6) * breath(t, i + 3);
        if (size < 0.03) continue;
        flame(r.x - move.x * lag * 0.12, r.y, r.z - move.z * lag * 0.12, size, r.tall * breath(t * 1.3, i) * (1 - 0.22 * rush), i * 2.4 + layer.seed);
        // The stream behind a walking body: smaller and smaller flames that fold back into the fire when it stops.
        if (i < 3 && rush > 0.1) for (let j = 1; j < 3; j++) {
          const s = lag * 0.5 * j, w = size * (0.98 - 0.20 * j) * Math.sqrt(rush);
          if (w > 0.03) flame(r.x - move.x * s, r.y + (0.06 + 0.16 * j) * size, r.z - move.z * s, w, r.tall * 0.8, i * 2.4 + j * 1.7 + layer.seed);
        }
      }
    },
    air(body, k, t, air, layer) {
      const roots = rootsOf(layer, 'back', body, BACK, sideOf(body)), { move, pace, scale } = body, { seed } = layer, rush = Math.min(1, pace);
      for (let i = 0; i < 6; i++) {
        const c = t * (0.60 + 0.08 * i) + i * 0.37 + seed * 0.17, turn = Math.floor(c), u = c - turn, age = u * 1.3, r = roots[i % roots.length];
        const size = (0.040 - 0.022 * u) * scale, sway = (hash(i, turn, seed) - 0.5) * 0.3 * scale + 0.05 * scale * Math.sin(u * 8 + i);
        air.sprite(EMBER, r.x + sway - move.x * age, r.y + (0.15 + (1 - 0.35 * rush) * u) * scale, r.z - sway - move.z * age,
          size, size * 1.5, C.lerpColors(SPARK, COOL, u), k * Math.min(1, 6 * u) * (1 - u * u), i, 0, u, 1);
      }
      for (let i = 0; i < 6; i++) {
        const c = t * (0.26 + 0.025 * (i % 3)) + i * 0.29 + seed * 0.31, u = c - Math.floor(c), age = u * 1.7, r = roots[i % 2 ? 3 : 0];
        const size = (0.28 + 0.56 * u) * scale * (0.8 + 0.15 * (i % 3));
        air.sprite(MIST, r.x + (0.09 * Math.sin(i * 2.6) + 0.16 * u) * scale - move.x * age * 0.8, r.y + (0.38 + 0.95 * u) * scale, r.z - move.z * age * 0.8,
          size, size * 1.25, C.lerpColors(SOOT, HAZE, u), k * Math.sin(Math.PI * Math.sqrt(u)), i * 0.23 + seed, 0, u, 0);
      }
      if (rush > 0.1) for (let i = 0; i < 3; i++) {
        const r = roots[i], s = Math.min(0.30, 0.55 * scale / pace), y = r.y + 0.22 * scale;
        air.line(STREAK, r.x - move.x * s, y + 0.10 * scale + 0.05 * scale * Math.sin(t * 6 + i * 2), r.z - move.z * s, r.x, y, r.z, 0.13 * scale, TAIL, 0.5 * k * rush, i, 0, 1);
      }
    },
    light(body, k) { return 0.75 * k; },
  },
};
