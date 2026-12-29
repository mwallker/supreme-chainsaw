// Which parts of js/ may import which. Dependencies go one way, so that the simulation and the network run without a screen and no page
// pulls in what only another page needs. KNOWN lists what breaks this today: the list may only get shorter.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** The layer of a file is the first one whose pattern matches its path under js/. */
const LAYERS = [
  // Pages and what only one page needs: the panels and previews of the playground, the catalog, the stress test.
  ['apps', /^(main\.js|render\/(catalog|stress-scene|buildings\/catalog)\.js|render\/\w+\/showroom\.js|render\/vfx\/(biomes|groves|[\w-]+-preview)\.js)$/],
  // Tools for developers: the performance panel and the views of overdraw and of the mesh.
  ['devtools', /^(render\/(draw-list|frame-cost|gpu-cost|overdraw|overdraw-scale|mesh-view)\.js|render\/shaders\/(mesh-view|overdraw)\.glsl\.js|ui\/(fps|frame-table|draw-table)\.js)$/],
  ['core', /^((data|sim|plans)\/.+|rng\.js|util\.js)$/],
  ['net', /^net\//],
  ['render', /^render\//],
  ['ui', /^ui\//],
];
const MAY_IMPORT = {
  core: ['core'],
  net: ['net', 'core'],
  render: ['render', 'core'],
  ui: ['ui', 'render', 'core'],
  devtools: ['devtools', 'render', 'core'],
  apps: ['apps', 'devtools', 'ui', 'render', 'net', 'core'],
};
/** These run in Node as well, so they take nothing from outside js/, such as three. */
const HEADLESS = new Set(['core', 'net']);

const KNOWN = [
  // The simulation takes the plan of a house from the folder that draws it.
  'sim/houses.js -> render/buildings/plan.js',
  // The renderer and what it draws with report to the developer tools directly.
  'render/renderer3d.js -> render/mesh-view.js',
  'render/renderer3d.js -> render/gpu-cost.js',
  'render/renderer3d.js -> render/frame-cost.js',
  'render/renderer3d.js -> render/overdraw.js',
  'render/renderer3d.js -> render/draw-list.js',
  'render/goods/goods.js -> render/draw-list.js',
  'render/trees/tree.js -> render/draw-list.js',
  'render/vfx/caverns.js -> render/draw-list.js',
  'render/vfx/crossings.js -> render/draw-list.js',
  'render/vfx/meadow.js -> render/draw-list.js',
  'render/vfx/waterfalls.js -> render/draw-list.js',
  'render/vfx/meadow.js -> render/frame-cost.js',
  // Only the showroom of the buildings lays their elements out side by side.
  'render/models/world-models.js -> render/buildings/catalog.js',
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

console.log(`Layer checks passed (${edges} imports, ${KNOWN.length} known breaks)`);
