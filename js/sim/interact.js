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
import { canKindle, surfaceAt, applyElement, spill, isToxicWater, addStatus, heal, damageObject, SURF } from './rules.js';
import { STATUS } from '../data/statuses.js';
import { tierOfPotency } from '../data/liquids.js';
import { phaseOf, DAY } from './light.js';
import { addItem, countItem } from './entities.js';
import { isCreature } from './map.js';
import { questOptions } from './quests.js';
import { talks } from './talks.js';

const tools = (s) => ITEMS[s.id].tools;
const isFireSource = (s) => tools(s).includes(TOOL.FIRE);
const isLitFire = (ctx) => (ctx.t && (ctx.t.type === OBJECT.CAMPFIRE || ctx.t.type === OBJECT.FORGE) && ctx.t.lit) || ctx.t?.type === OBJECT.BURNING_TREE || ctx.surf?.type === SURFACE.FIRE || (ctx.t && isCreature(ctx.t) && ctx.t.st?.burning);
const HOT_MINUTES = 30; // game minutes forged steel stays hot enough to quench
const waterSource = (ctx) => (ctx.t && (ctx.t.type === OBJECT.WELL || (ctx.t.type === OBJECT.BARREL && ctx.t.liquid === BARREL.WATER))) || (!ctx.t && !isToxicWater(ctx.surf) && (ctx.tile === T.SHALLOW || ctx.tile === T.DEEP || ctx.surf?.type === SURFACE.WATER));
const liquidSource = (ctx) => {
  if (waterSource(ctx)) return LIQUID.WATER;
  if (ctx.t?.type === OBJECT.BARREL && (ctx.t.liquid === BARREL.OIL || ctx.t.liquid === BARREL.POISON)) return ctx.t.liquid;
  if (!ctx.t && (ctx.surf?.type === SURFACE.OIL || (ctx.surf?.type === SURFACE.POISON && !ctx.surf.m))) return ctx.surf.type;
  return null;
};
const FLASK = { water: ITEM.FLASK_WATER, oil: ITEM.FLASK_OIL, poison: ITEM.FLASK_POISON };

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
  if (left < q) G.questEvent?.(EVENT.ITEM_COLLECTED, id, { actor: e, quantity: q - left });
}

/** ctx: { e, s (stack), t (target entity|null), x, y, surf, tile } */
export const APPLY_RULES = [
  { id: 'chop', label: 'Chop', match: (c) => tools(c.s).includes(TOOL.AXE) && c.t && (c.t.type === OBJECT.TREE || c.t.type === OBJECT.BURNT_TREE),
    run(G, c) {
      const burnt = c.t.type === OBJECT.BURNT_TREE;
      c.t.uses = (c.t.uses ?? 3) - 1;
      if (burnt) give(G, c.e, ITEM.CHARCOAL, ri(1, 2)); else { give(G, c.e, ITEM.WOOD, ri(1, 2)); if (chance(0.5)) give(G, c.e, ITEM.STICK, 1); }
      G.fx({ type: FX.CHIPS, x: c.t.x, y: c.t.y, c: burnt ? '#333' : '#8b5a2b' });
      if (c.t.uses <= 0) { c.t.type = OBJECT.STUMP; delete c.t.uses; G.dirtyIndex = true; }
      return `${c.e.name} chops the ${burnt ? 'charred tree' : 'tree'}.`;
    } },
  { id: 'mine', label: 'Mine', match: (c) => tools(c.s).includes(TOOL.PICKAXE) && c.t && [OBJECT.ROCK, OBJECT.ORE, OBJECT.SULFUR_ROCK].includes(c.t.type),
    run(G, c) {
      const t = c.t;
      if (t.type === OBJECT.ROCK) { give(G, c.e, ITEM.STONE, ri(1, 2)); if (chance(t.flinty ? 0.8 : 0.4)) give(G, c.e, ITEM.FLINT, 1); }
      if (t.type === OBJECT.ORE) give(G, c.e, ITEM.IRON_ORE, ri(1, 2));
      if (t.type === OBJECT.SULFUR_ROCK) give(G, c.e, ITEM.SULFUR, ri(1, 2));
      G.fx({ type: FX.CHIPS, x: t.x, y: t.y, c: '#aaa' });
      t.uses = (t.uses ?? 3) - 1;
      if (t.uses <= 0) { G.removeEnt(t.id); }
      return `${c.e.name} mines the ${objName(t).toLowerCase()}.`;
    } },
  { id: 'harvest', label: 'Harvest (knife)', match: (c) => tools(c.s).includes(TOOL.KNIFE) && c.t?.type === OBJECT.BUSH && !c.t.picked,
    run(G, c) { give(G, c.e, c.t.herb, 2); c.t.picked = 15; return `${c.e.name} carefully harvests ${ITEMS[c.t.herb].n}.`; } },
  { id: 'tap', label: 'Tap resin (knife)', match: (c) => tools(c.s).includes(TOOL.KNIFE) && c.t?.type === OBJECT.TREE && !c.t.tapped,
    run(G, c) { c.t.tapped = true; give(G, c.e, ITEM.RESIN, ri(1, 2)); return `${c.e.name} taps the tree for resin.`; } },
  { id: 'skin', label: 'Skin', match: (c) => tools(c.s).includes(TOOL.KNIFE) && c.t?.dead && c.t.kind === KIND.ENEMY && c.t.type === ENEMY.WOLF && !c.t.skinned,
    run(G, c) { c.t.skinned = true; give(G, c.e, ITEM.WOLF_PELT, 1); give(G, c.e, ITEM.RAW_MEAT, ri(1, 2)); return `${c.e.name} skins the wolf.`; } },
  { id: 'fill', label: 'Fill flask', match: (c) => c.s.id === ITEM.EMPTY_FLASK && !!liquidSource(c),
    run(G, c) {
      const liq = liquidSource(c);
      consumeOne(G, c.e, c.s);
      // the flask keeps the quality of what it was filled from
      const ql = liq === LIQUID.WATER ? null : c.t?.ql ?? (c.surf?.pw != null ? c.surf.ql ?? tierOfPotency(c.surf.pw) : null);
      give(G, c.e, FLASK[liq], 1, ql != null ? { ql } : undefined);
      if (c.t?.type === OBJECT.BARREL) { c.t.uses = (c.t.uses ?? 6) - 1; if (c.t.uses <= 0) { G.log('The barrel is empty.'); c.t.liquid = 'empty'; } }
      else if (!c.t && c.surf && !c.surf.base && c.surf.type !== SURFACE.WATER) delete G.state.surfaces[G.map.idx(c.x, c.y)];
      return `${c.e.name} fills a flask with ${liq}.`;
    } },
  { id: 'douse', label: 'Douse', match: (c) => c.s.id === ITEM.FLASK_WATER && isLitFire(c),
    run(G, c) {
      consumeOne(G, c.e, c.s); give(G, c.e, ITEM.EMPTY_FLASK, 1);
      if (c.t && isCreature(c.t)) { delete c.t.st.burning; addStatus(G, c.t, STATUS_ID.WET, 2); }
      applyElement(G, c.x, c.y, ELEMENT.WATER);
      return `${c.e.name} douses the flames.`;
    } },
  { id: 'pour', label: 'Pour out', match: (c) => !!ITEMS[c.s.id].liquid && !(c.t && c.t.kind === KIND.OBJECT) && !(c.s.id === ITEM.FLASK_WATER && isLitFire(c)),
    run(G, c) {
      const liq = ITEMS[c.s.id].liquid;
      consumeOne(G, c.e, c.s); give(G, c.e, ITEM.EMPTY_FLASK, 1);
      spill(G, c.x, c.y, liq, { r: null, vol: 1, ql: c.s.d?.ql, src: c.e });
      if (c.t && isCreature(c.t) && liq === LIQUID.OIL) addStatus(G, c.t, STATUS_ID.OILED, 3);
      return `${c.e.name} pours out the ${liq}.`;
    } },
  { id: 'light', label: 'Light', match: (c) => isFireSource(c.s) && c.t && (c.t.type === OBJECT.CAMPFIRE || c.t.type === OBJECT.FORGE) && !c.t.lit,
    run(G, c) { c.t.lit = true; G.fx({ type: FX.FLARE, x: c.t.x, y: c.t.y }); return `${c.e.name} lights the ${OBJECTS[c.t.type].n.toLowerCase()}.`; } },
  { id: 'ignite_barrel', label: 'Ignite (stand back!)', match: (c) => isFireSource(c.s) && c.t?.type === OBJECT.BARREL && (c.t.liquid === BARREL.OIL || c.t.liquid === BARREL.POWDER),
    run(G, c) { G.later(500, () => damageObject(G, c.t, 99, DAMAGE.FIRE, c.e)); G.float(c.t, 'hisss...', '#ffb347'); return `${c.e.name} lights the fuse...`; } },
  { id: 'ignite_tree', label: 'Set on fire', match: (c) => isFireSource(c.s) && c.t?.type === OBJECT.TREE,
    run(G, c) { applyElement(G, c.t.x, c.t.y, ELEMENT.FIRE, { ignite: true }); return `${c.e.name} sets the tree alight.`; } },
  { id: 'ignite_creature', label: 'Set on fire', match: (c) => isFireSource(c.s) && c.t && isCreature(c.t) && !c.t.dead && c.t.kind !== KIND.NPC && c.t !== c.e,
    run(G, c) { addStatus(G, c.t, STATUS_ID.BURNING, 2); return `${c.e.name} sets ${c.t.name} on fire!`; } },
  { id: 'ignite_tile', label: 'Ignite ground', match: (c) => isFireSource(c.s) && !c.t && c.surf?.type !== SURFACE.FIRE,
    run(G, c) { applyElement(G, c.x, c.y, ELEMENT.FIRE, { ignite: true, src: c.e }); return `${c.e.name} sets the ground alight.`; } },
  { id: 'light_torch', label: 'Light torch', match: (c) => c.s.id === ITEM.TORCH && isLitFire(c),
    run(G, c) {
      if (c.e.eq.offhand === c.s) c.e.eq.offhand = { id: ITEM.LIT_TORCH, q: 1 };
      else { consumeOne(G, c.e, c.s); give(G, c.e, ITEM.LIT_TORCH, 1); }
      return `${c.e.name} lights a torch.`;
    } },
  { id: 'cook', label: 'Cook', match: (c) => c.s.id === ITEM.RAW_MEAT && isLitFire(c) && c.t?.kind === KIND.OBJECT,
    run(G, c) { const n = c.s.q; consumeAll(c.e, c.s); give(G, c.e, ITEM.COOKED_MEAT, n); return `${c.e.name} cooks ${n} meat.`; } },
  { id: 'char', label: 'Burn into charcoal', match: (c) => c.s.id === ITEM.WOOD && c.t?.type === OBJECT.CAMPFIRE && c.t.lit,
    run(G, c) { consumeOne(G, c.e, c.s); give(G, c.e, ITEM.CHARCOAL, 2); return `${c.e.name} burns a log down to charcoal.`; } },
  { id: 'smelt', label: 'Smelt', match: (c) => c.s.id === ITEM.IRON_ORE && c.t?.type === OBJECT.FORGE && c.t.lit,
    run(G, c) { const n = Math.min(c.s.q, 3); c.s.q -= n; c.e.inv = c.e.inv.filter((s) => s.q > 0); give(G, c.e, ITEM.IRON_INGOT, n); return `${c.e.name} smelts ${n} iron ingot${n > 1 ? 's' : ''}.`; } },
  { id: 'plant_rod', label: 'Plant', match: (c) => c.s.id === ITEM.LIGHTNING_ROD && !c.t && c.tile !== T.DEEP && c.tile !== T.SHALLOW && c.tile !== T.WALL && c.tile !== T.MOUNTAIN,
    run(G, c) {
      if (G.creaturesAt(c.x, c.y).length || G.objectsAt(c.x, c.y).some(blocks)) return 'There is no room to plant it here.';
      consumeOne(G, c.e, c.s);
      G.addEnt({ kind: KIND.OBJECT, type: OBJECT.LIGHTNING_ROD, x: c.x, y: c.y });
      G.fx({ type: FX.CHIPS, x: c.x, y: c.y, c: '#cfd5da' });
      return `${c.e.name} plants a lightning rod.`;
    } },
  { id: 'set_trap', label: 'Set trap', match: (c) => /^trap_/.test(c.s.id) && !c.t && c.tile !== T.DEEP && c.tile !== T.SHALLOW && c.tile !== T.WALL && c.tile !== T.MOUNTAIN,
    run(G, c) {
      if (G.creaturesAt(c.x, c.y).length || G.objectsAt(c.x, c.y).length) return 'There is no room to set it here.';
      consumeOne(G, c.e, c.s);
      G.addEnt({ kind: KIND.OBJECT, type: OBJECT.TRAP, x: c.x, y: c.y, tk: c.s.id.slice(5) }); // tk: powder | frost | oil
      return `${c.e.name} sets a trap.`;
    } },
  { id: 'quench', label: 'Quench', match: (c) => !!ITEMS[c.s.id]?.forged && !c.s.d?.temp && c.s.d?.hot != null && !c.t && (c.surf?.type === SURFACE.WATER || c.surf?.type === SURFACE.OIL || c.tile === T.SHALLOW),
    run(G, c) {
      const forge = Object.values(G.state.entities).find((o) => o.type === OBJECT.FORGE && o.lit && dist(o.x, o.y, c.e.x, c.e.y) <= 10);
      if (!forge) return 'It has to be quenched fresh from a lit forge: stay within reach of one.';
      if (G.state.time - c.s.d.hot > HOT_MINUTES) { delete c.s.d.hot; return 'The steel has gone cold: only gear fresh from the forge can be quenched.'; }
      if (c.surf?.type === SURFACE.OIL) { // oil quenches harder, and cracks the steel half the time
        if (chance(0.5)) { consumeOne(G, c.e, c.s); G.fx({ type: FX.CHIPS, x: c.x, y: c.y, c: '#555' }); return `The ${ITEMS[c.s.id].n.toLowerCase()} cracks in the oil! It is ruined.`; }
        c.s.d = { ...c.s.d, temp: 2 }; delete c.s.d.hot;
        return `${c.e.name} quenches the ${ITEMS[c.s.id].n.toLowerCase()} in oil: it comes out oil-hardened (+2).`;
      }
      c.s.d = { ...c.s.d, temp: 1 }; delete c.s.d.hot;
      G.fx({ type: FX.PUFF, x: c.x, y: c.y });
      return `${c.e.name} quenches the ${ITEMS[c.s.id].n.toLowerCase()} in water: it is tempered (+1).`;
    } },
  { id: 'focus', label: 'Focus sunlight', match: (c) => c.s.id === ITEM.LENS && (!c.t || c.t.type === OBJECT.TREE),
    run(G, c) {
      const sunny = phaseOf(G.state.time) === PHASE.DAY && [WEATHER.CLEAR, WEATHER.HEAT].includes(weatherAt(G.state));
      if (!sunny) return 'There is not enough sun for that: it needs bright daylight (clear or hot weather).';
      const tree = c.t?.type === OBJECT.TREE;
      if (!tree && !canKindle(G, c.x, c.y)) return 'Nothing here will catch.';
      applyElement(G, c.x, c.y, ELEMENT.FIRE, { ignite: true, src: c.e });
      G.fx({ type: FX.FLARE, x: c.x, y: c.y });
      return `${c.e.name} focuses the sun: the ${tree ? 'tree' : 'grass'} begins to smoulder and catches!`;
    } },
  { id: 'unlock', label: 'Unlock', match: (c) => c.s.id === ITEM.RUSTY_KEY && c.t?.type === OBJECT.CHEST && c.t.locked,
    run(G, c) { consumeOne(G, c.e, c.s); unlock(G, c, 'key'); return `${c.e.name} unlocks the chest.`; } },
  { id: 'smash_lock', label: 'Smash the lock', match: (c) => (tools(c.s).includes(TOOL.HAMMER) || ITEMS[c.s.id].weapon?.blunt) && c.t?.type === OBJECT.CHEST && c.t.locked,
    run(G, c) {
      if (chance(0.5)) { unlock(G, c, 'force'); G.fx({ type: FX.CHIPS, x: c.t.x, y: c.t.y, c: '#c79a5b' }); return `${c.e.name} smashes the lock open!`; }
      G.float(c.t, 'clang', '#bbb'); return `${c.e.name} bashes the lock. It holds... for now.`;
    } },
  { id: 'heal_ally', label: 'Use on ally', match: (c) => !!ITEMS[c.s.id].use?.heal && c.t?.kind === KIND.PLAYER && c.t !== c.e,
    run(G, c) { useConsumable(G, c.t, c.s, c.e); return null; } },
];

function consumeAll(e, stack) { stack.q = 0; e.inv = e.inv.filter((s) => s.q > 0); }

function unlock(G, { t, e }, method) {
  t.locked = false;
  G.questEvent?.(EVENT.LOCK_UNLOCKED, t.type, { actor: e, data: { entityId: t.id, site: t.questSite, method } });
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
  if (u.risk && chance(0.35)) { addStatus(G, target, u.risk, 2); G.log(`${target.name} feels sick...`, TONE.BAD); }
  if (u.returns) give(G, owner, u.returns, 1);
  if (user && user !== target) G.log(`${user.name} uses ${def.n} on ${target.name}.`);
  else G.log(`${target.name} ${u.drink || /Potion|Antidote/.test(def.n) ? 'drinks' : 'uses'} ${def.n}.`);
  G.questEvent?.(EVENT.CONSUMABLE_USED, stack.id, { actor: owner, quantity: 1, data: { recipientId: target.id } });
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
  const o = t.kind === KIND.NPC ? [] : questOptions(state, e, t);
  if (talks.canTalk(state, e, t)) o.push({ id: OPTION.TALK, label: 'Talk' });
  if (t.kind === KIND.OBJECT) {
    switch (t.type) {
      case OBJECT.CHEST: o.push(t.locked ? { id: OPTION.LOCKED, label: 'Open (locked)' } : { id: OPTION.OPEN, label: 'Open' }); break;
      case OBJECT.PILE: o.push({ id: OPTION.OPEN, label: 'Pick up' }); break;
      case OBJECT.BUSH: if (!t.picked) o.push({ id: OPTION.GATHER, label: `Gather ${ITEMS[t.herb].n}` }); break;
      case OBJECT.CAMPFIRE: if (t.lit) o.push({ id: OPTION.REST, label: 'Rest (heal fully)' }); o.push({ id: OPTION.CRAFT, label: 'Craft here' }); break;
      case OBJECT.FORGE: case OBJECT.WORKBENCH: case OBJECT.ALCHEMY:
        if (t.type === OBJECT.FORGE && t.lit && e.st?.corroded) o.push({ id: OPTION.REPAIR, label: 'Repair armour' });
        o.push({ id: OPTION.CRAFT, label: 'Craft here' }); break;
      case OBJECT.BARREL: case OBJECT.CRATE: o.push({ id: OPTION.SMASH, label: 'Smash' }); break;
      case OBJECT.SLUICE: o.push({ id: OPTION.OPEN_GATE, label: 'Open the gate' }); break;
      case OBJECT.HIVE: o.push({ id: OPTION.SMASH, label: 'Knock it down' }); break;
      case OBJECT.FULGURITE: o.push({ id: OPTION.GATHER_GLASS, label: 'Gather glass' }); break;
    }
    if (t.type === OBJECT.EXIT) o.push({ id: OPTION.TRAVEL, label: 'Travel onward (whole party)' });
  } else if (t.kind === KIND.NPC && t.type === NPC.MERCHANT) o.push({ id: OPTION.TRADE, label: 'Trade' });
  else if (t.kind === KIND.ENEMY && t.dead && t.items?.length) o.push({ id: OPTION.OPEN, label: 'Loot' });
  else if (t.kind === KIND.ENEMY && !t.dead) o.push({ id: OPTION.ATTACK, label: 'Attack' });
  return o;
}

export function runDefault(G, pid, e, t, opt) {
  switch (opt) {
    case OPTION.OPEN:
      if (t.locked) return G.tell(pid, 'It is locked. A key, or something heavy, might help.');
      if (!G.spendAp(pid, e, 1)) return;
      G.tell(pid, { open: 'container', id: t.id });
      G.questEvent?.(EVENT.CONTAINER_OPENED, t.type, { actor: e, data: { entityId: t.id, site: t.questSite } });
      return;
    case OPTION.LOCKED: return G.tell(pid, 'Locked. Use a key on it — or a hammer or club to smash the lock.');
    case OPTION.GATHER:
      if (t.picked) return G.tell(pid, 'Already picked. It will regrow.');
      if (!G.spendAp(pid, e, 1)) return;
      give(G, e, t.herb, 1); t.picked = 15;
      G.log(`${e.name} gathers ${ITEMS[t.herb].n}. (A knife yields more.)`);
      return;
    case OPTION.REST:
      if (G.state.combat) return G.tell(pid, "You can't rest during combat.");
      for (const p of G.players()) if (dist(p.x, p.y, t.x, t.y) <= 4) { p.downed = false; p.hp = p.maxHp; p.st = {}; G.float(p, 'Rested', '#6ee07a'); }
      G.log(`${e.name} rests by the fire. Everyone nearby recovers.`, TONE.GOOD);
      if (phaseOf(G.state.time) === PHASE.NIGHT || phaseOf(G.state.time) === PHASE.DUSK) {
        const base = Math.floor(G.state.time / 1440) * 1440, m = G.state.time - base;
        G.setWorldTime(m < DAY ? base + DAY : base + 1440 + DAY, e);
        G.log('The night passes. Dawn breaks over the village.', TONE.SYS);
      }
      G.questEvent?.(EVENT.RESTED, t.type, { actor: e });
      return;
    case OPTION.SMASH:
      if (G.inCombat(e)) return G.attack(pid, e, t);
      damageObject(G, t, 99, DAMAGE.PHYSICAL, e);
      return;
    case OPTION.OPEN_GATE:
      if (!G.spendAp(pid, e, 1)) return;
      t.type = OBJECT.SLUICE_OPEN; G.dirtyIndex = true;
      G.log(`${e.name} heaves the sluice gate open. Water surges out!`, TONE.FROST);
      G.fx({ type: FX.DEBRIS, x: t.x, y: t.y });
      spill(G, t.x, t.y, LIQUID.WATER, { r: 1, vol: 8 });
      return;
    case OPTION.GATHER_GLASS:
      if (!G.spendAp(pid, e, 1)) return;
      give(G, e, ITEM.GLASS_SHARD, ri(1, 2)); G.removeEnt(t.id);
      G.log(`${e.name} gathers shards of lightning glass.`);
      return;
    case OPTION.REPAIR:
      if (!e.st.corroded) return G.tell(pid, 'Your armour is fine.');
      if (!G.spendAp(pid, e, 1)) return;
      delete e.st.corroded; G.log(`${e.name} hammers the corrosion out of their armour.`, TONE.GOOD);
      return;
    case OPTION.CRAFT: return G.tell(pid, { open: 'craft' });
    case OPTION.TALK: return talks.start(G, e, t);
    case OPTION.TRADE: return G.tell(pid, { open: 'shop', id: t.id });
    case OPTION.ATTACK: return G.attack(pid, e, t);
    case OPTION.TRAVEL: return G.travel(pid, e);
  }
}
export { SURF, countItem };
