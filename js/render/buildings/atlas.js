// Where each painted piece sits on the shared texture sheet. Pure layout, so geometry can be made before
// the sheet is painted. Sizes are in units of a sheet 2048 wide; about 400 units are one metre.
import { strips } from './shingles.js';
import { fringes, sheaves } from './straw.js';

export const SHEET = 2048, TALL = 3328, PAD = 7; // width, height and the margin round a piece

export const pieces = {
  wall:[800,680],       // 2 m of fieldstone, floor to eaves; joins itself sideways
  foot:[800,200],       // 2 m of foundation
  plaster:[300,270],    // the same wall from inside
  planks:[440,440],     // 2 m of upright boards; joins itself sideways
  floor:[400,400],
  door:[250,300],
  rock:[240,240],
  thatchRoll:[440,250], barrel:[440,200],
  lid:[110,110], crate:[170,170], cloth:[128,128], pane:[120,130], rug:[200,140], logend:[90,90],
  edge:[256,40], thatchEnds:[400,60], white:[16,16],
};
const several = (id,n,size)=>{ for (let i=0;i<n;i++) pieces[id+i] = size; };
several('blocks',4,[250,165]);   // two courses of a chimney
several('stone',8,[128,128]);
several('shingle',12,[176,250]);
// Strips of boards from shingles.js, seen from above and from the front.
for (const [id,n] of Object.entries(strips)) { several(id,n,[326,190]); several(id+'End',n,[326,66]); }
several('timber',8,[860,76]);
several('sheaf',sheaves,[326,214]);  // sheets of thatch from straw.js, seen from above
several('fringe',fringes,[326,76]);  // and what hangs from them at the eaves

/** region name -> {x, y, w, h}. Tall pieces go first, in rows. */
export const layout = {};
{
  // Rows are filled from the tallest piece down; a gap at the end of a row takes the next piece that fits.
  const waiting = Object.entries(pieces).sort((a,b)=>b[1][1]-a[1][1] || b[1][0]-a[1][0]);
  const rows = [];
  for (const [id,[w,h]] of waiting) {
    let done = false;
    for (const row of rows) for (const gap of row.gaps) {
      if (done || gap.w<w+PAD*2 || gap.h<h+PAD*2) continue;
      layout[id] = {x:gap.x+PAD, y:gap.y+PAD, w, h};
      const below = {x:gap.x, y:gap.y+h+PAD*2, w:w+PAD*2, h:gap.h-h-PAD*2};
      gap.x += w+PAD*2; gap.w -= w+PAD*2;
      if (below.h>20) row.gaps.push(below);
      done = true;
    }
    if (done) continue;
    const y = rows.length ? rows.at(-1).y+rows.at(-1).h : 0;
    rows.push({y,h:h+PAD*2,gaps:[{x:w+PAD*2, y, w:SHEET-w-PAD*2, h:h+PAD*2}]});
    layout[id] = {x:PAD, y:y+PAD, w, h};
  }
  const bottom = Math.max(...Object.values(layout).map(r=>r.y+r.h+PAD));
  if (bottom>TALL) throw new Error(`The building pieces need ${bottom} of ${TALL} units`);
}

/** Texture coordinates of a point in a piece: `s` from left to right, `t` from top to bottom, both 0 to 1. */
export function at(id,s,t) {
  const r = layout[id];
  return [(r.x+s*r.w)/SHEET,(r.y+t*r.h)/TALL];
}
