// The caverns of the playground: a dry, clear stage, rock all around, and one floor that everything can be reached on.
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { loadParts } from '../js/render/vfx/biome-parts.js';

await loadParts(['halls']); // the caverns are laid out by their own code

const three = new URL('../vendor/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(
  `export const resolve = (s, c, next) => s === 'three' ? { url: ${JSON.stringify(three)}, shortCircuit: true } : next(s, c);`));

const { biomes, layoutBiome, SIDE } = await import('../js/render/vfx/biome-profiles.js');
const { stage } = await import('../js/render/vfx/stage.js');
const { ROCK, SOLID, cavePlan } = await import('../js/render/vfx/cave-plan.js');
const { dripLevel, dripShape, sparShape } = await import('../js/render/vfx/cave-stone.js');
const { WorldMap } = await import('../js/gameplay/map.js');
const { TILES } = await import('../js/data/tiles.js');
const { CELL, hx, hz, neighbors, worldToHex } = await import('../js/gameplay/hex.js');

const biome = biomes.find((b) => b.id === 'caverns');
for (let seed = 0; seed < 60; seed++) {
  const map = new WorldMap(SIDE, SIDE, new Uint8Array(SIDE * SIDE)), plan = cavePlan(seed), at = (x, y) => map.elev[map.idx(x, y)], floor = (x, y) => at(x, y) < SOLID;
  layoutBiome(map, biome, seed, 'hill');
  const seen = new Set([map.idx(stage.x, stage.y)]), next = [[stage.x, stage.y]];
  while (next.length) for (const [x, y] of neighbors(...next.pop())) if (map.inb(x, y) && floor(x, y) && !seen.has(map.idx(x, y))) { seen.add(map.idx(x, y)); next.push([x, y]); }
  let open = 0;
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const wet = TILES[map.tile(x, y)].water;
    if (floor(x, y)) open++; else assert.equal(at(x, y), ROCK, `${seed}: rock of another height`);
    if (Math.hypot(hx(x, y) - hx(stage.x, stage.y), hz(x, y) - hz(stage.x, stage.y)) < stage.radius) assert.ok(at(x, y) === 0 && !wet, `${seed}: the stage is not flat and dry`);
    if (wet) assert.equal(at(x, y), 0, `${seed}: the river lies on a step`);
    if ((x < 1 || y < 1 || x > SIDE - 2 || y > SIDE - 2) && floor(x, y)) assert.ok(wet, `${seed}: the rock is open at the edge of the map`);
    // No ledge that a gentle slope cannot take up, see easeSteps in ground.js, but where a chasm, a pit or a terrace is cut into an outer hall.
    const cut = (i, j) => !!plan.cut(hx(i, j), hz(i, j));
    if (floor(x, y)) for (const [a, b] of neighbors(x, y)) if (map.inb(a, b) && floor(a, b) && !cut(x, y) && !cut(a, b)) assert.ok(Math.abs(at(a, b) - at(x, y)) < 2, `${seed}: a step in the floor at ${x}, ${y}`);
  }
  assert.equal(open, seen.size, `${seed}: a hall that nobody can reach`);
  assert.ok(open * CELL ** 2 > 9 * 550 && open * CELL ** 2 < 9 * 1050, `${seed}: ${open} cells of floor`);
  for (const p of [...Object.values(plan.views), plan.mine[2]]) assert.ok(seen.has(map.idx(...worldToHex(p.x, p.z))), `${seed}: ${JSON.stringify(p)} lies in the rock`);
}

// The other grounds of the panel change nothing down there.
const maps = ['flat', 'slope', 'hill'].map((ground) => { const map = new WorldMap(SIDE, SIDE, new Uint8Array(SIDE * SIDE)); layoutBiome(map, biome, 718, ground); return [...map.elev]; });
assert.deepEqual(maps[0], maps[1]); assert.deepEqual(maps[0], maps[2]);

// Fewer triangles further away, all normals usable, and crystals about 1 m high.
const triangles = (geo) => (geo.index || geo.attributes.position).count / 3;
for (const shape of [(lod) => dripShape(3, lod), sparShape]) {
  const lods = [0, 1, 2].map(shape);
  assert.ok(triangles(lods[0]) > triangles(lods[1]) && triangles(lods[1]) > triangles(lods[2]));
  for (const geo of lods) {
    const { normal } = geo.attributes;
    for (let i = 0; i < normal.count; i++) assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 1e-3, 'a normal without a direction');
    geo.computeBoundingBox();
    assert.ok(geo.boundingBox.max.y > 0.85 && geo.boundingBox.max.y < 1.15);
  }
}

// Crystals lose stones and sides with the distance, not only stones.
assert.deepEqual([0, 1, 2].map((lod) => { const g = sparShape(lod); return (g.index ? g.index.count : g.attributes.position.count) / 3; }), [144, 78, 48]);

// What hangs from the ceiling gets coarser with the distance, and does not flicker on the edge between two levels.
assert.deepEqual([1000, 60, 20, 1, 0].map((pixels) => dripLevel(pixels)), [0, 0, 1, 2, 2]);
for (let pixels = 80; pixels > 0; pixels -= .05) for (const was of [0, 1, 2]) {
  const level = dripLevel(pixels, was);
  assert.equal(dripLevel(pixels, level), level, `the level flickers at ${pixels} px`);
}

// The coarse mine is the same mine: every timber, rail and barrel in its place, with far fewer triangles.
const { mineWorks } = await import('../js/render/vfx/mine.js');
{
  const plan = cavePlan(718), [full, far] = [false, true].map((coarse) => mineWorks({ gy: () => 0 }, plan, { roomAt: () => 1.2, seed: 718, coarse })), box = ({ all }) => {
    const { position } = all.shapes.solid, lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9];
    for (let i = 0; i < position.length; i++) { lo[i % 3] = Math.min(lo[i % 3], position[i]); hi[i % 3] = Math.max(hi[i % 3], position[i]); }
    return [...lo, ...hi];
  }, count = ({ all }) => [...all.parts.values()].reduce((n, p) => n + p.lists.solid.length / 3, 0);
  assert.deepEqual(full.lamps, far.lamps);
  box(full).forEach((v, i) => assert.ok(Math.abs(v - box(far)[i]) < .12, 'the coarse mine has another outline'));
  assert.ok(count(far) < count(full) * .4, `${count(far)} of ${count(full)} triangles`);
}

// The faces of crystals fill their sheet: each has light and dark in it, and an edge that catches the light.
const { SIDES, TIPS, gemFaces } = await import('../js/render/vfx/gem-face.js');
const size = 256, sheet = gemFaces({ size });
assert.equal(sheet.length, size * size * 4);
for (const [u, v, w, h] of [...SIDES, ...TIPS]) {
  assert.ok(u >= 0 && v >= 0 && u + w <= 1 && v + h <= 1);
  let dark = 255, light = 0;
  for (let j = 0.3; j < 0.6; j += 0.02) for (let i = 0.35; i < 0.65; i += 0.02) { const tone = sheet[(Math.floor((v + j * h) * size) * size + Math.floor((u + i * w) * size)) * 4 + 3]; dark = Math.min(dark, tone); light = Math.max(light, tone); }
  assert.ok(light - dark > 12, 'a face without any painting');
}
// Nothing of a stalagmite looks down: light comes from the side and from above, and such places were black spots.
for (const lod of [0, 1, 2]) { const { normal } = dripShape(3, lod).attributes; for (let i = 0; i < normal.count; i++) assert.ok(normal.getY(i) >= 0, 'a face of dripstone that looks down'); }
console.log('Cavern checks passed (60 seeds)');
