// Copper gone green, for domes: one gore of sheets from the eaves to the top, between two standing seams, with the laps of the sheets
// across it. The verdigris is streaked where the rain runs down and darker in the laps; the seams catch the light. The dome lays one
// gore on each of its faces, so the seams fall on its corners.
import { clamp, mix, noise } from '../../buildings/brush.js';

/** One gore, from the foot (at the bottom of the piece) to the top. */
export const COPPER = [320, 800];
const LAPS = 6;
const LIGHT = [118, 162, 146], DARK = [64, 104, 98], BRONZE = [96, 92, 70];

export function paintCopper(p, rand) {
  const seed = Math.floor(rand() * 900), z = p.z ||= new Float32Array(p.pw * p.ph);
  for (let j = 0; j < p.ph; j++) for (let q = 0; q < p.pw; q++) {
    const x = (q + .5) / p.k, y = (j + .5) / p.k, i = j * p.pw + q, edge = Math.min(x, p.w - x);
    // Streaks that run down the gore, and a few patches where the green has not come through.
    const streak = noise(x / 18, y / 260, seed), patch = noise(x / 90, y / 120, seed + 7), lap = (y / p.h * LAPS) % 1;
    let c = mix(DARK, LIGHT, clamp(.25 + streak * .75));
    c = mix(c, BRONZE, clamp((patch - .62) * 3) * .45);
    // The laps: a shadow under each sheet's lower edge, which stands a little proud.
    const under = clamp(1 - lap / .05), proud = clamp((lap - .05) / .3);
    c = mix(c, DARK, under * .5);
    // The standing seams at both sides of the gore, lit on their crest.
    const seam = clamp(1 - edge / 7);
    c = mix(c, mix(LIGHT, [170, 196, 178], .5), seam * .7);
    for (let m = 0; m < 3; m++) p.d[i * 3 + m] = c[m];
    z[i] = 7 * seam * seam + 1.5 * proud * (1 - under);
  }
  return p;
}
