import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AUTHORED_LEVELS } from '../js/data/authored-levels.js';
import { LEVELS } from '../js/data/levels.js';
import { KIND, NPC } from '../js/data/enums.js';
import { T } from '../js/data/tiles.js';
import { hx, hz } from '../js/gameplay/hex.js';
import { documentFromWorld } from '../js/gameplay/level-document.js';
import { generateLevel } from '../js/gameplay/worldgen.js';

test('a registered level loads its saved world and quest at its campaign position', async () => {
  const document = documentFromWorld(LEVELS[0], generateLevel(0));
  document.definition.id = 'authored-harbor';
  document.world.tiles[0] = T.ASH;
  const { x, y } = document.world.spawn;
  document.world.entities.push({ editorId: 'guide', kind: KIND.NPC, type: NPC.QUEST_CONTACT, name: 'Guide', x, y, questId: 'harbor-quest', questSite: 'guide' });
  document.quests.push({ id: 'harbor-quest', level: 0, title: 'Harbor',
    offer: { target: 'guide', label: 'Ask', objective: 'Ask', hint: '', to: 'find', text: 'Go.' },
    nodes: { find: { objective: 'Find it' } }, encounters: [], regions: [],
    sites: [{ site: 'guide', kind: KIND.NPC, type: NPC.QUEST_CONTACT, name: 'Guide', wx: hx(x, y), wz: hz(x, y) }] });
  document.dialogues.push({ who: { questId: 'harbor-quest', questSite: 'guide' }, greet: [{ say: 'Welcome.' }], nodes: { start: { replies: [] } } });
  AUTHORED_LEVELS.push(document);
  const index = LEVELS.push(document.definition) - 1;
  const { Game } = await import('../js/gameplay/game.js');
  const { questJournal } = await import('../js/gameplay/quests.js');
  const { talksFor } = await import('../js/gameplay/talks.js');
  const game = new Game({ level: index, headless: true });
  const guides = Object.values(game.state.entities).filter((entity) => entity.questId === 'harbor-quest');
  assert.equal(game.map.tiles[0], T.ASH);
  assert.equal(guides.length, 1);
  assert.equal(questJournal(game.state)[0].id, 'harbor-quest');
  assert.equal(talksFor(game.state).linesOf(guides[0]).greet[0].say, 'Welcome.');
});
