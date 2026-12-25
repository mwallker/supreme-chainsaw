import * as THREE from 'three';

// Shadows of vegetation as it stands without wind, drawn once into a map of the ground. The sun keeps
// a fixed bearing, so thousands of leaves cost the terrain one texture read a frame.
const MAX_SHADE = .9; // leaves let some light through

const silhouettes = {
  vertexShader: `
    uniform vec2 extent, lean;
    varying float tip;
    void main() {
      vec4 p = modelMatrix*instanceMatrix*vec4(position,1.);
      // Slide each vertex along the sunbeam until it lands level with its own root.
      float height = max(0.,p.y-instanceMatrix[3].y);
      tip = smoothstep(.04,.6,height);
      gl_Position = vec4((p.xz+lean*height)/extent*2.-1.,0.,1.);
    }`,
  // Raised tips are smaller than the sun's disc and cast a weaker shadow.
  fragmentShader: `
    varying float tip;
    void main() { gl_FragColor = vec4(1.-.45*tip); }`,
};

const soften = {
  vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy,0.,1.); }',
  fragmentShader: `
    varying vec2 at;
    uniform sampler2D source;
    uniform vec2 texel;
    void main() {
      float sum = 0.;
      for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++)
        sum += texture2D(source,at+vec2(i,j)*texel*1.5).r*float((2-abs(i))*(2-abs(j)));
      gl_FragColor = vec4(sum/16.);
    }`,
};

/** `casters` are InstancedMeshes; `sun` points from the ground towards the light. */
export function plantShadows(r, casters, sun) {
  const {NX,NZ,S} = r.lat;
  const extent = new THREE.Vector2((NX-1)*S,(NZ-1)*S);
  const width = Math.min(r.lowPower ? 2048 : 4096,r.gl.capabilities.maxTextureSize);
  const height = Math.round(width*extent.y/extent.x);
  const options = {format:THREE.RedFormat, depthBuffer:false};
  const target = new THREE.WebGLRenderTarget(width,height,{
    ...options, generateMipmaps:true, minFilter:THREE.LinearMipmapLinearFilter, anisotropy:4});
  let stale = true;

  function bake() {
    const gl = r.gl, previous = gl.getRenderTarget();
    const sharp = new THREE.WebGLRenderTarget(width,height,options);
    const shape = new THREE.ShaderMaterial({...silhouettes,
      uniforms:{extent:{value:extent}, lean:{value:new THREE.Vector2(-sun.x/sun.y,-sun.z/sun.y)}},
      side:THREE.DoubleSide, depthTest:false, depthWrite:false,
      blending:THREE.CustomBlending, blendEquation:THREE.MaxEquation,
      blendSrc:THREE.OneFactor, blendDst:THREE.OneFactor});
    // Borrow the live meshes without reparenting them, so their counts always match.
    const plants = new THREE.Scene();
    plants.overrideMaterial = shape;
    plants.children = casters;
    // The vertex shader does the projection. This camera only has to pass culling.
    const above = new THREE.OrthographicCamera(-100,100,100,-100,0,200);
    above.position.set(extent.x/2,100,extent.y/2);
    above.rotation.x = -Math.PI/2;
    const blur = new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({...soften,
      uniforms:{source:{value:sharp.texture}, texel:{value:new THREE.Vector2(1/width,1/height)}},
      depthTest:false, depthWrite:false}));
    blur.frustumCulled = false;
    gl.setRenderTarget(sharp);
    gl.render(plants,above);
    gl.setRenderTarget(target);
    gl.render(blur,above);
    gl.setRenderTarget(previous);
    sharp.dispose(); shape.dispose();
    blur.geometry.dispose(); blur.material.dispose();
  }

  return {
    /** Call after the plants change; the next update() redraws the map. */
    invalidate() { stale = true; },
    update() {
      if (stale) bake();
      stale = false;
    },
    /** Dim only direct sunlight, so fires and the sky still light a shaded patch. */
    shade(material) {
      const base = material.onBeforeCompile, key = material.customProgramCacheKey();
      material.customProgramCacheKey = ()=>key+'|plant-shadows';
      material.onBeforeCompile = (shader,gl)=>{
        base(shader,gl);
        shader.uniforms.plantShade = {value:target.texture};
        shader.uniforms.plantExtent = {value:extent};
        shader.vertexShader = 'uniform vec2 plantExtent; varying vec2 plantUv;\n'+shader.vertexShader.replace(
          '#include <begin_vertex>','#include <begin_vertex>\nplantUv = position.xz/plantExtent;');
        const sunbeam = 'getDirectionalLightInfo( directionalLight, directLight );';
        shader.fragmentShader = 'uniform sampler2D plantShade; varying vec2 plantUv;\n'+shader.fragmentShader.replace(
          '#include <lights_fragment_begin>',THREE.ShaderChunk.lights_fragment_begin.replace(sunbeam,
            `${sunbeam}\ndirectLight.color *= 1.-${MAX_SHADE}*texture2D(plantShade,plantUv).r;`));
      };
    },
    dispose() { target.dispose(); },
  };
}
