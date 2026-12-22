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
import { ENEMIES } from '../data/enemies.js';
import { CLASSES } from '../data/classes.js';
import { OBJECTS } from '../data/objects.js';
import { STATUS, GROUND } from '../sim/rules.js';
import { CREATURES } from './models/creatures.js';
import { PROPS, STATIC_PROPS } from './models/objects.js';
import { TERRAIN, SURFACES, GROUND_LOOKS } from './surfaces.js';
import { FX, ELEMENT_FX } from './fx.js';
import { STATUS_HANDLED } from './vfx/statuses.js';
import { biomes } from './vfx/biome-profiles.js';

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

// ---- biomes: only the playground dresses the ground
for (const b of biomes) if (b.id !== 'empty') add('Biomes', `biome:${b.id}`, b.name, true, 'split',
  b.id === 'city' ? 'Playground study, no campaign level.' : 'Playground only. The campaign level draws plain tile colours.');

// ---- terrain tiles
const SPLIT_TILES = {
  SAND: 'Playground paints it with brush strokes.', GRASS: 'Playground paints turf and blades.', DIRT: 'Playground paints soil and worn paths.',
  LAVA: 'Campaign: flat orange. Playground: molten lava shader.', ASH: 'Playground paints cracked crust with embers.',
  SHALLOW: 'Playground has its own river with banks and foam.',
};
const TILE_NOTES = { FLOOR: 'Flat vertex colour. The playground never paints this tile; its paving is under Roads.' };
for (const [t, tile] of TILES.entries()) {
  const look = TERRAIN[t], name = look?.name || t;
  const water = tile.water;
  add('Terrain tiles', `tile:${name}`, tile.n, !!look, SPLIT_TILES[name] ? 'split' : water ? 'own' : 'basic',
    SPLIT_TILES[name] || TILE_NOTES[name] || (water ? 'Shared open-water shader over a coloured bed.' : 'Flat vertex colour.'));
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
add('Scenery', 'scenery:tufts', 'Grass tufts and reeds', true, 'split', 'Playground grows its own, denser plants.');
add('Scenery', 'scenery:flowers', 'Flowers and lupines', true, 'split', 'Campaign: coloured dots. Playground: petal plants.');
add('Scenery', 'scenery:water', 'Open water', true, 'split', 'Playground replaces it with its river.');
add('Scenery', 'scenery:boulders', 'Boulders and pebbles', true, 'split', 'Playground only.');
add('Scenery', 'scenery:lilypads', 'Lily pads', true, 'split', 'Playground only.');
add('Scenery', 'scenery:walls', 'Walls', true, 'basic', 'Plain stone blocks. Campaign only.');
add('Scenery', 'scenery:buildings', 'Buildings and roofs', true, 'basic', 'Plain boxes. Campaign only.');
add('Scenery', 'scenery:foundation', 'Stone wall foundations', true, 'split', 'Playground only (Old Town).');

// ---- roads: the campaign has only the Dirt Road tile
add('Roads', 'road:stone', 'Stone paving', true, 'split', 'Playground only (Old Town).');
add('Roads', 'road:dirt', 'Dirt street', true, 'split', 'Playground only (Old Town). Campaign roads are the Dirt Road tile.');

// ---- objects, creatures, players
for (const id of Object.keys(OBJECTS)) add('Objects', `object:${id}`, OBJECTS[id].n, !!(PROPS[id] || STATIC_PROPS[id]));
for (const id of Object.keys(ENEMIES)) add('Creatures', `creature:${id}`, ENEMIES[id].n, !!CREATURES[`creature:${id}`]);
add('Creatures', 'npc:villager', 'Villager (NPC)', !!CREATURES['npc:villager']);
for (const id of Object.keys(CLASSES)) add('Players', `player:${id}`, CLASSES[id].n, !!CREATURES[`player:${id}`]);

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
