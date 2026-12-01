// Each sheet is a 4×4 grid in reading order. Keep the IDs explicit so new
// item definitions cannot silently shift the artwork of existing items.
const SHEETS = [
  ['gold', 'wood', 'stick', 'plank', 'stone', 'flint', 'iron_ore', 'sulfur', 'iron_ingot', 'charcoal', 'gunpowder', 'cloth', 'string', 'feather', 'bone', 'wolf_pelt'],
  ['leather', 'slime_gel', 'rusty_key', 'raw_meat', 'cooked_meat', 'healroot', 'emberroot', 'frostleaf', 'stormcap', 'nightshade', 'ember_paste', 'frost_paste', 'storm_paste', 'venom_paste', 'empty_flask', 'flask_water'],
  ['flask_oil', 'flask_poison', 'healing_potion', 'antidote', 'nightsight', 'smoke_bomb', 'bandage', 'fire_bomb', 'frost_bomb', 'shock_bomb', 'powder_bomb', 'torch', 'lit_torch', 'tinderbox', 'mortar', 'arrows'],
  ['dagger', 'rusty_sword', 'iron_sword', 'club', 'spear', 'iron_axe', 'pickaxe', 'hammer', 'short_bow', 'oak_staff', 'storm_staff', 'wooden_shield', 'iron_shield', 'padded_tunic', 'leather_armor', 'iron_mail'],
];
const ART = new Map(SHEETS.flatMap((ids, sheet) => ids.map((id, index) => [id, { sheet, index }])));
const PAINTED_ITEMS = new Set(['pickaxe', 'hammer', 'flask_water', 'frostleaf', 'bandage', 'healing_potion']);

export function itemIcon(id) {
  if (PAINTED_ITEMS.has(id)) {
    return `<span class="item-art" aria-hidden="true" style="background: url(./img/ui/hud/items/${id}.webp) center / contain no-repeat"></span>`;
  }
  const art = ART.get(id);
  if (!art) return '';
  const x = (art.index % 4) * 100 / 3;
  const y = Math.floor(art.index / 4) * 100 / 3;
  return `<span class="item-art" aria-hidden="true" style="background-image:url(./img/ui/hud/items/items-${art.sheet}.png);background-position:${x}% ${y}%"></span>`;
}
