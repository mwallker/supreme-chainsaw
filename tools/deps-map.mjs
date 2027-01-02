#!/usr/bin/env node
// What each page pulls in from the sources: served as they are, the browser loads every file that the chain of imports reaches, whole.
// What `npm run build` puts into dist/ is not what is measured here.
//
//   npm run deps                       -> .perf/deps-map.html, the game, the playground, the catalog and the stress test
//   npm run deps -- some-page.html     -> only the pages named
//
// It reads the sources and starts no browser. Paths put together at run time, as in `items/${id}.webp`, cannot be followed:
// every file that matches the pattern is counted as loaded on demand. The code of single biomes is the exception, see below.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '.perf', 'deps-map.html');
const PAGES = process.argv.slice(2).length ? process.argv.slice(2) : ['index.html', 'vfx-showroom.html', 'ui-components.html', 'render-catalog.html', 'stress-test.html', 'blockout.html'];
const ASSETS = /\.(png|jpe?g|webp|svg|gif|woff2?|ttf|mp3|ogg|wav)$/i;

const everything = ['css', 'img', 'js', 'vendor'].flatMap((top) => fs.readdirSync(path.join(ROOT, top), { recursive: true, withFileTypes: true })
  .filter((d) => d.isFile()).map((d) => path.relative(ROOT, path.join(d.parentPath, d.name)).replaceAll('\\', '/')));
const exists = (id) => fs.existsSync(path.join(ROOT, id)) && fs.statSync(path.join(ROOT, id)).isFile();
const rel = (from, spec) => path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));

// Without comments, so that an import in an example or in a JSDoc type does not count.
const bare = (code) => code.replace(/(^|[\s;{}(),=])\/\*[\s\S]*?\*\//g, '$1').replace(/^\s*\/\/.*$/gm, '');

/** The edges that leave a script, as { to, kind }. `base` is what relative URLs of the page are resolved against. */
function scriptEdges(id, code, importMap, page) {
  const out = [];
  let text = bare(code);
  // A folder kept in a constant, as in `${HUD_ART}/hero/${name}.png`, is put back in its place.
  for (const [, name, folder] of text.matchAll(/\bconst\s+(\w+)\s*=\s*['"](\.\/(?:img|css|vendor)\/[^'"$]+)['"]/g)) text = text.replaceAll('${' + name + '}', folder);
  const add = (to, kind) => out.push({ to, kind });
  const module = (spec, kind) => {
    if (importMap[spec]) return add(importMap[spec], kind);
    if (/^https?:/.test(spec)) return add(spec, 'external');
    if (spec.startsWith('.')) return add(rel(id, spec), kind);
  };
  for (const m of text.matchAll(/^[ \t]*(?:import|export)\b(?:[\w$*{},\s]*?\bfrom)?\s*['"]([^'"]+)['"]/gm)) module(m[1], 'import');
  for (const m of text.matchAll(/(?<![\w.'"`])import\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) module(m[1], 'dynamic');
  // new URL('…', import.meta.url): worker threads, style sheets and pictures that a module finds next to itself.
  for (const m of text.matchAll(/new\s+URL\(\s*(['"`])([^'"`]+)\1\s*,\s*import\.meta\.url/g)) {
    const [, quote, spec] = m;
    if (quote === '`' && spec.includes('${')) add(rel(id, spec), 'template');
    else add(rel(id, spec), /-thread\.js$/.test(spec) ? 'worker' : /\.js$/.test(spec) ? 'fetched' : 'asset');
  }
  // Paths written as text are relative to the page, not to the module.
  for (const m of text.matchAll(/(['"`])(\.\/(?:img|css|vendor)\/[^'"`\n]*?)\1/g)) if (ASSETS.test(m[2])) add(rel(page, m[2]), m[2].includes('${') ? 'template' : 'asset');
  for (const m of text.matchAll(/url\(\s*(\.\/img\/[^)'"\s]+)\s*\)/g)) add(rel(page, m[1]), m[1].includes('${') ? 'template' : 'asset');
  for (const m of text.matchAll(/['"](https?:\/\/[^'"]+\.js)['"]/g)) add(m[1], 'external');
  return out;
}

const cssEdges = (id, code) => [...code.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(?:url\(\s*|@import\s+)['"]?([^'")\s;]+)['"]?/g)]
  .filter((m) => !/^(data:|#)/.test(m[1])).map((m) => ({ to: /^https?:/.test(m[1]) ? m[1] : rel(id, m[1]), kind: /^https?:/.test(m[1]) ? 'external' : 'asset' }));

function pageEdges(page) {
  const html = fs.readFileSync(path.join(ROOT, page), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const map = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  const importMap = Object.fromEntries(Object.entries(map ? JSON.parse(map[1]).imports : {}).map(([k, v]) => [k, rel(page, v)]));
  const out = [];
  for (const m of html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)) out.push({ to: rel(page, m[1]), kind: 'style' });
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/importmap/.test(m[1])) continue;
    const src = m[1].match(/src="([^"]+)"/);
    if (src) out.push({ to: rel(page, src[1]), kind: 'script' });
    else out.push(...scriptEdges(page, m[2], importMap, page));
  }
  for (const m of html.matchAll(/<style>([\s\S]*?)<\/style>/g)) out.push(...cssEdges(page, m[1]));
  for (const m of html.matchAll(/<img\b[^>]*src="(?!data:)([^"]+)"/g)) out.push({ to: rel(page, m[1]), kind: 'asset' });
  return { importMap, out };
}

/** The files that a template such as img/textures/${file} can stand for. */
function matching(pattern) {
  const re = new RegExp('^' + pattern.split(/\$\{[^}]*\}/).map((s) => s.replace(/[.*+?^()|[\]\\]/g, '\\$&')).join('.*') + '$');
  return everything.filter((f) => re.test(f) && ASSETS.test(f));
}

const layerOf = (id) => {
  if (/^https?:/.test(id)) return 'external';
  if (id.endsWith('.html') || id === 'js/main.js') return 'page';
  if (ASSETS.test(id)) return 'assets';
  if (id.endsWith('.css')) return 'css';
  if (id.startsWith('vendor/')) return 'vendor';
  if (id.startsWith('js/data/')) return 'data';
  if (id.startsWith('js/blueprints/')) return 'blueprints';
  if (id.startsWith('js/gameplay/')) return 'gameplay';
  if (id.startsWith('js/net/')) return 'net';
  if (id.startsWith('js/platform/')) return 'platform';
  if (id.startsWith('js/ui/')) return 'ui';
  if (id.startsWith('js/render/shaders/')) return 'shaders';
  if (/^js\/render\/(buildings|trees|goods)\//.test(id)) return 'models';
  if (id.startsWith('js/render/')) return 'render';
  return 'base';
};

function sizeOf(id) {
  if (!exists(id)) return { raw: 0, gz: 0 };
  const data = fs.readFileSync(path.join(ROOT, id));
  return { raw: data.length, gz: /\.(js|css|html)$/.test(id) ? zlib.gzipSync(data).length : data.length };
}

// The code of a single biome is loaded when a page names that biome, see js/render/vfx/biome-parts.js. A page that names those of the
// campaign gets what they need and no more; the others get all of it.
const PARTS_FILE = 'js/render/vfx/biome-parts.js';
const { partsOf } = await import('../js/render/vfx/biome-parts.js');
const { LEVELS } = await import('../js/data/levels.js');
const parts = Object.fromEntries([...fs.readFileSync(path.join(ROOT, PARTS_FILE), 'utf8').matchAll(/^\s*(\w+): \(\) => import\('(\.\/[\w-]+\.js)'\)/gm)].map(([, name, file]) => [name, rel(PARTS_FILE, file)]));
const named = new Set(partsOf(LEVELS.map((l) => l.biome)).map((name) => parts[name]));
const unnamed = new Set(Object.values(parts).filter((file) => !named.has(file)));
const namesCampaign = (id) => /\.js$/.test(id) && exists(id) && /\bloadBiomes\(LEVELS\b/.test(fs.readFileSync(path.join(ROOT, id), 'utf8'));

const nodes = {}, missing = new Set();
function graphOf(page) {
  const all = walk(page, new Set());
  return Object.keys(all).some(namesCampaign) ? walk(page, unnamed) : all;
}
/** What a page reaches, without taking the parts in `skip` from the list of biome-parts.js. */
function walk(page, skip) {
  const { importMap, out } = pageEdges(page);
  const edges = {}, queue = [page];
  const edgesOf = (id) => {
    if (id === page) return out;
    if (!exists(id)) return [];
    if (id.endsWith('.css')) return cssEdges(id, fs.readFileSync(path.join(ROOT, id), 'utf8'));
    if (/\.(m?js)$/.test(id)) return scriptEdges(id, fs.readFileSync(path.join(ROOT, id), 'utf8'), importMap, page);
    return [];
  };
  while (queue.length) {
    const id = queue.shift();
    if (edges[id]) continue;
    const list = [];
    for (const e of edgesOf(id)) {
      // A template that no file of pictures or fonts matches is no asset: a saved page address, for example.
      for (const to of e.kind === 'template' ? matching(e.to) : [e.to]) {
        if (to === id || list.some((x) => x.to === to) || (id === PARTS_FILE && skip.has(to))) continue;
        if (e.kind !== 'external' && !exists(to)) { missing.add(`${id} -> ${to}`); continue; }
        list.push({ to, kind: e.kind });
      }
    }
    edges[id] = list;
    for (const { to } of list) {
      nodes[to] ||= { layer: layerOf(to), ...sizeOf(to) };
      queue.push(to);
    }
  }
  nodes[page] ||= { layer: 'page', ...sizeOf(page) };
  return edges;
}

const graphs = Object.fromEntries(PAGES.map((p) => [p, graphOf(p)]));
const unused = everything.filter((f) => !nodes[f] && !/\.(md|txt|d\.ts)$|LICENSE/.test(f)).map((f) => ({ id: f, ...sizeOf(f) }));

const template = fs.readFileSync(path.join(ROOT, 'tools', 'deps-map.html'), 'utf8');
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, template.replace('/*DATA*/null', () => JSON.stringify({ nodes, graphs, unused }).replaceAll('<', '\\u003c')));

// A short report in TOON.
const kb = (n) => Math.round(n / 1024);
const code = /\.(m?js|css)$/;
console.log(`map: ${path.relative(ROOT, OUT).replaceAll('\\', '/')}`);
console.log(`pages[${PAGES.length}]{page,jsFiles,codeKB,codeGzipKB,assetFiles,assetKB,externals}:`);
for (const [page, edges] of Object.entries(graphs)) {
  const ids = Object.keys(edges).filter((id) => id !== page);
  const sum = (list, key) => list.reduce((a, id) => a + nodes[id][key], 0);
  const files = ids.filter((id) => code.test(id) && nodes[id].layer !== 'external'), assets = ids.filter((id) => ASSETS.test(id));
  console.log(`  ${page},${files.filter((f) => f.endsWith('js')).length},${kb(sum(files, 'raw'))},${kb(sum(files, 'gz'))},${assets.length},${kb(sum(assets, 'raw'))},${ids.filter((id) => nodes[id].layer === 'external').length}`);
}
if (missing.size) console.log(`missing[${missing.size}]:\n  ${[...missing].join('\n  ')}`);
