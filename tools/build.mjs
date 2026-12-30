#!/usr/bin/env node
// Builds the game for a static host into dist/: only what the page needs, in as few and as small files as possible.
//
//   npm run build                          the game (index.html)
//   npm run build -- vfx-showroom.html     also other pages, to check the build with them
//
// - The modules of a page become one minified file, and code that nothing calls is left out. Workers get a file each.
// - Of the code of single biomes, the game gets what the locations in js/data/levels.js need, and other pages get all of it.
// - The style sheets of a page become one file. Their images are compressed to WebP where that is smaller.
// - Files in dist/assets have a hash in their name, so browsers keep them for good; see `HEADERS`.
// Pages, tests, tools and docs that are not asked for never get in, because everything is found from the page itself.
// The build fails when something it does not know how to bundle appears, instead of publishing a broken page.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import sharp from 'sharp';
import { LEVELS } from '../js/data/levels.js';
import { partsOf } from '../js/render/vfx/biome-parts.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist'), ASSETS = path.join(DIST, 'assets');
const THREE = path.join(ROOT, 'vendor/three.module.min.js');
const TARGET = 'es2022';
/** The relay for multiplayer, see docs/NETWORK.md. Without it players connect to each other directly. */
const RELAY = process.env.EMBERWAKE_RELAY?.trim() || '';
if (RELAY && !/^wss:\/\/[^\s/]+(\/[^\s?#]*)?$/.test(RELAY)) throw new Error(`EMBERWAKE_RELAY must look like wss://emberwake-relay.name.workers.dev, not ${RELAY}`);

/** Images that the HUD finds by the id of an item, skill or hero, so their names stay. PNGs become WebP, and `}.png` in js/ui with them. */
const BY_ID = ['img/ui/hud/items', 'img/ui/hud/skills', 'img/ui/hud/hero', 'img/ui/hud/npc'];

const HEADERS = `/assets/*
  Cache-Control: public, max-age=31536000, immutable
/img/*
  Cache-Control: public, max-age=86400
/*
  X-Content-Type-Options: nosniff
`;
const NOT_FOUND = '<!doctype html><meta charset="utf-8"><title>Not found</title><p>Not found. <a href="/">To the game</a></p>\n';

const hash = (data) => crypto.createHash('sha256').update(data).digest('hex').slice(0, 10);
const rel = (file) => path.relative(ROOT, file).split(path.sep).join('/');
const posix = (...parts) => path.posix.join(...parts);

function emit(name, ext, data) {
  const file = `${name}-${hash(data)}${ext}`;
  fs.writeFileSync(path.join(ASSETS, file), data);
  return file;
}

/** The image as WebP, or as it is when that is smaller. */
async function squeeze(file) {
  const data = fs.readFileSync(file), ext = path.extname(file);
  if (ext !== '.png' && ext !== '.jpg') return { data, ext };
  const webp = await sharp(data).webp({ quality: 90, effort: 4, smartSubsample: true }).toBuffer();
  return webp.length < data.length ? { data: webp, ext: '.webp' } : { data, ext };
}

/** Each file is made once, however many ask for it. Promises for the names in dist/assets by source file. */
const made = new Map();
function once(file, make) {
  if (!made.has(file)) made.set(file, make());
  return made.get(file);
}
const stem = (file) => path.basename(file, path.extname(file));
const image = (file) => once(file, async () => { const { data, ext } = await squeeze(file); return emit(stem(file), ext, data); });
const worker = (file) => once(file, async () => bundleJs({ entryPoints: [file] }, stem(path.dirname(file)) + '-' + stem(file)));
const sheet = (file) => once(file, () => bundleCss([file], stem(file)));

// ---- CSS ----
const cssFiles = {
  name: 'css-files',
  setup(build) {
    build.onResolve({ filter: /./ }, async (args) => {
      if (args.kind !== 'url-token' || /^(data:|#|https?:)/.test(args.path)) return undefined;
      return { path: './' + await image(path.resolve(args.resolveDir, args.path)), external: true };
    });
  },
};
async function bundleCss(files, name) {
  const { outputFiles: [out] } = await esbuild.build({
    stdin: { contents: files.map((f) => `@import ${JSON.stringify('./' + rel(f))};`).join('\n'), loader: 'css', resolveDir: ROOT },
    bundle: true, minify: true, write: false, legalComments: 'none', plugins: [cssFiles],
  });
  return emit(name, '.css', out.contents);
}

// ---- JavaScript ----
// Files that a module names with `new URL('…', import.meta.url)`. The bundle lies in dist/assets, so the names change.
const NAMED = /new URL\((['"`])([^'"`]+)\1\s*,\s*import\.meta\.url\)/g;
/** The code of single biomes, see js/render/vfx/biome-parts.js. It becomes part of the bundle, without the parts that are not in `names`. */
const biomeParts = (names) => ({
  name: 'biome-parts',
  setup(build) {
    build.onLoad({ filter: /[\\/]biome-parts\.js$/ }, ({ path: file }) => {
      const text = fs.readFileSync(file, 'utf8'), found = [];
      const contents = text.replace(/^( *(\w+): \(\) => )import\('\.\/[\w-]+\.js'\)/gm, (whole, start, name) => {
        found.push(name);
        return names.includes(name) ? whole : `${start}Promise.reject(new Error('The build has no biome part ${name}'))`;
      });
      const lost = names.filter((name) => !found.includes(name));
      if (!found.length || lost.length) throw new Error(`${rel(file)}: cannot find the biome parts ${lost.join()}`);
      return { contents, loader: 'js' };
    });
  },
});
const moduleFiles = {
  name: 'module-files',
  setup(build) {
    build.onLoad({ filter: /\.js$/ }, async ({ path: file }) => {
      if (file.startsWith(path.join(ROOT, 'vendor'))) return undefined;
      let text = fs.readFileSync(file, 'utf8');
      for (const [whole, , name] of [...text.matchAll(NAMED)]) {
        const at = path.resolve(path.dirname(file), name);
        let to;
        if (name.includes('${')) { // any file of that folder
          const dir = path.dirname(at);
          const files = Object.fromEntries(await Promise.all(fs.readdirSync(dir).map(async (f) => [f, await image(path.join(dir, f))])));
          const which = /\$\{(\w+)\}$/.exec(name)?.[1];
          if (!which) throw new Error(`${rel(file)}: cannot bundle ${whole}`);
          to = `new URL(${JSON.stringify(files)}[${which}], import.meta.url)`;
        } else if (name.endsWith('-thread.js')) to = `new URL('./${await worker(at)}', import.meta.url)`;
        else if (name.endsWith('.css')) to = `new URL('./${await sheet(at)}', import.meta.url)`;
        else continue; // left to `check`, in case the bundle still has it
        text = text.replace(whole, () => to);
      }
      if (rel(file).startsWith('js/ui/')) text = text.replaceAll('}.png', '}.webp');
      return { contents: text, loader: 'js' };
    });
  },
};
let paint; // what stands for the painted textures of buildings, see keepsake.js
/** Writes the bundle of an entry and returns the name of its file. `parts` are the biome parts it gets; by default all. */
async function bundleJs(entry, name, parts) {
  paint ??= hash((await esbuild.build({
    entryPoints: [path.join(ROOT, 'js/render/buildings/textures.js')],
    bundle: true, minify: true, write: false, format: 'esm', external: ['three'], logLevel: 'error',
  })).outputFiles[0].contents);
  const { outputFiles: [out] } = await esbuild.build({
    ...entry, bundle: true, minify: true, write: false, format: 'esm', target: TARGET, legalComments: 'none',
    alias: { three: THREE }, define: { 'globalThis.EMBERWAKE_RELAY': JSON.stringify(RELAY), 'globalThis.EMBERWAKE_PAINT': JSON.stringify(paint) }, plugins: [...(parts ? [biomeParts(parts)] : []), moduleFiles],
  });
  check(out.text, name);
  return emit(name, '.js', out.contents);
}
/** Whatever would be missing or break in the bundle. */
function check(text, what) {
  for (const [, name] of text.matchAll(/new URL\(["'`]([^"'`]+)["'`],\s*import\.meta\.url/g)) {
    if (!fs.existsSync(path.join(ASSETS, name))) throw new Error(`${what}: the bundle needs ${name}, which is not in it`);
  }
  if (/\bimport\.meta\b/.test(text.replace(/new URL\([^;]{1,2000}?import\.meta\.url\)/g, ''))) throw new Error(`${what}: import.meta is used in a way the build does not know`);
  const left = /[^"'`\s]*\.(png|jpe?g)\b/.exec(text);
  if (left) throw new Error(`${what}: ${left[0]} is not in the build, see BY_ID`);
}

// ---- pages ----
async function buildPage(page) {
  let html = fs.readFileSync(path.join(ROOT, page), 'utf8');
  const name = page === 'index.html' ? 'game' : stem(page);
  html = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<script type="importmap">[\s\S]*?<\/script>/, '');

  const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"[^>]*>/g)];
  if (links.length) {
    const css = await bundleCss(links.map((l) => path.join(ROOT, l[1])), name);
    links.forEach((l, i) => { html = html.replace(l[0], i ? '' : `<link rel="stylesheet" href="./assets/${css}">`); });
  }
  for (const [whole, attrs, body] of [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]) {
    const src = /\bsrc="([^"]+)"/.exec(attrs)?.[1];
    let tag;
    if (/type="module"/.test(attrs)) {
      const code = src ? fs.readFileSync(path.join(ROOT, src), 'utf8') : body;
      const parts = /\bloadBiomes\(LEVELS\b/.test(code) ? partsOf(LEVELS.map((l) => l.biome)) : undefined; // tools/deps-map.mjs tells it the same way
      const js = await bundleJs(src ? { entryPoints: [path.join(ROOT, src)] } : { stdin: { contents: body, resolveDir: ROOT, loader: 'js' } }, name, parts);
      tag = `<script type="module" src="./assets/${js}"></script>`;
    } else { // small plain scripts: inline, so that they hold from the start
      const { code } = await esbuild.transform(src ? fs.readFileSync(path.join(ROOT, src), 'utf8') : body, { minifyWhitespace: true, minifySyntax: true, target: TARGET });
      tag = `<script>${code.trim()}</script>`;
    }
    html = html.replace(whole, () => tag);
  }
  fs.writeFileSync(path.join(DIST, page), html.replace(/\n\s*\n/g, '\n').replace(/^[ \t]+/gm, ''));
}

/** Images found by id, but not those that only a style sheet names: they are in dist/assets already. */
async function copyById() {
  await Promise.all(BY_ID.flatMap((dir) => fs.readdirSync(path.join(ROOT, dir)).map(async (f) => {
    const file = path.join(ROOT, dir, f);
    if (made.has(file)) return;
    const { data, ext } = await squeeze(file);
    if (ext !== '.webp') throw new Error(`${rel(file)} does not get smaller as WebP, but the HUD asks for that`);
    fs.mkdirSync(path.join(DIST, dir), { recursive: true });
    fs.writeFileSync(path.join(DIST, dir, stem(f) + ext), data);
  })));
}

const pages = [...new Set(['index.html', ...process.argv.slice(2)])];
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(ASSETS, { recursive: true });
for (const page of pages) await buildPage(page);
await copyById();
fs.writeFileSync(path.join(DIST, '_headers'), HEADERS);
fs.writeFileSync(path.join(DIST, '404.html'), NOT_FOUND);
// The licences ask to go along with what they cover.
fs.writeFileSync(path.join(DIST, 'licenses.txt'), ['vendor/three-LICENSE', 'vendor/fonts/crimson-text-ofl.txt'].map((f) => `${f}\n\n${fs.readFileSync(path.join(ROOT, f), 'utf8')}`).join('\n\n'));

// ---- report, in TOON ----
const files = fs.readdirSync(DIST, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name));
const kb = (n) => (n / 1024).toFixed(1);
const groups = new Map();
for (const f of files) {
  const data = fs.readFileSync(f), at = path.relative(DIST, f).split(path.sep).join('/'), text = /\.(js|css|html)$/.test(f);
  const key = text ? at : `${posix(path.posix.dirname(at), '*')}${path.extname(f)}`;
  const g = groups.get(key) || { count: 0, raw: 0, sent: 0 };
  g.count++; g.raw += data.length; g.sent += text ? zlib.brotliCompressSync(data).length : data.length;
  groups.set(key, g);
}
const rows = [...groups].sort((a, b) => b[1].sent - a[1].sent), sum = (k) => rows.reduce((n, [, g]) => n + g[k], 0);
console.log(`out: dist\nrelay: ${RELAY || 'none'}\nfiles: ${files.length}\nkB: ${kb(sum('raw'))}\nkB_brotli: ${kb(sum('sent'))}\nlargest[${Math.min(rows.length, 12)}]{file,count,kB,kB_brotli}:`);
for (const [key, g] of rows.slice(0, 12)) console.log(`  ${key},${g.count},${kb(g.raw)},${kb(g.sent)}`);
