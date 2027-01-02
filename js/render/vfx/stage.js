// Where the effects of the showroom play. A module of its own, as the ground of a biome and what is laid on it, such as roads, both
// count from it.
import { worldToHex } from '../../gameplay/hex.js';
import { HOME } from './relief.js';

// Every effect plays on the same spot in every biome. Keep it flat, dry and clear.
// It lies in the middle of a plot 40 m wide, and that in the middle of a map of SIDE x SIDE cells, see relief.js.
const [middleX,middleY] = worldToHex(HOME.x+20.25,HOME.z+17.57);
export const stage = {x:middleX, y:middleY, radius:4.3};
