// The painted sheets of what statuses leave on a body: charcoal, a surface eaten by acid, mud, bark and froth. Each is cut like a sculpture and baked
// into a small tile that repeats, like the rock in ../rock-face.js. No THREE here: a worker paints them, see sheet-thread.js.
import { mulberry32 } from '../../../rng.js';
import { easel } from '../../buildings/brush.js';
import { paintBark } from '../../trees/painter.js';
import { blur } from '../rock-face.js';

/** How many metres a tile measures on a body of common size, and how many texels. */
export const SPAN = 0.8, SIZE = 512;
/** The layers, in the order of the texture. The shaders know them by these numbers: see status-skin.glsl.js. */
export const SHEETS = ['charcoal', 'eaten', 'mud', 'bark', 'froth'];

const N = SIZE, MASK = N - 1, CELL = SPAN / N, TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), smooth = (a, b, v) => { const u = clamp((v - a) / (b - a)); return u * u * (3 - 2 * u); };

/** Smooth noise from -1 to 1 that repeats after `u` cells across the tile and `v` up it. */
function grid(random, u, v) {
  const cells = Float32Array.from({ length: u * v }, () => random() * 2 - 1);
  return (x, y) => {
    x *= u; y *= v;
    const i = Math.floor(x), j = Math.floor(y), a = ((i % u) + u) % u, b = ((j % v) + v) % v, c = (a + 1) % u, d = (b + 1) % v;
    let s = x - i, t = y - j;
    s = s * s * (3 - 2 * s); t = t * t * (3 - 2 * t);
    return (cells[b * u + a] * (1 - s) + cells[b * u + c] * s) * (1 - t) + (cells[d * u + a] * (1 - s) + cells[d * u + c] * s) * t;
  };
}

const HIT = { edge: 0, x: 0, y: 0, a: 0, b: 0, c: 0 };
/** Pieces that fit together like dried earth, `u` across and `v` up. For a place it tells how far the nearest gap is, where in its piece it lies (both in metres), and three numbers of that piece. */
function pieces(random, u, v, loose) {
  const at = Float32Array.from({ length: u * v * 5 }, () => random()), wide = SPAN / u, high = SPAN / v;
  return (x, y) => {
    x *= u; y *= v;
    const i = Math.floor(x), j = Math.floor(y);
    let best = 9, bx = 0, by = 0, own = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const k = 5 * (((j + b + v) % v) * u + (i + a + u) % u), dx = (i + a + 0.5 + loose * (at[k] - 0.5) - x) * wide, dy = (j + b + 0.5 + loose * (at[k + 1] - 0.5) - y) * high, d = dx * dx + dy * dy;
      if (d < best) { best = d; bx = dx; by = dy; own = k; }
    }
    let edge = 9;
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
      const k = 5 * (((j + b + 2 * v) % v) * u + (i + a + 2 * u) % u), dx = (i + a + 0.5 + loose * (at[k] - 0.5) - x) * wide, dy = (j + b + 0.5 + loose * (at[k + 1] - 0.5) - y) * high, wx = dx - bx, wy = dy - by, l = Math.hypot(wx, wy);
      if (l > 1e-5) edge = Math.min(edge, ((bx + dx) * wx + (by + dy) * wy) / (2 * l));
    }
    HIT.edge = edge; HIT.x = -bx; HIT.y = -by; HIT.a = at[own + 2]; HIT.b = at[own + 3]; HIT.c = at[own + 4];
    return HIT;
  };
}

/** Calls `each(texel, x, y, r)` for all places of an uneven blot: metres from its middle along and across it, and r, which is 1 at its edge. */
function blot(random, cx, cy, long, wide, turn, rough, each) {
  const c = Math.cos(turn), s = Math.sin(turn), far = Math.ceil(Math.max(long, wide) * (1 + rough) / CELL) + 1, p = random() * TAU, q = random() * TAU, ix = Math.round(cx / CELL), iy = Math.round(cy / CELL);
  for (let j = -far; j <= far; j++) for (let i = -far; i <= far; i++) {
    const px = i * CELL, py = j * CELL, x = px * c + py * s, y = py * c - px * s, l = Math.hypot(x / long, y / wide);
    if (l > 1 + rough) continue;
    const a = Math.atan2(y / wide, x / long), r = l / (1 + rough * (0.55 * Math.sin(2 * a + p) + 0.45 * Math.sin(5 * a + q)));
    if (r < 1) each(((iy + j) & MASK) * N + ((ix + i) & MASK), x, y, r);
  }
}
/** The strokes of a dry brush: they differ a little in tone, and stand out so far that they catch the light. `way(texel)` is how a stroke lies. */
function strokes(random, height, tone, count, long, wide, rise, way) {
  for (let n = 0; n < count; n++) {
    const x = random() * SPAN, y = random() * SPAN, k0 = Math.floor(y / CELL) * N + Math.floor(x / CELL), size = 0.6 + 0.8 * random(), up = random() * 2 - 1;
    blot(random, x, y, long * size, wide * size, way(k0) + 0.5 * (random() - 0.5), 0.15, (k, px, py, r) => {
      const much = Math.min(1, 2.2 * (1 - r)) * 0.55;
      tone[k] += (up * (1 + 0.4 * py / (wide * size)) - tone[k]) * much;
      height[k] += rise * up * (1 - r * r);
    });
  }
}

/** Four bytes for each texel: which way the surface leans, to the right and up (128 for not at all), how much light gets there (from a gap to a worn edge), and its tone. */
function bake(height, tone, { lean = 1, deep = 9000, broad = 2200 } = {}) {
  const fine = blur(height, N, 1, 1), near = blur(height, N, 4), far = blur(height, N, 20), data = new Uint8Array(N * N * 4), byte = (v) => Math.max(0, Math.min(255, Math.round(v)));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, dx = lean * (fine[j * N + ((i + 1) & MASK)] - fine[j * N + ((i - 1) & MASK)]) / (2 * CELL), dy = lean * (fine[((j + 1) & MASK) * N + i] - fine[((j - 1) & MASK) * N + i]) / (2 * CELL), l = Math.hypot(dx, dy, 1);
    data[k * 4] = byte(128 - 127 * dx / l); data[k * 4 + 1] = byte(128 - 127 * dy / l);
    data[k * 4 + 2] = byte(128 + deep * (height[k] - near[k]) + broad * (height[k] - far[k]));
    data[k * 4 + 3] = byte(128 + 110 * clamp(tone[k], -1, 1));
  }
  return data;
}
const fields = () => [new Float32Array(N * N), new Float32Array(N * N)];
function fill(each) { for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) each(k, i / N, j / N); }

const PAINT = {
  /** Burnt through: tilted plates with deep gaps, broken up once more by shallow ones. */
  charcoal(random) {
    const [h, tone] = fields(), large = pieces(random, 20, 15, 0.95), small = pieces(random, 52, 40, 0.95), bend = grid(random, 13, 13), turn = grid(random, 13, 13), crumb = grid(random, 90, 90);
    fill((k, x, y) => {
      const wx = x + 0.010 * bend(x, y), wy = y + 0.010 * turn(x, y), { edge, x: px, y: py, a, b, c } = large(wx, wy);
      h[k] = 0.0052 * smooth(0, 0.0065, edge) + 0.0042 * a + (0.24 * (b - 0.5)) * px + (0.24 * (c - 0.5)) * py - 0.0016 * (1 - smooth(0, 0.0016, edge));
      const own = (a + b) - 1, { edge: gap, a: d } = small(wx + 0.004 * turn(y, x), wy);
      h[k] += 0.0013 * smooth(0, 0.0026, gap) + 0.0008 * d + 0.0003 * crumb(x, y);
      tone[k] = 0.65 * own + 0.35 * (d * 2 - 1);
    });
    strokes(random, h, tone, 900, 0.012, 0.0035, 0.0002, () => 1.4);
    return bake(h, tone, { lean: 1.1, deep: 15000, broad: 9000 });
  },
  /** Eaten by acid: bowls of all sizes that cut into each other, each with a thin lip. */
  eaten(random) {
    const [h, tone] = fields(), broad = grid(random, 7, 7), fine = grid(random, 60, 60);
    fill((k, x, y) => { h[k] = 0.003 * broad(x, y) + 0.0005 * fine(x, y); tone[k] = 0.5 * broad(y, x); });
    for (const [count, from, to, depth] of [[95, 0.020, 0.046, 0.26], [650, 0.006, 0.016, 0.40], [2600, 0.0022, 0.006, 0.50]]) for (let n = 0; n < count; n++) {
      const x = random() * SPAN, y = random() * SPAN, r = from + (to - from) * random() ** 2, k0 = Math.floor(y / CELL) * N + Math.floor(x / CELL), floor = h[k0], shade = random() * 1.4 - 1;
      blot(random, x, y, r * (1 + 0.5 * random()), r, random() * TAU, 0.22, (k, px, py, d) => {
        // Steep at the rim, flat at the bottom, and a lip that was left standing.
        const bowl = floor - depth * r * (1 - smooth(0.42, 0.86, d)) + 0.10 * r * smooth(0.72, 0.90, d) * (1 - smooth(0.92, 1, d));
        const much = 1 - smooth(0.90, 1, d);
        h[k] += (Math.min(bowl, h[k] + 0.10 * r) - h[k]) * much;
        if (d < 0.8) tone[k] += (shade - tone[k]) * 0.6;
      });
    }
    strokes(random, h, tone, 700, 0.010, 0.003, 0.00015, () => random() * TAU);
    return bake(h, tone, { lean: 0.9, deep: 9000, broad: 4200 });
  },
  /** Thick mud: round clots pressed into each other, smeared by hand and foot, with small stones and bits of straw in it. */
  mud(random) {
    const [h, tone] = fields(), broad = grid(random, 5, 5), mid = grid(random, 14, 14), flow = grid(random, 4, 4);
    fill((k, x, y) => { h[k] = 0.006 * broad(x, y) + 0.0024 * mid(x, y); tone[k] = 0.55 * broad(y, x); });
    for (const [count, from, to, rise] of [[90, 0.022, 0.050, 0.24], [420, 0.007, 0.018, 0.34]]) for (let n = 0; n < count; n++) {
      const x = random() * SPAN, y = random() * SPAN, r = from + (to - from) * random() ** 1.5, k0 = Math.floor(y / CELL) * N + Math.floor(x / CELL), base = h[k0], shade = random() * 1.2 - 0.6;
      blot(random, x, y, r * (1.1 + 0.9 * random()), r, 1.2 * flow(x / SPAN, y / SPAN), 0.09, (k, px, py, d) => {
        const dome = base - 0.10 * r + rise * r * Math.sqrt(1 - d * d), over = dome - h[k];
        if (over > -0.0012) { h[k] += Math.max(0, over) + 0.0006 * smooth(-0.0012, 0, over); tone[k] += (shade - tone[k]) * 0.55 * smooth(-0.0012, 0.002, over); }
      });
    }
    // Smears: a furrow between two ridges.
    for (let n = 0; n < 120; n++) {
      const x = random() * SPAN, y = random() * SPAN, wide = 0.005 + 0.007 * random();
      blot(random, x, y, wide * (4 + 4 * random()), wide, 1.6 * flow(x / SPAN, y / SPAN) + 0.4 * (random() - 0.5), 0.12, (k, px, py, d) => { const v = py / wide; h[k] += (1 - d) * wide * (0.5 * v * v - 0.16); });
    }
    strokes(random, h, tone, 1500, 0.017, 0.0045, 0.0004, (k) => 1.6 * flow((k & MASK) / N, Math.floor(k / N) / N));
    for (let n = 0; n < 46; n++) {
      const r = 0.0035 + 0.0055 * random() ** 2, shade = 0.55 + 0.45 * random();
      blot(random, random() * SPAN, random() * SPAN, r * 1.3, r, random() * TAU, 0.16, (k, px, py, d) => { h[k] += 0.55 * r * Math.sqrt(1 - d * d); if (d < 0.93) tone[k] = shade; });
    }
    for (let n = 0; n < 34; n++) blot(random, random() * SPAN, random() * SPAN, 0.010 + 0.014 * random(), 0.0014, random() * TAU, 0.05, (k, px, py, d) => { h[k] += 0.0012 * (1 - d * d); tone[k] = 1; });
    return bake(h, tone, { lean: 1, deep: 8500, broad: 3800 });
  },
  /** The painted bark of the trees. Here the bytes are its colour, and how far it stands out. The tile is twice as long as it is wide. */
  bark() {
    const ctx = easel(N, N), grey = new Float32Array(N * N);
    ctx.scale(1, 0.5);
    paintBark(ctx, 'elm', N, 2 * N);
    const data = new Uint8Array(ctx.getImageData(0, 0, N, N).data.buffer.slice(0));
    for (let k = 0; k < N * N; k++) grey[k] = (0.3 * data[k * 4] + 0.59 * data[k * 4 + 1] + 0.11 * data[k * 4 + 2]) / 255;
    const near = blur(grey, N, 2, 1), far = blur(grey, N, 40);
    for (let k = 0; k < N * N; k++) data[k * 4 + 3] = Math.round(255 * clamp(0.5 + 1.1 * (near[k] - far[k])));
    return data;
  },
  /** Bubbles of different sizes that press against each other. The tone is 1 on the light that each carries, and -1 in the walls between them. */
  froth(random) {
    const [h, tone] = fields(), size = new Float32Array(N * N);
    for (const [count, from, to] of [[620, 0.009, 0.019], [3600, 0.004, 0.009], [14000, 0.0018, 0.0036]]) for (let n = 0; n < count; n++) {
      const r = from + (to - from) * random() ** 1.6;
      blot(random, random() * SPAN, random() * SPAN, r, r, 0, 0.05, (k, px, py, d) => {
        const dome = r * (0.35 + 0.65 * Math.sqrt(1 - d * d)) * 0.8;
        if (dome < h[k] || (size[k] > r * 1.2 && dome < h[k] + 0.4 * size[k])) return;
        h[k] = dome; size[k] = r;
        const crown = 1 - smooth(0.12, 0.34, Math.hypot(px / r + 0.28, py / r - 0.36)), wall = smooth(0.66, 0.94, d);
        tone[k] = Math.max(crown, 0.15 - 1.1 * wall + 0.35 * smooth(0.2, -0.8, py / r) * (1 - wall));
      });
    }
    return bake(h, tone, { lean: 0.6, deep: 9000, broad: 2500 });
  },
};

/** One sheet of SHEETS, as SIZE x SIZE x 4 bytes. The first row is the lowest. */
export function paintSheet(name) { return PAINT[name](mulberry32(1709 + 37 * SHEETS.indexOf(name))); }
/** Does one task for a workshop.js of the buildings. */
export async function perform({ name }) { const result = paintSheet(name); return { result, move: [result.buffer] }; }
