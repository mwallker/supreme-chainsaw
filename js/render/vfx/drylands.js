import * as THREE from 'three';
import { vnoise } from '../../rng.js';
import { waves } from './water.js';
import { groundPaint } from '../ground.js';
import { cliffFaces } from './cliffs.js';

// Ridge the dry sand of the terrain lattice before anything is placed on it. `weight` says how much of a
// lattice point is loose sand: 0 keeps it flat.
export function shapeDunes({S,NX,NZ,h}, seed, level, weight) {
  for (let j=0;j<NZ;j++) for (let i=0;i<NX;i++) {
    const k = j*NX+i, x = i*S, z = j*S;
    const dry = THREE.MathUtils.smoothstep(h[k],level+.04,.05)*weight(k,x,z);
    if (!dry) continue;
    const bend = vnoise(x*.31,z*.24,seed);
    const ridge = .5+.5*Math.sin(1.34*z-.61*x+3*bend);
    h[k] += dry*(.48*ridge*ridge+.23*vnoise(x*.28,z*.32,seed+1));
  }
}

// Gap between the two closest basalt centres, plus a tint per broken plate.
// A bounded jitter keeps the search local. Warp the sampling point before
// measuring gaps so fractures branch along the same folds as the crust.
const basalt = `
  vec2 plates(vec2 p) {
    vec2 cell = floor(p), f = fract(p);
    float first = 8., second = 8., tint = 0.;
    for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++) {
      vec2 k = vec2(i,j);
      vec2 h = vec2(waterHash(cell+k),waterHash(cell+k+19.7));
      vec2 d = k+.14+.72*h-f;
      float dist = dot(d,d);
      if (dist<first) {
        second = first;
        first = dist;
        tint = h.x;
      } else second = min(second,dist);
    }
    return vec2(sqrt(second)-sqrt(first),tint);
  }
  vec2 warpStone(vec2 p) {
    return p+.18*vec2(current(p*1.6),current(p*1.8+9.))
            +.046*vec2(current(p*6.),current(p*7.+4.));
  }
`;

const sand = `
  vec2 wind = mat2(.89,.46,-.46,.89)*p;
  float swell = current(wind*vec2(.39,.75));
  float lee = smoothstep(.08,.72,elevation+.24*swell);
  float dry = smoothstep(.0,.21,elevation+.025*grain);
  vec3 shade = mix(low[0],low[1],dry);
  vec3 gold = mix(high[0],high[1],lee);
  vec3 base = mix(shade,gold,dry*(.39+.32*swell+.10*grain));
  // Bend the wind field across slopes and let individual crests die out.
  float bend = current(wind*vec2(.78,1.14)+4.);
  float phase = wind.y*13.+3.7*swell+2.35*bend;
  float drift = current(vec2(wind.x*.96,phase*.24)+7.);
  phase += 1.15*drift+.13*grain;
  float ridge = smoothstep(.49,1.,sin(phase))-smoothstep(.59,1.,sin(phase+.77));
  float exposure = current(wind*.82+7.)+.64*drift;
  float ripples = dry*smoothstep(-.44,.44,exposure)*
                  (1.-smoothstep(.6,2.7,fwidth(phase)));
  float grit = current(p*86.)*(1.-smoothstep(.3,1.3,fwidth(p.x)*86.));
  diffuseColor.rgb = base*(1.+strength*(.205*ridge*ripples+.09*grain+.105*grit));
  diffuseColor.rgb *= 1.+variation*vec3(.07,.025,-.09)*swell;
`;

const ash = `
  float dust = current(p*.79)+.45*current(p*2.7)+.36*grain;
  vec2 plate = plates(warpStone(p*2.1)+grain*.025);
  float px = max(.008,fwidth(plate.x));
  float fissure = 1.-smoothstep(.009,.028+px,plate.x);
  float rim = 1.-smoothstep(.0,.032+px,abs(plate.x-.064));
  float powder = smoothstep(-.28,.6,dust);
  float broken = (1.-powder)*(1.-smoothstep(.07,.24,px));
  vec3 coal = mix(low[0],low[1],plate.y);
  vec3 cinder = mix(coal,high[0],powder);
  cinder *= 1.+strength*(.36*grain+broken*(.26*rim-.82*fissure));
  cinder *= 1.+variation*vec3(.14,.02,-.16)*dust;
  diffuseColor.rgb = cinder;
  float bank = 1.-smoothstep(.01,.19,elevation);
  float embers = broken*fissure*smoothstep(.57,.96,current(p*1.68+12.)+.23*grain);
  totalEmissiveRadiance += vec3(.83,.092,.008)*(embers*strength+.13*bank*bank);
`;

export function dryGround(r, biome, controls, strokes) {
  const dunes = biome.id === 'dunes', {sand:shade,crest,coal,dust} = biome.look.ground;
  const pair = colors=>({value:colors.map(c=>new THREE.Color(c))});
  const mat = new THREE.MeshLambertMaterial(), paint = groundPaint(mat,r.lat), cliffs = cliffFaces(mat,r.lat,biome.look,strokes,r.rig.sun,r.lowPower);
  mat.customProgramCacheKey = ()=>'dry-ground-'+biome.id;
  mat.addEventListener('dispose',()=>strokes.dispose());
  mat.onBeforeCompile = shader => {
    paint(shader);
    shader.uniforms.strokes = {value:strokes};
    shader.uniforms.low = pair(shade || coal); // the colours of the palette, see palettes.js
    shader.uniforms.high = pair(crest || [dust,dust]);
    shader.uniforms.strength = controls.brush;
    shader.uniforms.variation = controls.variation;
    shader.uniforms.level = {value:r.water.position.y};
    shader.vertexShader = 'varying vec3 field;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfield = position;');
    shader.fragmentShader = `
      varying vec3 field;
      uniform sampler2D strokes;
      uniform float strength, variation, level;
      uniform vec3 low[2], high[2];
      ${waves}
      ${dunes ? '' : basalt}
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      vec2 p = field.xz;
      float elevation = field.y-level;
      vec3 brush = texture2D(strokes,p/2.7).rgb-.5;
      float grain = dot(brush,vec3(.58,.65,.41))+.3*current(p*13.);
      #include <color_fragment>
      vec3 earth = groundTone.rgb; // the tile's own colour
      vec2 made = vec2(groundTone.a,groundCover.r);
      ${dunes ? sand : ash}
      // Rock, floor and wall keep their own colour under the same grain, and roads stay readable.
      diffuseColor.rgb = mix(diffuseColor.rgb,earth*(1.+.8*grain),made.x);
      diffuseColor.rgb *= mix(vec3(1.),vec3(.7,.6,.52),made.y);
      // A tile that is not ready arrives pink: keep it pink.
      if (earth.r>.7 && earth.g<.02 && earth.b>.35) diffuseColor.rgb = earth;
    `);
    cliffs(shader);
  };
  return mat;
}

// Use the same bed as the river, but no water reflections or foam. The
// cooling crust travels slowly while brighter melt wells up through gaps.
export function lavaSurface(mat, clock, bed, region) {
  mat.customProgramCacheKey = ()=>'ashlands-lava';
  mat.transparent = false;
  mat.onBeforeCompile = shader => {
    shader.uniforms.flowTime = clock;
    shader.uniforms.bed = {value:bed};
    shader.uniforms.region = {value:region};
    shader.fragmentShader = `
      uniform float flowTime;
      uniform sampler2D bed;
      uniform vec4 region;
      ${waves}
      ${basalt}
    `+shader.fragmentShader.replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      vec2 p = cameraPosition.xz-(vViewPosition*mat3(viewMatrix)).xz-region.xy;
      vec2 uv = p/region.zw;
      float depth = .5-texture2D(bed,uv).r;
      float margin = smoothstep(.01,.21,depth);
      vec2 drift = (p-vec2(.068,.009)*flowTime)*vec2(1.05,1.8);
      float tide = current(drift*.81+vec2(.043,-.092)*flowTime);
      vec2 q = warpStone(drift+vec2(.23*tide,.13*sin(drift.x*2.+flowTime*.31)));
      q += .11*vec2(current(q*3.1),current(q*3.7+3.));
      vec2 plate = plates(q);
      // Keep fine cinders in the moving frame, independent of the large folds.
      float scale = max(fwidth(drift.x),fwidth(drift.y));
      float chips = current(drift*63.)*(1.-smoothstep(.007,.023,scale));
      float grit = current(drift*19.+q)*.55+current(q*8.)*.68+.27*chips;
      float gap = plate.x+.055*grit;
      // Plates weld together in cool stretches and split into rafts in hot runs.
      float run = smoothstep(-.64,.52,tide+.36*current(q*2.3)+.15*grit);
      float width = mix(-.024,.24,run)*(.23+.77*margin);
      float aa = max(.008,fwidth(gap)*.57);
      float melt = 1.-smoothstep(width-aa,width+aa,gap);
      float heat = 1.-smoothstep(.0,max(.005,width)+aa,max(.0,gap));
      float glow = exp(-max(0.,gap-width)*10.);
      float pulse = .5+.5*sin(flowTime*1.25+4.*tide+q.x);
      float hot = heat*heat*(.23+.77*pulse)*margin*run;
      float fold = current(q*vec2(4.,17.)+grit*.43);
      vec3 crust = mix(vec3(.016,.013,.019),vec3(.081,.061,.063),plate.y);
      float split = abs(current(drift*5.6+.12*grit)+.16*fold);
      float hairline = (1.-smoothstep(.018,.056+fwidth(split),split))
                        *(1.-smoothstep(.018,.065,scale));
      float lip = 1.-smoothstep(.0,.034+aa,abs(gap-width-.043));
      diffuseColor = vec4(crust*(1.+grit*.42+fold*.27+.45*lip+.28*chips)*(1.-.52*hairline)*(1.-melt),1.);
      totalEmissiveRadiance += (.32+.68*margin)*(
          vec3(.26,.018,.002)*glow*glow
        + vec3(1.32,.105,.003)*melt*(.47+.61*run+.19*grit)
        + vec3(.51,.037,.002)*hairline*run*exp(-gap*3.)
        + vec3(2.1,.94,.085)*hot);
    `);
  };
}
