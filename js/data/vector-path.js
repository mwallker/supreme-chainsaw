// Geometry of the pointers, for their painter (ui/glass-pointers.js) and for tools/pointers/fit.mjs.

/** 'M' x y, 'L' x y, 'Q' cx cy x y and 'C' cx cy dx dy x y, with absolute numbers. Shapes are closed. Several 'M' make holes. */
export function rings(commands) {
  const out = [];
  let ring, x = 0, y = 0;
  for (const [, op, list] of commands.matchAll(/([MLQC])([^MLQC]*)/g)) {
    const v = list.trim().split(/[\s,]+/).map(Number);
    if (op === 'M') out.push(ring = [[x, y] = v]);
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
  return out;
}

/** @typedef {{ d: number, nx: number, ny: number }} Near */
/** How far `x, y` is from the edge of a shape made of rings, negative inside, and the way out from the nearest spot of the edge. Writes to `near`. */
export function measure(shape, x, y, near = { d: 0, nx: 0, ny: 0 }) {
  let best = Infinity, inside = false, nx = 0, ny = 0;
  for (const ring of shape) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const ax = ring[j][0], ay = ring[j][1], ex = ring[i][0] - ax, ey = ring[i][1] - ay;
      if ((ay > y) !== (ring[i][1] > y) && x < ax + (y - ay) / ey * ex) inside = !inside;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1))), dx = x - ax - ex * t, dy = y - ay - ey * t, d = dx * dx + dy * dy;
      if (d < best) { best = d; nx = dx; ny = dy; }
    }
  }
  const d = Math.sqrt(best), out = (inside ? -1 : 1) / (d || 1);
  near.d = inside ? -d : d; near.nx = nx * out; near.ny = ny * out;
  return near;
}
export const within = (ring, x, y) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[j], [bx, by] = ring[i];
    if ((ay > y) !== (by > y) && x < ax + (y - ay) / (by - ay) * (bx - ax)) inside = !inside;
  }
  return inside;
};
