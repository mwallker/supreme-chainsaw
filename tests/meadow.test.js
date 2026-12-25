// Plants near the camera must not lose their texture, and must not flicker between two levels of detail. The turf gets sparser with distance.
import assert from 'node:assert/strict';
import { register } from 'node:module';

// The browser resolves "three" through an import map; do the same here.
const three = new URL('../vendor/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(
  `export const resolve = (s, c, next) => s === 'three' ? { url: ${JSON.stringify(three)}, shortCircuit: true } : next(s, c);`));
const { plant, plantLevel, turfNear, turfDensity, turfGrown, turfCount, turfStep } = await import('../js/render/vfx/meadow.js');

const { blow, breeze } = await import('../js/render/vfx/wind.js');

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
// The turf is full at the lower edge of the screen and gets sparser with the distance from the camera, whatever the camera does.
const half = Math.PI / 9; // half the field of view of the game
for (const pitch of [.17, .45, .64, .92, 1.4]) for (const zoom of [.5, 1, 2.2, 5]) {
  const height = 17 / zoom * Math.sin(pitch), near = turfNear(height, pitch, half), at = `pitch ${pitch}, zoom ${zoom}`;
  const edge = height / Math.sin(Math.min(Math.PI / 2, pitch + half)); // the nearest ground that is in view
  assert.ok(Number.isFinite(near) && near >= edge - 1e-9, `${at}: the turf is already sparse at the lower edge`);
  assert.equal(turfDensity(edge, near), 1, at);
  for (let away = .5, last = 1; away < 200; away *= 1.03) {
    const density = turfDensity(away, near);
    assert.ok(density <= last && density >= .1, `${at}: density ${density} at ${away} m`);
    last = density;
  }
  // As the camera moves, a plant grows or shrinks gradually, and those that are drawn at all include each one that has a size.
  for (const share of [1, .85, .3]) for (const total of [1, 7, 400]) for (let away = .5; away < 200; away *= 1.2) {
    const count = turfCount(total, away, near, share);
    assert.ok(count <= Math.round(total * share), `${at}: more plants than there are`);
    for (let i = 0; i < Math.round(total * share); i += 1 + (total >> 5)) {
      const rank = Math.floor(i / total * 1024) / 1024, size = turfGrown(rank, away, near, share);
      if (i >= count) assert.equal(size, 0, `${at}: plant ${i} of ${total} is cut off at ${away} m`);
      if (away <= near) assert.equal(size, 1, `${at}: plant ${i} of ${total} is not in full at ${away} m`);
      assert.ok(Math.abs(size - turfGrown(rank, away * 1.001, near, share)) < .05, `${at}: a plant pops up at ${away} m`);
    }
  }
}
assert.ok(turfDensity(25, turfNear(13.5, .92, half)) < .5, 'the far edge of the battle view is not sparser');
// While the camera moves, the number of plants changes in steps, so that the buffers need not be written in every frame. It is never too low.
for (const whole of [1, 5, 40, 1200]) for (const [from, to] of [[whole, 0], [0, whole]]) {
  let was = -1, changes = 0;
  for (let i = 0; i <= 2000; i++) {
    const count = Math.round(from + (to - from) * i / 2000), next = turfStep(count, whole, was);
    assert.ok(next >= count && next <= whole && next - count <= 2 * Math.ceil(whole / 16), `${next} plants for ${count} of ${whole}`);
    if (next !== was) changes++;
    was = next;
  }
  assert.ok(changes <= 18, `the count of ${whole} plants changes ${changes} times`);
}
// Patches that share a mesh are drawn by one call, near ones first, and nothing is written again unless something has changed.
{
  const { drawOnce, sharedMesh } = await import('../js/render/shared-mesh.js'), { Group, BufferGeometry, Material } = await import('three');
  const patch = (id, total, away) => ({ id, away, count: total, matrix: new Float32Array(total * 16).fill(id), color: new Float32Array(total * 3).fill(id) });
  const parent = new Group(), geometry = new BufferGeometry(), shared = sharedMesh(parent, geometry, new Material(), { userData: { kind: 'grass' } });
  const seen = () => { const [m] = parent.children; return Array.from({ length: m.count }, (_, i) => { assert.equal(m.instanceMatrix.array[i * 16 + 15], m.instanceColor.array[i * 3 + 2]); return m.instanceMatrix.array[i * 16]; }).join(''); };
  const [a, b, c] = [patch(1, 2, 9), patch(2, 3, 4), patch(3, 40, 6)];
  shared.fill(); assert.equal(parent.children.length, 0, 'there is a mesh for nothing');
  shared.join(a); shared.join(b); shared.fill(); assert.equal(seen(), '22211');
  const { version } = parent.children[0].instanceMatrix;
  shared.fill(); assert.equal(parent.children[0].instanceMatrix.version, version, 'the same buffer is written again');
  b.count = 1; shared.touch(); shared.fill(); assert.equal(seen(), '211');
  shared.join(c); shared.fill(); assert.equal(seen(), '2' + '3'.repeat(40) + '11'); assert.equal(parent.children.length, 1, 'the smaller mesh is still there');
  for (const p of [a, b, c]) shared.leave(p);
  shared.fill(); assert.ok(!parent.children[0].visible, 'an empty mesh is drawn');
  let drawn = 0;
  drawOnce([a, b, c], () => geometry, (p) => p.matrix.length / 16, (meshes) => { drawn += meshes.length; assert.equal(meshes[0].count, 45); });
  assert.equal(drawn, 1);
}
// The wind grows with its strength, also between the steps that the campaign has, and blows where it is told to once it has turned.
const settled = (wind) => { for (let i = 0; i < 200; i++) blow(.05, wind); return breeze.wind.value; };
let force = -1;
for (const str of [0, .25, .5, 1, 1.5, 2]) { const now = settled({ str, dx: 1, dz: 0 }).length(); assert.ok(now > force, `the wind does not grow at ${str}`); force = now; }
for (const [dx, dz] of [[0, 1], [-1, 0], [.6, -.8]]) { const { x, z } = settled({ str: 2, dx, dz }); assert.ok(Math.hypot(x / force - dx, z / force - dz) < 1e-6, `the wind blows to ${x}, ${z}`); }
assert.equal(settled({ str: 0, dx: 0, dz: 0 }).length(), 0);
console.log('Meadow level of detail checks passed');
