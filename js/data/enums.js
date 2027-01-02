// @ts-check
/** @import { EffectId, MotionId, StatusId, WeatherId } from './types.js' */
// The names that the rows of js/data have in common. A member is called like its value, in upper case, so SPECIES.PINE is 'pine'. The types of
// types.d.ts are taken from here: add a value here and nowhere else.
//
// The rows of a table have their ids in an enum next to the table, made by idsOf(): ITEM in items.js, ENEMY in enemies.js, OBJECT in
// objects.js, SKILL in casts.js, CLASS in classes.js, TILE_ID in tiles.js. This file imports nothing, so that every table can use it.
// Names that only the rules use are in gameplay/enums.js.

/** The ids of a table as an enum. @type {<T extends object>(table: T) => { readonly [K in keyof T & string as Uppercase<K>]: K }} */
export const idsOf = (table) => /** @type {any} */ (Object.freeze(Object.fromEntries(Object.keys(table).map((id) => [id.toUpperCase(), id]))));

// ---- fights and items
export const ATTR = Object.freeze({ MIGHT: 'might', FINESSE: 'finesse', INTELLECT: 'intellect', VIGOR: 'vigor' });
/** The last two are only for skills: the thorns of nature, and whatever the weapon in hand does. */
export const DAMAGE = Object.freeze({
  PHYSICAL: 'physical', FIRE: 'fire', FROST: 'frost', SHOCK: 'shock', POISON: 'poison', NATURE: 'nature', WEAPON: 'weapon',
});
/** What a weapon can be coated with. */
export const COATING = Object.freeze({ FIRE: 'fire', FROST: 'frost', SHOCK: 'shock', POISON: 'poison', OIL: 'oil' });
/** What acts on the ground and on those who stand there, see applyElement() in gameplay/rules.js. The last two are only looks. */
export const ELEMENT = Object.freeze({
  FIRE: 'fire', FROST: 'frost', SHOCK: 'shock', RESIN: 'resin', SALT: 'salt', WATER: 'water', OIL: 'oil', POISON: 'poison', BLOOD: 'blood',
  SMOKE: 'smoke', WIND: 'wind', EARTH: 'earth', NATURE: 'nature', HOLY: 'holy', EXPLOSION: 'explosion',
});
/** What a creature leaves behind as it walks. */
export const TRAIL = Object.freeze({ FIRE: 'fire', FROST: 'frost', POISON: 'poison' });
/** The keys of STATUS in statuses.js. @satisfies {{ readonly [K in StatusId as Uppercase<K>]: K }} */
export const STATUS_ID = Object.freeze({
  WET: 'wet', BURNING: 'burning', CHILLED: 'chilled', FROZEN: 'frozen', SHOCKED: 'shocked', STUNNED: 'stunned', POISONED: 'poisoned',
  OILED: 'oiled', RESOLUTE: 'resolute', ROOTED: 'rooted', SINGED: 'singed', STATIC: 'static', SLIPPERY: 'slippery', BLINDED: 'blinded',
  CORRODED: 'corroded', MIRED: 'mired', NIGHTSIGHT: 'nightsight',
});
export const TOOL = Object.freeze({ KNIFE: 'knife', AXE: 'axe', PICKAXE: 'pickaxe', MORTAR: 'mortar', HAMMER: 'hammer', FIRE: 'fire' });
export const STATION = Object.freeze({ ALCHEMY: 'alchemy', WORKBENCH: 'workbench', FORGE: 'forge', CAMPFIRE: 'campfire' });
export const SLOT = Object.freeze({ WEAPON: 'weapon', OFFHAND: 'offhand', ARMOR: 'armor' });
/** What armour is made of. */
export const MATERIAL = Object.freeze({ WOOD: 'wood', METAL: 'metal', CLOTH: 'cloth', LEATHER: 'leather' });
/** How rare an item is; RARITY in items.js has the names and colours. */
export const TIER = Object.freeze({ COMMON: 'common', RARE: 'rare', EPIC: 'epic', LEGENDARY: 'legendary' });
/** What spills from a flask. */
export const LIQUID = Object.freeze({ WATER: 'water', OIL: 'oil', POISON: 'poison', SMOKE: 'smoke' });
/** What a barrel holds. */
export const BARREL = Object.freeze({ OIL: 'oil', WATER: 'water', POISON: 'poison', POWDER: 'powder' });

// ---- the looks of an ability. The checks compare them with the tables of the renderer, which js/data must not load
/** @satisfies {{ readonly [K in MotionId as Uppercase<K>]: K }} */
export const MOTION = Object.freeze({
  ATTACK: 'attack', CLEAVE: 'cleave', SLAM: 'slam', BASH: 'bash', SHOOT: 'shoot', THROW: 'throw', CAST: 'cast', SPIT: 'spit', BURST: 'burst',
  RAISE: 'raise', HEAL: 'heal', SPIN: 'spin', DASH: 'dash', HIT: 'hit', STAGGER: 'stagger',
});
/** The effects that abilities use so far, with _ for each - in the name. @satisfies {Record<string, EffectId>} */
export const EFFECT = Object.freeze({
  SLASH: 'slash', ARROW: 'arrow', FIRE_ARROW: 'fire-arrow', FIRE_BOLT: 'fire-bolt', POISON_GLOB: 'poison-glob', HEALING_MOTE: 'healing-mote',
  THORN_SEED: 'thorn-seed', THROWN: 'thrown', SPLASH: 'splash', LIGHTNING: 'lightning', FROST_RAY: 'frost-ray', WIND_GUST: 'wind-gust',
  FROST_NOVA: 'frost-nova', WIND_RING: 'wind-ring', EARTH_BURST: 'earth-burst', LIFE_RING: 'life-ring', RAIN: 'rain', QUAKE: 'quake',
});

// ---- what is on a map
export const KIND = Object.freeze({ OBJECT: 'object', FIXTURE: 'fixture', NPC: 'npc', PLAYER: 'player', ENEMY: 'enemy' });
/** What something is to whoever points at it. TARGETS in targets.js has the colours, and `target` in a row of objects.js says it of an object. */
export const TARGET = Object.freeze({
  ENEMY: 'enemy', ALLY: 'ally', NPC: 'npc', LOOT: 'loot', GATHER: 'gather', USE: 'use', BREAK: 'break', HAZARD: 'hazard',
});
/** The time of day. It belongs to a location, see lighting.js. */
export const PHASE = Object.freeze({ DAWN: 'dawn', DAY: 'day', DUSK: 'dusk', NIGHT: 'night' });
/** The keys of WX in gameplay/weather.js. @satisfies {{ readonly [K in WeatherId as Uppercase<K>]: K }} */
export const WEATHER = Object.freeze({
  CLEAR: 'clear', RAIN: 'rain', STORM: 'storm', SNOW: 'snow', FOG: 'fog', HEAT: 'heat', ASH: 'ash', DUST: 'dust',
});
/** What the ground is made into where a fight takes place. */
export const CLEARING = Object.freeze({
  GRASS: 'grass', BOG: 'bog', CAMP: 'camp', MARSH: 'marsh', RUIN: 'ruin', ICEPOOL: 'icepool', CRYPT: 'crypt', ASH: 'ash', DUNE: 'dune',
  OASIS: 'oasis',
});
/** What is put there for the fight. */
export const PROP = Object.freeze({
  BARREL: 'barrel', CHEST: 'chest', CRATE: 'crate', GAS: 'gas', OIL: 'oil', HIVE: 'hive', LOOSE: 'loose', SLUICE: 'sluice', FALLS: 'falls',
  SEEP: 'seep', GEYSER: 'geyser', LANTERN: 'lantern', FISSURE: 'fissure', WELL: 'well', ROD: 'rod',
});

// ---- the look of the land
/** A biome is how a land is dressed, see render/vfx/biome-profiles.js. */
export const BIOME = Object.freeze({
  EMPTY: 'empty', GREENWOOD: 'greenwood', MARSH: 'marsh', BARROW: 'barrow', ASHLANDS: 'ashlands', DUNES: 'dunes', VOID: 'void',
  CAVERNS: 'caverns', CITY: 'city',
});

// ---- trees and houses
/** The ground that trees are scattered over: the keys of `woods` in levels.js. */
export const WOOD = Object.freeze({ FOREST: 'forest', MEADOW: 'meadow', ASH: 'ash', OTHER: 'other' });
export const SPECIES = Object.freeze({ ALDER: 'alder', BIRCH: 'birch', ELM: 'elm', PINE: 'pine' });
export const SHAPE = Object.freeze({ TALL: 'tall', BROAD: 'broad', OPEN: 'open', YOUNG: 'young', LEANING: 'leaning', MULTI: 'multi', AGED: 'aged' });
/** The places of a level that trees and houses are measured from, besides its fights. */
export const NEAR = Object.freeze({ START: 'start', EXIT: 'exit' });
export const FACING = Object.freeze({ NORTH: 'north', EAST: 'east', SOUTH: 'south', WEST: 'west' });
export const SKIN = Object.freeze({ STONE: 'stone', TIMBER: 'timber', PLASTER: 'plaster', BOARDS: 'boards' });
export const ROOF = Object.freeze({ SHINGLE: 'shingle', THATCH: 'thatch' });
export const WING = Object.freeze({ NONE: 'none', LOW: 'low', TALL: 'tall' });
export const LEAN_TO = Object.freeze({ NONE: 'none', YES: 'yes' });

// ---- the plans of houses, see blueprints/house.js
export const GABLES = Object.freeze({ PLAIN: 'plain', BOARDS: 'boards' });
export const CANOPY = Object.freeze({ NONE: 'none', YES: 'yes' });
export const CHIMNEY = Object.freeze({ OUTSIDE: 'outside', INSIDE: 'inside' });
/** The walls of a house by name. With a wing, the front has one more on each side of it. */
export const HOUSE_SIDE = Object.freeze({
  FRONT: 'front', BACK: 'back', LEFT: 'left', RIGHT: 'right', WING: 'wing', WING_LEFT: 'wing-left', WING_RIGHT: 'wing-right',
});
/** What is in a wall. `upper` is a window of the framed storey. */
export const OPENING = Object.freeze({ DOOR: 'door', WINDOW: 'window', UPPER: 'upper', ATTIC: 'attic' });
/** What stands in a house and round it, see render/buildings/props.js. */
export const FURNISHING = Object.freeze({
  HEARTH: 'hearth', BED: 'bed', TABLE: 'table', STOOL: 'stool', SHELF: 'shelf', CHEST: 'chest', RUG: 'rug', MAT: 'mat', BENCH: 'bench',
  CLOAKS: 'cloaks', BARREL: 'barrel', CRATE: 'crate', SACK: 'sack', BOULDER: 'boulder', WOODPILE: 'woodpile', SHRUB: 'shrub', LANTERN: 'lantern',
});
// ---- walls of cathedrals and castles, see blueprints/masonry.js
/** What is built: a wall of bays between buttresses, arches on a row of columns, a tower, or a gatehouse between two towers. */
export const MASONRY = Object.freeze({ WALL: 'wall', ARCADE: 'arcade', TOWER: 'tower', GATE: 'gate' });
/** The plan of a tower: four faces, eight, or round. */
export const TOWER_SHAPE = Object.freeze({ SQUARE: 'square', OCTAGON: 'octagon', ROUND: 'round' });
/** What a tower ends in: a stone spire, battlements on corbels, or a dome of copper. */
export const CROWN = Object.freeze({ SPIRE: 'spire', BATTLEMENT: 'battlement', DOME: 'dome' });
/** The outline of a copper dome: a round one on a flared skirt, or a bell that swells and narrows again under its lantern. */
export const DOME_FORM = Object.freeze({ ROUND: 'round', BELL: 'bell' });
/** What a bay of a wall has: nothing, a tall pointed window, or an arch that one can walk through. */
export const BAY = Object.freeze({ BLANK: 'blank', WINDOW: 'window', ARCH: 'arch' });
export const COLUMN = Object.freeze({ ROUND: 'round', OCTAGON: 'octagon', CLUSTER: 'cluster' });
export const GLAZING = Object.freeze({ STAINED: 'stained', EMPTY: 'empty' });
/** How the hood moulding over an arch ends at its springing: turned out level, on a carved stop, or running on along the wall as a band. */
export const HOOD_END = Object.freeze({ RETURN: 'return', STOP: 'stop', BAND: 'band' });
/** The season of the leaves of a tree, see blueprints/tree-species.js. */
export const SEASON = Object.freeze({ SPRING: 'spring', SUMMER: 'summer', AUTUMN: 'autumn', LATE: 'late' });
/** A choice that is left to the seed. */
export const AUTO = 'auto';

// ---- quests
/** How a quest stands. A stage of a quest names only the last two. */
export const QUEST_STATUS = Object.freeze({ AVAILABLE: 'available', ACTIVE: 'active', FAILED: 'failed', COMPLETED: 'completed' });
export const NPC = Object.freeze({ MERCHANT: 'merchant', QUEST_CONTACT: 'quest_contact', QUEST_CAPTIVE: 'quest_captive' });
/** What the game tells the quests, see signalQuestEvent() in gameplay/quests.js. */
export const EVENT = Object.freeze({
  ENTER: 'enter', LEAVE_LEVEL: 'leave_level', REGION_ENTERED: 'region_entered', TERRAIN_CLIMBED: 'terrain_climbed',
  ENCOUNTER_ALERTED: 'encounter_alerted', ENCOUNTER_CLEARED: 'encounter_cleared', ENEMY_DEFEATED: 'enemy_defeated', PARTY_WIPED: 'party_wiped',
  SITE_DIED: 'site_died', ALLY_REVIVED: 'ally_revived', PLAYER_LEVEL_UP: 'player_level_up', SKILL_CAST: 'skill_cast',
  SURFACE_REACTED: 'surface_reacted', OBJECT_DESTROYED: 'object_destroyed', CONTAINER_OPENED: 'container_opened', LOCK_UNLOCKED: 'lock_unlocked',
  ITEM_COLLECTED: 'item_collected', ITEM_CRAFTED: 'item_crafted', ITEM_EQUIPPED: 'item_equipped', ITEM_PURCHASED: 'item_purchased',
  ITEM_TRANSFERRED: 'item_transferred', CONSUMABLE_USED: 'consumable_used', RESTED: 'rested',
});

// ---- stained glass
/** How a square of glass is cut into panes, see planTile() in ui/glass/tile.js. */
export const CUT = Object.freeze({ CELLS: 'cells', TRIANGLES: 'triangles' });
