// Keep every item ID explicit so artwork stays attached to the right item.
const PAINTED_ITEMS = new Set([
  'gold', 'wood', 'stick', 'plank', 'stone', 'flint', 'iron_ore', 'sulfur', 'iron_ingot', 'charcoal', 'gunpowder', 'cloth', 'string', 'feather', 'bone', 'wolf_pelt',
  'leather', 'slime_gel', 'rusty_key', 'raw_meat', 'cooked_meat', 'healroot', 'emberroot', 'frostleaf', 'stormcap', 'nightshade', 'ember_paste', 'frost_paste', 'storm_paste', 'venom_paste', 'empty_flask', 'flask_water',
  'flask_oil', 'flask_poison', 'healing_potion', 'antidote', 'nightsight', 'smoke_bomb', 'bandage', 'fire_bomb', 'frost_bomb', 'shock_bomb', 'powder_bomb', 'torch', 'lit_torch', 'tinderbox', 'mortar', 'arrows',
  'dagger', 'rusty_sword', 'iron_sword', 'club', 'spear', 'iron_axe', 'pickaxe', 'hammer', 'short_bow', 'oak_staff', 'storm_staff', 'wooden_shield', 'iron_shield', 'padded_tunic', 'leather_armor', 'iron_mail',
]);

/** Where the picture of an item is, or an empty string if it has none. */
export const itemPicture = (id) => (PAINTED_ITEMS.has(id) ? `./img/ui/hud/items/${id}.webp` : '');

/** The picture of an item, or an empty string if it has none. */
export function itemIcon(id) {
  const src = itemPicture(id);
  if (!src) return '';
  return `<span class="item-art" aria-hidden="true" style="background: url(${src}) center / contain no-repeat"></span>`;
}
