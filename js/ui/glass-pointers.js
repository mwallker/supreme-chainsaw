// Pointers of stained glass, one for each kind of target (data/targets.js): an arrow of silver with cream and blue glass, a sign of cut stone under it,
// and a sword for an enemy. They are painted from shapes and materials (data/pointer-art.js) at whatever size is asked for, into plain pixels, so the
// same painter runs without a screen. The browser gets them as pictures for CSS `cursor`: the system draws them, and they never lag behind the mouse.
import { TARGET } from '../data/enums.js';
import { POINTER_ART } from '../data/pointer-art.js';
import { measure, rings, within } from '../data/vector-path.js';
import { vnoise } from '../rng.js';

/** A pointer is about 390 units across. */
const ACROSS = 392, MARGIN = 10;
/** While one aims: too far away, or something is in between. A grey arrow with a barred circle, whatever the target is. */
export const OUT_OF_REACH = 'out-of-reach';
/** The size of the pointers in the game, in pixels of CSS. */
export const POINTER_SIZE = 40;
/** How far each sign is moved up and to the left from where the reference has it, so that it lies under the arrow, partly covered. */
const UNDER_ARROW = {
  [TARGET.ALLY]: 16, [TARGET.NPC]: 14, [TARGET.LOOT]: 46, [TARGET.GATHER]: 46, [TARGET.USE]: 32, [TARGET.BREAK]: 32, [TARGET.HAZARD]: 38, [OUT_OF_REACH]: 34,
};
/** The signs that go with an arrow. An enemy has a sword and no arrow. */
export const SIGNS = Object.freeze(Object.keys(UNDER_ARROW));
/**
 * How the sign of `kind` lies, by `choices` (ui/pointer-choices.js) and else as usual: over the arrow or under it, moved right by `x` and down by `y`
 * from where the reference has it, and `size` in percent.
 */
export const signOf = (kind, choices = {}) => ({ over: false, x: -UNDER_ARROW[kind], y: -UNDER_ARROW[kind], size: 100, ...choices.signs?.[kind] });
/** The pointers there are: by kind of target, `plain` for all else, and OUT_OF_REACH. */
export const POINTERS = Object.freeze(Object.keys(POINTER_ART.kinds));

const clamp = (v, to = 1) => (v < 0 ? 0 : v > to ? to : v);
const bytes = (hex) => Uint8Array.from({ length: hex.length / 2 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
const boxOf = (shape) => { const xs = shape.flat().map((p) => p[0]), ys = shape.flat().map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
const pairs = (list) => Array.from({ length: list.length / 2 }, (_, i) => [list[i * 2], list[i * 2 + 1]]);

/** The clouds in glass and metal, -1 to 1. */
function grain(x, y) {
  return (vnoise((x + y * .4) / 15, (y - x * .4) / 10, 3) + vnoise((x - y * .5) / 6, (y + x * .5) / 6, 4) * .5) / .75 - 1;
}
/** What a metal looks like: a colour for each direction its edge faces (16, all round) and each step across, from 0 to 1. */
function metal(table, nx, ny, across, x, y, out) {
  const wide = table.length / 48, a = (Math.atan2(ny, nx) / Math.PI / 2 + 1) % 1 * 16, i = Math.floor(a) % 16, fa = a - Math.floor(a), s = clamp(across) * (wide - 1), j = Math.min(wide - 2, Math.floor(s)), fs = s - j;
  const p = (i * wide + j) * 3, q = ((i + 1) % 16 * wide + j) * 3;
  const cloud = 1 + grain(x, y) * .03;
  for (let c = 0; c < 3; c++) out[c] = cloud * ((table[p + c] * (1 - fs) + table[p + 3 + c] * fs) * (1 - fa) + (table[q + c] * (1 - fs) + table[q + 3 + c] * fs) * fa);
  return out;
}

const window = ({ path, facets, creases, rim }) => {
  const shape = rings(path);
  return {
    shape, box: boxOf(shape), rim: bytes(rim),
    facets: facets.map(([corners, tone]) => ({ ring: pairs(corners), tone })),
    creases: creases.map(([ax, ay, bx, by, marks]) => ({ ax, ay, ex: bx - ax, ey: by - ay, marks: bytes(marks) })),
  };
};
/** The glass of a window at `x, y`, `deep` inside it: the colour of the facet, the crease beside it, and the shade the frame throws. */
function glass(pane, x, y, deep, out) {
  let facet = pane.facets.findLast((f) => within(f.ring, x, y));
  if (!facet) { // a gap between facets
    let best = Infinity;
    for (const f of pane.facets) { const { d } = measure([f.ring], x, y); if (d < best) { best = d; facet = f; } }
  }
  const { tone } = facet, dx = (x - facet.ring[0][0]) / 50, dy = (y - facet.ring[0][1]) / 50; // a curve in x and y for red, green and blue
  for (let c = 0; c < 3; c++) { const i = c * 6; out[c] = tone[i] + tone[i + 1] * dx + tone[i + 2] * dy + tone[i + 3] * dx * dx + tone[i + 4] * dx * dy + tone[i + 5] * dy * dy; }
  let near = 4, along = 0, crease = null;
  for (const one of pane.creases) {
    const t = clamp(((x - one.ax) * one.ex + (y - one.ay) * one.ey) / (one.ex * one.ex + one.ey * one.ey)), dx = x - one.ax - one.ex * t, dy = y - one.ay - one.ey * t, d = Math.hypot(dx, dy);
    if (d < Math.abs(near)) { near = one.ex * dy - one.ey * dx < 0 ? -d : d; along = t; crease = one; }
  }
  if (crease) { // three places along it, seven across it
    const v = clamp(near + 3, 6), j = Math.min(5, Math.floor(v)), fv = v - j, u = along * 2, i = Math.min(1, Math.floor(u)), fu = u - i, fade = clamp(4 - Math.abs(near)), m = crease.marks;
    for (let c = 0; c < 3; c++) {
      const at = (a, b) => m[(a * 7 + b) * 3 + c] - 128;
      out[c] += 1.6 * fade * ((at(i, j) * (1 - fv) + at(i, j + 1) * fv) * (1 - fu) + (at(i + 1, j) * (1 - fv) + at(i + 1, j + 1) * fv) * fu);
    }
  }
  const s = clamp(deep, 7), k = Math.min(6, Math.floor(s)), fk = s - k, shade = (pane.rim[k] * (1 - fk) + pane.rim[k + 1] * fk) / 200 * (1 + grain(x, y) * .07);
  for (let c = 0; c < 3; c++) out[c] = clamp(out[c] * shade, 255);
  return out;
}

const parts = new Map();
/** A part made ready for painting. */
function ready(index) {
  if (!parts.has(index)) {
    const { path, ink, thick, body, lead, windows } = POINTER_ART.parts[index], shape = rings(path);
    parts.set(index, { shape, ink, thick, box: boxOf(shape), body: bytes(body), lead: bytes(lead), windows: windows.map(window) });
  }
  return parts.get(index);
}
const edge = { d: 0, nx: 0, ny: 0 }, near = { d: 0, nx: 0, ny: 0 };
/** The colour of a part at a spot inside it. */
function color(part, x, y, out) {
  let first = Infinity, second = Infinity, nx = 0, ny = 0;
  for (const pane of part.windows) {
    measure(pane.shape, x, y, near);
    if (near.d < 0) return glass(pane, x, y, -near.d, out);
    if (near.d < first) { second = first; first = near.d; nx = near.nx; ny = near.ny; } else if (near.d < second) second = near.d;
  }
  measure([part.shape[0]], x, y, edge);
  const deep = Math.abs(edge.d);
  if (second < deep) return metal(part.lead, nx, ny, first / (first + second) * 2, x, y, out); // a strip between two windows
  if (!part.windows.length && part.shape[1]) { // a ring: its hole is the other side
    measure([part.shape[1]], x, y, near);
    first = Math.abs(near.d); nx = near.nx; ny = near.ny;
  }
  if (first === Infinity) return metal(part.body, edge.nx, edge.ny, deep / part.thick, x, y, out);
  return deep < first ? metal(part.body, edge.nx, edge.ny, deep / (deep + first), x, y, out) : metal(part.body, nx, ny, deep / (deep + first), x, y, out);
}

/** The arrow as last painted at two sizes, by part and size: most pointers begin with the same one. */
const arrows = new Map();
/** Runs a generator to its end. */
function finish(steps) { let step = steps.next(); while (!step.done) step = steps.next(); return step.value; }
/**
 * Paints the pointer of `kind` into `size` × `size` pixels, straight RGBA. `spot` is where one points, in pixels.
 * `choices` changes its layers, places and sizes.
 * @returns {{ pixels: Uint8ClampedArray, spot: [number, number] }}
 */
export const paintPointer = (kind, size, choices) => finish(painting(kind, size, choices));
/** The same in steps, a row at a time, for whoever must not hold up a frame. */
function* painting(kind, size, choices = {}) {
  const scale = size / ACROSS, fine = size < 100 ? 4 : size < 200 ? 3 : 2, step = 1 / (scale * fine), wide = size * fine, out = [0, 0, 0], all = { d: 0, nx: 0, ny: 0 };
  /** Adds a part to `colors`, made `k` times as large about `cx, cy` and then moved by `dx, dy`. */
  function* lay(part, colors, { k, dx = 0, dy = 0, cx = 0, cy = 0 }) {
    const ink = part.ink > 5 ? Math.max(part.ink, .9 / scale / k) : part.ink, [x0, y0, x1, y1] = part.box; // the line round a pointer never gets too thin to see
    const from = (v, c, d) => Math.max(0, Math.floor((c + (v - ink - c) * k + d + MARGIN) / step)), to = (v, c, d) => Math.min(wide, Math.ceil((c + (v + ink - c) * k + d + MARGIN) / step));
    for (let j = from(y0, cy, dy); j < to(y1, cy, dy); j++) {
      yield;
      const y = cy + ((j + .5) * step - MARGIN - dy - cy) / k;
      for (let i = from(x0, cx, dx); i < to(x1, cx, dx); i++) {
        const x = cx + ((i + .5) * step - MARGIN - dx - cx) / k;
        if (measure(part.shape, x, y, all).d > ink) continue;
        const c = all.d > 0 ? POINTER_ART.ink : color(part, x, y, out), at = (j * wide + i) * 4;
        colors[at] = c[0]; colors[at + 1] = c[1]; colors[at + 2] = c[2]; colors[at + 3] = 1;
      }
    }
  }
  const [head, ...rest] = POINTER_ART.kinds[kind], arrow = (choices.arrow ?? 100) / 100, first = `${head} ${size} ${arrow}`, colors = new Float32Array(wide * wide * 4);
  let top = arrows.get(first);
  if (!top) {
    top = new Float32Array(wide * wide * 4);
    yield* lay(ready(head), top, { k: arrow }); // about the tip
    if (arrows.size > 1) arrows.delete(arrows.keys().next().value);
    arrows.set(first, top);
  }
  const parts = rest.map(ready), sign = SIGNS.includes(kind) ? signOf(kind, choices) : null; // the parts of a sword go one over another
  let place = { k: 1 }; // a sword fills the picture, so it does not grow with the arrow
  if (sign) { // a sign grows about its middle
    const [left, up, right, low] = boxOf(parts.flatMap((part) => part.shape));
    place = { k: sign.size / 100, dx: sign.x, dy: sign.y, cx: (left + right) / 2, cy: (up + low) / 2 };
  }
  const under = sign && !sign.over;
  if (!under) colors.set(top);
  for (const part of parts) yield* lay(part, colors, place);
  if (under) for (let at = 0; at < colors.length; at += 4) if (top[at + 3]) colors.set(top.subarray(at, at + 4), at);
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
/**
 * The pointer as pictures for the page: `url` at `size`, `sharp` at twice that for dense screens, and `css(otherwise)`, the value of CSS `cursor` with a
 * keyword for a browser that shows no pictures. Painted once.
 */
export const pointerPicture = (kind, size, choices) => finish(picturing(kind, size, choices));
/** The same in steps. */
export function* picturing(kind, size, choices = {}) {
  const key = `${kind} ${size} ${choices.arrow} ${JSON.stringify(choices.signs?.[kind])}`;
  if (made.has(key)) return made.get(key);
  if (made.size > 100) made.delete(made.keys().next().value); // many are tried in the editor
  const drawn = [];
  for (const side of [size, size * 2]) {
    const { pixels, spot } = yield* painting(kind, side, choices), canvas = Object.assign(document.createElement('canvas'), { width: side, height: side });
    canvas.getContext('2d').putImageData(new ImageData(pixels, side, side), 0, 0);
    drawn.push({ url: canvas.toDataURL(), spot });
  }
  const [one, two] = drawn, at = one.spot.join(' '), set = `image-set(url("${one.url}") 1x, url("${two.url}") 2x)`;
  // a browser that knows no image-set in `cursor` takes the plain picture
  const best = [`url("${one.url}") ${at}`, `-webkit-${set} ${at}`, `${set} ${at}`].findLast((value) => CSS.supports('cursor', `${value}, auto`));
  const picture = { url: one.url, sharp: two.url, css: (otherwise) => `${best}, ${otherwise}` };
  made.set(key, picture);
  return picture;
}
