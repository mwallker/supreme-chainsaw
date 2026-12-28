// @ts-check
/** @import { AttrId, CharacterClass } from './types.js' */
import { SKILL } from './casts.js';
import { idsOf } from './enums.js';
import { ITEM } from './items.js';

/** @type {Record<AttrId, { n: string, d: string }>} */
export const ATTRS = {
  might: { n: 'Might', d: 'Melee damage and object throw range; reduces object throw AP.' },
  finesse: { n: 'Finesse', d: 'Ranged & dagger damage, initiative, crit chance, movement.' },
  intellect: { n: 'Intellect', d: 'Spell and staff damage, healing.' },
  vigor: { n: 'Vigor', d: 'Health (+4 HP per point).' },
};
const rows = /** @satisfies {Record<string, CharacterClass>} */ ({
  sellsword: { n: 'Sellsword', glyph: '⚔', d: 'Frontliner. Sword, shield and a stubborn streak.',
    attrs: { might: 5, finesse: 3, intellect: 2, vigor: 5 }, skills: [SKILL.CLEAVE, SKILL.SHIELD_BASH, SKILL.RALLY],
    eq: { weapon: ITEM.RUSTY_SWORD, offhand: ITEM.WOODEN_SHIELD, armor: ITEM.PADDED_TUNIC },
    inv: [[ITEM.HEALING_POTION, 2], [ITEM.TINDERBOX, 1], [ITEM.FLASK_WATER, 1], [ITEM.TORCH, 1], [ITEM.GOLD, 15]] },
  ranger: { n: 'Ranger', glyph: '➶', d: 'Archer and scout. Coats arrows with whatever is lying around.',
    attrs: { might: 3, finesse: 6, intellect: 2, vigor: 4 }, skills: [SKILL.AIMED_SHOT, SKILL.FLARE_SHOT, SKILL.DASH],
    eq: { weapon: ITEM.SHORT_BOW, armor: ITEM.LEATHER_ARMOR },
    inv: [[ITEM.ARROWS, 24], [ITEM.DAGGER, 1], [ITEM.EMBER_PASTE, 1], [ITEM.HEALING_POTION, 1], [ITEM.TORCH, 1], [ITEM.GOLD, 15]] },
  alchemist: { n: 'Alchemist', glyph: '⚗', d: 'Brews, bombs and pastes. Throwing costs only 1 AP.',
    attrs: { might: 3, finesse: 4, intellect: 5, vigor: 3 }, skills: [SKILL.ACID_SPLASH, SKILL.MEND], passive: 'quick_toss',
    eq: { weapon: ITEM.DAGGER, armor: ITEM.PADDED_TUNIC },
    inv: [[ITEM.MORTAR, 1], [ITEM.EMPTY_FLASK, 2], [ITEM.FLASK_WATER, 2], [ITEM.FLASK_OIL, 2], [ITEM.CLOTH, 2], [ITEM.HEALROOT, 2], [ITEM.FIRE_BOMB, 2], [ITEM.HEALING_POTION, 1], [ITEM.SMOKE_BOMB, 1], [ITEM.TORCH, 1], [ITEM.GOLD, 20]] },
  elementalist: { n: 'Elementalist', glyph: '✧', d: 'Fire, frost and lightning at first, then wind, earth and nature. The environment is the weapon.',
    attrs: { might: 2, finesse: 3, intellect: 6, vigor: 4 }, skills: [SKILL.FIREBOLT, SKILL.FROST_RAY, SKILL.LIGHTNING, SKILL.RAIN],
    // new elements arrive as the Elementalist grows: wind, earth and nature
    learn: { 2: [SKILL.GUST], 3: [SKILL.STONE_WALL], 4: [SKILL.THORNVINE], 5: [SKILL.CLEANSING_RAIN], 6: [SKILL.ROCKFALL], 7: [SKILL.WHIRLWIND], 8: [SKILL.TREMOR], 9: [SKILL.REGROW] },
    eq: { weapon: ITEM.OAK_STAFF, armor: ITEM.PADDED_TUNIC },
    inv: [[ITEM.HEALING_POTION, 1], [ITEM.TINDERBOX, 1], [ITEM.TORCH, 1], [ITEM.NIGHTSIGHT, 1], [ITEM.GOLD, 15]] },
});
/** @type {Record<keyof typeof rows, CharacterClass>} */
export const CLASSES = rows;
export const CLASS = idsOf(CLASSES);
export const FREE_POINTS = 3;
export const PLAYER_COLORS = ['#4fa3ff', '#ff6b6b', '#5fd38d', '#ffb84d', '#c38bff', '#4fe3d6'];
