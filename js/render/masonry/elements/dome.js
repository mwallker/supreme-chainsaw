// A dome of copper over a tower: on the faces of its top, each face one gore that curves in to the crown, so that a square tower has
// a cloister dome, an octagon an eight-sided one and a round tower a round one. A small stone lantern with a copper cap and a knop
// stands on the crown. The underside of its eaves is closed.
import { SURFACE } from '../materials.js';
import { PIECE } from '../paint/sheet.js';
import { unit } from '../mesh.js';
import { corners } from '../../../blueprints/tower.js';

import { COURSES, PAN, PANS, SHEET } from '../paint/copper.js';

/** The most pans that one quad of the dome shows, so that it can be taken from several places of the piece. */
const GROUP = 4;

/** Rows of the dome are one course of sheets each, so it has as many as the courses its height takes, and at least this many. */
const LEAST = 5;

/**
 * On the faces `sides` ([angle, distance], see blueprints/tower.js) at the height `y`, rising `high` to its crown. `wall` are the faces of
 * the wall below, for the eaves. `round` makes it round in the light.
 */
export function dome(m, { sides, y, high, wall, round }) {
  const c = corners(sides), n = c.length, base = Math.hypot(...c[0]);
  // Up the dome: how far in each row lies, as a share of the foot, and how high. The crown leaves room for the lantern.
  const last = Math.PI / 2 * .9, row = (a) => ({ a, k: Math.cos(a), h: Math.sin(a) / Math.sin(last) });
  let length = 0;
  for (let i = 1; i <= 40; i++) { const p = row((i - 1) / 40 * last), q = row(i / 40 * last); length += Math.hypot(base * (q.k - p.k), high * (q.h - p.h)); }
  const ROWS = Math.max(LEAST, Math.ceil(length / SHEET)), rows = Array.from({ length: ROWS + 1 }, (_, k) => row(k / ROWS * last));
  const at = (p, r) => [p[0] * r.k, y + high * r.h, p[1] * r.k];
  // Across the meridian (ρ, y) = (base cos a, high sin a / sin last) the way out is (high cos a / sin last, base sin a).
  const lit = (way, r) => { const out = high * Math.cos(r.a) / Math.sin(last); return unit([way[0] * out, base * Math.sin(r.a), way[1] * out]); };
  sides.forEach(([angle], i) => {
    // As many pans as fit the foot of the face, which grow narrower towards the crown, laid in groups of the pans of the piece.
    const p0 = c[i], p1 = c[(i + 1) % n], face = [Math.cos(angle), Math.sin(angle)], pans = Math.max(1, Math.round(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / PAN));
    const way = (p) => { if (!round) return face; const l = Math.hypot(p[0], p[1]); return [p[0] / l, p[1] / l]; };
    for (let g = 0; g < pans; g += GROUP) for (let k = 1; k <= ROWS; k++) {
      const count = Math.min(pans, g + GROUP) - g, t0 = g / pans, t1 = (g + count) / pans;
      // Which course and which pans of the piece this quad shows: another for every row and face.
      const course = (k + i * 3 + g) % COURSES, from = ((k * 5 + i * 3 + g * 7) % (PANS - count + 1)) / PANS, u0 = from, u1 = from + count / PANS;
      const a = [p0[0] + (p1[0] - p0[0]) * t0, p0[1] + (p1[1] - p0[1]) * t0], b = [p0[0] + (p1[0] - p0[0]) * t1, p0[1] + (p1[1] - p0[1]) * t1];
      const r0 = rows[k - 1], r1 = rows[k], ring = [at(a, r0), at(b, r0), at(b, r1), at(a, r1)], v = Math.min(1, Math.hypot(...ring[3].map((w, m) => w - ring[0][m])) / SHEET) / COURSES, foot = (course + 1) / COURSES;
      const normals = [lit(way(a), r0), lit(way(b), r0), lit(way(b), r1), lit(way(a), r1)];
      const mid = unit(normals.reduce((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]));
      m.dressed(PIECE.COPPER, ring, mid, [[u0, foot], [u1, foot], [u1, foot - v], [u0, foot - v]], 1, normals);
    }
  });
  if (wall) {
    const w = corners(wall);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      m.face(SURFACE.ASHLAR, [[w[i][0], y, w[i][1]], [w[j][0], y, w[j][1]], [c[j][0], y, c[j][1]], [c[i][0], y, c[i][1]]], [0, -1, 0], null, .8);
    }
  }
  // The lantern: a short stone drum on the crown, a cap of copper and a knop.
  const top = rows[ROWS], r = base * top.k * .75, y0 = y + high * top.h - .05, tall = base * .14;
  m.lathe([0, y0, 0], [[r, 0], [r, tall]], { sides: round ? 12 : n, turn: round ? 0 : Math.atan2(c[0][1], c[0][0]), piece: PIECE.BLOCK, v: [.9, .1], facets: !round });
  m.lathe([0, y0 + tall, 0], [[r * 1.3, 0], [r * 1.15, r * .35], [r * .55, r * 1.2], [r * .2, r * 1.7], [r * .3, r * 2.1], [0, r * 3.2]], { sides: 12, piece: PIECE.COPPER, v: [.99, .8, .5, .3, .2, .02] });
}
