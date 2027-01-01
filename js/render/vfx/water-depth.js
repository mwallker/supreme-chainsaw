// How deep open water is: the further from its banks, the deeper. The painter of the water shows this depth, and the maps of the playground
// follow it, so what looks too deep to wade cannot be waded. No DOM, so tests can import it.
import { T } from '../../data/tiles.js';
import { CELL, hexRange, hx, hz } from '../../gameplay/hex.js';

/** Depth in metres so many metres from the nearest bank. */
export const depthAt = far => .95*(1-Math.exp(-far/1.05));
/** Up to the hips, in metres. Nobody walks through deeper water. */
export const WADE = .68;

/** Turns the shallows of a map that are deeper than WADE into deep water, and keeps the depth of each cell in `map.depth`. */
export function fathom(map) {
  const wet = map.tiles.map(t=>+(t===T.SHALLOW || t===T.DEEP)), reach = Math.ceil(2.6/CELL), depth = map.depth = new Float32Array(wet.length);
  for (let y=0;y<map.H;y++) for (let x=0;x<map.W;x++) {
    const k = map.idx(x,y);
    if (!wet[k]) continue;
    // Beyond the edge of the map the river goes on. The bank runs between the last wet cell and the first dry one.
    let far = 2.6;
    for (const [i,j] of hexRange(x,y,reach)) if (map.inb(i,j) && !wet[map.idx(i,j)]) far = Math.min(far,Math.hypot(hx(i,j)-hx(x,y),hz(i,j)-hz(x,y))-CELL/2);
    depth[k] = depthAt(far);
    map.tiles[k] = depth[k]>WADE ? T.DEEP : T.SHALLOW;
  }
}
