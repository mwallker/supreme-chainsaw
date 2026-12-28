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
/** @type {Level[]} */
export const LEVELS = [
  {
    id: 'greenwood', name: 'I. The Greenwood Road', seed: 1101, W: 124, H: 56, time: 10 * 60, weather: ['clear', 'rain', 'heat', 'clear', 'fog'],
    blurb: 'Wolves and slimes have cut the village off from the trade road. A dire wolf has made the old gate its den.',
    terrain: { deep: 0.05, shallow: 0.09, sand: 0.12, rocky: 0.87, mount: 0.94, forest: 0.5 },
    village: true,
    encounters: [
      { id: 'g1', name: 'Wolf Pack', at: 0.3, clear: 'grass', enemies: ['wolf', 'wolf'], perPlayer: ['wolf'], hpMul: 1.87, dmgMul: 2.53, target: 0.95,
        props: [['hive']] },
      { id: 'g2', name: 'The Bog', at: 0.46, clear: 'bog', enemies: ['slime', 'slime'], perPlayer: ['slime'], hpMul: 1.34, dmgMul: 1.82, target: 0.92,
        props: [['barrel', 'poison'], ['gas', 2], ['gas', 1.5]] },
      { checkpoint: true, at: 0.56 },
      { id: 'g3', name: 'Bandit Scouts', at: 0.7, clear: 'camp', enemies: ['bandit', 'bandit_archer'], perPlayer: ['bandit'], hpMul: 1.58, dmgMul: 1.84, target: 0.9,
        props: [['barrel', 'oil'], ['barrel', 'oil'], ['oil', 2], ['lantern'], ['lantern'], ['chest', [['gold', 15], ['flask_oil', 2], ['healing_potion', 1]]]] },
      { id: 'g4', name: 'The Dire Wolf', at: 0.9, boss: true, clear: 'grass', enemies: ['dire_wolf', 'wolf'], perPlayer: ['wolf'], hpMul: 1.17, dmgMul: 1.57, target: 0.85,
        props: [['loose'], ['chest', [['gold', 30], ['healing_potion', 2], ['iron_ingot', 2], ['leather', 3]]]] },
    ],
  },
  {
    id: 'marsh', name: "II. Smugglers' Marsh", seed: 2202, W: 128, H: 58, time: 19 * 60 + 20, weather: ['rain', 'storm', 'fog', 'rain', 'clear'],
    blurb: 'Bandits and storm cultists run powder through the drowned marsh. Dusk is falling — and everything here is wet.',
    terrain: { deep: 0.1, shallow: 0.22, sand: 0.27, rocky: 0.9, mount: 0.96, forest: 0.62 },
    supplies: [['torch', 2], ['flask_water', 2], ['healing_potion', 2], ['fire_bomb', 1]],
    encounters: [
      { id: 'm1', name: 'Storm Cultists', at: 0.26, clear: 'marsh', enemies: ['storm_cultist', 'bandit'], perPlayer: ['storm_cultist'], hpMul: 1.51, dmgMul: 1.78, target: 0.88,
        props: [['gas', 2.5], ['gas', 2], ['gas', 1.5], ['sluice']] },
      { id: 'm2', name: 'Oil Depot', at: 0.44, clear: 'camp', enemies: ['bandit', 'bandit', 'bandit_archer'], perPlayer: ['bandit'], hpMul: 1.69, dmgMul: 1.91, target: 0.85,
        props: [['barrel', 'oil'], ['barrel', 'oil'], ['barrel', 'oil'], ['oil', 3], ['seep'], ['seep'], ['lantern'], ['chest', [['gold', 25], ['flask_oil', 3], ['cloth', 3], ['healing_potion', 1]]]] },
      { checkpoint: true, at: 0.55 },
      { id: 'm3', name: 'Cinder Imps', at: 0.68, clear: 'ruin', enemies: ['fire_imp', 'fire_imp'], perPlayer: ['fire_imp'], hpMul: 1.01, dmgMul: 1.64, target: 0.85,
        props: [['barrel', 'powder'], ['barrel', 'oil'], ['geyser'], ['seep'], ['loose'], ['crate', [['sulfur', 2], ['charcoal', 2], ['emberroot', 2]]]] },
      { id: 'm3b', name: 'The Marsh Hydra', at: 0.8, clear: 'marsh', enemies: ['hydra', 'slime'], perPlayer: ['slime'], hpMul: 1.0, dmgMul: 1.5, target: 0.75,
        props: [['gas', 2], ['barrel', 'oil'], ['barrel', 'oil'], ['oil', 2]] },
      { id: 'm4', name: 'The Warlord', at: 0.9, boss: true, clear: 'camp', enemies: ['warlord', 'bandit_archer'], perPlayer: ['bandit'], hpMul: 1.02, dmgMul: 1.46, target: 0.78,
        props: [['barrel', 'powder'], ['barrel', 'oil'], ['chest', [['gold', 60], ['iron_mail', 1], ['powder_bomb', 2], ['storm_staff', 1], ['healing_potion', 2]]]] },
    ],
  },
  {
    id: 'barrow', name: 'III. The Frozen Barrow', seed: 3303, W: 126, H: 58, time: 22 * 60, weather: ['snow', 'fog', 'clear', 'snow', 'snow'],
    blurb: 'Under a moonless sky the dead walk the barrow fields. They see in the dark. You will need light — or to bring the dark with you.',
    terrain: { deep: 0.06, shallow: 0.13, sand: 0.15, rocky: 0.8, mount: 0.92, forest: 0.4 },
    supplies: [['torch', 3], ['nightsight', 2], ['healing_potion', 2], ['fire_bomb', 2], ['frost_bomb', 1]],
    encounters: [
      { id: 'b1', name: 'Barrow Watch', at: 0.27, clear: 'ruin', enemies: ['skeleton', 'skeleton'], perPlayer: ['skeleton'], hpMul: 2.55, dmgMul: 2.53, target: 0.85 },
      { id: 'b2', name: 'Wisp Pools', at: 0.45, clear: 'icepool', enemies: ['frost_wisp', 'frost_wisp'], perPlayer: ['frost_wisp'], hpMul: 1.51, dmgMul: 2.15, target: 0.82,
        props: [['falls'], ['loose']] },
      { checkpoint: true, at: 0.56 },
      { id: 'b3', name: 'The Ossuary', at: 0.7, clear: 'crypt', enemies: ['skeleton', 'frost_wisp', 'skeleton'], perPlayer: ['skeleton'], hpMul: 1.41, dmgMul: 1.9, target: 0.78,
        props: [['geyser'], ['crate', [['healing_potion', 1], ['bone', 3]]]] },
      { id: 'b4', name: 'The Barrow King', at: 0.9, boss: true, clear: 'crypt', enemies: ['barrow_king', 'skeleton'], perPlayer: ['frost_wisp'], hpMul: 1.12, dmgMul: 1.41, target: 0.7,
        props: [['chest', [['gold', 100], ['iron_sword', 1]]]] },
    ],
  },
  {
    id: 'ashlands', name: 'IV. The Ashlands', seed: 4404, W: 128, H: 58, time: 15 * 60, weather: ['ash', 'heat', 'ash', 'fog', 'clear'],
    blurb: 'Past the barrow the land burns. Ash blinds, the ground cracks open with fire, lava lakes glow in the gloom, and clean water is rare. Cinder imps swarm the ruins.',
    terrain: { deep: 0.08, shallow: 0.1, sand: 0.15, rocky: 0.8, mount: 0.93, forest: 0.4 },
    palette: { DEEP: 'LAVA', SHALLOW: 'ASH', SAND: 'ASH', GRASS: 'ASH', FOREST: 'ASH' },
    supplies: [['torch', 2], ['flask_water', 4], ['healing_potion', 2], ['frost_bomb', 2], ['empty_flask', 2]],
    encounters: [
      { id: 'a1', name: 'Ash Husks', at: 0.26, clear: 'ash', enemies: ['ash_husk', 'ash_husk', 'fire_imp'], perPlayer: ['ash_husk'], hpMul: 1.15, dmgMul: 1.55, target: 0.85,
        props: [['fissure']] },
      { id: 'a2', name: 'The Imp Warren', at: 0.44, clear: 'ash', enemies: ['fire_imp', 'fire_imp', 'fire_imp'], perPlayer: ['fire_imp'], hpMul: 0.58, dmgMul: 0.98, target: 0.8,
        props: [['fissure'], ['fissure'], ['barrel', 'water'], ['barrel', 'powder'], ['seep']] },
      { checkpoint: true, at: 0.55 },
      { id: 'a3', name: 'The Cinder Court', at: 0.68, clear: 'ruin', enemies: ['ash_husk', 'fire_imp', 'fire_imp', 'ash_husk'], perPlayer: ['fire_imp'], hpMul: 0.7, dmgMul: 1.0, target: 0.78,
        props: [['well'], ['fissure'], ['crate', [['sulfur', 2], ['healing_potion', 1], ['flask_water', 2]]]] },
      { id: 'a4', name: 'The Magma Warden', at: 0.9, boss: true, clear: 'ash', enemies: ['magma_warden', 'fire_imp'], perPlayer: ['fire_imp'], hpMul: 0.46, dmgMul: 0.7, target: 0.7,
        props: [['fissure'], ['fissure'], ['barrel', 'water'], ['chest', [['gold', 120], ['healing_potion', 2], ['frost_bomb', 2]]]] },
    ],
  },
  {
    id: 'dunes', name: 'V. The Dune Wastes', seed: 5505, W: 130, H: 58, time: 9 * 60, weather: ['heat', 'dust', 'heat', 'storm', 'clear', 'dust'],
    blurb: 'An endless sea of sand under a merciless sun. Sandstorms blind, puddles vanish in minutes, and lightning turns the dunes to glass. Find the oasis.',
    terrain: { deep: 0, shallow: 0.03, sand: 0.12, rocky: 0.86, mount: 0.95, forest: 0.5 },
    palette: { GRASS: 'SAND', FOREST: 'SAND' },
    supplies: [['torch', 1], ['flask_water', 4], ['healing_potion', 2], ['lightning_rod', 2], ['empty_flask', 2]],
    encounters: [
      { id: 'd1', name: 'Scorpion Nest', at: 0.26, clear: 'dune', enemies: ['sand_scorpion', 'sand_scorpion', 'sand_scorpion'], perPlayer: ['sand_scorpion'], hpMul: 1.4, dmgMul: 1.9, target: 0.85,
        props: [['barrel', 'oil']] },
      { id: 'd2', name: 'The Oasis', at: 0.44, clear: 'oasis', enemies: ['bandit', 'bandit_archer', 'bandit'], perPlayer: ['bandit'], hpMul: 1.6, dmgMul: 1.9, target: 0.82,
        props: [['barrel', 'oil'], ['barrel', 'powder'], ['lantern'], ['chest', [['gold', 30], ['flask_water', 3], ['healing_potion', 1]]]] },
      { checkpoint: true, at: 0.55 },
      { id: 'd3', name: 'The Storm Giant', at: 0.68, clear: 'camp', enemies: ['storm_giant', 'storm_cultist'], perPlayer: ['storm_cultist'], hpMul: 1.15, dmgMul: 1.5, target: 0.75,
        props: [['rod'], ['barrel', 'powder'], ['chest', [['gold', 40], ['storm_paste', 2], ['lightning_rod', 1], ['healing_potion', 1]]]] },
      { id: 'd4', name: 'The Glass Colossus', at: 0.9, boss: true, clear: 'dune', enemies: ['glass_colossus', 'sand_scorpion'], perPlayer: ['sand_scorpion'], hpMul: 1.0, dmgMul: 1.4, target: 0.7,
        props: [['chest', [['gold', 150], ['healing_potion', 2], ['lens', 1]]]] },
    ],
  },
];
/** Enemy health multiplier per party size (index = number of players); damage scales with its square root. */
export const SIZE_HP = [1, 0.62, 0.96, 1.23, 1.36];
