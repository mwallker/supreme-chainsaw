// @ts-check
// Seeded randomness + value noise for deterministic world generation.
/** @param {number} a the seed @returns {() => number} 0 <= n < 1 */
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** @param {number} x @param {number} y @param {number} s */
export function hash(x, y, s) {
  let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** @param {number} t */
const sm = (t) => t * t * (3 - 2 * t);
/** @param {number} x @param {number} y @param {number} s */
export function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  const u = sm(xf), v = sm(yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// Each octave is turned by an odd angle and shifted, so the square lattices of the layers never line up:
// stacked on the same axes they leave flat-sided, polygon-like blobs in the terrain.
const ROT_C = Math.cos(0.9), ROT_S = Math.sin(0.9);
/** @param {number} x @param {number} y @param {number} s */
export function fbm(x, y, s, oct = 4) {
  let sum = 0, amp = 1, n = 0;
  let px = x * ROT_C - y * ROT_S, py = x * ROT_S + y * ROT_C;
  for (let i = 0; i < oct; i++) {
    sum += vnoise(px, py, s + i * 31) * amp; n += amp; amp *= 0.5;
    [px, py] = [(px * ROT_C - py * ROT_S) * 2 + 17.31, (px * ROT_S + py * ROT_C) * 2 + 9.17];
  }
  return sum / n;
}
