// The drums of a column: each a single stone round the whole shaft, so the painting runs round it and has only level joints.
// Two drums lie one over the other; a shaft shows them by turns and turns each a little, so that no two look alike.
import { clamp, mix, noise } from '../../buildings/brush.js';
import { rockPiece } from '../../buildings/painter.js';
import { LIMESTONE, TONES, WARMTH, UNIT, joints } from './limestone.js';

/** Once round a column of the arcade, and two drums high: half a unit of the world each. */
export const DRUMS = [640, 2 * UNIT * .5], DRUM = UNIT * .5;

export function paintDrums(p, rand) {
  joints(p);
  const z = p.z ||= new Float32Array(p.pw * p.ph);
  for (let n = 0; n < 2; n++) {
    const y0 = n * DRUM, gap = 5, tone = TONES[Math.floor(rand() * TONES.length)], seed = Math.floor(rand() * 900), lip = 4 + 5 * rand();
    // Round a column the light falls from one side, which the mesh gives it, so the face is one stone without a lit corner.
    const look = rockPiece(rand, p.w, DRUM, { base: mix(LIMESTONE.base, tone, .3), edge: .3, quiet: .6, tones: LIMESTONE, warmth: WARMTH });
    for (let j = Math.floor(y0 * p.k); j < Math.min(p.ph, (y0 + DRUM) * p.k); j++) for (let q = 0; q < p.pw; q++) {
      const x = (q + .5) / p.k, y = (j + .5) / p.k - y0, wave = (noise(x / p.w * 8, n * 3, seed, 8) - .5) * 5;
      const top = y - gap / 2 - wave, foot = DRUM - gap / 2 - y + wave, near = Math.min(top, foot);
      if (near < 0) continue;
      const cover = clamp(near * p.k * .8 + .5), c = look(x - p.w / 2, y - DRUM / 2, near, x, y + y0);
      const worn = 1 - clamp((near - lip) / 2), edge = top < foot ? 1.22 : .84, i = j * p.pw + q;
      for (let m = 0; m < 3; m++) p.d[i * 3 + m] += (Math.min(250, c[m] * (1 + (edge - 1) * worn) * 1.08) - p.d[i * 3 + m]) * cover;
      z[i] += (11 * (1 - (1 - clamp(near / 11)) ** 2) - z[i]) * cover;
    }
  }
  return p;
}
