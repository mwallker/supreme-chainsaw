// The hill of the playground: it leaves the stage and the water alone, rises gently on one side and breaks off on the others.
import assert from 'node:assert/strict';
import { biomes, biomeWater, hill, hillLevel, layoutBiome, SIDE } from '../js/render/vfx/biome-profiles.js';
import { stage } from '../js/render/vfx/stage.js';
import { FIRST, HOME, PLOT } from '../js/render/vfx/relief.js';
import { WorldMap } from '../js/gameplay/map.js';
import { CELL, hx, hz, worldToHex } from '../js/gameplay/hex.js';
import { loadParts } from '../js/render/vfx/biome-parts.js';

await loadParts(['halls']); // the caverns are laid out by their own code

for (const biome of biomes) for (const seed of [718, 1, 42, 99]) {
  const map = new WorldMap(SIDE, SIDE, new Uint8Array(SIDE * SIDE)), name = `${biome.id} ${seed}`;
  const at = (x, y) => map.elev[map.idx(x, y)], onPlot = (x, y) => x >= FIRST.x && y >= FIRST.y && x < FIRST.x + PLOT && y < FIRST.y + PLOT;
  layoutBiome(map, biome, seed, 'hill');
  if (biome.look?.cave) continue; // rock of its own, see caverns.test.js
  if (!hill.stands(biome)) { assert.ok(map.elev.every((e, k) => e === 0 || biome.relief && !onPlot(k % SIDE, Math.floor(k / SIDE))), `${name}: must stay flat`); continue; }
  const heights = [];
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const px = hx(x, y), pz = hz(x, y);
    if (Math.hypot(px - hx(stage.x, stage.y), pz - hz(stage.x, stage.y)) < stage.radius + CELL) assert.equal(at(x, y), 0, `${name}: the stage must stay flat`);
    if (at(x, y)) assert.ok(!biomeWater(biome, px - hx(stage.x, stage.y), y, seed), `${name}: water on the hill`);
    if (onPlot(x, y)) heights.push(at(x, y));
  }
  assert.equal(Math.max(...heights), hill.high, `${name}: the hill has its full height`);
  // Along the middle one level at a time from the west, on average over at least a metre and a half, and all of them at once in the east.
  const [, y] = worldToHex(HOME.x, HOME.z + 6.3), row = Array.from({ length: PLOT }, (_, x) => at(FIRST.x + x, y)), end = row.findLastIndex((e) => e > 0);
  for (let x = 1; x <= end; x++) assert.ok(Math.abs(row[x] - row[x - 1]) <= 1, `${name}: the gentle side has a step at ${x}`);
  assert.ok(row.indexOf(hill.high) * CELL > hill.high * 1.5, `${name}: the gentle side is too steep`);
  assert.equal(row[end] - row[end + 1], hill.high, `${name}: no cliff in the east`);
  // and to the south, below the highest part
  const [x] = worldToHex(HOME.x + 16.3, HOME.z), column = Array.from({ length: 40 }, (_, k) => at(x, FIRST.y + k)), last = column.findLastIndex((e) => e > 0);
  assert.ok(column[last] - column[last + 1] >= hill.high - 1, `${name}: no cliff in the south`);
  // The camera visits the ground below, not the rock.
  assert.equal(hillLevel(hill.foot.x, hill.foot.z, seed), 0, `${name}: the camera stands in the rock`);
}

// The other grounds are as they were.
const map = new WorldMap(SIDE, SIDE, new Uint8Array(SIDE * SIDE));
layoutBiome(map, biomes.find((b) => b.id === 'greenwood'), 718);
assert.ok(map.elev.every((e) => e === 0));
layoutBiome(map, biomes.find((b) => b.id === 'greenwood'), 718, 'slope');
assert.deepEqual([...new Set(map.elev)].sort(), [0, 1]);
console.log('Hill checks passed');
