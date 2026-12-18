// Environment preview (F2): what will this skill or throw do to the ground, the water and the creatures it lands on?
// A first-order reading of the rules in rules.js, pure on (state, map, index) so clients can run it from their own copy
// of the world. It lists the changes ("Oil ignites ×14", "Ice bridge forms ×3") without touching anything.
import { T, TILES } from '../data/tiles.js';
import { ITEMS } from '../data/items.js';
import { SKILLS } from './skills.js';
import { circleTiles, areaRadius } from '../util.js';
import { neighbors } from './hex.js';
import { surfaceAt, groundAt } from './rules.js';
import { isCreature } from './map.js';
import { resistOf } from './entities.js';

const waterish = (s) => s && (s.type === 'water' || s.type === 'blood' || (s.type === 'poison' && s.m));
const FUEL = new Set([T.GRASS, T.FOREST]);
const BURNS = new Set(['tree', 'bush', 'burning_scaffold', 'scaffold']);

/** Connected cells (from x,y) whose surface passes `pred`, up to `limit` metres' worth. */
function flood(state, map, x, y, pred, limit = 60) {
  const out = [], seen = new Set([map.idx(x, y)]), q = [[x, y]];
  while (q.length && out.length < limit * 4) {
    const [cx, cy] = q.shift();
    out.push([cx, cy]);
    for (const [nx, ny] of neighbors(cx, cy)) {
      if (!map.inb(nx, ny)) continue;
      const k = map.idx(nx, ny);
      if (seen.has(k)) continue;
      seen.add(k);
      if (pred(surfaceAt(state, map, k))) q.push([nx, ny]);
    }
  }
  return out;
}

/** Which element does this targeting act through? { el, r } or null. */
export function elementOf(targeting) {
  if (!targeting) return null;
  if (targeting.kind === 'skill') {
    const s = SKILLS[targeting.id];
    if (!s) return null;
    const el = s.effectType !== 'holy' && s.effectType ? s.effectType : ['fire', 'frost', 'shock', 'poison'].includes(s.damageType) ? s.damageType : null;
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
  const objs = (k) => (index.at.get(k) || []).filter((o) => o.kind === 'object');
  const foes = (k) => { const c = index.creatures.get(k); return c && isCreature(c) && !c.dead && c !== caster ? [c] : []; };
  for (const [tx, ty] of cells) {
    if (!map.inb(tx, ty)) continue;
    const k = map.idx(tx, ty), tile = map.tile(tx, ty), s = surfaceAt(state, map, k), g = groundAt(state, k);
    if (!TILES[tile].pass) {
      if (tile === T.DEEP && el === 'frost' && !s) add('Ice bridge forms');
      else if (tile === T.DEEP && el === 'fire' && s?.type === 'ice') add('Ice bridge melts');
      else if (tile === T.LAVA && (el === 'frost' || el === 'water') && !s) add(el === 'water' ? 'Lava crusts over (and steams)' : 'Lava crusts over');
      continue;
    }
    const os = objs(k);
    const cs = foes(k);
    switch (el) {
      case 'fire':
        if (g?.type === 'gas') add('Swamp gas explodes');
        if (s?.type === 'oil' && !s.c) { if (!seenFlood.has(k)) { const f = flood(state, map, tx, ty, (q) => q?.type === 'oil' && !q.c, 80); f.forEach(([a, b]) => seenFlood.add(map.idx(a, b))); add('Oil ignites and spreads', f.length); } }
        else if (s?.type === 'poison' && !s.m) add('Poison cloud burns');
        else if (waterish(s)) add('Water turns to steam');
        else if (s?.type === 'ice') add('Ice melts');
        else if (!s && FUEL.has(tile) && (!g || g.type === 'vines' || g.type === 'resin')) add('Grass catches fire');
        else if (g?.type === 'vines' || g?.type === 'resin') add('Vines and resin burn');
        for (const o of os) {
          if (o.type === 'barrel' && (o.liquid === 'oil' || o.liquid === 'powder')) add(`${o.liquid === 'powder' ? 'Powder keg' : 'Oil barrel'} explodes`);
          else if (o.type === 'frozen_falls') add('Frozen waterfall melts fast');
          else if (BURNS.has(o.type)) add(`${o.type === 'tree' ? 'Tree' : 'Wood'} catches fire`);
        }
        break;
      case 'frost':
        if (waterish(s)) { if (!seenFlood.has(k)) { const f = flood(state, map, tx, ty, waterish, 40); f.forEach(([a, b]) => seenFlood.add(map.idx(a, b))); add('Water freezes', f.length); } }
        else if (s?.type === 'oil' && !s.c) add('Oil congeals');
        else if (s?.type === 'fire') add('Fire is put out');
        else if (g?.type === 'mud') add('Mud hardens');
        break;
      case 'shock':
        if (s?.type === 'oil' && !s.c) add('Oil ignites');
        else if (waterish(s) || s?.type === 'steam') { if (!seenFlood.has(k)) { const f = flood(state, map, tx, ty, waterish, 60); f.forEach(([a, b]) => seenFlood.add(map.idx(a, b))); add('Water is electrified', f.length); } }
        if (g?.type === 'gas') add('Swamp gas explodes');
        for (const o of os) if (o.type === 'barrel' && (o.liquid === 'oil' || o.liquid === 'powder')) add('Barrel detonates');
        break;
      case 'water':
        if (s?.type === 'fire') add('Fire is doused');
        else if (!s) add('Leaves a puddle');
        for (const o of os) if ((o.type === 'campfire' || o.type === 'forge') && o.lit) add(`${o.type === 'forge' ? 'Forge' : 'Campfire'} is doused`);
        break;
      case 'oil': if (!s) add('Leaves a slick of oil'); break;
      case 'poison': if (!s) add('Leaves a poison cloud'); break;
      case 'earth':
        if (s?.type === 'fire') add('Fire is smothered');
        else if (s?.type === 'oil' || s?.type === 'poison') add('Buries oil and poison');
        else if (s?.type === 'water') add('Water soaks into mud');
        break;
      case 'nature':
        if (g?.type === 'scorch') add('Scorched ground recovers');
        else if (!s && !g && [T.GRASS, T.FOREST, T.DIRT, T.SAND].includes(tile)) add('Thorny vines take hold');
        break;
      case 'wind':
        if (s?.type === 'smoke' || s?.type === 'steam') add('Smoke and steam are blown away');
        break;
      case 'salt': if (s?.type === 'ice') add('Ice melts'); else if (g?.type === 'vines') add('Vines wither'); break;
      case 'resin': add('Ground turns sticky'); break;
    }
    for (const c of cs) {
      const hostile = caster ? c.kind !== caster.kind : true;
      const res = el === 'fire' || el === 'frost' || el === 'shock' || el === 'poison' ? resistOf(c, el) : 0;
      if (res >= 100) { hits.push(`${c.name} is immune`); continue; }
      let note = '';
      if (el === 'shock' && (c.st?.wet || waterish(s))) note = ' (wet: +50% damage)';
      else if (el === 'frost' && (c.st?.wet || waterish(s))) note = ' (flash-freezes)';
      else if (el === 'fire' && c.st?.oiled) note = ' (oiled: burns hard)';
      else if (res < 0) note = ' (weak to it)';
      else if (res > 0) note = ' (resists)';
      if (el === 'fire' || el === 'frost' || el === 'shock' || el === 'poison' || note) hits.push(`${hostile ? '' : '⚠ ally: '}${c.name}${note}`);
    }
  }
  const lines = [...tally].map(([t, n]) => (n > 1 ? `${t} ×${n}` : t));
  return lines.concat(hits.slice(0, 5));
}
