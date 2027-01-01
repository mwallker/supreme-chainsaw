// @ts-check
/** @import { Condition, Edge, Quest } from './types.js' */
import { ENEMY } from './enemies.js';
import { ATTR, EVENT, KIND, NPC, QUEST_STATUS } from './enums.js';
import { ITEM } from './items.js';
import { OBJECT } from './objects.js';
import { AUTHORED_LEVELS } from './authored-levels.js';
import { LEVELS } from './levels.js';

/** Who and what the quest puts on the map. */
export const SITE = Object.freeze({
  CAPTIVE: 'captive', WAGON_NOTE: 'wagon_note', LEDGER: 'ledger', SENTRY: 'sentry', CELL: 'cell', HATCH: 'hatch', MARA: 'mara', WITNESS: 'witness',
  UNIFORM: 'uniform', KEY: 'key', WARDENS: 'wardens',
});
/** The stages of the quest: the keys of `nodes`. */
export const NODE = Object.freeze({
  FAILURE_RETURN: 'failure_return', BREACH: 'breach', ALARM: 'alarm', APPROACH: 'approach', RETURN: 'return', SEARCH: 'search',
  ABANDONED: 'abandoned', TRAIL: 'trail', AUTHORIZED: 'authorized', COMPLETE: 'complete', FAILED_REPORTED: 'failed_reported',
  FAILED_UNREPORTED: 'failed_unreported',
});
/** The ids of actions, which set off an edge as the events of the game do. */
export const ON = Object.freeze({
  READ_NOTE: 'read_note', READ_LEDGER: 'read_ledger', INSPECT: 'inspect', ASK: 'ask', REQUEST_TIP: 'request_tip', COPY_ORDER: 'copy_order',
  TAKE_UNIFORM: 'take_uniform', STEAL_KEY: 'steal_key', BRIBE: 'bribe', TRANSFER: 'transfer', UNLOCK_HATCH: 'unlock_hatch', CHALLENGE: 'challenge',
  ESCORT: 'escort', FORCE_CAGE: 'force_cage', REPORT: 'report', REPORT_LOSS: 'report_loss',
});
/** What the party has learnt. */
const CLUE = Object.freeze({
  WAGON_NOTE: 'wagon_note', TRANSFER_LEDGER: 'transfer_ledger', SENTRY_CAPTIVE: 'sentry_captive', TEAMSTER_WAGON: 'teamster_wagon',
  WAGON_TRACKS: 'wagon_tracks', CAMP_RUMOR: 'camp_rumor', SENTRY_PATROL: 'sentry_patrol', BRIBE_FUNDS: 'bribe_funds',
});
/** What the party has done or taken: the keys of `set`. */
export const FLAG = Object.freeze({
  PAPERS: 'papers', UNIFORM: 'uniform', KEY: 'key', CLEARANCE: 'clearance',
});
/** How Iven got out. */
const METHOD = Object.freeze({
  STEALTH: 'stealth', DISGUISE: 'disguise', BRIBERY: 'bribery', COMBAT: 'combat',
});
export const WARDENS = 'ash_stockade';
const WAGON_TURN = 'wagon_turn';
/** @type {Condition} */
const alerted = { alerted: WARDENS };
/** @type {Condition} */
const quiet = { alerted: WARDENS, is: false };
/** @type {Condition} */
const defeated = { cleared: WARDENS };
/** @type {(flag: string) => Condition} */
const has = (flag) => ({ flag });
/** @type {(flag: string) => Condition} */
const untouched = (flag) => ({ flag, is: false });
/** @type {Partial<Edge>} */
const loss = { to: NODE.FAILURE_RETURN, text: 'Iven died in the yard cage. Return to Mara to tell her what happened.' };
/** @type {Edge} */
const captiveDeath = { on: EVENT.SITE_DIED, target: SITE.CAPTIVE, ...loss };
/** @type {(on: string, target: string, label: string, success: Partial<Edge>) => Edge[]} */
const discovery = (on, target, label, success) => [
  { on, target, label, when: [{ siteDead: SITE.CAPTIVE }], ...loss },
  { on, target, label, when: [defeated], to: NODE.BREACH,
    text: 'Iven is held in the yard cage at Ash Stockade. The wardens are already down.' },
  { on, target, label, when: [alerted], to: NODE.ALARM,
    text: 'Iven is held in the yard cage at Ash Stockade. The wardens are already on alert.' },
  { on, target, label, to: NODE.APPROACH, ...success },
];
const discover = [
  ...discovery(ON.READ_NOTE, SITE.WAGON_NOTE, 'Read the torn note', { clue: CLUE.WAGON_NOTE,
    text: 'The note reads, “Keep Iven in the yard cage at Ash Stockade. Spare keys go uphill, away from the gate.”' }),
  ...discovery(ON.READ_LEDGER, SITE.LEDGER, 'Read the transfer ledger', { clue: CLUE.TRANSFER_LEDGER, set: { papers: true },
    text: 'Iven is held at Ash Stockade. You copy a signed transfer order from the ledger.' }),
  ...discovery(ON.INSPECT, SITE.SENTRY, 'Ask who is being held', { clue: CLUE.SENTRY_CAPTIVE,
    say: 'Iven? He’s in the yard cage. Why do you ask?' }),
];
/** @type {(method: string, text: string) => Partial<Edge>} */
const release = (method, text) => ({ to: NODE.RETURN, set: { method }, open: [SITE.CELL, SITE.HATCH], despawn: [SITE.CAPTIVE], text });
/** @type {Edge} */
const alarm = { on: EVENT.ENCOUNTER_ALERTED, target: WARDENS, to: NODE.ALARM,
  text: 'The stockade is on alert. The sentry has sealed the service hatch and suspended all transfers.' };
/** @type {Edge} */
const alreadyClear = { on: EVENT.ENTER, when: [defeated], to: NODE.BREACH,
  text: 'With the wardens defeated, the yard cage is unguarded.' };
/** @type {Edge} */
const wardensCleared = { ...alreadyClear, on: EVENT.ENCOUNTER_CLEARED, target: WARDENS };

// Edges for the same trigger are tested in order.
/** @type {Quest[]} */
export const QUESTS = [{
  id: 'missing_courier',
  level: 0,
  title: 'The Missing Courier',
  offer: {
    target: SITE.MARA, label: 'Ask about the missing courier', objective: 'Speak to Mara near the village campfire.',
    hint: 'Look for the teal diamond beside the campfire.',
    to: NODE.SEARCH, text: 'Mara asks you to bring back her brother Iven, a courier who never returned. Nobody in the village knows where he is held.',
  },
  encounters: [{ id: WARDENS, hpMul: 1.15 }],
  regions: [{ id: WAGON_TURN, wx: 25.75, wz: 23.63, radius: 1 }],
  // Positions in metres on Greenwood's fixed seed, whatever the size of a cell. The stockade is north of the pond.
  sites: [
    { site: SITE.MARA, kind: KIND.NPC, type: NPC.QUEST_CONTACT, name: 'Mara', wx: 15.75, wz: 23.63, color: '#496e7a' },
    { site: SITE.WITNESS, kind: KIND.NPC, type: NPC.QUEST_CONTACT, name: 'Roadside Teamster', wx: 24, wz: 24.93, color: '#8a693b' },
    { site: SITE.WAGON_NOTE, kind: KIND.OBJECT, type: OBJECT.QUEST_LEDGER, name: 'Torn Note', wx: 26, wz: 23.2, installOnRestore: true },
    { site: SITE.LEDGER, kind: KIND.OBJECT, type: OBJECT.QUEST_LEDGER, name: 'Transfer Ledger', wx: 27.5, wz: 21.47 },
    { site: SITE.UNIFORM, kind: KIND.OBJECT, type: OBJECT.QUEST_CACHE, name: 'Guard Kit', wx: 29.75, wz: 21.03 },
    { site: SITE.KEY, kind: KIND.OBJECT, type: OBJECT.QUEST_CACHE, name: 'Spare Key Cache', wx: 30.3, wz: 19.01 },
    { site: SITE.SENTRY, kind: KIND.NPC, type: NPC.QUEST_CONTACT, name: 'Stockade Sentry', wx: 32.25, wz: 21.03, color: '#834039' },
    { site: SITE.CELL, kind: KIND.OBJECT, type: OBJECT.QUEST_CELL, name: 'Yard Cage', wx: 34.25, wz: 19.3 },
    { site: SITE.CAPTIVE, kind: KIND.NPC, type: NPC.QUEST_CAPTIVE, name: 'Captive', wx: 34.25, wz: 19.3,
      color: '#7c6757', vulnerable: true, hp: 18, maxHp: 18, st: {}, restoreAt: SITE.CELL },
    { site: SITE.HATCH, kind: KIND.OBJECT, type: OBJECT.QUEST_HATCH, name: 'Service Hatch', wx: 33.3, wz: 19.01 },
    { site: SITE.WARDENS, kind: KIND.ENEMY, type: ENEMY.BANDIT, name: 'Stockade Warden', wx: 37.75, wz: 18.44, grp: WARDENS, stationary: true, noticeRange: 3 },
    { site: SITE.WARDENS, kind: KIND.ENEMY, type: ENEMY.BANDIT_ARCHER, name: 'Stockade Lookout', wx: 37.75, wz: 20.17, grp: WARDENS, stationary: true, noticeRange: 3 },
  ],
  edges: [{ on: EVENT.LEAVE_LEVEL, to: NODE.ABANDONED, text: 'The party left Greenwood before reporting back to Mara.' }],
  nodes: {
    search: {
      objective: 'Find out where Iven was taken. Ask around along the east road.',
      hint: 'Start with the teamster, or follow the road and look for signs of the wagon yourself.',
      markers: [SITE.WITNESS],
      edges: [
        { on: ON.ASK, target: SITE.WITNESS, label: 'Ask about Iven', to: NODE.TRAIL, clue: CLUE.TEAMSTER_WAGON,
          say: 'A wagon turned north just before the pond. Its drivers left a transfer ledger beside the trail.' },
        { on: EVENT.REGION_ENTERED, target: WAGON_TURN, to: NODE.TRAIL, clue: CLUE.WAGON_TRACKS,
          text: 'Fresh wagon ruts leave the road near the pond. A scrap of paper is caught beside them.' },
        { on: EVENT.RESTED, target: OBJECT.CAMPFIRE, when: [{ not: { clue: CLUE.CAMP_RUMOR } }], clue: CLUE.CAMP_RUMOR,
          text: 'At the campfire, you hear a driver mention a wagon heading east. The roadside teamster may have seen it.' },
        ...discover,
      ],
    },
    trail: {
      objective: 'Follow the wagon trail north of the road and look for the transfer ledger.',
      hint: 'The trail turns off the road just before the pond. Check the ledger or search the wagon ruts for a torn note.',
      markers: [SITE.LEDGER, { target: SITE.WAGON_NOTE, when: [{ visited: WAGON_TURN }] }],
      edges: discover,
    },
    approach: {
      objective: 'Get Iven out of Ash Stockade.',
      hint: 'The sentry takes 8 gold or a signed order presented in uniform. A guard kit is near the trail and the spare hatch key is uphill. Stay out of the wardens’ sight.',
      markers: [SITE.SENTRY, SITE.CELL, { target: SITE.HATCH, when: [has(FLAG.KEY)] }],
      edges: [
        captiveDeath, alarm, wardensCleared,
        { on: ON.REQUEST_TIP, target: SITE.SENTRY, label: 'Ask about the stockade’s blind side',
          when: [quiet, { any: [{ clue: CLUE.WAGON_NOTE }, { attribute: [ATTR.INTELLECT, 7] }] }, { not: { clue: CLUE.SENTRY_PATROL } }],
          clue: CLUE.SENTRY_PATROL, say: 'The wardens watch the yard from the east. Take the uphill trail if you want to avoid them.' },
        { on: EVENT.ITEM_COLLECTED, target: ITEM.GOLD, when: [{ item: [ITEM.GOLD, 8] }, { not: { clue: CLUE.BRIBE_FUNDS } }],
          clue: CLUE.BRIBE_FUNDS, text: 'You have enough gold to try bribing the sentry.' },
        { on: ON.COPY_ORDER, target: SITE.LEDGER, label: 'Copy the signed transfer order', when: [untouched(FLAG.PAPERS)],
          set: { papers: true }, text: 'You copy a signed transfer order. The sentry will also expect a guard uniform.' },
        { on: ON.TAKE_UNIFORM, target: SITE.UNIFORM, label: 'Take a guard uniform', when: [untouched(FLAG.UNIFORM)],
          set: { uniform: true }, text: 'You take a spare uniform from the guard kit.' },
        { on: ON.STEAL_KEY, target: SITE.KEY, label: 'Steal the spare hatch key', when: [untouched(FLAG.KEY)],
          set: { key: true }, text: 'You pocket the key. It opens the service hatch on the north side of the cage.' },
        { on: ON.BRIBE, target: SITE.SENTRY, label: 'Bribe the sentry (8 gold)', when: [quiet], cost: [ITEM.GOLD, 8],
          to: NODE.AUTHORIZED, set: { clearance: METHOD.BRIBERY }, text: 'The sentry pockets the gold and leaves the yard cage unlocked.' },
        { on: ON.TRANSFER, target: SITE.SENTRY, label: 'Present the signed order in uniform', when: [quiet, has(FLAG.UNIFORM), has(FLAG.PAPERS)],
          to: NODE.AUTHORIZED, set: { clearance: METHOD.DISGUISE }, text: 'The sentry accepts the transfer order and unlocks the cage for pickup.' },
        { on: ON.TRANSFER, target: SITE.SENTRY, label: 'Bluff without full credentials (risky)', when: [quiet],
          to: NODE.ALARM, aggro: WARDENS, text: 'The sentry spots the missing credentials and calls the wardens. The hatch is sealed.' },
        { on: ON.UNLOCK_HATCH, target: SITE.HATCH, label: 'Free Iven through the hatch', when: [quiet, has(FLAG.KEY)],
          ...release(METHOD.STEALTH, 'You open the service hatch with the stolen key. Iven slips out and heads for the village.') },
        { on: ON.CHALLENGE, target: SITE.SENTRY, label: 'Challenge the wardens', to: NODE.ALARM, aggro: WARDENS,
          text: 'The sentry calls the wardens into the yard.' },
      ],
    },
    authorized: {
      objective: 'Open the yard cage and get Iven out before the wardens are alerted.',
      hint: 'Approach the cage from the sentry’s side. If the wardens spot you, they will revoke your clearance.',
      markers: [SITE.CELL],
      edges: [
        captiveDeath, alarm, wardensCleared,
        { on: ON.ESCORT, target: SITE.CELL, label: 'Walk Iven out as a prisoner transfer', when: [{ flag: FLAG.CLEARANCE, is: METHOD.DISGUISE }],
          ...release(METHOD.DISGUISE, 'You walk Iven out as a prisoner transfer. He heads home once the stockade is out of sight.') },
        { on: ON.ESCORT, target: SITE.CELL, label: 'Free Iven while the sentry looks away',
          ...release(METHOD.BRIBERY, 'The sentry looks the other way while Iven slips out of the unlocked cage.') },
      ],
    },
    alarm: {
      objective: 'Defeat the stockade wardens.',
      hint: 'The hatch, bribes and transfers are blocked. Keep blasts, fire and poison away from the cage. Iven can be hurt.',
      markers: [SITE.WARDENS],
      edges: [captiveDeath, alreadyClear, wardensCleared],
    },
    breach: {
      objective: 'Open the unguarded yard cage and free Iven.',
      hint: 'Use the cage interaction to break its lock. Keep Iven clear of lingering hazards.',
      markers: [SITE.CELL],
      edges: [
        captiveDeath,
        { on: ON.FORCE_CAGE, target: SITE.CELL, label: 'Break the cage lock and free Iven',
          ...release(METHOD.COMBAT, 'You break the cage lock. With the wardens defeated, Iven makes it safely out of the stockade.') },
      ],
    },
    return: {
      objective: 'Return to Mara at the village campfire.',
      hint: 'Iven has left the stockade. Talk to Mara to report the rescue.',
      markers: [SITE.MARA],
      edges: [{ on: ON.REPORT, target: SITE.MARA, label: 'Report Iven’s rescue', to: NODE.COMPLETE,
        reward: [[ITEM.GOLD, 20], [ITEM.HEALING_POTION, 1]], text: 'Iven made it home. Mara thanks you and gives you 20 gold and a healing potion.' }],
    },
    failure_return: {
      status: QUEST_STATUS.FAILED,
      handoff: true,
      objective: 'Tell Mara what happened to Iven.',
      hint: 'Return to the village campfire after the fight. Mara will hear your report even though the rescue failed.',
      markers: [SITE.MARA],
      edges: [
        { on: ON.REPORT_LOSS, target: SITE.MARA, label: 'Tell Mara that Iven died', to: NODE.FAILED_REPORTED,
          text: 'You tell Mara that Iven died. She thanks you for bringing her the truth.' },
        { on: EVENT.LEAVE_LEVEL, to: NODE.FAILED_UNREPORTED, text: 'The party left Greenwood without telling Mara what happened to Iven.' },
      ],
    },
    failed_reported: { status: QUEST_STATUS.FAILED, objective: 'You told Mara that Iven died.' },
    failed_unreported: { status: QUEST_STATUS.FAILED, objective: 'Iven died. The party left Greenwood without telling Mara.' },
    complete: { status: QUEST_STATUS.COMPLETED, objective: 'Iven is home safe.' },
    abandoned: { status: QUEST_STATUS.FAILED, objective: 'The party left Greenwood before reporting to Mara.' },
  },
}];

for (const document of AUTHORED_LEVELS) {
  const level = LEVELS.findIndex((definition) => definition.id === document.definition.id);
  for (const quest of document.quests) {
    if (!quest.id || QUESTS.some((existing) => existing.id === quest.id)) throw new Error(`Invalid or duplicate quest ID: ${quest.id}`);
    QUESTS.push({ ...quest, level });
  }
}
