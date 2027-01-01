import test from 'node:test';
import assert from 'node:assert/strict';
import { Dice, randomSeed } from '../js/sim/dice.js';
import { mulberry32 } from '../js/rng.js';
import { discTiles } from '../js/util.js';

const dice = (seed) => new Dice({ dice: seed });

// Written down so that the C# version can be held to the same numbers: next() is each of these divided by 2^32.
const FIRST = {
  0: [1144304738, 1416247, 958946056, 627933444, 2007157716],
  1: [2693262067, 11749833, 2265367787, 4213581821, 4159151403],
  0xffffffff: [3850105811, 813802916, 3073704848, 4054706436, 3630262831],
};

test('the first numbers of known seeds', () => {
  const first = (seed) => { const d = dice(seed); return Array.from({ length: 5 }, () => d.next() * 2 ** 32); };
  assert.deepEqual(first(0), FIRST[0]);
  assert.deepEqual(first(1), FIRST[1]);
  assert.deepEqual(first(0xffffffff), FIRST[0xffffffff]);
});

test('the same numbers as mulberry32 of rng.js, and the position is all there is to save', () => {
  const state = { dice: 7 }, d = new Dice(state), ref = mulberry32(7);
  for (let i = 0; i < 1000; i++) assert.equal(d.next(), ref());
  const later = new Dice(JSON.parse(JSON.stringify(state)));
  assert.equal(later.next(), ref());
  assert.equal(state.dice >>> 0, state.dice);
});

test('int, roll, chance and cellNear stay within their bounds', () => {
  const d = dice(3), seen = new Set();
  for (let i = 0; i < 500; i++) {
    seen.add(d.int(2, 5));
    assert.ok(d.roll([4, 4]) === 4 && d.chance(1) && !d.chance(0));
    const [x, y] = d.cellNear(10, 10, 2);
    assert.ok(discTiles(10, 10, 2).some(([a, b]) => a === x && b === y));
  }
  assert.deepEqual([...seen].sort(), [2, 3, 4, 5]);
  assert.notEqual(randomSeed(), randomSeed());
});
