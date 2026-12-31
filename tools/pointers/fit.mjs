// Makes js/data/pointer-art.js from the tracing and the reference picture: node tools/pointers/fit.mjs
// It moves the traced lines and the corners of the facets to where the picture has them, then measures what the painter needs: the look of the silver by
// the way its edge faces and the place across it, the colour of each facet, the creases between them, and the shade a frame throws on its glass.
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import sharp from 'sharp';
import { measure, rings, within } from '../../js/data/vector-path.js';
import { FACETS, TRACED } from './tracing.mjs';

const file = (path) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
/** Where the point of each pointer is in the picture. */
const TIPS = { plain: [23, 22], enemy: [412, 24], ally: [808, 23], npc: [1206, 24], loot: [1601, 24], gather: [23, 414], use: [407, 414], break: [807, 414], hazard: [1204, 414], out: [1598, 416] };
const { data, info } = await sharp(file('docs/ui-style/pointers.webp')).flatten({ background: '#ffffff' }).raw().toBuffer({ resolveWithObject: true });
/** The colour of the picture at a place in units, between pixels too. */
function sample([tx, ty], x, y) {
  const u = tx + x - .5, v = ty + y - .5, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, at = (a, b, c) => data[(b * info.width + a) * 3 + c];
  return [0, 1, 2].map((c) => (at(i, j, c) * (1 - fu) + at(i + 1, j, c) * fu) * (1 - fv) + (at(i, j + 1, c) * (1 - fu) + at(i + 1, j + 1, c) * fu) * fv);
}
const light = (c) => c[0] * .3 + c[1] * .59 + c[2] * .11, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), tenth = (v) => Math.round(v * 10) / 10;
const hex = (list) => list.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
const boxOf = (shape) => { const xs = shape.flat().map((p) => p[0]), ys = shape.flat().map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };

/** A path whose numbers can be moved. Points that stand twice in it stay one, a circle moves as a whole, and a hole stays. */
function movable(path) {
  const words = path.split(/([MLQC\s]+)/), spots = words.flatMap((w, i) => (w.trim() && !Number.isNaN(+w) ? [i] : [])), now = spots.map((i) => +words[i]), groups = [];
  let k = 0;
  for (const [index, piece] of path.split('M').slice(1).entries()) {
    const count = piece.match(/-?[\d.]+/g).length, own = Array.from({ length: count / 2 }, (_, i) => k + i * 2), round = !/[LQ]/.test(piece) && piece.match(/C/g)?.length === 4;
    k += count;
    if (round) { if (!index) groups.push(own); continue; }
    const same = new Map();
    for (const i of own) { const key = `${now[i]},${now[i + 1]}`; same.set(key, [...same.get(key) ?? [], i]); }
    groups.push(...same.values());
  }
  return { now, start: [...now], groups, write() { for (const [n, i] of spots.entries()) words[i] = String(tenth(now[n])); return words.join(''); } };
}
/** Tries small moves of each group of points and keeps those that make `score` smaller. */
function climb(paths, steps, score) {
  let best = score();
  for (const step of steps) {
    for (const { now, groups } of paths) {
      for (const group of groups) {
        for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
          for (const k of group) { now[k] += dx; now[k + 1] += dy; }
          const next = score();
          if (next < best) best = next; else for (const k of group) { now[k] -= dx; now[k + 1] -= dy; }
        }
      }
    }
  }
}
const strayed = ({ now, start }) => now.reduce((s, v, k) => s + (v - start[k]) ** 2, 0) / now.length;

/** Moves the points of a path to where the picture steps from light to dark: silver is light, the line outside it and the groove round the glass are dark. */
function settle(path, tip, free, darkInside) {
  const line = movable(path), { write } = line;
  const score = () => {
    let sum = 0, n = 0;
    for (const ring of rings(write())) {
      let turn = 0;
      for (const [i, a] of ring.entries()) { const b = ring[(i + 1) % ring.length]; turn += a[0] * b[1] - b[0] * a[1]; }
      for (const [i, [ax, ay]] of ring.entries()) {
        const [bx, by] = ring[(i + 1) % ring.length], long = Math.hypot(bx - ax, by - ay);
        if (long < .01) continue;
        const nx = (by - ay) / long * Math.sign(turn), ny = (ax - bx) / long * Math.sign(turn);
        for (let s = 1; s < long; s += 2) {
          const x = ax + (bx - ax) * s / long, y = ay + (by - ay) * s / long;
          if (!free(x, y)) continue;
          sum += (light(sample(tip, x - nx * 1.3, y - ny * 1.3)) - light(sample(tip, x + nx * 1.3, y + ny * 1.3))) * (darkInside ? -1 : 1); n++;
        }
      }
    }
    return n ? strayed(line) * .4 - sum / n : 0;
  };
  climb([line], [2, 1, 1, .5], score);
  return write();
}

/**
 * Moves the lines of a part so that its silver is alike wherever its edge faces the same way. Every spot is ink, silver at some place across, or glass at
 * some depth; the better the lines lie, the less the colours within each of these differ.
 */
function align(path, windows, ink, tip, free) {
  const outer = movable(path), panes = windows.map(([, w]) => (w === path ? null : movable(w))), moving = [outer, ...panes.filter(Boolean)], spots = [];
  const shape = rings(path), [x0, y0, x1, y1] = boxOf(shape), holes = windows.map(([, w]) => rings(w));
  for (let y = y0 - 4; y < y1 + 4; y += 1.25) {
    for (let x = x0 - 4; x < x1 + 4; x += 1.25) if (measure(shape, x, y).d < 4 && !holes.some((h) => measure(h, x, y).d < -5) && free(x, y)) spots.push({ x, y, c: sample(tip, x, y) });
  }
  const every = Math.max(1, spots.length / 2600), some = spots.filter((_, i) => Math.floor(i / every) !== Math.floor((i - 1) / every)), angle = (n) => Math.floor((Math.atan2(n.ny, n.nx) / Math.PI / 2 + 1.03125) % 1 * 16);
  const score = () => {
    const now = rings(outer.write()), wins = panes.map((p) => rings(p ? p.write() : outer.write())), bins = new Map();
    let all = 0;
    for (const p of some) {
      const own = measure(now, p.x, p.y);
      let key;
      if (own.d > 0) key = 'ink';
      else {
        const near = wins.map((w, i) => ({ i, ...measure(w, p.x, p.y) })).sort((a, b) => a.d - b.d), deep = -own.d;
        if (near[0]?.d < 0) key = `g${near[0].i} ${angle(near[0]) >> 1} ${Math.min(5, Math.floor(-near[0].d))}`;
        else if (near[1] && near[1].d < deep) key = `l${angle(near[0])} ${Math.floor(near[0].d / (near[0].d + near[1].d) * 10)}`;
        else if (near[0]) key = `b${angle(deep < near[0].d ? own : near[0])} ${Math.floor(deep / (deep + near[0].d) * 11)}`;
        else key = `b${angle(own)} ${Math.min(6, Math.floor(deep))}`;
      }
      let bin = bins.get(key);
      if (!bin) bins.set(key, bin = [0, 0, 0, 0]);
      for (let c = 0; c < 3; c++) { bin[c] += p.c[c]; all += p.c[c] ** 2; }
      bin[3]++;
    }
    for (const [r, g, b, n] of bins.values()) all -= (r * r + g * g + b * b) / n;
    return all / some.length / 3 + moving.reduce((s, m) => s + strayed(m), 0) * 4;
  };
  const before = score();
  climb(moving, [1.2, .6, .6, .3], score);
  console.log(`  lines: ${before.toFixed(0)} -> ${score().toFixed(0)}`);
  const to = outer.write();
  return { path: to, windows: windows.map(([name], i) => [name, panes[i] ? panes[i].write() : to]) };
}

/** Averages colours into a grid of `angles` (all round) × `steps`, and fills what the picture does not show from its neighbours. */
function table(steps, solid) {
  const sum = new Float64Array(16 * steps * 4);
  return {
    add(nx, ny, across, c) {
      const a = (Math.atan2(ny, nx) / Math.PI / 2 + 1) % 1 * 16, i = Math.floor(a) % 16, fa = a - Math.floor(a), s = clamp(across, 0, 1) * (steps - 1), j = Math.min(steps - 2, Math.floor(s)), fs = s - j;
      for (const [p, q, w] of [[i, j, (1 - fa) * (1 - fs)], [i, j + 1, (1 - fa) * fs], [(i + 1) % 16, j, fa * (1 - fs)], [(i + 1) % 16, j + 1, fa * fs]]) {
        const at = (p * steps + q) * 4;
        for (let k = 0; k < 3; k++) sum[at + k] += c[k] * w;
        sum[at + 3] += w;
      }
    },
    done() {
      const mean = (at) => [0, 1, 2].map((k) => sum[at + k] / sum[at + 3]), out = [];
      for (let i = 0; i < 16; i++) {
        for (let j = 0; j < steps; j++) {
          let found = null;
          for (let r = 0; r <= 8 && !found; r++) for (const p of [i + r, i - r + 16]) if (sum[(p % 16 * steps + j) * 4 + 3] > 1.5) found ??= mean((p % 16 * steps + j) * 4);
          out.push(...found ?? [205, 205, 208]);
        }
      }
      // the middle of a solid piece faces no way
      if (solid) for (let c = 0; c < 3; c++) { let mean = 0; for (let i = 0; i < 16; i++) mean += out[(i * steps + steps - 6) * 3 + c] / 16; for (let i = 0; i < 16; i++) for (let j = steps - 5; j < steps; j++) out[(i * steps + j) * 3 + c] = mean; }
      return hex(out);
    },
  };
}

/** The best flat change of colour over some pixels, as three times value, slope in x, slope in y, counted from `ox, oy`. */
function plane(list, ox, oy) {
  const n = list.length, mx = list.reduce((s, p) => s + p.x, 0) / n, my = list.reduce((s, p) => s + p.y, 0) / n;
  let xx = n * 6, xy = 0, yy = n * 6;
  for (const p of list) { xx += (p.x - mx) ** 2; xy += (p.x - mx) * (p.y - my); yy += (p.y - my) ** 2; }
  return [0, 1, 2].flatMap((c) => {
    let mean = 0, xv = 0, yv = 0;
    for (const p of list) mean += p.c[c] / n;
    for (const p of list) { xv += (p.x - mx) * (p.c[c] - mean); yv += (p.y - my) * (p.c[c] - mean); }
    const det = xx * yy - xy * xy, bx = (xv * yy - yv * xy) / det, by = (yv * xx - xv * xy) / det;
    return [mean + bx * (ox - mx) + by * (oy - my), bx, by];
  });
}
/** The same with a curve, for the glow inside a facet: six numbers a channel, for 1, x, y, xx, xy and yy, in 50 units from its first corner. */
function curve(list, ox, oy) {
  const terms = (p) => { const x = (p.x - ox) / 50, y = (p.y - oy) / 50; return [1, x, y, x * x, x * y, y * y]; }, held = [0, .02, .02, .06, .06, .06], n = list.length;
  const m = Array.from({ length: 6 }, (_, i) => Array.from({ length: 9 }, (_, j) => (i === j ? held[i] * n * .15 : 0)));
  for (const p of list) { const t = terms(p); for (let i = 0; i < 6; i++) { for (let j = 0; j < 6; j++) m[i][j] += t[i] * t[j]; for (let c = 0; c < 3; c++) m[i][6 + c] += t[i] * p.c[c]; } }
  for (let i = 0; i < 6; i++) {
    let top = i;
    for (let r = i + 1; r < 6; r++) if (Math.abs(m[r][i]) > Math.abs(m[top][i])) top = r;
    [m[i], m[top]] = [m[top], m[i]];
    for (let r = 0; r < 6; r++) if (r !== i) { const f = m[r][i] / m[i][i]; for (let j = i; j < 9; j++) m[r][j] -= f * m[i][j]; }
  }
  return [0, 1, 2].flatMap((c) => m.map((row, i) => row[6 + c] / row[i]));
}
const curved = (p, dx, dy) => { const x = dx / 50, y = dy / 50; return [0, 6, 12].map((c) => p[c] + p[c + 1] * x + p[c + 2] * y + p[c + 3] * x * x + p[c + 4] * x * y + p[c + 5] * y * y); };
const flat = (p, dx, dy) => [0, 1, 2].map((c) => p[c * 3] + p[c * 3 + 1] * dx + p[c * 3 + 2] * dy);

function fitGlass(name, path, tip, free) {
  const shape = rings(path), [x0, y0, x1, y1] = boxOf(shape), pixels = [];
  for (let y = Math.floor(y0) + .5; y < y1; y++) for (let x = Math.floor(x0) + .5; x < x1; x++) { const deep = -measure(shape, x, y).d; if (deep > 0 && free(x, y)) pixels.push({ x, y, deep, c: sample(tip, x, y) }); }
  const corners = new Map(), facets = (FACETS[name] ?? [[[x0 - 5, y0 - 5], [x1 + 5, y0 - 5], [x1 + 5, y1 + 5], [x0 - 5, y1 + 5]]]).map((ring) => ring.map((p) => {
    const key = p.map((v) => v.toFixed(1)).join();
    if (!corners.has(key)) corners.set(key, [...p]);
    return corners.get(key); // facets that meet share their corners
  }));
  const inner = pixels.filter((p) => p.deep > 4), use = inner.length > pixels.length * .4 ? inner : pixels.filter((p) => p.deep > 2), every = Math.max(1, Math.floor(use.length / 2800)), some = use.filter((_, i) => i % every === 0);
  const sort = (list) => { const own = facets.map(() => []); for (const p of list) { const k = facets.findLastIndex((f) => within(f, p.x, p.y)); if (k >= 0) own[k].push(p); } return own; };
  const error = () => {
    let sum = 0, held = 0;
    for (const own of sort(some)) {
      if (!own.length) continue;
      const fit = plane(own, 0, 0);
      held += own.length;
      for (const p of own) { const c = flat(fit, p.x, p.y); for (let k = 0; k < 3; k++) sum += Math.min(3600, (c[k] - p.c[k]) ** 2); }
    }
    return sum + (some.length - held) * 9000;
  };
  let best = error();
  const before = best;
  if (FACETS[name]) {
    for (const step of [3, 2, 1, .5]) {
      for (const p of corners.values()) {
        for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
          p[0] += dx; p[1] += dy;
          const next = error();
          if (next < best) best = next; else { p[0] -= dx; p[1] -= dy; }
        }
      }
    }
  }
  if (FACETS[name]) { // once more, looking at the creases: along each line the picture should differ from the flat colour in the same way
    const links = [];
    for (const f of facets) for (const [i, a] of f.entries()) { const b = f[(i + 1) % f.length]; if (!links.some((l) => l.includes(a) && l.includes(b))) links.push([a, b]); }
    const creased = () => {
      let sum = 0, held = 0;
      const bins = new Float64Array(links.length * 14);
      for (const own of sort(some)) {
        if (!own.length) continue;
        const fit = plane(own, 0, 0);
        held += own.length;
        for (const p of own) {
          const e = clamp(light(p.c) - light(flat(fit, p.x, p.y)), -70, 70);
          let near = 3.5, k = -1;
          for (const [i, [a, b]] of links.entries()) {
            const ex = b[0] - a[0], ey = b[1] - a[1], t = clamp(((p.x - a[0]) * ex + (p.y - a[1]) * ey) / (ex * ex + ey * ey || 1), 0, 1), dx = p.x - a[0] - ex * t, dy = p.y - a[1] - ey * t, d = Math.hypot(dx, dy);
            if (d < Math.abs(near)) { near = ex * dy - ey * dx < 0 ? -d : d; k = i; }
          }
          sum += e * e;
          if (k >= 0) { const at = (k * 7 + Math.floor(near + 3.5)) * 2; bins[at] += e; bins[at + 1]++; }
        }
      }
      for (let i = 0; i < bins.length; i += 2) if (bins[i + 1]) sum -= bins[i] ** 2 / (bins[i + 1] + 1);
      return sum + (some.length - held) * 4000;
    };
    climb([...corners.values()].map((now) => ({ now, groups: [[0]] })), [1.5, .7], creased);
  }
  for (const p of corners.values()) { p[0] = tenth(p[0]); p[1] = tenth(p[1]); }
  // the shade of the frame for each unit of depth, and the colours without it: each is needed for the other, so in turns
  const rim = Array.from({ length: 8 }, () => 1), shadeAt = (deep) => { const s = Math.min(7, deep), i = Math.min(6, Math.floor(s)); return rim[i] + (rim[i + 1] - rim[i]) * (s - i); };
  let planes;
  for (let turn = 0; turn < 4; turn++) {
    const lit = (turn ? pixels.filter((p) => p.deep > 1.5) : use).map((p) => ({ ...p, c: p.c.map((v) => v / Math.max(.35, shadeAt(p.deep))) }));
    const whole = plane(lit, 0, 0);
    planes = sort(lit).map((own, k) => { const [ox, oy] = facets[k][0]; const of = own.length > 3 ? plane(own, ox, oy) : [0, 1, 2].flatMap((c) => [flat(whole, ox, oy)[c], whole[c * 3 + 1], whole[c * 3 + 2]]); return own.length > 60 ? curve(own, ox, oy) : [0, 1, 2].flatMap((c) => [of[c * 3], of[c * 3 + 1] * 50, of[c * 3 + 2] * 50, 0, 0, 0]); });
    for (const p of pixels) { const k = facets.findLastIndex((f) => within(f, p.x, p.y)); p.flat = k < 0 ? null : curved(planes[k], p.x - facets[k][0][0], p.y - facets[k][0][1]).map((v) => Math.max(0, v)); }
    const seen = rim.map(() => [0, 1e-6]);
    for (const p of pixels) if (p.flat) { const s = Math.min(7, p.deep), i = Math.min(6, Math.floor(s)), f = s - i; for (const [q, w] of [[i, 1 - f], [i + 1, f]]) { seen[q][0] += light(p.c) * w; seen[q][1] += light(p.flat) * w; } }
    for (const [i, [c, flat]] of seen.entries()) rim[i] = i === 7 ? 1 : clamp(c / flat, .1, 1.05);
  }
  // the creases: what is left beside the lines between facets
  const lines = new Map();
  if (FACETS[name]) for (const f of facets) for (const [i, a] of f.entries()) { const b = f[(i + 1) % f.length], key = [a, b].map((p) => p.join()).sort().join(); if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 2) lines.set(key, { a, b, sum: Array.from({ length: 21 }, () => [0, 0, 0, .5]), n: 0 }); }
  for (const p of pixels) {
    if (!p.flat || p.deep < 1.5) continue;
    let near = 4, along = 0, line = null;
    for (const one of lines.values()) {
      const ex = one.b[0] - one.a[0], ey = one.b[1] - one.a[1], t = clamp(((p.x - one.a[0]) * ex + (p.y - one.a[1]) * ey) / (ex * ex + ey * ey), 0, 1), dx = p.x - one.a[0] - ex * t, dy = p.y - one.a[1] - ey * t, d = Math.hypot(dx, dy);
      if (d < Math.abs(near)) { near = ex * dy - ey * dx < 0 ? -d : d; along = t; line = one; }
    }
    if (!line) continue;
    const v = clamp(near + 3, 0, 6), j = Math.min(5, Math.floor(v)), fv = v - j, u = along * 2, i = Math.min(1, Math.floor(u)), fu = u - i, shade = Math.max(.4, shadeAt(p.deep));
    line.n++;
    for (const [q, w] of [[i * 7 + j, (1 - fu) * (1 - fv)], [i * 7 + j + 1, (1 - fu) * fv], [i * 7 + 7 + j, fu * (1 - fv)], [i * 7 + 8 + j, fu * fv]]) {
      for (let c = 0; c < 3; c++) line.sum[q][c] += (p.c[c] / shade - p.flat[c]) * w;
      line.sum[q][3] += w;
    }
  }
  const creases = [...lines.values()].filter((l) => l.n > 5).map(({ a, b, sum }) => [...a, ...b, hex(sum.flatMap((s) => [0, 1, 2].map((c) => 128 + s[c] / s[3] * 1.2 / 1.6)))]);
  console.log(`${name}: ${facets.length} facets, error ${Math.sqrt(before / some.length / 3).toFixed(1)} -> ${Math.sqrt(best / some.length / 3).toFixed(1)}, ${creases.length} creases`);
  return { path, facets: facets.map((f, k) => [f.flat(), planes[k].map(Math.round)]), creases, rim: hex(rim.map((v) => v * 200)) };
}

/** Every part once, with the parts that lie on it where it is measured. */
const jobs = [], kinds = {}, known = new Map();
for (const [kind, list] of Object.entries(TRACED)) {
  kinds[kind] = list.map((part, index) => {
    const key = JSON.stringify(part);
    if (!known.has(key)) { known.set(key, jobs.length); jobs.push({ part, tip: TIPS[part.w[0]?.[0].split('/')[0] ?? kind] ?? TIPS.out, over: list.slice(index + 1) }); }
    return known.get(key);
  });
}

function measurePart({ part, tip, over }) {
  const covers = over.map((p) => ({ shape: rings(p.o), ink: p.ink })), clear = (x, y) => !covers.some((p) => measure(p.shape, x, y).d < p.ink + 1.5);
  const which = part.w[0]?.[0].split('/')[0], free = which === 'plain' ? () => true : clear; // the arrow is measured where nothing lies on it
  let spot = tip, path = part.o, windows = part.w;
  if (!part.still) {
    const look = which === 'out' && part.w.length === 3 ? TIPS.plain : tip, see = look === tip ? free : () => true; // the lines of the grey arrow are too faint: it is the plain one
    path = settle(part.o, look, see, false);
    ({ path, windows } = align(path, part.w.map(([name, w]) => [name, w === part.o ? path : settle(w, look, see, true)]), part.ink, look, see));
    if (look !== tip) { // where it stands
      let best = Infinity;
      for (let dx = -3; dx <= 3; dx += .5) for (let dy = -3; dy <= 3; dy += .5) {
        let sum = 0;
        for (let y = 5; y < 250; y += 3) for (let x = 5; x < 180; x += 3) if (free(x, y)) { const a = sample(TIPS.plain, x, y), b = sample([tip[0] + dx, tip[1] + dy], x, y); if (measure(rings(path), x, y).d > -7) sum += (light(a) - light(b)) ** 2; }
        if (sum < best) { best = sum; spot = [tip[0] + dx, tip[1] + dy]; }
      }
    }
  }
  const shape = rings(path), holes = windows.map(([, w]) => rings(w)), solid = !holes.length && shape.length === 1, body = table(part.w[0]?.[0] === 'out/upper' ? 28 : 16, solid), lead = table(10), [x0, y0, x1, y1] = boxOf(shape), spots = [], dark = [];
  let thick = 1;
  for (let y = y0 - 7; y < y1 + 7; y += .7) {
    for (let x = x0 - 7; x < x1 + 7; x += .7) {
      const all = measure(shape, x, y).d;
      if (all > 2 && all < part.ink - 2 && free(x, y)) dark.push(sample(spot, x, y));
      if (all > 0) continue;
      const own = measure([shape[0]], x, y), deep = Math.abs(own.d), near = (holes.length ? holes : shape.slice(1).map((r) => [r])).map((h) => measure(h, x, y)).sort((a, b) => Math.abs(a.d) - Math.abs(b.d));
      thick = Math.max(thick, deep);
      if (holes.some((h) => measure(h, x, y).d < 0) || !free(x, y)) continue;
      const c = sample(spot, x, y), first = near[0] && Math.abs(near[0].d);
      if (near[1] && near[1].d < deep) lead.add(near[0].nx, near[0].ny, near[0].d / (near[0].d + near[1].d) * 2, c);
      else if (near[0]) { const n = deep < first ? own : near[0]; body.add(n.nx, n.ny, deep / (deep + first), c); } else spots.push([own.nx, own.ny, deep, c]);
    }
  }
  for (const [nx, ny, deep, c] of spots) body.add(nx, ny, deep / thick, c);
  return { dark, out: { path, ink: part.ink, thick: tenth(thick), body: body.done(), lead: windows.length > 1 ? lead.done() : '', windows: windows.map(([name, w]) => fitGlass(name, w, spot, free)) } };
}

if (!isMainThread) parentPort.on('message', (i) => parentPort.postMessage([i, measurePart(jobs[i])]));
else {
  const found = [], order = [...jobs.keys()].sort((a, b) => JSON.stringify(jobs[b].part).length - JSON.stringify(jobs[a].part).length);
  await Promise.all(Array.from({ length: availableParallelism() }, () => new Promise((done, failed) => {
    const worker = new Worker(new URL(import.meta.url)), next = () => { if (order.length) worker.postMessage(order.shift()); else { worker.terminate(); done(); } };
    worker.on('message', ([i, result]) => { found[i] = result; next(); }).on('error', failed);
    next();
  })));
  const dark = found.flatMap((f) => f.dark), ink = [0, 1, 2].map((c) => Math.round(dark.map((d) => d[c]).sort((a, b) => a - b)[dark.length >> 1]));
  writeFileSync(file('js/data/pointer-art.js'), `// The shapes and materials of the pointers, made by tools/pointers/fit.mjs from docs/ui-style/pointers.webp: do not edit. ui/glass-pointers.js reads it.
export const POINTER_ART = {
  ink: ${JSON.stringify(ink)},
  kinds: ${JSON.stringify(kinds)},
  parts: [
${found.map((f) => `    ${JSON.stringify(f.out)},`).join('\n')}
  ],
};
`);
}
