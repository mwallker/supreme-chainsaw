// Stained glass for a tall pointed window: blue panes in a lattice of lead, and medallions down the middle whose petals turn round
// a gold star, after the rose window of docs/buildings/reference-gothic-ruin.jpg. One painting is a whole window; its pointed top
// is cut by the stone round it. The alpha says what lets light through: glass shines a little by day, lead and iron do not.
import { clamp, mix, noise, step } from '../../buildings/brush.js';

export const GLASS = [360, 1080];
const BLUES = [[34, 70, 150], [52, 104, 190], [80, 142, 210], [128, 184, 226], [196, 222, 238]], GOLD = [236, 190, 92], LEAD = [58, 64, 84], IRON = [44, 46, 58];
const hash = (a, b, s) => { const h = Math.sin(a * 127.1 + b * 311.7 + s * 74.7) * 43758.5453; return h - Math.floor(h); };

/** Paints `p` and returns the alpha of each of its pixels. `look` chooses one of two windows. */
export function paintGlass(p, rand, look) {
  const { w, h } = p, seed = Math.floor(rand() * 900), lead = 5, alpha = new Uint8Array(p.pw * p.ph);
  const medallions = look ? [.2, .5, .8] : [.3, .7], r = w * (look ? .36 : .4), petals = look ? 8 : 12;
  for (let j = 0; j < p.ph; j++) for (let q = 0; q < p.pw; q++) {
    const x = (q + .5) / p.k, y = (j + .5) / p.k, i = j * p.pw + q;
    let c, edge = 1e9, shade = 0;
    // A narrow border of pale panes along the stone.
    const side = Math.min(x, w - x), border = side < 34;
    if (border) {
      const n = Math.floor(y / 46);
      c = hash(n, x < w / 2 ? 1 : 2, seed) < .12 ? GOLD : mix(BLUES[3], BLUES[4], hash(n, 7, seed));
      edge = Math.min(Math.abs(side - 34), y % 46, 46 - y % 46);
      shade = .25 * Math.abs(y % 46 - 23) / 23;
    } else {
      const m = medallions.map(t => [w / 2, t * h]).find(([mx, my]) => Math.hypot(x - mx, y - my) < r);
      if (m) {
        const dx = x - m[0], dy = y - m[1], d = Math.hypot(dx, dy) / r, a = (Math.atan2(dy, dx) / Math.PI / 2 + 1 + (look ? 0 : .5 / petals)) % 1, k = Math.floor(a * petals), f = a * petals - k;
        const ring = d < .2 ? 0 : d < .62 ? 1 : d < .92 ? 2 : 3;
        // A star of eight points in the middle, petals round it, and a ring of small panes at the rim.
        const star = d < .2 * (.55 + .45 * Math.abs(Math.cos(a * Math.PI * 8)));
        c = star ? GOLD : ring === 1 ? mix(BLUES[1], BLUES[3], .25 + .5 * Math.sin(f * Math.PI)) : ring === 2 ? mix(BLUES[0], BLUES[2], hash(k, 3, seed)) : ring === 3 ? BLUES[3] : BLUES[2];
        edge = Math.min(Math.abs(d - .2), Math.abs(d - .62), Math.abs(d - .92), Math.abs(d - 1)) * r;
        if (ring) edge = Math.min(edge, Math.min(f, 1 - f) / petals * Math.PI * 2 * d * r);
        shade = ring === 1 ? .35 * (1 - Math.sin(f * Math.PI)) : 0;
      } else {
        // Quarries: diamonds of lead, each pane its own blue.
        const a = (x - w / 2) / 58 + y / 82, b = (x - w / 2) / 58 - y / 82, ia = Math.floor(a), ib = Math.floor(b), fa = a - ia, fb = b - ib;
        const pick = hash(ia, ib, seed);
        c = pick < .05 ? GOLD : mix(BLUES[pick < .55 ? 1 : pick < .85 ? 2 : 0], BLUES[3], .3 * hash(ib, ia, seed + 1));
        edge = Math.min(fa, 1 - fa, fb, 1 - fb) * 50;
        shade = .2 * Math.hypot(fa - .5, fb - .5);
      }
    }
    // Iron bars across the window, a lead line along each pane, and the light of the day uneven through old glass.
    const bar = Math.abs(((y + 120) % 270) - 135) > 131.5, cloud = noise(x / 70, y / 90, seed) - .5;
    const leaded = edge < lead / 2 + .6 || bar, lit = clamp(1 - shade + cloud * .25);
    const glass = mix(c, [16, 30, 60], (1 - lit) * .5);
    const col = bar ? IRON : leaded ? LEAD : glass;
    const soft = leaded ? 1 : step(edge, lead / 2 + .6, lead / 2 + 2.2);
    const out = leaded ? col : mix(LEAD, col, soft);
    p.d[i * 3] = out[0]; p.d[i * 3 + 1] = out[1]; p.d[i * 3 + 2] = out[2];
    alpha[i] = leaded ? 0 : Math.round(255 * soft);
  }
  return alpha;
}
