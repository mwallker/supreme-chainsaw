import * as THREE from 'three';

// Shadows of vegetation as it stands without wind, drawn once into a map of the ground. The sun keeps
// a fixed bearing, so thousands of leaves cost the terrain one texture read a frame.
const MAX_SHADE = .9; // leaves let some light through

const silhouettes = {
  vertexShader: `
    uniform vec2 extent, lean;
    varying float tip, place;
    void main() {
      place = 0.;
      #ifdef USE_INSTANCING_COLOR
        place = floor(instanceColor.r*.5)/PLACES;
        if (place>0.) place = .1+.9*place; // well apart from the plants that have none
      #endif
      vec4 p = modelMatrix*instanceMatrix*vec4(position,1.);
      // Slide each vertex along the sunbeam until it lands level with its own root.
      float height = max(0.,p.y-instanceMatrix[3].y);
      tip = smoothstep(.04,.6,height);
      gl_Position = vec4((p.xz+lean*height)/extent*2.-1.,0.,1.);
    }`,
  // Raised tips are smaller than the sun's disc and cast a weaker shadow.
  // The second channel says which plant it is, so that the shadow can go when the plant does.
  fragmentShader: `
    varying float tip, place;
    void main() { float dark = 1.-.45*tip; gl_FragColor = vec4(dark,dark*(1.-place),0.,1.); }`,
};

const soften = {
  vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy,0.,1.); }',
  fragmentShader: `
    varying vec2 at;
    uniform sampler2D source;
    uniform vec2 texel;
    void main() {
      vec2 sum = vec2(0.);
      for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++)
        sum += texture2D(source,at+vec2(i,j)*texel*1.5).rg*float((2-abs(i))*(2-abs(j)));
      gl_FragColor = vec4(sum/16.,0.,1.);
    }`,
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
        const sunbeam = 'getDirectionalLightInfo( directionalLight, directLight );';
        shader.fragmentShader = 'uniform sampler2D plantShade; varying vec2 plantUv;\n'+glsl+shader.fragmentShader.replace(
          '#include <lights_fragment_begin>',THREE.ShaderChunk.lights_fragment_begin.replace(sunbeam,
            `${sunbeam}
            {
              vec2 shadow = texture2D(plantShade,plantUv).rg;
              float place = 1.-shadow.g/max(shadow.r,.004);
              directLight.color *= 1.-${MAX_SHADE}*(${strength})*shadow.r;
            }`));
      };
    },
    dispose() {
      target.dispose(); sharp.dispose(); shape.dispose();
      blur.geometry.dispose(); blur.material.dispose();
    },
  };
}
