// @ts-check
/** @import { EffectId, MotionId, StatusId, WeatherId } from './types.js' */
// The names that the rows of js/data have in common. A member is called like its value, so SPECIES.pine is 'pine'. The types of
// types.d.ts are taken from here: add a value here and nowhere else.
//
// The rows of a table have their ids in an enum next to the table, made by idsOf(): ITEM in items.js, ENEMY in enemies.js, OBJECT in
// objects.js, SKILL in casts.js, CLASS in classes.js, TILE_ID in tiles.js. This file imports nothing, so that every table can use it.
// Names that only the rules use are in sim/enums.js.

/** The ids of a table as an enum. @type {<T extends object>(table: T) => { readonly [K in keyof T]: K }} */
export const idsOf = (table) => /** @type {any} */ (Object.freeze(Object.fromEntries(Object.keys(table).map((id) => [id, id]))));

// ---- fights and items
export const ATTR = Object.freeze({ might: 'might', finesse: 'finesse', intellect: 'intellect', vigor: 'vigor' });
/** The last two are only for skills: the thorns of nature, and whatever the weapon in hand does. */
export const DAMAGE = Object.freeze({
  physical: 'physical', fire: 'fire', frost: 'frost', shock: 'shock', poison: 'poison', nature: 'nature', weapon: 'weapon',
});
/** What a weapon can be coated with. */
export const COATING = Object.freeze({ fire: 'fire', frost: 'frost', shock: 'shock', poison: 'poison', oil: 'oil' });
/** What acts on the ground and on those who stand there, see applyElement() in sim/rules.js. The last two are only looks. */
export const ELEMENT = Object.freeze({
  fire: 'fire', frost: 'frost', shock: 'shock', resin: 'resin', salt: 'salt', water: 'water', oil: 'oil', poison: 'poison', blood: 'blood',
  smoke: 'smoke', wind: 'wind', earth: 'earth', nature: 'nature', holy: 'holy', explosion: 'explosion',
});
/** What a creature leaves behind as it walks. */
export const TRAIL = Object.freeze({ fire: 'fire', frost: 'frost', poison: 'poison' });
/** The keys of STATUS in sim/rules.js. @satisfies {{ readonly [K in StatusId]: K }} */
export const STATUS_ID = Object.freeze({
  wet: 'wet', burning: 'burning', chilled: 'chilled', frozen: 'frozen', shocked: 'shocked', stunned: 'stunned', poisoned: 'poisoned',
  oiled: 'oiled', resolute: 'resolute', rooted: 'rooted', singed: 'singed', static: 'static', slippery: 'slippery', blinded: 'blinded',
  corroded: 'corroded', mired: 'mired', nightsight: 'nightsight',
});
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
/** The ground that trees are scattered over: the keys of `woods` in scenery.js. */
export const WOOD = Object.freeze({ forest: 'forest', meadow: 'meadow', ash: 'ash', other: 'other' });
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
/** How a quest stands. A stage of a quest names only the last two. */
export const QUEST_STATUS = Object.freeze({ available: 'available', active: 'active', failed: 'failed', completed: 'completed' });
export const NPC = Object.freeze({ merchant: 'merchant', quest_contact: 'quest_contact', quest_captive: 'quest_captive' });
/** What the game tells the quests, see signalQuestEvent() in sim/quests.js. */
export const EVENT = Object.freeze({
  enter: 'enter', leave_level: 'leave_level', region_entered: 'region_entered', phase_changed: 'phase_changed', terrain_climbed: 'terrain_climbed',
  encounter_alerted: 'encounter_alerted', encounter_cleared: 'encounter_cleared', enemy_defeated: 'enemy_defeated', party_wiped: 'party_wiped',
  site_died: 'site_died', ally_revived: 'ally_revived', player_level_up: 'player_level_up', skill_cast: 'skill_cast',
  surface_reacted: 'surface_reacted', object_destroyed: 'object_destroyed', container_opened: 'container_opened', lock_unlocked: 'lock_unlocked',
  item_collected: 'item_collected', item_crafted: 'item_crafted', item_equipped: 'item_equipped', item_purchased: 'item_purchased',
  item_transferred: 'item_transferred', consumable_used: 'consumable_used', rested: 'rested',
});
