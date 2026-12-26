// Halls and tunnels under solid rock. meadow.js calls this for a biome whose palette has a `cave`, and it goes only by the ground: whatever stands
// as high as the rock of cave-plan.js is rock, and the rest is floor with a ceiling over it.
//
// One looks into a cave from above, so nothing of it may stand in the way: rock in front of a floor is cut off in the vertex shader, and the ceiling has
// no upper side. Both are there in full as soon as the camera goes down into the hall. Its light comes from the crystals. They never move, so where it
// gets to is worked out once, around the corners of the rock too, and kept in a map of the ground. Daylight falls in through one hole.
import * as THREE from 'three';
import { hash, mulberry32, vnoise } from '../../rng.js';
import { ELEV } from '../../sim/map.js';
import { groundPaint } from '../ground.js';
import { isReady } from '../status.js';
import { missingMaterial } from '../missing.js';
import { named } from '../draw-list.js';
import { cliffFaces } from './cliffs.js';
import { ROCK, SOLID } from './cave-plan.js';
import { CELLS, murkMap } from './void.js';
import { SUNBEAM } from '../shaders/sunbeam.glsl.js';
import * as glsl from '../shaders/caverns.glsl.js';

const {smoothstep, clamp, lerp} = THREE.MathUtils;
const TOP = ROCK*ELEV, FLOOR = 1.9; // metres: how high the rock stands, and what is surely floor
const LOW = .5; // what is left of a wall that would hide the floor behind it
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
  const free = (x,z) => away(x,z)>(stage ? 5 : 0) && r.gy(x,z)>level+.05 && !built?.(x,z) && !inMine(x,z);

  // ---- what stands on the floor
  const growths = [], lamps = [], random = mulberry32(seed+811), taken = [];
  const apart = (x,z,far) => taken.every(t=>Math.hypot(t.x-x,t.z-z)>far+t.far);
  /** Which way the nearest wall lies. */
  const wallAt = (x,z) => { const d = .4, a = roomAt(x-d,z)-roomAt(x+d,z), b = roomAt(x,z-d)-roomAt(x,z+d), l = Math.hypot(a,b) || 1; return {x:a/l,z:b/l}; };
  function crystals(x,z,size,tint) {
    const wall = wallAt(x,z), color = tints[tint], near = roomAt(x,z)<1.6;
    taken.push({x,z,far:size*.34});
    lamps.push({x:x-wall.x*.15,z:z-wall.z*.15,reach:2+2.7*size,power:.34+.58*size,color});
    for (let n=0;n<1+Math.round(3*size);n++) { // small ones gather around it
      const a = random()*6.28, far = n ? (.3+.5*random())*(.5+.5*size) : 0, px = x+far*Math.cos(a), pz = z+far*Math.sin(a), own = n ? size*(.18+.28*random()) : size;
      if (n && (!free(px,pz) || roomAt(px,pz)<.12 || !steady(px,pz,.2))) continue;
      const yaw = near ? Math.atan2(wall.z,-wall.x)+(random()-.5)*1.1 : random()*6.28; // they lean away from the wall
      growths.push({kind:'spar',x:px,z:pz,size:own,tall:.85+.4*random(),yaw,color:color.clone().offsetHSL((random()-.5)*.05,0,(random()-.5)*.06)});
    }
  }
  const hearths = plan?.hearts || Array.from({length:Math.round(wide*deep/90)},(_,i)=>({x:hash(i,1,seed)*wide,z:hash(i,2,seed)*deep,reach:4,tint:Math.floor(hash(i,3,seed)**1.6*3)}));
  for (const heart of hearths) for (let n=0,stand=0;n<260 && stand<4+heart.reach*1.5;n++) {
    const a = random()*6.28, far = heart.reach*Math.sqrt(random()), x = heart.x+far*Math.cos(a), z = heart.z+far*Math.sin(a), space = roomAt(x,z), size = random(), odd = random(), great = stand<(heart.great || 0);
    const own = great ? 2.1+.8*size : (stage ? .42+1.75*size**2.2*(1-.5*far/heart.reach) : .25+.5*size);
    if (space<.2+.1*own || space>(great ? 1.5 : heart.tint===1 ? 2.6 : 1.25) || !free(x,z) || !steady(x,z,.25) || !apart(x,z,.25+.42*own)) continue;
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
  const roofAt = (x,z) => { const space = roomAt(x,z); return space<=0 ? TOP-.12 : TOP-.12+2.4*(1-Math.exp(-space/2.3))+(.75*(vnoise(x*.8,z*.8,seed+821)-.5)+.3*(vnoise(x*2.3,z*2.3,seed+822)-.5))*Math.min(1,space); };
  const hole = plan ? {x:plan.beam.x+lean.x*6.4, z:plan.beam.z+lean.y*6.4, wide:plan.beam.wide} : null;
  const spikes = []; // stalactites: {x, y, z, wide, long}
  for (let j=0;j<deep/.75;j++) for (let i=0;i<wide/.75;i++) {
    const x = (i+random())*.75, z = (j+random())*.75, space = roomAt(x,z), many = vnoise(x*.5,z*.5,seed+823), odd = random(), size = random(), twin = random();
    if (space<.15 || odd>.12+.62*smoothstep(many,.42,.8) || (hole && Math.hypot(x-hole.x,z-hole.z)<hole.wide+.4)) continue;
    const long = .3+1.9*size**2.6, thick = .06+.13*Math.sqrt(long);
    spikes.push({x,y:roofAt(x,z)+.12,z,wide:thick,long});
    // What drips from a large one builds another below it.
    if (long>.8 && twin<.75 && free(x,z) && steady(x,z,.25) && space>.3 && apart(x,z,.3)) {
      const own = Math.min(1.5,long*(.5+.45*twin))*(stage ? 1 : .5);
      growths.push({kind:'stalagmite',x,z,size:own,tall:.8+.5*size,yaw:random()*6.28,color:new THREE.Color(.8+.35*random(),random(),0)});
      taken.push({x,z,far:.3*own});
    }
  }
  // Groups of them stand at the foot of the walls too.
  for (let j=0;j<deep/1.6;j++) for (let i=0;i<wide/1.6;i++) {
    const x = (i+random())*1.6, z = (j+random())*1.6, space = roomAt(x,z), size = random(), odd = random();
    if (odd>.55 || space<.2 || space>1.1 || !free(x,z) || !steady(x,z,.2) || !apart(x,z,.3)) continue;
    growths.push({kind:'stalagmite',x,z,size:(.25+.85*size*size)*(stage ? 1 : .5),tall:.8+.5*random(),yaw:random()*6.28,color:new THREE.Color(.8+.35*random(),random(),0)});
  }

  // None stands between the hall and the camera of the view under the ceiling, whatever its zoom.
  if (plan) {
    const {x,z,yaw} = plan.views.inside, dx = Math.sin(yaw), dz = Math.cos(yaw);
    const blocks = g => { const along = (g.x-x)*dx+(g.z-z)*dz, off = Math.abs((g.x-x)*dz-(g.z-z)*dx); return g.kind==='stalagmite' && along>1 && along<14 && off<.5+.13*along; };
    for (let n=growths.length-1;n>=0;n--) if (blocks(growths[n])) growths.splice(n,1);
  }

  // ---- the light
  const mine = plan && mineWorks(r,plan,{roomAt,seed});
  if (mine) for (const lamp of mine.lamps) lamps.push({...lamp,reach:4.6,power:1.5,color:new THREE.Color('#ff9a45')});
  if (plan) lamps.push({x:plan.beam.x,z:plan.beam.z,reach:9.5,power:.42,color:new THREE.Color('#9fb9e6')}); // the bright floor lights up the hall around it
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

  const inside = {value:0}, pixels = {value:1}, pair = colors => ({value:colors.map(c=>new THREE.Color(c))}), murk = {value:murkMap()};
  const light = {caveGlow:{value:map}, caveSize:{value:new THREE.Vector3(NX,NZ,S)}, caveLean:{value:lean}, caveBeam:{value:plan ? new THREE.Vector4(plan.beam.x,plan.beam.z,plan.beam.wide,gloom) : new THREE.Vector4(-99,-99,.1,gloom)}};
  /** Lets the crystals shine on a material of the land, and keeps most of the sun from it. `glsl` comes after the light. */
  function shade(material, {mirror = false, glows = true, after = ''} = {}) {
    const base = material.onBeforeCompile, key = material.customProgramCacheKey();
    material.customProgramCacheKey = ()=>`${key}|cave${mirror ? '-mirror' : ''}${glows ? '' : '-sun'}${after.length}`;
    material.onBeforeCompile = (shader,gl)=>{
      base.call(material,shader,gl);
      Object.assign(shader.uniforms,light);
      shader.vertexShader = 'varying vec3 caveAt;\n'+shader.vertexShader.replace('#include <begin_vertex>','vec3 caveWhole = position;\n#include <begin_vertex>').replace('#include <project_vertex>',glsl.lightVertex);
      shader.fragmentShader = glsl.lightHead+shader.fragmentShader.replace('#include <lights_fragment_begin>',THREE.ShaderChunk.lights_fragment_begin).replace(SUNBEAM,`${SUNBEAM}\n${glsl.lightSun}`)
        .replace('#include <lights_fragment_end>',`${glows ? glsl.lightGlow(mirror) : '#include <lights_fragment_end>'}\n${after}`);
    };
    return material;
  }

  // ---- the paint of floor and walls
  function ground(controls) {
    const {silt,damp} = biome.look.ground, mat = new THREE.MeshLambertMaterial(), paint = groundPaint(mat,lat), cliffs = cliffFaces(mat,lat,biome.look,strokes,sun,r.lowPower);
    openView(r.terrain.geometry,{lat,room,toFloor,roomAt});
    mat.customProgramCacheKey = ()=>'cave-ground';
    mat.addEventListener('dispose',()=>strokes.dispose());
    mat.onBeforeCompile = shader => {
      paint(shader);
      Object.assign(shader.uniforms,{strokes:{value:strokes}, murkMap:murk, silt:pair(silt), damp:pair(damp), flow:pair(stone), strength:controls.brush, variation:controls.variation,
        level:{value:level}, caveTop:{value:TOP}, caveSky:{value:new THREE.Color(biome.look.air.sky)}, caveInside:inside});
      shader.vertexShader = glsl.groundVertexHead+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfield = position;').replace('#include <project_vertex>',glsl.groundVertex(LOW));
      shader.fragmentShader = glsl.groundHead(CELLS)+shader.fragmentShader.replace('#include <color_fragment>',glsl.groundColours);
      cliffs(shader);
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>',glsl.groundNormal).replace('#include <alphamap_fragment>',glsl.groundRock);
    };
    return shade(mat,{after:glsl.groundCutGlow});
  }

  // ---- dripstone, on the floor and under the ceiling
  function dripstone({roof = false, hangs = false} = {}) {
    const mat = new THREE.MeshLambertMaterial({shadowSide:THREE.DoubleSide});
    mat.customProgramCacheKey = ()=>`cave-drip${roof ? '-roof' : ''}${hangs ? '-hangs' : ''}`;
    mat.onBeforeCompile = shader => {
      Object.assign(shader.uniforms,{strokes:{value:strokes}, murkMap:murk, flow:pair(stone), rockTone:pair([biome.look.cliff.shade,biome.look.cliff.light]), caveInside:inside});
      shader.vertexShader = 'varying vec3 caveNormal;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>\ncaveNormal = ${roof ? 'normal' : 'mat3(instanceMatrix)*normal'};`);
      shader.fragmentShader = glsl.dripHead(CELLS)+shader.fragmentShader.replace('#include <color_fragment>',(hangs ? glsl.dripFade : '')+glsl.dripColours(roof));
    };
    return shade(mat,{after:glsl.dripShine});
  }
  const spar = new THREE.MeshLambertMaterial();
  spar.customProgramCacheKey = ()=>'cave-spar';
  spar.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,{murkMap:murk, caveTime:r.waterTime});
    shader.vertexShader = 'attribute vec3 grow; varying vec3 grown, spot, stands, gemNormal;\n'+shader.vertexShader.replace('#include <begin_vertex>',glsl.gemVertex);
    shader.fragmentShader = glsl.gemHead(CELLS)+shader.fragmentShader.replace('#include <emissivemap_fragment>',glsl.gemGlow);
  };
  const materials = {spar:shade(spar,{glows:false}), stalagmite:dripstone()}, own = [];
  const hanging = new THREE.Group();
  root.add(hanging);
  const put = (mesh,key,parent = root) => { if (!isReady(key)) { mesh.material.dispose(); mesh.material = missingMaterial(); mesh.userData.pink = true; } mesh.name = named('Cave',key.split(':')[1]); own.push(mesh); parent.add(mesh); return mesh; };
  put(vault({roomAt,roofAt,wide,deep,step:S*1.6,hole},dripstone({roof:true,hangs:true})),'scenery:vault',hanging);
  // The many small ones need fewer triangles.
  for (const [some,shape] of [[spikes.filter(s=>s.long>=.85),[3,0]],[spikes.filter(s=>s.long<.85),[2,1]]]) {
    if (!some.length) continue;
    const mesh = new THREE.InstancedMesh(dripShape(...shape),dripstone({hangs:true}),some.length), obj = new THREE.Object3D(), color = new THREE.Color();
    some.forEach(({x,y,z,wide,long},i)=>{
      obj.position.set(x,y,z); obj.rotation.set(Math.PI,i*2.4,0); obj.scale.set(wide/.17,long,wide/.17); obj.updateMatrix();
      mesh.setMatrixAt(i,obj.matrix); mesh.setColorAt(i,color.setRGB(.75+.35*hash(i,5,seed),hash(i,6,seed),0));
    });
    put(mesh,'scenery:stalactites',hanging);
  }
  if (mine) put(new THREE.Mesh(mine.geometry,shade(new THREE.MeshLambertMaterial({vertexColors:true}))),'scenery:mine').castShadow = true;
  const daylight = hole && shaft(r,{plan,hole,lean,tone:dayTone,murk,pixels,seed});
  if (daylight) { put(daylight.sky,'scenery:daylight',hanging); if (isReady('scenery:daylight')) { for (const m of [daylight.beam,daylight.dust]) { own.push(m); root.add(m); } } else for (const m of [daylight.beam,daylight.dust]) { m.geometry.dispose(); m.material.dispose(); } }

  const down = new THREE.Vector3();
  return {
    root, growths, materials, ground, shade, spikes, lamps,
    /** Whether a point lies in the rock, where nothing grows. */
    solid:(x,z) => roomAt(x,z)<.05,
    /** The height of the floor that is nearest to a point: the camera does not climb over the rock. */
    footAt:(x,z) => h[toFloor[index(x,z)]] ?? 0,
    update(camera) {
      const dip = -camera.getWorldDirection(down).y; // sine of how far it looks down
      inside.value = (1-smoothstep(dip,.27,.40))*(1-smoothstep(camera.position.y,TOP-.7,TOP+.1));
      hanging.visible = inside.value>.002;
      pixels.value = r.gl.domElement.height/2*camera.projectionMatrix.elements[5];
      if (daylight) daylight.beam.material.uniforms.power.value = lerp(.30,.34,inside.value);
    },
    dispose() {
      root.removeFromParent();
      for (const m of own) { m.geometry.dispose(); m.material.dispose(); if (m.isInstancedMesh) m.dispose(); }
      map.dispose();
    },
  };
}

/** Tells the mesh of the ground how far it is to the next floor behind each of its points, in eight directions, and how high the nearest floor lies. */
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

/** A cone of dripstone that stands on its foot, 1 m high, with smaller ones beside it. `lod` 0 is the finest. */
export function dripShape(count = 3, lod = 0) {
  const sides = [11,7,5][lod], rows = [9,5,2][lod], random = mulberry32(37), pos = [], normal = [], index = [];
  for (let n=0;n<3;n++) {
    const a = random()*6.28, big = n ? .3+.35*random() : 1, x = n ? .2*Math.cos(a) : 0, z = n ? .2*Math.sin(a) : 0, wide = .17*Math.sqrt(big), bend = (random()-.5)*.09, own = random()*50;
    if (n>=count) break;
    const first = pos.length/3, radius = t => wide*((1-t)**.72*(1+.10*Math.sin(t*17+own)*(1-t))+.35*Math.exp(-t*14)+.03*(1-t));
    for (let j=0;j<=rows;j++) for (let i=0;i<=sides;i++) {
      const t = j/rows, turn = i%sides/sides*Math.PI*2, lump = 1+.12*Math.sin(2*turn+own+4*t)+.07*Math.sin(5*turn+own*3), w = (j===rows ? .004 : radius(t))*lump, slope = (radius(Math.min(1,t+.03))-radius(Math.max(0,t-.03)))/.06/big;
      pos.push(x+Math.cos(turn)*w+bend*t*t,(t*1.04-.04)*big,z+Math.sin(turn)*w);
      const l = Math.hypot(1,slope); normal.push(Math.cos(turn)/l,-slope/l,Math.sin(turn)/l);
    }
    for (let j=0;j<rows;j++) for (let i=0;i<sides;i++) { const k = first+j*(sides+1)+i, up = k+sides+1; index.push(k,up,k+1,k+1,up,up+1); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3));
  geo.setIndex(index);
  return geo;
}

/** A cluster of crystals that lean to the east, about 1 m high: prisms of six sides with a point that is cut a little askew. */
export function sparShape(lod = 0) {
  const count = [11,7,4][lod], random = mulberry32(4177), pos = [], normal = [], grow = [], a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  const face = (corners,tone) => {
    n.crossVectors(a.subVectors(corners[1].p,corners[0].p),b.subVectors(corners[2].p,corners[0].p)).normalize();
    for (const {p,t,side} of corners) { pos.push(p.x,p.y,p.z); normal.push(n.x,n.y,n.z); grow.push(t,tone,side); }
  };
  for (let i=0;i<11;i++) {
    const big = i ? .24+.62*random()**1.3 : 1, turn = i ? (i%2 ? 1 : -1)*(.25+2.3*random()) : .2, tilt = i ? .2+.62*random() : .17, tone = random(), start = random()*6.28, thick = .75+.55*random(), skew = random()-.5, off = i ? .07+.13*random() : 0;
    if (i>=count) break;
    const out = new THREE.Vector3(Math.cos(turn),0,Math.sin(turn)), axis = out.clone().multiplyScalar(Math.sin(tilt)).setY(Math.cos(tilt)), u = new THREE.Vector3(-out.z,0,out.x), v = u.clone().cross(axis), foot = out.clone().multiplyScalar(off).setY(-.06);
    const wide = .105*thick*big**.7, long = big*1.04, sides = 6;
    // The sides of a real crystal are not equally wide.
    const turns = Array.from({length:sides},(_,k)=>start+(k+.28*Math.sin(k*2.6+tone*9))/sides*Math.PI*2);
    const ring = (t,w) => turns.map((s,k)=>({t,p:foot.clone().addScaledVector(axis,long*(t+(t>.5 ? .07*Math.sin(s+skew*6) : 0))).addScaledVector(u,Math.cos(s)*w).addScaledVector(v,Math.sin(s)*w)}));
    const low = ring(0,wide*.86), high = ring(.78+.06*skew,wide), tip = {t:1,side:0,p:foot.clone().addScaledVector(axis,long).addScaledVector(u,skew*wide*.7).addScaledVector(v,(tone-.5)*wide*.6)};
    for (let k=0;k<sides;k++) {
      const m = (k+1)%sides, at = (c,side)=>({...c,side});
      face([at(low[k],-1),at(high[k],-1),at(high[m],1)],tone); face([at(low[k],-1),at(high[m],1),at(low[m],1)],tone); face([at(high[k],-1),tip,at(high[m],1)],tone);
    }
  }
  const geo = new THREE.BufferGeometry();
  for (const [name,list] of [['position',pos],['normal',normal],['grow',grow]]) geo.setAttribute(name,new THREE.Float32BufferAttribute(list,3));
  return geo;
}

/** Timber frames, rails with a cart, and lanterns along the mine of a plan, as one geometry with the places of its `lamps`. */
function mineWorks(r, {mine}, {roomAt,seed}) {
  const pos = [], normal = [], color = [], random = mulberry32(seed+831), m = new THREE.Matrix4(), part = new THREE.Vector3(), tone = new THREE.Color(), lamps = [], turnOnly = new THREE.Matrix3();
  /** A box in the frame `at` (a matrix), at x, y, z, `size` metres large and turned by `spin`. */
  function box(at,x,y,z,size,paint,spin = [0,0,0]) {
    const geo = new THREE.BoxGeometry(...size).toNonIndexed();
    m.makeRotationFromEuler(new THREE.Euler(...spin)).setPosition(x,y,z).premultiply(at);
    turnOnly.setFromMatrix4(m);
    for (let i=0;i<36;i++) {
      part.fromBufferAttribute(geo.attributes.position,i);
      const rough = .9+.2*hash(Math.round(part.x*9),Math.round(part.y*9+part.z*31),7);
      part.applyMatrix4(m); pos.push(part.x,part.y,part.z);
      part.fromBufferAttribute(geo.attributes.normal,i).applyMatrix3(turnOnly); normal.push(part.x,part.y,part.z);
      tone.set(paint).multiplyScalar(rough); color.push(tone.r,tone.g,tone.b);
    }
    geo.dispose();
  }
  const way = [];
  for (let i=1;i<mine.length;i++) { const a = mine[i-1], b = mine[i], long = Math.hypot(b.x-a.x,b.z-a.z); for (let d=0;d<long;d+=.1) way.push({x:lerp(a.x,b.x,d/long),z:lerp(a.z,b.z,d/long)}); }
  // The corners of the line are rounded, as rails are.
  for (let round=0;round<60;round++) for (let i=1;i<way.length-1;i++) { way[i].x = (way[i-1].x+2*way[i].x+way[i+1].x)/4; way[i].z = (way[i-1].z+2*way[i].z+way[i+1].z)/4; }
  const line = way.filter(p=>roomAt(p.x,p.z)>.55), frame = i => { const p = line[i], q = line[Math.min(line.length-1,i+1)], o = line[Math.max(0,i-1)]; return new THREE.Matrix4().makeRotationY(-Math.atan2(q.z-o.z,q.x-o.x)).setPosition(p.x,r.gy(p.x,p.z),p.z); };
  const WOOD = ['#5c452f','#6d5238','#4e3b2a'], IRON = '#5a524c', pick = () => WOOD[Math.floor(random()*3)];
  for (let i=2;i<line.length-2;i+=4) box(frame(i),0,.02,(random()-.5)*.05,[.13,.06,.86+.1*random()],pick(),[0,(random()-.5)*.12,0]);
  for (let i=0;i<line.length-2;i+=2) for (const side of [-.27,.27]) { box(frame(i),.1,.085,side,[.23,.035,.05],IRON); box(frame(i),.1,.115,side,[.23,.025,.032],'#8a8078'); }
  let count = 0;
  for (let i=16;i<line.length-6;i+=17) {
    const at = frame(i), high = 1.8+.12*random();
    for (const side of [-1,1]) {
      box(at,0,high/2-.05,side*.98,[.17,high+.1,.17],pick(),[side*.05,(random()-.5)*.3,0]);
      box(at,0,high-.24,side*.74,[.1,.62,.1],pick(),[side*-.78,0,0]);
    }
    box(at,0,high+.05,0,[.2,.19,2.36],pick(),[(random()-.5)*.04,0,0]);
    for (let n=0;n<3;n++) box(at,.2+n*.16,high+.17,(random()-.5)*.2,[.13,.035,2.1+.3*random()],pick());
    if (count++%2===0) {
      const spot = new THREE.Vector3(.02,high-.34,.55).applyMatrix4(at);
      box(at,.02,high-.14,.55,[.015,.22,.015],IRON); box(at,.02,high-.25,.55,[.13,.025,.13],IRON); box(at,.02,high-.44,.55,[.13,.025,.13],IRON);
      box(at,.02,high-.345,.55,[.085,.15,.085],'#ffffff');
      for (let v=color.length-108;v<color.length;v+=3) { color[v] = 9; color[v+1] = 4.6; color[v+2] = 1.5; } // its light is the brightest thing here
      lamps.push({x:spot.x,z:spot.z});
    }
  }
  // A cart full of ore stands where the tunnel is widest.
  let stop = 0;
  for (let i=20;i<line.length-20;i++) if (roomAt(line[i].x,line[i].z)>roomAt(line[stop].x,line[stop].z)) stop = i;
  const cart = frame(stop);
  for (const side of [-1,1]) {
    box(cart,0,.46,side*.31,[.92,.42,.04],pick(),[side*.14,0,0]); box(cart,side*.45,.46,0,[.04,.42,.62],pick(),[0,0,side*-.1]);
    box(cart,0,.36,side*.345,[.96,.05,.03],IRON); box(cart,0,.62,side*.375,[1,.05,.03],IRON);
    for (const end of [-.27,.27]) for (let n=0;n<4;n++) box(cart,end,.19,side*.27,[.2,.075,.05],IRON,[0,0,n*Math.PI/4]);
  }
  box(cart,0,.27,0,[.84,.06,.54],pick());
  for (let n=0;n<16;n++) box(cart,(random()-.5)*.68,.6+.12*random(),(random()-.5)*.4,[.12+.12*random(),.12+.1*random(),.12+.1*random()],random()<.25 ? '#c98a3c' : '#5d5a60',[random()*3,random()*3,random()*3]);
  const geometry = new THREE.BufferGeometry();
  for (const [name,list] of [['position',pos],['normal',normal],['color',color]]) geometry.setAttribute(name,new THREE.Float32BufferAttribute(list,3));
  return {geometry,lamps};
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
