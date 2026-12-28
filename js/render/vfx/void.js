// The land that the void has corrupted: dead soil eaten by a dark crust with glowing veins, a rift in place of the river, crystals and
// thorns that grow where the corruption is strongest, and motes that rise from it. meadow.js and river.js call this for a biome whose
// ground has a `crust`, in the campaign and in the playground alike.
import * as THREE from 'three';
import { PLANT } from '../enums.js';
import { hash, mulberry32, vnoise } from '../../rng.js';
import { groundPaint } from '../ground.js';
import { PINK } from '../missing.js';
import { cliffFaces } from './cliffs.js';
import { blightHead, blightColours, blightCliff, riftHead, riftSurface, growthVertex, growthHead, growthGlow, moteVertex, moteFragment, missingMoteFragment } from '../shaders/void.glsl.js';

const {smoothstep} = THREE.MathUtils;

/**
 * Where the corruption is and what grows out of it. `at` is its strength for each point of the lattice, from 0 to 1, and from about .5 on the
 * crust covers the soil. `growths` are {kind, x, z, size, yaw, tone}. On the playground's `stage` it is weaker, and nothing grows there.
 */
export function corruption(r, seed, {stage = null, built = null} = {}) {
  const {S,NX,NZ} = r.lat, level = r.water.position.y, wide = (NX-1)*S, deep = (NZ-1)*S;
  const away = (x,z) => stage ? Math.hypot(x-stage.x,z-stage.z) : Infinity;
  const spread = (x,z) => {
    const patches = .72*vnoise(x*.24,z*.24,seed+401)+.28*vnoise(x*.7,z*.7,seed+402);
    const rift = 1-smoothstep(r.gy(x,z),level,level+.12); // it comes from the rift
    return (patches-.5)*2.1+.44+.4*rift-.3*(1-smoothstep(away(x,z),1,4));
  };
  const flatAt = (x,z,d) => Math.max(Math.abs(r.gy(x+d,z)-r.gy(x-d,z)),Math.abs(r.gy(x,z+d)-r.gy(x,z-d)))<d*1.1;
  const growths = [], STEP = 2.3, random = mulberry32(seed+403);
  for (let j=0;j<deep/STEP;j++) for (let i=0;i<wide/STEP;i++) {
    const x = (i+.15+.7*hash(i,j,seed+404))*STEP, z = (j+.15+.7*hash(i,j,seed+405))*STEP, force = spread(x,z), size = random(), many = Math.floor(random()*4), kind = random()<.58 ? PLANT.CRYSTAL : PLANT.THORN;
    for (let n=0;n<=many;n++) {
      const a = random()*6.28, far = n ? .35+.6*random() : 0, px = x+far*Math.cos(a), pz = z+far*Math.sin(a), yaw = random()*6.28, tone = .75+.5*random(), part = n ? .22+.3*random() : 1;
      // Smaller in the campaign, where a large one would read as an obstacle.
      const own = (stage ? .7+.95*size*size : .3+.25*size)*part;
      if (force<.62 || px<.5 || pz<.5 || px>wide-.5 || pz>deep-.5 || away(px,pz)<(stage?.radius ?? 4.3) || built?.(px,pz)) continue;
      if (r.gy(px,pz)<level+.05 || !flatAt(px,pz,.3)) continue;
      growths.push({kind,x:px,z:pz,size:own,yaw,tone});
    }
  }
  const at = new Float32Array(NX*NZ);
  for (let k=0;k<at.length;k++) at[k] = Math.min(.8,Math.max(0,spread(k%NX*S,Math.floor(k/NX)*S)));
  // The ground is darkest and its veins are brightest at the foot of what grows there.
  for (const g of growths) {
    const reach = .45+1.1*g.size, i0 = Math.round(g.x/S), j0 = Math.round(g.z/S), n = Math.ceil(reach/S);
    for (let j=Math.max(0,j0-n);j<=Math.min(NZ-1,j0+n);j++) for (let i=Math.max(0,i0-n);i<=Math.min(NX-1,i0+n);i++) {
      const near = 1-Math.hypot(i*S-g.x,j*S-g.z)/reach, k = j*NX+i;
      if (near>0) at[k] = Math.max(at[k],Math.min(1,.35+.85*near));
    }
  }
  return {at,growths};
}

// ---- two pictures that repeat, drawn once for every world
const pictures = new Map();
function keep(key, make) {
  if (!pictures.has(key)) pictures.set(key,make());
  return pictures.get(key);
}
/** How many waves of the noise there are until it repeats. */
export const CELLS = 32;
const VEINS = 8; // the side of the picture of veins in metres

/** Four soft noises from -1 to 1. One look at it costs far less than working them out for every pixel. */
export const murkMap = () => keep('murk',()=>{
  const size = 512, data = new Uint16Array(size*size*4), step = CELLS/size, half = THREE.DataUtils.toHalfFloat;
  for (let c=0;c<4;c++) {
    const random = mulberry32(61+c), grid = Float32Array.from({length:CELLS*CELLS},()=>random()*2-1), at = (i,j) => grid[(j%CELLS)*CELLS+i%CELLS];
    for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
      const u = x*step, v = y*step, i = Math.floor(u), j = Math.floor(v), s = (u-i)**2*(3-2*(u-i)), t = (v-j)**2*(3-2*(v-j));
      data[(y*size+x)*4+c] = half((at(i,j)*(1-s)+at(i+1,j)*s)*(1-t)+(at(i,j+1)*(1-s)+at(i+1,j+1)*s)*t);
    }
  }
  const map = new THREE.DataTexture(data,size,size,THREE.RGBAFormat,THREE.HalfFloatType);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
});

/** Veins that branch like roots. Red is the vein, and green how far along it a spot lies, times the red. Coarse levels of it serve as the light around them. */
const veinMap = coarse => keep(`veins/${coarse}`,()=>{
  const size = coarse ? 512 : 1024, unit = size/VEINS, random = mulberry32(4021), canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d',{willReadFrequently:true});
  ctx.fillStyle = '#000';
  ctx.fillRect(0,0,size,size);
  ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'lighten';
  const strands = [];
  function strand(x,y,angle,long,wide,from,order) {
    const step = .07, bend = (random()-.5)*.25;
    for (let far=0;far<long;far+=step) {
      const t = far/long, w = wide*(1-.8*t);
      angle += bend*step*4+(random()-.5)*.62;
      const u = x+Math.cos(angle)*step, v = y+Math.sin(angle)*step;
      strands.push([x,y,u,v,w,from+far,order]);
      x = u; y = v;
      if (order<3 && random()<[.17,.19,.13][order]) strand(x,y,angle+(random()<.5 ? -1 : 1)*(.5+.6*random()),(long-far)*(.35+.4*random()),w*.62,from+far,order+1);
    }
  }
  for (let i=0;i<9;i++) strand((i%3+.2+.6*random())*VEINS/3,(Math.floor(i/3)+.2+.6*random())*VEINS/3,random()*6.28,2.4+1.8*random(),.05+.03*random(),0,0);
  for (const [x,y,u,v,w,far,order] of strands.sort((a,b)=>a[4]-b[4])) {
    const light = [1,.86,.66,.5][order]*Math.min(1,.45+w*18), wide = Math.max(1.3,w*unit);
    ctx.strokeStyle = `rgb(${Math.round(255*light)},${Math.round(255*light*Math.min(1,far/6))},0)`;
    ctx.lineWidth = wide;
    ctx.beginPath();
    for (const dx of [-size,0,size]) for (const dy of [-size,0,size]) {
      const px = x*unit+dx, py = y*unit+dy;
      if (px<-20 || py<-20 || px>size+20 || py>size+20) continue;
      ctx.moveTo(px,py); ctx.lineTo(u*unit+dx,v*unit+dy);
    }
    ctx.stroke();
  }
  const pixels = ctx.getImageData(0,0,size,size).data, data = new Uint8Array(size*size*2);
  for (let i=0;i<size*size;i++) { data[i*2] = pixels[i*4]; data[i*2+1] = pixels[i*4+1]; }
  const map = new THREE.DataTexture(data,size,size,THREE.RGFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = coarse ? 2 : 8;
  map.needsUpdate = true;
  return map;
});

const lit = (r,glow) => ({murkMap:{value:murkMap()}, voidTime:r.waterTime, voidLight:{value:new THREE.Color(glow)}});

// ---- the ground
/** `blight` is what corruption() found. */
export function blightGround(r, biome, controls, strokes, blight) {
  const {soil,crust} = biome.look.ground, pair = colors=>({value:colors.map(c=>new THREE.Color(c))}), map = veinMap(r.lowPower);
  const mat = new THREE.MeshLambertMaterial(), paint = groundPaint(mat,r.lat,blight.at), cliffs = cliffFaces(mat,r.lat,biome.look,strokes,r.rig.sun,r.lowPower);
  mat.customProgramCacheKey = ()=>'void-ground';
  mat.addEventListener('dispose',()=>{ strokes.dispose(); map.dispose(); murkMap().dispose(); }); // the pictures themselves are kept
  mat.onBeforeCompile = shader => {
    paint(shader);
    Object.assign(shader.uniforms,lit(r,biome.look.glow),{strokes:{value:strokes}, veinMap:{value:map}, soil:pair(soil), crust:pair(crust),
      strength:controls.brush, variation:controls.variation, level:{value:r.water.position.y}});
    shader.vertexShader = 'varying vec3 field;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfield = position;');
    shader.fragmentShader = blightHead(r.lowPower,CELLS,VEINS)+shader.fragmentShader.replace('#include <color_fragment>',blightColours);
    cliffs(shader);
    // The veins climb the rock and get weaker on the way up.
    shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>',blightCliff);
  };
  return mat;
}

// ---- the rift
/** It lies in the bed of the river, but one looks down into it. `bed` and `region` are those of river.js. */
export function voidSurface(r, mat, bed, region, glow) {
  mat.customProgramCacheKey = ()=>'void-rift';
  mat.transparent = false;
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,lit(r,glow),{bed:{value:bed}, region:{value:region}});
    shader.fragmentShader = riftHead(CELLS)+shader.fragmentShader.replace('#include <normal_fragment_begin>',riftSurface);
  };
}

// ---- what grows out of it
/** How a crystal cluster or a clump of thorns looks from nearby (0) or further away (1, 2). About 1 m high, with its foot at the origin. */
export function voidGrowth(kind, lod = 0) {
  const pos = [], grow = [], normal = [], crystal = kind===PLANT.CRYSTAL, random = mulberry32(crystal ? 77 : 59);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  /** A triangle. `smooth` are normals for its corners; without them it is flat. */
  const face = (corners, tone, smooth) => {
    n.crossVectors(a.subVectors(corners[1].p,corners[0].p),b.subVectors(corners[2].p,corners[0].p)).normalize();
    corners.forEach(({p,t},i) => { pos.push(p.x,p.y,p.z); normal.push(...(smooth ? smooth[i] : n).toArray()); grow.push(t,tone,+crystal); });
  };
  const count = crystal ? [8,6,4][lod] : [6,5,3][lod], sides = crystal ? [6,4,3][lod] : [5,4,3][lod];
  for (let i=0;i<(crystal ? 8 : 6);i++) {
    const turn = i*2.4+random()*.8, big = i ? .3+.45*random() : 1, tone = random(), lean = crystal ? (i ? .3+.45*random() : .1) : 0, start = random()*6.28, skew = random()-.5, thick = random();
    if (i>=count) break;
    const out = new THREE.Vector3(Math.cos(turn),0,Math.sin(turn)), foot = out.clone().multiplyScalar(i ? .1+.1*thick : 0);
    if (crystal) {
      // A prism that is widest below its point, which is cut off to one side.
      const axis = out.clone().multiplyScalar(Math.sin(lean)).setY(Math.cos(lean)), u = new THREE.Vector3(-out.z,0,out.x), v = u.clone().cross(axis);
      const wide = (.075+.05*thick)*Math.sqrt(big), long = big*(i ? .95 : 1);
      const ring = (t,w) => Array.from({length:sides},(_,k)=>{ const s = start+k/sides*Math.PI*2; return {t, p:foot.clone().addScaledVector(axis,long*t).addScaledVector(u,Math.cos(s)*w).addScaledVector(v,Math.sin(s)*w)}; });
      const low = ring(-.06,wide*.72), high = ring(.74+.08*skew,wide), tip = {t:1, p:foot.clone().addScaledVector(axis,long).addScaledVector(u,skew*wide*.8)};
      for (let k=0;k<sides;k++) {
        const m = (k+1)%sides;
        face([low[k],high[k],high[m]],tone); face([low[k],high[m],low[m]],tone); face([high[k],tip,high[m]],tone);
      }
      continue;
    }
    // A thorn rises outwards and hooks back over the middle.
    const rows = [6,4,2][lod], wide = (.05+.03*thick)*Math.sqrt(big), long = big*(.8+.2*thick), hook = .55+.5*thick;
    const at = t => foot.clone().addScaledVector(out,long*(.42*Math.sin(t*Math.PI*.72)-.3*hook*t*t*t)).addScaledVector(new THREE.Vector3(-out.z,0,out.x),long*.22*skew*t*t).setY(long*(-.05+1.05*Math.sin(t*1.45)));
    let below = null;
    for (let j=0;j<=rows;j++) {
      const t = j/rows, mid = at(t), axis = at(Math.min(1,t+.02)).sub(at(Math.max(0,t-.02))).normalize(), u = new THREE.Vector3(-out.z,0,out.x), v = u.clone().cross(axis).normalize();
      const w = wide*(1-t)**.8*(j%2 && !lod ? 1.12 : 1); // faint knuckles
      const ring = Array.from({length:sides},(_,k)=>{ const s = start+k/sides*Math.PI*2, way = u.clone().multiplyScalar(Math.cos(s)).addScaledVector(v,Math.sin(s)); return {t, way, p:mid.clone().addScaledVector(way,w)}; });
      if (below) for (let k=0;k<sides;k++) {
        const m = (k+1)%sides, list = [below[k],ring[k],ring[m]], rest = [below[k],ring[m],below[m]];
        if (j<rows) face(list,tone,list.map(c=>c.way));
        face(rest,tone,rest.map(c=>c.way));
      }
      below = ring;
    }
  }
  const geo = new THREE.BufferGeometry();
  for (const [name,list] of [['position',pos],['normal',normal],['grow',grow]]) geo.setAttribute(name,new THREE.Float32BufferAttribute(list,3));
  return geo;
}

export function growthMaterial(r, glow) {
  const mat = new THREE.MeshLambertMaterial({side:THREE.DoubleSide});
  mat.customProgramCacheKey = ()=>'void-growth';
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,lit(r,glow));
    shader.vertexShader = 'attribute vec3 grow; varying vec3 grown, stands, spot;\n'+shader.vertexShader.replace('#include <begin_vertex>',growthVertex);
    shader.fragmentShader = growthHead(CELLS)+shader.fragmentShader.replace('#include <emissivemap_fragment>',growthGlow);
  };
  return mat;
}

/** Sparks that rise from the ground around the camera and fade. Drawn as flat pink dots while they are not `ready`. They repeat in a box that moves along with it, so there are always as many. */
export function voidMotes(r, glow, ready = true) {
  const count = r.lowPower ? 160 : 420, BOX = 17, random = mulberry32(911), place = new Float32Array(count*3), own = new Float32Array(count*3);
  for (let i=0;i<count*3;i++) { place[i] = random(); own[i] = random(); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.BufferAttribute(place,3));
  geo.setAttribute('own',new THREE.BufferAttribute(own,3));
  const focus = {value:new THREE.Vector3()}, pixels = {value:1};
  const mat = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, blending:ready ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms:{voidTime:r.waterTime, focus, pixels, voidLight:{value:new THREE.Color(ready ? glow : PINK)}},
    vertexShader:moteVertex(BOX),
    fragmentShader:ready ? moteFragment : missingMoteFragment,
  });
  const points = new THREE.Points(geo,mat);
  points.frustumCulled = false;
  points.name = 'Effects/Void motes';
  return {points,
    update(camera) {
      focus.value.set(r.cam.x,r.gy(r.cam.x,r.cam.y),r.cam.y);
      pixels.value = r.gl.domElement.height/2*camera.projectionMatrix.elements[5];
    },
    dispose() { points.removeFromParent(); geo.dispose(); mat.dispose(); },
  };
}
