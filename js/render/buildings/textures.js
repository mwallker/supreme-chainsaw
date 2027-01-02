import * as THREE from 'three';
import { LAYER, SKY_WAY, SUN_WAY, TASK, TEXTURE } from '../enums.js';
import { seesSky } from '../vfx/sky-shade.js';
import { SHEET, TALL, layout } from './atlas.js';
import { HIGH, WIDE } from './straw.js';
import { IRON } from './iron.js';
import { hang, reliefArea, reliefOf, shareOut } from './painter.js';
import { workshop } from './workshop.js';
import { carvedHead, carvedMap, carvedNormal, jointHead, jointShade, levelHead, levelShare, wornFragment, wornNoise, wornVertex } from '../shaders/buildings.glsl.js';
import { after } from '../../platform/time.js';

// The materials of buildings: their textures, which painter.js paints, and their shaders.

const DEEP = .034; // of the joints between stones, in metres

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
 * `sky` is the SkyShade of the world that they stand in and `sun` its SunShade, if there are any.
 */
export function buildingMaterials(reduced,anisotropy=8,way,sky=null,sun=null) {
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
    if (this.fade) { // a thing that turns from one level of detail into another, see js/render/goods/goods.js
      shader.vertexShader = 'attribute float level;\nflat varying float vLevel;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvLevel = level;');
      shader.fragmentShader = levelHead+shader.fragmentShader.replace('void main() {','void main() {\n'+levelShare);
      shader.uniforms.fade = this.fade;
    }
    // Leaves and straw are lit by the normal they are given, whichever side is seen.
    if (m!==materials.solid) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  materials.leaf.customProgramCacheKey = ()=>'building-leaf';
  materials.iron.customProgramCacheKey = ()=>'building-iron';
  materials.straw.customProgramCacheKey = ()=>'building-straw';
  materials.solid.customProgramCacheKey = ()=>'building-solid'+(reduced ? '-reduced' : '');
  for (const m of [materials.solid,materials.leaf,materials.straw,materials.iron]) sun?.shade(m,SUN_WAY.HOUSE);
  for (const m of [materials.solid,materials.straw]) seesSky(m,sky,SKY_WAY.HOUSE);
  for (const m of [materials.leaf,materials.iron]) seesSky(m,sky);
  // Each house has a map of its own joints, so it gets a copy of the material that shares everything else. It stands without
  // shade until its map is baked. When the house goes, `free` keeps the material for the next one: its program would be thrown
  // away with it, and compiled again.
  const own = [], spare = {solid:[], straw:[], goods:[]};
  /** `kind` is 'solid', 'straw' or 'goods': the solid one for things that dissolve from one level of detail into another. */
  const jointed = kind => {
    if (spare[kind].length) return spare[kind].pop();
    const goods = kind==='goods', from = materials[goods ? LAYER.SOLID : kind], m = from.clone(), shown = {value:bare};
    own.push(m);
    m.onBeforeCompile = from.onBeforeCompile; m.customProgramCacheKey = goods ? ()=>from.customProgramCacheKey()+'-goods' : from.customProgramCacheKey;
    if (goods) m.fade = {value:new THREE.Vector3(0,0,1)};
    return Object.assign(m,{shown, opened:{value:0}, joints:null,
      shade(map) { m.joints = map; shown.value = map || bare; },
      free() { m.shade(null); m.opened.value = 0; spare[kind].push(m); }});
  };
  const textures = {sheet:map, ivy:leaves, straw:thatch, iron:ironwork, relief, boards, rounding};
  const show = () => { for (const t of Object.values(textures)) t.needsUpdate = true; };
  /** Take the textures of an earlier visit, or paint them and keep them for the next one. */
  const make = async () => {
    const [kept] = await shop.run([{kind:TASK.RECALL,size}]).ready || [];
    if (kept && Object.entries(textures).every(([id,t])=>kept[id]?.length===t.image.data.length)) {
      for (const [id,t] of Object.entries(textures)) t.image.data = kept[id];
      show();
      return;
    }
    const shares = await shop.run(shareOut(shop.size).map(list=>({kind:TASK.PAINT,list,size}))).ready;
    if (!shares) return; // disposed of meanwhile
    // The margins of normals can overlap, so they are laid down in the order of the sheet.
    const pieces = new Map(shares.flat().map(p=>[p.id,p]));
    for (const id of Object.keys(layout)) {
      const {color,normal} = pieces.get(id), on = normal && {stone:relief,boards}[reliefOf(id)];
      hang(map.image.data,size,color);
      if (on) hang(on.image.data,on.image.width,normal,...on.corner);
    }
    for (const id of [TEXTURE.IVY,TEXTURE.STRAW,TEXTURE.IRON,TEXTURE.ROUNDING]) textures[id].image.data.set(pieces.get(id).data);
    show();
    // Copying them for a worker takes a moment, and the workers have the shade of the first house to do before.
    after(2000, ()=>shop.run([{kind:TASK.KEEP, size, textures:Object.fromEntries(Object.entries(textures).map(([id,t])=>[id,t.image.data]))}]));
  };
  const ready = make();
  return {ready, materials:{...materials, jointed, shop, baked:!!sun}, dispose() { shop.dispose(); bare.dispose(); for (const t of [...Object.values(textures),...Object.values(materials),...own]) t.dispose(); }};
}
