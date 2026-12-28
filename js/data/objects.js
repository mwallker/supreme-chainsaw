// @ts-check
/** @import { BarrelLiquid, Herb, ObjectId, WorldObject } from './types.js' */
import { idsOf, STATION } from './enums.js';

const rows = /** @satisfies {Record<string, WorldObject>} */ ({
  village_stairs: { n: 'Stairs', block: false, d: 'Walk up or down to change floors.' },
  tree: { n: 'Tree', block: true, sight: true, d: 'Chop with an axe. Burns if set alight.' },
  burning_tree: { n: 'Burning Tree', block: true, sight: true },
  burnt_tree: { n: 'Charred Tree', block: true, d: 'Chop it with an axe for charcoal.' },
  stump: { n: 'Stump', block: false },
  rock: { n: 'Boulder', block: true, sight: true, d: 'Mine with a pickaxe: stone and flint.' },
  ore: { n: 'Iron Vein', block: true, sight: true, d: 'Mine with a pickaxe for iron ore.' },
  sulfur_rock: { n: 'Sulfur Deposit', block: true, d: 'Mine with a pickaxe for sulfur.' },
  bush: { n: 'Herb Bush', block: false },
  well: { n: 'Well', block: true, d: 'Fill empty flasks here.' },
  campfire: { n: 'Campfire', block: true, station: STATION.campfire, d: 'Rest, cook meat, burn logs into charcoal.' },
  forge: { n: 'Forge', block: true, station: STATION.forge, d: 'Light it, then smelt ore and forge gear.' },
  workbench: { n: 'Workbench', block: true, station: STATION.workbench, d: 'Woodworking. Counts as a knife and axe.' },
  alchemy: { n: 'Alchemy Table', block: true, station: STATION.alchemy, d: 'Counts as a mortar & pestle.' },
  barrel: { n: 'Barrel', block: true, hp: 6, destructible: true, movable: true },
  crate: { n: 'Crate', block: true, hp: 8, destructible: true, movable: true, d: 'Push, throw, or smash it open.' },
  stone_wall: { n: 'Stone Wall', block: true, sight: true, hp: 14, destructible: true, d: 'Conjured stone. It crumbles after a few rounds.' },
  lightning_rod: { n: 'Lightning Rod', block: true, d: 'An iron pole. In a thunderstorm it draws the bolt away from everyone nearby.' },
  oil_seep: { n: 'Oil Seep', block: false, d: 'A tar pit that keeps oozing oil. Fill flasks from the slick; keep flames away.' },
  geyser: { n: 'Steam Vent', block: false, d: 'Erupts in scalding steam every few rounds, with a rumble first. Fire and cold are both useful here.' },
  fissure: { n: 'Fire Fissure', block: false, d: 'A crack in the ground that vents fire every few rounds, with a rumble first. Keep clear, or lure enemies over it.' },
  fulgurite: { n: 'Fulgurite', block: false, d: 'Sand fused to glass by a lightning strike. Gather the shards.' },
  lantern: { n: 'Hanging Lantern', block: false, hp: 3, destructible: true, d: 'A lit oil lantern on a chain. Break it and the burning oil falls on whoever stands below.' },
  trap: { n: 'Trap', block: false, d: 'A hidden trap. The first enemy to step here springs it.' },
  hive: { n: 'Beehive', block: false, hp: 4, destructible: true, d: 'Break it and the bees swarm. Smoke nearby calms them, and then you get the honey.' },
  bee_swarm: { n: 'Bee Swarm', block: false, d: 'Angry bees. They sting anyone close. Smoke or fire drives them off.' },
  sluice: { n: 'Sluice Gate', block: true, d: 'Holds back the water. Open it to flood the ground below.' },
  sluice_open: { n: 'Open Sluice', block: false, d: 'The gate stands open.' },
  frozen_falls: { n: 'Frozen Waterfall', block: true, sight: true, hp: 12, destructible: true, d: 'A wall of ice with water backed up behind it. Fire melts it fast; so do blasts. Expect a flood.' },
  loose_rock: { n: 'Loose Boulders', block: false, hp: 6, destructible: true, d: 'Boulders teetering on the edge above. A blow or a blast brings them down on the ground below.' },
  chest: { n: 'Chest', block: true, container: true },
  strongbox: { n: 'Strongbox', block: true, container: true },
  pile: { n: 'Items', block: false, container: true },
  quest_ledger: { n: 'Ledger', block: true },
  quest_cache: { n: 'Cache', block: true },
  quest_cell: { n: 'Yard Cage', block: true },
  quest_hatch: { n: 'Service Hatch', block: true },
  scaffold: { n: 'Scaffold', block: false, d: 'Wooden scaffolding: climb it to get up the rock face. Wood burns.' },
  burning_scaffold: { n: 'Burning Scaffold', block: false, d: 'Too hot to climb. It will collapse.' },
  ledge: { n: 'Rock Ledges', block: false, d: 'Footholds and steps up the rock face: you can climb here.' },
  exit: { n: 'Waygate', block: true, d: 'Leads onward. The whole party must gather here — and the guardian must fall first.' },
});
/** @type {Record<keyof typeof rows, WorldObject>} */
export const OBJECTS = rows;
export const OBJECT = idsOf(OBJECTS);
/** @type {Record<BarrelLiquid, string>} */
export const BARREL_NAMES = { oil: 'Oil Barrel', water: 'Water Barrel', poison: 'Poison Barrel', powder: 'Powder Keg' };
/** @type {Record<Herb, string>} */
export const HERB_BUSH = { healroot: 'Healroot Bush', emberroot: 'Emberroot Bush', frostleaf: 'Frostleaf', stormcap: 'Stormcap Cluster', nightshade: 'Nightshade Bush' };
/** @param {{ type: ObjectId, name?: string, liquid?: BarrelLiquid, herb?: Herb, locked?: boolean, lit?: boolean }} e */
export function objName(e) {
  if (e.type === OBJECT.barrel) return BARREL_NAMES[/** @type {BarrelLiquid} */ (e.liquid)] || 'Barrel';
  if (e.type === OBJECT.bush) return HERB_BUSH[/** @type {Herb} */ (e.herb)] || 'Bush';
  if (e.type === OBJECT.chest && e.locked) return 'Locked Chest';
  if (e.type === OBJECT.campfire || e.type === OBJECT.forge) return (e.lit ? 'Lit ' : 'Cold ') + OBJECTS[e.type].n;
  return e.name || OBJECTS[e.type]?.n || e.type;
}
