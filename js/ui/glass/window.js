// Where the lead runs in a whole window. It is the main menu made light enough to hold a list: a thin edge that dips to a small star in its middle, a curve of opal
// glass in each corner. Pure numbers, as plan.js and tile.js. Panes that no spot names are opal.
import { PANE } from './plan.js';

/** Width of the lead, of the rail with its inner line, and of the room for the star at the top, in pixels. */
const LEAD = 1.9, RAIL = 6, HEAD = 28;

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
  let star = { arm: 0, notch: 0 };
  /** A star in a mount with four hollow sides, `s` from its middle to a tip. */
  const gem = (x, y, s) => {
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) line(bend([x + a * s, y], [x + a * s * .4, y + b * s * .07], [x + a * s * .07, y + b * s * .4], [x, y + b * s], 12), e * .6);
    panes.push({ kind: PANE.STAR, x, y }); star = { arm: s * .8, notch: s * .2 };
  };
  const frame = [[e, e], [W - e, e], [W - e, H - e], [e, H - e]];
  frame.forEach((a, i) => line([a, frame[(i + 1) % 4]], e));

  /** The lower corners are all alike: a small fan, from which the inner edge of the rail runs up to `top`. */
  const base = (top) => {
    const knot = [r, 40];
    both([[r, top], [r, H - 40]], e * .7);
    line([[52, H - r], [W - 52, H - r]], e * .7);
    foot(bend(knot, [r, 22], [26, r], [52, r]), e * .7);
    blade(bend(knot, [r + 1, 26], [13, 10], [22, e]), foot);
    foot(bend([52, r], [64, r], [74, 4], [84, e]), e * .6); foot(bend(knot, [r, 52], [4, 62], [e, 70]), e * .6);
  };

  // The top edge dips a little towards a small star in its middle.
  const s = 8, sy = 11, cusp = [mid, sy + s + 2], knot = [r, 56], apex = [W * .25, r];
  both([...bend(knot, [r, 26], [30, r], apex), ...bend(apex, [mid - 70, r], [mid - 20, 11], cusp).slice(1)], e * .7);
  both(bend([mid - s, sy], [mid - s - 16, sy], [mid - 44, 3], [mid - 70, e]), e * .5); // the arms of the star run up to the edge
  both(bend(knot, [r, 68], [4, 78], [e, 88]), e * .6);
  blade(bend(knot, [r + 1, 36], [14, 13], [26, e]));
  gem(mid, sy, s); base(56);
  const room = windowRoom({ lead });
  return { width: W, height: H, seed, lead, corner: 40, grit: 5, sharp: 3, lines, panes, star, counts: {}, content: { x: room.x, y: room.y, width: W - 2 * room.x, height: H - 2 * room.y } };
}

/** How the round button for closing stands to its rim: the inner ring, and how far the arms of its cross reach, in shares of its radius. */
const RING = .8, ARM = .5;

/** The plan of a round button with a cross, from the workshop of planWindow(): the same lead, and opal glass of the same grain. The page cuts off what lies outside of the circle. */
export function planClose({ width: W, height: H, seed = 1, lead = LEAD, dark = false }) {
  const e = lead / 2, x = W / 2, y = H / 2, R = Math.min(x, y), lines = [], inner = R * RING;
  const at = (turn, r) => [x + Math.cos(turn) * r, y + Math.sin(turn) * r];
  const ring = (r, half) => lines.push({ points: Array.from({ length: 99 }, (_, i) => at(i / 96 * Math.PI * 2, r)), half }); // a little more than once round, so that no seam shows
  ring(R - e, e); ring(inner, e * .7);
  for (const turn of [Math.PI / 4, Math.PI * 3 / 4]) { // blades, thin at their tips
    const n = 12, points = Array.from({ length: n + 1 }, (_, i) => at(turn, R * ARM * (i / n * 2 - 1)));
    lines.push({ points, half: points.map((_, i) => e * (.7 + .75 * (1 - Math.abs(i / n * 2 - 1)) ** .6)), tone: dark ? .22 : -.62 }); // it has to stand out from the glass
  }
  return { width: W, height: H, seed, lead, corner: 40, grit: 5, sharp: 4, lines, panes: [], star: { arm: 0, notch: 0 }, counts: {}, content: { x: 0, y: 0, width: W, height: H } };
}

/** The plan of a plate inside of a window, for a button, a field or a list: a thin edge and, as in the window, a curve in each corner with opal glass behind it. */
export function planPlate({ width: W, height: H, seed = 1, lead = 1.5 }) {
  const e = lead / 2, x = Math.min(20, W * .22), y = Math.min(13, H * .34), lines = [], frame = [[e, e], [W - e, e], [W - e, H - e], [e, H - e]];
  frame.forEach((a, i) => lines.push({ points: [a, frame[(i + 1) % 4]], half: e }));
  for (const flipX of [false, true]) for (const flipY of [false, true]) {
    const points = bend([e, y], [e, y * .4], [x * .4, e], [x, e], 12).map(([a, b]) => [flipX ? W - a : a, flipY ? H - b : b]);
    lines.push({ points, half: e * .65 });
  }
  return { width: W, height: H, seed, lead, corner: 40, grit: 5, sharp: 4, lines, panes: [{ kind: PANE.FIELD, x: W / 2, y: H / 2 }], star: { arm: 0, notch: 0 }, counts: {}, content: { x: 0, y: 0, width: W, height: H } };
}
