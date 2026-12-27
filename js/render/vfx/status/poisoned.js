// How a creature with the status "poisoned" looks, in two variants. See statuses.js for the table.
//   a  the poison runs in its veins: they branch from the neck under dull skin that is pale close to them, and a few heavy bubbles leave it
//   b  a heavy green vapour turns round its waist, sinks and lies at its feet, with glossy bubbles that burst in it
import * as THREE from 'three';
import { hash } from '../../../rng.js';
import { MIST, BUBBLE, DROP } from './sprites.js';
import { poisonedVeinHead, poisonedVeinColor, poisonedVeinShine, poisonedVapourHead, poisonedVapourColor, poisonedVapourShine } from '../../shaders/status-poisoned.glsl.js';

const DEEP = new THREE.Color().setRGB(0.14, 0.21, 0.08), OLIVE = new THREE.Color().setRGB(0.36, 0.43, 0.12), SOUR = new THREE.Color().setRGB(0.71, 0.73, 0.30);
const SKIN = new THREE.Color().setRGB(0.52, 0.66, 0.16);
const TAU = 2 * Math.PI, SWELLING = 0.32, BURST = 0.86;

/** Whether it stands upright with its head on top, and so has arms and may hold something. */
const isPerson = ({ head }) => head.r < head.y * 0.25 && Math.abs(head.z) < head.r;
const personOf = (body) => ({ poisonedPerson: { value: isPerson(body) ? 0.98 / body.head.y : 0 } });
/** How high the vapour stains the body: to the waist, and higher on what is low, or the back of an animal would hide it. */
const stainOf = (body) => ({ ...personOf(body), poisonedWaist: { value: isPerson(body) ? 0.67 * body.head.y / 0.98 / body.high : body.legs.length ? 0.66 : 0.50 } });
/** Where the veins start: at the neck, on the withers of an animal, and on one side of what is all body, like a slime. */
function veinsOf(body) {
  const { head, high, widest, legs, scale: s } = body, neck = new THREE.Vector4(head.x, head.y - 0.8 * head.r, head.z, 0.80 * s), axis = new THREE.Vector3(0, 1, 0);
  if (!isPerson(body)) {
    if (legs.length) neck.set(head.x, head.y + 0.1 * head.r, head.z - 1.3 * head.r, 0.95 * s);
    else { neck.set(body.x + 0.5 * widest, high * 0.92, body.z - 0.05 * widest, 0.95 * s); axis.set(0.5, 0.86, -0.05).normalize(); }
  }
  return { poisonedNeck: { value: neck.divideScalar(s) }, poisonedAxis: { value: axis }, ...personOf(body) };
}

/** A place on the chest, the back or the shoulders for the next bubble. */
function placeOf(body, i, turn, seed) {
  const { spots, high } = body;
  let spot = spots[0];
  for (let tries = 0; tries < 8; tries++) {
    spot = spots[Math.floor(hash(i * 8 + tries, turn, seed) * spots.length) % spots.length];
    if (spot.y > high * 0.38 && spot.y < high * 0.80 && spot.ny > -0.3) break;
  }
  return spot;
}
/** How far something in the air stays behind when the body walks, in seconds of its way. Air drags it along a little. */
const behind = (seconds) => 0.55 * (1 - Math.exp(-1.8 * seconds));

// A bubble in the vapour: where it is and how large. Both the glossy ball and its burst are drawn from this.
const spot = { x: 0, y: 0, z: 0, r: 0, age: 0 };
function vapourBubble(body, i, t, seed) {
  const life = 1.9 + 0.45 * i, u = t / life + i * 0.41 + seed * 0.23, turn = Math.floor(u), { scale, high, move } = body;
  spot.age = u - turn;
  const level = 0.10 + 0.34 * hash(i, turn, seed), a = TAU * hash(i, turn, seed + 5) + 0.5 * spot.age, lag = 0.3 * behind(spot.age * life);
  const r = body.reachAt(level, a) + scale * (0.07 + 0.07 * hash(i, turn, seed + 9));
  spot.x = body.x + r * Math.cos(a) - move.x * lag;
  spot.z = body.z + r * Math.sin(a) - move.z * lag;
  spot.y = high * level + scale * 0.12 * spot.age;
  // They shine by themselves, and would be too much at night.
  spot.r = scale * (0.6 + 0.4 * body.day) * (0.030 + 0.034 * hash(i, turn, seed + 2)) * Math.sqrt(Math.min(1, spot.age / 0.7));
  return spot;
}

export default {
  a: {
    name: 'poison in the veins',
    grow: 1.1, fade: 0.8,
    skin: { head: poisonedVeinHead, color: poisonedVeinColor, shine: poisonedVeinShine, uniforms: veinsOf },
    air(body, k, t, air, { seed }) {
      const { scale, move } = body;
      for (let i = 0; i < 5; i++) {
        const life = 2.9 + 0.55 * i, u = t / life + i * 0.37 + seed * 0.17, turn = Math.floor(u), age = u - turn, from = placeOf(body, i, turn, seed);
        const full = scale * (0.075 + 0.085 * hash(i, turn, seed + 3) ** 2), free = Math.max(0, age - SWELLING) / (1 - SWELLING);
        // It swells on the skin, tears itself off, and climbs slowly because it is heavy.
        const size = full * Math.sqrt(Math.min(1, age / SWELLING)) * (1 + 0.45 * Math.max(0, age - BURST) / (1 - BURST)), lag = behind(free * life * 0.7);
        const off = size * 0.35 + scale * 0.10 * free, sway = scale * 0.035 * free * Math.sin(t * 2.1 + i * 2.4);
        const x = from.x + from.nx * off + sway - move.x * lag, z = from.z + from.nz * off - move.z * lag, y = from.y + from.ny * size * 0.35 + scale * 0.42 * free ** 1.25;
        air.sprite(BUBBLE, x, y, z, size * (1 + 0.06 * Math.sin(t * 5 + i)), size, SKIN, 0.95 * k, (i * 0.31 + turn * 0.17) % 1, 0, age, 0);
        if (age < BURST) continue;
        // What was in it hangs in the air for a moment, and a drop falls.
        const gone = (age - BURST) / (1 - BURST), puff = full * (1.8 + 1.6 * gone);
        air.sprite(MIST, x, y, z, puff, puff * 0.8, OLIVE, 0.8 * k * Math.sin(Math.PI * gone), i * 0.21, 0, gone * 0.6);
        air.sprite(DROP, x + full * 0.3 * gone, y - scale * 0.22 * gone * gone, z, full * 0.24, full * 0.36, SKIN, 0.9 * k * (1 - gone), 0);
      }
    },
  },
  b: {
    name: 'green vapour',
    grow: 0.9, fade: 1.1,
    skin: { head: poisonedVapourHead, color: poisonedVapourColor, shine: poisonedVapourShine, uniforms: stainOf },
    air(body, k, t, air, { seed }) {
      const { x, z, high, widest, scale, move } = body, lay = behind(1.2);
      // What has sunk lies at the feet, uneven and dark.
      air.flat(MIST, x - move.x * lay + 0.10 * scale, z - move.z * lay, widest * 3.6, widest * 2.7, DEEP, 0.85 * k, 0.31 + seed * 0.13, t * 0.10, 0);
      air.flat(MIST, x - move.x * lay - 0.12 * scale, z - move.z * lay + 0.08 * scale, widest * 2.3, widest * 3.0, OLIVE, 0.55 * k, 0.77 + seed * 0.13, -t * 0.07, 0.15);
      // Three uneven clouds turn round the body. The dark heart of each comes first, then its thin sour edge.
      for (let i = 0; i < 13; i++) {
        const thin = i >= 8, cloud = i % 3, u = (t * (0.15 + 0.022 * (i % 4)) + i * 0.29 + seed * 0.19) % 1, sink = u * u * (3 - 2 * u);
        const a = cloud * 1.9 + 0.35 * cloud * cloud + seed + t * 0.42 + 0.30 * Math.sin(i * 2.7) + 0.9 * u;
        const level = (thin ? 0.62 : 0.44) - (thin ? 0.22 : 0.33) * sink, lag = 0.6 * behind(0.3 + 2 * u);
        const r = body.reachAt(level, a) * (cloud === 2 ? 0.95 : 1) + scale * (thin ? 0.09 + 0.14 * u : 0.05 + 0.13 * u);
        const w = scale * (thin ? 0.56 + 0.30 * u : 0.66 + 0.34 * u) * (1 + 0.25 * Math.sin(i * 5.1)), dim = k * Math.sin(Math.PI * u) ** 0.6;
        air.sprite(MIST, x + r * Math.cos(a) - move.x * lag, high * level, z + r * Math.sin(a) - move.z * lag, w, w * (thin ? 0.46 : 0.62),
          thin ? SOUR : i % 2 ? OLIVE : DEEP, (thin ? 1.05 : 1.35) * dim, (i * 0.137 + seed * 0.31) % 1, 0.25 * Math.sin(i * 3.3), 0.30 * u);
      }
      for (let i = 0; i < 3; i++) {
        const { age, r, x: bx, y, z: bz } = vapourBubble(body, i, t, seed);
        if (age < BURST) continue;
        const gone = (age - BURST) / (1 - BURST);
        air.sprite(BUBBLE, bx, y, bz, r * (2 + 1.3 * gone), r * (2 + 1.3 * gone), SOUR, 0.95 * k, i * 0.31, 0, 0.85 + 0.15 * gone);
      }
    },
    bubbles(body, k, t, bubble, { seed }) {
      for (let i = 0; i < 3; i++) {
        const { age, r, x, y, z } = vapourBubble(body, i, t, seed);
        if (age < BURST) bubble(x, y, z, r * k);
      }
    },
  },
};
