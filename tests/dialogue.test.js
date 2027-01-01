// Talks: the engine by itself with lines of its own, then in the game with the lines and quests of the campaign.
import assert from 'node:assert/strict';
import test from 'node:test';
import { DIALOGUES, FALLBACK } from '../js/data/dialogues.js';
import { QUESTS } from '../js/data/quests.js';
import { Dialogues } from '../js/gameplay/dialogue.js';
import { Game } from '../js/gameplay/game.js';
import { talks } from '../js/gameplay/talks.js';

const char = (name, cls = 'sellsword') => ({ name, cls, color: '#fff', attrs: {} });

function scene() {
  const player = (id, x, gold) => ({ id, pid: id, kind: 'player', name: id.toUpperCase(), color: '#123456', online: true, x, y: 10, gold });
  const state = { talks: {}, combat: null, entities: { a: player('a', 10, 1), b: player('b', 12, 9), far: player('far', 60, 9), n: { id: 'n', kind: 'npc', type: 'guard', name: 'Guard', x: 11, y: 10 } } };
  const done = [], told = [];
  const rules = {
    options: (_, actor) => [{ id: 'pay', label: 'Pay', cost: ['gold', 5], ...(actor.gold < 5 && { locked: 'Too little' }) }, { id: 'odd', label: 'Something new' }],
    perform: (_, actor, target, id) => { done.push([actor.id, id]); return { say: 'Done.', notes: ['Noted'] }; },
    holds: (_, actor, target, when) => when.every((name) => name === actor.id),
  };
  const engine = new Dialogues({ fallback: FALLBACK, dialogues: [{ who: { type: 'guard' }, greet: [{ when: ['b'], say: 'You again.' }, { say: 'Halt.' }], nodes: {
    start: { replies: [{ id: 'coin', line: 'Take this.', does: 'pay' }, { id: 'ask', line: 'Why?', say: 'Because.', once: true, to: 'more' }, { id: 'secret', line: 'We have met.', when: ['b'], say: 'True.' }] },
    more: { replies: [{ id: 'back', line: 'I see.', to: 'start' }] },
  } }] }, rules);
  const game = { state, tell: (pid, text) => told.push([pid, text]) }, { a, b, far, n } = state.entities;
  return { engine, game, state, a, b, far, n, done, told, ids: (who) => engine.options(state, state.talks.n, who.id).map((o) => o.id), act: (who, op, id) => engine.act(game, who, { op, npc: 'n', id }) };
}

test('a talk goes from node to node, answers, and forgets what is said once', () => {
  const { engine, game, state, a, n, ids, act, done } = scene();
  engine.start(game, a, n);
  assert.equal(state.talks.n.log[0].text, 'Halt.');
  assert.deepEqual(ids(a), ['coin', 'ask', 'odd']);
  act(a, 'say', 'coin'); // he cannot pay
  assert.deepEqual(done, []);
  act(a, 'say', 'ask');
  assert.deepEqual(state.talks.n.log.slice(1).map((l) => l.text), ['Why?', 'Because.']);
  assert.deepEqual(ids(a), ['back', 'odd']);
  act(a, 'say', 'back');
  assert.deepEqual(ids(a), ['coin', 'odd']);
  act(a, 'say', 'odd');
  assert.deepEqual(done, [['a', 'odd']]);
  assert.deepEqual(state.talks.n.log.slice(-2), [{ npc: true, text: 'Done.' }, { note: true, text: 'Noted' }]);
  act(a, 'leave');
  assert.deepEqual(state.talks, {});
});

test('listeners vote, see what only they could say, and get the word from the speaker', () => {
  const { engine, game, state, a, b, far, n, ids, act, done } = scene();
  engine.start(game, a, n);
  engine.start(game, b, n); // comes to a talk that is going on
  act(far, 'listen');
  const talk = state.talks.n;
  assert.deepEqual([talk.by, talk.hear], ['a', ['b', 'far']]);
  assert.deepEqual(engine.options(state, talk, 'b').filter((o) => o.mine).map((o) => o.id), ['coin', 'secret'], 'b has the money and has met him');
  act(b, 'say', 'ask');
  assert.equal(talk.log.length, 1, 'a listener says nothing');
  act(b, 'vote', 'ask'); act(far, 'vote', 'ask'); act(far, 'vote', 'coin');
  assert.deepEqual(talk.votes, { b: 'ask', far: 'ask' }, 'nobody votes for what the speaker cannot say');
  act(far, 'vote', 'ask');
  assert.deepEqual(talk.votes, { b: 'ask' }, 'voting again takes the vote back');
  act(far, 'ask');
  assert.deepEqual(talk.wants, {}, 'too far away for the word');
  act(b, 'ask', 'secret');
  assert.deepEqual(engine.options(state, talk, 'a').at(-1), { id: 'pass:b', line: 'We have met.', pass: 'b' });
  act(a, 'say', 'pass:b');
  assert.deepEqual([talk.by, talk.hear, talk.votes, talk.wants], ['b', ['far', 'a'], {}, {}]);
  assert.deepEqual(ids(b), ['coin', 'ask', 'secret', 'odd']);
  act(b, 'say', 'coin');
  assert.deepEqual(done, [['b', 'pay']], 'the one who speaks pays');
});

test('a talk ends when it cannot go on', () => {
  for (const end of [(s) => { s.a.online = false; }, (s) => { s.a.x = 40; }, (s) => { s.n.dead = true; }, (s) => { s.a.downed = true; }]) {
    const s = scene();
    s.engine.start(s.game, s.a, s.n);
    s.engine.tidy(s.game);
    assert.ok(s.state.talks.n);
    end(s);
    s.engine.tidy(s.game);
    assert.deepEqual(s.state.talks, {});
  }
  const s = scene();
  s.engine.start(s.game, s.a, s.n);
  s.act(s.far, 'listen');
  s.state.combat = {};
  s.engine.tidy(s.game);
  assert.deepEqual(s.state.talks, {});
  assert.deepEqual(s.told, [['a', 'Guard: “Halt.”'], ['far', 'Guard: “Halt.”']], 'the last words are not lost');
});

test('the lines of the campaign fit its quests', () => {
  for (const { who, nodes, greet } of DIALOGUES) {
    const quest = QUESTS.find((q) => q.id === who.questId), edges = Object.values(quest.nodes).flatMap((node) => node.edges || []);
    assert.ok(quest.sites.some((s) => s.site === who.questSite), `${who.questSite} is on the map`);
    assert.ok(!greet.at(-1).when, `${who.questSite} always has something to say`);
    const stages = [...greet, ...Object.values(nodes).flatMap((node) => node.replies)].flatMap((l) => l.when || []).flatMap((c) => c.stage || []);
    for (const stage of stages) assert.ok(stage === 'none' || quest.nodes[stage], `${stage} is a node`);
    for (const { replies } of Object.values(nodes)) for (const { id, does, say, to } of replies) {
      if (to) assert.ok(nodes[to], `${id} leads to ${to}`);
      if (!does) { assert.ok(say, `${id} is answered`); continue; }
      const on = does.replace('quest:', '');
      assert.ok(on === 'accept' && quest.offer.target === who.questSite || edges.some((e) => e.on === on && e.target === who.questSite), `${id} does ${does}`);
    }
  }
});

test('in the game: Mara gives the quest in a talk, a letter shows its text, and a fight ends the talk', () => {
  const game = new Game({ headless: true }), eid = game.addPlayer('p', char('Ann')).eid, player = game.ent(eid);
  const at = (role) => Object.values(game.state.entities).find((e) => e.questSite === role), act = (a) => game.handleAction('p', a);
  const say = (role, id) => act({ type: 'talk', op: 'say', npc: at(role).id, id });
  act({ type: 'interact', target: at('mara').id });
  const talk = game.state.talks[at('mara').id];
  assert.equal(talk.by, eid);
  assert.equal(game.state.quests.missing_courier, undefined, 'a click is no promise');
  assert.deepEqual(talks.options(game.state, talk, eid).map((o) => o.id), ['where', 'accept']);
  say('mara', 'accept');
  assert.equal(game.state.quests.missing_courier.node, 'search');
  assert.match(talk.log.at(-1).text, /New objective: Find out/);
  act({ type: 'interact', target: at('wagon_note').id, opt: 'quest:read_note' });
  assert.equal(game.state.talks[at('mara').id], undefined);
  assert.match(game.state.talks[at('wagon_note').id].log[0].text, /Keep Iven in the yard cage/);
  act({ type: 'interact', target: at('sentry').id });
  game.drain();
  say('sentry', 'bluff');
  assert.ok(game.state.combat);
  assert.deepEqual(game.state.talks, {});
  assert.match(game.drain().priv.at(-1).msg, /Stockade Sentry: “No order, no prisoner/);
  assert.deepEqual(new Game({ save: JSON.parse(JSON.stringify(game.serialize())) }).state.talks, {});
  assert.ok(player);
});
