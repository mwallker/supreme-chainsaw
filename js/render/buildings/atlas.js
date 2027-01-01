// Where each painted piece sits on the shared texture sheet. Pure layout, so geometry can be made before
// the sheet is painted. Sizes are in units of a sheet 2048 wide; about 400 units are one metre.
import { REGION } from '../enums.js';
import { strips } from './shingles.js';

export const SHEET = 2048, TALL = 4096, PAD = 7; // width, height and the margin round a piece

// A chimney: its width and depth, the length round it, and the corners along that length, in metres.
const across = .62, deep = .8, round = 2*(across+deep);
export const STACK = {across, deep, round, corners:[0,across,across+deep,2*across+deep], margin:.05, courses:4};

// The courses of the fieldstone wall. The lines above the courses in `flat` run level, so that a gable, which is higher
// than the painting, can go on from the first of them with the part above the second.
export const COURSES = {rows:7, overhang:14, flat:[1,4], high:680};
/** How far down the painting the line above course `i` runs, 0 to 1. */
export const wallLine = i => i*(COURSES.high+COURSES.overhang)/COURSES.rows/COURSES.high;

/** How wide a beam the paintings `timber` and `balk` show, in metres, how long, and how many beams there are. */
export const TIMBER = .2, BALK = .38, LONG = 2.1, TIMBERS = 6;

export const pieces = {
  wall:[1600,COURSES.high],      // 4 m of fieldstone, floor to eaves; joins itself sideways
  stack:[1176,400],     // a chimney unrolled: STACK.round with a margin at both ends, one metre high
  foot:[800,200],       // 2 m of foundation
  plaster:[1200,540],   // the same wall from inside; joins itself sideways
  daub:[1200,510],      // 4 m of plaster for a framed storey; joins itself sideways
  planks:[440,440],     // 2 m of upright boards; joins itself sideways
  floor:[400,400],
  door:[250,300],
  rock:[240,240],
  rope:[440,56], barrel:[440,200],
  lid:[110,110], crate:[170,170], cloth:[128,128], pane:[120,130], rug:[200,140], logend:[90,90],
  edge:[256,40], white:[16,16],
};
const several = (id,n,size)=>{ for (let i=0;i<n;i++) pieces[id+i] = size; };
several(REGION.BLOCKS,4,[250,165]);   // two courses of a chimney
several(REGION.STONE,8,[128,128]);
several(REGION.GLASS,8,[176,176]); // the glass of a whole window, GLAZED metres: four ways to divide it, lit and then dark
several(REGION.SHINGLE,12,[176,250]);
// Strips of boards from shingles.js, seen from above and from the front.
for (const [id,n] of Object.entries(strips)) { several(id,n,[326,190]); several(id+'End',n,[326,66]); }
several(REGION.TIMBER,TIMBERS,[860,76]); // beams up to TIMBER wide
several(REGION.BALK,2,[860,120]);          // and posts up to BALK
several(REGION.LOG,2,[860,150]);         // the bark of a log, unrolled

/** region name -> {x, y, w, h}. Tall pieces go first, in rows. */
export const layout = {};
{
  // Rows are filled from the tallest piece down; a gap at the end of a row takes the next piece that fits. Pieces that share
  // a normal map go first and stay together, because the map covers everything between them (see normalTexture).
  const group = id => /^(wall|stack)$/.test(id) ? 0 : /^(plaster|daub|course\d+)$/.test(id) ? 1 : 2;
  const waiting = Object.entries(pieces).sort((a,b)=>group(a[0])-group(b[0]) || b[1][1]-a[1][1] || b[1][0]-a[1][0]);
  const rows = [];
  for (const [id,[w,h]] of waiting) {
    let done = false;
    for (const row of rows) for (const gap of row.gaps) {
      if (group(id)===1 && row.group!==1) continue;
      if (done || gap.w<w+PAD*2 || gap.h<h+PAD*2) continue;
      layout[id] = {x:gap.x+PAD, y:gap.y+PAD, w, h};
      const below = {x:gap.x, y:gap.y+h+PAD*2, w:w+PAD*2, h:gap.h-h-PAD*2};
      gap.x += w+PAD*2; gap.w -= w+PAD*2;
      if (below.h>20) row.gaps.push(below);
      done = true;
    }
    if (done) continue;
    const y = rows.length ? rows.at(-1).y+rows.at(-1).h : 0;
    rows.push({y,group:group(id),h:h+PAD*2,gaps:[{x:w+PAD*2, y, w:SHEET-w-PAD*2, h:h+PAD*2}]});
    layout[id] = {x:PAD, y:y+PAD, w, h};
  }
  const bottom = Math.max(...Object.values(layout).map(r=>r.y+r.h+PAD));
  if (bottom>TALL) throw new Error(`The building pieces need ${bottom} of ${TALL} units`);
}

/** Texture coordinates on the unrolled chimney: `s` metres round it, `t` metres down from the top of the painting. */
export const atStack = (s,t) => at(REGION.STACK,(s+STACK.margin)/(STACK.round+STACK.margin*2),t);

/** Width and height in metres of the painted windows. A smaller leaded one shows the middle, so its panes keep their size. */
export const GLAZED = [.8,.76];

/** Texture coordinates of a point in a piece: `s` from left to right, `t` from top to bottom, both 0 to 1. */
export function at(id,s,t) {
  const r = layout[id];
  return [(r.x+s*r.w)/SHEET,(r.y+t*r.h)/TALL];
}

// ---- which points of the sheet are wood, and so take the stain of blueprints/woods.js
const WOODEN = /^(timber|balk)\d+$|^(planks|floor|door|crate|lid|edge)$/, SLACK = 1e-5;
const rectOf = id => [...at(id,0,0),...at(id,1,1)], rects = Object.keys(layout).filter(id=>WOODEN.test(id)).map(rectOf), cask = [rectOf(REGION.BARREL)];
const within = (list,u,v) => list.some(([u0,v0,u1,v1])=>u>u0-SLACK && u<u1+SLACK && v>v0-SLACK && v<v1+SLACK);
/** Does a point of the sheet show wood? The painted barrel does not count, because its iron hoops lie on the same faces as its staves. */
export const isWood = (u,v) => within(rects,u,v);
/** Does it show that barrel, with its staves and hoops? */
export const isCask = (u,v) => within(cask,u,v);
