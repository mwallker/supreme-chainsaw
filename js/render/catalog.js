// The single list of everything the game can draw. Built from the game data and from the handler tables the
// renderer itself dispatches through, so it cannot claim a handler that does not exist.
//
//   how: own     a dedicated shared renderer
//        basic   drawn, but only as a flat colour, simple primitive or generic effect
//        split   campaign and playground draw it differently: still to be unified
//        hidden  deliberately not drawn
//        ui      screen overlay, not a 3D renderer
//        missing no handler: drawn pink
import { BIOME, GROUP, HOW } from './enums.js';
import { FX } from '../gameplay/enums.js';
import { TILES } from '../data/tiles.js';
import { LEVELS } from '../data/levels.js';
import { STATUS } from '../data/statuses.js';
import { GROUND } from '../gameplay/rules.js';
import { MODELS } from './models/world-models.js';
import { TERRAIN, SURFACES, GROUND_LOOKS } from './surfaces.js';
import { FX_HANDLERS, ELEMENT_FX } from './fx.js';
import { STATUS_HANDLED } from './vfx/statuses.js';
import { biomes } from './vfx/biome-profiles.js';
import { grassesOf } from './vfx/grasses.js';

/** Element reactions the rules layer raises (see react() in gameplay/rules.js) and the generic effect each falls back to. */
export const REACTIONS = {
  'fire.steam': FX.PUFF, 'fire.melt': FX.PUFF, 'fire.ignite': FX.FLARE, 'frost.freeze': FX.PUFF, 'frost.melt': FX.BOOM,
  'water.steam': FX.PUFF, 'water.wash': FX.PUFF, 'wind.blow': FX.PUFF, 'earth.smother': FX.PUFF, 'earth.shatter': FX.PUFF,
  'nature.grow': FX.PUFF, 'salt.melt': FX.PUFF, 'shock.shock': FX.BOOM,
};

const words = (id) => id.replace(/[_.]/g, ' ').replace(/^./, (c) => c.toUpperCase());
const entries = [];
function add(group, key, name, handled, how = HOW.OWN, note = '') {
  entries.push({ group, key, name, how: handled ? how : HOW.MISSING, note: handled ? note : 'No render handler.' });
}

// ---- biomes: one painter (vfx/land.js) for the campaign and the playground
for (const b of biomes) if (b.id !== BIOME.EMPTY) add(GROUP.BIOMES, `biome:${b.id}`, b.name, true, HOW.OWN,
  LEVELS.some((l) => l.biome === b.id) ? '' : 'Playground only, no campaign level.');

// ---- terrain tiles
const PAINTED_TILES = {
  DEEP: 'Painted water, darker where it cannot be waded.', SHALLOW: 'Painted water with banks and foam.',
  SAND: 'Painted sand.', GRASS: 'Painted turf and blades.', FOREST: 'Painted turf and blades.', DIRT: 'Painted soil and worn paths.',
  ASH: 'Cracked crust with embers.', LAVA: 'Molten lava.',
};
for (const [t, tile] of TILES.entries()) {
  const look = TERRAIN[t], name = look?.name || t;
  add(GROUP.TERRAIN_TILES, `tile:${name}`, tile.n, !!look, PAINTED_TILES[name] ? HOW.OWN : HOW.BASIC,
    PAINTED_TILES[name] || 'Its own colour under the painted brush strokes.');
}

// ---- surfaces and ground states
const SURFACE_NOTES = {
  water: [HOW.OWN, 'The playground rain preview lays its own puddle material.'],
  blood: [HOW.BASIC, 'Plain glossy decal.'], crust: [HOW.BASIC, 'Plain dark decal.'], steam: [HOW.BASIC, 'White spheres.'],
  smoke: [HOW.SPLIT, 'Campaign: grey spheres. Playground "Smoke" preview: volumetric plume.'],
};
for (const id of Object.keys(SURFACES)) add(GROUP.SURFACES, `surface:${id}`, words(id), true, ...(SURFACE_NOTES[id] || [HOW.OWN]));
for (const id of Object.keys(GROUND)) add(GROUP.GROUND_STATES, `ground:${id}`, GROUND[id].n, !!GROUND_LOOKS[id],
  GROUND_LOOKS[id]?.hidden ? HOW.HIDDEN : HOW.BASIC, GROUND_LOOKS[id]?.hidden ? 'Not drawn by design.' : 'Flat coloured patch.');

// ---- scenery
add(GROUP.SCENERY, 'scenery:tufts', 'Grass tufts and reeds', true, HOW.OWN);
add(GROUP.SCENERY, 'scenery:flowers', 'Flowers and lupines', true, HOW.OWN);
add(GROUP.SCENERY, 'scenery:water', 'Open water', true, HOW.OWN);
add(GROUP.SCENERY, 'scenery:boulders', 'Boulders and pebbles', true, HOW.OWN);
add(GROUP.SCENERY, 'scenery:lilypads', 'Lily pads', true, HOW.OWN);
add(GROUP.SCENERY, 'scenery:crystals', 'Void crystals', true, HOW.OWN, 'The Voidscar only.');
add(GROUP.SCENERY, 'scenery:thorns', 'Void thorns', true, HOW.OWN, 'The Voidscar only.');
add(GROUP.SCENERY, 'scenery:motes', 'Void motes', true, HOW.OWN, 'The Voidscar only.');
for (const [key, name] of [['spars', 'Cave crystals'], ['stalagmites', 'Stalagmites'], ['stalactites', 'Stalactites'], ['vault', 'Ceiling of a cave'], ['mine', 'Mine: timber, rails, cart and lanterns'], ['daylight', 'Shaft of daylight']])
  add(GROUP.SCENERY, `scenery:${key}`, name, true, HOW.OWN, 'The Crystal Caverns only.');
const NO_LEVEL = 'Playground only: no level has a fall yet.';
add(GROUP.SCENERY, 'scenery:bridge-neck', 'Neck of land', true, HOW.OWN, 'A broad back of land over lava and void, which flow on below it. Playground only.');
add(GROUP.SCENERY, 'scenery:bridge-arch', 'Land arch', true, HOW.OWN, 'Over lava and void, in the rock and the ground of its biome. Playground only.');
add(GROUP.SCENERY, 'scenery:bridge-stone', 'Bridge of blocks', true, HOW.OWN, 'Over lava and void. Playground only.');
add(GROUP.SCENERY, 'scenery:bridge-wood', 'Burnt trunks', true, HOW.OWN, 'Over the lava of the Ashlands. Playground only.');
add(GROUP.SCENERY, 'scenery:bridge-crystal', 'Crystal bridge', true, HOW.OWN, 'Over the rift of the Voidscar. Playground only.');
add(GROUP.SCENERY, 'scenery:waterfall', 'Waterfall', true, HOW.OWN, NO_LEVEL);
add(GROUP.SCENERY, 'scenery:icefall', 'Icefall', true, HOW.OWN, `Any waterfall whose river is frozen. ${NO_LEVEL}`);
add(GROUP.SCENERY, 'scenery:lavafall', 'Lavafall', true, HOW.OWN, NO_LEVEL);
add(GROUP.SCENERY, 'scenery:sandfall', 'Sandfall', true, HOW.OWN, NO_LEVEL);
add(GROUP.SCENERY, 'scenery:voidfall', 'Voidfall', true, HOW.OWN, NO_LEVEL);
add(GROUP.SCENERY, 'scenery:walls', 'Walls', true, HOW.BASIC, 'Plain stone blocks. Campaign only.');
add(GROUP.SCENERY, 'scenery:buildings', 'Buildings and roofs', true, HOW.BASIC, 'Plain boxes: the hall of the village, and the houses of old saves.');
add(GROUP.SCENERY, 'scenery:foundation', 'Stone wall foundations', true, HOW.OWN, 'Old Town study only.');

// ---- grasses that belong to one biome each
for (const b of biomes) for (const { id, name } of grassesOf(b.id)) add(GROUP.GRASSES, `grass:${id}`, name, true, HOW.OWN, `${b.name}.`);

// ---- roads: the campaign's road is the Dirt Road tile, painted with its biome
add(GROUP.ROADS, 'road:stone', 'Stone paving', true, HOW.OWN, 'Old Town study only.');
add(GROUP.ROADS, 'road:dirt', 'Dirt street', true, HOW.OWN, 'Old Town study only.');

// ---- houses, trees, objects, creatures and players: whatever models/world-models.js can make
for (const [key, m] of MODELS) add(m.group, key, m.name, m.handled, HOW.OWN, m.note);

// ---- statuses
for (const id of Object.keys(STATUS)) add(GROUP.STATUSES, `status:${id}`, STATUS[id].n, STATUS_HANDLED.includes(id));

// ---- one-shot effects
const UI_FX = [FX.FLOAT, FX.BANNER, FX.SHAKE], OWN_FX = [FX.BOLT, FX.ZAP, 'explosion.boom', 'frost.beam', 'frost.boom'];
for (const id of Object.keys(FX_HANDLERS)) add(GROUP.EFFECTS, `fx:${id}`, words(id), true,
  UI_FX.includes(id) ? HOW.UI : OWN_FX.includes(id) ? HOW.OWN : HOW.BASIC,
  UI_FX.includes(id) ? 'Text or camera, nothing to draw.' : OWN_FX.includes(id) ? '' : 'Simple shapes and particles.');
const elementFx = Object.entries(ELEMENT_FX).flatMap(([el, list]) => Object.keys(list).map((kind) => `${el}.${kind}`));
for (const id of new Set([...elementFx, ...Object.keys(REACTIONS)])) {
  const [el, kind] = id.split('.'), dedicated = !!ELEMENT_FX[el]?.[kind];
  add(GROUP.EFFECTS, `fx:${id}`, words(id), dedicated || !!FX_HANDLERS[REACTIONS[id]], OWN_FX.includes(id) ? HOW.OWN : HOW.BASIC,
    OWN_FX.includes(id) ? '' : dedicated ? 'Simple shapes and particles.' : `Falls back to the generic "${REACTIONS[id]}".`);
}

export const CATALOG = entries;
