// Dry ground: the sand of the dunes and the ash of the caldera. The lava is in lava.glsl.js.
import { waves } from './water.glsl.js';

// Gap between the two closest basalt centres, plus a tint per broken plate.
// A bounded jitter keeps the search local. Warp the sampling point before
// measuring gaps so fractures branch along the same folds as the crust.
export const basalt = /* glsl */ `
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

export const drySand = /* glsl */ `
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

export const dryAsh = /* glsl */ `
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
  totalEmissiveRadiance += vec3(.83,.092,.008)*embers*strength+vec3(1.5,.30,.06)*cinder*bank*bank*(.75+.5*grain); // and the light of the lava on what lies beside it
`;

export const dryHead = (dunes) => /* glsl */ `
  varying vec3 field;
  uniform sampler2D strokes;
  uniform float strength, variation, level;
  uniform vec3 low[2], high[2];
  ${waves}
  ${dunes ? '' : basalt}
`;

export const dryColours = (dunes) => /* glsl */ `
  vec2 p = field.xz;
  float elevation = field.y-level;
  vec3 brush = texture2D(strokes,p/2.7).rgb-.5;
  float grain = dot(brush,vec3(.58,.65,.41))+.3*current(p*13.);
  #include <color_fragment>
  vec3 earth = groundTone.rgb; // the tile's own colour
  vec2 made = vec2(groundTone.a,groundCover.r);
  ${dunes ? drySand : dryAsh}
  // Rock, floor and wall keep their own colour under the same grain, and roads stay readable.
  diffuseColor.rgb = mix(diffuseColor.rgb,earth*(1.+.8*grain),made.x);
  diffuseColor.rgb *= mix(vec3(1.),vec3(.7,.6,.52),made.y);
  // A tile that is not ready arrives pink: keep it pink.
  if (earth.r>.7 && earth.g<.02 && earth.b>.35) diffuseColor.rgb = earth;
`;
