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

/** Hex distance between two tiles, and all tiles within distance r (r=0 → 1 tile, r=1 → 7). */
export { hexDist as dist, hexRange as circleTiles } from './sim/hex.js';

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
