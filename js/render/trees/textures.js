import * as THREE from 'three';
import { SKY_WAY, SUN_WAY, TASK } from '../enums.js';
import { workshop } from '../buildings/workshop.js';
import { paintFor, paintRamp } from '../vfx/paint.js';
import { crownColours, palettes } from '../../data/palettes.js';
import { breeze } from '../vfx/wind.js';
import { seesSky } from '../vfx/sky-shade.js';
import { HIGH, WIDE } from './atlas.js';
import { GROUND, species } from '../../blueprints/tree-species.js';
import { perform } from './work.js';
import { treeHead, treeSway, leafHead, leafCutOut, leafColours } from '../shaders/trees.glsl.js';

// The materials of trees. Every species has one painted sheet for its leaves, bark, herbs and fruit, so a tree is one mesh and
// one draw call. Each season and biome is a copy of the material with other colours; all of them share one shader program.

const GLASS = .4; // how much of a tree is left where it stands in the way of the camera

const vectors = list => ({value:list.map(c=>new THREE.Vector3(...c))}), colours = ramp => vectors(paintRamp(ramp));
/** A palette's [colour, amount] as one uniform. */
const cover = ([hex,much],paint = paintFor) => ({value:new THREE.Vector4(...paint(hex),much)});
/** Snow, ash and sand lie on the ground with this paint too, so by night a tree is no brighter than the ground. */
const plain = hex => [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);

/**
 * What all trees of one renderer share. `of(species, season, biome)` gives a material at once and paints its sheet on the first call; wait
 * for `ready(species)` before it is shown. `way` can force where the work is done, see workshop.js.
 * `sky` is the SkyShade of the world that they stand in and `sun` its SunShade, if there are any.
 */
export function treeMaterials(reduced,anisotropy=8,way,sky=null,sun=null) {
  const shop = workshop(way,{thread:new URL('./work-thread.js',import.meta.url),act:perform,most:4,what:'Trees'}), wide = WIDE*(reduced ? .5 : 1);
  const sheets = new Map(), materials = new Map();
  const sheet = id => {
    if (sheets.has(id)) return sheets.get(id);
    const map = new THREE.DataTexture(new Uint8Array(wide*wide*HIGH/WIDE*4),wide,wide*HIGH/WIDE);
    Object.assign(map,{magFilter:THREE.LinearFilter, minFilter:THREE.LinearMipmapLinearFilter, generateMipmaps:true, anisotropy});
    const ready = shop.run([{kind:TASK.PAINT,species:id,wide}]).ready.then(done=>{ if (!done) return; map.image.data = done[0].data; map.needsUpdate = true; });
    // The shadow is drawn from a simpler shape, see tree.js, which draws nothing itself.
    const caster = new THREE.MeshBasicMaterial({map, alphaTest:.4, side:THREE.DoubleSide, colorWrite:false, depthWrite:false});
    const own = {map,ready,caster};
    sheets.set(id,own);
    return own;
  };
  return {shop,
    /** Whether the shadows of trees are baked, see sun-shade.js. Otherwise the shadow map draws them. */
    baked:!!sun,
    ready:id=>sheet(id).ready,
    caster:id=>sheet(id).caster,
    /** `biome` names a palette. Without one a tree has the colours of its sheet. */
    of(id,season,biome,glass = 0) {
      const key = [id,season,biome,glass].join('-');
      if (materials.has(key)) return materials.get(key);
      const own = species[id], look = palettes[biome], {ramp,turned,share} = crownColours(own,season,look,own.evergreen ? own : species.alder);
      // The alpha of a leaf only chooses samples. What is on the canvas stays opaque.
      const m = new THREE.MeshLambertMaterial({map:sheet(id).map, side:THREE.DoubleSide, alphaToCoverage:true, blending:THREE.CustomBlending,
        blendSrc:THREE.OneFactor, blendDst:THREE.ZeroFactor, blendSrcAlpha:THREE.ZeroFactor, blendDstAlpha:THREE.OneFactor});
      if (glass) Object.assign(m,{transparent:true, forceSinglePass:true},glass<0 ? {colorWrite:false} : {alphaToCoverage:false, depthWrite:false, depthFunc:THREE.EqualDepth, blendSrc:THREE.SrcAlphaFactor, blendDst:THREE.OneMinusSrcAlphaFactor});
      m.onBeforeCompile = shader=>{
        Object.assign(shader.uniforms,breeze,{ramp:colours(ramp),turned:colours(turned),ground:colours(look?.foot || GROUND),share:{value:share},glass:{value:glass},
          barkCover:cover(look?.bark || ['#ffffff',0]),dusting:cover(look?.dusting || ['#ffffff',0],plain),rock:{value:new THREE.Color(look?.rock || '#ffffff')}});
        shader.vertexShader = treeHead+shader.vertexShader.replace('#include <begin_vertex>',treeSway);
        shader.fragmentShader = shader.fragmentShader.replace('void main() {',leafHead+'void main() {').replace('#include <map_fragment>',leafCutOut)
          // Leaves are lit by the shape of their pad, whichever side is seen.
          .replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal *= faceDirection;').replace('#include <normal_fragment_maps>',leafColours)
          // The shadow of another pad falls softly on leaves, which already know how much of the sky they see.
          .replace('#include <lights_fragment_begin>',THREE.ShaderChunk.lights_fragment_begin.replace(/(directLight\.color \*= )(\( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap[^;]*);/,'$1mix(1.,($2)/*sun shade*/,vTone.w>.75 ? .55 : vTone.w<.25 ? .72 : 1.);'))
          // Shade stays open and cool, as on the buildings, but warm on wood.
          .replace('#include <lights_fragment_end>','#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= vTone.w<.25 ? vec3(1.6,1.42,1.26) : vec3(1.42,1.4,1.5);');
      };
      m.customProgramCacheKey = ()=>'tree';
      sun?.shade(m,SUN_WAY.TREE);
      seesSky(m,sky,SKY_WAY.TREE);
      materials.set(key,m);
      return m;
    },
    /**
     * The same for trees that are seen through, as two materials for the same mesh: the first notes which leaf is nearest, the second paints
     * only that one. So a crown is as clear as a pane however many leaves lie behind each other, and a wood no less than one tree.
     */
    glassOf(...look) { return [this.of(...look,-1),this.of(...look,GLASS)]; },
    dispose() { shop.dispose(); for (const {map,caster} of sheets.values()) { map.dispose(); caster.dispose(); } for (const m of materials.values()) m.dispose(); },
  };
}
