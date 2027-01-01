// The render catalog must cover everything the game can ask the renderer to draw.
import assert from 'node:assert/strict';
import { register } from 'node:module';
import fs from 'node:fs';

// The browser resolves "three" through an import map; do the same here.
const three = new URL('../vendor/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(
  `export const resolve = (s, c, next) => s === 'three' ? { url: ${JSON.stringify(three)}, shortCircuit: true } : next(s, c);`));

const { CATALOG, REACTIONS } = await import('../js/render/catalog.js');
const { NOT_READY } = await import('../js/render/status.js');
const { cottagePlan, covers } = await import('../js/blueprints/house.js');
const { TILES } = await import('../js/data/tiles.js');
const { FX, GROUND_ID, SURFACE } = await import('../js/gameplay/enums.js');
const { GROUND, SURF, surfaceName } = await import('../js/gameplay/rules.js');
const { MODELS, createCreature, createModel, createObject, createTree, clearModels, houseFootprint, recordsOf } = await import('../js/render/models/world-models.js');
const { SURFACES, TERRAIN } = await import('../js/render/surfaces.js');
const { LEVELS } = await import('../js/data/levels.js');
const { levelScenery } = await import('../js/render/vfx/land.js');

const keys = new Set(CATALOG.map((e) => e.key));
assert.equal(keys.size, CATALOG.length, 'catalog keys are unique');
for (const key of NOT_READY) assert.ok(keys.has(key), `status.js lists an unknown key: ${key}`);
for (const t of TILES.keys()) assert.ok(TERRAIN[t], `tile ${TILES[t].n} has no terrain look`);

// Every level names a biome that there is, and is dressed by it whatever it is called itself: two can share one.
{
  for (const l of LEVELS) assert.ok(keys.has(`biome:${l.biome}`), `${l.id}: there is no biome "${l.biome}"`);
  for (const l of LEVELS) assert.notEqual(l.biome, 'city', `${l.id}: the town needs the streets of the playground, see data/levels.js`);
  LEVELS.push({ ...LEVELS[0], id: 'a-second-wood' });
  assert.equal(levelScenery({ level: LEVELS.length - 1, levelInfo: {} }).biome?.id, LEVELS[0].biome);
  LEVELS.pop();
}

// Whatever models/world-models.js can make has a card, and the generated ones are among it.
for (const [key, { name, group, sample }] of MODELS) assert.ok(keys.has(key) && name && group && sample, `${key} has no card`);
for (const kind of ['house', 'tree', 'object', 'creature', 'npc', 'player']) assert.ok([...MODELS.keys()].some((key) => key.startsWith(kind + ':')), `no ${kind} in MODELS`);

// Models that are drawn from records: exact spots, turning, and taking them away again.
{
  const r = { gl: { shadowMap: {} } }, state = { entities: { a: { id: 'a' } } };
  const barrel = createObject(r, 'barrel', { x: 10.1, z: 7.3, yaw: 1, liquid: 'water' });
  assert.deepEqual([barrel.record.wx, barrel.record.wz, barrel.record.yaw, barrel.record.liquid, barrel.record.kind], [10.1, 7.3, 1, 'water', 'object']);
  assert.equal(createCreature(r, 'player:sellsword', { x: 3, z: 3 }).record.eq.offhand.id, 'wooden_shield');
  assert.equal(createCreature(r, 'npc:villager', { x: 3, z: 3 }).record.type, 'merchant');
  assert.equal(createModel(r, 'windmill', { x: 3, z: 3 }).record.type, 'windmill', 'a kind that nobody knows goes to the pink block');
  assert.equal(recordsOf(r, state).length, 5);
  barrel.remove();
  assert.equal(recordsOf(r, state).length, 4);
  clearModels(r);
  assert.deepEqual(recordsOf(r, state), [state.entities.a], 'the simulation keeps its own');
  // A tree that goes before it was planted never stands.
  const early = createTree({ ...r, scenery: { biome: { id: 'greenwood' } } }, { x: 1, z: 1, seed: 3 });
  early.remove();
  assert.equal(await early.ready, false);
  // The ground of a house turns with it: 90 degrees swap its length and its depth.
  const plan = { seed: 5, wing: 'none', leanTo: 'none', x: 20, z: 30 }, lies = houseFootprint(plan), turned = houseFootprint({ ...plan, yaw: Math.PI / 2 });
  assert.ok(lies(17.6, 30) && !lies(20, 27.8) && !turned(17.6, 30) && turned(20, 27.8) && turned(20, 30));
  // Its shortcut for what is far away leaves nothing out.
  for (let seed = 0; seed < 60; seed++) {
    const own = cottagePlan({ seed, size: seed % 3 / 2 }), lies = houseFootprint({ x: 0, z: 0, plan: own });
    for (let x = -8; x <= 8; x += 0.25) for (let z = -8; z <= 8; z += 0.25) assert.equal(lies(x, z), covers(own, x, z, 0.12), `house ${seed} at ${x}, ${z}`);
  }
}

// What is allowed to be pink. Give a new thing a handler, or list it here on purpose.
const MISSING = ['creature:barrow_king', 'creature:dire_wolf'];
assert.deepEqual(CATALOG.filter((e) => e.how === 'missing').map((e) => e.key).sort(), MISSING);

// Everything the rules layer emits is in the catalog.
const sim = fs.readdirSync(new URL('../js/gameplay/', import.meta.url))
  .map((f) => fs.readFileSync(new URL(`../js/gameplay/${f}`, import.meta.url), 'utf8')).join('\n');
/** What the code names, by the members of the enums in gameplay/enums.js. Finding nothing means that the pattern no longer fits the code. */
const emitted = (re) => {
  const found = [...new Set([...sim.matchAll(re)].map((m) => m.slice(1).join('.').toLowerCase()))];
  assert.ok(found.length > 5, `${re} finds only ${found.length} names in js/gameplay`);
  return found;
};
for (const type of emitted(/fx\(\{ type: FX\.([A-Z_]+)/g)) assert.ok(['react', 'cast', 'impact'].includes(type) || keys.has(`fx:${type}`), `effect "${type}" is not in the catalog`);
for (const id of emitted(/react\(G, ELEMENT\.([A-Z]+), REACTION\.([A-Z]+)/g)) assert.ok(REACTIONS[id], `reaction "${id}" is not in REACTIONS`);
for (const type of emitted(/surfaces\[[^\]]+\] = \{ ?type: SURFACE\.([A-Z_]+)/g)) assert.ok(SURFACES[type], `surface "${type}" has no look`);
for (const type of Object.values(FX)) assert.ok(['react', 'cast', 'impact'].includes(type) || keys.has(`fx:${type}`), `effect "${type}" is not in the catalog`);
for (const type of Object.values(SURFACE)) assert.ok(SURFACES[type], `surface "${type}" has no look`);
assert.deepEqual(Object.values(GROUND_ID).sort(), Object.keys(GROUND).sort(), 'GROUND_ID has the rows of GROUND');
assert.deepEqual(Object.values(SURFACE).sort(), Object.keys(SURF).sort(), 'SURFACE has the rows of SURF');
for (const type of Object.values(SURFACE)) assert.ok(surfaceName({ type }), `surface "${type}" has no name`);

console.log(`Render catalog checks passed (${CATALOG.length} entries, ${MISSING.length} without a handler)`);

// The renderer and the painter load: a bad import would otherwise only show in the browser.
await import('../js/render/vfx/land.js');
