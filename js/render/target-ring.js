// The thin ring on the ground round what one points at. It follows the ground, and its line is as wide on the screen at every zoom. A soft
// dark hem keeps it readable on snow and sand. What stands in front hides it, but for a trace, so that grass does not swallow it.
import * as THREE from 'three';

const STEPS = 72, LIFT = 0.05, FADE = 0.12; // points round it, units above the ground, seconds until it is there
const GAP = 0.09; // units between the thing and the ring
/** The line across, in pixels from its middle: how dark hem and colour lie side by side. [offset, is it the colour, opacity] */
const ROWS = [[-2.6, 0, 0], [-1.1, 0, 0.4], [-1, 1, 1], [1, 1, 1], [1.1, 0, 0.4], [2.6, 0, 0]];
const P = new THREE.Vector3(), C = new THREE.Color();
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

/** How far a creature goes from its middle, without its weapon: by its height, for a tall one is also broad. */
export const beingReach = (r, lying) => clamp(lying ? r.h * 0.55 : 0.24 + r.h * 0.17, 0.3, 1.1);
/** The same for a tree: past its roots. */
export const treeReach = ({ thick }) => clamp(thick * 2.6, 0.42, 1.3);
/** The same for a box, of something that has no mesh of its own. The boxes of its parts are larger than they are. */
export const boxReach = (box) => clamp(Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * 0.4, 0.2, 1.6);
/** The same for the foot of a model: the farthest of its points that are less than a unit above the ground. */
export function footReach(g) {
  let far = 0;
  g.updateWorldMatrix(true, true);
  g.traverse((o) => {
    const at = o.isMesh && !o.isInstancedMesh && o.geometry.attributes.position;
    if (at) for (let i = 0; i < at.count; i++) {
      P.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld).sub(g.position);
      if (P.y < 1) far = Math.max(far, P.x * P.x + P.z * P.z);
    }
  });
  return clamp(Math.sqrt(far), 0.2, 1.6);
}

export class TargetRing {
  constructor(scene) {
    const n = ROWS.length, count = (STEPS + 1) * n, index = [];
    for (let i = 0; i < STEPS; i++) for (let k = 0; k < n - 1; k++) {
      const a = i * n + k, b = a + n;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const g = this.geometry = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 4), 4));
    g.setIndex(index);
    this.group = new THREE.Group();
    this.group.visible = false;
    this.lines = [[true, 0.9], [false, 0.22]].map(([depthTest, strength]) => {
      const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, depthTest, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false, fog: false }));
      mesh.name = 'Markers/Target';
      mesh.frustumCulled = false;
      mesh.renderOrder = 4;
      this.group.add(mesh);
      return { mesh, strength };
    });
    this.id = this.color = null;
    this.x = this.z = this.pixel = this.reach = this.seen = 0;
    scene.add(this.group);
  }
  /**
   * Round the thing `id` at x, z. `reach()` measures how far it goes to its sides and is asked once for each thing; `pixel` is how much of the
   * world a pixel covers there, and `top(x, z)` the height of the ground. The shape is made anew only when one of them changes.
   */
  show(id, x, z, reach, color, pixel, dt, top) {
    const other = id !== this.id;
    if (other) { this.id = id; this.reach = reach() + GAP; this.seen = 0; }
    if (color !== this.color) this.paint(color);
    if (other || Math.abs(x - this.x) + Math.abs(z - this.z) > 1e-3 || Math.abs(pixel / this.pixel - 1) > 0.02) this.lay(x, z, pixel, top);
    if (this.seen < 1) {
      this.seen = Math.min(1, this.seen + dt / FADE);
      for (const { mesh, strength } of this.lines) mesh.material.opacity = strength * this.seen;
    }
    this.group.visible = true;
  }
  hide() { this.group.visible = false; this.id = null; }
  paint(color) {
    this.color = color;
    C.set(color);
    const { color: to } = this.geometry.attributes;
    for (let i = 0; i < to.count; i++) {
      const [, own, alpha] = ROWS[i % ROWS.length];
      to.setXYZW(i, C.r * own, C.g * own, C.b * own, alpha);
    }
    to.needsUpdate = true;
  }
  lay(x, z, pixel, top) {
    this.x = x; this.z = z; this.pixel = pixel;
    const { position } = this.geometry.attributes;
    for (let i = 0, v = 0; i <= STEPS; i++) {
      const a = i / STEPS * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), y = top(x + c * this.reach, z + s * this.reach) + LIFT;
      for (const [offset] of ROWS) { const r = this.reach + offset * pixel; position.setXYZ(v++, x + c * r, y, z + s * r); }
    }
    position.needsUpdate = true;
  }
}
