import * as THREE from 'three';
import { plantShadowVertex, plantShadowFragment, softenVertex, softenFragment, plantShadeSunbeam } from '../shaders/plant-shadows.glsl.js';
import { SUNBEAM } from '../shaders/sunbeam.glsl.js';

// Shadows of vegetation as it stands without wind, drawn once into a map of the ground. The sun keeps
// a fixed bearing, so thousands of leaves cost the terrain one texture read a frame.
const MAX_SHADE = .9; // leaves let some light through

const silhouettes = {
  vertexShader: plantShadowVertex,
  // Raised tips are smaller than the sun's disc and cast a weaker shadow.
  // The second channel says which plant it is, so that the shadow can go when the plant does.
  fragmentShader: plantShadowFragment,
};

const soften = {
  vertexShader: softenVertex,
  fragmentShader: softenFragment,
};

/** `sun` points from the ground towards the light. Plants may have a place among `places`, packed into the red of their colour as twice that number. */
export function plantShadows(r, sun, places = 1) {
  const {NX,NZ,S} = r.lat;
  const extent = new THREE.Vector2((NX-1)*S,(NZ-1)*S);
  const width = Math.min(r.lowPower ? 2048 : 4096,r.gl.capabilities.maxTextureSize);
  const height = Math.round(width*extent.y/extent.x);
  const options = {format:THREE.RGFormat, depthBuffer:false};
  const target = new THREE.WebGLRenderTarget(width,height,{
    ...options, generateMipmaps:true, minFilter:THREE.LinearMipmapLinearFilter, anisotropy:4});
  // The sharp silhouettes are kept, so vegetation grown later is added to them.
  const sharp = new THREE.WebGLRenderTarget(width,height,options);
  const shape = new THREE.ShaderMaterial({...silhouettes, defines:{PLACES:places.toFixed(1)},
    uniforms:{extent:{value:extent}, lean:{value:new THREE.Vector2(-sun.x/sun.y,-sun.z/sun.y)}},
    side:THREE.DoubleSide, depthTest:false, depthWrite:false,
    blending:THREE.CustomBlending, blendEquation:THREE.MaxEquation,
    blendSrc:THREE.OneFactor, blendDst:THREE.OneFactor});
  // The vertex shader does the projection. This camera only has to pass culling.
  const above = new THREE.OrthographicCamera(-extent.x,extent.x,extent.y,-extent.y,0,200);
  above.position.set(extent.x/2,100,extent.y/2);
  above.rotation.x = -Math.PI/2;
  const blur = new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({...soften,
    uniforms:{source:{value:sharp.texture}, texel:{value:new THREE.Vector2(1/width,1/height)}},
    depthTest:false, depthWrite:false}));
  blur.name = 'Baked once/Shadows on the ground';
  blur.frustumCulled = false;
  const plants = new THREE.Scene();
  plants.overrideMaterial = shape;
  let cleared = false;

  return {
    /** Draws InstancedMeshes into the map, over what is there unless `clear` is set. */
    draw(casters, clear = false) {
      const gl = r.gl, previous = gl.getRenderTarget(), auto = gl.autoClear;
      // Borrow the live meshes without reparenting them, so their counts always match.
      plants.children = casters;
      gl.setRenderTarget(sharp);
      if (clear || !cleared) gl.clear();
      cleared = true;
      gl.autoClear = false;
      gl.render(plants,above);
      gl.autoClear = auto;
      gl.setRenderTarget(target);
      gl.render(blur,above);
      gl.setRenderTarget(previous);
      plants.children = [];
    },
    /** Dim only direct sunlight, so fires and the sky still light a shaded patch. `strength` is an expression for the fragment shader, where `place` is that of the plant: from .1 to 1, or 0 if it has none. */
    shade(material, {uniforms = {}, glsl = '', strength = '1.'} = {}) {
      const base = material.onBeforeCompile, key = material.customProgramCacheKey();
      material.customProgramCacheKey = ()=>`${key}|plant-shadows ${strength}`;
      material.onBeforeCompile = (shader,gl)=>{
        base(shader,gl);
        shader.uniforms.plantShade = {value:target.texture};
        shader.uniforms.plantExtent = {value:extent};
        Object.assign(shader.uniforms,uniforms);
        shader.vertexShader = 'uniform vec2 plantExtent; varying vec2 plantUv;\n'+shader.vertexShader.replace(
          '#include <begin_vertex>','#include <begin_vertex>\nplantUv = position.xz/plantExtent;');
        shader.fragmentShader = 'uniform sampler2D plantShade; varying vec2 plantUv;\n'+glsl+shader.fragmentShader.replace(
          '#include <lights_fragment_begin>',THREE.ShaderChunk.lights_fragment_begin).replace(SUNBEAM,plantShadeSunbeam(MAX_SHADE,strength));
      };
    },
    dispose() {
      target.dispose(); sharp.dispose(); shape.dispose();
      blur.geometry.dispose(); blur.material.dispose();
    },
  };
}
