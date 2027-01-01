// How a creature with the status "wet" looks, in two variants. See statuses.js for the table.
//   a  running water: the body is soaked and glossy, trickles run down it, and it drips
//   b  beads: many small drops sit on it and slip in jerks, and others fall from hands, head and hem onto damp ground
// The water is clear: dark below, a bright edge above, and no light of its own.
import * as THREE from 'three';
import { SURFACE } from '../../../gameplay/enums.js';
import { hash } from '../../../rng.js';
import { DOT, DROP, RIPPLE, STAIN, STREAK } from './sprites.js';
import { wetRunHead, wetRunColor, wetRunShine, wetBeadHead, wetBeadColor, wetBeadShine } from '../../shaders/status-wet.glsl.js';

const WATER = new THREE.Color().setRGB(0.66, 0.76, 0.82), RING = new THREE.Color().setRGB(0.80, 0.88, 0.92), DAMP = new THREE.Color().setRGB(0.05, 0.04, 0.03);
const FALL = 4.9; // half of gravity
const from = new THREE.Vector3();

/** Where the drop of a turn hangs: of a few places that face down, the one farthest out, so that it falls in view. It is higher than `above`, if anything there is. */
function eave(body, i, turn, seed, above = 0.2) {
  const { eaves } = body, n = eaves.length;
  let best = -1;
  for (let j = 0; j < 4 && n; j++) {
    const e = eaves[Math.min(n - 1, Math.floor(hash(i * 7 + j, turn, seed) * n))];
    if (e[1] < above * body.high) continue;
    // Every second drop is one that falls in front.
    const out = Math.hypot(e[0] - body.x, e[2] - body.z) + (i % 2 ? 0.7 * (e[2] - body.z) : 0);
    if (out > best) { best = out; from.set(e[0], e[1], e[2]); }
  }
  if (best >= 0) return;
  if (above > 0.2) { eave(body, i, turn, seed); return; }
  // A body without edges, like a slime: it runs off the widest part.
  const a = hash(i, turn, seed + 3) * 6.28, r = 0.96 * body.reachAt(0.35, a);
  from.set(body.x + r * Math.cos(a), 0.35 * body.high, body.z + r * Math.sin(a));
}

/** One drop: it swells for `hang` seconds, falls, and leaves a ripple. `s` is the time since it began. */
function drip(air, body, s, hang, size, k, seed, splash) {
  const { x, y, z } = from, { move } = body;
  if (s < hang) {
    const u = s / hang, w = size * (0.35 + 0.65 * u);
    air.sprite(DROP, x, y - 0.55 * w * (1 + u), z, w, w * (1.25 + 0.35 * u * u), WATER, 0.9 * k * Math.min(1, 4 * u), seed);
    return;
  }
  const f = s - hang, ground = body.gy(x, z), land = Math.sqrt(Math.max(0.01, y - ground) / FALL);
  if (f < land) {
    const at = y - FALL * f * f, fast = f / land;
    air.sprite(DROP, x, at, z, size * (1 - 0.15 * fast), size * (1.6 + 0.4 * fast), WATER, 0.95 * k, seed);
    air.line(STREAK, x, Math.min(y, at + (0.05 + 0.26 * fast) * body.scale), z, x, at, z, size * 0.55, RING, 0.55 * k * fast, seed);
    return;
  }
  // From here on it belongs to the ground, and stays behind when the body walks.
  const g = f - land, u = g / (0.55 + 0.25 * splash), gx = x - move.x * g, gz = z - move.z * g;
  if (u >= 1) return;
  const wide = size * (8 - splash);
  air.flat(RIPPLE, gx, gz, wide, wide, RING, 0.60 * k, seed, 0, Math.sqrt(u));
  for (let i = 0; i < 2 + splash; i++) {
    const a = seed * 40 + i * (6.28 / (2 + splash)) + i * i, up = (1.0 + 0.5 * hash(i, 1, seed * 99)) * (0.8 + 0.3 * splash), high = up * g - FALL * g * g;
    if (high < 0 || i > 2) continue;
    const r = (0.30 + 0.25 * hash(i, 2, seed * 99)) * g, w = size * 0.34;
    air.sprite(DOT, gx + r * Math.cos(a), ground + 0.03 + high, gz + r * Math.sin(a), w, w, RING, 0.85 * k, seed);
  }
}

/** Where the heavy drop `i` falls from: a hand, the brim of the head, or the hem. */
function edge(body, i, turn, seed) {
  const { hands } = body;
  if (i % 4 === 0 && hands.length) {
    const h = hands[Math.floor(hash(i, turn, seed + 11) * hands.length)];
    if (h[1] > 0.12 * body.high) { from.set(h[0], h[1], h[2]); return; }
  }
  eave(body, i, turn, seed, i % 4 === 2 ? 0.7 : 0.2);
}

export default {
  a: {
    name: 'running water',
    grow: 0.8, fade: 0.9,
    skin: { head: wetRunHead, color: wetRunColor, shine: wetRunShine },
    air(body, k, t, air, layer) {
      for (let i = 0; i < 7; i++) {
        const long = 0.95 + Math.sqrt(body.high / FALL) + 0.14 * i, u = t / long + i * 0.37 + layer.seed * 0.17, turn = Math.floor(u);
        eave(body, i, turn, layer.seed);
        drip(air, body, (u - turn) * long, 0.35, (0.032 + 0.012 * hash(i, turn, 5)) * body.scale, k, hash(i, turn, 2), 0);
      }
    },
  },
  b: {
    name: 'beads of water',
    grow: 0.8, fade: 0.9,
    skin: { head: wetBeadHead, color: wetBeadColor, shine: wetBeadShine },
    air(body, k, t, air, layer) {
      const { scale, move, pace } = body, { seed } = layer, walk = Math.min(1, pace / 0.6);
      // Damp ground under it. When it walks, the marks stay where they fell and dry.
      if (body.under !== SURFACE.WATER) for (let i = 0; i < 3; i++) {
        const u = (t * 0.6 + i / 3) % 1, age = u / 0.6 * walk, wide = (i ? 0.6 : 1) * 2.7 * Math.max(0.21 * scale, body.reachAt(0, i * 2.4));
        const x = body.x + (i ? 0.26 * scale * Math.cos(i * 2.4 + seed) : 0.04) - move.x * age, z = body.z + (i ? 0.22 * scale * Math.sin(i * 2.4 + seed) : 0.05) - move.z * age;
        air.flat(STAIN, x, z, wide * k, wide * k * 0.86, DAMP, k * 0.40 * (1 - walk + walk * Math.sin(Math.PI * u)), (seed * 0.31 + i * 0.27) % 1, i * 1.7);
      }
      for (let i = 0; i < 13; i++) {
        const long = 1.05 + Math.sqrt(body.high / FALL) + 0.11 * (i * 5 % 13), u = t / long + i * 0.29 + seed * 0.13, turn = Math.floor(u);
        edge(body, i, turn, seed);
        drip(air, body, (u - turn) * long, 0.45, (0.017 + 0.009 * hash(i, turn, 5)) * scale, k, hash(i, turn, 2), 0);
      }
    },
  },
};
