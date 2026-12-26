// How a creature with the status "singed" looks, in two variants. See statuses.js for the table.
//   a  burnt patches: ash in the middle, black round it, and an edge that smoulders here and there
//   b  soot drawn upwards from a few hot places, and more smoke
// The fire is over: no flames and no light, only what it left and the threads of smoke that rise from it.
import * as THREE from 'three';
import { hash } from '../../../rng.js';
import { MIST, DOT, EMBER, CHIP } from './sprites.js';
import { singedCharHead, singedCharColor, singedCharShine, singedSootHead, singedSootColor, singedSootShine } from '../../shaders/status-singed.glsl.js';

const SMOKE = new THREE.Color().setRGB(0.50, 0.465, 0.44), HAZE = new THREE.Color().setRGB(0.79, 0.77, 0.76);
const ASH = new THREE.Color().setRGB(0.42, 0.40, 0.39), SPARK = new THREE.Color().setRGB(1, 0.60, 0.20), COOL = new THREE.Color().setRGB(0.9, 0.22, 0.04), C = new THREE.Color();

// Where the fire bit: angle round the body (PI/2 is its front), height 0..1, how far it reached, and how much it wants a place that faces up.
// Most of it is on the side away from the weapon.
const PATCHES = [
  [2.55, 0.46, 0.25, 0],
  [-2.5, 0.74, 0.18, 0.35],
  [1.75, 0.16, 0.12, 0],
  [-1.5, 0.42, 0.18, 0],
];
const HEARTHS = [
  [3.10, 0.42, 0.25, 0],
  [1.90, 0.24, 0.20, 0],
  [-2.4, 0.62, 0.27, 0.35],
  [-1.0, 0.30, 0.20, 0],
];

/** The place on the body that suits each burn best: away from the face, the weapon and the other burns. Found once. */
function burnsOf(body, layer, wanted) {
  const { head, hands, scale, high } = body, tip = hands[hands.length - 1], top = Math.min(high, head.y + head.r), burns = [];
  const wide = !body.legs.length && body.widest > 0.5 * high ? 1.6 : 1; // a slime is all side
  const side = Math.abs(tip[1] - hands[0][1]) > 0.08 * high && tip[0] < body.x ? -1 : 1;
  for (const [angle, level, reach, up] of wanted) {
    let best = null, least = Infinity;
    for (const s of body.spots) {
      const x = side * (s.x - body.x), z = s.z - body.z;
      let cost = 0.8 * (1 - Math.cos(Math.atan2(z, x) - angle)) + 1.6 * Math.abs(s.y / top - level) + 0.2 * Math.hypot(x, z) / body.widest - up * s.ny + (s.ny < -0.5 ? 1 : 0);
      cost += 2 * Math.max(0, 1 - Math.hypot(s.x - head.x, s.y - head.y, s.z - head.z) / (head.r * 1.4));
      cost += 1.5 * Math.max(0, 1 - Math.hypot(s.x - tip[0], s.y - tip[1], s.z - tip[2]) / (0.4 * scale));
      for (const b of burns) cost += Math.max(0, 1 - Math.hypot(s.x - b.x, s.y - b.y, s.z - b.z) / (0.4 * scale));
      if (cost < least) { least = cost; best = s; }
    }
    burns.push({ x: best.x, y: best.y, z: best.z, nx: best.nx, ny: best.ny, nz: best.nz, reach: reach * wide });
  }
  return layer.data.burns = burns;
}
/** The end of the weapon stays clean, so that it can be read. */
function tipOf({ hands, high, scale }) {
  const [x, y, z] = hands[hands.length - 1];
  return Math.abs(y - hands[0][1]) < 0.08 * high ? new THREE.Vector4(0, -99, 0, 1) : new THREE.Vector4(x, y, z, 0.36 * scale); // bare hands are at one height
}
const uniforms = (body, layer, wanted) => ({
  singed_burns: { value: burnsOf(body, layer, wanted).map((b) => new THREE.Vector4(b.x, b.y, b.z, b.reach)) },
  singed_tip: { value: tipOf(body) },
});

/** What leaves the body stays behind when it walks, but the air it drags along holds it back a little. */
const lag = (age) => 0.65 * (1 - Math.exp(-0.45 * age));

/** A thread of smoke: thin and dense where it leaves the burn, it swings, widens and is torn apart. The swing travels up with the smoke. */
function wisp(body, k, t, air, from, i, seed, tall, wide, lean) {
  const { move, scale } = body, steps = 8, life = 2.0, dense = k * (0.80 + 0.20 * Math.sin(t * 0.9 + i * 2.7 + seed));
  let ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0;
  for (let j = 0; j <= steps; j++) {
    const u = j / steps, age = u * life, when = t - age, swing = u * (1.3 - 0.3 * u) * scale;
    const x = from.x + from.nx * 0.03 * scale + (0.085 * Math.sin(when * 2.4 + i * 2.1 + seed) + 0.035 * Math.sin(when * 5.3 + i * 4)) * swing - move.x * lag(age);
    const y = from.y + (0.02 + tall * u) * scale;
    const z = from.z + from.nz * 0.03 * scale + (0.06 * Math.cos(when * 2.0 + i * 1.3 + seed) - lean * u) * swing - move.z * lag(age);
    if (j > 1) {
      const v = (j - 1) / steps, width = wide * (0.45 + 2.6 * v * v + 0.8 * v) * scale;
      C.lerpColors(SMOKE, HAZE, v);
      if (v < 0.55) air.line(DOT, ax, ay, az, x, y, z, width, C, dense * 0.40 * (1 - v * 1.3), i);
      if (v > 0.25) air.sprite(MIST, bx, by, bz, width * 2.6, width * 3.4, C, dense * Math.min(1, (v - 0.2) * 4) * Math.min(1, (1 - v) * 2.4), i * 0.23 + v * 0.31 + seed, 0, 0.7 * v);
    }
    ax = bx; ay = by; az = bz; bx = x; by = y; bz = z;
  }
}

export default {
  a: {
    name: 'charred',
    grow: 0.8, fade: 0.6,
    skin: { head: singedCharHead, color: singedCharColor, shine: singedCharShine, uniforms: (body, layer) => uniforms(body, layer, PATCHES) },
    air(body, k, t, air, layer) {
      const { data: { burns }, seed } = layer, { scale, move } = body;
      // It rises from the burns behind, so that no smoke hangs before the face.
      wisp(body, k, t, air, burns[3], 0, seed, 0.95, 0.080, 0.12);
      wisp(body, k, t, air, burns[1], 1, seed, 0.75, 0.080, 0.12);
      // Flakes of ash come loose, hover and sink.
      for (let i = 0; i < 3; i++) {
        const rate = 0.30 + 0.05 * i, c = t * rate + i * 0.37 + seed * 0.17, turn = Math.floor(c), u = c - turn, age = u / rate, b = burns[Math.floor(hash(i, turn, seed) * 4)];
        const out = (0.05 + 0.20 * u) * scale, size = (0.030 + 0.016 * hash(i, turn, 5)) * scale, sway = 0.07 * scale * Math.sin(age * 2.6 + i * 2);
        air.sprite(CHIP, b.x + b.nx * out + sway - move.x * lag(age), Math.max(0.03, b.y + (0.10 + 0.40 * u - 0.95 * u * u) * scale), b.z + b.nz * out - move.z * lag(age),
          size, size * (0.45 + 0.35 * Math.abs(Math.sin(age * 3.5 + i))), ASH, k * Math.min(1, 8 * u, 5 * (1 - u)), hash(i, turn, 7), age * 1.7 + i);
      }
    },
  },
  b: {
    name: 'smoking',
    grow: 0.8, fade: 0.6,
    skin: {
      head: singedSootHead, color: singedSootColor, shine: singedSootShine,
      uniforms(body, layer) {
        layer.data.hot = new THREE.Vector4();
        return { ...uniforms(body, layer, HEARTHS), singed_hot: { value: layer.data.hot } };
      },
    },
    /** The hot places take turns: one flares up, lets go of an ember, and sinks back. */
    update(body, k, t, dt, layer) {
      const { hot } = layer.data, c = t / 2.3 + layer.seed * 0.17, turn = Math.floor(c), s = (c - turn) * 2.3, flare = Math.min(1, s * 5) * Math.exp(-1.6 * Math.max(0, s - 0.2));
      const rest = 0.44 + 0.08 * Math.sin(t * 1.7);
      hot.set(rest + (turn % 3 === 0 ? flare : 0), rest * 0.8 + (turn % 3 === 1 ? flare : 0), rest * 0.9 + (turn % 3 === 2 ? flare : 0), 0.25);
    },
    air(body, k, t, air, layer) {
      const { data: { burns }, seed } = layer, { scale, move } = body;
      wisp(body, k, t, air, burns[0], 0, seed, 1.05, 0.090, 0.22);
      wisp(body, k, t, air, burns[2], 1, seed, 0.95, 0.105, 0.26);
      const c = t / 2.3 + seed * 0.17, turn = Math.floor(c), age = (c - turn) * 2.3 - 0.12, u = age / 1.5, b = burns[((turn % 3) + 3) % 3];
      if (u > 0 && u < 1) {
        const size = (0.050 - 0.026 * u) * scale, sway = 0.06 * scale * Math.sin(age * 5 + turn);
        air.sprite(EMBER, b.x + b.nx * (0.03 + 0.14 * u) * scale + sway - move.x * lag(age), b.y + (0.02 + 0.80 * u) * scale, b.z + b.nz * (0.03 + 0.14 * u) * scale - 0.2 * u * scale - move.z * lag(age),
          size, size * 1.4, C.lerpColors(SPARK, COOL, u), k * (1 - u * u), 0, 0, u, 1);
      }
    },
  },
};
