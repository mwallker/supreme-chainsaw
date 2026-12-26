import { isReady } from '../status.js';
import { missingMaterial } from '../missing.js';
import { lavaSurface } from './drylands.js';
import { voidSurface } from './void.js';
import * as THREE from 'three';
import { fractureMap } from './frost.js';
import { DEEPEST, FASTEST, channelMap, gravelTile, waveTile } from './water-maps.js';
import { riverHead, riverSurface } from '../shaders/river.glsl.js';

/**
 * The water of each biome: how much of red, green and blue it takes away in a metre, the colour of what floats in it, and its bed, which is gravel
 * and mud. `stones` is how much of the bed is gravel.
 */
const WATERS = {
  greenwood:{absorb:[2.3,1.12,1.45], murk:'#1d3838', gravel:'#c9b594', mud:'#5d4c36', stones:1, foam:'#dfe6e2'},
  marsh:{absorb:[3.6,2.7,5.2], murk:'#2d331d', gravel:'#8f8a68', mud:'#4a4430', stones:.45, foam:'#bdb894'},
  barrow:{absorb:[2.3,.8,.62], murk:'#1c3f50', gravel:'#a9b3ba', mud:'#565c60', stones:1, foam:'#e6eef0'},
  dunes:{absorb:[2.7,.72,.50], murk:'#125059', gravel:'#e0bd86', mud:'#b18b58', stones:.22, foam:'#e8e6d6'},
};
/** What the shader of clear water needs, see openWater in river.glsl.js. */
export function waterLook(r, biome) {
  const {absorb,murk,gravel,mud,stones,foam} = WATERS[biome.id] || WATERS.greenwood, color = c => ({value:new THREE.Color(c)});
  return {
    waveTile:{value:waveTile(r.lowPower)}, gravelTile:{value:gravelTile(r.lowPower)},
    waterAbsorb:{value:new THREE.Vector3(...absorb)}, waterMurk:color(murk), bedStone:color(gravel), bedMud:color(mud), bedStones:{value:stones}, foamTone:color(foam),
    skyTone:{value:r.scene.background}, sunTone:{value:r.sun.color}, sunPower:{get value() { return r.sun.intensity; }},
  };
}

// The water of the campaign and the playground. The height of the wet stones is recorded with the bed so that the
// mirrored bank and the foam along the waterline follow the same silhouettes.
export function dressRiver(r, biome, seed, {stones, rafts, anchor, landing}) {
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
  const channel = channelMap(spanX,spanZ,(x,z)=>r.gy(x,z)<level-.03,stones.filter(s=>s.w>.16 && s.y+s.h>level).map(s=>({x:s.x,z:s.z,w:s.w})),landing), look = waterLook(r,biome);
  mat.addEventListener('dispose',()=>channel.dispose());
  mat.roughness = 1;
  mat.defines = {...mat.defines, DEEPEST:DEEPEST.toFixed(3), FASTEST:FASTEST.toFixed(3)};
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,look,{channel:{value:channel}, fallAt:{value:landing ? new THREE.Vector4(landing.x,landing.z,landing.half,1) : new THREE.Vector4()}});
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
