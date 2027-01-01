import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEVELS } from '../js/data/levels.js';
import { KIND, NPC } from '../js/data/enums.js';
import { T } from '../js/data/tiles.js';
import { Game } from '../js/gameplay/game.js';
import { hx, hz } from '../js/gameplay/hex.js';
import { documentFromWorld } from '../js/gameplay/level-document.js';
import { questJournal } from '../js/gameplay/quests.js';
import { talksFor } from '../js/gameplay/talks.js';
import { generateLevel } from '../js/gameplay/worldgen.js';

test('a draft starts an isolated simulation with its own quests and dialogue', () => {
  const document = documentFromWorld(LEVELS[0], generateLevel(0));
  document.world.tiles[0] = T.ASH;
  const { x, y } = document.world.spawn;
  document.world.entities.push({ editorId: 'placed-guide', kind: KIND.NPC, type: NPC.QUEST_CONTACT, name: 'Guide', x, y, questId: 'editor-quest', questSite: 'guide' });
  document.quests.push({
    id: 'editor-quest', level: 0, title: 'The test',
    offer: { target: 'guide', label: 'Ask', objective: 'Ask the guide', hint: '', to: 'find', text: 'Go.' },
    nodes: { find: { objective: 'Find it' } }, encounters: [], regions: [],
    sites: [{ site: 'guide', kind: KIND.NPC, type: NPC.QUEST_CONTACT, name: 'Guide', wx: hx(x, y), wz: hz(x, y) }],
  });
  document.dialogues.push({ who: { questId: 'editor-quest', questSite: 'guide' }, greet: [{ say: 'Welcome.' }], nodes: { start: { replies: [] } } });
  const game = new Game({ levelDocument: document, headless: true });
  const guide = Object.values(game.state.entities).find((entity) => entity.questId === 'editor-quest');
  assert.equal(Object.values(game.state.entities).filter((entity) => entity.questId === 'editor-quest').length, 1);
  assert.equal(questJournal(game.state)[0].id, 'editor-quest');
  assert.equal(talksFor(game.state).linesOf(guide).greet[0].say, 'Welcome.');
  assert.equal(game.map.tiles[0], T.ASH);
  game.map.tiles[0] = T.DEEP;
  game.removeEnt(guide.id);
  assert.equal(document.world.tiles[0], T.ASH);
  const restart = new Game({ levelDocument: document, headless: true });
  assert.equal(restart.map.tiles[0], T.ASH);
  assert.ok(Object.values(restart.state.entities).some((entity) => entity.questId === 'editor-quest'));
});
