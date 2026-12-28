// Bridges over lava and void, in three kinds: an arch of rough blocks with a paved deck and a wall on both sides, planks on two beams, and an arch whose
// crown fell in, mended with planks. Stone and timber are those of the houses, as in mine.js, in the tones of the biome and lit from below by what
// flows there. crossings-plan.js says where they are.
import * as THREE from 'three';
import { mulberry32, vnoise } from '../../rng.js';
import { isReady } from '../status.js';
import { missingMaterial } from '../missing.js';
import { named } from '../draw-list.js';
import { at as spot } from '../buildings/atlas.js';
import { Assembly, Element, UP } from '../buildings/kit.js';
import { place, raise } from './mine.js';
import { HALF, REST, across, cellsOf } from './crossings-plan.js';

const {smoothstep, lerp, clamp} = THREE.MathUtils;
// The tones of timber and stone in each biome, and the light that they get from the river.
const TONES = {
  ashlands:{timber:[.235,.222,.255], stone:[.25,.215,.22], glow:[3.4,1.25,.45]},
  void:{timber:[.24,.33,.60], stone:[.23,.23,.40], glow:[1.9,.9,2.0]},
};
const WIDE = 1.16, WALL = .21; // m from the middle to the outside of an arch, and how thick the walls on it are
const LIP = .05; // m that the side walls rise above the deck, so that nothing shines through between them
const RING = 9; // wedge stones in the arch

/**
 * The arch of a bridge, about 400 triangles: each stone shows only the faces that can be seen. With `broken` the stones of its crown are gone.
 * Returns how high its deck is at `s` along and `t` across, or null beside it.
 */
function arch(e, {x,z,sin,cos,half,base}, level, rand, tint, broken) {
  const at = place(x,0,z,Math.atan2(cos,sin)), out = half+.80, foot = Math.max(base(0),level), top = s => lerp(base(s),foot,.5)+.03+.60*(1-(s/out)**2);
  /** One face of a stone, its corners [along, up, across] in a ring, which looks towards `way`. */
  function face(ring, way, tone, rough = 1, id = 'stone'+Math.floor(rand()*8)) {
    // The blocks were never cut well: every corner is a little off, and those that meet stay together.
    const off = ([s,y,t],k) => .13*rough*(vnoise(s*2.7+k*9.1+x,y*2.7+t*1.9+k*5.3,61+k)-.5);
    const p = ring.map(q=>at(q[0]+off(q,0),q[1]+.6*off(q,1),q[2]+off(q,2))), [u,v] = [1,3].map(k=>p[k].map((c,m)=>c-p[0][m])), toward = at.way(...way);
    let n = [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const long = Math.hypot(...n), uv = [[.03,.97],[.97,.97],[.97,.03],[.03,.03]].map(q=>spot(id,...q));
    if (long<1e-6) return;
    const back = n[0]*toward[0]+n[1]*toward[1]+n[2]*toward[2]<0;
    n = n.map(c=>(back ? -c : c)/long);
    e.solid.face(back ? p.reverse() : p,n,back ? uv.reverse() : uv,tint.map(c=>c*tone));
  }
  const shade = () => .66+.62*rand();
  // The arch: half an ellipse, whose feet stand in the banks.
  const R = half+.04, spring = level-.22, H = top(0)-.27-spring, on = (i,wider) => { const a = Math.PI*(1-i/RING); return [Math.cos(a)*(R+wider),spring+Math.sin(a)*(H+wider*.85)]; };
  const gone = i => broken && Math.abs(i-(RING-1)/2)<1.5, edge = [on(3,0)[0],on(RING-3,0)[0]];
  const holds = s => !broken || s<=edge[0] || s>=edge[1];
  for (let i=0;i<RING;i++) {
    if (gone(i)) continue;
    const [a,b] = [on(i,0),on(i+1,0)], [c,d] = [on(i,.24),on(i+1,.24)];
    face([[...a,-WIDE-.05],[...b,-WIDE-.05],[...b,WIDE+.05],[...a,WIDE+.05]],[0,-1,0],.8);
    for (const w of [-1,1]) {
      const far = w*(WIDE+.05), tone = 1.12*shade();
      face([[...a,far],[...b,far],[...d,far],[...c,far]],[0,0,w],tone); // the wedge stones stand out from the wall
      face([[...c,far],[...d,far],[...d,w*WIDE],[...c,w*WIDE]],[0,1,0],tone*1.1);
      // The wall above, down to the wedge stones: one course, or two where it is high.
      const high = [c,d].map(([s,y])=>[s,y,Math.max(y+.001,top(s)+LIP)]), courses = Math.max(high[0][2]-high[0][1],high[1][2]-high[1][1])>.42 ? 2 : 1;
      for (let n=0;n<courses;n++) { const h = (k,m) => lerp(high[k][1],high[k][2],m/courses); face([[high[0][0],h(0,n),w*WIDE],[high[1][0],h(1,n),w*WIDE],[high[1][0],h(1,n+1),w*WIDE],[high[0][0],h(0,n+1),w*WIDE]],[0,0,w],.86*shade()); }
    }
  }
  for (const end of [-1,1]) {
    const inner = end*(R+.24), outer = end*out;
    for (const w of [-1,1]) face([[inner,level-.45,w*WIDE],[outer,level-.45,w*WIDE],[outer,top(outer)+LIP,w*WIDE],[inner,top(inner)+LIP,w*WIDE]],[0,0,w],.86*shade());
  }
  if (broken) for (const [i,way] of [[3,1],[RING-3,-1]]) { // the stones that the hole laid bare
    const [a,c] = [on(i,0),on(i,.24)], s = way>0 ? edge[0] : edge[1];
    for (const [t0,t1] of [[-WIDE,-.42],[-.42,.35],[.35,WIDE]]) { const back = .07*rand(); face([[a[0]-way*back,a[1],t0],[a[0]-way*back*.5,a[1],t1],[s,top(s),t1],[s-way*.02,top(s),t0]],[way,0,0],.62*shade()); }
    for (const w of [-1,1]) face([[...a,w*WIDE],[...c,w*WIDE],[...c,w*(WIDE+.05)],[...a,w*(WIDE+.05)]],[way,0,0],.7);
    for (const w of [-1,1]) face([[...c,w*WIDE],[...a,w*WIDE],[s,top(s)+LIP,w*WIDE],[c[0],top(c[0])+LIP,w*WIDE]],[0,0,w],.86*shade()); // and the wall beside it
  }
  // The deck: rows of two or three flags.
  const rows = 11, inside = WIDE+.02; // under the walls as well, as a block of them is missing
  for (let j=0;j<rows;j++) {
    let s0 = lerp(-out,out,j/rows), s1 = lerp(-out,out,(j+1)/rows);
    if (broken) { if (s0>=edge[0] && s1<=edge[1]) continue; if (s0<edge[0] && s1>edge[0]) s1 = edge[0]; else if (s1>edge[1] && s0<edge[1]) s0 = edge[1]; }
    const cuts = j%2 ? [-inside,.10*(rand()-.5),inside] : [-inside,-.36+.12*rand(),.30+.12*rand(),inside];
    for (let k=1;k<cuts.length;k++) face([[s0,top(s0),cuts[k-1]],[s1,top(s1),cuts[k-1]],[s1,top(s1),cuts[k]],[s0,top(s0),cuts[k]]],[0,1,0],shade(),0); // these fit, or one could look through the joints
  }
  // A low wall on both sides, with a taller stone at each end. One of its blocks is missing.
  const blocks = 8;
  for (const w of [-1,1]) {
    const lost = 2+Math.floor(rand()*(blocks-4));
    for (let j=0;j<blocks;j++) {
      const last = !j || j===blocks-1, s0 = lerp(-out-.04,out+.04,j/blocks)+.012, s1 = lerp(-out-.04,out+.04,(j+1)/blocks)-.012;
      if (j===lost || !holds(s0) || !holds(s1)) continue;
      const tall = last ? .46+.10*rand() : .20+.16*rand(), thick = last ? .05 : .015*rand(), tone = shade(), a = w*(WIDE-WALL-thick), b = w*(WIDE+.02+thick), low = last ? -.35 : -.02;
      const p = (s,t,up) => [s,top(clamp(s,-out,out))+(up ? tall : low),t];
      face([p(s0,b,0),p(s1,b,0),p(s1,b,1),p(s0,b,1)],[0,0,w],tone);
      face([p(s0,a,0),p(s1,a,0),p(s1,a,1),p(s0,a,1)],[0,0,-w],tone*.94);
      face([p(s0,a,1),p(s1,a,1),p(s1,b,1),p(s0,b,1)],[0,1,0],tone*1.14);
      for (const [s,way] of [[s0,-1],[s1,1]]) face([p(s,a,0),p(s,b,0),p(s,b,1),p(s,a,1)],[way,0,0],tone*.9);
    }
  }
  return Object.assign((s,t) => Math.abs(s)<out && Math.abs(t)<WIDE ? top(s) : null,{edge,top});
}

/** Planks that lie on something: a bar with 10 triangles, as nobody sees it from below. */
const plank = (e,a,b,up,w,h,look) => e.solid.bar(a,b,up,w,h,{...look,ends:'edge',bow:0,hide:[0]});
const wooden = (rand,tint) => () => ({rand,tint:tint.map(v=>v*(.82+.36*rand()))});

/** An arch without its crown, and long planks over the hole, on two battens. No two are of the same length. */
function mended(e, bridge, level, rand, {stone,timber}) {
  const {x,z,sin,cos} = bridge, at = place(x,0,z,Math.atan2(cos,sin)), look = wooden(rand,timber), deck = arch(e,bridge,level,rand,stone,true), [from,to] = deck.edge;
  const y0 = deck.top(from-.12)+.05, y1 = deck.top(to+.12)+.05, y = s => lerp(y0,y1,(s-from)/(to-from));
  for (const s of [lerp(from,to,.27),lerp(from,to,.73)]) e.solid.bar(at(s,y(s)-.07,-.84),at(s+.08*(rand()-.5),y(s)-.07,.86),UP,.13,.09,{...look(),bow:0});
  for (let n=0;n<6;n++) {
    const t = (n-2.5)*.30+.03*(rand()-.5), lean = .08*(rand()-.5), a = from-.22-.26*rand(), b = to+.22+.26*rand();
    plank(e,at(a,y(a)-.012*rand(),t-lean),at(b,y(b)-.012*rand(),t+lean),UP,.265+.025*rand(),.05,look());
  }
  return (s,t) => { const under = deck(s,t); return under!==null && Math.abs(t)<.92 && s>from-.3 && s<to+.3 ? Math.max(y(s)+.02,s<=from || s>=to ? under : -9) : under; };
}

/** Planks on two beams, with a rail on both sides. */
function planks(e, {x,z,sin,cos,half,base}, level, rand, tint) {
  const at = place(x,0,z,Math.atan2(cos,sin)), look = wooden(rand,tint);
  const out = half+.62, top = s => Math.max(base(s),level+.05)+.07+.26*(1-(s/out)**2), wide = 1.06;
  for (const t of [-.72,.72]) for (const way of [-1,1]) e.solid.bar(at(way*(out+.12),top(way*out)-.17,t),at(0,top(0)-.15,t),UP,.17,.22,{...look(),bow:0});
  const count = Math.round(2*out/.31), gone = 2+Math.floor(rand()*(count-4)); // one plank has broken off
  for (let n=0;n<count;n++) {
    const s = -out+(n+.5)*2*out/count, turn = .07*(rand()-.5), y = top(s), half = wide+.13*(rand()-.3), up = at.way(-(top(s+.1)-top(s-.1))/.2,1,0);
    plank(e,at(s-turn,y-.025,-half),at(s+turn,y-.025,n===gone ? -.15-.25*rand() : half),up,2*out/count-.035*rand()-.012,.05,look());
  }
  // A rail on both sides, crooked with age.
  const posts = [-half-.38,0,half+.38];
  for (const way of [-1,1]) {
    const heads = posts.map(s=>at(s+.12*(rand()-.5),top(s)+.74+.08*rand(),way*(wide-.02+.10*rand())));
    posts.forEach((s,i)=>{ const h = heads[i]; e.solid.bar(at(s,s ? base(s)-.15 : top(s)-.24,way*(wide-.10)),[h[0],h[1]+.09,h[2]],at.way(1,0,0),.115,.115,{...look(),bow:0,hide:['a']}); });
    for (let i=0;i<2;i++) e.solid.bar(heads[i],heads[i+1],UP,.075,.095,{...look(),bow:0});
  }
  return (s,t) => Math.abs(s)<out && Math.abs(t)<wide ? top(s) : null;
}

/**
 * The bridges of `map.crossings`, or null if there are none. `at(x,z)` is the height of what one walks on there, or null beside them. Nothing grows
 * on the `cells`.
 */
export function dressCrossings(r, biome, seed) {
  const plans = r.view.map.crossings, level = r.water.position.y;
  if (!plans?.length) return null;
  const {timber,stone,glow} = TONES[biome.id];
  // What flows below lights what is close above it.
  const all = new Assembly({shade:([x,y,z])=>{ const v = r.gy(x,z)<level ? 1-smoothstep(y-level,.05,.50) : 0; return glow.map(g=>lerp(1,g,v)); }});
  const list = plans.map((plan,n)=>{
    const far = plan.half+REST, foot = [-far,far].map(s=>r.gy(plan.x+s*plan.sin,plan.z+s*plan.cos)), rand = mulberry32(seed+n*131), e = new Element();
    const bridge = {...plan, base:s=>lerp(foot[0],foot[1],clamp((s/far+1)/2,0,1))};
    const deck = plan.kind==='wood' ? planks(e,bridge,level,rand,timber) : plan.kind==='stone' ? arch(e,bridge,level,rand,stone,false) : mended(e,bridge,level,rand,{stone,timber});
    all.place('bridge',e,[0,0,0]);
    return {...bridge, deck, triangles:e.triangles};
  });
  return {
    cells:list.flatMap(bridge=>cellsOf(r.view.map,bridge,HALF+.35)),
    /** Puts them up under `root`, once their paint has dried. `dress` may change its material. */
    build(root, dress) {
      const group = new THREE.Group(), works = raise(r,all,group,dress);
      root.add(group);
      works.ready.then(stands=>{ if (stands) for (const mesh of works.levels[0]) {
        mesh.name = named('Buildings','bridges');
        if (list.some(({kind})=>!isReady(`scenery:bridge-${kind}`))) { mesh.material = missingMaterial(); mesh.userData.pink = true; }
      } });
      return works;
    },
    at(x,z) {
      for (const bridge of list) {
        const y = bridge.deck(...across(bridge,x,z));
        if (y!==null) return y>r.gy(x,z) ? y : null;
      }
      return null;
    },
    /** Stones that lie beside the ends, as {x, z, w}: too small to be in the way. */
    rubble() {
      const random = mulberry32(seed+61), stones = [];
      for (const {x,z,sin,cos,half} of list) for (const end of [-1,1]) for (const way of [-1,1]) for (let n=0;n<3;n++) {
        const s = end*(half+.05+(REST-.2)*random()), t = way*(HALF*(1.06+.12*random())+(n>1 ? .3*random() : 0));
        stones.push({x:x+s*sin+t*cos, z:z+s*cos-t*sin, w:n ? .07+.14*random() : .22+.1*random()});
      }
      return stones;
    },
    /** Whether a point is on a bridge or so close that a tree would stand in the way. */
    near:(x,z) => list.some(bridge=>{ const [s,t] = across(bridge,x,z); return Math.abs(s)<bridge.half+REST+1.2 && Math.abs(t)<HALF+.6; }),
  };
}
