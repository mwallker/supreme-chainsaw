// How a creature with the status "blinded" looks, in two variants. See statuses.js for the table.
//   a  black soot over the eyes and a dark haze before them, that the body carries along; it gropes from side to side
//   b  a splash of sand and dirt in the face and down the chest, that trickles; the body tries to shake it off
import * as THREE from 'three';
import { hash } from '../../../rng.js';
import { MIST, CHIP, STREAK } from './sprites.js';
import { blindedSootHead, blindedSootColor, blindedSootShine, blindedSandHead, blindedSandColor, blindedSandShine } from '../../shaders/status-blinded.glsl.js';

const rgb = (r, g, b) => new THREE.Color().setRGB(r, g, b);
const SMOKE = rgb(0.070, 0.064, 0.068), FLAKE = rgb(0.10, 0.09, 0.09), DUST = rgb(0.84, 0.68, 0.44), SAND = rgb(0.78, 0.61, 0.36), CLOD = rgb(0.52, 0.36, 0.20);
const SWAY = { pitch: 0, yaw: 0 }, AT = new THREE.Vector3(), CORNER = new THREE.Vector3(), SHAKE = { at: 0, on: 0, turn: 0 };
const { sin, cos, max, min, floor, abs, sqrt, exp, PI } = Math;
const smooth = (u) => u * u * (3 - 2 * u);

/** The size of the face, and how wide the head is at the height of the eyes: a hood or a slime is wider than the head it says it has. */
function measure(body, layer) {
  const { head, eyes, scale, parts } = body, r = head.r, y = (eyes[0][1] + eyes[1][1]) / 2;
  let wide = r;
  for (const { mesh, frame } of parts) {
    const { position } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const p = CORNER.fromBufferAttribute(position, i).applyMatrix4(frame), x = abs(p.x - head.x);
      if (abs(p.y - y) < 0.5 * r && abs(p.z - head.z) < 1.2 * r && x < 2.2 * r) wide = max(wide, x);
    }
  }
  const size = min(r, 0.3 * scale);
  Object.assign(layer.data, { wide, y, size, deep: max(r, eyes[0][2] - head.z) });
  return { blinded_reach: { value: size } };
}

/** Where a point of the body is once the body has turned as SWAY says. */
function carry(p) {
  const c = cos(SWAY.yaw), s = sin(SWAY.yaw), cp = cos(SWAY.pitch), sp = sin(SWAY.pitch), x = p.x * c + p.z * s, z = p.z * c - p.x * s;
  return p.set(x, p.y * cp - z * sp, p.y * sp + z * cp);
}
/** A place round the head at the height of the eyes: angle 0 is before the face. `far` is 1 at the surface. */
function around({ head }, { wide, deep, y }, a, far, up) {
  return carry(AT.set(head.x + wide * far * sin(a), y + up, head.z + deep * far * cos(a)));
}
/** What hangs in the air stays behind a walking body, but never loses it. */
const lag = (age, pace) => 0.30 * (1 - exp(-1.6 * age)) / (1 + 0.30 * pace);

// ------------------------------------------------------------ A
/** It turns to one side, listens, and turns to the other. */
function grope(k, t, seed) {
  const u = t * 0.55 + seed * 0.37, turn = floor(u), side = turn % 2 ? 1 : -1, go = smooth(min(1, (u - turn) / 0.55));
  const from = -side * (0.35 + 0.65 * hash(turn - 1, 11, seed)), to = side * (0.35 + 0.65 * hash(turn, 11, seed));
  SWAY.yaw = k * (0.27 * (from + (to - from) * go) + 0.025 * sin(t * 2.3 + seed));
  SWAY.pitch = 0;
}
/** Where each puff hangs before the face, unequal in place and size, so that they make a torn band and no ring. */
const PUFFS = [
  { a: 0.10, far: 1.35, up: 0.05, size: 2.8, rate: 0.30 }, { a: -0.80, far: 1.30, up: 0.15, size: 2.8, rate: 0.38 }, { a: 1.05, far: 1.35, up: -0.25, size: 3.1, rate: 0.34 },
  { a: -1.35, far: 1.50, up: -0.35, size: 2.7, rate: 0.36 }, { a: 1.50, far: 1.50, up: -0.20, size: 2.5, rate: 0.40 }, { a: -0.35, far: 1.55, up: -0.45, size: 2.6, rate: 0.44 },
  { a: 0.55, far: 1.45, up: 0.30, size: 2.2, rate: 0.42 },
];

// ------------------------------------------------------------ B
/** Every three seconds or so it shakes its head, and dust flies. */
function shake(body, k, t, seed) {
  const u = t * 0.34 + seed * 0.29, turn = floor(u);
  SHAKE.turn = turn;
  SHAKE.at = max(0, min(1, (u - turn - 0.4 * hash(turn, 3, seed)) / 0.30));
  SHAKE.on = sin(PI * SHAKE.at);
  SWAY.yaw = k * (0.20 * SHAKE.on * sin(SHAKE.at * 21) + 0.05 * sin(t * 0.8 + seed));
  SWAY.pitch = k * min(0.09, 0.03 * body.scale / max(0.05, body.reachAt(0, PI / 2))) * (1 + 0.3 * sin(t * 1.1 + seed));
}

const pose = (inner) => { inner.rotation.x = SWAY.pitch; inner.rotation.y = SWAY.yaw; };

export default {
  a: {
    name: 'soot in the eyes',
    grow: 0.5, fade: 0.5,
    skin: { head: blindedSootHead, color: blindedSootColor, shine: blindedSootShine, uniforms: measure },
    pose(body, k, t, inner, layer) { grope(k, t, layer.seed); pose(inner); },
    air(body, k, t, air, { seed, data }) {
      grope(k, t, seed);
      const { head: { r }, move, pace, scale } = body;
      for (let i = 0; i < PUFFS.length; i++) {
        const { a, far, up, size, rate } = PUFFS[i], u = (t * rate + i * 0.37 + seed * 0.17) % 1, late = lag(u / rate, pace), big = data.size * size * (0.75 + 0.45 * u);
        const { x, y, z } = around(body, data, a + 0.35 * (u - 0.5) * (i % 2 ? 1 : -1), far + 0.15 * u, r * (up + 0.45 * u));
        air.sprite(MIST, x - move.x * late, y, z - move.z * late, big * 1.35, big * 0.80, SMOKE, k * min(1, 5 * u, 2.6 * (1 - u)), i * 0.29 + seed * 0.31, 0.2 * sin(t * 0.7 + i * 2), 0.30 * u - 0.12);
      }
      // Flakes of soot come off and sink.
      for (let i = 0; i < 3; i++) {
        const rate = 0.30 + 0.05 * i, u = (t * rate + i * 0.41 + seed * 0.23) % 1, late = lag(u / rate, pace), size = (0.020 + 0.012 * hash(i, 5, seed)) * scale;
        const { x, y, z } = around(body, data, (i - 1) * 1.1 + 0.4 * sin(t * 1.3 + i * 2), 1.15 + 0.5 * u, -r * (0.2 + 2.2 * u));
        air.sprite(CHIP, x - move.x * late, y, z - move.z * late, size, size * 0.7, FLAKE, 0.9 * k * min(1, 6 * u, 4 * (1 - u)), i * 0.31, t * 2 + i);
      }
    },
  },
  b: {
    name: 'dust in the face',
    grow: 0.35, fade: 0.6,
    skin: { head: blindedSandHead, color: blindedSandColor, shine: blindedSandShine, uniforms: measure },
    pose(body, k, t, inner, layer) { shake(body, k, t, layer.seed); pose(inner); },
    air(body, k, t, air, { seed, data }) {
      shake(body, k, t, seed);
      const { head: { r }, move, pace, scale } = body;
      const seen = k * (0.4 + 0.6 * body.day); // pale dust would stand out at night
      // A little cloud hangs before the face and sinks,
      for (let i = 0; i < 5; i++) {
        const rate = 0.36 + 0.05 * (i % 3), u = (t * rate + i * 0.37 + seed * 0.17) % 1, late = lag(u / rate, pace), big = r * (1.5 + 1.5 * sqrt(u)) * (1 + 0.25 * (i % 2));
        const { x, y, z } = around(body, data, (hash(i, 7, seed) - 0.42) * 2.4, 1.15 + 0.75 * u, r * (0.25 - 1.1 * u * u));
        air.sprite(MIST, x - move.x * late, y, z - move.z * late, big * 1.2, big, DUST, seen * min(1, 6 * u, 1.8 * (1 - u)), i * 0.23 + seed * 0.31, 0.4 * sin(i * 2 + t * 0.5), 0.45 * u - 0.1);
      }
      // and more of it flies off when the head is shaken.
      if (SHAKE.at > 0 && SHAKE.at < 1) for (let i = 0; i < 4; i++) {
        const u = SHAKE.at, a = (i % 2 ? 1 : -1) * (0.9 + 0.7 * hash(i, SHAKE.turn, seed)), big = r * (1.0 + 1.9 * u);
        const { x, y, z } = around(body, data, a, 1.1 + 1.5 * sqrt(u), r * (0.5 * hash(i, 9, SHAKE.turn) + 0.2 * u));
        if (i < 2) air.sprite(MIST, x, y, z, big * 1.2, big, DUST, 0.8 * seen * SHAKE.on, i * 0.41 + SHAKE.turn * 0.13, 0, 0.6 * u);
        const size = (0.030 + 0.014 * hash(i, 4, seed)) * scale;
        air.sprite(CHIP, x, y - 0.35 * scale * u * u, z, size, size, i % 2 ? CLOD : SAND, k * min(1, 5 * (1 - u)), i * 0.27, u * 6);
      }
      // Sand trickles from the chin, in threads that give out and start again.
      for (let i = 0; i < 3; i++) {
        const rate = 0.40 + 0.09 * i, u = (t * rate + i * 0.37 + seed * 0.13) % 1, a = 1.5 * hash(i, 13, seed) - 1.25 + 0.75 * i, long = min(1, 2.6 * u), off = max(0, 2.6 * u - 1.6), late = lag(0.35, pace);
        const from = around(body, data, a, 1.15 + 0.35 * off * off, -r * (0.45 + 2.3 * off * off)), x = from.x, y = from.y, z = from.z, to = around(body, data, a, 1.15 + 0.40 * long * long, -r * (0.45 + 2.6 * long * long));
        air.line(STREAK, to.x - move.x * late, to.y, to.z - move.z * late, x - move.x * late * off, y, z - move.z * late * off, 0.030 * scale, SAND, 0.6 * seen * min(1, 4 * (1 - u)), i * 0.3);
        const v = (t * (0.9 + 0.13 * i) + i * 0.41 + seed * 0.19) % 1, crumb = around(body, data, a + 0.15, 1.18 + 0.45 * v, -r * (0.5 + 3.4 * v * v)), size = (0.024 + 0.014 * hash(i, 15, seed)) * scale;
        air.sprite(CHIP, crumb.x - move.x * late * v, crumb.y, crumb.z - move.z * late * v, size, size * 0.85, i % 2 ? CLOD : SAND, k * min(1, 5 * (1 - v)), i * 0.37 + 0.1, t * 3);
      }
    },
  },
};
