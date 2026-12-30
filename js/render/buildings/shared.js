import { buildingMaterials } from './textures.js';

const made = new WeakMap();
/**
 * The painted materials of buildings for the renderer `r`, see textures.js. They are made once, for whoever asks first: houses, and whatever else is built of
 * the same timber. `way` can force where the work is done, see workshop.js.
 */
export function sharedBuilding(r, way) {
  if (!made.has(r)) made.set(r,buildingMaterials(r.lowPower,r.lowPower ? 2 : 8,way,r.skyShade,r.sunShade));
  return made.get(r);
}
