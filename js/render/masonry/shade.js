// The shade where the stones of one wall meet each other and the ground: in the corners of buttresses, in the sides of windows and
// arches, under mouldings and at the foot. Baked once for each plan by buildings/joints.js, as for the cottages, in the workshop of the
// masonry, and kept for a while, so that a wall that is built again has it at once. Its materials show it, see materials.js.
import * as THREE from 'three';
import { HOUSE_PART, TASK } from '../enums.js';
import { pack } from '../buildings/joints.js';
import { SURFACE } from './materials.js';

/**
 * The model is baked at this part of its size, so that the shade reaches farther than on a cottage: the joints of a cathedral are
 * deeper, and its corners are seen from farther away.
 */
const SCALE = .2;
const GROUND = 1.5; // units of ground round the model that shade its foot
const KEPT = 16, kept = new Map();

/** What joints.js needs: every face of the model, and the ground round it, which casts shade but gets none. Glass only casts. */
function packed(group, reach) {
  const shapes = [];
  for (const mesh of group.children) {
    const { attributes: { position }, index } = mesh.geometry, at = Float64Array.from(position.array, (v) => v * SCALE), triangles = index.count / 3;
    shapes.push({ position: at, index: index.array, kin: new Uint8Array(position.count), part: new Array(triangles).fill(HOUSE_PART.BASE), mute: mesh.userData.surface === SURFACE.GLASS });
  }
  const x = (reach.x + GROUND) * SCALE, z0 = (reach.z0 - GROUND) * SCALE, z1 = (reach.z1 + GROUND) * SCALE;
  shapes.push({ position: new Float64Array([-x, 0, z0, x, 0, z0, x, 0, z1, -x, 0, z1]), index: new Uint32Array([0, 2, 1, 0, 3, 2]), kin: new Uint8Array(4), part: [HOUSE_PART.BASE, HOUSE_PART.BASE], mute: true });
  return pack(shapes);
}

/**
 * Bake the joints of `model` (masonry/build.js) of `plan`, with `reach` of blueprints/masonry.js, in `shop`. Returns a promise for the texture,
 * or null if it was stopped, and sets the place of every vertex on it.
 */
export async function shadeMasonry(model, plan, reach, shop) {
  const key = JSON.stringify(plan);
  let baked = kept.get(key);
  kept.delete(key);
  if (!baked) baked = shop.run([{ kind: TASK.BAKE, house: packed(model.group, reach), turn: 0, of: 1 }]).ready.then((all) => all?.[0] || null);
  kept.set(key, baked);
  if (kept.size > KEPT) kept.delete(kept.keys().next().value);
  const done = await baked;
  if (!done) { kept.delete(key); return null; }
  let first = 0;
  for (const mesh of model.group.children) {
    const count = mesh.geometry.attributes.position.count;
    mesh.geometry.setAttribute('jointSpot', new THREE.BufferAttribute(done.spots.slice(first * 2, (first + count) * 2), 2));
    first += count;
  }
  const map = new THREE.DataTexture(done.data, done.width, done.height, THREE.RGFormat);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}
