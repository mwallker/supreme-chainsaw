// Plants near the camera must not lose their texture, and must not flicker between two levels of detail.
import assert from 'node:assert/strict';
import { register } from 'node:module';

// The browser resolves "three" through an import map; do the same here.
const three = new URL('../vendor/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(
  `export const resolve = (s, c, next) => s === 'three' ? { url: ${JSON.stringify(three)}, shortCircuit: true } : next(s, c);`));
const { plant, plantLevel } = await import('../js/render/vfx/meadow.js');

assert.deepEqual([Infinity, 20, 4, .5].map((pixels) => plantLevel(pixels)), [0, 0, 1, 2]);
for (const was of [-1, 0, 1, 2]) for (let pixels = .1, last = 2; pixels < 30; pixels += .01) {
  const level = plantLevel(pixels, was);
  assert.ok(level <= last, `a wider leaf has less detail at ${pixels} px`);
  assert.ok(level < 2 || pixels < 3, `a plant with leaves ${pixels} px wide loses half of them`);
  assert.equal(plantLevel(pixels, level), level, `the level flickers at ${pixels} px`);
  last = level;
}
// A camera that sways a little about the place where a level changes changes it once.
for (const edge of [0, 1]) {
  let pixels = 30, level = 0, changes = 0;
  while (plantLevel(pixels, edge) === edge || plantLevel(pixels) < edge) pixels -= .001;
  level = plantLevel(pixels, edge);
  for (let i = 0; i < 40; i++) { const next = plantLevel(pixels * (1 + .02 * Math.sin(i)), level); if (next !== level) changes++; level = next; }
  assert.ok(changes <= 1, `level ${edge} changes ${changes} times`);
}
// Every level is painted: each corner has its place on the texture, and that is not one point for all.
for (const kind of ['grass', 'herb', 'flower', 'lupine']) for (const meadow of [true, false]) {
  const triangles = [0, 1, 2].map((level) => {
    const { attributes: { position, uv }, index } = plant(kind, meadow, level), at = `${kind}, level ${level}`;
    assert.equal(uv?.count, position.count, `${at} has no texture`);
    assert.ok(new Set(uv.array).size > 3 && uv.array.every((v) => v >= 0 && v <= 1), `${at} is off the texture`);
    return index.count / 3;
  });
  assert.ok(triangles[0] > triangles[1] && triangles[1] > triangles[2], `${kind} does not get simpler: ${triangles}`);
}
// Further away a plant has fewer leaves, but those that are left do not move: a tip that is there at one level is there at all nearer ones.
const tips = (kind, meadow, level) => { // the tip of a leaf is at the top of its texture
  const { attributes: { position, uv } } = plant(kind, meadow, level), list = [];
  for (let i = 0; i < uv.count; i++) if (uv.getY(i) > .999) list.push([position.getX(i), position.getY(i), position.getZ(i)]);
  return list;
};
for (const [kind, meadow] of [['grass', true], ['grass', false], ['herb', true]]) for (const level of [1, 2]) {
  const nearer = tips(kind, meadow, level - 1), left = tips(kind, meadow, level);
  assert.ok(left.length >= 4 && left.length < nearer.length, `${kind}, level ${level}: ${left.length} of ${nearer.length} leaves`);
  for (const tip of left) assert.ok(nearer.some((other) => Math.hypot(...tip.map((v, i) => v - other[i])) < 1e-5), `${kind}, level ${level}: a leaf stands where there was none`);
}
console.log('Meadow level of detail checks passed');
