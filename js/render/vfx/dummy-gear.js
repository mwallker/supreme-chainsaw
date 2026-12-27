// What each person holds, as the names of the props in dummy-model.js. The rules know items, and this is the only place that knows
// their looks. `two` is held with both hands for a blow.
export const WEAPONS = {
  rusty_sword: { right: 'sword' }, iron_sword: { right: 'sword' }, dagger: { right: 'dagger' }, club: { right: 'club' },
  iron_axe: { right: 'axe' }, pickaxe: { right: 'pickaxe' }, hammer: { right: 'hammer' }, spear: { right: 'spear', two: true },
  short_bow: { left: 'bow' }, oak_staff: { right: 'staff', two: true }, storm_staff: { right: 'stormStaff', two: true },
};
export const OFFHANDS = { wooden_shield: 'shield', iron_shield: 'shield', torch: 'torch', lit_torch: 'litTorch' };
const ENEMIES = {
  bandit: { right: 'sword' }, skeleton: { right: 'sword' }, ash_husk: { right: 'sword' }, bandit_archer: { left: 'bow' },
  storm_cultist: { right: 'stormStaff', two: true }, warlord: { right: 'greataxe', two: true }, magma_warden: { right: 'maul', two: true },
};
const EMPTY = {};

/** What somebody has in the hands: { left, right, two }. Something without a look is drawn pink. */
export function heldBy(e) {
  if (e.kind !== 'player') return ENEMIES[e.type] || EMPTY;
  const { weapon, offhand } = e.eq || EMPTY, held = weapon ? WEAPONS[weapon.id] || { right: 'missing' } : EMPTY;
  return offhand && !held.left ? { ...held, left: OFFHANDS[offhand.id] || 'missing' } : held;
}
