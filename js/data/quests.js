// @ts-check
/** @import { Condition, Edge, Quest } from './types.js' */
import { ENEMY } from './enemies.js';
import { ATTR, KIND, QUEST_NPC, QUEST_STATUS } from './enums.js';
import { ITEM } from './items.js';
import { OBJECT } from './objects.js';

/** Who and what the quest puts on the map. */
const SITE = Object.freeze({
  captive: 'captive', wagon_note: 'wagon_note', ledger: 'ledger', sentry: 'sentry', cell: 'cell', hatch: 'hatch', mara: 'mara', witness: 'witness',
  uniform: 'uniform', key: 'key', wardens: 'wardens',
});
/** The stages of the quest: the keys of `nodes`. */
const NODE = Object.freeze({
  failure_return: 'failure_return', breach: 'breach', alarm: 'alarm', approach: 'approach', return: 'return', search: 'search',
  abandoned: 'abandoned', trail: 'trail', authorized: 'authorized', complete: 'complete', failed_reported: 'failed_reported',
  failed_unreported: 'failed_unreported',
});
/** What sets off an edge: events of the game and the ids of actions. */
const ON = Object.freeze({
  site_died: 'site_died', read_note: 'read_note', read_ledger: 'read_ledger', inspect: 'inspect', encounter_alerted: 'encounter_alerted',
  enter: 'enter', encounter_cleared: 'encounter_cleared', leave_level: 'leave_level', ask: 'ask', region_entered: 'region_entered', rested: 'rested',
  request_tip: 'request_tip', item_collected: 'item_collected', copy_order: 'copy_order', take_uniform: 'take_uniform', steal_key: 'steal_key',
  bribe: 'bribe', transfer: 'transfer', unlock_hatch: 'unlock_hatch', challenge: 'challenge', escort: 'escort', force_cage: 'force_cage',
  report: 'report', report_loss: 'report_loss',
});
/** What the party has learnt. */
const CLUE = Object.freeze({
  wagon_note: 'wagon_note', transfer_ledger: 'transfer_ledger', sentry_captive: 'sentry_captive', teamster_wagon: 'teamster_wagon',
  wagon_tracks: 'wagon_tracks', camp_rumor: 'camp_rumor', sentry_patrol: 'sentry_patrol', bribe_funds: 'bribe_funds',
});
/** What the party has done or taken: the keys of `set`. */
const FLAG = Object.freeze({
  papers: 'papers', uniform: 'uniform', key: 'key', clearance: 'clearance',
});
/** How Iven got out. */
const METHOD = Object.freeze({
  stealth: 'stealth', disguise: 'disguise', bribery: 'bribery', combat: 'combat',
});
const WARDENS = 'ash_stockade';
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
const loss = { to: NODE.failure_return, text: 'Iven died in the yard cage. Return to Mara to tell her what happened.' };
/** @type {Edge} */
const captiveDeath = { on: ON.site_died, target: SITE.captive, ...loss };
/** @type {(on: string, target: string, label: string, success: Partial<Edge>) => Edge[]} */
const discovery = (on, target, label, success) => [
  { on, target, label, when: [{ siteDead: SITE.captive }], ...loss },
  { on, target, label, when: [defeated], to: NODE.breach,
    text: 'Iven is held in the yard cage at Ash Stockade. The wardens are already down.' },
  { on, target, label, when: [alerted], to: NODE.alarm,
    text: 'Iven is held in the yard cage at Ash Stockade. The wardens are already on alert.' },
  { on, target, label, to: NODE.approach, ...success },
];
const discover = [
  ...discovery(ON.read_note, SITE.wagon_note, 'Read the torn note', { clue: CLUE.wagon_note,
    text: 'The note reads, “Keep Iven in the yard cage at Ash Stockade. Spare keys go uphill, away from the gate.”' }),
  ...discovery(ON.read_ledger, SITE.ledger, 'Read the transfer ledger', { clue: CLUE.transfer_ledger, set: { papers: true },
    text: 'Iven is held at Ash Stockade. You copy a signed transfer order from the ledger.' }),
  ...discovery(ON.inspect, SITE.sentry, 'Ask who is being held', { clue: CLUE.sentry_captive,
    say: 'Iven? He’s in the yard cage. Why do you ask?' }),
];
/** @type {(method: string, text: string) => Partial<Edge>} */
const release = (method, text) => ({ to: NODE.return, set: { method }, open: [SITE.cell, SITE.hatch], despawn: [SITE.captive], text });
/** @type {Edge} */
const alarm = { on: ON.encounter_alerted, target: WARDENS, to: NODE.alarm,
  text: 'The stockade is on alert. The sentry has sealed the service hatch and suspended all transfers.' };
/** @type {Edge} */
const alreadyClear = { on: ON.enter, when: [defeated], to: NODE.breach,
  text: 'With the wardens defeated, the yard cage is unguarded.' };
/** @type {Edge} */
const wardensCleared = { ...alreadyClear, on: ON.encounter_cleared, target: WARDENS };

// Edges for the same trigger are tested in order.
/** @type {Quest[]} */
export const QUESTS = [{
  id: 'missing_courier',
  level: 0,
  title: 'The Missing Courier',
  offer: {
    target: SITE.mara, label: 'Ask about the missing courier', objective: 'Speak to Mara near the village campfire.',
    hint: 'Look for the teal diamond beside the campfire.',
    to: NODE.search, text: 'Mara asks you to bring back her brother Iven, a courier who never returned. Nobody in the village knows where he is held.',
  },
  encounters: [{ id: WARDENS, hpMul: 1.15 }],
  regions: [{ id: WAGON_TURN, wx: 25.75, wz: 23.63, radius: 1 }],
  // Positions in metres on Greenwood's fixed seed, whatever the size of a cell. The stockade is north of the pond.
  sites: [
    { site: SITE.mara, kind: KIND.npc, type: QUEST_NPC.quest_contact, name: 'Mara', wx: 15.75, wz: 23.63, color: '#496e7a' },
    { site: SITE.witness, kind: KIND.npc, type: QUEST_NPC.quest_contact, name: 'Roadside Teamster', wx: 24, wz: 24.93, color: '#8a693b' },
    { site: SITE.wagon_note, kind: KIND.object, type: OBJECT.quest_ledger, name: 'Torn Note', wx: 26, wz: 23.2, installOnRestore: true },
    { site: SITE.ledger, kind: KIND.object, type: OBJECT.quest_ledger, name: 'Transfer Ledger', wx: 27.5, wz: 21.47 },
    { site: SITE.uniform, kind: KIND.object, type: OBJECT.quest_cache, name: 'Guard Kit', wx: 29.75, wz: 21.03 },
    { site: SITE.key, kind: KIND.object, type: OBJECT.quest_cache, name: 'Spare Key Cache', wx: 30.3, wz: 19.01 },
    { site: SITE.sentry, kind: KIND.npc, type: QUEST_NPC.quest_contact, name: 'Stockade Sentry', wx: 32.25, wz: 21.03, color: '#834039' },
    { site: SITE.cell, kind: KIND.object, type: OBJECT.quest_cell, name: 'Yard Cage', wx: 34.25, wz: 19.3 },
    { site: SITE.captive, kind: KIND.npc, type: QUEST_NPC.quest_captive, name: 'Captive', wx: 34.25, wz: 19.3,
      color: '#7c6757', vulnerable: true, hp: 18, maxHp: 18, st: {}, restoreAt: SITE.cell },
    { site: SITE.hatch, kind: KIND.object, type: OBJECT.quest_hatch, name: 'Service Hatch', wx: 33.3, wz: 19.01 },
    { site: SITE.wardens, kind: KIND.enemy, type: ENEMY.bandit, name: 'Stockade Warden', wx: 37.75, wz: 18.44, grp: WARDENS, stationary: true, noticeRange: 3 },
    { site: SITE.wardens, kind: KIND.enemy, type: ENEMY.bandit_archer, name: 'Stockade Lookout', wx: 37.75, wz: 20.17, grp: WARDENS, stationary: true, noticeRange: 3 },
  ],
  edges: [{ on: ON.leave_level, to: NODE.abandoned, text: 'The party left Greenwood before reporting back to Mara.' }],
  nodes: {
    search: {
      objective: 'Find out where Iven was taken. Ask around along the east road.',
      hint: 'Start with the teamster, or follow the road and look for signs of the wagon yourself.',
      markers: [SITE.witness],
      edges: [
        { on: ON.ask, target: SITE.witness, label: 'Ask about Iven', to: NODE.trail, clue: CLUE.teamster_wagon,
          say: 'A wagon turned north just before the pond. Its drivers left a transfer ledger beside the trail.' },
        { on: ON.region_entered, target: WAGON_TURN, to: NODE.trail, clue: CLUE.wagon_tracks,
          text: 'Fresh wagon ruts leave the road near the pond. A scrap of paper is caught beside them.' },
        { on: ON.rested, target: OBJECT.campfire, when: [{ not: { clue: CLUE.camp_rumor } }], clue: CLUE.camp_rumor,
          text: 'At the campfire, you hear a driver mention a wagon heading east. The roadside teamster may have seen it.' },
        ...discover,
      ],
    },
    trail: {
      objective: 'Follow the wagon trail north of the road and look for the transfer ledger.',
      hint: 'The trail turns off the road just before the pond. Check the ledger or search the wagon ruts for a torn note.',
      markers: [SITE.ledger, { target: SITE.wagon_note, when: [{ visited: WAGON_TURN }] }],
      edges: discover,
    },
    approach: {
      objective: 'Get Iven out of Ash Stockade.',
      hint: 'The sentry takes 8 gold or a signed order presented in uniform. A guard kit is near the trail and the spare hatch key is uphill. Stay out of the wardens’ sight.',
      markers: [SITE.sentry, SITE.cell, { target: SITE.hatch, when: [has(FLAG.key)] }],
      edges: [
        captiveDeath, alarm, wardensCleared,
        { on: ON.request_tip, target: SITE.sentry, label: 'Ask about the stockade’s blind side',
          when: [quiet, { any: [{ clue: CLUE.wagon_note }, { attribute: [ATTR.intellect, 7] }] }, { not: { clue: CLUE.sentry_patrol } }],
          clue: CLUE.sentry_patrol, say: 'The wardens watch the yard from the east. Take the uphill trail if you want to avoid them.' },
        { on: ON.item_collected, target: ITEM.gold, when: [{ item: [ITEM.gold, 8] }, { not: { clue: CLUE.bribe_funds } }],
          clue: CLUE.bribe_funds, text: 'You have enough gold to try bribing the sentry.' },
        { on: ON.copy_order, target: SITE.ledger, label: 'Copy the signed transfer order', when: [untouched(FLAG.papers)],
          set: { papers: true }, text: 'You copy a signed transfer order. The sentry will also expect a guard uniform.' },
        { on: ON.take_uniform, target: SITE.uniform, label: 'Take a guard uniform', when: [untouched(FLAG.uniform)],
          set: { uniform: true }, text: 'You take a spare uniform from the guard kit.' },
        { on: ON.steal_key, target: SITE.key, label: 'Steal the spare hatch key', when: [untouched(FLAG.key)],
          set: { key: true }, text: 'You pocket the key. It opens the service hatch on the north side of the cage.' },
        { on: ON.bribe, target: SITE.sentry, label: 'Bribe the sentry (8 gold)', when: [quiet], cost: [ITEM.gold, 8],
          to: NODE.authorized, set: { clearance: METHOD.bribery }, text: 'The sentry pockets the gold and leaves the yard cage unlocked.' },
        { on: ON.transfer, target: SITE.sentry, label: 'Present the signed order in uniform', when: [quiet, has(FLAG.uniform), has(FLAG.papers)],
          to: NODE.authorized, set: { clearance: METHOD.disguise }, text: 'The sentry accepts the transfer order and unlocks the cage for pickup.' },
        { on: ON.transfer, target: SITE.sentry, label: 'Bluff without full credentials (risky)', when: [quiet],
          to: NODE.alarm, aggro: WARDENS, text: 'The sentry spots the missing credentials and calls the wardens. The hatch is sealed.' },
        { on: ON.unlock_hatch, target: SITE.hatch, label: 'Free Iven through the hatch', when: [quiet, has(FLAG.key)],
          ...release(METHOD.stealth, 'You open the service hatch with the stolen key. Iven slips out and heads for the village.') },
        { on: ON.challenge, target: SITE.sentry, label: 'Challenge the wardens', to: NODE.alarm, aggro: WARDENS,
          text: 'The sentry calls the wardens into the yard.' },
      ],
    },
    authorized: {
      objective: 'Open the yard cage and get Iven out before the wardens are alerted.',
      hint: 'Approach the cage from the sentry’s side. If the wardens spot you, they will revoke your clearance.',
      markers: [SITE.cell],
      edges: [
        captiveDeath, alarm, wardensCleared,
        { on: ON.escort, target: SITE.cell, label: 'Walk Iven out as a prisoner transfer', when: [{ flag: FLAG.clearance, is: METHOD.disguise }],
          ...release(METHOD.disguise, 'You walk Iven out as a prisoner transfer. He heads home once the stockade is out of sight.') },
        { on: ON.escort, target: SITE.cell, label: 'Free Iven while the sentry looks away',
          ...release(METHOD.bribery, 'The sentry looks the other way while Iven slips out of the unlocked cage.') },
      ],
    },
    alarm: {
      objective: 'Defeat the stockade wardens.',
      hint: 'The hatch, bribes and transfers are blocked. Keep blasts, fire and poison away from the cage. Iven can be hurt.',
      markers: [SITE.wardens],
      edges: [captiveDeath, alreadyClear, wardensCleared],
    },
    breach: {
      objective: 'Open the unguarded yard cage and free Iven.',
      hint: 'Use the cage interaction to break its lock. Keep Iven clear of lingering hazards.',
      markers: [SITE.cell],
      edges: [
        captiveDeath,
        { on: ON.force_cage, target: SITE.cell, label: 'Break the cage lock and free Iven',
          ...release(METHOD.combat, 'You break the cage lock. With the wardens defeated, Iven makes it safely out of the stockade.') },
      ],
    },
    return: {
      objective: 'Return to Mara at the village campfire.',
      hint: 'Iven has left the stockade. Talk to Mara to report the rescue.',
      markers: [SITE.mara],
      edges: [{ on: ON.report, target: SITE.mara, label: 'Report Iven’s rescue', to: NODE.complete,
        reward: [[ITEM.gold, 20], [ITEM.healing_potion, 1]], text: 'Iven made it home. Mara thanks you and gives you 20 gold and a healing potion.' }],
    },
    failure_return: {
      status: QUEST_STATUS.failed,
      handoff: true,
      objective: 'Tell Mara what happened to Iven.',
      hint: 'Return to the village campfire after the fight. Mara will hear your report even though the rescue failed.',
      markers: [SITE.mara],
      edges: [
        { on: ON.report_loss, target: SITE.mara, label: 'Tell Mara that Iven died', to: NODE.failed_reported,
          text: 'You tell Mara that Iven died. She thanks you for bringing her the truth.' },
        { on: ON.leave_level, to: NODE.failed_unreported, text: 'The party left Greenwood without telling Mara what happened to Iven.' },
      ],
    },
    failed_reported: { status: QUEST_STATUS.failed, objective: 'You told Mara that Iven died.' },
    failed_unreported: { status: QUEST_STATUS.failed, objective: 'Iven died. The party left Greenwood without telling Mara.' },
    complete: { status: QUEST_STATUS.completed, objective: 'Iven is home safe.' },
    abandoned: { status: QUEST_STATUS.failed, objective: 'The party left Greenwood before reporting to Mara.' },
  },
}];
