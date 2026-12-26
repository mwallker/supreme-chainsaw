// The performance panel: what is allocated on the card is counted right, and the card is timed without waiting or nesting.
import assert from 'node:assert/strict';
import { GpuTimer, gpuMemory, trackGpuMemory } from '../js/render/gpu-cost.js';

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

const without = new GpuTimer({ getExtension: () => null });
without.begin(); without.end();
assert.equal(without.supported, false); assert.equal(without.take(), null);

// ---- the panel
const keys = [], box = { style: {} }, saved = new Map();
globalThis.document = { createElement: () => Object.assign(box, { setAttribute() {} }), body: { appendChild() {} } };
globalThis.localStorage = { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v) };
globalThis.addEventListener = (type, f) => { if (type === 'keydown') keys.push(f); };
const { countWork, mountFps } = await import('../js/ui/fps.js');
const panel = mountFps({ getContext: () => clock, info: { render: { calls: 12, triangles: 3456 } } });
let now = 1000;
const run = (n) => { for (let i = 0; i < n; i++) { panel.begin(now += 20); panel.end(); } };
run(60);
assert.match(box.textContent, /^Frames per second: 50$/m);
assert.match(box.textContent, /^CPU: 0\.\d ms per frame \(\d+%\)$/m);
assert.match(box.textContent, /^GPU: 2\.0 ms per frame \(10%\)$/m);
assert.match(box.textContent, /^JavaScript memory: not available$/m);
assert.match(box.textContent, /^GPU memory: not counted$/m);
assert.match(box.textContent, /^Draw calls: 12\nTriangles: 3,456$/m);
assert.equal(countWork(() => { const end = performance.now() + 60; while (performance.now() < end); return 'done'; }), 'done');
run(26);
assert.ok(+/^CPU: ([\d.]+)/m.exec(box.textContent)[1] >= 2, 'work between frames counts: ' + box.textContent);
const begun = card.begun, text = box.textContent;
keys[0]({ key: 'F3', preventDefault() {} });
run(60);
assert.equal(card.begun, begun, 'a hidden panel does not ask the card');
assert.equal(box.textContent, text); assert.equal(box.hidden, true);
keys[0]({ key: 'F3', preventDefault() {} });
run(60);
assert.ok(card.begun > begun, 'shown again, it does');

console.log('GPU cost: memory tally, timer and panel OK');
