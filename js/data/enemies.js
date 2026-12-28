// @ts-check
/** @import { Enemy } from './types.js' */
import { SKILL } from './casts.js';
import { DAMAGE, ELEMENT, idsOf, TRAIL } from './enums.js';
import { ITEM } from './items.js';

// loot entries: [itemId, min, max, chance]
const rows = /** @satisfies {Record<string, Enemy>} */ ({
  wolf: { n: 'Wolf', hp: 16, speed: 12, glyph: 'W', color: '#8d8d8d', attrs: { might: 3, finesse: 5, intellect: 1, vigor: 3 },
    attack: { n: 'Bite', dmg: [3, 5], type: DAMAGE.PHYSICAL, range: 1 }, xp: 20, beast: true, darkvision: true, aggro: 6, loot: [] },
  bandit: { n: 'Bandit', hp: 24, glyph: 'B', color: '#a0522d', armor: 1, metal: true, attrs: { might: 4, finesse: 3, intellect: 2, vigor: 4 },
    attack: { n: 'Slash', dmg: [3, 5], type: DAMAGE.PHYSICAL, range: 1 }, xp: 30,
    loot: [[ITEM.GOLD, 3, 9, 1], [ITEM.CLOTH, 1, 2, 0.6], [ITEM.FLASK_OIL, 1, 1, 0.35], [ITEM.HEALING_POTION, 1, 1, 0.2], [ITEM.IRON_ORE, 1, 2, 0.25]] },
  bandit_archer: { n: 'Bandit Archer', hp: 18, glyph: 'A', color: '#b5651d', attrs: { might: 2, finesse: 5, intellect: 2, vigor: 3 },
    attack: { n: 'Shoot', dmg: [3, 5], type: DAMAGE.PHYSICAL, range: 7, proj: '#e8d9b0' }, skills: [SKILL.FLARE_SHOT], xp: 30, prefersRange: true,
    loot: [[ITEM.ARROWS, 4, 9, 0.9], [ITEM.FEATHER, 1, 3, 0.6], [ITEM.STRING, 1, 2, 0.5], [ITEM.GOLD, 2, 6, 1]] },
  slime: { n: 'Bog Slime', hp: 20, speed: 4, glyph: 'S', color: '#58b947', res: { poison: 100, fire: -25 }, trail: TRAIL.POISON, darkvision: true, attrs: { might: 3, finesse: 1, intellect: 2, vigor: 4 },
    attack: { n: 'Slam', dmg: [2, 4], type: DAMAGE.PHYSICAL, range: 1 }, skills: [SKILL.SPIT], xp: 22,
    loot: [[ITEM.SLIME_GEL, 1, 2, 1], [ITEM.NIGHTSHADE, 1, 1, 0.4]] },
  fire_imp: { n: 'Cinder Imp', hp: 16, glyph: 'I', color: '#e2552b', res: { fire: 100, frost: -50 }, deathEl: ELEMENT.FIRE, trail: TRAIL.FIRE, glow: [1, 3], attrs: { might: 2, finesse: 4, intellect: 4, vigor: 3 },
    attack: { n: 'Claw', dmg: [2, 4], type: DAMAGE.FIRE, range: 1 }, skills: [SKILL.FIREBOLT], xp: 35, prefersRange: true,
    loot: [[ITEM.EMBERROOT, 1, 2, 1], [ITEM.SULFUR, 1, 2, 0.5]] },
  frost_wisp: { n: 'Frost Wisp', hp: 18, glyph: 'F', color: '#8fdcff', res: { frost: 100, fire: -50 }, deathEl: ELEMENT.FROST, trail: TRAIL.FROST, glow: [0, 2], darkvision: true, attrs: { might: 1, finesse: 4, intellect: 4, vigor: 3 },
    attack: { n: 'Touch', dmg: [2, 4], type: DAMAGE.FROST, range: 1 }, skills: [SKILL.FROST_RAY], xp: 35, prefersRange: true,
    loot: [[ITEM.FROSTLEAF, 1, 2, 1]] },
  storm_cultist: { n: 'Storm Cultist', storm: true, hp: 22, glyph: 'C', color: '#c9b93a', res: { shock: 50 }, attrs: { might: 2, finesse: 3, intellect: 5, vigor: 3 },
    attack: { n: 'Staff', dmg: [2, 4], type: DAMAGE.PHYSICAL, range: 1 }, skills: [SKILL.LIGHTNING, SKILL.RAIN], xp: 40, prefersRange: true,
    loot: [[ITEM.STORMCAP, 1, 2, 1], [ITEM.STORM_PASTE, 1, 1, 0.4], [ITEM.GOLD, 4, 10, 0.8]] },
  skeleton: { n: 'Restless Bones', hp: 30, glyph: 'K', color: '#e8e2cf', armor: 3, metal: true, res: { poison: 100, shock: -25 }, darkvision: true, attrs: { might: 5, finesse: 2, intellect: 1, vigor: 5 },
    attack: { n: 'Rusty Blade', dmg: [4, 7], type: DAMAGE.PHYSICAL, range: 1 }, xp: 40,
    loot: [[ITEM.BONE, 1, 3, 1], [ITEM.GOLD, 4, 10, 0.7], [ITEM.IRON_INGOT, 1, 1, 0.3]] },
  ash_husk: { n: 'Ash Husk', hp: 28, glyph: 'H', color: '#6a635d', armor: 2, res: { fire: 50, poison: 100, frost: -25 }, darkvision: true, attrs: { might: 5, finesse: 2, intellect: 1, vigor: 5 },
    attack: { n: 'Charred Blade', dmg: [4, 6], type: DAMAGE.PHYSICAL, range: 1 }, skills: [SKILL.SLAM], xp: 38,
    loot: [[ITEM.CHARCOAL, 1, 2, 0.8], [ITEM.BONE, 1, 2, 0.5], [ITEM.GOLD, 3, 8, 0.6]] },
  sand_scorpion: { n: 'Sand Scorpion', hp: 22, speed: 10, glyph: 'Z', color: '#b8914f', armor: 1, res: { poison: 100, fire: 25 }, beast: true, darkvision: true, attrs: { might: 4, finesse: 5, intellect: 1, vigor: 3 },
    attack: { n: 'Sting', dmg: [3, 5], type: DAMAGE.POISON, range: 1 }, xp: 34, aggro: 6,
    loot: [[ITEM.RAW_MEAT, 1, 1, 0.5], [ITEM.GOLD, 2, 6, 0.6]] },
  dire_wolf: { n: 'Dire Wolf', hp: 48, speed: 12, glyph: 'Ω', color: '#5e5a66', boss: true, armor: 1, darkvision: true, beast: true, attrs: { might: 6, finesse: 5, intellect: 1, vigor: 6 },
    attack: { n: 'Maul', dmg: [5, 8], type: DAMAGE.PHYSICAL, range: 1 }, skills: [SKILL.CLEAVE], xp: 90, aggro: 7, loot: [[ITEM.WOLF_PELT, 2, 3, 1], [ITEM.RAW_MEAT, 2, 3, 1]] },
  barrow_king: { n: 'The Barrow King', hp: 80, glyph: 'Ψ', color: '#bfe8ff', boss: true, armor: 2, darkvision: true, glow: [0, 3], res: { poison: 100, frost: 75, fire: -25 }, attrs: { might: 7, finesse: 3, intellect: 5, vigor: 8 },
    attack: { n: 'Frostbrand', dmg: [6, 9], type: DAMAGE.PHYSICAL, range: 1 }, skills: [SKILL.FROST_NOVA, SKILL.CLEAVE], xp: 200, loot: [[ITEM.GOLD, 50, 80, 1], [ITEM.FROST_PASTE, 2, 3, 1]] },
  magma_warden: { n: 'The Magma Warden', hp: 90, glyph: 'Ж', color: '#ff6a1c', boss: true, armor: 3, darkvision: true, glow: [2, 5], trail: TRAIL.FIRE, deathEl: ELEMENT.FIRE, res: { fire: 100, poison: 100, frost: -40 }, attrs: { might: 7, finesse: 3, intellect: 5, vigor: 8 },
    attack: { n: 'Molten Maul', dmg: [6, 9], type: DAMAGE.FIRE, range: 1 }, skills: [SKILL.CLEAVE, SKILL.FIREBOLT], xp: 220, loot: [[ITEM.GOLD, 60, 90, 1], [ITEM.SULFUR, 2, 4, 1], [ITEM.EMBERROOT, 2, 3, 1]] },
  glass_colossus: { n: 'The Glass Colossus', hp: 95, glyph: 'Ψ', color: '#9fd8c8', boss: true, armor: 4, darkvision: true, res: { fire: 50, poison: 100, shock: -60 }, attrs: { might: 7, finesse: 3, intellect: 4, vigor: 8 },
    attack: { n: 'Crystal Fist', dmg: [6, 10], type: DAMAGE.PHYSICAL, range: 1 }, skills: [SKILL.CLEAVE, SKILL.TREMOR], xp: 240, loot: [[ITEM.GOLD, 70, 100, 1], [ITEM.GLASS_SHARD, 3, 5, 1], [ITEM.LENS, 1, 1, 1]] },
  storm_giant: { n: 'The Storm Giant', storm: true, hp: 100, glyph: 'Γ', color: '#8fa6d8', boss: true, armor: 2, darkvision: true, res: { shock: 75, frost: 25 }, attrs: { might: 8, finesse: 3, intellect: 5, vigor: 8 },
    attack: { n: 'Thunder Fist', dmg: [6, 10], type: DAMAGE.PHYSICAL, range: 1 }, skills: [SKILL.SLAM, SKILL.LIGHTNING], xp: 230, loot: [[ITEM.GOLD, 60, 90, 1], [ITEM.STORM_PASTE, 2, 3, 1], [ITEM.STORMCAP, 2, 3, 1]] },
  hydra: { n: 'Marsh Hydra', hp: 80, glyph: 'Ӿ', color: '#4f8f4a', boss: true, beast: true, darkvision: true, trail: TRAIL.POISON, res: { poison: 100, fire: -25 }, attrs: { might: 6, finesse: 3, intellect: 1, vigor: 8 },
    attack: { n: 'Bite', dmg: [5, 8], type: DAMAGE.PHYSICAL, range: 1 }, skills: [SKILL.SPIT, SKILL.CLEAVE], xp: 200, loot: [[ITEM.SLIME_GEL, 2, 3, 1], [ITEM.GOLD, 40, 70, 1], [ITEM.NIGHTSHADE, 1, 2, 1]] },
  warlord: { n: 'Bandit Warlord', hp: 70, glyph: 'Ω', color: '#d23c3c', armor: 3, metal: true, boss: true, attrs: { might: 7, finesse: 4, intellect: 2, vigor: 7 },
    attack: { n: 'Greataxe', dmg: [6, 10], type: DAMAGE.PHYSICAL, range: 1 }, skills: [SKILL.CLEAVE, SKILL.RALLY], xp: 150,
    loot: [[ITEM.GOLD, 40, 60, 1], [ITEM.RUSTY_KEY, 1, 1, 1], [ITEM.IRON_SWORD, 1, 1, 1]] },
});
/** @type {Record<keyof typeof rows, Enemy>} */
export const ENEMIES = rows;
export const ENEMY = idsOf(ENEMIES);
