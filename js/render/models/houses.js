// The houses that stand in the simulation, drawn with the generated ones: gameplay/houses.js knows where they are and what blocks there.
// A house opens towards the camera while the local player is inside, and its door opens for everyone who comes near.
import { doorway, housePlan, housesOf, indoors } from '../../gameplay/houses.js';
import { createHouse } from './world-models.js';

const NEAR = 1.7, SWING = 4; // metres from the doorway at which the door opens, and how many times a second it could
const LIFT = 0.02; // the ground under a house is level, so its floor lies right on it, below puddles and what stands there
const FAR = 45; // metres from the camera at which the far model is enough

const stores = new WeakMap();
const homesOf = (r) => { if (!stores.has(r)) stores.set(r, new Map()); return stores.get(r); };

/**
 * Brings the houses in line with the level, once its ground is made: those that it no longer has go at once. Returns those still to be
 * built, as { x, z, make() }; `make()` builds one. Those that it still has stay.
 */
export function planHouses(r) {
  const homes = homesOf(r), { state, map } = r.view, wanted = new Map(housesOf(state.levelInfo).map((house) => [JSON.stringify(house), house]));
  for (const [key, home] of homes) if (home.map !== map || !wanted.has(key) || home.handle.gone) { home.handle.remove(); homes.delete(key); }
  return [...wanted].filter(([key]) => !homes.has(key)).map(([key, house]) => ({
    x: house.x, z: house.z,
    make() {
      if (homes.has(key)) return;
      const { x, z, yaw } = house;
      homes.set(key, { map, house, door: doorway(house).at, handle: createHouse(r, { x, z, yaw, plan: housePlan(house), lift: LIFT }) });
    },
  }));
}
/**
 * A promise for the moment when all houses stand, or only those within `reach` metres of `focus`, an [x, z]. With `inside`, also for the
 * shade of their insides, which is baked a moment later.
 */
export function housesStand(r, focus = null, reach = Infinity, inside = false) {
  const near = ({ house }) => !focus || Math.hypot(house.x - focus[0], house.z - focus[1]) < reach;
  return Promise.all([...homesOf(r).values()].filter(near).map(({ handle }) => inside ? handle.ready.then(() => handle.model.settled) : handle.ready));
}
/** Builds all houses of the level at once. Returns a promise for the moment when all stand. */
export function syncHouses(r) {
  for (const house of planHouses(r)) house.make();
  return housesStand(r);
}

/** Called for every frame: `me` is where the local player is, if there is one, and the map `people` has where anybody is, as { x, z }. */
export function openHouses(r, me, people, dt) {
  const { x, z } = r.camera.position;
  for (const { house, handle, door: [dx, dz] } of homesOf(r).values()) {
    handle.inside = !!me && indoors(house, me.x, me.z);
    let near = false;
    for (const p of people.values()) if (Math.abs(p.x - dx) < NEAR && Math.hypot(p.x - dx, p.z - dz) < NEAR) { near = true; break; }
    handle.door = Math.min(1, Math.max(0, handle.door + (near ? 1 : -1) * SWING * dt));
    handle.distant = !handle.inside && Math.hypot(x - house.x, z - house.z) > FAR;
  }
}
