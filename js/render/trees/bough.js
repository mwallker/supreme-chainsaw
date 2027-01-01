import { mulberry32 } from '../../rng.js';
import { lerp } from '../../blueprints/tree-lines.js';

// How twigs lie on a bough of a pine. Near by grow.js lays a strip of needles along each of them, and for trees further away
// painter.js paints the same twigs on one card, so that a bough keeps its shape when the level of detail changes.

/** A painted strip of needles, in metres on a tree of common size. */
export const STRIP = {wide:.15, long:1.05};
/** A card is so many times as long as its bough, and so many times that wide, because twigs reach past the tip and to the sides. */
export const CARD = {long:1.06, wide:1.06};
const FROM = .06, TO = .93, APART = .62; // where the first and the last twigs start, and how far apart they are in widths of a strip

/**
 * Boughs with few twigs, for short ones, up to many, two of each. Lengths are shares of the length of the bough: a twig starts `d` from the
 * trunk, on the side `hand`, leads as far to that side as `slope` times forward, and is `long`. `wide` is how wide a strip is on it.
 */
export const boughs = [5,9,14,20].flatMap(rows=>[0,1].map(k=>{
  const rand = mulberry32(5100+rows*37+k), S = (a,b)=>lerp(a,b,rand()), wide = (1-FROM)/(rows*APART), twigs = [];
  for (let j=0;j<rows;j++) for (const hand of [-1,1]) {
    const d = lerp(FROM,TO,(j+.5+hand*.22+S(-.1,.1))/rows), slope = lerp(1.25,.8,d)*S(.7,1.3), room = (CARD.wide/2-.02)*Math.hypot(1,slope)/slope;
    twigs.push({d, hand, slope, long:Math.min(room,Math.max(wide*1.1,.56*(1.08-d)**.8*S(.62,1.16)))});
  }
  return {rows, wide, twigs};
}));
/** The number of the bough whose twigs lie as close as they should on one of `long` metres; `pick` from 0 to 1 chooses between those. */
export const boughFor = (long,strip,pick) => {
  const rows = long*(1-FROM)/(strip*APART), off = ({rows:own}) => Math.abs(Math.log(own/rows)), best = Math.min(...boughs.map(off)), fit = boughs.flatMap((b,i)=>off(b)<=best+1e-9 ? [i] : []);
  return fit[Math.floor(pick*fit.length)];
};
