import { PIECE, REGION } from '../enums.js';
import { mulberry32 } from '../../rng.js';
import { DOOR, DOOR_TOP, EAVE, GLASS, JETTY, UPPER, WALL, WINDOWS } from '../../blueprints/house.js';
import { at, atStack, GLAZED, STACK, COURSES, wallLine } from './atlas.js';
import { COURSE, END, FLAT, TOP, strip, strips } from './shingles.js';
import { BANDS, DEEP, LENGTH, LOOSE, STRAW, TIP, TOP as CREST, comb, swell, wave } from './straw.js';
import { plate } from './iron.js';
import { Element, UP, add, lerp, scale, unit } from './kit.js';

// The building elements. Each is modelled once with few triangles and stamped wherever a plan needs it.
//
// Wall elements: x runs along the wall, y up from the floor, z outwards from the middle of the wall.
// A house is a shell: faces that only show from inside go to `e.inside`, and faces that show from nowhere are left out.
// Roof elements: x runs along the eaves, y up the slope and z away from it. One course is one unit of y.
// The others stand on the ground around their own middle.

const H = WALL/2;
const recipes = {};
const define = (id,count,make) => { for (let i=0;i<count;i++) recipes[count>1 ? id+i : id] = [make,i]; };
const made = new Map();
/** Build an element on first use. Variants end in a number, such as `shingles0`. */
export function element(id) {
  if (!made.has(id)) {
    const [make,i] = recipes[id], e = new Element();
    make(e,mulberry32([...id].reduce((n,c)=>n*33+c.charCodeAt(0)|0,5)>>>0),i);
    e.inside.even = e.even;
    made.set(id,e);
  }
  return made.get(id);
}
export const elementNames = () => Object.keys(recipes);
/** Add an element made elsewhere, such as the yard goods in props.js. */
export { define };

// ---- walls. Stones and plaster are painted four metres long, so the panels 0 to 3 join in that order.
const wallUV = (part,x,y) => at(REGION.WALL,(part+x)/4,1-y/EAVE), inUV = (part,x,y) => at(REGION.PLASTER,(part+x)/4,1-y/EAVE);
/**
 * What shows outside on a wall, by the names in `choices.skin`, as [name of the panels, panels, a point of panel `i`]. Timber
 * is plaster as well, with its beams laid over it. Boards are painted two metres long: two halves, each also mirrored.
 */
const plastered = (part,x,y) => at(REGION.DAUB,(part+x)/4,1-y/EAVE);
const SKINS = [[PIECE.WALL,4,wallUV],[PIECE.DAUB_WALL,4,plastered],[PIECE.PLANK_WALL,4,(i,x,y)=>{ const u = (i%2+x)/2; return at(REGION.PLANKS,i>1 ? 1-u : u,1-y/2); }]];
/** The first part of the names of the panels for a skin. */
export const panelOf = skin => ({stone:PIECE.WALL,timber:PIECE.DAUB_WALL,plaster:PIECE.DAUB_WALL,boards:PIECE.PLANK_WALL})[skin];
/**
 * The two faces of a wall. `cuts` are heights at which a neighbour to the right has a corner on the shared edge, or to the
 * left if `left` is set. Without a corner there as well, the lean of the house would open a crack.
 */
function sheet(e,uv,half,x0,x1,y0,y1,cuts=[],left=false) {
  const ring = left ? [[x1,y0],[x1,y1],[x0,y1],...cuts.toReversed().map(y=>[x0,y]),[x0,y0]] : [[x0,y0],[x1,y0],...cuts.map(y=>[x1,y]),[x1,y1],[x0,y1]];
  e.solid.face(ring.map(([x,y])=>[x,y,H]),[0,0,1],ring.map(([x,y])=>uv(half,x,y)));
  e.inside.solid.face(ring.map(([x,y])=>[x,y,-H]),[0,0,-1],ring.map(([x,y])=>inUV(half,x,y)));
}
/** The top of a wall, which shows when the house is open: its stones, or the beam on a wall of another style. */
const head = (e,x0,x1,y,[id,long,t0,t1]) => e.inside.solid.face([[x0,y,H],[x1,y,H],[x1,y,-H],[x0,y,-H]],UP,[at(id,0,t0),at(id,(x1-x0)/long,t0),at(id,(x1-x0)/long,t1),at(id,0,t1)]);
function reveal(e,l,r,y0,y1) {
  // The pane and the door leaf stand in the middle, so one half shows outside and the other inside.
  // They stand out by a millimetre, or the shader would find a hard edge and wear a pale line up the whole wall beside it.
  for (const [s,z0,z1,u0,u1] of [[e.solid,H+.001,0,.1,.1375],[e.inside.solid,0,-H-.001,.1375,.175]]) {
    const q = (a,b,n)=>s.face([[...a,z0],[...a,z1],[...b,z1],[...b,z0]],n,[at(REGION.PLASTER,u0,.2),at(REGION.PLASTER,u1,.2),at(REGION.PLASTER,u1,.8),at(REGION.PLASTER,u0,.8)],[.62,.56,.52]);
    q([l,y0],[l,y1],[1,0,0]); q([r,y0],[r,y1],[-1,0,0]); q([l,y1],[r,y1],[0,-1,0]);
    if (y0>0) q([l,y0],[r,y0],UP);
  }
}
for (const [name,count,uv] of SKINS) {
  const top = name===PIECE.WALL ? [REGION.WALL,4,.1,.24] : [REGION.BALK+1,2.1,.05,.95];
  define(name,count,(e,rand,half)=>{ e.even = true; sheet(e,uv,half,0,1,0,EAVE); head(e,0,1,EAVE,top); });
  define(name+'Window',4*WINDOWS.length,(e,rand,i)=>{ // four panels for every size of window
    e.even = true;
    const {w,y0,y1} = WINDOWS[i>>2], half = i%4, l = .5-w/2, r = .5+w/2;
    sheet(e,uv,half,0,l,0,EAVE,[y0,y1]); sheet(e,uv,half,r,1,0,EAVE,[y0,y1],true); sheet(e,uv,half,l,r,0,y0); sheet(e,uv,half,l,r,y1,EAVE);
    head(e,0,1,EAVE,top); reveal(e,l,r,y0,y1);
  });
  define(name+'Door',1,e=>{ // two metres wide
    e.even = true;
    const half = 0;
    const l = 1-DOOR/2, r = 1+DOOR/2;
    sheet(e,uv,half,0,l,0,EAVE,[DOOR_TOP]); sheet(e,uv,half,r,2,0,EAVE,[DOOR_TOP],true); sheet(e,uv,half,l,r,DOOR_TOP,EAVE);
    head(e,0,2,EAVE,top); reveal(e,l,r,0,DOOR_TOP);
  });
  // The corner post covers the end of a wall, up to a little below its top.
  define(name+'End',1,e=>{ for (const [s,y0,y1] of [[e.inside.solid,0,EAVE-.35],[e.solid,EAVE-.35,EAVE]])
    s.face([[0,y0,H],[0,y0,-H],[0,y1,-H],[0,y1,H]],[1,0,0],[uv(0,.4,y0),uv(0,.7,y0),uv(0,.7,y1),uv(0,.4,y1)]); });
}

// The timbers of a framed wall, laid over its plaster. Posts stand between two panels, the rest fills one.
// Of a level one nobody sees the underside, side 3.
const laid = (e,rand,a,b,w,hide)=>e.solid.bar([...a,H+.012],[...b,H+.012],[0,0,1],w,.07,{rand,sides:[1,2,3],hide,worn:.022,cuts:0,ends:null,tint:[.95,.92,.9]});
define(PIECE.STUD,4,(e,rand)=>laid(e,rand,[0,.24],[0,EAVE-.08],.13));
define(PIECE.STUD_RAIL,2,(e,rand)=>laid(e,rand,[.05,.97],[.95,.98],.11,[3]));
define(PIECE.STUD_BRACE,4,(e,rand,i)=>{ const [a,b] = i%2 ? [.92,.07] : [.08,.93]; laid(e,rand,[a,.36],[b,EAVE-.2],.12); }); // even ones rise to the right
define(PIECE.STUD_SILL,WINDOWS.length,(e,rand,i)=>laid(e,rand,[.05,WINDOWS[i].y0-.07],[.95,WINDOWS[i].y0-.07],.1,[3]));
define(PIECE.STUD_HEAD,4,(e,rand)=>laid(e,rand,[-.015,EAVE-.08],[1.015,EAVE-.08],.13,[3]));
define(PIECE.SOLE,4,(e,rand)=>laid(e,rand,[-.015,.285],[1.015,.285],.13,[3])); // on the footing, also below boards

// Heavier stones at the foot. They stay when the wall above is hidden.
// `jambs` are the ends that show, in a doorway.
function footing(e,rand,half,x0,x1,jambs=[]) {
  const s = e.solid, inside = e.inside.solid, top = .23, out = H+.055, n = Math.max(1,Math.round((x1-x0)/.34)), u = x => (half+x)/2;
  const crest = Array.from({length:n+1},(_,i)=>i%n ? top+(rand()-.5)*.05 : top);
  const chips = crest.map((_,i)=>i%n ? (rand()<.4 ? .008 : .02+.035*rand()) : .02); // the front edge is broken by uneven amounts
  for (let i=0;i<n;i++) {
    const a = lerp(x0,x1,i/n), b = lerp(x0,x1,(i+1)/n), [p,q] = [crest[i],crest[i+1]];
    const [c,d] = [chips[i],chips[i+1]];
    s.face([[a,-.27,out+.02],[b,-.27,out+.02],[b,q-d,out],[a,p-c,out]],[0,0,1],[at(REGION.FOOT,u(a),1),at(REGION.FOOT,u(b),1),at(REGION.FOOT,u(b),.04),at(REGION.FOOT,u(a),.04)]);
    s.facets([[a,p-c,out],[b,q-d,out]],[[a,p,out-c*1.1],[b,q,out-d*1.1]],[0,1,1],v=>at(REGION.FOOT,u(v[0]),.24),()=>scale([1.1,1.06,1.01],.8+.35*rand()));
    // The wall stands on it. Without the wall the rest of its top shows.
    const line = H-.02, v = z=>.12+.24*(z+H+.02)/(out+H+.02);
    for (const [shape,za,zb,z1] of [[s,out-c*1.1,out-d*1.1,line],[inside,line,line,-H-.02]])
      shape.face([[a,p,za],[b,q,zb],[b,q,z1],[a,p,z1]],UP,[at(REGION.FOOT,u(a),v(za)),at(REGION.FOOT,u(b),v(zb)),at(REGION.FOOT,u(b),v(z1)),at(REGION.FOOT,u(a),v(z1))],[1.06,1.04,1.02]);
  }
  s.face([[x0,-1.1,out+.02],[x1,-1.1,out+.02],[x1,-.27,out+.02],[x0,-.27,out+.02]],[0,0,1],[at(REGION.FOOT,u(x0),1),at(REGION.FOOT,u(x1),1),at(REGION.FOOT,u(x1),.1),at(REGION.FOOT,u(x0),.1)],[.7,.7,.7]);
  for (const [x,d] of [[x0,-1],[x1,1]]) (jambs.includes(d) ? s : inside).face([[x,-.3,out],[x,-.3,-H-.02],[x,top,-H-.02],[x,top-.02,out]],[d,0,0],[at(REGION.FOOT,0,.5),at(REGION.FOOT,.16,.5),at(REGION.FOOT,.16,.04),at(REGION.FOOT,0,.04)]);
  inside.face([[x0,0,-H-.02],[x1,0,-H-.02],[x1,top,-H-.02],[x0,top,-H-.02]],[0,0,-1],[at(REGION.FOOT,u(x0),.46),at(REGION.FOOT,u(x1),.46),at(REGION.FOOT,u(x1),.02),at(REGION.FOOT,u(x0),.02)]);
}
define(PIECE.FOOTING,2,(e,rand,half)=>footing(e,rand,half,0,1));
define(PIECE.FOOTING_DOOR,1,(e,rand)=>{ footing(e,rand,0,0,1-DOOR/2-.06,[1]); footing(e,rand,0,1+DOOR/2+.06,2,[-1]); });

// Gables sit on the eave line, 2, 3 or 4 metres wide, with a pitch of one.
// A gable of stone is higher than the painting of the wall. At this height a level course line is followed by the courses
// above another level line, so the stones keep their size.
const seam = EAVE*(1-wallLine(COURSES.flat[0]))-.07;
/** The part of a ring of [x, y] points above (`way` 1) or below (-1) the height `y0`. */
const clip = (ring,y0,way) => ring.flatMap((p,i)=>{
  const q = ring[(i+1)%ring.length], a = (p[1]-y0)*way, b = (q[1]-y0)*way, cut = [p[0]+(q[0]-p[0])*a/(a-b),y0];
  return [...(a>=0 ? [p] : []),...(a*b<0 ? [cut] : [])];
});
for (const [name,region] of [[PIECE.GABLE,REGION.WALL],[PIECE.GABLE_BOARDS,REGION.PLANKS],[PIECE.GABLE_DAUB,REGION.DAUB]]) define(name,3,(e,rand,i)=>{
  const w = i+2, top = w/2;
  e.even = region===REGION.WALL;
  for (let k=0;k<w*2;k++) {
    const a = k/2, b = (k+1)/2, ya = Math.min(a,w-a), yb = Math.min(b,w-b), x = Math.floor(a)%(region===REGION.PLANKS ? 2 : 4);
    const uv = (u,y) => region===REGION.DAUB ? daubUV(x,u-Math.floor(a),.3+Math.max(0,y)*.6) : region===REGION.WALL ? (y>seam ? at(REGION.WALL,((x+2)%4+u-Math.floor(a))/4,wallLine(COURSES.flat[1])-(y-seam)/EAVE) : wallUV(x,u-Math.floor(a),.07+y)) : at(REGION.PLANKS,(x+u-Math.floor(a))/2,1-y/2);
    for (const side of [1,-1]) {
      const ring = [[a,-.05],[b,-.05],[b,yb],[a,ya]]; // reaches below the panel's edge, so no light shows between them
      for (const [part,above] of region===REGION.WALL ? [[clip(ring,seam,-1),0],[clip(ring,seam,1),1e-6]] : [[ring,0]])
        if (part.length>2) (side>0 ? e : e.inside).solid.face(part.map(([u,y])=>[u,y,side*(region===REGION.WALL ? H+.004 : H+.02)]),[0,0,side],part.map(([u,y])=>uv(u,above ? Math.max(y,seam+above) : y)));
    }
  }
  // The tie beam at its foot runs out over the corner posts.
  e.solid.bar([.02,-.09,H+.04],[w-.02,-.09,H+.04],[0,0,1],.17,.17,{rand,worn:.04,cuts:2,segments:2,bow:.015,sides:[1,2,3]});
  // A post up the middle and two struts, as on a framed gable.
  if (region===REGION.DAUB) for (const u of [-1,1]) { const x = w/2+u*(w/4+.02); e.solid.bar([x,-.02,H+.03],[x,w/4-.02,H+.03],[0,0,1],.13,.08,{rand,sides:[1,2,3],ends:null}); }
  if (region===REGION.PLANKS && w>2) for (const u of [-1,1]) e.solid.bar([w/2+u*(w/2-.42),.1,H+.05],[w/2+u*.12,top*.62,H+.05],[0,0,1],.12,.08,{rand,sides:[1,2,3],ends:null});
});

// ---- the framed storey: a metre of plaster between posts. y runs up from the floor of that storey.
const daubUV = (part,x,y) => at(REGION.DAUB,(part+x)/4,1-Math.max(0,y)/UPPER);
// Posts hide the edges of a panel, so it can show any metre of the plaster, and either way round.
define(PIECE.FRAME,32,(e,rand,i)=>{ // 0-7 a rail, 8-15 a brace that rises to the right, 16-23 one to the left, 24-31 round a window
  const s = e.solid, Z = [0,0,1], z = H+.012, part = i%4, turned = i&4, kind = i>>3, stick = (a,b,w,hide)=>s.bar([...a,z],[...b,z],Z,w,.07,{rand,sides:[1,2,3],hide,worn:.022,cuts:0,ends:null,tint:[.95,.92,.9]});
  s.face([[0,-.05,H],[1,-.05,H],[1,UPPER,H],[0,UPPER,H]],Z,[[0,0],[1,0],[1,UPPER],[0,UPPER]].map(([x,y])=>daubUV(part,turned ? 1-x : x,y)));
  stick([0,0],[0,UPPER-.05],.13);
  if (kind===0) stick([.05,.84],[.95,.86],.11,[3]);
  if (kind===1) stick([.08,.1],[.93,UPPER-.2],.12);
  if (kind===2) stick([.92,.1],[.07,UPPER-.2],.12);
  if (kind===3) stick([.05,.38],[.95,.38],.1,[3]);
});
define(PIECE.FRAME_BOARDS,8,(e,rand,i)=>{ // the same panel in boards: 0-3 with a rail along its middle, 4-7 without
  const flip = i&2, uv = (x,y)=>{ const u = (i%2+x)/2; return at(REGION.PLANKS,flip ? 1-u : u,1-Math.max(0,y)/2); };
  e.solid.face([[0,-.05,H],[1,-.05,H],[1,UPPER,H],[0,UPPER,H]],[0,0,1],[[0,0],[1,0],[1,UPPER],[0,UPPER]].map(([x,y])=>uv(x,y)));
  if (i<4) laid(e,rand,[-.015,.85],[1.015,.86],.11,[3]);
});
define(PIECE.FRAME_POST,2,(e,rand)=>e.solid.bar([0,-.12,0],[0,UPPER+.02,0],[0,0,1],.36,.36,{rand,slack:.04,worn:.055,sharp:[0],ends:null,tint:[.93,.9,.9]}));
define(PIECE.JOIST,2,(e,rand)=>{ // the end of a floor beam below the jetty
  const v = .85+.2*rand(), w = .06+.01*rand(), z = H+.05, y0 = -.27, y1 = -.1;
  e.solid.face([[-w,y0,z],[w,y0,z],[w,y1,z],[-w,y1,z]],[0,0,1],[at(REGION.LOGEND,.2,.8),at(REGION.LOGEND,.8,.8),at(REGION.LOGEND,.8,.2),at(REGION.LOGEND,.2,.2)],scale([.8,.74,.7],v));
  for (const x of [-1,1]) e.solid.face([[x*w,y0,z],[x*w,y0,H-JETTY-.02],[x*w,y1,H-JETTY-.02],[x*w,y1,z]],[x,0,0],[at(REGION.TIMBER+2,0,1),at(REGION.TIMBER+2,.12,1),at(REGION.TIMBER+2,.12,0),at(REGION.TIMBER+2,0,0)],[v,v,v]);
});
// ---- openings, stamped into the panels above
/** The number of a window among its elements: every size, with every kind of glass, lit and dark. */
export const windowKind = ({size=0,glass,lit}) => size+WINDOWS.length*(glass+(lit ? 0 : GLASS));
const kindOfWindow = i => ({size:WINDOWS[i%WINDOWS.length], glass:Math.floor(i/WINDOWS.length)%GLASS, lit:i<WINDOWS.length*GLASS});
/**
 * The glass of one window, `w` wide and centred on x = 0, with its wooden bars. A lit one shines by itself, and a dark one
 * takes the light of the day. Clear glass has a cross of bars; leaded glass has its lines painted, and one bar if it is wide.
 */
function glazing(e,rand,{w,y0,y1,z,glass,lit},bar=.04,behind=false) {
  const l = -w/2, r = w/2, mid = (y0+y1)/2, Z = [0,0,1], [wide,high] = glass ? GLAZED : [w,y1-y0], ring = [[l,y0],[r,y0],[r,y1],[l,y1]];
  const uv = ring.map(([x,y])=>at(REGION.GLASS+(glass+(lit ? 0 : GLASS)),.5+x/wide,.5-(y-mid)/high)), tint = lit ? [1.35,1.05,.8] : [.92,.86,.84];
  (lit ? e.glow : e.solid).face(ring.map(([x,y])=>[x,y,z]),Z,uv,lit ? (glass && w<.5 ? [1.02,.8,.55] : [1.06,.95,.84]) : [1,1,1]);
  if (behind) { // from inside every window shows the sky, whether a light burns or not
    const inside = e.inside, sky = ring.map(([x,y])=>at(REGION.GLASS+(glass+GLASS),.5+x/wide,.5-(y-mid)/high)), dim = [.8,.76,.72];
    inside.day.face(ring.map(([x,y])=>[x,y,z-.015]),[0,0,-1],sky,[1.5,1.5,1.45]);
    if (glass===0 || w>.5) inside.solid.bar([0,y0,z-.03],[0,y1,z-.03],Z,bar,.04,{rand,sides:[0,1,3],ends:null,tint:dim});
    if (glass===0) inside.solid.bar([l,mid,z-.03],[r,mid,z-.03],Z,bar*.9,.04,{rand,sides:[0,1,3],ends:null,tint:dim});
  }
  if (glass===0 || w>.5) e.solid.bar([0,y0,z+.015],[0,y1,z+.015],Z,bar,.04,{rand,sides:[1,2,3],ends:null,tint});
  if (glass===0) e.solid.bar([l,mid,z+.015],[r,mid,z+.015],Z,bar*.9,.04,{rand,sides:[1,2,3],hide:[3],ends:null,tint});
}
define(PIECE.WINDOW,WINDOWS.length*GLASS*2,(e,rand,i)=>{
  const {size:{w,y0,y1},glass,lit} = kindOfWindow(i), l = -w/2, r = w/2, s = e.solid, inside = e.inside.solid, Z = [0,0,1];
  s.bar([l-.03,y0-.02,H],[l-.03,y1+.02,H],Z,.1,.12,{rand,worn:.02,sides:[1,2,3],ends:null}); s.bar([r+.03,y0-.02,H],[r+.03,y1+.02,H],Z,.1,.12,{rand,worn:.02,sides:[1,2,3],ends:null});
  s.bar([l-.17,y1+.05,H+.015],[r+.16,y1+.06,H+.015],Z,.13,.17,{rand,worn:.03,cuts:2,sides:[1,2,3],hide:[3]}); s.bar([l-.13,y0-.06,H+.02],[r+.14,y0-.05,H+.02],Z,.11,.2,{rand,worn:.03,cuts:2,sides:[1,2,3],hide:[3]});
  glazing(e,rand,{w,y0,y1,z:.03,glass,lit},.04,true);
  inside.bar([l-.06,y1+.04,-H],[r+.06,y1+.04,-H],Z,.12,.06,{rand,sides:[0,1,3]}); inside.bar([l-.06,y0-.04,-H],[r+.06,y0-.04,-H],Z,.08,.08,{rand,sides:[0,1,3]});
});
define(PIECE.WINDOW_UPPER,WINDOWS.length*GLASS*2,(e,rand,i)=>{ // lies on the plaster, so its panel needs no hole
  const {size,glass,lit} = kindOfWindow(i), s = e.solid, Z = [0,0,1], w = size.w/2, h = size.y1-size.y0, z = H+.03, over = size.w>.6 ? .08 : .13;
  glazing(e,rand,{w:size.w,y0:0,y1:h,z:z+.03,glass,lit});
  for (const x of [-1,1]) s.bar([x*(w+.03),-.02,z],[x*(w+.03),h+.02,z],Z,.09,.12,{rand,sides:[1,2,3],ends:null});
  s.bar([-w-over-.01,h+.05,z+.01],[w+over,h+.06,z+.01],Z,.12,.16,{rand,worn:.024,cuts:0,sides:[1,2,3]}); s.bar([-w-over+.02,-.06,z+.02],[w+over-.01,-.05,z+.02],Z,.1,.19,{rand,worn:.024,cuts:0,sides:[1,2,3],hide:[3]});
});
define(PIECE.SHUTTER,WINDOWS.length,(e,rand,i)=>{
  const y0 = WINDOWS[i].y0-.02, y1 = WINDOWS[i].y1+.02, s = e.solid, u = at(REGION.PLANKS,.02,.1), v = at(REGION.PLANKS,.24,.6);
  s.face([[-.14,y0,.03],[.14,y0+.01,.03],[.145,y1,.03],[-.135,y1-.015,.03]],[0,0,1],[[u[0],v[1]],v,[v[0],u[1]],u]);
  for (const x of [-1,1]) s.face([[x*.14,y0,.03],[x*.14,y0,-.01],[x*.14,y1,-.01],[x*.14,y1,.03]],[x,0,0],[at(REGION.EDGE,0,0),at(REGION.EDGE,0,1),at(REGION.EDGE,.6,1),at(REGION.EDGE,.6,0)]);
  for (const y of [y0+.13,y1-.13]) s.bar([-.13,y,.04],[.13,y,.04],[0,0,1],.07,.03,{rand,sides:[1,2],ends:null});
});
// A little window high in a gable. It lies on the wall, so the gable needs no hole.
define(PIECE.ATTIC,GLASS*2,(e,rand,i)=>{
  const s = e.solid, Z = [0,0,1], w = .17, h = .4, z = H+.05;
  glazing(e,rand,{w:w*2,y0:0,y1:h,z,glass:i%GLASS,lit:i<GLASS},.032);
  for (const x of [-1,1]) s.bar([x*(w+.03),-.03,z],[x*(w+.03),h+.03,z],Z,.08,.1,{rand,sides:[1,2,3],ends:null});
  s.bar([-w-.13,h+.05,z],[w+.12,h+.06,z],Z,.1,.14,{rand,worn:.02,cuts:0,sides:[1,2,3]}); s.bar([-w-.1,-.05,z],[w+.11,-.045,z],Z,.09,.15,{rand,worn:.02,cuts:0,sides:[1,2,3]});
});
define(PIECE.DOORFRAME,1,(e,rand)=>{
  const s = e.solid, inside = e.inside.solid, Z = [0,0,1], l = -DOOR/2, r = DOOR/2;
  for (const x of [l,r]) s.bar([x,-.25,H-.02],[x,DOOR_TOP+.03,H-.02],Z,.15,.2,{rand,worn:.04,cuts:2,segments:2,sides:[1,2,3],rest:inside,ends:null});
  s.face([[l,.004,H+.03],[r,.004,H+.03],[r,.004,-.02],[l,.004,-.02]],UP,[at(REGION.PLANKS,0,1),at(REGION.PLANKS,.6,1),at(REGION.PLANKS,.6,.9),at(REGION.PLANKS,0,.9)],[.5,.45,.43]); // the sill, which closes the gap below the door
  s.bar([l-.25,DOOR_TOP+.08,H+.02],[r+.24,DOOR_TOP+.06,H+.02],Z,.21,.24,{rand,worn:.04,cuts:2,segments:2,bow:.02,sides:[1,2,3],rest:inside,hide:[3]});
  for (const x of [l,r]) inside.bar([x,0,-H],[x,DOOR_TOP,-H],Z,.13,.07,{rand,ends:null});
  inside.bar([l-.12,DOOR_TOP+.06,-H],[r+.12,DOOR_TOP+.06,-H],Z,.14,.08,{rand});
});
/** The straps and the ring of a door `w` wide that hangs from x = 0, on the side at `z`. Both sides have the straps at the hinges. */
export function fittings(shape,w,y0,y1,z,o=[0,0,0],X=[1,0,0],Z=[0,0,1]) {
  const n = z<0 ? scale(Z,-1) : Z, at = (x,y)=>add(add(add(o,X,x),UP,y),Z,z), high = t=>lerp(y1,y0,t);
  // The end at the hinge lies in the shade of the frame.
  for (const [id,t] of [['strap0',.2],['strap1',.76]]) plate(shape,id,at(.004,high(t)),X,n,u=>u<.5 ? [.8,.78,.78] : [1,1,1]);
  plate(shape,'ring',at(w*.86,high(.5)),X,n);
}
define(PIECE.DOOR,1,(e,rand)=>{ // hangs from x = 0
  // The leaf reaches behind the posts and the lintel, up to the reveal: those are crooked, and what shows beside it is the
  // ground behind the house. The iron keeps to the part between the posts.
  const w = DOOR-.13, l = -.053, r = w+.053, y0 = 0, y1 = DOOR_TOP+.012;
  e.solid.box(l,r,y0,y1,-.03,.03,[REGION.DOOR,null,REGION.EDGE,REGION.EDGE,null,null]);
  e.solid.face([[r,y0,-.03],[l,y0,-.03],[l,y1,-.03],[r,y1,-.03]],[0,0,-1],[at(REGION.DOOR,1,1),at(REGION.DOOR,0,1),at(REGION.DOOR,0,0),at(REGION.DOOR,1,0)]);
  fittings(e.iron,w,.02,DOOR_TOP-.01,.034); fittings(e.iron,w,.02,DOOR_TOP-.01,-.034);
});

// ---- frame
define(PIECE.POST,3,(e,rand)=>{ // turns a corner and hides the ends of the panels
  e.solid.bar([0,-.1,0],[(rand()-.5)*.02,EAVE-.2,0],[0,0,1],.4,.4,{rand,segments:2,worn:.05,bow:.012,slack:.05,sharp:[0],ends:null,tint:[.93,.9,.9]});
  const r = .235; // on a foot stone
  e.solid.hewn([-r,r],[-1,.2+.05*rand()],[-r,r],{rand,faces:[true,true,true,true,true,false],chip:.05,cuts:[0,0]});
});
define(PIECE.STEM,2,(e,rand)=>{ // a free post of the lean-to, one metre tall before it is stretched
  e.solid.bar([0,0,0],[0,1,0],[0,0,1],.14,.14,{rand,ends:null,segments:2,bow:.012});
});
// Timbers one unit long and thick, for any length: `beam` is heavy, `verge` lies along the edge of a roof and `lath` is thin.
// `jetty` lies along the foot of the framed storey: its x points down and z away from the wall. x of a `verge` points away from the roof.
for (const [name,real,worn,less] of [[PIECE.BEAM,[.18,.2,4],.035],[PIECE.JETTY,[.2,.24,4],.035,{hide:[0,3],sharp:[0,1]}],[PIECE.VERGE,[.085,.2,1.1],.024,{sharp:[1]}],[PIECE.VERGE_IN,[.085,.2,1.1],.024,{sharp:[1]}],[PIECE.LATH,[.08,.08,.6],0,{segments:1,hide:['a']}]])
  define(name,4,(e,rand)=>e.solid.bar([0,0,0],[0,1,0],[0,0,1],1,1,{rand,segments:2,bow:.05,slack:.06,real,worn,cuts:0,...less}));

// ---- roofs
/**
 * One metre of the lowest course. Each board is a flat face and its front end; the gaps and splits of the solid
 * boards in shingles.js are projected on them. The outline shows against the wall, so the chips are modelled too.
 */
function boards(e,kind,i) {
  const s = e.solid;
  const above = ([x,y])=>at(kind+i,x,(TOP.to-y)/(TOP.to-TOP.from)), front = ([x,,z])=>at(kind+'End'+i,x,(END.to-z)/(END.to-END.from));
  for (const {a,b,line,height,z,thick,knots:edge,tilt,tone:v,warm} of strip(kind,i)) {
    const N = unit([tilt,-.05,1]), tint = [v*(1+warm),v,v*(1-warm)], y = TOP.to-.01, low = z-thick;
    const back = [[b,y,height(y)],[a,y,height(y)]], under = [[b,line(b)+.02,low],[a,line(a)+.02,low]];
    const face = edge.map(({x,wide})=>{ const q = line(x)+wide/COURSE; return [x,q,height(q)]; }), end = edge.map(({x,deep})=>[x,line(x),z-deep]);
    const top = [...back,...face], sawn = [...end,...under];
    s.patch(top,N,top.map(above),tint);
    s.facets(face,end,[0,-1,1],p=>above([p[0],Math.min(p[1],line(p[0])+.015)]),()=>tint);
    s.patch(sawn,[0,-1,0],sawn.map(front),scale(tint,1.15));
    [[1,0],[-1,1]].forEach(([d,k])=>{ const m = k ? 0 : edge.length-1, u = (k ? a : b);
      s.face([face[m],end[m],under[k],back[k]],[d,0,0],[at(REGION.EDGE,.3,.3),at(REGION.EDGE,.3,.4),at(REGION.EDGE,.3,1),at(REGION.EDGE,.7,.5)],scale(tint,u===0 || u===1 ? .9 : .6)); });
  }
}
/**
 * One metre of a course higher up: one plane for all of its boards and one front. The boards, their tones, chips and
 * notches are painted, and the normal map gives each its own tilt and edges. All strips share one plane, so they meet.
 */
define(PIECE.SHINGLES,strips.course,(e,rand,i)=>{
  const s = e.solid, y = FLAT.front, t = v=>(TOP.to-v)/(TOP.to-TOP.from), h = v=>(END.to-v)/(END.to-END.from), top = TOP.to-.01, id = REGION.COURSE+i, end = 'courseEnd'+i;
  s.face([[0,y,FLAT.z],[1,y,FLAT.z],[1,top,FLAT.height(top)],[0,top,FLAT.height(top)]],unit([0,-.05,1]),[at(id,0,t(y)),at(id,1,t(y)),at(id,1,t(top)),at(id,0,t(top))]);
  // The front stands a millimetre above the plane, so the shader sees no hard edge and rubs no pale line across the notches.
  s.face([[0,y+.02,FLAT.low],[1,y+.02,FLAT.low],[1,y,FLAT.z+.001],[0,y,FLAT.z+.001]],[0,-1,0],[at(end,0,h(FLAT.low)),at(end,1,h(FLAT.low)),at(end,1,h(FLAT.z)),at(end,0,h(FLAT.z))]);
});
// The side of a flat course at the end of a slope, where x points away from the roof.
define(PIECE.SHINGLE_SIDE,4,(e,rand,i)=>{
  const y = FLAT.front, wood = REGION.SHINGLE+i*3;
  e.solid.face([[0,y,FLAT.z],[0,y+.02,FLAT.low],[0,1.02,FLAT.height(1.02)]],[1,0,0],[at(wood,.3,.9),at(wood,.55,.9),at(wood,.3,.15)],[.62,.62,.62]);
});
define(PIECE.SHINGLE_EAVES,strips.eave,(e,rand,i)=>boards(e,REGION.EAVE,i));
/**
 * Straw: one metre of a painted band, bent over rows of points {y, z, d}, where d is the length of straw above them.
 * `move(x,row,k)` gives the finished point. The normals are smooth, so a course looks round and soft.
 */
function band(e,b,xs,rows,point,normal,tint=[1,1,1]) {
  e.straw.grid(rows.map(row=>xs.map(x=>({p:point(x,row),n:normal(x,row),uv:comb(b,x,row.d)}))),tint);
}
const fall = Math.SQRT1_2, HANG = .2; // straight down on a slope with a pitch of one, and the straw that hangs so at the eaves
const course = [{y:CREST,z:.03},{y:.5,z:.12},{y:.12,z:.185},{y:TIP,z:.112}].map(p=>({...p,d:(CREST-p.y)*STRAW}));
const lowest = [{y:CREST,z:.03,d:0},{y:.5,z:.15,d:.35},{y:.1,z:.205,d:.51},{y:-.1,z:.15,d:DEEP-HANG},{y:-.1-HANG*fall/STRAW,z:.15-HANG*fall,d:DEEP}];
/** The direction a row faces: across the line between its neighbours. */
const leaning = rows => rows.map((p,i)=>{ const a = rows[Math.max(0,i-1)], c = rows[Math.min(rows.length-1,i+1)]; return unit([0,-(a.z-c.z),(a.y-c.y)*STRAW]); });
for (const [name,rows] of [[PIECE.STRAW,course],[PIECE.STRAW_EAVES,lowest]]) {
  const facing = new Map(leaning(rows).map((n,i)=>[rows[i],n])), full = new Map(rows.map((p,i)=>[p,i===0 ? 0 : i===rows.length-1 ? .5 : 1])), low = new Map(rows.map((p,i)=>[p,[1,.6,.15][rows.length-1-i] || 0]));
  define(name,BANDS*LENGTH,(e,rand,i)=>{
    const b = Math.floor(i/LENGTH), from = i%LENGTH, xs = [from,from+.5,from+1];
    band(e,b,xs,rows,(x,p)=>[x-from,p.y-wave(b,x)*low.get(p),p.z+swell(b,x)*full.get(p)],(x,p)=>{ const n = facing.get(p), s = (swell(b,x+LENGTH-.5)-swell(b,x+.5))*full.get(p); return unit([s,n[1],n[2]]); });
    if (name===PIECE.STRAW) return;
    // A second layer hangs behind the first, a little longer and in its shade.
    const back = [{y:0,z:.1,d:DEEP-.36},{y:-.36*fall/STRAW,z:.1-.36*fall,d:DEEP}];
    band(e,(b+1)%BANDS,xs,back,(x,p)=>[x-from,p.y,p.z],()=>[0,-fall,fall],[.66,.6,.56]);
  });
}
// The end of a course at the gable, where x points away from the house: a tuft that fans out past the edge of the roof.
// Its straws run down the slope and outwards, and stick out furthest at the foot, above the next course. Two shorter
// layers below it give the end its thickness. Each straw line is {root, tip} in x and y, from the inner to the outer one.
const FAN = [{root:[-.5,.5],tip:[-.34,-.22]},{root:[-.32,.56],tip:[-.04,-.4]},{root:[-.21,.68],tip:[.2,-.34]},{root:[-.13,.84],tip:[.29,-.02]},{root:[-.08,1.15],tip:[.16,.6]}];
for (const [name,rows] of [[PIECE.STRAW_VERGE,course],[PIECE.STRAW_VERGE_EAVES,lowest]]) define(name,BANDS*2,(e,rand,i)=>{
  const height = y=>{ for (let k=1;k<rows.length;k++) if (y>=rows[k].y || k===rows.length-1) { const a = rows[k-1], b = rows[k]; return lerp(a.z,b.z,Math.min(1,Math.max(0,(a.y-y)/(a.y-b.y)))); } };
  // `out` shortens a layer, `z` lowers it, and `droop` is how far its ends sink below its roots.
  const layers = [{out:1,z:.03,droop:.015,tint:1.03},{out:.88,z:.012,droop:.09,tint:1.08},{out:.74,z:-.03,droop:.13,tint:1}];
  layers.forEach(({out,z,droop,tint},m)=>{
    // Only the ends of the lower layers show, so they start further out and do without a bend.
    const b = m ? (i+m)%BANDS : LOOSE, from = rand()*2.4, lines = FAN.slice(m ? 1 : 0).map(({root,tip},k)=>{
      const x = tip[0]*(tip[0]>0 ? out : 1)+(tip[0]>0 ? (rand()-.5)*.05 : 0), y = tip[1]+(rand()-.5)*.08+m*.05;
      const mid = [lerp(root[0],x,.5)+.02,lerp(root[1],y,.5)], long = Math.hypot(x-root[0],(root[1]-y)*STRAW);
      return [[...root,m ? -.07 : -.012,DEEP-long],[...mid,.008,DEEP-long/2],[x,y,-droop,DEEP]];
    });
    // The spacing along the band follows the spacing of the ends.
    let at = from; const u = lines.map((l,k)=>{ if (k) at += Math.hypot(l[2][0]-lines[k-1][2][0],(l[2][1]-lines[k-1][2][1])*STRAW); return at; });
    const p = ([x,y,sink])=>[x,y,height(y)+z+sink], n = (k,y)=>unit([(m ? .3 : .05)+.3*k/(lines.length-1),(height(y-.12)-height(y+.12))/(.24*STRAW),1]); // lit like the course it grows from
    e.straw.grid((m ? [0,2] : [0,1,2]).map(c=>lines.map((l,a)=>({p:p(l[c]),n:n(a,l[c][1]),uv:comb(b,u[a],l[c][3])}))),[tint,tint*.98,tint*.96]);
  });
  // The cut side of the course behind the ends: straw that runs down the slope.
  const b = i%BANDS, side = [1,.3,-.12];
  for (let k=1;k<side.length;k++) {
    const ring = [[side[k-1],0],[side[k],0],[side[k],1],[side[k-1],1]];
    e.straw.face(ring.map(([y,low])=>[.02,y,low ? -.03 : height(y)]),[1,0,.3],ring.map(([y,low])=>comb(b,1+low*.2,.32+(1-y)*.2)),[.95,.9,.85]);
  }
});
// Closes the slope below the courses. The dark face above it only shows between the boards at the eaves.
define(PIECE.DECK_EDGE,1,e=>e.solid.face([[0,0,.02],[1,0,.02],[1,1,.02],[0,1,.02]],[0,0,1],[at(REGION.PLANKS,0,1),at(REGION.PLANKS,.5,1),at(REGION.PLANKS,.5,0),at(REGION.PLANKS,0,0)],[.3,.27,.27]));
define(PIECE.DECK,1,e=>{
  e.solid.face([[0,0,-.01],[1,0,-.01],[1,1,-.01],[0,1,-.01]],[0,0,-1],[at(REGION.PLANKS,0,1),at(REGION.PLANKS,.5,1),at(REGION.PLANKS,.5,0),at(REGION.PLANKS,0,0)],[.6,.56,.56]);
});
// Under straw one sheet closes the slope from both sides. It is dark, because it shows only below the eaves and in gaps.
define(PIECE.STRAW_DECK,1,e=>e.straw.grid([1,0].map(y=>[0,1].map(x=>({p:[x,y,0],n:[0,0,-1],uv:comb(1,x,.5-.25*y)}))),[.5,.42,.38]));
// Ridges run along x with their middle on the ridge line.
define(PIECE.RIDGE_CAP,2,(e,rand)=>{
  let x = 0;
  for (const w of rand()<.5 ? [.46,.54] : [.56,.44]) {
    const a = x+.008, b = x+w+.02, y = .09+rand()*.03, d = .225, id = REGION.SHINGLE+Math.floor(rand()*12), v = 1.05+.2*rand();
    // Three faces of one hewn piece: two flanks and a flat back.
    const section = q => [[q,y-.17,-d],[q,y-.02,-d*.92],[q,y+.09,-.07],[q,y+.09,.07],[q,y-.02,d*.92],[q,y-.17,d]].map(([p,r,s])=>[p+(rand()-.5)*.012,r+(rand()-.5)*.02,s*(1+(rand()-.5)*.06)]);
    const A = section(a), B = section(b), cut = [0,.12,.4,.6,.88,1];
    for (let i=0;i<5;i++) { const n = [[0,0,-1],[0,.7,-.7],[0,1,0],[0,.7,.7],[0,0,1]][i];
      e.solid.face([A[i],B[i],B[i+1],A[i+1]],n,[at(id,.06+.88*cut[i],.3),at(id,.06+.88*cut[i],.965),at(id,.06+.88*cut[i+1],.965),at(id,.06+.88*cut[i+1],.3)],[v,v*.97,v*.93]); }
    for (const [q,n] of [[A,-1],[B,1]]) e.solid.face(q,[n,0,0],q.map(p=>at(REGION.EDGE,.2+p[2]*.4,.5-(p[1]-y)*2.4)),[1.05,1,.95]);
    x += w;
  }
});
// A thatched ridge is weighed down by three logs, lashed together. They run along x, a length at a time.
const LOGS = [[.035,-.145,.125],[.04,.145,.125],[.235,.01,.13]]; // height, distance from the ridge line and radius
/** One log round the x axis, one unit long and with a radius of one, before it is stretched. */
define(PIECE.LOG,4,(e,rand)=>{
  const sides = 7, region = REGION.LOG+Math.floor(rand()*2), from = .02+.1*rand();
  e.solid.hoop([0,1].map(x=>Array.from({length:sides+1},(_,k)=>{ const a = k/sides*Math.PI*2+Math.PI, n = [0,Math.cos(a),Math.sin(a)]; return {p:[x,n[1],n[2]],n,uv:at(region,from+x*.86,k/sides)}; })));
});
define(PIECE.LOG_END,1,e=>{ const ring = Array.from({length:7},(_,k)=>k/7*Math.PI*2+Math.PI); e.solid.face(ring.map(a=>[0,Math.cos(a),Math.sin(a)]),[1,0,0],ring.map(a=>at(REGION.LOGEND,.5+Math.sin(a)*.46,.5-Math.cos(a)*.46)),[1.1,1.05,1]); });
define(PIECE.LASHING,2,(e,rand)=>{ // a rope round the three logs, with its middle at x = 0
  const lean = (rand()-.5)*.09, thick = [[-.036,.014],[0,.054],[.036,.014]];
  // Two or three corners on each log, just before the rope leaves it for the next one.
  const bends = [-2.25,-1.6,-.95,-.87,-.27,.33,.92,1,1.62,2.25];
  const loop = bends.map((a,i)=>{
    const d = [Math.cos(a),Math.sin(a)], c = LOGS.reduce((p,q)=>q[0]*d[0]+q[1]*d[1]+q[2]>p[0]*d[0]+p[1]*d[1]+p[2] ? q : p);
    return thick.map(([x,out],k)=>({p:[x+lean*d[1],c[0]+d[0]*(c[2]+out),c[1]+d[1]*(c[2]+out)], n:unit([x*30,d[0],d[1]]), uv:at(REGION.ROPE,(a+2.25)/4.5,k/2)}));
  });
  e.solid.hoop(loop);
});
export { LOGS };

// ---- chimney: one solid block with its corners broken off. The stones are painted round it and get their relief from
// the normal map, so there are no gaps to look through.
/** A closed ring of eight points at height `y`, `x` by `z` from the middle, with corners cut by `cut(k)`. */
function stackRing(x,z,y,cut) {
  return [[-1,1],[1,1],[1,-1],[-1,-1]].map(([a,b],k)=>{ const c = cut(k), p = [a*(x-c),y,b*z], q = [a*x,y,b*(z-c)]; return {from:a===b ? p : q, to:a===b ? q : p}; });
}
/**
 * The four sides and four corners between two rings, round a block of `half` its size each way. `turn` shifts the
 * painting round. A point takes its place in the painting from where it lies along its side, on every ring.
 */
function stackSides(s,low,high,t0,t1,{turn=0,half=[STACK.across/2,STACK.deep/2],open=true,tint=[1,1,1]}={}) {
  const N = [[0,0,1],[1,0,0],[0,0,-1],[-1,0,0]], {corners,round} = STACK;
  /** How far a point lies from the end of side `k`, in metres of the painting. */
  const inset = (p,k)=>(1-Math.abs(p[k%2*2])/half[k%2])*(k%2 ? STACK.deep : STACK.across)/2;
  for (let k=0;k<4;k++) {
    const j = (k+1)%4, o = (k+3)%4, a = (corners[k]+turn)%round, b = a+(k%2 ? STACK.deep : STACK.across);
    const side = [low[k].to,low[j].from,high[j].from,high[k].to], edge = [low[k].from,low[k].to,high[k].to,high[k].from];
    if (open || k<3) s.face(side,N[k],side.map((p,i)=>atStack(i===0 || i===3 ? a+inset(p,k) : b-inset(p,k),i<2 ? t1 : t0)),tint);
    if (Math.hypot(low[k].to[0]-low[k].from[0],low[k].to[2]-low[k].from[2])>1e-6) s.face(edge,unit(add(N[k],N[o])),edge.map((p,i)=>atStack(i===1 || i===2 ? a+inset(p,k) : a-inset(p,o),i<2 ? t1 : t0)),tint);
  }
}
for (const [name,open] of [[PIECE.STACK,true],[PIECE.STACK_WALL,false]]) define(name,4,(e,rand,i)=>{ // half a metre; `stackWall` has no side towards -x, where the house is, and whole corners there
  const from = i%2/2, turn = i>1 ? STACK.round/2 : 0, x = STACK.across/2, z = STACK.deep/2;
  // The corners wear unevenly, but all sections meet in the same ring.
  const rings = [0,.25,.5].map((y,m)=>{ const cuts = [0,1,2,3].map(k=>{ const c = m===1 ? .014+.026*rand() : .022; return open || k===1 || k===2 ? c : 0; }); return stackRing(x,z,y,k=>cuts[k]); });
  for (let m=0;m<2;m++) stackSides(e.solid,rings[m],rings[m+1],from+.25*(1-m),from+.25*(2-m),{turn,open});
});
define(PIECE.STACK_CAP,1,e=>{ // a course of thicker stones round the flue, also in one piece
  const s = e.solid, x = .39, z = .48, h = .2, b = .022, t = .2, half = [x,z], pale = [1.1,1.08,1.04], dark = [.02,.017,.015], sooty = [.46,.4,.36], smoky = [.13,.105,.09], deep = .32; // the flue goes down into the stack, and its stones into the dark
  const ring = (y,by,c)=>stackRing(x-by,z-by,y,()=>c), low = ring(0,0,.03), high = ring(h-b,0,.03), top = ring(h,b,.022);
  // One course runs up the outside, over the top and down the flue. Every point takes its place along that course straight
  // from its place along the side, so a joint goes on in line from face to face. It is the second course of the painting,
  // whose joints lie between those of the course below.
  const row = 1/STACK.courses, up = row+.05, over = row+.2;
  stackSides(s,low,high,up,row*2-.01,{half,tint:pale}); stackSides(s,high,top,up-.015,up,{half,tint:scale(pale,1.12)});
  const outer = top.flatMap(p=>[p.from,p.to]), hole = [[-1,1],[1,1],[1,-1],[-1,-1]].map(([a,c])=>[a*(x-t),h,c*(z-t)]);
  for (let k=0;k<4;k++) {
    const j = (k+1)%4, along = k%2 ? 2 : 0, sign = k===0 || k===3 ? 1 : -1, wide = (k%2 ? STACK.deep : STACK.across)/(half[k%2]*2);
    const place = p=>STACK.corners[k]+(p[along]*sign+half[k%2])*wide, uv = p=>atStack(place(p),lerp(up,over,Math.min(1,Math.max(0,((k%2 ? x : z)-b-Math.abs(p[2-along]))/(t-b)))));
    for (const ring of [[outer[k*2+1],outer[j*2],hole[j],hole[k]],[outer[k*2],outer[k*2+1],hole[k]]]) s.face(ring,UP,ring.map(uv),pale);
    // Inside, the course starts at the same height as outside and the next one follows below it.
    for (const [y0,y1,c0,c1] of [[h,h-.16,sooty,smoky],[h-.16,h-deep,smoky,dark]]) {
      const wall = [[hole[k],y0],[hole[j],y0],[hole[j],y1],[hole[k],y1]];
      s.face(wall.map(([p,y])=>[p[0],y,p[2]]),[-(k===1)+(k===3),0,-(k===0)+(k===2)],wall.map(([p,y])=>atStack(place(p),up+h-y)),[c0,c0,c1,c1]);
    }
  }
  s.face(hole.map(([a,,c])=>[a,h-deep,c]),UP,Array(4).fill(at(REGION.WHITE,.5,.5)),dark);
  s.face([[-x,0,z],[x,0,z],[x,0,-z],[-x,0,-z]],[0,-1,0],Array(4).fill(at(REGION.WHITE,.5,.5)),[.3,.25,.22]);
});

// ---- ground
define(PIECE.FLAG,4,(e,rand,i)=>{ // a flat stone, one unit across before it is stretched
  const c = ()=>.05+.09*rand(), g = ()=>.5-.05*rand(), n = 8;
  // A square slab with its corners broken off by different amounts.
  const ring = [[1,1],[-1,1],[-1,-1],[1,-1]].flatMap(([x,z])=>{ const p = [[x*g(),z*(g()-c())],[x*(g()-c()),z*g()]]; return x*z>0 ? p : p.reverse(); });
  // `x` and `z` are stretched to size in a house, so chips are measured in shares of the slab.
  const id = REGION.STONE+i, uv = ([x,,z])=>at(id,.5+x*.78,.5+z*.78), chips = ring.map(()=>rand()<.35 ? .02 : .05+.06*rand());
  const top = ring.map(([x,z],k)=>[x*(1-chips[k]*1.5),0,z*(1-chips[k]*1.5)]), side = ring.map(([x,z],k)=>[x,-chips[k]*1.6,z]);
  e.solid.patch(top,UP,top.map(uv));
  ring.forEach((p,k)=>{ const j = (k+1)%n, q = ring[j], out = unit([p[0]+q[0],0,p[1]+q[1]]);
    e.solid.facets([top[k],top[j]],[side[k],side[j]],add(out,UP),uv,()=>scale([1.26,1.2,1.12],.84+.3*rand()));
    e.solid.face([side[k],side[j],[q[0],-1,q[1]],[p[0],-1,p[1]]],out,[uv(side[k]),uv(side[j]),uv(top[j]),uv(top[k])],[.82,.8,.8]); });
});
define(PIECE.FLOOR,4,(e,rand,i)=>{ const u = i%2/2, v = (i>>1)/2; e.solid.face([[0,0,0],[1,0,0],[1,0,1],[0,0,1]],UP,[at(REGION.FLOOR,u,v),at(REGION.FLOOR,u+.5,v),at(REGION.FLOOR,u+.5,v+.5),at(REGION.FLOOR,u,v+.5)]); });

// ---- the woodwork of a room. Boards are a metre long like the wall panels, so that they lean with them.
define(PIECE.SKIRTING,4,(e,rand,i)=>{ // covers the inner edge of the footing
  const s = e.solid, id = REGION.BALK+(i>>1), z = -H-.038, v = .9+.05*i, u = i%2/2;
  s.face([[0,-.01,z],[1,-.01,z],[1,.254,z],[0,.254,z]],[0,0,-1],[at(id,u,.75),at(id,u+.5,.75),at(id,u+.5,.05),at(id,u,.05)],[v,v,v]);
  s.face([[0,.254,z],[1,.254,z],[1,.254,-H],[0,.254,-H]],UP,[at(id,u,.05),at(id,u+.5,.05),at(id,u+.5,.3),at(id,u,.3)],[1.15,1.1,1.05]);
});
define(PIECE.PLATE,4,(e,rand,i)=>{ // the beam along the top of a wall, which carries the ends of the others
  const s = e.solid, id = REGION.TIMBER+(1+(i>>1)*2), y0 = EAVE-.15, y1 = EAVE-.01, z = -H-.075, u = i%2/2, uv = (a,b)=>[at(id,u,a),at(id,u+.5,a),at(id,u+.5,b),at(id,u,b)];
  s.face([[0,y0,z],[1,y0,z],[1,y1,z],[0,y1,z]],[0,0,-1],uv(.8,.1));
  s.face([[0,y1,z],[1,y1,z],[1,y1,-H],[0,y1,-H]],UP,uv(.05,.5),[1.1,1.06,1.02]);
  s.face([[0,y0,z],[1,y0,z],[1,y0,-H],[0,y0,-H]],[0,-1,0],uv(.95,.5),[.6,.58,.58]);
});
// Posts of a room at x = z = 0, the crossing of two walls. x and z point into the room: `nook` stands in a corner of it,
// and `newel` covers a corner that juts out, at the way into the wing. There x points into the wing and z into the room.
const upright = (s,[x0,z0],[x1,z1],n,y,id,tint) => { const w = Math.min(1,Math.hypot(x1-x0,z1-z0)/.38); s.face([[x0,0,z0],[x1,0,z1],[x1,y,z1],[x0,y,z0]],n,[at(id,0,.5-w*.46),at(id,0,.5+w*.46),at(id,y/2.1,.5+w*.46),at(id,y/2.1,.5-w*.46)],tint); };
define(PIECE.NOOK,2,(e,rand,i)=>{ const a = H, b = H+.1, id = REGION.BALK+i; upright(e.solid,[b,a],[b,b],[1,0,0],EAVE-.14,id); upright(e.solid,[a,b],[b,b],[0,0,1],EAVE-.14,id,[.92,.92,.92]); });
define(PIECE.NEWEL,2,(e,rand,i)=>{
  const a = -.03, b = H+.045, s = e.solid, id = REGION.BALK+i, y = EAVE-.004;
  upright(s,[b,a],[b,b],[1,0,0],y,id); upright(s,[a,b],[b,b],[0,0,1],y,id,[.95,.95,.95]);
  upright(s,[H,a],[b,a],[0,0,-1],y,id); upright(s,[a,H],[a,b],[-1,0,0],y,id);
  const top = [[-H,-H],[b,-H],[b,b],[-H,b]]; // closes the corner between the tops of the walls as well
  s.face(top.map(([x,z])=>[x,y,z]),UP,top.map(([x,z])=>at(id,.1+x*.4,.5+z*2)),[1.1,1.05,1]);
});
/** What is left of a ceiling beam at the wall, half a metre along z, when the house is open and the beams are out of the way. */
export const STUB = .42;
define(PIECE.STUB,3,(e,rand,i)=>{
  const s = e.solid, w = .085, y0 = EAVE-.19, y1 = EAVE-.02, id = REGION.TIMBER+(1+i*2), u = STUB/2, uv = (a,b)=>[at(id,0,a),at(id,u,a),at(id,u,b),at(id,0,b)];
  s.face([[-w,y0,STUB],[w,y0,STUB],[w,y1,STUB],[-w,y1,STUB]],[0,0,1],[at(REGION.LOGEND,.2,.8),at(REGION.LOGEND,.8,.8),at(REGION.LOGEND,.8,.2),at(REGION.LOGEND,.2,.2)],[1.05,.98,.92]);
  for (const x of [-1,1]) s.face([[x*w,y0,0],[x*w,y0,STUB],[x*w,y1,STUB],[x*w,y1,0]],[x,0,0],uv(.95,.05));
  s.face([[-w,y1,0],[-w,y1,STUB],[w,y1,STUB],[w,y1,0]],UP,uv(.05,.95),[1.1,1.06,1.02]);
  s.face([[-w,y0,0],[-w,y0,STUB],[w,y0,STUB],[w,y0,0]],[0,-1,0],uv(.05,.95),[.6,.58,.58]);
});

// ---- ivy: a hanging spray, one unit tall, of two leaning cards
define(PIECE.SPRAY,4,(e,rand,i)=>{
  const u = i%2/2, v = i>1 ? .5 : 0, uv = [[u+.01,v+.49],[u+.49,v+.49],[u+.49,v+.01],[u+.01,v+.01]];
  const n = [[-.35,.2,1],[.35,.2,1],[.35,.75,.8],[-.35,.75,.8]].map(unit);
  e.leaf.face([[-.5,-.5,.02],[.5,-.5,.02],[.5,.5,.1],[-.5,.5,.1]],[0,0,1],uv,[.78,.78,.8],n);
  e.leaf.face([[-.34,-.42,.2],[.38,-.3,.12],[.3,.42,.14],[-.42,.3,.22]],[0,0,1],[uv[1],uv[2],uv[3],uv[0]],[1.12,1.1,1.05],n);
});
