import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { LEVELS } from '../js/data/levels.js';
import { generateLevel, generateLevelDefinition } from '../js/gameplay/worldgen.js';

const hashes = [
  '3c910cbaa1bb853d10d733d915fdd38b20ef67b35c05f364de564b97c41c72ff',
  '646dc71cb7c7a0a29211fe47256ab42d0075984a6fb18227ed6d920a142bcb69',
  '6e41c2d66edde7828712c45c52d3ca40568f21a89790e20ee740de19811ed26e',
  '27bf676f51c5793914da9e4831d7229120732ab4ebdf379e31905695b625fb35',
  '2cc817fbc64ee4cb779baa30b102e0feed45bb210f090c8afb5288e2bead0667',
];
const digest = (world) => createHash('sha256').update(JSON.stringify(world)).digest('hex');

test('existing levels keep their generated worlds when supplied explicitly', () => {
  for (let i = 0; i < hashes.length; i++) {
    assert.equal(digest(generateLevel(i)), hashes[i]);
    assert.equal(digest(generateLevelDefinition(LEVELS[i], i)), hashes[i]);
  }
});

test('an independent definition produces a deterministic world without changing campaign data', () => {
  const definition = structuredClone(LEVELS[0]);
  definition.id = 'editor-draft';
  definition.seed += 100;
  definition.encounters = definition.encounters.map((encounter) => encounter.id ? { ...encounter, id: `draft-${encounter.id}` } : encounter);
  const before = JSON.stringify(definition);
  const first = generateLevelDefinition(definition);
  assert.equal(first.info.encounters[0].id, 'draft-g1');
  assert.equal(digest(first), digest(generateLevelDefinition(definition)));
  assert.equal(JSON.stringify(definition), before);
  assert.equal(LEVELS[0].id, 'greenwood');
});
