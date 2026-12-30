// How a creature is drawn on its way. The simulation says ten times a second, unevenly, where it stands and which corners it has turned. The figure
// goes along the same line and does not leave it, or a wall would be in the way, but gets up speed and slows down.
import { spring } from './spring.js';

const HASTE = 0.15; // s: how long it takes to get up speed and to stop
const ROUND = 36; // 1/s: rounds the corners a little
const THROWN = 12; // m/s: a shove, a jump
const LEAP = 1.3; // times what can be walked between two reports (0.3 s at most): further than that nobody has walked
const FAR = 6; // m: it was put there

/**
 * The state of a figure that stands at (x, z). `x`, `z` is where it is drawn and `speed` how fast it goes; `cx`, `cz` a point that walks ahead
 * of it at an even pace through the reports in `q`; `trail` the corners between the two, and `ax`, `az` the figure's place on that line.
 */
export const standing = (x, z) => ({ x, z, speed: 0, thrown: false, ax: x, az: z, cx: x, cz: z, trail: [], q: [], lx: x, lz: z });

/** Takes in a report: the creature stands at (x, z) and has turned at `corners` since the last one. `pace` is in metres per second. */
export function report(p, x, z, corners, pace) {
  if (x === p.lx && z === p.lz) return;
  if (Math.hypot(x - p.lx, z - p.lz) > FAR || p.q.length > 40) Object.assign(p, standing(x, z));
  else {
    if (!corners && Math.hypot(x - p.lx, z - p.lz) > pace * 0.3 * LEAP) p.thrown = true;
    if (corners) p.q.push(...corners);
    p.q.push([x, z]);
  }
  p.lx = x; p.lz = z;
}

/** Goes `step` metres from (x, z) along `line`, taking off the points it passes. Returns where it is then. */
function along(x, z, line, step, passed) {
  while (step > 0 && line.length) {
    const [qx, qz] = line[0], d = Math.hypot(qx - x, qz - z);
    if (d > step) return [x + ((qx - x) / d) * step, z + ((qz - z) / d) * step];
    x = qx; z = qz; step -= d;
    passed?.push(line[0]);
    line.shift();
  }
  return [x, z];
}
function lengthOf(x, z, line) {
  let sum = 0;
  for (const [qx, qz] of line) { sum += Math.hypot(qx - x, qz - z); x = qx; z = qz; }
  return sum;
}

/** One frame of `dt` seconds. */
export function stride(p, pace, dt) {
  if (!p.q.length && !p.trail.length && p.x === p.cx && p.z === p.cz) { p.speed = 0; p.thrown = false; return; }
  const left = lengthOf(p.cx, p.cz, p.q);
  // a little faster when it falls behind
  [p.cx, p.cz] = along(p.cx, p.cz, p.q, (p.thrown ? THROWN : pace * (1 + 0.6 * Math.max(0, left - pace * 0.2))) * dt, p.trail);
  const line = [...p.trail, [p.cx, p.cz]], gap = lengthOf(p.ax, p.az, line);
  const [rest, speed] = spring(-gap, p.speed, 0, p.thrown ? HASTE / 2 : HASTE, dt);
  p.speed = speed;
  const passed = [];
  [p.ax, p.az] = along(p.ax, p.az, line, Math.max(0, gap + Math.min(0, rest)), passed);
  p.trail.splice(0, Math.min(passed.length, p.trail.length));
  const k = 1 - Math.exp(-dt * ROUND), x = p.x + (p.ax - p.x) * k, z = p.z + (p.az - p.z) * k;
  p.x = x; p.z = z;
  if (!p.q.length && Math.max(gap, Math.hypot(p.cx - x, p.cz - z)) < 0.002) { p.x = p.ax = p.cx; p.z = p.az = p.cz; p.trail.length = 0; }
}
