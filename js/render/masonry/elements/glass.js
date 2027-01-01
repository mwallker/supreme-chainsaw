// The stained glass in a window, set in the middle of the wall. One painting covers the whole window from the sill to the crown;
// the stone round it cuts its pointed top.
import { SURFACE } from '../materials.js';
import { PIECE, spot } from '../paint/sheet.js';
import { archCurve } from './arch.js';

/** The pane of `open` at depth `z`. `look` chooses one of the paintings. */
export function glazing(m, open, z, look) {
  const { mid, wide, sill, spring, rise } = open, left = mid - wide / 2, crown = spring + rise;
  const ring = [[left, sill], [mid + wide / 2, sill], ...archCurve(open).reverse()];
  const id = PIECE.GLASS + (look % 2);
  m.face(SURFACE.GLASS, ring.map(([x, y]) => [x, y, z]), [0, 0, 1], ring.map(([x, y]) => spot(id, (x - left) / wide, (crown - y) / (crown - sill))));
}
