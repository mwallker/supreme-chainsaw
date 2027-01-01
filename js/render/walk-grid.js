// The hexagons of the walking grid, laid over the ground: what the algorithm takes each cell for (`overlay.ground`, see walkGround in
// gameplay/walking.js). Green has a way to it, blue can be stood on but not reached, red is blocked, orange is under another creature, and a
// white line marks a step between two cells that is too high. Nothing is drawn on the wall of a cliff or on the rock of a cave (`bare`). One mesh for the whole map, made anew only when the answer changes.
import * as THREE from 'three';
import { CELL, HEX_R, hx, hz } from '../gameplay/hex.js';
import { APART, BLOCKED, BODY, OPEN, outline } from '../gameplay/walking.js';
import { drawnHeights } from './ground.js';

export const COLORS = { [OPEN]: '#4fae5c', [APART]: '#5b8fd6', [BLOCKED]: '#cf4a3c', [BODY]: '#e79a35' };
const LINE = '#fff6df', LIFT = 0.05;
const INSET = 0.9; // the gaps between the hexagons show the grid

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
  /** `top` tells the height of what one walks on at a point, and `soil` is the { geometry, height } of the ground below, which the cells follow as it is drawn. */
  set({ map, kind, cliffs, bare }, top, soil) {
    const N = kind.length, C = new THREE.Color();
    const pos = new Float32Array((N * 7 + cliffs.length * 4) * 3), col = new Float32Array((N * 7 + cliffs.length * 4) * 4), idx = new Uint32Array(N * 18 + cliffs.length * 6);
    let v = 0, t = 0;
    const put = (x, y, z, a) => { pos.set([x, y + LIFT, z], v * 3); col.set([C.r, C.g, C.b, a], v * 4); v++; };
    if (this.drawn?.geometry !== soil.geometry) {
      const points = Array.from(kind, (_, i) => outline(i % map.W, (i / map.W) | 0, INSET)).flat();
      this.drawn = { geometry: soil.geometry, points, heights: drawnHeights(soil.geometry, points) };
    }
    const { points, heights } = this.drawn;
    for (let i = 0; i < N; i++) {
      if (bare?.has(i)) continue;
      const base = v;
      C.set(COLORS[kind[i]]);
      for (let n = i * 7; n < i * 7 + 7; n++) {
        const [x, z] = points[n], y = top(x, z), ground = soil.height(x, z);
        put(x, y > ground || heights[n] === -Infinity ? y : heights[n], z, 0.5); // water and floors lie above it
      }
      for (let k = 0; k < 6; k++, t += 3) idx.set([base, base + 1 + k, base + 1 + (k + 1) % 6], t);
    }
    C.set(LINE);
    for (const [x, y, nx, ny] of cliffs) { // along the edge that the two hexagons share, on the upper one
      if (bare?.has(map.idx(x, y)) || bare?.has(map.idx(nx, ny))) continue;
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
