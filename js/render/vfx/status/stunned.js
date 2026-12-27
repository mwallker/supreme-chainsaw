// How a creature with the status "stunned" looks, in two variants. See statuses.js for the table.
//   a  sparks run round the head, whose light falls on it, and the body sways
//   b  the body hangs forwards without colour, and twitches at times
import * as THREE from 'three';
import { hash } from '../../../rng.js';
import { MIST, GLINT, DOT, EMBER } from './sprites.js';
import { stunnedStarsHead, stunnedStarsColor, stunnedStarsShine, stunnedLimpHead, stunnedLimpVertex, stunnedLimpColor, stunnedLimpShine } from '../../shaders/status-stunned.glsl.js';

const rgb = (r, g, b) => new THREE.Color().setRGB(r, g, b);
const CORE = rgb(1, 0.94, 0.72), GOLD = rgb(1, 0.74, 0.30), AMBER = rgb(0.93, 0.50, 0.16), HAZE = rgb(0.80, 0.78, 0.74), DUST = rgb(0.78, 0.71, 0.60);
const SWAY = { pitch: 0, yaw: 0, x: 0, z: 0 }, AT = new THREE.Vector3(), BACK = new THREE.Vector3();
const RUN = 0.83; // how far a stroke reaches from its middle, in steps from one to the next: they join without a seam
const { sin, cos, max, min, floor, PI } = Math;

/** How far this body can lean before its front sinks into the ground: a wolf far less than a man. */
const leanOf = (body, layer, most) => layer.data.lean ??= min(most, 0.07 * body.scale / max(0.05, body.reachAt(0, PI / 2)));

/** Where a point of the body is once the body has leaned as SWAY says. */
function carry(p) {
  const c = cos(SWAY.yaw), s = sin(SWAY.yaw), cp = cos(SWAY.pitch), sp = sin(SWAY.pitch), x = p.x * c + p.z * s, z = p.z * c - p.x * s;
  return p.set(x + SWAY.x, p.y * cp - z * sp, p.y * sp + z * cp + SWAY.z);
}
function lean(inner) {
  inner.rotation.x = SWAY.pitch; inner.rotation.y = SWAY.yaw;
  inner.position.x = SWAY.x; inner.position.z = SWAY.z;
}

// ------------------------------------------------------------ A
/** Each spark has a size, a speed and a way of its own, so that they catch up with each other and never stand in a ring. */
const SPARKS = [
  { size: 1.2, speed: 3.1, wide: 1.75, high: 0.80, tilt: 0.40, start: 0, tail: 4, trail: 0.40 },
  { size: 0.72, speed: 4.1, wide: 1.45, high: 1.10, tilt: -0.32, start: 2.3, tail: 3, trail: 0.27 },
  { size: 0.55, speed: 2.5, wide: 2.05, high: 0.70, tilt: 0.28, start: 4.4, tail: 2, trail: 0.34 },
];
function sparkAt(spark, body, k, t, seed, to) {
  const { head } = body, a = t * spark.speed + spark.start + seed, r = head.r * spark.wide * (0.45 + 0.55 * k) * (1 + 0.13 * sin(a * 0.43 + spark.start));
  return to.set(head.x + r * cos(a), head.y + head.r * (spark.high + 0.12 * sin(t * 2.3 + spark.start)) + r * spark.tilt * sin(a - t * 0.7), head.z + r * sin(a));
}
/** About to fall: it leans slowly round, and catches itself with a start. */
function reel(body, k, t, layer) {
  const s = layer.seed, u = t * 0.21 + s * 0.37, start = max(0, sin(2 * PI * u)) ** 6, most = leanOf(body, layer, 0.21) * k;
  SWAY.pitch = most * (0.62 * sin(t * 1.7 + s) + 0.25 * sin(t * 2.9 + s * 2) + 0.75 * start);
  SWAY.yaw = k * (0.22 * sin(t * 1.15 + s * 3) + 0.10 * cos(t * 1.7 + s));
  SWAY.x = 0.035 * body.scale * k * cos(t * 1.7 + s);
  SWAY.z = -0.30 * SWAY.pitch * body.high;
}

// ------------------------------------------------------------ B
const JERK = { on: 0, at: 0, turn: 0, side: 0 };
/** A twitch comes about every two and a half seconds, never on the beat. */
function twitch(t, seed) {
  const u = t * 0.42 + seed * 0.31, turn = floor(u), at = (u - turn - 0.62 * hash(turn, 3, seed)) / 0.24;
  JERK.turn = turn;
  JERK.at = max(0, min(1, at));
  JERK.on = sin(PI * JERK.at);
  JERK.side = hash(turn, 5, seed) < 0.5 ? -1 : 1;
}
function slump(body, k, t, layer) {
  twitch(t, layer.seed);
  const most = leanOf(body, layer, 0.36), ease = k * k * (3 - 2 * k), shake = JERK.on * sin(JERK.at * 19);
  SWAY.pitch = ease * most * (0.88 + 0.09 * sin(t * 1.3 + layer.seed) - 0.30 * JERK.on + 0.10 * shake);
  SWAY.yaw = ease * (0.10 * sin(t * 0.6 + layer.seed) + 0.13 * JERK.side * shake);
  SWAY.x = 0.018 * body.scale * ease * JERK.side * shake;
  SWAY.z = -0.40 * SWAY.pitch * body.high;
}

/** A place on one of the curls of air over the head, from its middle (0) to its end (1). */
function eddyAt(to, i, q, t, seed, r) {
  const a = t * 1.5 + i * PI + seed + q * 3.0, far = r * (0.22 + (i ? 0.95 : 1.45) * max(0, q));
  return to.set(far * cos(a), r * ((i ? 2.1 : 1.8) - 0.8 * q + 0.16 * sin(a + t * 0.6)), far * sin(a));
}

export default {
  a: {
    name: 'seeing stars',
    grow: 0.35, fade: 0.45,
    skin: {
      head: stunnedStarsHead, color: stunnedStarsColor, shine: stunnedStarsShine,
      uniforms(body, layer) {
        layer.data ||= {};
        layer.data.sparks ||= { value: SPARKS.map(() => new THREE.Vector3(0, -9, 0)) };
        return { stunned_sparks: layer.data.sparks, stunned_reach: { value: body.head.r * 1.15 } };
      },
    },
    pose(body, k, t, inner, layer) { reel(body, k, t, layer); lean(inner); },
    air(body, k, t, air, layer) {
      reel(body, k, t, layer);
      const { seed } = layer, unit = 0.8 * body.scale + 3.2 * min(body.head.r, 0.3 * body.scale);
      for (let i = 0; i < SPARKS.length; i++) {
        const spark = SPARKS[i], size = spark.size * unit, blink = 0.84 + 0.16 * sin(t * (9 + 2 * i) + i * 2);
        sparkAt(spark, body, k, t, seed, layer.data.sparks.value[i]);
        // The tail bends with the way, so it is made of a few soft strokes that run into each other.
        const step = spark.trail / spark.tail;
        for (let j = spark.tail - 1; j >= 0; j--) {
          const near = 1 - j / spark.tail;
          carry(sparkAt(spark, body, k, t - (j + 0.5 + RUN) * step, seed, BACK));
          carry(sparkAt(spark, body, k, t - max(0, j + 0.5 - RUN) * step, seed, AT));
          air.line(DOT, BACK.x, BACK.y, BACK.z, AT.x, AT.y, AT.z, 0.085 * size * (0.15 + 0.85 * near), near > 0.7 ? GOLD : AMBER, k * (0.12 + 0.70 * near * near), 0, 0, 0.45);
        }
        carry(sparkAt(spark, body, k, t, seed, AT));
        air.sprite(EMBER, AT.x, AT.y, AT.z, 0.26 * size, 0.26 * size, AMBER, 0.5 * k * blink, i * 0.4, 0, 0, 1);
        air.sprite(DOT, AT.x, AT.y, AT.z, 0.115 * size, 0.115 * size, GOLD, k, i * 0.4, 0, 0, 0.7);
        air.sprite(DOT, AT.x, AT.y, AT.z, 0.060 * size, 0.060 * size, CORE, k, i * 0.4, 0, 0, 1);
        air.sprite(GLINT, AT.x, AT.y, AT.z, 0.23 * size * blink, 0.23 * size * blink, CORE, 0.95 * k, i * 0.4, 0.35 * sin(t * 1.9 + i * 2), 0, 1);
      }
    },
  },
  b: {
    name: 'slumped',
    grow: 0.55, fade: 0.5,
    skin: {
      head: stunnedLimpHead, vertex: stunnedLimpVertex, color: stunnedLimpColor, shine: stunnedLimpShine,
      uniforms(body, layer) {
        layer.data ||= {};
        layer.data.jerk ||= { value: new THREE.Vector2() };
        return { stunned_jerk: layer.data.jerk };
      },
    },
    pose(body, k, t, inner, layer) { slump(body, k, t, layer); lean(inner); },
    air(body, k, t, air, layer) {
      slump(body, k, t, layer);
      layer.data.jerk.value.set(JERK.at, JERK.on);
      const { head, scale } = body, { seed } = layer, r = head.r;
      carry(AT.set(head.x, head.y, head.z));
      const { x, y, z } = AT;
      // The air over the head swims: two faint curls wind slowly out from the middle, in a little haze.
      for (let i = 0; i < 2; i++) for (let j = 0; j < 5; j++) {
        eddyAt(BACK, i, (j + 0.5 - RUN) / 5, t, seed, r); eddyAt(AT, i, (j + 0.5 + RUN) / 5, t, seed, r);
        air.line(DOT, x + BACK.x, y + BACK.y, z + BACK.z, x + AT.x, y + AT.y, z + AT.z, r * (0.14 + 0.32 * sin(PI * (j + 0.7) / 6)), HAZE, k * (i ? 0.26 : 0.38) * sin(PI * (j + 1) / 6.4) * (0.75 + 0.25 * sin(t * 1.7 + i * 3)));
      }
      for (let i = 0; i < 3; i++) {
        const u = (t * (0.17 + 0.03 * (i % 3)) + i * 0.37 + seed * 0.17) % 1, a = i * 2.4 + seed + t * 0.9, far = r * (0.6 + 0.5 * u), size = r * (2.0 + 0.8 * u);
        air.sprite(MIST, x + far * cos(a), y + r * (1.1 + 0.4 * u), z + far * sin(a), size * 1.5, size * 0.72, HAZE, 0.36 * k * sin(PI * u), i * 0.137 + seed * 0.31, 0.22 * sin(t * 0.8 + i * 2), u * 0.6);
      }
      // A few faint specks fall from it, more of them after a twitch.
      for (let i = 0; i < 7; i++) {
        const shaken = i > 2, u = shaken ? max(0, min(1, JERK.at * 1.05 - 0.05)) : (t * (0.33 + 0.05 * (i % 3)) + i * 0.39 + seed * 0.13) % 1;
        if (u <= 0 || u >= 1) continue;
        const a = i * 2.4 + seed + (shaken ? JERK.turn * 1.7 : 0), far = r * (0.9 + (shaken ? 1.5 : 0.5) * u), size = (0.013 + 0.008 * hash(i, 7, seed)) * scale;
        air.sprite(DOT, x + far * cos(a), y + r * 0.5 - (shaken ? 0.45 : 0.65) * scale * u * u, z + far * sin(a), size, size * 1.3, DUST, 0.65 * k * sin(PI * u), i * 0.21, 0, 0, shaken ? 0.4 : 0.1);
      }
    },
  },
};
