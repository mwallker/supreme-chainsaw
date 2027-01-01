// @ts-check
// The dice of the rules. Their position is one 32-bit number in `state.dice`, so the same seed and the same actions give the same
// result, and a save goes on where it stopped. The generator is mulberry32 (see rng.js), which C# can repeat exactly with `uint`.
// Looks (particles, weather drops) and codes never draw from here, and guests never learn the position.
import { discTiles } from '../util.js';

/** A position to start from when nobody names a seed. */
export const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

export class Dice {
  /** @param {{ dice: number }} state where the position is kept */
  constructor(state) { this.state = state; }
  /** 0 <= n < 1 */
  next() {
    const a = (this.state.dice + 0x6d2b79f5) >>> 0;
    this.state.dice = a;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /** A whole number from a to b, both included. @param {number} a @param {number} b */
  int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); }
  /** A whole number from a range [a, b], as the data writes them. @param {readonly number[]} r */
  roll(r) { return this.int(r[0], r[1]); }
  /** True with probability p. @param {number} p */
  chance(p) { return this.next() < p; }
  /** A random cell within r metres of (x, y), every cell of the circle equally likely. @param {number} x @param {number} y @param {number} r */
  cellNear(x, y, r) { const d = discTiles(x, y, r); return d[Math.floor(this.next() * d.length)]; }
}
