// Where the lead and the panes of a small square of glass run: a slot for an item or a skill. The frames of plan.js are for what is larger; here the whole square
// is glass, cut as the painted slots of the game are, with one large pane in the middle for the picture. Pure numbers, as plan.js.
//
//     ┌──┬────────┬──┐     cells: every spot belongs to the nearest of a few points (Voronoi). Three lines meet wherever lines meet, and the panes are broad
//     ├──╱╲__╱╲ __╲──┤     triangles: the points themselves are joined (Delaunay). Sharper and busier, like cut crystal
//     │ ╱  ╲    ╲╱ ╲ │
//     │ ╲__╱    ╱╲__╱│     A rail with cut corners goes round it if `border` is above 0.
//     ├──╲ ╱╲__╱  ╱──┤
//     └──┴────────┴──┘
//
// All is worked out in shares of the short side, so a seed gives the same square at every size.
import { hash, mulberry32 } from '../../rng.js';
import { PANE } from './plan.js';

export const CUT = Object.freeze({ CELLS: 'cells', TRIANGLES: 'triangles' });

/** Of so many layouts that a seed gives, the one with the fewest splinters is taken. */
const TRIES = 16;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
/** The middle of an area, not of its corners. */
function centre(points) {
  let area = 0, x = 0, y = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const a = cross(points[0], points[i], points[i + 1]);
    area += a; x += a * (points[0][0] + points[i][0] + points[i + 1][0]) / 3; y += a * (points[0][1] + points[i][1] + points[i + 1][1]) / 3;
  }
  return area ? [x / area, y / area] : points[0];
}
/** The part of a convex outline that is nearer to `a` than to `b`. */
function nearer(outline, a, b) {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, nx = b[0] - a[0], ny = b[1] - a[1], side = ([x, y]) => (x - mx) * nx + (y - my) * ny, out = [];
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length], sp = side(p), sq = side(q);
    if (sp <= 0) out.push(p);
    if (sp < 0 && sq > 0 || sp > 0 && sq < 0) { const t = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  });
  return out;
}
const cellsOf = (sites, outline) => sites.map((a) => sites.reduce((cell, b) => (a === b ? cell : nearer(cell, a, b)), outline));
/** Three points belong together if no other lies in the circle through them. */
function trianglesOf(points) {
  const out = [], n = points.length;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
    let [a, b, c] = [points[i], points[j], points[k]];
    if (cross(a, b, c) < 0) [b, c] = [c, b];
    if (cross(a, b, c) < 1e-6) continue;
    const inside = points.some((p) => {
      if (p === a || p === b || p === c) return false;
      const [ax, ay, bx, by, cx, cy] = [a[0] - p[0], a[1] - p[1], b[0] - p[0], b[1] - p[1], c[0] - p[0], c[1] - p[1]];
      return (ax * ax + ay * ay) * (bx * cy - cx * by) - (bx * bx + by * by) * (ax * cy - cx * ay) + (cx * cx + cy * cy) * (ax * by - bx * ay) > 1e-12;
    });
    if (!inside) out.push([a, b, c]);
  }
  return out;
}

/** Takes away edges shorter than `least`, which would only be a lump of lead: their ends become one. `rank` says which end stays. */
function tidy(panes, least, rank) {
  const spots = [], find = (p) => { let i = spots.findIndex((s) => far(s.at, p) < 1e-6); if (i < 0) { i = spots.length; spots.push({ at: p, rank: rank(p), into: i }); } return i; };
  const root = (i) => { while (spots[i].into !== i) i = spots[i].into; return i; };
  const rings = panes.map((points) => points.map(find)), edges = [];
  for (const ring of rings) ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; if (a < b) edges.push([a, b, far(spots[a].at, spots[b].at)]); });
  for (const [a, b] of edges.sort((p, q) => p[2] - q[2])) {
    const i = root(a), j = root(b), p = spots[i], q = spots[j];
    if (i === j || far(p.at, q.at) >= least || p.rank === 2 && q.rank === 2) continue;
    if (p.rank === q.rank && !p.rank) p.at = [(p.at[0] + q.at[0]) / 2, (p.at[1] + q.at[1]) / 2];
    if (p.rank >= q.rank) q.into = i; else p.into = j;
  }
  return rings.map((ring) => ring.map(root).filter((a, i, all) => a !== all[(i + 1) % all.length]).map((i) => spots[i].at)).filter((ring) => ring.length > 2);
}

/** What goes round the panes, in pixels, and what is left within. It costs nothing, while a plan takes some milliseconds. */
export function edgeOf({ width, height, lead, border, corner }) {
  const short = Math.min(width, height), usual = { lead: 2.5 * (short / 62) ** .4, border: short * .085, corner: short * .13 };
  const l = lead ?? usual.lead, r = Math.max(l / 2, border ?? usual.border), pad = r + l / 2;
  return { usual, lead: l, rail: r, corner: corner ?? usual.corner, content: { x: pad, y: pad, width: width - 2 * pad, height: height - 2 * pad } };
}

/**
 * The plan of a square of `width` × `height` CSS pixels, for paintGlass(). `cut` is one of CUT and `cells` about how many panes there are besides the one in the middle. `heart` is how
 * large that is, `slant` how far the panes stretch along the rising diagonal, 1 for not at all, and `regular` how even they are, 0 to 1.
 *
 * `lead` is the width of the outer lead, `seam` that of the lines between the panes as a share of it, `border` the width of the rail and `corner` how much
 * of each corner is cut off, all in pixels; left out, they follow from the size, and `usual` in the result says what they are. `lit` makes the corners blue, for what is selected. `tone` makes all panes
 * lighter or darker, -1 to 1, and `relief` is how much they differ. `sunk` turns the lead between the panes into grooves in the glass, 0 to 1: a picture in front of them needs calm.
 */
export function planTile({ width, height, seed = 1, cut = CUT.CELLS, cells = 8, heart = .36, slant = 1.5, regular = .5, lead, seam = .6, sunk = 0, border, corner, lit = false, tone = 0, relief = 1 }) {
  const rand = mulberry32(seed | 0), short = Math.min(width, height), W = width / short, H = height / short;
  const edge = edgeOf({ width, height, lead, border, corner }), l = edge.lead / short, r = edge.rail / short, k = edge.corner / short, e = l / 2, x1 = W - r, y1 = H - r, ring = r > l;
  const outline = k > l ? [[r + k, r], [x1 - k, r], [x1, r + k], [x1, y1 - k], [x1 - k, y1], [r + k, y1], [r, y1 - k], [r, r + k]] : [[r, r], [x1, r], [x1, y1], [r, y1]];
  /** 2 at a corner of the outline, 1 on it, 0 within. */
  const rank = (p) => { let best = 0; outline.forEach((a, i) => { const b = outline[(i + 1) % outline.length]; if (far(a, p) < 1e-6) best = 2; else if (Math.abs(cross(a, b, p)) / far(a, b) < 1e-6) best = Math.max(best, 1); }); return best; };

  // the panes are laid out on a square that is squeezed along the diagonal, and stretch with it when it is let go
  const s = Math.sqrt(slant), into = ([x, y]) => { const u = (x - W / 2 - y + H / 2) / Math.SQRT2 / s, v = (x - W / 2 + y - H / 2) / Math.SQRT2 * s; return [u, v]; };
  const back = ([u, v]) => [W / 2 + (u * s + v / s) / Math.SQRT2, H / 2 + (v / s - u * s) / Math.SQRT2];
  const within = ([x, y], gap = 0) => outline.every((a, i) => cross(a, outline[(i + 1) % outline.length], [x, y]) / far(a, outline[(i + 1) % outline.length]) >= gap);
  const triangles = cut === CUT.TRIANGLES, squeezed = outline.map(into), least = Math.max(l * 1.9, .05);
  function layout() {
    const mid = into([W / 2 + (rand() - .5) * .06, H / 2 + (rand() - .5) * .06]), edges = []; // triangles also need points on the outline
    if (triangles) outline.forEach((a, i) => {
      const b = outline[(i + 1) % outline.length], n = Math.max(0, Math.round(far(a, b) * 2 - .4 + (rand() - .5) * .9));
      edges.push(into(a));
      for (let j = 1; j <= n; j++) { const t = (j + (rand() - .5) * .5) / (n + 1); edges.push(into([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])); }
    });
    let sites = [mid];
    for (let i = 0; i < (triangles ? cells * .6 : cells); i++) {
      let best = null;
      for (let tries = 0; tries < 30; tries++) {
        const p = [r + rand() * (x1 - r), r + rand() * (y1 - r)], q = into(p);
        if (!within(p, triangles ? .13 : 0)) continue;
        const room = Math.min(far(q, mid) - heart * .5, ...sites.slice(1).map((o) => far(o, q)), ...edges.map((o) => far(o, q)));
        if (far(q, mid) > heart * (triangles ? .62 : 1) && (!best || room > best.room)) best = { q, room };
      }
      if (best) sites.push(best.q);
    }
    for (let i = 0; i < 2 && !triangles; i++) {
      const now = cellsOf(sites, squeezed);
      sites = sites.map((p, j) => { if (!j || now[j].length < 3) return p; const c = centre(now[j]); return [p[0] + (c[0] - p[0]) * regular * .6, p[1] + (c[1] - p[1]) * regular * .6]; });
    }
    if (triangles) sites = [...sites.slice(1), ...edges]; // the middle stays free of points, so that its panes are large
    return tidy((triangles ? trianglesOf(sites) : cellsOf(sites, squeezed)).map((points) => points.map(back)), least, rank);
  }
  const sizeOf = (pane) => Math.abs(pane.reduce((sum, a, i) => { const b = pane[(i + 1) % pane.length]; return sum + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
  /** How narrow the narrowest pane is. A splinter between two lines is all lead. */
  const narrowest = (panes) => Math.min(...panes.map((pane) => sizeOf(pane) / Math.max(...pane.map((a, i) => far(a, pane[(i + 1) % pane.length])))));
  let panes = null, wide = -1;
  for (let i = 0; i < TRIES; i++) { const made = layout(), w = narrowest(made); if (w > wide) { wide = w; panes = made; } }

  const lines = [], spots = [], put = (points, half, deep = 0) => lines.push({ points: points.map(([x, y]) => [x * short, y * short]), half: half * short, sunk: deep });
  const drawn = new Set(), name = ([x, y]) => `${x.toFixed(5)},${y.toFixed(5)}`;
  const onSide = (a, b) => outline.some((p, i) => { const q = outline[(i + 1) % outline.length], long = far(p, q); return Math.abs(cross(p, q, a)) / long < 1e-6 && Math.abs(cross(p, q, b)) / long < 1e-6; });
  for (const pane of panes) {
    pane.forEach((a, i) => {
      const b = pane[(i + 1) % pane.length], key = [name(a), name(b)].sort().join(' ');
      if (drawn.has(key) || onSide(a, b)) return;
      drawn.add(key); put([a, b], e * seam, sunk);
    });
    const [x, y] = centre(pane), away = Math.hypot(x / W - .5, y / H - .5) * 2, size = Math.sqrt(sizeOf(pane));
    spots.push({ x: x * short, y: y * short, kind: PANE.TINT, size: size * short, glow: Math.min(1, .2 + .8 * relief), tone: clamp(.6 + tone * .5 - relief * (.42 * away ** 1.4 - (rand() - .45) * .46 * Math.min(1, away * 2.2)), 0, 1) });
  }
  const outer = [[e, e], [W - e, e], [W - e, H - e], [e, H - e]];
  outer.forEach((a, i) => put([a, outer[(i + 1) % 4]], e));
  if (ring || k > l) {
    outline.forEach((a, i) => { const b = outline[(i + 1) % outline.length]; if (ring || a[0] !== b[0] && a[1] !== b[1]) put([a, b], ring ? e * .8 : e * seam); });
    const cornerPane = { kind: lit ? PANE.BLUE : PANE.OPAL };
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const flip = ([x, y]) => [a ? W - x : x, b ? H - y : y];
      if (ring && k > l) { put([flip([r + k, r]), flip([r + k, e])], e * seam); put([flip([r, r + k]), flip([e, r + k])], e * seam); }
      const [x, y] = flip(k > l ? [r + k * .24, r + k * .24] : [r / 2 + e / 2, r / 2 + e / 2]);
      if (k > l || ring && !a && !b) spots.push({ ...cornerPane, x: x * short, y: y * short });
    }
    if (ring && k > l) for (const [x, y] of [[W / 2, (r + e) / 2], [W / 2, H - (r + e) / 2], [(r + e) / 2, H / 2], [W - (r + e) / 2, H / 2]]) spots.push({ kind: PANE.OPAL, x: x * short, y: y * short });
  }
  return { width, height, seed, usual: edge.usual, counts: { cells: panes.length }, lead: edge.lead, corner: (r + k) * short, lines, panes: spots, star: { arm: 0, notch: 0 }, content: edge.content };
}

/**
 * The plan of a sheet of glass without a frame, for behind the title of a window: broad cells with thin, slightly bent lines between them, cut off by the edges. `pane` is the usual height
 * of a cell in pixels and `stretch` how many times as wide it is. `loose` is how far the cells stray from even rows, `bow` how much the lines bend, and `relief` how much the panes differ.
 * The cells are counted from the middle, so a wider window only shows more of the same glass.
 */
export function planSheet({ width, height, seed = 1, pane = 62, stretch = 2.1, loose = .95, bow = .05, relief = 1, tone = 0, lead = 1.6 }) {
  const of = (i, j, k) => hash(i, j, seed * 31 + k), wide = pane * stretch, cols = Math.ceil(width / wide / 2) + 2, rows = Math.ceil(height / pane / 2) + 2, cells = [];
  for (let j = -rows; j <= rows; j++) for (let i = -cols; i <= cols; i++) cells.push({ i, j, at: [i + (j & 1) * .5 + (of(i, j, 1) - .5) * loose, j + (of(i, j, 2) - .5) * loose] });
  const put = ([x, y]) => [width / 2 + x * wide, height / 2 + y * pane], a = cols + 1, b = rows + 1, outline = [[-a, -b], [a, -b], [a, b], [-a, b]];
  const near = cells.map(({ at }) => cells.filter((c) => far(c.at, at) < 3.2).map((c) => c.at)), sites = cells.map((c) => c.at);
  const rings = tidy(sites.map((site, n) => near[n].reduce((cell, other) => (other === site ? cell : nearer(cell, site, other)), outline)), .16, ([x, y]) => +(Math.abs(Math.abs(x) - a) < 1e-6 || Math.abs(Math.abs(y) - b) < 1e-6));
  const lines = [], panes = [], drawn = new Set(), name = ([x, y]) => `${x.toFixed(4)},${y.toFixed(4)}`;
  const view = [[0, 0], [width, 0], [width, height], [0, height]], seen = (points) => points.some(([x]) => x > -4) && points.some(([x]) => x < width + 4) && points.some(([, y]) => y > -4) && points.some(([, y]) => y < height + 4);
  for (const ring of rings) ring.forEach((p, n) => {
    const [s, t] = [p, ring[(n + 1) % ring.length]].sort((u, v) => u[0] - v[0] || u[1] - v[1]), key = `${name(s)} ${name(t)}`;
    if (drawn.has(key)) return;
    drawn.add(key);
    const [x0, y0] = put(s), [x1, y1] = put(t), k = (hash(Math.round(s[0] * 64), Math.round(s[1] * 64 + t[1] * 32), seed) - .5) * 4 * bow, mx = (x0 + x1) / 2 - (y1 - y0) * k, my = (y0 + y1) / 2 + (x1 - x0) * k;
    const points = Array.from({ length: 13 }, (_, m) => { const u = m / 12, v = 1 - u; return [v * v * x0 + 2 * u * v * mx + u * u * x1, v * v * y0 + 2 * u * v * my + u * u * y1]; });
    if (seen(points)) lines.push({ points, half: lead / 2, sunk: 1 });
  });
  const size = Math.sqrt(wide * pane);
  for (const ring of rings) { // each pane is found by a spot in the part of it that shows
    const shape = ring.map(put), part = view.reduce((rest, p, n) => { const q = view[(n + 1) % 4], nx = q[1] - p[1], ny = p[0] - q[0]; return nearer(rest, [p[0] - nx, p[1] - ny], [p[0] + nx, p[1] + ny]); }, shape);
    if (part.length < 3) continue;
    const [x, y] = centre(part), [cx, cy] = centre(shape), key = [Math.round(cx - width / 2), Math.round(cy - height / 2)], pick = hash(key[0], key[1], seed + 11);
    panes.push({ kind: PANE.GRAIN, x, y, cx, cy, size, shade: pick < .5 ? 0 : pick < .8 ? 1 : 2, tone: clamp(.47 + tone * .5 + (hash(key[0], key[1], seed + 12) - .5) * .3 * relief, 0, 1), turn: (hash(key[0], key[1], seed + 13) - .5) * 1.1, u: hash(key[0], key[1], seed + 14) * 400, v: hash(key[0], key[1], seed + 15) * 400 });
  }
  return { width, height, seed, lead, corner: 1, bare: true, lines, panes, star: { arm: 0, notch: 0 }, counts: { cells: panes.length } };
}
