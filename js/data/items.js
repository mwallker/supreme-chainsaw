// @ts-check
/** @import { Coating, Item, ItemId, ItemRow, ItemStack, Range, Rarity, Weapon } from './types.js' */
// Item definitions. Everything here is data — behaviour lives in gameplay/.
// Fields: n name, i glyph, c color, stack max, v value, d description,
// tools: capabilities the item grants (knife, axe, pickaxe, mortar, hammer, fire)
// weapon/slot/armor: equipment, use: consumable effect, throw: thrown effect,
// coat: coating element when combined with a weapon/arrows, liquid: what it holds.
import { ATTR, COATING, DAMAGE, ELEMENT, idsOf, LIQUID, MATERIAL, SLOT, STATUS_ID, TIER, TOOL } from './enums.js';
import { qualName } from './liquids.js';
/** @type {(dmg: Range, o?: Partial<Weapon>) => Weapon} */
const W = (dmg, o = {}) => ({ dmg, type: DAMAGE.PHYSICAL, range: 1, stat: ATTR.MIGHT, ap: 2, ...o });

const rows = /** @satisfies {Record<string, ItemRow>} */ ({
  gold: { n: 'Gold', i: '¤', c: '#f2c94c', stack: 9999, v: 1, d: 'Coins. The merchant in the village takes them.' },
  wood: { n: 'Log', i: '▬', c: '#8b5a2b', stack: 30, v: 1, d: 'Chopped from trees. Split it with an axe for planks, or burn it to charcoal on a campfire.' },
  stick: { n: 'Stick', i: '/', c: '#c0905d', stack: 30, v: 1 },
  plank: { n: 'Plank', i: '▭', c: '#d0a066', stack: 30, v: 2 },
  stone: { n: 'Stone', i: '●', c: '#9aa0a6', stack: 30, v: 1, throwDmg: [2, 4], d: 'Throwable in a pinch.' },
  flint: { n: 'Flint', i: '◆', c: '#7d8b94', stack: 30, v: 2, throwDmg: [1, 3] },
  iron_ore: { n: 'Iron Ore', i: '◈', c: '#b0745a', stack: 30, v: 3, throwDmg: [2, 4], d: 'Smelt it at a lit forge.' },
  sulfur: { n: 'Sulfur', i: '✦', c: '#e2d64b', stack: 30, v: 3 },
  iron_ingot: { n: 'Iron Ingot', i: '▰', c: '#cfd5da', stack: 20, v: 10, throwDmg: [3, 5] },
  charcoal: { n: 'Charcoal', i: '■', c: '#555', stack: 30, v: 2 },
  gunpowder: { n: 'Gunpowder', i: '⁂', c: '#9a9a9a', stack: 20, v: 6 },
  cloth: { n: 'Cloth', i: '▤', c: '#e4d8bd', stack: 30, v: 2 },
  string: { n: 'Twine', i: '∿', c: '#d2b98d', stack: 30, v: 1 },
  feather: { n: 'Feather', i: '❦', c: '#f0f0f0', stack: 30, v: 1 },
  bone: { n: 'Bone', i: '⌇', c: '#efe6cf', stack: 30, v: 1, throwDmg: [1, 3] },
  wolf_pelt: { n: 'Wolf Pelt', i: '≋', c: '#8d7b6a', stack: 10, v: 5 },
  leather: { n: 'Leather', i: '▥', c: '#a9744a', stack: 20, v: 4 },
  slime_gel: { n: 'Slime Gel', i: '◉', c: '#7cd65b', stack: 20, v: 3 },
  rusty_key: { n: 'Rusty Key', i: '⚷', c: '#c79a5b', stack: 5, v: 0, d: 'Opens a locked chest somewhere.' },
  raw_meat: { n: 'Raw Meat', i: '♨', c: '#d8545a', stack: 10, v: 2, use: { heal: [2, 3], risk: STATUS_ID.POISONED }, d: 'Edible... barely. Cook it on a lit campfire.' },
  cooked_meat: { n: 'Roast Meat', i: '♨', c: '#c07a3d', stack: 10, v: 5, use: { heal: [8, 11] } },
  cured_meat: { n: 'Cured Meat', i: '♨', c: '#b5694a', stack: 10, v: 4, use: { heal: [6, 8] }, d: 'Salted and safe to eat raw. Keeps.' },
  resin: { n: 'Pine Resin', i: '◍', c: '#d9a441', stack: 20, v: 3, throw: { el: ELEMENT.RESIN, r: 1 }, d: 'Sticky and very flammable. Tap trees with a knife. Throw it to bog enemies down, then add fire.' },
  lightning_rod: { n: 'Lightning Rod', i: '⍋', c: '#cfd5da', stack: 3, v: 14, d: 'An iron pole. Use it on the ground to plant it; in a thunderstorm it draws lightning away from the party.' },
  lens: { n: 'Glass Lens', i: '◯', c: '#dff4ff', stack: 3, v: 8, d: 'Focuses sunlight. In bright daylight (clear or hot weather) use it on grass or a tree to set it alight without a fire source.' },
  flask_alcohol: { n: 'Flask of Spirits', i: '⚱', c: '#e6c27a', stack: 10, v: 9, use: { heal: [3, 5], cure: [STATUS_ID.POISONED], returns: 'empty_flask', drink: true }, throw: { el: ELEMENT.FIRE, r: 2, dmg: [5, 8], type: DAMAGE.FIRE }, d: 'Strong spirit distilled from pine resin. Drink it to clean a wound, or throw it: it flashes into flame and is gone.' },
  glass_shard: { n: 'Glass Shard', i: '◇', c: '#bfe9e0', stack: 10, v: 3, d: 'Sand fused by lightning. Melt two at a forge for a flask, or polish one into a lens.' },
  honeycomb: { n: 'Honeycomb', i: '⬢', c: '#e8b830', stack: 10, v: 6, use: { heal: [6, 9], cure: [STATUS_ID.POISONED] }, d: 'Sweet and restoring.' },
  trap_powder: { n: 'Powder Tripwire', i: '⌇', c: '#8a6a4a', stack: 5, v: 8, d: 'Use it on the ground to set it. Bursts when an enemy steps on the wire.' },
  trap_frost: { n: 'Frost Snare', i: '⌇', c: '#8fdcff', stack: 5, v: 8, d: 'Use it on the ground to set it. Freezes the first enemy to step in.' },
  trap_oil: { n: 'Oil and Spark Trap', i: '⌇', c: '#d9a441', stack: 5, v: 8, d: 'Use it on the ground to set it. Soaks the ground in oil and lights it when an enemy steps in.' },
  salt: { n: 'Salt', i: '∴', c: '#f1f1ef', stack: 20, v: 3, throw: { el: ELEMENT.SALT, r: 1 }, d: 'Melts ice, withers vines, dries mud and stops oil from spreading. Cures meat. Throw it.' },

  healroot: { n: 'Healroot', i: '❀', c: '#ff8fb1', stack: 20, v: 2, herb: true, d: 'A restorative root.' },
  emberroot: { n: 'Emberroot', i: '❀', c: '#ff7a2e', stack: 20, v: 3, herb: true, d: 'Warm to the touch. Grind it.' },
  frostleaf: { n: 'Frostleaf', i: '❄', c: '#8fdcff', stack: 20, v: 3, herb: true, d: 'Grows near water. Always cold.' },
  stormcap: { n: 'Stormcap', i: '♣', c: '#f2e35b', stack: 20, v: 3, herb: true, d: 'A mushroom that crackles.' },
  nightshade: { n: 'Nightshade', i: '♠', c: '#a77be0', stack: 20, v: 3, herb: true, d: 'Poisonous berries.' },

  ember_paste: { n: 'Ember Paste', i: '◐', c: '#ff6a1a', stack: 10, v: 5, coat: COATING.FIRE, d: 'Combine with a weapon or arrows to make them burn.' },
  frost_paste: { n: 'Frost Paste', i: '◐', c: '#9fe3ff', stack: 10, v: 5, coat: COATING.FROST, d: 'Combine with a weapon or arrows for frost hits.' },
  storm_paste: { n: 'Storm Paste', i: '◐', c: '#f5e663', stack: 10, v: 5, coat: COATING.SHOCK, d: 'Combine with a weapon or arrows for shocking hits.' },
  venom_paste: { n: 'Venom Paste', i: '◐', c: '#8ee05a', stack: 10, v: 5, coat: COATING.POISON, d: 'Combine with a weapon or arrows to poison targets.' },

  empty_flask: { n: 'Empty Flask', i: '⚱', c: '#cfe8f0', stack: 10, v: 2, throw: { dmg: [1, 2], type: DAMAGE.PHYSICAL }, d: 'Use it on water, an oil barrel or a poison puddle to fill it.' },
  flask_water: { n: 'Flask of Water', i: '⚱', c: '#4aa3df', stack: 10, v: 3, liquid: LIQUID.WATER, use: { cure: [STATUS_ID.BURNING], drink: true, returns: 'empty_flask' }, throw: { liquid: LIQUID.WATER, r: 1 }, d: 'Throw to soak an area. Pour on fires.' },
  flask_oil: { n: 'Flask of Oil', i: '⚱', c: '#7a5526', stack: 10, v: 5, liquid: LIQUID.OIL, coat: COATING.OIL, throw: { liquid: LIQUID.OIL, r: 1 }, d: 'Throw to make a slick. Then add fire.' },
  flask_poison: { n: 'Flask of Poison', i: '⚱', c: '#6fcf3f', stack: 10, v: 6, liquid: LIQUID.POISON, coat: COATING.POISON, throw: { liquid: LIQUID.POISON, r: 1 }, d: 'Toxic puddle. Explodes when ignited.' },
  healing_potion: { n: 'Healing Potion', i: '⚗', c: '#e8435a', stack: 10, v: 14, use: { heal: [12, 16], cure: [STATUS_ID.POISONED] }, throw: { heal: [8, 12], r: 1 }, d: 'Drink, use on an ally (revives the downed), or throw it.' },
  antidote: { n: 'Antidote', i: '⚗', c: '#9be36b', stack: 10, v: 8, use: { cure: [STATUS_ID.POISONED, STATUS_ID.OILED], heal: [3, 5] } },
  nightsight: { n: 'Nightsight Draught', i: '⚗', c: '#b48cff', stack: 10, v: 12, use: { status: [STATUS_ID.NIGHTSIGHT, 20], drink: true }, d: 'See in the dark for 20 rounds: darkness counts as dim light, dim as lit.' },
  smoke_bomb: { n: 'Smoke Bomb', i: '✹', c: '#8a8a8a', stack: 10, v: 8, throw: { liquid: LIQUID.SMOKE, r: 1 }, d: 'A choking cloud. Anyone inside is in darkness: hard to hit, hard to see out of. Water clears it.' },
  bandage: { n: 'Bandage', i: '✚', c: '#f4efe4', stack: 10, v: 4, use: { heal: [6, 8], cure: [STATUS_ID.BURNING] } },

  fire_bomb: { n: 'Firebomb', i: '✹', c: '#ff5a1f', stack: 10, v: 10, throw: { liquid: LIQUID.OIL, el: ELEMENT.FIRE, r: 1, dmg: [4, 7], type: DAMAGE.FIRE }, d: 'Oil and a wick. Bursts into flame.' },
  frost_bomb: { n: 'Frost Grenade', i: '✹', c: '#9fe3ff', stack: 10, v: 10, throw: { el: ELEMENT.FROST, r: 1, dmg: [4, 7], type: DAMAGE.FROST }, d: 'Chills targets and freezes water and blood.' },
  shock_bomb: { n: 'Storm Jar', i: '✹', c: '#f5e663', stack: 10, v: 10, throw: { liquid: LIQUID.WATER, el: ELEMENT.SHOCK, r: 1, dmg: [3, 6], type: DAMAGE.SHOCK }, d: 'Water and lightning in a jar.' },
  powder_bomb: { n: 'Powder Bomb', i: '✺', c: '#e0483a', stack: 10, v: 16, throw: { el: ELEMENT.FIRE, r: 2, dmg: [9, 15], type: DAMAGE.PHYSICAL, explosion: true }, d: 'Very loud. Very effective.' },

  torch: { n: 'Torch', i: '¡', c: '#a0703a', stack: 5, v: 2, slot: SLOT.OFFHAND, d: 'Unlit. Use it on any fire (or combine with a tinderbox) to light it.' },
  lit_torch: { n: 'Lit Torch', i: '¡', c: '#ffb347', stack: 5, v: 3, slot: SLOT.OFFHAND, light: [2, 5], tools: [TOOL.FIRE], throw: { el: ELEMENT.FIRE, r: 0, dmg: [2, 4], type: DAMAGE.FIRE },
    d: 'Hold it in your off-hand: lights the area around you (bright 2, dim 5) — you see your foes, and they see you. Goes out if you get wet. A fire source; throw it to ignite things.' },
  tinderbox: { n: 'Tinderbox', i: '♦', c: '#d1a15a', stack: 1, v: 4, tools: [TOOL.FIRE], d: 'A fire source. Use it on oil, campfires, forges, enemies...' },
  mortar: { n: 'Mortar & Pestle', i: '⍜', c: '#bcb3a3', stack: 1, v: 8, tools: [TOOL.MORTAR], d: 'Grinds herbs into pastes and potions.' },
  arrows: { n: 'Arrows', i: '↟', c: '#d9c49a', stack: 99, v: 1, ammo: true },

  dagger: { forged: true, n: 'Dagger', i: '†', c: '#d0d6dc', v: 8, tools: [TOOL.KNIFE], slot: SLOT.WEAPON, weapon: W([2, 5], { stat: ATTR.FINESSE, crit: 15 }), d: 'Also works as a knife.' },
  rusty_sword: { n: 'Rusty Sword', i: '⚔', c: '#b98b6a', v: 6, slot: SLOT.WEAPON, weapon: W([3, 6]) },
  iron_sword: { forged: true, n: 'Iron Sword', i: '⚔', c: '#e3e8ec', v: 30, slot: SLOT.WEAPON, weapon: W([5, 9]) },
  club: { n: 'Club', i: '⚲', c: '#8b5a2b', v: 3, slot: SLOT.WEAPON, weapon: W([3, 5], { blunt: true }) },
  spear: { n: 'Flint Spear', i: '↑', c: '#a5b0b8', v: 8, slot: SLOT.WEAPON, weapon: W([4, 7], { range: 2, twoHanded: true }), d: 'Reach: hits 2 tiles away.' },
  iron_axe: { forged: true, n: 'Iron Axe', i: '⚒', c: '#c9cfd4', v: 14, tools: [TOOL.AXE], slot: SLOT.WEAPON, weapon: W([4, 7]), d: 'Chops trees. Also chops bandits.' },
  pickaxe: { forged: true, n: 'Pickaxe', i: '⛏', c: '#b9bfc4', v: 12, tools: [TOOL.PICKAXE], slot: SLOT.WEAPON, weapon: W([3, 5]) },
  hammer: { n: 'Smith Hammer', i: '⚒', c: '#9da4aa', v: 12, tools: [TOOL.HAMMER], slot: SLOT.WEAPON, weapon: W([3, 6], { blunt: true }), d: 'Forging tool. Smashes locks.' },
  short_bow: { n: 'Short Bow', i: '➶', c: '#b07d4f', v: 12, slot: SLOT.WEAPON, weapon: W([3, 6], { range: 8, stat: ATTR.FINESSE, ammo: 'arrows', twoHanded: true, ranged: true, proj: '#e8d9b0' }) },
  oak_staff: { n: 'Oak Staff', i: '⚚', c: '#9c7a52', v: 10, slot: SLOT.WEAPON, weapon: W([3, 5], { range: 5, stat: ATTR.INTELLECT, twoHanded: true, ranged: true, proj: '#c3a6ff', type: DAMAGE.PHYSICAL }) },
  storm_staff: { n: 'Storm Staff', i: '⚚', c: '#f5e663', v: 24, slot: SLOT.WEAPON, weapon: W([4, 6], { range: 5, stat: ATTR.INTELLECT, twoHanded: true, ranged: true, el: COATING.SHOCK, type: DAMAGE.SHOCK, proj: '#f5e663' }), d: 'Bolts electrify water.' },

  wooden_shield: { n: 'Wooden Shield', i: '⛉', c: '#b07d4f', stack: 1, v: 6, slot: SLOT.OFFHAND, armor: 1, mat: MATERIAL.WOOD },
  iron_shield: { forged: true, n: 'Iron Shield', i: '⛉', c: '#cfd5da', stack: 1, v: 20, slot: SLOT.OFFHAND, armor: 2, mat: MATERIAL.METAL, d: 'Metal conducts: lightning hurts 25% more, and you take 25% more fire damage while Burning.' },
  padded_tunic: { n: 'Padded Tunic', i: '⛊', c: '#cdbf9e', stack: 1, v: 6, slot: SLOT.ARMOR, armor: 1, mat: MATERIAL.CLOTH },
  leather_armor: { n: 'Leather Armor', i: '⛊', c: '#a9744a', stack: 1, v: 14, slot: SLOT.ARMOR, armor: 2, mat: MATERIAL.LEATHER, d: 'Insulates: 15% less lightning damage, 10% less fire damage while Burning (unless you also wear metal).' },
  iron_mail: { forged: true, n: 'Iron Mail', i: '⛊', c: '#cfd5da', stack: 1, v: 30, slot: SLOT.ARMOR, armor: 4, mat: MATERIAL.METAL, d: 'Metal conducts: lightning hurts 25% more, and you take 25% more fire damage while Burning.' },
});
/** @type {Record<keyof typeof rows, Item>} */
export const ITEMS = /** @type {any} */ (rows); // complete after the loop
export const ITEM = idsOf(ITEMS);

for (const [id, d] of Object.entries(ITEMS)) {
  d.id = /** @type {ItemId} */ (id);
  if (d.stack == null) d.stack = 1;
  d.tools = d.tools || [];
}

/** @type {Record<Coating, { n: string, c: string }>} */
export const COAT = {
  fire: { n: 'Burning', c: '#ff7a2e' },
  frost: { n: 'Frosted', c: '#9fe3ff' },
  shock: { n: 'Charged', c: '#f5e663' },
  poison: { n: 'Envenomed', c: '#7bd34a' },
  oil: { n: 'Oiled', c: '#8a6d3b' },
};

/** @param {ItemStack} s */
export function itemName(s) {
  const d = ITEMS[s.id];
  if (!d) return s.id;
  if (s.d?.ql != null && d.liquid) return `${qualName(s.d.ql)} ${d.n}`; // Potent Flask of Poison
  const base = s.d?.coat ? `${COAT[s.d.coat].n} ${d.n}` : d.n;
  return s.d?.temp ? `${s.d.temp > 1 ? 'Oil-hardened' : 'Tempered'} ${base}` : base;
}

/** What the merchant sells, and for how much. @type {[id: ItemId, price: number][]} */
export const SHOP = [
  [ITEM.EMPTY_FLASK, 4], [ITEM.FLASK_WATER, 5], [ITEM.FLASK_OIL, 8], [ITEM.CLOTH, 3], [ITEM.STRING, 2], [ITEM.FEATHER, 2],
  [ITEM.ARROWS, 1], [ITEM.SALT, 3], [ITEM.TORCH, 3], [ITEM.NIGHTSIGHT, 18], [ITEM.TINDERBOX, 6], [ITEM.HEALING_POTION, 16], [ITEM.IRON_INGOT, 14], [ITEM.MORTAR, 10],
];
/** @param {ItemId} id */
export const sellPrice = (id) => Math.max(1, Math.floor((ITEMS[id]?.v || 0) / 2));

// Rarity tiers drive the slot frame and tooltip header. Derived from value; an item can override with `r`.
/** @type {Record<Rarity, { n: string, c: string }>} */
export const RARITY = {
  common: { n: 'Common', c: '#e9dcc4' },
  rare: { n: 'Rare', c: '#7fb6ff' },
  epic: { n: 'Epic', c: '#c99bff' },
  legendary: { n: 'Legendary', c: '#ffb347' },
};
/** @param {ItemStack | null | undefined} s @returns {Rarity} */
export function rarityOf(s) {
  const d = s && ITEMS[s.id];
  if (!d) return TIER.COMMON;
  let r = d.r || (d.v >= 30 ? TIER.LEGENDARY : d.v >= 20 ? TIER.EPIC : d.v >= 12 ? TIER.RARE : TIER.COMMON);
  if (s.d?.coat && r === TIER.COMMON && (d.weapon || d.ammo)) r = TIER.RARE; // a coated blade is a step up
  return r;
}
/** @param {Item} d */
export function itemKind(d) {
  if (d.weapon) return `${d.weapon.twoHanded ? 'Two-handed' : 'One-handed'} ${d.weapon.ranged ? 'ranged weapon' : 'weapon'}`;
  if (d.slot === SLOT.OFFHAND) return d.armor ? 'Shield' : 'Off-hand';
  if (d.slot === SLOT.ARMOR) return 'Body armor';
  if (d.ammo) return 'Ammunition';
  if (d.coat && !d.liquid) return 'Coating';
  if (d.throw && !d.use) return 'Throwable';
  if (d.use) return 'Consumable';
  if (d.herb) return 'Herb';
  if (d.tools.length) return 'Tool';
  return 'Material';
}
