// The list of draw calls: it adds up, tells the picture from its shadows, and knows what a mesh belongs to.
import assert from 'node:assert/strict';
import { DrawList, sourceOf } from '../js/render/draw-list.js';
import { named } from '../js/render/named.js';

assert.equal(named('Objects', 'burning_tree'), 'Objects/Burning tree');
const wolf = { name: 'Creatures/Wolf' }, leg = { name: 'left leg', parent: { parent: wolf } };
assert.deepEqual(sourceOf(leg), ['Creatures', 'Wolf'], 'the nearest parent with a group');
assert.deepEqual(sourceOf({ type: 'Mesh', material: { type: 'ShaderMaterial' } }), ['Other', 'Mesh ShaderMaterial'], 'a gap shows');

const info = { render: { calls: 0, triangles: 0 } };
let looked = 0;
const mesh = (name, n = 1, more = {}) => ({ get name() { looked++; return name; }, n, ...more });
const renderer = { info, renderBufferDirect(camera, scene, geometry, material, object) {
  assert.equal(this, renderer);
  if (object.both) for (let i = 0; i < 2; i++) renderer.renderBufferDirect(camera, scene, geometry, material, { ...object, both: false });
  else if (object.n) { info.render.calls++; info.render.triangles += object.n; }
} };
const list = new DrawList(renderer), scene = {}, draw = (object, into = scene) => renderer.renderBufferDirect(0, into, 0, 0, object);
const bear = mesh('Creatures/Bear', 10), ground = mesh('Ground/Ground', 100), pane = { name: 'Water/Fall', n: 5, both: true }, empty = mesh('Trees/Oak', 0);
const frame = (detail) => {
  list.begin(detail);
  draw(ground, null); draw(bear, null);
  info.render.calls = info.render.triangles = 0; // three.js starts anew after the shadow map
  draw(ground); draw(bear); draw(bear); draw(pane); draw(empty);
  info.aside = true; draw(bear); info.aside = false;
  list.end();
  draw(bear); // between two frames
};
frame(false);
assert.deepEqual(list.total, { calls: 5, shadows: 2, triangles: 130 });
assert.equal(looked, 0, 'names are not looked up while nobody reads the list');
assert.deepEqual(list.groups(), []);
frame(true); frame(true);
const groups = list.groups();
assert.deepEqual(groups.map((g) => [g.name, g.calls, g.shadows, g.triangles]), [['Creatures', 2, 1, 20], ['Ground', 1, 1, 100], ['Water', 2, 0, 10]], 'one frame, most calls first, nothing that drew nothing');
assert.deepEqual(groups[0].things, [{ name: 'Bear', calls: 2, shadows: 1, triangles: 20 }]);
for (const key of ['calls', 'shadows', 'triangles']) assert.equal(groups.reduce((n, g) => n + g[key], 0), list.total[key], key + ' add up');

renderer.info.render.calls = 0;
const failing = { info, renderBufferDirect() { throw new Error('lost'); } }, other = new DrawList(failing);
other.begin();
assert.throws(() => failing.renderBufferDirect(0, scene, 0, 0, bear), /lost/);
other.end();
assert.deepEqual(other.total, { calls: 0, shadows: 0, triangles: 0 });

console.log('Draw list checks passed');
