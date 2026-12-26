import * as THREE from 'three';
import { workshop } from '../buildings/workshop.js';
import { RAMP_GLSL, paintFor, paintRamp } from '../vfx/paint.js';
import { crownColours, palettes } from '../vfx/palettes.js';
import { breeze, gusts } from '../vfx/wind.js';
import { HIGH, WIDE } from './atlas.js';
import { GROUND, species } from './species.js';
import { perform } from './work.js';

// The materials of trees. Every species has one painted sheet for its leaves, bark, herbs and fruit, so a tree is one mesh and
// one draw call. Each season and biome is a copy of the material with other colours; all of them share one shader program.

const head = `
attribute vec4 tone, sway;
varying vec4 vTone;
varying vec3 vSpot;
varying float vChar;
${gusts}`;
// Wind. The tree leans with slow gusts that travel over the land, every pad swings in its own time, and leaves flutter at their
// tips. It is pushed along the wind of the world, however the tree is turned.
const swaying = `
vec3 transformed = position;
vTone = tone;
vSpot = position;
vChar = tone.w<.05 ? sway.w : 0.; // wood does not flutter, see grow.js
{
  #ifdef USE_INSTANCING
    mat4 place = modelMatrix*instanceMatrix;
  #else
    mat4 place = modelMatrix;
  #endif
  vec3 push = normalize(wind+vec3(1e-4,0.,0.))*mat3(place), side = vec3(-push.z,0.,push.x);
  float force = length(wind), stand = standAt(place[3].xz), beat = sway.z*6.283+stand;
  float gust = gustAt(stand);
  transformed += push*force*sway.x*(.035+.085*gust+.02*sin(seconds*1.9+stand));
  float swing = sin(seconds*1.45+beat)*.6+sin(seconds*2.6+beat*1.7)*.25;
  transformed += force*sway.y*gust*(push*swing*.09+side*cos(seconds*1.1+beat*1.3)*.05+vec3(0.,swing*.045,0.));
  transformed += normal*force*(sway.w-vChar)*sin(seconds*(4.2+sway.z*2.)+beat*5.+dot(position,vec3(5.,3.,7.)))*.016;
}
`;
const fragmentHead = `
varying vec4 vTone;
varying vec3 vSpot;
varying float vChar;
uniform vec3 ramp[4], turned[4], ground[4], rock;
uniform vec4 barkCover, dusting;
uniform float share;
${RAMP_GLSL}
// Uneven, so that neither char nor snow lies on a tree like a coat of paint.
float patches(vec3 p) { return .5+.25*sin(p.x*3.1+sin(p.y*2.3)*1.7)+.25*sin(p.y*4.3+p.z*3.7+sin(p.x*5.1)); }
`;
// Leaves are cut out by the alpha of the sheet. Mipmaps wash it out, so it is raised with every level, or crowns would go bald at a
// distance. The edge is one pixel wide and goes to the samples of the canvas, so it is smooth without blending.
const cutOut = `
vec4 paint = texture2D(map,vMapUv);
{
  vec2 texel = vMapUv*vec2(textureSize(map,0)), dx = dFdx(texel), dy = dFdy(texel);
  float cover = paint.a*(1.+.25*max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy)))));
  // A card seen from its edge would be a thin line, so it fades out before.
  if (vTone.w>.75) cover *= smoothstep(.05,.22,abs(dot(normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition))),normalize(vViewPosition))));
  diffuseColor.a = clamp((cover-.5)/max(fwidth(cover),.001)+.5,0.,1.);
  // Nobody sees wood from inside, and the far side of a trunk would shine through the seams of the near one as fine dots.
  if (diffuseColor.a<.05 || vTone.w<.05 && !gl_FrontFacing) discard;
}
`;
// A leaf looks its colour up by how light it is: its paint, its place on the pad, the sky it sees and the side the sun is on. So
// light is yellow and shade is cool, as on the sheets, where shading alone would only make one green darker.
const coloured = `
{
  vec3 own;
  if (vTone.w<.25) {
    // The sun of the game makes colours stronger and pale ones white, so bark and fruit get paler paint, and white bark is held back.
    own = pow(paint.rgb,vec3(2.2))*vTone.rgb;
    float pale = dot(own,vec3(.3,.59,.11));
    if (vTone.w<.05) own = mix(own,pow(barkCover.rgb,vec3(2.2))*(.5+1.1*pale),clamp(barkCover.a*mix(.8,1.15,patches(vSpot)),0.,1.)); else own *= rock;
    own = mix(vec3(pale),own,.86)*1.5/(1.+.95*pale);
    // Charcoal, with a little of the wood where the fire did not reach, and grey ash on what lies flat.
    float char = smoothstep(.12,.62,vChar+.35*(patches(vSpot*1.3)-.5)*step(.01,vChar));
    float cinder = smoothstep(.55,1.,inverseTransformDirection(normal,viewMatrix).y+.4*(patches(vSpot*2.1)-.5));
    own = mix(own,mix(vec3(.026,.023,.023)+.16*pale,vec3(.19,.178,.17),.65*cinder),char);
    // Dark cracks lie deep and pale plates stand out, so the paint of the bark is also its relief.
    vec2 stepX = dFdx(vMapUv), stepY = dFdy(vMapUv);
    vec3 grey = vec3(.3,.59,.11), alongX = dFdx(-vViewPosition), alongY = dFdy(-vViewPosition), acrossX = cross(alongY,normal), acrossY = cross(normal,alongX);
    float high = dot(paint.rgb,grey), area = dot(alongX,acrossX)*faceDirection;
    vec2 rise = .032*(1.-min(.8,pale))*(vec2(dot(texture2D(map,vMapUv+stepX).rgb,grey),dot(texture2D(map,vMapUv+stepY).rgb,grey))-high);
    normal = normalize(abs(area)*normal-sign(area)*(rise.x*acrossX+rise.y*acrossY));
  }
  else {
    float t = .17+.68*vTone.x*mix(.35,1.,vTone.y)-.1*(1.-vTone.y)+(paint.r-.5)*1.15;
    #if NUM_DIR_LIGHTS > 0
      t += (.34*dot(normal,directionalLights[0].direction)-.1)*vTone.y;
    #endif
    vec3 c;
    float deep = mix(.66,1.,smoothstep(-.3,.06,t)); // below the darkest colour leaves still differ
    if (vTone.w<.75) c = stop(ground,t);
    else {
      float early = fract(paint.g+vTone.z)+.3*(.75-vTone.y); // leaves in the open turn first
      c = mix(stop(ramp,t),stop(turned,t),share>0. ? 1.-smoothstep(share-.08,share+.08,early) : 0.);
      c = mix(c,mix(vec3(.1,.075,.06),vec3(.46,.29,.17),clamp(t,0.,1.)),smoothstep(0.,1.,(1.-vTone.w)*5.*(.7+.6*paint.g))); // scorched
    }
    own = pow(mix(vec3(.36,.26,.18)*(.6+paint.r),c*deep,step(.5,paint.b)),vec3(2.2));
  }
  // Snow and ash lie on what faces the sky and has nothing above it.
  if (dusting.a>0. && (vTone.w<.05 || vTone.w>.75)) {
    float up = inverseTransformDirection(normal,viewMatrix).y, leaf = step(.5,vTone.w);
    float lies = smoothstep(.45,.95,up+.5*(patches(vSpot*1.7)-.5)+(paint.r-.5)*.5)*mix(1.,vTone.y*smoothstep(.45,.9,vTone.x),leaf);
    own = mix(own,pow(dusting.rgb,vec3(2.2)),dusting.a*lies);
  }
  #if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)
    own *= vColor;
  #endif
  diffuseColor.rgb = own*diffuse;
}
`;
const vectors = list => ({value:list.map(c=>new THREE.Vector3(...c))}), colours = ramp => vectors(paintRamp(ramp));
/** A palette's [colour, amount] as one uniform. */
const cover = ([hex,much],paint = paintFor) => ({value:new THREE.Vector4(...paint(hex),much)});
/** Snow, ash and sand lie on the ground with this paint too, so by night a tree is no brighter than the ground. */
const plain = hex => [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);

/**
 * What all trees of one renderer share. `of(species, season, biome)` gives a material at once and paints its sheet on the first call; wait
 * for `ready(species)` before it is shown. `way` can force where the work is done, see workshop.js.
 */
export function treeMaterials(reduced,anisotropy=8,way) {
  const shop = workshop(way,{thread:new URL('./work-thread.js',import.meta.url),act:perform,most:4,what:'Trees'}), wide = WIDE*(reduced ? .5 : 1);
  const sheets = new Map(), materials = new Map();
  const sheet = id => {
    if (sheets.has(id)) return sheets.get(id);
    const map = new THREE.DataTexture(new Uint8Array(wide*wide*HIGH/WIDE*4),wide,wide*HIGH/WIDE);
    Object.assign(map,{magFilter:THREE.LinearFilter, minFilter:THREE.LinearMipmapLinearFilter, generateMipmaps:true, anisotropy});
    const ready = shop.run([{kind:'paint',species:id,wide}]).ready.then(done=>{ if (!done) return; map.image.data = done[0].data; map.needsUpdate = true; });
    // The shadow is drawn from a simpler shape, see tree.js, which draws nothing itself.
    const caster = new THREE.MeshBasicMaterial({map, alphaTest:.4, side:THREE.DoubleSide, colorWrite:false, depthWrite:false});
    const own = {map,ready,caster};
    sheets.set(id,own);
    return own;
  };
  return {shop,
    ready:id=>sheet(id).ready,
    caster:id=>sheet(id).caster,
    /** `biome` names a palette. Without one a tree has the colours of its sheet. */
    of(id,season,biome) {
      const key = [id,season,biome].join('-');
      if (materials.has(key)) return materials.get(key);
      const own = species[id], look = palettes[biome], {ramp,turned,share} = crownColours(own,season,look,own.evergreen ? own : species.alder);
      // The alpha of a leaf only chooses samples. What is on the canvas stays opaque.
      const m = new THREE.MeshLambertMaterial({map:sheet(id).map, side:THREE.DoubleSide, alphaToCoverage:true, blending:THREE.CustomBlending,
        blendSrc:THREE.OneFactor, blendDst:THREE.ZeroFactor, blendSrcAlpha:THREE.ZeroFactor, blendDstAlpha:THREE.OneFactor});
      m.onBeforeCompile = shader=>{
        Object.assign(shader.uniforms,breeze,{ramp:colours(ramp),turned:colours(turned),ground:colours(look?.foot || GROUND),share:{value:share},
          barkCover:cover(look?.bark || ['#ffffff',0]),dusting:cover(look?.dusting || ['#ffffff',0],plain),rock:{value:new THREE.Color(look?.rock || '#ffffff')}});
        shader.vertexShader = head+shader.vertexShader.replace('#include <begin_vertex>',swaying);
        shader.fragmentShader = shader.fragmentShader.replace('void main() {',fragmentHead+'void main() {').replace('#include <map_fragment>',cutOut)
          // Leaves are lit by the shape of their pad, whichever side is seen.
          .replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal *= faceDirection;').replace('#include <normal_fragment_maps>',coloured)
          // The shadow of another pad falls softly on leaves, which already know how much of the sky they see.
          .replace('#include <lights_fragment_begin>',THREE.ShaderChunk.lights_fragment_begin.replace(/(directLight\.color \*= )(\( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap[^;]*);/,'$1mix(1.,$2,vTone.w>.75 ? .55 : vTone.w<.25 ? .72 : 1.);'))
          // Shade stays open and cool, as on the buildings, but warm on wood.
          .replace('#include <lights_fragment_end>','#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= vTone.w<.25 ? vec3(1.6,1.42,1.26) : vec3(1.42,1.4,1.5);');
      };
      m.customProgramCacheKey = ()=>'tree';
      materials.set(key,m);
      return m;
    },
    dispose() { shop.dispose(); for (const {map,caster} of sheets.values()) { map.dispose(); caster.dispose(); } for (const m of materials.values()) m.dispose(); },
  };
}
