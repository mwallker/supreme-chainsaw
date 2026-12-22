import { mulberry32 } from '../../rng.js';
import { DOOR, DOOR_TOP, EAVE, WALL, WINDOW } from './plan.js';
import { at } from './atlas.js';
import { Element, UP, add, lerp, scale, tone, unit } from './kit.js';

// The building elements. Each is modelled once with few triangles and stamped wherever a plan needs it.
//
// Wall elements: x runs along the wall, y up from the floor, z outwards from the middle of the wall.
// Roof elements: x runs along the eaves, y up the slope and z away from it. One course is one unit of y.
// The others stand on the ground around their own middle.

const H = WALL/2, iron = tone(0x5a5553);
const recipes = {};
const define = (id,count,make) => { for (let i=0;i<count;i++) recipes[count>1 ? id+i : id] = [make,i]; };
const made = new Map();
/** Build an element on first use. Variants end in a number, such as `shingles0`. */
export function element(id) {
  if (!made.has(id)) {
    const [make,i] = recipes[id], e = new Element();
    make(e,mulberry32([...id].reduce((n,c)=>n*33+c.charCodeAt(0)|0,5)>>>0),i);
    made.set(id,e);
  }
  return made.get(id);
}
export const elementNames = () => Object.keys(recipes);
/** Add an element made elsewhere, such as the yard goods in props.js. */
export { define };

// ---- walls. The painting covers two metres, so odd and even panels show its two halves and join.
const wallUV = (half,x,y) => at('wall',(half+x)/2,1-y/EAVE), inUV = (half,x,y) => at('plaster',(half+x)/2,1-y/EAVE);
function sheet(e,half,x0,x1,y0,y1) {
  const s = e.solid, ring = [[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
  s.face(ring.map(([x,y])=>[x,y,H]),[0,0,1],ring.map(([x,y])=>wallUV(half,x,y)));
  s.face(ring.map(([x,y])=>[x,y,-H]),[0,0,-1],ring.map(([x,y])=>inUV(half,x,y)));
}
const head = (e,x0,x1,y) => e.solid.face([[x0,y,H],[x1,y,H],[x1,y,-H],[x0,y,-H]],UP,[at('wall',0,.1),at('wall',(x1-x0)/2,.1),at('wall',(x1-x0)/2,.24),at('wall',0,.24)]);
function reveal(e,l,r,y0,y1) {
  const t = [.62,.56,.52], q = (p,n)=>e.solid.face(p,n,[at('plaster',.1,.2),at('plaster',.2,.2),at('plaster',.2,.8),at('plaster',.1,.8)],t);
  q([[l,y0,H],[l,y0,-H],[l,y1,-H],[l,y1,H]],[1,0,0]); q([[r,y0,H],[r,y0,-H],[r,y1,-H],[r,y1,H]],[-1,0,0]);
  q([[l,y1,H],[l,y1,-H],[r,y1,-H],[r,y1,H]],[0,-1,0]);
  if (y0>0) q([[l,y0,H],[l,y0,-H],[r,y0,-H],[r,y0,H]],UP);
}
define('wall',2,(e,rand,half)=>{ sheet(e,half,0,1,0,EAVE); head(e,0,1,EAVE); });
define('wallWindow',2,(e,rand,half)=>{
  const {w,y0,y1} = WINDOW, l = .5-w/2, r = .5+w/2;
  sheet(e,half,0,l,0,EAVE); sheet(e,half,r,1,0,EAVE); sheet(e,half,l,r,0,y0); sheet(e,half,l,r,y1,EAVE);
  head(e,0,1,EAVE); reveal(e,l,r,y0,y1);
});
define('wallDoor',1,e=>{ // two metres wide
  const half = 0;
  const l = 1-DOOR/2, r = 1+DOOR/2;
  sheet(e,half,0,l,0,EAVE); sheet(e,half,r,2,0,EAVE); sheet(e,half,l,r,DOOR_TOP,EAVE);
  head(e,0,2,EAVE); reveal(e,l,r,0,DOOR_TOP);
});
define('wallEnd',1,e=>e.solid.face([[0,0,H],[0,0,-H],[0,EAVE,-H],[0,EAVE,H]],[1,0,0],[wallUV(0,.4,0),wallUV(0,.7,0),wallUV(0,.7,EAVE),wallUV(0,.4,EAVE)]));

// Heavier stones at the foot. They stay when the wall above is hidden.
function footing(e,rand,half,x0,x1) {
  const s = e.solid, top = .23, out = H+.055, n = Math.max(1,Math.round((x1-x0)/.34)), u = x => (half+x)/2;
  const crest = Array.from({length:n+1},(_,i)=>i%n ? top+(rand()-.5)*.05 : top);
  for (let i=0;i<n;i++) {
    const a = lerp(x0,x1,i/n), b = lerp(x0,x1,(i+1)/n), [p,q] = [crest[i],crest[i+1]];
    s.face([[a,-.27,out+.02],[b,-.27,out+.02],[b,q-.03,out],[a,p-.03,out]],[0,0,1],[at('foot',u(a),1),at('foot',u(b),1),at('foot',u(b),.04),at('foot',u(a),.04)]);
    s.face([[a,p-.03,out],[b,q-.03,out],[b,q,H-.03],[a,p,H-.03]],[0,.8,.5],[at('foot',u(a),.16),at('foot',u(b),.16),at('foot',u(b),.07),at('foot',u(a),.07)],[1.12,1.1,1.06]);
    s.face([[a,p,H-.03],[b,q,H-.03],[b,q,-H-.02],[a,p,-H-.02]],UP,[at('foot',u(a),.4),at('foot',u(b),.4),at('foot',u(b),.12),at('foot',u(a),.12)]);
  }
  s.face([[x0,-1.1,out+.02],[x1,-1.1,out+.02],[x1,-.27,out+.02],[x0,-.27,out+.02]],[0,0,1],[at('foot',u(x0),1),at('foot',u(x1),1),at('foot',u(x1),.1),at('foot',u(x0),.1)],[.7,.7,.7]);
  for (const [x,d] of [[x0,-1],[x1,1]]) s.face([[x,-.3,out],[x,-.3,-H-.02],[x,top,-H-.02],[x,top-.03,out]],[d,0,0],[at('foot',0,.5),at('foot',.16,.5),at('foot',.16,.04),at('foot',0,.04)]);
  s.face([[x0,0,-H-.02],[x1,0,-H-.02],[x1,top,-H-.02],[x0,top,-H-.02]],[0,0,-1],[at('foot',u(x0),.46),at('foot',u(x1),.46),at('foot',u(x1),.02),at('foot',u(x0),.02)]);
}
define('footing',2,(e,rand,half)=>footing(e,rand,half,0,1));
define('footingDoor',1,(e,rand)=>{ footing(e,rand,0,0,1-DOOR/2-.06); footing(e,rand,0,1+DOOR/2+.06,2); });

// Gables sit on the eave line, 2, 3 or 4 metres wide, with a pitch of one.
for (const [name,region] of [['gable','wall'],['gableBoards','planks']]) define(name,3,(e,rand,i)=>{
  const w = i+2, top = w/2;
  for (let k=0;k<w*2;k++) {
    const a = k/2, b = (k+1)/2, ya = Math.min(a,w-a), yb = Math.min(b,w-b), x = Math.floor(a)%2;
    const uv = (u,y) => region==='wall' ? wallUV(x,u-Math.floor(a),.25+y*.72) : at('planks',(x+u-Math.floor(a))/2,1-y/2);
    for (const side of [1,-1]) {
      const ring = [[a,-.05],[b,-.05],[b,yb],[a,ya]]; // reaches below the panel's edge, so no light shows between them
      e.solid.face(ring.map(([u,y])=>[u,y,side*(region==='wall' ? H+.004 : H+.02)]),[0,0,side],ring.map(([u,y])=>uv(u,y)));
    }
  }
  // The tie beam at its foot runs out over the corner posts.
  e.solid.bar([.02,-.09,H+.04],[w-.02,-.09,H+.04],[0,0,1],.17,.17,{rand,segments:2,bow:.015,sides:[0,1,2,3]});
  // A post up the middle and two struts, as on a framed gable.
  if (region==='planks' && w>2) for (const u of [-1,1]) e.solid.bar([w/2+u*(w/2-.42),.1,H+.05],[w/2+u*.12,top*.62,H+.05],[0,0,1],.12,.08,{rand,sides:[1,2,3],ends:null});
});

// ---- openings, stamped into the panels above
define('window',2,(e,rand)=>{
  const {w,y0,y1} = WINDOW, l = -w/2, r = w/2, s = e.solid, Z = [0,0,1], mid = (y0+y1)/2;
  s.bar([l-.03,y0-.02,H],[l-.03,y1+.02,H],Z,.1,.12,{rand,sides:[1,2,3],ends:null}); s.bar([r+.03,y0-.02,H],[r+.03,y1+.02,H],Z,.1,.12,{rand,sides:[1,2,3],ends:null});
  s.bar([l-.17,y1+.05,H+.015],[r+.16,y1+.06,H+.015],Z,.13,.17,{rand}); s.bar([l-.13,y0-.06,H+.02],[r+.14,y0-.05,H+.02],Z,.11,.2,{rand});
  s.bar([0,y0,.045],[0,y1,.045],Z,.04,.04,{rand,sides:[1,2,3],ends:null,tint:[1.35,1.05,.8]}); s.bar([l,mid,.045],[r,mid,.045],Z,.04,.04,{rand,sides:[0,2,3],ends:null,tint:[1.35,1.05,.8]});
  for (const [a,b] of [[l,0],[0,r]]) for (const [c,d] of [[y0,mid],[mid,y1]])
    e.glow.face([[a,c,.03],[b,c,.03],[b,d,.03],[a,d,.03]],Z,[at('pane',.04,.96),at('pane',.96,.96),at('pane',.96,.04),at('pane',.04,.04)],c===y0 ? [1.12,1.02,.9] : [.95,.82,.7]);
  s.bar([l-.06,y1+.04,-H],[r+.06,y1+.04,-H],Z,.12,.06,{rand,sides:[0,1,2,3]}); s.bar([l-.06,y0-.04,-H],[r+.06,y0-.04,-H],Z,.08,.08,{rand,sides:[0,1,2,3]});
});
define('shutter',1,(e,rand)=>{
  const y0 = WINDOW.y0-.02, y1 = WINDOW.y1+.02, s = e.solid, u = at('planks',.02,.1), v = at('planks',.24,.6);
  s.face([[-.14,y0,.03],[.14,y0+.01,.03],[.145,y1,.03],[-.135,y1-.015,.03]],[0,0,1],[[u[0],v[1]],v,[v[0],u[1]],u]);
  for (const x of [-1,1]) s.face([[x*.14,y0,.03],[x*.14,y0,-.01],[x*.14,y1,-.01],[x*.14,y1,.03]],[x,0,0],[at('edge',0,0),at('edge',0,1),at('edge',.6,1),at('edge',.6,0)]);
  for (const y of [y0+.13,y1-.13]) s.bar([-.13,y,.04],[.13,y,.04],[0,0,1],.07,.03,{rand,sides:[0,2],ends:null});
});
// A little window high in a gable. It lies on the wall, so the gable needs no hole.
define('attic',1,(e,rand)=>{
  const s = e.solid, Z = [0,0,1], w = .17, h = .4, z = H+.05;
  e.glow.face([[-w,0,z],[w,0,z],[w,h,z],[-w,h,z]],Z,[at('pane',.1,.95),at('pane',.9,.95),at('pane',.9,.05),at('pane',.1,.05)]);
  for (const x of [-1,1]) s.bar([x*(w+.03),-.03,z],[x*(w+.03),h+.03,z],Z,.08,.1,{rand,sides:[1,2,3],ends:null});
  s.bar([-w-.13,h+.05,z],[w+.12,h+.06,z],Z,.1,.14,{rand}); s.bar([-w-.1,-.05,z],[w+.11,-.045,z],Z,.09,.15,{rand});
  s.bar([0,0,z+.01],[0,h,z+.01],Z,.03,.03,{rand,sides:[1,2,3],ends:null,tint:[1.35,1.05,.8]}); s.bar([-w,h/2,z+.01],[w,h/2,z+.01],Z,.03,.03,{rand,sides:[0,2],ends:null,tint:[1.35,1.05,.8]});
});
define('doorframe',1,(e,rand)=>{
  const s = e.solid, Z = [0,0,1], l = -DOOR/2, r = DOOR/2;
  for (const x of [l,r]) s.bar([x,-.25,H-.02],[x,DOOR_TOP+.03,H-.02],Z,.15,.2,{rand,segments:2,sides:[0,1,2,3],ends:null});
  s.bar([l-.25,DOOR_TOP+.08,H+.02],[r+.24,DOOR_TOP+.06,H+.02],Z,.21,.24,{rand,segments:2,bow:.02});
  for (const x of [l,r]) s.bar([x,0,-H],[x,DOOR_TOP,-H],Z,.13,.07,{rand,ends:null});
  s.bar([l-.12,DOOR_TOP+.06,-H],[r+.12,DOOR_TOP+.06,-H],Z,.14,.08,{rand});
});
define('door',1,(e,rand)=>{ // hangs from x = 0
  const w = DOOR-.13;
  e.solid.box(0,w,.02,DOOR_TOP-.01,-.03,.03,['door','door','edge','edge',null,null]);
  e.solid.lathe([w*.88,.64,.03],[[.034,0],[.034,.02],[0,.05]],{sides:6,tint:iron});
});

// ---- frame
define('post',3,(e,rand)=>{ // turns a corner and hides the ends of the panels
  e.solid.bar([0,-.1,0],[(rand()-.5)*.02,EAVE-.2,0],[0,0,1],.37,.37,{rand,segments:2,bow:.012,slack:.05,ends:null,reach:2.1,tint:[.93,.9,.9]});
  const r = .235; // on a foot stone
  e.solid.box(-r,r,-1,.2+.05*rand(),-r,r,['stone1','stone2','stone3','stone4','stone5',null]);
});
define('stem',2,(e,rand)=>{ // a free post of the lean-to, one metre tall before it is stretched
  e.solid.bar([0,0,0],[0,1,0],[0,0,1],.14,.14,{rand,ends:null,segments:2,bow:.012});
});
define('beam',4,(e,rand)=>e.solid.bar([0,0,0],[0,1,0],[0,0,1],1,1,{rand,segments:2,bow:.05,slack:.06})); // one unit long and thick

// ---- roofs
/**
 * One metre of one course. Boards tilt so that their lower edge stands clear of the course below; the painting
 * gives each its worn front, and `thick` is the end you see.
 */
function boards(e,rand,thick,first,turn) {
  const n = 2+(rand()<.6 ? 1 : 0), cuts = [0];
  for (let i=1;i<n;i++) cuts.push((i+(rand()-.5)*.3)/n);
  cuts.push(1);
  for (let i=0;i<n;i++) {
    const a = cuts[i]-.001, b = cuts[i+1]+.001, foot = (rand()-.5)*.13-(first ? .04 : 0), skew = (rand()-.5)*.035, z = .125+rand()*.022, k = (turn*5+i*7)%12; // no painting twice in a strip, and all of them equally often
    const id = 'shingle'+k, c = .022, w = b-a, tilt = (rand()-.5)*.1, N = unit([tilt,-.05,1]), v = .84+.28*rand(), warm = (rand()-.5)*.13, tint = [v*(1+warm),v,v*(1-warm)];
    // Half of the boards show their painting mirrored, and each shows a different length of it.
    const flip = rand()<.5, start = .02+.2*rand();
    const y = 1.42, l = foot+skew, r = foot-skew, back = .035;
    const top = [[a,y,back],[b,y,back],[b,r+c*1.6,z],[b-c,r,z-.006],[a+c,l,z-.006],[a,l+c*1.6,z]];
    const uv = top.map(([x,q],m)=>at(id,flip ? 1-(x-a)/w : (x-a)/w,m<2 ? start : m===3 || m===4 ? .975 : .94));
    e.solid.face(top,N,uv,tint);
    const u0 = rand()*.5, edge = (p,n,u,k)=>e.solid.face(p,n,[at('edge',u0+u[0],0),at('edge',u0+u[1],0),at('edge',u0+u[1],1),at('edge',u0+u[0],1)],scale(tint,k));
    edge([top[4],top[3],[b-c,r+.01,z-thick],[a+c,l+.01,z-thick]],[0,-1,0],[0,w],1.05);
    edge([top[5],top[0],[a,y,0],[a,l+.03,z-thick]],[-1,0,0],[0,.4],.7);
    edge([top[2],top[1],[b,y,0],[b,r+.03,z-thick]],[1,0,0],[0,.4],.7);
  }
}
define('shingles',12,(e,rand,i)=>boards(e,rand,.085,false,i));
define('shingleEaves',6,(e,rand,i)=>boards(e,rand,.125,true,i+3));
/** Straw instead: two or three broad bundles with a torn lower edge. */
function bundles(e,rand,first) {
  const n = 2+(rand()<.5 ? 1 : 0), cuts = [0];
  for (let i=1;i<n;i++) cuts.push((i+(rand()-.5)*.3)/n);
  cuts.push(1);
  for (let i=0;i<n;i++) {
    const a = cuts[i]-.045, b = cuts[i+1]+.045, id = 'thatch'+Math.floor(rand()*6), foot = (rand()-.5)*.26, z = .12+.045*rand(), m = n>2 ? 3 : 5;
    const v = .9+.18*rand(), tint = [v,v*(.97+.05*rand()),v*.98], low = [], y = 1.6, thick = first ? .15 : .06;
    for (let k=0;k<=m;k++) low.push([lerp(a,b,(k+(k%m ? (rand()-.5)*.5 : 0))/m),foot+(rand()<.3 ? -.17 : rand()*.13)-(k%m ? 0 : -.05)-(first ? .06 : 0),z-(k%m ? 0 : .035)]);
    const uv = p=>at(id,.02+.96*(p[0]-a)/(b-a),lerp(.97,.03,(p[1]-foot+.12)/(y-foot+.12)));
    const ring = [[b,y,.03],[a,y,.03],...low];
    for (let k=0;k<m;k++) { // a fan from the upper edge keeps the notches open
      const p = [low[k],low[k+1],[lerp(a,b,(k+1)/m),y,.03],[lerp(a,b,k/m),y,.03]];
      e.solid.face(p,[0,-.08,1],p.map(uv),tint);
      const [q,r] = [low[k],low[k+1]], s = q[0]*.6;
      e.solid.face([q,r,[r[0],r[1]+.07,r[2]-thick],[q[0],q[1]+.07,q[2]-thick]],[0,-1,.1],[at('thatchEnds',s,0),at('thatchEnds',s+.12,0),at('thatchEnds',s+.12,1),at('thatchEnds',s,1)],tint);
    }
  }
}
define('straw',8,(e,rand)=>bundles(e,rand,false));
define('strawEaves',5,(e,rand)=>bundles(e,rand,true));
define('deck',1,e=>{ // closes the slope below the courses
  e.solid.face([[0,0,.02],[1,0,.02],[1,1,.02],[0,1,.02]],[0,0,1],[at('planks',0,1),at('planks',.5,1),at('planks',.5,0),at('planks',0,0)],[.3,.27,.27]);
  e.solid.face([[0,0,-.01],[1,0,-.01],[1,1,-.01],[0,1,-.01]],[0,0,-1],[at('planks',0,1),at('planks',.5,1),at('planks',.5,0),at('planks',0,0)],[.6,.56,.56]);
});
// Ridges run along x with their middle on the ridge line.
define('ridgeCap',2,(e,rand)=>{
  let x = 0;
  for (const w of rand()<.5 ? [.46,.54] : [.56,.44]) {
    const a = x+.008, b = x+w+.02, y = .09+rand()*.03, d = .225, id = 'shingle'+Math.floor(rand()*12), v = 1.05+.2*rand();
    // Three faces of one hewn piece: two flanks and a flat back.
    const section = q => [[q,y-.17,-d],[q,y-.02,-d*.92],[q,y+.09,-.07],[q,y+.09,.07],[q,y-.02,d*.92],[q,y-.17,d]].map(([p,r,s])=>[p+(rand()-.5)*.012,r+(rand()-.5)*.02,s*(1+(rand()-.5)*.06)]);
    const A = section(a), B = section(b), cut = [0,.12,.4,.6,.88,1];
    for (let i=0;i<5;i++) { const n = [[0,0,-1],[0,.7,-.7],[0,1,0],[0,.7,.7],[0,0,1]][i];
      e.solid.face([A[i],B[i],B[i+1],A[i+1]],n,[at(id,.06+.88*cut[i],.3),at(id,.06+.88*cut[i],.965),at(id,.06+.88*cut[i+1],.965),at(id,.06+.88*cut[i+1],.3)],[v,v*.97,v*.93]); }
    for (const [q,n] of [[A,-1],[B,1]]) e.solid.face(q,[n,0,0],q.map(p=>at('edge',.2+p[2]*.4,.5-(p[1]-y)*2.4)),[1.05,1,.95]);
    x += w;
  }
});
define('ridgeRoll',2,(e,rand)=>{
  const sides = 7, rows = [0,.27,.5,.77,1].map((x,i)=>Array.from({length:sides+1},(_,k)=>{
    const a = (k%sides)/sides*Math.PI*2, r = (i%2 ? .16 : i===2 ? .2 : .19);
    return {p:[x,.12+Math.cos(a)*r*.82,Math.sin(a)*r*1.12],n:[0,Math.cos(a),Math.sin(a)],uv:[x,k/sides]};
  }));
  for (let i=0;i<4;i++) for (let k=0;k<sides;k++) { const q = [rows[i][k],rows[i+1][k],rows[i+1][k+1],rows[i][k+1]];
    e.solid.face(q.map(o=>o.p),q[0].n,q.map(o=>at('thatchRoll',...o.uv)),[1,1,1],q.map(o=>o.n)); }
  for (const [i,n] of [[0,-1],[4,1]]) e.solid.face(rows[i].slice(0,sides).map(o=>add(o.p,[n,0,0],.015)),[n,0,0],rows[i].slice(0,sides).map(o=>at('thatchEnds',.3+o.p[2]*.6,.3+o.p[1])));
});

// ---- chimney: half a metre of stack, about .8 by .62. Each of its two courses is a little out of true.
define('stack',3,(e,rand)=>{
  let y = 0;
  for (const h of [.25,.25]) {
    const k = 1+(rand()-.5)*.05, dx = (rand()-.5)*.022, dz = (rand()-.5)*.022, x = .31*k, z = .4*k, i = y ? 0 : .5, c = .035;
    const ring = [[x-c,z],[x,z-c],[x,-z+c],[x-c,-z],[-x+c,-z],[-x,-z+c],[-x,z-c],[-x+c,z]].map(([a,b])=>[a+dx,b+dz]);
    for (let m=0;m<8;m++) {
      const p = ring[m], q = ring[(m+1)%8], n = unit([p[1]-q[1],0,q[0]-p[0]]), out = dotOut(n,p) ? n : scale(n,-1), id = 'blocks'+((m>>1)+(y ? 1 : 0))%4, side = m%2;
      const [s,t] = side ? [.01,.99] : [.0,.05];
      e.solid.face([[p[0],y,p[1]],[q[0],y,q[1]],[q[0],y+h,q[1]],[p[0],y+h,p[1]]],out,[at(id,s,i+.5),at(id,t,i+.5),at(id,t,i),at(id,s,i)],side ? [1,1,1] : [1.12,1.09,1.04]);
    }
    e.solid.face(ring.map(p=>[p[0],y+h,p[1]]),UP,ring.map(()=>at('stone1',.5,.5)),[.85,.83,.8]);
    y += h;
  }
});
const dotOut = (n,p) => n[0]*p[0]+n[2]*p[1]>0;
define('stackCap',1,(e,rand)=>{ // four thick stones round the flue
  const x = .39, z = .48, t = .2, h = .19, b = (x0,x1,z0,z1)=>{ const k = 1+Math.floor(rand()*7), r = [0,1,2,3,4].map(i=>'stone'+(k+i)%8); e.solid.box(x0,x1,-.01,h+(rand()-.5)*.025,z0,z1,[...r,r[2]],[1.06,1.04,1]); };
  b(-x,.05,z-t,z); b(.055,x,z-t,z); b(-x,-.03,-z,-z+t); b(-.025,x,-z,-z+t); b(-x,-x+t,-z+t,z-t); b(x-t,x,-z+t,z-t);
  e.solid.face([[-x+t,.1,-z+t],[x-t,.1,-z+t],[x-t,.1,z-t],[-x+t,.1,z-t]],UP,Array(4).fill(at('white',.5,.5)),[.02,.017,.015]);
});

// ---- ground
define('flag',4,(e,rand,i)=>{ // a flat stone, one unit across before it is stretched
  const c = ()=>.05+.09*rand(), g = ()=>.5-.05*rand(), n = 8;
  // A square slab with its corners broken off by different amounts.
  const ring = [[1,1],[-1,1],[-1,-1],[1,-1]].flatMap(([x,z])=>{ const p = [[x*g(),z*(g()-c())],[x*(g()-c()),z*g()]]; return x*z>0 ? p : p.reverse(); });
  const id = 'stone'+i, uv = ([x,z],k=.95)=>at(id,.5+x*k,.5+z*k);
  e.solid.face(ring.map(([x,z])=>[x*.93,0,z*.93]),UP,ring.map(p=>uv(p)));
  ring.forEach((p,k)=>{ const q = ring[(k+1)%n], n2 = unit([p[0]+q[0],.35,p[1]+q[1]]);
    e.solid.face([[p[0]*.93,0,p[1]*.93],[q[0]*.93,0,q[1]*.93],[q[0],-1,q[1]],[p[0],-1,p[1]]],n2,[uv(p),uv(q),uv(q,.78),uv(p,.78)],[.82,.8,.8]); });
});
define('floor',4,(e,rand,i)=>{ const u = i%2/2, v = (i>>1)/2; e.solid.face([[0,0,0],[1,0,0],[1,0,1],[0,0,1]],UP,[at('floor',u,v),at('floor',u+.5,v),at('floor',u+.5,v+.5),at('floor',u,v+.5)]); });

// ---- ivy: a hanging spray, one unit tall, of two leaning cards
define('spray',4,(e,rand,i)=>{
  const u = i%2/2, v = i>1 ? .5 : 0, uv = [[u+.01,v+.49],[u+.49,v+.49],[u+.49,v+.01],[u+.01,v+.01]];
  const n = [[-.35,.2,1],[.35,.2,1],[.35,.75,.8],[-.35,.75,.8]].map(unit);
  e.leaf.face([[-.5,-.5,.02],[.5,-.5,.02],[.5,.5,.1],[-.5,.5,.1]],[0,0,1],uv,[.78,.78,.8],n);
  e.leaf.face([[-.34,-.42,.2],[.38,-.3,.12],[.3,.42,.14],[-.42,.3,.22]],[0,0,1],[uv[1],uv[2],uv[3],uv[0]],[1.12,1.1,1.05],n);
});
