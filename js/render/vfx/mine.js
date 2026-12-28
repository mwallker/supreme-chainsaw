// An old mine: timber frames, rails, a cart with ore, lanterns, and what the miners left. It is built of the timber, iron and yard goods of the houses,
// with their painted sheets, see buildings/kit.js.
import * as THREE from 'three';
import { FURNISHING, LAYER, REGION } from '../enums.js';
import { mulberry32 } from '../../rng.js';
import { Assembly, Element, UP, tone } from '../buildings/kit.js';
import { element } from '../buildings/elements.js';
import '../buildings/props.js';
import { sharedBuilding } from '../buildings/shared.js';

const {smoothstep, lerp} = THREE.MathUtils;
const IRON = tone(0x5a5553), RAIL = tone(0x8b8078), OLD = [.38,.385,.42], ORE = [[.60,.58,.62],[.46,.45,.50],[1.10,.76,.38]];

// Each thing in full and, for a mine far away, with few triangles.
const wheels = [12,6].map(sides=>{ const wheel = new Element(); wheel.solid.lathe([0,-.03,0],sides>6 ? [[.0,0],[.115,0],[.115,.022],[.092,.030],[.092,.055],[0,.066]] : [[.115,0],[.115,.022],[0,.066]],{sides,tint:IRON}); return wheel; });

/** Lumps of broken rock, about 40 cm across. */
const lumps = Array.from({length:4},(_,n)=>{
  const rand = mulberry32(90+n), lump = new Element(), half = () => .14+.07*rand();
  lump.solid.hewn([-half(),half()],[-half(),half()],[-half(),half()],{rand,faces:Array(6).fill(true),chip:.11,cuts:[1,1],rim:[1.15,1.12,1.08]});
  const plain = new Element();
  plain.solid.box(-half(),half(),-half(),half(),-half(),half(),REGION.STONE+n);
  return [lump,plain];
});

/** A straight piece of the kit between points, each [along, up, across] in the frame `at` of a place on the line. */
const piece = (e,at,a,b,w,h,options) => hew(e,at(...a),at(...b),options.up ? at.way(...options.up) : UP,w,h,options);
/** Each bar draws its own random numbers, so that a `coarse` one has the painting and the place of the full one, and only loses its worn edges. */
const hew = (e,a,b,up,w,h,{rand,coarse,...options}) => e.solid.bar(a,b,up,w,h,{...options,rand:mulberry32(rand()*2**32),...coarse && {worn:0,cuts:1,segments:1}});

/** One timber frame over the rails, `high` metres to its cap, which reaches `wide` metres to each side. */
export function timberFrame(e, at, rand, {high = 1.82, wide = .98, boards = 1, coarse = false} = {}) {
  const look = {rand,coarse,worn:.045,cuts:2,segments:2,tint:OLD}, across = [1,0,0];
  for (const s of [-1,1]) {
    const lean = .05+.05*rand();
    piece(e,at,[0,-.12,s*(wide+lean)],[.04*(rand()-.5),high,s*(wide-.05)],.20,.20,{...look,up:across});
    piece(e,at,[0,high-.50,s*(wide-.06)],[0,high-.03,s*(wide-.50)],.12,.12,{...look,segments:1,up:across}); // a brace
    piece(e,at,[-.17,.05,s*(wide+.13)],[.17,.05,s*(wide+.13)],.12,.10,{...look,segments:1,cuts:1}); // a wedge at its foot
  }
  piece(e,at,[0,high+.10,-wide-.27],[0,high+.10+.05*(rand()-.5),wide+.27],.23,.22,{...look,worn:.055});
  for (let n=0;n<boards;n++) { const x = .22+.21*n, z = .35*(rand()-.5); piece(e,at,[x,high+.24,z-wide-.1],[x+.05*(rand()-.5),high+.24,z+wide*.9],.18,.045,{...look,worn:.015,segments:1}); }
}

/** A cart on four wheels, full of ore. */
export function oreCart(all, e, at, rand, coarse = false) {
  const look = {rand,coarse,worn:.015,cuts:2,segments:1,tint:OLD}, iron = {rand,region:REGION.WHITE,tint:IRON,ends:null};
  for (const s of [-1,1]) {
    piece(e,at,[-.52,.27,s*.17],[.52,.27,s*.17],.09,.09,{...look,worn:.02});
    for (let n=0;n<3;n++) {
      piece(e,at,[-.47-.02*n,.37+.135*n,s*(.30+.025*n)],[.47+.02*n,.37+.135*n,s*(.30+.025*n)],.04,.128,look);
      piece(e,at,[s*(.45+.02*n),.37+.135*n,-.30-.025*n],[s*(.45+.02*n),.37+.135*n,.30+.025*n],.04,.128,look);
    }
    for (const x of [-.33,.33]) piece(e,at,[x,.28,s*.325],[x,.72,s*.385],.055,.016,{...iron,up:[1,0,0]});
    piece(e,at,[-.55,.72,s*.375],[.55,.72,s*.375],.055,.03,iron); piece(e,at,[s*.52,.72,-.38],[s*.52,.72,.38],.055,.03,iron);
  }
  piece(e,at,[-.45,.32,0],[.45,.32,0],.56,.03,look);
  for (const x of [-.30,.30]) { piece(e,at,[x,.20,-.30],[x,.20,.30],.04,.04,iron); for (const s of [-1,1]) all.place('mine',wheels[+coarse],at(x,.20,s*.29),at.way(1,0,0),at.way(0,0,s),at.way(0,-1,0).map(v=>v*s)); }
  for (let n=0;n<13;n++) ore(all,at(.72*(rand()-.5),.60+.12*rand(),.42*(rand()-.5)),.26+.22*rand(),rand,coarse);
}
function ore(all, o, size, rand, coarse) {
  // Any way up: two turns, one after the other.
  const a = rand()*6.28, b = (rand()-.5)*1.4, X = [Math.cos(a),0,Math.sin(a)], Z = [-Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b)], Y = [Z[1]*X[2]-Z[2]*X[1],Z[2]*X[0]-Z[0]*X[2],Z[0]*X[1]-Z[1]*X[0]];
  all.place('mine',lumps[rand()*lumps.length|0][+coarse],o,X.map(v=>v*size),Y.map(v=>v*size*(.8+.4*rand())),Z.map(v=>v*size),ORE[rand()<.22 ? 2 : rand()*2|0]);
}
const goods = (all,id,at,x,z,turn,size = 1,y = 0) => all.place('mine',element(id),at(x,y,z),at.way(Math.cos(turn)*size,0,Math.sin(turn)*size),[0,size,0],at.way(-Math.sin(turn)*size,0,Math.cos(turn)*size),OLD);

/** A frame at x, y, z that looks along `turn`: a function from [along, up, across] to a point, with `way` for a direction. */
export function place(x,y,z,turn = 0) {
  const c = Math.cos(turn), s = Math.sin(turn), way = (a,u,b) => [c*a-s*b,u,s*a+c*b];
  return Object.assign((a,u,b)=>{ const q = way(a,u,b); return [x+q[0],y+q[1],z+q[2]]; },{way});
}

/** Meshes of an assembly in the painted materials, which come when they are ready. `dress` may change its own copy of one, given the material and the name of its layer.
 * `far` is an assembly to draw instead when it is small on the screen: `levels` has the meshes of both, once they are ready. */
export function raise(r, all, group, dress = m=>m, far = null) {
  const {ready,materials} = sharedBuilding(r), own = [], levels = [], each = far ? [all,far] : [all];
  let gone = false;
  const done = ready.then(async()=>{
    if (gone) return false;
    const copy = id => { const from = materials[id], m = from.clone(); m.onBeforeCompile = from.onBeforeCompile; m.customProgramCacheKey = from.customProgramCacheKey; own.push(m); return dress(m,id); };
    const look = {solid:copy(LAYER.SOLID),glow:copy(LAYER.GLOW)}, built = new THREE.Group();
    for (const one of each) built.add(one.finish(look));
    await r.warm?.(built);
    if (gone) { for (const one of each) one.dispose(); return false; }
    for (const one of [...built.children]) { levels.push([...one.children]); group.add(...one.children); }
    for (const m of levels[1] || []) m.visible = false;
    r.gl.shadowMap.needsUpdate = true;
    return true;
  });
  return {ready:done, levels, dispose() { gone = true; group.removeFromParent(); for (const one of each) if (one.meshes) one.dispose(); for (const m of own) m.dispose(); }};
}

/** The mine along the line `mine` of a cave plan. It is `coarse` for a view from afar. Returns {all, lamps}: an assembly for `raise`, and where its lanterns hang. */
export function mineWorks(r, {mine}, {roomAt,seed,coarse = false}) {
  const rand = mulberry32(seed+831), lamps = [], e = new Element(), way = [];
  const all = new Assembly({shade:([x,y,z])=>{ const v = .58+.42*smoothstep(y-r.gy(x,z),-.05,.40); return [v,v,v]; }});
  for (let i=1;i<mine.length;i++) { const a = mine[i-1], b = mine[i], long = Math.hypot(b.x-a.x,b.z-a.z); for (let d=0;d<long;d+=.1) way.push({x:lerp(a.x,b.x,d/long),z:lerp(a.z,b.z,d/long)}); }
  // The corners of the line are rounded, as rails are.
  for (let round=0;round<60;round++) for (let i=1;i<way.length-1;i++) { way[i].x = (way[i-1].x+2*way[i].x+way[i+1].x)/4; way[i].z = (way[i-1].z+2*way[i].z+way[i+1].z)/4; }
  const line = way.filter(p=>roomAt(p.x,p.z)>.55), last = line.length-1;
  const frame = i => { const p = line[i], q = line[Math.min(last,i+1)], o = line[Math.max(0,i-1)]; return place(p.x,r.gy(p.x,p.z),p.z,Math.atan2(q.z-o.z,q.x-o.x)); };
  for (let i=3;i<last-2;i+=5) { const z = .06*(rand()-.5), turn = .07*(rand()-.5), half = .45+.06*rand(); piece(e,frame(i),[-turn,.02,z-half],[turn,.02,z+half],.16,.09,{rand,coarse,worn:.025,cuts:2,tint:[.38,.385,.42]}); }
  for (const side of [-.27,.27]) for (let i=0;i<last;i+=6) {
    const a = frame(i), b = frame(Math.min(last,i+6));
    hew(e,a(0,.085,side),b(.015,.085,side),UP,.075,.028,{rand,region:REGION.WHITE,tint:IRON,ends:null}); hew(e,a(0,.118,side),b(.015,.118,side),UP,.042,.05,{rand,region:REGION.WHITE,tint:RAIL,ends:null});
  }
  let count = 0;
  for (let i=14;i<last-5;i+=19) {
    const at = frame(i), high = 1.80+.12*rand();
    timberFrame(e,at,rand,{high,boards:count%2 ? 0 : 1,coarse});
    if (count++%2===0) {
      const s = rand()<.5 ? 1 : -1, o = at(-.40,high-.52,s*.94);
      all.place('mine',element(FURNISHING.LANTERN),o,at.way(0,0,1.25),[0,1.25,0],at.way(-1.25,0,0));
      lamps.push({x:o[0],z:o[2]});
    }
  }
  // The cart stands where the tunnel is widest, and the goods along the walls there.
  let stop = 20;
  for (let i=20;i<line.length-20;i++) if (roomAt(line[i].x,line[i].z)>roomAt(line[stop].x,line[stop].z)) stop = i;
  const at = frame(Math.min(stop,last));
  oreCart(all,e,at,rand,coarse);
  const free = (x,z) => { const [a,,b] = at(x,0,z); return roomAt(a,b)>.42; };
  for (const [id,x,z,turn,size,y] of [['barrel0',-.55,-1.32,.4,1],['barrel1',.05,-1.50,2,.94],[FURNISHING.CRATE,.80,-1.38,.25,1.05],[FURNISHING.CRATE,.86,-1.40,.6,.8,.47],[FURNISHING.SACK,-.6,1.30,1,1.05],[FURNISHING.SACK,-.22,1.42,2.6,.95]]) if (free(x,z)) goods(all,id,at,x,z,turn,size,y);
  for (let n=0;n<9;n++) { const x = .35+.8*rand(), z = 1.15+.55*rand(); if (free(x,z)) ore(all,at(x,.03,z),.35+.55*rand(),rand,coarse); }
  all.place('mine',e,[0,0,0]);
  return {all,lamps};
}
