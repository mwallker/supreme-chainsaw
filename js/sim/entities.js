// Entity factories, derived stats and inventory helpers (pure — usable on host and client).
import { ATTR, DAMAGE, KIND, MATERIAL } from '../data/enums.js';
import { ITEMS } from '../data/items.js';
import { ENEMIES } from '../data/enemies.js';
import { CLASSES } from '../data/classes.js';
import { HEROES } from '../data/heroes.js';
import { STEPS } from './hex.js';

export const MAX_SLOTS = 32;

export function makeEnemy(type, x, y, grp, extra = {}) {
  const t = ENEMIES[type];
  return {
    kind: KIND.ENEMY, type, name: t.n, x, y, hx: x, hy: y, grp,
    hp: t.hp, maxHp: t.hp, ap: 0, mp: 0, st: {},
    attrs: { ...t.attrs }, skills: (t.skills || []).map((id) => ({ id, cd: 0 })),
    ...extra,
  };
}

export function makePlayer(char, x, y) {
  const c = CLASSES[char.cls];
  const e = {
    kind: KIND.PLAYER, type: KIND.PLAYER, name: char.name, cls: char.cls, color: char.color, x, y,
    attrs: { ...char.attrs }, level: 1, xp: 0, pts: 0,
    ap: 0, mp: 0, st: {}, inv: [], eq: { weapon: null, offhand: null, armor: null },
    skills: c.skills.map((id) => ({ id, cd: 0 })), passive: c.passive || null,
  };
  if (char.hero && HEROES[char.hero]) e.hero = char.hero;
  for (const [slot, id] of Object.entries(c.eq)) e.eq[slot] = { id, q: 1 };
  for (const [id, q] of c.inv) addItem(e, id, q);
  for (const [id, q] of (e.hero ? HEROES[e.hero].keep : [])) addItem(e, id, q);
  e.maxHp = maxHp(e);
  e.hp = e.maxHp;
  return e;
}

export function maxHp(e) {
  if (e.kind !== KIND.PLAYER) return e.maxHp;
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
export function speedOf(e) {
  if (e.st?.rooted) return 0;
  let s = (e.kind === KIND.ENEMY && ENEMIES[e.type].speed) || 6 + (e.attrs?.finesse ?? 3);
  if (e.st?.oiled || e.st?.mired) s = Math.max(1, Math.floor(s / 2));
  return s;
}
/** Movement per turn in cells (STEPS of them are 1 m): what `e.mp` is filled with when a turn starts. */
export const moveRange = (e) => speedOf(e) * STEPS;
export function armorOf(e) {
  let a = 0;
  if (e.kind === KIND.ENEMY) a = ENEMIES[e.type].armor || 0;
  else for (const s of Object.values(e.eq || {})) if (s) a += (ITEMS[s.id].armor || 0) + (ITEMS[s.id].armor ? s.d?.temp || 0 : 0);
  return Math.max(0, a - (e.st?.corroded || 0)); // acid eats armour until it is repaired
}
/** What a creature's gear is made of: `metal` conducts and heats, `insulator` (leather, wood) does neither (S10). */
export function armorMat(e) {
  if (e.kind === KIND.ENEMY) return { metal: !!ENEMIES[e.type].metal, insulator: false };
  let metal = false, insulator = false;
  for (const s of Object.values(e.eq || {})) {
    const m = s && ITEMS[s.id].armor ? ITEMS[s.id].mat : null;
    if (m === MATERIAL.METAL) metal = true; else if (m === MATERIAL.LEATHER || m === MATERIAL.WOOD) insulator = true;
  }
  return { metal, insulator: insulator && !metal };
}
export function resistOf(e, type) {
  if (e.kind === KIND.ENEMY) return ENEMIES[e.type].res?.[type] || 0;
  return 0;
}
const FISTS = { dmg: [1, 3], type: DAMAGE.PHYSICAL, range: 1, stat: ATTR.MIGHT, ap: 2, n: 'Fists' };
/** The stack the next shot of this creature's bow takes: coated arrows first. */
export function ammoOf(e) {
  const { ammo } = weaponOf(e);
  return (ammo && (e.inv?.find((s) => s.id === ammo && s.d) || e.inv?.find((s) => s.id === ammo))) || null;
}
export function weaponOf(e) {
  if (e.kind === KIND.ENEMY) {
    const a = ENEMIES[e.type].attack;
    return { type: DAMAGE.PHYSICAL, range: 1, ap: 2, stat: a.range > 1 ? ATTR.FINESSE : ATTR.MIGHT, ranged: a.range > 1, ...a };
  }
  const s = e.eq?.weapon;
  if (!s) return FISTS;
  return { ...ITEMS[s.id].weapon, n: ITEMS[s.id].n, stack: s };
}
export const statMult = (e, stat) => 1 + 0.1 * ((e.attrs?.[stat] ?? 3) - 3);
export const critChance = (e) => 0.05 + 0.02 * (e.attrs?.finesse ?? 3);
export const throwRange = (e) => 4 + Math.floor((e.attrs?.might ?? 3) / 2);
// Heavy world objects use Might; Telekinesis extends the reach used to manipulate them.
export const objectReach = (e) => e.telekinesis ? 4 : 1;
export const objectThrowRange = (e) => 2 + Math.floor((e.attrs?.might ?? 3) / 3);
export const objectThrowAp = (e) => (e.attrs?.might ?? 3) >= 8 ? 1 : (e.attrs?.might ?? 3) >= 4 ? 2 : 3;
export const throwAp = (e) => (e.passive === 'quick_toss' ? 1 : 2);

// ---------- inventory ----------
const sameData = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);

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
    const s = { id, q: n };
    if (d) s.d = JSON.parse(JSON.stringify(d));
    e.inv.push(s);
    left -= n;
  }
  return left; // overflow (caller may drop it)
}
export function countItem(e, id) {
  return (e.inv || []).reduce((a, s) => a + (s.id === id ? s.q : 0), 0);
}
export function takeItem(e, id, q = 1) {
  if (countItem(e, id) < q) return false;
  // take plain stacks first
  const order = e.inv.map((s, i) => i).filter((i) => e.inv[i].id === id).sort((a, b) => (e.inv[a].d ? 1 : 0) - (e.inv[b].d ? 1 : 0));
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
export function takeFromSlot(e, slot, q = 1) {
  const s = e.inv?.[slot];
  if (!s) return null;
  const n = Math.min(q, s.q);
  s.q -= n;
  const out = { id: s.id, q: n };
  if (s.d) out.d = JSON.parse(JSON.stringify(s.d));
  if (s.q <= 0) e.inv.splice(slot, 1);
  return out;
}
export function hasToolItem(e, tool) {
  if ((e.inv || []).some((s) => ITEMS[s.id].tools.includes(tool))) return true;
  return Object.values(e.eq || {}).some((s) => s && ITEMS[s.id].tools.includes(tool));
}
