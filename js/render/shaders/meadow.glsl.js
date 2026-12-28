// The ground of a meadow, its stones and its plants.
import { rampStop } from './ramp.glsl.js';

export const meadowGroundHead = /* glsl */ `
  varying vec2 spot;
  uniform float brushStrength, grassStrength, colorRange;
  uniform vec3 soilTone[2], turfTone[2], bladeTone[2], landTone[2];
  uniform bool isTurf;
  uniform sampler2D strokes, grassDetail;
`;

export const meadowGroundColours = /* glsl */ `
  #include <color_fragment>
  vec3 earth = groundTone.rgb;
  vec3 field = vec3(spot,groundCover.g);
  vec2 made = vec2(groundTone.a,groundCover.r);
  vec3 dab = texture2D(strokes,field.xy/4.7).rgb-.5;
  vec3 fleck = texture2D(strokes,field.yx/2.1).rgb-.5;
  dab *= brushStrength; fleck *= brushStrength;
  float paint = dot(dab,vec3(.62,.42,.18)) + dot(fleck,vec3(.26,.17,.1));
  float light = smoothstep(-.1,1.1,field.z+paint*.44);
  float grass = smoothstep(-.06,.105,earth.g-earth.r+paint*.17);
  float sand = smoothstep(.3,.58,earth.r);
  float shore = smoothstep(.03,.18,earth.b-earth.r);
  vec3 dirt = mix(soilTone[0],soilTone[1],light);
  vec3 turf = mix(turfTone[0],turfTone[1],light);
  turf += .25*turfTone[1]*dab.b;
  vec3 soil = mix(dirt,turf,grass)*(1.+paint*.52);
  soil += vec3(.076,.060,.038)*smoothstep(.38,.47,fleck.y)*smoothstep(.05,.4,dab.g);
  if (!isTurf) {
    float ridge = sin(field.y*7.+sin(field.x*1.7)+paint*.65);
    float relief = mix(.18,.82,light)+.09*ridge+.19*paint;
    soil = mix(landTone[0],landTone[1],clamp(relief,0.,1.))*(1.+paint*.39);
    soil *= mix(1.,.62,shore);
  } else {
    // Keep the original daubs visible and fade the blades along worn paths.
    float detail = (texture2D(grassDetail,field.xy/4.15).r*255.-128.)/127.;
    float coverage = grassStrength*brushStrength*smoothstep(.25,.88,grass);
    vec3 tips = mix(bladeTone[0],bladeTone[1],light);
    soil *= 1.+coverage*(tips*max(detail,0.)+vec3(.55,.36,.19)*min(detail,0.));
    soil = mix(mix(soil,earth,sand),vec3(.048,.038,.03)*(1.+paint),shore);
  }
  diffuseColor.rgb = soil*(1.+vec3(.55,.14,-.38)*colorRange*(dab.x+field.z-.5));
  // Rock, floor and wall keep their own colour under the same brush; a road stays readable on snow and marsh.
  diffuseColor.rgb = mix(diffuseColor.rgb,earth*(1.+paint*.9)*mix(.78,1.2,light),made.x);
  if (!isTurf) diffuseColor.rgb *= mix(vec3(1.),vec3(.68,.57,.46),made.y);
  // A tile that is not ready arrives pink: keep it pink.
  if (earth.r>.7 && earth.g<.02 && earth.b>.35) diffuseColor.rgb = earth;
`;

export const stonePlace = /* glsl */ `
#include <begin_vertex>
// Large slabs show more brush marks, not larger ones.
rockPos = position*max(vec3(1.),vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz))/.95);
rockNormal = normal;
rockOrigin = instanceMatrix[3].xyz;
rockOrigin.y += position.y*instanceMatrix[1].y;`;

export const stoneColours = /* glsl */ `
  #include <color_fragment>
  vec3 q = rockPos;
  // Project onto the dominant faces in local space so marks turn
  // around the shoulder without stretching into streaks on steep sides.
  vec3 w = rockNormal*rockNormal;
  w *= w;
  w /= max(.001,w.x+w.y+w.z);
  vec2 uv = rockOrigin.xz;
  vec3 a = w.x*texture2D(strokes,q.zy*vec2(.17,.37)+uv).rgb
         + w.y*texture2D(strokes,q.xz*vec2(.21,.245)+uv).rgb
         + w.z*texture2D(strokes,q.xy*vec2(.17,.37)+uv).rgb-.5;
  vec3 b = texture2D(strokes,q.xz+q.y*vec2(-.83,1.42)+uv).rgb-.5;
  float shoulder = rockNormal.y;
  // Let the plane carry the colour. Brush strokes vary mainly in value.
  float dab = a.r+.44*a.g+.24*b.r;
  float up = smoothstep(.3,.76,shoulder+mix(.24,.31,stoneVariation)*dab);
  float dry = smoothstep(-.095,.055,rockOrigin.y+.06*dab);
  vec3 stone = mix(vec3(.58,.64,.76),vec3(1.13,1.12,1.09),up);
  float shade = 1.-smoothstep(-.42,-.14,dab);
  stone *= 1.-.18*shade;
  // Both palettes share the same stroke field and fracture geometry.
  vec3 painted = mix(vec3(.54,.62,.92),vec3(1.33,1.08,.86),up);
  float clay = smoothstep(.08,.31,a.g+.24*b.r);
  painted *= mix(vec3(.94,.97,1.06),vec3(1.22,1.,.84),clay);
  painted = mix(painted,vec3(.39,.46,.69)*(1.+.46*up),shade*.71);
  float ochre = smoothstep(.16,.42,b.r+.48*a.b)*4.*shade*(1.-shade);
  painted = mix(painted,vec3(1.46,1.08,.56),ochre*up*.82);
  float moss = a.r+.48*b.r+.3*b.g;
  float slope = smoothstep(.0,.45,shoulder);
  stone = mix(stone,vec3(.62,.67,.39),smoothstep(.36,.53,moss)*slope*.62);
  painted = mix(painted,vec3(.58,.65,.19),smoothstep(.32,.49,moss)*slope*.87);
  // Shortened normals mark turns in the surface. Catch only worn edges.
  float edge = smoothstep(.035,.22,1.-dot(rockNormal,rockNormal));
  float fleck = smoothstep(.23,.44,a.b+.35*b.g+.28*a.g);
  float scuff = edge*smoothstep(-.18,.22,dab)+fleck*(.45+.55*edge);
  scuff *= smoothstep(.04,.64,shoulder);
  stone += vec3(.59,.56,.49)*scuff;
  painted += vec3(.87,.64,.34)*scuff;
  float foot = smoothstep(.0,.32,q.y+.045*dab);
  stone *= 1.+.35*dab+.14*b.b+.1*b.g;
  painted *= 1.+.46*dab+.16*b.b+.12*b.g;
  stone = mix(stone,painted,stoneVariation)*(.59+.41*foot);
  // Broken seam with a narrow light-facing lip. Fade below pixel scale.
  vec2 fault = texture2D(strokes,uv).rg;
  float kink = abs(q.z-fault.x+.5);
  float split = q.x+(fault.y-.5)*.54+.29*q.z-.24*q.y
              + (.22+.38*fault.x)*kink-.31*abs(kink-.24)+.056*b.g+.029*a.g;
  float px = max(.004,fwidth(split));
  float taper = smoothstep(.0,.54,q.z+.72-fault.x+.29*a.g)*(1.-smoothstep(.018,.09,px));
  float seam = 1.-smoothstep(.0,.019+px,abs(split));
  float lip = 1.-smoothstep(.0,.017+px,abs(split-.024));
  stone *= 1.+taper*(.36*lip-.74*seam);
  float low = 1.-smoothstep(-.12,.26,rockOrigin.y);
  totalEmissiveRadiance += bounceLight*low*low*(1.-up*.85)*(.55+.9*dab);
  diffuseColor.rgb *= stone*mix(vec3(.28,.31,.4),vec3(1.),dry);
`;

export const plantVertexHead = (ears) => /* glsl */ `varying vec4 plantTint;\n${ears ? 'attribute float ear; varying float onEar;\n' : ''}`;

export const plantTintVertex = (colourVertex, ears) => /* glsl */ `
float rank = floor(instanceColor.r*.5);
vec3 tint = vec3(instanceColor.r-2.*rank,instanceColor.gb);
${colourVertex}
float seed = fract(dot(instanceMatrix[3].xz,vec2(.754877,.56984)));
plantTint = vec4(tint,seed*2.-1.);${ears ? 'onEar = ear;' : ''}`;

export const plantFragmentHead = (ramp, ears) => /* glsl */ `varying vec4 plantTint; uniform vec3 plantTone, plantPivot;
  ${ramp ? rampStop+plantDye(ears) : 'vec3 dyed(vec3 c) { return c; }'}
`;

export const plantColours = (ears) => /* glsl */ `
#include <color_fragment>
vec3 paint = mix(dyed(plantPivot*diffuse*plantTint.rgb),dyed(diffuseColor.rgb),plantTone.z);
paint *= 1.+plantTone.x*plantTint.w*vec3(.44,.08,-.36);
float grey = dot(paint,vec3(.2126,.7152,.0722));
diffuseColor.rgb = mix(vec3(grey),paint,plantTone.y);${ears ? '\ntotalEmissiveRadiance += step(.5,onEar)*shine*(.3+paint);' : ''}`;

// Some of the paint shows through, so that blades of one tuft still differ.
export const plantDye = ears => /* glsl */ `
  uniform vec3 dye[4];
  ${ears ? 'uniform vec3 earDye[4], shine; varying float onEar;' : ''}
  vec3 dyed(vec3 c) {
    float light = dot(c,vec3(.2126,.7152,.0722));
    float at = 1.3*sqrt(light)-.06;
    vec3 tone = pow(${ears ? 'onEar>.5 ? stop(earDye,at) : ' : ''}stop(dye,at),vec3(2.2));
    return mix(c*dot(tone,vec3(.2126,.7152,.0722))/max(light,.004),tone,.8);
  }
`;

export const plantThinning = (ranks, fade) => /* glsl */ `
#define RANKS ${ranks}.
uniform float turfFull, turfNone, turfShare;
float densityAt(float away) { float left = clamp((turfNone-away)/(turfNone-turfFull),0.,1.); return left*left*left; } // turfDensity()
float grownAt(float rank, float away) { return rank<.5 ? 1. : clamp((1.+${fade}-rank/RANKS/max(1e-5,turfShare*densityAt(away)))/${fade},0.,1.); } // turfGrown()
// What is left of the shadow of a plant with this place in the map of shadows.
float shadeLeft(float place, float away) { return place<.05 ? 1. : grownAt(max(1.,(place-.1)/.9*RANKS),away); }
`;

export const contactVertex = /* glsl */ `varying vec2 uv0;
void main(){ uv0=uv*2.0-1.0; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0); }`;

export const contactFragment = /* glsl */ `varying vec2 uv0;
void main(){gl_FragColor=vec4(0.09,0.067,0.07,0.42*(1.0-smoothstep(0.0,1.0,length(uv0))));}`;
