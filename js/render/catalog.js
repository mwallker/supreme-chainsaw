// The single list of everything the game can draw. Built from the game data and from the handler tables the
// renderer itself dispatches through, so it cannot claim a handler that does not exist.
//
//   how: own     a dedicated shared renderer
//        basic   drawn, but only as a flat colour, simple primitive or generic effect
//        split   campaign and playground draw it differently: still to be unified
//        hidden  deliberately not drawn
//        ui      screen overlay, not a 3D renderer
//        missing no handler: drawn pink
import { TILES } from '../data/tiles.js';
import { LEVELS } from '../data/levels.js';
import { STATUS, GROUND } from '../sim/rules.js';
import { MODELS } from './models/world-models.js';
import { TERRAIN, SURFACES, GROUND_LOOKS } from './surfaces.js';
import { FX, ELEMENT_FX } from './fx.js';
import { STATUS_HANDLED } from './vfx/statuses.js';
import { biomes } from './vfx/biome-profiles.js';
import { grassesOf } from './vfx/grasses.js';

/** Element reactions the rules layer raises (see react() in sim/rules.js) and the generic effect each falls back to. */
export const REACTIONS = {
  'fire.steam': 'puff', 'fire.melt': 'puff', 'fire.ignite': 'flare', 'frost.freeze': 'puff', 'frost.melt': 'boom',
  'water.steam': 'puff', 'water.wash': 'puff', 'wind.blow': 'puff', 'earth.smother': 'puff', 'earth.shatter': 'puff',
  'nature.grow': 'puff', 'salt.melt': 'puff', 'shock.shock': 'boom',
};

const words = (id) => id.replace(/[_.]/g, ' ').replace(/^./, (c) => c.toUpperCase());
const entries = [];
function add(group, key, name, handled, how = 'own', note = '') {
  entries.push({ group, key, name, how: handled ? how : 'missing', note: handled ? note : 'No render handler.' });
}

// ---- biomes: one painter (vfx/land.js) for the campaign and the playground
for (const b of biomes) if (b.id !== 'empty') add('Biomes', `biome:${b.id}`, b.name, true, 'own',
  LEVELS.some((l) => l.id === b.id) ? '' : 'Playground only, no campaign level.');

// ---- terrain tiles
const PAINTED_TILES = {
  DEEP: 'Painted water, darker where it cannot be waded.', SHALLOW: 'Painted water with banks and foam.',
  SAND: 'Painted sand.', GRASS: 'Painted turf and blades.', FOREST: 'Painted turf and blades.', DIRT: 'Painted soil and worn paths.',
  ASH: 'Cracked crust with embers.', LAVA: 'Molten lava.',
};
for (const [t, tile] of TILES.entries()) {
  const look = TERRAIN[t], name = look?.name || t;
  add('Terrain tiles', `tile:${name}`, tile.n, !!look, PAINTED_TILES[name] ? 'own' : 'basic',
    PAINTED_TILES[name] || 'Its own colour under the painted brush strokes.');
}

// ---- surfaces and ground states
const SURFACE_NOTES = {
  water: ['own', 'The playground rain preview lays its own puddle material.'],
  blood: ['basic', 'Plain glossy decal.'], crust: ['basic', 'Plain dark decal.'], steam: ['basic', 'White spheres.'],
  smoke: ['split', 'Campaign: grey spheres. Playground "Smoke" preview: volumetric plume.'],
};
for (const id of Object.keys(SURFACES)) add('Surfaces', `surface:${id}`, words(id), true, ...(SURFACE_NOTES[id] || ['own']));
for (const id of Object.keys(GROUND)) add('Ground states', `ground:${id}`, GROUND[id].n, !!GROUND_LOOKS[id],
  GROUND_LOOKS[id]?.hidden ? 'hidden' : 'basic', GROUND_LOOKS[id]?.hidden ? 'Not drawn by design.' : 'Flat coloured patch.');

// ---- scenery
add('Scenery', 'scenery:tufts', 'Grass tufts and reeds', true, 'own');
add('Scenery', 'scenery:flowers', 'Flowers and lupines', true, 'own');
add('Scenery', 'scenery:water', 'Open water', true, 'own');
add('Scenery', 'scenery:boulders', 'Boulders and pebbles', true, 'own');
add('Scenery', 'scenery:lilypads', 'Lily pads', true, 'own');
add('Scenery', 'scenery:crystals', 'Void crystals', true, 'own', 'The Voidscar only.');
add('Scenery', 'scenery:thorns', 'Void thorns', true, 'own', 'The Voidscar only.');
add('Scenery', 'scenery:motes', 'Void motes', true, 'own', 'The Voidscar only.');
for (const [key, name] of [['spars', 'Cave crystals'], ['stalagmites', 'Stalagmites'], ['stalactites', 'Stalactites'], ['vault', 'Ceiling of a cave'], ['mine', 'Mine: timber, rails, cart and lanterns'], ['daylight', 'Shaft of daylight']])
  add('Scenery', `scenery:${key}`, name, true, 'own', 'The Crystal Caverns only.');
const NO_LEVEL = 'Playground only: no level has a fall yet.';
add('Scenery', 'scenery:bridge-neck', 'Neck of land', true, 'own', 'A part of the ground that leads over lava and void. Playground only.');
add('Scenery', 'scenery:bridge-arch', 'Land arch', true, 'own', 'Over lava and void, in the rock and the ground of its biome. Playground only.');
add('Scenery', 'scenery:bridge-stone', 'Bridge of blocks', true, 'own', 'Over lava and void. Playground only.');
add('Scenery', 'scenery:bridge-wood', 'Burnt trunks', true, 'own', 'Over the lava of the Ashlands. Playground only.');
add('Scenery', 'scenery:bridge-crystal', 'Crystal bridge', true, 'own', 'Over the rift of the Voidscar. Playground only.');
add('Scenery', 'scenery:waterfall', 'Waterfall', true, 'own', NO_LEVEL);
add('Scenery', 'scenery:icefall', 'Icefall', true, 'own', `Any waterfall whose river is frozen. ${NO_LEVEL}`);
add('Scenery', 'scenery:lavafall', 'Lavafall', true, 'own', NO_LEVEL);
add('Scenery', 'scenery:sandfall', 'Sandfall', true, 'own', NO_LEVEL);
add('Scenery', 'scenery:voidfall', 'Voidfall', true, 'own', NO_LEVEL);
add('Scenery', 'scenery:walls', 'Walls', true, 'basic', 'Plain stone blocks. Campaign only.');
add('Scenery', 'scenery:buildings', 'Buildings and roofs', true, 'basic', 'Plain boxes: the hall of the village, and the houses of old saves.');
add('Scenery', 'scenery:foundation', 'Stone wall foundations', true, 'own', 'Old Town study only.');

// ---- grasses that belong to one biome each
for (const b of biomes) for (const { id, name } of grassesOf(b.id)) add('Grasses', `grass:${id}`, name, true, 'own', `${b.name}.`);

// ---- roads: the campaign's road is the Dirt Road tile, painted with its biome
add('Roads', 'road:stone', 'Stone paving', true, 'own', 'Old Town study only.');
add('Roads', 'road:dirt', 'Dirt street', true, 'own', 'Old Town study only.');

// ---- houses, trees, objects, creatures and players: whatever models/world-models.js can make
for (const [key, m] of MODELS) add(m.group, key, m.name, m.handled, 'own', m.note);

// ---- statuses
for (const id of Object.keys(STATUS)) add('Statuses', `status:${id}`, STATUS[id].n, STATUS_HANDLED.includes(id));

// ---- one-shot effects
const UI_FX = ['float', 'banner', 'shake'], OWN_FX = ['bolt', 'zap', 'explosion.boom', 'frost.beam', 'frost.boom'];
for (const id of Object.keys(FX)) add('Effects', `fx:${id}`, words(id), true,
  UI_FX.includes(id) ? 'ui' : OWN_FX.includes(id) ? 'own' : 'basic',
  UI_FX.includes(id) ? 'Text or camera, nothing to draw.' : OWN_FX.includes(id) ? '' : 'Simple shapes and particles.');
const elementFx = Object.entries(ELEMENT_FX).flatMap(([el, list]) => Object.keys(list).map((kind) => `${el}.${kind}`));
for (const id of new Set([...elementFx, ...Object.keys(REACTIONS)])) {
  const [el, kind] = id.split('.'), dedicated = !!ELEMENT_FX[el]?.[kind];
  add('Effects', `fx:${id}`, words(id), dedicated || !!FX[REACTIONS[id]], OWN_FX.includes(id) ? 'own' : 'basic',
    OWN_FX.includes(id) ? '' : dedicated ? 'Simple shapes and particles.' : `Falls back to the generic "${REACTIONS[id]}".`);
}

export const CATALOG = entries;
