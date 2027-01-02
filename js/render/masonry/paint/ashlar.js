// The ashlar of the walls: square stones in level courses, which follow each other in the bond of a mason, each joint over the
// middle of a stone below. It is a texture of its own that repeats both ways, so that the courses run on round every corner and
// a wall of any length shows no seam. Painted in bands of courses, one band to a worker.
import { mulberry32 } from '../../../rng.js';
import { Canvas } from '../../buildings/painter.js';
import { COURSE } from '../../../blueprints/stonework.js';
import { UNIT, joints, dressedStone } from './limestone.js';
import { finish } from './finish.js';

/** The picture is `TILE` units of the world on each side, with `ROWS` courses, painted in `BANDS` bands. */
export const TILE = 4, ROWS = Math.round(TILE / COURSE), BANDS = 4;
const WIDE = TILE * UNIT, HIGH = WIDE / ROWS;

/** Where the joints of course `i` lie, from left to right: the same for every band that paints that course or looks at it. */
function jointsOf(i) {
  const rand = mulberry32(7100 + i), list = [], short = UNIT * .42, long = UNIT * .86;
  let x = (i % 2 ? .5 : 0) * (short + long) / 2 + rand() * 60;
  for (const end = x + WIDE; x < end - short * .6;) { list.push(x); x += short + (long - short) * rand(); }
  return { list, end: list[0] + WIDE, rand };
}

/** Band `band` of `BANDS` at `size` pixels to the full tile of WIDE: {y, w, h, color, normal} in pixels, y from the top of the tile. */
export function paintAshlarBand(band, size = WIDE) {
  const k = size / WIDE, rows = ROWS / BANDS, p = joints(new Canvas(WIDE, rows * HIGH, k, true));
  for (let r = 0; r < rows; r++) {
    const { list, end, rand } = jointsOf(band * rows + r), y0 = r * HIGH;
    list.forEach((x, n) => dressedStone(p, rand, x, y0, n + 1 < list.length ? list[n + 1] : end, y0 + HIGH));
  }
  return { y: Math.round(band * rows * HIGH * k), ...finish(p) };
}
