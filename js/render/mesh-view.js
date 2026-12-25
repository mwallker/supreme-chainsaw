// Shows the triangles of everything in the scene: their edges, drawn over the finished picture, which is darkened for that.
// Every material gets a twin with the same vertex shader, so grass and leaves sway together with their edges. The twin draws one
// colour and cuts nothing out, so the clear parts of painted cards show too.
import * as THREE from 'three';

const LINE = 'void main() { gl_FragColor = vec4(.93,.97,1.,.45); }';
// The picture is darkened first, so that pale edges show on snow and sand too.
const shade = new THREE.Scene(), DARKER = .5;
{
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({transparent:true, depthTest:false, depthWrite:false,
    vertexShader:'void main() { gl_Position = vec4(position.xy,0.,1.); }', fragmentShader:`void main() { gl_FragColor = vec4(0.,0.,0.,${DARKER}); }`}));
  quad.frustumCulled = false;
  shade.add(quad);
}
/** The same shader, but a little nearer to the camera, or half of the edges would sink into their own surface. */
const lifted = shader => shader.replace(/void\s+main\s*\(/,'void placed(')+'\nvoid main() { placed(); gl_Position.z += projectionMatrix[3][2]*.002; }';
const hidden = new THREE.MeshBasicMaterial({visible:false});

function twinOf(material) {
  const {isShaderMaterial,uniforms,defines,vertexShader,vertexColors} = material;
  // The uniforms of a shader are shared and not copied, so that its clock keeps running.
  const twin = isShaderMaterial ? new THREE.ShaderMaterial({uniforms,defines,vertexShader,vertexColors}) : new material.constructor().copy(material);
  twin.onBeforeCompile = (shader,gl)=>{
    material.onBeforeCompile(shader,gl);
    shader.vertexShader = lifted(shader.vertexShader);
    shader.fragmentShader = LINE;
  };
  twin.customProgramCacheKey = ()=>material.customProgramCacheKey()+'|mesh-view';
  return Object.assign(twin,{wireframe:true, transparent:true, opacity:1, blending:THREE.NormalBlending, depthTest:true, depthWrite:false, polygonOffset:false});
}

export class MeshView {
  #on = false;
  #twins = new Map();
  constructor(gl) { this.gl = gl; }
  get on() { return this.#on; }
  set on(value) {
    this.#on = value;
    if (!value) for (const material of [...this.#twins.keys()]) this.#forget(material);
  }
  #forget = material => {
    const twin = this.#twins.get(material);
    if (!twin) return;
    material.removeEventListener('dispose',this.#gone);
    this.#twins.delete(material);
    twin.dispose();
  };
  #gone = ({target}) => this.#forget(target);
  #twin = material => {
    if (!material.visible || !material.colorWrite) return hidden;
    if (this.#twins.get(material)?.userData.version !== material.version) this.#forget(material);
    if (!this.#twins.has(material)) {
      const twin = twinOf(material);
      twin.userData = {version:material.version};
      this.#twins.set(material,twin);
      material.addEventListener('dispose',this.#gone);
    }
    return this.#twins.get(material);
  };
  /** Call right after the scene is drawn to the canvas. */
  render(scene,camera) {
    if (!this.#on) return;
    const {gl} = this, {info,shadowMap} = gl, {background} = scene, painted = [];
    const before = {autoClear:gl.autoClear, counting:info.autoReset, shadows:shadowMap.autoUpdate, counts:{...info.render}};
    scene.traverseVisible(o=>{
      if (!o.material) return;
      painted.push([o,o.material]);
      o.material = !o.isMesh ? hidden : Array.isArray(o.material) ? o.material.map(this.#twin) : this.#twin(o.material);
    });
    try {
      gl.autoClear = info.autoReset = shadowMap.autoUpdate = false;
      scene.background = null;
      gl.render(shade,camera);
      gl.render(scene,camera);
    } finally {
      for (const [o,material] of painted) o.material = material;
      scene.background = background;
      gl.autoClear = before.autoClear; info.autoReset = before.counting; shadowMap.autoUpdate = before.shadows;
      Object.assign(info.render,before.counts); // the counts stay those of the picture itself
    }
  }
}
