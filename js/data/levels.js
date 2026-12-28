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
import { BARREL, CLEARING, PROP, WEATHER } from './enums.js';
import { ITEM } from './items.js';
import { TILE_ID } from './tiles.js';

/** @type {Level[]} */
export const LEVELS = [
  {
    id: 'greenwood', name: 'I. The Greenwood Road', seed: 1101, W: 124, H: 56, time: 10 * 60, weather: [WEATHER.clear, WEATHER.rain, WEATHER.heat, WEATHER.clear, WEATHER.fog],
    blurb: 'Wolves and slimes have cut the village off from the trade road. A dire wolf has made the old gate its den.',
    terrain: { deep: 0.05, shallow: 0.09, sand: 0.12, rocky: 0.87, mount: 0.94, forest: 0.5 },
    village: true,
    encounters: [
      { id: 'g1', name: 'Wolf Pack', at: 0.3, clear: CLEARING.grass, enemies: [ENEMY.wolf, ENEMY.wolf], perPlayer: [ENEMY.wolf], hpMul: 1.87, dmgMul: 2.53, target: 0.95,
        props: [[PROP.hive]] },
      { id: 'g2', name: 'The Bog', at: 0.46, clear: CLEARING.bog, enemies: [ENEMY.slime, ENEMY.slime], perPlayer: [ENEMY.slime], hpMul: 1.34, dmgMul: 1.82, target: 0.92,
        props: [[PROP.barrel, BARREL.poison], [PROP.gas, 2], [PROP.gas, 1.5]] },
      { checkpoint: true, at: 0.56 },
      { id: 'g3', name: 'Bandit Scouts', at: 0.7, clear: CLEARING.camp, enemies: [ENEMY.bandit, ENEMY.bandit_archer], perPlayer: [ENEMY.bandit], hpMul: 1.58, dmgMul: 1.84, target: 0.9,
        props: [[PROP.barrel, BARREL.oil], [PROP.barrel, BARREL.oil], [PROP.oil, 2], [PROP.lantern], [PROP.lantern], [PROP.chest, [[ITEM.gold, 15], [ITEM.flask_oil, 2], [ITEM.healing_potion, 1]]]] },
      { id: 'g4', name: 'The Dire Wolf', at: 0.9, boss: true, clear: CLEARING.grass, enemies: [ENEMY.dire_wolf, ENEMY.wolf], perPlayer: [ENEMY.wolf], hpMul: 1.17, dmgMul: 1.57, target: 0.85,
        props: [[PROP.loose], [PROP.chest, [[ITEM.gold, 30], [ITEM.healing_potion, 2], [ITEM.iron_ingot, 2], [ITEM.leather, 3]]]] },
    ],
  },
  {
    id: 'marsh', name: "II. Smugglers' Marsh", seed: 2202, W: 128, H: 58, time: 19 * 60 + 20, weather: [WEATHER.rain, WEATHER.storm, WEATHER.fog, WEATHER.rain, WEATHER.clear],
    blurb: 'Bandits and storm cultists run powder through the drowned marsh. Dusk is falling — and everything here is wet.',
    terrain: { deep: 0.1, shallow: 0.22, sand: 0.27, rocky: 0.9, mount: 0.96, forest: 0.62 },
    supplies: [[ITEM.torch, 2], [ITEM.flask_water, 2], [ITEM.healing_potion, 2], [ITEM.fire_bomb, 1]],
    encounters: [
      { id: 'm1', name: 'Storm Cultists', at: 0.26, clear: CLEARING.marsh, enemies: [ENEMY.storm_cultist, ENEMY.bandit], perPlayer: [ENEMY.storm_cultist], hpMul: 1.51, dmgMul: 1.78, target: 0.88,
        props: [[PROP.gas, 2.5], [PROP.gas, 2], [PROP.gas, 1.5], [PROP.sluice]] },
      { id: 'm2', name: 'Oil Depot', at: 0.44, clear: CLEARING.camp, enemies: [ENEMY.bandit, ENEMY.bandit, ENEMY.bandit_archer], perPlayer: [ENEMY.bandit], hpMul: 1.69, dmgMul: 1.91, target: 0.85,
        props: [[PROP.barrel, BARREL.oil], [PROP.barrel, BARREL.oil], [PROP.barrel, BARREL.oil], [PROP.oil, 3], [PROP.seep], [PROP.seep], [PROP.lantern], [PROP.chest, [[ITEM.gold, 25], [ITEM.flask_oil, 3], [ITEM.cloth, 3], [ITEM.healing_potion, 1]]]] },
      { checkpoint: true, at: 0.55 },
      { id: 'm3', name: 'Cinder Imps', at: 0.68, clear: CLEARING.ruin, enemies: [ENEMY.fire_imp, ENEMY.fire_imp], perPlayer: [ENEMY.fire_imp], hpMul: 1.01, dmgMul: 1.64, target: 0.85,
        props: [[PROP.barrel, BARREL.powder], [PROP.barrel, BARREL.oil], [PROP.geyser], [PROP.seep], [PROP.loose], [PROP.crate, [[ITEM.sulfur, 2], [ITEM.charcoal, 2], [ITEM.emberroot, 2]]]] },
      { id: 'm3b', name: 'The Marsh Hydra', at: 0.8, clear: CLEARING.marsh, enemies: [ENEMY.hydra, ENEMY.slime], perPlayer: [ENEMY.slime], hpMul: 1.0, dmgMul: 1.5, target: 0.75,
        props: [[PROP.gas, 2], [PROP.barrel, BARREL.oil], [PROP.barrel, BARREL.oil], [PROP.oil, 2]] },
      { id: 'm4', name: 'The Warlord', at: 0.9, boss: true, clear: CLEARING.camp, enemies: [ENEMY.warlord, ENEMY.bandit_archer], perPlayer: [ENEMY.bandit], hpMul: 1.02, dmgMul: 1.46, target: 0.78,
        props: [[PROP.barrel, BARREL.powder], [PROP.barrel, BARREL.oil], [PROP.chest, [[ITEM.gold, 60], [ITEM.iron_mail, 1], [ITEM.powder_bomb, 2], [ITEM.storm_staff, 1], [ITEM.healing_potion, 2]]]] },
    ],
  },
  {
    id: 'barrow', name: 'III. The Frozen Barrow', seed: 3303, W: 126, H: 58, time: 22 * 60, weather: [WEATHER.snow, WEATHER.fog, WEATHER.clear, WEATHER.snow, WEATHER.snow],
    blurb: 'Under a moonless sky the dead walk the barrow fields. They see in the dark. You will need light — or to bring the dark with you.',
    terrain: { deep: 0.06, shallow: 0.13, sand: 0.15, rocky: 0.8, mount: 0.92, forest: 0.4 },
    supplies: [[ITEM.torch, 3], [ITEM.nightsight, 2], [ITEM.healing_potion, 2], [ITEM.fire_bomb, 2], [ITEM.frost_bomb, 1]],
    encounters: [
      { id: 'b1', name: 'Barrow Watch', at: 0.27, clear: CLEARING.ruin, enemies: [ENEMY.skeleton, ENEMY.skeleton], perPlayer: [ENEMY.skeleton], hpMul: 2.55, dmgMul: 2.53, target: 0.85 },
      { id: 'b2', name: 'Wisp Pools', at: 0.45, clear: CLEARING.icepool, enemies: [ENEMY.frost_wisp, ENEMY.frost_wisp], perPlayer: [ENEMY.frost_wisp], hpMul: 1.51, dmgMul: 2.15, target: 0.82,
        props: [[PROP.falls], [PROP.loose]] },
      { checkpoint: true, at: 0.56 },
      { id: 'b3', name: 'The Ossuary', at: 0.7, clear: CLEARING.crypt, enemies: [ENEMY.skeleton, ENEMY.frost_wisp, ENEMY.skeleton], perPlayer: [ENEMY.skeleton], hpMul: 1.41, dmgMul: 1.9, target: 0.78,
        props: [[PROP.geyser], [PROP.crate, [[ITEM.healing_potion, 1], [ITEM.bone, 3]]]] },
      { id: 'b4', name: 'The Barrow King', at: 0.9, boss: true, clear: CLEARING.crypt, enemies: [ENEMY.barrow_king, ENEMY.skeleton], perPlayer: [ENEMY.frost_wisp], hpMul: 1.12, dmgMul: 1.41, target: 0.7,
        props: [[PROP.chest, [[ITEM.gold, 100], [ITEM.iron_sword, 1]]]] },
    ],
  },
  {
    id: 'ashlands', name: 'IV. The Ashlands', seed: 4404, W: 128, H: 58, time: 15 * 60, weather: [WEATHER.ash, WEATHER.heat, WEATHER.ash, WEATHER.fog, WEATHER.clear],
    blurb: 'Past the barrow the land burns. Ash blinds, the ground cracks open with fire, lava lakes glow in the gloom, and clean water is rare. Cinder imps swarm the ruins.',
    terrain: { deep: 0.08, shallow: 0.1, sand: 0.15, rocky: 0.8, mount: 0.93, forest: 0.4 },
    palette: { DEEP: TILE_ID.LAVA, SHALLOW: TILE_ID.ASH, SAND: TILE_ID.ASH, GRASS: TILE_ID.ASH, FOREST: TILE_ID.ASH },
    supplies: [[ITEM.torch, 2], [ITEM.flask_water, 4], [ITEM.healing_potion, 2], [ITEM.frost_bomb, 2], [ITEM.empty_flask, 2]],
    encounters: [
      { id: 'a1', name: 'Ash Husks', at: 0.26, clear: CLEARING.ash, enemies: [ENEMY.ash_husk, ENEMY.ash_husk, ENEMY.fire_imp], perPlayer: [ENEMY.ash_husk], hpMul: 1.15, dmgMul: 1.55, target: 0.85,
        props: [[PROP.fissure]] },
      { id: 'a2', name: 'The Imp Warren', at: 0.44, clear: CLEARING.ash, enemies: [ENEMY.fire_imp, ENEMY.fire_imp, ENEMY.fire_imp], perPlayer: [ENEMY.fire_imp], hpMul: 0.58, dmgMul: 0.98, target: 0.8,
        props: [[PROP.fissure], [PROP.fissure], [PROP.barrel, BARREL.water], [PROP.barrel, BARREL.powder], [PROP.seep]] },
      { checkpoint: true, at: 0.55 },
      { id: 'a3', name: 'The Cinder Court', at: 0.68, clear: CLEARING.ruin, enemies: [ENEMY.ash_husk, ENEMY.fire_imp, ENEMY.fire_imp, ENEMY.ash_husk], perPlayer: [ENEMY.fire_imp], hpMul: 0.7, dmgMul: 1.0, target: 0.78,
        props: [[PROP.well], [PROP.fissure], [PROP.crate, [[ITEM.sulfur, 2], [ITEM.healing_potion, 1], [ITEM.flask_water, 2]]]] },
      { id: 'a4', name: 'The Magma Warden', at: 0.9, boss: true, clear: CLEARING.ash, enemies: [ENEMY.magma_warden, ENEMY.fire_imp], perPlayer: [ENEMY.fire_imp], hpMul: 0.46, dmgMul: 0.7, target: 0.7,
        props: [[PROP.fissure], [PROP.fissure], [PROP.barrel, BARREL.water], [PROP.chest, [[ITEM.gold, 120], [ITEM.healing_potion, 2], [ITEM.frost_bomb, 2]]]] },
    ],
  },
  {
    id: 'dunes', name: 'V. The Dune Wastes', seed: 5505, W: 130, H: 58, time: 9 * 60, weather: [WEATHER.heat, WEATHER.dust, WEATHER.heat, WEATHER.storm, WEATHER.clear, WEATHER.dust],
    blurb: 'An endless sea of sand under a merciless sun. Sandstorms blind, puddles vanish in minutes, and lightning turns the dunes to glass. Find the oasis.',
    terrain: { deep: 0, shallow: 0.03, sand: 0.12, rocky: 0.86, mount: 0.95, forest: 0.5 },
    palette: { GRASS: TILE_ID.SAND, FOREST: TILE_ID.SAND },
    supplies: [[ITEM.torch, 1], [ITEM.flask_water, 4], [ITEM.healing_potion, 2], [ITEM.lightning_rod, 2], [ITEM.empty_flask, 2]],
    encounters: [
      { id: 'd1', name: 'Scorpion Nest', at: 0.26, clear: CLEARING.dune, enemies: [ENEMY.sand_scorpion, ENEMY.sand_scorpion, ENEMY.sand_scorpion], perPlayer: [ENEMY.sand_scorpion], hpMul: 1.4, dmgMul: 1.9, target: 0.85,
        props: [[PROP.barrel, BARREL.oil]] },
      { id: 'd2', name: 'The Oasis', at: 0.44, clear: CLEARING.oasis, enemies: [ENEMY.bandit, ENEMY.bandit_archer, ENEMY.bandit], perPlayer: [ENEMY.bandit], hpMul: 1.6, dmgMul: 1.9, target: 0.82,
        props: [[PROP.barrel, BARREL.oil], [PROP.barrel, BARREL.powder], [PROP.lantern], [PROP.chest, [[ITEM.gold, 30], [ITEM.flask_water, 3], [ITEM.healing_potion, 1]]]] },
      { checkpoint: true, at: 0.55 },
      { id: 'd3', name: 'The Storm Giant', at: 0.68, clear: CLEARING.camp, enemies: [ENEMY.storm_giant, ENEMY.storm_cultist], perPlayer: [ENEMY.storm_cultist], hpMul: 1.15, dmgMul: 1.5, target: 0.75,
        props: [[PROP.rod], [PROP.barrel, BARREL.powder], [PROP.chest, [[ITEM.gold, 40], [ITEM.storm_paste, 2], [ITEM.lightning_rod, 1], [ITEM.healing_potion, 1]]]] },
      { id: 'd4', name: 'The Glass Colossus', at: 0.9, boss: true, clear: CLEARING.dune, enemies: [ENEMY.glass_colossus, ENEMY.sand_scorpion], perPlayer: [ENEMY.sand_scorpion], hpMul: 1.0, dmgMul: 1.4, target: 0.7,
        props: [[PROP.chest, [[ITEM.gold, 150], [ITEM.healing_potion, 2], [ITEM.lens, 1]]]] },
    ],
  },
];
/** Enemy health multiplier per party size (index = number of players); damage scales with its square root. */
export const SIZE_HP = [1, 0.62, 0.96, 1.23, 1.36];
