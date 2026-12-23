import { mulberry32 } from '../../rng.js';
import { lerp } from './shingles.js';

// Thatch as solid pieces, like the boards in shingles.js. A strip is one sheet of straw that holds two uneven rows of
// short, broad tufts with torn ends. textures.js projects the tufts on the sheet and works out the shade between them.
// elements.js models only the outline of the sheet, so both have to read the same tufts.
//
// x runs along the course in metres. y goes up the slope and counts courses. z is the height above the slope.
export const STRAW = .5;                                   // metres of slope in one course
export const SHEAF = {left:-.09, right:1.09, from:-.3, to:1.26}; // the part of x and y that is painted
export const FRINGE = {drop:.27};                          // metres of straw that hang down at the eaves
export const sheaves = 12, fringes = 4;

// Ochre and honey for the most part, then brown, and a little olive and rust.
const tones = [[188,132,76],[198,143,82],[178,121,68],[164,110,64],[205,152,90],[168,126,72],[173,113,65],[184,130,74],[156,105,62]];

/** The torn end of a tuft: points from its left corner (0) to its right one (1), with their distance up the slope. */
function torn(rand,teeth,deep) {
  const knots = [{t:0, up:deep*(.35+.5*rand())}];
  for (let k=0;k<teeth;k++) {
    const t = (k+.5+(rand()-.5)*.5)/teeth;
    knots.push({t, up:deep*.25*rand()});
    if (k<teeth-1) knots.push({t:(k+1+(rand()-.5)*.3)/teeth, up:deep*(.5+.6*rand())});
  }
  knots.push({t:1, up:deep*(.35+.5*rand())});
  return knots;
}
const along = (knots,t) => {
  let k = 1;
  while (k<knots.length-1 && t>knots[k].t) k++;
  const p = knots[k-1], q = knots[k];
  return lerp(p.up,q.up,Math.max(0,Math.min(1,(t-p.t)/(q.t-p.t || 1))));
};

const made = new Map(), once = (id,make) => { if (!made.has(id)) made.set(id,make()); return made.get(id); };
/** Tufts side by side, with borders that lean a little. */
function row(rand,n,foot,spread,teeth,deep,from=SHEAF.left+.04,to=SHEAF.right-.04) {
  const cuts = Array.from({length:n+1},(_,k)=>({x:lerp(from,to,(k+(k%n ? (rand()-.5)*.55 : 0))/n), lean:(rand()-.5)*(k%n ? .13 : .05)}));
  let last = -1;
  return cuts.slice(1).map((right,k)=>{
    let tone = Math.floor(rand()*tones.length);
    if (tone===last) tone = (tone+3)%tones.length; // neighbours differ
    last = tone;
    return tuft(rand,cuts[k],right,foot+(rand()-.5)*spread,torn(rand,teeth(rand),deep),tones[tone]);
  });
}
function tuft(rand,left,right,foot,knots,tone) {
  const edge = c=>y=>c.x+c.lean*y;
  return {a:edge(left), b:edge(right), foot, knots, tone, seed:Math.floor(rand()*900), high:.012*rand(), bright:rand()<.12, light:(rand()-.5)*.26,
    /** The lower edge at `t`, from 0 at the left border to 1 at the right one. */
    line:t=>foot+along(knots,t)};
}

/** One sheet: `rows` from the lower one up, and a few single `loose` tufts that hide where the rows meet. */
export const sheaf = i => once('sheaf'+i,()=>{
  const rand = mulberry32(6400+i*91);
  const rows = [row(rand,5,-.12,.24,r=>r()<.45 ? 2 : 1,.17),row(rand,5+(i>>1)%2,.43,.34,r=>2+Math.floor(r()*2.5),.17)];
  const loose = Array.from({length:4},(_,k)=>{
    const w = .11+.08*rand(), x = lerp(.02,.98-w,(k*.29+rand()*.25)%1), lean = (rand()-.5)*.16;
    return tuft(rand,{x,lean},{x:x+w,lean:lean+.03*(rand()-.5)},k%2 ? .14+.16*rand() : .68+.14*rand(),torn(rand,2+(k&1),.15),tones[Math.floor(rand()*tones.length)]);
  });
  return {rows, loose};
});
/** The outline of a sheet, once round: up the right side and down the left one. The lower edge comes first. */
export const outline = i => once('outline'+i,()=>{
  const {rows:[low,high]} = sheaf(i), top = SHEAF.to-.01, edge = [];
  for (const t of low) for (const {t:k,up} of t.knots) { const y = t.foot+up; edge.push([lerp(t.a(y),t.b(y),k),y]); }
  const r = high.at(-1), l = high[0], yr = r.line(1), yl = l.line(0);
  return {edge, sides:[[low.at(-1).b(yr),yr],[r.b(yr),yr],[r.b(top),top],[l.a(top),top],[l.a(yl),yl],[low[0].a(yl),yl]]};
});
/** The upper surface of a sheet. */
export const lift = y => .125-.075*(y+.2)/1.46;

/** The straw that hangs below the eaves: two layers of tufts. y counts metres downwards, so the ends are at the largest y. */
export const fringe = i => once('fringe'+i,()=>{
  const rand = mulberry32(8800+i*57), hang = (n,reach,spread)=>row(rand,n,-reach,spread,r=>1+(r()<.5 ? 1 : 0),.05,SHEAF.left+.03,SHEAF.right-.03);
  return {back:hang(5,.225,.05), front:hang(6,.13,.05)};
});
export const fringeEdge = i => once('fringeEdge'+i,()=>fringe(i).back.flatMap(t=>t.knots.map(({t:k,up})=>{ const y = t.foot+up; return [lerp(t.a(y),t.b(y),k),-y]; })));
/** One bundle of the ridge, seen from the side: its strands run along x, the torn ends at x = 1. y goes once round it. */
export const bundle = once('bundle',()=>{
  const rand = mulberry32(7307), strands = (n,end,spread,deep)=>row(rand,n,end,spread,r=>2,deep,0,1);
  return {long:strands(13,.0,.03,.03), short:strands(10,.5,.24,.07)};
});
export const CORDS = [.2,.76]; // where cords tie the bundle
