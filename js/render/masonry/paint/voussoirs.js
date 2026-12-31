// The wedge stones round an arch, painted as one long course. Its joints run across it, so laid along a curve they point to the
// middle of the arch by themselves, as voussoirs do. The soffit of the arch shows the same stones from below.
import { course, joints } from './limestone.js';
import { UNIT } from './limestone.js';

/** Size in painted units: four units of the world along the arch, and the depth of the ring across. */
export const VOUSSOIRS = [4 * UNIT, 180];

export function paintVoussoirs(p, rand) {
  return course(joints(p), rand, 0, p.h, UNIT * .26, UNIT * .36, -rand() * 40);
}
