import * as THREE from 'three';
import { workshop } from '../buildings/workshop.js';
import { HIGH, WIDE } from './atlas.js';
import { GROUND, species } from './species.js';
import { perform } from './work.js';

// The materials of trees. Every species has one painted sheet for its leaves, bark, herbs and fruit, so a tree is one mesh and
// one draw call. Each season is a copy of the material with other colours; all of them share one shader program.

const head = `
attribute vec4 tone, sway;
varying vec4 vTone;
uniform float seconds;
uniform vec3 wind;
`;
// Wind. The tree leans with slow gusts that travel over the land, every pad swings in its own time, and leaves flutter at their
// tips. It is pushed along the wind of the world, however the tree is turned.
const swaying = `
vec3 transformed = position;
vTone = tone;
{
  #ifdef USE_INSTANCING
    mat4 place = modelMatrix*instanceMatrix;
  #else
    mat4 place = modelMatrix;
  #endif
  vec3 push = normalize(wind+vec3(1e-4,0.,0.))*mat3(place), side = vec3(-push.z,0.,push.x);
  float force = length(wind), stand = dot(place[3].xz,vec2(.31,.23)), beat = sway.z*6.283+stand;
  float gust = .55+.45*sin(seconds*.61-stand)*sin(seconds*.23+stand*.4);
  transformed += push*force*sway.x*(.035+.085*gust+.02*sin(seconds*1.9+stand));
  float swing = sin(seconds*1.45+beat)*.6+sin(seconds*2.6+beat*1.7)*.25;
  transformed += force*sway.y*gust*(push*swing*.09+side*cos(seconds*1.1+beat*1.3)*.05+vec3(0.,swing*.045,0.));
  transformed += normal*force*sway.w*sin(seconds*(4.2+sway.z*2.)+beat*5.+dot(position,vec3(5.,3.,7.)))*.016;
}
`;
const fragmentHead = `
varying vec4 vTone;
uniform vec3 ramp[4], turned[4], ground[4];
uniform float share;
vec3 stop(vec3 list[4],float t) {
  t = clamp(t,0.,1.)*3.;
  return t<1. ? mix(list[0],list[1],t) : t<2. ? mix(list[1],list[2],t-1.) : mix(list[2],list[3],t-2.);
}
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
    own = mix(vec3(pale),own,.86)*1.5/(1.+.95*pale);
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
    }
    own = pow(mix(vec3(.36,.26,.18)*(.6+paint.r),c*deep,step(.5,paint.b)),vec3(2.2));
  }
  #if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)
    own *= vColor;
  #endif
  diffuseColor.rgb = own*diffuse;
}
`;
/** What the tone mapping of the renderer (ACES, by day) makes of a colour in linear light. */
function mapped(c) {
  const by = (m,v)=>m.map(r=>r[0]*v[0]+r[1]*v[1]+r[2]*v[2]);
  const film = by([[.59719,.35458,.04823],[.076,.90834,.01566],[.0284,.13383,.83777]],c.map(v=>v*1.05/.6)).map(v=>(v*(v+.0245786)-.000090537)/(v*(.983729*v+.432951)+.238081));
  return by([[1.60475,-.53108,-.07367],[-.10208,1.10813,-.00605],[-.00327,-.07276,1.07602]],film);
}
/**
 * The colours of the sheets are what the owner wants to see, but sun and tone mapping make a colour lighter and much stronger. So look
 * for the paint that ends up as `hex` in light of the given strength. Leaves in the shade get less light than those on top.
 */
function paintFor(hex,light) {
  const goal = [1,3,5].map(i=>(parseInt(hex.slice(i,i+2),16)/255)**2.2);
  let c = goal.map(v=>v*.5);
  for (let i=0;i<60;i++) { const now = mapped(c); c = c.map((v,k)=>Math.min(4,Math.max(.0015,v*Math.min(1.5,Math.max(.6,goal[k]/Math.max(.001,now[k])))**.7))); }
  return new THREE.Vector3(...c.map(v=>(v/light)**(1/2.2)));
}
const LIGHT = [1,1.12,1.25,1.4]; // on leaves of each tone, from shade to highlight, with the sun of the showroom
const colours = list => ({value:list.map((hex,i)=>paintFor(hex,LIGHT[i]))});

/**
 * What all trees of one renderer share. `of(species, season)` gives a material at once and paints its sheet on the first call; wait
 * for `ready(species)` before it is shown. `way` can force where the work is done, see workshop.js.
 */
export function treeMaterials(reduced,anisotropy=8,way) {
  const shop = workshop(way,{thread:new URL('./work-thread.js',import.meta.url),act:perform,most:4,what:'Trees'}), wide = WIDE*(reduced ? .5 : 1);
  const uniforms = {seconds:{value:0}, wind:{value:new THREE.Vector3(.8,0,.45)}}, sheets = new Map(), materials = new Map();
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
  return {shop, uniforms,
    ready:id=>sheet(id).ready,
    caster:id=>sheet(id).caster,
    of(id,season) {
      const key = id+'-'+season;
      if (materials.has(key)) return materials.get(key);
      const {ramp,turned=ramp,share=0} = species[id].seasons[season];
      // The alpha of a leaf only chooses samples. What is on the canvas stays opaque.
      const m = new THREE.MeshLambertMaterial({map:sheet(id).map, side:THREE.DoubleSide, alphaToCoverage:true, blending:THREE.CustomBlending,
        blendSrc:THREE.OneFactor, blendDst:THREE.ZeroFactor, blendSrcAlpha:THREE.ZeroFactor, blendDstAlpha:THREE.OneFactor});
      m.onBeforeCompile = shader=>{
        Object.assign(shader.uniforms,uniforms,{ramp:colours(ramp),turned:colours(turned),ground:colours(GROUND),share:{value:share}});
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
