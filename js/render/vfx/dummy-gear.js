// What each person holds, as the names of the props in dummy-model.js. The rules know items, and this is the only place that knows
// their looks. `two` is held with both hands for a blow.
import { KIND } from '../../data/enums.js';
import { GEAR } from '../enums.js';

export const WEAPONS = {
  rusty_sword: { right: GEAR.SWORD }, iron_sword: { right: GEAR.SWORD }, dagger: { right: GEAR.DAGGER }, club: { right: GEAR.CLUB },
  iron_axe: { right: GEAR.AXE }, pickaxe: { right: GEAR.PICKAXE }, hammer: { right: GEAR.HAMMER }, spear: { right: GEAR.SPEAR, two: true },
  short_bow: { left: GEAR.BOW }, oak_staff: { right: GEAR.STAFF, two: true }, storm_staff: { right: GEAR.STORM_STAFF, two: true },
};
export const OFFHANDS = { wooden_shield: GEAR.SHIELD, iron_shield: GEAR.SHIELD, torch: GEAR.TORCH, lit_torch: GEAR.LIT_TORCH };
const ENEMIES = {
  bandit: { right: GEAR.SWORD }, skeleton: { right: GEAR.SWORD }, ash_husk: { right: GEAR.SWORD }, bandit_archer: { left: GEAR.BOW },
  storm_cultist: { right: GEAR.STORM_STAFF, two: true }, warlord: { right: GEAR.GREATAXE, two: true }, magma_warden: { right: GEAR.MAUL, two: true },
};
const EMPTY = {};

/** What somebody has in the hands: { left, right, two }. Something without a look is drawn pink. */
export function heldBy(e) {
  if (e.kind !== KIND.PLAYER) return ENEMIES[e.type] || EMPTY;
  const { weapon, offhand } = e.eq || EMPTY, held = weapon ? WEAPONS[weapon.id] || { right: GEAR.MISSING } : EMPTY;
  return offhand && !held.left ? { ...held, left: OFFHANDS[offhand.id] || GEAR.MISSING } : held;
}
