// Shows how many layers are drawn over each other at each pixel, for the performance panel: the brighter, the more. Every layer is paid for,
// also one that is almost clear, or that something nearer covers later on.
// The scene is drawn once more into a target of its own, where each layer adds one. That happens within the draw calls: with other materials
// on the objects three.js would sort them in another order, and the order decides what hides what.
import * as THREE from 'three';
import { LAYER_COLOURS } from './overdraw-scale.js';
import { copyFragment, heatFragment, layerFragment, screenVertex } from './shaders/overdraw.glsl.js';

const ACROSS = 160, DOWN = 90; // the points of the screen that sample() looks at

const parts = hex => [1,3,5].map(i=>(parseInt(hex.slice(i,i+2),16)/255).toFixed(4));
const LOOK = ['side','depthTest','depthWrite','depthFunc','polygonOffset','polygonOffsetFactor','polygonOffsetUnits'];

/** A material with the same vertex shader that adds a layer wherever it draws. */
function counterOf(material) {
  const {isShaderMaterial,uniforms,defines,vertexShader,fragmentShader,extensions,glslVersion,lights,fog,clipping} = material;
  // The uniforms of a shader are shared and not copied, so that its clock keeps running.
  const counter = isShaderMaterial ? THREE.Material.prototype.copy.call(new THREE.ShaderMaterial({uniforms,defines,vertexShader,fragmentShader,extensions,glslVersion,lights,fog,clipping}),material)
    : new material.constructor().copy(material);
  const entry = {counter, key:material.customProgramCacheKey(), vertexShader, cut:false};
  counter.onBeforeCompile = (shader,gl)=>{
    material.onBeforeCompile(shader,gl);
    entry.cut = /\bdiscard\b/.test(shader.fragmentShader);
    shader.fragmentShader = layerFragment;
  };
  counter.customProgramCacheKey = ()=>entry.key+'|overdraw';
  Object.assign(counter,{blending:THREE.CustomBlending, blendEquation:THREE.AddEquation, blendSrc:THREE.OneFactor, blendDst:THREE.OneFactor,
    blendSrcAlpha:null, blendDstAlpha:null, blendEquationAlpha:null, alphaToCoverage:false, alphaHash:false});
  return entry;
}

export class OverdrawView {
  #on = false; #counters = new Map(); #target = null; #screen = null; #points = null;
  constructor(gl) {
    this.gl = gl;
    this.size = new THREE.Vector2();
    this.clear = new THREE.Color();
  }
  get on() { return this.#on; }
  set on(value) {
    if (this.#on===value) return;
    this.#on = value;
    if (!value) this.dispose();
  }
  dispose() {
    for (const material of [...this.#counters.keys()]) this.#forget(material);
    this.#target?.dispose(); this.#points?.target.dispose();
    if (this.#screen) { this.#screen.quad.geometry.dispose(); this.#screen.heat.dispose(); this.#screen.copy.dispose(); }
    this.#target = this.#screen = this.#points = null;
  }
  #forget = material => {
    const entry = this.#counters.get(material);
    if (!entry) return;
    material.removeEventListener('dispose',this.#gone);
    this.#counters.delete(material);
    entry.counter.dispose();
  };
  #gone = ({target}) => this.#forget(target);
  #counter(material) {
    let entry = this.#counters.get(material);
    // Not by its version: three.js raises that in every frame for what is clear and has two sides.
    if (entry && (entry.vertexShader!==material.vertexShader || entry.key!==material.customProgramCacheKey())) { this.#forget(material); entry = null; }
    if (!entry) {
      this.#counters.set(material,entry = counterOf(material));
      material.addEventListener('dispose',this.#gone);
    }
    for (const what of LOOK) entry.counter[what] = material[what];
    return entry;
  }
  #prepare() {
    const {x:w,y:h} = this.gl.getDrawingBufferSize(this.size);
    if (!w || !h) return false;
    this.#target ||= new THREE.WebGLRenderTarget(w,h,{minFilter:THREE.NearestFilter, magFilter:THREE.NearestFilter});
    this.#target.setSize(w,h);
    if (!this.#screen) {
      const layers = {value:this.#target.texture}, look = {uniforms:{layers}, vertexShader:screenVertex, depthTest:false, depthWrite:false, blending:THREE.NoBlending};
      const heat = new THREE.ShaderMaterial({...look, fragmentShader:heatFragment(LAYER_COLOURS.map(([n,hex])=>[n,parts(hex)]))}), copy = new THREE.ShaderMaterial({...look, fragmentShader:copyFragment});
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2,2),heat), scene = new THREE.Scene();
      quad.frustumCulled = false;
      scene.add(quad);
      this.#screen = {heat,copy,quad,scene,camera:new THREE.Camera()};
    }
    return true;
  }
  /** Run `draw` without a trace in the counts, the shadows and the state of the renderer. */
  #aside(draw) {
    const {gl} = this, {info,shadowMap} = gl, {calls,triangles,points,lines} = info.render;
    const before = {autoClear:gl.autoClear, counting:info.autoReset, shadows:shadowMap.autoUpdate, needed:shadowMap.needsUpdate, target:gl.getRenderTarget(), aside:info.aside, alpha:gl.getClearAlpha()};
    gl.getClearColor(this.clear);
    try {
      info.autoReset = shadowMap.autoUpdate = shadowMap.needsUpdate = false;
      info.aside = true; // not for the list of draw calls, see draw-list.js
      draw();
    } finally {
      gl.setRenderTarget(before.target);
      gl.setClearColor(this.clear,before.alpha);
      gl.autoClear = before.autoClear; info.autoReset = before.counting; shadowMap.autoUpdate = before.shadows; shadowMap.needsUpdate = before.needed; info.aside = before.aside;
      // Not the number of the frame: by that three.js knows what it has sent to the card already.
      Object.assign(info.render,{calls,triangles,points,lines});
    }
  }
  /** Call when the picture is finished. It is drawn over. */
  render(scene,camera) {
    if (!this.#on || !this.#prepare()) return;
    const {gl} = this, {background} = scene, own = gl.renderBufferDirect;
    const count = (cam,world,geometry,material,object,group)=>{
      const draw = look => own.call(gl,cam,world,geometry,look,object,group);
      if (!material.colorWrite) return draw(material); // only there to hide something
      const entry = this.#counter(material), {counter} = entry;
      const leavesHoles = material.depthWrite && (entry.cut || material.alphaTest>0 || material.alphaHash);
      // The clear parts of a leaf are paid for as well, but what is behind them stays in sight. So it is counted first, and hides things afterwards.
      if (leavesHoles) counter.depthWrite = false;
      draw(counter);
      if (!leavesHoles) return;
      material.colorWrite = false;
      try { draw(material); } finally { material.colorWrite = true; }
    };
    this.#aside(()=>{
      try {
        scene.background = null;
        gl.renderBufferDirect = count;
        gl.autoClear = true;
        gl.setClearColor(0,0);
        gl.setRenderTarget(this.#target);
        gl.render(scene,camera);
      } finally {
        scene.background = background;
        gl.renderBufferDirect = own;
      }
      gl.setRenderTarget(null);
      this.#show(this.#screen.heat);
    });
  }
  #show(material) {
    const {quad,scene,camera} = this.#screen;
    quad.material = material;
    this.gl.render(scene,camera);
  }
  /**
   * What the last picture came to: { mean, most } layers for a pixel, by looking at some thousands of them. Null if there is none.
   * Waits for the graphics card, so ask now and then and not in every frame.
   */
  sample() {
    if (!this.#on || !this.#screen) return null;
    const {gl} = this;
    this.#points ||= {target:new THREE.WebGLRenderTarget(ACROSS,DOWN,{minFilter:THREE.NearestFilter, magFilter:THREE.NearestFilter, depthBuffer:false}), bytes:new Uint8Array(ACROSS*DOWN*4)};
    const {target,bytes} = this.#points;
    this.#aside(()=>{
      gl.setRenderTarget(target);
      this.#show(this.#screen.copy);
      gl.readRenderTargetPixels(target,0,0,ACROSS,DOWN,bytes);
    });
    let sum = 0, most = 0;
    for (let i=0;i<bytes.length;i+=4) { sum += bytes[i]; if (bytes[i]>most) most = bytes[i]; }
    return {mean:sum/(ACROSS*DOWN), most};
  }
  /** The layers at a point of the picture, in pixels from its lower left corner. For checks. */
  layersAt(x,y) {
    if (!this.#target) return null;
    const one = new Uint8Array(4);
    this.gl.readRenderTargetPixels(this.#target,x,y,1,1,one);
    return one[0];
  }
}
