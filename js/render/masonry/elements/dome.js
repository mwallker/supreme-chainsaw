// A dome of copper over a tower, on the faces of its top: a square tower has a cloister dome, an octagon an eight-sided one and a round
// tower a round one. Its outline is one of DOME_FORM: a round dome that rises from a flared skirt, or a bell, the helm of the towers of
// central Europe, that flares at the foot, swells, and draws in to a neck. A stone lantern stands on the crown under a copper cap
// with a knop and a spike. Sheets of copper are laid at their real size: as many pans as fit each face, a course of sheets on each row.
import { DOME_FORM } from '../../../data/enums.js';
import { SURFACE } from '../materials.js';
import { PIECE } from '../paint/sheet.js';
import { unit } from '../mesh.js';
import { corners } from '../../../blueprints/tower.js';
import { COURSES, PAN, PANS, SHEET } from '../paint/copper.js';

/** The most pans that one quad of the dome shows, so that it can be taken from several places of the piece. */
const GROUP = 4;
/** The least rows up the dome, so that its outline stays smooth where its sheets are long. */
const LEAST = 8;
/** How wide the lantern is, as a share of the foot of the dome; the crown of the dome ends there. */
const LANTERN = .24;

/** The round dome: a skirt that flares out at the foot, then a quarter of an ellipse up to the lantern. */
function roundOutline() {
  const pts = [[1, 0], [.975, .03], [.955, .07]], end = Math.acos(LANTERN / .955);
  for (let i = 1; i <= 12; i++) { const a = i / 12 * end; pts.push([.955 * Math.cos(a), .07 + .93 * Math.sin(a) / Math.sin(end)]); }
  return pts;
}
/**
 * Outlines from the foot to the lantern, as [share of the foot, share of the height]. The bell rises a third higher than the height it
 * is given.
 */
const FORMS = {
  [DOME_FORM.ROUND]: { rise: 1, points: roundOutline() },
  [DOME_FORM.BELL]: { rise: 1.35, points: [[1, 0], [.92, .05], [.87, .12], [.87, .22], [.84, .34], [.75, .46], [.6, .57], [.44, .66], [.33, .74], [.27, .83], [.25, .92], [LANTERN, 1]] },
};

/** A smooth curve through `points`, Catmull-Rom, `each` samples between two of them. */
function smooth(points, each = 8) {
  const out = [], n = points.length, p = (i) => points[Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < n - 1; i++) for (let s = 0; s < each; s++) {
    const t = s / each, a = p(i - 1), b = p(i), c = p(i + 1), d = p(i + 2);
    out.push([0, 1].map((m) => .5 * (2 * b[m] + (-a[m] + c[m]) * t + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t * t + (-a[m] + 3 * b[m] - 3 * c[m] + d[m]) * t * t * t)));
  }
  out.push(points[n - 1]);
  return out;
}

/**
 * On the faces `sides` ([angle, distance], see blueprints/tower.js) at the height `y`, rising `high` to its lantern, of `form`. `wall`
 * are the faces of the wall below, for the ledge between them. `round` makes it round in the light.
 */
export function dome(m, { sides, y, high, wall, round, form = DOME_FORM.ROUND }) {
  const c = corners(sides), n = c.length, base = Math.hypot(...c[0]), F = FORMS[form] || FORMS[DOME_FORM.ROUND], tall = high * F.rise;
  // Rows along the outline, each about one sheet long, so that the sheets keep their size from the foot to the crown.
  const curve = smooth(F.points), along = [0];
  for (let i = 1; i < curve.length; i++) along.push(along[i - 1] + Math.hypot(base * (curve[i][0] - curve[i - 1][0]), tall * (curve[i][1] - curve[i - 1][1])));
  const length = along.at(-1), ROWS = Math.max(LEAST, Math.ceil(length / SHEET));
  const rows = Array.from({ length: ROWS + 1 }, (_, k) => {
    const s = length * k / ROWS; let i = 1;
    while (i < curve.length - 1 && along[i] < s) i++;
    const t = (s - along[i - 1]) / (along[i] - along[i - 1] || 1), a = curve[i - 1], b = curve[i];
    // The tangent of the outline there, (dρ, dy), for the way out across it.
    return { k: a[0] + (b[0] - a[0]) * t, h: a[1] + (b[1] - a[1]) * t, dr: base * (b[0] - a[0]), dy: tall * (b[1] - a[1]), slant: length / ROWS };
  });
  const at = (p, r) => [p[0] * r.k, y + tall * r.h, p[1] * r.k];
  const lit = (way, r) => unit([way[0] * r.dy, -r.dr, way[1] * r.dy]);
  sides.forEach(([angle], i) => {
    // As many pans as fit the foot of the face, which grow narrower towards the crown, laid in groups of the pans of the piece.
    const p0 = c[i], p1 = c[(i + 1) % n], face = [Math.cos(angle), Math.sin(angle)], pans = Math.max(1, Math.round(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / PAN));
    const way = (p) => { if (!round) return face; const l = Math.hypot(p[0], p[1]); return [p[0] / l, p[1] / l]; };
    for (let g = 0; g < pans; g += GROUP) for (let k = 1; k <= ROWS; k++) {
      const count = Math.min(pans, g + GROUP) - g, t0 = g / pans, t1 = (g + count) / pans;
      // Which course and which pans of the piece this quad shows: another for every row and face.
      const course = (k + i * 3 + g) % COURSES, from = ((k * 5 + i * 3 + g * 7) % (PANS - count + 1)) / PANS, u0 = from, u1 = from + count / PANS;
      const a = [p0[0] + (p1[0] - p0[0]) * t0, p0[1] + (p1[1] - p0[1]) * t0], b = [p0[0] + (p1[0] - p0[0]) * t1, p0[1] + (p1[1] - p0[1]) * t1];
      const r0 = rows[k - 1], r1 = rows[k], ring = [at(a, r0), at(b, r0), at(b, r1), at(a, r1)], v = Math.min(1, r1.slant / SHEET) / COURSES, foot = (course + 1) / COURSES;
      const normals = [lit(way(a), r0), lit(way(b), r0), lit(way(b), r1), lit(way(a), r1)];
      const mid = unit(normals.reduce((s, w) => [s[0] + w[0], s[1] + w[1], s[2] + w[2]], [0, 0, 0]));
      m.dressed(PIECE.COPPER, ring, mid, [[u0, foot], [u1, foot], [u1, foot - v], [u0, foot - v]], 1, normals);
    }
  });
  if (wall) {
    // The ledge between the top of the wall and the foot of the dome.
    const w = corners(wall);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      m.face(SURFACE.ASHLAR, [[w[j][0], y, w[j][1]], [w[i][0], y, w[i][1]], [c[i][0], y, c[i][1]], [c[j][0], y, c[j][1]]], [0, 1, 0], null, .85);
    }
  }
  // The lantern: a stone drum with a moulded foot and top, under a copper cap that swells into a small bell, a knop and a spike.
  const r = base * LANTERN * .92, y0 = y + tall - .05, drum = r * 1.5, sidesOf = round ? 16 : n, turn = round ? 0 : Math.atan2(c[0][1], c[0][0]);
  m.lathe([0, y0, 0], [[r * 1.12, 0], [r * 1.12, r * .12], [r, r * .16], [r, drum], [r * 1.14, drum + r * .04], [r * 1.14, drum + r * .16]], { sides: sidesOf, turn, piece: PIECE.BLOCK, v: [.95, .85, .8, .2, .15, .05], facets: !round });
  m.lathe([0, y0 + drum + r * .16, 0], [[r * 1.24, 0], [r * 1.05, r * .22], [r * .74, r * .5], [r * .7, r * .78], [r * .62, r * 1.02], [r * .32, r * 1.24], [r * .14, r * 1.4], [r * .14, r * 1.62],
    [r * .24, r * 1.7], [r * .26, r * 1.84], [r * .2, r * 1.96], [r * .07, r * 2.02], [r * .05, r * 2.9], [0, r * 3.3]], { sides: 16, piece: PIECE.COPPER, v: [.99, .9, .8, .72, .64, .55, .5, .45, .4, .35, .3, .26, .1, .02] });
}
