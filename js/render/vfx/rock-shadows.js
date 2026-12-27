import * as THREE from 'three';
import { rockTopsVertex, rockTopsFragment, rockRayVertex, rockShadeHead } from '../shaders/rock-shadows.glsl.js';
import { SUNBEAM } from '../shaders/sunbeam.glsl.js';

// Shadows of the rocks that belong to the land. They never move and neither does the sun, so they are drawn once into a map of the
// ground instead of again in every frame. The map does not hold the shadow itself but how high the rock is that keeps the sun out of a
// place. Anything can look up in it whether it lies in the shade: the ground, the water, grass and other rocks.
const DEEP = 2; // metres added to heights, so that 0 in the map means that there is no rock. No ground lies deeper than that.

// A point is found where the sunbeam through it meets the level of zero.
const tops = {
  vertexShader: rockTopsVertex(DEEP),
  fragmentShader: rockTopsFragment,
};

/** `sun` points from the ground towards the light. */
export function rockShadows(r, sun) {
  const {NX,NZ,S} = r.lat;
  const extent = new THREE.Vector2((NX-1)*S,(NZ-1)*S), lean = new THREE.Vector2(-sun.x/sun.y,-sun.z/sun.y);
  const width = Math.min(r.lowPower ? 2048 : 4096,r.gl.capabilities.maxTextureSize);
  const target = new THREE.WebGLRenderTarget(width,Math.round(width*extent.y/extent.x),{
    format:THREE.RedFormat, type:THREE.HalfFloatType, generateMipmaps:true, minFilter:THREE.LinearMipmapNearestFilter, magFilter:THREE.LinearFilter, depthBuffer:false});
  const shape = new THREE.ShaderMaterial({...tops, uniforms:{extent:{value:extent}, lean:{value:lean}},
    side:THREE.DoubleSide, depthTest:false, depthWrite:false,
    blending:THREE.CustomBlending, blendEquation:THREE.MaxEquation, blendSrc:THREE.OneFactor, blendDst:THREE.OneFactor});
  const rocks = new THREE.Scene(), above = new THREE.Camera(); // the shader does the projection, and nothing is culled
  rocks.overrideMaterial = shape;
  let cleared = false;

  return {
    /** Draws InstancedMeshes into the map, over what is there unless `clear` is set. */
    draw(meshes, clear = false) {
      const gl = r.gl, previous = gl.getRenderTarget(), auto = gl.autoClear, culled = meshes.map(m=>m.frustumCulled);
      for (const m of meshes) m.frustumCulled = false;
      rocks.children = meshes; // borrowed without a new parent
      gl.setRenderTarget(target);
      if (clear || !cleared) gl.clear();
      cleared = true;
      gl.autoClear = false;
      gl.render(rocks,above);
      gl.autoClear = auto;
      gl.setRenderTarget(previous);
      rocks.children = [];
      meshes.forEach((m,i)=>{ m.frustumCulled = culled[i]; });
    },
    /** Keeps the sun off a material where a rock stands in its way. `solid` is for the rocks themselves, which must not shade their own sunny side. */
    shade(material, solid = false) {
      const base = material.onBeforeCompile, key = material.customProgramCacheKey();
      material.customProgramCacheKey = ()=>`${key}|rock-shadows${solid ? '-solid' : ''}`;
      material.onBeforeCompile = (shader,gl)=>{
        base.call(material,shader,gl);
        Object.assign(shader.uniforms,{rockTops:{value:target.texture}, rockExtent:{value:extent}, rockLean:{value:lean}});
        shader.vertexShader = 'uniform vec2 rockLean; varying vec3 rockRay;\n'+shader.vertexShader.replace('#include <project_vertex>',rockRayVertex(solid));
        shader.fragmentShader = rockShadeHead(DEEP)+shader.fragmentShader.replace('#include <lights_fragment_begin>',THREE.ShaderChunk.lights_fragment_begin)
          .replace(SUNBEAM,`${SUNBEAM}\ndirectLight.color *= 1.-inRockShade();`);
      };
    },
    dispose() { target.dispose(); shape.dispose(); },
  };
}
