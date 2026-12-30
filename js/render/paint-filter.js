// Turns the finished frame into a painting: brush dabs that follow the shapes, simpler colours and soft ink lines.
// Works from the picture alone, so campaign and playground get the same look and nothing swims when the camera moves.
// The colours of the biome come last, also when the painted look is off: see `grade` in data/palettes.js.
// Like PostAA it copies the canvas, for the reasons given there. It runs before PostAA, which then smooths its edges.
import * as THREE from 'three';
import { FullScreenQuad } from '../../vendor/postprocessing/Pass.js';
import { paintBlur, paintDabs, paintFinish, paintFlow, paintGrade, paintVertex } from './shaders/paint.glsl.js';
import { gradeControls, paintControls } from './vfx/settings.js';

const pass = (uniforms, fragmentShader, defines = {}) => new THREE.ShaderMaterial({
  uniforms: Object.fromEntries(Object.entries(uniforms).map(([id, value]) => [id, { value }])),
  vertexShader: paintVertex, fragmentShader, defines, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
});

/** A tint as a factor for each channel that leaves the brightness as it is. `share` is how much of it there is. */
function tint(to, [hex, amount], share) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), light = .299 * r + .587 * g + .114 * b;
  return to.set(r / light, g / light, b / light).addScalar(-1).multiplyScalar(amount * share).addScalar(1);
}

export class PaintFilter {
  #grade = null;
  #share = 1;
  constructor(gl, lowPower) {
    this.gl = gl;
    this.enabled = true;
    /** Live settings, 1 = 100%. See paintControls. */
    this.look = Object.fromEntries(Object.entries(paintControls).map(([id, [, initial]]) => [id, initial / 100]));
    /** How much there is of each part of the grade, 1 = 100%. See gradeControls, and call mix() after a change. */
    this.gradeParts = Object.fromEntries(Object.entries(gradeControls).map(([id, [, initial]]) => [id, initial / 100]));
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
    this.finish = pass({ frame: null, painted: this.painted.texture, px: px(), amount: 1, detail: 0, outline: 0, relief: 0, steps: 0, richness: 0, warmth: 0, contrast: 1 }, paintFinish);
    // The colours of the biome, for the last pass of the painted look or for one of their own.
    this.tone = pass({ frame: null }, paintGrade);
    this.colours = Object.fromEntries(Object.entries({ grade: 0, gradeColour: 1, gradeContrast: 1, gradeShade: new THREE.Vector3(1, 1, 1), gradeLight: new THREE.Vector3(1, 1, 1) })
      .map(([id, value]) => [id, { value }]));
    for (const m of [this.finish, this.tone]) Object.assign(m.uniforms, this.colours);
    this.quad = new FullScreenQuad(this.flow);
    this.quad._mesh.name = 'Picture/Painted look';
  }
  /** The colours of the biome, `grade` of its palette or null, and how much of them is used: 0 for none, 1 for what the biome asks for. */
  get grade() { return this.#grade; }
  set grade(grade) { if (grade !== this.#grade) { this.#grade = grade; this.mix(); } }
  get gradeShare() { return this.#share; }
  set gradeShare(share) { this.#share = share; this.mix(); }
  mix() {
    const { colours, gradeParts: parts } = this, own = this.#grade, share = own ? this.#share : 0;
    colours.grade.value = share;
    if (!own) return;
    tint(colours.gradeShade.value, own.shade, share * parts.shade);
    tint(colours.gradeLight.value, own.light, share * parts.light);
    colours.gradeColour.value = Math.max(0, 1 + (own.colour - 1) * share * parts.colour);
    colours.gradeContrast.value = Math.max(.1, 1 + (own.contrast - 1) * share * parts.contrast);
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
    for (const m of [this.flow, this.paint, this.finish, this.tone]) m.uniforms.frame.value = this.frame;
    for (const target of [this.flowA, this.flowB]) target.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
    this.painted.setSize(w, h);
  }
  /** Call right after the scene is drawn to the canvas. */
  render() {
    const { gl, look } = this, painted = this.enabled && look.amount > 0, share = this.colours.grade.value;
    if (!painted && share <= 0) return;
    const { x: w, y: h } = gl.getDrawingBufferSize(this.size);
    if (!w || !h) return;
    if (this.frame?.image.width !== w || this.frame.image.height !== h) this.resize(w, h);
    gl.copyFramebufferToTexture(this.origin, this.frame);
    // Add to the scene's draw-call counts instead of replacing them.
    // Clear nothing: every pass covers its target, and the mesh view still needs the depth of the scene.
    const { info: { autoReset }, autoClear } = gl;
    gl.info.autoReset = gl.autoClear = false;
    if (painted) this.drawPainted(w, h, share); else this.draw(this.tone, null);
    gl.info.autoReset = autoReset;
    gl.autoClear = autoClear;
  }
  drawPainted(w, h, share) {
    const { gl, look } = this;
    // Sizes are in CSS pixels, so dabs and lines look the same on sharp and ordinary screens.
    const dot = gl.getPixelRatio(), { flow, blur, paint, finish } = this;
    flow.uniforms.px.value.set(dot / w, dot / h);
    paint.uniforms.px.value.set(1 / w, 1 / h);
    paint.uniforms.radius.value = 3.5 * dot * look.stroke;
    paint.uniforms.stretch.value = look.flow;
    finish.uniforms.px.value.set(dot / w, dot / h);
    for (const id of ['amount', 'detail', 'outline', 'relief', 'steps', 'richness', 'contrast']) finish.uniforms[id].value = look[id];
    finish.uniforms.warmth.value = look.richness * Math.max(0, 1 - share);
    this.draw(flow, this.flowA);
    blur.uniforms.flow.value = this.flowA.texture;
    blur.uniforms.dir.value.set(dot * 2 / w, 0);
    this.draw(blur, this.flowB);
    blur.uniforms.flow.value = this.flowB.texture;
    blur.uniforms.dir.value.set(0, dot * 2 / h);
    this.draw(blur, this.flowA);
    this.draw(paint, this.painted);
    this.draw(finish, null);
  }
}
