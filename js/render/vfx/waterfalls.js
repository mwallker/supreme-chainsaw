// What pours over a cliff: water, which can freeze, lava, sand or the matter of the void. A stream lies in a bed on the hill, goes over the lip
// as a sheet and lands in a pool or on a heap. falls-plan.js says where. `shapeFalls` makes room for it in the ground before the mesh of the
// ground is built, and `dressFalls` draws it. meadow.js calls that for any map whose scenery has `falls`.
import * as THREE from 'three';
import { mulberry32 } from '../../rng.js';
import { isReady } from '../status.js';
import { missingMaterial } from '../missing.js';
import { breeze } from './wind.js';
import { strandTile } from './water-maps.js';
import { sheetVertex, sheetHead, sheetColours, sheetNormal, splashVertex, splashHead, splashColours, sprayVertexHead, sprayPlace, sprayHead, sprayColours, iceHead, iceColours, nearFallVertex, nearFallHead, nearFallShade } from '../shaders/waterfalls.glsl.js';

const {smoothstep, lerp} = THREE.MathUtils;

/**
 * How each kind moves and what comes with it. `start` is its speed at the lip in m/s, `pull` how fast it gets faster: far less than in nature, or
 * lava would look thin and water would only flicker. It keeps `clear` metres off the rock, and its middle stands out by `bulge`. `splash` is the
 * size of what it does to the place where it lands, `puffs` and `drops` how many there are of them, `flying` the drops that leave it on the way, `glow` the light it throws on the rock, and
 * `wet` how much darker that gets.
 */
const KINDS = {
  water:{key:'scenery:waterfall', start:1, pull:4.8, clear:.10, bulge:.06, fill:.22, splash:null, puffs:38, drops:80, flying:70, glow:null, wet:.5},
  lava:{key:'scenery:lavafall', start:.5, pull:.85, clear:.15, bulge:.17, fill:.24, splash:[1.5,1.2], puffs:9, drops:26, glow:[2.6,.42,.05], wet:.35},
  sand:{key:'scenery:sandfall', start:.95, pull:5, clear:.17, bulge:.07, fill:.3, splash:[1.9,1.9], puffs:20, drops:0, glow:null, wet:0},
  void:{key:'scenery:voidfall', start:.7, pull:2.2, clear:.2, bulge:.12, fill:.24, splash:[1.6,1.35], puffs:16, drops:34, glow:[.75,.2,1.5], wet:.45},
};
const LIP = .64, FOOT = .3; // half the width of the sheet at the lip, and how much of it is added on the way down
const STEP = .1; // metres between the points of the stream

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
    bed = Math.min(bed-.004,ground-.05-.45*smoothstep(s,0,1.5)); // it never runs uphill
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
  return {lip, top, end, time,
    halfAt:u=>LIP+FOOT*u**.7,
    /** Height and distance from the lip at a time from 0 to 1, for a strand `across` metres beside the middle. */
    at(u,across,off = clear) {
      const t = time*u, y = Math.max(end,top-sink*t-pull*t*t/2);
      return {y, out:Math.max(start*t,rockAt(across,y)+off*Math.min(1,u*5)), rock:rockAt(across,y), drop:(top-y)/high};
    }};
}

/**
 * Collects triangles. `run` of a corner is {t, tau, drop, across}: from edge to edge as -1 to 1, seconds on the way, how far down it is as 0 to 1, and metres
 * from the middle. `front` is 0 for what lies on the rock and up to 1 for what stands in front of that, or the number of a strand of water, and `depth` how
 * deep a stream is, in metres.
 */
class Shape {
  position = []; run = []; layer = []; index = [];
  point(x,y,z,run,front,depth = 1) { this.position.push(x,y,z); this.run.push(...run); this.layer.push(front,depth); return this.position.length/3-1; }
  /** Joins rows of points of the same length. */
  weave(rows,closed = false) {
    for (let j=1;j<rows.length;j++) for (let i=0;i<rows[j].length-(closed ? 0 : 1);i++) {
      const n = (i+1)%rows[j].length, [a,b,c,d] = [rows[j-1][i],rows[j-1][n],rows[j][i],rows[j][n]];
      this.index.push(a,c,b,b,c,d);
    }
  }
  geometry() {
    const geo = new THREE.BufferGeometry();
    for (const [name,size] of [['position',3],['run',4],['layer',2]]) geo.setAttribute(name,new THREE.Float32BufferAttribute(this[name],size));
    geo.setIndex(this.index);
    geo.computeVertexNormals();
    return geo;
  }
}

/** The rows of points across the stream, down to the lip. `clock(p)` is what goes into `run` for the way so far. */
function stream(r, shape, {points}, {fill}, across, every, clock) {
  const last = points.length-1;
  return points.filter((_,i)=>i%every===0 || i>=last-3).map(p=>{
    // Wider than its bed, so that the ground cuts it off along the banks, but not at the lip, where it would hang beside the rock.
    const wide = lerp(.3,LIP+.22,smoothstep(p.s,0,1.3))-.22*smoothstep(p.s,points[last].s-.6,points[last].s), y = p.bed+lerp(.05,fill,smoothstep(p.s,0,1.4));
    return across.map(t=>{ const x = p.x+p.ax*t*wide, z = p.z+p.az*t*wide; return shape.point(x,y,z,[t,clock(p),0,t*wide],0,Math.max(0,y-r.gy(x,z))); });
  });
}

/** The stream and the sheet that falls, as one ribbon, and a thinner one in front of the sheet, or strands if it is water. */
function sheets(r, falls, kind, path, coarse) {
  const shape = new Shape(), {points} = falls, cols = coarse ? 8 : 14, rows = coarse ? 14 : 24;
  const across = Array.from({length:cols+1},(_,i)=>i/cols*2-1);
  // The stream speeds up towards the lip. Both parts go on with the same clock.
  const times = new Map();
  let tau = 0;
  for (const p of points) { times.set(p,tau); tau += STEP/lerp(.45,1,smoothstep(p.s/points.at(-1).s,.2,1))/kind.start; }
  tau = times.get(points.at(-1));
  const lines = stream(r,shape,falls,kind,across,3,p=>times.get(p));
  for (const front of kind.flying ? [0] : [0,1]) {
    const list = front ? [] : lines;
    let before = null;
    for (let j=front ? 2 : 1;j<=rows;j++) {
      const u = j/rows, half = path.halfAt(u)*(front ? .8 : 1), spots = across.map(t=>path.at(u,t*half));
      let outs = spots.map(s=>s.out);
      for (let round=0;round<3;round++) outs = outs.map((v,i)=>Math.max(spots[i].rock+.09*Math.min(1,u*5),(v*2+(outs[i-1] ?? v)+(outs[i+1] ?? v))/4));
      if (before) outs = outs.map((v,i)=>Math.max(v,before[i])); // nothing falls back towards the rock
      before = outs;
      list.push(across.map((t,i)=>shape.point(path.lip.x+t*half,spots[i].y,path.lip.z+outs[i]+(1-t*t)*(kind.bulge+front*.1)*smoothstep(u,0,.35),[t,tau+u*path.time,spots[i].drop,t*half],front)));
    }
    shape.weave(list);
  }
  if (kind.flying) strands(shape,path,kind,tau,falls.seed,coarse);
  return Object.assign(shape.geometry(),{lipAt:tau});
}

/**
 * Water does not fall as one curtain. In front of the thin film from the lip hang strands, each thrown out a little further or less far than the
 * next and as wide as it likes, and beside them trickles find their way down the rock. Those at the back come first.
 */
function strands(shape, path, kind, tau, seed, coarse) {
  const random = mulberry32(seed+31), rows = coarse ? 12 : 22, sides = coarse ? 3 : 5, list = [];
  for (let n=0,count=coarse ? 5 : 7;n<count;n++) {
    const middle = ((n+.2+.6*random())/count*2-1)*LIP*.86;
    list.push({middle, half:.10+.17*random()**1.4, throwing:.80+.42*random(), drift:(random()-.5)*.16, from:.02+.05*random()});
  }
  list.sort((a,b)=>a.throwing-b.throwing);
  for (const side of [-1,-1,1,1]) list.unshift({middle:side*(LIP-.04+.20*random()), half:.03+.04*random(), clings:true, drift:side*.10*random(), from:.02+.30*random()});
  list.forEach(({middle,half,throwing,drift,from,clings},n)=>{
    const lines = [];
    let before = -Infinity;
    for (let j=0;j<=rows;j++) {
      const u = from+(1-from)*j/rows, x = middle*(1+.30*u**.8)+drift*u+(clings ? .05*Math.sin(u*9+n*2) : 0), wide = half*(clings ? 1 : .62+.75*u), at = path.at(u,x);
      let out = clings ? at.rock+.035 : Math.max(kind.start*throwing*path.time*u,at.rock+kind.clear*Math.min(1,u*5));
      if (!clings) before = out = Math.max(before,out);
      lines.push(Array.from({length:sides+1},(_,i)=>{
        const t = i/sides*2-1, own = path.at(u,x+t*wide), away = clings ? own.rock+.03+.02*(1-t*t) : Math.max(out,own.rock+.05)+(1-t*t)*wide*.55*Math.min(1,u*6);
        return shape.point(path.lip.x+x+t*wide,own.y+.01,path.lip.z+away,[t,tau+u*path.time,own.drop,x+t*wide],clings ? -1-n : 1+n);
      }));
    }
    shape.weave(lines);
  });
}

/** A frozen fall: a sheet over the rock and in front of it icicles, of which the ones in the middle have grown down to the pool. */
function icicles(r, falls, kind, path, seed, coarse) {
  const shape = new Shape(), random = mulberry32(seed+71), sides = coarse ? 5 : 8, cols = coarse ? 10 : 22, rows = coarse ? 8 : 14;
  const across = Array.from({length:cols+1},(_,i)=>i/cols*2-1), lines = stream(r,shape,falls,kind,across,4,p=>p.s);
  const flute = t => .07*Math.abs(Math.sin(t*9.3+1))+.05*Math.abs(Math.sin(t*17+.4));
  for (let j=1;j<=rows;j++) {
    const u = (j/rows)**.6, half = path.halfAt(u)*1.05;
    lines.push(across.map(t=>{ const {y,rock,drop} = path.at(u,t*half,.1), sunk = .12*Math.abs(t)**5; return shape.point(path.lip.x+t*half,y,path.lip.z+Math.max(0,rock+.10-2*sunk)+flute(t)*Math.min(1,u*2.5)*(1-t*t),[t,y,drop,t*half],0); }));
  }
  shape.weave(lines);
  const many = coarse ? 14 : 27;
  for (let i=0;i<many;i++) {
    const t = Math.max(-1.04,Math.min(1.04,(i+.15+.7*random())/many*2.1-1.05)), whole = random()>.42+.6*t*t, long = whole ? 1 : .2+.55*random()*(1.2-Math.abs(t)), thick = (whole ? .085+.075*random() : .04+.05*random()), off = (whole ? .11 : .20)+.13*random()*(1-t*t), turn = random()*6, bumps = 2+3*random();
    const steps = Math.max(4,Math.round((coarse ? 9 : 17)*long)), rings = [];
    let out = 0;
    for (let k=0;k<=steps;k++) {
      const far = k/steps, drop = .02+far*long*.98, y = lerp(path.top-.04,path.end,drop), u = Math.sqrt(drop), x = t*path.halfAt(u);
      const at = path.at(u,x); // the rock beside this height
      out = Math.max(out,at.rock+off*Math.min(1,drop*6),0);
      const wide = thick*(whole ? .8+.22*Math.sin(far*bumps*4+turn)+.9*smoothstep(far,.82,1)**2 : (1-far**1.3)*(1+.18*Math.sin(far*bumps*5+turn)))*Math.min(1,.45+far*5);
      rings.push(Array.from({length:sides},(_,n)=>{ const a = -n/sides*Math.PI*2; return shape.point(path.lip.x+x+Math.cos(a)*wide,y,path.lip.z+out+Math.sin(a)*wide,[t,y,drop,x+Math.cos(a)*wide],.5+.5*Math.min(1,off*4)); }));
    }
    shape.weave(rings,true);
  }
  // What splashed has frozen into low mounds round the foot.
  for (let i=0;i<(coarse ? 4 : 8);i++) {
    const far = (i+.2+.6*random())/(coarse ? 4 : 8)*2-1, x = path.lip.x+far*path.halfAt(1)*.92, z = path.lip.z+Math.min(path.at(1,x-path.lip.x).rock,path.at(1,0).rock+.12)+.16+.2*random(), wide = .13+.13*random(), high = .05+.07*random(), turn = random()*6, rings = [], round = coarse ? 8 : 16;
    for (let k=0;k<=5;k++) rings.push(Array.from({length:round},(_,n)=>{
      const g = -n/round*Math.PI*2, w = wide*Math.sin(k/5*Math.PI/2+.01)*(1+.16*Math.sin(g*2+turn)+.09*Math.sin(g*5+turn*3));
      return shape.point(x+Math.cos(g)*w*1.25,path.end-.03+high*Math.cos(k/5*Math.PI/2)**.8,z+Math.sin(g)*w,[far,z,1,x-path.lip.x+Math.cos(g)*w],.5);
    }));
    shape.weave(rings,true);
  }
  return shape.geometry();
}

/** A round patch where it lands: foam on the water, or sand sliding down a heap. `around` has metres from the middle. */
function patch(r, {x,z}, [wide,deep], lies) {
  const position = [], index = [], rings = 9, spokes = 36;
  for (let j=0;j<=rings;j++) for (let i=0;i<spokes;i++) {
    const a = i/spokes*Math.PI*2, far = (j/rings)**1.2, px = x+Math.cos(a)*far*wide, pz = z+Math.sin(a)*far*deep;
    position.push(px,lies(px,pz),pz);
    if (j) { const n = (i+1)%spokes, a0 = (j-1)*spokes; index.push(a0+i,a0+n,a0+spokes+i,a0+n,a0+spokes+n,a0+spokes+i); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

/** Quads that face the camera: `own` has four numbers of each from 0 to 1, and `sort` 0 for a puff, 1 for a drop and 2 for one on its way down. */
function spray(puffs, drops, flying, seed) {
  const geo = new THREE.InstancedBufferGeometry(), random = mulberry32(seed+97), count = puffs+drops+flying;
  geo.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  geo.setAttribute('normal',new THREE.Float32BufferAttribute([0,1,0,0,1,0,0,1,0,0,1,0],3));
  geo.setIndex([0,1,2,0,2,3]);
  geo.setAttribute('own',new THREE.InstancedBufferAttribute(Float32Array.from({length:count*4},()=>random()),4));
  geo.setAttribute('sort',new THREE.InstancedBufferAttribute(Float32Array.from({length:count},(_,i)=>(i>=puffs)+(i>=puffs+drops)),1));
  geo.instanceCount = count;
  return geo;
}

/**
 * Draws a fall that shapeFalls has made room for. `look` is the palette of the biome and `water` what waterLook tells of its water. Returns
 * - `landing`: where water comes down, for the painter of the river, as {x, z, half},
 * - `rocks`: stones that belong to it, as {x, z, w, tone}, round the spring, at the lip and in the pool, broken from the cliff,
 * - `covers(x,z)`: where it leaves no room for plants,
 * - `shade(material)`: wets the rock behind it, or throws its light on it,
 * - `update({frozen})`, to call in every frame, and `dispose()`.
 */
export function dressFalls(r, falls, {look, water}) {
  const kind = KINDS[falls.kind], ready = isReady(kind.key), icy = isReady('scenery:icefall'), path = flight(r,falls,kind), {lip} = path, {points,seed} = falls;
  const group = new THREE.Group(), pink = missingMaterial({side:THREE.DoubleSide}), land = {x:lip.x, z:lip.z+path.at(1,0).out+kind.bulge*.6};
  const level = r.water.position.y;
  r.scene.add(group);
  const paint = {}; // the colours that a kind takes from the palette
  if (falls.kind==='water') Object.assign(paint,water,{strandTile:{value:strandTile(r.lowPower)}});
  if (falls.kind==='sand') { const {sand,crest} = look.ground; paint.fallTones = {value:[sand[0],sand[1],crest[0],crest[1]].map(c=>new THREE.Color(c))}; }
  if (falls.kind==='void') paint.fallTint = {value:new THREE.Color(look.glow)};
  const shared = {fallTime:r.waterTime, fallLand:{value:new THREE.Vector4(land.x,falls.heap ? path.end : level,land.z,path.halfAt(1))}, fallHigh:{value:path.top-path.end}, fallReach:{value:land.z-lip.z}, fallLip:{value:0}, fallFlight:{value:new THREE.Vector4(kind.start,.2,kind.pull,path.time)}, ...paint};
  function material(name, options, edit) {
    const mat = new THREE.MeshLambertMaterial({transparent:true, depthWrite:false, ...options});
    mat.customProgramCacheKey = ()=>`fall-${name}-${falls.kind}`;
    mat.onBeforeCompile = shader => { Object.assign(shader.uniforms,shared); edit(shader); };
    return mat;
  }
  const flowing = new THREE.Group(), ice = falls.kind==='water' ? new THREE.Group() : null;
  const add = (parent,geo,mat,order) => { const m = new THREE.Mesh(geo,mat); m.renderOrder = order; m.receiveShadow = true; parent.add(m); return m; };
  group.add(flowing);
  if (ice) group.add(ice);

  const sheet = sheets(r,falls,kind,path,r.lowPower);
  shared.fallLip.value = sheet.lipAt;
  add(flowing,sheet,!ready ? pink : material('sheet',{side:THREE.DoubleSide},shader=>{
    shader.vertexShader = sheetVertex(shader.vertexShader);
    shader.fragmentShader = sheetHead(falls.kind)+shader.fragmentShader.replace('#include <color_fragment>',sheetColours(falls.kind)).replace('#include <normal_fragment_maps>',sheetNormal(falls.kind));
  }),1.2);
  if (ready && kind.splash) add(flowing,patch(r,land,kind.splash,falls.heap ? (x,z)=>Math.min(r.gy(x,z),path.end)+.03 : ()=>level+.012),material('splash',{polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-1},shader=>{
    shader.vertexShader = splashVertex(shader.vertexShader);
    shader.fragmentShader = splashHead(falls.kind)+shader.fragmentShader.replace('#include <color_fragment>',splashColours(falls.kind));
  }),1.1);
  if (ready) {
    const share = r.lowPower ? .5 : 1, mist = add(flowing,spray(Math.round(kind.puffs*share),Math.round(kind.drops*share),Math.round((kind.flying || 0)*share),seed),material('spray',{},shader=>{
      Object.assign(shader.uniforms,breeze);
      shader.vertexShader = sprayVertexHead+shader.vertexShader.replace('#include <begin_vertex>',sprayPlace(falls.kind)).replace('#include <project_vertex>',`vec4 mvPosition = viewMatrix*vec4(transformed,1.);
        mvPosition.xy += corner; gl_Position = projectionMatrix*mvPosition;`);
      shader.fragmentShader = sprayHead(falls.kind)+shader.fragmentShader.replace('#include <color_fragment>',sprayColours(falls.kind));
    }),1.5);
    mist.frustumCulled = false; // its corners are only known to the shader
  }
  if (ice) {
    const mat = icy ? material('ice',{transparent:false, depthWrite:true},shader=>{
      shader.vertexShader = sheetVertex(shader.vertexShader);
      shader.fragmentShader = iceHead+shader.fragmentShader.replace('#include <normal_fragment_maps>',iceColours);
    }) : pink;
    add(ice,icicles(r,falls,kind,path,seed,r.lowPower),mat,0).castShadow = true;
    ice.visible = false;
  }

  // ---- the stones that belong to it
  const random = mulberry32(seed+53), rocks = [], {shade,light} = look.cliff;
  const stone = (x,z,w)=>rocks.push({x,z,w,tone:new THREE.Color(shade).lerp(new THREE.Color(light),.25+.5*random())});
  for (let i=0;i<7;i++) { const a = -2.6+i*.62+.3*random(); stone(points[0].x+Math.cos(a)*(.42+.2*random()),points[0].z+Math.sin(a)*(.4+.2*random()),.14+.24*random()); } // round the spring, open to the south
  for (const p of points) if (p.s>1.2 && Math.round(p.s/STEP)%4===0) for (const side of [-1,1]) if (random()<.74) { const far = side*(.66+.3*random()); stone(p.x+p.ax*far,p.z+p.az*far,.05+.22*random()**2.2); }
  for (const side of [-1,1]) { stone(lip.x+side*(.86+.1*random()),lip.z-.32-.15*random(),.25+.12*random()); stone(lip.x+side*(1.16+.2*random()),lip.z-.62-.2*random(),.13+.1*random()); }
  if (!falls.heap) for (const [side,far,w] of [[-1,.18,.34],[1,.1,.4],[-1,.62,.2],[1,.7,.17]]) stone(land.x+side*(path.halfAt(1)+.12+.2*random()),land.z-.35+far,w*(.85+.3*random()));

  const glow = kind.glow && ready ? kind.glow : [0,0,0], wet = ready ? kind.wet : 0;
  return {
    group, rocks, landing:falls.kind==='water' && ready ? {x:land.x, z:land.z, half:path.halfAt(1)*.8} : null,
    covers:(x,z)=>points.some(p=>Math.hypot(p.x-x,p.z-z)<.72) || (Math.abs(x-lip.x)<path.halfAt(1)+.1 && z>lip.z-.3 && z<land.z+.5) || Math.hypot(x-land.x,z-land.z)<1.25,
    shade(mat) {
      const base = mat.onBeforeCompile, key = mat.customProgramCacheKey();
      mat.customProgramCacheKey = ()=>`${key}|fall`;
      mat.onBeforeCompile = (shader,gl)=>{
        base.call(mat,shader,gl);
        Object.assign(shader.uniforms,{fallTime:r.waterTime, fallTop:{value:new THREE.Vector3(lip.x,path.top,lip.z+.1)}, fallFoot:{value:new THREE.Vector3(land.x,path.end,land.z-.1)}, fallGlow:{value:new THREE.Vector3(...glow)}, fallWet:{value:wet}});
        shader.vertexShader = nearFallVertex(shader.vertexShader);
        shader.fragmentShader = nearFallHead+shader.fragmentShader.replace('#include <lights_lambert_fragment>',nearFallShade);
      };
    },
    update({frozen}) {
      if (!ice || ice.visible===!!frozen) return;
      ice.visible = !!frozen;
      flowing.visible = !frozen;
      r.gl.shadowMap.needsUpdate = true;
    },
    dispose() {
      group.removeFromParent();
      group.traverse(m=>{ m.geometry?.dispose(); m.material?.dispose(); });
    },
  };
}
