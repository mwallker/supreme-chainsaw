// Pointers of stained glass, one for each kind of target (data/targets.js): an arrow in pale silver with cream and blue glass, a sign of cut glass beside
// it, and a sword for an enemy. They are painted from the shapes below, at whatever size is asked for, into plain pixels, so the same painter runs without
// a screen. The browser gets them as pictures for CSS `cursor`, so the system draws them and they never lag behind the mouse.
import { TARGET } from '../data/enums.js';
import { hash, mulberry32 } from '../rng.js';

// All shapes are in the units of one drawing, about 390 across, with the point of the arrow and of the sword near 0, 0. Light comes from the upper left.
const ACROSS = 400, MARGIN = 10, INK = [10, 17, 46], LIGHT = [-.62, -.78];
/** Silver from the side in shadow to the lit one. */
const SILVER = [[112, 118, 138], [208, 210, 218], [255, 255, 255]];
/** Glass as three steps: deep, middle, bright. */
const GLASS = {
  blue: ['#0a3fbf', '#1269e8', '#46b4fb'], green: ['#057a48', '#10a566', '#45dc96'], gold: ['#d86a02', '#fba90c', '#ffe14d'],
  teal: ['#03706f', '#0a9e98', '#3fdccb'], cream: ['#e6d5ac', '#f6ebcd', '#fffbee'], orange: ['#a8430c', '#d9661a', '#ffac4e'],
  wood: ['#6e3308', '#97500f', '#cf8230'], purple: ['#4a10a8', '#7222d6', '#ab5cf8'], grey: ['#55565b', '#78797e', '#a8a9ad'],
  ice: ['#4a9fe0', '#7ac4f2', '#c4e8ff'], red: ['#8c1420', '#d0303a', '#ff7a6c'],
};
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

// ---- paths: 'M' x y, 'L' x y, 'Q' cx cy x y, 'C' cx cy dx dy x y, and 'Z', which may be left out. Several 'M' make holes.
function path(commands) {
  const rings = [];
  let ring, x = 0, y = 0;
  for (const [, op, list] of commands.matchAll(/([MLQC])([^MLQCZ]*)/g)) {
    const v = list.trim().split(/[\s,]+/).map(Number);
    if (op === 'M') rings.push(ring = [[x, y] = v]);
    else if (op === 'L') for (let i = 0; i < v.length; i += 2) ring.push([x, y] = [v[i], v[i + 1]]);
    else {
      const points = [[x, y]];
      for (let i = 0; i < v.length; i += 2) points.push([v[i], v[i + 1]]);
      for (let step = 1; step <= 14; step++) { // de Casteljau
        let at = points;
        while (at.length > 1) at = at.slice(1).map((p, i) => [at[i][0] + (p[0] - at[i][0]) * step / 14, at[i][1] + (p[1] - at[i][1]) * step / 14]);
        ring.push(at[0]);
      }
      [x, y] = points.at(-1);
    }
  }
  return rings;
}
const circle = (cx, cy, r, n = 40) => Array.from({ length: n }, (_, i) => [cx + Math.cos(i / n * Math.PI * 2) * r, cy + Math.sin(i / n * Math.PI * 2) * r]);
function roundRect(x0, y0, x1, y1, r) {
  return `M${x0 + r} ${y0} L${x1 - r} ${y0} Q${x1} ${y0} ${x1} ${y0 + r} L${x1} ${y1 - r} Q${x1} ${y1} ${x1 - r} ${y1} L${x0 + r} ${y1} Q${x0} ${y1} ${x0} ${y1 - r} L${x0} ${y0 + r} Q${x0} ${y0} ${x0 + r} ${y0}`;
}

// ---- panes: flat pieces of glass inside a shape, later ones on top
const pane = (color, commands) => ({ color: rgb(color), ring: path(commands)[0] });
/** A cut stone: a crown of triangles round `cx, cy`, each in its own tone, the ones to the upper left brighter. */
function cut(tone, cx, cy, radius, seed, sides = 8) {
  const rand = mulberry32(seed), [deep, mid, bright] = GLASS[tone].map(rgb), panes = [];
  const around = (r, turn) => Array.from({ length: sides }, (_, i) => {
    const a = (i + turn + (rand() - .5) * .35) / sides * Math.PI * 2, far = r * (.85 + rand() * .3);
    return [cx + Math.cos(a) * far, cy + Math.sin(a) * far];
  });
  const inner = around(radius * .55, 0), outer = around(radius * 1.7, .5);
  const add = (a, b, c) => {
    const x = (a[0] + b[0] + c[0]) / 3 - cx, y = (a[1] + b[1] + c[1]) / 3 - cy;
    const lit = Math.min(1, Math.max(0, .5 + (x * LIGHT[0] + y * LIGHT[1]) / radius * .42 + (rand() - .5) * .7));
    const [from, to, t] = lit < .5 ? [deep, mid, lit * 2] : [mid, bright, lit * 2 - 1];
    panes.push({ color: from.map((v, i) => v + (to[i] - v) * t), ring: [a, b, c] });
  };
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    add([cx, cy], inner[i], inner[j]);
    add(inner[i], outer[i], inner[j]);
    add(inner[j], outer[i], outer[j]);
  }
  return panes;
}

/** One part of a pointer: a shape with a dark line round it, a silver rim inside its edge, its panes, and silver strips between them. */
const part = (shape, { rim = 13, ink = 9, panes = [], leads = [], leadWidth = 7, color = '#fcf7e8' } = {}) =>
  ({ rings: typeof shape === 'string' ? path(shape) : shape, rim, ink, panes, leads, leadWidth, color: rgb(color) });
/** A bare piece of silver. */
const metal = (shape, options) => part(shape, { rim: 999, ...options });

function arrow(grey) {
  const tone = (color, plain) => (grey ? plain : color);
  return [part('M2 5 L215 173 C150 165 108 195 41 256 Q48 140 2 5', {
    rim: 12, color: tone(GLASS.blue[1], GLASS.grey[1]),
    panes: [
      pane(tone('#f4e4b8', '#c9cacd'), 'M2 5 L82 123 L49 172 L-20 120'), pane(tone('#fdf5da', '#e7e8ea'), 'M2 5 L215 173 L152 135 L82 123'),
      pane(tone(GLASS.blue[2], GLASS.grey[2]), 'M82 123 L152 135 L230 185 L120 215 L104 173'),
      pane(tone(GLASS.blue[1], GLASS.grey[1]), 'M82 123 L104 173 L125 215 L84 190 L67 147'),
      pane(tone(GLASS.blue[0], GLASS.grey[0]), 'M67 147 L84 190 L100 220 L40 270 L30 165 L49 172'),
    ],
    leads: [[[2, 5], [82, 123]], [[82, 123], [152, 135]], [[152, 135], [215, 173]], [[82, 123], [49, 172]]], leadWidth: 6,
  })];
}

function sword(tone) {
  const gem = (cx, cy, r, seed) => cut(tone, cx, cy, r, seed, 4);
  return [
    part('M3 6 L76 38 L228 180 L182 228 L30 86 Z', { rim: 11, panes: [
      pane('#dbe9f7', 'M3 6 L201 196 L160 250 L0 100'), pane(GLASS.ice[1], 'M91 99 L201 196 L182 228 L103 143'),
      pane(GLASS.ice[2], 'M3 6 L90 20 L240 170 L201 196'), pane('#fbfdff', 'M3 6 L76 38 L145 111 L96 86'),
    ], leads: [[[8, 11], [201, 196]], [[96, 86], [145, 111]], [[91, 99], [103, 143]]], leadWidth: 5 }),
    part('M236 254 L264 230 L318 282 L288 312 Z', { rim: 0, panes: cut(tone, 272, 270, 40, 5, 9) }),
    part('M220 180 Q286 184 302 126 C338 172 318 208 290 219 Q270 224 258 240 Z', { rim: 12, panes: cut(tone, 272, 190, 44, 8, 5) }),
    part('M180 220 Q176 280 108 275 C142 324 204 318 220 260 Z', { rim: 12, panes: cut(tone, 172, 272, 44, 9, 5) }),
    part('M180 178 L222 181 L251 196 L268 236 L231 268 L190 248 L180 214 Z', { rim: 999 }),
    part('M194 216 L207 192 L240 194 L251 223 L233 245 L203 240 Z', { rim: 0, ink: 7, panes: gem(222, 218, 30, 2) }),
    metal([circle(315, 318, 39)]), part([circle(315, 318, 22)], { rim: 0, ink: 6, panes: gem(315, 318, 24, 4) }),
  ];
}

const shield = () => [
  part('M256 149 Q300 182 352 180 C354 272 326 322 256 353 C186 322 158 272 160 180 Q212 182 256 149', { rim: 17, panes: cut('blue', 256, 242, 80, 11, 10) }),
  part('M242 196 L268 196 L268 231 L303 231 L303 258 L268 258 L268 301 L242 301 L242 258 L208 258 L208 231 L242 231 Z', { rim: 6, ink: 8 }),
];
const talk = () => [
  part('M199 169 L318 169 Q358 169 358 209 L358 260 Q358 300 318 300 L246 300 L184 357 L194 300 Q158 298 158 260 L158 209 Q158 169 199 169', { rim: 16, panes: cut('green', 258, 230, 90, 21, 10) }),
  ...[212, 259, 306].map((x) => part([circle(x, 235, 18)], { rim: 6, ink: 7 })),
];
const bag = () => [
  part('M194 167 L232 178 L259 146 L287 178 L326 167 L308 214 L212 214 Z', { rim: 11, panes: cut('gold', 259, 188, 45, 32, 6) }),
  part('M209 217 L310 217 C340 240 358 262 357 298 C355 342 320 353 258 353 C195 353 161 342 159 298 C158 262 180 240 209 217', { rim: 16, panes: cut('gold', 258, 290, 85, 31, 6) }),
  metal(roundRect(199, 205, 319, 226, 8)),
];
const leaf = () => [part('M141 360 C136 270 196 184 338 164 C354 268 282 356 172 345 Z', {
  rim: 15, panes: cut('teal', 245, 262, 90, 41, 7), leads: [[[141, 360], [222, 282]], [[222, 282], [314, 186]]], leadWidth: 13,
})];
function cog() {
  const points = [];
  for (let tooth = 0; tooth < 8; tooth++) {
    for (const [turn, r] of [[-17, 88], [-11, 114], [11, 114], [17, 88]]) {
      const a = (tooth * 45 - 90 + turn) / 180 * Math.PI;
      points.push([257 + Math.cos(a) * r, 257 + Math.sin(a) * r]);
    }
  }
  return [part([points, circle(257, 257, 36)], { rim: 12, panes: cut('cream', 257, 257, 100, 51, 8) }), part([circle(257, 257, 50), circle(257, 257, 36)], { rim: 999, ink: 5 })];
}
const hammer = () => [
  part('M212 236 L250 272 L184 350 L143 314 Z', { rim: 0, panes: cut('wood', 196, 294, 55, 62, 9) }),
  metal('M140 311 L192 354 L172 379 L120 336 Z'),
  part('M162 204 L219 139 L355 246 L299 311 Z', { rim: 16, panes: cut('orange', 259, 225, 80, 61, 7) }),
];
const warning = () => [
  part('M243 165 Q255 146 267 165 L364 334 Q374 351 354 351 L156 351 Q136 351 146 334 Z', { rim: 17, panes: cut('purple', 255, 282, 85, 71, 9) }),
  part('M242 217 Q242 205 255 205 Q269 205 269 217 L262 278 Q261 286 255 286 Q249 286 248 278 Z', { rim: 6, ink: 7 }),
  part([circle(255, 314, 17)], { rim: 6, ink: 7 }),
];
const barred = () => [
  part([circle(255, 262, 104)], { rim: 29, panes: cut('grey', 255, 262, 80, 81, 9) }),
  metal('M190 214 L208 196 L320 310 L302 328 Z', { ink: 7 }),
];

/** While one aims: too far away, or something is in between. */
const OUT_OF_REACH = 'out-of-reach';
const SIGNS = { [TARGET.ALLY]: shield, [TARGET.NPC]: talk, [TARGET.LOOT]: bag, [TARGET.GATHER]: leaf, [TARGET.USE]: cog, [TARGET.BREAK]: hammer, [TARGET.HAZARD]: warning };
/** The pointers there are: by kind of target, `plain` for all else, and OUT_OF_REACH. */
export const POINTERS = Object.freeze(['plain', TARGET.ENEMY, ...Object.keys(SIGNS), OUT_OF_REACH]);
const partsOf = (kind, swordTone) => (kind === TARGET.ENEMY ? sword(swordTone)
  : kind === OUT_OF_REACH ? [...arrow(true), ...barred()] : [...arrow(false), ...(SIGNS[kind]?.() ?? [])]);

// ---- painting
/** How far `x, y` is from the edge of the shape, negative inside, and the way out from the nearest spot of the edge. Writes to `near`. */
function measure(rings, x, y, near) {
  let best = Infinity, inside = false, nx = 0, ny = 0;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[j], [bx, by] = ring[i], ex = bx - ax, ey = by - ay;
      if ((ay > y) !== (by > y) && x < ax + (y - ay) / ey * ex) inside = !inside;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1)));
      const dx = x - ax - ex * t, dy = y - ay - ey * t, d = dx * dx + dy * dy;
      if (d < best) { best = d; nx = dx; ny = dy; }
    }
  }
  const d = Math.sqrt(best), sign = inside ? -1 : 1;
  near.d = d * sign; near.nx = nx * sign / (d || 1); near.ny = ny * sign / (d || 1);
}
/** A silver bead, `across` from -1 on one side to 1 on the other, whose side 1 faces `nx, ny`. */
function silver(across, nx, ny) {
  const t = Math.max(-1, Math.min(1, across * (nx * LIGHT[0] + ny * LIGHT[1]) * 1.5 + .3 - across * across * .45));
  const [from, to, k] = t < 0 ? [SILVER[1], SILVER[0], -t] : [SILVER[1], SILVER[2], t];
  return [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, from[2] + (to[2] - from[2]) * k];
}

/**
 * Paints the pointer of `kind` into `size` × `size` pixels, straight RGBA. `sword` is the glass of the sword. `spot` is where one points, in pixels.
 * @returns {{ pixels: Uint8ClampedArray, spot: [number, number] }}
 */
export function paintPointer(kind, size, { sword: swordTone = 'blue' } = {}) {
  const scale = size / ACROSS, fine = size < 80 ? 4 : 3, step = 1 / (scale * fine), wide = size * fine;
  const colors = new Float32Array(wide * wide * 4), near = { d: 0, nx: 0, ny: 0 };
  for (const piece of partsOf(kind, swordTone)) {
    // small pointers keep their lines a pixel wide at least
    const ink = Math.max(piece.ink, .9 / scale), rim = piece.rim && Math.max(piece.rim, 1.1 / scale), lead = Math.max(piece.leadWidth, .8 / scale);
    const xs = piece.rings.flat().map((p) => p[0]), ys = piece.rings.flat().map((p) => p[1]);
    const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
    const middle = (left + right + top + bottom) / 2, span = right - left + bottom - top;
    const from = (v) => Math.max(0, Math.floor((v - ink + MARGIN) / step)), to = (v) => Math.min(wide, Math.ceil((v + ink + MARGIN) / step));
    for (let j = from(top); j < to(bottom); j++) {
      const y = (j + .5) * step - MARGIN;
      for (let i = from(left); i < to(right); i++) {
        const x = (i + .5) * step - MARGIN;
        measure(piece.rings, x, y, near);
        const depth = -near.d;
        if (depth < -ink) continue;
        let color = INK;
        if (depth >= 0 && depth < rim) {
          const half = Math.min(rim, piece.rim === 999 ? 18 : rim) / 2;
          color = depth < half * 2 ? silver(1 - depth / half, near.nx, near.ny) : SILVER[1];
        } else if (depth >= rim) {
          let glass = piece.color, edge = 0;
          for (const p of piece.panes) {
            let inside = false, close = Infinity;
            for (let a = 0, b = p.ring.length - 1; a < p.ring.length; b = a++) {
              const [ax, ay] = p.ring[b], [bx, by] = p.ring[a];
              const ex = bx - ax, ey = by - ay;
              if ((ay > y) !== (by > y) && x < ax + (y - ay) / ey * ex) inside = !inside;
              const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1)));
              close = Math.min(close, (x - ax - ex * t) ** 2 + (y - ay - ey * t) ** 2);
            }
            if (inside) { glass = p.color; edge = Math.max(0, 1 - Math.sqrt(close) / 2.6) * .22; }
          }
          // clouds in the glass, more light to the upper left, and the shadow of the rim along its edge
          const cloud = (hash(Math.floor(x / 17 + y / 41), Math.floor(y / 17 - x / 41)) - .5) * 14;
          const shade = rim ? Math.max(0, 1 - (depth - rim) / 9) * (piece.panes.length ? .28 : .14) : 0, light = 1.04 - (x + y - middle) / span * .1 - shade;
          color = [0, 1, 2].map((c) => (glass[c] * light + cloud) * (1 - edge) + 255 * edge);
          for (const [[ax, ay], [bx, by]] of piece.leads) {
            const ex = bx - ax, ey = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey)));
            const dx = x - ax - ex * t, dy = y - ay - ey * t, d = Math.hypot(dx, dy);
            if (d < lead / 2) color = silver(d / (lead / 2), dx / (d || 1), dy / (d || 1));
          }
        }
        const at = (j * wide + i) * 4;
        colors[at] = color[0]; colors[at + 1] = color[1]; colors[at + 2] = color[2]; colors[at + 3] = 1;
      }
    }
  }
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, n = 0;
      for (let v = 0; v < fine; v++) {
        for (let u = 0; u < fine; u++) {
          const at = ((y * fine + v) * wide + x * fine + u) * 4;
          if (colors[at + 3]) { r += colors[at]; g += colors[at + 1]; b += colors[at + 2]; n++; }
        }
      }
      if (n) pixels.set([r / n, g / n, b / n, 255 * n / (fine * fine)], (y * size + x) * 4);
    }
  }
  const tip = Math.round((MARGIN + 2) * scale);
  return { pixels, spot: [tip, tip] };
}

const made = new Map();
/** The pointer as pictures for the page: `url` at `size`, `sharp` at twice that for dense screens, and the value of CSS `cursor`. Painted once. */
export function pointerPicture(kind, size, options = {}) {
  const key = `${kind} ${size} ${options.sword ?? ''}`;
  if (made.has(key)) return made.get(key);
  const draw = (side) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: side, height: side }), { pixels, spot } = paintPointer(kind, side, options);
    canvas.getContext('2d').putImageData(new ImageData(pixels, side, side), 0, 0);
    return { url: canvas.toDataURL(), spot };
  };
  const one = draw(size), two = draw(size * 2), [x, y] = one.spot;
  const set = `image-set(url("${one.url}") 1x, url("${two.url}") 2x)`;
  // a browser that knows no image-set in `cursor` takes the plain picture
  const cursor = [`url("${one.url}") ${x} ${y}, auto`, `-webkit-${set} ${x} ${y}, auto`, `${set} ${x} ${y}, auto`].findLast((value) => CSS.supports('cursor', value));
  const picture = { url: one.url, sharp: two.url, cursor };
  made.set(key, picture);
  return picture;
}
