import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KIND, NPC } from '../js/data/enums.js';
import { OBJECT } from '../js/data/objects.js';
import { T } from '../js/data/tiles.js';
import { checkPlacement, moveEntity, paintTerrain, placeEntity, removeEntity } from '../js/gameplay/placement.js';

const makeWorld = () => ({ W: 3, H: 2, tiles: [T.GRASS, T.GRASS, T.DEEP, T.GRASS, T.GRASS, T.GRASS], elev: [0, 0, 0, 0, 0, 0], entities: [] });

test('placement and movement respect terrain and blocking without partial changes', () => {
  const world = makeWorld();
  const tree = { kind: KIND.OBJECT, type: OBJECT.TREE, x: 0, y: 0 };
  assert.equal(placeEntity(world, tree), null);
  assert.equal(checkPlacement(world, { ...tree, x: 2 }).code, 'terrain');
  assert.equal(checkPlacement(world, { ...tree, x: -1 }).code, 'out-of-bounds');
  assert.equal(checkPlacement(world, { kind: KIND.NPC, type: NPC.MERCHANT, x: 0, y: 0 }).code, 'occupied');
  const placed = world.entities[0];
  assert.equal(moveEntity(world, placed, 1, 0), null);
  assert.equal(moveEntity(world, placed, 2, 0).code, 'terrain');
  assert.deepEqual([placed.x, placed.y], [1, 0]);
  assert.equal(moveEntity(world, tree, 0, 1).code, 'not-found');
  assert.match(placed.editorId, /^entity-[0-9a-f]{32}$/);
  assert.equal(removeEntity(world, placed), true);
  assert.equal(removeEntity(world, placed), false);
});

test('water and elevation edits apply atomically', () => {
  const world = makeWorld();
  paintTerrain(world, [[0, 0], [1, 1]], { tile: T.SHALLOW, elevation: 3 });
  assert.deepEqual([world.tiles[0], world.tiles[4], world.elev[0], world.elev[4]], [T.SHALLOW, T.SHALLOW, 3, 3]);
  assert.throws(() => paintTerrain(world, [[1, 0], [3, 0]], { tile: T.DEEP }));
  assert.equal(world.tiles[1], T.GRASS);
  assert.throws(() => paintTerrain(world, [[0, 0]], { tile: 999 }));
});
