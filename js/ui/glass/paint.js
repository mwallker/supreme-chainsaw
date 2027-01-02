// Paints the plan of a stained-glass frame into pixels. Uses no canvas, so that the same seed gives the same picture everywhere.
//
// The lead is a field of distances: every line adds to it, and the sharp corners between lines fill up as with solder; where lines run on along each other nothing is added. Each spot is lit as part of
// the line it lies on, so crossing lines stay apart to the eye. The panes are found by filling the space between the lines, so any plan works, and each pane is cut from its own
// place in the glass.
import { hash, mulberry32, vnoise } from '../../rng.js';
import { PANE } from './plan.js';

const rgb = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

export const COLORS = Object.freeze({
  lead: ['#4f463d', '#978b7e', '#c6beb5', '#dcd6cf', '#fffdf8'],
  opal: '#ebeefc', sky: '#d2e6ff', lilac: '#e4def4', blush: '#f8e6ec', cream: '#fff6d8', glint: '#ffffff', opalEdge: '#aaa6bd',
  blue: ['#2740dc', '#2f62f4', '#4288fb', '#5cb0fe', '#94e2ff'], blueEdge: '#16246e',
  star: ['#1a2fc0', '#2458e6', '#4a9cfa', '#86dcff', '#d2ffff'],
  field: '#fefdfe', fieldShade: '#d9d9ea',
});
/** The same workshop at night: smoked glass in pewter. Replaces what it names in COLORS. */
export const NIGHT = Object.freeze({
  lead: ['#0c0d14', '#33363f', '#62666f', '#8f949c', '#e2e6ea'],
  opal: '#2c3350', sky: '#3b4a74', lilac: '#3d3557', blush: '#4a3850', cream: '#57506a', glint: '#7f8fb8', opalEdge: '#0d1020',
  field: '#171b2b', fieldShade: '#0c0f1a',
});
/** How light a tinted pane is from its deepest to its brightest, and how much of its color that has. */
const DEPTHS = { day: { light: [.64, .76, .855, .925, .975], color: [1.05, .95, .7, .42, .18] }, night: { light: [.23, .34, .46, .59, .74], color: [.8, 1.05, 1.15, 1.1, .85] } };

/** The five steps from deep to bright of glass in any color, `#rrggbb`. `lift` brings dark glass that much of the way to the pale kind. Worked out in OKLCH, where equal steps look equal, so that all colors make one set. */
export function depthsOf(tint, dark, vivid = 1, turn = 0, lift = 0) {
  const line = (v) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4), [r, g, b] = rgb(tint).map((v) => line(v / 255));
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, B = .0259040371 * l + .7827717662 * m - .808675766 * s, between = (what) => DEPTHS.night[what].map((v, i) => v + (DEPTHS.day[what][i] - v) * (dark ? lift : 1)), light = between('light'), color = between('color');
  const chroma = Math.hypot(A, B) * vivid, hue = Math.atan2(B, A), yellow = Math.exp(-(((hue - 1.87) / .42) ** 2)), pale = (.2104542553 * l + .793617785 * m - .0040720468 * s - .75) * .3;
  return light.map((usual, i) => {
    const deep = 1 - i / 4, L = usual + (pale + yellow * .07 * deep) * Math.min(1, (.985 - usual) / .1), turned = hue - yellow * (dark ? .65 : .4) * deep + turn; // yellow gets amber in the shade: darker, it would be olive
    const A = Math.cos(turned) * chroma, B = Math.sin(turned) * chroma;
    const mixed = (part) => { // back to red, green and blue, with `part` of the color
      const x = A * color[i] * part, y = B * color[i] * part, p = (L + .3963377774 * x + .2158037573 * y) ** 3, q = (L - .1055613458 * x - .0638541728 * y) ** 3, t = (L - .0894841775 * x - 1.291485548 * y) ** 3;
      return [4.0767416621 * p - 3.3077115913 * q + .2309699292 * t, -1.2684380046 * p + 2.6097574011 * q - .3413193965 * t, -.0041960863 * p - .7034186147 * q + 1.707614701 * t];
    };
    let part = 1; // as much of it as a screen can show
    while (part > 0 && mixed(part).some((v) => v < -.001 || v > 1.001)) part -= .05;
    return `#${mixed(part).map((v) => Math.round(255 * clamp(v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055)).toString(16).padStart(2, '0')).join('')}`;
  });
}

/** Colours along a ramp as one flat table, which is quicker to read than to mix. */
function ramp(list, size = 256) {
  const stops = list.map(rgb), out = new Float32Array(size * 3);
  for (let i = 0; i < size; i++) {
    const t = i / (size - 1) * (stops.length - 1), k = Math.min(stops.length - 2, Math.floor(t));
    for (let c = 0; c < 3; c++) out[i * 3 + c] = stops[k][c] + (stops[k + 1][c] - stops[k][c]) * (t - k);
  }
  return out;
}

const SIDE = 256;
/** The grain of the last glass: slots of one kind differ in color only. */
let lastGlass = null;
/** A square of cloudy noise that repeats without a seam, spread over 0 to 1. */
function clouds(rand, cells, octaves) {
  const sum = new Float32Array(SIDE * SIDE);
  for (let o = 0, n = cells, amp = 1; o < octaves; o++, n *= 2, amp *= .55) {
    const grid = Float32Array.from({ length: n * n }, () => rand());
    for (let y = 0; y < SIDE; y++) {
      const v = y / SIDE * n, j = Math.floor(v), fy = v - j, sy = fy * fy * (3 - 2 * fy), a = j * n, b = (j + 1) % n * n;
      for (let x = 0; x < SIDE; x++) {
        const u = x / SIDE * n, i = Math.floor(u), fx = u - i, sx = fx * fx * (3 - 2 * fx), i2 = (i + 1) % n;
        const p = grid[a + i] + (grid[a + i2] - grid[a + i]) * sx, q = grid[b + i] + (grid[b + i2] - grid[b + i]) * sx;
        sum[y * SIDE + x] += (p + (q - p) * sy) * amp;
      }
    }
  }
  const order = Float32Array.from(sum).sort(), lo = order[Math.floor(order.length * .01)], hi = order[Math.floor(order.length * .99)];
  return sum.map((v) => clamp((v - lo) / (hi - lo)));
}
function look(map, u, v) {
  const x = Math.floor(u), y = Math.floor(v), fx = u - x, fy = v - y, a = (y & 255) << 8, b = (y + 1 & 255) << 8, i = x & 255, k = x + 1 & 255;
  const p = map[a + i] + (map[a + k] - map[a + i]) * fx, q = map[b + i] + (map[b + k] - map[b + i]) * fx;
  return p + (q - p) * fy;
}

/**
 * The direction of a line at each of its points, as x, y in turn, so that light turns gradually along a curve made of short pieces. Both are 0 at its
 * ends and where it breaks. Beside a long straight piece the direction is that of the piece.
 */
function directions(points) {
  const out = new Float64Array(points.length * 2);
  for (let i = 1; i < points.length - 1; i++) {
    const ax = points[i][0] - points[i - 1][0], ay = points[i][1] - points[i - 1][1], bx = points[i + 1][0] - points[i][0], by = points[i + 1][1] - points[i][1];
    const a = Math.hypot(ax, ay) || 1, b = Math.hypot(bx, by) || 1;
    if ((ax * bx + ay * by) / (a * b) < .9) continue;
    const part = a > b * 6 ? 0 : b > a * 6 ? 1 : a / (a + b), x = ax / a * (1 - part) + bx / b * part, y = ay / a * (1 - part) + by / b * part, len = Math.hypot(x, y);
    out[i * 2] = x / len; out[i * 2 + 1] = y / len;
  }
  return out;
}

/** Which pane every spot belongs to: fills the space between the lines on a coarse grid. */
function findPanes(plan, ratio) {
  const { width, height, lines } = plan, s = plan.sharp ?? Math.min(4, Math.max(Math.ceil(ratio), Math.round(700 / Math.min(width, height)))), w = Math.ceil(width * s), h = Math.ceil(height * s);
  const ids = new Int32Array(w * h).fill(-1), near = .75;
  for (const { points } of lines) for (let i = 1; i < points.length; i++) {
    const ax = points[i - 1][0] * s, ay = points[i - 1][1] * s, dx = points[i][0] * s - ax, dy = points[i][1] * s - ay, len = dx * dx + dy * dy || 1;
    const x0 = Math.max(0, Math.floor(Math.min(ax, ax + dx) - 1)), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, ax + dx) + 1));
    for (let y = Math.max(0, Math.floor(Math.min(ay, ay + dy) - 1)), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, ay + dy) + 1)); y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + .5 - ax, py = y + .5 - ay, t = clamp((px * dx + py * dy) / len), qx = px - dx * t, qy = py - dy * t;
      if (qx * qx + qy * qy < near * near) ids[y * w + x] = -2;
    }
  }
  const panes = [], stack = [];
  const fill = (start, kind, spot) => {
    const id = panes.length;
    let sumX = 0, sumY = 0, n = 0;
    stack.push(start); ids[start] = id;
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i - x) / w;
      sumX += x; sumY += y; n++;
      if (x > 0 && ids[i - 1] === -1) { ids[i - 1] = id; stack.push(i - 1); }
      if (x < w - 1 && ids[i + 1] === -1) { ids[i + 1] = id; stack.push(i + 1); }
      if (y > 0 && ids[i - w] === -1) { ids[i - w] = id; stack.push(i - w); }
      if (y < h - 1 && ids[i + w] === -1) { ids[i + w] = id; stack.push(i + w); }
    }
    panes.push({ ...spot, kind, x: spot?.x ?? sumX / n / s, y: spot?.y ?? sumY / n / s });
  };
  // the field first: a spot that lands in it by mistake must not dye it
  for (const spot of [...plan.panes].sort((a, b) => (b.kind === PANE.FIELD) - (a.kind === PANE.FIELD))) {
    const i = Math.min(h - 1, Math.floor(spot.y * s)) * w + Math.min(w - 1, Math.floor(spot.x * s));
    if (ids[i] === -1) fill(i, spot.kind, spot);
  }
  for (let i = 0; i < ids.length; i++) if (ids[i] === -1) fill(i, plan.bare ? PANE.GRAIN : PANE.OPAL, plan.bare ? { ...plan.panes[0], x: undefined, y: undefined } : null);
  return { ids, panes, w, h, s };
}

const TILE = 64;
/** How far the lead shades the glass beside it, in widths of the lead. */
const SHADE = 2;

/**
 * The picture of a plan: `{ width, height, data }` with RGBA like an ImageData. `ratio` is device pixels per unit. `texture` is the strength of the
 * clouds and flecks in the glass, 1 as in the reference. `field` is how solid the middle is, from 0 to 1, `fade` how much of that it loses
 * towards its centre, and `wash` how much blue runs into it from its short sides. `tint` is the color of tinted panes and `vivid` how much of it they keep, `dark` takes the glass and lead of NIGHT,
 * and `colors` replaces some of COLORS. `lift` makes dark tinted glass lighter, 0 to 1. `facets` cuts tinted panes into flat planes, so that their tone changes in steps instead of gradually, and `grain`
 * is a fine grain as of paint on them; both are 0 to 1 and more.
 */
export function paintGlass(plan, { ratio = 1, texture = 1, field = 1, fade = 0, wash = 0, tint = '#e9dcc4', vivid = 1, dark = false, lift = 0, facets = 0, grain = 0, colors = {} } = {}) {
  const { width, height, lead: l, lines, star, corner } = plan, W = Math.round(width * ratio), H = Math.round(height * ratio), out = new Uint8ClampedArray(W * H * 4);
  const C = { ...COLORS, ...(dark && NIGHT), tint: depthsOf(tint, dark, vivid, 0, lift), ...colors }, tints = ramp(C.tint), tintEdge = rgb(C.tint[0]).map((v) => v * (dark ? .3 : .62)), metal = ramp(C.lead), blues = ramp(C.blue), gem = ramp(C.star);
  const [opal, sky, lilac, blush, cream, glint, opalEdge, blueEdge, plain, plainShade] = [C.opal, C.sky, C.lilac, C.blush, C.cream, C.glint, C.opalEdge, C.blueEdge, C.field, C.fieldShade].map(rgb);
  const shades = plan.bare ? [[.82, 0], [.42, .04], [.34, .3]].map(([part, turn]) => ramp(depthsOf(tint, dark, vivid * part, turn))) : null; // the color itself, a dull one and one aslant of it
  const { ids, panes, w: iw, h: ih, s: is } = findPanes(plan, ratio);
  if (lastGlass?.seed !== plan.seed) { const rand = mulberry32(plan.seed ^ 0x51a55); lastGlass = { seed: plan.seed, soft: clouds(rand, 4, 4), broad: clouds(rand, 4, 3), dabs: clouds(rand, 20, 2) }; }
  const { soft, broad, dabs } = lastGlass;
  const unit = (plan.grit ?? l) / 7; // the grain of the glass goes with the lead
  for (const p of panes) { // each pane is another piece of glass: its own tint, place and direction
    const u = p.x / width * 9, v = p.y / height * 11;
    p.tint = vnoise(u, v, plan.seed + 5); p.pale = vnoise(u, v, plan.seed + 6);
    p.u = vnoise(u, v, plan.seed + 7) * SIDE * 3; p.v = vnoise(u, v, plan.seed + 8) * SIDE * 3;
    const turn = vnoise(u, v, plan.seed + 9) * 6.3; p.cos = Math.cos(turn); p.sin = Math.sin(turn);
  }

  // The lead by tile, so that empty ones cost nothing.
  const far = l * SHADE, k = 11 / l, tw = Math.ceil(W / TILE), th = Math.ceil(H / TILE), bins = Array.from({ length: tw * th }, () => new Map());
  lines.forEach(({ points }, id) => {
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1], [bx, by] = points[i], cut = (v, n) => Math.min(n - 1, Math.max(0, Math.floor(v * ratio / TILE)));
      for (let ty = cut(Math.min(ay, by) - far - l, th); ty <= cut(Math.max(ay, by) + far + l, th); ty++) for (let tx = cut(Math.min(ax, bx) - far - l, tw); tx <= cut(Math.max(ax, bx) + far + l, tw); tx++) {
        const bin = bins[ty * tw + tx]; if (!bin.has(id)) bin.set(id, []);
        bin.get(id).push(i);
      }
    }
  });

  const ways = lines.map(({ points }) => directions(points));
  const clear = Math.max(2 / ratio, l * .5), SS = l * ratio < 14 ? 2 : 1, n = TILE * SS, step = 1 / (ratio * SS);
  const sum = new Float64Array(n * n), own = new Float32Array(n * n), best = new Float32Array(n * n), bestT = new Float32Array(n * n), bestX = new Float32Array(n * n), bestY = new Float32Array(n * n), bestS = new Float32Array(n * n), bestL = new Float32Array(n * n), ownX = new Float32Array(n * n), ownY = new Float32Array(n * n), ownW = new Float32Array(n * n);
  const lx = .07, ly = -.997; // the light comes from above, and hardly from the right
  const col = [0, 0, 0, 0];
  const mix = (c, t) => { col[0] += (c[0] - col[0]) * t; col[1] += (c[1] - col[1]) * t; col[2] += (c[2] - col[2]) * t; };
  const from = (table, t) => { const i = Math.round(clamp(t) * 255) * 3; col[0] = table[i]; col[1] = table[i + 1]; col[2] = table[i + 2]; };

  const PLANES = 5.2, LONG = 1.5; // planes across a square, and how much longer than wide they are along the rising diagonal
  /** How light a tinted pane is at a spot, given in shares of the square: it lies a little aslant, so it is lighter on one side, and the middle of the square is the lightest. */
  const slope = (p, px, py) => p.tone + ((px * width - p.x) * p.cos + (py * height - p.y) * p.sin) / p.size * .16 + (Math.exp(-((px - .5) ** 2 + (py - .46) ** 2) * 7) - .45) * p.glow * (dark ? .26 : .16);
  /** The same in flat planes (Voronoi again, only finer): each is as light as the pane is in its middle, and one of four steps lighter or darker. */
  function planes(p, px, py) {
    const u = (px - py) / Math.SQRT2 / LONG * PLANES + p.u, v = (px + py) / Math.SQRT2 * PLANES + p.v, i0 = Math.floor(u), j0 = Math.floor(v);
    let d1 = Infinity, d2 = Infinity, u1 = 0, v1 = 0, u2 = 0, v2 = 0, s1 = 0, s2 = 0;
    for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) {
      const a = i + .5 + (hash(i, j, 3) - .5) * .95, b = j + .5 + (hash(i, j, 4) - .5) * .95, d = (a - u) ** 2 + (b - v) ** 2;
      if (d < d1) { d2 = d1; u2 = u1; v2 = v1; s2 = s1; d1 = d; u1 = a; v1 = b; s1 = hash(i, j, 5); } else if (d < d2) { d2 = d; u2 = a; v2 = b; s2 = hash(i, j, 5); }
    }
    const at = (a, b, s) => { const m = (a - p.u) * LONG / PLANES, n = (b - p.v) / PLANES; return slope(p, (m + n) / Math.SQRT2, (n - m) / Math.SQRT2) + (Math.floor(s * 4) / 3 - .5) * .16 * facets; };
    const off = (d2 - d1) / (2 * Math.hypot(u2 - u1, v2 - v1) || 1) / PLANES * width * ratio, one = at(u1, v1, s1); // pixels to the next plane
    return off < .6 ? one + (at(u2, v2, s2) - one) * (.5 - off / 1.2) : one;
  }

  /** Colour of the glass at a spot, `gap` away from the lead. `lit` is -1 where lead stands between the spot and the light. */
  function glass(p, x, y, gap, lit, sunk) {
    const gx = (x / unit * p.cos - y / unit * p.sin) + p.u, gy = (x / unit * p.sin + y / unit * p.cos) + p.v;
    col[3] = 1;
    if (p.kind === PANE.FIELD) {
      col[0] = plain[0]; col[1] = plain[1]; col[2] = plain[2];
      mix(plainShade, .05 * texture * look(broad, x / unit * .35, y / unit * .35) + .3 * Math.exp(-gap / (l * .5)) * (.6 - .4 * lit));
      const along = width > height ? Math.min(x, width - x) / height : Math.min(y, height - y) / width;
      if (wash) mix(sky, clamp(wash * (1 - smooth(.2, 2.2, along)) * (.8 + .4 * texture * (look(broad, x / unit * .6, y / unit * .6) - .5))));
      const mx = Math.abs(x / width * 2 - 1), my = Math.abs(y / height * 2 - 1);
      col[3] = field * (1 - fade * (1 - smooth(.35, .85, Math.max(mx, my))));
      return;
    }
    if (p.kind === PANE.BLUE || p.kind === PANE.DROP) {
      const cloud = look(soft, gx * 2, gy * 2), dab = look(dabs, gx * 2.4, gy * 2.4);
      let t;
      if (p.kind === PANE.DROP) t = .62 + .3 * Math.exp(-(((x - p.x) ** 2 + (y - p.y) ** 2) / (l * l * 1.3))) - .12 * clamp((Math.abs(y - p.y) + Math.abs(x - p.x)) / (l * 6));
      else t = .24 + .5 * smooth(0, corner * .5, Math.min(x, width - x, y, height - y)) + .1 * p.tint;
      from(blues, t + ((cloud - .5) * .56 + (dab - .5) * .24) * texture);
      mix(blueEdge, .75 * Math.exp(-gap / (l * .13)) + .12 * Math.exp(-gap / (l * .6)) * (.8 - .5 * lit));
      return;
    }
    if (p.kind === PANE.GRAIN) { // brushed: long wavy strokes that follow a direction of the pane, with fine bright hairs in them
      const dx = x - p.cx, dy = y - p.cy, c = Math.cos(p.turn), s = Math.sin(p.turn), along = (dx * c + dy * s) + p.u, across = (dy * c - dx * s) + p.v;
      const sway = (look(broad, along * .9, across * .9) - .5) * 26, stroke = look(soft, along * .8, across * 6 + sway * 2.2), hair = look(dabs, along * 1.1, across * 12 + sway * 5), cloud = look(broad, along * 1.6 + 70, across * 1.6);
      const rim = Math.min(1, (dx * dx / (width * width * .04 + p.size * p.size) + dy * dy / (p.size * p.size * .3)));
      from(shades[p.shade], p.tone + ((cloud - .5) * .26 + (stroke - .5) * .17 + (hair - .5) * .1) * texture - rim * .12);
      mix(shades[p.shade].subarray(255 * 3), .15 * texture * smooth(.62, 1, hair) * smooth(.45, .9, cloud));
      mix(tintEdge, .5 * Math.exp(-gap / (l * .7)));
      return;
    }
    if (p.kind === PANE.TINT) {
      const px = x / width, py = y / height;
      const cloud = look(soft, px * 90 + p.u, py * 90 + p.v), dab = look(dabs, (px * p.cos - py * p.sin) * 110 + p.u, (px * p.sin + py * p.cos) * 34 + p.v);
      from(tints, (facets ? planes(p, px, py) : slope(p, px, py)) + ((cloud - .5) * .24 + (dab - .5) * .16) * texture + (grain ? (look(dabs, x * 7 + p.v, y * 7 + p.u) + look(dabs, x * 15, y * 11) - 1) * .11 * grain : 0));
      const seen = 1 - .9 * sunk; // a groove has its own light and shade
      mix(glint, seen * (dark ? .16 : .4) * Math.exp(-(((gap - l * .3) / (l * .2)) ** 2)) * clamp(.25 - lit)); // the edge of the glass catches the light below the lead
      mix(tintEdge, seen * (dark ? .75 : .5) * Math.exp(-gap / (l * .16)) + seen * .16 * Math.exp(-gap / (l * .7)) * (.6 + .4 * lit));
      return;
    }
    // opal: milky, with small drifts of sky and lilac, and flecks of cream and rose that gather here and there
    const drift = look(broad, gx * 1.7, gy * 1.7), cloud = look(soft, gx * 2.2 + 90, gy * 2.2), heart = look(broad, gx * .9 + 40, gy * .9 + 130);
    const dab = look(dabs, gx * 2, gy * 2), dab2 = look(dabs, gx * 2 + 101, gy * 2 + 57), dab3 = look(dabs, gx * 2.3 + 31, gy * 2.3 + 171), deep = smooth(l * .1, l * 1.6, gap);
    col[0] = opal[0]; col[1] = opal[1]; col[2] = opal[2];
    mix(lilac, clamp((.35 + p.tint * .4) * smooth(.4, .85, drift) * texture));
    mix(sky, clamp((.75 - p.tint * .4) * smooth(.45, .85, cloud) * texture));
    mix(glint, clamp((.3 + p.pale * .3) * smooth(.25, .85, heart) * deep * texture));
    const gather = (.3 + .7 * smooth(.3, .85, heart)) * deep * texture;
    mix(blush, clamp(.8 * gather * smooth(.4, 1, dab2)));
    mix(sky, clamp(.75 * gather * smooth(.45, 1, dab3)));
    mix(cream, clamp(.9 * gather * smooth(.42, .95, dab)));
    mix(glint, clamp(.7 * gather * smooth(.6, 1, (dab + dab3) * .62)));
    mix(opalEdge, .5 * Math.exp(-gap / (l * .16)) + .1 * Math.exp(-gap / (l * .7)) * (1 - lit));
  }
  /** Colour of the lead, `tone` lighter or darker than usual: `t` runs from its spine, 0, to its edge, 1. Lit from above, with a groove and a lip on the side in the shade. */
  function came(t, lit, grain, tone) {
    const up = lit > 0 ? lit ** .5 : 0, down = lit < 0 ? (-lit) ** .5 : 0; // even upright lead has a lighter side
    let v = .7 + up * .34 * smooth(.02, .3, t) - down * .14 * smooth(0, .3, t);
    v -= (.46 * down + .03) * Math.exp(-(((t - .4) / .13) ** 2));
    v += .16 * down * Math.exp(-(((t - .7) / .11) ** 2));
    v -= (.62 - .12 * up) * smooth(.8, 1, t) * (1 - .6 * smooth(1, 1.4, t)); // past its edge there is only solder
    from(metal, v + tone + (grain - .5) * .14); col[3] = 1;
  }
  /** A line sunk into tinted glass: over what the lead would be lies a groove, dark on the side of the light and with a bright lip on the other. `t` as in came(), `x` and `y` point away from the line. */
  function groove(t, x, y, sunk) {
    const s = -Math.min(1, t) * Math.max(-1, Math.min(1, (x * -.5 + y * -.866) * 2.5)), i = Math.round(255 * (dark ? .2 + .15 * lift : .16)) * 3, j = Math.round(255 * (dark ? .82 - .15 * lift : 1)) * 3, k = smooth(-.45, .6, s) * (plan.bare ? .34 : 1), deep = plan.bare ? .5 : dark ? .86 : .95; // in a sheet they are old bronze, and nearly dark
    const [r, g, b] = col;
    for (let c = 0; c < 3; c++) col[c] = tints[i + c] * deep + (tints[j + c] - tints[i + c] * deep) * k;
    col[0] += (r - col[0]) * (1 - sunk); col[1] += (g - col[1]) * (1 - sunk); col[2] += (b - col[2]) * (1 - sunk);
  }
  /** The star: a cut gem in a mount of lead that slopes down to it. */
  function jewel(p, x, y, gap, lit, grain) {
    const dx = x - p.x, dy = y - p.y, ax = Math.abs(dx), ay = Math.abs(dy), long = Math.max(ax, ay), thin = Math.min(ax, ay), { arm, notch } = star;
    // the outline of one facet runs from the tip (arm, 0) to the notch (notch, notch)
    const edge = ((arm - long) * notch - thin * (arm - notch)) / Math.hypot(notch, arm - notch), t = clamp(Math.hypot(dx, dy) / arm);
    col[3] = 1;
    const inside = clamp(.5 + edge / step);
    if (inside > 0) {
      const facing = (ax > ay ? -Math.sign(dy) : Math.sign(dx) * .6) * smooth(0, .12, thin / arm);
      from(gem, 1 - 1.12 * t ** .95 + facing * .09);
      const thick = arm * .026, ray = Math.exp(-((thin / thick) ** 2)) * (.95 - t * .7), across = Math.exp(-(((ax - ay) / (thick * 1.3)) ** 2)) * .6;
      mix(glint, clamp(Math.max(ray, across) + .7 * Math.exp(-((t / .07) ** 2))));
      mix(blueEdge, .75 * Math.exp(-Math.max(0, edge) / (l * .11)));
      if (inside === 1) return;
    }
    const [r, g, b] = col;
    // The mount falls towards the gem, so its upper half is in the shade and its lower half catches the light.
    const out = Math.max(0, -edge), slope = (dx * -lx + dy * -ly) / (Math.hypot(dx, dy) || 1);
    let v = .74 + slope * .24 - (grain - .5) * .1 - .5 * Math.exp(-out / (l * .12));
    const ridge = Math.exp(-(((ax - ay) / (l * .13)) ** 2)) * smooth(0, l * .3, out);
    v += ridge * .22 - .16 * Math.exp(-((((ax - ay) * Math.sign(dx) - l * .3) / (l * .13)) ** 2)) * smooth(0, l * .3, out);
    v -= .18 * Math.exp(-gap / (l * .15)) * (lit < 0 ? 1 : .3);
    from(metal, v);
    col[0] += (r - col[0]) * inside; col[1] += (g - col[1]) * inside; col[2] += (b - col[2]) * inside;
  }

  const paneAt = (x, y) => panes[ids[Math.min(ih - 1, Math.floor(y * is)) * iw + Math.min(iw - 1, Math.floor(x * is))]] || panes[0]; // what lies under lead is not seen
  for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
    const bin = bins[ty * tw + tx], ox = tx * TILE, oy = ty * TILE, x0 = ox / ratio, y0 = oy / ratio, many = bin.size > 0, ss = many ? SS : 1, st = many ? step : 1 / ratio, m = TILE * ss;
    const right = Math.min(TILE, W - ox), bottom = Math.min(TILE, H - oy);
    if (many) { sum.fill(0); best.fill(Infinity); }
    for (const [id, parts] of bin) {
      const { points, half, sunk = 0, tone = 0 } = lines[id], even = typeof half === 'number', way = ways[id];
      own.fill(Infinity); // how far outside of this line
      let ax0 = m, ax1 = -1, ay0 = m, ay1 = -1;
      for (const i of parts) {
        const thick = even ? half : half[i - 1], more = even ? 0 : half[i] - thick, reach = far + Math.max(thick, thick + more);
        const [ax, ay] = points[i - 1], dx = points[i][0] - ax, dy = points[i][1] - ay, len = dx * dx + dy * dy || 1, long = Math.sqrt(len);
        const fx = way[i * 2 - 2], fy = way[i * 2 - 1], gx = way[i * 2], gy = way[i * 2 + 1], ux = dx / long, uy = dy / long, bendy = fx || fy, on = gx || gy;
        const sx0 = Math.max(0, Math.floor((Math.min(ax, ax + dx) - reach - x0) / st)), sx1 = Math.min(right * ss - 1, Math.ceil((Math.max(ax, ax + dx) + reach - x0) / st));
        const sy0 = Math.max(0, Math.floor((Math.min(ay, ay + dy) - reach - y0) / st)), sy1 = Math.min(bottom * ss - 1, Math.ceil((Math.max(ay, ay + dy) + reach - y0) / st));
        ax0 = Math.min(ax0, sx0); ax1 = Math.max(ax1, sx1); ay0 = Math.min(ay0, sy0); ay1 = Math.max(ay1, sy1);
        const lean = dy ? dx / dy : 0, wide = dy ? reach * Math.sqrt(1 + lean * lean) : Infinity; // of each row only what lies near the line
        for (let y = sy0; y <= sy1; y++) for (let mid = ax + lean * (y0 + (y + .5) * st - ay) - x0, x = Math.max(sx0, Math.floor((mid - wide) / st)), end = Math.min(sx1, Math.ceil((mid + wide) / st)), o = y * n + x; x <= end; x++, o++) {
          const px = x0 + (x + .5) * st - ax, py = y0 + (y + .5) * st - ay, t = clamp((px * dx + py * dy) / len), qx = px - dx * t, qy = py - dy * t, w = thick + more * t, dd = qx * qx + qy * qy, cap = w + (own[o] < far ? own[o] : far);
          if (dd >= cap * cap) continue;
          const d = Math.sqrt(dd) - w;
          own[o] = d; ownW[o] = w;
          if (t <= 0 && !bendy || t >= 1 && !on) { ownX[o] = qx / (d + w || 1); ownY[o] = qy / (d + w || 1); continue; } // round its end
          const vx = (bendy ? fx : ux) * (1 - t) + (on ? gx : ux) * t, vy = (bendy ? fy : uy) * (1 - t) + (on ? gy : uy) * t, side = px * uy - py * ux < 0 ? -1 : 1;
          ownX[o] = vy * side; ownY[o] = -vx * side;
        }
      }
      for (let y = ay0; y <= ay1; y++) for (let x = ax0, o = y * n + ax0; x <= ax1; x++, o++) {
        const d = own[o];
        if (d > far) continue;
        const add = Math.exp(-k * d), first = best[o] === Infinity, solder = first ? 0 : smooth(0, .35, 1 - ownX[o] * bestX[o] - ownY[o] * bestY[o]); // none where both face the same way
        const over = !first && bestS[o] > 0 !== sunk > 0 && (sunk ? best[o] : d) < 0; // lead lies over a groove
        if (over ? !sunk : d < best[o]) { sum[o] = add + sum[o] * solder; best[o] = d; bestT[o] = 1 + d / ownW[o]; bestX[o] = ownX[o]; bestY[o] = ownY[o]; bestS[o] = sunk; bestL[o] = tone; } else sum[o] += add * solder;
      }
    }
    for (let py = 0; py < bottom; py++) for (let px = 0; px < right; px++) {
      let cr = 0, cg = 0, cb = 0, ca = 0;
      const o0 = py * ss * n + px * ss, looks = ss > 1 && best[o0] > clear ? 1 : ss, mid = looks < ss ? .5 * ss : .5; // away from the lead one look is enough
      for (let sy = 0; sy < looks; sy++) for (let sx = 0; sx < looks; sx++) {
        const qx = px * ss + sx, qy = py * ss + sy, o = qy * n + qx, x = x0 + (qx + mid) * st, y = y0 + (qy + mid) * st;
        const s = many ? sum[o] : 0, gap = s > 0 ? Math.min(far, -Math.log(s) / k) : far, lit = s > 0 ? bestX[o] * lx + bestY[o] * ly : 0;
        const q = paneAt(x, y);
        const sunk = s > 0 ? bestS[o] : 0, cover = many ? clamp(.5 - gap / st) : 0;
        if (cover < 1 && (plan.bare || x > l / 2 && y > l / 2 && x < width - l / 2 && y < height - l / 2)) { // there is no glass outside of the frame
          if (q.kind === PANE.STAR) jewel(q, x, y, gap, lit, look(soft, x / unit * 2, y / unit * 2)); else glass(q, x, y, Math.max(0, gap), lit, sunk);
          const a = (1 - cover) * col[3];
          cr += col[0] * a; cg += col[1] * a; cb += col[2] * a; ca += a;
        }
        if (cover > 0) {
          came(bestT[o], lit, look(soft, x / unit * 2, y / unit * 2), bestL[o]);
          if (sunk) groove(bestT[o], bestX[o], bestY[o], sunk);
          cr += col[0] * cover; cg += col[1] * cover; cb += col[2] * cover; ca += cover;
        }
      }
      if (!ca) continue;
      const i = ((oy + py) * W + ox + px) * 4;
      const speck = ((Math.imul((ox + px) * 73856093 ^ (oy + py) * 19349663, 1274126177) >>> 16 & 255) / 255 - .5) * 1.6 * texture; // keeps pale slopes from showing steps
      out[i] = cr / ca + speck; out[i + 1] = cg / ca + speck; out[i + 2] = cb / ca + speck; out[i + 3] = ca / (looks * looks) * 255;
    }
  }
  return { width: W, height: H, data: out };
}
