// @ts-check
/** @import { Dialogue } from './types.js' */
// What people say. `who` picks the person by the fields of their entity. The first greeting whose conditions hold opens the talk. A reply
// `does` something of the quest (`quest:` and the id of its action) and is there only while the quest offers that; without `say` the answer
// is that of the quest. Conditions are those of the quests, see js/gameplay/quests.js.
import { FLAG, NODE, ON, SITE, WARDENS } from './quests.js';
import { AUTHORED_LEVELS } from './authored-levels.js';

const courier = (/** @type {string} */ questSite) => ({ questId: 'missing_courier', questSite });
const deed = (/** @type {string} */ action) => 'quest:' + action;
const papers = { all: [{ flag: FLAG.UNIFORM }, { flag: FLAG.PAPERS }] };

/** For people without lines of their own. */
export const FALLBACK = { greet: [{ say: 'Yes?' }], bye: 'Goodbye.' };

/** @type {Dialogue[]} */
export const DIALOGUES = [
  {
    who: courier(SITE.MARA),
    greet: [
      { when: [{ stage: ['none'] }], say: 'My brother Iven carries letters along the east road. He should have been back by now.' },
      { when: [{ stage: [NODE.RETURN] }], say: 'You’re back. Did you find him?' },
      { when: [{ stage: [NODE.FAILURE_RETURN] }], say: 'You’re back. Where is Iven?' },
      { when: [{ stage: [NODE.COMPLETE] }], say: 'Iven is home and asleep. I won’t forget what you did.' },
      { when: [{ stage: [NODE.FAILED_REPORTED] }], say: 'I need some time alone.' },
      { say: 'Any word of Iven?' },
    ],
    bye: 'I have to go.',
    nodes: { start: { replies: [
      { id: 'where', line: 'Where was he going?', when: [{ stage: ['none', NODE.SEARCH] }], say: 'East, past the pond. The teamster by the road sees every wagon that goes that way.' },
      { id: 'accept', line: 'I’ll find him.', does: deed('accept'), say: 'Thank you. Nobody here knows where he was taken. Ask along the east road.' },
      { id: 'report', line: 'Iven is free. He’s on his way home.', does: deed(ON.REPORT), say: 'He’s alive! Please, take this. It’s all I have.' },
      { id: 'loss', line: 'Iven is dead. I’m sorry.', does: deed(ON.REPORT_LOSS), say: 'Then he isn’t coming home. Thank you for telling me the truth.' },
    ] } },
  },
  {
    who: courier(SITE.WITNESS),
    greet: [{ when: [{ stage: [NODE.TRAIL] }], say: 'Did you find where that wagon went?' }, { say: 'Mind the wheels. What do you need?' }],
    bye: 'Safe travels.',
    nodes: { start: { replies: [
      { id: 'ask', line: 'Have you seen a courier called Iven?', does: deed(ON.ASK) },
    ] } },
  },
  {
    who: courier(SITE.SENTRY),
    greet: [
      { when: [{ stage: [NODE.AUTHORIZED] }], say: 'The cage is open. Be quick about it.' },
      { when: [{ cleared: WARDENS }], say: 'The wardens are dead. I’m not dying for that cage.' },
      { when: [{ stage: [NODE.RETURN, NODE.COMPLETE] }], say: 'There’s nobody left in there. Move along.' },
      { say: 'That’s far enough. State your business, or take the road back.' },
    ],
    bye: 'Just passing through.',
    nodes: { start: { replies: [
      { id: 'inspect', line: 'Who are you holding in there?', does: deed(ON.INSPECT) },
      { id: 'tip', line: 'Does anyone watch the uphill side?', does: deed(ON.REQUEST_TIP) },
      { id: 'bribe', line: 'You never saw me. Agreed?', does: deed(ON.BRIBE), say: 'Saw who? The cage is unlocked.' },
      { id: 'transfer', line: 'I’m here for the prisoner. This is the signed order.', does: deed(ON.TRANSFER), when: [papers], say: 'Everything’s signed. He’s yours.' },
      { id: 'bluff', line: 'I’m here for the prisoner. You’ll have to take my word for it.', does: deed(ON.TRANSFER), when: [{ not: papers }], note: 'Risky', say: 'No order, no prisoner. Wardens! To the yard!' },
      { id: 'challenge', line: 'Open that cage, or I will.', does: deed(ON.CHALLENGE), say: 'Wardens! To the yard!' },
    ] } },
  },
];
DIALOGUES.push(...AUTHORED_LEVELS.flatMap((document) => document.dialogues));
