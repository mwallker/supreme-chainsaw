// What pours over a cliff: water, which can freeze, lava, sand or the matter of the void. A stream lies in a bed on the hill, goes over the lip
// as a sheet and lands in a pool or on a heap. falls-plan.js says where. `shapeFalls` makes room for it in the ground before the mesh of the
// ground is built, and `dressFalls` draws it. meadow.js calls that for any map whose scenery has `falls`.
import * as THREE from 'three';
import { FALL, GROUP } from '../enums.js';
import { mulberry32 } from '../../rng.js';
import { isReady } from '../status.js';
import { missingMaterial } from '../missing.js';
import { named } from '../draw-list.js';
import { breeze } from './wind.js';
import { strandTile, waveTile } from './water-maps.js';
import { clearArc, needed } from './falls-plan.js';
import { sheetVertex, sheetHead, sheetColours, sheetNormal, splashVertex, splashHead, splashColours, sprayVertexHead, sprayPlace, sprayHead, sprayColours, iceHead, iceColours, nearFallVertex, nearFallHead, nearFallShade } from '../shaders/waterfalls.glsl.js';

const {smoothstep, lerp} = THREE.MathUtils;

/**
 * How each kind moves and what comes with it. `start` is its speed at the lip in m/s, `pull` how fast it gets faster: far less than in nature, or
 * lava would look thin and water would only flicker. It keeps `clear` metres off the rock, and its middle stands out by `bulge`. `splash` is the
 * size of what it does to the place where it lands, `puffs` and `drops` how many there are of them, `flying` the drops and `shreds` the torn water that leave it on
 * the way, `glow` the light it throws on the rock and how many metres to each side of the middle that comes from, and
 * `wet` how much darker that gets.
 * `body` gives it depth, so that it is no flat sheet from the side: `count` round strands, `half` as wide as the first to the second number and `thick`
 * times as deep. Those at the flanks are thrown out as far as the first number of `throwing` says, and those in the middle as far as the second. Along
 * them run `lumps`, so many metres high and so many radians in a second. With a `core` there are
 * no strands but one folded body as wide as the lip, so many metres deep both ways.
 */
const KINDS = {
  water:{key:'scenery:waterfall', start:1, pull:4.8, clear:.10, bulge:.06, fill:.22, splash:null, puffs:38, drops:80, flying:90, shreds:34, glow:null, wet:.5,
    body:{count:10, half:[.08,.20], throwing:[.34,1.52], thick:.85, lumps:[.035,12], trickles:4}},
  lava:{key:'scenery:lavafall', start:.5, pull:.85, clear:.15, bulge:.17, fill:.24, splash:null, puffs:9, drops:26, glow:[3.1,.66,.11,.55], wet:.35,
    body:{core:.25, lumps:[.045,4.5]}},
  sand:{key:'scenery:sandfall', start:.95, pull:5, clear:.17, bulge:.07, fill:.3, splash:[1.9,1.9], puffs:26, drops:0, glow:null, wet:0,
    body:{count:9, half:[.10,.22], throwing:[.50,1.32], thick:.75, lumps:[.02,10]}},
  void:{key:'scenery:voidfall', start:.7, pull:2.2, clear:.2, bulge:.12, fill:.24, splash:[1.6,1.35], puffs:16, drops:34, glow:[.75,.2,1.5,0], wet:.45,
    body:{count:6, half:[.09,.20], throwing:[.45,1.45], thick:.9, lumps:[.05,5.5]}},
};
const LIP = .64, FOOT = .3; // half the width of the sheet at the lip, and how much of it is added on the way down
const STEP = .1; // metres between the points of the stream
/**
 * The levels of detail, by how many pixels high the fall is on the screen. A shape leaves out what changes it by less than `slack` metres, which is one or two
 * pixels at the upper end of each level. `lumps` is how far these still bulge, as they need rows to run along, and `spray` the part of its drops that is left.
 */
const DETAIL = [{from:380, slack:.004, lumps:1, spray:1}, {from:130, slack:.010, lumps:.6, spray:.5}, {from:0, slack:.030, lumps:0, spray:0}], CALM = 1.08;
/** The level for a fall `pixels` high; `was` is its level until now, which it leaves a little later, or it would flicker. */
export const fallLevel = (pixels, was = -1) => DETAIL.findIndex(({from},i)=>pixels*(i===was ? CALM : 1)>=from);

function heightAt({S,NX,NZ,h},x,z) {
  const u = Math.max(0,Math.min(NX-1.001,x/S)), v = Math.max(0,Math.min(NZ-1.001,z/S)), i = Math.floor(u), j = Math.floor(v), s = u-i, t = v-j, k = j*NX+i;
  return (h[k]*(1-s)+h[k+1]*s)*(1-t)+(h[k+NX]*(1-s)+h[k+NX+1]*s)*t;
}

/**
 * Digs the bed of the stream into a lattice of heights, down to the lip where the rock breaks off, and piles up the heap of a sandfall. Returns what
 * dressFalls needs: the plan with its `points`, each {x, z, s, ax, az, bed}: how far from the spring, which way is across, and the floor.
 */
export function shapeFalls(lat, falls) {
  const {S,NX,NZ,h} = lat, curve = new THREE.CatmullRomCurve3(falls.stream.map(({x,z})=>new THREE.Vector3(x,0,z)),false,'centripetal');
  const length = curve.getLength(), count = Math.ceil(length/STEP), points = [];
  let bed = Infinity, before = Infinity;
  for (let i=0;i<=count;i++) {
    const {x,z} = curve.getPointAt(i/count), way = curve.getTangentAt(i/count), s = length*i/count, ground = heightAt(lat,x,z);
    if (s>length*.6 && before-ground>.12) break; // here the rock ends
    before = ground;
    bed = Math.min(bed-.004,ground-.26-.24*smoothstep(s,0,1.5)); // it never runs uphill, and rises in a basin of its own
    points.push({x,z,s,ax:way.z,az:-way.x,bed});
  }
  for (let j=0;j<NZ;j++) for (let i=0;i<NX;i++) {
    const x = i*S, z = j*S;
    let near = 1.15, floor = 0;
    for (const p of points) { const far = Math.hypot(p.x-x,p.z-z); if (far<near) { near = far; floor = p.bed; } }
    if (near<1.15) h[j*NX+i] = Math.min(h[j*NX+i],floor+.64*smoothstep(near,.36,1.15));
  }
  const {heap,foot} = falls;
  if (heap) {
    const ground = heightAt(lat,foot.x,foot.z);
    for (let j=0;j<NZ;j++) for (let i=0;i<NX;i++) {
      const far = Math.hypot(i*S-foot.x,j*S-foot.z)/heap.wide;
      if (far<1) h[j*NX+i] = Math.max(h[j*NX+i],ground+heap.high*(1-far)**1.25);
    }
  }
  return {...falls,points};
}

/** The path of everything that falls: where it is after a part of its time, held off the rock. */
function flight(r, {points,heap,foot}, {start,pull,clear,fill}) {
  const lip = points.at(-1), top = lip.bed+fill, level = r.water.position.y, end = heap ? r.gy(foot.x,foot.z)+.03 : level-.03, high = top-end;
  const sink = .2, time = (Math.sqrt(sink*sink+2*pull*high)-sink)/pull, REACH = 3, BACK = .4, EACH = .05;
  const rock = new Map();
  /** How far in front of the lip the rock still reaches as high as `y`, `across` metres beside the middle. */
  function rockAt(across,y) {
    const key = Math.round(across*50);
    if (!rock.has(key)) rock.set(key,Float32Array.from({length:Math.round((REACH+BACK)/EACH)+1},(_,k)=>r.gy(lip.x+across,lip.z-BACK+k*EACH)));
    const list = rock.get(key);
    y = Math.max(y,Math.min(...list)+.002);
    const k = list.findIndex(h=>h<=y); // the first place that is lower: beyond the pool the ground rises again
    return !k ? -BACK : (k-1+(list[k-1]-y)/Math.max(.001,list[k-1]-list[k]))*EACH-BACK;
  }
  const path = {lip, top, end, time,
    halfAt:u=>LIP+FOOT*u**.7,
    /** Height and distance from the lip at a time from 0 to 1, for a strand `across` metres beside the middle. */
    at(u,across,off = clear) {
      const t = time*u, y = Math.max(end,top-sink*t-pull*t*t/2);
      return {y, out:Math.max(start*t,rockAt(across,y)+off*Math.min(1,u*5)), rock:rockAt(across,y), drop:(top-y)/high};
    }};
  const rows = Array.from({length:23},(_,j)=>j/22);
  path.ledge = clearArc(rows.map(u=>start*time*u),rows.map(u=>path.at(u,0).out)).at(-1)-start*time; // how far rock below the lip puts off the middle of it
  return path;
}

/**
 * Collects triangles, for all levels of detail at once: these share the points, and each has its own part of the index. `run` of a corner is
 * {t, tau, drop, across}: from edge to edge as -1 to 1, seconds on the way, how far down it is as 0 to 1, and metres from the middle. `front` is 0 for what
 * lies on the rock and up to 1 for what stands in front of that, or the number of a strand of water, and `depth` how deep a stream is, in metres. `pace` is how
 * many metres a second counts for when it is decided what can be left out, as patterns follow the seconds.
 */
class Shape {
  position = []; run = []; layer = []; levels = DETAIL.map(()=>[]);
  constructor(pace = 0) { this.pace = pace; }
  point(x,y,z,run,front,depth = 1) { this.position.push(x,y,z); if (run) { this.run.push(...run); this.layer.push(front,depth); } return this.position.length/3-1; }
  /** Joins rows of points of the same length, with as few of them as each level needs. `columns` says for each level which to take; `ease` is how much more slack there is. */
  weave(rows, {columns, ease = 1} = {}) {
    const at = k => [...this.position.slice(k*3,k*3+3),(this.run[k*4+1] || 0)*this.pace,(this.layer[k*2+1] || 0)*.25];
    const spots = rows.map(row=>row.map(at)), lines = spots.map(row=>row.flat()), across = rows[0].map((_,i)=>spots.flatMap(row=>row[i]));
    DETAIL.forEach(({slack},level)=>{
      const cols = columns ? columns[level] : needed(across,slack*ease,5), index = this.levels[level];
      const taken = needed(lines,slack*ease,5).map(j=>rows[j]);
      for (let j=1;j<taken.length;j++) for (let i=1;i<cols.length;i++) {
        const [a,b,c,d] = [taken[j-1][cols[i-1]],taken[j-1][cols[i]],taken[j][cols[i-1]],taken[j][cols[i]]];
        if (this.#apart(a,b)) index.push(a,c,b);
        if (this.#apart(c,d)) index.push(b,c,d);
      }
    });
  }
  #apart(a,b) { return [0,1,2].some(k=>this.position[a*3+k]!==this.position[b*3+k]); }
  geometry() {
    const geo = new THREE.BufferGeometry();
    for (const [name,size] of [['position',3],['run',4],['layer',2]]) if (this[name].length) geo.setAttribute(name,new THREE.Float32BufferAttribute(this[name],size));
    geo.setIndex(this.levels[0]); // it has all points of the others
    geo.computeVertexNormals();
    let start = 0;
    geo.userData.levels = this.levels.map(({length:count})=>{ start += count; return {start:start-count, count}; });
    geo.setIndex(this.levels.flat());
    geo.setDrawRange(0,this.levels[0].length);
    return geo;
  }
}

/** How high a stream stands above its bed, and how far to each side its surface goes: under the ground along the banks, but not at the lip, where it would hang beside the rock. */
const surfaceOf = (points,fill) => p => ({y:p.bed+lerp(.17,fill,smoothstep(p.s,0,1.4)), wide:lerp(.98,LIP+.22,smoothstep(p.s,0,1.3))-.22*smoothstep(p.s,points.at(-1).s-.6,points.at(-1).s)});

/**
 * The stream on the hill, for dressRiver: it is a part of the river, with the same paint, depth and current. `at` tells how high it stands at a place and
 * where it flows to in m/s, how many metres from the spring that is and how many beside the middle, or null beside the stream. `banks` are places at the edge of the water with the way to it.
 */
function brook(r, {points}, {fill,start}) {
  const surface = surfaceOf(points,fill), end = points.at(-1), position = [], index = [], rows = points.filter((_,i)=>i%3===0 || i===points.length-1), banks = [];
  const first = rows[0], source = surface(first);
  // It goes on round behind the spring, under the ground there, or it would end in the open with a straight edge.
  const all = [...[.94,.8,.55,.28].map(back=>({x:first.x+first.az*back, z:first.z-first.ax*back, ax:first.ax, az:first.az, y:source.y, wide:Math.sqrt(source.wide**2-back**2)})), ...points.map(p=>({...p,...surface(p)}))];
  // It is level from side to side, and the paint goes by the place alone, so two points make a row.
  const lines = all.map(({x,y,z,ax,az,wide})=>[x-ax*wide,y,z-az*wide,x+ax*wide,y,z+az*wide]);
  needed(lines,.015).forEach((k,j)=>{ position.push(...lines[k]); if (j) index.push(j*2-2,j*2,j*2-1,j*2-1,j*2,j*2+1); });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(position.map((_,k)=>+(k%3===1)),3));
  geometry.setIndex(index);
  for (const p of rows) if (p.s>.9 && p.s<end.s-.5) for (const side of [-1,1]) {
    const {y} = surface(p);
    let far = .3;
    while (far<1.1 && r.gy(p.x+p.ax*side*far,p.z+p.az*side*far)<y) far += .03;
    banks.push({x:p.x+p.ax*side*far, z:p.z+p.az*side*far, nx:-p.ax*side, nz:-p.az*side, y});
  }
  const [x0,x1,z0,z1] = [Math.min(...points.map(p=>p.x))-1.2,Math.max(...points.map(p=>p.x))+1.2,Math.min(...points.map(p=>p.z))-1.2,end.z+.1];
  return {geometry, banks, at(x,z) {
    if (x<x0 || x>x1 || z<z0 || z>z1) return null;
    let near = 1.2, best = null;
    for (const p of points) { const far = Math.hypot(p.x-x,p.z-z); if (far<near) { near = far; best = p; } }
    if (!best || (best===end && (x-end.x)*-end.az+(z-end.z)*end.ax>.06)) return null;
    const fast = start*lerp(.35,.75,smoothstep(best.s/end.s,.2,1))*(1-.6*smoothstep(near,.2,.75)), dx = x-best.x, dz = z-best.z;
    return {y:surface(best).y, vx:-best.az*fast, vz:best.ax*fast, lip:end.s-best.s, s:best.s-dx*best.az+dz*best.ax, side:dx*best.ax+dz*best.az};
  }};
}

/** The stream as a ribbon of the sheet: rows of points from edge to edge. */
function stream(r, shape, points, surface, across, clock, lift = 0) {
  return points.map(p=>{
    const {y,wide} = surface(p);
    return across.map(t=>{ const x = p.x+p.ax*t*wide, z = p.z+p.az*t*wide; return shape.point(x,y+lift,z,[t,clock(p),0,t*wide],0,Math.max(0,y-r.gy(x,z))); });
  });
}

const paceOf = path => .12*(path.top-path.end)/path.time;

/** The thin sheet that goes over the lip, and in front of it the body of the fall. It begins on top of the stream just before the lip; sand has no river, and so the whole stream is in here. */
function sheets(r, falls, kind, path) {
  const shape = new Shape(paceOf(path)), surface = surfaceOf(falls.points,kind.fill), from = falls.heap ? 0 : falls.points.at(-1).s-.55, points = falls.points.filter(p=>p.s>=from), cols = 14, rows = 24;
  const across = Array.from({length:cols+1},(_,i)=>i/cols*2-1);
  // The stream speeds up towards the lip. Both parts go on with the same clock.
  const times = new Map();
  let tau = 0;
  for (const p of points) { times.set(p,tau); tau += STEP/lerp(.45,1,smoothstep(p.s/points.at(-1).s,.2,1))/kind.start; }
  tau = times.get(points.at(-1));
  trickles(r,shape,path,kind.body.trickles,tau,falls.seed); // first, as the fall hides them
  const lines = stream(r,shape,points,surface,across,p=>times.get(p),falls.heap ? 0 : .012);
  const slim = kind.body.core ? 0 : .2; // it stays behind the strands, but lies on a core
  const spots = Array.from({length:rows},(_,j)=>across.map(t=>path.at((j+1)/rows,t*path.halfAt((j+1)/rows))));
  const arcs = across.map((_,i)=>clearArc(spots.map((_,j)=>kind.start*path.time*(j+1)/rows),spots.map(row=>row[i].out)));
  spots.forEach((row,j)=>{
    const u = (j+1)/rows, half = path.halfAt(u);
    let outs = arcs.map(arc=>arc[j]);
    for (let round=0;round<3;round++) outs = outs.map((v,i)=>Math.max(row[i].rock+.09*Math.min(1,u*5),(v*2+(outs[i-1] ?? v)+(outs[i+1] ?? v))/4));
    lines.push(across.map((t,i)=>shape.point(path.lip.x+t*half*(1-slim*smoothstep(u,0,.6)),row[i].y,path.lip.z+outs[i]+(1-t*t)*kind.bulge*smoothstep(u,0,.35),[t,tau+u*path.time,row[i].drop,t*half],0)));
  });
  shape.weave(lines);
  strands(shape,path,kind,tau,falls.seed);
  return Object.assign(shape.geometry(),{lipAt:tau});
}

/** How far the rock really reaches out in front of the lip, with all that is carved into it: `(across, y)` to metres, or null where there is none. */
function carvedFace(r, lip) {
  const {position} = r.terrain.geometry.attributes, index = r.terrain.geometry.index, near = [], at = n => index ? index.getX(n) : n;
  for (let n=0,count=index ? index.count : position.count;n<count;n+=3) {
    const t = [0,1,2].map(k=>{ const v = at(n+k); return [position.getX(v)-lip.x,position.getY(v),position.getZ(v)-lip.z]; });
    if (t.some(p=>Math.abs(p[0])<1.5 && p[2]>-1 && p[2]<2.5)) near.push(t);
  }
  return (x,y) => {
    let out = null;
    for (const [a,b,c] of near) {
      const area = (b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]);
      if (Math.abs(area)<1e-7) continue;
      const s = ((x-a[0])*(c[1]-a[1])-(c[0]-a[0])*(y-a[1]))/area, t = ((b[0]-a[0])*(y-a[1])-(x-a[0])*(b[1]-a[1]))/area;
      if (s<0 || t<0 || s+t>1) continue;
      const z = a[2]+s*(b[2]-a[2])+t*(c[2]-a[2]);
      if (z<2 && (out===null || z>out)) out = z;
    }
    return out;
  };
}

// The corners of a round strand, from one side of its back over the front to the other: 7 of them, and from further away 5 that are as wide.
const ROUND = [[0,1,2,3,4,5,6],[1,2,3,4,5],[1,2,3,4,5]];

/**
 * What falls is a bundle of round strands, each with a throw of its own: the stream is fastest in its middle, so that is where they fly furthest, and
 * the fall bows out. They start at different depths of the stream. What is at the back comes first.
 */
function strands(shape, path, kind, tau, seed) {
  const {count = 0,half:[least,most] = [],throwing:[flank,middle] = [],thick,core} = kind.body, random = mulberry32(seed+31), rows = 22, list = [];
  for (let n=0;n<count;n++) {
    const far = (n+.2+.6*random())/count*2-1;
    list.push({x:far*LIP*.9, half:lerp(least,most,random()**1.3), throwing:lerp(middle,flank,far*far)*(.80+.40*random()), drift:(random()-.5)*.16, low:.02+.10*random()});
  }
  list.sort((a,b)=>a.throwing-b.throwing);
  if (core) list.push({x:0, throwing:1, drift:0});
  // A ring of points across the flow, from the back over one side, the front and the other side. `run` has the way round it, or patterns would be
  // smeared along the sides. Its back is left out: that looks at the rock. `up` and `out` are where its front looks: that is up at the lip and then more and more outwards.
  const ring = (sides,x,y,z,up,out,wide,deep,clock,drop,layer,folds,front) => Array.from({length:sides*.75+1},(_,i)=>{
    const a = (i/sides+.125)*Math.PI*2, far = 1+folds*(.6*Math.sin(a*5+seed+1.4*drop)+.4*Math.sin(a*8-seed*2+2.6*drop));
    return shape.point(path.lip.x+x-Math.sin(a)*wide*(far+1)/2,y-up*Math.cos(a)*deep*far,path.lip.z+z-out*Math.cos(a)*deep*far,[0,clock,drop,(a-Math.PI)*(wide+deep)/2],layer,front);
  });
  list.forEach((strand,n)=>{
    const sides = core ? 40 : 8, ahead = kind.start*strand.throwing;
    const spots = Array.from({length:rows+1},(_,j)=>{
      const u = j/rows, x = strand.x*(1+.30*u**.8)+strand.drift*u, swell = smoothstep(u,0,.3), down = .2+kind.pull*path.time*u, fast = Math.hypot(ahead,down), up = ahead/fast, out = down/fast;
      const wide = core ? path.halfAt(u)*(.98-.12*u) : strand.half*(.70+.70*u), deep = core ? core*(.25+.75*swell-.2*u) : wide*thick;
      // It begins under the surface of the stream, and swells out of it.
      return {u, x, up, out, wide, deep, at:path.at(u,x), under:core ? deep*(1-swell)+.015 : (deep+strand.low)*(1-u)**2};
    });
    const arc = clearArc(spots.map(({u,out,under})=>ahead*path.time*u-out*under-(core ? 0 : .12*(1-u))),spots.map(({u,out,deep,at})=>at.rock+kind.clear*.5*Math.min(1,u*5)+deep*.6*out));
    const lines = spots.map(({u,x,up,out,wide,deep,at,under},j)=>ring(sides,x,at.y-up*under,arc[j],up,out,wide,deep,tau+u*path.time,at.drop,1+n,core ? .42*smoothstep(u,.05,.6) : 0,lerp(.3,1,n/Math.max(1,list.length-1))));
    // A core is bent round the lip: its flanks hang back.
    if (core) lines.forEach((line,j)=>line.forEach(k=>{ const off = (shape.position[k*3]-path.lip.x)/path.halfAt(j/rows); shape.position[k*3+2] -= .30*off*off*j/rows; }));
    shape.weave(lines,core ? {} : {columns:ROUND});
  });
}

/** Thin runs of water down the rock beside the fall. */
function trickles(r, shape, path, count, tau, seed) {
  if (!count) return;
  const random = mulberry32(seed+32), rows = 44;
  const face = carvedFace(r,path.lip);
  for (let n=0;n<count;n++) {
    const side = n%2 ? 1 : -1, x = side*(LIP+.10+.22*random()), half = .022+.030*random(), drift = side*.10*random(), from = .04+.25*random();
    // Down the rock as it is carved, but never into its cracks, and only as far as it is steep.
    const spots = [];
    for (let j=0;j<=rows;j++) {
      const u = from+(1-from)*j/rows, px = x*(1+.18*u)+drift*u+.05*Math.sin(u*9+n*2), at = path.at(u,px), out = [-.07,0,.07].map(d=>face(px+d,at.y)).filter(z=>z!==null);
      if (!out.length) { if (spots.length) break; continue; }
      const last = spots.at(-1), z = Math.max(...out,last?.z ?? -1); // under an overhang it falls, and does not run back in
      if (last && z-last.z>1.2*(last.y-at.y)+.02) break;
      spots.push({u,px,z,y:at.y,drop:at.drop});
    }
    for (let round=0;round<4;round++) spots.forEach((p,j)=>{ p.z = Math.max(p.z,((spots[j-1] ?? p).z+(spots[j+1] ?? p).z)/2); });
    if (spots.length<4) continue;
    shape.weave(spots.map((p,j)=>{
      const wide = half*Math.min(1,j/3,(spots.length-1-j)/6)*(1+.35*Math.sin(j*.9+n*3));
      return [-1,0,1].map(t=>shape.point(path.lip.x+p.px+t*wide,p.y,path.lip.z+p.z+.02+.012*(1-t*t),[t,tau+p.u*path.time,p.drop,t*wide],-1-n));
    }));
  }
}

/** A frozen fall: a sheet over the rock and in front of it icicles, of which the ones in the middle have grown down to the pool. */
function icicles(r, falls, kind, path, seed) {
  const shape = new Shape(), random = mulberry32(seed+71), sides = 6, cols = 22, rows = 14, whole = [0,1,2,3,4,5,0], half = [3,4,5,0,3]; // half of one has its round front and a flat back
  const across = Array.from({length:cols+1},(_,i)=>i/cols*2-1), lines = stream(r,shape,falls.points.slice(-3),surfaceOf(falls.points,kind.fill),across,p=>p.s,-.05); // out from under the ice of the stream
  const flute = t => .07*Math.abs(Math.sin(t*9.3+1))+.05*Math.abs(Math.sin(t*17+.4));
  for (let j=1;j<=rows;j++) {
    const u = (j/rows)**.6, wide = path.halfAt(u)*1.05;
    lines.push(across.map(t=>{ const {y,rock,drop} = path.at(u,t*wide,.1), sunk = .12*Math.abs(t)**5; return shape.point(path.lip.x+t*wide,y,path.lip.z+Math.max(0,rock+.10-2*sunk)+flute(t)*Math.min(1,u*2.5)*(1-t*t),[t,y,drop,t*wide],0); }));
  }
  shape.weave(lines);
  const many = 27;
  for (let i=0;i<many;i++) {
    const t = Math.max(-1.04,Math.min(1.04,(i+.15+.7*random())/many*2.1-1.05)), down = random()>.42+.6*t*t, long = down ? 1 : .2+.55*random()*(1.2-Math.abs(t)), thick = (down ? .085+.075*random() : .04+.05*random()), off = (down ? .11 : .20)+.13*random()*(1-t*t), turn = random()*6, bumps = 2+3*random();
    const steps = Math.max(4,Math.round(17*long)), rings = [];
    let out = 0;
    for (let k=0;k<=steps;k++) {
      const far = k/steps, drop = .02+far*long*.98, y = lerp(path.top-.04,path.end,drop), u = Math.sqrt(drop), x = t*path.halfAt(u);
      const at = path.at(u,x); // the rock beside this height
      out = Math.max(out,at.rock+off*Math.min(1,drop*6),0);
      const wide = thick*(down ? .8+.22*Math.sin(far*bumps*4+turn)+.9*smoothstep(far,.82,1)**2 : (1-far**1.3)*(1+.18*Math.sin(far*bumps*5+turn)))*Math.min(1,.45+far*5);
      rings.push(Array.from({length:sides},(_,n)=>{ const a = -n/sides*Math.PI*2; return shape.point(path.lip.x+x+Math.cos(a)*wide,y,path.lip.z+out+Math.sin(a)*wide,[t,y,drop,x+Math.cos(a)*wide],.5+.5*Math.min(1,off*4)); }));
    }
    shape.weave(rings,{columns:[whole,half,half], ease:1.5});
  }
  // What splashed has frozen into low mounds round the foot.
  for (let i=0;i<8;i++) {
    const far = (i+.2+.6*random())/8*2-1, x = path.lip.x+far*path.halfAt(1)*.92, z = path.lip.z+Math.min(path.at(1,x-path.lip.x).rock,path.at(1,0).rock+.12)+.16+.2*random(), wide = .13+.13*random(), high = .05+.07*random(), turn = random()*6, rings = [], round = 12;
    for (let k=0;k<=5;k++) rings.push(Array.from({length:round},(_,n)=>{
      const g = -n/round*Math.PI*2, w = wide*Math.sin(k/5*Math.PI/2+.01)*(1+.16*Math.sin(g*2+turn)+.09*Math.sin(g*5+turn*3));
      return shape.point(x+Math.cos(g)*w*1.25,path.end-.03+high*Math.cos(k/5*Math.PI/2)**.8,z+Math.sin(g)*w,[far,z,1,x-path.lip.x+Math.cos(g)*w],.5);
    }));
    shape.weave(rings,{columns:[1,2,3].map(step=>Array.from({length:round/step+1},(_,n)=>n*step%round)), ease:2});
  }
  return shape.geometry();
}

/** A round patch where it lands: foam on the water, or sand sliding down a heap. `around` has metres from the middle. */
function patch(r, {x,z}, [wide,deep], lies) {
  const shape = new Shape(), rings = 9, spokes = 36;
  shape.weave(Array.from({length:rings+1},(_,j)=>Array.from({length:spokes+1},(_,i)=>{
    const a = -i/spokes*Math.PI*2, far = (j/rings)**1.2, px = x+Math.cos(a)*far*wide, pz = z+Math.sin(a)*far*deep;
    return shape.point(px,lies(px,pz),pz);
  })),{ease:3});
  return shape.geometry();
}

/** Quads that face the camera: `own` has four numbers of each from 0 to 1, and `sort` 0 for a puff, 1 for a drop, and for what is on its way down 2 if it is a
 * drop and 3 if it is a shred of water. The drops come last, as they are the first that nobody misses. `reach` is a sphere round all of it. */
function spray([puffs,drops,flying,shreds], seed, reach) {
  const geo = new THREE.InstancedBufferGeometry(), random = mulberry32(seed+97), count = puffs+drops+flying+shreds, large = puffs+shreds;
  geo.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  geo.setAttribute('normal',new THREE.Float32BufferAttribute([0,1,0,0,1,0,0,1,0,0,1,0],3));
  geo.setIndex([0,1,2,0,2,3]);
  geo.setAttribute('own',new THREE.InstancedBufferAttribute(Float32Array.from({length:count*4},()=>random()),4));
  geo.setAttribute('sort',new THREE.InstancedBufferAttribute(Float32Array.from({length:count},(_,i)=>i<puffs ? 0 : i<large ? 3 : (i-large)*flying%(drops+flying)<flying ? 2 : 1),1));
  geo.userData.counts = DETAIL.map(({spray:share})=>Math.round(large+share*(drops+flying)));
  geo.instanceCount = count;
  geo.boundingSphere = reach;
  return geo;
}

/**
 * Draws a fall that shapeFalls has made room for. `look` is the palette of the biome and `water` what waterLook tells of its water. Returns
 * - `landing`: where water or lava comes down, for the painter of the river, as {x, z, half},
 * - `rocks`: stones that belong to it, as {x, z, w, tone}, round the spring, at the lip and in the pool, broken from the cliff,
 * - `covers(x,z)`: where it leaves no room for plants,
 * - `shade(material)`: wets the rock behind it, or throws its light on it,
 * - `update({frozen, camera})`, to call in every frame, and `dispose()`.
 */
export function dressFalls(r, falls, {look, water}) {
  const kind = KINDS[falls.kind], ready = isReady(kind.key), icy = isReady('scenery:icefall'), path = flight(r,falls,kind), {lip} = path, {points,seed} = falls;
  const group = new THREE.Group(), pink = missingMaterial({side:THREE.DoubleSide}), land = {x:lip.x, z:lip.z+kind.start*path.time+path.ledge+kind.bulge*.6};
  const level = r.water.position.y, middle = new THREE.Vector3(land.x,(path.top+path.end)/2,(lip.z+land.z)/2);
  group.name = named(GROUP.WATER,falls.kind+'fall');
  r.scene.add(group);
  const paint = {}; // the colours that a kind takes from the palette
  if (falls.kind===FALL.WATER) Object.assign(paint,water,{strandTile:{value:strandTile(r.lowPower)}});
  if (falls.kind===FALL.LAVA) paint.waveTile = {value:waveTile(r.lowPower)};
  if (falls.kind===FALL.SAND) { const {sand,crest} = look.ground; paint.fallTones = {value:[sand[0],sand[1],crest[0],crest[1]].map(c=>new THREE.Color(c))}; }
  if (falls.kind===FALL.VOID) paint.fallTint = {value:new THREE.Color(look.glow)};
  const shared = {fallTime:r.waterTime, fallLand:{value:new THREE.Vector4(land.x,falls.heap ? path.end : level,land.z,path.halfAt(1))}, fallHigh:{value:path.top-path.end}, fallReach:{value:new THREE.Vector2(land.z-lip.z,path.ledge)}, fallLip:{value:0}, fallFlight:{value:new THREE.Vector4(kind.start,.2,kind.pull,path.time)}, fallLumps:{value:new THREE.Vector2(...kind.body.lumps)}, ...paint};
  function material(name, options, edit) {
    const mat = new THREE.MeshLambertMaterial({transparent:true, depthWrite:false, ...options});
    mat.customProgramCacheKey = ()=>`fall-${name}-${falls.kind}`;
    mat.onBeforeCompile = shader => { Object.assign(shader.uniforms,shared); edit(shader); };
    return mat;
  }
  // Over the water (-5) and the shade on the ground (-4), and under every effect: what is further away is drawn before it, see fall-cut.js.
  const flowing = new THREE.Group(), ice = falls.kind===FALL.WATER ? new THREE.Group() : null;
  const add = (parent,geo,mat,order) => { const m = new THREE.Mesh(geo,mat); m.renderOrder = order; m.receiveShadow = true; parent.add(m); return m; };
  group.add(flowing);
  if (ice) group.add(ice);

  const sheet = sheets(r,falls,kind,path);
  shared.fallLip.value = sheet.lipAt;
  add(flowing,sheet,!ready ? pink : material('sheet',{side:THREE.DoubleSide, forceSinglePass:true, ...falls.kind===FALL.LAVA && {depthWrite:true, alphaTest:.03}},shader=>{
    shader.vertexShader = sheetVertex(shader.vertexShader,true);
    shader.fragmentShader = sheetHead(falls.kind)+shader.fragmentShader.replace('#include <color_fragment>',sheetColours(falls.kind)).replace('#include <normal_fragment_maps>',sheetNormal);
  }),-2.8);
  if (ready && kind.splash) add(flowing,patch(r,land,kind.splash,falls.heap ? (x,z)=>Math.min(r.gy(x,z),path.end)+.03 : ()=>level+.012),material('splash',{polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-1},shader=>{
    shader.vertexShader = splashVertex(shader.vertexShader);
    shader.fragmentShader = splashHead(falls.kind)+shader.fragmentShader.replace('#include <color_fragment>',splashColours(falls.kind));
  }),-2.9);
  if (ready) {
    const share = r.lowPower ? .5 : 1;
    add(flowing,spray([kind.puffs,kind.drops,kind.flying || 0,kind.shreds || 0].map(n=>Math.round(n*share)),seed,new THREE.Sphere(middle,path.top-path.end+1.6)),material('spray',{},shader=>{
      Object.assign(shader.uniforms,breeze);
      shader.vertexShader = sprayVertexHead+shader.vertexShader.replace('#include <begin_vertex>',sprayPlace(falls.kind)).replace('#include <project_vertex>',`vec4 mvPosition = viewMatrix*vec4(transformed,1.);
        mvPosition.xy += corner; gl_Position = projectionMatrix*mvPosition;`);
      shader.fragmentShader = sprayHead(falls.kind)+shader.fragmentShader.replace('#include <color_fragment>',sprayColours(falls.kind));
    }),-2.5);
  }
  if (ice) {
    const mat = icy ? material('ice',{transparent:false, depthWrite:true},shader=>{
      shader.vertexShader = sheetVertex(shader.vertexShader);
      shader.fragmentShader = iceHead+shader.fragmentShader.replace('#include <normal_fragment_maps>',iceColours);
    }) : pink;
    add(ice,icicles(r,falls,kind,path,seed),mat,0).castShadow = true;
    ice.visible = false;
  }

  const around = new THREE.Sphere(middle,path.top-path.end+1.6), view = new THREE.Frustum(), toScreen = new THREE.Matrix4(), point = new THREE.Vector3();
  let shown = 0;
  function detail(level) {
    if (level===shown) return;
    shown = level;
    shared.fallLumps.value.x = kind.body.lumps[0]*DETAIL[level].lumps;
    group.traverse(({geometry}) => {
      const {levels,counts} = geometry?.userData || {};
      if (levels) geometry.setDrawRange(levels[level].start,levels[level].count);
      if (counts) geometry.instanceCount = counts[level];
    });
  }

  // ---- the stones that belong to it
  const random = mulberry32(seed+53), rocks = [], {shade,light} = look.cliff;
  const stone = (x,z,w)=>rocks.push({x,z,w,tone:new THREE.Color(shade).lerp(new THREE.Color(light),.25+.5*random())});
  for (let i=0;i<7;i++) { const a = -2.6+i*.62+.3*random(); const far = .70+.20*random(); stone(points[0].x+Math.cos(a)*far,points[0].z+Math.sin(a)*far,.16+.24*random()); } // round the spring, open to the south
  for (const side of [-1,1]) { stone(lip.x+side*(.86+.1*random()),lip.z-.32-.15*random(),.25+.12*random()); stone(lip.x+side*(1.16+.2*random()),lip.z-.62-.2*random(),.13+.1*random()); }
  if (!falls.heap) for (const [side,far,w] of [[-1,.18,.34],[1,.1,.4],[-1,.62,.2],[1,.7,.17]]) {
    const x = land.x+side*(path.halfAt(1)+.12+.2*random()), z = land.z-.35+far, wide = w*(.85+.3*random());
    if (r.gy(x,z)<path.end+.35) stone(x,z,wide); // at the foot, and not up on a ledge beside the fall
  }

  const glow = kind.glow && ready ? kind.glow : [0,0,0,0], wet = ready ? kind.wet : 0;
  return {
    group, rocks, stream:falls.heap ? null : brook(r,falls,kind), landing:(falls.kind===FALL.WATER || falls.kind===FALL.LAVA) && ready ? {x:land.x, z:land.z, half:path.halfAt(1)*.8} : null,
    covers:(x,z)=>points.some(p=>Math.hypot(p.x-x,p.z-z)<.72) || (Math.abs(x-lip.x)<path.halfAt(1)+.1 && z>lip.z-.3 && z<land.z+.5) || Math.hypot(x-land.x,z-land.z)<1.25,
    shade(mat) {
      const base = mat.onBeforeCompile, key = mat.customProgramCacheKey();
      mat.customProgramCacheKey = ()=>`${key}|fall`;
      mat.onBeforeCompile = (shader,gl)=>{
        base.call(mat,shader,gl);
        Object.assign(shader.uniforms,{fallTime:r.waterTime, fallTop:{value:new THREE.Vector3(lip.x,path.top,lip.z+.1)}, fallFoot:{value:new THREE.Vector3(land.x,path.end,land.z-.1)}, fallGlow:{value:new THREE.Vector4(...glow)}, fallWet:{value:wet}});
        shader.vertexShader = nearFallVertex(shader.vertexShader);
        shader.fragmentShader = nearFallHead+shader.fragmentShader.replace('#include <lights_lambert_fragment>',nearFallShade);
      };
    },
    update({frozen, camera}) {
      const pixels = r.gl.domElement.height/2*camera.projectionMatrix.elements[5]*(path.top-path.end)/Math.max(.1,middle.distanceTo(camera.position));
      detail(Math.max(r.lowPower ? 1 : 0,fallLevel(pixels,shown)));
      const inView = view.setFromProjectionMatrix(toScreen.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)).intersectsSphere(around);
      if (r.fallCut) r.fallCut.depth = inView && !(ice && frozen) ? -point.copy(middle).applyMatrix4(camera.matrixWorldInverse).z : null; // ice is solid
      if (!ice || ice.visible===!!frozen) return;
      ice.visible = !!frozen;
      flowing.visible = !frozen;
      r.gl.shadowMap.needsUpdate = true;
    },
    dispose() {
      if (r.fallCut) r.fallCut.depth = null;
      group.removeFromParent();
      group.traverse(m=>{ m.geometry?.dispose(); if (m.material!==r.water?.material) m.material?.dispose(); });
    },
  };
}
