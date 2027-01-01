import { FURNISHING, HOUSE_PART, REGION } from '../enums.js';
import { at as uvAt, TIMBERS } from './atlas.js';
import { define, element } from './elements.js';
import { bedEnd, lidShade } from './goods.js';
import { EAVE } from '../../blueprints/house.js';
import { UP, add, cross, dot, scale, sub, tone, unit } from './kit.js';

// Yard goods and furniture, made as elements in the same way as the walls and roofs.
const iron = tone(0x5a5553), Z = [0,0,1], X = [1,0,0];

define(FURNISHING.BARREL,2,(e,rand)=>{
  e.unstained = true; // its hoops are painted on the staves, and a stain would colour them too
  const h = .62, r = .25;
  // It bends at the hoops, which hide the crease.
  e.solid.lathe([0,0,0],[[r*.82,0],[r,h*.24],[r,h*.76],[r*.84,h]],{sides:10,region:REGION.BARREL,turn:rand()});
  e.solid.face(Array.from({length:10},(_,k)=>{ const a = k/10*Math.PI*2; return [Math.cos(a)*r*.8,h-.03,Math.sin(a)*r*.8]; }),UP,
    Array.from({length:10},(_,k)=>uvAt(REGION.LID,.5+Math.cos(k/5*Math.PI)*.48,.5+Math.sin(k/5*Math.PI)*.48)),lidShade);
  e.solid.lathe([0,0,0],[[r*.84,h],[r*.76,h],[r*.76,h-.04]],{sides:10,region:REGION.EDGE,v:[.1,.3,.5]});
});
define(FURNISHING.CRATE,1,(e,rand)=>e.solid.box(-.25,.25,0,.45,-.25,.25,[REGION.CRATE,REGION.CRATE,REGION.CRATE,REGION.CRATE,REGION.CRATE,null]));
define(FURNISHING.SACK,1,e=>{
  const tint = tone(0xb59c74);
  e.solid.lathe([0,-.01,0],[[.17,0],[.21,.12],[.15,.29],[.05,.36],[.085,.43],[0,.42]],{sides:8,region:REGION.CLOTH,tint});
});
/** A rounded mass with a dozen planes struck off it. */
define(FURNISHING.BOULDER,3,(e,rand)=>{
  const cuts = Array.from({length:12},(_,i)=>{ const a = i*2.4+rand(), up = i<2 ? .8+.2*rand() : .1+.5*rand(), f = Math.sqrt(1-up*up); return {n:[Math.cos(a)*f,up,Math.sin(a)*f],d:.72+.2*rand()}; });
  const rows = 5, cols = 10, point = (i,k)=>{
    const v = i/rows*Math.PI*.6, a = (k+(i%2)*.5)/cols*Math.PI*2, d = [Math.sin(v)*Math.cos(a),Math.cos(v),Math.sin(v)*Math.sin(a)];
    let r = 1, n = d;
    for (const c of cuts) { const q = dot(d,c.n); if (q>.1 && c.d/q<r) { r = c.d/q; n = c.n; } }
    r *= .33;
    return {p:[d[0]*r*1.25,d[1]*r*1.1-.05,d[2]*r],n:unit(add(d,n,4)),uv:uvAt(REGION.ROCK,.5+Math.cos(a)*v*.25,.5+Math.sin(a)*v*.25)};
  };
  for (let i=0;i<rows;i++) for (let k=0;k<cols;k++) {
    const q = i ? [point(i,k),point(i,k+1),point(i+1,k+1),point(i+1,k)] : [point(0,0),point(1,k+1),point(1,k)];
    e.solid.face(q.map(o=>o.p),q.at(-1).n,q.map(o=>o.uv),q.map(o=>scale([1,1,1],.84+.22*Math.max(0,o.n[1]))),q.map(o=>o.n));
  }
});
define(FURNISHING.WOODPILE,1,(e,rand)=>{ // stands with its back, towards -z, at a wall
  for (let row=0;row<4;row++) for (let i=0;i<7-row;i++) {
    const x = (i-(6-row)/2)*.15, y = .07+row*.125, z = .2+.03*(rand()-.5), n = 6, r = .074;
    const ring = Array.from({length:n},(_,k)=>{ const a = (k+.5)/n*Math.PI*2; return [Math.cos(a)*r,Math.sin(a)*r]; }), id = REGION.TIMBER+Math.floor(rand()*TIMBERS);
    e.solid.face(ring.map(([a,b])=>[x+a,y+b,z]),Z,ring.map(([a,b])=>uvAt(REGION.LOGEND,.5+a/r*.44,.5-b/r*.44)));
    ring.forEach((p,k)=>{ const q = ring[(k+1)%n]; if (p[1]+q[1]<-.01) return;
      e.solid.face([[x+p[0],y+p[1],-z],[x+q[0],y+q[1],-z],[x+q[0],y+q[1],z],[x+p[0],y+p[1],z]],[p[0]+q[0],p[1]+q[1],0],[uvAt(id,.1,k/n),uvAt(id,.1,(k+1)/n),uvAt(id,.32,(k+1)/n),uvAt(id,.32,k/n)],[.8,.75,.72]); });
  }
});
/** The lantern hangs on a bracket. Its light is at the origin of the element. */
define(FURNISHING.LANTERN,1,(e,rand)=>{
  const s = e.solid;
  s.bar([0,.33,-.3],[0,.33,.05],UP,.05,.06,{rand,sides:[0,1,2,3]}); s.bar([0,.12,-.28],[0,.31,-.1],UP,.04,.04,{rand,ends:null});
  s.lathe([0,.19,0],[[.012,0],[.012,.13]],{sides:3,tint:iron});
  s.lathe([0,.06,0],[[.088,0],[.05,.055],[0,.13]],{sides:4,tint:iron,turn:Math.PI/4}); s.lathe([0,-.085,0],[[.062,0],[.072,.022]],{sides:4,tint:iron,turn:Math.PI/4});
  e.glow.lathe([0,-.062,0],[[.05,0],[.062,.122]],{sides:4,region:REGION.PANE,tint:[1.25,1,.8],turn:Math.PI/4});
  for (let k=0;k<4;k++) { const a = (k+.5)*Math.PI/2, x = Math.cos(a)*.06, z = Math.sin(a)*.06; s.bar([x*.9,-.065,z*.9],[x*1.1,.062,z*1.1],Z,.014,.014,{rand,region:REGION.WHITE,tint:iron,ends:null}); }
});

// ---- furniture, standing with its back to -z
define(FURNISHING.HEARTH,1,(e,rand)=>{ // 1.16 wide, .46 deep, up to the eaves
  const s = e.solid, w = .58, d = .23;
  for (const q of [-1,1]) s.box(Math.min(q*w,q*(w-.26)),Math.max(q*w,q*(w-.26)),0,.8,-d,d,[REGION.BLOCKS+0,REGION.BLOCKS+1,REGION.BLOCKS+2,REGION.BLOCKS+3,null,null]);
  s.box(-w-.02,w+.02,-.02,.075,-d,d+.12,[REGION.BLOCKS+0,null,REGION.STONE+1,REGION.STONE+2,REGION.FLOOR,null],[.95,.95,.95]);
  s.bar([-w-.09,.87,.02],[w+.08,.86,.02],Z,.16,.54,{rand,segments:2});
  const b = [[-w+.04,d-.02],[w-.04,d-.02],[w-.04,-d],[-w+.04,-d]], t = b.map(([x,z])=>[x*.72,-d+(z+d)*.8]);
  for (const [i,n,a] of [[0,Z,REGION.BLOCKS+2],[1,X,REGION.BLOCKS+1],[3,[-1,0,0],REGION.BLOCKS+3]]) { const j = (i+1)%4, m = (.94+EAVE)/2, mid = b.map((p,k)=>[(p[0]+t[k][0])/2,(p[1]+t[k][1])/2]);
    for (const [y0,y1,p,q] of [[.94,m,b,mid],[m,EAVE,mid,t]]) s.face([[p[i][0],y0,p[i][1]],[p[j][0],y0,p[j][1]],[q[j][0],y1,q[j][1]],[q[i][0],y1,q[i][1]]],n,[uvAt(a,.01,.99),uvAt(a,.99,.99),uvAt(a,.99,.01),uvAt(a,.01,.01)]); }
  s.face([[-w+.2,.07,-d+.02],[w-.2,.07,-d+.02],[w-.2,.8,-d+.02],[-w+.2,.8,-d+.02]],Z,Array(4).fill(uvAt(REGION.WHITE,.5,.5)),[.035,.024,.02]);
  for (const [a,b,y] of [[-.22,.18,.13],[.2,-.18,.14],[-.18,-.08,.21]]) s.bar([a,y,-.06],[b,y+.02,.1],UP,.08,.08,{rand,tint:[.3,.22,.18]});
  for (let i=0;i<9;i++) { const c = [(rand()-.5)*.5,.08,(rand()-.5)*.22], r = .03+.02*rand(); e.glow.lathe(c,[[r,0],[0,r*1.5]],{sides:4,region:REGION.PANE,tint:[1.5,.8+.4*rand(),.5]}); }
});
define(FURNISHING.BED,1,(e,rand)=>{ // 1.62 by .82, its head at +x
  const s = e.solid, w = .81, d = .41;
  for (const a of [-1,1]) { const h = a>0 ? .74 : .5;
    for (const c of [-1,1]) s.bar([a*(w-.04),0,c*(d-.04)],[a*(w-.04),h,c*(d-.04)],Z,.08,.08,{rand});
    s.box(a*(w-.04)-.02,a*(w-.04)+.02,.2,h-.06,-d+.06,d-.06,[null,null,bedEnd,bedEnd,REGION.EDGE,null]); }
  for (const c of [-1,1]) s.bar([-w+.06,.23,c*(d-.03)],[w-.06,.23,c*(d-.03)],UP,.05,.14,{rand,ends:null});
  const soft = (x0,x1,y0,y1,z,tint)=>{ // a slab with one rounded shoulder all round
    const o = .045, A = [[x0,z],[x1,z],[x1,-z],[x0,-z]], B = [[x0+o,z-o],[x1-o,z-o],[x1-o,-z+o],[x0+o,-z+o]], uv = (x,q)=>uvAt(REGION.CLOTH,(x+w)/w/2,(q+d)/d/2);
    s.face(B.map(([x,q])=>[x,y1,q]),UP,B.map(p=>uv(...p)),tint);
    A.forEach((p,i)=>{ const j = (i+1)%4, q = A[j], n = [[0,.7,1],[1,.7,0],[0,.7,-1],[-1,.7,0]][i];
      s.face([[p[0],y1-.05,p[1]],[q[0],y1-.05,q[1]],[B[j][0],y1,B[j][1]],[B[i][0],y1,B[i][1]]],n,[uv(...p),uv(...q),uv(...B[j]),uv(...B[i])],tint);
      s.face([[p[0],y0,p[1]],[q[0],y0,q[1]],[q[0],y1-.05,q[1]],[p[0],y1-.05,p[1]]],[n[0],0,n[2]],[uv(...p),uv(...q),uv(...q),uv(...p)],scale(tint,.9)); }); };
  soft(-w+.08,w-.08,.24,.38,d-.05,tone(0xcbb795)); soft(-w+.06,.14,.27,.42,d-.01,tone(0x9a5246)); soft(.4,w-.1,.36,.47,d*.74,tone(0xe6dcc4));
});
define(FURNISHING.TABLE,1,(e,rand)=>{
  const s = e.solid, w = .46, d = .3;
  s.box(-w,w,.5,.55,-d,d,[REGION.EDGE,REGION.EDGE,REGION.EDGE,REGION.EDGE,REGION.LID,REGION.PLANKS],[1.15,1.08,1]);
  for (const a of [-1,1]) for (const c of [-1,1]) s.bar([a*(w-.08),0,c*(d-.07)],[a*(w-.09),.5,c*(d-.08)],Z,.075,.075,{rand,ends:null});
  s.lathe([-.18,.55,.05],[[.06,0],[.02,.02],[.02,.11],[0,.11]],{sides:6,region:REGION.CLOTH,tint:tone(0xe0d0a8)});
  e.glow.lathe([-.18,.66,.05],[[.012,0],[.014,.02],[0,.06]],{sides:4,region:REGION.PANE,tint:[2,1.4,.9]});
  s.lathe([.18,.55,-.08],[[.035,0],[.085,.045],[.03,.02]],{sides:7,region:REGION.CLOTH,tint:tone(0x8a6547)}); s.lathe([.3,.55,.13],[[.036,0],[.038,.09],[0,.06]],{sides:6,region:REGION.CLOTH,tint:tone(0x85807a)});
});
define(FURNISHING.STOOL,1,(e,rand)=>{
  e.solid.lathe([0,.28,0],[[.13,0],[.145,.025],[0,.05]],{sides:8,region:REGION.LID,tint:[1.1,1.05,1]});
  for (let k=0;k<3;k++) { const a = k*2.1; e.solid.bar([Math.cos(a)*.13,0,Math.sin(a)*.13],[Math.cos(a)*.07,.29,Math.sin(a)*.07],Z,.045,.045,{rand,ends:null}); }
});
define(FURNISHING.SHELF,1,(e,rand)=>{
  const s = e.solid, w = .3, d = .13;
  for (const a of [-1,1]) s.box(a*(w-.025)-.025,a*(w-.025)+.025,0,1.27,-d,d,[REGION.EDGE,null,REGION.LID,REGION.LID,REGION.EDGE,null]);
  for (const y of [.1,.48,.86,1.22]) s.box(-w,w,y-.018,y+.018,-d+.01,d-.01,[REGION.EDGE,null,null,null,REGION.LID,REGION.LID]);
  const pots = [0x9c5a43,0x6b8a84,0x9a8560,0x7a6078];
  for (const y of [.12,.5,.88]) for (let i=0;i<2;i++) { const r = .05+.025*rand(), h = .11+.09*rand(); s.lathe([(i-.5)*.24+(rand()-.5)*.06,y,.02],[[r*.7,0],[r,h*.45],[r*.45,h*.85],[r*.55,h]],{sides:6,region:REGION.CLOTH,tint:tone(pots[Math.floor(rand()*4)])}); }
});
define(FURNISHING.CHEST,1,(e,rand)=>{ // .4 by .62, opening towards +z like the rest
  const s = e.solid, w = .2, d = .31;
  s.box(-w,w,0,.3,-d,d,[REGION.CRATE,REGION.CRATE,REGION.CRATE,REGION.CRATE,null,null]);
  for (const y of [.3]) { s.box(-w-.02,w+.02,y,y+.07,-d-.02,d+.02,[REGION.EDGE,REGION.EDGE,REGION.TIMBER+3,REGION.TIMBER+3,null,null]);
    s.face([[-w-.02,y+.07,-d-.02],[-w-.02,y+.07,d+.02],[-w*.5,y+.12,d+.01],[-w*.5,y+.12,-d-.01]],[-.4,1,0],[uvAt(REGION.TIMBER+3,0,1),uvAt(REGION.TIMBER+3,.5,1),uvAt(REGION.TIMBER+3,.5,0),uvAt(REGION.TIMBER+3,0,0)]);
    s.face([[w+.02,y+.07,-d-.02],[w+.02,y+.07,d+.02],[w*.5,y+.12,d+.01],[w*.5,y+.12,-d-.01]],[.4,1,0],[uvAt(REGION.TIMBER+4,0,1),uvAt(REGION.TIMBER+4,.5,1),uvAt(REGION.TIMBER+4,.5,0),uvAt(REGION.TIMBER+4,0,0)]);
    s.face([[-w*.5,y+.12,-d-.01],[w*.5,y+.12,-d-.01],[w*.5,y+.12,d+.01],[-w*.5,y+.12,d+.01]],UP,[uvAt(REGION.TIMBER+5,0,1),uvAt(REGION.TIMBER+5,0,0),uvAt(REGION.TIMBER+5,.5,0),uvAt(REGION.TIMBER+5,.5,1)]); }
});
define(FURNISHING.MAT,1,e=>e.solid.face([[-.43,.012,-.22],[.43,.012,-.22],[.43,.012,.22],[-.43,.012,.22]],UP,[uvAt(REGION.CLOTH,0,0),uvAt(REGION.CLOTH,1,0),uvAt(REGION.CLOTH,1,.5),uvAt(REGION.CLOTH,0,.5)],tone(0x9a8268)));
define(FURNISHING.BENCH,1,(e,rand)=>{ // .62 by .2, with a pair of boots below it
  const s = e.solid, w = .31, d = .1, hide = tone(0x8f6a50);
  s.box(-w,w,.29,.33,-d,d,[REGION.EDGE,REGION.EDGE,REGION.EDGE,REGION.EDGE,null,REGION.TIMBER+2],[1.1,1.04,.98]);
  for (const a of [-1,1]) s.box(a*(w-.06)-.018,a*(w-.06)+.018,0,.29,-d+.015,d-.015,[REGION.EDGE,null,REGION.LID,REGION.LID,null,null],[.85,.82,.8]);
  for (const [x,turn] of [[-.09,.02],[.06,-.015]]) {
    s.box(x-.04,x+.04,0,.2,-.075,.01,[REGION.CLOTH,REGION.CLOTH,REGION.CLOTH,REGION.CLOTH,null,null],hide);
    s.face([[x-.045,.2,-.08],[x+.045,.2,-.08],[x+.045,.2,.015],[x-.045,.2,.015]],UP,Array(4).fill(uvAt(REGION.WHITE,.5,.5)),[.07,.05,.045]);
    s.box(x-.042+turn,x+.042+turn,0,.065,.01,.11,[REGION.CLOTH,null,REGION.CLOTH,REGION.CLOTH,null,REGION.CLOTH],scale(hide,1.1));
  }
});
/** A cloak as it hangs from a peg: folds that spread towards the hem. */
function cloak(s,x,top,long,wide,tint,rand) {
  const cols = 6, rows = [[0,.26,.05],[.1,.74,.09],[.55,.86,.1],[1,1,.115]], phase = rand()*2;
  const point = (r,k)=>{ const [t,q,deep] = rows[r], u = k/cols*2-1; return [x+u*wide/2*q,top-t*long-(r===3 ? .012*Math.sin(k*1.7+phase) : 0)-(r===1 ? .06*u*u : 0),.012+deep*Math.sqrt(Math.max(0,1-u*u))*(.86+.14*Math.sin(k*2.6+phase+r*.5))]; };
  for (let r=0;r<3;r++) for (let k=0;k<cols;k++) {
    const q = [point(r,k),point(r+1,k),point(r+1,k+1),point(r,k+1)], n = unit(cross(sub(q[1],q[0]),sub(q[3],q[0])));
    s.face(q,n,q.map(([a,b])=>uvAt(REGION.CLOTH,.5+(a-x)/wide*.9,Math.min(1,(top-b)/long*.95))),scale(tint,.97+.11*Math.sin(k*2.6+phase+.8)));
  }
}
define(FURNISHING.CLOAKS,1,(e,rand)=>{ // a rail with pegs, its back on the wall
  const s = e.solid, y = 1.3;
  s.box(-.33,.33,y-.045,y+.045,0,.03,[REGION.TIMBER+3,null,REGION.EDGE,REGION.EDGE,REGION.EDGE,REGION.EDGE],[1.05,1,.95]);
  for (const x of [-.19,.13]) s.bar([x,y,.02],[x,y+.03,.1],UP,.026,.026,{rand,sides:[0,1,2,3]});
  cloak(s,-.19,y+.02,.74,.34,tone(0x6d7350),rand); cloak(s,.13,y+.01,.56,.27,tone(0x8a4a40),rand);
});
define(FURNISHING.RUG,1,e=>e.solid.face([[-.675,.012,-.45],[.675,.012,-.45],[.675,.012,.45],[-.675,.012,.45]],UP,[uvAt(REGION.RUG,0,0),uvAt(REGION.RUG,1,0),uvAt(REGION.RUG,1,1),uvAt(REGION.RUG,0,1)]));

const facing = rot => [[Math.cos(rot),0,-Math.sin(rot)],[Math.sin(rot),0,Math.cos(rot)]];
/** Things that stand around the outside. */
export function yardGoods(plan,house,{rand,ground,shrub,far}) {
  for (const {kind,x,z,rot,scale:k} of plan.props) {
    const p = [x,ground(x,z),z], [U,V] = facing(kind===FURNISHING.WOODPILE ? Math.PI/2*Math.sign(x) : rot);
    far.prop(kind,p,k,U,V);
    if (kind===FURNISHING.SHRUB) { shrub(p,k); continue; }
    const id = kind===FURNISHING.BARREL ? FURNISHING.BARREL+Math.floor(rand()*2) : kind===FURNISHING.BOULDER ? FURNISHING.BOULDER+Math.floor(rand()*3) : kind, v = .9+.2*rand();
    house.place(HOUSE_PART.BASE,element(id),p,scale(U,k),scale(UP,k),scale(V,k),[v,v,v]);
  }
}
/** Furniture on the floor, and what hangs on the walls. `against(side,u,d)` gives the part and the axes of a place on a wall. */
export function furnishings(plan,room,against) {
  for (const {kind,side,at} of plan.fittings) { const [part,...axes] = against(side,at,0); room.place(part,element(kind),...axes); }
  for (const {kind,mat,x,z,rot} of plan.furniture) {
    const [U,V] = facing(rot);
    room.place(HOUSE_PART.BASE,element(mat ? FURNISHING.MAT : kind),[x,0,z],U,UP,V);
  }
}
