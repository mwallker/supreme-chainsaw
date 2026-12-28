// @ts-check
/** @import { Condition, Edge, Quest } from './types.js' */
// Edges for the same trigger are tested in order.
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
const loss = { to: 'failure_return', text: 'Iven died in the yard cage. Return to Mara to tell her what happened.' };
/** @type {Edge} */
const captiveDeath = { on: 'site_died', target: 'captive', ...loss };
/** @type {(on: string, target: string, label: string, success: Partial<Edge>) => Edge[]} */
const discovery = (on, target, label, success) => [
  { on, target, label, when: [{ siteDead: 'captive' }], ...loss },
  { on, target, label, when: [defeated], to: 'breach',
    text: 'Iven is held in the yard cage at Ash Stockade. The wardens are already down.' },
  { on, target, label, when: [alerted], to: 'alarm',
    text: 'Iven is held in the yard cage at Ash Stockade. The wardens are already on alert.' },
  { on, target, label, to: 'approach', ...success },
];
const discover = [
  ...discovery('read_note', 'wagon_note', 'Read the torn note', { clue: 'wagon_note',
    text: 'The note reads, “Keep Iven in the yard cage at Ash Stockade. Spare keys go uphill, away from the gate.”' }),
  ...discovery('read_ledger', 'ledger', 'Read the transfer ledger', { clue: 'transfer_ledger', set: { papers: true },
    text: 'Iven is held at Ash Stockade. You copy a signed transfer order from the ledger.' }),
  ...discovery('inspect', 'sentry', 'Ask who is being held', { clue: 'sentry_captive',
    say: 'Iven? He’s in the yard cage. Why do you ask?' }),
];
/** @type {(method: string, text: string) => Partial<Edge>} */
const release = (method, text) => ({ to: 'return', set: { method }, open: ['cell', 'hatch'], despawn: ['captive'], text });
/** @type {Edge} */
const alarm = { on: 'encounter_alerted', target: WARDENS, to: 'alarm',
  text: 'The stockade is on alert. The sentry has sealed the service hatch and suspended all transfers.' };
/** @type {Edge} */
const alreadyClear = { on: 'enter', when: [defeated], to: 'breach',
  text: 'With the wardens defeated, the yard cage is unguarded.' };
/** @type {Edge} */
const wardensCleared = { ...alreadyClear, on: 'encounter_cleared', target: WARDENS };

/** @type {Quest[]} */
export const QUESTS = [{
  id: 'missing_courier',
  level: 0,
  title: 'The Missing Courier',
  offer: {
    target: 'mara', label: 'Ask about the missing courier', objective: 'Speak to Mara near the village campfire.',
    hint: 'Look for the teal diamond beside the campfire.',
    to: 'search', text: 'Mara asks you to bring back her brother Iven, a courier who never returned. Nobody in the village knows where he is held.',
  },
  encounters: [{ id: WARDENS, hpMul: 1.15 }],
  regions: [{ id: WAGON_TURN, wx: 25.75, wz: 23.63, radius: 1 }],
  // Positions in metres on Greenwood's fixed seed, whatever the size of a cell. The stockade is north of the pond.
  sites: [
    { site: 'mara', kind: 'npc', type: 'quest_contact', name: 'Mara', wx: 15.75, wz: 23.63, color: '#496e7a' },
    { site: 'witness', kind: 'npc', type: 'quest_contact', name: 'Roadside Teamster', wx: 24, wz: 24.93, color: '#8a693b' },
    { site: 'wagon_note', kind: 'object', type: 'quest_ledger', name: 'Torn Note', wx: 26, wz: 23.2, installOnRestore: true },
    { site: 'ledger', kind: 'object', type: 'quest_ledger', name: 'Transfer Ledger', wx: 27.5, wz: 21.47 },
    { site: 'uniform', kind: 'object', type: 'quest_cache', name: 'Guard Kit', wx: 29.75, wz: 21.03 },
    { site: 'key', kind: 'object', type: 'quest_cache', name: 'Spare Key Cache', wx: 30.3, wz: 19.01 },
    { site: 'sentry', kind: 'npc', type: 'quest_contact', name: 'Stockade Sentry', wx: 32.25, wz: 21.03, color: '#834039' },
    { site: 'cell', kind: 'object', type: 'quest_cell', name: 'Yard Cage', wx: 34.25, wz: 19.3 },
    { site: 'captive', kind: 'npc', type: 'quest_captive', name: 'Captive', wx: 34.25, wz: 19.3,
      color: '#7c6757', vulnerable: true, hp: 18, maxHp: 18, st: {}, restoreAt: 'cell' },
    { site: 'hatch', kind: 'object', type: 'quest_hatch', name: 'Service Hatch', wx: 33.3, wz: 19.01 },
    { site: 'wardens', kind: 'enemy', type: 'bandit', name: 'Stockade Warden', wx: 37.75, wz: 18.44, grp: WARDENS, stationary: true, noticeRange: 3 },
    { site: 'wardens', kind: 'enemy', type: 'bandit_archer', name: 'Stockade Lookout', wx: 37.75, wz: 20.17, grp: WARDENS, stationary: true, noticeRange: 3 },
  ],
  edges: [{ on: 'leave_level', to: 'abandoned', text: 'The party left Greenwood before reporting back to Mara.' }],
  nodes: {
    search: {
      objective: 'Find out where Iven was taken. Ask around along the east road.',
      hint: 'Start with the teamster, or follow the road and look for signs of the wagon yourself.',
      markers: ['witness'],
      edges: [
        { on: 'ask', target: 'witness', label: 'Ask about Iven', to: 'trail', clue: 'teamster_wagon',
          say: 'A wagon turned north just before the pond. Its drivers left a transfer ledger beside the trail.' },
        { on: 'region_entered', target: WAGON_TURN, to: 'trail', clue: 'wagon_tracks',
          text: 'Fresh wagon ruts leave the road near the pond. A scrap of paper is caught beside them.' },
        { on: 'rested', target: 'campfire', when: [{ not: { clue: 'camp_rumor' } }], clue: 'camp_rumor',
          text: 'At the campfire, you hear a driver mention a wagon heading east. The roadside teamster may have seen it.' },
        ...discover,
      ],
    },
    trail: {
      objective: 'Follow the wagon trail north of the road and look for the transfer ledger.',
      hint: 'The trail turns off the road just before the pond. Check the ledger or search the wagon ruts for a torn note.',
      markers: ['ledger', { target: 'wagon_note', when: [{ visited: WAGON_TURN }] }],
      edges: discover,
    },
    approach: {
      objective: 'Get Iven out of Ash Stockade.',
      hint: 'The sentry takes 8 gold or a signed order presented in uniform. A guard kit is near the trail and the spare hatch key is uphill. Stay out of the wardens’ sight.',
      markers: ['sentry', 'cell', { target: 'hatch', when: [has('key')] }],
      edges: [
        captiveDeath, alarm, wardensCleared,
        { on: 'request_tip', target: 'sentry', label: 'Ask about the stockade’s blind side',
          when: [quiet, { any: [{ clue: 'wagon_note' }, { attribute: ['intellect', 7] }] }, { not: { clue: 'sentry_patrol' } }],
          clue: 'sentry_patrol', say: 'The wardens watch the yard from the east. Take the uphill trail if you want to avoid them.' },
        { on: 'item_collected', target: 'gold', when: [{ item: ['gold', 8] }, { not: { clue: 'bribe_funds' } }],
          clue: 'bribe_funds', text: 'You have enough gold to try bribing the sentry.' },
        { on: 'copy_order', target: 'ledger', label: 'Copy the signed transfer order', when: [untouched('papers')],
          set: { papers: true }, text: 'You copy a signed transfer order. The sentry will also expect a guard uniform.' },
        { on: 'take_uniform', target: 'uniform', label: 'Take a guard uniform', when: [untouched('uniform')],
          set: { uniform: true }, text: 'You take a spare uniform from the guard kit.' },
        { on: 'steal_key', target: 'key', label: 'Steal the spare hatch key', when: [untouched('key')],
          set: { key: true }, text: 'You pocket the key. It opens the service hatch on the north side of the cage.' },
        { on: 'bribe', target: 'sentry', label: 'Bribe the sentry (8 gold)', when: [quiet], cost: ['gold', 8],
          to: 'authorized', set: { clearance: 'bribery' }, text: 'The sentry pockets the gold and leaves the yard cage unlocked.' },
        { on: 'transfer', target: 'sentry', label: 'Present the signed order in uniform', when: [quiet, has('uniform'), has('papers')],
          to: 'authorized', set: { clearance: 'disguise' }, text: 'The sentry accepts the transfer order and unlocks the cage for pickup.' },
        { on: 'transfer', target: 'sentry', label: 'Bluff without full credentials (risky)', when: [quiet],
          to: 'alarm', aggro: WARDENS, text: 'The sentry spots the missing credentials and calls the wardens. The hatch is sealed.' },
        { on: 'unlock_hatch', target: 'hatch', label: 'Free Iven through the hatch', when: [quiet, has('key')],
          ...release('stealth', 'You open the service hatch with the stolen key. Iven slips out and heads for the village.') },
        { on: 'challenge', target: 'sentry', label: 'Challenge the wardens', to: 'alarm', aggro: WARDENS,
          text: 'The sentry calls the wardens into the yard.' },
      ],
    },
    authorized: {
      objective: 'Open the yard cage and get Iven out before the wardens are alerted.',
      hint: 'Approach the cage from the sentry’s side. If the wardens spot you, they will revoke your clearance.',
      markers: ['cell'],
      edges: [
        captiveDeath, alarm, wardensCleared,
        { on: 'escort', target: 'cell', label: 'Walk Iven out as a prisoner transfer', when: [{ flag: 'clearance', is: 'disguise' }],
          ...release('disguise', 'You walk Iven out as a prisoner transfer. He heads home once the stockade is out of sight.') },
        { on: 'escort', target: 'cell', label: 'Free Iven while the sentry looks away',
          ...release('bribery', 'The sentry looks the other way while Iven slips out of the unlocked cage.') },
      ],
    },
    alarm: {
      objective: 'Defeat the stockade wardens.',
      hint: 'The hatch, bribes and transfers are blocked. Keep blasts, fire and poison away from the cage. Iven can be hurt.',
      markers: ['wardens'],
      edges: [captiveDeath, alreadyClear, wardensCleared],
    },
    breach: {
      objective: 'Open the unguarded yard cage and free Iven.',
      hint: 'Use the cage interaction to break its lock. Keep Iven clear of lingering hazards.',
      markers: ['cell'],
      edges: [
        captiveDeath,
        { on: 'force_cage', target: 'cell', label: 'Break the cage lock and free Iven',
          ...release('combat', 'You break the cage lock. With the wardens defeated, Iven makes it safely out of the stockade.') },
      ],
    },
    return: {
      objective: 'Return to Mara at the village campfire.',
      hint: 'Iven has left the stockade. Talk to Mara to report the rescue.',
      markers: ['mara'],
      edges: [{ on: 'report', target: 'mara', label: 'Report Iven’s rescue', to: 'complete',
        reward: [['gold', 20], ['healing_potion', 1]], text: 'Iven made it home. Mara thanks you and gives you 20 gold and a healing potion.' }],
    },
    failure_return: {
      status: 'failed',
      handoff: true,
      objective: 'Tell Mara what happened to Iven.',
      hint: 'Return to the village campfire after the fight. Mara will hear your report even though the rescue failed.',
      markers: ['mara'],
      edges: [
        { on: 'report_loss', target: 'mara', label: 'Tell Mara that Iven died', to: 'failed_reported',
          text: 'You tell Mara that Iven died. She thanks you for bringing her the truth.' },
        { on: 'leave_level', to: 'failed_unreported', text: 'The party left Greenwood without telling Mara what happened to Iven.' },
      ],
    },
    failed_reported: { status: 'failed', objective: 'You told Mara that Iven died.' },
    failed_unreported: { status: 'failed', objective: 'Iven died. The party left Greenwood without telling Mara.' },
    complete: { status: 'completed', objective: 'Iven is home safe.' },
    abandoned: { status: 'failed', objective: 'The party left Greenwood before reporting to Mara.' },
  },
}];
