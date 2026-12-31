// Battlements over a tower: a parapet that stands out on a row of corbels, with merlons at every corner and gaps of the same width
// between them, each merlon and the parapet between them under a coping. Inside lies the walk on the roof of the tower. A wall has
// the parapet without merlons, flat on top under its coping: teeth along the top of a wall look unfinished.
import { SURFACE } from '../materials.js';
import { PIECE } from '../paint/sheet.js';
import { corners, grown, lengths } from '../../../blueprints/tower.js';
import { faceFrame } from './tower-body.js';

/**
 * On the faces `sides` of the top of the tower, whose walls end at `y`. `P` are the sizes of the parapet (blueprints/tower.js). On a `round`
 * tower each wide face carries one merlon and each narrow face between them is a gap, as its faces are too short for more.
 * `flat` leaves the merlons out and lays a coping all along the parapet.
 */
export function battlement(m, { sides, y, P, round = false, flat = false }) {
  const outer = grown(sides, P.out), inner = grown(sides, P.out - P.thick), wall = corners(sides), o = corners(outer), i2 = corners(inner);
  const n = sides.length, top = y + P.high, coping = P.high * .08, at = (p, h) => [p[0], h, p[1]];
  // Corbels under the parapet, each of two blocks stepped out, and the underside of the parapet between them.
  sides.forEach((_, i) => {
    const L = lengths(sides)[i], count = Math.max(1, Math.round(L / (P.corbel * 1.7))), w = P.corbel * .28;
    m.within(faceFrame(sides, i), () => {
      for (let k = 0; k < count; k++) {
        const x = -L / 2 + L * (k + .5) / count;
        m.box([x - w, y - P.corbel * .5, 0], [x + w, y, P.out], { piece: PIECE.BLOCK, skip: ['back', 'top'] });
        m.box([x - w * .85, y - P.corbel, 0], [x + w * .85, y - P.corbel * .5, P.out * .55], { piece: PIECE.BLOCK, skip: ['back', 'top'] });
      }
    });
    const j = (i + 1) % n;
    m.face(SURFACE.ASHLAR, [at(wall[i], y), at(wall[j], y), at(o[j], y), at(o[i], y)], [0, -1, 0], null, .8);
  });
  // The parapet: outside, inside and its top under a coping, and the walk.
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, [angle] = sides[i], out = [Math.cos(angle), 0, Math.sin(angle)];
    m.face(SURFACE.ASHLAR, [at(o[i], y), at(o[j], y), at(o[j], top), at(o[i], top)], out);
    m.face(SURFACE.ASHLAR, [at(i2[j], y), at(i2[i], y), at(i2[i], top), at(i2[j], top)], out.map((v) => -v), null, .85);
    m.face(SURFACE.ASHLAR, [at(o[i], top), at(o[j], top), at(i2[j], top), at(i2[i], top)], [0, 1, 0]);
  }
  m.face(SURFACE.ASHLAR, i2.map((p) => at(p, y + .02)), [0, 1, 0], null, .8);
  if (flat) {
    outer.forEach((_, i) => {
      const L = lengths(outer)[i];
      m.within(faceFrame(outer, i), () => m.box([-L / 2, top, -P.thick - .03], [L / 2, top + coping * 1.5, .03], { piece: PIECE.MOULDING, skip: ['bottom'] }));
    });
    return;
  }
  // Merlons along every face of the parapet, from corner to corner.
  outer.forEach((_, i) => {
    if (round && i % 2) return;
    const L = lengths(outer)[i], count = round ? 1 : Math.max(1, Math.round((L + P.gap) / (P.tooth + P.gap))), w = count > 1 ? (L - (count - 1) * P.gap) / count : L;
    m.within(faceFrame(outer, i), () => {
      for (let k = 0; k < count; k++) {
        const x0 = -L / 2 + k * (w + P.gap), x1 = x0 + w;
        m.box([x0, top, -P.thick], [x1, top + P.merlon, 0], { skip: ['bottom', 'top'] });
        m.box([x0 - .02, top + P.merlon, -P.thick - .03], [x1 + .02, top + P.merlon + coping, .03], { piece: PIECE.MOULDING, skip: ['bottom'] });
      }
    });
  });
}
