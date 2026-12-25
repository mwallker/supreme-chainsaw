import * as THREE from 'three';
import { SHEET, TALL, layout } from './atlas.js';
import { HIGH, WIDE } from './straw.js';
import { IRON } from './iron.js';
import { hang, reliefArea, reliefOf, shareOut } from './painter.js';
import { workshop } from './workshop.js';

// The materials of buildings: their textures, which painter.js paints, and their shaders.

// Worn edges. Every fragment knows its distance to the nearest hard edges of its face (`rim`, see hardEdges in kit.js).
// A narrow band along them is rubbed down to a paler tone of the same material. Its width wanders and it breaks off
// in places, and a soft glow of the same colour leads into it. Thinner than a pixel, the band fades instead of flickering.
const wornVertex = 'attribute vec4 rim, soft;\nvarying vec4 vRim, vSoft;\nvarying vec3 vSpot, vSun;\n';
const wornNoise = `varying vec4 vRim, vSoft;
varying vec3 vSpot, vSun;
vec3 edgeTone(vec3 n) { return mix(vec3(.86,.74,.7),vec3(1.9,1.78,1.46),smoothstep(-.04,.04,dot(n,vSun))); }
float wornHash(vec3 p) { p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float wornNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
  return mix(mix(mix(wornHash(i),wornHash(i+vec3(1,0,0)),f.x),mix(wornHash(i+vec3(0,1,0)),wornHash(i+vec3(1,1,0)),f.x),f.y),
    mix(mix(wornHash(i+vec3(0,0,1)),wornHash(i+vec3(1,0,1)),f.x),mix(wornHash(i+vec3(0,1,1)),wornHash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
`;
const wornFragment = `
float beam = clamp(1.-diffuseColor.a*4.,0.,1.);
if (diffuseColor.a > .27 && diffuseColor.a < .8) {
  vec2 at = vMapUv*vec2(${SHEET}.,${TALL}.);
  float thin = max(fwidth(at.x),fwidth(at.y)), wood = smoothstep(.12,.26,(diffuseColor.r-diffuseColor.b)/max(diffuseColor.r,.01));
  // Close by, the gaps between boards get a clean border again, which the sheet is too coarse for.
  float l = dot(diffuseColor.rgb,vec3(.3,.6,.1)), close = wood*(1.-smoothstep(.35,.8,thin));
  vec3 clean = mix(vec3(.1,.044,.027),diffuseColor.rgb*max(1.,.09/max(l,.01)),smoothstep(.046,.06,l));
  diffuseColor.rgb = mix(diffuseColor.rgb,clean,close);
}
{
  float d = min(min(vRim.x,vRim.y),min(vRim.z,vRim.w));
  if (d < .09) {
    float broad = wornNoise(vSpot*7.), fine = wornNoise(vSpot*38.), pixel = max(fwidth(d),.0008);
    float width = .003+.026*broad*broad+.012*(fine-.35);
    float band = clamp((width-d)/pixel+.5,0.,1.)*clamp(width/pixel*1.4,0.,1.)*smoothstep(.16,.42,broad);
    float glow = exp(-d*42.)*.3;
    vec3 pale = diffuseColor.rgb*1.3+vec3(.13,.085,.05);
    // Beams have real bevels instead, see bar() in kit.js, and carvedNormal gives their edges a colour.
    diffuseColor.rgb = mix(diffuseColor.rgb,pale,max(band*.8,glow)*smoothstep(.3,.8,raised)*(vSoft==vec4(0.) ? 1.-beam : 0.));
  }
  diffuseColor.a = 1.;
}
`;

// Carved stone. The pieces with a relief are looked at along the line of sight, so that the joints lie behind the stones and
// the near stone hides a part of them. The surface itself stays flat. Far away, where a joint is a pixel wide, this fades out, and
// with reduced effects only the normal map is left.
const DEEP = .034, carvedPieces = ['wall','stack']; // as in painter.js; depth of a joint in metres; `wall` joins itself sideways and `stack` upwards
const rectOf = id => { const {x,y,w,h} = layout[id]; return `vec4(${[x/SHEET,y/TALL,w/SHEET,h/TALL].map(v=>v.toFixed(7)).join()})`; };
const carvedHead = 'uniform vec4 reliefPlace, boardPlace;\nuniform sampler2D boardRelief, roundEdge;\n';
const carvedMap = deepest => `
vec2 carvedAt = vMapUv, acrossX = dFdx(vMapUv), acrossY = dFdy(vMapUv);
bool carved = false;
float raised = 1.; // 1 on a stone, 0 at the bottom of a joint
{
  const vec2 sheet = vec2(${SHEET}.,${TALL}.);
  vec4 rects[2] = vec4[2](${carvedPieces.map(rectOf).join()});
  vec3 look = isOrthographic ? vec3(0.,0.,1.) : normalize(vViewPosition);
  mat3 frame = getTangentFrame(-vViewPosition,normalize(vNormal),vMapUv);
  vec3 eye = vec3(dot(frame[0],look),dot(frame[1],look),dot(frame[2],look));
  float coarse = max(length(acrossX*sheet),length(acrossY*sheet)), deep = ${deepest.toFixed(4)}*400.*(1.-smoothstep(2.,5.,coarse));
  for (int i=0;i<2;i++) {
    vec4 r = rects[i];
    vec2 at = (vMapUv-r.xy)/r.zw;
    if (any(lessThan(at,vec2(0.))) || any(greaterThan(at,vec2(1.)))) continue;
    carved = true;
    if (deep<.5) break;
    vec2 way = -eye.xy/max(eye.z,.35)*deep/(sheet*r.zw), here = at, last = at;
    float level = 1., before = 0., under = 0.;
    for (int n=0;n<=20;n++) {
      here = at+way*(1.-level);
      here = i==0 ? vec2(fract(here.x),clamp(here.y,0.,1.)) : vec2(clamp(here.x,0.,1.),fract(here.y));
      under = textureGrad(normalMap,(r.xy+here*r.zw)*reliefPlace.xy+reliefPlace.zw,acrossX*reliefPlace.xy,acrossY*reliefPlace.xy).a-level;
      if (under>=0.) break;
      before = under; level -= 1./20.;
    }
    // Between the last two steps, where the line of sight meets the stone.
    level = max(0.,level+(under>0. ? under/(under-before+1e-4)/20. : 0.));
    here = at+way*(1.-level);
    here = i==0 ? vec2(fract(here.x),clamp(here.y,0.,1.)) : vec2(clamp(here.x,0.,1.),fract(here.y));
    carvedAt = r.xy+here*r.zw;
    raised = level;
    break;
  }
  diffuseColor *= textureGrad(map,carvedAt,acrossX,acrossY);
}
`;
// Roof boards and plaster have only the normal map. Around them it is even, and there the normal stays as it is.
const carvedNormal = `
vec2 onBoards = vMapUv*boardPlace.xy+boardPlace.zw;
vec3 bent = textureGrad(boardRelief,onBoards,acrossX*boardPlace.xy,acrossY*boardPlace.xy).xyz*2.-1.;
bool boarded = !carved && all(greaterThan(onBoards,vec2(0.))) && all(lessThan(onBoards,vec2(1.))) && length(bent.xy)>.012;
vec3 plain = normal;
bool rounded = false;
{
  // The edges of beams are flat in the mesh. A normal map turns the surface over towards each of them, half of the way to the
  // side that lies beyond, so both sides meet in one normal. The rim distances tell where the edges are.
  vec4 reach = abs(vSoft)*.1, rimX = dFdx(vRim), rimY = dFdy(vRim);
  vec3 pointX = dFdx(-vViewPosition), pointY = dFdy(-vViewPosition), a = cross(pointY,plain), b = cross(plain,pointX);
  vec2 at = vMapUv*vec2(${SHEET}.,${TALL}.), atX = acrossX*vec2(${SHEET}.,${TALL}.), atY = acrossY*vec2(${SHEET}.,${TALL}.);
  reach.xy = min(reach.xy,vRim.x+vRim.y); reach.zw = min(reach.zw,vRim.z+vRim.w);
  vec3 sum = plain, tone = vec3(1.);
  float most = 0.;
  // Like the edges of the stones, those of beams are pale where they face the light, up or to the left of the front, and
  // darker where they do not. A bevel has that colour all over, and it runs a little over the sides next to it.
  if (abs(vSoft.x)>.8) { tone = edgeTone(plain); most = 1.; }
  for (int k=0;k<4;k++) {
    if (reach[k]<.002 || vRim[k]>=reach[k]) continue;
    vec4 cut = textureGrad(roundEdge,vec2((at.x+at.y)/256.,vRim[k]/reach[k]),vec2((atX.x+atX.y)/256.,rimX[k]/reach[k]),vec2((atY.x+atY.y)/256.,rimY[k]/reach[k]));
    vec3 lean = cut.xyz*2.-1., towards = -(a*rimX[k]+b*rimY[k])*sign(dot(pointX,a));
    if (dot(towards,towards)<1e-20) continue;
    towards = normalize(towards);
    float share = clamp(lean.x/lean.z,0.,.97);
    sum += share/(1.-share)*(vSoft[k]<0. ? plain*.924+towards*.383 : (plain+towards)*.707)+cross(plain,towards)*lean.y/lean.z;
    rounded = true;
    float lip = .012*cut.a, on = (1.-smoothstep(lip,lip+max(.007,length(vec2(rimX[k],rimY[k]))),vRim[k]))*(vSoft[k]<0. ? 1. : .55);
    if (on>most) { most = on; tone = edgeTone((plain+towards)*.707); }
  }
  if (rounded) normal = normalize(sum);
  diffuseColor.rgb *= mix(vec3(1.),tone,most);
}
if (carved || boarded || rounded) {
  if (rounded) ;
  else if (boarded) normal = normalize(getTangentFrame(-vViewPosition,plain,vMapUv*vec2(${SHEET}.,${TALL}.))*bent);
  else normal = normalize(tbn*(textureGrad(normalMap,carvedAt*reliefPlace.xy+reliefPlace.zw,acrossX*reliefPlace.xy,acrossY*reliefPlace.xy).xyz*2.-1.));
  #if NUM_DIR_LIGHTS > 0
    // Slopes that face the sun shine in full, but those that turn away stay soft, or every joint would be edged in black.
    float fall = dot(plain,directionalLights[0].direction)-dot(normal,directionalLights[0].direction);
    normal = normalize(mix(normal,plain,.6*smoothstep(0.,.25,fall)));
  #endif
}
`;

// Where two parts of a house meet, see joints.js. The shade is a warm brown, and the brushwork below breaks up its outline.
const jointHead = 'uniform sampler2D joints;\nuniform float opened;\nvarying vec2 vJoint;\n';
const jointShade = wood => `
{
  vec2 both = texture2D(joints,vJoint).rg;
  float seen = mix(both.r,both.g,opened), light = dot(diffuseColor.rgb,vec3(.3,.6,.1));
  float least = .27, most = .98;${wood ? `
  // Wood is darker than stone, so the same shade shows less on it. It gets more.
  float brown = smoothstep(.3,.55,(diffuseColor.r-diffuseColor.b)/max(diffuseColor.r,.01)); least += .12*brown; most += .05*brown;` : ''}
  diffuseColor.rgb *= mix(vec3(.27,.20,.19),vec3(1.),smoothstep(least,most,seen+(light-.3)*seen*(1.-seen)));
}
`;

/** An empty picture that is painted later, see `paint` in painter.js. Its first row is v = 0, as in atlas.js. */
function texture(wide,high,anisotropy,colorSpace=THREE.SRGBColorSpace) {
  const map = new THREE.DataTexture(new Uint8Array(wide*high*4),wide,high);
  map.colorSpace = colorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = anisotropy;
  return map;
}
/**
 * A normal map for the pieces with a relief. It covers only the part of the sheet that holds them, and is laid over the sheet
 * by its offset; outside of it the shader keeps the plain normal, see buildingMaterials.
 */
function normalTexture(size,anisotropy,kind) {
  const {x,y,w,h} = reliefArea(size,kind), map = texture(w,h,anisotropy,THREE.NoColorSpace), data = map.image.data;
  for (let i=0;i<data.length;i+=4) { data[i] = data[i+1] = 128; data[i+2] = data[i+3] = 255; } // alpha is the height
  map.repeat.set(size/w,TALL*size/SHEET/h); map.offset.set(-x/w,-y/h);
  return Object.assign(map,{corner:[x,y]});
}

/**
 * The materials shared by every building in one renderer. Painting them takes seconds of work, so a few workers do it, and
 * keepsake.js saves them for the next visit: wait for `ready` before a building is shown. `way` can force where the work is done, see workshop.js.
 */
export function buildingMaterials(reduced,anisotropy=8,way) {
  const part = reduced ? .5 : 1, size = SHEET*part, shop = workshop(way);
  const map = texture(size,TALL*part,anisotropy), leaves = texture(512*part,512*part,anisotropy), thatch = texture(WIDE*part,HIGH*part,anisotropy), ironwork = texture(IRON.wide*part,IRON.high*part,anisotropy);
  const relief = normalTexture(size,anisotropy,'stone'), boards = normalTexture(size,anisotropy,'boards'), rounding = texture(256,32,8,THREE.NoColorSpace);
  thatch.wrapS = rounding.wrapS = THREE.RepeatWrapping;
  map.image.data.fill(255);
  const placeOf = map=>({value:new THREE.Vector4(map.repeat.x,map.repeat.y,map.offset.x,map.offset.y)});
  const materials = {
    solid:new THREE.MeshLambertMaterial({vertexColors:true, map, normalMap:relief}),
    leaf:new THREE.MeshLambertMaterial({vertexColors:true, map:leaves, side:THREE.DoubleSide, alphaTest:.45}),
    straw:new THREE.MeshLambertMaterial({vertexColors:true, map:thatch, side:THREE.DoubleSide, alphaTest:.5}),
    // Iron that lies on a door. Its soft shadow is part of the painting, so it is blended and leaves no depth.
    iron:new THREE.MeshLambertMaterial({vertexColors:true, map:ironwork, transparent:true, depthWrite:false, alphaTest:.02, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-2}),
    glow:new THREE.MeshBasicMaterial({vertexColors:true, map, side:THREE.DoubleSide}), // window panes, coals and lamps
    day:new THREE.MeshBasicMaterial({vertexColors:true, map}), // windows seen from inside; whoever draws the house sets its colour by the hour
  };
  const bare = new THREE.DataTexture(new Uint8Array([255,255]),1,1,THREE.RGFormat); // for whatever has no map of its joints
  bare.needsUpdate = true;
  // Shade on a painted building stays open and violet instead of falling to black.
  const open = 'reflectedLight.indirectDiffuse *= vec3(1.42,1.36,1.5);';
  for (const m of [materials.solid,materials.leaf,materials.straw,materials.iron]) m.onBeforeCompile = function(shader) {
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>','#include <lights_fragment_end>\n'+open);
    if (m===materials.solid) {
      shader.vertexShader = wornVertex+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvRim = rim;\nvSoft = soft;\nvSun = normalMatrix*vec3(-.45,.9,.3);\nvSpot = position;');
      shader.fragmentShader = wornNoise+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>'+wornFragment)
        .replace('#include <map_fragment>',carvedMap(reduced ? 0 : DEEP)).replace('#include <normal_fragment_maps>',carvedNormal);
      shader.fragmentShader = carvedHead+shader.fragmentShader;
      Object.assign(shader.uniforms,{reliefPlace:placeOf(relief), boardPlace:placeOf(boards), boardRelief:{value:boards}, roundEdge:{value:rounding}});
    }
    if (m!==materials.leaf && m!==materials.iron) {
      shader.vertexShader = 'attribute vec2 jointSpot;\nvarying vec2 vJoint;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvJoint = jointSpot;');
      shader.fragmentShader = jointHead+shader.fragmentShader.replace('#include <normal_fragment_begin>',jointShade(m===materials.solid)+'#include <normal_fragment_begin>');
      shader.uniforms.joints = this.shown || {value:bare};
      shader.uniforms.opened = this.opened || {value:0};
    }
    // Leaves and straw are lit by the normal they are given, whichever side is seen.
    if (m!==materials.solid) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  materials.leaf.customProgramCacheKey = ()=>'building-leaf';
  materials.iron.customProgramCacheKey = ()=>'building-iron';
  materials.straw.customProgramCacheKey = ()=>'building-straw';
  materials.solid.customProgramCacheKey = ()=>'building-solid'+(reduced ? '-reduced' : '');
  // Each house has a map of its own joints, so it gets a copy of the material that shares everything else. It stands without
  // shade until its map is baked. When the house goes, `free` keeps the material for the next one: its program would be thrown
  // away with it, and compiled again.
  const own = [], spare = {solid:[], straw:[]};
  const jointed = kind => {
    if (spare[kind].length) return spare[kind].pop();
    const from = materials[kind], m = from.clone(), shown = {value:bare};
    own.push(m);
    m.onBeforeCompile = from.onBeforeCompile; m.customProgramCacheKey = from.customProgramCacheKey;
    return Object.assign(m,{shown, opened:{value:0}, joints:null,
      shade(map) { m.joints = map; shown.value = map || bare; },
      free() { m.shade(null); m.opened.value = 0; spare[kind].push(m); }});
  };
  const textures = {sheet:map, ivy:leaves, straw:thatch, iron:ironwork, relief, boards, rounding};
  const show = () => { for (const t of Object.values(textures)) t.needsUpdate = true; };
  /** Take the textures of an earlier visit, or paint them and keep them for the next one. */
  const make = async () => {
    const [kept] = await shop.run([{kind:'recall',size}]).ready || [];
    if (kept && Object.entries(textures).every(([id,t])=>kept[id]?.length===t.image.data.length)) {
      for (const [id,t] of Object.entries(textures)) t.image.data = kept[id];
      show();
      return;
    }
    const shares = await shop.run(shareOut(shop.size).map(list=>({kind:'paint',list,size}))).ready;
    if (!shares) return; // disposed of meanwhile
    // The margins of normals can overlap, so they are laid down in the order of the sheet.
    const pieces = new Map(shares.flat().map(p=>[p.id,p]));
    for (const id of Object.keys(layout)) {
      const {color,normal} = pieces.get(id), on = normal && {stone:relief,boards}[reliefOf(id)];
      hang(map.image.data,size,color);
      if (on) hang(on.image.data,on.image.width,normal,...on.corner);
    }
    for (const id of ['ivy','straw','iron','rounding']) textures[id].image.data.set(pieces.get(id).data);
    show();
    if ([...pieces.values()].some(p=>p.standin)) return; // the image may arrive next time
    // Copying them for a worker takes a moment, and the workers have the shade of the first house to do before.
    setTimeout(()=>shop.run([{kind:'keep', size, textures:Object.fromEntries(Object.entries(textures).map(([id,t])=>[id,t.image.data]))}]),2000);
  };
  const ready = make();
  return {ready, materials:{...materials, jointed, shop}, dispose() { shop.dispose(); bare.dispose(); for (const t of [...Object.values(textures),...Object.values(materials),...own]) t.dispose(); }};
}
