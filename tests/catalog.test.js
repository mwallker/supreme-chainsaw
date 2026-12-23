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
const { TILES } = await import('../js/data/tiles.js');
const { SURFACES, TERRAIN } = await import('../js/render/surfaces.js');

const keys = new Set(CATALOG.map((e) => e.key));
assert.equal(keys.size, CATALOG.length, 'catalog keys are unique');
for (const key of NOT_READY) assert.ok(keys.has(key), `status.js lists an unknown key: ${key}`);
for (const t of TILES.keys()) assert.ok(TERRAIN[t], `tile ${TILES[t].n} has no terrain look`);

// What is allowed to be pink. Give a new thing a handler, or list it here on purpose.
const MISSING = ['creature:barrow_king', 'creature:dire_wolf'];
assert.deepEqual(CATALOG.filter((e) => e.how === 'missing').map((e) => e.key).sort(), MISSING);

// Everything the rules layer emits is in the catalog.
const sim = fs.readdirSync(new URL('../js/sim/', import.meta.url))
  .map((f) => fs.readFileSync(new URL(`../js/sim/${f}`, import.meta.url), 'utf8')).join('\n');
const emitted = (re) => [...new Set([...sim.matchAll(re)].map((m) => m.slice(1).join('.')))];
for (const type of emitted(/fx\(\{ type: '([a-z_]+)'/g)) assert.ok(type === 'react' || keys.has(`fx:${type}`), `effect "${type}" is not in the catalog`);
for (const id of emitted(/react\(G, '([a-z]+)', '([a-z]+)'/g)) assert.ok(REACTIONS[id], `reaction "${id}" is not in REACTIONS`);
for (const type of emitted(/surfaces\[[^\]]+\] = \{ ?type: '([a-z_]+)'/g)) assert.ok(SURFACES[type], `surface "${type}" has no look`);

console.log(`Render catalog checks passed (${CATALOG.length} entries, ${MISSING.length} without a handler)`);

// The renderer and the painter load: a bad import would otherwise only show in the browser.
await import('../js/render/vfx/land.js');
