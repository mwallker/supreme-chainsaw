export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const ri = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
export const roll = (r) => ri(r[0], r[1]);
export const chance = (p) => Math.random() < p;
/** From the own coordinates of a thing at x, z that is turned by `yaw` to those of the world, and back. */
export function placeAt(x, z, yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { out: (u, v) => [x + u * c + v * s, z - u * s + v * c], back: (wx, wz) => [(wx - x) * c - (wz - z) * s, (wx - x) * s + (wz - z) * c] };
}
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const shuffle = (a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

import { hx, hz, hexRange, CELL } from './gameplay/hex.js';
/**
 * Distances are real (Euclidean) distances between the world positions of cell centres, in metres.
 * The hex grid only decides where things are; it no longer decides how far apart they are.
 */
export const dist = (ax, ay, bx, by) => Math.hypot(hx(ax, ay) - hx(bx, by), hz(ax, ay) - hz(bx, by));
// cells within r metres of a cell, as offsets (they differ by row parity), memoised per radius
const discCache = new Map();
function discOffsets(parity, r) {
  const key = parity + ':' + Math.round(r * 1000);
  let d = discCache.get(key);
  if (d) return d;
  // a hex step is at most 2/√3 times its Euclidean length, so this many steps always cover the disc
  const n = Math.ceil((r / CELL) * (2 / Math.sqrt(3)) + 1e-9), y0 = 10 + parity; // any row of that parity
  const cx = hx(10, y0), cz = hz(10, y0);
  d = hexRange(10, y0, n)
    .map(([x, y]) => [x - 10, y - y0, Math.hypot(hx(x, y) - cx, hz(x, y) - cz)])
    .filter((c) => c[2] <= r + 1e-6)
    .sort((a, b) => a[2] - b[2])
    .map((c) => [c[0], c[1]]);
  discCache.set(key, d);
  return d;
}
/** The cells whose centre lies within r metres of cell (x, y): a true circle, centre first. */
export const discTiles = (x, y, r) => {
  const off = discOffsets(y & 1, r), out = new Array(off.length);
  for (let i = 0; i < off.length; i++) out[i] = [x + off[i][0], y + off[i][1]];
  return out;
};
export const withinRange = (x, y, r) => discTiles(x, y, r);
/** A random cell within r metres of (x, y), every cell of the circle equally likely. */
export const cellNear = (x, y, r) => { const d = discTiles(x, y, r); return d[Math.floor(Math.random() * d.length)]; };
/** Radius in metres of the circle an area effect covers. Radii in the data are measured to the edge of the area: r=0 is a small splash (~0.6 m), r=1 a 1.6 m circle. */
export const areaRadius = (r) => r + 0.6;
/** The cells an area effect of radius r covers (see areaRadius). */
export const circleTiles = (x, y, r) => discTiles(x, y, areaRadius(r));

export class Emitter {
  constructor() { this.h = {}; }
  on(e, f) { (this.h[e] || (this.h[e] = [])).push(f); return this; }
  off(e, f) { this.h[e] = (this.h[e] || []).filter((g) => g !== f); }
  emit(e, ...a) { for (const f of (this.h[e] || []).slice()) f(...a); }
}

export const randomCode = (n = 5) => {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < n; i++) s += A[Math.floor(Math.random() * A.length)];
  return s;
};

/** Goes on with a generator for so many milliseconds: long work spread over frames. Returns { value } once it is done, and null before. */
export function workOn(job, ms) {
  const until = performance.now() + ms;
  do { const step = job.next(); if (step.done) return step; } while (performance.now() < until);
  return null;
}
