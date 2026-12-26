// data/scenery.js is edited by hand: whatever it names must exist and find its place, and the woods must stay where the encounters were tuned.
import assert from 'node:assert/strict';
import { SCENERY } from '../js/data/scenery.js';
import { LEVELS } from '../js/data/levels.js';
import { T } from '../js/data/tiles.js';
import { species } from '../js/render/trees/species.js';
import { generateLevel } from '../js/sim/worldgen.js';

const warnings = [];
console.warn = (text) => warnings.push(text);
const known = (o, keys, at) => { for (const key of Object.keys(o)) assert.ok(keys.includes(key), `${at}: nothing is called "${key}"`); };
const isTree = ({ species: kind, shape, leaves, age }, at) => {
  assert.ok(species[kind], `${at}: there is no species "${kind}"`);
  assert.ok(shape === undefined || species[kind].shapes[shape], `${at}: a ${kind} has no shape "${shape}", only ${Object.keys(species[kind].shapes).join(', ')}`);
  for (const v of [leaves, age]) assert.ok(v === undefined || v >= 0 && v <= 1, `${at}: leaves and age run from 0 to 1`);
};
known(SCENERY, LEVELS.map((l) => l.id), 'SCENERY');
LEVELS.forEach(({ id }, i) => {
  const { woods = {}, trees = [], ...rest } = SCENERY[id];
  known(rest, [], id); known(woods, ['forest', 'meadow', 'ash', 'other'], `${id}.woods`);
  for (const [ground, wood] of Object.entries(woods)) {
    const at = `${id}.woods.${ground}`, { density, scale: [least, most], mix } = wood;
    known(wood, ['density', 'scale', 'mix'], at);
    assert.ok(density >= 0 && density <= 0.9 && least > 0 && most >= least, `${at}: density from 0 to 0.9, and scale from small to large`);
    for (const m of mix) { known(m, ['share', 'species', 'shape', 'leaves', 'age'], at); isTree(m, at); assert.ok(m.share > 0, `${at}: every tree of the mix needs a share`); }
  }
  for (const t of trees) { known(t, ['near', 'x', 'z', 'species', 'shape', 'leaves', 'age', 'scale', 'seed', 'yaw'], `${id}.trees`); isTree(t, `${id}.trees`); }
  const level = generateLevel(i), placed = level.entities.filter((e) => e.look), on = {};
  assert.deepEqual(warnings, [], `${id} has things without a place`);
  assert.equal(placed.length, trees.length, `${id}: every single tree stands`);
  assert.equal(new Set(level.entities.filter((e) => e.kind === 'object').map((e) => `${e.x},${e.y}`)).size, level.entities.filter((e) => e.kind === 'object').length, `${id}: two objects share a cell`);
  // Every ground that carries trees has a mix for them.
  for (const e of level.entities) if (/tree$/.test(e.type) && !e.look) on[level.tiles[e.x + e.y * level.W]] = true;
  if (Object.keys(on).length) assert.ok(Object.keys(woods).length, `${id} has trees but no woods`);
  if (on[T.FOREST]) assert.ok(woods.forest, `${id} needs a forest`);
});

// Something that cannot stand is left out and says why; the level still loads.
SCENERY.greenwood.trees.push({ near: 'nowhere', x: 0, z: 0, species: 'elm' }, { near: 'start', x: 0.5, z: -0.87, species: 'elm' }, { x: -5, z: 3, species: 'elm' });
generateLevel(0);
assert.equal(warnings.length, 3, warnings.join('\n'));
assert.ok(/no "nowhere"/.test(warnings[0]) && /campfire/.test(warnings[1]) && /off the map/.test(warnings[2]), warnings.join('\n'));
console.log('Scenery checks passed');
