// The settings of the player: what is kept in the browser may be broken or old, and the finest level holds for whatever is near.
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { normalAddress, readSettings, SETTINGS } from '../js/ui/settings-menu.js';
import { detailOf, setFinest } from '../js/render/detail.js';

const three = new URL('../vendor/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(
  `export const resolve = (s, c, next) => s === 'three' ? { url: ${JSON.stringify(three)}, shortCircuit: true } : next(s, c);`));
const { detailLevel, showLevel } = await import('../js/render/vfx/status/detail.js');

for (const broken of [null, undefined, '', '{', 'null', '7', '[]']) assert.deepEqual(readSettings(broken), {}, `nothing chosen: ${broken}`);
assert.deepEqual(readSettings('{"cartoon":false,"resolution":0.75,"detail":2}'), { cartoon: false, resolution: 0.75, detail: 2 });
assert.deepEqual(readSettings('{"cartoon":"no","resolution":40,"detail":"2","gone":true,"toString":true}'), {}, 'values that are not offered are left out');
assert.deepEqual(readSettings('{"cartoon":false,"grading":true,"gradingStrength":0.65}'), { cartoon: false, grading: true, gradingStrength: 0.65 }, 'the grading does not need the cartoon look');
assert.deepEqual(readSettings('{"gradingStrength":9,"grading":1}'), {}, 'a strength out of its range');
for (const [id, { options, range, initial }] of Object.entries(SETTINGS)) assert.ok(options ? options.some(([v]) => v === initial) : range ? initial >= range[0] && initial <= range[1] : initial === true, `${id} begins with something it offers`);

assert.equal(normalAddress('http://localhost:8080/vfx-showroom.html?reduced=1&biome=barrow&view=rift#a'), 'http://localhost:8080/vfx-showroom.html?biome=barrow&view=rift#a', 'the way out of reduced graphics keeps the rest');

const mesh = { userData: { levels: [[0, 9], [9, 6], [15, 3]] }, geometry: { setDrawRange(...range) { this.range = range; } } };
assert.equal(detailLevel(400), 0);
for (const finest of [1, 2, 0]) {
  setFinest(finest);
  assert.equal(detailOf(1, -1, false), finest, 'a tree close by');
  assert.equal(detailOf(1, 0, true), finest, 'also one that was finer and comes closer');
  assert.equal(detailOf(0.01, -1, false), 2, 'far away nothing changes');
  showLevel(mesh, 400);
  assert.deepEqual(mesh.geometry.range, mesh.userData.levels[finest], 'a status close by');
}
