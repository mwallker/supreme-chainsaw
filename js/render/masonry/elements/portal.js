// A portal: an open arch whose sides step back in orders, as the doors of Gothic churches. In each face of the wall the outer order is
// cut, `order` wider on each side than the inner opening and `depth` deep; behind it the wall steps in to the inner opening, which goes
// through the middle. The arches of both orders are concentric, each with its ring of wedge stones. The opening is that of
// blueprints/masonry.js with `order` and `depth`.
import { SURFACE } from '../materials.js';
import { voussoirs } from './arch.js';

/** The sides of an opening from `bottom` to its springing, `grow` outside its edges, through the wall from `z0` to `z1`. */
function jambs(m, open, grow, bottom, z0, z1) {
  const left = open.mid - open.wide / 2 - grow, right = open.mid + open.wide / 2 + grow;
  m.reveal([[right, bottom], [right, open.spring]], z0, z1);
  m.reveal([[left, open.spring], [left, bottom]], z0, z1);
}

/** The portal `open` through the wall from `zb` to `zf`, standing on `bottom`, with voussoirs `ring` deep round its outer arch. */
export function portal(m, open, { ring, zf, zb, bottom, from = 0 }) {
  const { order, depth, mid, wide, spring } = open;
  for (const [z, side] of [[zf, 1], [zb, -1]]) {
    const step = z - side * depth, [z0, z1] = side > 0 ? [step, z] : [z, step];
    // The outer order: its ring in the face of the wall, its soffit and its sides.
    voussoirs(m, open, { ring, z0, z1, grow: order, faces: [[z, side]], from });
    jambs(m, open, order, bottom, z0, z1);
    // The step back to the inner order: wedge stones round the inner arch, and the ashlar below them.
    voussoirs(m, open, { ring: order, z0: step, z1: step, faces: [[step, side]], soffit: false, from: from + .9 });
    for (const [a, b] of [[mid - wide / 2 - order, mid - wide / 2], [mid + wide / 2, mid + wide / 2 + order]]) m.face(SURFACE.ASHLAR, [[a, bottom, step], [b, bottom, step], [b, spring, step], [a, spring, step]], [0, 0, side]);
  }
  // The inner order through the middle of the wall.
  voussoirs(m, open, { ring: 0, z0: zb + depth, z1: zf - depth, faces: [], from: from + 1.7 });
  jambs(m, open, 0, bottom, zb + depth, zf - depth);
}
