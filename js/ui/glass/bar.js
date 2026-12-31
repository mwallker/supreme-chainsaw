// Where the lead runs in the parts of a progress bar: a rail of narrow panes, the same panes lit in blue, and a gem that rides on them. Pure numbers, as plan.js and
// window.js. Rail and fill of one seed are cut alike, so what is reached lights up pane by pane.
import { mulberry32 } from '../../rng.js';
import { COLORS } from './paint.js';
import { PANE } from './plan.js';

export const BAR = Object.freeze({ RAIL: 'rail', FILL: 'fill', GEM: 'gem' });
/** The blue of the fill, from its beginning to its end: that of the corners and stars of the frames. Its lead is blue too, for pale lead would wash out so thin a bar. */
export const BAR_BLUE = Object.freeze({ lead: Object.freeze(['#122a6b', '#1f4190', '#3563c4', '#5f94ea', '#bfe0ff']), tint: Object.freeze(['#1c3390', ...COLORS.blue.slice(1, 4), '#7fd2ff']) });

/** The plan of one part, for paintGlass(). `pane` is the usual length of a pane in pixels, `loose` how far the lengths stray from that, and `slant` how far a seam leans, in heights of the bar. */
export function planBar({ part, width: W, height: H, seed = 1, pane = 30, loose = .6, slant = 1.1, lead = part === BAR.GEM ? 1.3 : .6 }) {
  const e = lead / 2, lines = [], panes = [], line = (points, half = e) => lines.push({ points, half });
  const plan = { width: W, height: H, seed, lead, corner: 40, grit: 5, sharp: 4, lines, panes, star: { arm: 0, notch: 0 }, counts: {}, content: { x: 0, y: 0 } };
  if (part === BAR.GEM) { // a square on its tip. The panes round it are the field, which is painted clear
    const x = W / 2, y = H / 2, r = Math.min(x, y) - e * 1.5, tips = [[x, y - r], [x + r, y], [x, y + r], [x - r, y]];
    tips.forEach((a, i) => line([a, tips[(i + 1) % 4]]));
    for (const [px, py] of [[0, 0], [W, 0], [0, H], [W, H]]) panes.push({ kind: PANE.FIELD, x: px, y: py });
    panes.push({ kind: PANE.STAR, x, y });
    plan.star = { arm: r - lead, notch: (r - lead) / 2 }; // a notch at half the arm makes the sides straight
    return plan;
  }
  const rand = mulberry32(seed), count = Math.max(1, Math.round(W / pane)), seams = [0];
  for (let i = 1; i < count; i++) seams.push((i + (rand() - .5) * loose) * W / count);
  seams.push(W);
  const frame = [[e, e], [W - e, e], [W - e, H - e], [e, H - e]];
  frame.forEach((a, i) => line([a, frame[(i + 1) % 4]]));
  for (const x of seams.slice(1, -1)) { const lean = (rand() - .5) * 2 * slant * H / 2; line([[x - lean, e], [x + lean, H - e]], e * .8); }
  for (let i = 0; i < count; i++) {
    const x = (seams[i] + seams[i + 1]) / 2, stray = (rand() - .5) * .3;
    panes.push(part === BAR.RAIL ? { kind: PANE.OPAL, x, y: H / 2 } : { kind: PANE.TINT, x, y: H / 2, size: seams[i + 1] - seams[i], glow: 0, tone: Math.min(1, Math.max(0, .14 + .66 * x / W + stray)) });
  }
  return plan;
}
