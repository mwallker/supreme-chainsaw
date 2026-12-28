// Plants near the camera must not lose their texture, and must not flicker between two levels of detail. The turf gets sparser with distance.
import assert from 'node:assert/strict';
import { register } from 'node:module';

// The browser resolves "three" through an import map; do the same here.
const three = new URL('../vendor/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(
  `export const resolve = (s, c, next) => s === 'three' ? { url: ${JSON.stringify(three)}, shortCircuit: true } : next(s, c);`));
const { eachSeen, KINDS, plant, plantLevel, SPARSE, swayOf, turfDensity, turfGrown, turfCount } = await import('../js/render/vfx/meadow.js');

const { blow, breeze } = await import('../js/render/vfx/wind.js');
const { FIXTURES } = await import('../js/data/blocking.js');

for (const kind of KINDS) assert.ok(FIXTURES[kind], `data/blocking.js does not say whether a ${kind} is in the way`);

assert.deepEqual([Infinity, 20, 4, .5].map((pixels) => plantLevel(pixels)), [0, 0, 1, 2]);
assert.deepEqual([20, 7.8, 4, .5].map((pixels) => plantLevel(pixels, 9)), [0, 1, 1, 2], 'a plant that has not been seen yet has no level to keep to');
// What the turf may cost at each level, in triangles: nearly all of it is seen at the middle one.
for (const [kind, meadow, most] of [['grass', true, [84, 36, 9]], ['grass', false, [45, 27, 7]], ['herb', true, [35, 21, 5]]])
  most.forEach((limit, level) => assert.ok(plant(kind, meadow, level).index.count / 3 <= limit, `${kind}, level ${level} has more than ${limit} triangles`));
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
// Far away a plant has fewer leaves, but those that are left do not move: a tip that is there at one level is there at all nearer ones.
const tips = (kind, meadow, level) => { // the tip of a leaf is at the top of its texture
  const { attributes: { position, uv } } = plant(kind, meadow, level), list = [];
  for (let i = 0; i < uv.count; i++) if (uv.getY(i) > .999) list.push([position.getX(i), position.getY(i), position.getZ(i)]);
  return list;
};
for (const [kind, meadow] of [['grass', true], ['grass', false], ['herb', true]]) for (const level of [1, 2]) {
  const nearer = tips(kind, meadow, level - 1), left = tips(kind, meadow, level);
  assert.ok(left.length >= 4 && (level === 1 ? left.length === nearer.length : left.length < nearer.length), `${kind}, level ${level}: ${left.length} of ${nearer.length} leaves`); // at the usual size the turf keeps all
  for (const tip of left) assert.ok(nearer.some((other) => Math.hypot(...tip.map((v, i) => v - other[i])) < 1e-5), `${kind}, level ${level}: a leaf stands where there was none`);
}
// Every biome under the sky has four kinds of grass of its own. They keep to the same rules as the turf.
{
  const { GRASSES, GRASS_LEAF, growGrass, grassesOf, colonies } = await import('../js/render/vfx/grasses.js');
  const { palettes, grassColours } = await import('../js/render/vfx/palettes.js'), ids = new Set();
  const sunny = Object.entries(palettes).filter(([, look]) => !look.cave);
  assert.deepEqual(Object.keys(GRASSES).sort(), sunny.map(([id]) => id).sort());
  for (const [biome, look] of sunny) {
    const kinds = grassesOf(biome);
    assert.equal(kinds.length, 4, `${biome} has ${kinds.length} kinds of grass`);
    assert.deepEqual(kinds.map((k) => k.id).sort(), Object.keys(look.grasses).sort(), `the palette of ${biome} knows other grasses`);
    for (const kind of kinds) {
      assert.ok(!ids.has(kind.id), `${kind.id} grows in two biomes`);
      ids.add(kind.id);
      const { leaf, ear } = grassColours(look, kind.id);
      const eared = !!(kind.stems || kind.leaves.laden);
      assert.equal(!!ear, eared, `${kind.id}: colours of the ear`);
      for (const ramp of eared ? [leaf, ear] : [leaf]) assert.ok(ramp.length === 4 && ramp.every((c) => /^#[0-9a-f]{6}$/.test(c)), `${kind.id}: ${ramp}`);
      const shapes = [0, 1, 2].map((level) => {
        const { attributes: { position, uv, ear: ears }, index } = growGrass(kind, level), at = `${kind.id}, level ${level}`, ends = [];
        assert.ok(position.array.every(Number.isFinite) && uv.array.every((v) => v >= 0 && v <= 1) && index.array.every((i) => i < position.count), `${at} is broken`);
        assert.equal(ears.array.includes(1), eared, `${at}: ears`);
        let high = 0;
        for (let i = 0; i < uv.count; i++) {
          high = Math.max(high, position.getY(i));
          assert.ok(position.getY(i) > -.06, `${at} grows into the ground`);
          if (!ears.getX(i) && uv.getY(i) > .999) ends.push([position.getX(i), position.getY(i), position.getZ(i)]);
        }
        return { triangles: index.count / 3, ends, high };
      });
      const [near, middle, far] = shapes, list = shapes.map((s) => s.triangles);
      assert.ok(list[0] > list[1] * 1.5 && list[1] > list[2] * 1.5 && list[0] <= 165 && list[1] <= 64 && list[2] <= 18, `${kind.id} has ${list} triangles`);
      for (const s of [middle, far]) assert.ok(Math.abs(s.high - near.high) < Math.max(.04, near.high * .15), `${kind.id} changes its height`);
      if (!kind.leaves.blunt) for (const [finer, s] of [[near, middle], [middle, far]]) for (const tip of s.ends)
        assert.ok(finer.ends.some((other) => Math.hypot(...tip.map((v, i) => v - other[i])) < 1e-5), `${kind.id}: a leaf stands where there was none`);
      // At the edge between two levels an ear still is some pixels wide.
      assert.ok(GRASS_LEAF >= 2 * kind.leaves.wide, `${kind.id} loses its detail too late`);
    }
    // Each kind has its share of the land, in colonies with room between them.
    for (const how of [{ share: .55 }, { step: 2, share: .85, gather: 7 }]) {
      const where = colonies(kinds, 718, how), found = new Map();
      let all = 0;
      for (let x = 0; x < 40; x += .25) for (let z = 0; z < 40; z += .25, all++) { const here = where(x, z); if (here?.strong > .5) found.set(here.kind.id, (found.get(here.kind.id) || 0) + 1); }
      for (const { id } of kinds) assert.ok(found.get(id) / all > .01 && found.get(id) / all < .15, `${id} covers ${found.get(id) / all}`);
    }
  }
}
// The grass gets sparser with the distance from the camera and with nothing else, for all that the sliders of the showroom can be set to.
for (const law of [undefined, ...[[1, 2], [4, 22], [1, 120], [60, 61], [1e4, 2e4]].map(([full, none]) => ({ full, none }))]) {
  const { full, none } = law || SPARSE, at = `full up to ${full} m, none beyond ${none} m`;
  for (let away = .5, last = 1; away < 200; away *= 1.03) {
    const density = turfDensity(away, law);
    assert.ok(density <= last && density >= 0, `${at}: density ${density} at ${away} m`);
    if (away <= full) assert.equal(density, 1, `${at}: some grass is missing at ${away} m`);
    if (away >= none) assert.equal(turfCount(400, away, law), 0, `${at}: there still is grass at ${away} m`);
    last = density;
  }
  // As the camera moves, a plant grows or shrinks gradually, and those that are drawn at all include each one that has a size.
  for (const share of [1, .85, .3]) for (const total of [1, 7, 400]) for (let away = .5; away < 200; away *= 1.2) {
    const count = turfCount(total, away, law, share), nearly = away + (none - full) / 5000;
    assert.ok(count <= Math.round(total * share), `${at}: more plants than there are`);
    for (let i = 0; i < Math.round(total * share); i += 1 + (total >> 5)) {
      const size = turfGrown(i, total, away, law, share);
      if (i >= count) assert.equal(size, 0, `${at}: plant ${i} of ${total} is cut off at ${away} m`);
      if (away <= full && total === 400) assert.ok(size > .9, `${at}: plant ${i} of ${total} is not in full at ${away} m`);
      // Only the very last plants, which are few, go quickly.
      if (i > total / 50) assert.ok(Math.abs(size - turfGrown(i, total, nearly, law, share)) < .1, `${at}: plant ${i} of ${total} pops up at ${away} m`);
    }
  }
}
// What the player sees of it: at the far edge of the usual views far less is left than close to the camera. At a flat angle tufts hide each
// other, so that the share has to fall faster than the distance grows.
assert.ok(turfDensity(5.5) > .7 && turfDensity(7.7) > .4 && turfDensity(16) < .1 && turfDensity(14) > .05, 'the grass does not get sparser as it should');
for (let away = 6; away < 20; away++) assert.ok(turfDensity(away * 1.5) < turfDensity(away) / 1.5, `the grass still looks even beyond ${away} m`);
const THREE = await import(three);
// Only plants that can be seen are drawn, and all of those: none that reaches into the picture is left out, however the wind bends it.
for (const kind of ['grass', 'herb', 'flower', 'lupine']) {
  const sway = 1.1 * swayOf(plant(kind, true, 0));
  for (const level of [0, 1, 2]) {
    const { position } = plant(kind, true, level).attributes;
    for (const [w, h] of [[1, 1], [.7, 1.9]]) for (let turn = 0; turn < 1.6; turn += .2) for (let side = 0; side < 6.3; side += .7) for (let i = 0; i < position.count; i++) {
      const high = position.getY(i) * h, lean = Math.sin(turn) * high;
      const far = Math.hypot(position.getX(i) * w + Math.cos(side) * lean, Math.cos(turn) * high, position.getZ(i) * w + Math.sin(side) * lean);
      assert.ok(far <= sway * Math.max(w, h), `${kind}, level ${level}: the wind blows a leaf further than its plant reaches`);
    }
  }
}
{
  const total = 500, dice = (seed) => { let n = seed; return () => (n = n * 16807 % 2147483647) / 2147483647; }, random = dice(7);
  const spots = Array.from({ length: total }, () => new THREE.Vector3(random() * 8, random() * .3, random() * 8)), reach = Float32Array.from({ length: total }, () => .2 + .4 * random());
  const matrix = new Float32Array(total * 16), hidden = new Set([3, 40, 77]), size = new THREE.Vector3();
  spots.forEach((at, i) => new THREE.Matrix4().compose(at, new THREE.Quaternion(), size.setScalar(hidden.has(i) ? 0 : 1)).toArray(matrix, i * 16));
  const box = new THREE.Box3().setFromPoints(spots), ball = box.getBoundingSphere(new THREE.Sphere());
  ball.radius += .6;
  const camera = new THREE.PerspectiveCamera(40, 1.6, .1, 200), frustum = new THREE.Frustum(), planes = new Float64Array(24), found = [0, 0, 0];
  for (let k = 0; k < 60; k++) {
    camera.position.set(random() * 24 - 8, 1 + random() * 9, random() * 24 - 8);
    camera.lookAt(random() * 8, 0, random() * 8);
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    frustum.planes.forEach(({ normal, constant }, n) => planes.set([...normal.toArray(), constant], n * 4));
    const share = k % 3 ? 1 : .6, thin = k % 2 === 0, law = { full: 4, none: 22 }, seen = new Set(), eye = camera.position;
    eachSeen({ total, matrix, reach, ball, away: box.distanceToPoint(eye) }, { planes, eye, law, share, thin }, (i) => seen.add(i));
    spots.forEach((at, i) => {
      const away = at.distanceTo(eye), there = i < Math.round(total * share) && !hidden.has(i) && frustum.intersectsSphere(new THREE.Sphere(at, reach[i] - 1e-4));
      const size = !thin || turfGrown(i, total, away, law, share) > 0;
      if (there && size) assert.ok(seen.has(i), `plant ${i} is missing in view ${k}`);
      if (seen.has(i)) assert.ok(!hidden.has(i) && i < Math.round(total * share) && frustum.intersectsSphere(new THREE.Sphere(at, reach[i] + 1e-4)) && (!thin || turfGrown(i, total, away - .02, law, share) > 0), `plant ${i} is drawn for nothing in view ${k}`);
      found[seen.has(i) ? 0 : there ? 1 : 2]++;
    });
  }
  assert.ok(found.every((n) => n > 500), `the views do not test all cases: ${found}`);
}
// Plants that share a mesh are drawn by one call in the order they are given, and nothing is written again unless they are chosen anew.
{
  const { drawOnce, sharedMesh } = await import('../js/render/shared-mesh.js'), { Group, BufferGeometry, Material } = THREE;
  const patch = (id, total, away) => ({ id, away, count: total, matrix: new Float32Array(total * 16).fill(id), color: new Float32Array(total * 3).fill(id) });
  const parent = new Group(), geometry = new BufferGeometry(), shared = sharedMesh(parent, geometry, new Material(), { userData: { kind: 'grass' } });
  const seen = () => { const [m] = parent.children; return Array.from({ length: m.count }, (_, i) => { assert.equal(m.instanceMatrix.array[i * 16 + 15], m.instanceColor.array[i * 3 + 2]); return m.instanceMatrix.array[i * 16]; }).join(''); };
  const [a, b, c] = [patch(1, 2, 9), patch(2, 3, 4), patch(3, 40, 6)];
  const draw = (...list) => { shared.clear(); for (const p of list) for (let i = 0; i < p.count; i++) shared.add(p, i); shared.fill(); };
  draw(); assert.equal(parent.children.length, 0, 'there is a mesh for nothing');
  draw(b, a); assert.equal(seen(), '22211');
  const { updateRanges } = parent.children[0].instanceMatrix;
  assert.deepEqual(updateRanges, [{ start: 0, count: 80 }], 'more of the buffer is written than has changed');
  b.count = 1; draw(b, a); assert.equal(seen(), '211');
  draw(b, c, a); assert.equal(seen(), '2' + '3'.repeat(40) + '11'); assert.equal(parent.children.length, 1, 'the smaller mesh is still there');
  draw(); assert.ok(!parent.children[0].visible, 'an empty mesh is drawn');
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
// What is far from the point that the camera looks at stands still, however the camera is turned, and the shaders end at the same distance.
{
  const { isStill, STILL_FROM } = await import('../js/render/stillness.js'), { gusts } = await import('../js/render/shaders/wind.glsl.js'), r = { cam: { x: 100, y: -20 } };
  assert.equal(STILL_FROM * 1.5, 40, '40 real metres');
  for (const [dx, dz] of [[1, 0], [0, -1], [.6, .8]]) for (const [far, still] of [[0, false], [26.6, false], [26.7, true]])
    assert.equal(isStill(r, 100 + dx * far, -20 + dz * far), still, `${far} units away`);
  assert.match(gusts, /smoothstep\(21\.667,26\.667,distance\(place,windFocus\)\)/);
}
console.log('Meadow level of detail checks passed');
