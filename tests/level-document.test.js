import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEVELS } from '../js/data/levels.js';
import { T } from '../js/data/tiles.js';
import { generateLevel } from '../js/gameplay/worldgen.js';
import { documentFromWorld, validateLevelDocument, worldFromDocument } from '../js/gameplay/level-document.js';

test('a generated level survives JSON and can be loaded independently', () => {
  const world = generateLevel(0);
  world.tiles[0] = T.ASH;
  world.tiles[1] = T.LAVA;
  const doc = documentFromWorld(LEVELS[0], world);
  const parsed = JSON.parse(JSON.stringify(doc));
  const restored = worldFromDocument(parsed);
  assert.deepEqual(restored.tiles, world.tiles);
  assert.deepEqual(restored.elev, world.elev);
  assert.deepEqual(restored.spawn, world.spawn);
  assert.equal(restored.entities.length, world.entities.length);
  assert.equal(restored.entities[0].editorId, 'entity-0');
  assert.equal(restored.info.buildings[0].editorId, 'building-0');
  restored.tiles[0] = T.GRASS;
  restored.entities.pop();
  assert.equal(parsed.world.tiles[0], T.ASH);
  assert.equal(parsed.world.entities.length, world.entities.length);
});

test('invalid data is rejected before map construction', () => {
  const doc = documentFromWorld(LEVELS[0], generateLevel(0));
  const check = (change) => {
    const invalid = structuredClone(doc);
    change(invalid);
    assert.throws(() => validateLevelDocument(invalid));
  };
  check((d) => { d.version = 2; });
  check((d) => { d.world.W = -1; });
  check((d) => { d.world.tiles[0] = 999; });
  check((d) => { d.world.elev.pop(); });
  check((d) => { d.world.spawn.x = -1; });
  check((d) => { d.world.entities[0].y = d.world.H; });
  check((d) => { d.world.entities[1].editorId = d.world.entities[0].editorId; });
});
