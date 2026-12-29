// @ts-check
/** @import { Level } from './types.js' */
// The three campaign levels. Each is generated from a fixed seed (so balance numbers are
// reproducible) along a road from the start camp to an exit gate guarded by a boss.
// Encounter balance knobs (tuned by tools/balance.mjs with player & enemy bots):
//   enemies    base group (solo party)
//   perPlayer  added once for every party member beyond the first
//   hpMul      enemy health multiplier
//   dmgMul     enemy damage multiplier
//   target     intended first-attempt win rate for the bots (smart vs smart)
import { ENEMY } from './enemies.js';
import { BARREL, BIOME, CLEARING, PROP, WEATHER } from './enums.js';
import { ITEM } from './items.js';
import { TILE_ID } from './tiles.js';

/** @type {Level[]} */
export const LEVELS = [
  {
    id: 'greenwood', biome: BIOME.GREENWOOD, name: 'I. The Greenwood Road', seed: 1101, W: 124, H: 56, time: 10 * 60, weather: [WEATHER.CLEAR, WEATHER.RAIN, WEATHER.HEAT, WEATHER.CLEAR, WEATHER.FOG],
    blurb: 'Wolves and slimes have cut the village off from the trade road. A dire wolf has made the old gate its den.',
    terrain: { deep: 0.05, shallow: 0.09, sand: 0.12, rocky: 0.87, mount: 0.94, forest: 0.5 },
    village: true,
    encounters: [
      { id: 'g1', name: 'Wolf Pack', at: 0.3, clear: CLEARING.GRASS, enemies: [ENEMY.WOLF, ENEMY.WOLF], perPlayer: [ENEMY.WOLF], hpMul: 1.87, dmgMul: 2.53, target: 0.95,
        props: [[PROP.HIVE]] },
      { id: 'g2', name: 'The Bog', at: 0.46, clear: CLEARING.BOG, enemies: [ENEMY.SLIME, ENEMY.SLIME], perPlayer: [ENEMY.SLIME], hpMul: 1.34, dmgMul: 1.82, target: 0.92,
        props: [[PROP.BARREL, BARREL.POISON], [PROP.GAS, 2], [PROP.GAS, 1.5]] },
      { checkpoint: true, at: 0.56 },
      { id: 'g3', name: 'Bandit Scouts', at: 0.7, clear: CLEARING.CAMP, enemies: [ENEMY.BANDIT, ENEMY.BANDIT_ARCHER], perPlayer: [ENEMY.BANDIT], hpMul: 1.58, dmgMul: 1.84, target: 0.9,
        props: [[PROP.BARREL, BARREL.OIL], [PROP.BARREL, BARREL.OIL], [PROP.OIL, 2], [PROP.LANTERN], [PROP.LANTERN], [PROP.CHEST, [[ITEM.GOLD, 15], [ITEM.FLASK_OIL, 2], [ITEM.HEALING_POTION, 1]]]] },
      { id: 'g4', name: 'The Dire Wolf', at: 0.9, boss: true, clear: CLEARING.GRASS, enemies: [ENEMY.DIRE_WOLF, ENEMY.WOLF], perPlayer: [ENEMY.WOLF], hpMul: 1.17, dmgMul: 1.57, target: 0.85,
        props: [[PROP.LOOSE], [PROP.CHEST, [[ITEM.GOLD, 30], [ITEM.HEALING_POTION, 2], [ITEM.IRON_INGOT, 2], [ITEM.LEATHER, 3]]]] },
    ],
  },
  {
    id: 'marsh', biome: BIOME.MARSH, name: "II. Smugglers' Marsh", seed: 2202, W: 128, H: 58, time: 19 * 60 + 20, weather: [WEATHER.RAIN, WEATHER.STORM, WEATHER.FOG, WEATHER.RAIN, WEATHER.CLEAR],
    blurb: 'Bandits and storm cultists run powder through the drowned marsh. Dusk is falling — and everything here is wet.',
    terrain: { deep: 0.1, shallow: 0.22, sand: 0.27, rocky: 0.9, mount: 0.96, forest: 0.62 },
    supplies: [[ITEM.TORCH, 2], [ITEM.FLASK_WATER, 2], [ITEM.HEALING_POTION, 2], [ITEM.FIRE_BOMB, 1]],
    encounters: [
      { id: 'm1', name: 'Storm Cultists', at: 0.26, clear: CLEARING.MARSH, enemies: [ENEMY.STORM_CULTIST, ENEMY.BANDIT], perPlayer: [ENEMY.STORM_CULTIST], hpMul: 1.51, dmgMul: 1.78, target: 0.88,
        props: [[PROP.GAS, 2.5], [PROP.GAS, 2], [PROP.GAS, 1.5], [PROP.SLUICE]] },
      { id: 'm2', name: 'Oil Depot', at: 0.44, clear: CLEARING.CAMP, enemies: [ENEMY.BANDIT, ENEMY.BANDIT, ENEMY.BANDIT_ARCHER], perPlayer: [ENEMY.BANDIT], hpMul: 1.69, dmgMul: 1.91, target: 0.85,
        props: [[PROP.BARREL, BARREL.OIL], [PROP.BARREL, BARREL.OIL], [PROP.BARREL, BARREL.OIL], [PROP.OIL, 3], [PROP.SEEP], [PROP.SEEP], [PROP.LANTERN], [PROP.CHEST, [[ITEM.GOLD, 25], [ITEM.FLASK_OIL, 3], [ITEM.CLOTH, 3], [ITEM.HEALING_POTION, 1]]]] },
      { checkpoint: true, at: 0.55 },
      { id: 'm3', name: 'Cinder Imps', at: 0.68, clear: CLEARING.RUIN, enemies: [ENEMY.FIRE_IMP, ENEMY.FIRE_IMP], perPlayer: [ENEMY.FIRE_IMP], hpMul: 1.01, dmgMul: 1.64, target: 0.85,
        props: [[PROP.BARREL, BARREL.POWDER], [PROP.BARREL, BARREL.OIL], [PROP.GEYSER], [PROP.SEEP], [PROP.LOOSE], [PROP.CRATE, [[ITEM.SULFUR, 2], [ITEM.CHARCOAL, 2], [ITEM.EMBERROOT, 2]]]] },
      { id: 'm3b', name: 'The Marsh Hydra', at: 0.8, clear: CLEARING.MARSH, enemies: [ENEMY.HYDRA, ENEMY.SLIME], perPlayer: [ENEMY.SLIME], hpMul: 1.0, dmgMul: 1.5, target: 0.75,
        props: [[PROP.GAS, 2], [PROP.BARREL, BARREL.OIL], [PROP.BARREL, BARREL.OIL], [PROP.OIL, 2]] },
      { id: 'm4', name: 'The Warlord', at: 0.9, boss: true, clear: CLEARING.CAMP, enemies: [ENEMY.WARLORD, ENEMY.BANDIT_ARCHER], perPlayer: [ENEMY.BANDIT], hpMul: 1.02, dmgMul: 1.46, target: 0.78,
        props: [[PROP.BARREL, BARREL.POWDER], [PROP.BARREL, BARREL.OIL], [PROP.CHEST, [[ITEM.GOLD, 60], [ITEM.IRON_MAIL, 1], [ITEM.POWDER_BOMB, 2], [ITEM.STORM_STAFF, 1], [ITEM.HEALING_POTION, 2]]]] },
    ],
  },
  {
    id: 'barrow', biome: BIOME.BARROW, name: 'III. The Frozen Barrow', seed: 3303, W: 126, H: 58, time: 22 * 60, weather: [WEATHER.SNOW, WEATHER.FOG, WEATHER.CLEAR, WEATHER.SNOW, WEATHER.SNOW],
    blurb: 'Under a moonless sky the dead walk the barrow fields. They see in the dark. You will need light — or to bring the dark with you.',
    terrain: { deep: 0.06, shallow: 0.13, sand: 0.15, rocky: 0.8, mount: 0.92, forest: 0.4 },
    supplies: [[ITEM.TORCH, 3], [ITEM.NIGHTSIGHT, 2], [ITEM.HEALING_POTION, 2], [ITEM.FIRE_BOMB, 2], [ITEM.FROST_BOMB, 1]],
    encounters: [
      { id: 'b1', name: 'Barrow Watch', at: 0.27, clear: CLEARING.RUIN, enemies: [ENEMY.SKELETON, ENEMY.SKELETON], perPlayer: [ENEMY.SKELETON], hpMul: 2.55, dmgMul: 2.53, target: 0.85 },
      { id: 'b2', name: 'Wisp Pools', at: 0.45, clear: CLEARING.ICEPOOL, enemies: [ENEMY.FROST_WISP, ENEMY.FROST_WISP], perPlayer: [ENEMY.FROST_WISP], hpMul: 1.51, dmgMul: 2.15, target: 0.82,
        props: [[PROP.FALLS], [PROP.LOOSE]] },
      { checkpoint: true, at: 0.56 },
      { id: 'b3', name: 'The Ossuary', at: 0.7, clear: CLEARING.CRYPT, enemies: [ENEMY.SKELETON, ENEMY.FROST_WISP, ENEMY.SKELETON], perPlayer: [ENEMY.SKELETON], hpMul: 1.41, dmgMul: 1.9, target: 0.78,
        props: [[PROP.GEYSER], [PROP.CRATE, [[ITEM.HEALING_POTION, 1], [ITEM.BONE, 3]]]] },
      { id: 'b4', name: 'The Barrow King', at: 0.9, boss: true, clear: CLEARING.CRYPT, enemies: [ENEMY.BARROW_KING, ENEMY.SKELETON], perPlayer: [ENEMY.FROST_WISP], hpMul: 1.12, dmgMul: 1.41, target: 0.7,
        props: [[PROP.CHEST, [[ITEM.GOLD, 100], [ITEM.IRON_SWORD, 1]]]] },
    ],
  },
  {
    id: 'ashlands', biome: BIOME.ASHLANDS, name: 'IV. The Ashlands', seed: 4404, W: 128, H: 58, time: 15 * 60, weather: [WEATHER.ASH, WEATHER.HEAT, WEATHER.ASH, WEATHER.FOG, WEATHER.CLEAR],
    blurb: 'Past the barrow the land burns. Ash blinds, the ground cracks open with fire, lava lakes glow in the gloom, and clean water is rare. Cinder imps swarm the ruins.',
    terrain: { deep: 0.08, shallow: 0.1, sand: 0.15, rocky: 0.8, mount: 0.93, forest: 0.4 },
    palette: { DEEP: TILE_ID.LAVA, SHALLOW: TILE_ID.ASH, SAND: TILE_ID.ASH, GRASS: TILE_ID.ASH, FOREST: TILE_ID.ASH },
    supplies: [[ITEM.TORCH, 2], [ITEM.FLASK_WATER, 4], [ITEM.HEALING_POTION, 2], [ITEM.FROST_BOMB, 2], [ITEM.EMPTY_FLASK, 2]],
    encounters: [
      { id: 'a1', name: 'Ash Husks', at: 0.26, clear: CLEARING.ASH, enemies: [ENEMY.ASH_HUSK, ENEMY.ASH_HUSK, ENEMY.FIRE_IMP], perPlayer: [ENEMY.ASH_HUSK], hpMul: 1.15, dmgMul: 1.55, target: 0.85,
        props: [[PROP.FISSURE]] },
      { id: 'a2', name: 'The Imp Warren', at: 0.44, clear: CLEARING.ASH, enemies: [ENEMY.FIRE_IMP, ENEMY.FIRE_IMP, ENEMY.FIRE_IMP], perPlayer: [ENEMY.FIRE_IMP], hpMul: 0.58, dmgMul: 0.98, target: 0.8,
        props: [[PROP.FISSURE], [PROP.FISSURE], [PROP.BARREL, BARREL.WATER], [PROP.BARREL, BARREL.POWDER], [PROP.SEEP]] },
      { checkpoint: true, at: 0.55 },
      { id: 'a3', name: 'The Cinder Court', at: 0.68, clear: CLEARING.RUIN, enemies: [ENEMY.ASH_HUSK, ENEMY.FIRE_IMP, ENEMY.FIRE_IMP, ENEMY.ASH_HUSK], perPlayer: [ENEMY.FIRE_IMP], hpMul: 0.7, dmgMul: 1.0, target: 0.78,
        props: [[PROP.WELL], [PROP.FISSURE], [PROP.CRATE, [[ITEM.SULFUR, 2], [ITEM.HEALING_POTION, 1], [ITEM.FLASK_WATER, 2]]]] },
      { id: 'a4', name: 'The Magma Warden', at: 0.9, boss: true, clear: CLEARING.ASH, enemies: [ENEMY.MAGMA_WARDEN, ENEMY.FIRE_IMP], perPlayer: [ENEMY.FIRE_IMP], hpMul: 0.46, dmgMul: 0.7, target: 0.7,
        props: [[PROP.FISSURE], [PROP.FISSURE], [PROP.BARREL, BARREL.WATER], [PROP.CHEST, [[ITEM.GOLD, 120], [ITEM.HEALING_POTION, 2], [ITEM.FROST_BOMB, 2]]]] },
    ],
  },
  {
    id: 'dunes', biome: BIOME.DUNES, name: 'V. The Dune Wastes', seed: 5505, W: 130, H: 58, time: 9 * 60, weather: [WEATHER.HEAT, WEATHER.DUST, WEATHER.HEAT, WEATHER.STORM, WEATHER.CLEAR, WEATHER.DUST],
    blurb: 'An endless sea of sand under a merciless sun. Sandstorms blind, puddles vanish in minutes, and lightning turns the dunes to glass. Find the oasis.',
    terrain: { deep: 0, shallow: 0.03, sand: 0.12, rocky: 0.86, mount: 0.95, forest: 0.5 },
    palette: { GRASS: TILE_ID.SAND, FOREST: TILE_ID.SAND },
    supplies: [[ITEM.TORCH, 1], [ITEM.FLASK_WATER, 4], [ITEM.HEALING_POTION, 2], [ITEM.LIGHTNING_ROD, 2], [ITEM.EMPTY_FLASK, 2]],
    encounters: [
      { id: 'd1', name: 'Scorpion Nest', at: 0.26, clear: CLEARING.DUNE, enemies: [ENEMY.SAND_SCORPION, ENEMY.SAND_SCORPION, ENEMY.SAND_SCORPION], perPlayer: [ENEMY.SAND_SCORPION], hpMul: 1.4, dmgMul: 1.9, target: 0.85,
        props: [[PROP.BARREL, BARREL.OIL]] },
      { id: 'd2', name: 'The Oasis', at: 0.44, clear: CLEARING.OASIS, enemies: [ENEMY.BANDIT, ENEMY.BANDIT_ARCHER, ENEMY.BANDIT], perPlayer: [ENEMY.BANDIT], hpMul: 1.6, dmgMul: 1.9, target: 0.82,
        props: [[PROP.BARREL, BARREL.OIL], [PROP.BARREL, BARREL.POWDER], [PROP.LANTERN], [PROP.CHEST, [[ITEM.GOLD, 30], [ITEM.FLASK_WATER, 3], [ITEM.HEALING_POTION, 1]]]] },
      { checkpoint: true, at: 0.55 },
      { id: 'd3', name: 'The Storm Giant', at: 0.68, clear: CLEARING.CAMP, enemies: [ENEMY.STORM_GIANT, ENEMY.STORM_CULTIST], perPlayer: [ENEMY.STORM_CULTIST], hpMul: 1.15, dmgMul: 1.5, target: 0.75,
        props: [[PROP.ROD], [PROP.BARREL, BARREL.POWDER], [PROP.CHEST, [[ITEM.GOLD, 40], [ITEM.STORM_PASTE, 2], [ITEM.LIGHTNING_ROD, 1], [ITEM.HEALING_POTION, 1]]]] },
      { id: 'd4', name: 'The Glass Colossus', at: 0.9, boss: true, clear: CLEARING.DUNE, enemies: [ENEMY.GLASS_COLOSSUS, ENEMY.SAND_SCORPION], perPlayer: [ENEMY.SAND_SCORPION], hpMul: 1.0, dmgMul: 1.4, target: 0.7,
        props: [[PROP.CHEST, [[ITEM.GOLD, 150], [ITEM.HEALING_POTION, 2], [ITEM.LENS, 1]]]] },
    ],
  },
];
/** Enemy health multiplier per party size (index = number of players); damage scales with its square root. */
export const SIZE_HP = [1, 0.62, 0.96, 1.23, 1.36];
