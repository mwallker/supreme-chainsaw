// @ts-check
/** `v` between `a` and `b`, which are 0 and 1 if left out. @param {number} v @param {number} [a] @param {number} [b] */
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
/** From the own coordinates of a thing at x, z that is turned by `yaw` to those of the world, and back. */
export function placeAt(/** @type {number} */ x, /** @type {number} */ z, yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return {
    out: (/** @type {number} */ u, /** @type {number} */ v) => /** @type {[number, number]} */ ([x + u * c + v * s, z - u * s + v * c]),
    back: (/** @type {number} */ wx, /** @type {number} */ wz) => /** @type {[number, number]} */ ([(wx - x) * c - (wz - z) * s, (wx - x) * s + (wz - z) * c]),
  };
}
/** One of a list, for looks and greetings; the rules draw from their own dice (sim/dice.js). */
/** @template T @param {readonly T[]} a @returns {T} */
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
/** @param {unknown} s */
export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

import { hx, hz, hexRange, CELL } from './gameplay/hex.js';
/**
 * Distances are real (Euclidean) distances between the world positions of cell centres, in metres.
 * The hex grid only decides where things are; it no longer decides how far apart they are.
 */
/** @param {number} ax @param {number} ay @param {number} bx @param {number} by */
export const dist = (ax, ay, bx, by) => Math.hypot(hx(ax, ay) - hx(bx, by), hz(ax, ay) - hz(bx, by));
// cells within r metres of a cell, as offsets (they differ by row parity), memoised per radius
/** @type {Map<string, [number, number][]>} */
const discCache = new Map();
/** @param {number} parity @param {number} r @returns {[number, number][]} */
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
    .map((c) => /** @type {[number, number]} */ ([c[0], c[1]]));
  discCache.set(key, d);
  return d;
}
/** The cells whose centre lies within r metres of cell (x, y): a true circle, centre first. @param {number} x @param {number} y @param {number} r @returns {[number, number][]} */
export const discTiles = (x, y, r) => {
  const off = discOffsets(y & 1, r), out = /** @type {[number, number][]} */ (new Array(off.length));
  for (let i = 0; i < off.length; i++) out[i] = [x + off[i][0], y + off[i][1]];
  return out;
};
/** @param {number} x @param {number} y @param {number} r */
export const withinRange = (x, y, r) => discTiles(x, y, r);
/** Radius in metres of the circle an area effect covers. Radii in the data are measured to the edge of the area: r=0 is a small splash (~0.6 m), r=1 a 1.6 m circle. @param {number} r */
export const areaRadius = (r) => r + 0.6;
/** The cells an area effect of radius r covers (see areaRadius). @param {number} x @param {number} y @param {number} r */
export const circleTiles = (x, y, r) => discTiles(x, y, areaRadius(r));

export class Emitter {
  constructor() {
    /** @type {Record<string, ((...a: any[]) => void)[]>} */
    this.h = {};
  }
  /** @param {string} e @param {(...a: any[]) => void} f */
  on(e, f) { (this.h[e] || (this.h[e] = [])).push(f); return this; }
  /** @param {string} e @param {(...a: any[]) => void} f */
  off(e, f) { this.h[e] = (this.h[e] || []).filter((g) => g !== f); }
  /** @param {string} e @param {...unknown} a */
  emit(e, ...a) { for (const f of (this.h[e] || []).slice()) f(...a); }
}

export const randomCode = (n = 5) => {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < n; i++) s += A[Math.floor(Math.random() * A.length)];
  return s;
};

/** Goes on with a generator for so many milliseconds: long work spread over frames. Returns { value } once it is done, and null before. @template T @param {Iterator<unknown, T>} job @param {number} ms */
export function workOn(job, ms) {
  const until = performance.now() + ms;
  do { const step = job.next(); if (step.done) return step; } while (performance.now() < until);
  return null;
}
