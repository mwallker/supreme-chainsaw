// Environment preview (F2): what will this skill or throw do to the ground, the water and the creatures it lands on?
// A first-order reading of the rules in rules.js, pure on (state, map, index) so clients can run it from their own copy
// of the world. It lists the changes ("Oil ignites ×14", "Ice bridge forms ×3") without touching anything.
import { OBJECT } from '../data/objects.js';
import { BARREL, DAMAGE, ELEMENT, KIND } from '../data/enums.js';
import { GROUND_ID, SURFACE } from './enums.js';
import { T, TILES } from '../data/tiles.js';
import { ITEMS } from '../data/items.js';
import { SKILLS } from './skills.js';
import { circleTiles } from '../util.js';
import { floodNear } from './hex.js';
import { surfaceAt, groundAt } from './rules.js';
import { isCreature } from './map.js';
import { resistOf } from './entities.js';

const waterish = (s) => s && (s.type === SURFACE.WATER || s.type === SURFACE.BLOOD || (s.type === SURFACE.POISON && s.m));
const FUEL = new Set([T.GRASS, T.FOREST]);
const BURNS = new Set([OBJECT.TREE, OBJECT.BUSH, OBJECT.BURNING_SCAFFOLD, OBJECT.SCAFFOLD]);

/** Connected cells (from x,y) whose surface passes `pred`, up to `limit` metres' worth. */
function flood(state, map, x, y, pred, limit = 60) {
  return floodNear(x, y, (nx, ny) => pred(surfaceAt(state, map, map.idx(nx, ny))), { limit: limit * 4, inb: (a, b) => map.inb(a, b) });
}

/** Which element does this targeting act through? { el, r } or null. */
export function elementOf(targeting) {
  if (!targeting) return null;
  if (targeting.kind === 'skill') {
    const s = SKILLS[targeting.id];
    if (!s) return null;
    const el = s.effectType !== ELEMENT.HOLY && s.effectType ? s.effectType : [DAMAGE.FIRE, DAMAGE.FROST, DAMAGE.SHOCK, DAMAGE.POISON].includes(s.damageType) ? s.damageType : null;
    return el ? { el, r: s.aoe || 0 } : null;
  }
  return null;
}
export function elementOfThrow(stack) {
  const t = ITEMS[stack?.id]?.throw;
  if (!t) return null;
  const el = t.liquid || t.el;
  return el ? { el, r: t.r || 0 } : null;
}

/**
 * Lines describing what applying `el` over an area of radius `r` around (x, y) will do.
 * `creaturesAt(k)` and `objectsAt(k)` come from the viewer's index.
 */
export function previewElement(state, map, index, x, y, el, r = 0, caster = null) {
  const tally = new Map(), add = (txt, n = 1) => tally.set(txt, (tally.get(txt) || 0) + n);
  const hits = [], seenFlood = new Set();
  const cells = r ? circleTiles(x, y, r) : [[x, y]];
  const objs = (k) => (index.at.get(k) || []).filter((o) => o.kind === KIND.OBJECT);
  const foes = (k) => { const c = index.creatures.get(k); return c && isCreature(c) && !c.dead && c !== caster ? [c] : []; };
  for (const [tx, ty] of cells) {
    if (!map.inb(tx, ty)) continue;
    const k = map.idx(tx, ty), tile = map.tile(tx, ty), s = surfaceAt(state, map, k), g = groundAt(state, k);
    if (TILES[tile].block) {
      if (tile === T.DEEP && el === ELEMENT.FROST && !s) add('Ice bridge forms');
      else if (tile === T.DEEP && el === ELEMENT.FIRE && s?.type === SURFACE.ICE) add('Ice bridge melts');
      else if (tile === T.LAVA && (el === ELEMENT.FROST || el === ELEMENT.WATER) && !s) add(el === ELEMENT.WATER ? 'Lava crusts over (and steams)' : 'Lava crusts over');
      continue;
    }
    const os = objs(k);
    const cs = foes(k);
    switch (el) {
      case ELEMENT.FIRE:
        if (g?.type === GROUND_ID.GAS) add('Swamp gas explodes');
        if (s?.type === SURFACE.OIL && !s.c) { if (!seenFlood.has(k)) { const f = flood(state, map, tx, ty, (q) => q?.type === SURFACE.OIL && !q.c, 80); f.forEach(([a, b]) => seenFlood.add(map.idx(a, b))); add('Oil ignites and spreads', f.length); } }
        else if (s?.type === SURFACE.POISON && !s.m) add('Poison cloud burns');
        else if (waterish(s)) add('Water turns to steam');
        else if (s?.type === SURFACE.ICE) add('Ice melts');
        else if (!s && FUEL.has(tile) && (!g || g.type === GROUND_ID.VINES || g.type === GROUND_ID.RESIN)) add('Grass catches fire');
        else if (g?.type === GROUND_ID.VINES || g?.type === GROUND_ID.RESIN) add('Vines and resin burn');
        for (const o of os) {
          if (o.type === OBJECT.BARREL && (o.liquid === BARREL.OIL || o.liquid === BARREL.POWDER)) add(`${o.liquid === BARREL.POWDER ? 'Powder keg' : 'Oil barrel'} explodes`);
          else if (o.type === OBJECT.FROZEN_FALLS) add('Frozen waterfall melts fast');
          else if (BURNS.has(o.type)) add(`${o.type === OBJECT.TREE ? 'Tree' : 'Wood'} catches fire`);
        }
        break;
      case ELEMENT.FROST:
        if (waterish(s)) { if (!seenFlood.has(k)) { const f = flood(state, map, tx, ty, waterish, 40); f.forEach(([a, b]) => seenFlood.add(map.idx(a, b))); add('Water freezes', f.length); } }
        else if (s?.type === SURFACE.OIL && !s.c) add('Oil congeals');
        else if (s?.type === SURFACE.FIRE) add('Fire is put out');
        else if (g?.type === GROUND_ID.MUD) add('Mud hardens');
        break;
      case ELEMENT.SHOCK:
        if (s?.type === SURFACE.OIL && !s.c) add('Oil ignites');
        else if (waterish(s) || s?.type === SURFACE.STEAM) { if (!seenFlood.has(k)) { const f = flood(state, map, tx, ty, waterish, 60); f.forEach(([a, b]) => seenFlood.add(map.idx(a, b))); add('Water is electrified', f.length); } }
        if (g?.type === GROUND_ID.GAS) add('Swamp gas explodes');
        for (const o of os) if (o.type === OBJECT.BARREL && (o.liquid === BARREL.OIL || o.liquid === BARREL.POWDER)) add('Barrel detonates');
        break;
      case ELEMENT.WATER:
        if (s?.type === SURFACE.FIRE) add('Fire is doused');
        else if (!s) add('Leaves a puddle');
        for (const o of os) if ((o.type === OBJECT.CAMPFIRE || o.type === OBJECT.FORGE) && o.lit) add(`${o.type === OBJECT.FORGE ? 'Forge' : 'Campfire'} is doused`);
        break;
      case ELEMENT.OIL: if (!s) add('Leaves a slick of oil'); break;
      case ELEMENT.POISON: if (!s) add('Leaves a poison cloud'); break;
      case ELEMENT.EARTH:
        if (s?.type === SURFACE.FIRE) add('Fire is smothered');
        else if (s?.type === SURFACE.OIL || s?.type === SURFACE.POISON) add('Buries oil and poison');
        else if (s?.type === SURFACE.WATER) add('Water soaks into mud');
        break;
      case ELEMENT.NATURE:
        if (g?.type === GROUND_ID.SCORCH) add('Scorched ground recovers');
        else if (!s && !g && [T.GRASS, T.FOREST, T.DIRT, T.SAND].includes(tile)) add('Thorny vines take hold');
        break;
      case ELEMENT.WIND:
        if (s?.type === SURFACE.SMOKE || s?.type === SURFACE.STEAM) add('Smoke and steam are blown away');
        break;
      case ELEMENT.SALT: if (s?.type === SURFACE.ICE) add('Ice melts'); else if (g?.type === GROUND_ID.VINES) add('Vines wither'); break;
      case ELEMENT.RESIN: add('Ground turns sticky'); break;
    }
    for (const c of cs) {
      const hostile = caster ? c.kind !== caster.kind : true;
      const res = el === ELEMENT.FIRE || el === ELEMENT.FROST || el === ELEMENT.SHOCK || el === ELEMENT.POISON ? resistOf(c, el) : 0;
      if (res >= 100) { hits.push(`${c.name} is immune`); continue; }
      let note = '';
      if (el === ELEMENT.SHOCK && (c.st?.wet || waterish(s))) note = ' (wet: +50% damage)';
      else if (el === ELEMENT.FROST && (c.st?.wet || waterish(s))) note = ' (flash-freezes)';
      else if (el === ELEMENT.FIRE && c.st?.oiled) note = ' (oiled: burns hard)';
      else if (res < 0) note = ' (weak to it)';
      else if (res > 0) note = ' (resists)';
      if (el === ELEMENT.FIRE || el === ELEMENT.FROST || el === ELEMENT.SHOCK || el === ELEMENT.POISON || note) hits.push(`${hostile ? '' : '⚠ ally: '}${c.name}${note}`);
    }
  }
  const lines = [...tally].map(([t, n]) => (n > 1 ? `${t} ×${n}` : t));
  return lines.concat(hits.slice(0, 5));
}
