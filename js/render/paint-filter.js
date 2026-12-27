// Turns the finished frame into a painting: brush dabs that follow the shapes, simpler colours and soft ink lines.
// Works from the picture alone, so campaign and playground get the same look and nothing swims when the camera moves.
// Like PostAA it copies the canvas, for the reasons given there. It runs before PostAA, which then smooths its edges.
import * as THREE from 'three';
import { FullScreenQuad } from '../../vendor/postprocessing/Pass.js';
import { paintBlur, paintDabs, paintFinish, paintFlow, paintVertex } from './shaders/paint.glsl.js';
import { paintControls } from './vfx/settings.js';

const pass = (uniforms, fragmentShader, defines = {}) => new THREE.ShaderMaterial({
  uniforms: Object.fromEntries(Object.entries(uniforms).map(([id, value]) => [id, { value }])),
  vertexShader: paintVertex, fragmentShader, defines, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
});

export class PaintFilter {
  constructor(gl, lowPower) {
    this.gl = gl;
    this.enabled = true;
    /** Live settings, 1 = 100%. See paintControls. */
    this.look = Object.fromEntries(Object.entries(paintControls).map(([id, [, initial]]) => [id, initial / 100]));
    this.size = new THREE.Vector2();
    this.origin = new THREE.Vector2();
    this.frame = null;
    const half = { depthBuffer: false, type: THREE.HalfFloatType };
    this.flowA = new THREE.WebGLRenderTarget(1, 1, half);
    this.flowB = new THREE.WebGLRenderTarget(1, 1, half);
    this.painted = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
    const px = () => new THREE.Vector2();
    this.flow = pass({ frame: null, px: px() }, paintFlow);
    this.blur = pass({ flow: null, dir: px() }, paintBlur);
    this.paint = pass({ frame: null, flow: this.flowA.texture, px: px(), radius: 1, stretch: 0 }, paintDabs,
      lowPower ? { TAPS: 3, RINGS: '1.' } : { TAPS: 5, RINGS: '2.' });
    this.finish = pass({ frame: null, painted: this.painted.texture, px: px(), amount: 1, detail: 0, outline: 0, relief: 0, steps: 0, richness: 0, contrast: 1 }, paintFinish);
    this.quad = new FullScreenQuad(this.flow);
    this.quad._mesh.name = 'Picture/Painted look';
  }
  draw(material, target) {
    this.quad.material = material;
    this.gl.setRenderTarget(target);
    this.quad.render(this.gl);
  }
  resize(w, h) {
    this.frame?.dispose();
    this.frame = new THREE.FramebufferTexture(w, h);
    this.frame.minFilter = this.frame.magFilter = THREE.LinearFilter;
    for (const m of [this.flow, this.paint, this.finish]) m.uniforms.frame.value = this.frame;
    for (const target of [this.flowA, this.flowB]) target.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
    this.painted.setSize(w, h);
  }
  /** Call right after the scene is drawn to the canvas. */
  render() {
    const { gl, look } = this;
    if (!this.enabled || look.amount <= 0) return;
    const { x: w, y: h } = gl.getDrawingBufferSize(this.size);
    if (!w || !h) return;
    if (this.frame?.image.width !== w || this.frame.image.height !== h) this.resize(w, h);
    gl.copyFramebufferToTexture(this.origin, this.frame);
    // Sizes are in CSS pixels, so dabs and lines look the same on sharp and ordinary screens.
    const dot = gl.getPixelRatio(), { flow, blur, paint, finish } = this;
    flow.uniforms.px.value.set(dot / w, dot / h);
    paint.uniforms.px.value.set(1 / w, 1 / h);
    paint.uniforms.radius.value = 3.5 * dot * look.stroke;
    paint.uniforms.stretch.value = look.flow;
    finish.uniforms.px.value.set(dot / w, dot / h);
    for (const id of ['amount', 'detail', 'outline', 'relief', 'steps', 'richness', 'contrast']) finish.uniforms[id].value = look[id];
    // Add to the scene's draw-call counts instead of replacing them.
    // Clear nothing: every pass covers its target, and the mesh view still needs the depth of the scene.
    const { info: { autoReset }, autoClear } = gl;
    gl.info.autoReset = gl.autoClear = false;
    this.draw(flow, this.flowA);
    blur.uniforms.flow.value = this.flowA.texture;
    blur.uniforms.dir.value.set(dot * 2 / w, 0);
    this.draw(blur, this.flowB);
    blur.uniforms.flow.value = this.flowB.texture;
    blur.uniforms.dir.value.set(0, dot * 2 / h);
    this.draw(blur, this.flowA);
    this.draw(paint, this.painted);
    this.draw(finish, null);
    gl.info.autoReset = autoReset;
    gl.autoClear = autoClear;
  }
}
