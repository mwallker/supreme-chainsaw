// Item -> world interactions ("use X on Y") and default object interactions.
// match() is pure (used by client UI to build context menus); run() is host-only.
import { ENEMY } from '../data/enemies.js';
import { BARREL, DAMAGE, ELEMENT, EVENT, KIND, LIQUID, NPC, STATUS_ID, TOOL, WEATHER } from '../data/enums.js';
import { FX, OPTION, PHASE, SURFACE, TONE } from './enums.js';
import { ITEM, ITEMS } from '../data/items.js';
import { OBJECT, OBJECTS, objName } from '../data/objects.js';
import { blocks } from '../data/blocking.js';
import { T } from '../data/tiles.js';
import { ri, chance, dist } from '../util.js';
import { weatherAt } from './weather.js';
import { canKindle, surfaceAt, applyElement, spill, isToxicWater, addStatus, heal, damageObject, SURF, STATUS } from './rules.js';
import { tierOfPotency } from '../data/liquids.js';
import { phaseOf, DAY } from './light.js';
import { addItem, countItem } from './entities.js';
import { isCreature } from './map.js';
import { questOptions } from './quests.js';

const tools = (s) => ITEMS[s.id].tools;
const isFireSource = (s) => tools(s).includes(TOOL.fire);
const isLitFire = (ctx) => (ctx.t && (ctx.t.type === OBJECT.campfire || ctx.t.type === OBJECT.forge) && ctx.t.lit) || ctx.t?.type === OBJECT.burning_tree || ctx.surf?.type === SURFACE.fire || (ctx.t && isCreature(ctx.t) && ctx.t.st?.burning);
const HOT_MINUTES = 30; // game minutes forged steel stays hot enough to quench
const waterSource = (ctx) => (ctx.t && (ctx.t.type === OBJECT.well || (ctx.t.type === OBJECT.barrel && ctx.t.liquid === BARREL.water))) || (!ctx.t && !isToxicWater(ctx.surf) && (ctx.tile === T.SHALLOW || ctx.tile === T.DEEP || ctx.surf?.type === SURFACE.water));
const liquidSource = (ctx) => {
  if (waterSource(ctx)) return LIQUID.water;
  if (ctx.t?.type === OBJECT.barrel && (ctx.t.liquid === BARREL.oil || ctx.t.liquid === BARREL.poison)) return ctx.t.liquid;
  if (!ctx.t && (ctx.surf?.type === SURFACE.oil || (ctx.surf?.type === SURFACE.poison && !ctx.surf.m))) return ctx.surf.type;
  return null;
};
const FLASK = { water: ITEM.flask_water, oil: ITEM.flask_oil, poison: ITEM.flask_poison };

function consumeOne(G, e, stack) {
  stack.q--;
  if (stack.q <= 0) {
    const i = e.inv.indexOf(stack);
    if (i >= 0) e.inv.splice(i, 1);
    else for (const [k, s] of Object.entries(e.eq)) if (s === stack) e.eq[k] = null;
  }
}
function give(G, e, id, q, d) {
  const left = addItem(e, id, q, d);
  if (left) G.dropItems(e.x, e.y, [{ id, q: left, ...(d && { d }) }]);
  if (left < q) G.questEvent?.(EVENT.item_collected, id, { actor: e, quantity: q - left });
}

/** ctx: { e, s (stack), t (target entity|null), x, y, surf, tile } */
export const APPLY_RULES = [
  { id: 'chop', label: 'Chop', match: (c) => tools(c.s).includes(TOOL.axe) && c.t && (c.t.type === OBJECT.tree || c.t.type === OBJECT.burnt_tree),
    run(G, c) {
      const burnt = c.t.type === OBJECT.burnt_tree;
      c.t.uses = (c.t.uses ?? 3) - 1;
      if (burnt) give(G, c.e, ITEM.charcoal, ri(1, 2)); else { give(G, c.e, ITEM.wood, ri(1, 2)); if (chance(0.5)) give(G, c.e, ITEM.stick, 1); }
      G.fx({ type: FX.chips, x: c.t.x, y: c.t.y, c: burnt ? '#333' : '#8b5a2b' });
      if (c.t.uses <= 0) { c.t.type = OBJECT.stump; delete c.t.uses; G.dirtyIndex = true; }
      return `${c.e.name} chops the ${burnt ? 'charred tree' : 'tree'}.`;
    } },
  { id: 'mine', label: 'Mine', match: (c) => tools(c.s).includes(TOOL.pickaxe) && c.t && [OBJECT.rock, OBJECT.ore, OBJECT.sulfur_rock].includes(c.t.type),
    run(G, c) {
      const t = c.t;
      if (t.type === OBJECT.rock) { give(G, c.e, ITEM.stone, ri(1, 2)); if (chance(t.flinty ? 0.8 : 0.4)) give(G, c.e, ITEM.flint, 1); }
      if (t.type === OBJECT.ore) give(G, c.e, ITEM.iron_ore, ri(1, 2));
      if (t.type === OBJECT.sulfur_rock) give(G, c.e, ITEM.sulfur, ri(1, 2));
      G.fx({ type: FX.chips, x: t.x, y: t.y, c: '#aaa' });
      t.uses = (t.uses ?? 3) - 1;
      if (t.uses <= 0) { G.removeEnt(t.id); }
      return `${c.e.name} mines the ${objName(t).toLowerCase()}.`;
    } },
  { id: 'harvest', label: 'Harvest (knife)', match: (c) => tools(c.s).includes(TOOL.knife) && c.t?.type === OBJECT.bush && !c.t.picked,
    run(G, c) { give(G, c.e, c.t.herb, 2); c.t.picked = 15; return `${c.e.name} carefully harvests ${ITEMS[c.t.herb].n}.`; } },
  { id: 'tap', label: 'Tap resin (knife)', match: (c) => tools(c.s).includes(TOOL.knife) && c.t?.type === OBJECT.tree && !c.t.tapped,
    run(G, c) { c.t.tapped = true; give(G, c.e, ITEM.resin, ri(1, 2)); return `${c.e.name} taps the tree for resin.`; } },
  { id: 'skin', label: 'Skin', match: (c) => tools(c.s).includes(TOOL.knife) && c.t?.dead && c.t.kind === KIND.enemy && c.t.type === ENEMY.wolf && !c.t.skinned,
    run(G, c) { c.t.skinned = true; give(G, c.e, ITEM.wolf_pelt, 1); give(G, c.e, ITEM.raw_meat, ri(1, 2)); return `${c.e.name} skins the wolf.`; } },
  { id: 'fill', label: 'Fill flask', match: (c) => c.s.id === ITEM.empty_flask && !!liquidSource(c),
    run(G, c) {
      const liq = liquidSource(c);
      consumeOne(G, c.e, c.s);
      // the flask keeps the quality of what it was filled from
      const ql = liq === LIQUID.water ? null : c.t?.ql ?? (c.surf?.pw != null ? c.surf.ql ?? tierOfPotency(c.surf.pw) : null);
      give(G, c.e, FLASK[liq], 1, ql != null ? { ql } : undefined);
      if (c.t?.type === OBJECT.barrel) { c.t.uses = (c.t.uses ?? 6) - 1; if (c.t.uses <= 0) { G.log('The barrel is empty.'); c.t.liquid = 'empty'; } }
      else if (!c.t && c.surf && !c.surf.base && c.surf.type !== SURFACE.water) delete G.state.surfaces[G.map.idx(c.x, c.y)];
      return `${c.e.name} fills a flask with ${liq}.`;
    } },
  { id: 'douse', label: 'Douse', match: (c) => c.s.id === ITEM.flask_water && isLitFire(c),
    run(G, c) {
      consumeOne(G, c.e, c.s); give(G, c.e, ITEM.empty_flask, 1);
      if (c.t && isCreature(c.t)) { delete c.t.st.burning; addStatus(G, c.t, STATUS_ID.wet, 2); }
      applyElement(G, c.x, c.y, ELEMENT.water);
      return `${c.e.name} douses the flames.`;
    } },
  { id: 'pour', label: 'Pour out', match: (c) => !!ITEMS[c.s.id].liquid && !(c.t && c.t.kind === KIND.object) && !(c.s.id === ITEM.flask_water && isLitFire(c)),
    run(G, c) {
      const liq = ITEMS[c.s.id].liquid;
      consumeOne(G, c.e, c.s); give(G, c.e, ITEM.empty_flask, 1);
      spill(G, c.x, c.y, liq, { r: null, vol: 1, ql: c.s.d?.ql, src: c.e });
      if (c.t && isCreature(c.t) && liq === LIQUID.oil) addStatus(G, c.t, STATUS_ID.oiled, 3);
      return `${c.e.name} pours out the ${liq}.`;
    } },
  { id: 'light', label: 'Light', match: (c) => isFireSource(c.s) && c.t && (c.t.type === OBJECT.campfire || c.t.type === OBJECT.forge) && !c.t.lit,
    run(G, c) { c.t.lit = true; G.fx({ type: FX.flare, x: c.t.x, y: c.t.y }); return `${c.e.name} lights the ${OBJECTS[c.t.type].n.toLowerCase()}.`; } },
  { id: 'ignite_barrel', label: 'Ignite (stand back!)', match: (c) => isFireSource(c.s) && c.t?.type === OBJECT.barrel && (c.t.liquid === BARREL.oil || c.t.liquid === BARREL.powder),
    run(G, c) { G.later(500, () => damageObject(G, c.t, 99, DAMAGE.fire, c.e)); G.float(c.t, 'hisss...', '#ffb347'); return `${c.e.name} lights the fuse...`; } },
  { id: 'ignite_tree', label: 'Set on fire', match: (c) => isFireSource(c.s) && c.t?.type === OBJECT.tree,
    run(G, c) { applyElement(G, c.t.x, c.t.y, ELEMENT.fire, { ignite: true }); return `${c.e.name} sets the tree alight.`; } },
  { id: 'ignite_creature', label: 'Set on fire', match: (c) => isFireSource(c.s) && c.t && isCreature(c.t) && !c.t.dead && c.t.kind !== KIND.npc && c.t !== c.e,
    run(G, c) { addStatus(G, c.t, STATUS_ID.burning, 2); return `${c.e.name} sets ${c.t.name} on fire!`; } },
  { id: 'ignite_tile', label: 'Ignite ground', match: (c) => isFireSource(c.s) && !c.t && c.surf?.type !== SURFACE.fire,
    run(G, c) { applyElement(G, c.x, c.y, ELEMENT.fire, { ignite: true, src: c.e }); return `${c.e.name} sets the ground alight.`; } },
  { id: 'light_torch', label: 'Light torch', match: (c) => c.s.id === ITEM.torch && isLitFire(c),
    run(G, c) {
      if (c.e.eq.offhand === c.s) c.e.eq.offhand = { id: ITEM.lit_torch, q: 1 };
      else { consumeOne(G, c.e, c.s); give(G, c.e, ITEM.lit_torch, 1); }
      return `${c.e.name} lights a torch.`;
    } },
  { id: 'cook', label: 'Cook', match: (c) => c.s.id === ITEM.raw_meat && isLitFire(c) && c.t?.kind === KIND.object,
    run(G, c) { const n = c.s.q; consumeAll(c.e, c.s); give(G, c.e, ITEM.cooked_meat, n); return `${c.e.name} cooks ${n} meat.`; } },
  { id: 'char', label: 'Burn into charcoal', match: (c) => c.s.id === ITEM.wood && c.t?.type === OBJECT.campfire && c.t.lit,
    run(G, c) { consumeOne(G, c.e, c.s); give(G, c.e, ITEM.charcoal, 2); return `${c.e.name} burns a log down to charcoal.`; } },
  { id: 'smelt', label: 'Smelt', match: (c) => c.s.id === ITEM.iron_ore && c.t?.type === OBJECT.forge && c.t.lit,
    run(G, c) { const n = Math.min(c.s.q, 3); c.s.q -= n; c.e.inv = c.e.inv.filter((s) => s.q > 0); give(G, c.e, ITEM.iron_ingot, n); return `${c.e.name} smelts ${n} iron ingot${n > 1 ? 's' : ''}.`; } },
  { id: 'plant_rod', label: 'Plant', match: (c) => c.s.id === ITEM.lightning_rod && !c.t && c.tile !== T.DEEP && c.tile !== T.SHALLOW && c.tile !== T.WALL && c.tile !== T.MOUNTAIN,
    run(G, c) {
      if (G.creaturesAt(c.x, c.y).length || G.objectsAt(c.x, c.y).some(blocks)) return 'There is no room to plant it here.';
      consumeOne(G, c.e, c.s);
      G.addEnt({ kind: KIND.object, type: OBJECT.lightning_rod, x: c.x, y: c.y });
      G.fx({ type: FX.chips, x: c.x, y: c.y, c: '#cfd5da' });
      return `${c.e.name} plants a lightning rod.`;
    } },
  { id: 'set_trap', label: 'Set trap', match: (c) => /^trap_/.test(c.s.id) && !c.t && c.tile !== T.DEEP && c.tile !== T.SHALLOW && c.tile !== T.WALL && c.tile !== T.MOUNTAIN,
    run(G, c) {
      if (G.creaturesAt(c.x, c.y).length || G.objectsAt(c.x, c.y).length) return 'There is no room to set it here.';
      consumeOne(G, c.e, c.s);
      G.addEnt({ kind: KIND.object, type: OBJECT.trap, x: c.x, y: c.y, tk: c.s.id.slice(5) }); // tk: powder | frost | oil
      return `${c.e.name} sets a trap.`;
    } },
  { id: 'quench', label: 'Quench', match: (c) => !!ITEMS[c.s.id]?.forged && !c.s.d?.temp && c.s.d?.hot != null && !c.t && (c.surf?.type === SURFACE.water || c.surf?.type === SURFACE.oil || c.tile === T.SHALLOW),
    run(G, c) {
      const forge = Object.values(G.state.entities).find((o) => o.type === OBJECT.forge && o.lit && dist(o.x, o.y, c.e.x, c.e.y) <= 10);
      if (!forge) return 'It has to be quenched fresh from a lit forge: stay within reach of one.';
      if (G.state.time - c.s.d.hot > HOT_MINUTES) { delete c.s.d.hot; return 'The steel has gone cold: only gear fresh from the forge can be quenched.'; }
      if (c.surf?.type === SURFACE.oil) { // oil quenches harder, and cracks the steel half the time
        if (chance(0.5)) { consumeOne(G, c.e, c.s); G.fx({ type: FX.chips, x: c.x, y: c.y, c: '#555' }); return `The ${ITEMS[c.s.id].n.toLowerCase()} cracks in the oil! It is ruined.`; }
        c.s.d = { ...c.s.d, temp: 2 }; delete c.s.d.hot;
        return `${c.e.name} quenches the ${ITEMS[c.s.id].n.toLowerCase()} in oil: it comes out oil-hardened (+2).`;
      }
      c.s.d = { ...c.s.d, temp: 1 }; delete c.s.d.hot;
      G.fx({ type: FX.puff, x: c.x, y: c.y });
      return `${c.e.name} quenches the ${ITEMS[c.s.id].n.toLowerCase()} in water: it is tempered (+1).`;
    } },
  { id: 'focus', label: 'Focus sunlight', match: (c) => c.s.id === ITEM.lens && (!c.t || c.t.type === OBJECT.tree),
    run(G, c) {
      const sunny = phaseOf(G.state.time) === PHASE.day && [WEATHER.clear, WEATHER.heat].includes(weatherAt(G.state));
      if (!sunny) return 'There is not enough sun for that: it needs bright daylight (clear or hot weather).';
      const tree = c.t?.type === OBJECT.tree;
      if (!tree && !canKindle(G, c.x, c.y)) return 'Nothing here will catch.';
      applyElement(G, c.x, c.y, ELEMENT.fire, { ignite: true, src: c.e });
      G.fx({ type: FX.flare, x: c.x, y: c.y });
      return `${c.e.name} focuses the sun: the ${tree ? 'tree' : 'grass'} begins to smoulder and catches!`;
    } },
  { id: 'unlock', label: 'Unlock', match: (c) => c.s.id === ITEM.rusty_key && c.t?.type === OBJECT.chest && c.t.locked,
    run(G, c) { consumeOne(G, c.e, c.s); unlock(G, c, 'key'); return `${c.e.name} unlocks the chest.`; } },
  { id: 'smash_lock', label: 'Smash the lock', match: (c) => (tools(c.s).includes(TOOL.hammer) || ITEMS[c.s.id].weapon?.blunt) && c.t?.type === OBJECT.chest && c.t.locked,
    run(G, c) {
      if (chance(0.5)) { unlock(G, c, 'force'); G.fx({ type: FX.chips, x: c.t.x, y: c.t.y, c: '#c79a5b' }); return `${c.e.name} smashes the lock open!`; }
      G.float(c.t, 'clang', '#bbb'); return `${c.e.name} bashes the lock. It holds... for now.`;
    } },
  { id: 'heal_ally', label: 'Use on ally', match: (c) => !!ITEMS[c.s.id].use?.heal && c.t?.kind === KIND.player && c.t !== c.e,
    run(G, c) { useConsumable(G, c.t, c.s, c.e); return null; } },
];

function consumeAll(e, stack) { stack.q = 0; e.inv = e.inv.filter((s) => s.q > 0); }

function unlock(G, { t, e }, method) {
  t.locked = false;
  G.questEvent?.(EVENT.lock_unlocked, t.type, { actor: e, data: { entityId: t.id, site: t.questSite, method } });
}

export function useConsumable(G, target, stack, user) {
  const def = ITEMS[stack.id];
  const u = def.use;
  if (!u) return false;
  const owner = user || target;
  consumeOne(G, owner, stack);
  if (u.heal) heal(G, target, ri(u.heal[0], u.heal[1]), false, owner);
  if (u.status) { target.st[u.status[0]] = u.status[1]; G.float(target, STATUS[u.status[0]].n, STATUS[u.status[0]].c); }
  for (const s of u.cure || []) delete target.st[s];
  if (u.risk && chance(0.35)) { addStatus(G, target, u.risk, 2); G.log(`${target.name} feels sick...`, TONE.bad); }
  if (u.returns) give(G, owner, u.returns, 1);
  if (user && user !== target) G.log(`${user.name} uses ${def.n} on ${target.name}.`);
  else G.log(`${target.name} ${u.drink || /Potion|Antidote/.test(def.n) ? 'drinks' : 'uses'} ${def.n}.`);
  G.questEvent?.(EVENT.consumable_used, stack.id, { actor: owner, quantity: 1, data: { recipientId: target.id } });
  return true;
}

export function applyRulesFor(state, map, e, s, t, x, y) {
  const k = map.idx(x, y);
  const ctx = { e, s, t, x, y, surf: surfaceAt(state, map, k), tile: map.tiles[k] };
  return APPLY_RULES.filter((r) => { try { return r.match(ctx); } catch { return false; } });
}
export function makeCtx(state, map, e, s, t, x, y) {
  const k = map.idx(x, y);
  return { e, s, t, x, y, surf: surfaceAt(state, map, k), tile: map.tiles[k] };
}

/** Default interactions for a target entity (no item). Returns [{id,label}] */
export function defaultOptions(state, e, t) {
  if (!t) return [];
  const o = questOptions(state, e, t);
  if (t.kind === KIND.object) {
    switch (t.type) {
      case OBJECT.chest: o.push(t.locked ? { id: OPTION.locked, label: 'Open (locked)' } : { id: OPTION.open, label: 'Open' }); break;
      case OBJECT.pile: o.push({ id: OPTION.open, label: 'Pick up' }); break;
      case OBJECT.bush: if (!t.picked) o.push({ id: OPTION.gather, label: `Gather ${ITEMS[t.herb].n}` }); break;
      case OBJECT.campfire: if (t.lit) o.push({ id: OPTION.rest, label: 'Rest (heal fully)' }); o.push({ id: OPTION.craft, label: 'Craft here' }); break;
      case OBJECT.forge: case OBJECT.workbench: case OBJECT.alchemy:
        if (t.type === OBJECT.forge && t.lit && e.st?.corroded) o.push({ id: OPTION.repair, label: 'Repair armour' });
        o.push({ id: OPTION.craft, label: 'Craft here' }); break;
      case OBJECT.barrel: case OBJECT.crate: o.push({ id: OPTION.smash, label: 'Smash' }); break;
      case OBJECT.sluice: o.push({ id: OPTION.open_gate, label: 'Open the gate' }); break;
      case OBJECT.hive: o.push({ id: OPTION.smash, label: 'Knock it down' }); break;
      case OBJECT.fulgurite: o.push({ id: OPTION.gather_glass, label: 'Gather glass' }); break;
    }
    if (t.type === OBJECT.exit) o.push({ id: OPTION.travel, label: 'Travel onward (whole party)' });
  } else if (t.kind === KIND.npc && t.type === NPC.merchant) o.push({ id: OPTION.trade, label: 'Trade' });
  else if (t.kind === KIND.enemy && t.dead && t.items?.length) o.push({ id: OPTION.open, label: 'Loot' });
  else if (t.kind === KIND.enemy && !t.dead) o.push({ id: OPTION.attack, label: 'Attack' });
  return o;
}

export function runDefault(G, pid, e, t, opt) {
  switch (opt) {
    case OPTION.open:
      if (t.locked) return G.tell(pid, 'It is locked. A key, or something heavy, might help.');
      if (!G.spendAp(pid, e, 1)) return;
      G.tell(pid, { open: 'container', id: t.id });
      G.questEvent?.(EVENT.container_opened, t.type, { actor: e, data: { entityId: t.id, site: t.questSite } });
      return;
    case OPTION.locked: return G.tell(pid, 'Locked. Use a key on it — or a hammer or club to smash the lock.');
    case OPTION.gather:
      if (t.picked) return G.tell(pid, 'Already picked. It will regrow.');
      if (!G.spendAp(pid, e, 1)) return;
      give(G, e, t.herb, 1); t.picked = 15;
      G.log(`${e.name} gathers ${ITEMS[t.herb].n}. (A knife yields more.)`);
      return;
    case OPTION.rest:
      if (G.state.combat) return G.tell(pid, "You can't rest during combat.");
      for (const p of G.players()) if (dist(p.x, p.y, t.x, t.y) <= 4) { p.downed = false; p.hp = p.maxHp; p.st = {}; G.float(p, 'Rested', '#6ee07a'); }
      G.log(`${e.name} rests by the fire. Everyone nearby recovers.`, TONE.good);
      if (phaseOf(G.state.time) === PHASE.night || phaseOf(G.state.time) === PHASE.dusk) {
        const base = Math.floor(G.state.time / 1440) * 1440, m = G.state.time - base;
        G.setWorldTime(m < DAY ? base + DAY : base + 1440 + DAY, e);
        G.log('The night passes. Dawn breaks over the village.', TONE.sys);
      }
      G.questEvent?.(EVENT.rested, t.type, { actor: e });
      return;
    case OPTION.smash:
      if (G.inCombat(e)) return G.attack(pid, e, t);
      damageObject(G, t, 99, DAMAGE.physical, e);
      return;
    case OPTION.open_gate:
      if (!G.spendAp(pid, e, 1)) return;
      t.type = OBJECT.sluice_open; G.dirtyIndex = true;
      G.log(`${e.name} heaves the sluice gate open. Water surges out!`, TONE.frost);
      G.fx({ type: FX.debris, x: t.x, y: t.y });
      spill(G, t.x, t.y, LIQUID.water, { r: 1, vol: 8 });
      return;
    case OPTION.gather_glass:
      if (!G.spendAp(pid, e, 1)) return;
      give(G, e, ITEM.glass_shard, ri(1, 2)); G.removeEnt(t.id);
      G.log(`${e.name} gathers shards of lightning glass.`);
      return;
    case OPTION.repair:
      if (!e.st.corroded) return G.tell(pid, 'Your armour is fine.');
      if (!G.spendAp(pid, e, 1)) return;
      delete e.st.corroded; G.log(`${e.name} hammers the corrosion out of their armour.`, TONE.good);
      return;
    case OPTION.craft: return G.tell(pid, { open: 'craft' });
    case OPTION.trade: return G.tell(pid, { open: 'shop', id: t.id });
    case OPTION.attack: return G.attack(pid, e, t);
    case OPTION.travel: return G.travel(pid, e);
  }
}
export { SURF, countItem };
