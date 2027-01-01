// One large dressed stone, for what is cut from a single block: the bell and the slab of a capital, the base of a column and the
// spire of a pinnacle.
import { dressedStone, joints } from './limestone.js';

export const BLOCK = [400, 280];

export function paintBlock(p, rand) {
  return dressedStone(joints(p), rand, 0, 0, p.w, p.h, { gap: 7, off: 4 });
}
