// The trees of the playground: every biome has a mixture of them, and none stands where it would be in the way.
import assert from 'node:assert/strict';
import test from 'node:test';
import { CELL, hx, hz, worldToHex } from '../js/gameplay/hex.js';
import { ELEV, WorldMap } from '../js/gameplay/map.js';
import { T } from '../js/data/tiles.js';
import { biomes, layoutBiome, SIDE } from '../js/render/vfx/biome-profiles.js';
import { stage } from '../js/render/vfx/stage.js';
import { SOLID } from '../js/render/vfx/cave-plan.js';
import { groves, planGrove } from '../js/render/vfx/groves.js';
import { species } from '../js/blueprints/tree-species.js';
import { loadParts } from '../js/render/vfx/biome-parts.js';

await loadParts(['halls']); // the caverns are laid out by their own code

function grow(biome, seed, extra) {
  const map = new WorldMap(SIDE, SIDE, new Uint8Array(SIDE * SIDE));
  layoutBiome(map, biome, seed, 'hill');
  const level = (x, z) => { const [i, j] = worldToHex(x, z); return map.inb(i, j) ? map.elev[map.idx(i, j)] : 0; };
  const rock = (x, z) => !!biome.look?.cave && level(x, z) >= SOLID;
  return { map, rock, trees: planGrove({ biome, seed, map, height: (x, z) => level(x, z) * ELEV, taken: rock, ...extra }) };
}

test('every biome has trees of several species, shapes and seeds', () => {
  for (const biome of biomes) {
    if (biome.id === 'empty') { assert.deepEqual(grow(biome, 718).trees, []); continue; }
    for (const { species: kind, shape } of groves[biome.id].kinds) assert.ok(species[kind]?.shapes[shape], `${biome.id}: a ${kind} has no shape "${shape}"`);
    const { trees } = grow(biome, 718), plans = new Set(trees.map((t) => t.plan));
    assert.ok(trees.length >= groves[biome.id].many / 2, `${biome.id}: only ${trees.length} trees found a place`);
    assert.ok(new Set([...plans].map((p) => p.species)).size >= Math.min(3, trees.length - 1), `${biome.id}: too few species`);
    assert.ok(plans.size >= Math.min(5, trees.length) && plans.size <= 9, `${biome.id}: ${plans.size} different trees`);
  }
});

test('trees keep off the stage, water, paths and rock, and out of the sight of a camera', () => {
  const view = { x: hx(stage.x, stage.y), z: hz(stage.x, stage.y) };
  for (const biome of biomes) for (const seed of [718, 5]) {
    const { map, rock, trees } = grow(biome, seed, { views: [view] });
    for (const { x, z } of trees) {
      const at = `${biome.id} ${seed}: tree at ${x.toFixed(1)}, ${z.toFixed(1)}`, tile = map.tile(...worldToHex(x, z)), dx = x - view.x, dz = z - view.z;
      assert.ok(Math.hypot(dx, dz) > stage.radius + CELL / 2, `${at} is on the stage`);
      assert.ok(![T.SHALLOW, T.DEEP, T.LAVA].includes(tile) && (biome.look.cave || tile !== T.DIRT), `${at} is in water or on a path`);
      assert.ok(!rock(x, z), `${at} is in the rock`);
      assert.ok(!((dx + dz) * Math.SQRT1_2 > 0 && (dx + dz) * Math.SQRT1_2 < 6 && Math.abs(dx - dz) * Math.SQRT1_2 < 1.4), `${at} hides the stage`);
    }
  }
});

test('the same seed gives the same trees, and another one others', () => {
  const at = (seed) => JSON.stringify(grow(biomes.find((b) => b.id === 'greenwood'), seed).trees.map(({ x, z, yaw, scale, plan }) => [x, z, yaw, scale, plan.species, plan.shape, plan.high]));
  assert.equal(at(718), at(718));
  assert.notEqual(at(718), at(719));
});
