// Turns the finished frame into a painting: brush dabs that follow the shapes, simpler colours and soft ink lines.
// Works from the picture alone, so campaign and playground get the same look and nothing swims when the camera moves.
// Like PostAA it copies the canvas, for the reasons given there. It runs before PostAA, which then smooths its edges.
import * as THREE from 'three';
import { FullScreenQuad } from '../../vendor/postprocessing/Pass.js';
import { paintControls } from './vfx/settings.js';

const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }';
const pass = (uniforms, fragmentShader, defines = {}) => new THREE.ShaderMaterial({
  uniforms: Object.fromEntries(Object.entries(uniforms).map(([id, value]) => [id, { value }])),
  vertexShader: VS, fragmentShader, defines, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
});

// Which way the picture changes at each point (structure tensor), at half size.
const FLOW_FS = `
uniform sampler2D frame; uniform vec2 px; varying vec2 vUv;
vec3 at(float x, float y) { return texture2D(frame, vUv + vec2(x, y) * px).rgb; }
void main() {
  vec3 a = at(-1., -1.), b = at(1., -1.), c = at(-1., 1.), d = at(1., 1.);
  vec3 dx = (b + d - a - c) * .25 + (at(1., 0.) - at(-1., 0.)) * .5;
  vec3 dy = (c + d - a - b) * .25 + (at(0., 1.) - at(0., -1.)) * .5;
  gl_FragColor = vec4(dot(dx, dx), dot(dy, dy), dot(dx, dy), 1.);
}`;

const BLUR_FS = `
uniform sampler2D flow; uniform vec2 dir; varying vec2 vUv;
void main() {
  vec4 sum = texture2D(flow, vUv) * .204;
  sum += (texture2D(flow, vUv + dir * 1.41) + texture2D(flow, vUv - dir * 1.41)) * .304;
  sum += (texture2D(flow, vUv + dir * 3.29) + texture2D(flow, vUv - dir * 3.29)) * .094;
  gl_FragColor = sum;
}`;

// Anisotropic Kuwahara filter: average eight slices of an ellipse laid along the shape, and keep the calmest slices.
// Texture melts into dabs while the borders between things stay sharp.
const PAINT_FS = `
uniform sampler2D frame, flow; uniform vec2 px; uniform float radius, stretch; varying vec2 vUv;
void main() {
  vec3 g = texture2D(flow, vUv).xyz;
  float root = sqrt(max(0., (g.x - g.y) * (g.x - g.y) + 4. * g.z * g.z));
  float major = .5 * (g.x + g.y + root);
  // the direction along the shape is the eigenvector of the smaller change
  vec2 along = g.x > g.y ? vec2(-g.z, major - g.y) : vec2(major - g.x, -g.z);
  along = dot(along, along) > 1e-12 ? normalize(along) : vec2(1., 0.);
  float lean = root / (g.x + g.y + 1e-4) * stretch;
  mat2 shape = mat2(along * (1. + lean), vec2(-along.y, along.x) / (1. + lean));
  vec3 centre = texture2D(frame, vUv).rgb;
  vec4 total = vec4(0.);
  for (int k = 0; k < 8; k++) {
    float turn = float(k) * .78539816;
    vec3 mean = centre * .6, square = centre * centre * .6;
    float weight = .6;
    for (int i = 0; i < TAPS; i++) {
      // One tap near the centre, then pairs further out.
      float ring = floor(float(i + 1) * .5), side = i == 0 ? 0. : mod(float(i), 2.) * 2. - 1.;
      float far = (ring + .65) / (RINGS + .65), spread = turn + side * .27;
      float w = exp(-1.4 * far * far);
      vec3 c = texture2D(frame, vUv + shape * vec2(cos(spread), sin(spread)) * far * radius * px).rgb;
      mean += c * w; square += c * c * w; weight += w;
    }
    mean /= weight;
    vec3 spreadOut = abs(square / weight - mean * mean);
    float calm = 1. / (1. + pow(900. * (spreadOut.r + spreadOut.g + spreadOut.b), 3.));
    total += vec4(mean, 1.) * (calm + 1e-7);
  }
  gl_FragColor = vec4(total.rgb / total.a, 1.);
}`;

const FINISH_FS = `
uniform sampler2D frame, painted; uniform vec2 px;
uniform float amount, detail, outline, relief, steps, richness, contrast; varying vec2 vUv;
const vec3 LUMA = vec3(.299, .587, .114);
vec3 at(float x, float y) { return texture2D(painted, vUv + vec2(x, y) * px).rgb; }
void main() {
  vec3 raw = texture2D(frame, vUv).rgb, c = texture2D(painted, vUv).rgb;
  vec3 a = at(-1., -1.), b = at(1., -1.), d = at(-1., 1.), e = at(1., 1.);
  vec3 l = at(-1., 0.), r = at(1., 0.), u = at(0., -1.), v = at(0., 1.);
  vec3 dx = (b + e - a - d) * .25 + (r - l) * .5, dy = (d + e - a - b) * .25 + (v - u) * .5;
  // Bring back what the dabs swallowed: strong marks such as blades, petals and tile edges return, weak texture stays painted.
  vec3 lost = raw - c;
  c += lost * smoothstep(.015, .11, length(lost) / (.3 + dot(c, LUMA))) * detail; // in the dark, less is needed to stand out
  float light = dot(c, LUMA);

  // Broad steps of light with a soft border between them.
  float level = light * 7., base = floor(level);
  float stepped = (base + smoothstep(.25, .75, level - base)) / 7.;
  c *= mix(1., (stepped + .02) / (light + .02), steps * (1. - smoothstep(.6, .8, light))); // flames keep their hot cores

  // Thick paint: the edges of dabs catch light from the upper left.
  c *= 1. + clamp(dot(vec2(dot(dx, LUMA), dot(dy, LUMA)), vec2(.7, -.7)) * 2.5, -.25, .25) * relief;

  // Ink takes the colour of what it borders. Flames and glows stay free of it.
  float edge = sqrt(dot(dx, dx) + dot(dy, dy));
  float bright = max(max(dot(l, LUMA), dot(r, LUMA)), max(dot(u, LUMA), dot(v, LUMA)));
  float ink = smoothstep(.1, .38, edge) * (1. - smoothstep(.72, .95, bright)) * outline;
  // Thin highlights, such as glints on water, get none: past them it is dark again.
  vec2 rise = vec2(dot(dx, LUMA), dot(dy, LUMA));
  rise /= length(rise) + 1e-5;
  float low = dot(at(-rise.x * 1.5, -rise.y * 1.5), LUMA), high = dot(at(rise.x * 1.5, rise.y * 1.5), LUMA);
  float beyond = min(dot(at(rise.x * 4., rise.y * 4.), LUMA), dot(at(rise.x * 6., rise.y * 6.), LUMA));
  ink *= smoothstep(.15, .6, (beyond - low) / max(high - low, .02));
  c = mix(c, c * c * vec3(.4, .32, .36), min(ink, 1.));

  // Fuller colour, warm light and cool shade.
  light = dot(c, LUMA);
  c = mix(vec3(light), c, 1. + .45 * richness);
  c += mix(vec3(-.018, -.004, .03), vec3(.03, .012, -.022), smoothstep(.12, .65, light)) * richness;
  c = mix(c, c * c * (3. - 2. * c), .3 * richness);
  c = clamp(c, 0., 1.);

  // Contrast bends the tones away from a middle grey or towards it. Black and white stay, so nothing is cut off.
  const float MID = .4;
  vec3 dark = MID * pow(c / MID, vec3(contrast)), pale = 1. - (1. - MID) * pow((1. - c) / (1. - MID), vec3(contrast));
  c = mix(dark, pale, step(MID, c));
  gl_FragColor = vec4(mix(raw, c, amount), 1.);
}`;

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
    this.flow = pass({ frame: null, px: px() }, FLOW_FS);
    this.blur = pass({ flow: null, dir: px() }, BLUR_FS);
    this.paint = pass({ frame: null, flow: this.flowA.texture, px: px(), radius: 1, stretch: 0 }, PAINT_FS,
      lowPower ? { TAPS: 3, RINGS: '1.' } : { TAPS: 5, RINGS: '2.' });
    this.finish = pass({ frame: null, painted: this.painted.texture, px: px(), amount: 1, detail: 0, outline: 0, relief: 0, steps: 0, richness: 0, contrast: 1 }, FINISH_FS);
    this.quad = new FullScreenQuad(this.flow);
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
    const { autoReset } = gl.info;
    gl.info.autoReset = false;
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
  }
}
