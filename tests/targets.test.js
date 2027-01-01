// What things are to whoever points at them: the ring and the pointer of the mouse follow from it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TARGET } from '../js/data/enums.js';
import { OBJECTS } from '../js/data/objects.js';
import { TARGETS, targetOf, topTarget } from '../js/data/targets.js';
import { OUT_OF_REACH, paintPointer, POINTERS } from '../js/ui/glass-pointers.js';

test('every kind of target has a colour and a pointer, and every object says what it is', () => {
  const kinds = Object.values(TARGET);
  assert.deepEqual(Object.keys(TARGETS).sort(), [...kinds].sort());
  assert.equal(new Set(Object.values(TARGETS).map((t) => t.color)).size, kinds.length);
  assert.deepEqual([...POINTERS].sort(), [...kinds, 'plain', OUT_OF_REACH].sort());
  for (const kind of POINTERS) assert.ok(paintPointer(kind, 16).pixels.some((v) => v > 0), kind);
  for (const [id, row] of Object.entries(OBJECTS)) assert.ok(row.target === null || kinds.includes(row.target), id);
});

test('a target is what a click would act on', () => {
  const foe = { kind: 'enemy' }, body = { kind: 'enemy', dead: true, items: [{ id: 'gold' }] }, chest = { kind: 'object', type: 'chest' };
  assert.equal(targetOf(foe), TARGET.ENEMY);
  assert.equal(targetOf(body), TARGET.LOOT);
  assert.equal(targetOf({ ...body, items: [] }), null);
  assert.equal(targetOf({ kind: 'npc', dead: true }), null);
  assert.equal(targetOf({ kind: 'object', type: 'bush', picked: 3 }), null);
  assert.equal(targetOf({ kind: 'object', type: 'stump' }), null);
  assert.equal(topTarget([chest, foe]), foe);
  assert.equal(topTarget([{ kind: 'object', type: 'stump' }, chest]), chest);
  assert.equal(topTarget([]), null);
});
