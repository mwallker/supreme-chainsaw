// The three campaign levels. Each is generated from a fixed seed (so balance numbers are
// reproducible) along a road from the start camp to an exit gate guarded by a boss.
// Encounter balance knobs (tuned by tools/balance.mjs with player & enemy bots):
//   enemies    base group (solo party)
//   perPlayer  added once for every party member beyond the first
//   hpMul      enemy health multiplier
//   dmgMul     enemy damage multiplier
//   target     intended first-attempt win rate for the bots (smart vs smart)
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
];
/** Enemy health multiplier per party size (index = number of players); damage scales with its square root. */
export const SIZE_HP = [1, 0.62, 0.96, 1.23, 1.36];
