import { isReady } from '../status.js';
import { missingMaterial } from '../missing.js';
import { lavaSurface } from './drylands.js';
import { voidSurface } from './void.js';
import * as THREE from 'three';
import { fractureMap } from './frost.js';
import { riverHead, riverSurface } from '../shaders/river.glsl.js';

/** The colour of the water of a biome, as it differs from the usual one. */
export const waterTint = biome => ({marsh:0xdeb887,dunes:0xaaffed})[biome.id] ?? 0xffffff;

// The painted water of the campaign and the playground. The height of the wet stones is recorded with the bed so
// the reflected bank and the thin waterline follow the same silhouettes.
export function dressRiver(r, biome, seed, {stones, rafts, anchor}) {
  const level = r.water.position.y;
  const {NX,NZ,S} = r.lat;
  const spanX = (NX-1)*S, spanZ = (NZ-1)*S;
  // One bed map for the whole world, as fine as a texture allows.
  const width = Math.min(r.lowPower ? 1024 : 2048, Math.ceil(spanX*24)), height = Math.round(width*spanZ/spanX);
  const step = spanX/width, stepZ = spanZ/height;
  const heights = new Uint8Array(width*height);
  const encode = y => Math.round(255*THREE.MathUtils.clamp(.5+2*(y-level),0,1));
  for (let j=0;j<height;j++) for (let i=0;i<width;i++) heights[j*width+i] = encode(r.gy(i*step,j*stepZ));
  // Stamp what breaks the surface into the bed, so the waterline and the reflected bank follow it.
  function stamp(x,z,w,d,value) {
    const u = x/step, v = z/stepZ;
    for (let j=Math.max(0,Math.ceil(v-d/stepZ));j<Math.min(height,v+d/stepZ);j++)
      for (let i=Math.max(0,Math.ceil(u-w/step));i<Math.min(width,u+w/step);i++) {
        const f = .73-((i-u)*step/w)**2-((j-v)*stepZ/d)**2;
        if (f>0) heights[j*width+i] = Math.max(heights[j*width+i],value(Math.sqrt(f)));
      }
  }
  for (const s of stones) stamp(s.x,s.z,s.w,s.d,f=>encode(s.y+s.h*f));
  // Keep the clean bed for ice, before adding shadows from floating leaves.
  const bareBed = heights.slice();
  for (const p of rafts) stamp(p.x,p.z,p.w*1.2,p.w*1.2,()=>encode(level-.058));
  function depthMap(data) {
    const map = new THREE.DataTexture(data,width,height,THREE.RedFormat);
    map.minFilter = map.magFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    return map;
  }
  const still = {value:false}, frozen = {value:false}, rippleStart = {value:-10};
  const focus = {value:new THREE.Vector2()}, anchored = {value:anchor || focus.value};
  const river = {still,frozen,rippleStart,focus};
  // The river, or the lava that runs in its bed, may not be ready.
  if (!isReady('scenery:water') || !isReady(biome.id==='ashlands' ? 'tile:LAVA' : 'tile:SHALLOW')) {
    r.water.material = missingMaterial();
    return river;
  }
  const bank = depthMap(heights), iceBank = depthMap(bareBed);
  const mat = r.water.material;
  mat.addEventListener('dispose',()=>{ bank.dispose(); iceBank.dispose(); });
  mat.customProgramCacheKey = ()=>'meadow-river';
  mat.roughness = .86;
  mat.metalness = 0;
  const region = new THREE.Vector4(-step/2,-stepZ/2,spanX,spanZ);
  if (biome.id==='ashlands') {
    lavaSurface(mat,r.waterTime,iceBank,region);
    return river;
  }
  if (biome.look.ground.crust) {
    voidSurface(r,mat,iceBank,region,biome.look.glow);
    return river;
  }
  mat.onBeforeCompile = shader => {
    shader.uniforms.waterTint = {value:new THREE.Color(waterTint(biome))};
    shader.uniforms.frozen = frozen;
    shader.uniforms.fractures = {value:fractureMap()};
    shader.uniforms.still = still;
    shader.uniforms.rippleStart = rippleStart;
    shader.uniforms.riverTime = r.waterTime;
    shader.uniforms.bank = {get value() { return frozen.value ? iceBank : bank; }};
    shader.uniforms.region = {value:region};
    shader.uniforms.focus = focus;
    shader.uniforms.anchor = anchored;
    shader.fragmentShader = riverHead + shader.fragmentShader.replace('#include <normal_fragment_begin>', riverSurface);
  };
  return river;
}
