#!/usr/bin/env node
// Speed of the building generator on this machine. Serves the repo, opens the showroom in Chrome on the real graphics
// card, builds houses in it and measures the processor and the card. Prints a short report and writes it to .perf/last.txt;
// every number is in .perf/last.json. Needs no packages. See docs/BUILDINGS-PERFORMANCE.md for how to read it.
//
//   npm run perf                      everything, a minute and a half
//   npm run perf -- --save before     also keep the result under a name
//   npm run perf -- --vs before       also list what changed since then, by more than the noise
//   npm run perf -- --show TOPIC      no measuring: details of the last run (load, build, draw, paint, cpu, textures, all)
//   npm run perf:paint                only the painted look (js/render/paint-filter.js): frames with it and without it
//
//   --only load,build,draw,paint,cpu   only these parts  --runs N         first loads and rounds, 2 by default
//   --software                   draw without a card     --headed         show the window
//   --query "a=b&c=d"            more for the address, for switches in the page   --verbose   progress
//
// The test must not cost more than the game, or it measures itself. So frames are drawn at the pace of the screen, the card
// is timed in the background, and nothing is drawn while the script waits. Without a card drawing is not measured.
//
// The stages are timed by wrappers that the server adds to the modules it sends, so no source file knows about them. They see
// only the page: what the workers do shows in the time until a picture or the shade is there. `--query work=page` brings all
// of it to the page.
// CHROME=/path/to/chrome chooses a browser.

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, execSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), KEEP = path.join(ROOT, '.perf');
const args = process.argv.slice(2), flag = (name) => args.includes('--' + name);
const option = (name, or) => { const i = args.indexOf('--' + name); return i < 0 ? or : args[i + 1]; };
const RUNS = Math.max(1, +option('runs', 2) || 2), PARTS = option('only', 'load,build,draw,paint,cpu').split(','), wants = (part) => PARTS.includes(part);

/** Functions that are timed, by file. The label names the stage; time inside a nested stage counts only there. */
const STAGES = {
  'js/blueprints/house.js': { cottagePlan: 'plan' },
  'js/render/buildings/cottage.js': { buildCottage: 'geometry' },
  'js/render/models/world-models.js': { updateModels: 'house in frame' }, // per frame, what the house itself does on the processor
  'js/render/buildings/joints.js': { bakeJoints: 'shade' },
  'js/render/buildings/textures.js': { buildingMaterials: 'materials' },
  'js/render/buildings/painter.js': { paintPiece: 'sheet', hang: 'sheet together', normals: 'normal maps', paintIvy: 'ivy' },
  'js/render/buildings/straw.js': { paintStraw: 'straw' },
  'js/render/buildings/iron.js': { paintIron: 'iron' },
  'js/render/vfx/meadow.js': { dressMeadow: 'ground' },
};
/** The houses, and the views in which their drawing is measured. `without` lists what is left out in turn. */
const HOUSES = [
  { name: 'thatch', seed: 718, roof: 'thatch', storeys: '2', skin: 'stone', views: { whole: { zoom: 1, pitch: .62, at: [0, 2.4, 0], without: ['far', 'flat', 'solid', 'straw'] } } },
  { name: 'timber', seed: 718, roof: 'thatch', storeys: '2', skin: 'timber', views: { beams: { zoom: 2, pitch: .45, yaw: .6, at: [3, 2.6, .2], without: ['flat'] } } },
  { name: 'stone', seed: 1, roof: 'shingle', storeys: '1', skin: 'stone', views: { wall: { zoom: 3, pitch: .4, yaw: -2.1, at: [-2.7, 1.3, 0], without: ['flat'] }, room: { inside: true, zoom: 2.1, pitch: .6, yaw: 1.2, at: [0, .6, 0], without: ['flat'] } } },
];
/** Screens for the painted look: its cost follows the number of pixels. */
const SCREENS = [{ width: 1920, height: 1080 }, { width: 2560, height: 1440 }, { width: 3840, height: 2160 }];
const SIZE = { width: 1920, height: 1080 }, SMALL = { width: 960, height: 600 }; // the small one without a card; below 600 the renderer reduces its quality

// ---------------------------------------------------------------- in the page

/** Runs before the page's own scripts. Everything the measuring needs from the page is `window.__perf`. */
function probe() {
  const real = requestAnimationFrame.bind(window), now = () => performance.now(), round = (v) => Math.round(v * 1000) / 1000;
  const P = window.__perf = { blocks: [], errors: [] };
  try { localStorage.setItem('emberwake.fps.v1', 'off'); } catch { /* no storage on this page */ } // the panel times the card too, and only one can at a time
  const pause = (ms) => new Promise((done) => setTimeout(done, ms));

  // ---- stages: own time, without that of nested stages
  let stages = {}, calls = {}, lastStage = 0;
  const stack = [];
  P.stage = (label, f, self, args) => {
    const own = { nested: 0 }, t = now();
    stack.push(own);
    try { return f.apply(self, args); } finally {
      const ms = (lastStage = now()) - t;
      stack.pop();
      if (stack.length) stack.at(-1).nested += ms;
      stages[label] = (stages[label] || 0) + ms - own.nested;
      calls[label] = (calls[label] || 0) + 1;
    }
  };

  // ---- WebGL: how long calls hold up the page, and what is on the card
  const GL = WebGL2RenderingContext.prototype, KIND = {
    compileShader: 'compile', linkProgram: 'compile', getProgramParameter: 'compile', getProgramInfoLog: 'compile', getShaderInfoLog: 'compile', getShaderParameter: 'compile',
    texImage2D: 'upload', texSubImage2D: 'upload', texStorage2D: 'upload', texImage3D: 'upload', texSubImage3D: 'upload', generateMipmap: 'upload', bufferData: 'upload', bufferSubData: 'upload',
  };
  const textures = new Map();
  let gl = { compile: 0, upload: 0, programs: 0, bytes: 0 };
  const allocated = (g, target, w, h, format, levels) => {
    if (target !== g.TEXTURE_2D) return;
    const pixel = { [g.R8]: 1, [g.RG8]: 2, [g.RG]: 2, [g.RED]: 1, [g.RGBA16F]: 8, [g.R16F]: 2, [g.RG16F]: 4, [g.RGBA32F]: 16, [g.DEPTH_COMPONENT16]: 2 }[format] || 4;
    textures.set(g.getParameter(g.TEXTURE_BINDING_2D), { w, h, mb: w * h * pixel * (levels > 1 ? 4 / 3 : 1) / 2 ** 20 });
  };
  for (const [id, kind] of Object.entries(KIND)) {
    const own = GL[id];
    GL[id] = function (...a) {
      const t = now();
      try { return own.apply(this, a); } finally {
        gl[kind] += now() - t;
        if (id === 'linkProgram') gl.programs++;
        if (kind === 'upload') {
          const data = a.find((v) => ArrayBuffer.isView(v)), image = a.at(-1);
          gl.bytes += data ? data.byteLength : id.startsWith('tex') && image?.width ? image.width * image.height * 4 : 0;
        }
        if (id === 'texStorage2D') allocated(this, a[0], a[3], a[4], a[2], a[1]);
        if (id === 'texImage2D' && a[1] === 0) { if (a.length > 6) allocated(this, a[0], a[3], a[4], a[2], 1); else allocated(this, a[0], a[5]?.width || 1, a[5]?.height || 1, a[2], 1); }
      }
    };
  }
  const drop = GL.deleteTexture;
  GL.deleteTexture = function (t) { textures.delete(t); return drop.call(this, t); };
  const take = () => {
    const out = { stages: Object.fromEntries(Object.entries(stages).map(([k, v]) => [k, round(v)])), calls, gl: Object.fromEntries(Object.entries(gl).map(([k, v]) => [k, round(v)])) };
    stages = {}; calls = {}; gl = { compile: 0, upload: 0, programs: 0, bytes: 0 };
    return out;
  };
  const context = () => window.r.gl.getContext(), pixel = new Uint8Array(4);
  /** Wait for the card: reading a pixel back returns only after everything before it is done. */
  const sync = () => { const g = context(); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, pixel); };

  // ---- the frame loop: runs by itself while the page loads, and step by step afterwards
  let held = false, first = 0, clock = 0, offset = 0, frames = 0, queue = [];
  window.requestAnimationFrame = (f) => {
    if (held) return queue.push(f);
    return real((t) => {
      if (!first && window.house?.triangles) { sync(); first = now(); held = true; } // the first house is there: draw no more while waiting
      if (held) { queue.push(f); return; }
      offset ??= clock + 1000 / 60 - t; // after a pause the clock of the page goes on where it stood
      if (clock !== t + offset) { clock = t + offset; frames++; }
      f(clock);
    });
  };
  /** Draw one frame, by default of 1/60 s, by the clock of the page. Returns the time of its JavaScript. */
  const step = (length = 1000 / 60) => {
    const todo = queue; queue = [];
    clock += length;
    const t = now();
    for (const f of todo) f(clock);
    return now() - t;
  };
  /** The same at the pace of the screen, as the game does it. */
  const tick = (length) => new Promise((done) => real(() => done(step(length))));
  try { new PerformanceObserver((list) => { for (const e of list.getEntries()) P.blocks.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch { /* not supported */ }
  addEventListener('error', (e) => P.errors.push(e.message));
  addEventListener('unhandledrejection', (e) => P.errors.push(String(e.reason)));

  /** Wait until the first house stands and nothing has kept the page busy for a while. */
  P.loaded = async () => {
    const quiet = () => first && document.readyState === 'complete' && now() - Math.max(first, lastStage, ...performance.getEntriesByType('resource').map((e) => e.responseEnd)) > 900;
    let shaded = 0;
    while (!quiet() || !shaded) {
      if (first && !shaded) { await window.house.model.ready; shaded = now(); }
      if (P.errors.length || document.getElementById('startup')?.dataset.failed) throw new Error('The showroom failed: ' + (P.errors[0] || document.getElementById('startup').textContent.trim()));
      await pause(100);
    }
    const g = context(), info = g.getExtension('WEBGL_debug_renderer_info');
    clock = Math.max(clock, now());
    step(); sync(); // brings a late repaint to the card
    return { first: round(first), shaded: round(shaded), blocks: P.blocks.slice(), ...take(), card: info ? g.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown', timer: !!g.getExtension('EXT_disjoint_timer_query_webgl2'), lowPower: window.r.lowPower, isolated: crossOriginIsolated };
  };

  /** Wait until the page has saved its textures for the next visit, see keepsake.js. */
  P.saved = async () => {
    const asked = (ask) => new Promise((yes, no) => { ask.onsuccess = () => yes(ask.result); ask.onerror = () => no(ask.error); });
    for (let i = 0; i < 80; i++) {
      if ((await indexedDB.databases()).some((d) => d.name === 'emberwake.buildings')) {
        const base = await asked(indexedDB.open('emberwake.buildings'));
        const keys = base.objectStoreNames.length ? await asked(base.transaction('textures').objectStore('textures').getAllKeys()) : [];
        base.close();
        if (keys.some((k) => k.startsWith('print'))) return true;
      }
      await pause(100);
    }
    return false;
  };

  // ---- building
  /** A change of the ivy would find its shade already baked. */
  const change = (id) => { window.__baked.length = 0; document.getElementById(id).dispatchEvent(new Event('change')); };
  /** Put a house on the stage with one build, which is not measured. */
  P.choose = (h) => {
    Object.assign(window.__choice, h);
    change('house-ivy');
    for (let i = 0; i < 3; i++) step();
    sync(); take();
    for (const [id, value] of Object.entries(h)) if (String(document.getElementById(id === 'seed' ? 'houseSeed' : 'house-' + id).value) !== String(value)) throw new Error(`the showroom did not take ${id} ${value}`);
  };
  /** Run `begin`, then draw until the shade is there. A house that bakes elsewhere tells by a promise `model.ready`. */
  const finish = async (begin) => {
    take();
    const t = now();
    begin();
    const block = now() - t, js = step();
    sync();
    let frozen = now() - t;
    const built = frozen - block - js, ready = window.house.model.ready, all = take();
    if (ready?.then) {
      let done = false;
      ready.then(() => { done = true; }, (e) => { done = true; P.errors.push('shade: ' + e); });
      while (!done) { const ms = await tick(); if (ms > 50) frozen += ms; }
      await tick(); sync();
    }
    const complete = now() - t, later = take();
    // Ordinary frames were drawn meanwhile, so only what belongs to the shade is added.
    for (const [k, v] of Object.entries(later.stages)) if (k !== 'house in frame') all.stages[k] = round((all.stages[k] || 0) + v);
    for (const k of ['compile', 'programs']) all.gl[k] = round(all.gl[k] + later.gl[k]);
    return { frozen: round(frozen), complete: round(complete), ready: !!ready?.then, frame: round(js + built), wait: round(built), ...all };
  };
  /** The same house again, by a slider that leaves the ground alone. */
  P.rebuild = () => finish(() => change('house-ivy'));
  const look = (on) => { const box = [...document.querySelectorAll('#house label')].find((l) => l.textContent.includes('Look inside')).querySelector('input'); if (box.checked !== on) box.click(); };
  /** The first look inside builds and bakes the inside in the next frame. */
  P.enter = () => finish(() => look(true));
  P.settle = async (inside) => { look(inside); for (let i = 0; i < 8; i++) await tick(100); take(); }; // the page allows 0.1 s per frame at most
  /** What was built, so that a gain from doing less shows. */
  P.print = () => {
    const { model } = window.house, map = [];
    model.group.traverse((o) => { const j = o.material?.joints; if (j && !map.includes(j)) map.push(j); });
    let hash = 2166136261, sum = 0, n = 0;
    for (const { image } of map) for (const v of image?.data || []) { hash = Math.imul(hash ^ v, 16777619) >>> 0; sum += v; n++; }
    return { triangles: model.triangles, far: model.farTriangles, shadow: model.shadowTriangles, map: map.map((m) => `${m.image.width}x${m.image.height}`).join('+') || 'none', hash: n ? hash.toString(16) : 'on card', mean: n ? round(sum / n) : null };
  };

  // ---- drawing
  let timer, open = null, timing = null;
  const begin = (kind) => { if (!timing) return; const g = context(), q = g.createQuery(); g.beginQuery(timer.TIME_ELAPSED_EXT, q); open = kind; timing.push([kind, q]); };
  const end = () => { if (open) { context().endQuery(timer.TIME_ELAPSED_EXT); open = null; } };
  function wrapPasses() {
    if (timer !== undefined) return;
    timer = context().getExtension('EXT_disjoint_timer_query_webgl2');
    const { r } = window, shadow = r.gl.shadowMap, drawShadow = shadow.render, aa = r.postAA, drawAA = aa.render, brush = r.paint, drawPaint = brush.render, frame = r.frame;
    // Only one query can run at a time, so the passes are timed one after another.
    r.frame = function (...a) { begin('scene'); try { return frame.apply(this, a); } finally { end(); } };
    shadow.render = function (...a) { end(); begin('shadow'); try { return drawShadow.apply(this, a); } finally { end(); begin('scene'); } };
    brush.render = function (...a) { end(); begin('painting'); try { return drawPaint.apply(this, a); } finally { end(); begin('scene'); } };
    aa.render = function (...a) { end(); begin('smoothing'); try { return drawAA.apply(this, a); } finally { end(); begin('scene'); } };
  }
  let home;
  /** Times on the card for each pass, from the queries of several frames; `null` if its clock was interrupted. */
  const readTimes = async (sets, kinds) => {
    const g = context(), last = sets.at(-1).at(-1)[1];
    for (let i = 0; i < 500 && !g.getQueryParameter(last, g.QUERY_RESULT_AVAILABLE); i++) await pause(4);
    const good = !g.getParameter(timer.GPU_DISJOINT_EXT), sums = sets.map((set) => Object.fromEntries(kinds.map((kind) => [kind, good ? set.filter(([k]) => k === kind).reduce((sum, [, q]) => sum + g.getQueryParameter(q, g.QUERY_RESULT) / 1e6, 0) : 0])));
    for (const set of sets) for (const [, q] of set) g.deleteQuery(q);
    return good ? sums : null;
  };
  const kindOf = (m) => /^building-(\w+)/.exec(m.customProgramCacheKey?.() || '')?.[1] || 'glow';
  const middle = (list) => { const s = [...list].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };
  /** Draw one view of the house in several variants, in turns, so that a change of the card's clock hits all alike. */
  P.draw = async (view, { rounds, frames }) => {
    const { r, house } = window, { model } = house, zoom = document.querySelector('nav input'), { cam } = r, THREE = await import('three');
    wrapPasses();
    home ||= { x: cam.x, y: cam.y, yaw: cam.yaw, pitch: cam.pitch };
    zoom.value = Math.log2(view.zoom); cam.pitch = view.pitch; cam.yaw = home.yaw + (view.yaw || 0);
    const back = view.at[1] / Math.tan(cam.pitch); // the camera aims at the ground, so step back until the line of sight meets the point
    cam.x = home.x + view.at[0] - Math.sin(cam.yaw) * back; cam.y = home.y + view.at[2] - Math.cos(cam.yaw) * back;
    const meshes = [], flat = new THREE.MeshBasicMaterial({ color: 0xcfc8bd });
    model.group.traverse((o) => { if (o.isMesh && o.geometry.index) meshes.push(o); });
    const hide = (kind) => { const list = meshes.filter((m) => m.visible && kindOf(m.material) === kind); for (const m of list) m.visible = false; return () => { for (const m of list) m.visible = true; }; };
    const variants = {
      full: () => () => {},
      none: () => { model.group.visible = false; return () => { model.group.visible = true; }; },
      far: () => { model.recede(true); return () => model.recede(false); },
      flat: () => { const list = meshes.filter((m) => kindOf(m.material) === 'solid').map((m) => [m, m.material]); for (const [m] of list) m.material = flat; return () => { for (const [m, own] of list) m.material = own; }; },
    };
    for (let i = 0; i < 20; i++) await tick(100); // until the camera rests
    const out = {}, names = ['full', 'none', ...view.without];
    let lost = 0;
    for (let n = 0; n < rounds; n++) for (const name of names) {
      const undo = (variants[name] || (() => hide(name)))(), js = [], sets = [];
      for (let i = 0; i < 3; i++) { r.gl.shadowMap.needsUpdate = true; await tick(); }
      take();
      for (let i = 0; i < frames; i++) {
        r.gl.shadowMap.needsUpdate = true; // the page draws it only when something moves; here it is wanted in every frame
        if (timer) timing = [];
        js.push(await tick());
        if (timing) { sets.push(timing); timing = null; }
      }
      const { calls, triangles } = r.gl.info.render, own = take().stages['house in frame'] / frames;
      undo();
      const value = { js: middle(js), house: own, calls, triangles };
      if (timer) {
        const kinds = ['scene', 'shadow', 'smoothing'], times = await readTimes(sets, kinds);
        if (!times) lost++;
        else for (const kind of kinds) value[kind] = middle(times.map((x) => x[kind]));
      }
      (out[name] ||= []).push(Object.fromEntries(Object.entries(value).map(([k, v]) => [k, v === null ? null : round(v)])));
    }
    flat.dispose();
    for (let i = 0; i < 2; i++) await tick(); // the picture is taken of the whole house
    return { variants: out, lost, card: !!timer };
  };
  /** Draw the game view with the painted look and without it, in turns. `soft`: there is no card, so wait for each frame and time all of it. */
  P.paint = async (size, { rounds, frames, soft }) => {
    const { r } = window, zoom = document.querySelector('nav input');
    wrapPasses();
    zoom.value = 1;
    for (let i = 0; i < 100 && r.gl.domElement.width !== size.width; i++) await tick(100);
    if (r.gl.domElement.width !== size.width) throw new Error(`the canvas did not become ${size.width} wide`);
    for (let i = 0; i < (soft ? 2 : 20); i++) await tick(100); // until the camera rests
    const out = { on: [], off: [] }, kinds = ['scene', 'shadow', 'painting', 'smoothing'], saved = r.paint.enabled, share = r.paint.gradeShare;
    let lost = 0;
    try {
      for (let n = 0; n < rounds; n++) for (const name of n % 2 ? ['off', 'on'] : ['on', 'off']) {
        r.paint.enabled = name === 'on';
        r.paint.gradeShare = name === 'on' ? share : 0; // without the painted look the colours of the biome would have a pass of their own
        const js = [], sets = [], whole = [];
        for (let i = 0; i < (soft ? 1 : 3); i++) await tick();
        if (soft) sync();
        for (let i = 0; i < frames; i++) {
          if (timer && !soft) timing = [];
          const t = now(); // without a card only
          js.push(soft ? step() : await tick());
          if (soft) { sync(); whole.push(now() - t); }
          if (timing) { sets.push(timing); timing = null; }
        }
        const value = { js: middle(js) };
        if (soft) value.total = middle(whole);
        else if (timer) {
          const times = await readTimes(sets, kinds);
          if (!times) lost++;
          else { for (const kind of kinds) value[kind] = middle(times.map((x) => x[kind])); value.total = middle(times.map((x) => kinds.reduce((sum, k) => sum + x[k], 0))); }
        }
        out[name].push(Object.fromEntries(Object.entries(value).map(([k, v]) => [k, round(v)])));
      }
    } finally { r.paint.enabled = saved; r.paint.gradeShare = share; }
    take();
    return { ...out, lost, timed: soft || !!timer };
  };
  P.home = () => { Object.assign(window.r.cam, home); }; // later houses start from here again
  P.frames = async (n) => { for (let i = 0; i < n; i++) await tick(); };
  /** Let the page run by itself for a while, as for a player, with the house or without. Returns the frames per second. */
  P.play = async (ms, on) => {
    const { group } = window.house.model, todo = queue, t = now();
    group.visible = on; queue = []; frames = 0; offset = null; held = false;
    for (const f of todo) requestAnimationFrame(f);
    await pause(ms);
    held = true;
    const rate = frames / (now() - t) * 1000;
    while (queue.length < todo.length) await pause(5);
    group.visible = true; take();
    return round(rate);
  };
  P.memory = () => ({ textures: [...textures.values()].map((t) => ({ ...t, mb: round(t.mb) })).sort((a, b) => b.mb - a.mb), programs: window.r.gl.info.programs.length, geometries: window.r.gl.info.memory.geometries });
}

// ---------------------------------------------------------------- server and browser

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const warnings = new Set();
/** The showroom keeps its renderer, house and choices to itself, and the kit its last maps. These lines let the probe reach them. */
const REACH = {
  'vfx-showroom.html': ['const query = new URLSearchParams', 'window.r = r; window.house = house; const query = new URLSearchParams'],
  'js/render/buildings/kit.js': ['const baked = [];', 'const baked = globalThis.__baked = [];'],
  'js/render/buildings/showroom.js': ['const choice = defaults();', 'const choice = window.__choice = defaults();'],
};
function instrument(rel, text) {
  if (REACH[rel]) {
    if (!text.includes(REACH[rel][0])) throw new Error(`${rel} has changed: "${REACH[rel][0]}" is gone, update REACH`);
    return text.replace(...REACH[rel]); // on one line, so that line numbers stay
  }
  for (const [name, label] of Object.entries(STAGES[rel] || {})) {
    const head = new RegExp(`^(export )?function ${name}\\(`, 'm'), found = head.exec(text);
    if (!found) { warnings.add(`${name}() is no longer in ${rel}, so the stage "${label}" is not timed. Update STAGES.`); continue; }
    text = text.replace(head, `function ${name}__real(`) + `\n${found[1] || ''}function ${name}(...a) { return globalThis.__perf ? __perf.stage('${label}',${name}__real,this,a) : ${name}__real.apply(this,a); }`;
  }
  return text;
}
function serve() {
  const server = http.createServer((ask, answer) => {
    const rel = path.posix.normalize(decodeURIComponent(ask.url.split('?')[0])).slice(1), file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT + path.sep)) { answer.writeHead(403); return answer.end(); }
    fs.readFile(file, (error, data) => {
      if (error) { answer.writeHead(404); return answer.end(); }
      try { if (REACH[rel] || STAGES[rel]) data = instrument(rel, data.toString()); } catch (e) { warnings.add(e.message); answer.writeHead(500); return answer.end(); }
      // An isolated page gets a clock of 5 microseconds instead of 100.
      answer.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' });
      answer.end(data);
    });
  }).listen(0, '127.0.0.1');
  return new Promise((done) => server.on('listening', () => done(server)));
}

/** Processor time of processes so far, in seconds, by the system: the counter of the browser stands still for long spells. */
function processorTime(ids) {
  try {
    if (process.platform === 'win32') {
      const text = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Get-Process -Id ${ids.join(',')} -ErrorAction SilentlyContinue | ForEach-Object { '' + $_.Id + ' ' + [long]$_.TotalProcessorTime.TotalMilliseconds }; '0 ' + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()`], { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
      return new Map(text.trim().split(/\s*\n\s*/).map((l) => { const [id, ms] = l.split(' '); return [+id, ms / 1000]; }));
    }
    if (process.platform === 'linux') return new Map([[0, Date.now() / 1000], ...ids.map((id) => { const v = fs.readFileSync(`/proc/${id}/stat`, 'utf8').split(') ')[1].split(' '); return [id, (+v[11] + +v[12]) / 100]; })]);
  } catch { /* no numbers then */ }
  return null;
}
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const pictures = {}; // of every view that was drawn
let live = null; // the browser that is open now
async function launch(address, { software, headed }) {
  const size = software ? SMALL : SIZE;
  const exe = [process.env.CHROME,
    'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean).find((p) => fs.existsSync(p));
  if (!exe) throw new Error('No Chrome, Chromium or Edge found. Set CHROME=/path/to/browser.');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'emberwake-perf-'));
  const child = spawn(exe, [...(headed ? [] : ['--headless=new']), '--remote-debugging-port=0', '--user-data-dir=' + profile, `--window-size=${size.width},${size.height}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--mute-audio',
    '--disable-gpu-shader-disk-cache', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    ...(software ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--force_high_performance_gpu', '--ignore-gpu-blocklist']), 'about:blank'], { stdio: 'ignore' });
  let ws;
  const close = async () => {
    live = null;
    try { ws?.send(JSON.stringify({ id: 0, method: 'Browser.close' })); } catch { /* already gone */ }
    for (let i = 0; i < 20 && child.exitCode === null; i++) await wait(100);
    child.kill();
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* the system clears it */ }
  };
  live = { close };
  let port, where;
  for (let i = 0; i < 100 && !where; i++) { try { [port, where] = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n'); } catch { /* not yet */ } if (!where) await wait(100); }
  if (!where) throw new Error('The browser did not start.');
  ws = new WebSocket(`ws://127.0.0.1:${port}${where.trim()}`);
  await new Promise((done, fail) => { ws.onopen = done; ws.onerror = () => fail(new Error('No connection to the browser.')); });
  let id = 0, session;
  const pending = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data), p = pending.get(d.id); if (p) { pending.delete(d.id); if (d.error) p[1](new Error(d.error.message)); else p[0](d.result); } };
  ws.onclose = () => { for (const p of pending.values()) p[1](new Error('The browser closed.')); };
  const call = (method, params = {}, sessionId = session) => new Promise((done, fail) => { pending.set(++id, [done, fail]); ws.send(JSON.stringify({ id, method, params, sessionId: sessionId || undefined })); });
  const { targetInfos } = await call('Target.getTargets'), { targetId } = targetInfos.find((t) => t.type === 'page');
  const { product } = await call('Browser.getVersion');
  session = (await call('Target.attachToTarget', { targetId, flatten: true })).sessionId;
  await call('Page.enable');
  await call('Emulation.setDeviceMetricsOverride', { ...size, deviceScaleFactor: 1, mobile: false });
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `(${probe})()` });
  const run = async (f, ...a) => { // `f` is the name of a function of __perf
    const { result, exceptionDetails } = await call('Runtime.evaluate', { expression: `Promise.resolve(__perf.${f}(${a.map((v) => JSON.stringify(v)).join(',')})).then(v=>JSON.stringify(v))`, awaitPromise: true });
    if (exceptionDetails) throw new Error(`${f}: ${exceptionDetails.exception?.description || exceptionDetails.text}`);
    return result.value === undefined ? undefined : JSON.parse(result.value);
  };
  const processor = async () => { // all threads of the page and of the process that talks to the card; `at` is the time of the reading
    const { processInfo } = await call('SystemInfo.getProcessInfo', {}, null), of = (type) => processInfo.filter((p) => p.type === type).map((p) => p.id);
    const time = processorTime([...of('renderer'), ...of('GPU')]), sum = (type) => time ? of(type).reduce((n, id) => n + (time.get(id) || 0), 0) : null;
    return { page: sum('renderer'), card: sum('GPU'), at: time?.get(0) };
  };
  const card = async () => (await call('Runtime.evaluate', { expression: `{ const g = document.createElement('canvas').getContext('webgl2',{powerPreference:'high-performance'}), i = g?.getExtension('WEBGL_debug_renderer_info'); g ? g.getParameter(i ? i.UNMASKED_RENDERER_WEBGL : g.RENDERER) : ''; }` })).result.value;
  return { call, run, close, processor, card, product, open: () => call('Page.navigate', { url: address }) };
}

// ---------------------------------------------------------------- numbers

const middle = (list) => { const s = list.filter((v) => v != null).sort((a, b) => a - b); return s.length ? s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2 : null; };
/** The middle of several runs, and how far apart they are. */
const stat = (list) => { const s = list.filter((v) => v != null); return s.length ? { v: middle(s), spread: Math.max(...s) - Math.min(...s) } : null; };
const stagesOf = (rows) => Object.fromEntries([...new Set(rows.flatMap((x) => Object.keys(x.stages)))].map((k) => [k, stat(rows.map((x) => x.stages[k] || 0))]));
const glOf = (rows) => Object.fromEntries(['compile', 'upload', 'programs', 'bytes'].map((k) => [k, stat(rows.map((x) => x.gl[k]))]));

/** Self time by function from a profile of the page, in ms, with the hottest lines of each. */
function hotSpots({ profile }) {
  const own = new Map(), found = new Map(), byId = new Map(profile.nodes.map((n) => [n.id, n]));
  profile.samples.forEach((id, i) => own.set(id, (own.get(id) || 0) + profile.timeDeltas[i] / 1000));
  let total = 0;
  for (const [id, ms] of own) {
    const n = byId.get(id), { functionName, url, lineNumber } = n.callFrame, file = url.split('?')[0].split('/').slice(3).join('/');
    if (functionName === '(idle)' || functionName === '(program)' || functionName === '(root)' || !url && functionName === '__perf') continue;
    total += ms;
    const at = file.startsWith('vendor/three') ? 'three.js' : !file ? `${functionName || 'browser'} [browser]` : `${functionName.replace('__real', '') || 'anonymous'} ${file.replace('js/render/', '')}:${lineNumber + 1}`;
    const f = found.get(at) || { at, ms: 0, lines: {} };
    f.ms += ms;
    const ticks = (n.positionTicks || []).reduce((s, t) => s + t.ticks, 0);
    if (file && at !== 'three.js') for (const t of n.positionTicks || []) f.lines[t.line] = (f.lines[t.line] || 0) + ms * t.ticks / ticks;
    found.set(at, f);
  }
  const top = [...found.values()].sort((a, b) => b.ms - a.ms).slice(0, 25).map((f) => ({ at: f.at, ms: Math.round(f.ms * 10) / 10, share: f.ms / total, lines: Object.entries(f.lines).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([l, ms]) => [+l, Math.round(ms / f.ms * 100)]) }));
  return { total: Math.round(total), top };
}

// ---------------------------------------------------------------- measuring

async function measure() {
  const started = Date.now(), server = await serve(), git = (c) => { try { return execSync('git ' + c, { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };
  const h = HOUSES[0], address = `http://127.0.0.1:${server.address().port}/vfx-showroom.html?biome=meadow&ground=flat&effect=cottage&house=${h.seed}-${h.roof}-50-45-60-${h.storeys}${option('query') ? '&' + option('query') : ''}`;
  let headed = flag('headed'), software = flag('software');
  const say = (text) => { if (flag('verbose')) process.stderr.write(`${((Date.now() - started) / 1000).toFixed(1)} s  ${text}\n`); };
  const result = { env: { date: new Date().toISOString().slice(0, 16).replace('T', ' '), commit: git('rev-parse --short HEAD') + (git('status --porcelain -- js vendor img vfx-showroom.html') ? '+changes' : ''), cpu: os.cpus()[0].model.trim(), query: option('query') || '' } };
  const isSoftware = (card) => /swiftshader|llvmpipe|softpipe|basic render/i.test(card);
  try {
    // Some systems give a hidden browser no card, so try with a window next. If there is no card at all, use none.
    const start = async () => {
      let page;
      for (;;) {
        try { page = await launch(address, { software, headed }); } catch (e) { if (software || !headed || flag('headed')) throw e; await live?.close(); software = true; headed = false; continue; }
        const card = await page.card();
        if (software || card && !isSoftware(card)) break;
        await page.close();
        if (headed) { software = true; headed = false; } else headed = true;
      }
      if (software && !flag('software')) warnings.add('NO GRAPHICS CARD found. The numbers for shaders say nothing about a card.');
      await page.open();
      const load = await page.run('loaded');
      load.cpu = await page.processor();
      return { page, load };
    };

    // ---- first loads, each in a new browser with an empty profile. The last one stays open.
    const loads = [];
    let page;
    for (let i = 0; i < (wants('load') ? RUNS : 1); i++) {
      say(`first load ${i + 1}`);
      await page?.close();
      const next = await start();
      page = next.page; loads.push(next.load);
    }
    const [{ card, timer, lowPower, isolated }] = loads, soft = isSoftware(card);
    Object.assign(result.env, { browser: page.product.replace('Headless', '') + (headed ? '' : ' without a window'), card, timer, size: Object.values(software ? SMALL : SIZE).join('x') });
    if (/Radeon\(TM\) Graphics|Intel.*(UHD|Iris|HD Graphics)/i.test(card)) warnings.add('Drawn by the BUILT-IN card, not by a separate one.');
    if (lowPower) warnings.add('The renderer chose its reduced quality, so this is not the picture that players see.');
    if (!isolated) warnings.add('The page is not isolated, so its clock is coarse.');
    if (wants('load')) result.load = {
      first: stat(loads.map((l) => l.first)), shaded: stat(loads.map((l) => l.shaded)), longest: stat(loads.map((l) => Math.max(0, ...l.blocks.map((b) => b[1])))), blocked: stat(loads.map((l) => l.blocks.reduce((n, b) => n + b[1], 0))),
      stages: stagesOf(loads), gl: glOf(loads), cpu: { page: stat(loads.map((l) => l.cpu.page)), card: stat(loads.map((l) => l.cpu.card)) }, blocks: loads.at(-1).blocks,
    };

    // ---- the second visit, in the browser that stays open
    if (wants('load')) {
      say('second visit');
      if (await page.run('saved')) {
        const rows = [];
        for (let i = 0; i < RUNS; i++) { await page.open(); rows.push(await page.run('loaded')); }
        result.load.again = { first: stat(rows.map((l) => l.first)), shaded: stat(rows.map((l) => l.shaded)), longest: stat(rows.map((l) => Math.max(0, ...l.blocks.map((b) => b[1])))) };
      } else warnings.add('The textures were not saved for a second visit.');
    }

    // ---- houses, one after another in the same page. All are built before any is drawn: drawing leaves shaders behind,
    // which would make a run with `--only build` differ from a full one.
    await page.call('Runtime.evaluate', { expression: `document.head.append(Object.assign(document.createElement('style'),{textContent:'body>*:not(canvas):not(:has(canvas)){visibility:hidden!important}'}))` });
    const drawing = { rounds: 4, frames: 10 };
    let standing;
    const put = async ({ name, views, ...choice }) => { if (standing !== name) await page.run('choose', choice); standing = name; };
    if (wants('build')) for (const h of HOUSES) {
      const { name } = h;
      say(`build ${name}`);
      await put(h);
      const shell = [], inside = [], before = await page.processor();
      for (let i = 0; i < RUNS; i++) {
        shell.push(await page.run('rebuild'));
        inside.push(await page.run('enter'));
        await page.run('settle', false);
      }
      const after = await page.processor(), sum = (rows) => ({ frozen: stat(rows.map((x) => x.frozen)), complete: stat(rows.map((x) => x.complete)), frame: stat(rows.map((x) => x.frame)), wait: stat(rows.map((x) => x.wait)), stages: stagesOf(rows), gl: glOf(rows) });
      ((result.build ||= {})[name] = { shell: sum(shell), inside: sum(inside), cpu: { page: before.page == null ? null : (after.page - before.page) / RUNS, card: before.card == null ? null : (after.card - before.card) / RUNS } });
      if (!shell[0].stages.shade && !shell[0].ready) warnings.add('The house has no promise `ready`, and its shade was not baked on the page: "complete" does not include it.');
      (result.built ||= {})[name] = await page.run('print');
    }
    if (wants('draw') && soft) warnings.add('Drawing is not measured: without a card it would load every core and say nothing about a card.');
    if (wants('draw') && !soft) for (const h of [...HOUSES].reverse()) { // the last one still stands
      const { name, views } = h;
      say(`draw ${name}`);
      await put(h);
      for (const [view, { inside, ...look }] of Object.entries(views)) {
        if (inside) await page.run('settle', true);
        const { variants, lost, card: timed } = await page.run('draw', look, drawing);
        pictures[view] = Buffer.from((await page.call('Page.captureScreenshot', { format: 'png' })).data, 'base64');
        await page.run('home');
        if (inside) await page.run('settle', false);
        if (lost) warnings.add(`${view}: the card's clock was interrupted in ${lost} blocks; they are left out.`);
        const cost = (key, a, b) => stat(variants[a].map((x, i) => x[key] == null || variants[b][i][key] == null ? null : x[key] - variants[b][i][key]));
        const pass = (key, v = 'full') => stat(variants[v].map((x) => x[key])), last = (v) => variants[v].at(-1);
        (result.draw ||= {})[view] = {
          house: name, timed, scene: pass('scene'), shadow: pass('shadow'), smoothing: pass('smoothing'), js: pass('js'), own: pass('house'),
          net: cost('scene', 'full', 'none'), netShadow: cost('shadow', 'full', 'none'), netJs: cost('js', 'full', 'none'),
          ...(variants.far && { far: cost('scene', 'far', 'none') }), ...(variants.flat && { shader: cost('scene', 'full', 'flat') }),
          layers: Object.fromEntries(look.without.filter((k) => !['far', 'flat'].includes(k)).map((k) => [k, cost('scene', 'full', k)])),
          calls: last('full').calls - last('none').calls, triangles: last('full').triangles - last('none').triangles, allCalls: last('full').calls, allTriangles: last('full').triangles,
        };
      }
    }
    if (result.draw) { // the last house still stands: what a player's machine has to do, in percent of one core
      say('as played');
      const load = async (on) => { const run = page.run('play', 3500, on); await wait(300); const a = await page.processor(); await wait(1500); const b = await page.processor(), share = (k) => a[k] == null || b[k] == null ? null : (b[k] - a[k]) / (b.at - a.at) * 100; return { rate: await run, page: share('page'), card: share('card') }; };
      result.play = { with: await load(true), without: await load(false) };
    }
    if (wants('paint') && soft && !flag('software')) warnings.add('The painted look is not measured without a card. `--software --only paint` compares it on the processor.');
    else if (wants('paint')) {
      const resize = (size) => page.call('Emulation.setDeviceMetricsOverride', { ...size, deviceScaleFactor: 1, mobile: false });
      for (const size of soft ? [SMALL] : SCREENS) {
        const name = `${size.width}x${size.height}`;
        say(`painted look ${name}`);
        await resize(size);
        const { on, off, lost, timed } = await page.run('paint', size, soft ? { rounds: 4, frames: 3, soft } : { rounds: 6, frames: 10 });
        if (lost) warnings.add(`painted look ${name}: the card's clock was interrupted in ${lost} blocks; they are left out.`);
        const of = (rows, key) => stat(rows.map((x) => x[key]));
        (result.paint ||= {})[name] = { timed, soft, filter: of(on, 'painting'), with: of(on, 'total'), without: of(off, 'total'), jsWith: of(on, 'js'), jsWithout: of(off, 'js'),
          extra: stat(on.map((x, i) => x.total == null || off[i].total == null ? null : x.total - off[i].total)) };
      }
      await resize(software ? SMALL : SIZE);
      await page.run('frames', 3);
    }
    if (result.draw) result.draw = Object.fromEntries(HOUSES.flatMap((h) => Object.keys(h.views)).map((v) => [v, result.draw[v]]));
    await page.call('HeapProfiler.collectGarbage');
    result.memory = { ...await page.run('memory'), heap: (await page.call('Runtime.getHeapUsage')).usedSize / 2 ** 20 };
    await page.close();

    // ---- which functions: apart from the timings, because the profiler slows the page down
    if (wants('cpu')) {
      say('profile');
      page = await launch(address, { software, headed });
      await page.call('Profiler.enable'); await page.call('Profiler.setSamplingInterval', { interval: 250 });
      const profile = async (f) => { await page.call('Profiler.start'); await f(); return hotSpots(await page.call('Profiler.stop')); };
      result.cpu = {};
      await page.open();
      for (let i = 0; i < 200; i++) { const { result: there } = await page.call('Runtime.evaluate', { expression: 'typeof __perf' }); if (there.value === 'object') break; await wait(5); }
      result.cpu.load = await profile(() => page.run('loaded'));
      result.cpu.build = await profile(async () => { await page.run('rebuild'); await page.run('enter'); });
      await page.run('settle', false);
      if (!soft) result.cpu.frame = await profile(() => page.run('frames', 120));
      await page.close();
    }
  } finally { await live?.close(); server.close(); }
  result.env.seconds = Math.round((Date.now() - started) / 1000);
  result.warnings = [...warnings];
  return result;
}

// ---------------------------------------------------------------- report

const num = (v) => v == null ? 'n/a' : Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2);
const show = (s, noise) => s ? num(s.v) + (noise ? ' ±' + num(s.spread / 2) : '') : 'n/a';
const table = (rows) => { const wide = rows[0].map((_, i) => Math.max(...rows.map((x) => String(x[i] ?? '').length))); return rows.map((x) => '  ' + x.map((c, i) => i ? String(c ?? '').padStart(wide[i]) : String(c).padEnd(wide[0])).join('  ').trimEnd()).join('\n'); };
const list = (stages, least = 1) => Object.entries(stages).filter(([, s]) => s.v >= least).sort((a, b) => b[1].v - a[1].v).map(([k, s]) => `${k} ${num(s.v)}`).join(', ');
const spots = ({ total, top }, n) => top.slice(0, n).map((f) => `  ${(f.share * 100).toFixed(0).padStart(3)}%  ${f.at}`).join('\n');

function report(x) {
  const e = x.env, out = [`BUILDINGS  ${e.date}  ${e.commit}  ${e.seconds} s${e.query ? '  ' + e.query : ''}`, `${e.card}; ${e.cpu}; ${e.browser}; ${e.size}`, ...x.warnings.map((w) => '! ' + w), 'Milliseconds, middle of the runs, ± half the spread.'];
  if (x.load) {
    const { first, shaded, longest, blocked, stages, gl, cpu } = x.load;
    out.push('', `FIRST LOAD  picture after ${show(first, 1)}, ${shaded ? `shade after ${show(shaded)}, ` : ''}longest block ${show(longest)}, blocked in all ${show(blocked)}`, `  page: ${list(stages, 5)}`,
      `  WebGL calls: compile ${show(gl.compile)} (${gl.programs.v} programs), upload ${show(gl.upload)} (${(gl.bytes.v / 2 ** 20).toFixed(0)} MB)`, `  processor time: page ${show(cpu.page)} s, GPU process ${show(cpu.card)} s`);
    if (x.load.again) out.push(`SECOND VISIT  picture after ${show(x.load.again.first, 1)}, shade after ${show(x.load.again.shaded)}, longest block ${show(x.load.again.longest)}`);
  }
  if (x.build) {
    const rows = [['', 'complete', 'frozen', 'shade', 'geometry', 'first frame', 'of it compile', 'upload', 'programs']];
    for (const part of ['shell', 'inside']) for (const [name, b] of Object.entries(x.build)) {
      const s = b[part], geometry = (s.stages.geometry?.v || 0) + (s.stages.plan?.v || 0), late = (s.stages['house in frame']?.v || 0);
      // The inside is built in the frame itself, so its stages are taken out of that frame.
      rows.push([part === 'shell' ? name : name + ', inside', show(s.complete, 1), show(s.frozen), show(s.stages.shade), num(part === 'shell' ? geometry : late), num(part === 'shell' ? s.frame.v : s.frame.v - late - (s.stages.shade?.v || 0)), show(s.gl.compile), show(s.gl.upload), s.gl.programs.v]);
    }
    out.push('', 'BUILD AGAIN  (ground unchanged; inside = first look inside)', table(rows));
  }
  if (x.draw) {
    const rows = [['', 'house', 'its shadow', 'far model', 'solid shader', 'whole scene', 'smoothing', 'js', 'js of house', 'calls', 'triangles']];
    for (const [view, d] of Object.entries(x.draw)) rows.push([`${view} (${d.house})`, show(d.net, 1), show(d.netShadow), d.far ? show(d.far) : '-', d.shader ? show(d.shader) : '-', show(d.scene), show(d.smoothing), show(d.js), show(d.own), `${d.calls}/${d.allCalls}`, `${d.triangles}/${d.allTriangles}`]);
    out.push('', 'DRAWING  (time on the card per frame; house = scene with it minus scene without it)', table(rows));
    if (x.play) out.push(`  as played, percent of one core: ${Object.entries(x.play).map(([k, p]) => `${k} house page ${num(p.page)}, GPU process ${num(p.card)}, ${p.rate.toFixed(0)} frames/s`).join('; ')}`);
    if (!Object.values(x.draw)[0].timed) out.push('  This browser has no timer for the card.');
  }
  if (x.paint) {
    const all = Object.entries(x.paint), { soft, timed } = all[0][1];
    out.push('', `PAINTED LOOK  (${soft ? 'whole frame on the processor; says nothing about a card' : 'time on the card per frame'}; at 60 frames/s a frame has 16.7)`,
      table([['', 'with', 'without', 'extra', 'extra %', 'filter alone', 'js with', 'js without'], ...all.map(([name, p]) => [name, show(p.with, 1), show(p.without, 1), show(p.extra, 1), p.extra && p.without?.v ? `${(p.extra.v / p.without.v * 100).toFixed(0)}%` : 'n/a', show(p.filter), show(p.jsWith), show(p.jsWithout)])]));
    if (!timed) out.push('  This browser has no timer for the card.');
  }
  if (x.cpu) out.push('', `HOT SPOTS  build and first look inside, ${HOUSES[0].name}`, spots(x.cpu.build, 6), '  first load', spots(x.cpu.load, 6));
  const { textures, programs, geometries, heap } = x.memory;
  out.push('', `MEMORY  textures ${textures.reduce((n, t) => n + t.mb, 0).toFixed(0)} MB in ${textures.length}, programs ${programs}, geometries ${geometries}, JS heap ${heap.toFixed(0)} MB`);
  if (x.built) out.push(`BUILT  ${Object.entries(x.built).map(([n, b]) => `${n} ${b.triangles} tris, map ${b.map} #${b.hash}`).join('; ')}`);
  return out.join('\n');
}

/** Everything that can be compared, by name: [value, spread, smallest change that counts]. */
function flatten(x) {
  const out = {}, put = (name, s, least) => { if (s) out[name] = [s.v, s.spread, least]; };
  if (x.load) { for (const k of ['first', 'shaded', 'longest', 'blocked']) put('load ' + k, x.load[k], 30); for (const k of ['first', 'shaded', 'longest']) put('second visit ' + k, x.load.again?.[k], 30); for (const [k, s] of Object.entries(x.load.stages)) put('load ' + k, s, 15); put('load compile', x.load.gl.compile, 15); put('load upload', x.load.gl.upload, 15); put('load cpu s page', x.load.cpu.page, .3); put('load cpu s GPU process', x.load.cpu.card, .3); }
  for (const [name, b] of Object.entries(x.build || {})) for (const part of ['shell', 'inside']) { const s = b[part], at = `${name} ${part} `; for (const k of part === 'shell' ? ['complete', 'frozen', 'frame'] : ['complete', 'frozen']) put(at + k, s[k], 5); for (const [k, v] of Object.entries(s.stages)) if (part === 'inside' || k !== 'house in frame') put(at + k, v, 3); put(at + 'compile', s.gl.compile, 3); put(at + 'upload', s.gl.upload, 3); put(at + 'programs', s.gl.programs, .5); }
  for (const [view, d] of Object.entries(x.draw || {})) { for (const [k, name] of Object.entries({ net: 'house', netShadow: 'its shadow', far: 'far model', shader: 'solid shader', scene: 'whole scene' })) put(`${view} ${name}`, d[k], .03); put(`${view} js`, d.js, .15); put(`${view} js of house`, d.own, .02); put(`${view} calls`, { v: d.calls, spread: 0 }, .5); }
  for (const [size, p] of Object.entries(x.paint || {})) for (const [k, name] of Object.entries({ with: 'with', without: 'without', extra: 'extra', filter: 'filter alone' })) put(`painted look ${size} ${name}`, p[k], .05);
  if (x.play) { put('as played page %', { v: x.play.with.page, spread: 0 }, 3); put('as played GPU process %', { v: x.play.with.card, spread: 0 }, 3); }
  put('textures MB', { v: x.memory.textures.reduce((n, t) => n + t.mb, 0), spread: 0 }, 1); put('JS heap MB', { v: x.memory.heap, spread: 0 }, 8);
  return out;
}
function compare(was, is) {
  const both = (x) => ({ ...x, ...Object.fromEntries(['load', 'build', 'draw', 'paint', 'play'].filter((k) => !was[k] || !is[k]).map((k) => [k, undefined])) }); // parts that both have
  const a = flatten(both(was)), b = flatten(both(is)), rows = [];
  let same = 0;
  for (const [name, [v, spread, least]] of Object.entries(b)) {
    if (!a[name]) { if (v > least) rows.push([name, '-', num(v), 'new']); continue; }
    const [old, oldSpread] = a[name], change = v - old, total = name.replace('frozen', 'complete');
    if (total !== name && a[total][0] === old && b[total][0] === v) continue; // says the same as "complete"
    if (Math.abs(change) <= Math.max(least, spread, oldSpread, Math.abs(old) * .07)) same++;
    else rows.push([name, num(old), num(v), old ? `${change > 0 ? '+' : ''}${(change / old * 100).toFixed(0)}%` : 'new']);
  }
  for (const name of Object.keys(a)) if (!b[name] && a[name][0] > a[name][2]) rows.push([name, num(a[name][0]), '-', 'gone']);
  const out = [`CHANGED  since ${was.env.commit} of ${was.env.date}; ${same} others are within the noise`];
  for (const k of ['card', 'cpu', 'browser', 'size']) if (was.env[k] !== is.env[k]) out.push(`! Not comparable: ${k} was ${was.env[k]}`);
  out.push(rows.length ? table([['', 'was', 'is', ''], ...rows]) : '  nothing');
  for (const [name, p] of Object.entries(is.built || {})) { const o = was.built?.[name]; if (o && (o.hash !== p.hash || o.triangles !== p.triangles)) out.push(`! ${name} is built differently: ${o.triangles === p.triangles ? '' : `${o.triangles} -> ${p.triangles} tris, `}shade map ${o.map === p.map ? 'has other values' : `${o.map} -> ${p.map}`}, mean ${o.mean} -> ${p.mean}. Compare the pictures in .perf.`); }
  return out.join('\n');
}

/** Details of a part, from a finished run. */
function details(x, topic) {
  const flat = Object.entries(flatten(x)), rows = (f) => table([['', 'middle', 'spread'], ...flat.filter(([k]) => f(k)).map(([k, [v, s]]) => [k, num(v), num(s)])]);
  const views = Object.keys(x.draw || {}), topics = {
    load: () => rows((k) => k.startsWith('load')) + `\n  blocks of the page [start, length]: ${JSON.stringify(x.load?.blocks)}`,
    build: () => rows((k) => HOUSES.some((h) => k.startsWith(h.name))) + `\n  processor s per house: ${Object.entries(x.build || {}).map(([n, b]) => `${n} page ${num(b.cpu.page)}, GPU process ${num(b.cpu.card)}`).join('; ')}`,
    draw: () => rows((k) => views.some((v) => k.startsWith(v))) + `\n  layers of the house: ${Object.entries(x.draw || {}).flatMap(([v, d]) => Object.entries(d.layers).map(([l, s]) => `${v} ${l} ${show(s, 1)}`)).join(', ')}`,
    paint: () => rows((k) => k.startsWith('painted look')),
    cpu: () => Object.entries(x.cpu || {}).map(([part, { total, top }]) => `  ${part}, ${total} ms with the profiler\n` + top.slice(0, 16).map((f) => `  ${(f.share * 100).toFixed(1).padStart(5)}%  ${f.at}${f.lines.length ? '  lines ' + f.lines.map(([l, p]) => `${l} (${p}%)`).join(' ') : ''}`).join('\n')).join('\n'),
    textures: () => table([['size', 'MB'], ...x.memory.textures.slice(0, 20).map((t) => [`${t.w}x${t.h}`, num(t.mb)])]),
    all: () => report(x),
  };
  return topics[topic]?.() ?? `Topics: ${Object.keys(topics).join(', ')}`;
}

const read = (name) => { try { return JSON.parse(fs.readFileSync(path.join(KEEP, path.basename(name) + '.json'), 'utf8')); } catch { console.error(`No result "${name}" in .perf. There are: ${fs.existsSync(KEEP) ? fs.readdirSync(KEEP).filter((f) => f.endsWith('.json')).map((f) => f.replace('.json', '')).join(', ') : 'none'}`); process.exit(1); } };
const other = option('vs') && read(option('vs')); // before measuring: a wrong name should not cost a run
if (flag('show')) {
  const last = read('last');
  console.log(other ? compare(other, last) : details(last, option('show')));
} else {
  const stop = setTimeout(async () => { console.error('FAIL: no end after 15 minutes'); await live?.close(); process.exit(1); }, 9e5);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, async () => { await live?.close(); process.exit(130); });
  try {
    const result = await measure(), text = report(result) + (other ? '\n\n' + compare(other, result) : ''), names = [...new Set(['last', option('save')].filter(Boolean))].map((name) => path.basename(name));
    fs.mkdirSync(KEEP, { recursive: true });
    for (const name of names) {
      fs.writeFileSync(path.join(KEEP, name + '.json'), JSON.stringify(result));
      fs.writeFileSync(path.join(KEEP, name + '.txt'), text + '\n');
      for (const [view, data] of Object.entries(pictures)) fs.writeFileSync(path.join(KEEP, `${name}-${view}.png`), data);
    }
    console.log(`${text}\n\nWritten to ${names.map((name) => `.perf/${name}.txt`).join(' and ')}`);
  } catch (e) { console.error('FAIL: ' + [e.message, ...warnings].join('\n! ')); process.exitCode = 1; }
  clearTimeout(stop);
}
