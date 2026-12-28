// Bridges over lava and void, in three kinds: slabs of rock laid over boulders that stand in the river, planks on two beams, and broken slabs that
// somebody mended with planks. The rock is that of the biome's boulders and is drawn with them, see stones.js. The timber is that of the houses, as in
// mine.js, scorched or bleached by what flows below. crossings-plan.js says where they are.
import * as THREE from 'three';
import { mulberry32 } from '../../rng.js';
import { isReady } from '../status.js';
import { missingMaterial } from '../missing.js';
import { named } from '../draw-list.js';
import { Assembly, Element, UP } from '../buildings/kit.js';
import { drawnHeights } from '../ground.js';
import { stoneLevels } from './stones.js';
import { place, raise } from './mine.js';
import { HALF, REST, WALK, across, cellsOf } from './crossings-plan.js';

const {smoothstep, lerp} = THREE.MathUtils;
const FINE = 2; // the finest level of stones.js for slabs and piers: 70 triangles. They are plain shapes, and large
const STEP = .12; // m between the heights that are kept of the slabs
// The timber of each biome, and the light that its underside gets from the river.
const TIMBER = {ashlands:{tint:[.235,.222,.255], glow:[3.4,1.25,.45]}, void:{tint:[.24,.33,.60], glow:[1.9,.9,2.0]}};

/** Slabs and the boulders below them, as {x, y, z, w, h, d, yaw, pitch, tone, shape, pier} in the way of the stones of meadow.js. */
function rocks({x,z,sin,cos,half,kind,base}, level, rand) {
  const yaw = Math.atan2(sin,cos), list = [];
  const at = (s,t) => ({x:x+s*sin+t*cos, z:z+s*cos-t*sin});
  /** A slab from s0 to s1 along the bridge, whose top is y0 and y1 high at these ends. */
  function slab(s0,s1,y0,y1,wide) {
    const h = .27+.05*rand(), long = s1-s0, tilt = .035*(rand()-.5);
    list.push({...at((s0+s1)/2,.16*(rand()-.5)), y:(y0+y1)/2-.74*h, w:wide*(.96+.1*rand()), h, d:long*.64, yaw:yaw+.16*(rand()-.5), pitch:-Math.atan2(y1-y0,long)+tilt, tone:.78+.24*rand(), shape:1+list.length%2, least:FINE});
  }
  function pier(s,top) {
    for (const way of [-1,1]) {
      const w = .40+.09*rand(), h = (top-level+.28)/1.5;
      list.push({...at(s+.12*(rand()-.5),way*(.55+.1*rand())), y:top-.76*h, w, h, d:w*(.95+.2*rand()), yaw:rand()*6.28, tone:.62+.22*rand(), shape:1+list.length%2, least:FINE, pier:true});
    }
  }
  const out = half+.72, low = base(-out)+.05, high = base(out)+.05, middle = Math.max(base(0),level)+.40, off = half*.47;
  if (kind==='wood') return list;
  slab(-out,-off+.10,low,middle,1.52);
  if (kind==='stone') slab(-off-.08,off+.08,middle+.05,middle+.03,1.42);
  slab(off-.10,out,middle,high,1.55);
  for (const s of [-off,off]) pier(s,middle-.24);
  return list;
}

/** Planks that lie on something: a bar with 10 triangles, as nobody sees it from below. */
const plank = (e,a,b,up,w,h,look) => e.solid.bar(a,b,up,w,h,{...look,ends:'edge',bow:0,hide:[0]});

/** The timber of a bridge. Returns how high it lies at `s` along and `t` across, or -Infinity beside it. */
function timber(e, bridge, level, rand, tint) {
  const {x,z,sin,cos,half,kind,base} = bridge, at = place(x,0,z,Math.atan2(cos,sin)), look = () => ({rand,tint:tint.map(v=>v*(.82+.36*rand()))});
  if (kind==='mended') {
    // Long planks from one broken slab to the other, on two battens, no two of the same length.
    const off = half*.47, y = Math.max(base(0),level)+.47;
    for (const s of [-off*.62,off*.62]) e.solid.bar(at(s,y-.075,-.92),at(s+.08*(rand()-.5),y-.075,.95),UP,.13,.09,{...look(),bow:0});
    for (let n=0;n<6;n++) {
      const t = (n-2.5)*.31+.03*(rand()-.5), lean = .10*(rand()-.5);
      plank(e,at(-off-.30-.30*rand(),y-.012*rand(),t-lean),at(off+.30+.30*rand(),y-.012*rand(),t+lean),UP,.27+.03*rand(),.05,look());
    }
    return (s,t) => Math.abs(s)<off+.35 && Math.abs(t)<.92 ? y+.025 : -Infinity;
  }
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
  return (s,t) => Math.abs(s)<out && Math.abs(t)<wide ? top(s) : -Infinity;
}

/** The slabs as one geometry in the world, in the finest detail that is drawn. */
function merged(list, seed) {
  const pos = [], index = [], v = new THREE.Vector3(), obj = new THREE.Object3D();
  obj.rotation.order = 'YXZ';
  for (const s of list) {
    const geo = stoneLevels({seed:seed+s.shape,large:true})[FINE], first = pos.length/3, {position} = geo.attributes;
    obj.position.set(s.x,s.y,s.z); obj.rotation.set(s.pitch || 0,s.yaw,0); obj.scale.set(s.w,s.h,s.d); obj.updateMatrix();
    for (let i=0;i<position.count;i++) pos.push(...v.fromBufferAttribute(position,i).applyMatrix4(obj.matrix));
    for (const i of geo.index.array) index.push(first+i);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setIndex(index);
  return geo;
}

/**
 * The bridges of `map.crossings`, or null if there are none. meadow.js draws the `rocks` among its stones. `at(x,z)` is the height of what one
 * walks on there, or null beside them. Nothing grows on the `cells`.
 */
export function dressCrossings(r, biome, seed) {
  const plans = r.view.map.crossings, level = r.water.position.y;
  if (!plans?.length) return null;
  const group = new THREE.Group(), {tint,glow} = TIMBER[biome.id], pink = [], stone = [];
  // What flows below scorches the timber and lights it from there.
  const all = new Assembly({shade:([x,y,z])=>{ const v = r.gy(x,z)<level ? 1-smoothstep(y-level,.10,.42) : 0; return glow.map(g=>lerp(1,g,v)); }});
  const list = plans.map((plan,n)=>{
    const far = plan.half+REST, foot = [-far,far].map(s=>r.gy(plan.x+s*plan.sin,plan.z+s*plan.cos)), rand = mulberry32(seed+n*131);
    const bridge = {...plan, base:s=>lerp(foot[0],foot[1],THREE.MathUtils.clamp((s/far+1)/2,0,1))}, ready = isReady(`scenery:bridge-${plan.kind}`);
    const own = rocks(bridge,level,rand), e = new Element(), wood = plan.kind==='stone' ? () => -Infinity : timber(e,bridge,level,rand,tint);
    if (plan.kind!=='stone') all.place('bridge',e,[0,0,0]);
    // The heights of the slabs, on a grid along the bridge. A gap between two of them is as high as what is next to it.
    const L = Math.ceil(2*far/STEP)+1, W = Math.ceil(2*HALF/STEP)+1, spots = [];
    for (let j=0;j<L;j++) for (let i=0;i<W;i++) { const s = j*STEP-far, t = i*STEP-HALF; spots.push([plan.x+s*plan.sin+t*plan.cos,plan.z+s*plan.cos-t*plan.sin]); }
    const body = merged(own.filter(s=>!s.pier),seed), high = drawnHeights(body,spots);
    high.forEach((_,k)=>{ high[k] = Math.max(high[k],wood((k/W|0)*STEP-far,k%W*STEP-HALF)); });
    for (let j=1;j<L-1;j++) for (let i=0;i<W;i++) { const k = j*W+i, t = i*STEP-HALF; if (high[k]===-Infinity && Math.abs(t)<WALK+.2 && Math.abs(j*STEP-far)<plan.half+.3) high[k] = Math.max(high[k-W],high[k+W],i ? high[k-1] : -Infinity,i<W-1 ? high[k+1] : -Infinity); }
    if (ready) stone.push(...own);
    else pink.push(body);
    return {...bridge, high, L, W, far};
  });
  if (pink.length) { const mat = missingMaterial(); for (const geo of pink) { geo.computeVertexNormals(); const mesh = new THREE.Mesh(geo,mat); mesh.name = named('Stones','bridges'); mesh.userData.pink = true; group.add(mesh); } }
  return {
    group, rocks:stone, cells:list.flatMap(bridge=>cellsOf(r.view.map,bridge,HALF+.35)),
    /** Puts up the timber, whose paint may still have to dry. `dress` may change its material. */
    build(dress) {
      if (!all.parts.size) return null;
      const works = raise(r,all,group,dress);
      works.ready.then(stands=>{ if (stands) for (const mesh of works.levels[0]) {
        mesh.name = named('Timber','bridges');
        if (list.some(({kind})=>kind!=='stone' && !isReady(`scenery:bridge-${kind}`))) { mesh.material = missingMaterial(); mesh.userData.pink = true; }
      } });
      return works;
    },
    at(x,z) {
      for (const {far,L,W,high,...bridge} of list) {
        const [s,t] = across(bridge,x,z), j = Math.round((s+far)/STEP), i = Math.round((t+HALF)/STEP);
        if (j<0 || i<0 || j>=L || i>=W) continue;
        const y = high[j*W+i];
        return y>r.gy(x,z) ? y : null;
      }
      return null;
    },
    /** Stones that lie beside the ends, as {x, z, w}: too small to be in the way. */
    rubble() {
      const random = mulberry32(seed+61), stones = [];
      for (const {x,z,sin,cos,half} of list) for (const end of [-1,1]) for (const way of [-1,1]) for (let n=0;n<3;n++) {
        const s = end*(half+.05+(REST-.2)*random()), t = way*(HALF*(1.04+.12*random())+(n>1 ? .3*random() : 0));
        stones.push({x:x+s*sin+t*cos, z:z+s*cos-t*sin, w:n ? .07+.14*random() : .22+.1*random()});
      }
      return stones;
    },
    /** Whether a point is on a bridge or so close that a tree would stand in the way. */
    near:(x,z) => list.some(bridge=>{ const [s,t] = across(bridge,x,z); return Math.abs(s)<bridge.half+REST+1.2 && Math.abs(t)<HALF+.6; }),
  };
}
