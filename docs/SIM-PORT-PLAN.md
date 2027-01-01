# Plan: seeded dice and types for the simulation

Status: **built.** Both parts are done; the "later" files of part 2 are not checked strictly yet. Where things differ from the plan:

- The replay (`tests/replay.test.js`) also covers wandering under a storm and a dust wind, and handling objects with every item. Its hashes
  change with the rules or their data; `UPDATE_REPLAY=1 node tests/replay.test.js` writes them anew.
- The tests that replaced `Math.random` moved with the rules (step 3), so that every commit passes.
- `AnyEntity` in `types.d.ts` lets the files that are not yet strict ask any entity for any field without narrowing by `kind`.

"Where things stand" below describes the code before the work.

The game may move to C#/Unity later. Two things make that port safer and are useful in the browser too:

1. **Seeded dice**: the same seed and the same actions give the same result, so that the JS and the C# version can be compared.
2. **Types of the core state**: the shapes that become C# classes, checked by `npm test`.

The code stays plain JavaScript with JSDoc; there is no switch to `.ts` and no compile step.

## Where things stand

Measured on `98b21ff`:

- The rules draw chance through `ri`, `roll`, `chance` and `cellNear` of `js/util.js`, which call `Math.random()`. About 100 lines in five
  files use them: `rules.js` (60), `game.js` (15), `interact.js` (11), `skills.js` (10), `ai.js` (1). Three more places call
  `Math.random()` themselves: `rollHit` in `game.js`, the lightning target and the Storm Giant in `rules.js`.
- **`new Game({ seed })` does nothing.** Many tests pass a seed, and the constructor never reads it. `state.seed` is the seed of the
  level's terrain, which is something else.
- Tests and `tools/balance.mjs` get repeatable results by replacing the global `Math.random`.
- **Headless fights already repeat.** With `Math.random` seeded, the first fight of level 1 ended in the same state twice for each of
  seeds 1, 2 and 3. The comparison left out `combat.turnStart`, which is `Date.now()` and which nothing reads.
- `js/gameplay` passes its loose type check. With the strict one it has about 2,300 errors, most of them parameters without a type.

## Part 1: seeded dice

### Design

A new `js/gameplay/dice.js`:

```js
new Dice(state)          // state: { dice: uint32 }, the game state itself
dice.next()              // 0 <= n < 1, mulberry32
dice.int(a, b)           // was ri
dice.roll([a, b])        // was roll
dice.chance(p)           // was chance
dice.cellNear(x, y, r)   // was cellNear
```

- `Game` owns it as `G.dice`. Nearly every function of the rules is given `G` already; the exception found is `spell()` in `skills.js`.
- The position is one 32-bit number in `state.dice`, so a save goes on where it stopped. mulberry32 is short and uses only 32-bit
  integers, so C# can repeat it exactly with `uint`.
- `new Game({ seed })` starts it. Without a seed, a random one is chosen. An old save without `state.dice` gets a random one too.
- Guests must not get it, or they could foresee every roll. `globalsOf()` in `net/session.js` lists what is sent, so leaving it out is
  enough. A test holds that.
- Looks stay out of it: weather drops, particles, room codes and player tokens keep `Math.random()`.

### Steps, one commit each

1. **Reference first.** `tests/replay.test.js` plays headless fights for a few seeds with the present code (global `Math.random` seeded
   by mulberry32) and stores a hash of each final state. Remove the unused `turnStart`.
2. **Add `dice.js`** with its own test: the first numbers for a known seed, written down so that C# can be held to the same ones.
3. **Move the rules over**, keeping the order of the draws. The hashes of step 1 must not change, apart from `state.dice` itself, which
   the hash leaves out. That shows that the rules are the same as before.
4. **Move tests and `balance.mjs` over** from replacing `Math.random` to a seed or a fixed `G.dice`. Seeds that tests already pass begin
   to count here; if a test then fails, find out why before choosing another seed.
5. **Close the door**: remove `ri`, `roll`, `chance` and `cellNear` from `util.js` (and `shuffle`, which nothing imports), and add a test
   that fails on `Math.random` or `Date.now` in `js/gameplay`.

### What this does not promise

- **Live play will not replay from a seed alone.** There the order of draws depends on the clock: rounds every 4 s, wandering every 1.5 s,
  timers. It would need fixed time steps and recorded actions with their times. The reference for C# is headless play.
- **C# must walk things in the same order.** Several rules draw while they go through `state.surfaces`. JavaScript gives its numeric
  keys in rising order; a C# `Dictionary` does not promise that. `state.entities` goes by the order of creation.
- **Fractions can differ in the last digits** between JS and C# (`Math.sin`, `Math.hypot`). Compare positions rounded, and hit points,
  statuses and turn order exactly.

## Part 2: types of the core state

### Design

A new `js/gameplay/types.d.ts` beside `js/data/types.d.ts`, whose names (`ItemId`, `StatusId`, `SkillId` …) it uses:

| Type | What it is |
|---|---|
| `GameState` | everything that is saved: entities, surfaces, ground, combat, quests, talks, time, round, `dice` |
| `Entity` | `Player`, `EnemyEntity`, `Npc` or `ObjectEntity`, told apart by `kind` |
| `Statuses`, `SkillSlot`, `Equipment` | what a creature carries |
| `Surface`, `Ground` | what lies on a cell |
| `Combat` | order, index, round, active |
| `Runtime` | path, queue and timers of an entity (`rtOf`), which are not saved |
| `Action` | what a player sends, told apart by `type`; it comes from the network, so its fields stay unchecked until they are tested |
| `Save` | what `serialize()` gives |

`kind` and `type` as tags map to C# subclasses or to one struct with an enum. That choice is left for the port.

### Steps, one commit each

Each file gets `// @ts-check`, which holds it to the strict check from then on. Errors now are in brackets.

1. `types.d.ts`, used by `game.js` for `this.state` and by `ent()`, `players()` and `rtOf()`. `js/gameplay` must still pass the loose check.
2. Small files without state: `rng.js` (11), `util.js` (50), `hex.js` (44), `dice.js`.
3. `entities.js` (77): factories, derived values and the bag.
4. `map.js` (179): `WorldMap`, `NavGrid`, the index, paths.

**Later, not in this plan:** `skills.js` (115), `interact.js` (136), `quests.js` (162), `game.js` (308), `rules.js` (371) and the rest. They are
easier once the shapes above exist.

Types must not change what the code does: the hashes of part 1 stay the same. Where the strict check finds a real bug, fix it in a
commit of its own.

## Order and checks

Part 1 goes first, because its hashes guard part 2. After every step: `npm test`. After part 1 also `node tools/balance.mjs --quick`, before
and after: with the same seeds it should give the same figures.

Everything runs in Node. The campaign is not launched, and nothing that is drawn changes.

## To decide

- **Show the seed to the player?** Suggested: no, only write it to the save for bug reports.
- **Save scumming**: as the dice are saved, loading again gives the same rolls for the same actions. Now each load rolls anew. Suggested:
  keep the saved dice, as that makes bugs repeatable.
