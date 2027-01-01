// Turns a seed and options into a barrel, a crate, a chest or a strongbox as plain data: its boards, hoops, straps and lid. No rendering, so it runs in Node.
// Lengths are metres, y is up, the foot stands at the origin and the front looks to +z.
import { BARREL } from '../../data/enums.js';
import { AUTO, BARREL_SHAPE, BOARDING, BRACE, CHEST_SIZE, CRATE_SHAPE, GOODS_KIND, GOODS_PART, HANDLES, HOOPS, ROLE, TOP, TRIM } from '../enums.js';
import { mulberry32 } from '../../rng.js';
import { woodFor, woods } from '../../blueprints/woods.js';

export const kinds = [GOODS_KIND.BARREL,GOODS_KIND.CRATE,GOODS_KIND.CHEST,GOODS_KIND.STRONGBOX];
/** What can be chosen for each kind. 'auto' follows the seed. */
export const choices = {
  barrel:{shape:[BARREL_SHAPE.STOUT,BARREL_SHAPE.TALL,BARREL_SHAPE.KEG,BARREL_SHAPE.TUB], top:[TOP.LID,TOP.OPEN], hoops:[HOOPS.IRON,HOOPS.ROPE,HOOPS.WITHY]},
  crate:{shape:[CRATE_SHAPE.FRAMED,CRATE_SHAPE.SLATTED,CRATE_SHAPE.STRAPPED], brace:[BRACE.NONE,BRACE.SLANT,BRACE.CROSS], boards:[BOARDING.LEVEL,BOARDING.UPRIGHT], top:[TOP.LID,TOP.OPEN]},
  chest:{trim:[TRIM.IRON,TRIM.TIMBER], size:[CHEST_SIZE.SMALL,CHEST_SIZE.LONG]},
  strongbox:{trim:[TRIM.IRON,TRIM.TIMBER], size:[CHEST_SIZE.SMALL,CHEST_SIZE.LONG]},
};
/** The colour of its wood, for every kind. Unlike the choices, it follows the seed only if it is 'auto': the first is the wood that everything has unless told otherwise. */
export const wood = [...woods,AUTO];
/** Sliders from 0 to 1. */
export const options = {wear:{initial:.35}};
/** Nothing reaches further from the middle of its cell than `reach`, or higher than `high`. An open lid may lean out to `open`. A cell is .6 m wide, .35 m to a corner. */
export const ROOM = {reach:.36, high:.78, open:.5};
/** The longest and the widest board that the painted beams have room for, see TIMBER in buildings/atlas.js. */
const PAINTED = {long:2.1, wide:.2, beams:6};

const TAU = Math.PI*2, lerp = (a,b,t)=>a+(b-a)*t, clamp = v=>Math.max(0,Math.min(1,v));
/** Shares of a whole that differ by up to `by` of their size. */
const shares = (rand,n,by) => { const list = Array.from({length:n},()=>1+by*(rand()*2-1)), sum = list.reduce((a,b)=>a+b); return list.map(v=>v/sum); };
/** The seed of something that the game knows by its name, so that it stays the same wherever it is pushed. */
export const seedOf = e => e.seed ?? [...String(e.id ?? `${e.x},${e.y}`)].reduce((n,c)=>Math.imul(n^c.charCodeAt(0),16777619)>>>0,2166136261);

/**
 * Takes `kind`, `seed`, `wear` and `wood`, any of the `choices`, and what the game knows of the thing: `liquid` of a barrel, `locked` and `open` of a chest or a strongbox. That adds
 * paint, a lock and the like, and never turns it into another barrel. What was chosen is in `look`.
 */
export function goodsPlan({kind=GOODS_KIND.BARREL,seed=718,wear,...given}={}) {
  if (!kinds.includes(kind)) kind = kinds[0];
  seed >>>= 0;
  // Drawn before anything uses them, and every part draws numbers of its own, so one choice does not change another.
  const first = mulberry32(Math.imul(seed,2654435761)^kinds.indexOf(kind)*7919), draws = Array.from({length:8},()=>first());
  const own = {}, salt = part=>mulberry32((Math.imul(seed+1,40503)+part*7877)>>>0);
  Object.entries(choices[kind]).forEach(([id,list],i)=>{ own[id] = list.includes(given[id]) ? given[id] : list[Math.floor(weigh[id+'.'+kind]?.(draws[i]) ?? draws[i]*list.length)]; });
  wear = Number.isFinite(wear) ? clamp(wear) : options.wear.initial;
  const age = {tone:lerp(.86,1.08,draws[6]), warm:lerp(-.05,.05,draws[7])};
  return {kind, seed, wear, wood:woodFor(given.wood,seed), look:own, ...makers[kind]({own,wear,given,draws,salt,age})};
}
/** Some values are rarer than others. */
const weigh = {'shape.barrel':r=>r<.4 ? 0 : r<.66 ? 1 : r<.86 ? 2 : 3, 'top.barrel':r=>r<.7 ? 0 : 1, 'hoops.barrel':r=>r<.7 ? 0 : r<.85 ? 1 : 2,
  'shape.crate':r=>r<.5 ? 0 : r<.78 ? 1 : 2, 'brace.crate':r=>r<.45 ? 0 : r<.78 ? 1 : 2, 'top.crate':r=>r<.76 ? 0 : 1, 'trim.chest':r=>r<.7 ? 0 : 1, 'trim.strongbox':r=>r<.7 ? 0 : 1};

/** The colour of one board: `age` is that of the whole thing. */
const tint = ({tone,warm},rand,by=.13) => { const k = tone*(1+by*(rand()*2-1)), w = warm+.03*(rand()*2-1); return [k*(1+w),k,k*(1-w)]; };
/** A place on the painted beams for a board that is `long`: which beam, where along it, and where across. All in metres. */
const grain = (rand,long,wide) => ({beam:Math.floor(rand()*PAINTED.beams), along:rand()*Math.max(0,PAINTED.long-long), across:rand()*Math.max(0,PAINTED.wide-wide)});

// ------------------------------------------------------------ barrels
const CASKS = {stout:{high:.60,belly:.285,end:.80}, tall:{high:.70,belly:.255,end:.82}, keg:{high:.48,belly:.25,end:.84}, tub:{high:.40,belly:.29,end:.84}};
/** How far the outside of the staves is from the middle, `t` from 0 at the foot to 1. */
export const girth = ({shape,belly,end},t) => shape===BARREL_SHAPE.TUB ? lerp(belly*end,belly,t) : belly*lerp(end,1,1-(2*t-1)**2);

function barrel({own,wear,given,draws,salt,age}) {
  const {liquid} = given, mark = [BARREL.OIL,BARREL.WATER,BARREL.POISON,BARREL.POWDER].includes(liquid) ? liquid : null;
  if (mark===BARREL.POWDER) { own.top = TOP.LID; if (own.shape===BARREL_SHAPE.TUB) own.shape = BARREL_SHAPE.KEG; } else if (own.shape===BARREL_SHAPE.TUB) own.top = TOP.OPEN;
  const base = CASKS[own.shape], size = lerp(.93,1.05,draws[4]), high = base.high*size, belly = Math.min(.3,base.belly*lerp(.95,1.04,draws[5])), {end} = base;
  const wood = salt(1), open = own.top===TOP.OPEN, count = 11+Math.floor(wood()*5), list = shares(wood,count,.24), hit = wood(), which = Math.floor(wood()*count), broken = open && wear>.45 && hit<wear ? which : -1;
  let a = wood()*TAU;
  const staves = list.map((share,i)=>{
    const w = share*TAU, wide = w*belly, stave = {a, w, out:(wood()-.5)*.008*(.5+wear), rise:(wood()-.5)*.012*(.4+wear), to:i===broken ? .87+.04*wood() : 1, slant:wood()-.5, tint:tint(age,wood), grain:grain(wood,high,wide), paint:.75+.35*wood()};
    a += w;
    return stave;
  });
  // Hoops in pairs, near the ends and closer to the belly.
  const iron = salt(2), sparse = iron()<.35, few = sparse || own.shape===BARREL_SHAPE.KEG || own.shape===BARREL_SHAPE.TUB, spots = few ? [.13,own.shape===BARREL_SHAPE.TUB ? .78 : .87] : [.07,.25,.75,.93], broad = lerp(.034,.05,iron())*(few ? 1.1 : .88);
  const rust = iron()<.2+.5*wear ? iron()*.9 : 0;
  const hoops = spots.map(t=>({at:t+(iron()-.5)*.02*(.4+wear), high:broad*(.92+.16*iron()), tilt:(iron()-.5)*.02*wear, lean:iron()*TAU, turn:iron(), rust, tone:.92+.16*iron()}));
  const top = salt(3), across = 3+Math.floor(top()*3), lid = {deep:.028+.012*top(), turn:top()*Math.PI, boards:shares(top,across,.2).map(share=>({share, tint:tint(age,top), grain:grain(top,belly*2,.16), sink:top()*.005*(1+wear)})), batten:top()<.3};
  // A bung in the belly, midway along a stave.
  const more = salt(4), bored = more()<.55, hole = Math.floor(more()*count), fill = lerp(.66,.8,more()), bung = own.shape!==BARREL_SHAPE.TUB && bored ? {stave:hole, at:.5} : null;
  return {high, belly, end, shape:own.shape, staves, hoops, lid, bung, thick:.022, mark, level:open && mark ? fill : null, fuse:mark===BARREL.POWDER, reach:belly+.022, top:high+(mark===BARREL.POWDER ? .085 : .014)};
}

// ------------------------------------------------------------ crates and chests are made of bars
/**
 * A list of bars {a, b, up, w, h, tint, sides, hide, ends, part, seed}, as `Shape.bar` in buildings/kit.js takes them: from `a` to `b`, `w` wide and `h` thick, and `up`
 * is the way that its face looks. The face is side 2, its edges are 1 and 3 and its back is 0.
 */
function carpenter(age,rand) {
  const bars = [];
  return {bars, bar(a,b,up,w,h,more) { bars.push({a, b, up, w, h, tint:tint(age,rand), seed:Math.floor(rand()*2**31), sides:[1,2,3], hide:[], ends:true, part:GOODS_PART.BODY, ...more}); return bars.at(-1); }};
}
/** The four walls of a box: `on(u,y,out)` is a point `u` metres along the wall from its middle and `out` metres from the middle of the box. */
const WALLS = [0,1,2,3].map(k=>{ const c = [0,1,0,-1][k], s = [1,0,-1,0][k]; return {side:k%2===1, out:[c,0,s], on:(u,y,out)=>[c*out+s*u,y,s*out-c*u]}; }); // front +z, right +x, back, left

function crate({own,wear,given,draws,salt,age}) {
  const side = lerp(.42,.475,draws[4]), high = side*[.72,.86,1][Math.floor(draws[5]*3)], half = side/2, frame = .026, board = .018, open = own.top===TOP.OPEN, slats = own.shape===CRATE_SHAPE.SLATTED, wood = salt(1), {bars,bar} = carpenter(age,wood);
  const wide = lerp(.055,.07,wood()), inner = half-(own.shape===CRATE_SHAPE.FRAMED ? frame : own.shape===CRATE_SHAPE.SLATTED ? 0 : .004), seen = open || slats; // seen: the inside shows
  const straps = [], studs = [], away = salt(5), lose = wear>.3 && away()<wear*.8 ? [Math.floor(away()*4),Math.floor(away()*9)] : null, foot = .012;
  const crooked = ()=>(wood()-.5)*.05*wear;
  // ---- its boards
  for (const [k,{side:turned,out,on}] of WALLS.entries()) {
    // The front and the back reach over the ends of the other two.
    const reach = inner-(turned ? board : 0), upright = own.boards===BOARDING.UPRIGHT && !slats, span = upright ? reach*2 : high-foot, n = Math.max(2,Math.round(span/(slats ? .125 : .105))), gap = slats ? .028+.012*wood() : 0;
    let at = 0;
    shares(wood,n,slats ? .08 : .2).forEach((share,i)=>{
      const w = share*span, m = at+w/2, d = inner-board/2-wood()*.003, bend = crooked(); at += w;
      const gone = lose && lose[0]===k && lose[1]%n===i && i<n-1, fit = {sides:slats ? [0,1,2,3] : [1,2,3], hide:slats ? [] : open && i===n-1 && !upright ? [3] : [1,3], ends:turned ? false : own.shape!==CRATE_SHAPE.FRAMED, role:ROLE.BOARD};
      if (gone && !upright && !slats) return;
      if (upright) { if (!gone) bar(on(m-reach,foot,d),on(m-reach+bend*.4,high,d),out,w,board,{...fit,ends:open}); }
      else { const slip = gone ? .05 : 0; bar(on(-reach,foot+m-slip,d),on(reach,foot+m+bend+slip*.4,d),out,w-gap,board,fit); if (own.shape!==CRATE_SHAPE.FRAMED && !turned) for (const u of [-1,1]) studs.push({at:on(u*(reach-.022),foot+m+(u>0 ? bend : 0),d+board/2),out}); }
    });
    // ---- its frame
    if (own.shape===CRATE_SHAPE.FRAMED) {
      const long = half-(turned ? frame : 0), d = half-frame/2, low = foot+wide/2, up = high-wide/2, look = {role:ROLE.FRAME};
      for (const y of [low,up]) { bar(on(-long,y,d),on(long,y+(wood()-.5)*.004,d),out,wide,frame,look); for (const u of [-1,1]) studs.push({at:on(u*(long-wide/2),y,half),out}); }
      for (const u of [-1,1]) bar(on(u*(long-wide/2),low+wide/2-.004,d),on(u*(long-wide/2),up-wide/2+.004,d),out,wide,frame,{...look,ends:false});
      const x = long-wide*1.05, y0 = low+wide*.55, y1 = up-wide*.55, flip = (k+(draws[6]<.5 ? 1 : 0))%2 ? 1 : -1, slim = {...look,ends:false,role:ROLE.BRACE};
      if (own.brace!==BRACE.NONE) bar(on(-x*flip,y0,d-.003),on(x*flip,y1,d-.003),out,wide*.82,frame*.8,slim);
      if (own.brace===BRACE.CROSS) bar(on(x*flip,y0,d-.007),on(-x*flip,y1,d-.007),out,wide*.82,frame*.8,slim);
    } else if (own.shape===CRATE_SHAPE.STRAPPED) {
      for (const u of [-1,1]) straps.push({points:[on(u*(half-.028)*(turned ? 1.02 : 1),foot*.5,half),on(u*(half-.028)*(turned ? 1.02 : 1),high,half)], out, w:.034});
    }
  }
  if (slats) for (const x of [-1,1]) for (const z of [-1,1]) { const d = inner-board-.021; bar([x*d,0,z*d],[x*d,high-.006,z*d],[0,0,z],.042,.042,{sides:[0,1,2,3],role:ROLE.FRAME}); }
  // ---- what it stands on and what closes it
  if (own.shape!==CRATE_SHAPE.SLATTED) for (const x of [-1,1]) bar([x*(half-.07),.012,-half+.012],[x*(half-.07),.012,half-.012],[0,1,0],.05,.024,{sides:[1,3],role:ROLE.FOOT});
  const lid = salt(3), flat = (y,part,over,thick)=>{ const n = Math.max(3,Math.round(side/.115)); let at = -half-over; shares(lid,n,.2).forEach((share,i)=>{ const w = share*(side+over*2), z = at+w/2, turn = part===GOODS_PART.LID ? (lid()-.5)*.03*wear*(i===1 ? 2 : 1) : 0; at += w;
    bar([-half-over,y+lid()*.003,z-turn],[half+over,y+lid()*.003,z+turn],[0,1,0],w-.002,thick,{part, role:part===GOODS_PART.LID ? ROLE.BOARD : ROLE.FLOOR, sides:part===GOODS_PART.LID ? [1,2,3] : [2], hide:part===GOODS_PART.LID ? [...(i ? [1] : []),...(i<n-1 ? [3] : [])] : [], ends:part===GOODS_PART.LID});
    if (part===GOODS_PART.LID) for (const x of [-1,1]) studs.push({at:[x*(half-.03),y+thick/2+.003,z],out:[0,1,0]}); }); };
  if (slats) flat(.03,ROLE.FLOOR,-.02,.012);
  if (!open) { flat(high+.009,GOODS_PART.LID,.004,.018); if (own.shape===CRATE_SHAPE.FRAMED) for (const x of [-1,1]) bar([x*(half-.085),high+.027,-half+.012],[x*(half-.085),high+.027,half-.012],[0,1,0],.05,.018,{role:ROLE.FRAME,part:GOODS_PART.LID}); }
  const top = high+(open ? .02 : .05);
  return {side, high, bars, straps, studs, core:seen ? null : {half:[inner-board-.003,inner-board-.003], low:.02, high}, well:open && !slats ? {half:[inner-board,inner-board], low:.02, high} : null, reach:Math.hypot(half+.004,half+.004), top};
}

/** A chest has a round lid. A strongbox is made in the same way, with a flat one. */
function chest({own,wear,given,draws,salt,age},flat=false) {
  const long = own.size===CHEST_SIZE.LONG ? lerp(.54,.57,draws[4]) : lerp(.44,.50,draws[4]), deep = lerp(.34,.385,draws[5]), high = flat ? lerp(.21,.26,draws[3]) : lerp(.185,.235,draws[3]), iron = own.trim===TRIM.IRON, open = !!given.open, wood = salt(1), {bars,bar} = carpenter(age,wood);
  const board = .022, foot = .022, half = [long/2,deep/2], straps = [], studs = [], bulge = lerp(.74,.84,wood()), rand = salt(2), lean = lerp(1.57,1.62,rand()), worn = rand(), old = rand(), rust = worn<.15+.4*wear ? old*.8 : 0;
  const top = foot+high, crooked = ()=>(wood()-.5)*.012*wear;
  for (const {side,out,on} of WALLS) {
    const reach = side ? half[1]-board : half[0], d = (side ? half[0] : half[1])-board/2, n = high>(flat ? .235 : .212) ? 3 : 2;
    let y = foot;
    for (const share of shares(wood,n,.18)) { const w = share*high; bar(on(-reach,y+w/2,d-wood()*.003),on(reach,y+w/2+crooked(),d-wood()*.003),out,w,board,{hide:open && y+w>top-.001 ? [3] : [1,3], ends:!side, role:ROLE.BOARD}); y += w; }
    // Posts of timber or straps of iron hold the corners.
    if (!iron) for (const u of [-1,1]) bar(on(u*(reach-.022+(side ? board+.006 : .006)),0,d+board/2+.004),on(u*(reach-.022+(side ? board+.006 : .006)),top,d+board/2+.004),out,.05,.014,{role:ROLE.FRAME});
    else for (const u of [-1,1]) straps.push({points:[on(u*(reach+(side ? board : 0)-.017),foot*.6,d+board/2),on(u*(reach+(side ? board : 0)-.017),top-.004,d+board/2)], out, w:.036, part:GOODS_PART.BODY, role:ROLE.CORNER});
  }
  // A skid below each end.
  for (const x of [-1,1]) bar([x*(half[0]-.055),foot/2,-half[1]+.006],[x*(half[0]-.055),foot/2,half[1]-.006],[0,1,0],.06,foot,{sides:[1,3],role:ROLE.FOOT});
  // ---- a round lid is nearly half a barrel. It lies in a frame of its own: its hinge is at the back of the box, and it turns there
  const over = .008, w = half[0]+over, d = half[1]+over, rim = flat ? .046 : .034, dome = flat ? .018 : d*bulge, lid = {hinge:[0,top,-half[1]], turn:open ? lean : 0, rim, dome, w, d}, up = top+.003;
  for (const {side,out,on} of WALLS) { const reach = side ? d-board : w; bar(on(-reach,up+rim/2,(side ? w : d)-board/2),on(reach,up+rim/2,(side ? w : d)-board/2),out,rim,board,{part:GOODS_PART.LID, role:ROLE.FRAME, sides:open ? [0,1,2,3] : [1,2,3], ends:!side}); }
  const roof = flat ? 3 : 8, arc = i=>{ const t = i/roof*Math.PI; return flat ? [up+rim+.009,lerp(d-.002,.002-d,i/roof)] : [up+rim+Math.sin(t)*dome,Math.cos(t)*(d-.002)]; }, arcs = Array.from({length:roof+1},(_,i)=>arc(i));
  for (let i=0;i<roof;i++) { const [y0,z0] = arc(i), [y1,z1] = arc(i+1), l = Math.hypot(y1-y0,z1-z0), out = [0,(z0-z1)/l,(y1-y0)/l];
    const c = [(y0+y1)/2-out[1]*.008,(z0+z1)/2-out[2]*.008]; bar([-w+(flat ? .009 : .003),...c],[w-(flat ? .009 : .003),...c],out,l+(flat ? -.002 : .004),.018,{part:GOODS_PART.LID, role:ROLE.BOARD, sides:open ? [0,1,2,3] : [1,2,3], ends:true, ...(flat ? {hide:[...(i ? [3] : []),...(i<roof-1 ? [1] : [])], slack:.03} : {hide:[1,3], slack:.01})}); } // round, and any narrower, one could look between them
  // Its round ends are of boards as well, from the rim up.
  lid.ends = flat ? null : {arc:arcs, sides:[-1,1].map(()=>shares(wood,3,.16).map(share=>({share, tint:tint(age,wood), grain:grain(wood,d*2,dome*.45), sink:wood()*.003})))};
  // ---- straps over the lid and down the front, in one line
  const n = own.size===CHEST_SIZE.LONG && rand()<.5 ? 3 : 2, band = lerp(.03,.042,rand());
  const spots = n===3 ? [-.62,0,.62] : [-.52,.52], lift = .004, skin = half[1];
  for (const s of spots) {
    const x = s*half[0];
    straps.push({points:[[x,up,d],...arcs.map(([y,z])=>[x,y,z]),[x,up,-d]], round:true, w:band, part:GOODS_PART.LID, lift, role:ROLE.BAND});
    if (iron) straps.push({points:[[x,foot*.6,skin],[x,top-.002,skin]], out:[0,0,1], w:band, part:GOODS_PART.BODY, role:ROLE.BAND});
    if (iron) for (const y of [foot+.03,top-.035]) studs.push({at:[x,y,skin+lift],out:[0,0,1],part:GOODS_PART.BODY});
    studs.push({at:[x,up+rim/2,d+lift],out:[0,0,1],part:GOODS_PART.LID});
  }
  const lock = {at:[0,top,skin+(n===3 && iron ? lift : 0)], locked:!!given.locked}, handles = rand()<.7 ? (iron && rand()<.6 ? HANDLES.IRON : HANDLES.ROPE) : null;
  const crown = up+rim+Math.max(dome,.02)+.012;
  return {long, deep, high, foot, bars, straps, studs, lid, lock, handles, rust, open, core:open ? null : {half:[half[0]-.03,half[1]-.03], low:foot, high:up+rim*.8}, well:open ? {half:[half[0]-board,half[1]-board], low:foot+.008, high:top} : null, reach:Math.hypot(w,d)+.004, top:open ? top+d*2+dome : crown};
}
const makers = {barrel, crate, chest, strongbox:its=>chest(its,true)};
