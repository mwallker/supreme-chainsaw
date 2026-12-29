// The one way to dress the world's ground, for the campaign and the playground alike. No DOM: the renderer
// calls this whenever it rebuilds the world.
import { BIOME } from '../enums.js';
import { LEVELS } from '../../data/levels.js';
import { biomes } from './biome-profiles.js';
import { dressMeadow } from './meadow.js';
import { dressEmpty } from './empty.js';
import { isReady } from '../status.js';
import { missingMaterial } from '../missing.js';
import { housesOf, underHouse } from '../../sim/houses.js';

/** What dresses a campaign level: the biome that it names. A level that names none that there is has no handler. */
export function levelScenery(state) {
  const level = LEVELS[state.level ?? 0], houses = housesOf(state.levelInfo);
  return { biome: biomes.find((b) => b.id === level?.biome) || null, seed: level?.seed, built: houses.length ? (x, z) => houses.some((house) => underHouse(house, x, z, 0.12)) : null };
}

/** A biome that is missing or not ready leaves the terrain and water pink. */
export function dressBiome(r, { biome, seed, road, stage, built, cave }) {
  if (!biome || !isReady(`biome:${biome.id}`)) {
    r.terrain.material.dispose();
    const pink = r.terrain.material = missingMaterial();
    r.water.material = pink;
    return { updateShadows() {}, dispose() { pink.dispose(); } };
  }
  return biome.id === BIOME.EMPTY ? dressEmpty(r) : dressMeadow(r, { biome, seed, road, stage, built, cave });
}
