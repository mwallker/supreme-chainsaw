// Copper gone green, for domes, at its real size: eight pans of sheet side by side between standing seams, and four courses of sheets
// up them, whose cross seams lie half a sheet apart from pan to pan. Each sheet has a tone of its own, as each stone of the ashlar
// does; the standing seams are lit on one side and shaded on the other, and a few drips of rain run down from the cross seams.
// dome.js lays as many pans on a face of a dome as fit it, and one course on each row, each from another part of the piece, so that
// nothing is stretched and no pan repeats up the dome.
import { clamp, mix, noise } from '../../buildings/brush.js';
import { UNIT } from './limestone.js';
import { real } from '../../../data/scale.js';

/** How wide one pan is, and how long one sheet, in units of the world. */
export const PAN = real(.55), SHEET = real(.9);
export const PANS = 8, COURSES = 4;
export const COPPER = [Math.round(PAN * UNIT * PANS), Math.round(SHEET * UNIT * COURSES)];

/**
 * The soft turquoise of old copper, as on the domes of the white city: the sheets differ only a little, so the dome reads as one
 * surface first and its sheets second.
 */
const TONES = [[112, 164, 152], [108, 160, 150], [116, 166, 152], [110, 158, 148]];
const SHADE = [70, 112, 110], LIGHT = [176, 206, 190], BRONZE = [128, 132, 104];

export function paintCopper(p, rand) {
  const z = p.z ||= new Float32Array(p.pw * p.ph), pan = p.w / PANS, sheet = p.h / COURSES, seed = Math.floor(rand() * 900);
  // Each pan has a sheet in every course, and one more where its seams are staggered.
  const tone = Array.from({ length: PANS * (COURSES + 1) }, () => ({ c: TONES[Math.floor(rand() * TONES.length)], b: rand() < .06 ? .1 + .1 * rand() : 0, l: .985 + .03 * rand() }));
  for (let j = 0; j < p.ph; j++) for (let q = 0; q < p.pw; q++) {
    const x = (q + .5) / p.k, y = (j + .5) / p.k, i = j * p.pw + q, n = Math.min(PANS - 1, Math.floor(x / pan)), across = x - n * pan;
    const shifted = y + (n % 2) * sheet / 2, lap = shifted % sheet, t = tone[n * (COURSES + 1) + Math.floor(shifted / sheet)];
    let c = mix(t.c, BRONZE, t.b).map((v) => v * t.l);
    // A fine grain, and drips of rain that run down from the cross seam above.
    c = mix(c, SHADE, (noise(x / 5, y / 5, seed) - .5) * .18 + .5 * .18 - .09);
    const drip = clamp((noise(x / 3.5, 0, seed + n) - .72) * 5) * clamp(1 - lap / (sheet * .8));
    c = mix(c, SHADE, drip * .22);
    // The cross seam: a thin shadow under the lip of the sheet above, and the lip catching light.
    const below = clamp(1 - Math.abs(lap - 2) / 2.5), lip = clamp(1 - Math.abs(lap - 6) / 3);
    c = mix(mix(c, SHADE, below * .7), LIGHT, lip * .3);
    // The standing seams at both sides of the pan: a ridge lit on its left, in shade on its right.
    const left = clamp(1 - across / 6), right = clamp(1 - (pan - across) / 6);
    c = mix(mix(c, LIGHT, left * .55), SHADE, right * .5);
    for (let m = 0; m < 3; m++) p.d[i * 3 + m] = c[m];
    z[i] = 8 * Math.max(left, right) ** 1.5 + 1.2 * lip;
  }
  return p;
}
