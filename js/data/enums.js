// @ts-check
/** @import { EffectId, MotionId, WeatherId } from './types.js' */
// The names that the rows of js/data have in common. A member is called like its value, so SPECIES.pine is 'pine'. The types of
// types.d.ts are taken from here: add a value here and nowhere else.
//
// The rows of a table have their ids in an enum next to the table, made by idsOf(): ITEM in items.js, ENEMY in enemies.js, OBJECT in
// objects.js, SKILL in casts.js, CLASS in classes.js, TILE_ID in tiles.js. This file imports nothing, so that every table can use it.

/** The ids of a table as an enum. @type {<T extends object>(table: T) => { readonly [K in keyof T]: K }} */
export const idsOf = (table) => /** @type {any} */ (Object.freeze(Object.fromEntries(Object.keys(table).map((id) => [id, id]))));

// ---- fights and items
export const ATTR = Object.freeze({ might: 'might', finesse: 'finesse', intellect: 'intellect', vigor: 'vigor' });
export const DAMAGE = Object.freeze({ physical: 'physical', fire: 'fire', frost: 'frost', shock: 'shock', poison: 'poison' });
/** What a weapon can be coated with. */
export const COATING = Object.freeze({ fire: 'fire', frost: 'frost', shock: 'shock', poison: 'poison', oil: 'oil' });
/** What acts on the ground and on those who stand there. */
export const ELEMENT = Object.freeze({ fire: 'fire', frost: 'frost', shock: 'shock', resin: 'resin', salt: 'salt' });
/** What a creature leaves behind as it walks. */
export const TRAIL = Object.freeze({ fire: 'fire', frost: 'frost', poison: 'poison' });
/** The statuses that items give or cure. */
export const STATUS = Object.freeze({ poisoned: 'poisoned', burning: 'burning', oiled: 'oiled', nightsight: 'nightsight' });
export const TOOL = Object.freeze({ knife: 'knife', axe: 'axe', pickaxe: 'pickaxe', mortar: 'mortar', hammer: 'hammer', fire: 'fire' });
export const STATION = Object.freeze({ alchemy: 'alchemy', workbench: 'workbench', forge: 'forge', campfire: 'campfire' });
export const SLOT = Object.freeze({ weapon: 'weapon', offhand: 'offhand', armor: 'armor' });
/** What armour is made of. */
export const MATERIAL = Object.freeze({ wood: 'wood', metal: 'metal', cloth: 'cloth', leather: 'leather' });
/** How rare an item is; RARITY in items.js has the names and colours. */
export const TIER = Object.freeze({ common: 'common', rare: 'rare', epic: 'epic', legendary: 'legendary' });
/** What spills from a flask. */
export const LIQUID = Object.freeze({ water: 'water', oil: 'oil', poison: 'poison', smoke: 'smoke' });
/** What a barrel holds. */
export const BARREL = Object.freeze({ oil: 'oil', water: 'water', poison: 'poison', powder: 'powder' });

// ---- the looks of an ability. The checks compare them with the tables of the renderer, which js/data must not load
/** @satisfies {{ readonly [K in MotionId]: K }} */
export const MOTION = Object.freeze({
  attack: 'attack', cleave: 'cleave', slam: 'slam', bash: 'bash', shoot: 'shoot', throw: 'throw', cast: 'cast', spit: 'spit', burst: 'burst',
  raise: 'raise', heal: 'heal', spin: 'spin', dash: 'dash', hit: 'hit', stagger: 'stagger',
});
/** The effects that abilities use so far, with _ for each - in the name. @satisfies {Record<string, EffectId>} */
export const EFFECT = Object.freeze({
  slash: 'slash', arrow: 'arrow', fire_arrow: 'fire-arrow', fire_bolt: 'fire-bolt', poison_glob: 'poison-glob', healing_mote: 'healing-mote',
  thorn_seed: 'thorn-seed', thrown: 'thrown', splash: 'splash', lightning: 'lightning', frost_ray: 'frost-ray', wind_gust: 'wind-gust',
  frost_nova: 'frost-nova', wind_ring: 'wind-ring', earth_burst: 'earth-burst', life_ring: 'life-ring', rain: 'rain', quake: 'quake',
});

// ---- what is on a map
export const KIND = Object.freeze({ object: 'object', fixture: 'fixture', npc: 'npc', player: 'player', enemy: 'enemy' });
/** The keys of WX in sim/weather.js. @satisfies {{ readonly [K in WeatherId]: K }} */
export const WEATHER = Object.freeze({
  clear: 'clear', rain: 'rain', storm: 'storm', snow: 'snow', fog: 'fog', heat: 'heat', ash: 'ash', dust: 'dust',
});
/** What the ground is made into where a fight takes place. */
export const CLEARING = Object.freeze({
  grass: 'grass', bog: 'bog', camp: 'camp', marsh: 'marsh', ruin: 'ruin', icepool: 'icepool', crypt: 'crypt', ash: 'ash', dune: 'dune', oasis: 'oasis',
});
/** What is put there for the fight. */
export const PROP = Object.freeze({
  barrel: 'barrel', chest: 'chest', crate: 'crate', gas: 'gas', oil: 'oil', hive: 'hive', loose: 'loose', sluice: 'sluice', falls: 'falls',
  seep: 'seep', geyser: 'geyser', lantern: 'lantern', fissure: 'fissure', well: 'well', rod: 'rod',
});

// ---- trees and houses
export const SPECIES = Object.freeze({ alder: 'alder', birch: 'birch', elm: 'elm', pine: 'pine' });
export const SHAPE = Object.freeze({ tall: 'tall', broad: 'broad', open: 'open', young: 'young', leaning: 'leaning', multi: 'multi', aged: 'aged' });
/** The places of a level that trees and houses are measured from, besides its fights. */
export const NEAR = Object.freeze({ start: 'start', exit: 'exit' });
export const FACING = Object.freeze({ north: 'north', east: 'east', south: 'south', west: 'west' });
export const SKIN = Object.freeze({ stone: 'stone', timber: 'timber', plaster: 'plaster', boards: 'boards' });
export const ROOF = Object.freeze({ shingle: 'shingle', thatch: 'thatch' });
export const WING = Object.freeze({ none: 'none', low: 'low', tall: 'tall' });
export const LEAN_TO = Object.freeze({ none: 'none', yes: 'yes' });

// ---- quests
export const QUEST_STATUS = Object.freeze({ failed: 'failed', completed: 'completed' });
/** Those who exist only for a quest. */
export const QUEST_NPC = Object.freeze({ quest_contact: 'quest_contact', quest_captive: 'quest_captive' });
