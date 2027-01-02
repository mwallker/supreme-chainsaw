// The performance panel: what is allocated on the card is counted right, and the card is timed without waiting or nesting.
import assert from 'node:assert/strict';
import { GpuTimer, gpuMemory, trackGpuMemory, trackGpuWork } from '../js/render/gpu-cost.js';

/** As much of a page as the panel needs. */
function fakePage() {
  const element = () => {
    let own = '';
    const el = { style: {}, attributes: {}, children: [], parentNode: null, hidden: false,
      get textContent() { return own + el.children.map((c) => c.textContent).join(''); }, set textContent(text) { own = text; el.children = []; },
      setAttribute(name, value) { el.attributes[name] = value; }, matches: () => false,
      remove() { const list = el.parentNode?.children; if (list) list.splice(list.indexOf(el), 1); el.parentNode = null; },
      insertBefore(child, next) { child.remove(); el.children.splice(next ? el.children.indexOf(next) : el.children.length, 0, child); child.parentNode = el; },
      appendChild(child) { el.insertBefore(child, null); }, append(...children) { for (const child of children) el.appendChild(child); }, addEventListener() {} };
    return el;
  };
  const body = element();
  return { body, page: { body, createElement: element } };
}

// ---- memory, on a context that only remembers what is bound
const names = ['TEXTURE_2D', 'TEXTURE_3D', 'TEXTURE_2D_ARRAY', 'TEXTURE_CUBE_MAP', 'ARRAY_BUFFER', 'ELEMENT_ARRAY_BUFFER', 'UNIFORM_BUFFER', 'RENDERBUFFER',
  'TEXTURE_BINDING_2D', 'TEXTURE_BINDING_3D', 'TEXTURE_BINDING_2D_ARRAY', 'TEXTURE_BINDING_CUBE_MAP', 'ARRAY_BUFFER_BINDING', 'ELEMENT_ARRAY_BUFFER_BINDING', 'UNIFORM_BUFFER_BINDING', 'RENDERBUFFER_BINDING',
  'SAMPLES', 'R8', 'RGBA8', 'RGBA16F', 'DEPTH_COMPONENT24'];
const calls = [], bindings = new Map();
const gl = { drawingBufferWidth: 10, drawingBufferHeight: 10, TEXTURE_CUBE_MAP_POSITIVE_X: 500, TEXTURE_CUBE_MAP_NEGATIVE_Z: 505, getParameter: (name) => name === gl.SAMPLES ? 4 : bindings.get(name) };
names.forEach((name, i) => { gl[name] = 1000 + i; });
for (const name of ['texStorage2D', 'texStorage3D', 'texImage2D', 'texImage3D', 'generateMipmap', 'bufferData', 'renderbufferStorage', 'renderbufferStorageMultisample', 'deleteTexture', 'deleteBuffer', 'deleteRenderbuffer'])
  gl[name] = function (...a) { assert.equal(this, gl); calls.push([name, ...a]); };

assert.equal(gpuMemory(gl), null, 'nobody counts yet');
trackGpuMemory(gl);
trackGpuMemory(gl); // a second time must not count twice
const canvas = gpuMemory(gl), held = () => gpuMemory(gl) - canvas;
assert.equal(canvas, 100 * (4 * 8 + 4), 'four samples of colour and depth, and the smoothed picture');
const bind = (name) => { const object = {}; bindings.set(gl[name], object); return object; };

const plain = bind('TEXTURE_BINDING_2D');
gl.texStorage2D(gl.TEXTURE_2D, 3, gl.RGBA8, 4, 4);
assert.equal(held(), (16 + 4 + 1) * 4, 'every level of a texture');
assert.deepEqual(calls.at(-1), ['texStorage2D', gl.TEXTURE_2D, 3, gl.RGBA8, 4, 4], 'the call goes through as it was');
assert.equal(calls.length, 1);
gl.generateMipmap(gl.TEXTURE_2D);
assert.equal(held(), 84, 'its small levels have their room already');
gl.deleteTexture(plain); gl.deleteTexture(plain); gl.deleteTexture(null);
assert.equal(held(), 0, 'deleted once, whatever is deleted again');

const picture = bind('TEXTURE_BINDING_2D');
gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 0, 0, { width: 8, height: 8 });
assert.equal(held(), 256, 'the short form takes the size of the picture');
gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 8, 8, 0, 0, 0, null);
assert.equal(held(), 64, 'a new size replaces the old one');
gl.texImage2D(gl.TEXTURE_2D, 1, gl.R8, 4, 4, 0, 0, 0, null);
gl.generateMipmap(gl.TEXTURE_2D); gl.generateMipmap(gl.TEXTURE_2D);
assert.ok(Math.abs(held() - 64 * 4 / 3) < 1e-9, 'small levels add a third, once');
gl.deleteTexture(picture);

const sky = bind('TEXTURE_BINDING_CUBE_MAP');
for (let face = 500; face <= 505; face++) gl.texImage2D(face, 0, gl.RGBA8, 2, 2, 0, 0, 0, null);
assert.equal(held(), 6 * 16, 'six faces');
gl.deleteTexture(sky);
const cube = bind('TEXTURE_BINDING_CUBE_MAP');
gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 1, gl.RGBA16F, 2, 2);
assert.equal(held(), 6 * 32);
gl.deleteTexture(cube);
const block = bind('TEXTURE_BINDING_3D'), pile = bind('TEXTURE_BINDING_2D_ARRAY');
gl.texStorage3D(gl.TEXTURE_3D, 2, gl.R8, 4, 4, 4);
assert.equal(held(), 64 + 8, 'a volume shrinks in depth too');
gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 2, gl.R8, 4, 4, 4);
assert.equal(held(), 72 + 64 + 16, 'a pile of pictures does not');
gl.deleteTexture(block); gl.deleteTexture(pile);

const points = bind('ARRAY_BUFFER_BINDING'), index = bind('ELEMENT_ARRAY_BUFFER_BINDING');
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(10), 0);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, 100, 0);
assert.equal(held(), 140, 'by data and by size');
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(10), 0, 2, 3);
assert.equal(held(), 112, 'a part of the data');
gl.deleteBuffer(points); gl.deleteBuffer(index);
const target = bind('RENDERBUFFER_BINDING');
gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.DEPTH_COMPONENT24, 2, 2);
assert.equal(held(), 64);
gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, 2, 2);
assert.equal(held(), 16);
gl.deleteRenderbuffer(target);
assert.equal(held(), 0);

// ---- time
const card = { ready: false, disjoint: false, running: null, made: 0, begun: 0, deleted: 0 };
const clock = {
  QUERY_RESULT: 1, QUERY_RESULT_AVAILABLE: 2,
  getExtension: () => ({ TIME_ELAPSED_EXT: 3, GPU_DISJOINT_EXT: 4 }),
  createQuery: () => ({ id: ++card.made }), deleteQuery: () => { card.deleted++; },
  beginQuery: (_, q) => { assert.equal(card.running, null, 'only one query at a time'); card.running = q; card.begun++; },
  endQuery: () => { assert.ok(card.running, 'something to end'); card.running = null; },
  getParameter: () => { const was = card.disjoint; card.disjoint = false; return was; },
  getQueryParameter: (q, what) => { if (what === 2) return card.ready; assert.ok(card.ready, 'never wait for the card'); return 2e6; },
};
const timer = new GpuTimer(clock), frame = () => { timer.begin(); timer.end(); };
assert.equal(timer.take(), null);
for (let i = 0; i < 30; i++) frame();
assert.equal(card.begun, 8, 'a card that is behind is not asked more');
assert.equal(timer.take(), null, 'no answer yet');
card.ready = true; frame();
assert.equal(timer.take(), 2, 'milliseconds per frame');
for (let i = 0; i < 30; i++) frame();
assert.equal(card.made, 8, 'queries are used again');
timer.take(); card.disjoint = true; frame();
assert.equal(timer.take(), null, 'disturbed answers are thrown away');
assert.equal(card.deleted, 1);
timer.begin(); timer.begin(); timer.end(); timer.end(); // a frame that threw leaves its query open
assert.equal(card.running, null);

// in parts: one after the other, and together the whole frame
card.ready = true;
const split = new GpuTimer(clock, 3), into = {};
split.begin(into, 0); split.part(1); split.part(1); split.part(2); split.part(1); split.end();
assert.equal(into.gpu, undefined, 'not known yet');
split.begin(); split.part(2); split.end(); split.begin();
assert.equal(into.gpu, 8, 'four stretches of 2 ms');
assert.equal(split.take(), 5, 'the mean of a frame of 8 ms and one of 2');
assert.deepEqual(split.takeParts(), [2, 4, 2], 'a frame that was timed as a whole does not count here');
assert.equal(split.takeParts(), null);
split.end(); card.ready = false;
const asked = card.begun;
for (let i = 0; i < 20; i++) { split.begin(null, 0); split.part(1); split.end(); }
assert.equal((card.begun - asked) % 2, 0, 'a frame is left out with all its parts');
card.ready = true;

// ---- what is sent, and new shaders
const sentTo = [], wire = {};
for (const name of ['bufferData', 'bufferSubData', 'texImage2D', 'texSubImage2D', 'texImage3D', 'texSubImage3D', 'linkProgram', 'useProgram']) wire[name] = function (...a) { assert.equal(this, wire); sentTo.push(a); };
const work = trackGpuWork(wire), sends = (bytes, name, ...a) => { const was = work.sent; wire[name](...a); assert.equal(work.sent - was, bytes, name); assert.deepEqual(sentTo.at(-1), a, 'the call goes through as it was'); };
assert.equal(trackGpuWork(wire), work, 'counted once');
sends(40, 'bufferData', 0, new Float32Array(10), 0);
sends(0, 'bufferData', 0, 4096, 0);
sends(40, 'bufferSubData', 0, 0, new Float32Array(10));
sends(12, 'bufferSubData', 0, 8, new Float32Array(10), 2, 3);
sends(256, 'texImage2D', 0, 0, 0, 0, 0, { width: 8, height: 8 });
sends(0, 'texImage2D', 0, 0, 0, 8, 8, 0, 0, 0, null);
sends(64, 'texSubImage2D', 0, 0, 0, 0, 4, 4, 0, 0, new Uint8Array(64));
sends(64, 'texSubImage3D', 0, 0, 0, 0, 0, 4, 4, 1, 0, 0, new Uint8Array(64), 0);
const program = {};
wire.linkProgram(program); wire.useProgram(program); wire.useProgram(null); wire.useProgram(program);
assert.deepEqual([work.compiled, work.used], [1, 1], 'only the first use counts');

const without = new GpuTimer({ getExtension: () => null });
without.begin(); without.end();
assert.equal(without.supported, false); assert.equal(without.take(), null);

// ---- the panel
const keys = [], saved = new Map();
const { page, body } = fakePage();
// The processor's clock moves on by the same step each time it is read, so that no number depends on how fast this computer is.
let cpuTime = 0;
performance.now = () => cpuTime += 0.2;
globalThis.document = page;
globalThis.localStorage = { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v) };
globalThis.addEventListener = (type, f) => { if (type === 'keydown') keys.push(f); };
const { countWork, mountFps } = await import('../js/ui/fps.js');
const { named } = await import('../js/render/named.js');
const info = { render: { calls: 0, triangles: 0 } }, renderer = { getContext: () => clock, info, renderBufferDirect: () => { info.render.calls++; info.render.triangles += 288; } };
clock.drawingBufferWidth = 1600; clock.drawingBufferHeight = 900;
const view = { on: false, sample: () => view.on ? { mean: 2.64, most: 14 } : null };
const panel = mountFps(renderer, { overdraw: view }), box = body.children[0], [table, toggle, why, limit] = box.children;
const wolf = { name: named('Creatures', 'wolf') }, crate = { name: named('Objects', 'crate') };
let now = 1000;
const run = (n) => { for (let i = 0; i < n; i++) { panel.begin(now += 20); for (let k = 0; k < 12; k++) renderer.renderBufferDirect(0, {}, 0, 0, k < 4 ? crate : wolf); renderer.renderBufferDirect(0, null, 0, 0, wolf); panel.end(); } };
run(60);
assert.match(box.textContent, /^Frames per second: 50$/m);
assert.match(box.textContent, /^CPU: 0\.\d ms per frame \(\d+%\)$/m);
assert.match(box.textContent, /^GPU: 2\.0 ms per frame \(10%\)$/m);
assert.match(box.textContent, /^JavaScript memory: not available$/m);
assert.match(box.textContent, /^GPU memory: not counted/m);
assert.match(toggle.textContent, /^Draw calls: 12 \+ 1 for shadows ▴$/);
assert.match(box.textContent, /Triangles: 3,456$/m); assert.match(box.textContent, /^Picture: 1600 × 900, ratio 1$/m);
assert.match(limit.textContent, /^Limited by: screen, 50 Hz ▴$/, 'even steps with little to do');
assert.equal(why.hidden, true);
assert.equal(countWork(() => { cpuTime += 60; return 'done'; }), 'done');
run(26);
assert.ok(+/^CPU: ([\d.]+)/m.exec(box.textContent)[1] >= 2, 'work between frames counts: ' + box.textContent);
limit.onclick();
assert.equal(why.hidden, false); assert.equal(saved.get('emberwake.fps.why.v1'), 'open');
run(60);
assert.match(why.textContent, /This panel\d/, 'the stages are listed'); assert.match(why.textContent, /GPUms.*Everything else2\.00/); assert.match(why.textContent, /None so far/);
now += 200; run(30);
assert.match(why.textContent, /220 ms, \d s ago/, 'a slow frame is listed');
assert.match(box.textContent, /^Slowest frame: 220\.0 ms$/m, 'and stays, longer than a refresh of the numbers');
limit.onclick();
const begun = card.begun, text = box.textContent;
keys[0]({ key: 'F3', preventDefault() {} });
run(60);
assert.equal(card.begun, begun, 'a hidden panel does not ask the card');
assert.equal(box.textContent, text); assert.equal(box.hidden, true);
keys[0]({ key: 'F3', preventDefault() {} });
run(60);
assert.ok(card.begun > begun, 'shown again, it does');

// ---- the overdraw
const layers = box.children.at(-1), colours = box.children.at(-2);
assert.equal(layers.textContent, 'Overdraw ▴'); assert.equal(colours.hidden, true);
layers.onclick(); run(60);
assert.equal(view.on, true); assert.equal(colours.hidden, false);
assert.equal(layers.textContent, 'Overdraw: 2.6 layers per pixel, up to 14 ▾');
keys[0]({ key: 'F3', preventDefault() {} });
assert.equal(view.on, false, 'the picture is back when the panel goes'); assert.equal(colours.hidden, true);
keys[0]({ key: 'F3', preventDefault() {} }); run(60);
assert.equal(layers.textContent, 'Overdraw ▴');

// ---- the list of draw calls
assert.equal(table.hidden, true, 'closed at first');
toggle.onclick();
assert.equal(table.hidden, false);
run(60);
const lines = () => table.children[1].children.map((el) => el.children.map((c) => c.textContent).join(' '));
assert.deepEqual(lines(), ['▸ Creatures 8 1 2,304', '▸ Objects 4 0 1,152']);
const [creatures] = table.children[1].children;
creatures.onclick();
assert.deepEqual(lines(), ['▾ Creatures 8 1 2,304', 'Wolf 8 1 2,304', '▸ Objects 4 0 1,152'], 'a group opens at once');
run(60);
assert.equal(table.children[1].children[0], creatures, 'a refresh keeps the rows');
assert.equal(lines().length, 3, 'and what is open');
assert.deepEqual(JSON.parse(saved.get('emberwake.fps.draws.v1')), { listed: true, open: ['Creatures'] }, 'the choice is saved');
creatures.onclick(); toggle.onclick();
assert.equal(lines().length, 2); assert.equal(table.hidden, true);

// The panel hands its measure to the drawing code.
assert.equal((await import('../js/render/measure.js')).frameCost, (await import('../js/render/frame-cost.js')).frameCost);

console.log('GPU cost: memory tally, timer and panel OK');
