// Building plans: pure data from a seed, with no rendering. The model builder draws a plan, and its
// `walls` use the same [ax, az, bx, bz, height, thickness] segments as the level generator, so a plan
// can later supply the walls that creatures bump into.
//
// Local space in metres: x along the main ridge, +z towards the front, y up from the floor.
// Walls run on a grid of one metre, the width of a wall panel in render/buildings/elements.js. A doorway takes two panels.
import { AUTO, CANOPY, CHIMNEY, FURNISHING, GABLES, HOUSE_SIDE, LEAN_TO, OPENING, ROOF, SKIN, WING } from '../data/enums.js';
import { mulberry32 } from '../rng.js';
import { woodFor, woods } from './woods.js';

export const WALL = .3;       // wall thickness
export const DOOR = 1.2;      // clear opening; narrower gaps can close up on the grid of cells, see wallCloses in gameplay/map.js
export const DOOR_TOP = 1.46;
export const PATH = 2.1;       // how far the flags lead away from the door
export const EAVE = 1.8;      // height of a wall panel
/** Small, middling and large windows. `up` is the height of the sill above the floor of the framed storey. */
export const WINDOWS = [{w:.42, y0:.78, y1:1.24, up:.58}, {w:.56, y0:.66, y1:1.28, up:.5}, {w:.74, y0:.58, y1:1.3, up:.46}];
export const GLASS = 4;       // ways to divide the glass, see `glass` in render/buildings/textures.js
export const UPPER = 1.7;     // height of the framed storey above
export const JETTY = .18;     // how far it stands out over the stone walls
const mix = (a,b,t) => a+(b-a)*t;

/** Defaults and limits for every option, shared with the showroom controls. */
export const options = {
  size: {initial:.5, min:0, max:1},
  wear: {initial:.45, min:0, max:1},
  ivy: {initial:.6, min:0, max:1},
};
/**
 * What a house can be told to be, with its default first. 'auto' leaves the choice to the seed. Walls are of stone unless
 * told otherwise, so that a seed alone keeps giving the same house.
 */
export const choices = {
  storeys:[AUTO,'1','2'], roof:[AUTO,ROOF.SHINGLE,ROOF.THATCH],
  skin:[SKIN.STONE,SKIN.TIMBER,SKIN.PLASTER,SKIN.BOARDS,AUTO], gables:[AUTO,GABLES.PLAIN,GABLES.BOARDS],
  wing:[AUTO,WING.NONE,WING.LOW,WING.TALL], leanTo:[AUTO,LEAN_TO.NONE,LEAN_TO.YES], canopy:[AUTO,CANOPY.NONE,CANOPY.YES], chimney:[AUTO,CHIMNEY.OUTSIDE,CHIMNEY.INSIDE],
  wood:[...woods,AUTO],
};
const chosen = (id,value) => choices[id].includes(String(value)) ? String(value) : choices[id][0];
const clean = (id,value) => {
  const {initial,min,max} = options[id];
  return Number.isFinite(value) ? Math.min(max,Math.max(min,value)) : initial;
};

/**
 * A stone cottage: one gabled block, usually with a front gable that holds the door,
 * a chimney over an indoor hearth at one end and sometimes a lean-to at the other. Some have a timber-framed
 * storey above. So far that is only an outside: `upper` has its walls, and there are no stairs or rooms.
 * @param {Record<string, any>} [options]
 */
export function cottagePlan({seed=1, ...rest} = {}) {
  const {storeys,roof,skin:walling,gables,wing:front,leanTo,canopy,chimney:stack,wood} = Object.fromEntries(Object.keys(choices).map(id=>[id,chosen(id,rest[id])]));
  const size = clean('size',rest.size), wear = clean('wear',rest.wear), ivy = clean('ivy',rest.ivy);
  // Always draw every choice, in this order, so moving one control keeps the rest of the building.
  const rand = mulberry32(seed>>>0);
  const [rRoof,rLen,rDepth,rStoreys,rPitch,rHand,rWing,rTall,rWingAt,,rAnnex,rAnnexW,rStack,rGable,rCanopy] =
    Array.from({length:15},rand);
  const thatch = roof===AUTO ? rRoof<.4 : roof===ROOF.THATCH;
  const whole = (v,min,max) => Math.max(min,Math.min(max,Math.round(v)));
  const length = whole(mix(4.2,5.8,size)+(rLen-.5)*1.3,4,6), depth = whole(mix(3,4,size)+(rDepth-.5)*.9,3,4);
  const x0 = -length/2, x1 = length/2, z0 = -depth/2, z1 = depth/2;
  const two = storeys===AUTO ? rStoreys<.35 : +storeys===2, jetty = two ? JETTY : 0;
  const eave = EAVE+(two ? UPPER : 0), pitch = 1;
  const hand = rHand<.5 ? -1 : 1; // the end with the chimney
  // The door takes two panels away from the hearth and keeps a panel of front wall on both sides.
  const places = length-3, near = Math.min(places-1,Math.floor(rWingAt*places)), panel = 1+(hand>0 ? near>>(rPitch<.5 ? 1 : 0) : places-1-(near>>(rPitch<.5 ? 1 : 0)));
  const wing = (front===AUTO ? rWing<.78 : front!==WING.NONE) ? {x0:x0+panel, x1:x0+panel+2, z1:z1+1} : null;
  const tall = two && (front===AUTO ? rTall<.5 : front===WING.TALL); // the wing goes up as well; otherwise it keeps a low roof against the upper wall
  const wingEave = tall ? eave : EAVE;

  // Wall centre lines, anticlockwise seen from above, so (-dz, dx) points outdoors.
  const outline = [[x0,z0],[x0,z1]];
  if (wing) outline.push([wing.x0,z1],[wing.x0,wing.z1],[wing.x1,wing.z1],[wing.x1,z1]);
  outline.push([x1,z1],[x1,z0]);
  const names = wing ? [HOUSE_SIDE.LEFT,HOUSE_SIDE.FRONT,HOUSE_SIDE.WING_LEFT,HOUSE_SIDE.WING,HOUSE_SIDE.WING_RIGHT,HOUSE_SIDE.FRONT,HOUSE_SIDE.RIGHT,HOUSE_SIDE.BACK] : [HOUSE_SIDE.LEFT,HOUSE_SIDE.FRONT,HOUSE_SIDE.RIGHT,HOUSE_SIDE.BACK];
  const sides = outline.map((a,i) => {
    const b = outline[(i+1)%outline.length], len = Math.hypot(b[0]-a[0],b[1]-a[1]);
    const dir = [(b[0]-a[0])/len,(b[1]-a[1])/len];
    return {name:names[i], a, b, len, dir, out:[-dir[1],dir[0]], openings:[],
      // rise of the gable over the middle of this wall
      gable: (names[i]===HOUSE_SIDE.WING ? !tall : !two && (names[i]===HOUSE_SIDE.LEFT || names[i]===HOUSE_SIDE.RIGHT)) ? len/2*pitch : 0};
  });
  const side = name => sides.find(s=>s.name===name);

  // The door goes in the wing, or in the front wall of a plain block.
  const doorSide = side(wing ? HOUSE_SIDE.WING : HOUSE_SIDE.FRONT);
  const doorAt = wing ? doorSide.len/2 : panel+1;
  doorSide.openings.push({kind:OPENING.DOOR, at:doorAt, w:DOOR, y0:0, y1:DOOR_TOP});
  const door = [doorSide.a[0]+doorSide.dir[0]*doorAt, doorSide.a[1]+doorSide.dir[1]*doorAt];

  // Windows take the middle of a panel.
  const pick = mulberry32((seed>>>0)+4127), sizes = {}; // draws of their own, so the rest of the house does not depend on them
  const window = (s,k) => {
    const size = sizes[s.name] ??= sizeFrom(pick()), {w,y0,y1} = WINDOWS[k===0 || k===s.len-1 ? Math.min(size,1) : size]; // a large one needs room beside the corner
    s.openings.push({kind:OPENING.WINDOW, at:k+.5, w, y0, y1, size:WINDOWS.findIndex(q=>q.w===w)});
  };
  for (const s of sides) {
    if (s.name===HOUSE_SIDE.FRONT) {
      // One window in every free stretch of wall.
      const gaps = s===doorSide ? [[0,panel],[panel+2,s.len]] : [[0,s.len]];
      for (const [from,to] of gaps) window(s,Math.floor((from+to-1)/2+(s.a[0]<door[0] ? 0 : .5)));
    } else if (s.name===HOUSE_SIDE.BACK) {
      const first = 1+Math.floor(rand()*(s.len>4 ? 1 : 2));
      window(s,first); if (s.len>4) window(s,s.len-2);
    } else if (s.name===(hand>0 ? HOUSE_SIDE.LEFT : HOUSE_SIDE.RIGHT)) window(s,Math.floor(s.len/2-(rand()<.5 ? .5 : 0)));
    if (s.gable && s.name!==(hand>0 ? HOUSE_SIDE.RIGHT : HOUSE_SIDE.LEFT)) {
      const y0 = EAVE+.17+(s.len-2)*.27;
      s.openings.push({kind:OPENING.ATTIC, at:s.len/2, w:.34, y0, y1:y0+.4});
    }
  }

  // Outside stack against the end wall, or one that rises through the ridge above an indoor breast.
  const outside = stack===AUTO ? rStack<.55 : stack===CHIMNEY.OUTSIDE, end = hand*length/2;
  const top = eave+(depth/2+jetty)*pitch;
  const chimney = {outside, hand, x:outside ? end+hand*(WALL/2+.27) : end-hand*(WALL/2+.27), z:0, w:.62, d:.8,
    top:top+(outside ? .5 : .72)};

  const annexSide = -hand;
  const annex = (leanTo===AUTO ? rAnnex<.62 : leanTo===LEAN_TO.YES) ? {side:annexSide, out:mix(1.25,1.6,rAnnexW), z0:z0+.25, z1:z1-.1,
    high:EAVE-.1, low:1.32} : null;
  const upper = two ? upstairs({outline:tall && wing ? outline : [[x0,z0],[x0,z1],[x1,z1],[x1,z0]],hand,eave,pitch,seed}) : null;

  glaze([...sides,...(upper || [])],pick);

  const furniture = furnish({x0,x1,z0,z1,hand,rand,door,length,wing});
  // Things on the walls, by the name of the wall and the place along it. The open door leans on the other side of the wing.
  const fittings = wing ? [{kind:FURNISHING.CLOAKS, side:HOUSE_SIDE.WING_RIGHT, at:.5}] : [];
  const props = dress({x0,x1,z0,z1,hand,rand,door,wing,annex});

  // What the outside of the walls is made of. A gable of boards is the rule on a wing below thatch.
  const skin = walling===AUTO ? choices.skin[Math.floor(mulberry32((seed>>>0)+60013)()*4)] : walling;
  const boarded = skin===SKIN.BOARDS || (gables===AUTO ? rGable<.4 : gables===GABLES.BOARDS), wingBoarded = boarded || (gables===AUTO && thatch);

  const walls = [], lintel = eave;
  for (const s of sides) {
    const at = t => [s.a[0]+s.dir[0]*t,s.a[1]+s.dir[1]*t];
    let from = 0;
    for (const o of s.openings.filter(o=>o.kind===OPENING.DOOR)) {
      walls.push([...at(from),...at(o.at-o.w/2),lintel,WALL]);
      from = o.at+o.w/2;
    }
    walls.push([...at(from),...at(s.len),lintel,WALL]);
  }
  return {type:'cottage', seed:seed>>>0, roof:thatch ? ROOF.THATCH : ROOF.SHINGLE, size, wear, ivy,
    main:{x0,x1,z0,z1}, wing, storeys:two ? 2 : 1, upper, jetty, wingEave, wingJetty:tall ? jetty : 0, eave, pitch, ridge:top, outline, sides, door, doorFacing:doorSide.out,
    chimney, annex, skin, wood:woodFor(wood,seed), boarded, wingBoarded, canopy:!wing && (canopy===AUTO ? rCanopy<.7 : canopy===CANOPY.YES), furniture, fittings, props, walls};
}

const sizeFrom = r => r<.28 ? 0 : r<.62 ? 1 : 2;

/** Give every window its glass and decide where a light burns. A house has one kind of glass, and often another in its small windows. */
function glaze(sides,rand) {
  const main = Math.floor(rand()*GLASS), other = rand()<.6 ? (main+1+Math.floor(rand()*(GLASS-1)))%GLASS : main;
  const all = sides.flatMap(s=>s.openings.filter(o=>o.kind!==OPENING.DOOR).map(o=>({s,o,order:rand()})));
  const dark = Math.round(all.length*(.3+.25*rand())), front = all.filter(({s})=>s.name===HOUSE_SIDE.FRONT || s.name===HOUSE_SIDE.WING).sort((a,b)=>a.order-b.order);
  all.sort((a,b)=>b.order-a.order).forEach(({o},i)=>{ o.glass = o.kind===OPENING.ATTIC || o.size===0 ? other : main; o.lit = i>=dark; });
  if (front.length && !front.some(({o})=>o.lit)) front[0].o.lit = true; // somebody is at home
}

/** The walls of the framed storey, a little outside the stone ones. Their sides have `n` panels each. */
function upstairs({outline,hand,eave,pitch,seed}) {
  const rand = mulberry32((seed>>>0)+90210), names = outline.length>4 ? [HOUSE_SIDE.LEFT,HOUSE_SIDE.FRONT,HOUSE_SIDE.WING_LEFT,HOUSE_SIDE.WING,HOUSE_SIDE.WING_RIGHT,HOUSE_SIDE.FRONT,HOUSE_SIDE.RIGHT,HOUSE_SIDE.BACK] : [HOUSE_SIDE.LEFT,HOUSE_SIDE.FRONT,HOUSE_SIDE.RIGHT,HOUSE_SIDE.BACK];
  const dirs = outline.map((a,i)=>{ const b = outline[(i+1)%outline.length], l = Math.hypot(b[0]-a[0],b[1]-a[1]); return [(b[0]-a[0])/l,(b[1]-a[1])/l]; });
  const outs = dirs.map(([x,z])=>[-z,x]), last = i=>(i+outline.length-1)%outline.length;
  // Every corner moves out along both of its walls.
  const corners = outline.map((p,i)=>[0,1].map(k=>p[k]+(outs[i][k]+outs[last(i)][k])*JETTY));
  return corners.map((a,i)=>{
    const b = corners[(i+1)%corners.length], len = Math.hypot(b[0]-a[0],b[1]-a[1]), n = Math.max(1,Math.round(len)), name = names[i], size = sizeFrom(rand()), stack = name===(hand>0 ? HOUSE_SIDE.RIGHT : HOUSE_SIDE.LEFT);
    const gable = name===HOUSE_SIDE.LEFT || name===HOUSE_SIDE.RIGHT || name===HOUSE_SIDE.WING ? len/2*pitch : 0, openings = [], k = rand()<.5 ? 0 : 1;
    // Windows in pairs, or one in the middle. The chimney takes the middle of its wall.
    const at = name===HOUSE_SIDE.WING_LEFT || name===HOUSE_SIDE.WING_RIGHT ? [] : stack ? (k ? [0,n-1] : []) : n<3 ? (name===HOUSE_SIDE.WING ? [0,1] : [n-1]) : n===3 ? [1] : gable ? [1,n-2] : [k,n-1-k,...(n===5 && !k ? [2] : [])];
    for (const p of new Set(at)) {
      const own = p===0 || p===n-1 ? Math.min(size,1) : size, {w,y0,y1,up} = WINDOWS[own];
      openings.push({kind:OPENING.UPPER, panel:p, at:(p+.5)*len/n, w, y0:EAVE+up, y1:EAVE+up+y1-y0, size:own});
    }
    if (gable && !stack) { const y0 = eave+.17+(Math.round(len-JETTY*2)-2)*.27; openings.push({kind:OPENING.ATTIC, at:len/2, w:.34, y0, y1:y0+.4}); }
    return {name, a, b, len, n, dir:dirs[i], out:outs[i], gable, openings};
  });
}

// Furniture stands against the walls and leaves the middle and the way from the door open.
function furnish({x0,x1,z0,z1,hand,rand,door,length,wing}) {
  const pad = WALL/2+.04, items = [];
  const add = (kind,x,z,w,d,rot=0) => items.push({kind,x,z,w,d,rot});
  const near = (end,back) => end>0 ? x1-pad-back : x0+pad+back;
  // Hearth on the chimney end; the bed lies in the far back corner.
  add(FURNISHING.HEARTH,near(hand,.2),0,.46,1.16,hand>0 ? -Math.PI/2 : Math.PI/2);
  add(FURNISHING.BED,near(-hand,.82),z0+pad+.42,1.62,.82,hand>0 ? 0 : Math.PI);
  const tx = near(hand,.95);
  add(FURNISHING.TABLE,tx,z0+pad+.36,.92,.6);
  add(FURNISHING.STOOL,tx-hand*.74,z0+pad+.3,.28,.28,rand()*3);
  if (length>4.7) add(FURNISHING.SHELF,near(-hand,2.15),z0+pad+.13,.6,.26); // clear of the windows
  // The chest takes the front corner by the bed, unless the door opens there.
  const cx = near(-hand,.24);
  if (Math.abs(cx-door[0])>1.25) add(FURNISHING.CHEST,cx,z1-pad-.45,.4,.62,hand>0 ? Math.PI/2 : -Math.PI/2);
  add(FURNISHING.RUG,mix(0,door[0],.35),.35,1.35,.9,(rand()-.5)*.25);
  // The wing is the way in: a mat behind the door and a narrow bench with boots below the cloaks.
  if (wing) { items.push({kind:FURNISHING.RUG,mat:true,x:door[0],z:wing.z1-pad-.32,w:.86,d:.44,rot:0}); add(FURNISHING.BENCH,wing.x1-pad-.1,z1+.4,.62,.2,-Math.PI/2); }
  return items;
}

// Yard goods stay clear of a two metre lane in front of the door.
function dress({x0,x1,z0,z1,hand,rand,door,wing,annex}) {
  const items = [];
  const free = (x,z,r) => !(z>z1-.2 && Math.abs(x-door[0])<DOOR/2+.18+r)
    && items.every(p=>Math.hypot(p.x-x,p.z-z)>p.r+r-.03);
  const add = (kind,x,z,r,scale=1,y=0) => { if (free(x,z,r)) items.push({kind,x,z,r,scale,y,rot:rand()*6.28}); };
  if (annex) {
    const s = annex.side, wall = s>0 ? x1 : x0;
    const at = d => wall+s*(WALL/2+d);
    add(FURNISHING.BARREL,at(.36),z0+.75,.27,1.05);
    add(FURNISHING.BARREL,at(.93),z0+.62,.24,.9);
    add(FURNISHING.CRATE,at(.4),z0+1.5,.33,1);
    if (rand()<.7) add(FURNISHING.CRATE,at(.42),z0+2.2,.27,.78);
    if (rand()<.6) add(FURNISHING.SACK,at(.98),z0+1.32,.22,1);
  } else {
    const s = -hand, wall = s>0 ? x1 : x0;
    add(FURNISHING.WOODPILE,wall+s*(WALL/2+.24),z0+1.2,.3,1);
  }
  // Along the front: goods beside the door, a bench under a window.
  const front = z1+WALL/2;
  const spots = [x0+.45,x1-.45,wing ? wing.x0-.42 : door[0]-1.15,wing ? wing.x1+.42 : door[0]+1.15];
  for (const x of spots) {
    if (wing && x>wing.x0-.35 && x<wing.x1+.35) continue;
    const roll = rand();
    if (roll<.34) add(FURNISHING.BARREL,x,front+.32,.26,.95);
    else if (roll<.52) add(FURNISHING.CRATE,x,front+.32,.29,.85);
    else if (roll<.66) add(FURNISHING.SACK,x,front+.27,.22,1);
    else if (roll<.86) add(FURNISHING.SHRUB,x,front+.24,.3,1);
  }
  for (const [x,z] of [[x0-.3,z1+.25],[x1+.3,z1+.2],[x0-.32,z0-.2],[x1+.35,z0-.25]]) {
    const roll = rand();
    if (annex && Math.sign(x)===annex.side) continue;
    if (roll<.5) add(FURNISHING.BOULDER,x+(rand()-.5)*.2,z,.3,.8+.5*rand());
    else if (roll<.85) add(FURNISHING.SHRUB,x,z,.3,1.1);
  }
  return items;
}

/** Is a local point under the building, its lean-to or the flags at its door? `pad` widens the outline. */
export function covers({main,wing,annex,door},x,z,pad=0) {
  const inside = (x0,x1,z0,z1) => x>x0-pad && x<x1+pad && z>z0-pad && z<z1+pad;
  return inside(main.x0,main.x1,main.z0,main.z1)
    || (!!wing && inside(wing.x0,wing.x1,main.z1,wing.z1))
    || inside(door[0]-.55,door[0]+.55,door[1],door[1]+PATH)
    || (!!annex && inside(annex.side>0 ? main.x1 : main.x0-annex.out,annex.side>0 ? main.x1+annex.out : main.x0,annex.z0,annex.z1));
}

/** Height of the roof surface above a local point, ignoring the lean-to. */
export function roofHeight({main,wing,eave,wingEave,jetty,wingJetty,pitch},x,z) {
  let y = eave+((main.z1-main.z0)/2+jetty-Math.abs(z-(main.z0+main.z1)/2))*pitch;
  if (wing && z>(main.z0+main.z1)/2)
    y = Math.max(y,wingEave+((wing.x1-wing.x0)/2+wingJetty-Math.abs(x-(wing.x0+wing.x1)/2))*pitch);
  return y;
}
