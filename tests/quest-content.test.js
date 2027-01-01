import assert from 'node:assert/strict';
import { test } from 'node:test';
import { questEncounter, questJournal, questOptions, setQuestDefinitions, signalQuestEvent } from '../js/gameplay/quests.js';
import { setDialogueDefinitions, talks, talksFor } from '../js/gameplay/talks.js';

test('independent simulations can use different quest definitions', () => {
  const state = () => ({ level: 0, quests: {}, entities: {} });
  const draft = state(), other = state();
  const quest = {
    id: 'editor-quest', level: 0, title: 'Find the marker',
    offer: { target: 'guide', label: 'Ask', objective: 'Ask the guide', hint: '', to: 'find', text: 'Go.' },
    nodes: { find: { objective: 'Find it', edges: [{ on: 'found', to: 'done' }] }, done: { objective: 'Done', status: 'completed' } },
    encounters: [{ id: 'draft-fight', hpMul: 2 }],
  };
  setQuestDefinitions(draft, [quest]);
  assert.equal(questJournal(draft)[0].id, 'editor-quest');
  assert.ok(!questJournal(other).some((entry) => entry.id === 'editor-quest'));
  assert.equal(questOptions(draft, {}, { questId: quest.id, questSite: 'guide' })[0].label, 'Ask');
  assert.equal(questEncounter(0, 'draft-fight', draft).hpMul, 2);
  assert.equal(questEncounter(0, 'draft-fight', other), undefined);
  draft.quests[quest.id] = { node: 'find', flags: {}, history: [] };
  signalQuestEvent({ state: draft, log() {} }, 'found');
  assert.equal(draft.quests[quest.id].node, 'done');
});

test('dialogue books are isolated by simulation', () => {
  const first = {}, second = {}, target = { questId: 'draft', questSite: 'guide' };
  const lines = [{ who: target, greet: [{ say: 'Welcome.' }], nodes: { start: { replies: [] } } }];
  setDialogueDefinitions(first, lines);
  assert.equal(talksFor(first).linesOf(target).greet[0].say, 'Welcome.');
  assert.equal(talksFor(second), talks);
  assert.equal(talksFor(second).linesOf(target), undefined);
});
