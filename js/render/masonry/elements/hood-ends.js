// How the hoods over the arches of a wall end, chosen by the plan (HOOD_END): turned out level for a short way (arch.js does that),
// on a carved stop below their ends, or running on along the face of the wall as a band at the height of their springing, which
// joins the hoods of all arches that spring as high and stops at the buttresses and at every other opening. There is one band only, at
// the springing of most openings; the hoods of the others turn out.
import { HOOD_END } from '../../../data/enums.js';
import { PIECE } from '../paint/sheet.js';
import { RETURN, archCurve, hoodProfile } from './arch.js';
import { outside, run } from './mouldings.js';

/** The two ends of the hood of `open` at its springing, [left, right] in x, where `ring` deep voussoirs lie round it. */
const endsOf = (open, ring) => { const c = archCurve(open, (open.order || 0) + ring); return [c[0][0], c.at(-1)[0]]; };

/** How much larger a stop is than the hood it carries: large enough to be seen from the camera of the game. */
const STOP = 2;

/**
 * A carved stop under the end of a hood at x, on the face at `z` that looks towards `side`: a block that carries it, and a smaller one
 * below, as the corbels that Gothic masons carved into heads and leaves. `way` is -1 at the left end of the hood and +1 at the right.
 */
function stop(m, x, spring, z, side, way, hood) {
  const size = hood * STOP, mid = x + way * size * .55, out = (d) => side > 0 ? [z, z + d] : [z - d, z], skip = [side > 0 ? 'back' : 'front'];
  const [a0, a1] = out(size * 1.2), [b0, b1] = out(size * .85);
  m.box([mid - size * .85, spring - size * 2.4, a0], [mid + size * .85, spring, a1], { piece: PIECE.BLOCK, skip: [...skip, 'top'] });
  m.box([mid - size * .55, spring - size * 3.6, b0], [mid + size * .55, spring - size * 2.4, b1], { piece: PIECE.BLOCK, skip: [...skip, 'top'] });
}

/** How far the hood of `open` reaches to each side of its middle at the height `y`, or null where it does not reach that high. */
function widthAt(open, ring, size, y) {
  const g = open.order || 0;
  if (y >= open.sill && y <= open.spring) return open.wide / 2 + g; // beside the jambs, up to their edge
  const curve = archCurve(open, g + ring + size * 1.1);
  for (let i = 1; i < curve.length && curve[i][0] <= open.mid; i++) {
    const [x0, y0] = curve[i - 1], [x1, y1] = curve[i];
    if (y >= y0 && y <= y1) return open.mid - (x0 + (x1 - x0) * (y - y0) / ((y1 - y0) || 1));
  }
  return null;
}

/**
 * The ends of the hoods of `openings` on both faces of a wall from `x0` to `x1`, whose faces lie at `zf` and `zb`: `how` is one of
 * HOOD_END. `piers` are the [left, right] of the buttresses on the front, `whole(a, b, y)` the parts of [a, b] where the wall stands
 * higher than y, and `ring` and `size` those of the voussoirs and the hood.
 */
export function hoodEnds(m, how, { openings, x0, x1, zf, zb, piers, whole, ring, size, rand }) {
  if (how === HOOD_END.STOP) {
    for (const o of openings) for (const [z, side] of [[zf, 1], [zb, -1]]) endsOf(o, ring).forEach((x, i) => stop(m, x, o.spring, z, side, i ? 1 : -1, size));
    return;
  }
  if (how !== HOOD_END.BAND) return;
  // The height that most openings spring from, and of two as common the higher one.
  const many = (y) => openings.filter((o) => o.spring === y).length;
  const y = openings.map((o) => o.spring).sort((a, b) => many(b) - many(a) || b - a)[0], profile = hoodProfile(size);
  if (y === undefined) return;
  const cuts = [];
  for (const o of openings) {
    // The hoods of this height end in their returns, and the band goes on from there; it stops short of every other opening.
    if (o.spring === y) { const [l, r] = endsOf(o, ring); cuts.push([l - RETURN * size, r + RETURN * size]); continue; }
    const w = widthAt(o, ring, size, y);
    if (w !== null) cuts.push([o.mid - w, o.mid + w]);
  }
  for (const [face, z, out, cut] of [[1, zf, [0, 1], [...cuts, ...piers]], [-1, zb, [0, -1], cuts]]) {
    for (const [a, b] of outside(x0, x1, cut)) for (const [p, q] of whole(a, b, y + size * 1.2)) {
      if (q - p < .05) continue;
      if (face > 0) run(m, [p, z], [q, z], y, out, profile, rand); else run(m, [q, z], [p, z], y, out, profile, rand);
    }
  }
}
