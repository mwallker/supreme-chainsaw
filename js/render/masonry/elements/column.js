// A column: a square plinth with a moulded base, a shaft of drums, and a capital that flares out to a square slab, the abacus, on which
// the arches stand. Round, octagonal, or a cluster of four shafts round a core, as in the piers of Gothic naves. A column that carries
// nothing may have lost its capital and the top of its shaft.
import { COLUMN } from '../../../data/enums.js';
import { PIECE } from '../paint/sheet.js';
import { DRUM } from '../paint/drums.js';
import { UNIT } from '../paint/limestone.js';

const DRUM_HIGH = DRUM / UNIT; // units of shaft that one painted drum covers; a row of the shape shows two of them

/**
 * A shaft of drums at [x, y, z] of `radius`, `high`: each row of the lathe shows two drums of the painting, turned against the row
 * below. `part` of the round, from `turn`, for a shaft that stands half in a wall.
 */
function shaft(m, c, radius, high, { sides, facets, turn = 0, rand, broken, part = 1 }) {
  const rows = Math.max(1, Math.round(high / DRUM_HIGH / 2)), each = high / rows;
  for (let d = 0; d < rows; d++) m.lathe([c[0], c[1] + d * each, c[2]], [[radius, 0], [radius, each]], { sides, facets, turn, part, piece: PIECE.DRUMS, v: [.99, .01], shift: Math.floor(rand() * sides) });
  if (broken) m.lathe([c[0], c[1] + high, c[2]], [[radius, 0], [0, .02]], { sides, facets, turn, part, piece: PIECE.BLOCK, v: [.2, .8] });
}

/**
 * The column `col` of blueprints/masonry.js standing on `bottom`, with the sizes `s` (ARCADE). `rand` turns its drums. Returns how high the top
 * of its abacus lies.
 */
export function column(m, col, s, bottom, rand) {
  const { x, shape } = col, z = 0, r = s.shaft.radius, bw = s.base.wide / 2, bh = s.base.high, foot = bottom;
  // Plinth and base: a square block, then a roll that leads up to the shaft.
  m.box([x - bw, foot, z - bw], [x + bw, bh * .5, z + bw], { piece: PIECE.BLOCK });
  const roll = shape === COLUMN.CLUSTER ? 1.06 : 1;
  m.lathe([x, bh * .5, z], [[bw * .92, 0], [r * 1.3 * roll, bh * .3], [r * roll, bh * .5]], { sides: 10, piece: PIECE.BLOCK, v: [.95, .6, .2] });
  if (shape === COLUMN.CLUSTER) {
    // Four shafts round a square core, which shows between them.
    shaft(m, [x, bh, z], r * .62, col.shaft, { sides: 4, facets: true, turn: Math.PI / 4, rand, broken: !col.capital });
    for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) shaft(m, [x + dx * r * .64, bh, z + dz * r * .64], r * .42, col.shaft, { sides: 6, rand, broken: !col.capital });
  } else {
    const octagon = shape === COLUMN.OCTAGON;
    shaft(m, [x, bh, z], r, col.shaft, { sides: octagon ? 8 : 10, facets: octagon, turn: octagon ? Math.PI / 8 : 0, rand, broken: !col.capital });
  }
  if (!col.capital) return bh + col.shaft;
  // The capital: a bell that flares out to the corners of the abacus.
  const y = bh + col.shaft, h = s.capital.high, wide = s.capital.wide / 2, out = shape === COLUMN.CLUSTER ? r * 1.06 : r;
  m.lathe([x, y, z], [[out * 1.1, 0], [out * 1.15, h * .35], [wide * 1.06, h * .74]], { sides: 10, piece: PIECE.BLOCK, v: [.95, .6, .25] });
  m.box([x - wide, y + h * .74, z - wide], [x + wide, y + h, z + wide], { piece: PIECE.MOULDING, skip: [] });
  return y + h;
}
