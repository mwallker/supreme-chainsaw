// The same seed and the same actions give the same result: headless fights and a stretch of the wandering world, each
// ending in a state whose hash is written down in fixtures/replay.json. A change of the rules or of their data changes the hashes;
// when it is meant to, write them anew with `UPDATE_REPLAY=1 node tests/replay.test.js`. A change that only tidies code must not.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { Game } from '../js/sim/game.js';
import { botPrep } from '../js/sim/bots.js';
import { applyRulesFor, makeCtx, defaultOptions, runDefault, useConsumable } from '../js/sim/interact.js';
import { ITEMS } from '../js/data/items.js';
import { KIND } from '../js/data/enums.js';
import { OPTION } from '../js/sim/enums.js';
import { LEVELS } from '../js/data/levels.js';
import { CLASSES } from '../js/data/classes.js';
import { mulberry32 } from '../js/rng.js';

const FILE = new URL('fixtures/replay.json', import.meta.url);
const SEEDS = [1, 2, 3];

const hashOf = (state) => createHash('sha1').update(JSON.stringify(state, (k, v) => (k === 'dice' ? undefined : v))).digest('hex').slice(0, 16);

function start(seed, opts) {
  Math.random = mulberry32(seed);
  const G = new Game({ seed, ...opts });
  const party = Object.keys(CLASSES).map((cls, i) => {
    const { eid } = G.addPlayer('b' + i, { name: 'Bot' + i, cls, color: '#4fa3ff', attrs: { ...CLASSES[cls].attrs } });
    G.botPlayers.add(eid);
    return G.ent(eid);
  });
  return { G, party };
}

/** Every fight of the three levels, one after the other, with bots on both sides. */
function fights(seed) {
  let t = 0;
  const { G, party } = start(seed, { headless: true, clock: () => t });
  const out = {};
  for (let L = 0; L < LEVELS.length; L++) {
    if (L) G.loadLevel(L);
    for (const enc of LEVELS[L].encounters) {
      if (enc.checkpoint) continue;
      const info = G.state.levelInfo.encounters.find((e) => e.id === enc.id);
      for (const p of party) {
        p.hp = p.maxHp; p.downed = false; p.st = {};
        botPrep(G, p);
        G.place(p, ...G.freeTileNear(info.entry[0] + Math.sign(info.x - info.entry[0]) * 4, info.entry[1]));
      }
      G.startCombat(Object.values(G.state.entities).filter((e) => e.grp === enc.id && !e.dead).map((e) => e.id));
      G.runCombat(40);
      G.drain();
      G.state.combat = null;
      out[`fight ${seed} ${enc.id}`] = hashOf(G.state);
    }
  }
  return out;
}

/** Every item used on everything, and everything done with bare hands: what is gathered, quenched, smashed and drunk. */
function handling(seed) {
  let t = 0;
  const { G, party } = start(seed, { headless: true, clock: () => t });
  const e = party[0], out = {};
  for (let L = 0; L < LEVELS.length; L++) {
    if (L) G.loadLevel(L);
    for (const target of Object.values(G.state.entities)) {
      if (target.kind !== KIND.ENEMY && target.kind !== KIND.OBJECT) continue;
      if (target.kind === KIND.ENEMY) target.dead = true;
      G.place(e, ...G.freeTileNear(target.x, target.y));
      for (const id of Object.keys(ITEMS)) {
        if (!G.ent(target.id)) break;
        const stack = { id, q: 3, d: { hot: G.state.time } };
        e.inv = [stack];
        const [rule] = applyRulesFor(G.state, G.map, e, stack, target, target.x, target.y);
        if (rule) rule.run(G, makeCtx(G.state, G.map, e, stack, target, target.x, target.y));
      }
      for (const { id } of G.ent(target.id) ? defaultOptions(G.state, e, target) : []) {
        if (id !== OPTION.TRAVEL && id !== OPTION.TALK && id !== OPTION.ATTACK) runDefault(G, e.pid, e, target, id);
      }
      for (const id of Object.keys(ITEMS)) if (ITEMS[id].use) { e.inv = [{ id, q: 1 }]; useConsumable(G, e, e.inv[0]); }
      e.hp = e.maxHp; e.downed = false; e.st = {};
      G.flushTimers();
    }
    G.drain();
    out[`handling ${seed} ${L}`] = hashOf(G.state);
  }
  return out;
}

/** Three minutes of each level under a storm and a dust wind: wandering, spreading fire, rain and lightning. */
function wandering(seed) {
  let t = 0;
  const { G } = start(seed, { clock: () => t });
  const out = {};
  for (let L = 0; L < LEVELS.length; L++) {
    if (L) G.loadLevel(L);
    for (const wx of ['storm', 'dust']) {
      G.state.wx = wx;
      for (let i = 0; i < 900; i++) { t += 100; G.tick(); }
      G.drain();
      out[`world ${seed} ${L} ${wx}`] = hashOf(G.state);
    }
  }
  return out;
}

test('a seed and the same actions end in the same state', () => {
  const real = Math.random, now = {};
  try { for (const seed of SEEDS) Object.assign(now, fights(seed), wandering(seed), handling(seed)); } finally { Math.random = real; }
  if (process.env.UPDATE_REPLAY) fs.writeFileSync(FILE, JSON.stringify(now, null, 1) + '\n');
  const was = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  assert.deepEqual(now, was);
});
