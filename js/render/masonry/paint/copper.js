// Copper gone green, for domes, at its real size: eight pans of sheet side by side between standing seams, and four courses of sheets
// up them, whose cross seams lie half a sheet apart from pan to pan. The patina is one calm surface: the sheets hardly differ, and what
// varies is soft streaks that run down the slope, as rain leaves them. Standing seams are thin ridges, lit on one side; the cross
// seams are only a faint line. dome.js lays as many pans on a face of a dome as fit it, and one course on each row, each from another
// part of the piece, so that nothing is stretched and no pan repeats up the dome.
import { clamp, mix, noise } from '../../buildings/brush.js';
import { UNIT } from './limestone.js';
import { real } from '../../../data/scale.js';

/** How wide one pan is, and how long one sheet, in units of the world. */
export const PAN = real(.55), SHEET = real(.9);
export const PANS = 8, COURSES = 4;
export const COPPER = [Math.round(PAN * UNIT * PANS), Math.round(SHEET * UNIT * COURSES)];

/** A matte verdigris, greener and greyer than turquoise; streaks darker and a little warmer, and the light on the ridges paler. */
const BODY = [96, 142, 126], STREAK = [66, 96, 88], PALE = [138, 172, 156], LIGHT = [164, 196, 180], SHADE = [58, 86, 82];

export function paintCopper(p, rand) {
  const z = p.z ||= new Float32Array(p.pw * p.ph), pan = p.w / PANS, sheet = p.h / COURSES, seed = Math.floor(rand() * 900);
  // Each sheet differs by a hair only, so that no patchwork shows.
  const tone = Array.from({ length: PANS * (COURSES + 1) }, () => .985 + .03 * rand());
  for (let j = 0; j < p.ph; j++) for (let q = 0; q < p.pw; q++) {
    const x = (q + .5) / p.k, y = (j + .5) / p.k, i = j * p.pw + q, n = Math.min(PANS - 1, Math.floor(x / pan)), across = x - n * pan;
    const shifted = y + (n % 2) * sheet / 2, lap = shifted % sheet, l = tone[n * (COURSES + 1) + Math.floor(shifted / sheet)];
    // Streaks drawn long down the slope, darker and paler, and a fine grain.
    const run = noise(x / 5, y / 140, seed), pale = noise(x / 7, y / 110, seed + 7), grain = noise(x / 2.5, y / 2.5, seed + 3);
    let c = BODY.map((v) => v * l);
    c = mix(c, STREAK, clamp((run - .5) * 2) * .22);
    c = mix(c, PALE, clamp((pale - .6) * 2.5) * .18);
    c = mix(c, SHADE, (grain - .5) * .1 + .05);
    // The cross seam: a faint shadow under the lip of the sheet above.
    const below = clamp(1 - Math.abs(lap - 1.5) / 2);
    c = mix(c, SHADE, below * .3);
    // The standing seams at both sides of the pan: a thin ridge, lit on its left and shaded on its right.
    const left = clamp(1 - across / 3.5), right = clamp(1 - (pan - across) / 3.5);
    c = mix(mix(c, LIGHT, left * .45), SHADE, right * .4);
    for (let m = 0; m < 3; m++) p.d[i * 3 + m] = c[m];
    z[i] = 5 * Math.max(left, right) ** 1.5 + .6 * below;
  }
  return p;
}
