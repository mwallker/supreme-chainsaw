// The shapes that statuses put round a body have levels of detail in one index, picked by their size on the screen.
import assert from 'node:assert/strict';
import { register } from 'node:module';

const three = new URL('../vendor/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(
  `export const resolve = (s, c, next) => s === 'three' ? { url: ${JSON.stringify(three)}, shortCircuit: true } : next(s, c);`));
const THREE = await import('three');
const { withLevels, detailLevel, showLevel } = await import('../js/render/vfx/status/detail.js');

assert.equal(detailLevel(400), 0);
assert.equal(detailLevel(100), 1);
assert.equal(detailLevel(20), 2);
assert.equal(detailLevel(140, 0), 0, 'a level is left later than it is taken up');
assert.equal(detailLevel(140, 1), 1);
assert.equal(detailLevel(45, 1), 1);
assert.equal(detailLevel(45, 2), 2);
assert.equal(detailLevel(20, 0), 2, 'it can skip a level');

const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(15), 3));
const mesh = withLevels(new THREE.Mesh(geometry), [[0, 1, 2, 2, 3, 4, 0, 2, 4], [0, 1, 2, 2, 3, 4], [0, 2, 4]]);
const shown = () => { const { start, count } = geometry.drawRange; return [...geometry.index.array.slice(start, start + count)]; };
assert.deepEqual(shown(), [0, 1, 2, 2, 3, 4, 0, 2, 4], 'the finest until its size is known');
showLevel(mesh, 100); assert.deepEqual(shown(), [0, 1, 2, 2, 3, 4]);
showLevel(mesh, 10); assert.deepEqual(shown(), [0, 2, 4]);
showLevel(mesh, 300); assert.deepEqual(shown(), [0, 1, 2, 2, 3, 4, 0, 2, 4]);
showLevel(new THREE.Mesh(geometry), 10); // without levels, it stays as it is
assert.deepEqual(shown(), [0, 1, 2, 2, 3, 4, 0, 2, 4]);
console.log('Status detail checks passed');
