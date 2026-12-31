// The block of a gatehouse (blueprints/gate.js): a deep wall with the gate passage through it under a ring of voussoirs that runs from the
// field to the bailey, a hood over it on both faces, a parapet on top, flat unless the plan asks for merlons, and the curtain walls that run on from the towers. The towers
// themselves are built by build.js as towers.
import { TOWER } from '../../../blueprints/tower.js';
import { battlement } from './battlement.js';
import { hood, voussoirs } from './arch.js';
import { PROFILE, lining, outside, run } from './mouldings.js';
import { wallBody } from './wall.js';

/** A straight block from x0 to x1 and z0 to z1 as the faces of a tower (blueprints/tower.js), for its battlements. */
const box = (x0, x1, z0, z1) => [[Math.PI / 2, z1], [0, x1], [-Math.PI / 2, -z0], [Math.PI, -x0]];

export function gatehouse(m, plan, bottom, rand) {
  const G = plan.sizes, T = TOWER, o = plan.passage, zf = plan.deep / 2, zb = -zf, x = plan.x;
  wallBody(m, { x0: -x, x1: x, bottom, top: [[-x, plan.high]], thick: plan.deep, ground: [o], ring: G.ring });
  voussoirs(m, o, { ring: G.ring, z0: zb, z1: zf, from: rand() * 1.5 });
  for (const [z, side] of [[zf, 1], [zb, -1]]) hood(m, o, { ring: G.ring, z, side, size: G.hood, from: rand() * 1.5 });
  const plinth = PROFILE.plinth(T.plinth.high, T.plinth.out), half = o.wide / 2;
  for (const [a, b] of outside(-x, x, [[-half, half]])) {
    run(m, [a, zf], [b, zf], 0, [0, 1], plinth, rand, { ends: [a > 0 ? [-1, 1] : null, b < 0 ? [1, 1] : null] });
    run(m, [b, zb], [a, zb], 0, [0, -1], plinth, rand, { ends: [b < 0 ? [1, -1] : null, a > 0 ? [-1, -1] : null] });
  }
  // Through the passage along both its sides, mitred where it turns in from the faces.
  lining(m, [[-half, zf], [-half, zb]], [0, 1], [0, -1], 0, plinth, rand);
  lining(m, [[half, zb], [half, zf]], [0, -1], [0, 1], 0, plinth, rand);
  battlement(m, { sides: box(-x, x, zb, zf), y: plan.high, P: T.parapet, flat: !plan.merlons });
  const c = plan.curtain;
  if (!c) return;
  for (const side of [-1, 1]) {
    // A plain stretch of wall from the middle of the tower outwards, with a walk behind its battlements.
    const [x0, x1] = side > 0 ? [c.from, c.to] : [-c.to, -c.from], t = c.thick / 2;
    wallBody(m, { x0, x1, bottom, top: [[x0, c.high]], thick: c.thick, ring: G.ring });
    run(m, [x0, t], [x1, t], 0, [0, 1], plinth, rand);
    run(m, [x1, -t], [x0, -t], 0, [0, -1], plinth, rand);
    battlement(m, { sides: box(x0, x1, -t, t), y: c.high, P: T.parapet, flat: !plan.merlons });
  }
}
