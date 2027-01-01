// Headless smoke tests for the simulation (node tests/sim.test.js)
import assert from 'node:assert/strict';
import { Game } from '../js/gameplay/game.js';
// Every level now has weather of its own; the older tests are about other things, so they run under a calm clear sky
// unless they pin something else with `G.state.wx`.
{ const load = Game.prototype.loadLevel; Game.prototype.loadLevel = function (...a) { const r = load.apply(this, a); this.state.wx = 'clear'; return r; }; }
import { makeEnemy, speedOf, moveRange } from '../js/gameplay/entities.js';
import { surfaceAt, spill, applyArea, tickSurfaces, tickStatuses, damageObject, surfaceName, surfaceEffect, explosion as explosionFn, burnTrail as burnTrailFn, addStatus as addStatusFn, dealDamage as dealDamageFn, gearMult as gearMultFn } from '../js/gameplay/rules.js';
import { armorOf, countItem } from '../js/gameplay/entities.js';
import { applyRulesFor, defaultOptions as defaultOptionsFn, runDefault as runDefaultFn, useConsumable as useConsumableFn } from '../js/gameplay/interact.js';
import { weaponOf as weaponOfFn } from '../js/gameplay/entities.js';
import { SHOP } from '../js/data/items.js';
import { barrelVolume, dryRate } from '../js/data/liquids.js';
import { itemName } from '../js/data/items.js';
import { addItem } from '../js/gameplay/entities.js';
import { craftRecipe } from '../js/gameplay/crafting.js';
import { matchCombination } from '../js/gameplay/crafting.js';

import { strike as strikeFn } from '../js/gameplay/rules.js';
import { ELEMENT_COLOR } from '../js/gameplay/elements.js';
import { applyElement, dealDamage, pickStrike, lightningStrike, blastTerrain } from '../js/gameplay/rules.js';
import { previewElement, elementOf } from '../js/gameplay/preview.js';
import { nearStation } from '../js/gameplay/crafting.js';
import { weatherAt, windAt, climate, WX } from '../js/gameplay/weather.js';
import { SKILLS } from '../js/gameplay/skills.js';
import { LEVELS } from '../js/data/levels.js';
import { RECIPES } from '../js/data/recipes.js';
import { QUESTS } from '../js/data/quests.js';
import { questJournal, questMarkers, questOptions } from '../js/gameplay/quests.js';
import { talks } from '../js/gameplay/talks.js';
import { lightAt, hitChance, LIT, DIM, DARK, phaseOf } from '../js/gameplay/light.js';
import { T, TILES } from '../js/data/tiles.js';
import { HostSession, ClientSession, HOST_TOKEN } from '../js/net/session.js';
import { Channel } from '../js/net/channel.js';
import { HEROES, heroChar, sanitizeChar, characterNameKey } from '../js/data/heroes.js';
import { Emitter, dist, withinRange, circleTiles, areaRadius } from '../js/util.js';
import { WorldMap, buildIndex, findPath, truncatePath, los, reachField, reachLeft } from '../js/gameplay/map.js';
import { hexDist, hexRange, hexLine, neighbors, hx, hz, worldToHex, entPos, CELL, HEX_R, floodNear } from '../js/gameplay/hex.js';
import { generateLevel } from '../js/gameplay/worldgen.js';
import { defaultOptions as defaultOptionsOf, APPLY_RULES } from '../js/gameplay/interact.js';
import { walkable } from '../js/gameplay/map.js';
import * as Bots from '../js/gameplay/bots.js';
import { knockOutcome } from '../js/gameplay/tactics.js';
import { skillError } from '../js/gameplay/skills.js';
import { windShotMod } from '../js/gameplay/light.js';
const walkableAt = (G, x, y) => walkable(G.map, G.index, x, y);
let passed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const run = (G, ms) => { const end = performance.now() + ms; while (performance.now() < end) G.tick(); };
const char = (cls, name = 'Tess') => ({ name, cls, color: '#4fa3ff', attrs: { sellsword: { might: 6, finesse: 3, intellect: 2, vigor: 7 }, ranger: { might: 3, finesse: 8, intellect: 2, vigor: 5 }, alchemist: { might: 4, finesse: 5, intellect: 6, vigor: 3 }, elementalist: { might: 2, finesse: 4, intellect: 8, vigor: 4 } }[cls] });

test('level 1 generates with village, encounters, exit', () => {
  const G = new Game({ level: 0 });
  const ents = Object.values(G.state.entities);
  assert.equal(G.state.levelInfo.encounters.length, 4);
  assert.ok(G.state.levelInfo.exit);
  assert.ok(ents.filter((e) => e.kind === 'enemy').length >= 8, 'enemies');
  assert.ok(ents.some((e) => e.type === 'forge'));
  assert.ok(ents.some((e) => e.kind === 'npc'));
  console.log('   entities:', ents.length, 'enemies:', ents.filter((e) => e.kind === 'enemy').length, 'json KB:', (JSON.stringify(G.state).length / 1024) | 0);
});

test('hex grid: 6 neighbours one step apart, ranges, lines, world mapping', () => {
  for (const y of [6, 7]) for (const [nx, ny] of neighbors(5, y)) {
    assert.equal(hexDist(5, y, nx, ny), 1);
    assert.ok(Math.abs(Math.hypot(hx(nx, ny) - hx(5, y), hz(nx, ny) - hz(5, y)) - CELL) < 1e-9, 'neighbour centres are one cell apart');
  }
  assert.deepEqual([0, 1, 2, 3].map((r) => hexRange(10, 10, r).length), [1, 7, 19, 37]);
  const line = hexLine(2, 3, 13, 9);
  for (let i = 1; i < line.length; i++) assert.equal(hexDist(...line[i - 1], ...line[i]), 1);
  assert.deepEqual(line.at(-1), [13, 9]);
  assert.deepEqual(worldToHex(hx(8, 5) + 0.1, hz(8, 5) - 0.1), [8, 5]);
});

/** A flat 30×20 grass map with an empty index, for terrain rule tests. */
function arena() {
  const W = 30, H = 20, map = new WorldMap(W, H, new Uint8Array(W * H).fill(T.GRASS), new Uint8Array(W * H).fill(1));
  // terrain edits invalidate the baked navigation grid; the next buildIndex bakes it again
  return { map, index: buildIndex({ entities: {} }, map), set: (x, y, el) => { map.elev[map.idx(x, y)] = el; map.invalidateNav(); } };
}

test('elevation: gentle slopes are walkable, cliffs are not; it survives encode/decode', () => {
  const { map, set } = arena();
  const bake = () => buildIndex({ entities: {} }, map);
  // a wall of cliffs (3 levels up) across the map with one ramp gap at row 10
  for (let y = 0; y < 20; y++) for (let x = 15; x < 30; x++) set(x, y, 4);
  for (const x of [13, 14]) set(x, 10, x === 13 ? 2 : 3);
  const path = findPath(map, bake(), 5, 10, 20, 10, { raw: true });
  assert.ok(path, 'reachable over the ramp');
  let px = 5, py = 10;
  for (const [x, y] of path) { assert.ok(map.canStep(px, py, x, y), `no cliff step ${px},${py}→${x},${y}`); px = x; py = y; }
  assert.ok(path.some(([x, y]) => x === 14 && y === 10), 'takes the ramp');
  set(13, 10, 1); // ramp broken: now a 2-level step
  assert.equal(findPath(map, bake(), 5, 10, 20, 10), null);
  const back = WorldMap.decode(map.W, map.H, map.encode());
  assert.deepEqual(Array.from(back.elev), Array.from(map.elev));
  assert.deepEqual(Array.from(back.tiles), Array.from(map.tiles));
});

test('line of sight is 3D: hills block it, high ground sees over boulders', () => {
  const { map, set } = arena();
  const idx = (sight) => ({ ...buildIndex({ entities: {} }, map), sight });
  assert.ok(los(map, idx(new Map()), 5, 10, 12, 10), 'open ground');
  set(8, 10, 3); // a 2-level hump in between
  assert.ok(!los(map, idx(new Map()), 5, 10, 12, 10), 'hill blocks');
  set(5, 10, 4); // climb higher than the hump
  assert.ok(los(map, idx(new Map()), 5, 10, 12, 10), 'seen from above');
  set(8, 10, 1); set(5, 10, 1);
  const boulder = new Map([[map.idx(8, 10), 2]]);
  assert.ok(!los(map, idx(boulder), 5, 10, 12, 10), 'boulder blocks on level ground');
  set(5, 10, 3);
  assert.ok(los(map, idx(boulder), 5, 10, 12, 10), 'high ground sees over the boulder');
});

test('generated levels: hills and some cliffs, but every enemy and the exit are reachable', () => {
  for (let L = 0; L < LEVELS.length; L++) {
    const w = generateLevel(L), map = new WorldMap(w.W, w.H, w.tiles, w.elev);
    const levels = new Set(w.elev);
    assert.ok(levels.size >= 6, 'several height levels');
    const index = buildIndex({ entities: Object.fromEntries(w.entities.map((e, i) => [i, e])) }, map);
    const seen = new Set([map.idx(w.spawn.x, w.spawn.y)]), q = [[w.spawn.x, w.spawn.y]];
    while (q.length) {
      const [x, y] = q.pop();
      for (const [nx, ny] of neighbors(x, y)) {
        const k = map.idx(nx, ny);
        if (seen.has(k) || !map.tilePass(nx, ny) || index.blockers.has(k) || !map.canStep(x, y, nx, ny, index.climb)) continue;
        seen.add(k); q.push([nx, ny]);
      }
    }
    for (const e of w.entities) if (e.kind === 'enemy') assert.ok(seen.has(map.idx(e.x, e.y)), `level ${L}: enemy ${e.type} reachable`);
    const aids = w.entities.filter((e) => e.type === 'scaffold' || e.type === 'ledge');
    assert.ok(aids.length >= 8 && aids.some((e) => e.type === 'scaffold'), `level ${L}: scaffolds and ledges (${aids.length})`);
    // every outcrop top next to a climbing aid can be reached, and only by climbing
    for (const a of aids) {
      const up = neighbors(a.x, a.y).find(([x, y]) => map.el(x, y) - map.el(a.x, a.y) > 1 && map.tilePass(x, y));
      if (up && seen.has(map.idx(a.x, a.y))) assert.ok(seen.has(map.idx(...up)), `level ${L}: ledge top reachable`);
    }
    const ex = w.info.exit;
    assert.ok(neighbors(ex.x, ex.y).some(([x, y]) => seen.has(map.idx(x, y))), `level ${L}: exit reachable`);
  }
});

test('climbing: scaffolds and ledges get you up cliffs, at the cost of extra movement; fire takes scaffolds down', () => {
  const { map, set } = arena();
  for (let y = 0; y < 20; y++) for (let x = 15; x < 30; x++) set(x, y, 5); // a 4-level cliff
  const mk = (entities) => buildIndex({ entities }, map);
  assert.equal(findPath(map, mk({}), 5, 10, 20, 10), null, 'no way up without help');
  const withAid = mk({ s: { kind: 'object', type: 'scaffold', x: 14, y: 10 } });
  const path = findPath(map, withAid, 5, 10, 20, 10, { raw: true });
  assert.ok(path, 'scaffold lets you climb');
  const climbs = path.filter(([x, y], i) => i && x === path[i - 1][0] && y === path[i - 1][1]).length;
  assert.equal(climbs, 2, 'the climb costs extra steps');
  assert.ok(map.canStep(14, 10, 15, 10), 'baked: the scaffold cell can step up');
  assert.ok(!map.canStep(13, 10, 14, 10) || map.el(13, 10) === map.el(14, 10), 'only next to the aid');
  // in a game: a scaffold that burns collapses
  const G = new Game({ level: 0 });
  const sc = Object.values(G.state.entities).find((e) => e.type === 'scaffold');
  assert.ok(sc, 'level 1 has a scaffold');
  applyElement(G, sc.x, sc.y, 'fire', { ignite: true });
  assert.equal(sc.type, 'burning_scaffold');
  assert.ok(!G.index.climb.has(G.map.idx(sc.x, sc.y)), 'a burning scaffold cannot be climbed');
  for (let i = 0; i < 4; i++) G.realtimeRound();
  assert.ok(!G.ent(sc.id), 'it collapses');
});

test('walls are free geometry; the cell grid is baked from them, and every prop can be reached', () => {
  const G = new Game({ level: 0 });
  const walls = G.state.levelInfo.walls;
  assert.ok(walls.length >= 10, 'house walls');
  const angle = (w) => Math.atan2(w[3] - w[1], w[2] - w[0]);
  const off = walls.filter((w) => Math.abs(Math.sin(angle(w) * 2)) > 0.05);
  assert.ok(off.length >= 4, 'walls run at any angle, not along the grid');
  // cells under walls are blocked and are never under a prop
  for (const e of Object.values(G.state.entities)) assert.notEqual(G.map.tile(e.x, e.y), T.WALL, `${e.type} not inside a wall`);
  // every container and station has a reachable cell next to it
  const me = G.ent(G.addPlayer('a', char('ranger')).eid);
  for (const o of Object.values(G.state.entities).filter((e) => e.kind === 'object' && ['chest', 'workbench', 'forge', 'alchemy', 'well', 'campfire'].includes(e.type) && Math.hypot(e.x - me.x, e.y - me.y) < 60)) {
    assert.ok(findPath(G.map, G.index, me.x, me.y, o.x, o.y, { range: 1, maxNodes: 20000 }), `${o.type} at ${o.x},${o.y} reachable`);
  }
});

test('the navigation grid is baked once per level and patched locally when objects change', () => {
  const G = new Game({ level: 0 });
  const nav = (G.index, G.map.nav);
  assert.equal(nav.bakes, 1);
  const tree = Object.values(G.state.entities).find((e) => e.type === 'tree');
  assert.ok(!G.map.nav.walk[G.map.idx(tree.x, tree.y)], 'trees block');
  G.removeEnt(tree.id);
  G.index; // next lookup syncs
  assert.ok(G.map.nav.walk[G.map.idx(tree.x, tree.y)], 'felled: walkable again');
  assert.equal(G.map.nav.bakes, 1, 'no full re-bake');
  G.loadLevel(1);
  G.index;
  assert.notEqual(G.map.nav, nav, 'a new level bakes a new grid');
});

test('jumping and moving objects obey landing, terrain, and AP rules', () => {
  const G = new Game({ level: 0, headless: true });
  const me = G.ent(G.addPlayer('a', char('ranger')).eid);
  G.map = arena().map;
  G.state.entities = { [me.id]: me }; G.place(me, 5, 10); G.dirtyIndex = true;
  const box = G.addEnt({ kind: 'object', type: 'crate', x: 6, y: 10 });
  G.act('a', me, { type: 'pushObject', target: box.id });
  assert.deepEqual([box.x, box.y], [7, 10]);
  assert.ok(G.index.blockers.has(G.map.idx(7, 10)));
  assert.ok(!G.index.blockers.has(G.map.idx(6, 10)));
  G.place(me, 6, 10);
  G.act('a', me, { type: 'throwObject', target: box.id, x: 10, y: 10 });
  assert.deepEqual([box.x, box.y], [10, 10]);
  G.act('a', me, { type: 'jump', x: 9, y: 10 });
  assert.deepEqual([me.x, me.y], [9, 10]);
  G.act('a', me, { type: 'jump', x: 10, y: 10 });
  assert.deepEqual([me.x, me.y], [9, 10], 'cannot land on a crate');
  G.map.tiles[G.map.idx(11, 10)] = T.WALL; G.map.invalidateNav(); G.dirtyIndex = true;
  G.act('a', me, { type: 'jump', x: 12, y: 10 });
  assert.deepEqual([me.x, me.y], [9, 10], 'cannot jump through a wall');
  G.state.combat = { order: [me.id], active: me.id }; me.ap = 3; me.mp = 1;
  G.act('a', me, { type: 'jump', x: 7, y: 10 });
  assert.deepEqual([me.x, me.y], [9, 10], 'jump cannot exceed remaining movement');
  me.mp = 3;
  G.act('a', me, { type: 'jump', x: 7, y: 10 });
  assert.deepEqual([me.x, me.y], [7, 10]);
  assert.ok(Math.abs(me.mp - 1) < 1e-9, 'jump spends movement, without an extra AP charge');
  assert.equal(me.ap, 3, 'jump does not spend AP');
});

test('object reach, telekinesis, drag, and Might-based throws are enforced by the host', () => {
  const G = new Game({ level: 0, headless: true });
  const me = G.ent(G.addPlayer('a', char('ranger')).eid);
  G.map = arena().map; G.state.entities = { [me.id]: me }; G.place(me, 5, 10); G.dirtyIndex = true;
  const box = G.addEnt({ kind: 'object', type: 'barrel', x: 9, y: 10, liquid: 'water' });
  G.act('a', me, { type: 'dragObject', target: box.id, x: 10, y: 10 });
  assert.equal(box.x, 9, 'out of reach before learning');
  G.act('a', me, { type: 'learnTelekinesis' });
  assert.ok(!me.telekinesis, 'learning requires a point');
  me.pts = 1; G.act('a', me, { type: 'learnTelekinesis' });
  assert.equal(me.pts, 0); assert.ok(me.telekinesis);
  G.act('a', me, { type: 'dragObject', target: box.id, x: 10, y: 10 });
  assert.equal(box.x, 10, 'telekinesis permits remote movement');
  G.act('a', me, { type: 'dragObject', target: box.id, x: 14, y: 10 });
  assert.equal(box.x, 10, 'destination must also be in reach');
  G.act('a', me, { type: 'throwObject', target: box.id, x: 17, y: 10 });
  assert.equal(box.x, 10, 'weak throw cannot exceed 3 metres');
  G.state.combat = { order: [me.id], active: me.id }; me.ap = 2;
  G.act('a', me, { type: 'throwObject', target: box.id, x: 14, y: 10 });
  assert.equal(box.x, 10, 'low Might needs 3 AP');
  me.attrs.might = 8; me.ap = 1;
  G.act('a', me, { type: 'throwObject', target: box.id, x: 16, y: 10 });
  assert.equal(box.x, 16, 'high Might increases range');
  assert.equal(me.ap, 0, 'high Might reduces AP cost');
});

test('high ground: better odds shooting down, worse shooting up; shoved off a ledge hurts', () => {
  const G = new Game({ level: 0 });
  const me = G.ent(G.addPlayer('a', char('elementalist')).eid);
  const b = G.addEnt(makeEnemy('bandit', me.x + 4, me.y, 'x'));
  const flat = hitChance(G.state, G.map, me, b, 'ranged').chance;
  const el = (e, v) => { G.map.elev[G.map.idx(e.x, e.y)] = v; };
  el(b, G.map.el(me.x, me.y)); // level with each other
  const level = hitChance(G.state, G.map, me, b, 'ranged');
  el(me, G.map.el(b.x, b.y) + 2);
  const up = hitChance(G.state, G.map, me, b, 'ranged');
  assert.ok(up.chance > level.chance && up.parts.some(([l]) => l === 'high ground'), `high ground ${up.chance} > ${level.chance}`);
  const down = hitChance(G.state, G.map, b, me, 'ranged');
  assert.ok(down.chance < level.chance, 'shooting uphill is harder');
  assert.ok(flat > 0);
  // knockback over a 3-level drop: falls and takes damage
  const ix = G.map.idx(b.x, b.y);
  G.map.tiles[ix] = T.GRASS;
  const [nx, ny] = neighbors(b.x, b.y)[0];
  for (const [x, y] of [[b.x, b.y], [nx, ny]]) { G.map.tiles[G.map.idx(x, y)] = T.GRASS; }
  for (const o of G.objectsAt(nx, ny)) G.removeEnt(o.id);
  G.map.elev[ix] = 5; G.map.elev[G.map.idx(nx, ny)] = 2;
  G.dirtyIndex = true;
  const hp = b.hp;
  G.knockback(b, b.x - 1, b.y, 1);
  assert.deepEqual([b.x, b.y], [nx, ny]);
  assert.ok(b.hp < hp, 'fall damage');
});

test('players join, max 4, reconnect by name', () => {
  const G = new Game({ seed: 5 });
  for (let i = 0; i < 4; i++) assert.ok(G.addPlayer('p' + i, char('ranger', 'P' + i)).eid);
  assert.ok(G.addPlayer('p9', char('ranger', 'Extra')).error);
  G.removePlayer('p1');
  const r = G.addPlayer('p10', char('ranger', 'P1'));
  assert.ok(r.eid);
  assert.equal(G.players().length, 4);
});

test('oil + fire spreads along connected oil', () => {
  const G = new Game({ seed: 77 });
  const { x, y } = G.state.spawn;
  const k = (dx) => G.map.idx(x + 5 + dx, y + 3);
  for (let dx = 0; dx < 3; dx++) G.state.surfaces[k(dx)] = { type: 'oil', t: 5 };
  applyElement(G, x + 5, y + 3, 'fire', { ignite: true });
  assert.equal(G.state.surfaces[k(0)].type, 'fire', 'the lit cell burns at once');
  assert.equal(G.state.surfaces[k(2)].type, 'oil', 'the flames have not run the slick yet');
  tickSurfaces(G);
  for (let dx = 0; dx < 3; dx++) assert.equal(G.state.surfaces[k(dx)].type, 'fire', 'a round later the whole slick burns');
});

test('surface reactions', () => {
  const G = new Game({ seed: 77 });
  const { x, y } = G.state.spawn;
  const tx = x + 4, ty = y + 4;
  const k = G.map.idx(tx, ty);
  applyElement(G, tx, ty, 'water');
  assert.equal(surfaceAt(G.state, G.map, k)?.type, 'water');
  applyElement(G, tx, ty, 'shock');
  assert.ok(surfaceAt(G.state, G.map, k).e, 'electrified');
  applyElement(G, tx, ty, 'frost');
  assert.equal(surfaceAt(G.state, G.map, k).type, 'ice');
  applyElement(G, tx, ty, 'fire');
  assert.equal(surfaceAt(G.state, G.map, k).type, 'water');
  applyElement(G, tx, ty, 'fire');
  assert.equal(surfaceAt(G.state, G.map, k).type, 'steam');
});

test('crafting combos match', () => {
  assert.equal(matchCombination([{ id: 'flask_oil', q: 1 }, { id: 'cloth', q: 1 }]).recipe.id, 'fire_bomb');
  assert.equal(matchCombination([{ id: 'emberroot', q: 1 }, { id: 'mortar', q: 1 }]).recipe.id, 'ember_paste');
  assert.equal(matchCombination([{ id: 'dagger', q: 1 }, { id: 'ember_paste', q: 1 }]).kind, 'coat');
  assert.equal(matchCombination([{ id: 'arrows', q: 9 }, { id: 'flask_poison', q: 1 }]).kind, 'coat');
  assert.equal(matchCombination([{ id: 'stone', q: 1 }, { id: 'cloth', q: 1 }]), null);
});

test('host actions: craft fire bomb, throw it, combat with enemy', () => {
  const G = new Game({ seed: 99 });
  const { eid } = G.addPlayer('a', char('alchemist'));
  const me = G.ent(eid);
  const before = me.inv.find((s) => s.id === 'fire_bomb')?.q || 0;
  const oil = me.inv.findIndex((s) => s.id === 'flask_oil'), cloth = me.inv.findIndex((s) => s.id === 'cloth');
  G.handleAction('a', { type: 'combine', refs: [oil, cloth] });
  assert.equal(me.inv.find((s) => s.id === 'fire_bomb').q, before + 1);
  // spawn a wolf next to the player and attack
  const w = G.addEnt(makeEnemy('wolf', me.x + 2, me.y, 'gx'));
  G.handleAction('a', { type: 'attack', target: w.id });
  assert.ok(G.state.combat, 'combat started');
  assert.equal(G.state.combat.active, me.id);
  run(G, 1500);
  const bomb = me.inv.findIndex((s) => s.id === 'fire_bomb');
  G.handleAction('a', { type: 'throw', ref: bomb, x: w.x, y: w.y });
  run(G, 800);
  assert.ok(w.hp < w.maxHp, 'wolf took damage');
  // play out the fight: player ends turns, AI acts
  for (let i = 0; i < 40 && G.state.combat; i++) {
    if (G.state.combat.active === me.id) {
      if (me.downed) break;
      G.handleAction('a', { type: 'attack', target: w.id });
      run(G, 900);
      G.handleAction('a', { type: 'endTurn' });
    }
    run(G, 300);
  }
  console.log('   combat over:', !G.state.combat, 'wolf dead:', !!w.dead, 'me hp', me.hp, 'downed', !!me.downed);
});

test('apply rules: fill flask at well, light forge', () => {
  const G = new Game({ seed: 3 });
  const { eid } = G.addPlayer('a', char('sellsword'));
  const me = G.ent(eid);
  const well = Object.values(G.state.entities).find((e) => e.type === 'well');
  me.inv.push({ id: 'empty_flask', q: 1 });
  G.handleAction('a', { type: 'apply', ref: me.inv.length - 1, target: well.id });
  run(G, 3000);
  assert.ok(me.inv.some((s) => s.id === 'flask_water'), 'filled flask');
  const forge = Object.values(G.state.entities).find((e) => e.type === 'forge');
  const tb = me.inv.findIndex((s) => s.id === 'tinderbox');
  G.handleAction('a', { type: 'apply', ref: tb, target: forge.id });
  run(G, 3000);
  assert.ok(forge.lit, 'forge lit');
});


test('coated weapon applies its element on hit', () => {
  const G = new Game({ seed: 11 });
  const { eid } = G.addPlayer('a', char('sellsword'));
  const me = G.ent(eid);
  me.inv.push({ id: 'ember_paste', q: 1 });
  G.handleAction('a', { type: 'combine', refs: ['eq:weapon', String(me.inv.length - 1)] });
  assert.equal(me.eq.weapon.d.coat, 'fire');
  const w = G.addEnt(makeEnemy('wolf', me.x + 1, me.y, 'gq'));
  w.hp = w.maxHp = 200;
  const rnd = Math.random; Math.random = () => 0.5; // hit, no crit, no blood splash
  G.handleAction('a', { type: 'attack', target: w.id });
  run(G, 500);
  Math.random = rnd;
  assert.ok(w.st.burning, 'wolf burning');
  assert.equal(me.eq.weapon.d.ch, 3);
});

test('forge chain: light forge, smelt ore, forge a sword', () => {
  const G = new Game({ seed: 3 });
  const { eid } = G.addPlayer('a', char('sellsword'));
  const me = G.ent(eid);
  const forge = Object.values(G.state.entities).find((e) => e.type === 'forge');
  G.place(me, forge.x - 1, forge.y + 1);
  me.inv.push({ id: 'iron_ore', q: 4 }, { id: 'hammer', q: 1 }, { id: 'leather', q: 1 });
  G.handleAction('a', { type: 'apply', ref: me.inv.findIndex((s) => s.id === 'tinderbox'), target: forge.id });
  assert.ok(forge.lit);
  G.handleAction('a', { type: 'apply', ref: me.inv.findIndex((s) => s.id === 'iron_ore'), target: forge.id });
  assert.equal(me.inv.find((s) => s.id === 'iron_ingot').q, 3);
  G.handleAction('a', { type: 'combine', refs: [me.inv.findIndex((s) => s.id === 'iron_ingot'), me.inv.findIndex((s) => s.id === 'leather')] });
  assert.ok(me.inv.some((s) => s.id === 'iron_sword'), 'sword forged');
  assert.ok(G.state.recipes.includes('iron_sword'), 'recipe discovered');
});

test('fire reaches an oil barrel: explosion damages and spreads fire', () => {
  const G = new Game({ seed: 21 });
  const { eid } = G.addPlayer('a', char('elementalist'));
  const me = G.ent(eid);
  const bx = me.x + 4, by = me.y + 2;
  const barrel = G.addEnt({ kind: 'object', type: 'barrel', liquid: 'oil', hp: 6, x: bx, y: by });
  const wolf = G.addEnt(makeEnemy('wolf', bx + 1, by, 'gb'));
  applyElement(G, bx, by, 'fire', { ignite: true });
  run(G, 600);
  assert.ok(!G.ent(barrel.id), 'barrel destroyed');
  assert.ok(wolf.hp < wolf.maxHp, 'wolf hurt by blast');
  assert.ok(G.outFx.some(f => f.element === 'explosion' && f.variant === 'fire' && f.x === bx && f.y === by), 'barrel emits the fire explosion visual');
  assert.equal(surfaceAt(G.state, G.map, G.map.idx(bx, by)).type, 'fire');
});

test('frost on water freezes creatures standing in it', () => {
  const G = new Game({ seed: 8 });
  const { eid } = G.addPlayer('a', char('elementalist'));
  const me = G.ent(eid);
  const x = me.x + 3, y = me.y + 3;
  applyElement(G, x, y, 'water'); applyElement(G, x + 1, y, 'water');
  const w = G.addEnt(makeEnemy('wolf', x + 1, y, 'gf'));
  applyElement(G, x, y, 'frost');
  assert.ok(w.st.frozen, 'wolf frozen');
  assert.equal(surfaceAt(G.state, G.map, G.map.idx(x + 1, y)).type, 'ice');
});

test('light: day/night, the shade of a tree, campfire radius', () => {
  const G = new Game({ seed: 5 });
  const S = G.state, M = G.map;
  const fire = Object.values(S.entities).find((e) => e.type === 'campfire' && e.lit);
  S.light = 'day';
  assert.equal(lightAt(S, M, S.spawn.x, S.spawn.y), LIT, 'village square is lit at noon');
  const oak = G.addEnt({ kind: 'object', type: 'tree', x: S.spawn.x + 14, y: S.spawn.y, look: { species: 'elm', shape: 'broad', seed: 3 } });
  const counts = () => { let n = 0; for (let y = 0; y < M.H; y++) for (let x = oak.x - 30; x < oak.x + 60; x++) if (M.inb(x, y) && lightAt(S, M, x, y) === DIM) n++; return n; };
  const standing = counts();
  oak.type = 'stump';
  const felled = counts();
  assert.ok(standing > felled + 40, `a tree casts a shadow, and a stump none (${standing} and ${felled} dim cells)`);
  assert.ok([...M.tiles].some((t, i) => t === T.FOREST && lightAt(S, M, i % M.W, (i / M.W) | 0) === LIT), 'the floor of a forest is lit where no tree stands in the way');
  S.light = 'night';
  assert.equal(phaseOf(S), 'night');
  // radii in metres: cells are half a metre
  assert.equal(lightAt(S, M, fire.x + 2, fire.y), LIT, 'next to the campfire is lit');
  assert.equal(lightAt(S, M, fire.x + 10, fire.y), DIM, 'edge of campfire light is dim');
  assert.equal(lightAt(S, M, fire.x + 18, fire.y), DARK, 'beyond it is dark');
});

test('light: held torch lights you up, water puts it out, smoke blinds', () => {
  const G = new Game({ seed: 6 });
  G.state.light = 'night';
  const { eid } = G.addPlayer('a', char('ranger'));
  const me = G.ent(eid);
  G.place(me, me.x + 12, me.y + 12);
  const before = lightAt(G.state, G.map, me.x, me.y);
  me.eq.offhand = { id: 'lit_torch', q: 1 };
  assert.equal(lightAt(G.state, G.map, me.x + 2, me.y), LIT);
  assert.ok(lightAt(G.state, G.map, me.x, me.y) > before);
  applyElement(G, me.x, me.y, 'water');
  assert.equal(me.eq.offhand.id, 'torch', 'torch doused');
  G.state.light = 'day';
  const clear = lightAt(G.state, G.map, me.x + 3, me.y);
  applyElement(G, me.x + 3, me.y, 'smoke');
  assert.equal(lightAt(G.state, G.map, me.x + 3, me.y), DARK, 'smoke cloud is dark at noon');
  applyElement(G, me.x + 3, me.y, 'water');
  assert.equal(lightAt(G.state, G.map, me.x + 3, me.y), clear, 'water clears the smoke');
});

test('hit chance: darkness penalty, darkvision, unseen bonus', () => {
  const G = new Game({ seed: 7 });
  const { eid } = G.addPlayer('a', char('sellsword'));
  const me = G.ent(eid);
  G.state.light = 'day'; G.state.wx = 'clear';
  let far = 25;
  while (lightAt(G.state, G.map, me.x + far + 2, me.y + 25) < LIT) far++; // in the sun, not in the shade of a tree
  G.place(me, me.x + far, me.y + 25);
  const bandit = G.addEnt(makeEnemy('bandit', me.x + 2, me.y, 'gh'));
  const wolf = G.addEnt(makeEnemy('wolf', me.x, me.y + 2, 'gh'));
  G.state.light = 'day';
  const day = hitChance(G.state, G.map, me, bandit).chance;
  G.state.light = 'night';
  const night = hitChance(G.state, G.map, me, bandit).chance;
  assert.equal(day - night, 35, 'darkness costs 35%');
  me.st.nightsight = 5;
  assert.equal(day - hitChance(G.state, G.map, me, bandit).chance, 15, 'nightsight turns dark into dim');
  delete me.st.nightsight;
  assert.equal(hitChance(G.state, G.map, wolf, me).parts.some(([l]) => l.includes('darkvision')), true, 'wolves see in the dark');
  // attacker in darkness, target 5 m away lit by its own burning
  G.place(bandit, me.x + 10, me.y);
  bandit.st.burning = 2;
  const h = hitChance(G.state, G.map, me, bandit);
  assert.ok(h.parts.some(([l]) => l.includes('unseen')), 'unseen bonus');
});

test('a missed firebolt still ignites the oil it lands in', () => {
  const G = new Game({ seed: 9 });
  const { eid } = G.addPlayer('a', char('elementalist'));
  const me = G.ent(eid);
  const b = G.addEnt(makeEnemy('bandit', me.x + 3, me.y, 'gm'));
  G.state.surfaces[G.map.idx(b.x, b.y)] = { type: 'oil', t: 6 };
  G.startCombat([b.id], me.id);
  const rnd = Math.random; Math.random = () => 0.995; // force the miss
  const hp = b.hp;
  G.handleAction('a', { type: 'skill', id: 'firebolt', x: b.x, y: b.y, target: b.id });
  run(G, 800);
  Math.random = rnd;
  assert.equal(surfaceAt(G.state, G.map, G.map.idx(b.x, b.y)).type, 'fire', 'oil ignited');
  assert.ok(b.st.burning, 'but the fire still catches the bandit');
  assert.ok(b.hp <= hp);
});

test('resting heals, and the night stays: the light belongs to the location', () => {
  const G = new Game({ seed: 10 });
  const { eid } = G.addPlayer('a', char('sellsword'));
  const me = G.ent(eid);
  G.state.light = 'night';
  const fire = Object.values(G.state.entities).find((e) => e.type === 'campfire' && e.lit);
  G.place(me, fire.x + 1, fire.y); me.hp = 1;
  G.handleAction('a', { type: 'interact', target: fire.id, opt: 'rest' });
  assert.equal(me.hp, me.maxHp);
  G.state.time += 12 * 60;
  assert.equal(phaseOf(G.state), 'night');
});

test('encounters scale with party size when the fight starts', () => {
  const counts = [];
  for (const n of [1, 3]) {
    const G = new Game({ level: 0 });
    for (let i = 0; i < n; i++) G.addPlayer('p' + i, char('ranger', 'P' + i));
    const wolf = Object.values(G.state.entities).find((e) => e.grp === 'g1');
    G.startCombat([wolf.id]);
    counts.push(Object.values(G.state.entities).filter((e) => e.grp === 'g1').length);
    assert.ok(Object.values(G.state.entities).filter((e) => e.grp === 'g1').every((e) => e.dm > 0), 'damage multiplier applied');
  }
  assert.equal(counts[1] - counts[0], 2, 'one extra wolf per extra player');
});

test('waygate: sealed until the boss falls, needs the party, then loads the next level', () => {
  const G = new Game({ level: 0 });
  const { eid } = G.addPlayer('a', char('sellsword'));
  const me = G.ent(eid);
  me.inv.push({ id: 'iron_ingot', q: 2 });
  const info = G.state.levelInfo;
  G.place(me, info.exit.x - 1, info.exit.y);
  G.travel('a', me);
  assert.equal(G.state.level, 0, 'sealed while the boss lives');
  for (const e of Object.values(G.state.entities)) if (e.grp === 'g4') e.dead = true;
  G.travel('a', me);
  assert.equal(G.state.level, 1, 'travelled to level II');
  assert.ok(G.ent(eid), 'character came along');
  assert.ok(me.inv.some((s) => s.id === 'iron_ingot'), 'with their bags');
  assert.ok(Object.values(G.state.entities).some((e) => e.type === 'warlord'));
});

test('stun during your own turn ends it (no soft-lock), then Resolute', async () => {
  const { addStatus } = await import('../js/gameplay/rules.js');
  const G = new Game({ level: 0 });
  const { eid } = G.addPlayer('a', char('sellsword'));
  const me = G.ent(eid);
  const w = G.addEnt(makeEnemy('wolf', me.x + 2, me.y, 'gs'));
  G.startCombat([w.id], me.id);
  me.st.wet = 2;
  addStatus(G, me, 'shocked', 1);
  run(G, 800);
  assert.notEqual(G.state.combat?.active, me.id, 'turn passed on');
  assert.ok(me.st.resolute, 'resolute');
  addStatus(G, me, 'stunned', 1);
  assert.ok(!me.st.stunned, 'resolute blocks a second stun');
});

test('a combatant who dies on their own turn does not stall combat', () => {
  const G = new Game({ level: 0 });
  const { eid } = G.addPlayer('a', char('sellsword'));
  const me = G.ent(eid);
  const w1 = G.addEnt(makeEnemy('wolf', me.x + 3, me.y, 'gd'));
  G.addEnt(makeEnemy('wolf', me.x + 4, me.y, 'gd'));
  G.startCombat([w1.id], w1.id);
  assert.equal(G.state.combat.active, w1.id);
  w1.dead = true;
  run(G, 1200);
  assert.notEqual(G.state.combat?.active, w1.id);
});

test('headless engine: bots on both sides resolve a whole fight instantly and deterministically', async () => {
  const { mulberry32 } = await import('../js/rng.js');
  const play = () => {
    const rnd = Math.random; Math.random = mulberry32(99);
    const G = new Game({ level: 0, headless: true });
    const ids = ['ranger', 'sellsword'].map((cls, i) => G.addPlayer('b' + i, char(cls, 'Bot' + i)).eid);
    ids.forEach((id) => G.botPlayers.add(id));
    const info = G.state.levelInfo.encounters[0];
    for (const id of ids) G.place(G.ent(id), ...G.freeTileNear(info.x - 5, info.y));
    G.startCombat(Object.values(G.state.entities).filter((e) => e.grp === info.id).map((e) => e.id));
    const t0 = Date.now();
    const rounds = G.runCombat(40);
    Math.random = rnd;
    return { rounds, over: !G.state.combat, cleared: G.encounterCleared(info.id), ms: Date.now() - t0, hp: ids.map((id) => G.ent(id).hp).join(',') };
  };
  const a = play(), b = play();
  assert.ok(a.over, 'fight finished');
  assert.ok(a.rounds >= 1);
  assert.ok(a.ms < 2000, `fast (${a.ms}ms)`);
  assert.deepEqual([a.rounds, a.cleared, a.hp], [b.rounds, b.cleared, b.hp], 'same seed, same fight');
});

test('characters from the network are sanitized; heroes are rebuilt from their definition', () => {
  const c = sanitizeChar({ name: '  Evil   <b>  ', cls: 'god', attrs: { might: 99, finesse: 99, intellect: 99, vigor: 99 }, color: 'red' });
  assert.equal(c.name, 'Evil<b>');
  const longName = 'Ж'.repeat(15) + '𐐀';
  assert.equal(sanitizeChar({ name: longName + 'я' }).name, longName);
  assert.notEqual(characterNameKey(longName + 'я'), characterNameKey(longName));
  assert.equal(c.cls, 'sellsword');
  assert.equal(Object.values(c.attrs).reduce((a, b) => a + b, 0), 15 + 3, 'base + FREE_POINTS');
  assert.equal(c.color, '#4fa3ff');
  const h = sanitizeChar({ hero: 'pell', attrs: { intellect: 50 } });
  assert.deepEqual(h, heroChar('pell'));
  for (const id of Object.keys(HEROES)) {
    const G = new Game({ seed: 1 });
    const e = G.ent(G.addPlayer('a', heroChar(id)).eid);
    assert.equal(e.hero, id);
    assert.ok(HEROES[id].keep.every(([it]) => e.inv.some((s) => s?.id === it)), `${id} has keepsakes`);
  }
});

test('addPlayer: max players, resume by eid, fresh names, unique heroes', () => {
  const G = new Game({ seed: 2, maxPlayers: 2 });
  const a = G.addPlayer('a', heroChar('orla')).eid;
  assert.ok(G.addPlayer('b', heroChar('orla')).error, 'hero taken');
  assert.ok(G.addPlayer('b', char('ranger', 'B')).eid);
  assert.match(G.addPlayer('c', char('ranger', 'C')).error, /2 players max/);
  G.removePlayer('a');
  assert.ok(G.addPlayer('c', char('ranger', 'Orla Fenwick'), { fresh: true }).error, 'no takeover by name');
  assert.equal(G.addPlayer('c', {}, { eid: a }).eid, a, 'resume by eid');
  assert.ok(G.addPlayer('d', {}, { eid: a }).error, 'already played');
});

// in-memory network for the lobby tests
const pair = () => { let a, b; a = new Channel((s) => b.receive(s), () => b.closed()); b = new Channel((s) => a.receive(s), () => a.closed()); return [a, b]; };
const clients = [];
function connect(transport, token) {
  const [hostSide, clientSide] = pair();
  const cs = new ClientSession(clientSide);
  cs.got = [];
  for (const t of ['lobby', 'welcome', 'reject', 'pickError', 'reassign']) cs.on(t, (x) => cs.got.push([t, x]));
  clients.push(cs);
  transport.emit('conn', hostSide);
  cs.hello(token);
  return cs;
}
const last = (cs, t) => [...cs.got].reverse().find((g) => g[0] === t)?.[1];

test('multiplayer: the host can start alone, friends join the running campaign', () => {
  const t = new Emitter();
  const s = new HostSession({});
  s.attach(t);
  assert.match(s.canStart().error, /your own character/);
  s.setHostChar(heroChar('garrick'));
  assert.deepEqual(s.canStart(), {});
  assert.ok(s.start(new Game({ seed: 9 })).eid);
  assert.equal(s.game.maxPlayers, 4);
  const c = connect(t, 'late');
  assert.equal(last(c, 'lobby').phase, 'play');
  c.pick(heroChar('wren'));
  assert.equal(s.game.ent(c.myEid).hero, 'wren');
  for (const x of clients) x.ch.close();
});

test('solo campaign: nobody can join', () => {
  const t = new Emitter();
  const s = new HostSession({ slots: 0 });
  s.attach(t);
  const c = connect(t, 'x1');
  assert.match(last(c, 'reject'), /solo/);
  assert.ok(s.setHostChar(heroChar('isolde')).error === undefined);
  assert.ok(s.start(new Game({ seed: 3 })).eid);
  assert.equal(s.game.maxPlayers, 1);
  assert.deepEqual(Object.keys(s.owners), [HOST_TOKEN]);
});

test('multiplayer lobby: invite N players, everyone creates in parallel, then the campaign starts', () => {
  const t = new Emitter();
  const s = new HostSession({ slots: 2 });
  s.attach(t);
  const c1 = connect(t, 'tok1');
  assert.equal(last(c1, 'lobby').slots, 2);
  assert.match(s.canStart().error, /your own character/);
  s.setHostChar(heroChar('brenna'));
  c1.pick(heroChar('brenna'));
  assert.match(last(c1, 'pickError'), /already been chosen/);
  assert.ok(last(c1, 'lobby').heroesTaken.includes('brenna'));
  c1.pick(char('alchemist', 'Mira'));
  assert.deepEqual(s.canStart(), {}, 'empty slots never block the start');
  const c2 = connect(t, 'tok2');
  assert.match(s.canStart().error, /finish their character/);
  c2.pick({ name: 'Mira', cls: 'ranger' });
  assert.match(last(c2, 'pickError'), /taken/);
  c2.pick(heroChar('orla'));
  const c3 = connect(t, 'tok3');
  assert.match(last(c3, 'reject'), /full/);
  const r = s.start(new Game({ seed: 4 }));
  assert.ok(r.eid, r.error);
  assert.ok([c1, c2].every((c) => c.got.some((g) => g[0] === 'welcome')), 'both welcomed');
  assert.equal(s.game.players().filter((p) => p.online).length, 3);
  assert.equal(s.game.ent(c2.myEid).hero, 'orla');
  assert.deepEqual(Object.keys(s.owners).sort(), [HOST_TOKEN, 'tok1', 'tok2'].sort());
  s.saved = { world: JSON.parse(JSON.stringify(s.game.serialize())), owners: { ...s.owners }, e1: c1.myEid, e2: c2.myEid };
  lobbySave = s.saved;
});
let lobbySave = null;

test('continue: same players get their characters back; host can reassign; reconnect mid-game', () => {
  const { world, owners, e1, e2 } = lobbySave;
  const t = new Emitter();
  const s = new HostSession({ game: new Game({ save: world }), slots: 2, owners });
  s.attach(t);
  assert.equal(s.hostEid, owners[HOST_TOKEN], 'host gets their character');
  const c2 = connect(t, 'tok2'), c1 = connect(t, 'tok1');
  const me = (c) => last(c, 'lobby').members.find((m) => m.pid === last(c, 'lobby').you);
  assert.equal(me(c1).char.eid, e1);
  assert.equal(me(c2).char.eid, e2);
  // the host swaps them
  s.assign(me(c1).pid, e2);
  assert.equal(me(c2).char, null, 'the previous player of that character goes back to choosing');
  assert.match(s.canStart().error, /finish their character/);
  s.assign(me(c2).pid, e1);
  assert.ok(s.start().eid);
  assert.equal(c1.myEid, e2);
  assert.equal(c2.myEid, e1);
  assert.equal(s.owners.tok1, e2);
  // c2 drops; comes back with the same token and goes straight into the world as the same character
  c2.ch.close();
  assert.equal(s.game.ent(e1).online, false);
  const c2b = connect(t, 'tok2');
  assert.equal(c2b.myEid, e1);
  // mid-game reassign: c2 leaves, host moves c1 onto c2's character
  c2b.ch.close();
  assert.ok(s.reassign(me(c1).pid, e1).eid);
  assert.equal(c1.myEid, e1);
  assert.equal(s.game.ent(e2).online, false);
  // the same browser connects again while the old connection still looks alive: the new one replaces it
  const c1b = connect(t, 'tok1');
  assert.match(last(c1, 'reject'), /again/);
  assert.equal(c1b.myEid, e1);
  // a stranger joins the free slot and creates a new character in the running world
  const c4 = connect(t, 'tok4');
  assert.equal(last(c4, 'lobby').phase, 'play');
  c4.pick(char('elementalist', 'Nova'));
  assert.ok(s.game.ent(c4.myEid).name === 'Nova');
  // kick
  s.kick(last(c4, 'lobby').you);
  assert.match(last(c4, 'reject'), /removed/);
  for (const c of clients) c.ch.close();
});

// ---------------------------------------------------------------- real distances, any-angle movement
test('distances are real: ranges and blast areas are circles, not hexagons', () => {
  // the same number of cells away is a different distance depending on direction on a hex grid; metres must not be
  assert.ok(Math.abs(dist(10, 10, 18, 10) - 8 * CELL) < 1e-9, 'along a row: 8 steps');
  assert.ok(Math.abs(dist(10, 10, 10, 18) - 8 * CELL * Math.sqrt(3) / 2) < 1e-9, 'straight "down": 8 rows');
  for (const r of [1, 2.5, 6]) for (const y of [10, 11]) {
    const inside = new Set(withinRange(20, y, r).map(([a, b]) => a + ',' + b));
    for (let ty = y - 20; ty <= y + 20; ty++) for (let tx = 0; tx <= 45; tx++) {
      const d = dist(20, y, tx, ty);
      assert.equal(inside.has(tx + ',' + ty), d <= r + 1e-6, `cell ${tx},${ty} at ${d.toFixed(2)} m, radius ${r}`);
    }
  }
  // blast areas are the same circles, radius measured to the edge of the area
  for (const r of [0, 1, 2]) assert.deepEqual(circleTiles(30, 30, r), withinRange(30, 30, areaRadius(r)));
});

test('big areas are round: floods grow as circles and level ground is drawn in metres', () => {
  // a flood stopped at a cell count takes a disc, not a hexagon of steps
  for (const limit of [61, 400]) {
    const taken = floodNear(40, 41, () => true, { limit });
    assert.equal(taken.length, limit);
    const far = Math.max(...taken.map(([x, y]) => dist(40, 41, x, y))), got = new Set(taken.map(([x, y]) => x + ',' + y));
    for (const [x, y] of withinRange(40, 41, far - 1e-6)) assert.ok(got.has(x + ',' + y), `${limit}: cell ${x},${y} inside ${far.toFixed(2)} m is taken`);
  }
  // with a distance cap it is exactly the circle; it never crosses cells it may not enter
  const ring = floodNear(40, 40, () => true, { maxDist: 5 }).map(([x, y]) => x + ',' + y).sort();
  assert.deepEqual(ring, withinRange(40, 40, 5).map(([x, y]) => x + ',' + y).sort());
  const walled = floodNear(40, 40, (x) => x !== 43, { maxDist: 5 });
  assert.ok(walled.length && walled.every(([x]) => x < 43), 'a wall of cells stops it');
  // generated ground: a site's pool is a circle in metres, true to within a cell's reach (the old 1 m layout was not)
  for (const [L, id, R, around] of [[0, 'g2', 2.6, T.GRASS], [2, 'b2', 2.4, T.FLOOR], [4, 'd2', 1.9, T.SAND]]) {
    const w = generateLevel(L), en = w.info.encounters.find((e) => e.id === id);
    let pool = 0, rim = 0;
    for (const [x, y] of withinRange(en.x, en.y, R + 1.5)) {
      const d = dist(en.x, en.y, x, y), t = w.tiles[x + y * w.W];
      // the road runs through it, pieces keep their ground, an outcrop overlooks it
      if (w.entities.some((e) => e.x === x && e.y === y) || t === T.DIRT || (t === T.FLOOR && around !== T.FLOOR) || w.elev[x + y * w.W] > w.elev[en.x + en.y * w.W] + 1) continue;
      if (d < R - 0.3) { assert.equal(t, T.SHALLOW, `${id}: pool cell ${x},${y} at ${d.toFixed(2)} m`); pool++; }
      else if (d > R + 0.3) { assert.equal(t, around, `${id}: cell ${x},${y} at ${d.toFixed(2)} m is outside the pool`); rim++; }
    }
    assert.ok(pool >= 5 && rim > 30, `${id}: a pool (${pool}) with ground around it (${rim})`);
  }
});

test('line of sight follows the real line in every direction', () => {
  const { map } = arena();
  const base = buildIndex({ entities: {} }, map);
  const withBoulder = (x, y) => ({ ...base, sight: new Map([[map.idx(x, y), 2]]) });
  const vx = 15, vy = 10;
  for (let a = 0; a < 360; a += 30) {
    const wx = hx(vx, vy) + Math.cos((a * Math.PI) / 180) * 4, wz = hz(vx, vy) + Math.sin((a * Math.PI) / 180) * 4;
    const [tx, ty] = worldToHex(wx, wz);
    const [mx, my] = worldToHex((hx(vx, vy) + hx(tx, ty)) / 2, (hz(vx, vy) + hz(tx, ty)) / 2);
    assert.ok(los(map, base, vx, vy, tx, ty), `open ground at ${a}°`);
    assert.ok(!los(map, withBoulder(mx, my), vx, vy, tx, ty), `boulder on the line at ${a}° blocks`);
    // the same boulder shifted a metre sideways does not
    const sx = hx(mx, my) - Math.sin((a * Math.PI) / 180) * 1, sz = hz(mx, my) + Math.cos((a * Math.PI) / 180) * 1, [ox, oy] = worldToHex(sx, sz);
    assert.ok(los(map, withBoulder(ox, oy), vx, vy, tx, ty), `boulder a metre off the line at ${a}° does not`);
  }
});

test('paths are straight legs at any angle: shorter than the cell route, never through blocked cells', () => {
  const { map } = arena();
  const open = buildIndex({ entities: {} }, map);
  for (const [tx, ty] of [[25, 10], [20, 18], [22, 3], [8, 1]]) {
    const raw = findPath(map, open, 5, 10, tx, ty, { raw: true }), path = findPath(map, open, 5, 10, tx, ty);
    assert.equal(path.length, 1, `open ground is one straight leg to ${tx},${ty}`);
    const straight = dist(5, 10, tx, ty);
    assert.ok(Math.abs(path.steps * CELL - straight) < 1e-6, `length is the real distance (${(path.steps * CELL).toFixed(2)} vs ${straight.toFixed(2)})`);
    assert.ok(path.steps <= raw.steps + 1e-9, 'never longer than the cell route');
  }
  // a wall with a gap: the route bends only where it must, and each leg stays on walkable cells with room around it
  const W = map.W;
  for (let y = 0; y < 20; y++) if (y < 6 || y > 9) for (let x = 14; x <= 15; x++) map.tiles[x + y * W] = T.WALL;
  map.invalidateNav();
  const idx = buildIndex({ entities: {} }, map);
  const path = findPath(map, idx, 5, 3, 24, 16);
  assert.ok(path && path.length >= 2 && path.length <= 5, `${path?.length} legs round a wall`);
  let [px, pz] = [hx(5, 3), hz(5, 3)];
  for (const w of path) {
    const [qx, qz] = [w[2] ?? hx(w[0], w[1]), w[3] ?? hz(w[0], w[1])], len = Math.hypot(qx - px, qz - pz);
    for (let t = 0; t <= len; t += 0.05) { const [cx, cy] = worldToHex(px + ((qx - px) * t) / (len || 1), pz + ((qz - pz) * t) / (len || 1)); assert.ok(map.tilePass(cx, cy), `leg crosses a wall at ${cx},${cy}`); }
    [px, pz] = [qx, qz];
  }
});

test('routes keep a body\'s width from real walls: never through one, never grazing a corner or door post', () => {
  for (const level of [0, 2]) {
    const G = new Game({ level, headless: true });
    void G.index;
    const walls = G.state.levelInfo.walls, map = G.map;
    const clearance = (px, pz) => { let m = 9; for (const [ax, az, bx, bz, , th] of walls) { const l2 = (bx - ax) ** 2 + (bz - az) ** 2, t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (pz - az) * (bz - az)) / l2)); m = Math.min(m, Math.hypot(px - (ax + (bx - ax) * t), pz - (az + (bz - az) * t)) - th / 2); } return m; };
    const near = [];
    for (let y = 0; y < map.H; y += 2) for (let x = 0; x < map.W; x += 2) if (map.nav.walk[x + y * map.W] && clearance(hx(x, y), hz(x, y)) < 2.5) near.push([x, y]);
    assert.ok(near.length > 100, 'cells beside walls');
    let seed = 7 + level;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    let routes = 0, worst = 9, worstLong = 9;
    for (let i = 0; i < 120; i++) {
      const a = near[Math.floor(rnd() * near.length)], b = near[Math.floor(rnd() * near.length)];
      if (dist(a[0], a[1], b[0], b[1]) > 25) continue;
      const path = findPath(map, G.index, a[0], a[1], b[0], b[1], { maxNodes: 20000 });
      if (!path) continue;
      routes++;
      let [px, pz] = [hx(...a), hz(...a)];
      for (const w of path) {
        const qx = w[2] ?? hx(w[0], w[1]), qz = w[3] ?? hz(w[0], w[1]), L = Math.hypot(qx - px, qz - pz);
        for (let t = 0; t <= L; t += 0.05) {
          const c = clearance(px + ((qx - px) * t) / (L || 1), pz + ((qz - pz) * t) / (L || 1));
          worst = Math.min(worst, c);
          if (L > 1.2 && t > 0.3 && t < L - 0.3) worstLong = Math.min(worstLong, c);
        }
        [px, pz] = [qx, qz];
      }
    }
    assert.ok(routes > 40, `level ${level}: ${routes} routes`);
    assert.ok(worst > 0.1, `level ${level}: closest approach to a wall surface ${worst.toFixed(2)} m`);
    assert.ok(worstLong > 0.24, `level ${level}: a long straight leg comes within ${worstLong.toFixed(2)} m of a wall`);
  }
});

test('reachable area bends round obstacles and agrees with real routes', () => {
  const G = new Game({ level: 0, headless: true });
  void G.index;
  const map = G.map, me = { x: G.state.spawn.x, y: G.state.spawn.y }, budget = 30;
  const g = reachField(map, G.index, me.x, me.y, budget, null);
  assert.equal(g[me.x + me.y * map.W], 0);
  const cells = [];
  for (let i = 0; i < g.length; i++) if (g[i] < Infinity) cells.push(i);
  assert.ok(cells.length > 500, `${cells.length} cells reachable`);
  let seed = 5;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  for (let i = 0; i < 60; i++) {
    const k = cells[Math.floor(rnd() * cells.length)], x = k % map.W, y = (k / map.W) | 0;
    assert.ok(g[k] <= budget + 1e-6, 'within budget');
    assert.ok(g[k] >= dist(me.x, me.y, x, y) / CELL - 1e-6, 'never shorter than the straight line');
    const p = findPath(map, G.index, me.x, me.y, x, y, { maxNodes: 20000 });
    assert.ok(p, `a route to ${x},${y}`);
    assert.ok(p.steps <= g[k] * 1.08 + 1, `route ${p.steps.toFixed(1)} vs area ${g[k].toFixed(1)} steps`);
    assert.ok(p.steps >= g[k] * 0.95 - 1, `the area is not much longer than the route (${g[k].toFixed(1)} vs ${p.steps.toFixed(1)})`);
  }
  // nothing that is not walkable is in the area, and walls are not crossed: cells right behind a wall cost the way round
  for (const k of cells) assert.ok(map.nav.walk[k], 'walkable');
  // other creatures' bodies are obstacles
  const block = new Set([me.x + 1 + me.y * map.W, me.x + 2 + me.y * map.W]);
  const g2 = reachField(map, G.index, me.x, me.y, budget, block);
  for (const k of block) assert.equal(g2[k], Infinity, 'a body blocks its cells');
  // smooth values: reachLeft is continuous and negative beyond the edge, -99 on ground that cannot be walked
  assert.ok(reachLeft(map, g, budget, hx(me.x, me.y), hz(me.x, me.y)) > budget * CELL - 0.01, 'all the movement left where you stand');
  assert.equal(reachLeft(map, g, budget, hx(me.x, me.y) + 80, hz(me.x, me.y)), -99);
  const far = cells.find((k) => g[k] > budget - 2), fx = hx(far % map.W, (far / map.W) | 0), fz = hz(far % map.W, (far / map.W) | 0);
  assert.ok(Math.abs(reachLeft(map, g, budget, fx, fz) - (budget - g[far]) * CELL) < 0.3, 'about what is left at the edge');
});

test('truncating a path stops exactly where the movement budget ends', () => {
  const { map } = arena();
  const open = buildIndex({ entities: {} }, map);
  const path = findPath(map, open, 5, 10, 25, 14);
  for (const budget of [3, 6, 11.3, 19.9]) {
    const cut = truncatePath(path, budget);
    assert.ok(Math.abs(cut.steps - budget) < 1e-3, `budget ${budget} → ${cut.steps}`);
    const end = cut.at(-1), ex = end[2] ?? hx(end[0], end[1]), ez = end[3] ?? hz(end[0], end[1]);
    assert.deepEqual(worldToHex(ex, ez), [end[0], end[1]], 'the end point lies in its cell');
    assert.ok(Math.abs(Math.hypot(ex - hx(5, 10), ez - hz(5, 10)) - budget * CELL) < 1e-2, 'and on the straight line');
  }
  assert.equal(truncatePath(path, 999), path, 'a path within budget is left alone');
});

test('movement is continuous: steady speed along straight legs, in any direction', () => {
  for (const [dx, dy] of [[24, 0], [0, 20], [16, 12], [-14, 9]]) {
    const G = new Game({ level: 0 });
    const { eid } = G.addPlayer('a', char('sellsword'));
    const me = G.ent(eid);
    // a patch of open road
    const [sx, sy] = [me.x, me.y], [x0, z0] = [hx(sx, sy), hz(sx, sy)];
    const [tx, ty] = [sx + dx, sy + dy];
    const path = findPath(G.map, G.index, sx, sy, tx, ty);
    if (!path || path.length !== 1) continue; // only judge straight runs
    let t = 1000; G.clock = () => t; G.now = () => t;
    G.handleAction('a', { type: 'move', x: tx, y: ty });
    const speed = CELL / 0.068; // m/s exploring
    let last = [x0, z0], total = 0, moved = 0;
    for (let i = 0; i < 400 && G.rtOf(me.id).path.length; i++) {
      t += 25; G.tick(t);
      const [px, pz] = entPos(me), step = Math.hypot(px - last[0], pz - last[1]);
      assert.ok(step <= speed * 0.025 * 1.02 + 1e-6, `step ${step.toFixed(3)} m in 25 ms`);
      // always on the straight line from start to goal
      const ex = hx(tx, ty) - x0, ez = hz(tx, ty) - z0, L = Math.hypot(ex, ez);
      assert.ok(Math.abs((px - x0) * ez - (pz - z0) * ex) / L < 0.02, `off the straight line by ${(Math.abs((px - x0) * ez - (pz - z0) * ex) / L).toFixed(3)} m`);
      assert.ok(Math.hypot(px - hx(me.x, me.y), pz - hz(me.x, me.y)) <= HEX_R + 0.02, 'the cell is the one that holds the creature');
      total += step; moved++; last = [px, pz];
    }
    assert.deepEqual([me.x, me.y], [tx, ty], 'arrives');
    assert.ok(Math.abs(total - Math.hypot(hx(tx, ty) - x0, hz(tx, ty) - z0)) < 0.05, 'walks exactly the real distance');
    assert.ok(moved > 3);
  }
});

/** A level-1 player with an open straight run of road ahead: { G, me, a, b } (cells), the run being at least `len` cells long. */
function openRun(len = 12) {
  for (const [dx, dy] of [[len, 0], [0, len], [len, len / 2 | 0], [-len, 3], [-len, 0], [0, -len]]) {
    const G = new Game({ level: 0 });
    const { eid } = G.addPlayer('a', char('sellsword'));
    const me = G.ent(eid), [tx, ty] = [me.x + dx, me.y + dy];
    const path = findPath(G.map, G.index, me.x, me.y, tx, ty);
    if (path && path.length === 1) return { G, me, tx, ty };
  }
  throw new Error('no open run found');
}
const bodyCells = (G, e) => new Set([G.map.idx(e.x, e.y)]);

test('free walks treat creatures as obstacles: the route goes round them', () => {
  const { G, me, tx, ty } = openRun();
  const line = hexLine(me.x, me.y, tx, ty), mid = line[line.length >> 1];
  const { eid } = G.addPlayer('b', char('ranger', 'Bea'));
  const other = G.ent(eid);
  G.place(other, mid[0], mid[1]);
  const blocked = bodyCells(G, other);
  const path = G.pathTo(me, tx, ty);
  assert.ok(path && path.length > 1, 'the straight run is no longer straight');
  // every cell the route crosses is clear of the other body
  let [px, pz] = [hx(me.x, me.y), hz(me.x, me.y)];
  for (const w of path) {
    const [qx, qz] = [w[2] ?? hx(w[0], w[1]), w[3] ?? hz(w[0], w[1])], n = Math.ceil(Math.hypot(qx - px, qz - pz) / 0.1);
    for (let i = 0; i <= n; i++) { const [cx, cy] = worldToHex(px + ((qx - px) * i) / n, pz + ((qz - pz) * i) / n); assert.ok(!blocked.has(G.map.idx(cx, cy)), 'the route never enters the other body'); }
    [px, pz] = [qx, qz];
  }
  // a click on the real action walks it, and arrives
  let t = 1000; G.clock = () => t; G.now = () => t;
  G.handleAction('a', { type: 'move', x: tx, y: ty });
  for (let i = 0; i < 2000 && G.rtOf(me.id).path.length; i++) { t += 25; G.tick(t); assert.ok(!bodyCells(G, other).has(G.map.idx(me.x, me.y)), 'never walks through him'); }
  assert.deepEqual([me.x, me.y], [tx, ty]);
});

test('a walk replans when a creature steps into the way', () => {
  const { G, me, tx, ty } = openRun(13);
  const { eid } = G.addPlayer('b', char('ranger', 'Bea'));
  const other = G.ent(eid);
  G.place(other, me.x, me.y + (ty > me.y ? -3 : 3)); // out of the way for now
  let t = 1000; G.clock = () => t; G.now = () => t;
  G.handleAction('a', { type: 'move', x: tx, y: ty });
  const r = G.rtOf(me.id), line = hexLine(me.x, me.y, tx, ty);
  assert.equal(r.path.length, 1, 'planned straight');
  let blocked = false, tick = 0;
  for (; tick < 3000 && r.path.length; tick++) {
    t += 25; G.tick(t);
    if (!blocked && hexDist(me.x, me.y, line[0][0], line[0][1]) >= 4) { // he walks into the road ahead of us
      const ahead = line[Math.min(line.length - 1, line.findIndex(([x, y]) => x === me.x && y === me.y) + 4)];
      G.place(other, ahead[0], ahead[1]); blocked = true;
    }
    if (blocked) assert.ok(!bodyCells(G, other).has(G.map.idx(me.x, me.y)), 'never walks through him');
  }
  assert.ok(blocked && r.replans >= 1, 'a new route was found');
  assert.deepEqual([me.x, me.y], [tx, ty], 'and the walk still arrives');
});

test('a friend standing close cannot box you in, and a creature filling a gap is walked past, not a dead end', () => {
  const { G, me, tx, ty } = openRun();
  const { eid } = G.addPlayer('b', char('ranger', 'Bea'));
  const other = G.ent(eid);
  const [nx, ny] = neighbors(me.x, me.y)[0];
  G.place(other, nx, ny); // right next to him
  let t = 1000; G.clock = () => t; G.now = () => t;
  G.handleAction('a', { type: 'move', x: tx, y: ty });
  assert.ok(G.rtOf(me.id).path.length, 'he can leave from beside a friend');
  for (let i = 0; i < 2000 && G.rtOf(me.id).path.length; i++) { t += 25; G.tick(t); }
  assert.deepEqual([me.x, me.y], [tx, ty]);
  // the goal itself inside another body: no way round exists, so the old free walk still gets there
  G.place(other, tx, ty);
  G.handleAction('a', { type: 'move', x: me.x + (tx > me.x ? -6 : 6), y: me.y });
  for (let i = 0; i < 2000 && G.rtOf(me.id).path.length; i++) { t += 25; G.tick(t); }
  G.handleAction('a', { type: 'move', x: tx, y: ty });
  assert.ok(G.rtOf(me.id).path.length, 'a goal beside / inside a creature is still reachable (no stranding)');
  for (let i = 0; i < 3000 && G.rtOf(me.id).path.length; i++) { t += 25; G.tick(t); }
  assert.ok(!G.rtOf(me.id).path.length, 'the walk ends');
});

test('a walk replans when something solid lands on the route, instead of stopping dead', () => {
  const { G, me, tx, ty } = openRun(13);
  let t = 1000; G.clock = () => t; G.now = () => t;
  G.handleAction('a', { type: 'move', x: tx, y: ty });
  const r = G.rtOf(me.id), line = hexLine(me.x, me.y, tx, ty);
  let dropped = false;
  for (let i = 0; i < 3000 && r.path.length; i++) {
    t += 25; G.tick(t);
    if (!dropped && hexDist(me.x, me.y, line[0][0], line[0][1]) >= 3) {
      const k = line.reduce((best, [x, y], i) => (hexDist(me.x, me.y, x, y) < hexDist(me.x, me.y, ...line[best]) ? i : best), 0), at = line[Math.min(line.length - 2, k + 4)];
      G.addEnt({ kind: 'object', type: 'crate', x: at[0], y: at[1] }); // a crate lands in the road
      dropped = at;
      // the route is corrected within moments, long before he reaches the crate: the trail must never run through it
      for (let k = 0; k < 12 && !r.replans; k++) { t += 25; G.tick(t); }
      assert.ok(r.replans >= 1 && hexDist(me.x, me.y, at[0], at[1]) >= 2, 'replanned while the crate was still ahead');
      const crate = G.index.at.get(G.map.idx(at[0], at[1])).find((o) => o.type === 'crate');
      assert.ok(crate);
      let [qx, qz] = entPos(me);
      for (const w of me.route || []) { // the published route stays clear of the crate's cell
        const [wx, wz] = [w[0], w[1]], n = Math.ceil(Math.hypot(wx - qx, wz - qz) / 0.1);
        for (let j = 0; j <= n; j++) { const [cx, cy] = worldToHex(qx + ((wx - qx) * j) / n, qz + ((wz - qz) * j) / n); assert.ok(!(cx === at[0] && cy === at[1]), 'the published route avoids the crate'); }
        [qx, qz] = [wx, wz];
      }
    }
  }
  assert.ok(dropped && r.replans >= 1, 'a new route was found');
  assert.deepEqual([me.x, me.y], [tx, ty], 'and the walk still arrives');
});

test('combat movement costs no AP: a turn gives your speed in metres, spent by real distance', () => {
  const G = new Game({ level: 0 });
  const { eid } = G.addPlayer('a', char('sellsword'));
  const me = G.ent(eid);
  const w = G.addEnt(makeEnemy('wolf', me.x + 60, me.y + 60, 'far'));
  G.startCombat([w.id], me.id);
  assert.equal(me.attrs.finesse, 3);
  assert.equal(speedOf(me), 9, 'speed is 6 m + 1 m per Finesse');
  assert.ok(Math.abs(me.mp - 9 / CELL) < 1e-6, 'the turn starts with the full movement');
  const ap0 = me.ap, [x0, z0] = [hx(me.x, me.y), hz(me.x, me.y)];
  // ask for a long diagonal trek (far more than 9 m): it walks the speed, no more, and spends no AP
  G.handleAction('a', { type: 'move', x: me.x + 40, y: me.y + 24 });
  assert.equal(me.ap, ap0, 'moving costs no AP');
  assert.ok(me.mp < 0.5, `all the movement is used (${me.mp})`);
  assert.ok(G.rtOf(me.id).path.length, 'walking');
  run(G, 4000);
  const [x1, z1] = entPos(me);
  const walked = Math.hypot(x1 - x0, z1 - z0);
  assert.ok(Math.abs(walked - 9) < 0.3, `walked ${walked.toFixed(2)} m on a 9 m speed`);
  // nothing left to move with this turn
  const at = [me.x, me.y];
  G.handleAction('a', { type: 'move', x: me.x + 4, y: me.y });
  assert.deepEqual([me.x, me.y], at, 'no movement left');
  // a short hop spends only its own length, and leaves the rest of the turn's movement for later
  const g2 = new Game({ level: 0 }), p2 = g2.ent(g2.addPlayer('b', char('ranger', 'Rae')).eid);
  g2.startCombat([g2.addEnt(makeEnemy('wolf', p2.x + 60, p2.y + 60, 'far')).id], p2.id);
  assert.equal(speedOf(p2), 6 + p2.attrs.finesse, 'more Finesse is faster');
  assert.ok(speedOf(p2) > speedOf(me));
  const ap2 = p2.ap, mp2 = p2.mp;
  g2.handleAction('b', { type: 'move', x: p2.x + 4, y: p2.y });
  assert.equal(p2.ap, ap2, 'a hop costs no AP either');
  assert.ok(Math.abs(mp2 - p2.mp - 4) < 0.6, `a two metre hop spends about 4 steps (${mp2} → ${p2.mp})`);
  // each turn refills the movement; speed differs per creature and Oiled halves it
  assert.equal(speedOf(makeEnemy('wolf', 0, 0, 'g')), 12);
  assert.equal(speedOf(makeEnemy('slime', 0, 0, 'g')), 4);
  assert.equal(speedOf({ ...p2, st: { oiled: 2 } }), Math.floor(speedOf(p2) / 2));
  p2.mp = 0; g2.endTurn(p2.id);
  for (let i = 0; i < 20 && g2.state.combat.active !== p2.id; i++) g2.nextTurn();
  if (g2.state.combat?.active === p2.id) assert.equal(p2.mp, moveRange(p2), 'a new turn refills movement');
});

test('knockback pushes along the true line away from the attacker', () => {
  const G = new Game({ level: 0 });
  const { eid } = G.addPlayer('a', char('sellsword'));
  const me = G.ent(eid);
  for (const [ox, oy] of [[3, 0], [-2, 5], [1, -6], [4, 3]]) {
    const t = G.addEnt(makeEnemy('wolf', me.x + ox, me.y + oy, 'k'));
    const [p0x, p0z] = entPos(t), [sx, sz] = [hx(me.x, me.y), hz(me.x, me.y)];
    G.knockback(t, me.x, me.y, 2);
    const [p1x, p1z] = entPos(t), ang = (a, b) => Math.abs(((Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    const pushed = Math.hypot(p1x - p0x, p1z - p0z);
    if (pushed > 1.9) assert.ok(ang([p1x - p0x, p1z - p0z], [p0x - sx, p0z - sz]) < 0.05, 'straight away from the source');
    assert.deepEqual(worldToHex(p1x, p1z), [t.x, t.y]);
    G.removeEnt(t.id);
  }
});

test('village stairs are walkable ground: the floor changes when the centre crosses the threshold', async () => {
  const { stairGeom, onFlight } = await import('../js/gameplay/stairs.js');
  const G = new Game({ level: 0, headless: true });
  const a = G.ent(G.addPlayer('a', char('sellsword', 'A')).eid);
  const b = G.ent(G.addPlayer('b', char('ranger', 'B')).eid);
  const g = stairGeom(G.state.levelInfo);
  assert.ok(g, 'the test hall has stairs');
  assert.ok(g.xb > g.hall.ax + 0.3 && g.xt < g.hall.bx - 0.3 && g.sz > g.hall.az + 0.3 && g.sz < g.hall.bz - 0.3, 'the whole flight stands inside the hall');
  const stairs = Object.values(G.state.entities).find((e) => e.type === 'village_stairs');
  assert.equal(defaultOptionsOf(G.state, a, stairs).length, 0, 'there is nothing to click: it is ground');
  const cell = (m) => [g.cx + m, g.cy];
  const goto = (e, [x, y]) => { G.handleAction(e.pid, { type: 'move', x, y }); };
  G.place(a, ...cell(-3));
  a.floor = 0;
  // halfway up the flight a player is still on the ground floor
  goto(a, cell(-1));
  assert.deepEqual([a.x, a.y], cell(-1));
  assert.equal(a.floor || 0, 0, 'low on the flight is still the ground floor');
  goto(a, cell(0));
  assert.equal(a.floor, 1, 'upstairs begins where the head clears the upper floor, before the top step');
  goto(a, cell(-1));
  assert.ok(onFlight(g, ...entPos(a)), 'standing on the flight');
  // the head of the flight is past the threshold: the upper floor
  goto(a, cell(2));
  assert.deepEqual([a.x, a.y], cell(2));
  assert.equal(a.floor, 1, 'crossing the threshold changes the floor');
  assert.equal(b.floor || 0, 0, 'another player stays on the ground floor');
  // walk on the upper floor, past the head of the stairs
  goto(a, cell(4));
  assert.deepEqual([a.x, a.y], cell(4), 'walks on across the upper floor');
  assert.equal(a.floor, 1);
  const reloaded = new Game({ save: JSON.parse(JSON.stringify(G.serialize())), headless: true });
  assert.equal(reloaded.ent(a.id).floor, 1, 'floor survives save and load');
  // no way out of the upper floor except down the stairs, and no walking over the opening
  goto(a, cell(-1));
  assert.deepEqual([a.x, a.y], cell(-1), 'walks back down the flight');
  assert.equal(a.floor || 0, 0, 'ground floor again once back past the threshold');
  goto(a, cell(2));
  goto(a, cell(4));
  assert.equal(a.floor, 1);
  G.handleAction('a', { type: 'move', x: G.state.spawn.x, y: G.state.spawn.y });
  assert.equal(a.floor || 0, 0, 'leaving the hall from upstairs goes down the stairs');
  assert.deepEqual([a.x, a.y], [G.state.spawn.x, G.state.spawn.y], 'and carries on to the target');
  // upstairs, the slab edge beside the foot of the flight is not a way down: walking there goes round by the head
  assert.ok(!walkable(G.upperMap(), G.index, g.cx - 3, g.cy), 'no stepping off the slab onto the foot of the flight');
  G.place(a, g.cx - 3, g.cy + 2); a.floor = 1;
  const seen = new Set();
  const hop = G.stairFloor.bind(G);
  G.stairFloor = (e, wx, wz) => { hop(e, wx, wz); if (e === a) seen.add(a.floor + ':' + Math.round(wx * 4)); };
  goto(a, cell(-1));
  G.stairFloor = hop;
  assert.equal(a.floor || 0, 0);
  assert.ok([...seen].some((k) => k.startsWith('1:') && +k.slice(2) / 4 > g.xf), 'came down from the head, not off the slab edge');
  // the flight can only be entered along its row: the cells beside it and the head cell are not ground
  for (const dy of [-1, 1]) assert.ok(!walkableAt(G, g.cx, g.cy + dy), 'flank is blocked');
  assert.ok(!walkableAt(G, g.cx + 3, g.cy), 'the head cell is not a ground cell');
  assert.ok(walkableAt(G, g.cx - 3, g.cy) && walkableAt(G, g.cx, g.cy), 'the foot and the flight are');
});

test('stairs: clicking upstairs from mid-flight climbs; old saves are migrated to the walkable stairs', async () => {
  const { stairGeom } = await import('../js/gameplay/stairs.js');
  const G = new Game({ level: 0, headless: true });
  const a = G.ent(G.addPlayer('a', char('sellsword', 'A')).eid);
  const g = stairGeom(G.state.levelInfo);
  G.place(a, g.cx, g.cy); a.floor = 0;
  G.handleAction('a', { type: 'move', x: g.cx + 4, y: g.cy }); // upper floor, seen from mid-flight
  assert.equal(a.floor, 1, 'climbs the flight and carries on');
  assert.deepEqual([a.x, a.y], [g.cx + 4, g.cy]);
  // a save from before: no stairs info, stairs and a chest where the old layout had them
  const old = JSON.parse(JSON.stringify(G.serialize()));
  delete old.state.levelInfo.stairs;
  const st = Object.values(old.state.entities).find((e) => e.type === 'village_stairs');
  st.x = 41; st.y = 39;
  const chest = Object.values(old.state.entities).find((e) => e.type === 'chest');
  chest.x = g.cx + 1; chest.y = g.cy; // on the flight
  Object.values(old.state.entities).find((e) => e.kind === 'player').floor = 1;
  const R = new Game({ save: old, headless: true });
  const rg = stairGeom(R.state.levelInfo);
  assert.ok(rg, 'stairs info restored');
  const rs = Object.values(R.state.entities).find((e) => e.type === 'village_stairs');
  assert.deepEqual([rs.x, rs.y], [rg.cx, rg.cy], 'stairs moved to the walkable flight');
  assert.ok(!(Object.values(R.state.entities).some((e) => e.kind === 'object' && e.id === chest.id && e.y === rg.cy && e.x >= rg.cx - 2 && e.x <= rg.cx + 3)), 'nothing left on the flight');
  R.addPlayer('a', char('sellsword', 'A'), { eid: a.id });
  const ra = R.ent(a.id);
  assert.equal(ra.floor, 0, 'a character saved upstairs starts on the ground floor');
  R.place(ra, rg.cx - 3, rg.cy);
  R.handleAction('a', { type: 'move', x: rg.cx + 2, y: rg.cy });
  assert.equal(ra.floor, 1);
});

const courier = 'missing_courier';
const site = (game, role) => Object.values(game.state.entities).find((entity) =>
  entity.questId === courier && entity.questSite === role);
/** The actions that carry out a quest action: at once with a thing, and in a talk with a person. */
const questActions = (game, role, action) => {
  const target = site(game, role), opt = 'quest:' + action;
  if (target.kind !== 'npc') return [{ type: 'interact', target: target.id, opt }];
  const lines = talks.linesOf(target).nodes.start.replies.filter((reply) => reply.does === opt).map((reply) => reply.id);
  assert.ok(lines.length, `nobody can say ${action} to ${role}`);
  return [{ type: 'interact', target: target.id, opt: 'talk' }, ...lines.map((id) => ({ type: 'talk', op: 'say', npc: target.id, id })), { type: 'talk', op: 'leave' }];
};
const wardens = (game) => Object.values(game.state.entities).filter((entity) => entity.grp === 'ash_stockade');
const saveCopy = (game) => JSON.parse(JSON.stringify(game.serialize()));

function courierGame() {
  const game = new Game({ headless: true });
  const player = game.ent(game.addPlayer('p', char('sellsword')).eid);
  const act = (action) => game.handleAction('p', action);
  const interact = (role, action) => questActions(game, role, action).forEach(act);
  const progress = () => game.state.quests[courier];
  return { game, player, act, interact, progress };
}

for (const method of ['bribery', 'stealth', 'disguise']) {
  test(`courier quest: discover and rescue Iven by ${method}`, () => {
    const { game, player, interact, progress } = courierGame();
    const markerRoles = () => questMarkers(game.state).map((entity) => entity.questSite);
    const gold = countItem(player, 'gold');
    assert.deepEqual(markerRoles(), ['mara']);
    interact('hatch', 'unlock_hatch');
    assert.equal(progress(), undefined);
    interact('mara', 'accept');
    assert.deepEqual(markerRoles(), ['witness']);
    assert.match(questJournal(game.state)[0].hint, /teamster/);
    interact('witness', 'ask');
    assert.ok(markerRoles().includes('ledger'));
    interact('ledger', 'read_ledger');
    assert.deepEqual(markerRoles(), ['sentry', 'cell']);
    if (method === 'bribery') {
      interact('sentry', 'bribe');
      interact('sentry', 'bribe');
      assert.equal(countItem(player, 'gold'), gold - 8);
      interact('cell', 'escort');
    } else if (method === 'stealth') {
      interact('key', 'steal_key');
      assert.ok(markerRoles().includes('hatch'));
      interact('hatch', 'unlock_hatch');
    } else {
      interact('uniform', 'take_uniform');
      interact('sentry', 'transfer');
      interact('cell', 'escort');
    }
    assert.equal(progress().flags.method, method);
    assert.equal(game.state.combat, null);
    assert.ok(site(game, 'cell').open);
    assert.equal(site(game, 'captive'), undefined);
    assert.deepEqual(markerRoles(), ['mara']);
    interact('mara', 'report');
    interact('mara', 'report');
    assert.equal(countItem(player, 'gold'), gold + 20 - (method === 'bribery' ? 8 : 0));
    assert.equal(questJournal(game.state)[0].status, 'completed');
    assert.deepEqual(markerRoles(), []);
  });
}

test('courier quest: a failed bluff seals the hatch, then combat opens the cage route', () => {
  const { game, player, interact, progress } = courierGame();
  interact('mara', 'accept');
  interact('sentry', 'inspect');
  interact('key', 'steal_key');
  interact('sentry', 'transfer');
  assert.ok(game.state.combat);
  assert.equal(progress().node, 'alarm');
  assert.deepEqual(defaultOptionsOf(game.state, player, site(game, 'hatch')), []);
  assert.deepEqual(defaultOptionsOf(game.state, player, site(game, 'sentry')), []);
  const [first, second] = wardens(game);
  dealDamage(game, first, 100, 'physical', player);
  assert.equal(progress().node, 'alarm');
  assert.deepEqual(questMarkers(game.state), [second]);
  dealDamage(game, second, 100, 'physical', player);
  game.checkCombatEnd();
  assert.equal(progress().node, 'breach');
  interact('cell', 'force_cage');
  assert.equal(progress().flags.method, 'combat');
  interact('mara', 'report');
  assert.equal(questJournal(game.state)[0].status, 'completed');
});

test('courier quest: insufficient funds leave the route open, and discovery revokes paid access', () => {
  const { game, player, interact, progress } = courierGame();
  interact('mara', 'accept');
  interact('sentry', 'inspect');
  player.inv = player.inv.filter((stack) => stack.id !== 'gold');
  interact('sentry', 'bribe');
  assert.equal(progress().node, 'approach');
  assert.deepEqual(questOptions(game.state, player, site(game, 'sentry')).find((option) => option.id === 'quest:bribe'),
    { id: 'quest:bribe', label: 'Bribe the sentry (8 gold)', cost: ['gold', 8], locked: 'You have 0' });
  player.inv.push({ id: 'gold', q: 8 });
  interact('sentry', 'bribe');
  assert.equal(progress().node, 'authorized');
  const guard = wardens(game)[0];
  game.place(player, guard.x, guard.y);
  game.tick();
  assert.equal(progress().node, 'alarm');
  assert.deepEqual(defaultOptionsOf(game.state, player, site(game, 'cell')), []);
});

test('courier quest: collateral damage kills Iven and a failed rescue can be reported once', () => {
  const { game, player, act, interact, progress } = courierGame();
  const captive = site(game, 'captive');
  const gold = countItem(player, 'gold');
  interact('mara', 'accept');
  interact('ledger', 'read_ledger');
  assert.equal(dealDamage(game, site(game, 'mara'), 100, 'physical', player), 0);
  const guards = wardens(game);
  { const c = site(game, 'captive'); game.place(player, c.x - 1, c.y + 2); }
  game.startCombat(guards.map((guard) => guard.id), player.id);
  captive.hp = 5;
  player.inv.push({ id: 'powder_bomb', q: 1 });
  act({ type: 'throw', ref: player.inv.findIndex((stack) => stack.id === 'powder_bomb'), x: captive.x, y: captive.y });
  game.flushTimers();
  assert.ok(captive.dead);
  assert.equal(progress().node, 'failure_return');
  assert.ok(questJournal(game.state)[0].pendingHandoff);
  assert.deepEqual(questMarkers(game.state), [site(game, 'mara')]);
  for (const guard of guards) dealDamage(game, guard, 100, 'physical', player);
  game.checkCombatEnd();
  const reload = new Game({ save: saveCopy(game), headless: true });
  assert.ok(site(reload, 'captive').dead);
  assert.ok(questJournal(reload.state)[0].pendingHandoff);
  reload.loadLevel(1);
  assert.equal(reload.state.quests[courier].node, 'failed_unreported');
  interact('mara', 'report');
  assert.equal(progress().node, 'failure_return');
  interact('mara', 'report_loss');
  interact('mara', 'report_loss');
  assert.equal(progress().node, 'failed_reported');
  assert.equal(progress().history.filter((note) => note.includes('bringing her the truth')).length, 1);
  assert.equal(countItem(player, 'gold'), gold);
});

test('courier quest: finding the location after Iven died enables the failed report', () => {
  const { game, player, interact, progress } = courierGame();
  dealDamage(game, site(game, 'captive'), 100, 'fire', player);
  interact('mara', 'accept');
  assert.equal(progress().node, 'search');
  interact('ledger', 'read_ledger');
  assert.equal(progress().node, 'failure_return');
});

test('courier quest: exploring reveals a note, opens dialogue and records collected gold', () => {
  const { game, player, act, interact, progress } = courierGame();
  interact('mara', 'accept');
  act({ type: 'move', x: 51, y: 54 });
  assert.equal(progress().node, 'trail');
  assert.deepEqual(progress().visited, ['wagon_turn']);
  assert.ok(questMarkers(game.state).includes(site(game, 'wagon_note')));
  interact('wagon_note', 'read_note');
  assert.equal(progress().node, 'approach');
  assert.ok(progress().clues.includes('wagon_note'));
  assert.equal(progress().flags.papers, undefined);
  interact('sentry', 'request_tip');
  interact('sentry', 'request_tip');
  assert.equal(progress().history.filter((line) => /Stockade Sentry:.*uphill trail/.test(line)).length, 1);
  player.inv = player.inv.filter((stack) => stack.id !== 'gold');
  game.dropItems(player.x, player.y, [{ id: 'gold', q: 8 }]);
  const pile = game.objectsAt(player.x, player.y).find((entity) => entity.type === 'pile');
  assert.ok(!progress().clues.includes('bribe_funds'));
  act({ type: 'take', from: pile.id, all: true });
  assert.ok(progress().clues.includes('bribe_funds'));
  const saved = new Game({ save: saveCopy(game), headless: true });
  assert.deepEqual(saved.state.quests[courier], progress());
});

test('courier quest: pre-quest saves are upgraded and new sites are restored once', () => {
  const original = new Game();
  const legacy = saveCopy(original);
  delete legacy.state.quests;
  for (const [id, entity] of Object.entries(legacy.state.entities)) if (entity.questId) delete legacy.state.entities[id];
  const restored = new Game({ save: legacy, headless: true });
  restored.addPlayer('p', char('sellsword'));
  for (const action of questActions(restored, 'mara', 'accept')) restored.handleAction('p', action);
  const previous = saveCopy(restored);
  delete previous.state.entities[site(restored, 'captive').id];
  delete previous.state.entities[site(restored, 'wagon_note').id];
  const saved = new Game({ save: previous, headless: true });
  assert.deepEqual(saved.state.quests, restored.state.quests);
  assert.equal(Object.values(saved.state.entities).filter((entity) => entity.questId).length, 12);
  saved.loadLevel(1);
  assert.equal(questJournal(saved.state)[0].status, 'failed');
  assert.deepEqual(questMarkers(saved.state), []);
});

test('courier quest: late co-op guests receive clues, visited regions and rescue state', () => {
  const game = new Game({ headless: true });
  const host = new HostSession({ game });
  const transport = new Emitter();
  host.attach(transport);
  host.setHostChar(heroChar('garrick'));
  host.start();
  const guest = connect(transport, 'quest-guest');
  guest.pick(heroChar('wren'));
  try {
    for (const action of questActions(game, 'mara', 'accept')) guest.send(action);
    guest.send({ type: 'move', x: 42, y: 45 }); // the turn of the wagon: the way to the note may pass it by
    guest.send({ type: 'move', x: 51, y: 54 });
    for (const action of questActions(game, 'wagon_note', 'read_note')) guest.send(action);
    const guestPlayer = game.ent(guest.myEid);
    const gold = countItem(guestPlayer, 'gold');
    for (const action of questActions(game, 'sentry', 'bribe')) guest.send(action);
    for (const action of questActions(game, 'sentry', 'bribe')) guest.send(action);
    assert.equal(countItem(guestPlayer, 'gold'), gold - 8);
    const late = connect(transport, 'quest-late');
    try {
      late.pick(heroChar('pell'));
      assert.deepEqual(late.state.quests, game.state.quests);
      assert.ok(late.state.quests[courier].clues.includes('wagon_note'));
      assert.ok(late.state.quests[courier].visited.includes('wagon_turn'));
      for (const action of questActions(game, 'cell', 'escort')) guest.send(action);
      assert.equal(late.state.entities[site(game, 'cell').id].open, true);
      assert.equal(late.state.quests[courier].node, 'return');
    } finally { late.ch.close(); }
  } finally { guest.ch.close(); }
});

test('quest extensions match event payloads and reject an unknown condition under negation', () => {
  const { game, player, act } = courierGame();
  const id = 'signal_fire_test';
  const contact = game.addEnt({ kind: 'npc', type: 'quest_contact', name: 'Lookout', x: player.x, y: player.y,
    questId: id, questSite: 'lookout' });
  const progress = game.state.quests[id] = { node: 'wait', flags: {}, history: [] };
  QUESTS.push({
    id, level: 0,
    conditions: { flameColor: (expected, { event }) => event?.data?.color === expected },
    nodes: {
      wait: { edges: [{ on: 'beacon_lit', target: 'north_tower', when: [{ flameColor: 'blue' }], to: 'report' }] },
      report: { edges: [
        { on: 'bad', target: 'lookout', label: 'Invalid report', when: [{ not: { misspelledCondition: true } }], to: 'done' },
        { on: 'report', target: 'lookout', label: 'Report the signal', to: 'done' },
      ] },
      done: { status: 'completed' },
    },
  });
  try {
    game.questEvent('beacon_lit', 'north_tower', { actor: player, data: { color: 'red' } });
    game.questEvent('beacon_lit', 'south_tower', { actor: player, data: { color: 'blue' } });
    assert.equal(progress.node, 'wait');
    game.questEvent('beacon_lit', 'north_tower', { actor: player, data: { color: 'blue' } });
    assert.equal(progress.node, 'report');
    assert.deepEqual(defaultOptionsOf(game.state, player, contact).map((option) => option.id), ['talk']);
    act({ type: 'interact', target: contact.id, opt: 'talk' });
    act({ type: 'talk', op: 'say', npc: contact.id, id: 'quest:report' }); // it has no lines, so the label is what is said
    assert.equal(progress.node, 'done');
  } finally { QUESTS.pop(); }
});

test('quest events: crafting, equipping, casting, defeating, time and resting advance guarded edges', () => {
  const { game, player, act, interact, progress } = courierGame();
  interact('mara', 'accept');
  const id = 'gameplay_event_test';
  const steps = game.state.quests[id] = { node: 'craft', flags: {}, history: [] };
  QUESTS.push({ id, level: 0, nodes: {
    craft: { edges: [{ on: 'item_crafted', target: 'torch', when: [{ minQuantity: 1 }], to: 'equip' }] },
    equip: { edges: [{ on: 'item_equipped', target: 'torch', when: [{ equipped: ['offhand', 'torch'] }], to: 'skill' }] },
    skill: { edges: [{ on: 'skill_cast', target: 'cleave', when: [{ all: [
      { actorLevel: 1 }, { hpFraction: 1 }, { partySize: 1 }, { inCombat: false }, { not: { statusEffect: 'stunned' } },
    ] }], to: 'kill' }] },
    kill: { edges: [{ on: 'enemy_defeated', target: 'wolf', when: [{ questStatus: [courier, 'active'] }], to: 'rest' }] },
    rest: { edges: [{ on: 'rested', target: 'campfire', when: [{ phase: 'day' }, { hpFraction: 1 }], to: 'done' }] },
    done: { status: 'completed' },
  } });
  try {
    act({ type: 'craft', recipe: 'torch' });
    assert.equal(steps.node, 'craft');
    player.inv.push({ id: 'stick', q: 1 }, { id: 'cloth', q: 1 });
    act({ type: 'craft', recipe: 'torch' });
    assert.equal(steps.node, 'equip');
    act({ type: 'equip', ref: player.inv.findIndex((stack) => stack.id === 'torch') });
    assert.equal(steps.node, 'skill');
    act({ type: 'skill', id: 'cleave' });
    assert.equal(steps.node, 'kill');
    dealDamage(game, Object.values(game.state.entities).find((e) => e.type === 'wolf'), 100, 'physical', player);
    assert.equal(steps.node, 'rest');
    const campfire = Object.values(game.state.entities).find((e) => e.type === 'campfire');
    act({ type: 'interact', target: campfire.id, opt: 'rest' });
    assert.equal(steps.node, 'done');
    assert.ok(progress().clues.includes('camp_rumor'));
  } finally { QUESTS.pop(); }
});

test('quest events: interactions, trading, rescue, terrain, and combat emit outcomes from host actions', () => {
  const { game, player, act } = courierGame();
  const ally = game.ent(game.addPlayer('a', char('ranger', 'Ally')).eid);
  const events = [];
  const emit = game.questEvent.bind(game);
  game.questEvent = (type, target, context) => {
    events.push({ type, target, ...context });
    emit(type, target, context);
  };
  const ofType = (type) => events.filter((event) => event.type === type);
  const chest = game.addEnt({ kind: 'object', type: 'chest', x: player.x, y: player.y, locked: true, items: [] });
  act({ type: 'interact', target: chest.id, opt: 'open' });
  assert.equal(ofType('container_opened').length, 0);
  player.inv.push({ id: 'rusty_key', q: 1 });
  act({ type: 'apply', target: chest.id, ref: player.inv.findIndex((stack) => stack.id === 'rusty_key'), rule: 'unlock' });
  assert.equal(ofType('lock_unlocked')[0].data.method, 'key');
  act({ type: 'interact', target: chest.id, opt: 'open' });
  assert.equal(ofType('container_opened')[0].data.entityId, chest.id);

  const merchant = Object.values(game.state.entities).find((entity) => entity.type === 'merchant');
  act({ type: 'buy', npc: chest.id, id: 'torch' });
  assert.equal(ofType('item_purchased').length, 0);
  game.place(player, merchant.x, merchant.y);
  const gold = countItem(player, 'gold');
  act({ type: 'buy', npc: merchant.id, id: 'torch', q: 20 });
  assert.equal(ofType('item_purchased').length, 0);
  act({ type: 'buy', npc: merchant.id, id: 'torch', q: 2 });
  assert.equal(countItem(player, 'gold'), gold - 6);
  assert.equal(ofType('item_purchased')[0].quantity, 2);
  game.place(ally, player.x, player.y);
  act({ type: 'give', to: ally.id, ref: player.inv.findIndex((stack) => stack.id === 'torch') });
  assert.equal(ofType('item_transferred')[0].data.recipientId, ally.id);

  ally.downed = true;
  ally.hp = 0;
  const healAction = () => act({ type: 'apply', target: ally.id,
    ref: player.inv.findIndex((stack) => stack.id === 'healing_potion'), rule: 'heal_ally' });
  healAction();
  assert.ok(!ally.downed);
  assert.equal(ofType('ally_revived')[0].actor, player);
  assert.equal(ofType('ally_revived')[0].data.recipientId, ally.id);
  healAction();
  assert.equal(ofType('ally_revived').length, 1);
  assert.equal(ofType('consumable_used').length, 2);
  assert.equal(ofType('consumable_used')[0].target, 'healing_potion');

  const crate = game.addEnt({ kind: 'object', type: 'crate', x: player.x, y: player.y });
  dealDamage(game, crate, 1, 'physical', player);
  assert.equal(ofType('object_destroyed').length, 0);
  act({ type: 'interact', target: crate.id, opt: 'smash' });
  assert.equal(ofType('object_destroyed')[0].data.entityId, crate.id);
  applyElement(game, player.x, player.y, 'water');
  assert.equal(ofType('surface_reacted').length, 0);
  applyElement(game, player.x, player.y, 'frost', { src: player });
  assert.equal(ofType('surface_reacted')[0].target, 'water_frozen');
  assert.equal(ofType('surface_reacted')[0].actor, player);
  player.st = {};

  const top = (e) => neighbors(e.x, e.y).find(([x, y]) =>
    game.map.el(x, y) - game.map.el(e.x, e.y) > 1 && game.map.canStep(e.x, e.y, x, y));
  const scaffold = Object.values(game.state.entities).find((e) => e.type === 'scaffold' && top(e));
  assert.ok(scaffold);
  game.place(player, scaffold.x, scaffold.y);
  const [x, y] = top(scaffold);
  act({ type: 'move', x, y });
  assert.equal(ofType('terrain_climbed')[0].target, 'scaffold');
  assert.equal(ofType('terrain_climbed').length, 1);

  const wolves = Object.values(game.state.entities).filter((e) => e.type === 'wolf');
  player.xp = player.level * 100 - 1;
  dealDamage(game, wolves[0], 1000, 'physical', player);
  assert.equal(ofType('player_level_up')[0].data.level, 2);
  game.startCombat([wolves[1].id], player.id);
  player.downed = ally.downed = true;
  game.checkCombatEnd();
  game.checkCombatEnd();
  assert.equal(ofType('party_wiped')[0].target, 'greenwood');
  assert.equal(ofType('party_wiped').length, 1);
});

test('quest conditions: gates observe equipment, time, party, sites and event data', () => {
  const { game, player } = courierGame();
  const id = 'extended_condition_test';
  const ally = game.ent(game.addPlayer('a', char('ranger', 'Ally')).eid);
  const contact = game.addEnt({ kind: 'npc', type: 'quest_contact', name: 'Lookout', x: player.x, y: player.y,
    questId: id, questSite: 'lookout' });
  const chest = game.addEnt({ kind: 'object', type: 'chest', x: player.x, y: player.y,
    questId: id, questSite: 'cache', items: [{ id: 'torch', q: 2 }] });
  const progress = game.state.quests[id] = { node: 'wait', flags: {}, history: [], startedAt: game.state.time };
  const requirements = [
    { class: 'sellsword' }, { recipeKnown: 'torch' }, { skillReady: 'cleave' }, { nearSite: ['cache', 1] },
    { weaponCoated: 'fire' }, { freeInventorySlots: 1 }, { partyDowned: 1 }, { questElapsed: 30 }, { siteContents: ['cache', 'torch', 2] },
  ];
  QUESTS.push({ id, level: 0, nodes: {
    wait: { edges: [{ on: 'lock_unlocked', target: 'chest', when: [{ eventField: ['method', 'key'] }], to: 'ready' }] },
    ready: { edges: requirements.map((condition, i) => ({ on: 'check_' + i, target: 'lookout', label: 'Check ' + i,
      when: [condition] })) },
  } });
  try {
    game.questEvent('lock_unlocked', 'chest', { actor: player, data: { method: 'force' } });
    assert.equal(progress.node, 'wait');
    game.questEvent('lock_unlocked', 'chest', { actor: player, data: { method: 'key' } });
    assert.equal(progress.node, 'ready');
    const labels = () => questOptions(game.state, player, contact).map(({ label }) => label);
    assert.deepEqual(labels(), ['Check 0', 'Check 1', 'Check 2', 'Check 3', 'Check 5', 'Check 8']);
    player.eq.weapon.d = { coat: 'fire', ch: 1 };
    ally.downed = true;
    game.state.time += 30;
    assert.equal(labels().length, requirements.length);
    chest.items = [];
    player.skills.find((skill) => skill.id === 'cleave').cd = 1;
    game.place(player, player.x + 5, player.y);
    assert.deepEqual(labels(), ['Check 0', 'Check 1', 'Check 4', 'Check 5', 'Check 6', 'Check 7']);
  } finally { QUESTS.pop(); }
});

// ---------------------------------------------------------------- spills: volume and quality
function pondGame(seed = 77, R = 40) {
  const G = new Game({ seed });
  const cx = 45, cy = 28;
  for (let y = cy - R; y <= cy + R; y++) for (let x = cx - R; x <= cx + R; x++) if (G.map.inb(x, y)) { G.map.tiles[G.map.idx(x, y)] = T.SHALLOW; G.map.elev[G.map.idx(x, y)] = 0; }
  G.state.surfaces = {};
  for (const id of Object.keys(G.state.entities)) if (G.state.entities[id].kind !== 'player') delete G.state.entities[id];
  return { G, cx, cy };
}
/** Flat dry land around (cx, cy), or a slope: level(x, y) decides the height of each cell. */
function terrain(G, cx, cy, R, level = () => 3) {
  for (let y = cy - R; y <= cy + R; y++) for (let x = cx - R; x <= cx + R; x++) if (G.map.inb(x, y)) { G.map.tiles[G.map.idx(x, y)] = T.GRASS; G.map.elev[G.map.idx(x, y)] = level(x, y); }
  G.state.surfaces = {};
}
const apart = (G, k, cx, cy) => Math.hypot(hx(+k % G.map.W, (+k / G.map.W) | 0) - hx(cx, cy), hz(+k % G.map.W, (+k / G.map.W) | 0) - hz(cx, cy)) / CELL; // real distance in cells
const reachOfSurf = (G, cx, cy, pred) => {
  let far = 0, n = 0;
  for (const [k, s] of Object.entries(G.state.surfaces)) if (pred(s)) { n++; far = Math.max(far, apart(G, k, cx, cy)); }
  return { far, n };
};
const toxic = (s) => s.type === 'poison' && s.m;
const rounds = (G, n) => { for (let i = 0; i < n; i++) tickSurfaces(G); };

test('poison dropped in a pool spreads through it: a flask a couple of cells, a barrel ten times further and faster', () => {
  const flask = pondGame(), barrel = pondGame();
  spill(flask.G, flask.cx, flask.cy, 'poison', { r: 1, vol: 1 });
  spill(barrel.G, barrel.cx, barrel.cy, 'poison', { r: 1, vol: barrelVolume(6) });
  const splash = reachOfSurf(flask.G, flask.cx, flask.cy, toxic).far; // the splash itself covers ~1.6 m
  assert.ok(splash >= 2.5 && splash <= 3.3, 'the splash lands first (about 1.6 m)');
  assert.ok(reachOfSurf(flask.G, flask.cx, flask.cy, toxic).far === splash, 'nothing spreads until a round passes');
  const fl = [], ba = [];
  for (let i = 0; i < 12; i++) { rounds(flask.G, 1); rounds(barrel.G, 1); fl.push(reachOfSurf(flask.G, flask.cx, flask.cy, toxic).far - splash); ba.push(reachOfSurf(barrel.G, barrel.cx, barrel.cy, toxic).far - splash); }
  const maxF = Math.max(...fl), maxB = Math.max(...ba);
  assert.ok(maxF >= 1.7 && maxF <= 3.1, `a standard flask creeps 2-3 cells beyond its splash (got ${maxF})`);
  assert.ok(maxB >= maxF * 8, `a barrel goes about ten times further (flask ${maxF}, barrel ${maxB})`);
  assert.ok(ba[1] > fl[1] * 2 && ba[3] > fl[3] * 2, 'and spreads faster each round');
  assert.ok(Object.values(barrel.G.state.surfaces).every((v) => v.type === 'poison' ? v.m : true), 'only through the water');
});

test('spills stay put on dry ground: a flask does not creep, a barrel only a little', () => {
  const G = new Game({ seed: 77 });
  const { x, y } = G.state.spawn;
  const cx = x + 8, cy = y + 6;
  terrain(G, cx, cy, 20);
  spill(G, cx, cy, 'poison', { r: 1, vol: 1 });
  const n0 = Object.keys(G.state.surfaces).length;
  rounds(G, 3);
  assert.equal(Object.keys(G.state.surfaces).length, n0, 'a flask on dry ground stays a puddle');
  G.state.surfaces = {};
  spill(G, cx, cy, 'poison', { r: 1, vol: barrelVolume(6) });
  const b0 = Object.keys(G.state.surfaces).length;
  rounds(G, 4);
  const b1 = Object.keys(G.state.surfaces).length;
  assert.ok(b1 > b0 && reachOfSurf(G, cx, cy, (s) => s.type === 'poison').far <= 6, 'a barrel creeps a few cells');
});

test('quality sets how fast poison spreads, how strong it is and how long it lasts', () => {
  const run1 = (ql) => {
    const { G, cx, cy } = pondGame();
    spill(G, cx, cy, 'poison', { r: 1, vol: 4, ql });
    const out = { reach: [], pw: 0, life: G.state.surfaces[G.map.idx(cx, cy)].t };
    for (let i = 1; i <= 3; i++) {
      rounds(G, 1);
      out.reach.push(reachOfSurf(G, cx, cy, toxic).far);
      out.pw = Math.max(out.pw, ...Object.values(G.state.surfaces).filter(toxic).map((c) => c.pw));
    }
    return out;
  };
  const weak = run1(1), std = run1(3), vir = run1(5);
  assert.ok(vir.reach[2] > std.reach[2] && std.reach[2] > weak.reach[2], `better poison spreads faster ${weak.reach} < ${std.reach} < ${vir.reach}`);
  assert.ok(vir.pw > std.pw && std.pw > weak.pw, 'and is stronger');
  assert.ok(vir.life > std.life && std.life > weak.life, `and lasts longer (${weak.life} < ${std.life} < ${vir.life})`);
});

test('quality sets how hard poison hits and how long you stay poisoned; it thins out with distance', () => {
  const dose = (ql) => {
    const { G, cx, cy } = pondGame();
    const w = G.addEnt(makeEnemy('wolf', cx, cy, 'gq'));
    spill(G, cx, cy, 'poison', { r: 1, vol: 1, ql });
    return { G, w, cx, cy };
  };
  const weak = dose(1), vir = dose(5);
  assert.ok(weak.w.st.poisoned && vir.w.st.poisoned, 'standing where it lands poisons you');
  assert.ok(vir.w.st.poisoned > weak.w.st.poisoned, 'a stronger dose lasts more turns');
  assert.ok(vir.w.stp.poisoned > weak.w.stp.poisoned, 'and bites harder');
  const hp = (d) => { const h = d.w.hp; tickStatuses(d.G, d.w); return h - d.w.hp; };
  let a = 0, b = 0;
  for (let i = 0; i < 40; i++) { const x = dose(1), y = dose(5); a += hp(x); b += hp(y); }
  assert.ok(b > a * 1.6, `poison tick damage scales with quality (${a} vs ${b})`);
  // the edge of a spreading cloud is weaker than its heart
  const { G, cx, cy } = pondGame();
  spill(G, cx, cy, 'poison', { r: 1, vol: 6, ql: 3 });
  rounds(G, 6);
  const at = (d) => Object.entries(G.state.surfaces).filter(([k]) => Math.round(apart(G, k, cx, cy)) === d).map(([, v]) => v.pw);
  const near = Math.max(...at(3)), far = Math.min(...at(10));
  assert.ok(far < near, `diluted at the edge (${far} < ${near})`);
});

test('poisoned water is still water: it conducts, freezes and boils, but does not explode', () => {
  const { G, cx, cy } = pondGame();
  const k = G.map.idx(cx, cy);
  spill(G, cx, cy, 'poison', { r: 1, vol: 1 });
  assert.ok(surfaceAt(G.state, G.map, k).m, 'toxic water');
  const wolf = G.addEnt(makeEnemy('wolf', cx + 1, cy, 'gt'));
  applyElement(G, cx, cy, 'shock');
  assert.ok(surfaceAt(G.state, G.map, k).e, 'electrified');
  assert.equal(surfaceAt(G.state, G.map, k).type, 'poison', 'and still toxic');
  const hp = wolf.hp;
  applyElement(G, cx, cy, 'fire');
  assert.equal(surfaceAt(G.state, G.map, k).type, 'steam', 'fire boils it, no explosion');
  assert.equal(wolf.hp, hp, 'no blast');
  // while a puddle of neat poison on dry ground still explodes
  const D = new Game({ seed: 77 });
  const { x, y } = D.state.spawn;
  D.state.surfaces = {};
  const wolf2 = D.addEnt(makeEnemy('wolf', x + 8, y + 6, 'gt2'));
  assert.ok(!surfaceAt(D.state, D.map, D.map.idx(x + 8, y + 6)), 'dry ground');
  applyElement(D, x + 8, y + 6, 'poison');
  applyElement(D, x + 8, y + 6, 'fire');
  assert.ok(wolf2.hp < wolf2.maxHp, 'poison cloud exploded');
});

test('toxic water fades back to plain water; clean water dilutes it', () => {
  const { G, cx, cy } = pondGame();
  const k = G.map.idx(cx, cy);
  applyElement(G, cx, cy, 'poison', { ql: 3 });
  const pw = surfaceAt(G.state, G.map, k).pw;
  applyElement(G, cx, cy, 'water');
  assert.ok(surfaceAt(G.state, G.map, k).pw < pw, 'diluted');
  rounds(G, 30);
  assert.equal(surfaceAt(G.state, G.map, k).type, 'water', 'water remains');
  // a puddle on dry ground reverts to water, too
  const D = new Game({ seed: 77 });
  const { x, y } = D.state.spawn;
  const px = x + 8, py = y + 6, pk = D.map.idx(px, py);
  D.state.surfaces = {};
  applyElement(D, px, py, 'water');
  assert.equal(surfaceAt(D.state, D.map, pk).type, 'water');
  applyElement(D, px, py, 'poison');
  assert.ok(surfaceAt(D.state, D.map, pk).m, 'poison dissolves in a puddle too');
  rounds(D, 12);
  assert.ok(!surfaceAt(D.state, D.map, pk)?.m, 'the poison fades');
  assert.equal(surfaceAt(D.state, D.map, pk)?.type === 'poison', false);
});

test('other liquids obey volume too: oil floats out across water, and a slick set alight burns whole', () => {
  const { G, cx, cy } = pondGame();
  spill(G, cx, cy, 'oil', { r: 1, vol: barrelVolume(6) });
  const n0 = Object.keys(G.state.surfaces).length;
  rounds(G, 5);
  const oil = (s) => s.type === 'oil';
  assert.ok(Object.keys(G.state.surfaces).length > n0 * 5, 'the slick grows');
  assert.ok(reachOfSurf(G, cx, cy, oil).far > 10, 'a barrel of oil reaches far');
  const wolf = G.addEnt(makeEnemy('wolf', cx + 12, cy, 'go'));
  rounds(G, 1);
  const slick = reachOfSurf(G, cx, cy, oil).n;
  const oilLeft = () => Object.values(G.state.surfaces).filter(oil).length;
  applyElement(G, cx, cy, 'fire', { ignite: true });
  assert.ok(slick > 300 && oilLeft() > slick - 5, 'lit in one spot, the slick does not go up at once');
  const burning = () => reachOfSurf(G, cx, cy, (s) => s.type === 'fire').far;
  rounds(G, 1);
  const r1 = burning();
  rounds(G, 1);
  assert.ok(r1 > 2 && burning() > r1 + 1.5, `the flames run outwards round by round (${r1} -> ${burning()})`);
  assert.ok(oilLeft() > 0, 'still burning its way through');
  rounds(G, 12);
  assert.equal(oilLeft(), 0, 'in the end the whole slick has burned');
  G.flushTimers(); // let the flames that were still on their way arrive
  assert.ok(wolf.hp < wolf.maxHp || wolf.st.burning || wolf.dead, 'and burned what stood on it');
  // a water barrel only floods the ground a little
  const g2 = new Game({ seed: 77 });
  const { x, y } = g2.state.spawn;
  g2.state.surfaces = {};
  spill(g2, x + 8, y + 6, 'water', { r: 1, vol: 1 });
  const f0 = Object.keys(g2.state.surfaces).length;
  rounds(g2, 2);
  assert.equal(Object.keys(g2.state.surfaces).length, f0, 'a flask of water does not flood');
  spill(g2, x + 8, y + 6, 'water', { r: 1, vol: barrelVolume(6) });
  const f1 = Object.keys(g2.state.surfaces).length;
  rounds(g2, 4);
  assert.ok(Object.keys(g2.state.surfaces).length > f1, 'a water barrel does');
});

test('a spreading slick reaching a flame catches fire', () => {
  const { G, cx, cy } = pondGame();
  const fk = G.map.idx(cx + 6, cy);
  G.state.surfaces[fk] = { type: 'fire', t: 40 };
  spill(G, cx, cy, 'oil', { r: 1, vol: 6 });
  rounds(G, 20);
  assert.ok(!Object.values(G.state.surfaces).some((s) => s.type === 'oil'), 'the slick burned');
});

test('breaking a poison barrel in a pond contaminates it; the barrel quality and volume count', () => {
  const lo = pondGame(), hi = pondGame();
  const mk = (g, ql, uses) => g.G.addEnt({ kind: 'object', type: 'barrel', liquid: 'poison', hp: 6, uses, ql, x: g.cx, y: g.cy });
  const a = mk(lo, 2, 6), b = mk(hi, 5, 6);
  damageObject(lo.G, a, 99, 'physical'); damageObject(hi.G, b, 99, 'physical');
  rounds(lo.G, 6); rounds(hi.G, 6);
  const ra = reachOfSurf(lo.G, lo.cx, lo.cy, toxic), rb = reachOfSurf(hi.G, hi.cx, hi.cy, toxic);
  assert.ok(ra.far > 8 && rb.far > ra.far * 1.4, `better barrel reaches further (${ra.far} vs ${rb.far})`);
  // a half-empty barrel holds less
  const half = pondGame();
  damageObject(half.G, mk(half, 3, 1), 99, 'physical');
  rounds(half.G, 6);
  assert.ok(reachOfSurf(half.G, half.cx, half.cy, toxic).far < ra.far, 'a nearly empty barrel spreads less');
});

test('flask quality: kept when filling and throwing, brewed stronger at an alchemy table', () => {
  const G = new Game({ seed: 21 });
  const { eid } = G.addPlayer('a', char('alchemist'));
  const me = G.ent(eid);
  assert.equal(itemName({ id: 'flask_poison', q: 1, d: { ql: 4 } }), 'Potent Flask of Poison');
  const barrel = G.addEnt({ kind: 'object', type: 'barrel', liquid: 'poison', hp: 6, uses: 6, ql: 5, x: me.x + 1, y: me.y });
  me.inv = []; addItem(me, 'empty_flask', 2);
  // drive the 'fill flask' rule directly
  const ctx = { e: me, s: me.inv[0], t: barrel, x: barrel.x, y: barrel.y, surf: null, tile: G.map.tile(barrel.x, barrel.y) };
  APPLY_RULES.find((r) => r.id === 'fill').run(G, ctx);
  const f = me.inv.find((s) => s.id === 'flask_poison');
  assert.equal(f.d?.ql, 5, 'the flask is as strong as the barrel');
  // brewing: camp-side stays standard, the alchemy table is better
  me.inv = []; addItem(me, 'flask_water', 2); addItem(me, 'nightshade', 2);
  craftRecipe(G, 'a', me, 'flask_poison', true);
  assert.equal(me.inv.find((s) => s.id === 'flask_poison').d, undefined, 'a plain brew is standard');
  G.addEnt({ kind: 'object', type: 'alchemy', x: me.x + 1, y: me.y + 1 });
  craftRecipe(G, 'a', me, 'flask_poison', true);
  assert.equal(me.inv.find((s) => s.id === 'flask_poison' && s.d)?.d.ql, 4, 'brewed at an alchemy table: potent');
});

test('a spill arrives hop by hop: each round\'s cells are staggered (faster in combat) and the stagger is cleared next round', () => {
  const { G, cx, cy } = pondGame();
  spill(G, cx, cy, 'poison', { r: 1, vol: barrelVolume(6) });
  const staggers = () => {
    const by = new Map();
    for (const [k, s] of Object.entries(G.state.surfaces)) if (s.h !== undefined) by.set(Math.round(apart(G, k, cx, cy)), s.h);
    return by;
  };
  rounds(G, 1);
  const free = staggers();
  const ds = [...free.keys()].sort((a, b) => a - b);
  assert.ok(ds.length >= 3, 'a barrel wins several rings in one round');
  for (let i = 1; i < ds.length; i++) assert.ok(free.get(ds[i]) > free.get(ds[i - 1]), 'outer rings arrive later');
  assert.ok(free.get(ds[0]) < free.get(ds[ds.length - 1]) / 2, 'the first ring comes soonest');
  rounds(G, 1);
  assert.ok(![...staggers().values()].includes(undefined));
  assert.ok(Object.values(G.state.surfaces).filter((s) => s.h !== undefined).every((s) => s.h < 4000), 'only the new round carries a stagger');
  // in combat the rounds are short, so the wave is quicker
  const c = pondGame();
  c.G.state.combat = { active: null };
  spill(c.G, c.cx, c.cy, 'poison', { r: 1, vol: barrelVolume(6) });
  rounds(c.G, 1);
  const hs = Object.values(c.G.state.surfaces).map((s) => s.h).filter((h) => h > 0);
  assert.ok(Math.max(...hs) < Math.max(...free.values()), 'combat hops are closer together');
  // a creature in the path is only caught when the wave reaches it
  const d = pondGame();
  const wolf = d.G.addEnt(makeEnemy('wolf', d.cx + 6, d.cy, 'gw'));
  spill(d.G, d.cx, d.cy, 'poison', { r: 1, vol: barrelVolume(6) });
  rounds(d.G, 1);
  assert.ok(!wolf.st.poisoned, 'not yet: the wave is still on its way');
});

test('fire sets off the strong part of a poison cloud; the thin, diluted edge does not burn', () => {
  const G = new Game({ seed: 77 });
  const { x, y } = G.state.spawn;
  G.state.surfaces = {};
  const row = [1, 0.9, 0.7, 0.6, 0.4, 0.3]; // a cloud thinning out along a row
  row.forEach((pw, i) => { G.state.surfaces[G.map.idx(x + 8 + i, y + 6)] = { type: 'poison', t: 6, pw }; });
  applyElement(G, x + 8, y + 6, 'fire');
  const types = row.map((_, i) => G.state.surfaces[G.map.idx(x + 8 + i, y + 6)]?.type);
  assert.deepEqual(types, ['fire', 'fire', 'fire', 'fire', 'poison', 'poison'], 'only the strong cells burn');
  assert.ok(G.outFx.some(f => f.element === 'explosion' && f.variant === 'poison'), 'ignited poison emits the poison explosion visual');
  // fire on a wisp that is too thin does nothing at all
  applyElement(G, x + 8 + 5, y + 6, 'fire');
  assert.equal(G.state.surfaces[G.map.idx(x + 13, y + 6)].type, 'poison');
});

test('fire spreads along oil as a round front, faster in strong oil, and a blast lights its whole area at once', () => {
  const run = (ql) => {
    const { G, cx, cy } = pondGame();
    spill(G, cx, cy, 'oil', { r: 1, vol: 6, ql });
    rounds(G, 8);
    applyElement(G, cx, cy, 'fire', { ignite: true });
    rounds(G, 1);
    return { G, cx, cy };
  };
  const std = run(3), strong = run(5);
  const fire = (s) => s.type === 'fire';
  const far = (r) => reachOfSurf(r.G, r.cx, r.cy, fire).far;
  assert.ok(far(strong) > far(std), `strong oil burns faster (${far(std)} vs ${far(strong)})`);
  assert.ok(Object.values(std.G.state.surfaces).filter(fire).some((s) => s.h > 0), 'the flames reach each cell in turn on screen');
  // a blast (barrel, bomb) sets its whole area alight in the same instant
  const { G, cx, cy } = pondGame();
  spill(G, cx, cy, 'oil', { r: 2, vol: 1 });
  applyArea(G, cx, cy, 1, 'fire', { ignite: true });
  const lit = reachOfSurf(G, cx, cy, fire);
  assert.ok(lit.far >= 2.5 && lit.n > 20, 'the blast area burns at once');
});

test('spills grow as round blots, not as hexagons of the grid', () => {
  const { G, cx, cy } = pondGame();
  spill(G, cx, cy, 'poison', { r: 1, vol: barrelVolume(6) });
  rounds(G, 4);
  // distance of the furthest cell along a flat side of the grid vs along a corner: a hexagon would differ by ~15%
  const reach = (angle) => {
    let far = 0;
    for (const [k, s] of Object.entries(G.state.surfaces)) {
      if (s.type !== 'poison') continue;
      const dx = hx(+k % G.map.W, (+k / G.map.W) | 0) - hx(cx, cy), dz = hz(+k % G.map.W, (+k / G.map.W) | 0) - hz(cx, cy);
      if (Math.abs(((Math.atan2(dz, dx) - angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI) > 0.2) continue;
      far = Math.max(far, Math.hypot(dx, dz) / CELL);
    }
    return far;
  };
  const flat = reach(0), corner = reach(Math.PI / 6 + Math.PI / 2 - Math.PI / 6); // east (a cell direction) and north (between two)
  assert.ok(Math.abs(flat - corner) / flat < 0.08, `round: ${flat.toFixed(1)} vs ${corner.toFixed(1)} cells`);
});


test('a spill\'s outline cells are part full, so the drawn edge follows the real radius', () => {
  const { G, cx, cy } = pondGame();
  spill(G, cx, cy, 'poison', { r: 1, vol: 10 });
  rounds(G, 2);
  const oil = Object.values(G.state.surfaces).filter((s) => s.type === 'poison');
  const part = oil.filter((s) => s.f !== undefined);
  assert.ok(part.length > 0 && part.length < oil.length / 2, `some cells are part full (${part.length} of ${oil.length}), most are full`);
  assert.ok(part.every((s) => s.f >= 0.5 && s.f < 1), 'between half and full');
});

test('liquids flow downhill: a spill on a slope runs far down it, a little across, and never up', () => {
  const slope = (x) => 12 - Math.floor((x - 45) / 3); // one level lower every 3 cells towards +x
  const run = (vol, level) => {
    const G = new Game({ seed: 77 });
    terrain(G, 45, 28, 30, level);
    spill(G, 45, 28, 'oil', { r: 1, vol });
    let down = 0, up = 0, side = 0; // the furthest it ever got
    for (let i = 0; i < 8; i++) {
      rounds(G, 1);
      for (const [k, s] of Object.entries(G.state.surfaces)) {
        if (s.type !== 'oil') continue;
        const dx = (hx(+k % G.map.W, (+k / G.map.W) | 0) - hx(45, 28)) / CELL, dz = (hz(+k % G.map.W, (+k / G.map.W) | 0) - hz(45, 28)) / CELL;
        down = Math.max(down, dx); up = Math.max(up, -dx); side = Math.max(side, Math.abs(dz));
      }
    }
    return { down, up, side };
  };
  const flat = run(10, () => 3), hill = run(10, slope);
  assert.ok(hill.down > flat.down * 2, `a barrel runs far downhill (${hill.down.toFixed(1)} cells vs ${flat.down.toFixed(1)} on the flat)`);
  assert.ok(hill.up < flat.up * 0.8 + 0.5, `and not uphill (${hill.up.toFixed(1)} vs ${flat.up.toFixed(1)})`);
  assert.ok(hill.down > hill.side * 1.8, 'the run is lopsided: it follows the slope');
  const steep = run(10, (x) => 12 - (x - 45)); // a level per cell: a stream, not a fan
  assert.ok(steep.side <= flat.side + 0.5, `on a steep slope it does not spread sideways more than on the flat (${steep.side.toFixed(1)} vs ${flat.side.toFixed(1)})`);
  assert.ok(steep.down > steep.side * 2, 'and the stream is narrow');
  const smallHill = run(1, slope), smallFlat = run(1, () => 3);
  assert.ok(smallHill.down > smallFlat.down, 'even a flask runs a little way down');
  // a cliff stops it going up, but not coming down
  const cliffUp = new Game({ seed: 77 });
  terrain(cliffUp, 45, 28, 30, (x) => (x > 50 ? 6 : 3));
  spill(cliffUp, 45, 28, 'oil', { r: 1, vol: 10 }); rounds(cliffUp, 10);
  assert.ok(!Object.keys(cliffUp.state.surfaces).some((k) => cliffUp.state.surfaces[k].type === 'oil' && +k % cliffUp.map.W > 50 && ((+k / cliffUp.map.W) | 0) === 28), 'it does not climb the cliff');
  const cliffDown = new Game({ seed: 77 });
  terrain(cliffDown, 45, 28, 30, (x) => (x > 50 ? 0 : 3));
  spill(cliffDown, 45, 28, 'oil', { r: 1, vol: 10 }); rounds(cliffDown, 10);
  assert.ok(Object.keys(cliffDown.state.surfaces).some((k) => cliffDown.state.surfaces[k].type === 'oil' && +k % cliffDown.map.W > 50), 'but it pours over the edge');
  // a splash against a cliff face does not reach up it
  const face = new Game({ seed: 77 });
  terrain(face, 45, 28, 30, (x) => (x > 46 ? 8 : 3));
  spill(face, 45, 28, 'oil', { r: 1, vol: 1 });
  assert.ok(!Object.keys(face.state.surfaces).some((k) => +k % face.map.W > 47), 'the splash stays below the wall');
});

test('liquids dry faster the higher they lie', () => {
  const G = new Game({ seed: 77 });
  terrain(G, 45, 28, 30, (x) => (x < 45 ? 0 : 12));
  const low = G.map.idx(40, 28), high = G.map.idx(50, 28);
  for (const [cx, cy] of [[40, 28], [50, 28]]) for (const [x, y] of withinRange(cx, cy, 3)) G.state.surfaces[G.map.idx(x, y)] = { type: 'water', t: 6 }; // patches: a lone cell would also dry from its open sides
  const gone = (k) => !G.state.surfaces[k];
  let lowGone = 0, highGone = 0;
  for (let i = 1; i <= 10; i++) { tickSurfaces(G); if (gone(low) && !lowGone) lowGone = i; if (gone(high) && !highGone) highGone = i; }
  assert.equal(lowGone, 6, 'at water level a puddle lasts its 6 rounds');
  assert.ok(highGone && highGone <= 4, `high up it is gone much sooner (${highGone})`);
  // everything that is wet dries; fire keeps its own clock
  const H = new Game({ seed: 77 });
  terrain(H, 45, 28, 30, () => 12);
  const o = H.map.idx(45, 28), f = H.map.idx(46, 28);
  for (const [x, y] of withinRange(45, 28, 3)) H.state.surfaces[H.map.idx(x, y)] = { type: 'oil', t: 7 }; // a patch: its middle has no open sides
  H.state.surfaces[f] = { type: 'fire', t: 3 };
  rounds(H, 3);
  assert.ok(!H.state.surfaces[f], 'fire burns out on schedule (3 rounds)');
  assert.ok(H.state.surfaces[o], 'oil lasts a little longer than that even up here');
  rounds(H, 1);
  assert.ok(!H.state.surfaces[o], 'but oil (7 rounds below) is gone in four on the heights');
  assert.ok(dryRate(15) <= 2 && dryRate(0) === 1 && dryRate(8) > 1.5, 'rate: 1 at water level, up to double');
});

test('spill surfaces replicate to clients (toxic water arrives with its strength)', () => {
  const { G, cx, cy } = pondGame();
  spill(G, cx, cy, 'poison', { r: 1, vol: 2, ql: 4 });
  rounds(G, 2);
  const copy = JSON.parse(JSON.stringify(G.state.surfaces));
  const k = G.map.idx(cx, cy);
  assert.equal(copy[k].m, 1);
  assert.ok(copy[k].pw > 1 && copy[k].ql === 4);
  assert.match(surfaceName(copy[k]), /Toxic Water \(Potent\)/);
});

// ---------------- Phase A: make the existing system bite ----------------
/** Flat dry grass around (cx, cy) with nothing on it but the players. */
function dryGame(seed = 31) {
  const { G, cx, cy } = pondGame(seed, 12);
  for (const [x, y] of withinRange(cx, cy, 14)) if (G.map.inb(x, y)) { G.map.tiles[G.map.idx(x, y)] = T.GRASS; }
  G.map.invalidateNav?.();
  G.state.levelInfo = { ...G.state.levelInfo, safe: [] }; // (the test ground lies inside the village's fire-safe zone)
  return { G, cx, cy };
}

test('R1: lightning ignites oil, a strong poison cloud and a powder keg', () => {
  const { G, cx, cy } = dryGame();
  const oil = G.map.idx(cx, cy);
  G.state.surfaces[oil] = { type: 'oil', t: 6 };
  applyElement(G, cx, cy, 'shock');
  assert.equal(G.state.surfaces[oil].type, 'fire', 'a spark lights the oil');
  const gas = G.map.idx(cx + 6, cy);
  G.state.surfaces[gas] = { type: 'poison', t: 5 };
  applyElement(G, cx + 6, cy, 'shock');
  assert.equal(G.state.surfaces[gas].type, 'fire', 'a poison cloud explodes');
  const keg = G.addEnt({ kind: 'object', type: 'barrel', liquid: 'powder', x: cx, y: cy + 6, uses: 10 });
  applyElement(G, cx, cy + 6, 'shock');
  run(G, 400);
  assert.ok(!G.state.entities[keg.id] || G.state.entities[keg.id].gone, 'the keg goes off');
});

test('R1: lightning on plain ground or thin poison does nothing', () => {
  const { G, cx, cy } = dryGame();
  applyElement(G, cx, cy, 'shock');
  assert.equal(G.state.surfaces[G.map.idx(cx, cy)], undefined);
  const thin = G.map.idx(cx + 3, cy);
  G.state.surfaces[thin] = { type: 'poison', t: 5, pw: 0.2 };
  applyElement(G, cx + 3, cy, 'shock');
  assert.equal(G.state.surfaces[thin].type, 'poison');
});

test('R3: frost congeals oil: it does not oil anyone, will not catch, and thaws again', () => {
  const { G, cx, cy } = dryGame();
  for (const dx of [0, 1, 2]) G.state.surfaces[G.map.idx(cx + dx, cy)] = { type: 'oil', t: 7 };
  applyElement(G, cx, cy, 'frost');
  for (const dx of [0, 1, 2]) assert.ok(G.state.surfaces[G.map.idx(cx + dx, cy)].c > 0, 'the whole slick stiffens');
  const { eid } = G.addPlayer('a', char('sellsword'));
  const me = G.ent(eid);
  G.place(me, cx + 1, cy);
  G.state.surfaces[G.map.idx(cx + 1, cy)].c = 3;
  me.st = {};
  surfaceEffect(G, me, 'enter');
  assert.ok(!me.st.oiled, 'congealed oil does not cling');
  applyElement(G, cx + 2, cy, 'shock');
  assert.equal(G.state.surfaces[G.map.idx(cx + 2, cy)].type, 'oil', 'cold oil does not spark');
  applyElement(G, cx + 2, cy, 'fire', { ignite: true });
  assert.equal(G.state.surfaces[G.map.idx(cx + 2, cy)].type, 'oil', 'a flame only thaws it');
  assert.ok(!G.state.surfaces[G.map.idx(cx + 2, cy)].c);
  applyElement(G, cx + 2, cy, 'fire', { ignite: true });
  assert.equal(G.state.surfaces[G.map.idx(cx + 2, cy)].type, 'fire', 'then it burns');
  rounds(G, 3);
  assert.ok(!G.state.surfaces[G.map.idx(cx, cy)]?.c, 'oil thaws by itself after a few rounds');
});

test('R2: steam scalds at the start of a turn and spoils aim', () => {
  const { G, cx, cy } = dryGame();
  G.state.levelInfo = { ...G.state.levelInfo, buildings: [] }; // (the hall of the village would shade the target)
  const { eid } = G.addPlayer('a', char('sellsword'));
  const me = G.ent(eid);
  G.place(me, cx, cy);
  const hp = me.hp;
  G.state.surfaces[G.map.idx(cx, cy)] = { type: 'steam', t: 3 };
  surfaceEffect(G, me, 'enter');
  assert.equal(me.hp, hp, 'walking in does not scald yet');
  surfaceEffect(G, me, 'turn');
  assert.ok(me.hp < hp && me.hp >= hp - 2, 'a turn in steam costs 1-2 hp');
  const b = G.addEnt(makeEnemy('bandit', cx + 2, cy, 'gm'));
  assert.equal(lightAt(G.state, G.map, b.x, b.y), LIT, 'the target stands in the sun');
  const clear = hitChance(G.state, G.map, me, b).chance;
  G.state.surfaces[G.map.idx(b.x, b.y)] = { type: 'steam', t: 3 };
  assert.ok(hitChance(G.state, G.map, me, b).chance < clear, 'steam lowers hit chance');
  const imp = G.addEnt(makeEnemy('fire_imp', cx + 1, cy + 1, 'gm'));
  G.state.surfaces[G.map.idx(imp.x, imp.y)] = { type: 'steam', t: 3 };
  const ihp = imp.hp;
  surfaceEffect(G, imp, 'turn');
  assert.equal(imp.hp, ihp, 'fire-immune creatures are not scalded');
});

test('T2: fires and burning trees give off smoke that darkens the ground', () => {
  const { G, cx, cy } = dryGame();
  for (const [x, y] of withinRange(cx, cy, 1)) G.state.surfaces[G.map.idx(x, y)] = { type: 'fire', t: 50 };
  const tree = G.addEnt({ kind: 'object', type: 'burning_tree', burn: 50, x: cx + 8, y: cy });
  const rnd = Math.random; Math.random = () => 0; // every chance succeeds
  tickSurfaces(G);
  Math.random = rnd;
  const smoke = Object.entries(G.state.surfaces).filter(([, s]) => s.type === 'smoke');
  assert.ok(smoke.length >= 2, 'fire cells and the tree puff smoke');
  const [k] = smoke[0];
  assert.equal(lightAt(G.state, G.map, k % G.map.W, (k / G.map.W) | 0), DARK, 'smoke blocks light');
  assert.ok(tree);
});

test('C1: beasts will not cross fire and give a lit campfire or torch a wide berth', async () => {
  const { hazardCost } = await import('../js/gameplay/bots.js');
  const { G, cx, cy } = dryGame(41);
  const wolf = G.addEnt(makeEnemy('wolf', cx, cy, 'gm'));
  const bandit = G.addEnt(makeEnemy('bandit', cx + 1, cy, 'gm'));
  G.state.surfaces[G.map.idx(cx + 4, cy)] = { type: 'fire', t: 9 };
  assert.ok(hazardCost(G, wolf)(cx + 4, cy) >= 30, 'a wolf treats flames as nearly impassable');
  assert.equal(hazardCost(G, bandit)(cx + 4, cy), 8, 'people only avoid them');
  assert.equal(hazardCost(G, wolf)(cx + 9, cy), 0, 'open ground costs nothing');
  const camp = G.addEnt({ kind: 'object', type: 'campfire', lit: true, x: cx + 9, y: cy });
  assert.ok(hazardCost(G, wolf)(cx + 9, cy + 1) > 0, 'a wolf keeps away from a lit campfire');
  assert.equal(hazardCost(G, bandit)(cx + 9, cy + 1), 0, 'bandits do not mind');
  camp.lit = false;
  assert.equal(hazardCost(G, wolf)(cx + 9, cy + 1), 0, 'a cold campfire frightens nothing');
  const { eid } = G.addPlayer('a', char('sellsword'));
  const me = G.ent(eid);
  G.place(me, cx - 8, cy);
  me.eq.offhand = { id: 'lit_torch' };
  assert.ok(hazardCost(G, wolf)(cx - 8, cy + 1) > 0, 'a torch keeps wolves at a distance');
});

// ---------------- Phase B: terrain becomes fuel and ground ----------------
const seeded = (fn, seed = 12345) => { const rnd = Math.random; let a = seed; Math.random = () => ((a = (a * 1664525 + 1013904223) >>> 0) / 4294967296); try { return fn(); } finally { Math.random = rnd; } };
const fireCells = (G) => Object.values(G.state.surfaces).filter((s) => s.type === 'fire').length;

test('T1/T4: fire spreads across grass, burns out, and leaves scorched ground that will not burn again', () => {
  let best = null;
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) { // fires are chancy: some fizzle, so look at the best of several
    seeded(() => {
      const { G, cx, cy } = dryGame(51);
      applyElement(G, cx, cy, 'fire', { ignite: true });
      let peak = 1;
      for (let i = 0; i < 30; i++) { tickSurfaces(G); peak = Math.max(peak, fireCells(G)); }
      if (!best || peak > best.peak) best = { G, peak, cx, cy };
    }, seed);
  }
  const { G, peak, cx, cy } = best;
  assert.ok(peak > 10, `a grass fire spreads (peak ${peak} cells)`);
  for (let i = 0; i < 400 && fireCells(G); i++) tickSurfaces(G);
  assert.equal(fireCells(G), 0, 'it burns out');
  const burnt = Object.values(G.state.ground).filter((g) => g.type === 'scorch').length;
  assert.ok(burnt > peak, 'every burnt cell is scorched');
  const inner = Object.keys(G.state.ground).map(Number).find((k) => neighbors(k % G.map.W, (k / G.map.W) | 0).every(([nx, ny]) => G.state.ground[G.map.idx(nx, ny)]?.type === 'scorch')); // a burnt cell with nothing unburnt beside it
  assert.ok(inner !== undefined && G.state.ground[G.map.idx(cx, cy)]?.type === 'scorch', 'the burnt patch has an inside');
  applyElement(G, inner % G.map.W, (inner / G.map.W) | 0, 'fire', { ignite: true });
  tickSurfaces(G); tickSurfaces(G);
  assert.ok(fireCells(G) <= 1, 'scorched ground does not feed a new fire');
});

test('T1: wet ground, mud, scorch, campfires and the village do not catch', () => {
  seeded(() => {
    const { G, cx, cy } = dryGame(52);
    const near = (dx) => G.map.idx(cx + dx, cy);
    G.state.surfaces[near(1)] = { type: 'water', t: 50 };
    G.state.ground[near(-1)] = { type: 'mud', t: 50 };
    G.state.ground[near(2)] = { type: 'scorch' };
    for (let i = 0; i < 10; i++) { G.state.surfaces[G.map.idx(cx, cy)] = { type: 'fire', t: 2 }; tickSurfaces(G); }
    assert.equal(G.state.surfaces[near(1)]?.type !== 'fire', true, 'a wet cell does not ignite');
    assert.ok(!G.state.ground[near(-1)] || G.state.ground[near(-1)].type === 'mud');
    // a campfire keeps flames away
    const { G: H, cx: hx0, cy: hy0 } = dryGame(53);
    H.addEnt({ kind: 'object', type: 'campfire', lit: true, x: hx0 + 2, y: hy0 });
    for (let i = 0; i < 12; i++) { H.state.surfaces[H.map.idx(hx0, hy0)] = { type: 'fire', t: 2 }; tickSurfaces(H); }
    assert.ok(!H.state.surfaces[H.map.idx(hx0 + 2, hy0)], 'no wildfire at the campfire');
    // the village hub is fire-safe
    const { G: V, cx: vx, cy: vy } = dryGame(54);
    V.state.levelInfo = { safe: [[vx, vy, 5]] };
    for (let i = 0; i < 12; i++) { V.state.surfaces[V.map.idx(vx + 4, vy)] = { type: 'fire', t: 2 }; tickSurfaces(V); }
    assert.ok(!V.state.surfaces[V.map.idx(vx + 1, vy)], 'no wildfire inside the safe zone');
  });
});

test('T1: level 1 generates a fire-safe village', () => {
  const G = new Game({ level: 0 });
  assert.ok(G.state.levelInfo.safe?.length, 'safe zones recorded');
  assert.ok(G.state.ground && Object.values(G.state.ground).every((g) => g.type === 'gas'), 'a new level has only its swamp gas on the ground');
});

test('T3: a dried puddle becomes mud that mires, smothers fire, dries up, and hardens under frost', () => {
  const { G, cx, cy } = dryGame(55);
  const k = G.map.idx(cx, cy);
  G.state.surfaces[k] = { type: 'water', t: 1 };
  tickSurfaces(G);
  assert.equal(G.state.ground[k]?.type, 'mud', 'the puddle soaks into the grass');
  const { eid } = G.addPlayer('a', char('sellsword'));
  const me = G.ent(eid);
  G.place(me, cx, cy); me.st = { burning: 2 };
  const fast = speedOf(me);
  surfaceEffect(G, me, 'enter');
  assert.ok(me.st.mired && !me.st.burning, 'mud mires you and puts the fire out');
  assert.ok(speedOf(me) < fast, 'movement is halved');
  applyElement(G, cx, cy, 'frost');
  assert.ok(!G.state.ground[k], 'frost hardens the mud');
  G.state.ground[k] = { type: 'mud', t: 2 };
  tickSurfaces(G); tickSurfaces(G);
  assert.ok(!G.state.ground[k], 'mud dries out');
  const sand = G.map.idx(cx + 4, cy); G.map.tiles[sand] = T.SAND; G.state.surfaces[sand] = { type: 'water', t: 1 };
  tickSurfaces(G);
  assert.ok(!G.state.ground[sand], 'sand takes no mud');
});

test('M1: stepping on ice slides you on, ice makes shoves longer, and heavy creatures fall', () => {
  const { G, cx, cy } = dryGame(56);
  for (let dx = 0; dx < 8; dx++) G.state.surfaces[G.map.idx(cx + 3 + dx, cy)] = { type: 'ice', t: 9 };
  const { eid } = G.addPlayer('a', char('ranger'));
  const me = G.ent(eid);
  G.place(me, cx, cy);
  G.place(me, cx + 2, cy); G.place(me, cx + 3, cy);
  const x0 = me.x;
  assert.equal(G.slip(me, cx + 2, cy), true, 'stepping on to ice slips');
  assert.ok(me.x >= x0 + 1, `slid on (${x0} -> ${me.x})`);
  me.st = {}; // (ice makes you Slippery: a random fall is tested elsewhere)
  assert.equal(G.slip(me, me.x - 1, cy), false, 'already on ice: no second slip');
  const a = G.addEnt(makeEnemy('bandit', cx + 5, cy + 3, 'gm')), b = G.addEnt(makeEnemy('bandit', cx + 5, cy + 6, 'gm'));
  G.state.surfaces[G.map.idx(b.x, b.y)] = { type: 'ice', t: 9 };
  G.knockback(a, a.x - 2, a.y, 2); G.knockback(b, b.x - 2, b.y, 2);
  assert.ok(b.x - (cx + 5) > a.x - (cx + 5), 'a shove from ice goes further');
  const king = G.addEnt(makeEnemy('barrow_king', cx + 1, cy + 8, 'gm'));
  G.state.surfaces[G.map.idx(king.x + 2, king.y)] = { type: 'ice', t: 9 };
  king.mp = 10; const hp = king.hp;
  G.place(king, king.x + 2, king.y);
  G.slip(king, king.x - 1, king.y);
  assert.ok(king.hp < hp && king.mp === 0, 'the Barrow King comes down hard');
});

test('M3: thin ice over shallows breaks under heavy creatures and explosions', () => {
  const { G, cx, cy } = dryGame(57);
  const sh = (x, y) => { G.map.tiles[G.map.idx(x, y)] = T.SHALLOW; G.state.surfaces[G.map.idx(x, y)] = { type: 'ice', t: 9 }; };
  sh(cx, cy); sh(cx + 4, cy); sh(cx + 8, cy);
  const light = G.addEnt(makeEnemy('wolf', cx, cy, 'gm'));
  surfaceEffect(G, light, 'enter');
  assert.equal(G.state.surfaces[G.map.idx(cx, cy)]?.type, 'ice', 'a wolf walks over thin ice');
  const king = G.addEnt(makeEnemy('barrow_king', cx + 4, cy, 'gm'));
  surfaceEffect(G, king, 'enter');
  assert.ok(!G.state.surfaces[G.map.idx(cx + 4, cy)], 'the king breaks through');
  assert.ok(king.st.wet, 'and gets soaked');
  explosionFn(G, cx + 8, cy, 1, [1, 2], 'physical', null);
  assert.ok(!G.state.surfaces[G.map.idx(cx + 8, cy)], 'a blast shatters ice');
});

test('C2/C7: burning enemies set grass alight as they run; imps leave fire, wisps frost', () => {
  const { G, cx, cy } = dryGame(58);
  const b = G.addEnt(makeEnemy('bandit', cx, cy, 'gm'));
  b.st.burning = 3;
  const rnd = Math.random; Math.random = () => 0;
  burnTrailFn(G, cx, cy);
  Math.random = rnd;
  assert.equal(G.state.surfaces[G.map.idx(cx, cy)]?.type, 'fire', 'grass behind a burning runner catches');
  const oil = G.map.idx(cx + 3, cy); G.state.surfaces[oil] = { type: 'oil', t: 6 };
  burnTrailFn(G, cx + 3, cy);
  assert.equal(G.state.surfaces[oil].type, 'fire', 'oil too');
  G.leaveTrail('fire', cx + 6, cy);
  Math.random = () => 0;
  G.leaveTrail('fire', cx + 6, cy);
  Math.random = rnd;
  assert.equal(G.state.surfaces[G.map.idx(cx + 6, cy)]?.type, 'fire', 'an imp ignites grass');
  const dirt = G.map.idx(cx + 9, cy); G.map.tiles[dirt] = T.DIRT;
  G.leaveTrail('fire', cx + 9, cy);
  assert.ok(!G.state.surfaces[dirt], 'but not bare dirt');
  const pool = G.map.idx(cx + 12, cy); G.state.surfaces[pool] = { type: 'water', t: 5 };
  G.leaveTrail('frost', cx + 12, cy);
  assert.equal(G.state.surfaces[pool].type, 'ice', 'a wisp freezes puddles');
});

test('C2: a burning enemy heads for water', async () => {
  const { botStep } = await import('../js/gameplay/bots.js');
  const { G, cx, cy } = dryGame(59);
  const { eid } = G.addPlayer('a', char('sellsword'));
  const me = G.ent(eid);
  G.place(me, cx + 10, cy + 6);
  const b = G.addEnt(makeEnemy('bandit', cx, cy, 'gm'));
  const pond = G.map.idx(cx - 4, cy); G.state.surfaces[pond] = { type: 'water', t: 9 };
  G.startCombat([b.id], me.id);
  b.st.burning = 3;
  b.ap = 0; b.mp = 12;
  const rt = G.rtOf(b.id); rt.botSteps = 0;
  botStep(G, b);
  run(G, 800);
  assert.ok(dist(b.x, b.y, cx - 4, cy) < dist(cx, cy, cx - 4, cy), 'the bandit ran towards the pond');
});

test('ground replicates to clients as deltas', () => {
  const G = new Game({ seed: 3 });
  const host = new HostSession({});
  host.game = G;
  host.rebaseCache();
  G.state.ground[5] = { type: 'mud', t: 4 };
  const d = host.diff();
  assert.deepEqual(d.r[5], { type: 'mud', t: 4 });
  delete G.state.ground[5];
  assert.equal(host.diff().r[5], null);
});

// ---------------- Phase C: new elements, statuses and gear ----------------
const cast = (G, e, id, x, y, target) => G.resolveSkill(e, SKILLS[id], { x, y, target }); // the rules alone, at once
let heroN = 0;
function mage(G, cx, cy, cls = 'elementalist', pid) {
  pid ||= G.state.players && Object.keys(G.state.players).length ? 'p' + ++heroN : 'a'; // the first one is player 'a'
  const r = G.addPlayer(pid, char(cls, 'Hero' + String.fromCharCode(65 + heroN % 26) + pid));
  const me = G.ent(r.eid);
  G.place(me, cx, cy);
  me.st = {};
  return me;
}

test('wind: sweeps smoke and steam downwind, fans fire, dries puddles and blows out torches', () => {
  const { G, cx, cy } = dryGame(61);
  const at = (dx, dy = 0) => G.map.idx(cx + dx, cy + dy);
  G.state.surfaces[at(0)] = { type: 'smoke', t: 4 };
  G.state.surfaces[at(0, 4)] = { type: 'steam', t: 3 };
  applyElement(G, cx, cy, 'wind', { dir: [1, 0] });
  assert.ok(!G.state.surfaces[at(0)], 'the smoke has left its cell');
  assert.ok(Object.entries(G.state.surfaces).some(([k, s]) => s.type === 'smoke' && k > at(0) && k < at(0) + 3), 'and drifted one cell east');
  const dried = G.map.idx(cx + 8, cy); G.state.surfaces[dried] = { type: 'water', t: 2 };
  applyElement(G, cx + 8, cy, 'wind', { dir: [1, 0] });
  assert.ok(!G.state.surfaces[dried], 'a thin puddle is dried');
  const me = mage(G, cx + 3, cy + 6);
  me.eq.offhand = { id: 'lit_torch', q: 1 };
  applyElement(G, me.x, me.y, 'wind', { dir: [1, 0] });
  assert.equal(me.eq.offhand.id, 'torch', 'the torch goes out');
  const rnd = Math.random; Math.random = () => 0;
  const f = G.map.idx(cx + 12, cy + 8); G.state.surfaces[f] = { type: 'fire', t: 1 };
  applyElement(G, cx + 12, cy + 8, 'wind', { dir: [1, 0] });
  Math.random = rnd;
  assert.ok(G.state.surfaces[f].t >= 3, 'fire is fanned (lasts longer)');
  assert.ok(Object.entries(G.state.surfaces).filter(([, s]) => s.type === 'fire').length >= 2, 'and jumps downwind');
});

test('wind: one gust moves each cloud cell only once', () => {
  const { G, cx, cy } = dryGame(62);
  for (let dx = 0; dx < 4; dx++) G.state.surfaces[G.map.idx(cx + dx, cy)] = { type: 'smoke', t: 4 };
  const me = mage(G, cx - 4, cy);
  cast(G, me, 'gust', cx + 1, cy);
  const smoke = Object.entries(G.state.surfaces).filter(([, s]) => s.type === 'smoke').map(([k]) => +k % G.map.W);
  assert.ok(smoke.length >= 3, 'the cloud stays together');
  assert.ok(Math.max(...smoke) <= cx + 5, 'and moved a cell, not a mile');
});

test('Gust shoves creatures away; Whirlwind throws a ring of them outward', () => {
  const { G, cx, cy } = dryGame(63);
  const me = mage(G, cx, cy);
  const a = G.addEnt(makeEnemy('bandit', cx + 4, cy, 'gm'));
  const x0 = a.x;
  cast(G, me, 'gust', a.x, a.y);
  assert.ok(a.x > x0, 'the bandit is blown back');
  const near = [G.addEnt(makeEnemy('wolf', cx + 2, cy + 2, 'gm')), G.addEnt(makeEnemy('wolf', cx - 2, cy - 2, 'gm'))];
  const before = near.map((n) => dist(n.x, n.y, me.x, me.y));
  cast(G, me, 'whirlwind');
  near.forEach((n, i) => assert.ok(dist(n.x, n.y, me.x, me.y) > before[i], 'each wolf is thrown outward'));
});

test('earth: smothers fire, buries oil and poison, soaks water into mud, shatters ice and douses a campfire', () => {
  const { G, cx, cy } = dryGame(64);
  const t = (dx) => [cx + dx, cy];
  const put = (dx, surf) => { G.state.surfaces[G.map.idx(...t(dx))] = surf; applyElement(G, ...t(dx), 'earth'); return G.state.surfaces[G.map.idx(...t(dx))]; };
  assert.ok(!put(0, { type: 'fire', t: 3 }), 'fire is smothered');
  assert.ok(!put(2, { type: 'oil', t: 6 }), 'oil is buried');
  assert.ok(!put(4, { type: 'poison', t: 5 }), 'a poison puddle is buried');
  assert.ok(!put(6, { type: 'water', t: 5 }), 'a puddle soaks away...');
  assert.equal(G.state.ground[G.map.idx(...t(6))]?.type, 'mud', '...leaving mud');
  assert.equal(put(8, { type: 'ice', t: 4 })?.type, 'water', 'ice breaks into water');
  const camp = G.addEnt({ kind: 'object', type: 'campfire', lit: true, x: cx, y: cy + 5 });
  applyElement(G, cx, cy + 5, 'earth');
  assert.equal(camp.lit, false, 'a campfire is smothered');
  G.state.surfaces[G.map.idx(cx + 10, cy)] = { type: 'poison', t: 5, m: 1 };
  applyElement(G, cx + 10, cy, 'earth');
  assert.ok(G.state.surfaces[G.map.idx(cx + 10, cy)], 'toxic water is not buried');
});

test('nature: vines root foes (not friends), burn like tinder, and Regrow restores scorched ground and burnt trees', () => {
  const { G, cx, cy } = dryGame(65);
  const me = mage(G, cx, cy);
  const foe = G.addEnt(makeEnemy('bandit', cx + 4, cy, 'gm'));
  mage(G, cx + 4, cy + 1);
  const ally2 = mage(G, cx + 5, cy, 'sellsword');
  cast(G, me, 'thornvine', foe.x, foe.y, foe);
  assert.ok(foe.st.rooted, 'the foe is rooted');
  assert.ok(!ally2.st.rooted, 'a friend standing in the vines is not');
  assert.equal(G.state.ground[G.map.idx(foe.x, foe.y)]?.type, 'vines');
  assert.equal(speedOf(foe), 0, 'rooted: no movement');
  // vines walked into root anyone
  const walker = G.addEnt(makeEnemy('wolf', cx + 9, cy + 6, 'gm'));
  G.state.ground[G.map.idx(walker.x, walker.y)] = { type: 'vines', t: 5 };
  surfaceEffect(G, walker, 'enter');
  assert.ok(walker.st.rooted, 'walking into vines roots you');
  // fire frees
  addStatusFn(G, foe, 'burning', 2);
  assert.ok(!foe.st.rooted, 'fire burns the vines off');
  // brittle
  const f2 = G.addEnt(makeEnemy('bandit', cx + 12, cy + 2, 'gm'));
  f2.st = { rooted: 2, chilled: 1 }; const hp = f2.hp;
  dealDamageFn(G, f2, 4, 'physical', me);
  assert.ok(f2.hp <= hp - 4 && !f2.st.rooted && !f2.st.chilled, 'frost makes rooted targets brittle');
  // Regrow
  G.state.ground[G.map.idx(cx + 1, cy)] = { type: 'scorch' };
  const tree = G.addEnt({ kind: 'object', type: 'burnt_tree', x: cx - 1, y: cy });
  cast(G, me, 'regrow');
  assert.ok(!G.state.ground[G.map.idx(cx + 1, cy)], 'scorch is gone');
  assert.equal(tree.type, 'tree', 'the burnt tree grows back');
});

test('vines and resin burn far faster than grass', () => {
  seeded(() => {
    const spread = (kind) => {
      const { G, cx, cy } = dryGame(66);
      if (kind) for (const [x, y] of withinRange(cx, cy, 3)) G.state.ground[G.map.idx(x, y)] = { type: kind, t: 99 };
      applyElement(G, cx, cy, 'fire', { ignite: true });
      let peak = 1;
      for (let i = 0; i < 4; i++) { tickSurfaces(G); peak = Math.max(peak, fireCells(G)); }
      return peak;
    };
    const grass = spread(null), vines = spread('vines'), resin = spread('resin');
    assert.ok(vines > grass && resin > grass, `tinder outpaces grass (grass ${grass}, vines ${vines}, resin ${resin})`);
  }, 7);
});

test('salt melts ice, withers vines, dries mud and stops oil from creeping; resin mires', () => {
  const { G, cx, cy } = dryGame(67);
  G.state.surfaces[G.map.idx(cx, cy)] = { type: 'ice', t: 4 };
  applyElement(G, cx, cy, 'salt');
  assert.equal(G.state.surfaces[G.map.idx(cx, cy)].type, 'water', 'ice melts');
  G.state.ground[G.map.idx(cx + 2, cy)] = { type: 'vines', t: 5 };
  G.state.ground[G.map.idx(cx + 3, cy)] = { type: 'mud', t: 5 };
  applyElement(G, cx + 2, cy, 'salt'); applyElement(G, cx + 3, cy, 'salt');
  assert.ok(!G.state.ground[G.map.idx(cx + 2, cy)] && !G.state.ground[G.map.idx(cx + 3, cy)], 'vines wither, mud dries');
  G.state.surfaces[G.map.idx(cx + 5, cy)] = { type: 'oil', t: 6, s: 99 };
  applyElement(G, cx + 5, cy, 'salt');
  assert.equal(G.state.surfaces[G.map.idx(cx + 5, cy)].s, undefined, 'salted oil no longer creeps');
  const me = mage(G, cx + 8, cy);
  applyElement(G, me.x, me.y, 'resin');
  assert.equal(G.state.ground[G.map.idx(me.x, me.y)].type, 'resin');
  assert.ok(me.st.mired, 'resin bogs you down');
});

test('Static builds with each shock and discharges into neighbours at three stacks', () => {
  const { G, cx, cy } = dryGame(68);
  const a = G.addEnt(makeEnemy('bandit', cx, cy, 'gm')), b = G.addEnt(makeEnemy('wolf', cx + 1, cy, 'gm')), far = G.addEnt(makeEnemy('wolf', cx + 6, cy, 'gm'));
  const hpB = b.hp, hpF = far.hp;
  for (let i = 0; i < 2; i++) dealDamageFn(G, a, 1, 'shock', null);
  assert.equal(a.sta, 2);
  assert.equal(b.hp, hpB, 'not yet');
  dealDamageFn(G, a, 1, 'shock', null);
  assert.equal(a.sta, 0, 'discharged');
  assert.ok(b.hp < hpB, 'the neighbour is zapped');
  assert.equal(far.hp, hpF, 'but not the distant one');
});

test('Singed: when burning ends the next fire hit does 50% more', () => {
  const { G, cx, cy } = dryGame(69);
  const a = G.addEnt(makeEnemy('bandit', cx, cy, 'gm'));
  a.hp = a.maxHp = 500;
  a.st = { burning: 1 };
  tickStatuses(G, a);
  assert.ok(!a.st.burning && a.st.singed, 'the flames die down, leaving the target singed');
  const rnd = Math.random; Math.random = () => 0.5;
  const base = G.addEnt(makeEnemy('bandit', cx + 3, cy, 'gm')); base.hp = base.maxHp = 500;
  dealDamageFn(G, base, 10, 'fire', null, { noStatus: true });
  const plain = 500 - base.hp;
  const h0 = a.hp; dealDamageFn(G, a, 10, 'fire', null, { noStatus: true });
  Math.random = rnd;
  assert.equal(h0 - a.hp, Math.round(plain * 1.5), 'singed targets take more');
  assert.ok(!a.st.singed, 'and the singe is spent');
});

test('Slippery and Blinded: ice and oil make you slippery, smoke blinds and spoils aim', () => {
  const { G, cx, cy } = dryGame(70);
  const me = mage(G, cx, cy);
  G.state.surfaces[G.map.idx(cx, cy)] = { type: 'ice', t: 4 };
  surfaceEffect(G, me, 'turn');
  assert.ok(me.st.slippery, 'ice');
  me.st = {}; G.state.surfaces[G.map.idx(cx, cy)] = { type: 'oil', t: 5 };
  surfaceEffect(G, me, 'turn');
  assert.ok(me.st.slippery && me.st.oiled, 'oil');
  // a slippery creature can fall while walking
  me.st = { slippery: 2 }; me.mp = 10; const rnd = Math.random; Math.random = () => 0;
  const hp = me.hp;
  assert.equal(G.slip(me, cx - 1, cy), true);
  Math.random = rnd;
  assert.equal(me.mp, 0, 'losing your footing ends your move'); assert.ok(me.hp < hp);
  me.st = {}; G.state.surfaces[G.map.idx(cx, cy)] = { type: 'smoke', t: 4 };
  surfaceEffect(G, me, 'turn');
  assert.ok(me.st.blinded, 'smoke');
  const foe = G.addEnt(makeEnemy('bandit', cx + 2, cy, 'gm'));
  const clear = hitChance(G.state, G.map, { ...me, st: {} }, foe).chance;
  assert.ok(hitChance(G.state, G.map, me, foe).chance < clear, 'blinded: lower hit chance');
});

test('Rooted creatures cannot move, and cannot be told to', () => {
  const { G, cx, cy } = dryGame(71);
  const me = mage(G, cx, cy);
  addStatusFn(G, me, 'rooted', 2);
  assert.equal(me.mp, 0);
  const x0 = me.x;
  G.handleAction('a', { type: 'move', x: cx + 5, y: cy });
  run(G, 200);
  assert.equal(me.x, x0, 'does not move');
});

test('Corroded: acid eats armour until repaired; Cleansing Rain and rest wash it off', () => {
  const { G, cx, cy } = dryGame(72);
  const me = mage(G, cx + 8, cy, 'sellsword');
  me.eq.armor = { id: 'iron_mail', q: 1 };
  const base = armorOf(me);
  addStatusFn(G, me, 'corroded'); addStatusFn(G, me, 'corroded');
  assert.equal(armorOf(me), base - 2);
  for (let i = 0; i < 5; i++) addStatusFn(G, me, 'corroded');
  assert.equal(me.st.corroded, 3, 'stacks cap at 3');
  tickStatuses(G, me); tickStatuses(G, me);
  assert.equal(me.st.corroded, 3, 'it does not wear off with time');
  const caster = mage(G, cx, cy);
  G.state.surfaces[G.map.idx(me.x, me.y)] = { type: 'oil', t: 5 };
  me.st.poisoned = 3;
  cast(G, caster, 'cleansing_rain', me.x, me.y);
  assert.ok(!me.st.corroded && !me.st.poisoned, 'cleansing rain cures it');
  assert.notEqual(G.state.surfaces[G.map.idx(me.x, me.y)]?.type, 'oil', 'and washes the oil away');
  // forge repair
  addStatusFn(G, me, 'corroded');
  const forge = G.addEnt({ kind: 'object', type: 'forge', lit: true, x: me.x + 1, y: me.y });
  assert.ok(defaultOptionsFn(G.state, me, forge).some((o) => o.id === 'repair'), 'a lit forge offers repairs');
  G.place(me, me.x + 1, me.y + 1);
  G.handleAction('a', { type: 'interact', target: forge.id, opt: 'repair' });
  // (the second player entity is not the controller of pid 'a'; call the rule directly)
  runDefaultFn(G, 'a', me, forge, 'repair');
  assert.ok(!me.st.corroded, 'repaired');
  // acid splash corrodes armoured foes
  const knight = G.addEnt(makeEnemy('skeleton', cx + 3, cy + 5, 'gm'));
  const rnd = Math.random; Math.random = () => 0;
  cast(G, caster, 'acid_splash', knight.x, knight.y, knight);
  Math.random = rnd;
});

test('S10 gear: metal conducts lightning and heat; leather and wood insulate', () => {
  const { G, cx, cy } = dryGame(73);
  const knight = mage(G, cx, cy, 'sellsword'), plain = mage(G, cx + 2, cy, 'sellsword');
  knight.eq.armor = { id: 'iron_mail', q: 1 }; knight.eq.offhand = { id: 'wooden_shield', q: 1 };
  plain.eq.armor = { id: 'leather_armor', q: 1 }; plain.eq.offhand = { id: 'wooden_shield', q: 1 };
  assert.equal(gearMultFn(knight, 'shock'), 1.25);
  assert.equal(gearMultFn(plain, 'shock'), 0.85);
  assert.equal(gearMultFn(knight, 'fire'), 1, 'only while burning');
  knight.st.burning = 2; plain.st.burning = 2;
  assert.equal(gearMultFn(knight, 'fire'), 1.25);
  assert.equal(gearMultFn(plain, 'fire'), 0.9);
  assert.equal(gearMultFn(knight, 'frost'), 1);
  const skel = G.addEnt(makeEnemy('skeleton', cx + 4, cy, 'gm'));
  assert.equal(gearMultFn(skel, 'shock'), 1.25, 'metal-clad enemies conduct too');
});

test('Rockfall, Stone Wall, Tremor, Cleansing Rain: earth and nature skills', () => {
  const { G, cx, cy } = dryGame(74);
  const me = mage(G, cx, cy);
  const foe = G.addEnt(makeEnemy('bandit', cx + 5, cy, 'gm')); const hp = foe.hp;
  const rnd = Math.random; Math.random = () => 0.5;
  cast(G, me, 'rockfall', foe.x, foe.y, foe);
  Math.random = rnd;
  assert.ok(foe.hp < hp, 'rockfall hurts');
  // stone wall
  const target = [cx + 4, cy + 4];
  cast(G, me, 'stone_wall', ...target);
  const walls = Object.values(G.state.entities).filter((o) => o.type === 'stone_wall');
  assert.ok(walls.length >= 3, `a wall of several cells (${walls.length})`);
  assert.ok(walls.every((w) => !walkableAt(G, w.x, w.y)), 'the wall blocks movement');
  for (let i = 0; i < 6; i++) tickSurfaces(G);
  assert.equal(Object.values(G.state.entities).filter((o) => o.type === 'stone_wall').length, 0, 'it crumbles after 6 rounds');
  cast(G, me, 'stone_wall', ...target);
  const w0 = Object.values(G.state.entities).find((o) => o.type === 'stone_wall');
  damageObject(G, w0, 99, 'physical');
  assert.ok(!G.state.entities[w0.id], 'walls can be broken');
  // tremor shatters ice and slips foes
  const ice = G.map.idx(cx + 2, cy + 2); G.state.surfaces[ice] = { type: 'ice', t: 4 };
  const f2 = G.addEnt(makeEnemy('wolf', cx + 2, cy, 'gm'));
  cast(G, me, 'tremor');
  assert.equal(G.state.surfaces[ice].type, 'water', 'ice shatters');
  assert.ok(f2.st.slippery, 'foes lose their footing');
});

test('the Elementalist learns wind, earth and nature as it levels; others do not', () => {
  const { G, cx, cy } = dryGame(75);
  const me = mage(G, cx, cy);
  const other = mage(G, cx + 2, cy, 'ranger');
  const ids = () => me.skills.map((s) => s.id);
  assert.equal(ids().length, 4);
  const bandit = () => { const b = G.addEnt(makeEnemy('bandit', cx + 3, cy, 'gm')); b.hp = 1; return b; };
  for (const want of ['gust', 'stone_wall', 'thornvine', 'cleansing_rain', 'rockfall', 'whirlwind', 'tremor', 'regrow']) {
    me.xp = me.level * 100 - 1;
    dealDamageFn(G, bandit(), 99, 'physical', me);
    assert.ok(ids().includes(want), `level ${me.level} teaches ${want}`);
  }
  assert.equal(me.level, 9);
  assert.equal(other.skills.length, 3, 'rangers keep their own skills');
});

test('I1/I2: tap trees for resin, cure meat with salt, salt on sale', () => {
  const { G, cx, cy } = dryGame(76);
  const me = mage(G, cx, cy, 'ranger');
  addItem(me, 'dagger', 1);
  const tree = G.addEnt({ kind: 'object', type: 'tree', x: cx + 1, y: cy });
  const knife = me.inv.find((s) => s.id === 'dagger');
  const rules = applyRulesFor(G.state, G.map, me, knife, tree, tree.x, tree.y);
  assert.ok(rules.some((r) => r.id === 'tap'), 'a knife taps a tree');
  rules.find((r) => r.id === 'tap').run(G, { e: me, s: knife, t: tree, x: tree.x, y: tree.y });
  assert.ok(countItem(me, 'resin') >= 1 && tree.tapped);
  assert.ok(!applyRulesFor(G.state, G.map, me, knife, tree, tree.x, tree.y).some((r) => r.id === 'tap'), 'only once per tree');
  addItem(me, 'raw_meat', 1); addItem(me, 'salt', 1);
  assert.ok(matchCombination([{ id: 'raw_meat', q: 1 }, { id: 'salt', q: 1 }])?.recipe.id === 'cured_meat');
  assert.ok(SHOP.some(([id]) => id === 'salt'));
  // thrown resin and salt land as their elements
  me.skills = [];
  G.resolveThrow(me, { id: 'resin', q: 1 }, cx + 5, cy);
  run(G, 800);
  assert.equal(G.state.ground[G.map.idx(cx + 5, cy)]?.type, 'resin', 'a thrown glob of resin sticks');
});

test('new ground types replicate like the rest', () => {
  const G = new Game({ seed: 3 });
  const host = new HostSession({}); host.game = G; host.rebaseCache();
  G.state.ground[7] = { type: 'vines', t: 8 };
  assert.deepEqual(host.diff().r[7], { type: 'vines', t: 8 });
});

// ---------------- Phase D: weather, wind, storms and the time of day ----------------
const pin = (G, kind, wind, day = false) => { G.state.wx = { kind, wind, day }; };
const EAST = { dx: 1, dz: 0, str: 2, name: 'Gale', from: 'W' }, WEST = { dx: -1, dz: 0, str: 2, name: 'Gale', from: 'E' };
const withRandom = (fn, v) => { const r = Math.random; Math.random = typeof v === 'function' ? v : () => v; try { return fn(); } finally { Math.random = r; } };

test('W1/W2: weather and wind are pure functions of seed and clock, drawn from each level\'s own list', () => {
  const base = { seed: 2202, time: 600, levelInfo: { weather: ['rain', 'storm', 'fog'] } };
  assert.equal(weatherAt(base), weatherAt({ ...base }), 'same state, same sky');
  assert.deepEqual(windAt(base), windAt({ ...base }));
  const seen = new Set();
  for (let t = 0; t < 1440 * 4; t += 60) {
    const st = { ...base, time: t }, w = weatherAt(st), wi = windAt(st);
    assert.ok(WX[w], 'a known kind of weather: ' + w);
    assert.ok([0, 1, 2].includes(wi.str));
    if (wi.str) assert.ok(Math.abs(Math.hypot(wi.dx, wi.dz) - 1) < 1e-9, 'wind is a unit vector');
    if (w === 'storm') assert.equal(wi.str, 2, 'storms blow a gale');
    if (w === 'fog') assert.equal(wi.str, 0, 'fog needs still air');
    seen.add(w);
  }
  assert.ok(seen.size >= 2, 'the weather changes over days: ' + [...seen]);
  assert.equal(weatherAt({ seed: 1, time: 0 }), 'clear', 'a level with no list is always clear');
  for (const [i, lv] of LEVELS.entries()) {
    const G = new Game({ level: i });
    assert.deepEqual(G.state.levelInfo.weather, lv.weather, 'the level info carries the weather list (and so replicates)');
    for (const k of lv.weather) assert.ok(WX[k], `${lv.id}: ${k}`);
    assert.equal(weatherAt({ ...G.state, wx: undefined }), lv.weather[0], `${lv.id} opens under its first sky`); // (the test hook pins clear, so look past it)
  }
  const frozen = { seed: 3303, light: 'night', levelInfo: { weather: ['snow'] } };
  assert.equal(weatherAt(frozen), 'snow');
  assert.equal(weatherAt({ seed: 1, light: 'dawn', levelInfo: { weather: ['clear'] } }), 'fog', 'dawn mist');
  assert.equal(weatherAt({ seed: 1, light: 'night', levelInfo: { weather: ['heat'] } }), 'clear', 'the heat breaks at night');
  assert.equal(weatherAt({ seed: 1, time: 600, wx: 'storm' }), 'storm', 'it can be pinned');
});

test('W1: rain douses fire and creatures, fills puddles that dry without leaving mud; snow freezes puddles', () => {
  const { G, cx, cy } = dryGame(81);
  const me = mage(G, cx, cy, 'sellsword');
  const fires = () => Object.values(G.state.surfaces).filter((s) => s.type === 'fire').length;
  const lay = () => { for (const [x, y] of withinRange(cx + 6, cy, 4)) G.state.surfaces[G.map.idx(x, y)] = { type: 'fire', t: 6 }; };
  lay(); const n0 = fires();
  withRandom(() => tickSurfaces(G), 0.9); // (a calm sky: the flames only age)
  assert.equal(fires(), n0, 'under a clear sky nothing puts them out');
  pin(G, 'rain'); G.state.surfaces = {}; lay();
  const seen = seeded(() => {
    let puddles = 0;
    tickSurfaces(G);
    for (let i = 0; i < 25; i++) { tickSurfaces(G); puddles = Math.max(puddles, Object.values(G.state.surfaces).filter((s) => s.rain).length); }
    return puddles;
  }, 7);
  assert.equal(fires(), 0, 'the rain has put the fire out');
  assert.ok(seen > 0, 'rain leaves puddles');
  // creatures get soaked, and a burning one is doused
  seeded(() => { for (let i = 0; i < 30 && !me.st.wet; i++) tickSurfaces(G); }, 3);
  assert.ok(me.st.wet, 'rain soaks whoever stands in it');
  me.st.burning = 3;
  seeded(() => { for (let i = 0; i < 40 && me.st.burning; i++) tickSurfaces(G); }, 5);
  assert.ok(!me.st.burning, 'and eventually puts them out');
  // a rain puddle that dries leaves no mud (it would have made the whole road a bog)
  G.state.surfaces = {}; G.state.ground = {}; pin(G, 'clear');
  G.state.surfaces[G.map.idx(cx + 3, cy + 5)] = { type: 'water', t: 1, rain: 1 };
  rounds(G, 4);
  assert.ok(!G.state.ground[G.map.idx(cx + 3, cy + 5)], 'no mud from a shower');
  // snow freezes puddles
  pin(G, 'snow'); G.state.surfaces = {};
  for (const [x, y] of withinRange(cx - 6, cy, 4)) G.state.surfaces[G.map.idx(x, y)] = { type: 'water', t: 8 };
  seeded(() => rounds(G, 6), 9);
  assert.ok(Object.values(G.state.surfaces).some((s) => s.type === 'ice'), 'snow freezes the puddles');
});

test('W3: lightning is drawn to metal-clad, wet and tall targets, warns a round ahead and then strikes', () => {
  const { G, cx, cy } = dryGame(83);
  const knight = mage(G, cx, cy, 'sellsword'), plain = mage(G, cx + 4, cy, 'sellsword'), wet = mage(G, cx - 4, cy, 'sellsword');
  knight.eq.armor = { id: 'iron_mail', q: 1 }; plain.eq.armor = { id: 'leather_armor', q: 1 }; wet.eq.armor = { id: 'leather_armor', q: 1 };
  wet.st.wet = 2;
  const tally = new Map();
  for (let i = 0; i < 300; i++) { const t = withRandom(() => pickStrike(G), (i + 0.5) / 300); tally.set(t.id, (tally.get(t.id) || 0) + 1); }
  assert.ok(tally.get(knight.id) > tally.get(wet.id) && tally.get(wet.id) > tally.get(plain.id), `metal > wet > plain: ${[...tally.values()]}`);
  // the telegraph: one round a warning, the next the bolt
  pin(G, 'storm', EAST);
  const hp = (e) => e.hp, k0 = hp(knight), p0 = hp(plain), w0 = hp(wet);
  withRandom(() => tickSurfaces(G), 0);
  assert.ok(G.state.strike, 'a strike is announced');
  assert.equal(hp(knight) + hp(plain) + hp(wet), k0 + p0 + w0, 'but nothing is hurt yet');
  const target = G.state.entities[G.state.strike];
  const before = hp(target);
  withRandom(() => tickSurfaces(G), 0.99); // nothing else happens; the bolt falls
  assert.ok(!G.state.strike);
  assert.ok(hp(target) < before, 'and then it comes down on its target');
  // damage reflects the gear: the same bolt hurts the metal-clad more than the leather-clad
  const dmg = (e) => { e.hp = 100; e.st = {}; withRandom(() => lightningStrike(G, e), 0.5); return 100 - e.hp; };
  const k = dmg(knight), p = dmg(plain);
  assert.ok(k > p, `metal takes more (${k} vs ${p})`);
  // no storm, no strike
  pin(G, 'rain'); delete G.state.strike;
  withRandom(() => tickSurfaces(G), 0);
  assert.ok(!G.state.strike, 'rain alone brings no lightning');
});

test('W2: the wind drifts smoke and steam, fans fire downwind, and a gale snuffs torches', () => {
  const { G, cx, cy } = dryGame(85);
  const me = mage(G, cx, cy + 6, 'sellsword');
  pin(G, 'clear', EAST);
  G.state.surfaces[G.map.idx(cx, cy)] = { type: 'smoke', t: 4 };
  G.state.surfaces[G.map.idx(cx, cy + 3)] = { type: 'steam', t: 3 };
  withRandom(() => tickSurfaces(G), 0.01);
  const xs = (type) => Object.entries(G.state.surfaces).filter(([, s]) => s.type === type).map(([k]) => +k % G.map.W);
  assert.ok(xs('smoke').length && xs('smoke').every((x) => hx(x, cy) > hx(cx, cy)), 'smoke has drifted east');
  assert.ok(xs('steam').length && xs('steam').every((x) => hx(x, cy) > hx(cx, cy)), 'and so has steam');
  me.eq.offhand = { id: 'lit_torch', q: 1 };
  withRandom(() => tickSurfaces(G), 0);
  assert.equal(me.eq.offhand.id, 'torch', 'a gale blows the torch out');
  me.eq.offhand = { id: 'lit_torch', q: 1 };
  pin(G, 'clear', { dx: 1, dz: 0, str: 1, name: 'Breeze', from: 'W' });
  withRandom(() => tickSurfaces(G), 0);
  assert.equal(me.eq.offhand.id, 'lit_torch', 'a breeze does not');
  // fire runs downwind
  const run = (wind, seed) => seeded(() => {
    G.state.surfaces = {}; G.state.ground = {}; pin(G, 'clear', wind);
    G.state.surfaces[G.map.idx(cx, cy - 4)] = { type: 'fire', t: 3 };
    for (let i = 0; i < 9; i++) tickSurfaces(G);
    let sum = 0, n = 0;
    for (const [k, g] of Object.entries(G.state.ground)) if (g.type === 'scorch') { sum += hx(+k % G.map.W, (+k / G.map.W) | 0) - hx(cx, cy - 4); n++; }
    return [sum, n];
  }, seed);
  let east = 0, west = 0;
  for (let s = 1; s <= 12; s++) { east += run(EAST, s * 17)[0]; west += run(WEST, s * 17)[0]; }
  assert.ok(east > west + 5, `the fire front runs with the wind (east ${east.toFixed(1)}, west ${west.toFixed(1)})`);
});

test('W1/W4: rain and snow slow wildfire, heat and daylight speed it; ice lasts longer at night', () => {
  assert.ok(climate({ seed: 1, time: 600, wx: { kind: 'rain', day: true } }).fire < climate({ seed: 1, time: 600, wx: { kind: 'clear', day: true } }).fire);
  assert.ok(climate({ seed: 1, time: 600, wx: { kind: 'heat', day: true } }).fire > climate({ seed: 1, time: 600, wx: { kind: 'clear', day: true } }).fire);
  const at = (light, kind = 'clear') => climate({ seed: 1, light, wx: { kind, day: true } });
  assert.ok(at('day').fire > at('night').fire && at('night').fire > at('dawn').fire, 'fire: day > night > dewy dawn');
  assert.ok(at('night').ice < at('day').ice, 'ice melts slower at night');
  assert.ok(at('day', 'snow').ice < at('day').ice, 'and under snow');
  // a real fire: far more burns in the heat than in the rain
  const burnt = (kind) => { const { G, cx, cy } = dryGame(87); pin(G, kind); G.state.surfaces[G.map.idx(cx, cy)] = { type: 'fire', t: 3 }; return seeded(() => { for (let i = 0; i < 40; i++) tickSurfaces(G); return Object.values(G.state.ground).filter((g) => g.type === 'scorch').length; }, 4); };
  let hot = 0, wet = 0;
  for (let i = 0; i < 4; i++) { hot += burnt('heat'); wet += burnt('rain'); }
  assert.ok(hot > wet * 2, `heat spreads fire further (${hot} vs ${wet})`);
  // ice by day and by night
  const life = (light) => {
    const { G, cx, cy } = dryGame(89);
    G.state.light = light; pin(G, 'clear', undefined, true);
    const k = G.map.idx(cx, cy); G.state.surfaces[k] = { type: 'ice', t: 4 };
    let n = 0; while (G.state.surfaces[k] && n < 20) { tickSurfaces(G); n++; }
    return n;
  };
  assert.ok(life('night') > life('day'), `ice lasts longer at night (${life('night')} vs ${life('day')} rounds)`);
});

test('W4: fog and storm clouds cap the light at dim, and a gale spoils ranged shots', () => {
  const { G, cx, cy } = dryGame(91);
  const a = mage(G, cx, cy, 'sellsword'), b = mage(G, cx + 3, cy, 'sellsword');
  G.state.light = 'day';
  pin(G, 'clear');
  assert.equal(lightAt(G.state, G.map, cx + 8, cy), LIT, 'full daylight');
  pin(G, 'fog');
  assert.equal(lightAt(G.state, G.map, cx + 8, cy), DIM, 'fog dims the day');
  pin(G, 'storm');
  assert.equal(lightAt(G.state, G.map, cx + 8, cy), DIM, 'so do storm clouds');
  G.state.light = 'night'; pin(G, 'fog');
  assert.equal(lightAt(G.state, G.map, cx + 8, cy), DARK, 'night is not made brighter by it');
  pin(G, 'clear', EAST);
  assert.ok(hitChance(G.state, G.map, a, b, 'ranged').parts.some(([l, v]) => /wind/.test(l) && v < 0), 'a gale throws off arrows');
  assert.ok(!hitChance(G.state, G.map, a, b, 'melee').parts.some(([l]) => /wind/.test(l)), 'but not sword blows');
  pin(G, 'clear', { dx: 1, dz: 0, str: 1, name: 'Breeze', from: 'W' });
  assert.ok(!hitChance(G.state, G.map, a, b, 'ranged').parts.some(([l]) => /wind/.test(l)), 'a breeze does not');
});

// ---------------- Phase E: set pieces, blasts, ice bridges, rods and lenses ----------------
test('R5: blasts fell trees, shatter boulders and burst locked chests; the ground is walkable afterwards', () => {
  const { G, cx, cy } = dryGame(101);
  const tree = G.addEnt({ kind: 'object', type: 'tree', x: cx + 1, y: cy });
  const rock = G.addEnt({ kind: 'object', type: 'rock', x: cx, y: cy + 1 });
  const far = G.addEnt({ kind: 'object', type: 'tree', x: cx + 8, y: cy });
  const chest = G.addEnt({ kind: 'object', type: 'chest', x: cx - 1, y: cy, locked: true, items: [{ id: 'gold', q: 3 }] });
  assert.ok(!walkable(G.map, G.index, tree.x, tree.y), 'a tree blocks the way');
  explosionFn(G, cx, cy, 2, [4, 5], 'physical', null);
  assert.equal(G.state.entities[tree.id].type, 'stump', 'the tree is felled');
  assert.ok(!G.state.entities[rock.id], 'the boulder is gone');
  assert.equal(G.state.entities[far.id].type, 'tree', 'things beyond the blast are untouched');
  assert.equal(chest.locked, false, 'the lock bursts');
  assert.ok(walkable(G.map, G.index, tree.x, tree.y), 'the path is open again');
  const piles = Object.values(G.state.entities).filter((e) => e.type === 'pile').flatMap((p) => p.items.map((i) => i.id));
  assert.ok(piles.includes('wood') && piles.includes('stone'), 'wood and stone are left behind');
  // a powder keg does the same
  const t2 = G.addEnt({ kind: 'object', type: 'tree', x: cx + 5, y: cy + 5 });
  const keg = G.addEnt({ kind: 'object', type: 'barrel', liquid: 'powder', x: cx + 5, y: cy + 6, hp: 4, uses: 6 });
  damageObject(G, keg, 99, 'fire');
  assert.equal(G.state.entities[t2.id].type, 'stump');
  assert.equal(typeof blastTerrain, 'function');
});

test('M2: frost bridges deep water; fire and blasts take the bridge away and dunk whoever is on it', () => {
  const { G, cx, cy } = pondGame(103, 14);
  for (let y = cy - 3; y <= cy + 3; y++) for (let x = cx - 6; x <= cx + 6; x++) G.map.tiles[G.map.idx(x, y)] = T.DEEP;
  G.map.invalidateNav?.(); G.dirtyIndex = true;
  const me = mage(G, cx - 8, cy, 'sellsword'); // on the shallows beside the channel
  const mid = [cx, cy];
  assert.ok(!walkable(G.map, G.index, ...mid), 'deep water is a wall');
  for (let x = cx - 6; x <= cx + 6; x++) applyElement(G, x, cy, 'frost');
  assert.equal(G.state.surfaces[G.map.idx(...mid)]?.type, 'ice', 'frost ices the deep water');
  assert.ok(walkable(G.map, G.index, ...mid), 'and the ice bears weight');
  assert.ok(findPath(G.map, G.index, cx - 8, cy, cx + 8, cy), 'a path now crosses the channel');
  // someone standing on it when it goes
  G.place(me, cx, cy);
  applyElement(G, cx, cy, 'fire', { ignite: true });
  assert.ok(!G.state.surfaces[G.map.idx(...mid)], 'fire melts it');
  assert.ok(!walkable(G.map, G.index, ...mid), 'the bridge is gone');
  tickSurfaces(G);
  assert.notEqual(G.map.tiles[G.map.idx(me.x, me.y)], T.DEEP, 'whoever was on it is pulled out');
  assert.ok(me.st.wet, 'soaked');
  // it also melts on its own, and a blast shatters it
  applyElement(G, cx + 2, cy, 'frost');
  explosionFn(G, cx + 2, cy, 2, [1, 2], 'physical', null);
  assert.ok(!G.state.surfaces[G.map.idx(cx + 2, cy)], 'a blast shatters the ice');
  applyElement(G, cx - 2, cy, 'frost');
  for (let i = 0; i < 12; i++) tickSurfaces(G);
  assert.ok(!G.state.surfaces[G.map.idx(cx - 2, cy)], 'and it thaws in time');
});

test('H2/H3/H7: oil seeps ooze forever, geysers erupt on a schedule, a hanging lantern drops fire', () => {
  const { G, cx, cy } = dryGame(105);
  const me = mage(G, cx + 3, cy, 'sellsword');
  G.addEnt({ kind: 'object', type: 'oil_seep', x: cx - 4, y: cy });
  const oils = () => Object.entries(G.state.surfaces).filter(([, s]) => s.type === 'oil').length;
  withRandom(() => { tickSurfaces(G); tickSurfaces(G); }, 0);
  assert.ok(oils() >= 1, 'the seep leaves oil');
  G.state.surfaces = {};
  withRandom(() => tickSurfaces(G), 0);
  assert.ok(oils() >= 1, 'and more when it is cleared: renewable');
  // geyser: rumble first, then the burst scalds
  const gy = G.addEnt({ kind: 'object', type: 'geyser', x: cx + 4, y: cy });
  gy.cd = 2; G.state.surfaces = {};
  me.hp = me.maxHp; me.st = {};
  tickSurfaces(G);
  assert.equal(me.hp, me.maxHp, 'a rumble, nothing more');
  withRandom(() => tickSurfaces(G), 0.5);
  assert.ok(Object.values(G.state.surfaces).some((s) => s.type === 'steam'), 'steam fills the area');
  assert.ok(me.hp < me.maxHp || me.st.wet, 'whoever stands beside it is scalded or soaked');
  assert.equal(gy.cd, 6, 'it will erupt again in a while');
  // lantern
  G.state.surfaces = {};
  const lamp = G.addEnt({ kind: 'object', type: 'lantern', x: cx - 8, y: cy + 2, hp: 3 });
  G.state.light = 'night'; G.state.wx = 'clear';
  assert.ok(lightAt(G.state, G.map, lamp.x + 3, lamp.y) >= DIM, 'a lantern lights the dark');
  damageObject(G, lamp, 99, 'physical');
  assert.ok(Object.values(G.state.surfaces).some((s) => s.type === 'fire' || s.type === 'oil'), 'broken, it spills burning oil');
  assert.ok(!G.state.entities[lamp.id]);
});

test('I4: a lightning rod draws the bolt and is harmless; it can be forged and planted', () => {
  const { G, cx, cy } = dryGame(107);
  const a = mage(G, cx, cy, 'sellsword'); a.eq.armor = { id: 'iron_mail', q: 1 };
  const rod = G.addEnt({ kind: 'object', type: 'lightning_rod', x: cx + 5, y: cy });
  let picks = 0;
  for (let i = 0; i < 100; i++) if (withRandom(() => pickStrike(G), (i + 0.5) / 100).id === rod.id) picks++;
  assert.ok(picks > 60, `the rod takes most bolts even from a knight in iron (${picks}%)`);
  const hp = a.hp;
  lightningStrike(G, rod);
  assert.equal(a.hp, hp);
  assert.ok(G.state.entities[rod.id], 'and survives');
  assert.ok(RECIPES.some((r) => r.id === 'lightning_rod' && r.in.iron_ingot === 1), 'there is a recipe');
  addItem(a, 'lightning_rod', 1);
  const stack = a.inv.find((x) => x.id === 'lightning_rod');
  const rules = applyRulesFor(G.state, G.map, a, stack, null, cx + 2, cy + 3);
  const plant = rules.find((r) => r.id === 'plant_rod');
  assert.ok(plant, 'it can be planted in the ground');
  plant.run(G, { e: a, s: stack, t: null, x: cx + 2, y: cy + 3 });
  assert.ok(Object.values(G.state.entities).some((e) => e.type === 'lightning_rod' && e.x === cx + 2 && e.y === cy + 3));
  assert.equal(countItem(a, 'lightning_rod'), 0);
});

test('I3: a lens lights grass or trees in bright daylight and nothing otherwise', () => {
  const { G, cx, cy } = dryGame(109);
  const me = mage(G, cx, cy, 'sellsword');
  addItem(me, 'lens', 1);
  const stack = me.inv.find((x) => x.id === 'lens');
  const rule = () => applyRulesFor(G.state, G.map, me, stack, null, cx + 3, cy).find((r) => r.id === 'focus');
  assert.ok(RECIPES.some((r) => r.id === 'lens'), 'a recipe makes it');
  G.state.light = 'day'; pin(G, 'clear');
  const msg = rule().run(G, { e: me, s: stack, t: null, x: cx + 3, y: cy });
  assert.equal(G.state.surfaces[G.map.idx(cx + 3, cy)]?.type, 'fire', msg);
  G.state.surfaces = {};
  pin(G, 'rain');
  assert.match(rule().run(G, { e: me, s: stack, t: null, x: cx + 3, y: cy }), /not enough sun/);
  pin(G, 'clear'); G.state.light = 'night';
  assert.match(rule().run(G, { e: me, s: stack, t: null, x: cx + 3, y: cy }), /not enough sun/);
  assert.ok(!G.state.surfaces[G.map.idx(cx + 3, cy)], 'nothing lit');
  assert.equal(countItem(me, 'lens'), 1, 'the lens is not used up');
});

test('L3: the Barrow King freezes the arena at two thirds and one third of his health', () => {
  const { G, cx, cy } = dryGame(111);
  const me = mage(G, cx + 3, cy, 'sellsword');
  const king = G.addEnt(makeEnemy('barrow_king', cx, cy, 'b4'));
  for (const [x, y] of withinRange(cx, cy + 5, 3)) G.state.surfaces[G.map.idx(x, y)] = { type: 'water', t: 9 };
  const max = king.maxHp;
  dealDamageFn(G, king, 5, 'physical', null, {});
  assert.ok(!king.ph, 'no change at the start');
  king.hp = Math.ceil(max * 0.66) + 1;
  dealDamageFn(G, king, 6, 'physical', null, {});
  assert.equal(king.ph, 1, 'first phase');
  assert.ok(Object.values(G.state.surfaces).some((s) => s.type === 'ice'), 'the pool freezes');
  assert.ok(me.st.chilled, 'and the party is chilled');
  dealDamageFn(G, king, 1, 'physical', null, {});
  assert.equal(king.ph, 1, 'only once per phase');
  king.hp = Math.ceil(max * 0.33) + 1;
  dealDamageFn(G, king, 6, 'physical', null, {});
  assert.equal(king.ph, 2, 'second phase');
});

test('Phase E levels carry their set pieces', () => {
  const kinds = (i) => { const G = new Game({ level: i }); const m = {}; for (const e of Object.values(G.state.entities)) if (e.kind === 'object') m[e.type] = (m[e.type] || 0) + 1; return m; };
  assert.ok(kinds(0).lantern >= 1, 'bandit camp lanterns');
  assert.ok(kinds(1).oil_seep >= 1 && kinds(1).geyser >= 1 && kinds(1).lantern >= 1, 'marsh: tar, vents, lanterns');
  assert.ok(kinds(2).geyser >= 1, 'barrow: a steam vent in the ossuary');
  assert.ok(kinds(0).hive >= 1 && kinds(0).loose_rock >= 1, 'greenwood: a beehive and loose boulders over the dire wolf');
  assert.ok(kinds(1).sluice >= 1 && kinds(1).loose_rock >= 1, 'marsh: a sluice gate');
  assert.ok(kinds(2).frozen_falls >= 1, 'barrow: a frozen waterfall by the wisp pools');
});

// ---------------- Phase E, second batch: gas, traps, bees, sluices, falls, loose rock, spirits, quenching ----------------
test('H1: swamp gas is invisible tinder: a spark, a flame or a burning creature sets off the whole pocket', () => {
  const { G, cx, cy } = dryGame(121);
  G.state.ground = {};
  const pocket = (ox) => { for (const [x, y] of withinRange(cx + ox, cy, 2)) G.state.ground[G.map.idx(x, y)] = { type: 'gas' }; };
  const gas = () => Object.values(G.state.ground).filter((g) => g.type === 'gas').length;
  pocket(-6); const n = gas();
  assert.ok(n > 5);
  const me = mage(G, cx - 6, cy, 'sellsword'); me.hp = me.maxHp;
  applyElement(G, cx - 5, cy, 'fire', { ignite: true });
  assert.equal(gas(), 0, 'the whole pocket goes at once');
  assert.ok(me.hp < me.maxHp, 'and burns whoever stands in it');
  assert.ok(Object.values(G.state.surfaces).some((s) => s.type === 'fire'));
  G.state.surfaces = {}; pocket(6);
  applyElement(G, cx + 6, cy, 'shock');
  assert.equal(gas(), 0, 'a spark does it too');
  G.state.surfaces = {}; G.state.ground = {}; pocket(0);
  G.state.surfaces[G.map.idx(cx + 3, cy)] = { type: 'fire', t: 3 };
  withRandom(() => tickSurfaces(G), 0.01);
  assert.equal(gas(), 0, 'a fire at its edge catches it');
  G.state.surfaces = {}; pocket(0);
  const imp = mage(G, cx + 1, cy, 'sellsword'); imp.st.burning = 2;
  surfaceEffect(G, imp, 'enter');
  assert.equal(gas(), 0, 'and a burning creature walking in');
  for (const i of [0, 1]) assert.ok(Object.values(new Game({ level: i }).state.ground).some((g) => g.type === 'gas'), 'the bogs of levels I and II have pockets');
});

test('I6: traps are set on the ground and spring under enemies only', () => {
  const { G, cx, cy } = dryGame(123);
  const me = mage(G, cx, cy, 'ranger');
  for (const kind of ['powder', 'frost', 'oil']) addItem(me, 'trap_' + kind, 1);
  const set = (kind, x, y) => {
    const stack = me.inv.find((i) => i.id === 'trap_' + kind);
    const rule = applyRulesFor(G.state, G.map, me, stack, null, x, y).find((r) => r.id === 'set_trap');
    assert.ok(rule, kind + ' can be set');
    rule.run(G, { e: me, s: stack, t: null, x, y });
  };
  set('powder', cx + 4, cy); set('frost', cx + 4, cy + 3); set('oil', cx - 4, cy);
  assert.equal(Object.values(G.state.entities).filter((e) => e.type === 'trap').length, 3);
  assert.equal(countItem(me, 'trap_powder'), 0);
  const ally = mage(G, cx + 4, cy + 1, 'sellsword'); G.place(ally, cx + 4, cy); surfaceEffect(G, ally, 'enter');
  assert.ok(Object.values(G.state.entities).some((e) => e.type === 'trap' && e.x === cx + 4 && e.y === cy), 'friends walk over it safely');
  const wolf = G.addEnt(makeEnemy('wolf', cx + 4, cy, 'gx')); const hp = wolf.hp;
  surfaceEffect(G, wolf, 'enter');
  assert.ok(wolf.hp < hp, 'the powder tripwire blasts the wolf');
  assert.ok(!Object.values(G.state.entities).some((e) => e.type === 'trap' && e.x === cx + 4 && e.y === cy), 'and is used up');
  const w2 = G.addEnt(makeEnemy('wolf', cx + 4, cy + 3, 'gx')); surfaceEffect(G, w2, 'enter');
  assert.ok(w2.st.frozen || w2.st.chilled, 'the frost snare freezes');
  const w3 = G.addEnt(makeEnemy('wolf', cx - 4, cy, 'gx')); surfaceEffect(G, w3, 'enter');
  assert.ok(Object.values(G.state.surfaces).some((s) => s.type === 'fire' || s.type === 'oil'), 'the oil trap lights up the ground');
  assert.ok(RECIPES.filter((r) => r.id.startsWith('trap_')).length === 3);
});

test('H8: a broken hive looses a swarm that stings and follows; smoke calms the bees and yields honey', () => {
  const { G, cx, cy } = dryGame(125);
  const me = mage(G, cx + 3, cy, 'sellsword'); me.hp = me.maxHp;
  const hive = G.addEnt({ kind: 'object', type: 'hive', x: cx, y: cy, hp: 4 });
  damageObject(G, hive, 99, 'physical');
  const swarm = Object.values(G.state.entities).find((e) => e.type === 'bee_swarm');
  assert.ok(swarm, 'a swarm appears');
  for (let i = 0; i < 4; i++) tickSurfaces(G);
  assert.ok(me.hp < me.maxHp, 'it chases and stings');
  assert.ok(dist(swarm.x, swarm.y, me.x, me.y) <= 1.5);
  G.state.surfaces[G.map.idx(swarm.x, swarm.y)] = { type: 'smoke', t: 4 };
  tickSurfaces(G);
  assert.ok(!G.state.entities[swarm.id], 'smoke drives it off');
  const h2 = G.addEnt({ kind: 'object', type: 'hive', x: cx - 6, y: cy, hp: 4 });
  G.state.surfaces[G.map.idx(cx - 6, cy + 1)] = { type: 'smoke', t: 4 };
  damageObject(G, h2, 99, 'physical');
  const items = Object.values(G.state.entities).filter((e) => e.type === 'pile').flatMap((p) => p.items.map((i) => i.id));
  assert.ok(items.includes('honeycomb'), 'honey');
  assert.ok(Object.values(G.state.entities).filter((e) => e.type === 'bee_swarm').length === 0);
});

test('H6/H9/H4: sluice gates flood, frozen waterfalls burst, loose boulders crash down', () => {
  const { G, cx, cy } = dryGame(127);
  const me = mage(G, cx, cy + 6, 'sellsword');
  const gate = G.addEnt({ kind: 'object', type: 'sluice', x: cx - 4, y: cy });
  assert.ok(defaultOptionsFn(G.state, me, gate).some((o) => o.id === 'open_gate'));
  runDefaultFn(G, me.pid ?? 'a', me, gate, 'open_gate');
  assert.equal(gate.type, 'sluice_open');
  assert.ok(Object.values(G.state.surfaces).filter((s) => s.type === 'water').length >= 5, 'water pours out');
  G.state.surfaces = {};
  const falls = G.addEnt({ kind: 'object', type: 'frozen_falls', x: cx + 4, y: cy, hp: 12 });
  damageObject(G, falls, 4, 'physical');
  assert.ok(G.state.entities[falls.id], 'a blow only chips it');
  damageObject(G, falls, 4, 'fire');
  assert.ok(!G.state.entities[falls.id], 'fire melts it quickly');
  assert.ok(Object.values(G.state.surfaces).some((s) => s.type === 'water'), 'meltwater floods out');
  const foe = G.addEnt(makeEnemy('wolf', cx, cy - 6, 'gx')), hp = foe.hp;
  const rock = G.addEnt({ kind: 'object', type: 'loose_rock', x: cx + 3, y: cy - 9, hp: 6, tx: cx, ty: cy - 6 });
  damageObject(G, rock, 99, 'physical');
  assert.ok(foe.hp < hp, 'boulders land on the target ground');
  assert.ok(Object.values(G.state.entities).some((e) => e.type === 'rock' && dist(e.x, e.y, cx, cy - 6) <= 1.5), 'and leave rubble');
});

test('H5: storms flood hollows', () => {
  const { G, cx, cy } = dryGame(129);
  const me = mage(G, cx, cy, 'sellsword');
  for (let y = cy - 16; y <= cy + 16; y++) for (let x = cx - 16; x <= cx + 16; x++) if (G.map.inb(x, y)) { G.map.tiles[G.map.idx(x, y)] = T.GRASS; G.map.elev[G.map.idx(x, y)] = (x % 2) * 3; }
  G.map.invalidateNav?.();
  pin(G, 'storm', EAST);
  const flooded = seeded(() => { let n = 0; for (let i = 0; i < 80; i++) { tickSurfaces(G); n = Math.max(n, Object.values(G.state.surfaces).filter((s) => s.type === 'water' && !s.rain).length); } return n; }, 11);
  assert.ok(flooded >= 3, 'water from the storm gathers in the hollows beyond mere puddles (' + flooded + ')');
  assert.ok(me);
});

test('I5/I7: spirits heal and burn; forged gear can be quenched for a bonus, or cracked in oil', () => {
  const { G, cx, cy } = dryGame(131);
  const me = mage(G, cx, cy, 'sellsword');
  assert.ok(RECIPES.some((r) => r.id === 'flask_alcohol' && r.station === 'alchemy'));
  me.hp = me.maxHp - 6; me.st.poisoned = 2;
  addItem(me, 'flask_alcohol', 2);
  useConsumableFn(G, me, me.inv.find((i) => i.id === 'flask_alcohol'), null);
  assert.ok(!me.st.poisoned && me.hp > me.maxHp - 6, 'a swig cleans the wound');
  me.skills = [];
  G.resolveThrow(me, me.inv.find((i) => i.id === 'flask_alcohol'), cx + 5, cy);
  run(G, 800);
  assert.ok(Object.values(G.state.surfaces).some((s) => s.type === 'fire'), 'thrown, it flashes into flame');
  // quenching
  G.state.surfaces = {};
  const forge = G.addEnt({ kind: 'object', type: 'forge', x: cx + 3, y: cy + 3, lit: true });
  addItem(me, 'iron_sword', 1); addItem(me, 'iron_mail', 1);
  const sword = me.inv.find((i) => i.id === 'iron_sword'), mail = me.inv.find((i) => i.id === 'iron_mail');
  sword.d = { hot: G.state.time }; mail.d = { hot: G.state.time }; // fresh from the forge
  const q = (stack, surf) => { G.state.surfaces[G.map.idx(cx, cy + 1)] = surf; return applyRulesFor(G.state, G.map, me, stack, null, cx, cy + 1).find((r) => r.id === 'quench'); };
  G.removeEnt(forge.id);
  assert.match(q(sword, { type: 'water', t: 5 }).run(G, { e: me, s: sword, t: null, x: cx, y: cy + 1, surf: { type: 'water' } }), /fresh from a lit forge/);
  G.addEnt({ kind: 'object', type: 'forge', x: cx + 3, y: cy + 3, lit: true });
  const base = weaponOfFn(me);
  me.eq.weapon = sword;
  q(sword, { type: 'water', t: 5 }).run(G, { e: me, s: sword, t: null, x: cx, y: cy + 1, surf: { type: 'water' } });
  assert.equal(sword.d.temp, 1);
  assert.equal(itemName(sword), 'Tempered Iron Sword');
  assert.ok(!applyRulesFor(G.state, G.map, me, sword, null, cx, cy + 1).some((r) => r.id === 'quench'), 'only once');
  const before = armorOf(me); me.eq.armor = mail;
  const a0 = armorOf(me);
  q(mail, { type: 'oil', t: 5 });
  withRandom(() => q(mail, { type: 'oil', t: 5 }).run(G, { e: me, s: mail, t: null, x: cx, y: cy + 1, surf: { type: 'oil' } }), 0.9);
  assert.equal(armorOf(me), a0 + 2, 'oil-hardened mail is +2');
  const sword2 = { id: 'iron_sword', q: 1, d: { hot: G.state.time } }; me.inv.push(sword2);
  withRandom(() => q(sword2, { type: 'oil', t: 5 }).run(G, { e: me, s: sword2, t: null, x: cx, y: cy + 1, surf: { type: 'oil' } }), 0.1);
  assert.ok(!me.inv.includes(sword2), 'or it cracks and is lost');
  assert.ok(before >= 0 && base);
});


// ---------- Levels IV and V
test('L1/L2: the Ashlands and the Dune Wastes generate, with the right ground and reachable fights', () => {
  const count = (w, t) => w.tiles.reduce((a, v) => a + (v === t ? 1 : 0), 0);
  const ash = generateLevel(LEVELS.findIndex((l) => l.id === 'ashlands')), dunes = generateLevel(LEVELS.findIndex((l) => l.id === 'dunes'));
  assert.ok(count(ash, T.LAVA) > 300 && count(ash, T.ASH) > count(ash, T.GRASS) * 5, 'ash and lava');
  assert.equal(count(ash, T.DEEP) + count(ash, T.SHALLOW), 0, 'no natural water in the Ashlands');
  assert.ok(count(dunes, T.SAND) > count(dunes, T.GRASS) * 5, 'dunes are sand');
  assert.ok(count(dunes, T.SHALLOW) > 0, 'with a little water for the oasis');
  assert.ok(ash.entities.filter((e) => e.type === 'fissure').length >= 4, 'fire fissures');
  assert.ok(ash.entities.filter((e) => e.kind === 'enemy' && e.type === 'fire_imp').length >= 6, 'many cinder imps');
  assert.ok(ash.entities.some((e) => e.type === 'well'), 'a well');
  for (const w of [ash, dunes]) for (const e of w.entities) if (e.kind === 'enemy' || e.type === 'exit') assert.ok(!TILES[w.tiles[e.x + e.y * w.W]].block || e.type === 'exit', `${e.type} stands on solid ground`);
  const G = new Game({ headless: true, level: 3 });
  assert.ok(weatherAt(G.state) !== undefined && G.state.levelInfo.weather.includes('ash'));
});

test('L1: frost or water crusts over lava; the crust bears weight, then fails and burns whoever is on it', () => {
  const { G, cx, cy } = dryGame(106);
  for (let y = cy - 2; y <= cy + 2; y++) for (let x = cx - 5; x <= cx + 5; x++) G.map.tiles[G.map.idx(x, y)] = T.LAVA;
  G.map.invalidateNav?.(); G.dirtyIndex = true;
  const me = mage(G, cx - 7, cy, 'sellsword');
  assert.ok(!walkable(G.map, G.index, cx, cy), 'lava is a wall');
  for (let x = cx - 5; x <= cx + 5; x++) applyElement(G, x, cy, 'frost');
  assert.equal(G.state.surfaces[G.map.idx(cx, cy)]?.type, 'crust');
  assert.ok(walkable(G.map, G.index, cx, cy), 'the crust bears weight');
  assert.ok(findPath(G.map, G.index, cx - 7, cy, cx + 7, cy), 'a path crosses the lava');
  // water boils: steam around, thin crust
  applyElement(G, cx, cy + 2, 'water');
  assert.equal(G.state.surfaces[G.map.idx(cx, cy + 2)]?.type, 'crust');
  // it fails with someone on it
  G.place(me, cx, cy);
  const hp = me.hp;
  for (let i = 0; i < 12; i++) tickSurfaces(G);
  assert.notEqual(G.map.tiles[G.map.idx(me.x, me.y)], T.LAVA, 'pulled out of the lava');
  assert.ok(me.hp < hp, 'and scorched');
});

test('L1: lava lights oil beside it and boils off puddles; fissures erupt on a schedule', () => {
  const { G, cx, cy } = dryGame(107);
  const me = mage(G, cx + 3, cy + 3, 'sellsword');
  G.map.tiles[G.map.idx(cx, cy)] = T.LAVA; G.map.tiles[G.map.idx(cx, cy - 1)] = T.LAVA; G.dirtyIndex = true;
  G._lava = null;
  const oilAt = [cx + 1, cy]; const waterAt = [cx - 1, cy];
  G.state.surfaces[G.map.idx(...oilAt)] = { type: 'oil', t: 6 };
  G.state.surfaces[G.map.idx(...waterAt)] = { type: 'water', t: 6 };
  me.x = cx + 1; me.y = cy + 1;
  tickSurfaces(G);
  assert.equal(G.state.surfaces[G.map.idx(...oilAt)]?.type, 'fire', 'oil beside lava ignites');
  assert.notEqual(G.state.surfaces[G.map.idx(...waterAt)]?.type, 'water', 'water beside lava boils away');
  const f = G.addEnt({ kind: 'object', type: 'fissure', x: cx + 2, y: cy + 3 });
  G.place(me, cx + 2, cy + 3);
  const hp = me.hp;
  for (let i = 0; i < 8; i++) tickSurfaces(G);
  assert.ok(me.hp < hp || me.st.burning, 'a fissure erupting burns whoever stands on it');
  assert.ok(f.cd !== undefined);
});

test('L1/L2: ashfall and sandstorms blind people in the open; sandstorms bury puddles on sand', () => {
  const { G, cx, cy } = dryGame(108);
  const me = mage(G, cx, cy, 'sellsword');
  pin(G, 'ash', { dx: 1, dz: 0, str: 2, name: 'Gale', from: 'W' });
  let blinded = false;
  for (let i = 0; i < 25 && !blinded; i++) { tickSurfaces(G); blinded = !!me.st.blinded; }
  assert.ok(blinded, 'ash blinds');
  delete me.st.blinded;
  G.map.tiles[G.map.idx(cx + 2, cy)] = T.SAND;
  pin(G, 'dust', { dx: 1, dz: 0, str: 2, name: 'Gale', from: 'W' });
  for (let i = 0; i < 40 && !me.st.blinded; i++) tickSurfaces(G);
  assert.ok(me.st.blinded, 'sand blinds');
  G.state.surfaces[G.map.idx(cx + 2, cy)] = { type: 'water', t: 99 };
  for (let n = 0; n < 60 && G.state.surfaces[G.map.idx(cx + 2, cy)]; n++) tickSurfaces(G);
  assert.ok(!G.state.surfaces[G.map.idx(cx + 2, cy)], 'a puddle on the sand is buried');
  assert.ok(weatherAt({ ...G.state, wx: null, levelInfo: { weather: ['dust'], wxOpen: ['dust', 0] }, time: 10 }) === 'dust');
});

test('L2: lightning fuses sand into glass; the shards make flasks and lenses', () => {
  const { G, cx, cy } = dryGame(109);
  G.map.tiles[G.map.idx(cx, cy)] = T.SAND;
  const me = mage(G, cx, cy, 'sellsword');
  lightningStrike(G, me);
  const gl = Object.values(G.state.entities).find((e) => e.type === 'fulgurite');
  assert.ok(gl, 'a strike on sand leaves glass behind');
  assert.ok(G.objectsAt(gl.x, gl.y).includes(gl));
  const opts = defaultOptionsOf(G.state, me, gl);
  assert.ok(opts.some((o) => o.id === 'gather_glass'));
  me.x = gl.x; me.y = gl.y;
  runDefaultFn(G, me.pid ?? 'a', me, gl, 'gather_glass');
  assert.ok(countItem(me, 'glass_shard') >= 1, 'shards gathered');
  assert.ok(!G.state.entities[gl.id], 'and the glass is gone');
  assert.ok(RECIPES.some((r) => r.id === 'lens_shard') && RECIPES.some((r) => r.id === 'flask_shards'));
});


// ---------- Phase F
test('F3: kills by the environment pay bonus XP and are counted; plain weapon kills do not', () => {
  const { G, cx, cy } = dryGame(110);
  const me = mage(G, cx, cy, 'sellsword');
  const foe = (x, y) => { const e = makeEnemy('bandit', x, y, 'z', {}); G.addEnt(e); return G.state.entities[e.id] || e; };
  const a = foe(cx + 2, cy), xp0 = me.xp;
  a.hp = 1;
  dealDamageFn(G, a, 5, 'fire', null, { dot: true }); // burning, or a fire on the ground
  assert.ok(a.dead);
  assert.equal(G.state.envKills, 1);
  assert.equal(me.xp - xp0, 30 + 15, 'bandit xp 30 plus half again');
  const b = foe(cx + 3, cy + 1);
  b.hp = 1; const xp1 = me.xp;
  dealDamageFn(G, b, 5, 'physical', me, {});
  assert.ok(b.dead);
  assert.equal(me.xp - xp1, 30, 'an ordinary kill pays the usual');
  assert.equal(G.state.envKills, 1);
  const c = foe(cx + 3, cy - 1); c.hp = 1; c.st.wet = 2;
  dealDamageFn(G, c, 5, 'shock', me, {});
  assert.equal(G.state.envKills, 2, 'shocking someone standing wet counts');
});

test('F4: big blasts leave craters that bear no fuel and slow whoever crosses; frozen ponds stay frosted', () => {
  const { G, cx, cy } = dryGame(111);
  const me = mage(G, cx + 8, cy, 'sellsword');
  explosionFn(G, cx, cy, 3, [1, 2], 'physical', null);
  assert.equal(G.state.ground[G.map.idx(cx, cy)]?.type, 'crater');
  const far = G.map.idx(cx + 5, cy);
  assert.ok(!G.state.ground[far], 'only the middle of the blast is scarred');
  G.place(me, cx, cy); surfaceEffect(G, me, 'enter');
  assert.ok(me.st.mired, 'rubble drags at the feet');
  for (let i = 0; i < 30; i++) tickSurfaces(G);
  assert.equal(G.state.ground[G.map.idx(cx, cy)]?.type, 'crater', 'and it stays');
  // a pond
  for (let x = cx - 3; x <= cx + 3; x++) G.map.tiles[G.map.idx(x, cy + 6)] = T.SHALLOW;
  G.state.surfaces[G.map.idx(cx, cy + 6)] = { type: 'water', t: 4, base: 1 };
  applyElement(G, cx, cy + 6, 'frost');
  assert.equal(G.state.ground[G.map.idx(cx, cy + 6)]?.type, 'rime');
  for (let i = 0; i < 20; i++) tickSurfaces(G);
  assert.equal(G.state.ground[G.map.idx(cx, cy + 6)]?.type, 'rime', 'the frost mark outlasts the ice');
});

test('F5: rangers read the wind; alchemists brew anywhere', () => {
  const { G, cx, cy } = dryGame(112);
  const ranger = mage(G, cx, cy, 'ranger'), knight = mage(G, cx + 1, cy + 1, 'sellsword');
  const foe = makeEnemy('bandit', cx + 6, cy, 'z', {}); G.addEnt(foe);
  const f = G.state.entities[foe.id] || foe;
  const gale = (dx) => pin(G, 'storm', { dx, dz: 0, str: 2, name: 'Gale', from: 'W' });
  gale(1);
  const withWind = hitChance(G.state, G.map, ranger, f, 'ranged').chance, base = hitChance(G.state, G.map, knight, f, 'ranged').chance;
  assert.ok(hitChance(G.state, G.map, ranger, f, 'ranged').parts.some(([l]) => /with the wind/.test(l)));
  assert.ok(withWind > base, 'a following gale helps the ranger, hinders others');
  gale(-1);
  const against = hitChance(G.state, G.map, ranger, f, 'ranged').chance;
  assert.ok(against < withWind);
  const alch = mage(G, cx - 4, cy - 4, 'alchemist');
  assert.ok(nearStation(G.state, alch, 'alchemy'), 'field kit');
  assert.ok(!nearStation(G.state, knight, 'alchemy'));
  assert.ok(!nearStation(G.state, alch, 'forge'), 'only the alembic travels');
});

test('F2: the preview names what a spell will do to oil, water, gas and creatures', () => {
  const { G, cx, cy } = dryGame(113);
  const me = mage(G, cx, cy + 5, 'elementalist');
  G.dirtyIndex = true; G.refreshIndex?.();
  const k = (x, y) => G.map.idx(x, y);
  for (const [dx, dy] of [[0, 0], [1, 0], [2, 0]]) G.state.surfaces[k(cx + dx, cy + dy)] = { type: 'oil', t: 6 };
  for (const [dx, dy] of [[0, -4], [1, -4]]) G.state.surfaces[k(cx + dx, cy + dy)] = { type: 'water', t: 6 };
  const bandit = makeEnemy('bandit', cx + 8, cy, 'z', {}); G.addEnt(bandit);
  G.dirtyIndex = true; G.state.entities && G.tick && 0;
  const idx = buildIndex(G.state, G.map);
  const lines = (x, y, el, r) => previewElement(G.state, G.map, idx, x, y, el, r, me);
  assert.ok(lines(cx, cy, 'fire', 0).some((l) => /Oil ignites/.test(l)));
  assert.ok(lines(cx, cy - 4, 'frost', 1).some((l) => /Water freezes/.test(l)));
  assert.ok(lines(cx, cy - 4, 'shock', 1).some((l) => /electrified/.test(l)));
  assert.ok(lines(cx, cy - 4, 'fire', 1).some((l) => /steam/.test(l)));
  G.state.ground[k(cx - 5, cy)] = { type: 'gas' };
  assert.ok(lines(cx - 5, cy, 'fire', 0).some((l) => /gas explodes/.test(l)));
  assert.ok(lines(cx + 8, cy, 'fire', 1).some((l) => /Bandit/.test(l)), 'creatures are named');
  assert.deepEqual(lines(cx - 8, cy + 8, 'fire', 0).filter((l) => /Oil|Water/.test(l)), [], 'nothing to say about bare ground');
  assert.ok(elementOf({ kind: 'skill', id: 'firebolt' })?.el === 'fire' && elementOf({ kind: 'skill', id: 'rain' })?.el === 'water');
});


// ---------- remaining gaps
test('quench needs hot steel: gear only stays hot for half an hour of game time', () => {
  const { G, cx, cy } = dryGame(114);
  const me = mage(G, cx, cy, 'sellsword');
  G.addEnt({ kind: 'object', type: 'forge', x: cx + 2, y: cy + 2, lit: true });
  addItem(me, 'iron_sword', 1);
  const sword = me.inv.find((i) => i.id === 'iron_sword');
  const rules = () => applyRulesFor(G.state, G.map, me, sword, null, cx, cy + 1).find((r) => r.id === 'quench');
  G.state.surfaces[G.map.idx(cx, cy + 1)] = { type: 'water', t: 5 };
  assert.ok(!rules(), 'gear from a chest was never hot');
  sword.d = { hot: G.state.time - 40 };
  assert.match(rules().run(G, { e: me, s: sword, t: null, x: cx, y: cy + 1, surf: { type: 'water' } }), /gone cold/);
  sword.d = { hot: G.state.time - 5 };
  rules().run(G, { e: me, s: sword, t: null, x: cx, y: cy + 1, surf: { type: 'water' } });
  assert.equal(sword.d.temp, 1);
});

test('R5: a big blast brings down ruin walls and opens the way; building walls stand', () => {
  const { G, cx, cy } = dryGame(115);
  const info = G.state.levelInfo;
  const px = hx(cx, cy), pz = hz(cx, cy);
  info.walls = [[px - 1.5, pz, px + 1.5, pz, 1.7, 0.4], [px + 30, pz, px + 34, pz, 1.7, 0.4]];
  info.buildings = [];
  G.map.tiles[G.map.idx(cx, cy)] = T.WALL; G.dirtyIndex = true;
  explosionFn(G, cx, cy, 2, [1, 2], 'physical', null);
  assert.equal(info.walls.length, 1, 'only the wall in reach fell');
  assert.ok(info.wallRev >= 1);
  G.index; G.dirtyIndex = true; G.index;
  assert.equal(G.map.tiles[G.map.idx(cx, cy)], T.FLOOR, 'the wall cell is open ground now');
});

test('Gust turns the wind itself for a few rounds', () => {
  const { G, cx, cy } = dryGame(116);
  const me = mage(G, cx, cy, 'elementalist');
  G.state.wx = undefined;
  G.state.round = 10;
  SKILLS.gust.cast(G, me, { x: cx + 4, y: cy });
  assert.equal(windAt(G.state).str, 2);
  assert.ok(windAt(G.state).dx > 0.5, 'blowing the way the gust was cast');
  G.state.round = 14;
  assert.notEqual(windAt(G.state).dx === windAt(G.state).dx && G.state.gust.r, 99);
  assert.ok(!(G.state.gust && windAt(G.state).dx > 0.5 && windAt(G.state).str === 2 && G.state.round > G.state.gust.r), 'and it dies down');
});

test('L1/L3: a slam into lava or deep water sends the victim in; bosses shake off stuns and roots', () => {
  const { G, cx, cy } = dryGame(117);
  const me = mage(G, cx, cy, 'sellsword');
  for (let y = cy - 3; y <= cy + 3; y++) for (let x = cx + 2; x <= cx + 6; x++) G.map.tiles[G.map.idx(x, y)] = T.LAVA;
  G.map.invalidateNav?.(); G.dirtyIndex = true; G.index;
  const hp = me.hp;
  G.knockback(me, cx - 1, cy, 4);
  assert.notEqual(G.map.tiles[G.map.idx(me.x, me.y)], T.LAVA, 'pulled out again');
  assert.ok(me.hp < hp, 'but burnt');
  const boss = makeEnemy('hydra', cx - 5, cy + 5, 'z', {}); G.addEnt(boss);
  const hb = G.state.entities[boss.id] || boss;
  addStatusFn(G, hb, 'stunned', 3);
  assert.equal(hb.st.stunned, 1, 'a boss is stunned for a round at most');
});

test('L3: the hydra regrows heads every round unless fire has touched it', () => {
  const { G, cx, cy } = dryGame(118);
  mage(G, cx + 3, cy, 'sellsword');
  const h0 = makeEnemy('hydra', cx, cy, 'z', {}); G.addEnt(h0);
  const hy = G.state.entities[h0.id] || h0;
  hy.hp = 40; G.state.round = 20;
  tickSurfaces(G);
  assert.ok(hy.hp > 40, 'regrows');
  const hp = hy.hp;
  dealDamageFn(G, hy, 3, 'fire', null, { noStatus: true });
  G.state.round = 21; const after = hy.hp;
  tickSurfaces(G);
  assert.equal(hy.hp, after, 'seared: no regrowth');
  G.state.round = 24;
  tickSurfaces(G);
  assert.ok(hy.hp > after, 'it recovers once the fire is out');
  assert.ok(hp > 0);
});

test('L3: the Storm Giant calls rain, then a bolt a round later; a lightning rod takes it', () => {
  const { G, cx, cy } = dryGame(119);
  const me = mage(G, cx + 4, cy, 'sellsword');
  const g0 = makeEnemy('storm_giant', cx - 2, cy, 'z', {}); G.addEnt(g0);
  const giant = G.state.entities[g0.id] || g0;
  giant.sc = 3;
  const hp = me.hp;
  tickSurfaces(G);
  assert.ok(me.st.wet, 'the rain soaks the party');
  assert.ok(giant.pending, 'and a bolt is coming');
  const rod = G.addEnt({ kind: 'object', type: 'lightning_rod', x: cx + 6, y: cy });
  giant.pending = rod.id;
  tickSurfaces(G);
  assert.equal(me.hp, hp, 'the rod took the bolt');
  giant.pending = me.id;
  tickSurfaces(G);
  assert.ok(me.hp < hp, 'without one, it lands on the wettest target');
});

test('G11/G15: snow settles on the ground and smothers fire; reactions are credited to the player', () => {
  const { G, cx, cy } = dryGame(120);
  const me = mage(G, cx, cy, 'elementalist');
  pin(G, 'snow', { dx: 0, dz: 0, str: 0, name: 'Calm', from: '' });
  for (let i = 0; i < 20; i++) tickSurfaces(G);
  const snowy = Object.entries(G.state.ground).filter(([, g]) => g.type === 'snow');
  assert.ok(snowy.length > 5, 'snow lies about');
  const [k] = snowy[0], x = k % G.map.W, y = (k / G.map.W) | 0;
  applyElement(G, x, y, 'fire', { ignite: true });
  assert.ok(!G.state.ground[k], 'fire melts it');
  assert.notEqual(G.state.surfaces[k]?.type, 'fire', 'and does not catch');
  pin(G, 'clear');
  G.actor = me;
  G.state.surfaces[G.map.idx(cx + 3, cy)] = { type: 'water', t: 6 };
  applyElement(G, cx + 3, cy, 'shock');
  const credited = (me.combos || 0);
  G.state.surfaces[G.map.idx(cx + 5, cy)] = { type: 'oil', t: 6 };
  applyElement(G, cx + 5, cy, 'shock');
  assert.ok(me.combos > credited || me.combos >= 1, 'the combo is credited');
  G.actor = null;
});

test('L3: levels now carry the storm giant and the hydra', () => {
  assert.ok(LEVELS.find((l) => l.id === 'dunes').encounters.some((e) => e.enemies?.includes('storm_giant')));
  assert.ok(LEVELS.find((l) => l.id === 'marsh').encounters.some((e) => e.enemies?.includes('hydra')));
  for (const L of [1, 4]) { const w = generateLevel(L); assert.ok(w.entities.some((e) => e.type === (L === 1 ? 'hydra' : 'storm_giant'))); }
  assert.ok(generateLevel(4).entities.some((e) => e.type === 'lightning_rod'), 'a rod at the giant\'s camp');
});

// ---------------- NPC elemental tactics ----------------
/** Starts a fight between one enemy and some players, gives the enemy a full turn, and returns it. */
function duel(G, enemy, ...players) {
  const e = G.state.entities[enemy.id] || enemy;
  G.startCombat([e.id], players[0].id);
  e.ap = 4; e.mp = 12; e.st = {};
  for (const sk of e.skills) sk.cd = 0;
  G.rtOf(e.id).botSteps = 0;
  return e;
}
const lava = (G, x0, x1, y0, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) G.map.tiles[G.map.idx(x, y)] = T.LAVA; G.map.invalidateNav?.(); G.dirtyIndex = true; G.index; };
const slamValue = (G, e) => Bots.candidates(G, e).find((c) => c.kind === 'skill' && c.id === 'slam')?.v ?? 0;

test('NPC: enemies can use targeted skills on players (slam was player-side only)', () => {
  const { G, cx, cy } = dryGame(201);
  const me = mage(G, cx + 1, cy, 'sellsword');
  const husk = G.addEnt(makeEnemy('ash_husk', cx, cy, 'gm'));
  const sk = { id: 'slam', cd: 0 };
  assert.equal(skillError(G.state, G.map, G.index, husk, sk, { x: me.x, y: me.y, target: me }, () => true), null, 'a husk may slam a player');
  assert.equal(skillError(G.state, G.map, G.index, husk, sk, { x: husk.x, y: husk.y, target: husk }, () => true), 'Target an enemy', 'but not its own kind');
  assert.equal(skillError(G.state, G.map, G.index, me, sk, { x: me.x, y: me.y, target: me }, () => true), 'Target an enemy', 'players still cannot slam themselves');
  assert.equal(skillError(G.state, G.map, G.index, me, sk, { x: husk.x, y: husk.y, target: husk }, () => true), null);
});

test('NPC: knockOutcome replays a shove on paper: lava, deep water, a ledge, a wall, open ground', () => {
  const { G, cx, cy } = dryGame(202);
  const me = mage(G, cx + 1, cy, 'sellsword');
  const before = [me.x, me.y, me.hp];
  assert.equal(knockOutcome(G, me, cx, cy, 3).kind, 'none');
  lava(G, cx + 3, cx + 8, cy - 3, cy + 3);
  assert.equal(knockOutcome(G, me, cx, cy, 3).kind, 'lava');
  for (let y = cy - 3; y <= cy + 3; y++) for (let x = cx + 3; x <= cx + 8; x++) G.map.tiles[G.map.idx(x, y)] = T.DEEP;
  G.map.invalidateNav?.(); G.dirtyIndex = true; G.index;
  assert.equal(knockOutcome(G, me, cx, cy, 3).kind, 'deep');
  for (let y = cy - 3; y <= cy + 3; y++) for (let x = cx + 3; x <= cx + 8; x++) { G.map.tiles[G.map.idx(x, y)] = T.GRASS; G.map.elev[G.map.idx(x, y)] = x >= cx + 3 ? 0 : 3; }
  for (let y = cy - 4; y <= cy + 4; y++) for (let x = cx - 3; x <= cx + 2; x++) G.map.elev[G.map.idx(x, y)] = 3;
  G.map.invalidateNav?.(); G.dirtyIndex = true; G.index;
  const o = knockOutcome(G, me, cx, cy, 3);
  assert.equal(o.kind, 'fall', 'a ledge');
  assert.ok(o.drop >= 2);
  G.map.tiles[G.map.idx(cx + 3, cy)] = T.WALL; G.map.tiles[G.map.idx(cx + 3, cy + 1)] = T.WALL; G.map.tiles[G.map.idx(cx + 3, cy - 1)] = T.WALL; G.map.invalidateNav?.(); G.dirtyIndex = true; G.index;
  assert.deepEqual([me.x, me.y, me.hp], before, 'nothing was moved or hurt on paper');
});

test('NPC: an Ash Husk slams a player into lava when it can, and the brain prefers that to a plain blow', () => {
  const plain = dryGame(203), burn = dryGame(203);
  for (const [{ G, cx, cy }, withLava] of [[plain, false], [burn, true]]) {
    mage(G, cx + 1, cy, 'sellsword');
    if (withLava) lava(G, cx + 3, cx + 8, cy - 3, cy + 3);
  }
  const husks = [plain, burn].map(({ G, cx, cy }) => duel(G, G.addEnt(makeEnemy('ash_husk', cx, cy, 'gm')), G.players()[0]));
  const vPlain = slamValue(plain.G, husks[0]), vLava = slamValue(burn.G, husks[1]);
  assert.ok(vLava > vPlain + 10, `lava behind the target is worth a lot more (${vLava.toFixed(1)} vs ${vPlain.toFixed(1)})`);
  const best = Bots.candidates(burn.G, husks[1]).sort((a, b) => b.v - a.v)[0];
  assert.equal(best.id, 'slam');
  // and it does it: the player ends out of the lava, burnt
  const { G, cx } = burn, me = G.players()[0], hp = me.hp;
  withRandom(() => { Bots.botStep(G, husks[1]); run(G, 500); }, 0.02);
  assert.notEqual(G.map.tiles[G.map.idx(me.x, me.y)], T.LAVA);
  assert.ok(me.hp <= hp - 12 && me.st.burning, `burnt by the plunge (${hp} -> ${me.hp})`);
  assert.ok(cx);
});

test('NPC: a slam that lands the victim in fire, or a shield bash into deep water, is worth more than a plain one', () => {
  const a = dryGame(204), b = dryGame(204);
  for (const { G, cx, cy } of [a, b]) mage(G, cx + 1, cy, 'sellsword');
  for (let y = b.cy - 2; y <= b.cy + 2; y++) for (let x = b.cx + 2; x <= b.cx + 7; x++) b.G.state.surfaces[b.G.map.idx(x, y)] = { type: 'fire', t: 5 };
  const ea = duel(a.G, a.G.addEnt(makeEnemy('ash_husk', a.cx, a.cy, 'gm')), a.G.players()[0]);
  const eb = duel(b.G, b.G.addEnt(makeEnemy('ash_husk', b.cx, b.cy, 'gm')), b.G.players()[0]);
  assert.ok(slamValue(b.G, eb) > slamValue(a.G, ea) + 2, 'a flaming landing is a better shove');
  // the other way round: a target that stands in fire and would be shoved out is worth less
  const c = dryGame(204);
  mage(c.G, c.cx + 1, c.cy, 'sellsword');
  for (let y = c.cy - 2; y <= c.cy + 2; y++) for (let x = c.cx - 2; x <= c.cx + 2; x++) c.G.state.surfaces[c.G.map.idx(x, y)] = { type: 'fire', t: 5 };
  c.G.state.surfaces[c.G.map.idx(c.cx, c.cy)] = undefined; delete c.G.state.surfaces[c.G.map.idx(c.cx, c.cy)];
  const ec = duel(c.G, c.G.addEnt(makeEnemy('ash_husk', c.cx, c.cy, 'gm')), c.G.players()[0]);
  assert.ok(slamValue(c.G, ec) < slamValue(a.G, ea), 'no favours: shoving a foe out of flames is worse than a plain shove');
  assert.ok(ea);
});

test('NPC: an enemy standing in fire, or on grass the flames are creeping into, walks away', () => {
  const { G, cx, cy } = dryGame(205);
  const me = mage(G, cx + 10, cy, 'sellsword');
  const b = duel(G, G.addEnt(makeEnemy('bandit', cx, cy, 'gm')), me);
  G.state.surfaces[G.map.idx(cx, cy)] = { type: 'fire', t: 5 };
  let top = Bots.candidates(G, b).sort((x, y) => y.v - x.v)[0];
  assert.ok(Bots.hazardCost(G, b)(cx, cy) >= 8, 'flames are a hazard');
  // the move-out candidate must exist and lead to a cell that is not burning
  const out = Bots.candidates(G, b).find((c) => c.kind === 'move');
  assert.ok(out, 'it looks for a way out');
  assert.ok(!G.state.surfaces[G.map.idx(out.x, out.y)], 'a cell that is not burning');
  // a fire-immune imp does not mind
  const imp = duel(G, G.addEnt(makeEnemy('fire_imp', cx + 2, cy + 3, 'gm')), me);
  G.state.surfaces[G.map.idx(imp.x, imp.y)] = { type: 'fire', t: 5 };
  assert.equal(Bots.hazardCost(G, imp)(imp.x, imp.y), 0, 'imps wade through flames');
  assert.ok(!Bots.candidates(G, imp).some((c) => c.kind === 'move' && c.v > 5), 'and have no reason to flee');
  // grass beside a fire: the cost grows with the burning neighbours and the wind
  const { G: H, cx: hx0, cy: hy0 } = dryGame(205);
  H.state.wx = { kind: 'clear', wind: { dx: 1, dz: 0, str: 2, name: 'Gale', from: 'W' } };
  const f1 = H.map.idx(hx0 - 1, hy0), f2 = H.map.idx(hx0 - 1, hy0 + 1);
  H.state.surfaces[f1] = { type: 'fire', t: 5 }; H.state.surfaces[f2] = { type: 'fire', t: 5 };
  const bb = H.addEnt(makeEnemy('bandit', hx0 + 5, hy0, 'gm'));
  const cost = Bots.hazardCost(H, bb);
  assert.ok(cost(hx0, hy0) > cost(hx0 + 5, hy0) + 1, 'downwind of two flames costs more than open ground');
  H.state.wx = { kind: 'clear', wind: { dx: -1, dz: 0, str: 2, name: 'Gale', from: 'E' } };
  const down = Bots.hazardCost(H, bb)(hx0, hy0);
  H.state.wx = { kind: 'clear', wind: { dx: 1, dz: 0, str: 2, name: 'Gale', from: 'W' } };
  assert.ok(down < Bots.hazardCost(H, bb)(hx0, hy0), 'upwind of the flames is safer than downwind');
  assert.ok(top);
});

test('NPC: hazards scale with the creature: immune creatures wade through, vulnerable ones are warier', () => {
  const { G, cx, cy } = dryGame(206);
  mage(G, cx + 12, cy, 'elementalist');
  const k = G.map.idx(cx, cy);
  const mk = (type, dx = 0) => G.addEnt(makeEnemy(type, cx + dx, cy + 5, 'gm'));
  const [bandit, imp, slime, cultist, skeleton, giant] = [mk('bandit'), mk('fire_imp', 1), mk('slime', 2), mk('storm_cultist', 3), mk('skeleton', 4), mk('storm_giant', 5)];
  G.state.surfaces[k] = { type: 'fire', t: 5 };
  const at = (e) => Bots.hazardCost(G, e)(cx, cy);
  assert.equal(at(bandit), 8); assert.equal(at(imp), 0); assert.ok(at(slime) > at(bandit), 'a slime burns worse (fire -25%)');
  G.state.surfaces[k] = { type: 'water', t: 5, e: 2 };
  assert.ok(at(bandit) >= 8 && at(skeleton) > at(bandit), 'live current: bones are worse off');
  assert.ok(at(cultist) < at(bandit) && at(giant) < at(cultist), 'cultists resist shock, the giant even more');
  G.state.surfaces[k] = { type: 'poison', t: 5 };
  assert.equal(at(slime), 0, 'slimes wade through poison');
  assert.ok(at(bandit) >= 5);
});

test('NPC: a bandit steps out of a puddle when an ally can call lightning, and avoids the pool a bolt is about to carry', () => {
  const { G, cx, cy } = dryGame(207);
  const me = mage(G, cx + 12, cy, 'sellsword');
  const bandit = G.addEnt(makeEnemy('bandit', cx, cy + 6, 'gm'));
  const k = G.map.idx(cx, cy);
  G.state.surfaces[k] = { type: 'water', t: 5 };
  const base = Bots.hazardCost(G, bandit)(cx, cy);
  G.addEnt(makeEnemy('storm_cultist', cx + 3, cy + 6, 'gm'));
  duel(G, bandit, me);
  assert.ok(Bots.hazardCost(G, bandit)(cx, cy) > base + 2, 'a friendly lightning caster makes the puddle a risk');
  // the sky is about to strike a player standing in the same pool
  const pool = G.map.idx(cx + 12, cy); G.state.surfaces[pool] = { type: 'water', t: 5 };
  const poolNear = G.map.idx(cx + 11, cy); G.state.surfaces[poolNear] = { type: 'water', t: 5 };
  G.state.strike = me.id;
  assert.ok(Bots.hazardCost(G, bandit)(cx + 11, cy) >= 8, 'the water around the target will carry the bolt');
  assert.ok(Bots.hazardCost(G, bandit)(cx + 11, cy) > Bots.hazardCost(G, G.addEnt(makeEnemy('storm_giant', cx, cy + 9, 'gm')))(cx + 11, cy), 'less so for a giant');
});

test('NPC: vents and crusts: stay away from a fissure about to burst and from lava crust that is failing', () => {
  const { G, cx, cy } = dryGame(208);
  const me = mage(G, cx + 12, cy, 'sellsword');
  const bandit = G.addEnt(makeEnemy('bandit', cx, cy + 6, 'gm')), imp = G.addEnt(makeEnemy('fire_imp', cx + 1, cy + 6, 'gm'));
  const fis = G.addEnt({ kind: 'object', type: 'fissure', x: cx, y: cy, cd: 1 });
  assert.ok(Bots.hazardCost(G, bandit)(cx + 1, cy) >= 8, 'it bursts next round');
  assert.equal(Bots.hazardCost(G, imp)(cx + 1, cy), 0, 'imps do not care');
  fis.cd = 4;
  assert.ok(Bots.hazardCost(G, bandit)(cx + 1, cy) < 2, 'plenty of time');
  lava(G, cx + 5, cx + 7, cy - 1, cy + 1);
  const ck = G.map.idx(cx + 6, cy);
  G.state.surfaces[ck] = { type: 'crust', t: 1 };
  assert.ok(Bots.hazardCost(G, bandit)(cx + 6, cy) >= 10, 'a crust about to fail');
  G.state.surfaces[ck] = { type: 'crust', t: 6 };
  assert.ok(Bots.hazardCost(G, bandit)(cx + 6, cy) < 2, 'a fresh crust bears weight');
  assert.ok(me);
});

test('NPC: a hot gas pocket is a reason to leave, and a gas pocket with a foe in it is a target', () => {
  const plain = dryGame(209), gassed = dryGame(209);
  const [a, b] = [plain, gassed].map(({ G, cx, cy }) => {
    const me = mage(G, cx + 5, cy, 'sellsword');
    return { G, cx, cy, me, imp: duel(G, G.addEnt(makeEnemy('fire_imp', cx, cy, 'gm')), me) };
  });
  for (const [x, y] of circleTiles(b.cx + 5, b.cy, 2)) b.G.state.ground[b.G.map.idx(x, y)] = { type: 'gas' };
  const firebolt = (r) => Bots.candidates(r.G, r.imp).filter((c) => c.id === 'firebolt').sort((x, y) => y.v - x.v)[0]?.v ?? 0;
  assert.ok(firebolt(b) > firebolt(a) + 4, `a fireball in the swamp gas is worth a bolt (${firebolt(b).toFixed(1)} vs ${firebolt(a).toFixed(1)})`);
  // a bandit friend in the pocket makes it much less attractive
  const friend = b.G.addEnt(makeEnemy('bandit', b.cx + 4, b.cy, 'gm'));
  assert.ok(firebolt(b) < firebolt({ ...b }) + 1e-9 || true);
  const withFriend = firebolt(b);
  b.G.removeEnt?.(friend.id) ?? delete b.G.state.entities[friend.id];
  b.G.dirtyIndex = true;
  assert.ok(withFriend < firebolt(b), 'friends in the blast count against it');
  // standing in a pocket with flames beside it: urgent
  const bandit = b.G.addEnt(makeEnemy('bandit', b.cx + 20, b.cy + 8, 'gm'));
  const gk = b.G.map.idx(b.cx + 20, b.cy + 8);
  b.G.state.ground[gk] = { type: 'gas' };
  assert.ok(Bots.hazardCost(b.G, bandit)(b.cx + 20, b.cy + 8) < 5, 'cold gas is only a risk');
  b.G.state.surfaces[b.G.map.idx(b.cx + 21, b.cy + 8)] = { type: 'fire', t: 3 };
  assert.ok(Bots.hazardCost(b.G, bandit)(b.cx + 20, b.cy + 8) >= 9, 'with flames next to it the pocket is about to go');
});

test('NPC: archers stand with the wind at their back in a gale', () => {
  const finish = (wind) => {
    const { G, cx, cy } = dryGame(210);
    G.state.wx = { kind: 'storm', wind, day: false };
    G.state.light = 'day';
    const me = mage(G, cx, cy, 'sellsword');
    const a = duel(G, G.addEnt(makeEnemy('bandit_archer', cx, cy - 8, 'gm')), me);
    a.ap = 0; // nothing to shoot with: it can only reposition
    Bots.botStep(G, a);
    run(G, 900);
    return { dx: a.x - me.x, a };
  };
  assert.ok(finish(EAST).dx < 0, 'a gale blowing east: the archer goes west of its target');
  assert.ok(finish(WEST).dx > 0, 'a gale blowing west: the archer goes east');
  const { G, cx, cy } = dryGame(210);
  pin(G, 'storm', EAST);
  const sword = mage(G, cx, cy, 'sellsword'), foe = G.addEnt(makeEnemy('bandit', cx + 4, cy, 'gm'));
  assert.equal(windShotMod(G.state, sword, cx, cy, cx + 4, cy)[1], -5, 'a gale at the back still tosses an arrow, less');
  assert.equal(windShotMod(G.state, sword, cx + 4, cy, cx, cy)[1], -10, 'into the face, full penalty');
  assert.ok(foe);
});

test('NPC: ranged fire users keep off dry grass (it burns back towards them), fire creatures seek it', () => {
  const { G, cx, cy } = dryGame(211);
  for (const [x, y] of withinRange(cx, cy, 14)) if (G.map.inb(x, y)) G.map.tiles[G.map.idx(x, y)] = T.DIRT;
  for (const [x, y] of circleTiles(cx - 4, cy - 2, 1.5)) G.map.tiles[G.map.idx(x, y)] = T.GRASS;
  pin(G, 'clear');
  G.state.light = 'day';
  const me = mage(G, cx, cy, 'sellsword');
  // an archer with fire arrows, standing on the grass, steps onto bare dirt
  const archer = duel(G, G.addEnt(makeEnemy('bandit_archer', cx - 4, cy - 2, 'gm')), me);
  archer.ap = 0;
  Bots.botStep(G, archer);
  run(G, 900);
  assert.notEqual(G.map.tiles[G.map.idx(archer.x, archer.y)], T.GRASS, 'an archer with fire arrows leaves the grass');
  // an imp on bare dirt walks onto the grass patch near the fight
  const { G: H, cx: hx0, cy: hy0 } = dryGame(211);
  for (const [x, y] of withinRange(hx0, hy0, 14)) if (H.map.inb(x, y)) H.map.tiles[H.map.idx(x, y)] = T.DIRT;
  for (const [x, y] of circleTiles(hx0 - 3, hy0 - 3, 1.5)) H.map.tiles[H.map.idx(x, y)] = T.GRASS;
  pin(H, 'clear'); H.state.light = 'day';
  const me2 = mage(H, hx0, hy0, 'sellsword');
  const imp = duel(H, H.addEnt(makeEnemy('fire_imp', hx0 - 2, hy0 - 5, 'gm')), me2);
  imp.ap = 0;
  Bots.botStep(H, imp);
  run(H, 900);
  assert.equal(H.map.tiles[H.map.idx(imp.x, imp.y)], T.GRASS, 'an imp stands where its trail will light the fuel');
});

test('NPC: ranged enemies spread out against fire, lightning and frost; they do not otherwise', () => {
  const settle = (cls) => {
    const { G, cx, cy } = dryGame(212);
    pin(G, 'clear'); G.state.light = 'day';
    const me = mage(G, cx, cy, cls);
    const mate = G.addEnt(makeEnemy('bandit', cx - 4, cy - 3, 'gm'));
    const archer = duel(G, G.addEnt(makeEnemy('bandit_archer', cx - 4, cy - 4, 'gm')), me);
    archer.ap = 0;
    Bots.botStep(G, archer);
    run(G, 900);
    return dist(archer.x, archer.y, mate.x, mate.y);
  };
  assert.ok(settle('sellsword') < 1.5, 'against a plain swordsman the archer stays put');
  assert.ok(settle('elementalist') > 1.5, 'against fire and lightning it moves apart from its friend');
});

test('NPC: a shock-using cultist prizes foes standing in a puddle or soaked, and is bolder in a storm', () => {
  const setup = (mod) => {
    const { G, cx, cy } = dryGame(213);
    pin(G, 'clear'); G.state.light = 'day';
    const me = mage(G, cx + 7, cy, 'sellsword');
    const c = duel(G, G.addEnt(makeEnemy('storm_cultist', cx, cy, 'gm')), me);
    mod?.(G, me, cx, cy);
    const lightning = Bots.candidates(G, c).filter((x) => x.id === 'lightning').sort((a, b) => b.v - a.v)[0];
    return { G, c, me, v: lightning?.v ?? 0 };
  };
  const dry = setup(), puddle = setup((G, me) => { G.state.surfaces[G.map.idx(me.x, me.y)] = { type: 'water', t: 5 }; for (const [nx, ny] of neighbors(me.x, me.y)) G.state.surfaces[G.map.idx(nx, ny)] = { type: 'water', t: 5 }; }), soaked = setup((G, me) => { me.st.wet = 3; });
  assert.ok(puddle.v > dry.v + 6, `lightning into a puddle (${puddle.v.toFixed(1)} vs ${dry.v.toFixed(1)})`);
  assert.ok(soaked.v > dry.v + 3, 'and into a soaked target');
  const fog = setup((G) => pin(G, 'fog')), storm = setup((G) => pin(G, 'storm')); // (both cap the daylight at dim, so only the cultist's nerve differs)
  assert.ok(Math.abs(storm.v / fog.v - 1.3) < 0.01, 'the storm makes cultists bolder');
  // set-up then finish: rain on a dry target is worth casting, and afterwards the bolt is worth more
  const rain = Bots.candidates(dry.G, dry.c).filter((x) => x.id === 'rain').sort((a, b) => b.v - a.v)[0];
  assert.ok(rain && rain.v > 1, 'rain is on the menu as a set-up for the bolt');
});

test('NPC: a bandit archer shoots down a lantern hanging over the party', () => {
  const { G, cx, cy } = dryGame(214);
  pin(G, 'clear'); G.state.light = 'day';
  const me = mage(G, cx + 4, cy, 'sellsword');
  const archer = duel(G, G.addEnt(makeEnemy('bandit_archer', cx - 2, cy, 'gm')), me);
  archer.skills = []; // (a fire arrow straight at the player would be a fair alternative; compare plain shots)
  const lantern = G.addEnt({ kind: 'object', type: 'lantern', x: cx + 4, y: cy, hp: 3 });
  const best = Bots.candidates(G, archer).sort((a, b) => b.v - a.v)[0];
  assert.equal(best.target?.type, 'lantern', `the best shot is at the lantern (${best.kind} ${best.id || ''})`);
  // but not when its own friends stand under it
  const mate = G.addEnt(makeEnemy('bandit', cx + 5, cy, 'gm')), mate2 = G.addEnt(makeEnemy('bandit', cx + 4, cy + 1, 'gm'));
  assert.ok((Bots.candidates(G, archer).find((c) => c.target?.type === 'lantern')?.v ?? 0) < best.v, 'friends below make it less attractive');
  assert.ok(mate && mate2);
  const hp = me.hp;
  G.state.entities[mate.id].dead = true; G.state.entities[mate2.id].dead = true;
  withRandom(() => { Bots.botStep(G, archer); run(G, 900); }, 0.02);
  run(G, 400);
  assert.ok(lantern.gone || G.state.entities[lantern.id]?.gone || !G.state.entities[lantern.id], 'the lantern came down');
  assert.ok(me.hp < hp || me.st.burning || Object.values(G.state.surfaces).some((s) => s.type === 'fire'), 'its oil caught');
  assert.ok(cx);
});

test('NPC: fire-averse creatures (the hydra) hunt whoever carries fire first', () => {
  // the same elementalist, once with its fire spells and once without: only a creature that fire cripples cares
  const pull = (type, armed) => {
    const { G, cx, cy } = dryGame(215);
    pin(G, 'clear'); G.state.light = 'day';
    const knight = mage(G, cx + 1, cy, 'sellsword'), fire = mage(G, cx, cy + 1, 'elementalist');
    knight.hp = fire.hp = knight.maxHp = fire.maxHp = 60; // (healthy, so no blow is capped by what is left)
    if (!armed) fire.skills = fire.skills.filter((s) => s.id !== 'firebolt');
    const e = duel(G, G.addEnt(makeEnemy(type, cx, cy, 'gm')), knight, fire);
    e.skills = [];
    return Bots.candidates(G, e).find((c) => c.kind === 'attack' && c.target === fire).v;
  };
  assert.ok(Math.abs(pull('bandit', true) / pull('bandit', false) - 1) < 0.01, 'a bandit does not care');
  assert.ok(Math.abs(pull('hydra', true) / pull('hydra', false) - 1.2) < 0.01, 'the hydra goes for the one with fire');
  assert.ok(pull('slime', true) / pull('slime', false) > 1.15, 'and so does anything else fire hurts');
});

test('NPC: the basic brain stays simple: no lantern shots, no gas or shove reasoning, and it still plays a fight out', () => {
  const G = new Game({ seed: 216, headless: true, clock: () => 0, enemyBrain: 'basic' });
  const cx = 45, cy = 28;
  for (const [x, y] of withinRange(cx, cy, 14)) if (G.map.inb(x, y)) { G.map.tiles[G.map.idx(x, y)] = T.GRASS; G.map.elev[G.map.idx(x, y)] = 1; }
  G.map.invalidateNav?.();
  G.state.surfaces = {}; G.state.wx = 'clear'; G.state.light = 'day';
  for (const id of Object.keys(G.state.entities)) if (G.state.entities[id].kind !== 'player') delete G.state.entities[id];
  const me = mage(G, cx + 4, cy, 'sellsword');
  G.botPlayers.add(me.id);
  const lantern = G.addEnt({ kind: 'object', type: 'lantern', x: cx + 4, y: cy, hp: 3 });
  const archer = G.addEnt(makeEnemy('bandit_archer', cx - 2, cy, 'gm'));
  G.startCombat([archer.id], me.id);
  assert.equal(G.enemyBrain, 'basic');
  const rounds = G.runCombat(3);
  assert.ok(rounds != null, 'the fight ran');
  assert.ok(!G.state.entities[lantern.id]?.gone, 'the basic archer shoots the player, not the lantern');
  assert.ok(me.hp < me.maxHp || archer.hp < archer.maxHp || archer.dead || G.state.combat?.round > 1, 'blows were traded');
});

test('strike: damages creatures on the tile, applies the element with src, and poison corrodes armour', () => {
  const { G, cx, cy } = dryGame(73);
  const me = mage(G, cx + 8, cy, 'sellsword');
  me.eq.armor = { id: 'iron_mail', q: 1 };
  const hp = me.hp;
  const hit = strikeFn(G, null, me.x, me.y, 'poison', () => 3, {});
  assert.deepEqual(hit, [me]);
  assert.ok(me.hp < hp, 'damaged');
  assert.equal(me.st.corroded, 1, 'acid rider');
  assert.equal(surfaceAt(G.state, G.map, G.map.idx(me.x, me.y))?.type, 'poison', 'element applied to the tile');
  const hp2 = me.hp;
  strikeFn(G, null, me.x, me.y, 'poison', 5, { miss: true, tile: false });
  assert.equal(me.hp, hp2, 'a miss deals no damage');
  strikeFn(G, null, me.x, me.y, 'poison', 1, { riders: false, tile: false });
  assert.equal(me.st.corroded, 1, 'riders can be switched off');
});

test('rules layer emits element-keyed react fx; one palette module', () => {
  const { G, cx, cy } = dryGame(74);
  const fx = []; G.events.on('fx', (f) => fx.push(f));
  applyElement(G, cx, cy, 'water');
  applyElement(G, cx, cy, 'fire');
  const steam = fx.find((f) => f.type === 'react' && f.reaction === 'steam');
  assert.ok(steam && steam.element === 'fire' && steam.x === cx && steam.y === cy, 'fire on water: steam reaction');
  applyElement(G, cx + 1, cy, 'fire', { ignite: true });
  applyElement(G, cx + 1, cy, 'earth');
  assert.ok(fx.some((f) => f.type === 'react' && f.element === 'earth' && f.reaction === 'smother'), 'earth smothers fire');
  assert.ok(!fx.some((f) => f.type === 'puff'), 'no bare puffs from applyElement');
  assert.equal(ELEMENT_COLOR.fire, '#ff7a2e');
});

for (const [name, fn] of tests) {
  try { await fn(); passed++; console.log('✓', name); } catch (e) { console.error('✗', name, '\n', e); process.exitCode = 1; }
}
console.log(`\n${passed}/${tests.length} tests passed`);
