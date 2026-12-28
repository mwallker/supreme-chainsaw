// The names that the modules of js/render have in common. A member is called like its value, in upper case, so REGION.CLOTH is 'cloth'.
// Names that js/data uses too are in data/enums.js, and those of the rules in sim/enums.js. This file imports nothing, so that every
// module can use it, in the worker threads as well. The ids of a table are the keys of that table and stay there, as in EFFECTS or MOTIONS.

/** A choice that is left to the seed. */
export const AUTO = 'auto';

// ---- the threads that paint and build
/** What a worker thread is asked for: the shade of a house, a piece of a sheet, a tree, and to keep a painted sheet or find it again. */
export const TASK = Object.freeze({ BAKE: 'bake', PAINT: 'paint', GROW: 'grow', KEEP: 'keep', RECALL: 'recall' });

// ---- houses
export const GABLES = Object.freeze({ PLAIN: 'plain', BOARDS: 'boards' });
export const CANOPY = Object.freeze({ NONE: 'none', YES: 'yes' });
export const CHIMNEY = Object.freeze({ OUTSIDE: 'outside', INSIDE: 'inside' });
/** The walls of a house by name. With a wing, the front has one more on each side of it. */
export const HOUSE_SIDE = Object.freeze({
  FRONT: 'front', BACK: 'back', LEFT: 'left', RIGHT: 'right', WING: 'wing', WING_LEFT: 'wing-left', WING_RIGHT: 'wing-right',
});
/** The parts that are hidden to look inside. Each wall and each corner has a number behind: HOUSE_PART.SIDE+2. */
export const HOUSE_PART = Object.freeze({ BASE: 'base', UPPER: 'upper', ROOF: 'roof', CEILING: 'ceiling', SIDE: 'side', CORNER: 'corner', DOOR: 'door' });
/** What is in a wall. `upper` is a window of the framed storey. */
export const OPENING = Object.freeze({ DOOR: 'door', WINDOW: 'window', UPPER: 'upper', ATTIC: 'attic' });
/** The elements that houses are put together from, see buildings/elements.js. Those that come in several kinds have a number behind. */
export const PIECE = Object.freeze({
  WALL: 'wall', DAUB_WALL: 'daubWall', PLANK_WALL: 'plankWall', FOOTING: 'footing', FOOTING_DOOR: 'footingDoor', GABLE: 'gable',
  GABLE_BOARDS: 'gableBoards', GABLE_DAUB: 'gableDaub', STUD: 'stud', STUD_RAIL: 'studRail', STUD_BRACE: 'studBrace', STUD_SILL: 'studSill',
  STUD_HEAD: 'studHead', SOLE: 'sole', FRAME: 'frame', FRAME_BOARDS: 'frameBoards', FRAME_POST: 'framePost', JOIST: 'joist', WINDOW: 'window',
  WINDOW_UPPER: 'windowUpper', SHUTTER: 'shutter', ATTIC: 'attic', DOORFRAME: 'doorframe', DOOR: 'door', POST: 'post', STEM: 'stem',
  BEAM: 'beam', JETTY: 'jetty', VERGE: 'verge', VERGE_IN: 'vergeIn', LATH: 'lath', SHINGLES: 'shingles', SHINGLE_SIDE: 'shingleSide',
  SHINGLE_EAVES: 'shingleEaves', STRAW: 'straw', STRAW_EAVES: 'strawEaves', STRAW_VERGE: 'strawVerge', STRAW_VERGE_EAVES: 'strawVergeEaves',
  DECK: 'deck', DECK_EDGE: 'deckEdge', STRAW_DECK: 'strawDeck', RIDGE_CAP: 'ridgeCap', LOG: 'log', LOG_END: 'logEnd', LASHING: 'lashing',
  STACK: 'stack', STACK_WALL: 'stackWall', STACK_CAP: 'stackCap', FLAG: 'flag', FLOOR: 'floor', SKIRTING: 'skirting', PLATE: 'plate',
  NOOK: 'nook', NEWEL: 'newel', STUB: 'stub', SPRAY: 'spray',
});
/** What stands in a house and round it, see buildings/props.js. */
export const FURNISHING = Object.freeze({
  HEARTH: 'hearth', BED: 'bed', TABLE: 'table', STOOL: 'stool', SHELF: 'shelf', CHEST: 'chest', RUG: 'rug', MAT: 'mat', BENCH: 'bench',
  CLOAKS: 'cloaks', BARREL: 'barrel', CRATE: 'crate', SACK: 'sack', BOULDER: 'boulder', WOODPILE: 'woodpile', SHRUB: 'shrub', LANTERN: 'lantern',
});
/** The painted pieces on the sheet of buildings/atlas.js. Those that are there several times have a number behind: REGION.TIMBER+2. */
export const REGION = Object.freeze({
  WALL: 'wall', STACK: 'stack', FOOT: 'foot', PLASTER: 'plaster', DAUB: 'daub', PLANKS: 'planks', FLOOR: 'floor', DOOR: 'door', ROCK: 'rock',
  ROPE: 'rope', BARREL: 'barrel', LID: 'lid', CRATE: 'crate', CLOTH: 'cloth', PANE: 'pane', RUG: 'rug', LOGEND: 'logend', EDGE: 'edge',
  WHITE: 'white', BLOCKS: 'blocks', STONE: 'stone', GLASS: 'glass', SHINGLE: 'shingle', COURSE: 'course', EAVE: 'eave', TIMBER: 'timber',
  BALK: 'balk', LOG: 'log',
});
/** The pictures that are not on that sheet, and the shingles, which are painted before the strips made of them. */
export const TEXTURE = Object.freeze({ IVY: 'ivy', STRAW: 'straw', IRON: 'iron', ROUNDING: 'rounding' });
/** The meshes of a model, one for each material. The last two shine by themselves. */
export const LAYER = Object.freeze({ SOLID: 'solid', LEAF: 'leaf', STRAW: 'straw', IRON: 'iron', GLOW: 'glow', DAY: 'day' });

// ---- barrels, crates, chests and strongboxes
export const GOODS_KIND = Object.freeze({ BARREL: 'barrel', CRATE: 'crate', CHEST: 'chest', STRONGBOX: 'strongbox' });
export const BARREL_SHAPE = Object.freeze({ STOUT: 'stout', TALL: 'tall', KEG: 'keg', TUB: 'tub' });
export const CRATE_SHAPE = Object.freeze({ FRAMED: 'framed', SLATTED: 'slatted', STRAPPED: 'strapped' });
export const TOP = Object.freeze({ LID: 'lid', OPEN: 'open' });
export const HOOPS = Object.freeze({ IRON: 'iron', ROPE: 'rope', WITHY: 'withy' });
export const BRACE = Object.freeze({ NONE: 'none', SLANT: 'slant', CROSS: 'cross' });
/** Which way the boards of a crate run. */
export const BOARDING = Object.freeze({ LEVEL: 'level', UPRIGHT: 'upright' });
export const TRIM = Object.freeze({ IRON: 'iron', TIMBER: 'timber' });
export const CHEST_SIZE = Object.freeze({ SMALL: 'small', LONG: 'long' });
export const HANDLES = Object.freeze({ IRON: 'iron', ROPE: 'rope' });
/** The two halves of a thing that opens. */
export const GOODS_PART = Object.freeze({ BODY: 'body', LID: 'lid' });
/** What a bar or a strap is there for. */
export const ROLE = Object.freeze({ BOARD: 'board', FRAME: 'frame', BRACE: 'brace', FOOT: 'foot', FLOOR: 'floor', CORNER: 'corner', BAND: 'band' });

// ---- trees and plants
export const SEASON = Object.freeze({ SPRING: 'spring', SUMMER: 'summer', AUTUMN: 'autumn', LATE: 'late' });
/** The painted pieces on the sheet of trees/atlas.js. Most of them have a number behind. */
export const TREE_REGION = Object.freeze({
  BARK: 'bark', MASS: 'mass', STONE: 'stone', SPRAY: 'spray', LEAF: 'leaf', BOUGH: 'bough', NEEDLES: 'needles', HERB: 'herb', TUFT: 'tuft',
  FRUIT: 'fruit',
});
/** The level of detail of a tree that only casts its shadow; the others are numbers. */
export const SHADOW_LEVEL = 'shadow';
/** What grows or lies on the land in great numbers, see vfx/meadow.js. */
export const PLANT = Object.freeze({
  GRASS: 'grass', HERB: 'herb', FLOWER: 'flower', LUPINE: 'lupine', PAD: 'pad', STONE: 'stone', BOULDER: 'boulder', CRYSTAL: 'crystal',
  THORN: 'thorn', SPAR: 'spar', STALAGMITE: 'stalagmite',
});
/** The sides of a stem that its ear grows on. */
export const EAR_SIDES = Object.freeze({ ONE: 'one', TWO: 'two', AROUND: 'around' });

// ---- the land
/** The lands of vfx/biome-profiles.js. */
export const BIOME = Object.freeze({
  EMPTY: 'empty', GREENWOOD: 'greenwood', MARSH: 'marsh', BARROW: 'barrow', ASHLANDS: 'ashlands', DUNES: 'dunes', VOID: 'void',
  CAVERNS: 'caverns', CITY: 'city',
});
/** How the ground of the playground rises, see layoutBiome(). */
export const RELIEF = Object.freeze({ FLAT: 'flat', SLOPE: 'slope', HILL: 'hill' });
/** How a kind of material looks into the baked shade of the sky, see vfx/sky-shade.js. */
export const SKY_WAY = Object.freeze({ SOLID: 'solid', HOUSE: 'house', GROUND: 'ground', PLANT: 'plant', TREE: 'tree' });
export const RIVER = Object.freeze({ FLOWING: 'flowing', STILL: 'still', FROZEN: 'frozen' });
/** What leads over lava and void, see vfx/crossings.js. */
export const CROSSING = Object.freeze({ NECK: 'neck', ARCH: 'arch', STONE: 'stone', WOOD: 'wood', CRYSTAL: 'crystal' });
/** What pours over a cliff. */
export const FALL = Object.freeze({ WATER: 'water', LAVA: 'lava', SAND: 'sand', VOID: 'void' });
export const ROAD_SHAPE = Object.freeze({ STRAIGHT: 'straight', CROSS: 'cross', RING: 'ring', PATH: 'path' });
export const ROAD_MATERIAL = Object.freeze({ STONE: 'stone', DIRT: 'dirt' });
/** How one surface turns into another in the game, see vfx/surface-transitions.js. */
export const CHANGE = Object.freeze({ FREEZE: 'freeze', IGNITE: 'ignite', RAIN: 'rain' });
/** Where such a change begins: at one point or at many. */
export const SPREAD = Object.freeze({ POINT: 'point', SPOTS: 'spots' });

// ---- creatures
/** What a person can do: the `actions` and the `skills` of vfx/dummy-motion.js. */
export const CLIP = Object.freeze({
  IDLE: 'idle', WALK: 'walk', RUN: 'run', JUMP: 'jump', ATTACK: 'attack', HEAVY: 'heavy', SHOOT: 'shoot', THROW: 'throw', DRINK: 'drink',
  PUSH: 'push', DRAG: 'drag', CRAFT: 'craft', HIT: 'hit', KNOCKBACK: 'knockback', DOWNED: 'downed', REVIVE: 'revive', CLEAVE: 'cleave',
  SLAM: 'slam', SHIELD_BASH: 'shield_bash', FIREBOLT: 'firebolt', LIGHTNING: 'lightning', FROST_NOVA: 'frost_nova', MEND: 'mend', RAIN: 'rain',
  WHIRLWIND: 'whirlwind',
});
/** How the body moves in a skill, which several clips can share. The other clips have a movement of their own, by their own name. */
export const POSE = Object.freeze({
  CLEAVE: 'cleave', SLAM: 'slam', BASH: 'bash', CAST: 'cast', BURST: 'burst', HEAL: 'heal', RAISE: 'raise', SPIN: 'spin',
});
/** What a person holds: the names of the props in vfx/dummy-model.js. */
export const GEAR = Object.freeze({
  SWORD: 'sword', FLASK: 'flask', BOW: 'bow', SHIELD: 'shield', TRAIL: 'trail', ARROW: 'arrow', DAGGER: 'dagger', CLUB: 'club', AXE: 'axe',
  GREATAXE: 'greataxe', PICKAXE: 'pickaxe', HAMMER: 'hammer', MAUL: 'maul', SPEAR: 'spear', STAFF: 'staff', STORM_STAFF: 'stormStaff',
  TORCH: 'torch', LIT_TORCH: 'litTorch', MISSING: 'missing',
});

// ---- the list of everything that is drawn
/** How a thing is drawn, see catalog.js. */
export const HOW = Object.freeze({ OWN: 'own', BASIC: 'basic', SPLIT: 'split', HIDDEN: 'hidden', UI: 'ui', MISSING: 'missing' });
/** The groups of the catalog and of the meshes in the performance panel, which has the last two for itself. */
export const GROUP = Object.freeze({
  BIOMES: 'Biomes', TERRAIN_TILES: 'Terrain tiles', SURFACES: 'Surfaces', GROUND_STATES: 'Ground states', SCENERY: 'Scenery', GRASSES: 'Grasses',
  ROADS: 'Roads', HOUSES: 'Houses', TREES: 'Trees', OBJECTS: 'Objects', CREATURES: 'Creatures', PLAYERS: 'Players', STATUSES: 'Statuses', EFFECTS: 'Effects',
  WATER: 'Water', CAVE: 'Cave',
});
