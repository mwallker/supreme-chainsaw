// Screen-space anti-aliasing (SMAA) over the finished frame. MSAA only smooths triangle edges;
// this also catches edges drawn inside shaders: ember cracks, flames, bubble rims, thin rings.
// The scene still draws straight to the canvas and is copied from there. Drawing it into a render
// target instead would drop tone mapping and change how the transparent effects blend.
import * as THREE from 'three';
import { SMAAPass } from '../../vendor/postprocessing/SMAAPass.js';

export class PostAA {
  constructor(gl) {
    this.gl = gl;
    this.enabled = true;
    this.size = new THREE.Vector2();
    this.origin = new THREE.Vector2();
    this.frame = { texture: null };
    this.pass = new SMAAPass(1, 1);
    this.pass.renderToScreen = true;
    this.pass.fsQuad._mesh.name = 'Picture/Smoothing';
    // Edges and weights lie in 0..1, so 8 bits are enough and cost half the bandwidth.
    for (const target of [this.pass.edgesRT, this.pass.weightsRT]) target.texture.type = THREE.UnsignedByteType;
  }
  /** Call right after the scene is drawn to the canvas. */
  render() {
    if (!this.enabled) return;
    const { gl, pass, frame } = this;
    const { x: w, y: h } = gl.getDrawingBufferSize(this.size);
    if (!w || !h) return;
    if (frame.texture?.image.width !== w || frame.texture.image.height !== h) {
      frame.texture?.dispose();
      frame.texture = new THREE.FramebufferTexture(w, h);
      frame.texture.minFilter = frame.texture.magFilter = THREE.LinearFilter;
      pass.setSize(w, h);
    }
    gl.copyFramebufferToTexture(this.origin, frame.texture);
    // Add to the scene's draw-call counts instead of replacing them.
    const { autoReset } = gl.info;
    gl.info.autoReset = false;
    pass.render(gl, null, frame);
    gl.info.autoReset = autoReset;
  }
}
