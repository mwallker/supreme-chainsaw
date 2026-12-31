// Where the lead runs in a whole window. It is the main menu made light enough to hold a list: a thin edge, a few long curves of opal glass in the corners, stars and a little blue.
// The title has no ground of its own: the plain field runs up behind it. Pure numbers, as plan.js and tile.js.
//
//     crest    two arches meet under a star above the name, as at the top of the main menu
//     wings    a star on either side of the name, and curves that sweep from them to the corners
//     thread   curves in the corners only, and a fine line with a star under the name
//
// Panes that no spot names are opal.
import { PANE } from './plan.js';

export const WINDOW = Object.freeze({ CREST: 'crest', WINGS: 'wings', THREAD: 'thread' });
/** Height of the title in pixels. */
const HEADS = { crest: 82, wings: 76, thread: 64 };
const LEAD = 1.9, RAIL = 6;

const bend = (a, b, c, d, n = 24) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, s = 1 - t; return [0, 1].map((k) => s * s * s * a[k] + 3 * s * s * t * b[k] + 3 * s * t * t * c[k] + t * t * t * d[k]); });

/** How far the glass reaches in: from the sides and the bottom, and `head`, which is where the content starts. */
export function windowRoom({ look, lead = LEAD }) { return { x: RAIL + lead / 2, y: RAIL + lead / 2, head: HEADS[look] }; }

/** The plan of a window of `width` × `height` CSS pixels, for paintGlass(). `look` is one of WINDOW. */
export function planWindow({ width: W, height: H, look, seed = 1, lead = LEAD }) {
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

  if (look === WINDOW.CREST) {
    const s = 12, sy = 17, cusp = [mid, 39], knot = [r, 66], apex = [W * .27, 11];
    both([...bend(knot, [r + 10, 38], [apex[0] * .52, 11], apex), ...bend(apex, [apex[0] + (mid - apex[0]) * .5, 11], [mid - 26, 20], cusp).slice(1)]);
    line([[mid, sy + s], [mid, cusp[1] + 2]], [e * .9, .2]);
    both(bend([mid - s, sy], [mid - s - 22, sy], [mid - 58, 5], [mid - 92, e]), e * .65); // the arms of the star cross the arch and run up to the edge
    both(bend(knot, [r, 80], [4, 92], [e, 104]), e * .6);
    blade(bend(knot, [r + 1, 38], [15, 14], [26, e])); blade(bend(knot, [r + 5, 40], [34, 15], [62, e]));
    spine(66); blue(14, 7); gem(mid, sy, s); base(66);
  }

  if (look === WINDOW.WINGS) {
    const s = 11, y = 23, tip = mid - Math.min(132, Math.max(92, W * .245)), knot = [r, 68];
    // the edge of the wing: down from the top beside the name, through the star, and out to the side
    both(bend([tip + 44, e], [tip + 20, 2], [tip + 3, 5], [tip, y - s]), e * .7);
    both(bend([tip, y + s], [tip - 5, y + 21], [r + 6, 24], knot), e * .7);
    both(bend([tip - s, y], [tip - s - 40, y - 2], [r + 14, 20], knot), e * .65);
    blade(bend(knot, [r + 1, 38], [15, 13], [27, e])); blade(bend(knot, [r + 5, 40], [36, 13], [68, e]));
    both(bend([tip + s, y], [tip + s + 8, y], [tip + s + 12, y], [tip + s + 22, y]), Array.from({ length: 25 }, (_, i) => e * .7 * (1 - i / 25) + .1));
    spine(68); blue(14, 7); gem(tip, y, s); gem(W - tip, y, s); base(68);
  }

  if (look === WINDOW.THREAD) {
    const s = 9, y = HEADS.thread - 6, knot = [r, 58], fade = (points) => both(points, points.map((_, i) => .15 + e * .6 * Math.sin(Math.PI * Math.min(1, .08 + i / points.length)) ** .6));
    both(bend(knot, [r, 30], [32, r], [78, r]), e * .7); line([[78, r], [W - 78, r]], e * .7);
    blade(bend(knot, [r + 1, 34], [16, 13], [28, e]));
    both(bend(knot, [r, 74], [4, 88], [e, 98]), e * .6); both(bend([78, r], [94, r], [108, 4], [122, e]), e * .6);
    fade(bend([mid - s, y], [mid - 60, y - 1], [mid - 96, y - 7], [mid - 150, y - 1])); fade(bend([mid - s, y], [mid - 56, y + 1], [mid - 104, y + 6], [mid - 150, y - 1]));
    spine(58); blue(13, 7); gem(mid, y, s); base(58);
  }
  const room = windowRoom({ look, lead });
  return { width: W, height: H, seed, lead, corner: 40, grit: 5, sharp: 3, lines, panes, star, counts: {}, content: { x: room.x, y: room.y, width: W - 2 * room.x, height: H - 2 * room.y } };
}
