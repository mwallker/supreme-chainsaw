// Bots for BOTH sides. One utility-based brain plays player characters (through the normal
// action API, exactly like a human client) and enemies ("smart" enemy AI). It scores every
// legal action by expected value: hit chance (incl. light), resistances, kills, statuses, and
// predicted surface chain reactions (oil fires, electrified pools, freezing, barrel blasts).
import { ITEMS } from '../data/items.js';
import { T } from '../data/tiles.js';
import { ENEMIES } from '../data/enemies.js';
import { SKILLS, skillError } from './skills.js';
import { weaponOf, statMult, critChance, armorOf, resistOf, throwRange, throwAp, maxAp } from './entities.js';
import { findPath, truncatePath, los, walkable, isCreature } from './map.js';
import { surfaceAt, groundAt, canKindle } from './rules.js';
import { hitChance, lightMap, freezeLight, thawLight, windShotMod } from './light.js';
import { dist, circleTiles, withinRange } from '../util.js';
import { neighbors } from './hex.js';
import { BURN_MIN } from '../data/liquids.js';
import { envSnapshot, knockOutcome, isFuelCell, alongWind } from './tactics.js';

// Damage estimates for skills: [min, max, type, scaling stat]
const SKILL_DMG = {
  firebolt: [5, 8, 'fire', 'intellect'], frost_ray: [4, 7, 'frost', 'intellect'], lightning: [4, 8, 'shock', 'intellect'],
  acid_splash: [4, 6, 'poison', 'intellect'], flare_shot: [3, 5, 'fire', 'finesse'], spit: [3, 5, 'poison', null],
  frost_nova: [4, 7, 'frost', 'intellect'], shield_bash: [2, 4, 'physical', 'might'], slam: [4, 7, 'physical', 'might'],
};
const SKILL_EL = { firebolt: 'fire', frost_ray: 'frost', lightning: 'shock', acid_splash: 'poison', flare_shot: 'fire', spit: 'poison', rain: 'water' };
const FF = 1.4; // friendly fire weighs more than enemy damage
let SNAP = null; // the environment snapshot of the decision being scored (set by candidates, read by the predictions)
const take0 = (e, el) => Math.max(0, Math.min(1.6, 1 - resistOf(e, el) / 100));

const side = (e) => (e.kind === 'player' ? 'P' : 'E');
const alive = (c) => c && isCreature(c) && c.kind !== 'npc' && !c.dead && !c.downed;

export function combatants(G) {
  const c = G.state.combat;
  return c ? c.order.map((id) => G.ent(id)).filter(Boolean) : [];
}
function foesHave(G, e, what) {
  for (const a of combatants(G)) if (alive(a) && side(a) !== side(e) && (a.skills?.some((s) => what.includes(s.id)) || a.inv?.some((s) => what.includes(s.id)) || what.includes(a.eq?.weapon?.id))) return true;
  return false;
}
function teamHas(G, e, what) {
  for (const a of combatants(G)) {
    if (!alive(a) || side(a) !== side(e)) continue;
    if (a.skills?.some((s) => what.includes(s.id))) return true;
    if (a.inv?.some((s) => what.includes(s.id))) return true;
  }
  return false;
}

// ---------------------------------------------------------------- damage & status estimates
function estDamage(att, tgt, avg, type) {
  const res = resistOf(tgt, type);
  if (res >= 100) return 0;
  let m = 1 - res / 100;
  if (type === 'shock' && tgt.st?.wet) m *= 1.5;
  if (type === 'physical' && tgt.st?.frozen) m *= 1.5;
  if (type === 'physical') avg = Math.max(1, avg - armorOf(tgt));
  return avg * m * (att.dm || 1);
}
function statusValue(tgt, el) {
  const imm = { fire: 'fire', frost: 'frost', shock: 'shock', poison: 'poison' }[el];
  if (imm && resistOf(tgt, imm) >= 100) return 0;
  switch (el) {
    case 'fire': return tgt.st?.wet ? 0 : tgt.st?.oiled ? 7 : 4;
    case 'frost': return tgt.st?.wet || tgt.st?.chilled ? 9 : 2;
    case 'shock': return tgt.st?.wet || tgt.st?.shocked ? 8 : 2;
    case 'poison': return 3;
    default: return 0;
  }
}
/** Value of dealing `dmg` + status to creature c, from att's point of view. */
function creatureValue(att, c, dmg, sv = 0) {
  if (!alive(c)) return 0;
  const hostile = side(c) !== side(att);
  let v = Math.min(dmg, c.hp) + sv;
  if (dmg >= c.hp) v += ENEMIES[c.type]?.boss ? 14 : c.kind === 'player' ? 20 : 8;
  return hostile ? v : -v * FF;
}

// ---------------------------------------------------------------- surface chain prediction
function flood(G, x, y, pred, limit) {
  const { map, state } = G;
  limit *= 4; // cells are half a metre
  const out = [], seen = new Set([map.idx(x, y)]), q = [[x, y]];
  while (q.length && out.length < limit) {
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
const waterish = (s) => s && (s.type === 'water' || s.type === 'blood' || (s.type === 'poison' && s.m));
const waterishAt = (G, x, y) => { const s = surfaceAt(G.state, G.map, G.map.idx(x, y)); return waterish(s) && !s.e; };

/** A swamp-gas pocket going off: everyone in it takes a fireball (friends too). */
function gasBlast(G, att, x, y, done) {
  const { map, state } = G, isGas = (a, b) => map.inb(a, b) && groundAt(state, map.idx(a, b))?.type === 'gas';
  const cells = [], seen = new Set([map.idx(x, y)]), q = [[x, y]];
  while (q.length && cells.length < 160) {
    const [cx, cy] = q.shift(); cells.push([cx, cy]); done.add(map.idx(cx, cy));
    for (const [nx, ny] of neighbors(cx, cy)) { const kk = map.inb(nx, ny) ? map.idx(nx, ny) : -1; if (kk >= 0 && !seen.has(kk) && isGas(nx, ny)) { seen.add(kk); q.push([nx, ny]); } }
  }
  let v = 0; const hit = new Set();
  for (const [cx, cy] of cells) for (const [tx, ty] of circleTiles(cx, cy, 0.5)) for (const c of G.creaturesAt(tx, ty)) if (!hit.has(c.id)) { hit.add(c.id); v += creatureValue(att, c, estDamage({}, c, 6, 'fire'), statusValue(c, 'fire')); }
  return v;
}
/** Fire on dry grass: the flames creep to creatures standing on neighbouring fuel, faster downwind (friends included, so mind your own feet). */
function fuelSpread(G, att, x, y) {
  const snap = SNAP || envSnapshot(G);
  if (snap.clim.fire < 0.3 || !isFuelCell(G, x, y)) return 0;
  let v = 0;
  for (const [tx, ty] of neighbors(x, y)) {
    if (!isFuelCell(G, tx, ty)) continue;
    const bias = Math.max(0.3, Math.min(1.8, 1 + 0.8 * alongWind(snap.wind, x, y, tx, ty)));
    for (const c of G.creaturesAt(tx, ty)) v += creatureValue(att, c, 0, 2.2 * snap.clim.fire * bias * take0(c, 'fire'));
  }
  return v;
}

/** Predicted value of applying element `el` to tile (x,y). `done` dedupes flood regions across an AoE. */
function predictElement(G, att, x, y, el, done) {
  const { map, state } = G;
  if (!map.inb(x, y) || !map.tilePass(x, y)) return 0;
  const k = map.idx(x, y);
  if (done.has(k)) return 0;
  if ((el === 'fire' || el === 'shock') && groundAt(state, k)?.type === 'gas') return gasBlast(G, att, x, y, done);
  const s = surfaceAt(state, map, k);
  let v = 0;
  const each = (tiles, fn) => { for (const [tx, ty] of tiles) { const kk = map.idx(tx, ty); if (done.has(kk)) continue; done.add(kk); for (const c of G.creaturesAt(tx, ty)) v += fn(c); } };
  const barrels = (tiles) => {
    for (const [tx, ty] of tiles) for (const o of G.objectsAt(tx, ty)) {
      if (o.type !== 'barrel' || (o.liquid !== 'oil' && o.liquid !== 'powder')) continue;
      const r = o.liquid === 'powder' ? 2 : 1, dmg = o.liquid === 'powder' ? 13 : 7, type = o.liquid === 'powder' ? 'physical' : 'fire';
      for (const [bx, by] of circleTiles(o.x, o.y, r)) for (const c of G.creaturesAt(bx, by)) v += creatureValue(att, c, estDamage({}, c, dmg, type), type === 'fire' ? 4 : 0);
    }
  };
  switch (el) {
    case 'fire':
      if (s?.type === 'oil' && !s.c) { const t = flood(G, x, y, (q) => q?.type === 'oil', 80); each(t, (c) => creatureValue(att, c, estDamage({}, c, 4.5, 'fire'), statusValue(c, 'fire'))); barrels(t.concat(t.flatMap(([a, b]) => circleTiles(a, b, 1)))); }
      else if (s?.type === 'poison' && !s.m && (s.pw ?? 1) >= BURN_MIN) { const t = flood(G, x, y, (q) => q?.type === 'poison' && !q.m && (q.pw ?? 1) >= BURN_MIN, 150); const hit = new Set(); for (const [tx, ty] of t) { done.add(map.idx(tx, ty)); for (const [bx, by] of circleTiles(tx, ty, 1)) for (const c of G.creaturesAt(bx, by)) if (!hit.has(c.id)) { hit.add(c.id); v += creatureValue(att, c, estDamage({}, c, 5.5, 'fire'), 2); } } }
      else if (waterish(s)) { done.add(k); for (const c of G.creaturesAt(x, y)) v += side(c) !== side(att) && teamHas(G, att, ['lightning', 'frost_ray', 'shock_bomb', 'frost_bomb']) ? 1 : 0; }
      else { done.add(k); for (const c of G.creaturesAt(x, y)) v += creatureValue(att, c, 0, statusValue(c, 'fire') * 0.7); barrels([[x, y]]); v += fuelSpread(G, att, x, y); }
      break;
    case 'shock':
      // sparks set off live oil, strong poison clouds and powder (as fire would)
      if ((s?.type === 'oil' && !s.c) || (s?.type === 'poison' && !s.m && (s.pw ?? 1) >= BURN_MIN)) return predictElement(G, att, x, y, 'fire', done);
      if (G.objectsAt(x, y).some((o) => o.type === 'barrel' && (o.liquid === 'oil' || o.liquid === 'powder'))) { done.add(k); barrels([[x, y]]); break; }
      if (waterish(s) || s?.type === 'steam') { const t = flood(G, x, y, s.type === 'steam' ? (q) => q?.type === 'steam' : waterish, 60); each(t, (c) => creatureValue(att, c, estDamage({}, c, 4.5, 'shock') * 1.5, 8)); }
      break;
    case 'frost':
      if (waterish(s)) { const t = flood(G, x, y, waterish, 40); each(t, (c) => creatureValue(att, c, 0, resistOf(c, 'frost') >= 100 ? 0 : 9)); }
      else if (s?.type === 'fire') { done.add(k); for (const c of G.creaturesAt(x, y)) v += side(c) === side(att) ? 3 : 0; }
      break;
    case 'water': {
      done.add(k);
      const setup = teamHas(G, att, ['lightning', 'frost_ray', 'shock_bomb', 'frost_bomb', 'storm_staff']);
      for (const c of G.creaturesAt(x, y)) {
        if (side(c) === side(att)) v += c.st?.burning ? 4 : setup ? -1.5 : 0;
        else v += setup ? 2.5 : 0.3;
      }
      if (s?.type === 'fire') for (const c of G.creaturesAt(x, y)) if (side(c) === side(att)) v += 2;
      break;
    }
    case 'oil': {
      done.add(k);
      const fire = teamHas(G, att, ['firebolt', 'flare_shot', 'fire_bomb', 'lit_torch']);
      for (const c of G.creaturesAt(x, y)) v += side(c) !== side(att) ? (fire ? 3 : 0.5) : fire ? -2 : 0;
      break;
    }
    case 'poison':
      done.add(k);
      for (const c of G.creaturesAt(x, y)) v += creatureValue(att, c, 0, statusValue(c, 'poison'));
      break;
  }
  return v;
}

// ---------------------------------------------------------------- candidate generation
function weaponValue(G, e, t, mult = 1) {
  const w = weaponOf(e);
  if (w.ammo && !e.inv?.some((s) => s.id === w.ammo)) return 0;
  const h = hitChance(G.state, G.map, e, t, w.ranged ? 'ranged' : 'melee').chance / 100;
  const avg = ((w.dmg[0] + w.dmg[1]) / 2) * statMult(e, w.stat) * mult * (1 + 0.5 * (critChance(e) + (w.crit || 0) / 100));
  let v = creatureValue(e, t, estDamage(e, t, avg, w.type || 'physical'), w.el ? statusValue(t, w.el) * 0.5 : 0);
  const coat = w.stack?.d?.coat || e.inv?.find((s) => s.id === w.ammo && s.d)?.d?.coat;
  if (coat && coat !== 'oil') v += creatureValue(e, t, estDamage(e, t, 3, coat), statusValue(t, coat));
  // creatures that fire cripples (the hydra stops regrowing, slimes and wisps burn) hunt whoever carries fire first
  if (resistOf(e, 'fire') < 0 && carriesFire(t)) v *= 1.2;
  return v * h;
}
const carriesFire = (t) => !!(t.skills?.some((s) => s.id === 'firebolt' || s.id === 'flare_shot') || t.inv?.some((s) => s.id === 'fire_bomb' || s.id === 'ember_paste') || t.eq?.offhand?.id === 'lit_torch');
function inReach(G, e, t, range, needLos) {
  return dist(e.x, e.y, t.x, t.y) <= range && (!needLos || los(G.map, G.index, e.x, e.y, t.x, t.y));
}
/** What the other side (and, for shock, our own side) is carrying that could hurt a creature standing in the wrong place. Computed once a decision. */
export function toolsOf(G, e) {
  const foes = combatants(G).filter((a) => alive(a) && side(a) !== side(e));
  const ranged = foes.some((a) => weaponOf(a).ranged || a.skills?.some((s) => SKILLS[s.id]?.target === 'tile'));
  const shockIds = ['lightning', 'shock_bomb', 'storm_staff'];
  const allyShock = combatants(G).some((a) => a !== e && alive(a) && side(a) === side(e) && (a.skills?.some((s) => shockIds.includes(s.id)) || a.inv?.some((s) => shockIds.includes(s.id)) || shockIds.includes(a.eq?.weapon?.id)));
  return {
    shock: foesHave(G, e, shockIds),
    frost: foesHave(G, e, ['frost_ray', 'frost_nova', 'frost_bomb']),
    fire: foesHave(G, e, ['firebolt', 'flare_shot', 'fire_bomb']),
    shove: foesHave(G, e, ['shield_bash', 'slam', 'gust', 'whirlwind']),
    ranged, allyShock,
  };
}
/** How much of an element a creature takes: 0 when immune, 1 normally, up to 1.6 when it is vulnerable, so the risks below scale with its nature. */
const take = (e, el) => Math.max(0, Math.min(1.6, 1 - resistOf(e, el) / 100));

/**
 * Cost of standing on a cell for creature e (path finding adds it per step; 0 means perfectly safe, 3 and up is worth leaving, 5 and up is urgent).
 * It knows the creature's nature (immune creatures wade through what would hurt others, vulnerable ones are warier) and looks a round ahead:
 * where a fire will creep, which gas pocket is hot, which vent is about to burst, which crust or ice bridge is failing, where the next bolt will carry.
 */
export function hazardCost(G, e, snap = envSnapshot(G), tl = toolsOf(G, e)) {
  const { state, map } = G;
  const rF = take(e, 'fire'), rS = take(e, 'shock'), rP = take(e, 'poison'), rC = take(e, 'frost');
  const beast = !!ENEMIES[e.type]?.beast; // C1: beasts shy away from flames, campfires and torches
  const scared = beast ? Object.values(state.entities).filter((o) => o !== e && !o.dead && (o.kind === 'object' ? (o.type === 'campfire' || o.type === 'forge') && o.lit : o.kind !== 'enemy' && o.eq?.offhand?.id === 'lit_torch')) : null;
  const storm = snap.clim.weather === 'storm', burning = !!e.st?.burning, flier = !!e.flying;
  const fireSoon = tl.fire || tl.shock || snap.fires > 0; // something could set oil, gas or powder off
  const struck = snap.strikeTargets?.has(e.id);
  return (x, y) => {
    const k = map.idx(x, y);
    const s = surfaceAt(state, map, k);
    const fear = scared && scared.some((o) => dist(o.x, o.y, x, y) <= 2.5) ? 3 : 0;
    if (s?.e && rS > 0) return 8 * rS + fear; // live current
    if (beast && s?.type === 'fire') return 30 + fear;
    let c = fear, sp = 0; // c: harm that is happening or about to; sp: harm a foe could cause (capped, so it never outweighs a real fight)
    if (s) switch (s.type) {
      case 'water': case 'blood': case 'poison': {
        if (s.type === 'poison' && !s.m) { c += 5 * rP; if ((s.pw ?? 1) >= BURN_MIN && fireSoon) sp += 3 * rF; break; } // a strong cloud explodes if anything lights it
        if (s.type === 'poison') c += 5 * rP;
        sp += Math.max(tl.shock ? 3 * rS : 0, tl.frost ? 3 * rC : 0, tl.allyShock ? 2.5 * rS : 0, storm ? 1.5 * rS : 0); // a pool carries lightning and freezes
        if (snap.strike.has(k) && !struck) c += 8 * rS;
        break;
      }
      case 'oil':
        if (s.c) { c += 1; break; }
        if (snap.fireP.has(k) || snap.lava.adj.has(k)) c += 9 * rF; // flames beside it: the whole slick goes
        else if (fireSoon) sp += 3 * rF; else c += 1;
        if (burning && rF > 0) c += 4;
        break;
      case 'ice': c += snap.crust.has(k) ? (s.t <= 1 ? 6 : s.t <= 2 ? 2.5 : 0.5) * rC : 1; break;
      case 'crust': c += s.t <= 1 ? 12 * rF : s.t <= 3 ? 4 * rF : 0.5 * rF; break;
      case 'steam': c += 2 * rF; break;
      case 'fire': c += 8 * rF; break;
    }
    // the ground itself
    const g = groundAt(state, k)?.type;
    if (g === 'gas') { if (snap.gasHot.has(k) || burning) c += 9 * rF; else if (fireSoon) sp += 3 * rF; }
    else if (g === 'vines') c += flier ? 0 : 4; // thorns root whoever walks in
    else if (g === 'resin') { if (fireSoon) sp += 2.5 * rF; else c += 1; }
    else if (g === 'mud') c += burning ? -1 : 0.6;
    else if (g === 'crater') c += 0.3;
    // looking a round ahead
    const p = snap.fireP.get(k);
    if (p) c += p * 12 * rF; // grass or vines next to a fire will catch
    const b = snap.burst.get(k);
    if (b) c += b * rF; // a fissure or geyser that is about to go off
    if (tl.shove && snap.lava.near.has(k)) sp += 2 * rF; // a shove here could end in lava
    if (tl.shock || tl.fire) {
      if (snap.powder.has(k)) sp += 4;
      if (snap.oilBarrel.has(k)) sp += 2.5 * rF;
    }
    if (tl.ranged && snap.lantern.has(k)) sp += 2.5 * rF; // a lantern a foe could shoot down
    return c + Math.min(sp, 4.5);
  };
}

/** Builds scored candidate actions for combatant e. Each: { v, ap, kind, ... } */
export function candidates(G, e) {
  const out = [];
  const basic = e.kind === 'player' && G.playerBrain === 'basic'; // no item / surface tactics
  const all = combatants(G);
  const foes = all.filter((c) => alive(c) && side(c) !== side(e));
  const friends = all.filter((c) => c && !c.dead && side(c) === side(e));
  const losFn = (a, b, c, d) => los(G.map, G.index, a, b, c, d);
  const w = weaponOf(e);
  const moveTiles = e.mp; // walking costs no AP
  const snap = SNAP = envSnapshot(G), tl = toolsOf(G, e), cost = hazardCost(G, e, snap, tl);
  const risks = new Map(); // how dangerous each foe's own surroundings are, from its point of view (for luring and shoving)
  const riskOf = (c) => { let f = risks.get(c.id); if (!f) risks.set(c.id, (f = hazardCost(G, c, snap, toolsOf(G, c)))); return f; };
  /** Value of shoving tgt n metres away from att: into lava or deep water, off a ledge, into a wall, or just onto worse ground than it stands on. */
  const knockValue = (att, tgt, n) => {
    const o = knockOutcome(G, tgt, att.x, att.y, n);
    switch (o.kind) {
      case 'lava': { const f = take0(tgt, 'fire'); return creatureValue(att, tgt, 12 * f, f ? 4 : 0) + 2; }
      case 'deep': return creatureValue(att, tgt, 3 * take0(tgt, 'frost'), 2) + 2;
      case 'fall': return creatureValue(att, tgt, 2.5 * o.drop, 0);
      case 'wall': return 3;
      default: { if (o.x === tgt.x && o.y === tgt.y) return 0; const r = riskOf(tgt); return 0.7 * Math.max(-6, Math.min(12, r(o.x, o.y) - r(tgt.x, tgt.y))); }
    }
  };

  // 1) weapon attacks (in reach now, or after walking up — host handles the approach for players)
  for (const t of foes) {
    const v = weaponValue(G, e, t);
    if (v <= 0) continue;
    if (inReach(G, e, t, w.range, w.range > 1)) out.push({ v, ap: w.ap, kind: 'attack', target: t });
    else if (!w.ranged) {
      const path = findPath(G.map, G.index, e.x, e.y, t.x, t.y, { range: 1, blockCreatures: G.creatureKeys(e), cost, maxNodes: 1500 });
      if (path && path.length && path.steps <= moveTiles + 1e-9) {
        const [ex, ey] = path[path.length - 1] || [e.x, e.y]; // do not walk up to a foe across a burning cell or into a gas pocket that is about to go
        if (w.ap <= e.ap) out.push({ v: v - 0.02 * path.steps - 0.5 * Math.max(0, Math.min(8, cost(ex, ey) - cost(e.x, e.y))), ap: w.ap, kind: 'approach', target: t, path });
      }
    }
  }
  // 1b) a lantern hanging over the other side: shoot it down and its burning oil falls on whoever stands below
  if (!basic && (w.ranged || w.range >= 1)) for (const o of Object.values(G.state.entities)) {
    if (o.type !== 'lantern' || o.gone || o.dead || !inReach(G, e, o, w.range, w.range > 1)) continue;
    if (w.ammo && !e.inv?.some((s) => s.id === w.ammo)) continue;
    if (((w.dmg[0] + w.dmg[1]) / 2) * statMult(e, w.stat) < (o.hp ?? 3)) continue; // a hit must be enough to bring it down
    let v = 0;
    const seen = new Set();
    for (const [tx, ty] of circleTiles(o.x, o.y, 1)) for (const c of G.creaturesAt(tx, ty)) if (!seen.has(c.id)) { seen.add(c.id); v += creatureValue(e, c, estDamage({}, c, 4.5, 'fire'), statusValue(c, 'fire')); }
    if (v > 2) out.push({ v: v * 0.85 - 1, ap: w.ap, kind: 'attack', target: o });
  }
  // 2) skills
  for (const sk of e.skills || []) {
    const s = SKILLS[sk.id];
    if (sk.cd > 0 || s.ap > e.ap || s.req?.(e)) continue;
    if (s.target === 'self') {
      let v = 0;
      if (sk.id === 'cleave') for (const t of foes) if (dist(e.x, e.y, t.x, t.y) <= 1) v += weaponValue(G, e, t, 0.8);
      if (sk.id === 'frost_nova') {
        const done = new Set();
        for (const [x, y] of circleTiles(e.x, e.y, 1)) {
          for (const c of G.creaturesAt(x, y)) if (side(c) !== side(e)) v += creatureValue(e, c, estDamage(e, c, 5.5 * statMult(e, 'intellect'), 'frost'), statusValue(c, 'frost')) * hitChance(G.state, G.map, e, c, 'spell').chance / 100;
          if (x !== e.x || y !== e.y) v += predictElement(G, e, x, y, 'frost', done);
        }
      }
      if (sk.id === 'rally' && e.hp < e.maxHp * 0.6) v = Math.min(e.maxHp - e.hp, 6 + (e.attrs?.might || 3)) * 0.9;
      if (v > 0) out.push({ v, ap: s.ap, kind: 'skill', id: sk.id, x: e.x, y: e.y });
      continue;
    }
    if (s.target === 'ally') {
      for (const a of friends) {
        if (dist(e.x, e.y, a.x, a.y) > s.range) continue;
        const v = a.downed ? 30 : a.hp < a.maxHp * 0.5 ? Math.min(a.maxHp - a.hp, 10 * statMult(e, 'intellect')) * 1.1 : 0;
        if (v > 0) out.push({ v, ap: s.ap, kind: 'skill', id: sk.id, x: a.x, y: a.y, target: a });
      }
      continue;
    }
    // enemy/tile targeted: foe tiles plus interesting surface tiles and barrels
    const tiles = new Map();
    for (const t of foes) tiles.set(G.map.idx(t.x, t.y), [t.x, t.y, t]);
    if (s.target === 'tile') {
      const r = s.range;
      for (const [x, y] of withinRange(e.x, e.y, r)) {
        if (!G.map.inb(x, y)) continue;
        const k = G.map.idx(x, y), sf = G.state.surfaces[k];
        const barrel = G.objectsAt(x, y).some((o) => o.type === 'barrel' && (o.liquid === 'oil' || o.liquid === 'powder'));
        if ((sf && ['oil', 'poison', 'water', 'blood'].includes(sf.type)) || barrel || (G.map.tiles[k] === 1 && (x + y) % 6 === 0)) if (!tiles.has(k)) tiles.set(k, [x, y, null]);
      }
    }
    for (const [x, y, t0] of tiles.values()) {
      const tgt = t0 || G.creaturesAt(x, y).find((c) => side(c) !== side(e));
      if (s.target === 'enemy' && !tgt) continue;
      if (skillError(G.state, G.map, G.index, e, sk, { x, y, target: tgt }, losFn)) continue;
      let v = 0;
      if (sk.id === 'aimed_shot') v = weaponValue(G, e, tgt, 1.6);
      else {
        const d = SKILL_DMG[sk.id];
        if (d && tgt && side(tgt) !== side(e)) {
          const h = s.attack ? hitChance(G.state, G.map, e, tgt, 'spell').chance / 100 : 1;
          v += creatureValue(e, tgt, estDamage(e, tgt, ((d[0] + d[1]) / 2) * (d[3] ? statMult(e, d[3]) : 1), d[2]), statusValue(tgt, d[2]) * (d[2] === 'physical' ? 0 : 1)) * h;
          if (sk.id === 'shield_bash') v += (4 + knockValue(e, tgt, 2)) * h;
          if (sk.id === 'slam') v += (3 + knockValue(e, tgt, 3)) * h; // the terrain is the weapon: lava, deep water, ledges
        }
        const el = !basic && SKILL_EL[sk.id];
        if (el) {
          const done = new Set();
          for (const [ax, ay] of s.aoe ? circleTiles(x, y, s.aoe) : [[x, y]]) v += predictElement(G, e, ax, ay, el, done); // a bolt lands on one tile, a rain on a disc
        }
      }
      if (ENEMIES[e.type]?.storm && snap.clim.weather === 'storm' && (sk.id === 'lightning' || sk.id === 'rain')) v *= 1.3; // storm-born creatures are bolder under their own sky
      if (v > 0) out.push({ v, ap: s.ap, kind: 'skill', id: sk.id, x, y, target: tgt });
    }
  }
  // 3) get out of danger: standing in fire, poison, live water or a gas pocket that is about to go, on grass the fire is creeping into, or by a vent about to burst
  const danger = cost(e.x, e.y);
  if (danger >= 3 && moveTiles > 0 && !basic) {
    const block = G.creatureKeys(e);
    const seen = new Set([G.map.idx(e.x, e.y)]), q = [[e.x, e.y, 0]];
    let safe = null, least = null;
    while (q.length && !safe) {
      const [x, y, d] = q.shift();
      if (d > 0) { const cs = cost(x, y); if (cs < 1) { safe = [x, y, d]; break; } if (!least || cs + d * 0.1 < least[3]) least = [x, y, d, cs + d * 0.1]; }
      if (d >= Math.min(moveTiles, 16)) continue;
      for (const [nx, ny] of neighbors(x, y)) {
        const k = G.map.idx(nx, ny);
        if (seen.has(k) || !walkable(G.map, G.index, nx, ny) || !G.map.canStep(x, y, nx, ny) || block.has(k)) continue;
        seen.add(k); q.push([nx, ny, d + 1]);
      }
    }
    if (!safe && least && least[3] < danger * 0.6) safe = least; // nowhere perfect: at least somewhere much better
    if (safe) {
      const path = findPath(G.map, G.index, e.x, e.y, safe[0], safe[1], { blockCreatures: block, cost, maxNodes: 800 });
      // active hazards (fire, poison, live current, a hot gas pocket) are urgent; merely risky ground (water/oil a foe could ignite or electrify) is not
      if (path?.length) out.push({ v: danger >= 5 ? danger * 1.6 : 1.5, ap: 0, kind: 'move', x: safe[0], y: safe[1], path });
    }
  }
  // 3b) a burning creature panics and runs for the nearest water (C2): a puddle, a pool or the shallows
  if (e.st?.burning && !e.st.wet && resistOf(e, 'fire') < 100 && moveTiles > 0 && e.kind === 'enemy') {
    const block = G.creatureKeys(e), seen = new Set([G.map.idx(e.x, e.y)]), q = [[e.x, e.y, 0]];
    let wet = null;
    while (q.length && !wet) {
      const [x, y, d] = q.shift();
      const sf = d > 0 && surfaceAt(G.state, G.map, G.map.idx(x, y));
      if (sf && waterish(sf) && !sf.e) { wet = [x, y]; break; }
      if (d >= Math.min(moveTiles, 24)) continue;
      for (const [nx, ny] of neighbors(x, y)) {
        const k = G.map.idx(nx, ny);
        if (seen.has(k) || !walkable(G.map, G.index, nx, ny) || !G.map.canStep(x, y, nx, ny) || block.has(k)) continue;
        seen.add(k); q.push([nx, ny, d + 1]);
      }
    }
    if (wet) {
      const path = findPath(G.map, G.index, e.x, e.y, wet[0], wet[1], { blockCreatures: block, maxNodes: 800 });
      if (path?.length) out.push({ v: 12, ap: 0, kind: 'move', x: wet[0], y: wet[1], path });
    }
  }
  // 4) throwables & consumables (players carry items)
  if (e.inv && !basic) {
    const tr = throwRange(e), tap = throwAp(e);
    const seen = new Set();
    e.inv.forEach((st, i) => {
      const d = ITEMS[st.id];
      if (seen.has(st.id)) return;
      seen.add(st.id);
      if (d.throw && (d.throw.dmg || d.throw.el || d.throw.liquid) && st.id !== 'flask_water' || (st.id === 'flask_water' && teamHas(G, e, ['lightning', 'frost_ray']))) {
        if (tap > e.ap) return;
        const t = d.throw;
        const cand = new Map();
        for (const f of foes) if (dist(e.x, e.y, f.x, f.y) <= tr) cand.set(G.map.idx(f.x, f.y), [f.x, f.y]);
        for (const [x, y] of cand.values()) {
          let v = 0;
          const done = new Set();
          for (const [ax, ay] of circleTiles(x, y, t.r || 0)) {
            if (t.dmg) for (const c of G.creaturesAt(ax, ay)) v += creatureValue(e, c, estDamage({}, c, (t.dmg[0] + t.dmg[1]) / 2, t.type), t.el && t.type !== t.el ? 0 : statusValue(c, t.type));
            if (t.liquid) v += predictElement(G, e, ax, ay, t.liquid, new Set());
          }
          if (t.el) for (const [ax, ay] of circleTiles(x, y, t.r || 0)) v += predictElement(G, e, ax, ay, t.el, done);
          if (st.id === 'healing_potion' || st.id === 'smoke_bomb') v = 0;
          v -= d.v * 0.15; // don't waste expensive bombs on scraps
          if (v > 0) out.push({ v, ap: tap, kind: 'throw', ref: i, x, y });
        }
      }
      if (d.use?.heal && e.ap >= 1 && e.hp < e.maxHp * 0.4) out.push({ v: Math.min(e.maxHp - e.hp, d.use.heal[1]) + (e.hp < e.maxHp * 0.25 ? 8 : 0), ap: 1, kind: 'use', ref: i });
      if (st.id === 'healing_potion') for (const a of friends) if (a.downed && a !== e) {
        const path = dist(e.x, e.y, a.x, a.y) <= 1 ? Object.assign([], { steps: 0 }) : findPath(G.map, G.index, e.x, e.y, a.x, a.y, { range: 1, blockCreatures: G.creatureKeys(e), maxNodes: 1500 });
        if (!path) continue;
        if (path.steps <= e.mp + 1e-9 && e.ap >= 1) out.push({ v: 28 - 0.02 * path.steps, ap: 1, kind: 'revive', ref: i, target: a });
      }
    });
  }
  return out;
}

/** Positioning when nothing better to do: melee closes in; ranged finds a safe tile with a shot (preferring darkness). */
function positionMove(G, e) {
  const all = combatants(G);
  const foes = all.filter((c) => alive(c) && side(c) !== side(e));
  if (!foes.length) return null;
  const w = weaponOf(e);
  const maxTiles = Math.min(24, e.mp);
  if (maxTiles <= 0) return null;
  let reach = w.range;
  for (const sk of e.skills || []) { const s = SKILLS[sk.id]; if (s.target === 'tile' || s.target === 'enemy') reach = Math.max(reach, Math.min(s.range, 7)); }
  const ranged = reach > 1;
  foes.sort((a, b) => dist(e.x, e.y, a.x, a.y) - dist(e.x, e.y, b.x, b.y));
  const snap = SNAP = envSnapshot(G), tl = toolsOf(G, e);
  const block = G.creatureKeys(e), cost = hazardCost(G, e, snap, tl);
  if (!ranged) {
    for (const t of foes.slice(0, 3)) {
      const path = findPath(G.map, G.index, e.x, e.y, t.x, t.y, { range: 1, blockCreatures: block, cost, maxNodes: 2500 });
      if (path && path.length) { const cut = truncatePath(path, maxTiles); if (cut.length) return cut; }
    }
    return null;
  }
  // ranged: BFS reachable tiles, score them
  const L = lightMap(G.state, G.map);
  const dv = e.st?.nightsight || ENEMIES[e.type]?.darkvision;
  const mates = all.filter((c) => c !== e && alive(c) && side(c) === side(e));
  const spread = tl.fire || tl.shock || tl.frost; // foes with area attacks: do not huddle
  const fireImmune = resistOf(e, 'fire') >= 100, frostImmune = resistOf(e, 'frost') >= 100;
  const fireUser = !fireImmune && (e.skills?.some((s) => s.id === 'firebolt' || s.id === 'flare_shot') || e.inv?.some((s) => s.id === 'fire_bomb') || w.el === 'fire');
  const fireNative = fireImmune && (ENEMIES[e.type]?.trail === 'fire' || e.skills?.some((s) => s.id === 'firebolt'));
  const frostNative = frostImmune && ENEMIES[e.type]?.trail === 'frost';
  let best = null, bestS = -1e9;
  const seen = new Map([[G.map.idx(e.x, e.y), 0]]), q = [[e.x, e.y, 0]];
  while (q.length) {
    const [x, y, d] = q.shift();
    let sc = -cost(x, y) * 2 - d * 0.15;
    const shots = foes.filter((f) => dist(x, y, f.x, f.y) <= reach && los(G.map, G.index, x, y, f.x, f.y));
    if (!shots.length) sc -= 6 + Math.min(...foes.map((f) => dist(x, y, f.x, f.y))) * 0.5;
    else sc += 4 + (dv ? 0 : L[G.map.idx(shots[0].x, shots[0].y)]);
    const adj = foes.filter((f) => dist(x, y, f.x, f.y) <= 1).length;
    sc -= adj * 4;
    if (shots.length && w.ranged) { const wm = windShotMod(G.state, e, x, y, shots[0].x, shots[0].y); if (wm) sc += wm[1] * 0.4; } // wind at your back, not in your face
    if (spread) sc -= mates.filter((m) => dist(x, y, m.x, m.y) <= 1.5).length; // against fire bombs, lightning and frost novas, spread out
    if ((fireUser || fireNative) && snap.clim.fire > 0.3 && isFuelCell(G, x, y)) {
      const near = shots[0] || foes[0];
      if (fireUser) sc -= 1.2 * Math.max(0.3, 1 + 0.8 * alongWind(snap.wind, near.x, near.y, x, y)); // a grass fire runs downwind, towards whoever started it
      else sc += 0.8 + 0.8 * alongWind(snap.wind, x, y, near.x, near.y); // fire creatures stand where their trail lights the fuel between them and their foes
    }
    if (frostNative && waterishAt(G, x, y)) sc += 0.8; // wisps freeze the water they stand in, and the water foes cross
    sc += (2 - L[G.map.idx(x, y)]) * 0.8; // lurk in the dark
    sc += Math.min(3, G.map.el(x, y) - G.map.el(e.x, e.y)) * 0.5; // take the high ground
    if (sc > bestS) { bestS = sc; best = [x, y]; }
    if (d >= maxTiles) continue;
    for (const [nx, ny] of neighbors(x, y)) {
      const k = G.map.idx(nx, ny);
      if (seen.has(k) || !walkable(G.map, G.index, nx, ny) || !G.map.canStep(x, y, nx, ny) || block.has(k)) continue;
      seen.set(k, d + 1);
      q.push([nx, ny, d + 1]);
    }
  }
  if (!best || (best[0] === e.x && best[1] === e.y)) return null;
  const path = findPath(G.map, G.index, e.x, e.y, best[0], best[1], { blockCreatures: block, cost, maxNodes: 2500 });
  const cut = path && path.length ? truncatePath(path, maxTiles) : null;
  return cut?.length ? cut : null;
}

// ---------------------------------------------------------------- execution
/**
 * One bot decision for combatant e (whose turn it is). Executes it and returns a delay (ms),
 * or null to end the turn. Players act via G.handleAction (same validation as humans).
 */
export function botStep(G, e) {
  const r = G.rtOf(e.id);
  r.botSteps = (r.botSteps || 0) + 1;
  if (r.botSteps > 14 || (e.ap <= 0 && e.mp <= 0)) return null;
  r.banned ||= new Set();
  // bot estimates use one light snapshot per turn (actual hit rolls always use exact light)
  const turnKey = G.state.combat ? G.state.combat.round + ':' + G.state.combat.idx : 'x';
  if (r.lightTurn !== turnKey) { thawLight(G.state); r.lightL = lightMap(G.state, G.map); r.lightTurn = turnKey; }
  freezeLight(G.state, G.map, r.lightL);
  let cands;
  try { cands = candidates(G, e).filter((c) => c.ap <= e.ap && !r.banned.has(key(c))); } finally { thawLight(G.state); }
  cands.sort((a, b) => b.v - 0.3 * b.ap - (a.v - 0.3 * a.ap));
  const best = cands[0];
  const before = JSON.stringify([e.ap, e.mp, e.x, e.y, e.inv?.length, r.path.length]);
  if (best && best.v > 0.8) {
    exec(G, e, best);
    if (JSON.stringify([e.ap, e.mp, e.x, e.y, e.inv?.length, r.path.length]) === before) r.banned.add(key(best));
    return 600;
  }
  freezeLight(G.state, G.map, r.lightL);
  let path;
  try { path = positionMove(G, e); } finally { thawLight(G.state); }
  if (path) {
    if (e.kind === 'player') G.handleAction(e.pid, { type: 'move', x: path[path.length - 1][0], y: path[path.length - 1][1] });
    else { G.payMove(e, path.steps); G.startPath(e, path, null); }
    if (JSON.stringify([e.ap, e.mp, e.x, e.y, e.inv?.length, r.path.length]) === before) return null;
    r.moved = (r.moved || 0) + 1;
    return r.moved > 2 ? null : 300;
  }
  return null;
}
const key = (c) => [c.kind, c.id, c.target?.id, c.x, c.y, c.ref].join(':');

function exec(G, e, c) {
  if (e.kind === 'player') {
    const pid = e.pid;
    switch (c.kind) {
      case 'attack': case 'approach': return G.handleAction(pid, { type: 'attack', target: c.target.id });
      case 'skill': return G.handleAction(pid, { type: 'skill', id: c.id, x: c.x, y: c.y, target: c.target?.id });
      case 'throw': return G.handleAction(pid, { type: 'throw', ref: c.ref, x: c.x, y: c.y });
      case 'use': return G.handleAction(pid, { type: 'use', ref: c.ref });
      case 'revive': return G.handleAction(pid, { type: 'apply', ref: c.ref, target: c.target.id, rule: 'heal_ally' });
      case 'move': return G.handleAction(pid, { type: 'move', x: c.x, y: c.y });
    }
    return;
  }
  // enemies act directly (they have no client)
  const w = weaponOf(e);
  switch (c.kind) {
    case 'attack': e.ap -= w.ap; G.weaponStrike(e, c.target, 1); return;
    case 'approach': case 'move': G.payMove(e, c.path.steps); G.startPath(e, c.path, null); return;
    case 'skill': { const sk = e.skills.find((s) => s.id === c.id); G.castSkill(e, sk, { x: c.x, y: c.y, target: c.target }); return; }
  }
}

// ---------------------------------------------------------------- between fights (player bots)
/** Cheap "player habits" outside combat: spend points, craft bombs, carry a torch in the dark, loot. */
export function botPrep(G, e, { lootNear = true } = {}) {
  const pid = e.pid;
  const primary = { sellsword: 'might', ranger: 'finesse', alchemist: 'intellect', elementalist: 'intellect' }[e.cls];
  // gear up like a player would: best weapon of the same style, best armor, a shield if one hand is free
  const wScore = (id) => { const w = ITEMS[id]?.weapon; return w ? ((w.dmg[0] + w.dmg[1]) / 2) * statMult(e, w.stat) * (w.el ? 1.15 : 1) : 0; };
  const curW = e.eq.weapon && ITEMS[e.eq.weapon.id].weapon;
  let bestW = null, bestS = e.eq.weapon ? wScore(e.eq.weapon.id) : 0;
  e.inv.forEach((s, i) => {
    const w = ITEMS[s.id].weapon;
    if (!w || ITEMS[s.id].slot !== 'weapon' || (!!w.ranged !== !!curW?.ranged) || (w.ammo && !e.inv.some((a) => a.id === w.ammo))) return;
    if (wScore(s.id) > bestS * 1.05) { bestS = wScore(s.id); bestW = i; }
  });
  if (bestW != null) G.handleAction(pid, { type: 'equip', ref: bestW });
  for (const slot of ['armor', 'offhand']) {
    if (slot === 'offhand' && (e.eq.weapon && ITEMS[e.eq.weapon.id].weapon?.twoHanded)) continue;
    const cur = e.eq[slot] ? ITEMS[e.eq[slot].id].armor || 0 : 0;
    const i = e.inv.findIndex((s) => ITEMS[s.id].slot === slot && (ITEMS[s.id].armor || 0) > cur);
    if (i >= 0 && !(slot === 'offhand' && e.eq.offhand?.id === 'lit_torch')) G.handleAction(pid, { type: 'equip', ref: i });
  }
  while (e.pts > 0) G.handleAction(pid, { type: 'allocate', attr: e.pts % 2 ? 'vigor' : primary });
  for (const rid of ['fire_bomb', 'healing_potion', 'frost_bomb', 'shock_bomb']) {
    for (let n = 0; n < 3; n++) { const before = e.inv.length + JSON.stringify(e.inv).length; G.handleAction(pid, { type: 'craft', recipe: rid }); if (e.inv.length + JSON.stringify(e.inv).length === before) break; }
  }
  // light: melee fighters carry a torch at night (they must see their target); ranged lurk in the dark
  const melee = !weaponOf(e).ranged;
  const dark = lightMap(G.state, G.map)[G.map.idx(e.x, e.y)] < 2;
  if (melee && dark && e.cls !== 'sellsword') {
    let ti = e.inv.findIndex((s) => s.id === 'lit_torch');
    if (ti < 0) { const t = e.inv.findIndex((s) => s.id === 'torch'); if (t >= 0) G.handleAction(pid, { type: 'craft', recipe: 'lit_torch' }); ti = e.inv.findIndex((s) => s.id === 'lit_torch'); }
    if (ti >= 0 && e.eq.offhand?.id !== 'lit_torch') G.handleAction(pid, { type: 'equip', ref: ti });
  }
  if (dark && !e.st.nightsight) { const n = e.inv.findIndex((s) => s.id === 'nightsight'); if (n >= 0 && (!melee || e.cls === 'sellsword')) G.handleAction(pid, { type: 'use', ref: n }); }
  if (lootNear) for (const c of Object.values(G.state.entities)) {
    if (!c.items?.length || c.locked || dist(c.x, c.y, e.x, e.y) > 12) continue;
    if (c.kind === 'object' && c.type !== 'chest' && c.type !== 'pile') continue;
    G.place(e, ...G.freeTileNear(c.x, c.y));
    G.handleAction(pid, { type: 'take', from: c.id, all: true });
  }
}
export { maxAp };
