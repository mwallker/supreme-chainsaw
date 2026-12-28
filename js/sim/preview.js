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

const waterish = (s) => s && (s.type === SURFACE.water || s.type === SURFACE.blood || (s.type === SURFACE.poison && s.m));
const FUEL = new Set([T.GRASS, T.FOREST]);
const BURNS = new Set([OBJECT.tree, OBJECT.bush, OBJECT.burning_scaffold, OBJECT.scaffold]);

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
    const el = s.effectType !== ELEMENT.holy && s.effectType ? s.effectType : [DAMAGE.fire, DAMAGE.frost, DAMAGE.shock, DAMAGE.poison].includes(s.damageType) ? s.damageType : null;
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
  const objs = (k) => (index.at.get(k) || []).filter((o) => o.kind === KIND.object);
  const foes = (k) => { const c = index.creatures.get(k); return c && isCreature(c) && !c.dead && c !== caster ? [c] : []; };
  for (const [tx, ty] of cells) {
    if (!map.inb(tx, ty)) continue;
    const k = map.idx(tx, ty), tile = map.tile(tx, ty), s = surfaceAt(state, map, k), g = groundAt(state, k);
    if (TILES[tile].block) {
      if (tile === T.DEEP && el === ELEMENT.frost && !s) add('Ice bridge forms');
      else if (tile === T.DEEP && el === ELEMENT.fire && s?.type === SURFACE.ice) add('Ice bridge melts');
      else if (tile === T.LAVA && (el === ELEMENT.frost || el === ELEMENT.water) && !s) add(el === ELEMENT.water ? 'Lava crusts over (and steams)' : 'Lava crusts over');
      continue;
    }
    const os = objs(k);
    const cs = foes(k);
    switch (el) {
      case ELEMENT.fire:
        if (g?.type === GROUND_ID.gas) add('Swamp gas explodes');
        if (s?.type === SURFACE.oil && !s.c) { if (!seenFlood.has(k)) { const f = flood(state, map, tx, ty, (q) => q?.type === SURFACE.oil && !q.c, 80); f.forEach(([a, b]) => seenFlood.add(map.idx(a, b))); add('Oil ignites and spreads', f.length); } }
        else if (s?.type === SURFACE.poison && !s.m) add('Poison cloud burns');
        else if (waterish(s)) add('Water turns to steam');
        else if (s?.type === SURFACE.ice) add('Ice melts');
        else if (!s && FUEL.has(tile) && (!g || g.type === GROUND_ID.vines || g.type === GROUND_ID.resin)) add('Grass catches fire');
        else if (g?.type === GROUND_ID.vines || g?.type === GROUND_ID.resin) add('Vines and resin burn');
        for (const o of os) {
          if (o.type === OBJECT.barrel && (o.liquid === BARREL.oil || o.liquid === BARREL.powder)) add(`${o.liquid === BARREL.powder ? 'Powder keg' : 'Oil barrel'} explodes`);
          else if (o.type === OBJECT.frozen_falls) add('Frozen waterfall melts fast');
          else if (BURNS.has(o.type)) add(`${o.type === OBJECT.tree ? 'Tree' : 'Wood'} catches fire`);
        }
        break;
      case ELEMENT.frost:
        if (waterish(s)) { if (!seenFlood.has(k)) { const f = flood(state, map, tx, ty, waterish, 40); f.forEach(([a, b]) => seenFlood.add(map.idx(a, b))); add('Water freezes', f.length); } }
        else if (s?.type === SURFACE.oil && !s.c) add('Oil congeals');
        else if (s?.type === SURFACE.fire) add('Fire is put out');
        else if (g?.type === GROUND_ID.mud) add('Mud hardens');
        break;
      case ELEMENT.shock:
        if (s?.type === SURFACE.oil && !s.c) add('Oil ignites');
        else if (waterish(s) || s?.type === SURFACE.steam) { if (!seenFlood.has(k)) { const f = flood(state, map, tx, ty, waterish, 60); f.forEach(([a, b]) => seenFlood.add(map.idx(a, b))); add('Water is electrified', f.length); } }
        if (g?.type === GROUND_ID.gas) add('Swamp gas explodes');
        for (const o of os) if (o.type === OBJECT.barrel && (o.liquid === BARREL.oil || o.liquid === BARREL.powder)) add('Barrel detonates');
        break;
      case ELEMENT.water:
        if (s?.type === SURFACE.fire) add('Fire is doused');
        else if (!s) add('Leaves a puddle');
        for (const o of os) if ((o.type === OBJECT.campfire || o.type === OBJECT.forge) && o.lit) add(`${o.type === OBJECT.forge ? 'Forge' : 'Campfire'} is doused`);
        break;
      case ELEMENT.oil: if (!s) add('Leaves a slick of oil'); break;
      case ELEMENT.poison: if (!s) add('Leaves a poison cloud'); break;
      case ELEMENT.earth:
        if (s?.type === SURFACE.fire) add('Fire is smothered');
        else if (s?.type === SURFACE.oil || s?.type === SURFACE.poison) add('Buries oil and poison');
        else if (s?.type === SURFACE.water) add('Water soaks into mud');
        break;
      case ELEMENT.nature:
        if (g?.type === GROUND_ID.scorch) add('Scorched ground recovers');
        else if (!s && !g && [T.GRASS, T.FOREST, T.DIRT, T.SAND].includes(tile)) add('Thorny vines take hold');
        break;
      case ELEMENT.wind:
        if (s?.type === SURFACE.smoke || s?.type === SURFACE.steam) add('Smoke and steam are blown away');
        break;
      case ELEMENT.salt: if (s?.type === SURFACE.ice) add('Ice melts'); else if (g?.type === GROUND_ID.vines) add('Vines wither'); break;
      case ELEMENT.resin: add('Ground turns sticky'); break;
    }
    for (const c of cs) {
      const hostile = caster ? c.kind !== caster.kind : true;
      const res = el === ELEMENT.fire || el === ELEMENT.frost || el === ELEMENT.shock || el === ELEMENT.poison ? resistOf(c, el) : 0;
      if (res >= 100) { hits.push(`${c.name} is immune`); continue; }
      let note = '';
      if (el === ELEMENT.shock && (c.st?.wet || waterish(s))) note = ' (wet: +50% damage)';
      else if (el === ELEMENT.frost && (c.st?.wet || waterish(s))) note = ' (flash-freezes)';
      else if (el === ELEMENT.fire && c.st?.oiled) note = ' (oiled: burns hard)';
      else if (res < 0) note = ' (weak to it)';
      else if (res > 0) note = ' (resists)';
      if (el === ELEMENT.fire || el === ELEMENT.frost || el === ELEMENT.shock || el === ELEMENT.poison || note) hits.push(`${hostile ? '' : '⚠ ally: '}${c.name}${note}`);
    }
  }
  const lines = [...tally].map(([t, n]) => (n > 1 ? `${t} ×${n}` : t));
  return lines.concat(hits.slice(0, 5));
}
