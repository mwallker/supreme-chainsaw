// Which parts of js/ may import which. Dependencies go one way, so that the simulation and the network run without a screen and no page
// pulls in what only another page needs. KNOWN is for what breaks this for now: it is empty, so keep it so.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** The layer of a file is the first one whose pattern matches its path under js/. */
const LAYERS = [
  // Pages and what only one page needs: the panels and previews of the playground, the catalog, the stress test.
  ['apps', /^(main\.js|render\/(catalog|stress-scene|buildings\/catalog)\.js|render\/\w+\/showroom\.js|ui\/components\/[\w-]+\.js|render\/vfx\/(biomes|groves|[\w-]+-preview)\.js)$/],
  // What builds and finds elements, for code that has not moved to the adapter: for every part of the interface, the developer tools and the drawing code too.
  ['dom', /^ui\/dom\.js$/],
  // The adapter to what shows the interface and runs it, here the browser. It imports nothing but itself.
  ['platform', /^platform\//],
  // Helpers of the pages and tools, one module for each: nothing the campaign's interface or drawing code may import.
  ['tools', /^ui\/tools\/[\w-]+\.js$/],
  // Tools for developers: the performance panel and the views of overdraw and of the mesh.
  ['devtools', /^(render\/(draw-list|frame-cost|gpu-cost|overdraw|overdraw-scale|mesh-view)\.js|render\/shaders\/(mesh-view|overdraw)\.glsl\.js|ui\/(fps|frame-table|draw-table)\.js)$/],
  ['data', /^((data|blueprints)\/.+|rng\.js)$/],
  ['gameplay', /^(gameplay\/.+|util\.js)$/],
  ['net', /^net\//],
  ['render', /^render\//],
  ['ui', /^ui\//],
];
const MAY_IMPORT = {
  data: ['data'],
  gameplay: ['gameplay', 'data'],
  net: ['net', 'platform', 'gameplay', 'data'],
  dom: ['dom'],
  platform: ['platform'],
  tools: ['tools', 'platform', 'dom'],
  render: ['render', 'platform', 'dom', 'gameplay', 'data'],
  ui: ['ui', 'platform', 'dom', 'render', 'gameplay', 'data'],
  devtools: ['devtools', 'tools', 'platform', 'dom', 'render', 'gameplay', 'data'],
  apps: ['apps', 'devtools', 'tools', 'ui', 'platform', 'dom', 'render', 'net', 'gameplay', 'data'],
};
/** These run in Node as well, so they take nothing from outside js/, such as three. */
const HEADLESS = new Set(['data', 'gameplay', 'net']);

const KNOWN = [
];

const root = new URL('../js/', import.meta.url);
const files = readdirSync(root, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => f.endsWith('.js'));
const layerOf = (file) => LAYERS.find(([, pattern]) => pattern.test(file))?.[0];
/** import and export … from, over several lines too; import for its effect; import(); the address of a worker's module. */
const IMPORTS = [
  /^[ \t]*(?:import|export)\b[^'";()]*?\bfrom\s*['"]([^'"]+)['"]/gm,
  /^[ \t]*import\s*['"]([^'"]+)['"]/gm,
  /\bimport\(\s*['"]([^'"]+)['"]/g,
  /\bnew URL\(\s*['"]([^'"]+\.js)['"]\s*,\s*import\.meta\.url/g,
];

let edges = 0;
const broken = new Set(), lost = [];
for (const file of files) {
  const layer = layerOf(file);
  if (!layer) { lost.push(`${file} is in no layer`); continue; }
  const source = readFileSync(new URL(file, root), 'utf8').replace(/\/\*[\s\S]*?\*\/|^[ \t]*\/\/.*$/gm, '');
  for (const pattern of IMPORTS) for (const [, spec] of source.matchAll(pattern)) {
    if (!spec.startsWith('.')) { if (HEADLESS.has(layer)) broken.add(`${file} -> ${spec}`); continue; }
    const to = path.posix.join(path.posix.dirname(file), spec);
    if (to.startsWith('../')) { if (HEADLESS.has(layer)) broken.add(`${file} -> ${to}`); continue; }
    edges++;
    if (!existsSync(new URL(to, root))) lost.push(`${file} -> ${to} does not exist`);
    else if (!MAY_IMPORT[layer].includes(layerOf(to))) broken.add(`${file} -> ${to}`);
  }
}

assert.deepEqual(lost, []);
assert.ok(edges > 600, `only ${edges} imports found: the patterns no longer fit the code`);
assert.deepEqual([...broken].filter((edge) => !KNOWN.includes(edge)), [], 'new imports against the layers, see the rules above');
assert.deepEqual(KNOWN.filter((edge) => !broken.has(edge)), [], 'these are mended: take them out of KNOWN');

// The renderer loads no developer tool by itself: a page with the panel has to hand them in, or the panel silently lacks them.
for (const page of ['js/main.js', 'stress-test.html', 'vfx-showroom.html']) {
  const source = readFileSync(new URL(`../${page}`, import.meta.url), 'utf8'), made = source.match(/new Renderer\(.*$/m)?.[0] ?? '';
  assert.match(source, /mountFps\(/, `${page} has the panel`);
  for (const tool of ['trackGpuMemory', 'OverdrawView']) assert.ok(made.includes(tool), `${page} gives the renderer no ${tool}`);
}

// The code of single biomes comes only when one is named, see render/vfx/biome-parts.js: nothing that the game imports outright may bring it.
const reached = new Set(['main.js']);
for (const file of reached) {
  const source = readFileSync(new URL(file, root), 'utf8').replace(/\/\*[\s\S]*?\*\/|^[ \t]*\/\/.*$/gm, '');
  for (const pattern of IMPORTS.slice(0, 2)) for (const [, spec] of source.matchAll(pattern)) if (spec.startsWith('.')) reached.add(path.posix.join(path.posix.dirname(file), spec));
}
const parts = [...readFileSync(new URL('render/vfx/biome-parts.js', root), 'utf8').matchAll(/import\('\.\/([\w-]+\.js)'\)/g)].map(([, name]) => `render/vfx/${name}`);
assert.ok(reached.size > 100 && parts.length > 4, `${reached.size} files of the game and ${parts.length} parts found`);
assert.deepEqual(parts.filter((file) => reached.has(file)), [], 'the game imports the code of a biome outright');
assert.match(readFileSync(new URL('main.js', root), 'utf8'), /await loadBiomes\(LEVELS\.map\(\(l\) => l\.biome\)\);/, 'the game loads the biomes of the campaign (tools/deps-map.mjs counts on it)');
const { partsOf } = await import('../js/render/vfx/biome-parts.js');
assert.deepEqual(partsOf(['greenwood', 'marsh', 'barrow']), [], 'these three need no code of their own');
assert.deepEqual(partsOf(['ashlands', 'dunes']), ['dry']);

console.log(`Layer checks passed (${edges} imports, ${KNOWN.length} known breaks)`);
