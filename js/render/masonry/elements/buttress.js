// A buttress against the front of a wall: a deep lower stage, a sloping weathering, a shallower upper stage, and on top of it a
// pinnacle or a sloping cap. A broken one ends flat where its stones are gone.
import { SURFACE } from '../materials.js';
import { PIECE } from '../paint/sheet.js';
import { unit } from '../mesh.js';

/**
 * At `x` on the face `front` (a z), from `bottom` up to `high`. `sizes` are those of blueprints/masonry.js. `end` marks one at the end of a
 * wall, whose back shows beside it.
 */
export function buttress(m, { x, front, bottom, high, top, pinnacle, end }, sizes) {
  const { wide, deep, step, upper } = sizes.buttress, x0 = x - wide / 2, x1 = x + wide / 2, slope = (deep - upper) * 1.1, z1 = front + deep, z2 = front + upper;
  const back = end ? [] : ['back'];
  if (high <= step + slope) { m.box([x0, bottom, front], [x1, high, z1], { skip: ['bottom', ...back] }); return; }
  m.box([x0, bottom, front], [x1, step, z1], { skip: ['bottom', 'top', ...back] });
  // The weathering, which throws the rain off the lower stage.
  const n = unit([0, deep - upper, slope]);
  m.face(SURFACE.ASHLAR, [[x0, step, z1], [x1, step, z1], [x1, step + slope, z2], [x0, step + slope, z2]], n);
  for (const [sx, way] of [[x0, -1], [x1, 1]]) m.face(SURFACE.ASHLAR, [[sx, step, z1], [sx, step, z2], [sx, step + slope, z2]], [way, 0, 0]);
  if (end) m.face(SURFACE.ASHLAR, [[x0, step, front], [x1, step, front], [x1, step, z2], [x0, step, z2]], [0, 1, 0]);
  const whole = high >= top - 1e-6;
  m.box([x0, step, front], [x1, high, z2], { skip: ['bottom', ...back, ...(whole ? ['top'] : [])] });
  if (!whole) return;
  if (pinnacle) {
    // A square shaft and a spire of four faces, on the cap of the buttress.
    const { wide: pw, shaft, spire } = sizes.buttress.pinnacle, cz = (front + z2) / 2, h = pw / 2, s0 = high + .04;
    m.face(SURFACE.ASHLAR, [[x0, high, z2], [x1, high, z2], [x1, high, front], [x0, high, front]], [0, 1, 0]);
    m.box([x - h * .9, high, cz - h * .9], [x + h * .9, s0, cz + h * .9], { piece: PIECE.MOULDING });
    m.box([x - h * .78, s0, cz - h * .78], [x + h * .78, s0 + shaft, cz + h * .78], { skip: ['bottom', 'top'] });
    const tip = [x, s0 + shaft + spire, cz], c = [[x - h, s0 + shaft, cz + h], [x + h, s0 + shaft, cz + h], [x + h, s0 + shaft, cz - h], [x - h, s0 + shaft, cz - h]];
    m.box([x - h, s0 + shaft - .08, cz - h], [x + h, s0 + shaft, cz + h], { piece: PIECE.MOULDING, skip: ['top'] });
    for (let i = 0; i < 4; i++) {
      const a = c[i], b = c[(i + 1) % 4], mid = [(a[0] + b[0]) / 2 - x, 0, (a[2] + b[2]) / 2 - cz], n = unit([mid[0], h * h / spire * 2, mid[2]]);
      m.dressed(PIECE.BLOCK, [a, b, tip], n, [[.1, .95], [.9, .95], [.5, .05]]);
    }
  } else {
    // A cap that leans against the wall.
    const rise = upper * .7, n = unit([0, upper, rise]);
    m.dressed(PIECE.MOULDING, [[x0, high, z2], [x1, high, z2], [x1, high + rise, front], [x0, high + rise, front]], n, [[0, 1], [wide / 4, 1], [wide / 4, 0], [0, 0]]);
    for (const [sx, way] of [[x0, -1], [x1, 1]]) m.face(SURFACE.ASHLAR, [[sx, high, z2], [sx, high, front], [sx, high + rise, front]], [way, 0, 0]);
  }
}
