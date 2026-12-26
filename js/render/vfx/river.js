import { isReady } from '../status.js';
import { missingMaterial } from '../missing.js';
import { lavaSurface } from './drylands.js';
import { voidSurface } from './void.js';
import * as THREE from 'three';
import { fractureMap } from './frost.js';
import { waves } from './water.js';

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
    shader.uniforms.waterTint = {value:new THREE.Color(({marsh:0xdeb887,dunes:0xaaffed})[biome.id] ?? 0xffffff)};
    shader.uniforms.frozen = frozen;
    shader.uniforms.fractures = {value:fractureMap()};
    shader.uniforms.still = still;
    shader.uniforms.rippleStart = rippleStart;
    shader.uniforms.riverTime = r.waterTime;
    shader.uniforms.bank = {get value() { return frozen.value ? iceBank : bank; }};
    shader.uniforms.region = {value:region};
    shader.uniforms.focus = focus;
    shader.uniforms.anchor = anchored;
    shader.fragmentShader = `
      uniform sampler2D bank;
      uniform vec4 region;
      uniform vec2 focus, anchor;
      uniform sampler2D fractures;
      uniform bool frozen;
      uniform vec3 waterTint;
      uniform bool still;
      uniform float rippleStart;
      uniform float riverTime;
      ${waves}
      float depthAt(vec2 p) {
        vec2 uv = (p-region.xy)/region.zw;
        vec2 edge = abs(uv-.5);
        return mix(.5-texture2D(bank,uv).r,.28,smoothstep(.495,.5,max(edge.x,edge.y)));
      }
    ` + shader.fragmentShader.replace('#include <normal_fragment_begin>', `
      #include <normal_fragment_begin>
      vec3 eye = normalize(vViewPosition) * mat3(viewMatrix);
      vec2 p = cameraPosition.xz - (vViewPosition * mat3(viewMatrix)).xz;
      vec2 axis = normalize(vec2(viewMatrix[0].z,viewMatrix[2].z));
      vec2 local = p-anchor;
      // The sun's glitter path follows the view.
      float sunOffset = dot(p-focus,vec2(axis.y,-axis.x))-1.08;
      // Keep the pool's painted surface fixed. Only the local disturbance
      // uses the playback clock, and its envelope goes exactly to zero.
      float flow = still ? 0. : riverTime;
      vec3 w = waterWaves(p,flow*.55);
      float chop = ripples(local*8. + .5*w.yz,flow*1.1);
      float fine = ripples(local*19. + .4*vec2(w.z,chop),-flow*1.5);
      float stroke = .22*w.z+.62*chop+.26*fine;
      float ring = 0.;
      if (still) {
        float age = riverTime-rippleStart;
        float offset = length(local)-age*1.35;
        float envelope = smoothstep(0.,.16,age)*(1.-smoothstep(.3,1.8,age));
        ring = sin(offset*31.)*exp(-offset*offset*11.)*envelope;
        stroke = stroke*.22 + ring;
      }
      float depth = depthAt(p);
      float shoal = 1.-smoothstep(.0,.28,depth);
      // Look back up the bank along the reflected ray. Narrow strokes break
      // the long dark projections of the reeds as the surface moves.
      vec2 ray = axis*clamp(length(eye.xz)/eye.y,.15,2.4);
      float reach = .47+.21*stroke+.14*ripples(local*5.,flow*.4);
      float shade = 1.-smoothstep(-.05,.26,depthAt(p-ray*reach));
      shade = max(shade*.76,1.-smoothstep(-.04,.24,depthAt(p-ray*reach*.45)));
      float sky = smoothstep(-.65,.72,w.x+.3*w.y+.12*stroke);
      vec3 body = mix(vec3(.029,.074,.105),vec3(.072,.166,.25),sky);
      body *= 1.+.12*stroke+.07*fine;
      body *= mix(1.,.55,smoothstep(.34,.47,depth)); // deep water, which cannot be waded
      body = mix(body,vec3(.018,.034,.033)*(1.+stroke*.36),max(shade,.87*shoal));
      float crest = chop+.48*fine+.27*w.z;
      if (still) crest = crest*.64 + ring*.76;
      float sun = 1.-smoothstep(.03,.52,abs(sunOffset+.22*stroke+.12*w.y));
      float shine = sun*(.06+1.35*smoothstep(.48,1.14,crest))*(1.-shade);
      body += vec3(.96,.54,.27)*shine*(1.-eye.y*.86);
      body += vec3(.19,.21,.21)*smoothstep(1.24,1.7,crest);
      float rim = 1.-smoothstep(.002,.016+fwidth(depth),abs(depth-.024-.012*stroke));
      body += vec3(.36,.35,.27)*rim*smoothstep(-.23,.56,stroke);
      float opacity = still ? .79-.37*shoal+.12*(1.-eye.y) : .97-.24*shoal;
      diffuseColor = vec4(body*waterTint, opacity+.23*rim);
      if (frozen) {
        // The pale lip stays locked to the surface. The darker split below
        // it shifts slightly with the eye, like a fault seen through glass.
        vec2 uv = local*.112+.5;
        float seam = texture2D(fractures,uv).r;
        float fault = texture2D(fractures,uv-eye.xz*.0036,1.1).r;
        vec2 grain = vec2(dot(local,vec2(.8,.6)),dot(local,vec2(-.6,.8)));
        float haze = current(grain*vec2(.62,1.42)+.13*w.y)+.24*current(grain*5.);
        float frost = smoothstep(.16,.92,shoal+.23*haze+.13*chop);
        vec3 ice = mix(vec3(.065,.14,.208),vec3(.195,.311,.38),
                       smoothstep(-1.,1.,haze+.21*w.z));
        ice = mix(ice,vec3(.52,.63,.65),.84*frost);
        float contact = 1.-smoothstep(.0,.075,depth);
        ice *= (1.-.46*contact)*(1.-.34*shade)*(1.+.054*fine+.06*chop);
        ice = mix(ice,vec3(.025,.092,.159),.83*fault);
        ice += vec3(.39,.4,.38)*seam*(.72+.35*w.y);
        // Long, soft sky reflections pass over the fixed fractures.
        float band = dot(local,vec2(.52,-.85))+.12*w.y+.04*w.z;
        float light = 1.-smoothstep(.0,.68,abs(band+.82*sin(riverTime*.36)+eye.x));
        float facet = smoothstep(.36,.44,light+.16*haze+.05*chop);
        ice += vec3(.115,.14,.16)*(.59*light+.41*facet)*(.45+.55*sky);
        ice += vec3(.53,.49,.38)*light*seam*smoothstep(.22,.69,w.z);
        diffuseColor = vec4(ice,.96);
      }
    `);
  };
  return river;
}
