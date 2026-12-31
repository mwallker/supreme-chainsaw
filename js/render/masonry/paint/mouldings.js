// Long stones for whatever runs along a wall: the plinth, the course under the windows, the cornice, the hood over an arch and the
// cap of a buttress. A moulding shows a strip of them, bent over its profile.
import { course, joints, UNIT } from './limestone.js';

export const MOULDING = [4 * UNIT, 120];

export function paintMoulding(p, rand) {
  return course(joints(p), rand, 0, p.h, UNIT * .6, UNIT * 1.15, -rand() * 80);
}
