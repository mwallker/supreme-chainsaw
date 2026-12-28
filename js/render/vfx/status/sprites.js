// The particles of all statuses. They are drawn in one call, whatever kinds there are: a status asks for one with sprite(), flat() or line(),
// in the frame of the body it belongs to, anew in every frame.
import * as THREE from 'three';
import { breeze } from '../wind.js';
import { spriteVertex, spriteFragment } from '../../shaders/status-sprites.glsl.js';

export const MIST = 0, GLINT = 1, DOT = 2, DROP = 3, BUBBLE = 4, EMBER = 5, CHIP = 6, RIPPLE = 7, STAIN = 8, BOLT = 9, STREAK = 10, STRAND = 11;
const CAP = 2600, SIZE = 16, FACING = 0, BETWEEN = 1, LYING = 2;

export class StatusSprites {
  #data = new Float32Array(CAP * SIZE); #n = 0; #x = 0; #y = 0; #z = 0; #c = 1; #s = 0; #turn = 0; #size = 1; #slopeX = 0; #slopeZ = 0;
  constructor(scene, shared) {
    const plane = new THREE.PlaneGeometry(1, 1), geometry = new THREE.InstancedBufferGeometry();
    geometry.index = plane.index;
    geometry.attributes.position = plane.attributes.position;
    this.buffer = new THREE.InstancedInterleavedBuffer(this.#data, SIZE).setUsage(THREE.DynamicDrawUsage);
    ['spot', 'span', 'tint', 'more'].forEach((name, i) => geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    geometry.instanceCount = 0;
    // Colours are multiplied by their opacity already, so that what shines can add light and what covers can cover in the same call.
    this.mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, forceSinglePass: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ...shared, windFocus: breeze.windFocus }, vertexShader: spriteVertex, fragmentShader: spriteFragment,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.name = 'Effects/Status particles';
    this.mesh.raycast = () => {};
    scene.add(this.mesh);
  }
  begin() { this.#n = 0; }
  /** From here on, places are those of this body. */
  at(body) {
    const { position, rotation, scale } = body.g;
    this.#x = position.x; this.#y = position.y; this.#z = position.z;
    this.#turn = rotation.y; this.#c = Math.cos(rotation.y); this.#s = Math.sin(rotation.y); this.#size = scale.x;
    this.#slopeX = body.slope.x; this.#slopeZ = body.slope.z;
  }
  #put(kind, x, y, z, color, strength, seed, age) {
    const d = this.#data, i = this.#n++ * SIZE, k = this.#size;
    d[i] = this.#x + (x * this.#c + z * this.#s) * k; d[i + 1] = this.#y + y * k; d[i + 2] = this.#z + (z * this.#c - x * this.#s) * k; d[i + 3] = kind;
    d[i + 8] = color.r; d[i + 9] = color.g; d[i + 10] = color.b; d[i + 11] = strength;
    d[i + 12] = seed; d[i + 13] = age;
    return i;
  }
  sprite(kind, x, y, z, w, h, color, strength, seed = 0, spin = 0, age = 0, glow = 0) {
    if (this.#n >= CAP || !(strength > 0.004)) return;
    const d = this.#data, i = this.#put(kind, x, y, z, color, strength, seed, age);
    d[i + 4] = w * this.#size; d[i + 5] = h * this.#size; d[i + 6] = spin; d[i + 7] = FACING + 0.485 * glow; d[i + 14] = d[i + 15] = 0;
  }
  flat(kind, x, z, w, h, color, strength, seed = 0, spin = 0, age = 0, glow = 0) {
    if (this.#n >= CAP || !(strength > 0.004)) return;
    const d = this.#data, i = this.#put(kind, x, x * this.#slopeX + z * this.#slopeZ + 0.03, z, color, strength, seed, age);
    d[i + 4] = w * this.#size; d[i + 5] = h * this.#size; d[i + 6] = spin - this.#turn; d[i + 7] = LYING + 0.485 * glow;
    d[i + 14] = this.#slopeX * this.#c + this.#slopeZ * this.#s; d[i + 15] = this.#slopeZ * this.#c - this.#slopeX * this.#s;
  }
  line(kind, ax, ay, az, bx, by, bz, width, color, strength, seed = 0, age = 0, glow = 0) {
    if (this.#n >= CAP || !(strength > 0.004)) return;
    const d = this.#data, i = this.#put(kind, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, color, strength, seed, age), k = this.#size / 2, x = (bx - ax) * k, z = (bz - az) * k;
    d[i + 4] = x * this.#c + z * this.#s; d[i + 5] = (by - ay) * k; d[i + 6] = z * this.#c - x * this.#s; d[i + 7] = BETWEEN + 0.485 * glow;
    d[i + 14] = width * this.#size; d[i + 15] = 0;
  }
  end() {
    this.mesh.geometry.instanceCount = this.#n;
    this.mesh.visible = this.#n > 0;
    if (!this.#n) return;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, this.#n * SIZE);
    this.buffer.needsUpdate = true;
  }
}
