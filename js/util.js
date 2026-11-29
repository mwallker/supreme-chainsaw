export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const ri = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
export const roll = (r) => ri(r[0], r[1]);
export const chance = (p) => Math.random() < p;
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

import { hexDist, hexRange, CELL } from './sim/hex.js';
/** Distance between two cells in world units (metres). Neighbouring cells are 0.5 apart. */
export const dist = (ax, ay, bx, by) => hexDist(ax, ay, bx, by) * CELL;
/** Cells whose centre lies within r world units of cell (x, y). */
export const withinRange = (x, y, r) => hexRange(x, y, Math.floor(r / CELL + 1e-9));
/**
 * The cells an area effect of radius r covers. Radii are in metres, measured to the edge of the
 * area: r=0 is a small splash (~0.75 m), r=1 a 1.75 m circle, r=2 2.75 m.
 */
export const circleTiles = (x, y, r) => hexRange(x, y, Math.round(2 * r + 1));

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
