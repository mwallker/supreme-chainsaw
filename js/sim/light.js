// Light & visibility: the light of the location, shade, light sources, per-tile light levels and hit chance.
// Pure functions of (state, map) so host (authoritative rolls) and clients (UI previews) agree.
import { OBJECT } from '../data/objects.js';
import { ITEM } from '../data/items.js';
import { CLASS } from '../data/classes.js';
import { KIND } from '../data/enums.js';
import { DARK, DIM, LIGHTING, LIT } from '../data/lighting.js';
import { LEVELS } from '../data/levels.js';
import { ATTACK, SURFACE } from './enums.js';
import { ENEMIES } from '../data/enemies.js';
import { withinRange, dist } from '../util.js';
import { weatherAt, windAt, darkensDay } from './weather.js';
import { hx, hz, worldToHex } from './hex.js';
import { doorway, housesOf, litRooms } from './houses.js';
import { shadeMap } from './shade.js';
import { isTree } from './trees.js';

export { DARK, DIM, LIT };
export const LIGHT_NAMES = ['Dark', 'Dim', 'Lit'];
export const LIGHT_ICONS = ['●', '◐', '☀'];
export const LIGHT_PENALTY = [-35, -15, 0];

// ---------------- the light of the location ----------------
/** The row of data/lighting.js that a world has: that of its level, unless `state.light` names another (the playground, tests). It stays while one plays. */
export const lightingOf = (state) => LIGHTING[state.light ?? LEVELS[state.level]?.light] || LIGHTING.day;
/** The time of day there, one of PHASE. */
export const phaseOf = (state) => lightingOf(state).phase;

// ---------------- light sources ----------------
/** [x, y, brightRadius, dimRadius] for everything that emits light. */
export function lightSources(state, map) {
  const out = [];
  for (const e of Object.values(state.entities)) {
    if (e.kind === KIND.OBJECT) {
      if (e.type === OBJECT.CAMPFIRE && e.lit) out.push([e.x, e.y, 3, 6]);
      else if (e.type === OBJECT.FORGE && e.lit) out.push([e.x, e.y, 2, 4]);
      else if (e.type === OBJECT.BURNING_TREE || e.type === OBJECT.BURNING_SCAFFOLD) out.push([e.x, e.y, 2, 5]);
      else if (e.type === OBJECT.LANTERN) out.push([e.x, e.y, 2, 5]);
      else if (e.type === OBJECT.FISSURE) out.push([e.x, e.y, 1, 4]);
      continue;
    }
    if (e.dead) continue;
    if (e.st?.burning) out.push([e.x, e.y, 1, 3]);
    if (e.eq?.offhand?.id === ITEM.LIT_TORCH) out.push([e.x, e.y, 2, 5]);
    const glow = ENEMIES[e.type]?.glow;
    if (glow) out.push([e.x, e.y, glow[0], glow[1]]);
  }
  // the lantern beside the door of a house burns when it is not day
  if (lightingOf(state).open < LIT) for (const house of [...housesOf(state.levelInfo), ...map.stands?.houses || []]) out.push([...worldToHex(...doorway(house, 0.6).front), 1, 3]);
  const W = map.W;
  for (const [k, s] of Object.entries(state.surfaces)) {
    const x = +k % W, y = Math.floor(+k / W);
    if (s.type === SURFACE.FIRE) out.push([x, y, 1, 3]);
    else if (s.e) out.push([x, y, 0, 2]);
  }
  return out;
}

const cache = new WeakMap();
const frozen = new WeakMap();
/** While evaluating many hypothetical actions (bots) the world doesn't change: compute light once. */
export function freezeLight(state, map, L) { frozen.delete(state); frozen.set(state, L || lightMap(state, map)); }
export function thawLight(state) { frozen.delete(state); }
/** Whole-map light levels (Uint8Array, LIT/DIM/DARK), cached until anything relevant changes. */
export function lightMap(state, map) {
  const fz = frozen.get(state);
  if (fz) return fz;
  const light = lightingOf(state), sunless = darkensDay(weatherAt(state)); // fog and storm clouds: no full daylight
  // cheap allocation-free fingerprint of everything that affects light; full rebuild only when it changes
  let key = (light.open * 2 + +sunless) * 7919 + 17, trees = 17;
  const mix = (v) => { key = (Math.imul(key, 31) + v) | 0; };
  for (const id in state.entities) {
    const e = state.entities[id];
    if (e.kind === KIND.OBJECT) {
      if (isTree(e.type)) trees = (Math.imul(trees, 31) + e.x * 1031 + e.y + e.type.length * 65537) | 0;
      if (e.type === OBJECT.BURNING_TREE || e.type === OBJECT.BURNING_SCAFFOLD || e.type === OBJECT.LANTERN || ((e.type === OBJECT.CAMPFIRE || e.type === OBJECT.FORGE) && e.lit)) { mix(e.x); mix(e.y); mix(e.type.length); }
    } else if (!e.dead && (e.st?.burning || e.eq?.offhand?.id === ITEM.LIT_TORCH || ENEMIES[e.type]?.glow)) { mix(e.x * 1031 + e.y); mix(e.st?.burning ? 3 : 1); }
  }
  for (const k in state.surfaces) {
    const s = state.surfaces[k];
    if (s.type === SURFACE.FIRE || s.e || s.type === SURFACE.STEAM || s.type === SURFACE.SMOKE) { mix(+k); mix(s.type.length + (s.e ? 9 : 0)); }
  }
  const shade = light.shadows && light.open > DARK ? shadeMap(state, map, light, trees) : null; // the same array until something that casts a shadow changes
  const c = cache.get(state);
  if (c && c.key === key && c.map === map && c.shade === shade && c.stands === map.stands) return c.L;
  const src = lightSources(state, map);
  const W = map.W, H = map.H;
  const L = c && c.map === map ? c.L : new Uint8Array(W * H);
  const cap = sunless ? DIM : LIT, open = Math.min(cap, light.open), shaded = Math.min(cap, light.open - 1);
  for (let i = 0; i < L.length; i++) L[i] = shade?.[i] ? shaded : open;
  for (const { x, z, wide } of map.stands?.lit || []) { // daylight that falls into a cave
    for (const [cx, cy] of withinRange(...worldToHex(x, z), wide)) if (map.inb(cx, cy)) L[cx + cy * W] = LIT;
  }
  for (const house of [...housesOf(state.levelInfo), ...map.stands?.houses || []]) for (const [x, y] of litRooms(house)) if (map.inb(x, y)) L[x + y * W] = LIT;
  for (const [sx, sy, b, d] of src) {
    // radii are in metres: light falls off in a true circle, measured to the edge of the cell it reaches
    for (const [x, y] of withinRange(sx, sy, d + 0.5)) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const lv = dist(x, y, sx, sy) <= b + 0.5 ? LIT : DIM;
      const k = x + y * W;
      if (lv > L[k]) L[k] = lv;
    }
  }
  for (const [k, s] of Object.entries(state.surfaces)) {
    if (s.type === SURFACE.SMOKE) L[k] = DARK;
    else if (s.type === SURFACE.STEAM) L[k] = Math.min(L[k], DIM);
  }
  cache.set(state, { key, L, map, shade, stands: map.stands });
  return L;
}
export const lightAt = (state, map, x, y) => (map.inb(x, y) ? lightMap(state, map)[map.idx(x, y)] : DARK);

// ---------------- accuracy ----------------
export const hasDarkvision = (e) => !!(e?.st?.nightsight || ENEMIES[e?.type]?.darkvision);

/**
 * What the wind does to a ranged shot from (ax, ay) at (tx, ty), as a [label, modifier] part (or null for none).
 * Rangers read the wind: no gale penalty, a following wind carries the shot and a headwind in a gale hurts (F5).
 * Everyone else is thrown off in a gale, a little less with the wind at their back. Shared with the bots, who pick where to stand by it.
 * @returns {[label: string, modifier: number] | null}
 */
export function windShotMod(state, att, ax, ay, tx, ty) {
  const wind = windAt(state);
  if (!wind.str) return null;
  const dx = hx(tx, ty) - hx(ax, ay), dz = hz(tx, ty) - hz(ax, ay), len = Math.hypot(dx, dz) || 1, along = (wind.dx * dx + wind.dz * dz) / len;
  if (att.cls === CLASS.RANGER) {
    if (along > 0.5) return ['you shoot with the wind', 5 * wind.str];
    if (along < -0.5 && wind.str >= 2) return ['you shoot into the gale', -5];
    return null;
  }
  if (wind.str < 2) return null;
  return along > 0.5 ? ['gale-force wind at your back', -5] : ['gale-force wind', -10];
}

/**
 * Chance (5..95) for `att` to hit `tgt`. kind: 'melee' | 'ranged' | 'spell'.
 * Returns { chance, parts: [[label, modifier]], light } — parts explain the number in the UI.
 * @param {(typeof ATTACK)[keyof typeof ATTACK]} [kind]
 */
export function hitChance(state, map, att, tgt, kind = ATTACK.MELEE) {
  const L = lightMap(state, map);
  const lt = L[map.idx(tgt.x, tgt.y)], la = L[map.idx(att.x, att.y)];
  /** @type {[label: string, modifier: number][]} */
  const parts = [['base', kind === ATTACK.MELEE ? 90 : 85]];
  const fin = ((att.attrs?.finesse ?? 3) - 3) * 2;
  if (fin) parts.push(['your finesse', fin]);
  const dodge = -((tgt.attrs?.finesse ?? 3) - 3) * 2;
  if (dodge) parts.push(['target agility', dodge]);
  const seen = hasDarkvision(att) ? Math.min(LIT, lt + 1) : lt;
  if (seen < LIT) parts.push([`target ${seen === DIM ? 'in dim light' : 'in darkness'}${hasDarkvision(att) ? ' (darkvision)' : ''}`, LIGHT_PENALTY[seen]]);
  if (la === DARK && lt === LIT && !hasDarkvision(tgt)) parts.push(['you are unseen in the dark', 10]);
  const inSteam = (e) => state.surfaces[map.idx(e.x, e.y)]?.type === SURFACE.STEAM;
  if (inSteam(tgt) || inSteam(att)) parts.push(['steam in the way', -10]);
  if (att.st?.blinded) parts.push(['you are blinded', -25]);
  if (kind === ATTACK.RANGED) { const wm = windShotMod(state, att, att.x, att.y, tgt.x, tgt.y); if (wm) parts.push(wm); }
  if (tgt.st?.frozen || tgt.st?.stunned) parts.push(['target helpless', 50]);
  // elevation: shooting down from a height is easier, shooting up a slope harder
  const de = map.el ? map.el(att.x, att.y) - map.el(tgt.x, tgt.y) : 0;
  if (de) {
    const per = kind === ATTACK.MELEE ? 5 : 6, cap = kind === ATTACK.MELEE ? 5 : 18;
    parts.push([de > 0 ? 'high ground' : 'target above you', Math.sign(de) * Math.min(cap, Math.abs(de) * per)]);
  }
  const sum = parts.reduce((a, [, v]) => a + v, 0);
  return { chance: Math.max(5, Math.min(95, sum)), parts, light: lt };
}
export const describeHit = (h) => h.parts.slice(1).map(([l, v]) => `${l} ${v > 0 ? '+' : ''}${v}`).join(', ');
