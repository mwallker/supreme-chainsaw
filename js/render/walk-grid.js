// The hexagons of the walking grid, laid over the ground: what the algorithm takes each cell for (`overlay.ground`, see walkGround in
// sim/walking.js). Green has a way to it, blue can be stood on but not reached, red is blocked, orange is under another creature, and a
// white line marks a step between two cells that is too high. Nothing is drawn on the wall of a cliff. One mesh for the whole map, made anew only when the answer changes.
import * as THREE from 'three';
import { CELL, HEX_R, hx, hz } from '../sim/hex.js';
import { APART, BLOCKED, BODY, OPEN, tooSteep } from '../sim/walking.js';

export const COLORS = { [OPEN]: '#4fae5c', [APART]: '#5b8fd6', [BLOCKED]: '#cf4a3c', [BODY]: '#e79a35' };
const LINE = '#fff6df', LIFT = 0.05;
const RIM = Array.from({ length: 6 }, (_, k) => [Math.sin(k * Math.PI / 3), Math.cos(k * Math.PI / 3)]);
const INSET = 0.9 * HEX_R; // the gaps between the hexagons show the grid
const STEEP = 0.24; // m: how far a corner may lie above or below the middle, so that cells beside a cliff don't run up its face

export class WalkGrid {
  constructor(scene) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
    this.mesh.name = 'Markers/Walking grid';
    scene.add(this.mesh);
  }
  /** `top` tells the height of the ground at a point. */
  set({ map, kind, cliffs }, top) {
    const N = kind.length, C = new THREE.Color();
    const pos = new Float32Array((N * 6 + cliffs.length * 4) * 3), col = new Float32Array((N * 6 + cliffs.length * 4) * 4), idx = new Uint32Array(N * 12 + cliffs.length * 6);
    let v = 0, t = 0;
    const put = (x, y, z, a) => { pos.set([x, y + LIFT, z], v * 3); col.set([C.r, C.g, C.b, a], v * 4); v++; };
    for (let i = 0; i < N; i++) {
      const x = hx(i % map.W, (i / map.W) | 0), z = hz(i % map.W, (i / map.W) | 0), mid = top(x, z), base = v;
      if (kind[i] === BLOCKED && tooSteep(top, x, z)) continue;
      C.set(COLORS[kind[i]]);
      for (const [dx, dz] of RIM) put(x + dx * INSET, Math.max(mid - STEEP, Math.min(mid + STEEP, top(x + dx * INSET, z + dz * INSET))), z + dz * INSET, 0.5);
      for (let k = 1; k < 5; k++, t += 3) idx.set([base, base + k, base + k + 1], t);
    }
    C.set(LINE);
    for (const [x, y, nx, ny] of cliffs) { // along the edge that the two hexagons share, on the upper one
      const ax = hx(x, y), az = hz(x, y), bx = hx(nx, ny), bz = hz(nx, ny), ux = (bx - ax) / CELL, uz = (bz - az) / CELL;
      const mx = (ax + bx) / 2, mz = (az + bz) / 2, h = Math.max(top(ax, az), top(bx, bz)) + 0.02, base = v;
      for (const [along, across] of [[-1, -1], [1, -1], [1, 1], [-1, 1]])
        put(mx - uz * along * HEX_R / 2 + ux * across * 0.035, h, mz + ux * along * HEX_R / 2 + uz * across * 0.035, 0.95);
      idx.set([base, base + 1, base + 2, base, base + 2, base + 3], t); t += 6;
    }
    this.mesh.geometry.dispose();
    const g = this.mesh.geometry = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos.slice(0, v * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(col.slice(0, v * 4), 4));
    g.setIndex(new THREE.BufferAttribute(idx.slice(0, t), 1));
    this.mesh.visible = true;
  }
  clear() {
    if (!this.mesh.visible) return;
    this.mesh.visible = false;
    this.mesh.geometry.dispose();
  }
}
