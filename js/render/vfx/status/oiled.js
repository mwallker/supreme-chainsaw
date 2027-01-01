// How a creature with the status "oiled" looks, in two variants. See statuses.js for the table.
//   a  a dense black film from the top down, with thin threads that stretch, snap and let small drops fall
//   b  oil on the shoulders and in long runs, with a pool under the feet
// Oil is slow and heavy, and it stays dark: all light on it is a reflection.
import * as THREE from 'three';
import { SURFACE } from '../../../gameplay/enums.js';
import { hash } from '../../../rng.js';
import { DROP, STAIN, STRAND } from './sprites.js';
import { oiledFilmHead, oiledFilmColor, oiledFilmVertex, oiledRunsHead, oiledRunsColor, oiledShine } from '../../shaders/status-oiled.glsl.js';

const INK = new THREE.Color().setRGB(0.085, 0.060, 0.082), POOL = new THREE.Color().setRGB(0.070, 0.050, 0.066), GRAVITY = 9.8;

/** Where a person holds a weapon, and its tip. The film leaves it free, so that it still reads as a weapon. */
function heldBy({ hands: [left, right], legs, scale, head, high, spots }) {
  const grip = [-left[0], left[1], left[2]], long = Math.hypot(right[0] - grip[0], right[1] - grip[1], right[2] - grip[2]);
  if (legs.length === 4) return [grip];
  if (long > 0.12 * scale) return [grip.map((v, i) => v + (right[i] - v) * 0.25), right];
  // The model does not tell of a weapon. What stands higher than the head, and beside it, is a staff.
  const top = spots.reduce((p, q) => q.y > p.y ? q : p);
  return top.y > head.y + head.r && Math.hypot(top.x - head.x, top.z - head.z) > head.r * 1.3 ? [[top.x, 0, top.z], [top.x, high, top.z]] : [grip];
}

/** Up to `n` places from which oil hangs: the hands, then what sticks out furthest, well apart from each other. Worked out once for a body. */
function edgesOf(body, seed, n) {
  const { high, scale, x, z } = body, far = 0.17 * scale, found = [];
  const take = (p) => {
    if (found.length < n && p[1] > high * 0.12 && !found.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < far)) found.push(p);
  };
  const [grip, tip] = heldBy(body);
  take(body.hands[0]);
  take(tip ? grip : body.hands[1]);
  const reach = (p, i) => Math.hypot(p[0] - x, p[2] - z) / body.widest + 0.7 * hash(i, 11, seed);
  body.eaves.map((p, i) => [reach(p, i), p]).sort((p, q) => q[0] - p[0]).forEach(([, p]) => take(p));
  // A slime has no edges: oil lets go of its sides.
  body.spots.map((s, i) => [reach([s.x, s.y, s.z], i), s]).sort((p, q) => q[0] - p[0]).forEach(([, s]) => {
    if (s.ny < 0.35) take([s.x + s.nx * 0.02 * scale, s.y, s.z + s.nz * 0.02 * scale]);
  });
  return found;
}
const edges = (body, layer, n) => (layer.data.edges ||= edgesOf(body, layer.seed, n));

/** A strand grows out of the film, stretches, snaps, and its lower end falls as a drop. */
function strand(body, k, t, air, layer, i, long, thick, every) {
  const place = layer.data.edges[i];
  if (!place) return;
  const { scale, move } = body, x = place[0], y = place[1], z = place[2], life = every * (0.85 + 0.4 * hash(i, 1, layer.seed)), at = t / life + hash(i, 2, layer.seed), u = at - Math.floor(at);
  const full = Math.min(long * scale * (0.7 + 0.6 * hash(i, 3, layer.seed)), y * 0.7), thicker = thick * scale * (0.8 + 0.4 * hash(i, 4, layer.seed)), top = y + 0.012 * scale;
  if (u < 0.62) {
    // It lags behind a body that walks.
    const s = u / 0.62, length = full * (0.12 + 0.88 * s * s * s), lag = 0.10 * length / scale, width = Math.min(thicker * (1.15 - 0.35 * s), length * 0.45);
    air.line(STRAND, x, top, z, x - move.x * lag, top - length, z - move.z * lag, width, INK, k, i);
    return;
  }
  const s = (u - 0.62) * life, back = full * 0.45 * Math.max(0, 1 - s * 2.2);
  if (back > 0.01) air.line(STRAND, x, top, z, x, top - back - 0.02 * scale, z, Math.min(thicker * 0.75, back * 0.45), INK, k, i);
  const fall = top - full * 0.93 - 0.5 * GRAVITY * s * s, r = thicker * 1.05;
  if (fall > r) air.sprite(DROP, x - move.x * s, fall, z - move.z * s, r, r * (1.35 + 1.6 * s), INK, k, i);
  else {
    const since = s - Math.sqrt(Math.max(0, top - full * 0.93) / (0.5 * GRAVITY)), size = r * (3.0 + 2.2 * Math.min(1, since * 6));
    if (body.under !== SURFACE.OIL) air.flat(STAIN, x - move.x * s, z - move.z * s, size, size, POOL, 0.8 * k * Math.max(0, 1 - since / (life * 0.38 - s + since)), i * 0.37, i, 0.12);
  }
}

/** How far the feet reach from the middle, for the pool. */
function footOf(body) {
  let far = 0;
  for (const { x, z, r } of body.legs) far = Math.max(far, Math.hypot(x - body.x, z - body.z) + r);
  if (!far) for (let i = 0; i < 8; i++) far += body.reachAt(0.04, i * Math.PI / 4) / 8;
  return far;
}

const uniforms = (body) => {
  const [grip, tip] = heldBy(body), free = tip ? [grip, tip] : [[0, -9, 0], [0, -10, 0]];
  return {
    oiled_mid: { value: new THREE.Vector2(body.x, body.z) }, oiled_grip: { value: new THREE.Vector3(...free[0]) }, oiled_tip: { value: new THREE.Vector3(...free[1]) },
    oiled_bare: { value: body.head.r < body.high * 0.3 ? 1 : 0 }, // whether it has a head apart from the body
    oiled_low: { value: body.legs.length || body.head.r > body.high * 0.3 ? 0 : 0.18 }, // a robe is narrow at the top: the film runs further down it
  };
};

export default {
  a: {
    name: 'black film',
    grow: 1.1, fade: 0.7,
    skin: { head: oiledFilmHead, vertex: oiledFilmVertex, color: oiledFilmColor, shine: oiledShine, uniforms },
    air(body, k, t, air, layer) {
      const n = edges(body, layer, 6).length;
      for (let i = 0; i < n; i++) strand(body, k, t, air, layer, i, 0.20, 0.028, 3.2);
    },
  },
  b: {
    name: 'dripping',
    grow: 1.4, fade: 0.7,
    skin: { head: oiledRunsHead, color: oiledRunsColor, shine: oiledShine, uniforms },
    /** The pool grows while the body stands. When it walks off the pool goes, and only spots stay behind. */
    update(body, k, t, dt, layer) {
      const { data } = layer, still = body.pace < 0.25;
      data.pool = Math.max(0, Math.min(1, (data.pool ?? 0.35) + (still ? dt / 6 : -dt / 0.5)));
    },
    air(body, k, t, air, layer) {
      const { move, widest, scale, x, z } = body, { seed } = layer, n = edges(body, layer, 6).length;
      for (let i = 0; i < n; i++) strand(body, k, t, air, layer, i, 0.30, 0.065, 2.4);
      if (body.under === SURFACE.OIL) return;
      const foot = layer.data.foot ||= footOf(body), pool = layer.data.pool ?? 0.35, size = (foot + 0.10 * scale) * (1.7 + 0.9 * pool) * k, wet = k * Math.min(1, pool * 4);
      air.flat(STAIN, x, z, size * 1.15, size, POOL, 0.94 * wet, seed * 0.37 % 1, seed, 0.24);
      air.flat(STAIN, x + 0.40 * size * Math.cos(seed * 2.4), z + 0.40 * size * Math.sin(seed * 2.4), size * 0.66, size * 0.5, POOL, 0.92 * wet, (seed * 0.61 + 0.3) % 1, seed * 1.7, 0.16);
      // Spots of the way it came.
      const trail = Math.min(1, body.pace * 1.5) * k;
      if (trail > 0.05) for (let i = 0; i < 6; i++) {
        const at = t / 2.4 + i / 6, u = at - Math.floor(at), id = Math.floor(at) * 7 + i, s = u * 2.4, r = (0.12 + 0.14 * hash(id, 5, seed)) * scale, side = (hash(id, 6, seed) - 0.5) * widest;
        air.flat(STAIN, x + side - move.x * s, z + side * 0.6 - move.z * s, r * 1.3, r, POOL, 0.85 * trail * Math.min(1, u * 12) * Math.min(1, (1 - u) * 2.5), hash(id, 7, seed), id, 0.15);
      }
    },
  },
};
