// What every plan of dressed stone measures by: the courses and the pointed arch. A module of its own, as walls, towers and gates
// all take from it, while the plan of a wall takes the towers and gates.
import { real } from '../data/scale.js';

/** The courses of the ashlar: every top and step of a broken wall lies on one of them. */
export const COURSE = real(.375);

/**
 * A pointed arch of two arcs, each with its centre on the springing line: `wide` across, rising from `spring`. `lean` is how far the
 * centres lie inside the opposite side, as a share of the width: 0 makes the equilateral arch, .5 a round one.
 * Returns its height above the springing line.
 */
export const archRise = (wide, lean = 0) => { const r = wide * (1 - lean); return Math.sqrt(r * r - (r - wide / 2) ** 2); };
