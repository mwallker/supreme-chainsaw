// Halls and tunnels under solid rock. meadow.js calls this for a biome whose palette has a `cave`, and it goes only by the ground: whatever stands
// as high as the rock of cave-plan.js is rock, and the rest is floor with a ceiling over it.
//
// One looks into a cave from above, so nothing of it may stand in the way: rock between the camera and what it looks at is
// cut off in the vertex shader, and the ceiling has no upper side. Both are there in full as soon as the camera goes down into the hall. Its light comes
// from the crystals. They never move, so where it gets to is worked out once, around the corners of the rock too, and kept in a map of the ground.
// Daylight falls in through one hole.
import * as THREE from 'three';
import { GROUP, LAYER, PLANT } from '../enums.js';
import { hash, mulberry32, vnoise } from '../../rng.js';
import { ELEV } from '../../gameplay/map.js';
import { groundPaint, groundPieces } from '../ground.js';
import { isReady } from '../status.js';
import { missingMaterial } from '../missing.js';
import { named } from '../named.js';
import { cliffFaces } from './cliffs.js';
import { ROCK, SOLID } from './cave-plan.js';
import { CELLS, murkMap } from './murk.js';
import { SUNBEAM } from '../shaders/sunbeam.glsl.js';
import * as glsl from '../shaders/caverns.glsl.js';
import { dripLevel, dripMaterial, dripShape, gemMaterial, roofSheet } from './cave-stone.js';
import { stoneField } from './stones.js';
import { mineWorks, raise } from './mine.js';

export { dripShape, sparShape } from './cave-stone.js'; // what grows in the halls, for meadow.js

const {smoothstep, clamp, lerp} = THREE.MathUtils;
const TOP = ROCK*ELEV, FLOOR = 1.9; // metres: how high the rock stands, and what is surely floor
const LOW = .32; // what is left of a wall that would hide the floor behind it
const LANE = .42; // how much of what one sees to each side is kept open, see `groundVertex`
const EVEN = {gem:[.17,.76,.4], drip:[.36,.76,.6], wood:[.05,.52,1.6]}; // see `shade`
const NEAR = 62; // from so many pixels a metre on the mine is drawn in full
const FAR = 16; // metres that one looks behind a wall for a floor

/** For each lattice point the nearest one where `is` is true, as its number, or -1. */
function nearest({NX,NZ}, is) {
  const from = new Int32Array(NX*NZ).fill(-1), far = (k,o) => (k%NX-o%NX)**2+(Math.floor(k/NX)-Math.floor(o/NX))**2;
  for (let k=0;k<from.length;k++) if (is(k)) from[k] = k;
  const take = (k,i,j) => {
    if (i<0 || j<0 || i>=NX || j>=NZ) return;
    const o = from[j*NX+i];
    if (o>=0 && (from[k]<0 || far(k,o)<far(k,from[k]))) from[k] = o;
  };
  for (let round=0;round<2;round++) {
    for (let j=0;j<NZ;j++) { for (let i=0;i<NX;i++) for (const [a,b] of [[-1,0],[0,-1],[-1,-1],[1,-1]]) take(j*NX+i,i+a,j+b); for (let i=NX-1;i>=0;i--) take(j*NX+i,i+1,j); }
    for (let j=NZ-1;j>=0;j--) { for (let i=NX-1;i>=0;i--) for (const [a,b] of [[1,0],[0,1],[1,1],[-1,1]]) take(j*NX+i,i+a,j+b); for (let i=0;i<NX;i++) take(j*NX+i,i-1,j); }
  }
  return from;
}

/**
 * What the painter needs of a cave. `plan` is that of cave-plan.js on the playground's `stage`, where nothing may stand in the way of an effect; without
 * one, crystals gather wherever chance has it, and there is no daylight and no mine.
 */
export function cavern(r, biome, seed, {stage = null, plan = null, built = null, strokes} = {}) {
  const lat = r.lat, {S,NX,NZ,h} = lat, {stone,gems,beam:dayTone,gloom} = biome.look.cave, level = r.water.position.y, sun = r.rig.sun;
  const wide = (NX-1)*S, deep = (NZ-1)*S, tints = gems.map(c=>new THREE.Color(c)), root = new THREE.Group(), lean = new THREE.Vector2(sun.x/sun.y,sun.z/sun.y);
  const toFloor = nearest(lat,k=>h[k]<FLOOR), toRock = nearest(lat,k=>h[k]>SOLID*ELEV);
  const steps = (k,o) => o<0 ? 20 : Math.hypot(k%NX-o%NX,Math.floor(k/NX)-Math.floor(o/NX))*S;
  /** Metres to the nearest rock, or below zero inside of it. */
  const room = Float32Array.from(h,(v,k)=>v>SOLID*ELEV ? -steps(k,toFloor[k]) : steps(k,toRock[k]));
  const index = (x,z) => clamp(Math.round(z/S),0,NZ-1)*NX+clamp(Math.round(x/S),0,NX-1);
  const look = (list,x,z) => { // between four lattice points
    const u = clamp(x/S,0,NX-1.001), v = clamp(z/S,0,NZ-1.001), i = Math.floor(u), j = Math.floor(v), s = u-i, t = v-j, k = j*NX+i;
    return (list[k]*(1-s)+list[k+1]*s)*(1-t)+(list[k+NX]*(1-s)+list[k+NX+1]*s)*t;
  };
  const roomAt = (x,z) => x<0 || z<0 || x>wide || z>deep ? -9 : look(room,x,z), away = (x,z) => stage ? Math.hypot(x-stage.x,z-stage.z) : Infinity;
  const inMine = (x,z) => !!plan && plan.mine.some((b,i)=>{ const a = plan.mine[i-1]; if (!a) return false; const ux = b.x-a.x, uz = b.z-a.z, t = clamp(((x-a.x)*ux+(z-a.z)*uz)/(ux*ux+uz*uz),0,1); return Math.hypot(x-a.x-t*ux,z-a.z-t*uz)<1.05; });
  const steady = (x,z,d) => Math.max(Math.abs(r.gy(x+d,z)-r.gy(x-d,z)),Math.abs(r.gy(x,z+d)-r.gy(x,z-d)))<d*1.1;
  /** Between the hall and the camera of the view under the ceiling, whatever its zoom. */
  const inSight = (x,z) => { if (!plan) return false; const v = plan.views.inside, dx = Math.sin(v.yaw), dz = Math.cos(v.yaw), along = (x-v.x)*dx+(z-v.z)*dz; return along>1 && along<14 && Math.abs((x-v.x)*dz-(z-v.z)*dx)<.5+.13*along; };
  const free = (x,z) => !inSight(x,z) && away(x,z)>(stage ? 5 : 0) && r.gy(x,z)>level+.05 && !built?.(x,z) && !inMine(x,z);

  // ---- what stands on the floor
  const growths = [], lamps = [], halos = [], random = mulberry32(seed+811), taken = [];
  const apart = (x,z,far) => taken.every(t=>Math.hypot(t.x-x,t.z-z)>far+t.far);
  /** Which way the nearest wall lies. */
  const wallAt = (x,z) => { const d = .4, a = roomAt(x-d,z)-roomAt(x+d,z), b = roomAt(x,z-d)-roomAt(x,z+d), l = Math.hypot(a,b) || 1; return {x:a/l,z:b/l}; };
  function crystals(x,z,size,tint) {
    const wall = wallAt(x,z), color = tints[tint], near = roomAt(x,z)<1.6;
    taken.push({x,z,far:size*.34});
    lamps.push({x:x-wall.x*.15,z:z-wall.z*.15,reach:2.+2.4*size,power:.30+.62*size,color});
    halos.push({x,z,size,color});
    for (let n=0;n<1+Math.round(3*size);n++) { // small ones gather around it
      const a = random()*6.28, far = n ? (.3+.5*random())*(.5+.5*size) : 0, px = x+far*Math.cos(a), pz = z+far*Math.sin(a), own = n ? size*(.18+.28*random()) : size;
      if (n && (!free(px,pz) || roomAt(px,pz)<.12 || !steady(px,pz,.2))) continue;
      const yaw = near ? Math.atan2(wall.z,-wall.x)+(random()-.5)*1.1 : random()*6.28; // they lean away from the wall
      growths.push({kind:PLANT.SPAR,x:px,z:pz,size:own,tall:.85+.4*random(),yaw,color:color.clone().offsetHSL((random()-.5)*.05,0,(random()-.5)*.06)});
    }
  }
  const hearths = plan?.hearts || Array.from({length:Math.round(wide*deep/90)},(_,i)=>({x:hash(i,1,seed)*wide,z:hash(i,2,seed)*deep,reach:4,tint:Math.floor(hash(i,3,seed)**1.6*3)}));
  for (const heart of hearths) for (let n=0,stand=0;n<260 && stand<4+heart.reach*1.5;n++) {
    const a = random()*6.28, far = heart.reach*Math.sqrt(random()), x = heart.x+far*Math.cos(a), z = heart.z+far*Math.sin(a), space = roomAt(x,z), size = random(), odd = random(), great = stand<(heart.great || 0);
    const own = great ? 2.1+.8*size : (stage ? .42+1.75*size**2.2*(1-.5*far/heart.reach) : .25+.5*size);
    if (space<.2+.1*own || !heart.deep && space>(great ? 1.5 : heart.tint===1 ? 2.6 : 1.25) || !free(x,z) || !steady(x,z,.25) || !apart(x,z,.25+.42*own)) continue;
    crystals(x,z,own,odd<.86 ? heart.tint : odd<.94 ? 0 : 1);
    stand++;
  }
  // Single ones all along the walls, so that no tunnel is quite dark.
  for (let j=0;j<deep/2.1;j++) for (let i=0;i<wide/2.1;i++) {
    const x = (i+random())*2.1, z = (j+random())*2.1, space = roomAt(x,z), size = random(), odd = random(), tint = random();
    if (odd>.5 || space<.2 || space>.9 || !free(x,z) || !steady(x,z,.2) || !apart(x,z,.9)) continue;
    crystals(x,z,.22+.34*size,tint<.72 ? 0 : tint<.86 ? 1 : 2);
  }

  // ---- the ceiling, highest over the middle of a hall
  const from = plan?.origin || {x:0,z:0}, vary = (x,z,often,n) => vnoise((x-from.x)*often,(z-from.z)*often,seed+n);
  const roofAt = (x,z) => { const space = roomAt(x,z); return space<=0 ? TOP-.12 : TOP-.12+2.4*(1-Math.exp(-space/2.3))+(.75*(vary(x,z,.8,821)-.5)+.3*(vary(x,z,2.3,822)-.5))*Math.min(1,space); };
  const hole = plan ? {x:plan.beam.x+lean.x*6.4, z:plan.beam.z+lean.y*6.4, wide:plan.beam.wide} : null;
  const spikes = []; // stalactites: {x, y, z, wide, long}
  for (let j=0;j<deep/.75;j++) for (let i=0;i<wide/.75;i++) {
    const x = (i+random())*.75, z = (j+random())*.75, space = roomAt(x,z), many = vary(x,z,.5,823), odd = random(), size = random(), twin = random();
    if (space<.15 || odd>.06+.52*smoothstep(many,.42,.8) || (hole && Math.hypot(x-hole.x,z-hole.z)<hole.wide+.4)) continue;
    const long = .5+2.5*size**2, thick = .09+.17*Math.sqrt(long);
    spikes.push({x,y:roofAt(x,z)+.12,z,wide:thick,long});
    // What drips from a large one builds another below it.
    if (long>.8 && twin<.75 && free(x,z) && steady(x,z,.25) && space>.3 && apart(x,z,.3)) {
      const own = Math.min(2.3,long*(.65+.5*twin))*(stage ? 1 : .5);
      growths.push({kind:PLANT.STALAGMITE,x,z,size:own,tall:.8+.5*size,yaw:random()*6.28,color:new THREE.Color(.8+.35*random(),random(),0)});
      taken.push({x,z,far:.3*own});
    }
  }
  // Groups of them stand at the foot of the walls too.
  for (let j=0;j<deep/1.6;j++) for (let i=0;i<wide/1.6;i++) {
    const x = (i+random())*1.6, z = (j+random())*1.6, space = roomAt(x,z), size = random(), odd = random();
    if (odd>.42 || space<.25 || space>1.1 || !free(x,z) || !steady(x,z,.2) || !apart(x,z,.3)) continue;
    growths.push({kind:PLANT.STALAGMITE,x,z,size:(.5+1.6*size**2.2)*(stage ? 1 : .5),tall:.8+.5*random(),yaw:random()*6.28,color:new THREE.Color(.8+.35*random(),random(),0)});
  }

  // ---- the light
  const mine = plan && mineWorks(r,plan,{roomAt,seed}), farMine = plan && mineWorks(r,plan,{roomAt,seed,coarse:true});
  if (mine) for (const lamp of mine.lamps) lamps.push({...lamp,reach:6,power:1.15,color:new THREE.Color('#ffc794')});
  if (plan) lamps.push({x:plan.beam.x,z:plan.beam.z,reach:10,power:.55,color:new THREE.Color('#e2d6c4')}); // the bright floor lights up the hall around it
  const glow = new Float32Array(NX*NZ*4), solid = (x,z) => +(roomAt(x,z)<0);
  for (const {x,z,reach,power,color} of lamps) {
    const n = Math.ceil(reach/S), i0 = Math.round(x/S), j0 = Math.round(z/S);
    for (let j=Math.max(0,j0-n);j<=Math.min(NZ-1,j0+n);j++) for (let i=Math.max(0,i0-n);i<=Math.min(NX-1,i0+n);i++) {
      const px = i*S, pz = j*S, far = Math.hypot(px-x,pz-z), k = j*NX+i;
      if (far>=reach || room[k]<-.7) continue;
      let stopped = 0;
      for (let d=.4;d<far-.3;d+=.3) stopped += solid(x+(px-x)*d/far,z+(pz-z)*d/far);
      const much = power*(1-far/reach)**2/(1+.55*far*far/(1+power))*Math.exp(-1.4*stopped);
      glow[k*4] += much*color.r; glow[k*4+1] += much*color.g; glow[k*4+2] += much*color.b;
    }
  }
  for (let k=0;k<NX*NZ;k++) glow[k*4+3] = room[k];
  const map = new THREE.DataTexture(Uint16Array.from(glow,v=>THREE.DataUtils.toHalfFloat(v)),NX,NZ,THREE.RGBAFormat,THREE.HalfFloatType);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;

  const inside = {value:0}, focus = {value:new THREE.Vector2()}, pixels = {value:1}, pair = colors => ({value:colors.map(c=>new THREE.Color(c))}), murk = {value:murkMap()};
  const light = {caveGlow:{value:map}, caveSize:{value:new THREE.Vector3(NX,NZ,S)}, caveLean:{value:lean}, caveBeam:{value:plan ? new THREE.Vector4(plan.beam.x,plan.beam.z,plan.beam.wide,gloom) : new THREE.Vector4(-99,-99,.1,gloom)}};
  /** Lets the crystals shine on a material of the land, and keeps most of the sun from it. `after` comes after the light. `even` is [brightness, how much is
   * kept, light given back]: it draws the paint towards that brightness and lights the side away from the sun, so that all things in the cave have the
   * contrast of its walls. */
  function shade(material, {mirror = false, after = '', even = null} = {}) {
    const base = material.onBeforeCompile, key = material.customProgramCacheKey();
    material.customProgramCacheKey = ()=>`${key}|cave${mirror ? '-mirror' : ''}${even ? '-even' : ''}${after.length}`;
    material.onBeforeCompile = (shader,gl)=>{
      base.call(material,shader,gl);
      Object.assign(shader.uniforms,light,even && {caveEven:{value:new THREE.Vector3(...even)}, caveSun:{value:sun.clone().normalize()}});
      shader.vertexShader = 'varying vec3 caveAt;\n'+shader.vertexShader.replace('#include <begin_vertex>','vec3 caveWhole = position;\n#include <begin_vertex>').replace('#include <project_vertex>',glsl.lightVertex);
      shader.fragmentShader = glsl.lightHead+shader.fragmentShader.replace('#include <lights_fragment_begin>',THREE.ShaderChunk.lights_fragment_begin).replace(SUNBEAM,`${SUNBEAM}\n${glsl.lightSun}`)
        .replace('#include <lights_fragment_end>',`${even ? glsl.evenLight : ''}${glsl.lightGlow(mirror,Boolean(even))}\n${after}`);
      if (even) shader.fragmentShader = 'uniform vec3 caveEven, caveSun;\n'+shader.fragmentShader.replace('#include <alphamap_fragment>',glsl.evenPaint);
    };
    return material;
  }

  let ways = null; // of openView
  // ---- the paint of floor and walls
  function ground(controls) {
    const {silt,damp} = biome.look.ground, mat = new THREE.MeshLambertMaterial(), paint = groundPaint(mat,lat), cliffs = cliffFaces(mat,lat,biome.look,strokes,sun,r.lowPower);
    ways = openView(r.terrain.geometry,{lat,room,toFloor,roomAt});
    mat.customProgramCacheKey = ()=>'cave-ground';
    mat.addEventListener('dispose',()=>strokes.dispose());
    mat.onBeforeCompile = shader => {
      paint(shader);
      Object.assign(shader.uniforms,{strokes:{value:strokes}, murkMap:murk, silt:pair(silt), damp:pair(damp), flow:pair(stone), strength:controls.brush, variation:controls.variation,
        level:{value:level}, caveTop:{value:TOP}, caveSky:{value:new THREE.Color(biome.look.air.sky)}, caveInside:inside, caveFocus:focus});
      shader.vertexShader = glsl.groundVertexHead+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfield = position;').replace('#include <project_vertex>',glsl.groundVertex(LOW,LANE));
      shader.fragmentShader = glsl.groundHead(CELLS)+shader.fragmentShader.replace('#include <color_fragment>',glsl.groundColours);
      cliffs(shader);
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>',glsl.groundNormal).replace('#include <alphamap_fragment>',glsl.groundRock);
    };
    return shade(mat,{after:glsl.groundCutGlow});
  }

  // ---- dripstone, on the floor and under the ceiling
  function roof() {
    const mat = new THREE.MeshLambertMaterial();
    mat.customProgramCacheKey = ()=>'cave-roof';
    mat.onBeforeCompile = shader => {
      Object.assign(shader.uniforms,{roofSheet:{value:roofSheet()}, rockTone:pair([biome.look.cliff.shade,biome.look.cliff.light]), caveInside:inside});
      shader.vertexShader = 'varying vec3 caveNormal;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncaveNormal = normal;');
      shader.fragmentShader = glsl.roofHead+shader.fragmentShader.replace('#include <color_fragment>',glsl.dripFade+glsl.roofColours).replace('#include <normal_fragment_maps>',glsl.roofNormal);
    };
    return shade(mat);
  }
  const drip = {tones:biome.look.cave.drip,lime:biome.look.cave.lime,coarse:r.lowPower};
  const materials = {spar:shade(gemMaterial({coarse:r.lowPower,time:r.waterTime}),{even:EVEN.gem}), stalagmite:shade(dripMaterial(drip),{even:EVEN.drip})}, own = [];
  const hanging = new THREE.Group(), pose = new THREE.Object3D();
  root.add(hanging);
  const put = (mesh,key,parent = root) => { if (!isReady(key)) { mesh.material.dispose(); mesh.material = missingMaterial(); mesh.userData.pink = true; } mesh.name = named(GROUP.CAVE,key.split(':')[1]); own.push(mesh); parent.add(mesh); return mesh; };
  for (const whole of [vault({roomAt,roofAt,wide,deep,step:S*1.6,hole},roof()),new THREE.Mesh(bed(lat,room,toFloor),roof())]) for (const piece of [...groundPieces(whole).children]) put(piece,'scenery:vault',hanging);
  // What hangs from the ceiling: only what is in view, and each as fine as its size on the screen asks for. The many small ones have no others beside them.
  const dripsReady = isReady('scenery:stalactites'), dripStone = dripsReady ? shade(dripMaterial({...drip,hangs:inside}),{even:EVEN.drip}) : missingMaterial();
  const hangs = stoneField(hanging,dripStone,dripsReady,{levels:({large})=>[0,1,2].map(lod=>dripShape(large ? 3 : 1,lod)), level:dripLevel, name:named(GROUP.CAVE,'stalactites'), kind:'stalactite', pink:!dripsReady});
  const drips = new Set(spikes.map(({x,y,z,wide,long},i)=>{
    pose.position.set(x,y,z); pose.rotation.set(Math.PI,i*2.4,0); pose.scale.set(wide/.13,long,wide/.13); pose.updateMatrix();
    return {x,y:y-long/2,z,w:wide,reach:Math.hypot(long*.56,wide*3.2),matrix:pose.matrix.toArray(),color:[.75+.35*hash(i,5,seed),hash(i,6,seed),0],shape:{seed:'drip',large:long>=.85}};
  }));
  // Nothing of them is there until one looks from inside, and the shader has to be ready by then.
  if (dripsReady) { const first = new THREE.InstancedMesh(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute([],3)),dripStone,1); first.setColorAt(0,new THREE.Color()); first.count = 0; first.receiveShadow = true; first.name = named(GROUP.CAVE,'stalactites'); hanging.add(first); }
  if (halos.length && !r.lowPower && isReady('scenery:spars')) put(shimmer(r,halos),'scenery:spars');
  // The mine is built of the painted timber of the houses, which may still have to dry.
  const timber = new THREE.Group(), lampGlow = 1.6;
  root.add(timber);
  const works = mine && raise(r,mine.all,timber,(mat,layer)=>{ if (layer===LAYER.GLOW) { mat.color.setScalar(lampGlow); return mat; } return shade(mat,{even:EVEN.wood}); },farMine.all);
  works?.ready.then(stands=>{ last.elements.fill(0); if (stands) r.skyShade?.touch(); if (stands) for (const m of timber.children) { m.name = named(GROUP.CAVE,'mine'); if (!isReady('scenery:mine')) { m.material = missingMaterial(); m.userData.pink = true; } } });
  const daylight = hole && shaft(r,{plan,hole,lean,tone:dayTone,murk,pixels,seed});
  if (daylight) { put(daylight.sky,'scenery:daylight',hanging); if (isReady('scenery:daylight')) { for (const m of [daylight.beam,daylight.dust]) { own.push(m); root.add(m); } } else for (const m of [daylight.beam,daylight.dust]) { m.geometry.dispose(); m.material.dispose(); } }

  const down = new THREE.Vector3(), last = new THREE.Matrix4(), projection = new THREE.Matrix4(), frustum = new THREE.Frustum(), site = plan && new THREE.Box3().setFromPoints(plan.mine.map(({x,z})=>new THREE.Vector3(x,1,z)));
  let coarse = false;
  return {
    root, growths, materials, ready:works?.ready ?? Promise.resolve(true), ground, shade, spikes, lamps,
    /** What of the cave keeps the light of its air from what is beside it: the mine. The ceiling is not drawn from above, so it hides nothing. See SkyShade. */
    blockers(to) { for (const mesh of works?.levels[0] || []) to.solid(mesh); },
    /** Whether a point lies in the rock, where nothing grows. */
    solid:(x,z) => roomAt(x,z)<.05,
    /** The height of the floor that is nearest to a point: the camera does not climb over the rock. */
    footAt:(x,z) => h[toFloor[index(x,z)]] ?? 0,
    /** The height of the ground as it is drawn, without the rock that `groundVertex` of caverns.glsl.js cuts off: what the mouse points at. */
    seenAt(x,z,{position:eye,projectionMatrix}) {
      const y = r.gy(x,z), k = index(x,z), foot = h[toFloor[k]] ?? 0;
      if (!ways || y<=foot+LOW) return y;
      const ax = x-eye.x, az = z-eye.z, far = Math.max(.01,Math.hypot(ax,az)), way = (Math.atan2(az,ax)*4/Math.PI+8)%8, one = Math.floor(way);
      const cap = foot+LOW+Math.max(0,lerp(ways[one][k],ways[(one+1)%8][k],way-one)-.4)*Math.max(0,eye.y-foot)/far*.8;
      const {x:fx,y:fz} = focus.value, l = Math.hypot(fx-eye.x,fz-eye.z) || 1, ux = (fx-eye.x)/l, uz = (fz-eye.z)/l, ox = x-fx, oz = z-fz;
      const lane = LANE*Math.hypot(fx-eye.x,foot-eye.y,fz-eye.z)/projectionMatrix.elements[0];
      const whole = Math.max(inside.value,smoothstep(ox*ux+oz*uz,-.3,1.2),smoothstep(Math.abs(ox*uz-oz*ux),lane,lane+1.2));
      return Math.min(y,lerp(cap,Math.max(cap,TOP+1),whole));
    },
    update(camera) {
      const dip = -camera.getWorldDirection(down).y; // sine of how far it looks down
      inside.value = (1-smoothstep(dip,.27,.40))*(1-smoothstep(camera.position.y,TOP-.7,TOP+.1));
      hanging.visible = inside.value>.002;
      focus.value.set(r.cam.x,r.cam.y);
      if (daylight) daylight.beam.material.uniforms.power.value = lerp(.30,.34,inside.value);
      const scale = r.gl.domElement.height/2*camera.projectionMatrix.elements[5]; // pixels per metre at a distance of one metre
      projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      if (projection.equals(last) && pixels.value===scale) return;
      last.copy(projection);
      pixels.value = scale;
      if (hanging.visible) hangs.show(drips,camera,frustum.setFromProjectionMatrix(projection),scale);
      if (!works?.levels.length) return;
      // From afar one does not see the broken edges of the timber.
      coarse = scale/Math.max(.1,site.distanceToPoint(camera.position))<NEAR*(coarse ? 1.08 : 1);
      works.levels.forEach((meshes,i)=>{ for (const m of meshes) m.visible = coarse===(i===1); });
    },
    dispose() {
      root.removeFromParent();
      works?.dispose();
      hangs.dispose();
      dripStone.dispose();
      for (const m of own) { m.geometry.dispose(); m.material.dispose(); if (m.isInstancedMesh) m.dispose(); }
      map.dispose();
    },
  };
}

/** Rock at the height of the floor, under all that stands. From inside one sees it where a wall is left out because the camera stands in it. */
function bed({S,NX,NZ,h}, room, toFloor) {
  const foot = k => toFloor[k]<0 ? 0 : h[toFloor[k]];
  const step = 3, wide = Math.floor((NX-1)/step)+1, deep = Math.floor((NZ-1)/step)+1, pos = [], index = [], under = (i,j)=>room[j*step*NX+i*step]<1.4;
  /** It reaches a little way under the floor, and never above it. */
  const low = (i,j) => { let y = Infinity; for (let b=Math.max(0,j-step);b<=Math.min(NZ-1,j+step);b++) for (let a=Math.max(0,i-step);a<=Math.min(NX-1,i+step);a++) y = Math.min(y,foot(b*NX+a)); return y-.02; };
  for (let j=0;j<deep;j++) for (let i=0;i<wide;i++) pos.push(i*step*S,low(i*step,j*step),j*step*S);
  for (let j=0;j<deep-1;j++) for (let i=0;i<wide-1;i++) {
    if (!(under(i,j) || under(i+1,j) || under(i,j+1) || under(i+1,j+1))) continue;
    const k = j*wide+i, down = k+wide;
    index.push(k,down,k+1,k+1,down,down+1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

/** The air around crystals that shine: one soft disc for each group of them, which faces the camera. */
function shimmer(r, halos) {
  const geo = new THREE.InstancedBufferGeometry(), at = [], tone = [];
  geo.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  geo.setIndex([0,1,2,0,2,3]);
  for (const {x,z,size,color} of halos) { at.push(x,r.gy(x,z)+.42*size,z,.35+.95*size); tone.push(color.r,color.g,color.b); }
  geo.setAttribute('at',new THREE.InstancedBufferAttribute(new Float32Array(at),4));
  geo.setAttribute('tone',new THREE.InstancedBufferAttribute(new Float32Array(tone),3));
  geo.instanceCount = halos.length;
  const mesh = new THREE.Mesh(geo,new THREE.ShaderMaterial({vertexShader:glsl.shimmerVertex, fragmentShader:glsl.shimmerFragment, uniforms:{gemTime:r.waterTime, power:{value:.95}},
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending}));
  mesh.frustumCulled = false; // they lie all over the land
  return mesh;
}

/** Tells the mesh of the ground how far it is to the next floor behind each of its points, in eight directions, and how high the nearest floor lies. Returns the first for the lattice, a list for each direction. */
function openView(geo, {lat:{S,NX,NZ,h},room,toFloor,roomAt}) {
  const at = geo.attributes.position, n = at.count, east = new Float32Array(n*4), west = new Float32Array(n*4), foot = new Float32Array(n);
  // Worked out for the lattice, and evened out there, or the edge of what is cut would be as ragged as the rock.
  const ways = Array.from({length:8},(_,i)=>{
    const a = Math.cos(i*Math.PI/4), b = Math.sin(i*Math.PI/4);
    let list = Float32Array.from(room,(v,k)=>{
      if (v>.35) return 0;
      for (let far=.2;far<FAR;far+=.3) if (roomAt(k%NX*S+a*far,Math.floor(k/NX)*S+b*far)>.35) return far;
      return FAR;
    });
    for (let round=0;round<3;round++) list = list.map((v,k)=>{
      const i = k%NX, j = Math.floor(k/NX);
      if (!i || !j || i===NX-1 || j===NZ-1) return v;
      return (4*v+2*(list[k-1]+list[k+1]+list[k-NX]+list[k+NX])+list[k-NX-1]+list[k-NX+1]+list[k+NX-1]+list[k+NX+1])/16;
    });
    return list;
  });
  for (let i=0;i<n;i++) {
    const x = at.getX(i), z = at.getZ(i), k = clamp(Math.round(z/S),0,NZ-1)*NX+clamp(Math.round(x/S),0,NX-1), floor = toFloor[k]>=0 ? h[toFloor[k]] : 0;
    foot[i] = at.getY(i)<FLOOR ? Math.min(floor,at.getY(i)) : floor;
    for (let n=0;n<4;n++) { east[i*4+n] = ways[n][k]; west[i*4+n] = ways[n+4][k]; }
  }
  geo.setAttribute('caveEast',new THREE.BufferAttribute(east,4));
  geo.setAttribute('caveWest',new THREE.BufferAttribute(west,4));
  geo.setAttribute('caveFoot',new THREE.BufferAttribute(foot,1));
  return ways;
}

/** The ceiling, seen from below. Where the daylight comes in, there is none. */
function vault({roomAt,roofAt,wide,deep,step,hole}, material) {
  const nx = Math.ceil(wide/step)+1, nz = Math.ceil(deep/step)+1, number = new Int32Array(nx*nz).fill(-1), pos = [], index = [];
  const open = (i,j) => roomAt(i*step,j*step)>-1.3, gone = (i,j) => hole && Math.hypot(i*step-hole.x,j*step-hole.z)<hole.wide*(.95+.25*(vnoise(i*.7,j*.7,5)-.5));
  const point = (i,j) => {
    const k = j*nx+i;
    if (number[k]<0) {
      number[k] = pos.length/3;
      // Around the hole the rock goes up like a chimney.
      const x = i*step, z = j*step, near = hole ? 1-smoothstep(Math.hypot(x-hole.x,z-hole.z),hole.wide,hole.wide+1) : 0;
      pos.push(x,roofAt(x,z)+.9*near,z);
    }
    return number[k];
  };
  for (let j=0;j<nz-1;j++) for (let i=0;i<nx-1;i++) {
    const cell = [[i,j],[i+1,j],[i,j+1],[i+1,j+1]];
    if (!cell.some(([a,b])=>open(a,b)) || cell.every(([a,b])=>gone(a,b))) continue;
    const [a,b,c,d] = cell.map(([a,b])=>point(a,b));
    index.push(a,b,c,b,d,c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo,material);
}

/** Daylight: the `sky` in the hole of the ceiling, the `beam` that slants down from it, and `dust` in that. */
function shaft(r, {plan:{beam:{x,z,wide}},hole,lean,tone,murk,pixels,seed}) {
  const color = new THREE.Color(tone), high = 6.4, sides = 40, axis = new THREE.Vector3(lean.x,1,lean.y), out = new THREE.Vector3(), pos = [], normal = [], along = [], index = [];
  for (let j=0;j<=6;j++) for (let i=0;i<=sides;i++) {
    const y = high*j/6, a = i/sides*Math.PI*2, w = wide*.92*(1+.07*Math.sin(3*a+.6)+.05*Math.sin(5*a+2));
    pos.push(x+lean.x*y+Math.cos(a)*w,y+.03,z+lean.y*y+Math.sin(a)*w); along.push(j/6);
    out.set(-Math.sin(a),0,Math.cos(a)).cross(axis).normalize(); normal.push(out.x,out.y,out.z); // square to the slanting beam, or its edge would be hard
    if (i<sides && j<6) { const k = j*(sides+1)+i, up = k+sides+1; index.push(k,up,k+1,k+1,up,up+1); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); geo.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3)); geo.setAttribute('along',new THREE.Float32BufferAttribute(along,1));
  geo.setIndex(index);
  const glowing = {transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, side:THREE.DoubleSide}, uniforms = {tone:{value:color}, caveTime:r.waterTime, murkMap:murk, power:{value:.06}, pixels};
  const beam = new THREE.Mesh(geo,new THREE.ShaderMaterial({...glowing,uniforms,vertexShader:glsl.beamVertex,fragmentShader:glsl.beamFragment(CELLS)}));
  const random = mulberry32(seed+841), count = r.lowPower ? 60 : 150, place = [], own = [];
  for (let i=0;i<count;i++) { const y = .3+5.6*random(), a = random()*6.28, d = wide*.95*Math.sqrt(random()); place.push(x+lean.x*y+d*Math.cos(a),y,z+lean.y*y+d*Math.sin(a)); own.push(random(),random(),random()); }
  const grains = new THREE.BufferGeometry();
  grains.setAttribute('position',new THREE.Float32BufferAttribute(place,3)); grains.setAttribute('own',new THREE.Float32BufferAttribute(own,3));
  const dust = new THREE.Points(grains,new THREE.ShaderMaterial({...glowing,uniforms,vertexShader:glsl.dustVertex(.2),fragmentShader:glsl.dustFragment}));
  const sky = new THREE.Mesh(new THREE.CircleGeometry(wide*1.5,24).rotateX(Math.PI/2).translate(hole.x,8.4,hole.z),new THREE.MeshBasicMaterial({color:color.clone().multiplyScalar(1.5),fog:false}));
  beam.name = dust.name = 'Cave/Daylight';
  return {beam,dust,sky};
}
