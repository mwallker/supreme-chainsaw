import { REGION } from '../enums.js';
import { mulberry32 } from '../../rng.js';

const lerp = (a,b,t) => a+(b-a)*t;

// Roof shingles as solid pieces. Each board has a broken front edge, gaps beside it and sometimes a split.
// textures.js projects these solids on two planes, from above and from the front, and works out the shade in their
// joints. elements.js puts the result on flat faces, so both have to read the same boards: a face for every board at the
// eaves, and one plane for all boards of a `course`, whose own heights and tilts are left to the normal map.
//
// x runs along the course in metres. y goes up the slope and counts courses. z is the height above the slope.
export const COURSE = .46;           // metres of slope in one course
export const TOP = {from:-.2, to:1.14}; // the part of y in the view from above
export const END = {from:0, to:.2};     // the part of z in the view from the front
export const strips = {course:12, eave:6};
const THICK = {course:.11, eave:.165};
const BACK = .035, LONG = 1.42;     // height of a board at its upper end, and where that is
/** The plane of a flat course: its straight front edge in y, its height there, and the height above any y. */
export const FLAT = {front:-.05, z:.175, low:.06, height:y=>FLAT.z-(y-FLAT.front)*(FLAT.z-BACK)/(LONG-FLAT.front)};

const made = new Map();
/** The two or three boards of one strip, a metre long. */
export function strip(kind,i) {
  const id = kind+i;
  if (made.has(id)) return made.get(id);
  const rand = mulberry32((kind===REGION.EAVE ? 9100 : 5200)+i*77), n = 2+(rand()<.6 ? 1 : 0), cuts = [0], list = [];
  for (let k=1;k<n;k++) cuts.push((k+(rand()-.5)*.3)/n);
  cuts.push(1);
  for (let k=0;k<n;k++) {
    const a = cuts[k], b = cuts[k+1], w = b-a, eave = kind===REGION.EAVE, short = rand();
    // The boards of a flat course end at its front or a little above it, where the painting shows a notch.
    const foot = eave ? (short-.5)*.13-.04 : FLAT.front+.016+.1*short**1.5, skew = (rand()-.5)*(eave ? .035 : .024);
    const z = eave ? .172+rand()*.022 : FLAT.height(foot)-.012*rand(), m = 4;
    // Mostly a thin worn edge, here and there a proper chip. The corners are always knocked off a little.
    const knots = Array.from({length:m+1},(_,j)=>{
      const inner = j>0 && j<m, wide = inner ? (rand()<.42 ? .034+.018*rand() : .006+.008*rand()) : .016+.018*rand();
      return {x:lerp(a,b,inner ? (j+(rand()-.5)*.7)/m : j/m), wide, deep:wide*(.6+.45*rand())};
    });
    const board = {a, b, foot, z, thick:THICK[kind], knots, tilt:(rand()-.5)*.1, seed:Math.floor(rand()*900),
      art:((kind===REGION.EAVE ? i+3 : i)*5+k*7)%12, // no painting twice in a strip, and all of them equally often
      flip:rand()<.5, start:.02+.2*rand(), // half of the paintings are mirrored, and each shows a different length
      crack:rand()<.3 ? {x:a+w*(.25+.5*rand()), long:.07+.1*rand()} : null,
      tone:.84+.28*rand(), warm:(rand()-.5)*.13,
      /** The front edge, before anything broke off. */
      line:x=>foot+skew*(1-2*(x-a)/w),
      /** The upper surface. */
      height:y=>z-(y-foot)*(z-BACK)/(LONG-foot),
      /** How far the broken edge reaches up the board (`wide`) and down its end (`deep`), in metres. */
      chip(x) {
        let j = 1;
        while (j<m && x>knots[j].x) j++;
        const p = knots[j-1], q = knots[j], t = Math.max(0,Math.min(1,(x-p.x)/(q.x-p.x)));
        return {wide:lerp(p.wide,q.wide,t), deep:lerp(p.deep,q.deep,t), facet:j};
      }};
    list.push(board);
  }
  made.set(id,list);
  return list;
}
