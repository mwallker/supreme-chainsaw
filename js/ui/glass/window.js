// Where the lead runs in a whole window. It is the main menu made light enough to hold a list: a thin edge that dips to a small star above the name, a curve of opal
// glass in each corner and a little blue. The title has no ground of its own: the plain field runs up behind it. Pure numbers, as plan.js and tile.js. Panes that no spot names are opal.
import { PANE } from './plan.js';

/** Width of the lead, of the rail with its inner line, and height of the title, in pixels. */
const LEAD = 1.9, RAIL = 6, HEAD = 68;

const bend = (a, b, c, d, n = 24) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, s = 1 - t; return [0, 1].map((k) => s * s * s * a[k] + 3 * s * s * t * b[k] + 3 * s * t * t * c[k] + t * t * t * d[k]); });

/** How far the glass reaches in: from the sides and the bottom, and `head`, which is where the content starts. */
export function windowRoom({ lead = LEAD } = {}) { return { x: RAIL + lead / 2, y: RAIL + lead / 2, head: HEAD }; }

/** The plan of a window of `width` × `height` CSS pixels, for paintGlass(). `lead` is the width of the lines. */
export function planWindow({ width: W, height: H, seed = 1, lead = LEAD }) {
  const e = lead / 2, r = RAIL, mid = W / 2, lines = [], panes = [{ kind: PANE.FIELD, x: mid, y: H / 2 }];
  const line = (points, half = e * .8) => lines.push({ points, half }), both = (points, half) => { line(points, half); line(points.map(([x, y]) => [W - x, y]), half); };
  const foot = (points, half) => both(points.map(([x, y]) => [x, H - y]), half);
  /** Lead that is thin at its start and swells to its full width. */
  const blade = (points, put = both) => put(points, points.map((_, i) => e * (.45 + .4 * Math.min(1, i / points.length * 2))));
  const blue = (x, y) => { panes.push({ kind: PANE.BLUE, x, y }, { kind: PANE.BLUE, x: W - x, y }); };
  let star = { arm: 0, notch: 0 };
  /** A star in a mount with four hollow sides, `s` from its middle to a tip. */
  const gem = (x, y, s) => {
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) line(bend([x + a * s, y], [x + a * s * .4, y + b * s * .07], [x + a * s * .07, y + b * s * .4], [x, y + b * s], 12), e * .6);
    panes.push({ kind: PANE.STAR, x, y }); star = { arm: s * .8, notch: s * .2 };
  };
  const frame = [[e, e], [W - e, e], [W - e, H - e], [e, H - e]];
  frame.forEach((a, i) => line([a, frame[(i + 1) % 4]], e));

  /** The line from the corner to the knot keeps the blue to a narrow wedge between it and the first blade. */
  const spine = (y, put = both) => blade(bend([r, y], [r, y * .66], [r - .5, y * .3], [e, e]), put);

  /** The lower corners are all alike: a small fan, from which the inner edge of the rail runs up to `top`. */
  const base = (top) => {
    const knot = [r, 40];
    both([[r, top], [r, H - 40]], e * .7);
    line([[52, H - r], [W - 52, H - r]], e * .7);
    foot(bend(knot, [r, 22], [26, r], [52, r]), e * .7);
    blade(bend(knot, [r + 1, 26], [13, 10], [22, e]), foot); spine(40, foot);
    foot(bend([52, r], [64, r], [74, 4], [84, e]), e * .6); foot(bend(knot, [r, 52], [4, 62], [e, 70]), e * .6);
    blue(12, H - 6);
  };

  // The top edge dips a little towards a small star in its middle. Nothing stands under the name.
  const s = 8, sy = 11, cusp = [mid, sy + s + 2], knot = [r, 56], apex = [W * .25, r];
  both([...bend(knot, [r, 26], [30, r], apex), ...bend(apex, [mid - 70, r], [mid - 20, 11], cusp).slice(1)], e * .7);
  both(bend([mid - s, sy], [mid - s - 16, sy], [mid - 44, 3], [mid - 70, e]), e * .5); // the arms of the star run up to the edge
  both(bend(knot, [r, 68], [4, 78], [e, 88]), e * .6);
  blade(bend(knot, [r + 1, 36], [14, 13], [26, e]));
  spine(56); blue(13, 7); gem(mid, sy, s); base(56);
  const room = windowRoom({ lead });
  return { width: W, height: H, seed, lead, corner: 40, grit: 5, sharp: 3, lines, panes, star, counts: {}, content: { x: room.x, y: room.y, width: W - 2 * room.x, height: H - 2 * room.y } };
}
