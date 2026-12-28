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
    attrs: { might: 5, finesse: 3, intellect: 2, vigor: 5 }, skills: [SKILL.cleave, SKILL.shield_bash, SKILL.rally],
    eq: { weapon: ITEM.rusty_sword, offhand: ITEM.wooden_shield, armor: ITEM.padded_tunic },
    inv: [[ITEM.healing_potion, 2], [ITEM.tinderbox, 1], [ITEM.flask_water, 1], [ITEM.torch, 1], [ITEM.gold, 15]] },
  ranger: { n: 'Ranger', glyph: '➶', d: 'Archer and scout. Coats arrows with whatever is lying around.',
    attrs: { might: 3, finesse: 6, intellect: 2, vigor: 4 }, skills: [SKILL.aimed_shot, SKILL.flare_shot, SKILL.dash],
    eq: { weapon: ITEM.short_bow, armor: ITEM.leather_armor },
    inv: [[ITEM.arrows, 24], [ITEM.dagger, 1], [ITEM.ember_paste, 1], [ITEM.healing_potion, 1], [ITEM.torch, 1], [ITEM.gold, 15]] },
  alchemist: { n: 'Alchemist', glyph: '⚗', d: 'Brews, bombs and pastes. Throwing costs only 1 AP.',
    attrs: { might: 3, finesse: 4, intellect: 5, vigor: 3 }, skills: [SKILL.acid_splash, SKILL.mend], passive: 'quick_toss',
    eq: { weapon: ITEM.dagger, armor: ITEM.padded_tunic },
    inv: [[ITEM.mortar, 1], [ITEM.empty_flask, 2], [ITEM.flask_water, 2], [ITEM.flask_oil, 2], [ITEM.cloth, 2], [ITEM.healroot, 2], [ITEM.fire_bomb, 2], [ITEM.healing_potion, 1], [ITEM.smoke_bomb, 1], [ITEM.torch, 1], [ITEM.gold, 20]] },
  elementalist: { n: 'Elementalist', glyph: '✧', d: 'Fire, frost and lightning at first, then wind, earth and nature. The environment is the weapon.',
    attrs: { might: 2, finesse: 3, intellect: 6, vigor: 4 }, skills: [SKILL.firebolt, SKILL.frost_ray, SKILL.lightning, SKILL.rain],
    // new elements arrive as the Elementalist grows: wind, earth and nature
    learn: { 2: [SKILL.gust], 3: [SKILL.stone_wall], 4: [SKILL.thornvine], 5: [SKILL.cleansing_rain], 6: [SKILL.rockfall], 7: [SKILL.whirlwind], 8: [SKILL.tremor], 9: [SKILL.regrow] },
    eq: { weapon: ITEM.oak_staff, armor: ITEM.padded_tunic },
    inv: [[ITEM.healing_potion, 1], [ITEM.tinderbox, 1], [ITEM.torch, 1], [ITEM.nightsight, 1], [ITEM.gold, 15]] },
});
/** @type {Record<keyof typeof rows, CharacterClass>} */
export const CLASSES = rows;
export const CLASS = idsOf(CLASSES);
export const FREE_POINTS = 3;
export const PLAYER_COLORS = ['#4fa3ff', '#ff6b6b', '#5fd38d', '#ffb84d', '#c38bff', '#4fe3d6'];
