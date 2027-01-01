// A stone spire over a tower: a pyramid on the faces of its top, with eaves a little beyond the wall, courses of ashlar that run level
// and grow shorter towards the tip, and a finial. On a round tower it is a cone, round in the light.
import { SURFACE } from '../materials.js';
import { TILE } from '../paint/ashlar.js';
import { PIECE } from '../paint/sheet.js';
import { unit } from '../mesh.js';
import { corners, lengths } from '../../../blueprints/tower.js';

/**
 * On the faces `sides` ([angle, distance], see blueprints/tower.js) at the height `y`, `high` tall. `wall` are the faces of the wall below
 * when the spire stands out over it: the eaves are closed underneath. `round` makes it a cone.
 */
export function spire(m, { sides, y, high, wall, round }) {
  const c = corners(sides), long = lengths(sides), tip = [0, y + high, 0], n = c.length;
  const normalOf = ([angle, d]) => unit([Math.cos(angle) * high, d, Math.sin(angle) * high]);
  const faces = sides.map(normalOf), at = c.map((_, i) => unit(faces[(i - 1 + n) % n].map((v, k) => v + faces[i][k])));
  let along = 0;
  sides.forEach(([, d], i) => {
    const a = c[i], b = c[(i + 1) % n], slope = Math.hypot(d, high), s0 = along, s1 = along + long[i];
    along = s1;
    // Level courses: the ashlar runs along the foot, and up the slope; at the tip the stones of a face have shrunk to nothing.
    const uv = [[(s0 + m.shift) / TILE, 0], [(s1 + m.shift) / TILE, 0], [((s0 + s1) / 2 + m.shift) / TILE, -slope / TILE]];
    m.face(SURFACE.ASHLAR, [[a[0], y, a[1]], [b[0], y, b[1]], tip], faces[i], uv, 1, round ? [at[i], at[(i + 1) % n], faces[i]] : undefined);
  });
  if (wall) {
    const w = corners(wall);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      m.face(SURFACE.ASHLAR, [[w[i][0], y, w[i][1]], [w[j][0], y, w[j][1]], [c[j][0], y, c[j][1]], [c[i][0], y, c[i][1]]], [0, -1, 0], null, .8);
    }
  }
  // The finial: a knop and a short point.
  const r = Math.max(.12, high * .02);
  m.lathe([0, y + high - r * 1.5, 0], [[0, 0], [r * .9, r * .6], [r, r * 1.3], [r * .5, r * 2.1], [r * .18, r * 2.4], [0, r * 4.2]], { sides: 8, piece: PIECE.BLOCK, v: [.9, .75, .55, .35, .25, .1] });
}
