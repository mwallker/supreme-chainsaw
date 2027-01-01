import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Dice, randomSeed } from '../js/gameplay/dice.js';
import { mulberry32 } from '../js/rng.js';
import { Game } from '../js/gameplay/game.js';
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

test('a game starts its dice from the seed, and a save goes on where it stopped', () => {
  assert.equal(new Game({ seed: 5, level: 0 }).state.dice, 5);
  assert.notEqual(new Game({ level: 0 }).state.dice, new Game({ level: 0 }).state.dice);
  const G = new Game({ seed: 5, level: 0 });
  G.dice.int(1, 6);
  const text = JSON.stringify(G.serialize()), a = new Game({ save: JSON.parse(text) }), b = new Game({ save: JSON.parse(text), seed: 99 });
  assert.equal(a.state.dice, G.state.dice);
  const next = G.dice.next();
  assert.deepEqual([a.dice.next(), b.dice.next()], [next, next], 'the saved position counts, not a seed given beside it');
  const old = JSON.parse(text);
  delete old.state.dice; // a save from before
  assert.ok(Number.isInteger(new Game({ save: old }).state.dice));
});

// A draw or a clock that the seed does not know would make two runs differ.
test('the rules use neither Math.random nor Date.now', () => {
  const dir = new URL('../js/gameplay/', import.meta.url);
  const found = fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.js')).flatMap((f) =>
    fs.readFileSync(new URL(f, dir), 'utf8').split('\n').flatMap((line, i) => (/Math\.random|Date\.now|\bpick\b.*from '\.\.\/util\.js'|randomCode/.test(line) ? [`${f}:${i + 1}`] : [])));
  assert.deepEqual(found, []);
});
