// How a creature with the status "chilled" looks, in two variants. See statuses.js for the table.
//   a  hoarfrost on shoulders, head and whatever faces up, and breath that steams; cold climbs from the ground, and mist sinks to it
//   b  cold that climbs from the ground, with mist that sinks along the body and spreads round the feet
import * as THREE from 'three';
import { hash } from '../../../rng.js';
import { MIST, GLINT, DOT } from './sprites.js';
import { chilledHead, chilledFrostHead, chilledBothColor, chilledMistColor, chilledShine } from '../../shaders/status-chilled.glsl.js';

const BREATH = new THREE.Color().setRGB(0.80, 0.87, 0.91), COLD_AIR = new THREE.Color().setRGB(0.68, 0.78, 0.85);
const SNOW = new THREE.Color().setRGB(0.93, 0.97, 1), ICE = new THREE.Color().setRGB(0.95, 0.99, 1);
const TURN = Math.PI * (3 - Math.sqrt(5)); // spreads any number of things evenly round a middle

/** What leaves the body stays behind when it walks, but the air it drags along holds it back a little. */
const lag = (age) => 0.65 * (1 - Math.exp(-0.45 * age));

/** How high the shoulders or the back are: frost hangs over their edge. */
function ledgeOf({ spots, head }) {
  const flat = spots.filter((p) => p.ny > 0.8).map((p) => p.y).sort((a, b) => a - b);
  return flat.length ? flat[flat.length >> 1] : head.y - head.r;
}

/** A breath every few seconds: a short jet from the mouth that slows, swells and is torn apart. */
function breath({ head, eyes, scale, move }, k, t, air, seed) {
  const every = 2.7, life = 2.1, now = t + seed * 1.7, turn = Math.floor(now / every);
  const mouth = (eyes[0][1] + eyes[1][1]) / 2 - 0.09 * scale, lips = Math.max(head.z + 0.9 * head.r, eyes[0][2]) + 0.04 * scale;
  for (let i = 0; i < 6; i++) {
    const age = now - turn * every - i * 0.17;
    if (age < 0 || age > life) continue;
    const u = age / life, far = (0.50 - 0.06 * i) * (1 - Math.exp(-2.4 * age)), size = (0.12 + 0.36 * Math.sqrt(u)) * scale, side = 0.12 * (hash(i, turn, seed) - 0.5) * u;
    air.sprite(MIST, head.x + side * scale - move.x * lag(age), mouth + 0.16 * u * scale, lips + far * scale - move.z * lag(age),
      size * 1.15, size, BREATH, 0.62 * k * Math.min(1, age * 6) * (1 - u) ** 0.8, i * 0.37 + turn * 0.13, 0.6 * (hash(i, turn, 3) - 0.5), 0.5 * u);
  }
}

/** Frost catches the light for a moment, somewhere on what faces up. */
function glints({ spots, scale }, k, t, air, seed) {
  for (let i = 0; i < 2; i++) {
    const u = t * (0.36 + 0.07 * i) + i * 0.5 + seed * 0.29, turn = Math.floor(u), flare = Math.sin(Math.PI * (u - turn)) ** 12;
    if (flare < 0.05) continue;
    for (let j = 0; j < 8; j++) {
      const p = spots[Math.floor(hash(i * 8 + j, turn, seed) * spots.length)];
      if (p.ny < 0.35) continue;
      const size = 0.11 * flare * scale;
      air.sprite(GLINT, p.x + 0.02 * p.nx, p.y + 0.015, p.z + 0.02 * p.nz, size, size, ICE, 0.8 * k);
      break;
    }
  }
}

/** Cold mist pours down the sides, faster as it falls, and creeps outwards over the ground. `down` and `round` say how many wisps of each. */
function mist(body, k, t, air, seed, down, round) {
  const { x, z, high, widest, scale, move } = body;
  for (let i = 0; i < down; i++) {
    const rate = 0.24 + 0.03 * (i % 3), u = (t * rate + i * 0.37 + seed * 0.17) % 1, a = i * TURN + seed, level = 0.62 - 0.52 * u * u;
    const r = body.reachAt(level, a) + (0.03 + 0.08 * u) * scale, size = (0.27 + 0.20 * u) * scale, late = lag(u / rate);
    air.sprite(MIST, x + r * Math.cos(a) - move.x * late, high * level, z + r * Math.sin(a) - move.z * late, size, size * 1.35, COLD_AIR, 0.62 * k * Math.sin(Math.PI * u), i * 0.23 + seed * 0.31, 0, u * 0.3);
  }
  for (let i = 0; i < round; i++) {
    const rate = 0.15 + 0.025 * (i % 3), u = (t * rate + i * 0.37 + seed * 0.23) % 1, a = i * TURN + seed * 2 + 0.35 * u, late = lag(u / rate);
    const r = widest * 0.55 + (0.04 + 0.36 * u) * scale, size = (0.32 + 0.24 * u) * scale, px = x + r * Math.cos(a) - move.x * late, pz = z + r * Math.sin(a) - move.z * late;
    air.sprite(MIST, px, body.gy(px, pz) + size * 0.46, pz, size * 2.1, size, COLD_AIR, 0.85 * k * Math.sin(Math.PI * u), i * 0.19 + seed * 0.13, 0, u * 0.3);
  }
  // Under it all lies a thin sheet that turns slowly.
  const sheet = 1.9 * (widest + 0.35 * scale);
  air.flat(MIST, x - move.x * 0.12, z - move.z * 0.12, sheet, sheet, COLD_AIR, 0.5 * k, seed * 0.13, 0.06 * t);
}

export default {
  a: {
    name: 'hoarfrost and cold mist',
    grow: 1.0, fade: 0.7,
    skin: { head: chilledFrostHead, color: chilledBothColor, shine: chilledShine, uniforms: (body) => ({ chilled_ledge: { value: ledgeOf(body) } }) },
    air(body, k, t, air, { seed }) {
      breath(body, k, t, air, seed);
      glints(body, k, t, air, seed);
      mist(body, k, t, air, seed, 4, 6);
    },
  },
  b: {
    name: 'cold mist',
    grow: 1.1, fade: 0.7,
    skin: { head: chilledHead, color: chilledMistColor, shine: chilledShine },
    air(body, k, t, air, { seed }) {
      const { x, z, high, widest, scale, move } = body;
      // It pours down the sides, faster as it falls,
      for (let i = 0; i < 6; i++) {
        const rate = 0.24 + 0.03 * (i % 3), u = (t * rate + i * 0.37 + seed * 0.17) % 1, a = i * TURN + seed, level = 0.62 - 0.52 * u * u;
        const r = body.reachAt(level, a) + (0.03 + 0.08 * u) * scale, size = (0.27 + 0.20 * u) * scale, late = lag(u / rate);
        air.sprite(MIST, x + r * Math.cos(a) - move.x * late, high * level, z + r * Math.sin(a) - move.z * late, size, size * 1.35, COLD_AIR, 0.72 * k * Math.sin(Math.PI * u), i * 0.23 + seed * 0.31, 0, u * 0.3);
      }
      // and creeps outwards over the ground.
      for (let i = 0; i < 7; i++) {
        const rate = 0.15 + 0.025 * (i % 3), u = (t * rate + i * 0.37 + seed * 0.23) % 1, a = i * TURN + seed * 2 + 0.35 * u, late = lag(u / rate);
        const r = widest * 0.55 + (0.04 + 0.36 * u) * scale, size = (0.32 + 0.24 * u) * scale, px = x + r * Math.cos(a) - move.x * late, pz = z + r * Math.sin(a) - move.z * late;
        air.sprite(MIST, px, body.gy(px, pz) + size * (0.36 - 0.08 * u), pz, size * 2.1, size, COLD_AIR, 0.9 * k * Math.sin(Math.PI * u), i * 0.19 + seed * 0.13, 0, u * 0.3);
      }
      // Under it all lies a thin sheet that turns slowly.
      const sheet = 1.9 * (widest + 0.35 * scale);
      air.flat(MIST, x - move.x * 0.12, z - move.z * 0.12, sheet, sheet, COLD_AIR, 0.5 * k, seed * 0.13, 0.06 * t);
      // A few snowflakes, in no hurry.
      for (let i = 0; i < 4; i++) {
        const rate = 0.13 + 0.03 * i, u = (t * rate + i * 0.29 + seed * 0.41) % 1, a = i * 1.7 + seed + 0.8 * Math.sin(t * 0.7 + i * 2), size = (0.026 + 0.008 * (i % 2)) * scale;
        const r = widest * (0.75 + 0.35 * hash(i, 3, seed)) + 0.05 * scale;
        air.sprite(DOT, x + r * Math.cos(a), high * (0.95 - 0.88 * u), z + r * Math.sin(a), size, size, SNOW, 0.85 * k * Math.min(1, 5 * u, 5 * (1 - u)));
      }
    },
  },
};
