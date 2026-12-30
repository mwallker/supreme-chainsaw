// The ways over lava and void. Every biome has its own, made of what the place itself is made of:
// - `neck`, a broad back of land that the river has hollowed out: round and high, with grown ground on it, and the river goes on below;
// - `arch`, a narrow and lower one. Both have the material of the ground, and rock on their sides;
// - `stone`, a bridge of blocks with a low wall on both sides, of the stone of the houses. Most of its joints are painted;
// - `wood`, burnt trunks laid side by side, of the timber of the houses;
// - `crystal`, crystals of the void that grew towards each other from both banks.
// crossings-plan.js says where they are.
import * as THREE from 'three';
import { CROSSING, REGION } from '../enums.js';
import { mulberry32, vnoise } from '../../rng.js';
import { isReady } from '../status.js';
import { missingMaterial } from '../missing.js';
import { named } from '../named.js';
import { at as spot } from '../buildings/atlas.js';
import { Assembly, Element } from '../buildings/kit.js';
import { place, raise } from './mine.js';
import { part } from './biome-parts.js';
import { seesSky } from './sky-shade.js';
import { HALF, REST, across, cellsOf } from './crossings-plan.js';

const {smoothstep, lerp, clamp} = THREE.MathUtils;
const CHAR = [.19,.18,.205]; // burnt wood
const STONE = {ashlands:[.27,.235,.24], void:[.25,.25,.42]}, GLOW = {ashlands:[3.4,1.25,.45], void:[1.9,.9,2.0]}; // blocks, and the light that they get from the river

/** How high the banks are under a crossing, `s` metres along it. `gy(x,z)` is the height of the ground. */
function footing({x,z,sin,cos,half}, gy) {
  const far = half+REST, [a,b] = [-far,far].map(s=>gy(x+s*sin,z+s*cos));
  return s => lerp(a,b,clamp((s/far+1)/2,0,1));
}

/**
 * A piece of the land that spans the river, for `neck` and `arch`. The ground lies on it up to a sharp edge, and below that is bare rock, in faces as
 * large as the blocks of the cliffs, lit from below by what flows there. Towards its ends it takes on the height of the ground, so that nothing sticks
 * out. `form` is how `wide` it is to each side, how high it rises, how `thick` it is in the middle, how `round` its edge is, in metres, and the points
 * of its surface across it, from -1 to 1. `deck(s,t)` is how high one stands on it.
 */
function land(bridge, level, rand, {wide,rise,thick,round,lanes,reach}) {
  const {x,z,sin,cos,half,base,gy} = bridge, far = half+REST+reach, R = half+.22, position = [], wall = [], index = [];
  const at = (s,y,t) => [x+s*sin+t*cos,y,z+s*cos-t*sin], hump = s => rise*Math.max(0,1-(s/far)**2)**1.25, crown = base(0)+rise-thick;
  /** How high the land lies there. Between the banks it goes straight across, and on them it follows the ground. */
  const top = (s,t,u) => { const [px,,pz] = at(s,0,t), on = smoothstep(Math.abs(s),R-.1,far); return lerp(base(s),gy(px,pz),on)-.05+hump(s)-round*(1-on)*Math.abs(u)**2.6; };
  const stops = [-far,-(far+R)/2,-R,-R*.70,-R*.34,0,R*.36,R*.72,R,(far+R)/2,far].map((s,i)=>s+(i>2 && i<8 ? .22*(rand()-.5) : 0));
  const rows = stops.map((s,i)=>{
    const out = [0,1].map(k=>wide*(1+.16*(s/far)**2)+((i+k)%2 ? .13 : -.13)+.16*(rand()-.5)), dip = Math.abs(s)<R*.98 ? level-.35+(crown-level+.35)*Math.sqrt(1-(s/R)**2)+.10*(rand()-.5) : level-.8;
    return {s, out, lip:[-1,1].map((w,k)=>at(s,top(s,w*out[k],1),w*out[k])), top:lanes.map(u=>at(s,top(s,u*out[+(u>0)],u),u*out[+(u>0)])),
      // The rock stands out beyond the ground on it, by turns high up and low down.
      side:[-1,1].map((w,k)=>{ const high = top(s,w*out[k],1), low = Math.min(dip,high-.2), step = (i+k)%2;
        return {mid:at(s+.2*(rand()-.5),lerp(low,high,step ? .66 : .46),w*(out[k]+(step ? .15 : .34)+.08*rand())), low:at(s+.14*(rand()-.5),low,w*(out[k]+(step ? -.10 : .16)))}; })};
  });
  const put = (p,n,lit) => { position.push(...p); wall.push(...n,1+lit); return position.length/3-1; };
  /** The rock is lit by the river, the more the lower it is and the more it looks down. */
  const glow = ([px,y,pz],down) => gy(px,pz)<level+.12 ? (.35+.65*down)*(1-smoothstep(y,level+.1,level+1.1)) : 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  /** A flat face of rock with corners of its own, that looks towards `way`. */
  function face(corners, way) {
    a.subVectors(new THREE.Vector3(...corners[1]),new THREE.Vector3(...corners[0])).cross(b.subVectors(new THREE.Vector3(...corners[2]),new THREE.Vector3(...corners[0]))).normalize();
    const turned = a.dot(new THREE.Vector3(...way))<0;
    if (turned) a.negate();
    const down = Math.max(0,-a.y);
    a.y = Math.min(a.y,.4); // steeper for the paint, or ground would grow on it
    const k = corners.map(p=>put(p,a.toArray(),glow(p,down)));
    index.push(...turned ? [k[0],k[2],k[1]] : k);
  }
  const grown = rows.map(r=>r.top.map(p=>put(p,[0,1,0],0)));
  for (let j=0;j<rows.length-1;j++) {
    const r = rows[j], q = rows[j+1];
    for (let i=0;i<lanes.length-1;i++) index.push(grown[j][i],grown[j+1][i],grown[j][i+1],grown[j][i+1],grown[j+1][i],grown[j+1][i+1]);
    [-1,1].forEach((w,k)=>{
      const way = [w*cos,0,-w*sin], quad = (c,d,e,f) => { if ((j+k)%2) { face([c,d,e],way); face([c,e,f],way); } else { face([c,d,f],way); face([d,e,f],way); } };
      quad(r.lip[k],q.lip[k],q.side[k].mid,r.side[k].mid);
      quad(r.side[k].mid,q.side[k].mid,q.side[k].low,r.side[k].low);
    });
    const [c,d,e,f] = [r.side[0].low,q.side[0].low,q.side[1].low,r.side[1].low];
    if (Math.max(Math.abs(r.s),Math.abs(q.s))<=R*1.08) { face([c,d,e],[0,-1,0]); face([c,e,f],[0,-1,0]); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
  geometry.setAttribute('groundWall',new THREE.Float32BufferAttribute(wall,4));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return {geometry, deck:(s,t) => {
    if (Math.abs(s)>=far) return null;
    const i = Math.min(rows.length-1,Math.max(1,stops.findIndex(v=>v>=s))), v = clamp((s-stops[i-1])/(stops[i]-stops[i-1]),0,1), side = +(t>0), edge = lerp(rows[i-1].out[side],rows[i].out[side],v), u = t/edge;
    if (Math.abs(u)>=1) return null;
    const m = Math.max(1,lanes.findIndex(c=>c>=u)), w = (u-lanes[m-1])/(lanes[m]-lanes[m-1]), high = n => lerp(rows[n].top[m-1][1],rows[n].top[m][1],w);
    return lerp(high(i-1),high(i),v);
  }};
}
/** A broad back of land with round edges: 152 triangles. */
const neck = (bridge, level, rand) => land(bridge,level,rand,{wide:1.40, rise:1.22, thick:.88, round:.16, lanes:[-1,-.6,.6,1], reach:.45});
/** A narrow one that is almost flat: 132 triangles. */
const arch = (bridge, level, rand) => land(bridge,level,rand,{wide:.98, rise:.80, thick:.62, round:.05, lanes:[-1,0,1], reach:0});

/** Burnt trunks side by side on two that lie across them: about 100 triangles. */
function trunks(e, bridge, rand) {
  const {x,z,sin,cos,half,base} = bridge, at = place(x,0,z,Math.atan2(cos,sin)), count = 5, logs = [];
  /** A trunk with six sides, round in the light. Nobody sees its lowest side. */
  function trunk(a, b, ra, rb) {
    const along = [0,1,2].map(k=>b[k]-a[k]), long = Math.hypot(...along), flat = Math.hypot(along[0],along[2]), X = [-along[2]/flat,0,along[0]/flat], turn = .3*(rand()-.5), id = REGION.LOG+Math.floor(rand()*2), dark = .75+.6*rand(), tone = CHAR.map(c=>c*dark), from = rand()*.25;
    const ring = (p,r) => Array.from({length:6},(_,i)=>{ const w = (i+.5)/6*Math.PI*2+turn-Math.PI/2, n = [X[0]*Math.cos(w),Math.sin(w),X[2]*Math.cos(w)]; return {n, w, p:p.map((c,k)=>c+n[k]*r)}; });
    const A = ring(a,ra), B = ring(b,rb);
    for (let i=0;i<5;i++) {
      const c = [A[i],A[i+1],B[i+1],B[i]], [v0,v1] = [i/5,(i+1)/5].map(v=>.04+.92*v);
      const n = [0,1,2].map(k=>(A[i].n[k]+A[i+1].n[k])/2);
      e.solid.face(c.map(q=>q.p),n,[spot(id,from,v0),spot(id,from,v1),spot(id,from+.7,v1),spot(id,from+.7,v0)],tone,c.map(q=>q.n));
    }
    for (const [list,way] of [[A,-1],[B,1]]) {
      const order = way>0 ? list : [...list].reverse(), n = along.map(v=>v*way/long);
      e.solid.patch(order.map(q=>q.p),n,order.map(q=>spot(REGION.LOGEND,.5+.47*Math.cos(q.w),.5+.47*Math.sin(q.w))),tone.map(c=>c*1.7));
    }
  }
  for (let n=0;n<count;n++) {
    const t = (n-(count-1)/2)*.43, r = .215+.035*(rand()-.3), a = -half-.45-.55*rand(), b = half+.45+.55*rand(), slant = .10*(rand()-.5), up = .12+.05*rand();
    logs.push({t,r,up});
    const thick = rand()<.5;
    trunk(at(a,base(a)+up,t-slant),at(b,base(b)+up,t+slant),r*(thick ? 1.1 : .92),r*(thick ? .92 : 1.1));
  }
  for (const s of [-half-.28,half+.28]) trunk(at(s,base(s)-.06,-1.22-.1*rand()),at(s+.12*(rand()-.5),base(s)-.06,1.22+.1*rand()),.15,.13);
  return (s,t) => Math.abs(s)<half+.7 && Math.abs(t)<1.05 ? base(s)+Math.max(...logs.map(l=>Math.abs(t-l.t)<l.r+.02 ? l.up+Math.sqrt(Math.max(0,l.r**2-(t-l.t)**2)) : 0)) : null;
}

/** A bridge of rough blocks: about 170 triangles. Only what makes its outline is a shape, and one painting shows several stones. */
function blocks(e, bridge, rand, level, tint) {
  const {x,z,sin,cos,half,base} = bridge, at = place(x,0,z,Math.atan2(cos,sin)), WIDE = 1.14, out = half+.80, R = half+.04, top = s => base(s)+.02+.56*Math.max(0,1-(s/out)**2);
  const shade = () => .74+.5*rand(), spring = level-.22, H = top(0)-.27-spring, RING = 7;
  /** A face with corners [along, up, across] in a ring, that looks towards `way`. It shows one stone, or the part `uv` of a course of them. */
  function face(ring, way, tone, uv = null) {
    // The blocks were never cut well: every corner is a little off, and those that meet stay together.
    const off = ([s,y,t],k) => .10*(vnoise(s*2.7+k*9.1+x,y*2.7+t*1.9+k*5.3,61+k)-.5), id = uv ? REGION.FOOT : REGION.STONE+Math.floor(rand()*8);
    const p = ring.map(q=>at(q[0]+off(q,0),q[1]+.6*off(q,1),q[2]+off(q,2))), a = new THREE.Vector3(...p[1]).sub(new THREE.Vector3(...p[0])), b = new THREE.Vector3(...p[3]).sub(new THREE.Vector3(...p[0]));
    const n = a.cross(b).normalize(), toward = new THREE.Vector3(...at.way(...way));
    if (n.dot(toward)<0) n.negate();
    e.solid.face(p,n.toArray(),(uv || [[.03,.97],[.97,.97],[.97,.03],[.03,.03]]).map(q=>spot(id,...q)),tint.map(c=>c*tone));
  }
  // The arch: half an ellipse, whose feet stand in the banks, with a ring of wedge stones and the wall over them.
  const on = (i,wider) => { const a = Math.PI*(1-i/RING); return [Math.cos(a)*(R+wider),spring+Math.sin(a)*(H+wider*.8)]; };
  const course = (s,y) => [clamp((s+out)/(2*out+.1),.01,.99),clamp(1-(y-spring)/1.1,.03,.97)];
  for (let i=0;i<RING;i++) {
    const [a,b,c,d] = [on(i,0),on(i+1,0),on(i,.25),on(i+1,.25)];
    face([[...a,-WIDE],[...b,-WIDE],[...b,WIDE],[...a,WIDE]],[0,-1,0],.7);
    for (const w of [-1,1]) {
      const far = w*WIDE, high = [d,c].map(([s,y])=>[s,Math.max(y+.02,top(s)+.04)]);
      face([[...a,far],[...b,far],[...d,far],[...c,far]],[0,0,w],1.1*shade());
      const wall = [c,d,...high];
      face(wall.map(q=>[...q,far]),[0,0,w],.95,wall.map(q=>course(...q)));
    }
  }
  for (const end of [-1,1]) for (const w of [-1,1]) {
    const s = end*(R+.25), wall = [[s,level-.4],[end*out,level-.4],[end*out,top(end*out)+.04],[s,top(s)+.04]];
    face(wall.map(q=>[...q,w*WIDE]),[0,0,w],.95,wall.map(q=>course(...q)));
  }
  // The deck: two courses of paving on each piece.
  const rows = 6;
  for (let j=0;j<rows;j++) {
    const [s0,s1] = [j,j+1].map(k=>lerp(-out,out,k/rows)), u = .26*rand();
    face([[s0,top(s0),-WIDE],[s1,top(s1),-WIDE],[s1,top(s1),WIDE],[s0,top(s0),WIDE]],[0,1,0],1.15,[[u,.97],[u,.03],[u+.72,.03],[u+.72,.97]]);
  }
  // A low wall on both sides, whose stones differ in height, between two taller ones.
  const stones = 5, long = out-.30;
  for (const w of [-1,1]) {
    const a = w*(WIDE-.22), b = w*(WIDE+.03), tall = Array.from({length:stones+1},()=>.17+.17*rand());
    for (let j=0;j<stones;j++) {
      const [s0,s1] = [j,j+1].map(k=>lerp(-long,long,k/stones)), [h0,h1] = [top(s0)+tall[j],top(s1)+tall[j+1]], tone = shade();
      face([[s0,top(s0)-.02,b],[s1,top(s1)-.02,b],[s1,h1,b],[s0,h0,b]],[0,0,w],tone);
      face([[s0,top(s0)-.02,a],[s1,top(s1)-.02,a],[s1,h1,a],[s0,h0,a]],[0,0,-w],tone*.94);
      face([[s0,h0,a],[s1,h1,a],[s1,h1,b],[s0,h0,b]],[0,1,0],tone*1.14);
    }
    for (const end of [-1,1]) {
      const s0 = end*(long-.04), s1 = end*(out+.08), low = top(s0)-.35, high = top(s0)+.40+.10*rand(), [c,d] = [w*(WIDE-.27),w*(WIDE+.08)], tone = shade();
      face([[s0,low,d],[s1,low,d],[s1,high,d],[s0,high,d]],[0,0,w],tone);
      face([[s0,low,c],[s1,low,c],[s1,high,c],[s0,high,c]],[0,0,-w],tone*.94);
      for (const [s,way] of [[s0,-end],[s1,end]]) face([[s,low,c],[s,low,d],[s,high,d],[s,high,c]],[way,0,0],tone*.9);
      face([[s0,high,c],[s1,high,c],[s1,high,d],[s0,high,d]],[0,1,0],tone*1.14);
    }
  }
  return (s,t) => Math.abs(s)<out && Math.abs(t)<WIDE ? top(s) : null;
}
const PAINTED = {[CROSSING.WOOD]:trunks, [CROSSING.STONE]:blocks};

/** Crystals that lie close together, those of each bank reaching over the middle between those of the other: about 180 triangles. */
function crystals(bridge, level, rand) {
  const {x,z,sin,cos,half,base} = bridge, position = [], normal = [], grow = [], a = new THREE.Vector3(), b = new THREE.Vector3(), count = 7, far = half+.75;
  const at = (s,y,t) => new THREE.Vector3(x+s*sin+t*cos,y,z+s*cos-t*sin), top = s => base(s)+.12+.24*(1-Math.min(1,Math.abs(s)/far)**2);
  function face(corners, tone) {
    a.subVectors(corners[1].p,corners[0].p).cross(b.subVectors(corners[2].p,corners[0].p)).normalize();
    for (const {p,t} of corners) { position.push(...p); normal.push(...a); grow.push(t,tone,1); }
  }
  /** One with six sides, from `low` to its point. Its lowest side is left out where `lies` says that nobody sees it. `from` is how far up its light begins. */
  function crystal(ring, tip, tone, from, lies) {
    const low = ring(0), high = ring(1);
    for (let k=0;k<6;k++) {
      const m = (k+1)%6, c = [{p:low[k],t:from},{p:high[k],t:.8},{p:high[m],t:.8},{p:low[m],t:from}], inside = a.copy(low[k]).add(low[m]).multiplyScalar(.5).sub(low.reduce((o,p)=>o.add(p),new THREE.Vector3()).multiplyScalar(1/6)).clone();
      const turned = b.subVectors(high[k],low[k]).cross(new THREE.Vector3().subVectors(high[m],low[k])).dot(inside)<0, put = (...q) => face(turned ? q.reverse() : q,tone);
      if (!lies || k!==4) { put(c[0],c[1],c[2]); put(c[0],c[2],c[3]); }
      put(c[1],{p:tip,t:1},c[2]);
    }
  }
  for (let n=0;n<count;n++) {
    const way = n%2 ? 1 : -1, t0 = (n-(count-1)/2)*.29, r = .20+.07*rand(), start = way*(half+.30+.55*rand()), end = -way*(half*(.25+.7*rand())), drop = .09*rand(), swing = .20*(rand()-.5), thin = .8+.15*rand();
    const ring = q => { const s = q ? end+way*(.3+.25*rand()) : start; return Array.from({length:6},(_,k)=>{ const w = k/6*Math.PI*2, wide = q ? r : r*thin; return at(s,top(s)-drop-r*.866+Math.sin(w)*wide,t0+swing*q+Math.cos(w)*wide); }); }; // a flat side is on top
    crystal(ring,at(end,top(end)-drop-r*.4,t0+swing),rand(),.34,true);
  }
  // One stands at each corner.
  for (const end of [-1,1]) for (const side of [-1,1]) {
    const s0 = end*(half+.25+.3*rand()), t0 = side*(1.16+.08*rand()), r = .09+.05*rand(), high = .55+.45*rand(), lean = [.10*(rand()-.5)*high-end*.08,.28*side*high];
    const ring = q => Array.from({length:6},(_,k)=>{ const w = k/6*Math.PI*2; return at(s0+lean[0]*q*.75+Math.cos(w)*r*(q ? 1 : .8),base(s0)-.12+(high+.12)*q*.75,t0+lean[1]*q*.75+Math.sin(w)*r*(q ? 1 : .8)); });
    crystal(ring,at(s0+lean[0],base(s0)+high,t0+lean[1]),rand(),0,false);
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name,list] of [['position',position],['normal',normal],['grow',grow]]) geometry.setAttribute(name,new THREE.Float32BufferAttribute(list,3));
  return {geometry, deck:(s,t) => Math.abs(s)<half+.5 && Math.abs(t)<1.08 ? top(s)-.02 : null};
}

const GROWN = {[CROSSING.NECK]:neck, [CROSSING.ARCH]:arch, [CROSSING.CRYSTAL]:crystals};
/** How much wider than the others a crossing is. */
const widthOf = ({kind}) => kind===CROSSING.NECK ? .55 : 0;

/**
 * The crossings of `map.crossings`, or null if there are none. `at(x,z)` is the height of what one walks on there, or null where that is the ground.
 * Nothing grows on the `cells`.
 */
export function dressCrossings(r, biome, seed) {
  const plans = r.view.map.crossings, level = r.water.position.y;
  if (!plans?.length) return null;
  const built = new Assembly({shade:([x,y,z],part)=>{ const v = part===CROSSING.STONE && r.gy(x,z)<level ? 1-smoothstep(y-level,.02,.32) : 0; return GLOW[biome.id].map(g=>lerp(1,g,v)); }}); // what flows below lights the blocks
  const own = [], shapes = [];
  const list = plans.map((plan,n)=>{
    const rand = mulberry32(seed+n*131), bridge = {...plan, base:footing(plan,(x,z)=>r.gy(x,z)), gy:(x,z)=>r.gy(x,z)};
    if (plan.kind in PAINTED) { const e = new Element(); bridge.deck = PAINTED[plan.kind](e,bridge,rand,level,STONE[biome.id]); built.place(plan.kind,e,[0,0,0]); }
    if (plan.kind in GROWN) { const {geometry,deck} = GROWN[plan.kind](bridge,level,rand); bridge.deck = deck; shapes.push([plan.kind,geometry]); }
    return bridge;
  });
  return {
    cells:list.flatMap(bridge=>cellsOf(r.view.map,bridge,HALF+.35+widthOf(bridge))),
    /** Puts them up under `root`, those of wood and blocks once their paint has dried. `ground` is the material of the land, and `dress` may change that of wood and blocks. */
    build(root, ground, dress) {
      const group = new THREE.Group();
      root.add(group);
      for (const [kind,geometry] of shapes) {
        const lit = isReady(`scenery:bridge-${kind}`), material = !lit ? missingMaterial() : kind!==CROSSING.CRYSTAL ? ground : seesSky(part.blight.growthMaterial(r,biome.look.glow),r.skyShade);
        const mesh = kind===CROSSING.CRYSTAL ? new THREE.InstancedMesh(geometry,material,1) : new THREE.Mesh(geometry,material); // the material of what grows takes instances
        if (kind===CROSSING.CRYSTAL) { mesh.setMatrixAt(0,new THREE.Matrix4()); mesh.setColorAt(0,new THREE.Color(1,1,1)); }
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.name = named('Ground','bridges');
        group.add(mesh);
        own.push(geometry);
        if (material!==ground) own.push(material);
        if (kind===CROSSING.CRYSTAL) own.push(mesh);
      }
      const works = list.some(b=>b.kind in PAINTED) ? raise(r,built,group,dress) : null;
      works?.ready.then(stands=>{ if (stands) r.skyShade?.touch(); if (stands) for (const mesh of works.levels[0]) {
        mesh.name = named('Buildings','bridges');
        if (list.some(b=>b.kind in PAINTED && !isReady(`scenery:bridge-${b.kind}`))) { mesh.material = missingMaterial(); mesh.userData.pink = true; }
      } });
      return {ready:works?.ready, blockers(to) { group.traverse(o=>{ if (o.isMesh) to.solid(o); }); }, dispose() { works?.dispose(); group.removeFromParent(); for (const one of own) one.dispose(); }};
    },
    at(x,z) {
      for (const bridge of list) {
        const y = bridge.deck?.(...across(bridge,x,z)) ?? null;
        if (y!==null) return y>r.gy(x,z) ? y : null;
      }
      return null;
    },
    /** Stones that lie beside the ends, as {x, z, w}: too small to be in the way. */
    rubble() {
      const random = mulberry32(seed+61), stones = [];
      for (const {x,z,sin,cos,half,kind} of list) for (const end of [-1,1]) for (const way of [-1,1]) for (let n=0;n<3;n++) {
        const s = end*(half+.05+(REST-.2)*random()), t = way*(widthOf({kind})+HALF*(1.06+.12*random())+(n>1 ? .3*random() : 0));
        stones.push({x:x+s*sin+t*cos, z:z+s*cos-t*sin, w:n ? .07+.14*random() : .22+.1*random()});
      }
      return stones;
    },
    /** Whether a point is on a crossing or so close that a tree would stand in the way. */
    near:(x,z) => list.some(bridge=>{ const [s,t] = across(bridge,x,z); return Math.abs(s)<bridge.half+REST+1.2 && Math.abs(t)<HALF+.6+widthOf(bridge); }),
  };
}
