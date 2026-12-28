// @ts-check
/** @import { AttrId, Attrs, Character, ClassId, Hero, HeroId, UntrustedCharacter } from './types.js' */
// Pre-made heroes with a backstory, and validation of characters sent by players.
import { CLASS, CLASSES, FREE_POINTS, PLAYER_COLORS } from './classes.js';
import { ITEM } from './items.js';

/**
 * Each hero is a full character: class, attribute split (base + FREE_POINTS), a keepsake item and a story.
 * `alloc` is spent on top of the class's base attributes, so heroes follow the same rules as custom characters.
 */
const rows = /** @satisfies {Record<string, Hero>} */ ({
  brenna: {
    name: 'Brenna Halt', cls: CLASS.SELLSWORD, color: '#ff6b6b', title: 'The Disgraced Captain',
    alloc: { might: 1, vigor: 2 }, keep: [[ITEM.BANDAGE, 2]],
    bio: 'Brenna held the Greenwood bridge for three days with twelve spearmen. The lord she served sold it to the bandits on the fourth. She threw her captain\'s badge in the river and kept the shield.',
  },
  orla: {
    name: 'Orla Fenwick', cls: CLASS.RANGER, color: '#5fd38d', title: 'The Last Warden',
    alloc: { finesse: 2, vigor: 1 }, keep: [[ITEM.ARROWS, 12]],
    bio: 'The wardens of the Greenwood were twelve; now Orla is one. She knows the wolf trails and the bog paths, and she has a list of the men who burned the warden lodge.',
  },
  pell: {
    name: 'Pell Marrow', cls: CLASS.ALCHEMIST, color: '#ffb84d', title: 'The Exiled Apprentice',
    alloc: { intellect: 2, finesse: 1 }, keep: [[ITEM.FROST_BOMB, 1], [ITEM.FLASK_OIL, 1]],
    bio: 'Pell was thrown out of the Guild of Tinctures for "an unscheduled fire" that took the east wing with it. Pell maintains it was a fully scheduled fire, just not by the Guild.',
  },
  isolde: {
    name: 'Isolde Vane', cls: CLASS.ELEMENTALIST, color: '#c38bff', title: 'The Storm-Touched',
    alloc: { intellect: 1, vigor: 2 }, keep: [[ITEM.HEALING_POTION, 1]],
    bio: 'Lightning struck Isolde on her eleventh birthday and did not leave. The village priest called it a curse; the barrow-cultists in the marsh call it a calling. She intends to ask them why.',
  },
  garrick: {
    name: 'Garrick Stone', cls: CLASS.SELLSWORD, color: '#4fa3ff', title: 'The Smuggler\'s Debt',
    alloc: { might: 2, finesse: 1 }, keep: [[ITEM.FLASK_OIL, 2]],
    bio: 'Garrick ran oil barrels through Smugglers\' Marsh until the Warlord took his boat and his brother. He owes the Warlord forty crowns. He intends to pay in steel.',
  },
  wren: {
    name: 'Wren Ashby', cls: CLASS.RANGER, color: '#4fe3d6', title: 'The Barrow-Born',
    alloc: { finesse: 1, intellect: 2 }, keep: [[ITEM.NIGHTSIGHT, 1]],
    bio: 'Wren was found as a baby on the steps of the Frozen Barrow, wrapped in a shroud that never thawed. She sees a little better in the dark than she should, and the dead seem to know her name.',
  },
});
/** @type {Record<keyof typeof rows, Hero>} */
export const HEROES = rows;

/** @param {Attrs} attrs */
const attrIds = (attrs) => /** @type {AttrId[]} */ (Object.keys(attrs));

/** Final attributes of a hero (class base + its allocation). @param {HeroId} id */
export function heroAttrs(id) {
  const h = HEROES[id], base = CLASSES[h.cls].attrs;
  return /** @type {Attrs} */ (Object.fromEntries(attrIds(base).map((k) => [k, base[k] + (h.alloc[k] || 0)])));
}

/** The character a hero id stands for, in the same shape the creation screen produces. @param {HeroId} id @returns {Character} */
export function heroChar(id) {
  const h = HEROES[id];
  return { name: h.name, cls: h.cls, color: h.color, attrs: heroAttrs(id), hero: id };
}

/** @param {unknown} name */
const compactCharacterName = (name) => String(name ?? '').replace(/\s/g, '');

/** @param {unknown} name */
export function normalizeCustomName(name) {
  return Array.from(compactCharacterName(name)).slice(0, 16).join('');
}

/** @param {unknown} name */
export const characterNameKey = (name) => compactCharacterName(name).toLowerCase();

/**
 * Never trust a character sent over the network: rebuild heroes from their definition and clamp custom
 * characters to the creation rules (known class, each attribute ≥ class base, at most FREE_POINTS extra).
 * @param {UntrustedCharacter} char
 * @returns {Character}
 */
export function sanitizeChar(char = {}) {
  if (char.hero && HEROES[/** @type {HeroId} */ (char.hero)]) return { ...heroChar(char.hero), color: PLAYER_COLORS.includes(char.color) ? char.color : HEROES[/** @type {HeroId} */ (char.hero)].color };
  /** @type {ClassId} */
  const cls = CLASSES[/** @type {ClassId} */ (char.cls)] ? char.cls : CLASS.SELLSWORD;
  const base = CLASSES[cls].attrs;
  let left = FREE_POINTS;
  const attrs = /** @type {Attrs} */ ({});
  for (const k of attrIds(base)) {
    const extra = Math.max(0, Math.min(left, Math.floor(+char.attrs?.[k] - base[k]) || 0));
    attrs[k] = base[k] + extra;
    left -= extra;
  }
  const name = normalizeCustomName(char.name) || 'Wanderer';
  return { name, cls, color: /^#[0-9a-f]{6}$/i.test(char.color) ? char.color : PLAYER_COLORS[0], attrs };
}
