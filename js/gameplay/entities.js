// @ts-check
// Entity factories, derived stats and inventory helpers (pure — usable on host and client).
import { ATTR, DAMAGE, KIND, MATERIAL } from '../data/enums.js';
import { ITEMS } from '../data/items.js';
import { ENEMIES } from '../data/enemies.js';
import { CLASSES } from '../data/classes.js';
import { HEROES } from '../data/heroes.js';
import { STEPS } from './hex.js';

/** @import { Character, ItemId, StatusId, Attrs, AttrId, DamageType, Tool, Weapon } from '../data/types.js' */
/** @import { AnyEntity, BagStack, EnemyEntity, Player } from './types.js' */
/** Anything with a bag, and perhaps gear in its hands. @typedef {{ inv?: BagStack[], eq?: Partial<Player['eq']> }} Carrier */
/** Anything with attributes. @typedef {{ attrs?: Partial<Attrs> }} Skilled */

export const MAX_SLOTS = 32;

/**
 * @param {EnemyEntity['type']} type @param {number} x @param {number} y @param {string} [grp] @param {Partial<EnemyEntity>} [extra]
 * @returns {EnemyEntity} without an id: addEnt() of the game gives it one
 */
export function makeEnemy(type, x, y, grp, extra = {}) {
  const t = ENEMIES[type];
  return /** @type {EnemyEntity} */ ({
    kind: KIND.ENEMY, type, name: t.n, x, y, hx: x, hy: y, grp,
    hp: t.hp, maxHp: t.hp, ap: 0, mp: 0, st: {},
    attrs: { ...t.attrs }, skills: (t.skills || []).map((id) => ({ id, cd: 0 })),
    ...extra,
  });
}

/** @param {Character} char @param {number} x @param {number} y @returns {Player} without an id */
export function makePlayer(char, x, y) {
  const c = CLASSES[char.cls];
  /** @type {Omit<Player, 'id' | 'hp' | 'maxHp'> & { hp?: number, maxHp?: number }} */
  const e = {
    kind: KIND.PLAYER, type: KIND.PLAYER, name: char.name, cls: char.cls, color: char.color, x, y,
    attrs: { ...char.attrs }, level: 1, xp: 0, pts: 0,
    ap: 0, mp: 0, st: {}, inv: [], eq: { weapon: null, offhand: null, armor: null },
    skills: c.skills.map((id) => ({ id, cd: 0 })), passive: c.passive || null,
  };
  if (char.hero && HEROES[char.hero]) e.hero = char.hero;
  for (const [slot, id] of Object.entries(c.eq)) e.eq[/** @type {keyof Player['eq']} */ (slot)] = { id, q: 1 };
  for (const [id, q] of c.inv) addItem(e, id, q);
  for (const [id, q] of (e.hero ? HEROES[e.hero].keep : [])) addItem(e, id, q);
  e.maxHp = maxHp(/** @type {Player} */ (e));
  e.hp = e.maxHp;
  return /** @type {Player} */ (e);
}

/** @param {AnyEntity} e @returns {number} */
export function maxHp(e) {
  if (e.kind !== KIND.PLAYER) return /** @type {number} */ (e.maxHp);
  return 18 + e.attrs.vigor * 4 + (e.level - 1) * 6;
}
/** The same for everyone so far. @type {(e?: object) => number} */
export const maxAp = () => 3;
/** @type {(e?: object) => number} */
export const apRegen = () => 3; // a full refill each turn (Chilled takes one away)
/**
 * Speed: metres a creature can walk each turn. Walking costs no AP. It is 6 m plus 1 m per point of
 * Finesse (so 9 m at 3, 12 m at 6), unless the enemy type sets its own `speed`; halved while Oiled or Mired.
 */
/** @param {AnyEntity} e */
export function speedOf(e) {
  if (e.st?.rooted) return 0;
  let s = (e.kind === KIND.ENEMY && ENEMIES[e.type].speed) || 6 + (e.attrs?.finesse ?? 3);
  if (e.st?.oiled || e.st?.mired) s = Math.max(1, Math.floor(s / 2));
  return s;
}
/** Movement per turn in cells (STEPS of them are 1 m): what `e.mp` is filled with when a turn starts. */
export const moveRange = (/** @type {AnyEntity} */ e) => speedOf(e) * STEPS;
/** @param {AnyEntity} e */
export function armorOf(e) {
  let a = 0;
  if (e.kind === KIND.ENEMY) a = ENEMIES[e.type].armor || 0;
  else for (const s of Object.values(e.eq || {})) if (s) a += (ITEMS[s.id].armor || 0) + (ITEMS[s.id].armor ? s.d?.temp || 0 : 0);
  return Math.max(0, a - (e.st?.corroded || 0)); // acid eats armour until it is repaired
}
/** What a creature's gear is made of: `metal` conducts and heats, `insulator` (leather, wood) does neither (S10). */
/** @param {AnyEntity} e */
export function armorMat(e) {
  if (e.kind === KIND.ENEMY) return { metal: !!ENEMIES[e.type].metal, insulator: false };
  let metal = false, insulator = false;
  for (const s of Object.values(e.eq || {})) {
    const m = s && ITEMS[s.id].armor ? ITEMS[s.id].mat : null;
    if (m === MATERIAL.METAL) metal = true; else if (m === MATERIAL.LEATHER || m === MATERIAL.WOOD) insulator = true;
  }
  return { metal, insulator: insulator && !metal };
}
/** @param {AnyEntity} e @param {DamageType} type */
export function resistOf(e, type) {
  if (e.kind === KIND.ENEMY) return ENEMIES[e.type].res?.[type] || 0;
  return 0;
}
/** What a creature attacks with: the weapon in its hand, its own attack or its fists. @typedef {Weapon & { n: string, stack?: BagStack | import('../data/types.js').ItemStack }} Armed */
/** @type {Armed} */
const FISTS = { dmg: [1, 3], type: DAMAGE.PHYSICAL, range: 1, stat: ATTR.MIGHT, ap: 2, n: 'Fists' };
/** The stack the next shot of this creature's bow takes: coated arrows first. */
/** @param {AnyEntity} e */
export function ammoOf(e) {
  const { ammo } = weaponOf(e);
  return (ammo && (e.inv?.find((s) => s.id === ammo && s.d) || e.inv?.find((s) => s.id === ammo))) || null;
}
/** @param {AnyEntity} e @returns {Armed} */
export function weaponOf(e) {
  if (e.kind === KIND.ENEMY) {
    const a = ENEMIES[e.type].attack;
    return { ap: 2, stat: a.range > 1 ? ATTR.FINESSE : ATTR.MIGHT, ranged: a.range > 1, ...a };
  }
  const s = e.eq?.weapon;
  if (!s) return FISTS;
  return { .../** @type {Weapon} */ (ITEMS[s.id].weapon), n: ITEMS[s.id].n, stack: s };
}
export const statMult = (/** @type {Skilled} */ e, /** @type {AttrId} */ stat) => 1 + 0.1 * ((e.attrs?.[stat] ?? 3) - 3);
export const critChance = (/** @type {Skilled} */ e) => 0.05 + 0.02 * (e.attrs?.finesse ?? 3);
export const throwRange = (/** @type {Skilled} */ e) => 4 + Math.floor((e.attrs?.might ?? 3) / 2);
// Heavy world objects use Might; Telekinesis extends the reach used to manipulate them.
export const objectReach = (/** @type {{ telekinesis?: boolean }} */ e) => e.telekinesis ? 4 : 1;
export const objectThrowRange = (/** @type {Skilled} */ e) => 2 + Math.floor((e.attrs?.might ?? 3) / 3);
export const objectThrowAp = (/** @type {Skilled} */ e) => (e.attrs?.might ?? 3) >= 8 ? 1 : (e.attrs?.might ?? 3) >= 4 ? 2 : 3;
export const throwAp = (/** @type {{ passive?: string | null }} */ e) => (e.passive === 'quick_toss' ? 1 : 2);

// ---------- inventory ----------
const sameData = (/** @type {unknown} */ a, /** @type {unknown} */ b) => JSON.stringify(a || null) === JSON.stringify(b || null);

/** @param {Carrier} e @param {ItemId} id @param {BagStack['d']} [d] @returns {number} what did not fit */
export function addItem(e, id, q = 1, d) {
  const def = ITEMS[id];
  if (!def || q <= 0) return 0;
  e.inv = e.inv || [];
  let left = q;
  if (def.stack > 1) {
    for (const s of e.inv) {
      if (s.id === id && sameData(s.d, d) && s.q < def.stack) {
        const n = Math.min(left, def.stack - s.q);
        s.q += n; left -= n;
        if (!left) return 0;
      }
    }
  }
  while (left > 0 && e.inv.length < MAX_SLOTS) {
    const n = Math.min(left, def.stack);
    const s = /** @type {BagStack} */ ({ id, q: n });
    if (d) s.d = JSON.parse(JSON.stringify(d));
    e.inv.push(s);
    left -= n;
  }
  return left; // overflow (caller may drop it)
}
/** @param {Carrier} e @param {ItemId} id */
export function countItem(e, id) {
  return (e.inv || []).reduce((a, s) => a + (s.id === id ? s.q : 0), 0);
}
/** @param {Carrier} e @param {ItemId} id */
export function takeItem(e, id, q = 1) {
  if (!e.inv || countItem(e, id) < q) return false;
  // take plain stacks first
  const inv = e.inv;
  const order = inv.map((s, i) => i).filter((i) => inv[i].id === id).sort((a, b) => (inv[a].d ? 1 : 0) - (inv[b].d ? 1 : 0));
  let left = q;
  for (const i of order) {
    const s = e.inv[i];
    const n = Math.min(s.q, left);
    s.q -= n; left -= n;
    if (!left) break;
  }
  e.inv = e.inv.filter((s) => s.q > 0);
  return true;
}
/** Removes q from a specific slot, returns {id,q,d} removed */
/** @param {Carrier} e @param {number} slot @returns {BagStack | null} */
export function takeFromSlot(e, slot, q = 1) {
  const inv = e.inv, s = inv?.[slot];
  if (!inv || !s) return null;
  const n = Math.min(q, s.q);
  s.q -= n;
  const out = /** @type {BagStack} */ ({ id: s.id, q: n });
  if (s.d) out.d = JSON.parse(JSON.stringify(s.d));
  if (s.q <= 0) inv.splice(slot, 1);
  return out;
}
/** @param {Carrier} e @param {Tool} tool */
export function hasToolItem(e, tool) {
  if ((e.inv || []).some((s) => ITEMS[s.id].tools.includes(tool))) return true;
  return Object.values(e.eq || {}).some((s) => s && ITEMS[s.id].tools.includes(tool));
}
