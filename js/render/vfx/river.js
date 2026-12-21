import * as THREE from 'three';
import { mulberry32, vnoise } from '../../rng.js';
import { hx, hz } from '../../sim/hex.js';
import { fractureMap } from './frost.js';
import { waves } from './water.js';

// Showroom only. Record the height of the wet stones along with the bed so
// the reflected bank and the thin waterline follow the same silhouettes.
export function dressRiver(r, groups, biome, seed) {
  const random = mulberry32(biome ? seed : 147);
  const level = r.water.position.y;
  const cx = hx(40,56), cz = hz(40,56);
  const size = 1024, span = 16, step = span/size;
  const x0 = cx-span/2, z0 = cz-span/2;
  const heights = new Uint8Array(size*size);
  const encode = y => Math.round(255*THREE.MathUtils.clamp(.5+2*(y-level),0,1));
  for (let j=0;j<size;j++) for (let i=0;i<size;i++)
    heights[j*size+i] = encode(r.gy(x0+i*step,z0+j*step));

  groups.boulder = [];
  function stone(x,z,w) {
    const y = r.gy(x,z)-.05*w;
    const h = w*(.45+.32*random()), d = w*.82;
    const tint = new THREE.Color(0x89756a).multiplyScalar(.48+.65*random());
    groups.boulder.push([x,y,z,w,h,d,random()*6.28,tint]);
    const u = (x-x0)/step, v = (z-z0)/step;
    for (let j=Math.ceil(v-d/step);j<v+d/step;j++)
      for (let i=Math.ceil(u-w/step);i<u+w/step;i++) {
        const f = .73-((i-u)*step/w)**2-((j-v)*step/d)**2;
        if (f>0) heights[j*size+i] = Math.max(heights[j*size+i],encode(y+h*Math.sqrt(f)));
      }
  }
  // A finite pool may end before the sampling strip. Look for actual
  // submerged ground before walking to either bank.
  function bankEdge(x,side) {
    let edge = cz;
    if (biome && r.gy(x,edge)>=level) {
      for (let d=.1;d<4;d+=.1) {
        if (r.gy(x,cz-d)<level) { edge=cz-d; break; }
        if (r.gy(x,cz+d)<level) { edge=cz+d; break; }
      }
      if (edge===cz) return null;
    }
    while (Math.abs(edge-cz)<5 && r.gy(x,edge)<level) edge+=side*.025;
    return edge;
  }
  for (const side of [-1,1]) for (let x=cx-7;x<cx+7;x+=.09) {
    const edge = bankEdge(x,side);
    if (edge===null) continue;
    const colony = vnoise(x*1.6,side+2,91);
    if (random()<.34) {
      const w = .052+.6*colony*random()**1.5;
      stone(x,edge+side*(random()-.6)*.52,w);
      for (let k=0;k<4;k++) stone(x+random()*.32,edge-side*random()*.44,w*(.14+.4*random()));
    }
    if (biome && (random()>biome.cover || r.gy(x,edge)<level)) continue;
    const z = edge+side*(.04+random()*.43);
    if (biome && r.gy(x,z)<level-.025) continue;
    const scale = (.48+colony**3*1.9+random()*.45)*(biome?.id==='marsh' ? 1.35 : 1);
    groups[random()<.3?'herb':'grass'].push([x,r.gy(x,z)-.01,z,scale,scale*1.6,scale,
      random()*6.28,new THREE.Color(random()<.5?0x929251:0xceaf65)]);
  }
  // Keep the clean bed for ice, before adding shadows from floating leaves.
  const bareBed = heights.slice();
  // Small rafts in the lee of the bank. Leave the charge and freeze demos clear.
  groups.pad = [];
  for (const [dx,side] of [[-2.6,-1],[.5,1],[3.6,-1]]) {
    const edge = bankEdge(cx+dx,side);
    if (edge===null) continue;
    for (let i=0;i<10;i++) {
      const a = i*2.4, radius = .148*Math.sqrt(i);
      const x = cx+dx+radius*Math.cos(a), z = edge-side*.53+radius*Math.sin(a);
      const w = .078+.064*random();
      if (r.gy(x,z)>level-.084) continue;
      // Darken the water beneath each floating leaf.
      const u = (x-x0)/step, v = (z-z0)/step;
      for (let j=Math.ceil(v-w/step);j<v+w/step;j++)
        for (let k=Math.ceil(u-w/step);k<u+w/step;k++)
          if (Math.hypot(j-v,k-u)*step<w) heights[j*size+k] = encode(level-.058);
      groups.pad.push([x,level+.005+i*.0006,z,w,1,w*.86,random()*6.28,
        new THREE.Color(random()<.5?0x777130:0x575922)]);
    }
  }
  function depthMap(data) {
    const map = new THREE.DataTexture(data,size,size,THREE.RedFormat);
    map.minFilter = map.magFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    return map;
  }
  const bank = depthMap(heights), iceBank = depthMap(bareBed);
  const mat = r.water.material;
  mat.addEventListener('dispose',()=>{ bank.dispose(); iceBank.dispose(); });
  mat.customProgramCacheKey = ()=>'meadow-river';
  mat.roughness = .86;
  mat.metalness = 0;
  const frozen = {value:false}, still = {value:false}, rippleStart = {value:-10};
  mat.onBeforeCompile = shader => {
    shader.uniforms.lavaBank = {value:biome?.id==='ashlands'};
    shader.uniforms.waterTint = {value:new THREE.Color(({marsh:0xdeb887,dunes:0xaaffed})[biome?.id] ?? 0xffffff)};
    shader.uniforms.frozen = frozen;
    shader.uniforms.fractures = {value:fractureMap()};
    shader.uniforms.still = still;
    shader.uniforms.rippleStart = rippleStart;
    shader.uniforms.riverTime = r.waterTime;
    shader.uniforms.bank = {get value() { return frozen.value ? iceBank : bank; }};
    shader.uniforms.region = {value:new THREE.Vector3(x0-step/2,z0-step/2,span)};
    shader.fragmentShader = `
      uniform sampler2D bank;
      uniform vec3 region;
      uniform sampler2D fractures;
      uniform bool frozen, lavaBank;
      uniform vec3 waterTint;
      uniform bool still;
      uniform float rippleStart;
      uniform float riverTime;
      ${waves}
      float depthAt(vec2 p) {
        vec2 uv = (p-region.xy)/region.z;
        vec2 edge = abs(uv-.5);
        return mix(.5-texture2D(bank,uv).r,.28,smoothstep(.45,.5,max(edge.x,edge.y)));
      }
    ` + shader.fragmentShader.replace('#include <normal_fragment_begin>', `
      #include <normal_fragment_begin>
      vec3 eye = normalize(vViewPosition) * mat3(viewMatrix);
      vec2 p = cameraPosition.xz - (vViewPosition * mat3(viewMatrix)).xz;
      vec2 axis = normalize(vec2(viewMatrix[0].z,viewMatrix[2].z));
      vec2 local = p-region.xy-region.z*.5;
      float sunOffset = dot(local,vec2(axis.y,-axis.x))-1.08;
      // Anchor the wind to the river while the camera orbits.
      vec2 q = vec2(local.x-local.y,local.x+local.y)*.7071;
      // Keep the pool's painted surface fixed. Only the local disturbance
      // uses the playback clock, and its envelope goes exactly to zero.
      float flow = still ? 0. : riverTime;
      vec3 w = waterWaves(p,flow*.55);
      float chop = current(q*vec2(7.,38.) + vec2(w.y,w.z*.7-flow*1.3));
      float fine = current(q*vec2(17.,85.) + vec2(w.z,chop*.64-flow*1.9));
      float stroke = .45*w.z+.65*chop+.36*fine;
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
      float reach = .47+.21*stroke+.14*current(q*vec2(22.,2.));
      float shade = 1.-smoothstep(-.05,.26,depthAt(p-ray*reach));
      shade = max(shade*.76,1.-smoothstep(-.04,.24,depthAt(p-ray*reach*.45)));
      float sky = smoothstep(-.65,.72,w.x+.36*w.y+.23*stroke);
      vec3 body = mix(vec3(.029,.074,.105),vec3(.072,.166,.25),sky);
      body *= 1.+.13*stroke+.05*fine;
      body = mix(body,vec3(.018,.034,.033)*(1.+stroke*.36),max(shade,.87*shoal));
      float crest = chop+.48*fine+.27*w.z;
      if (still) crest = crest*.64 + ring*.76;
      float sun = 1.-smoothstep(.03,.52,abs(sunOffset+.22*stroke+.12*w.y));
      float shine = sun*(.06+1.35*smoothstep(.48,1.14,crest))*(1.-shade);
      body += vec3(.96,.54,.27)*shine*(1.-eye.y*.86);
      body += vec3(.29,.32,.32)*smoothstep(1.13,1.52,crest);
      float rim = 1.-smoothstep(.002,.016+fwidth(depth),abs(depth-.024-.012*stroke));
      body += vec3(.36,.35,.27)*rim*smoothstep(-.23,.56,stroke);
      float opacity = still ? .79-.37*shoal+.12*(1.-eye.y) : .97-.24*shoal;
      diffuseColor = vec4(body*waterTint, opacity+.23*rim);
      if (lavaBank) {
        vec2 drift = local*vec2(1.6,2.4)-vec2(.055,.014)*riverTime;
        float grain = current(drift*8.);
        float folds = current(drift*2.7+.23*grain);
        float crust = abs(current(drift+.21*folds)+.13*folds+.05*grain);
        float heat = (1.-smoothstep(.015,.39,crust))*(1.-.6*shoal);
        vec3 basalt = vec3(.046,.032,.038)*(1.+.51*folds+.29*grain);
        diffuseColor = vec4(mix(basalt,vec3(.52,.064,.006),heat),1.);
        totalEmissiveRadiance += vec3(1.1,.19,.008)*heat*heat;
      }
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
  return {still,frozen,rippleStart};
}
