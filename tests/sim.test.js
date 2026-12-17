// Headless smoke tests for the simulation (node tests/sim.test.js)
import assert from 'node:assert/strict';
import { Game } from '../js/sim/game.js';
import { countItem, makeEnemy, speedOf, moveRange } from '../js/sim/entities.js';
import { surfaceAt } from '../js/sim/rules.js';
import { matchCombination } from '../js/sim/crafting.js';

import { applyElement, dealDamage } from '../js/sim/rules.js';
import { QUESTS } from '../js/data/quests.js';
import { questJournal, questMarkers } from '../js/sim/quests.js';
import { lightAt, hitChance, LIT, DIM, DARK, phaseOf } from '../js/sim/light.js';
import { T } from '../js/data/tiles.js';
import { HostSession, ClientSession, HOST_PID, HOST_TOKEN } from '../js/net/session.js';
import { Channel } from '../js/net/transport.js';
import { HEROES, heroChar, sanitizeChar, characterNameKey } from '../js/data/heroes.js';
import { Emitter, dist, withinRange, circleTiles, areaRadius } from '../js/util.js';
import { WorldMap, buildIndex, findPath, truncatePath, los, reachField, reachLeft } from '../js/sim/map.js';
import { hexDist, hexRange, hexLine, neighbors, hx, hz, worldToHex, entPos, CELL, HEX_R } from '../js/sim/hex.js';
import { generateLevel } from '../js/sim/worldgen.js';
import { defaultOptions as defaultOptionsOf } from '../js/sim/interact.js';
import { walkable } from '../js/sim/map.js';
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
    assert.ok(Math.abs(Math.hypot(hx(nx, ny) - hx(5, y), hz(nx, ny) - hz(5, y)) - CELL) < 1e-9, 'neighbour centres are half a metre apart');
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
  for (let L = 0; L < 3; L++) {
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
      if (up) assert.ok(seen.has(map.idx(...up)), `level ${L}: ledge top reachable`);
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
  assert.equal(me.mp, 1, 'jump spends movement, without an extra AP charge');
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
  G.act('a', me, { type: 'throwObject', target: box.id, x: 16, y: 10 });
  assert.equal(box.x, 10, 'low Might needs 3 AP');
  me.attrs.might = 8; me.ap = 1;
  G.act('a', me, { type: 'throwObject', target: box.id, x: 17, y: 10 });
  assert.equal(box.x, 17, 'high Might increases range');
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
  for (let dx = 0; dx < 3; dx++) assert.equal(G.state.surfaces[k(dx)].type, 'fire');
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

test('light: day/night, forest canopy, campfire radius', () => {
  const G = new Game({ seed: 5 });
  const S = G.state, M = G.map;
  const fire = Object.values(S.entities).find((e) => e.type === 'campfire' && e.lit);
  let forest = null;
  for (let i = 0; i < M.tiles.length && !forest; i++) if (M.tiles[i] === T.FOREST) forest = [i % M.W, (i / M.W) | 0];
  S.time = 12 * 60;
  assert.equal(lightAt(S, M, S.spawn.x, S.spawn.y), LIT, 'village square is lit at noon');
  assert.equal(lightAt(S, M, forest[0], forest[1]) <= DIM, true, 'forest canopy is dim at noon');
  S.time = 23 * 60;
  assert.equal(phaseOf(S.time), 'night');
  // radii in metres: cells are half a metre
  assert.equal(lightAt(S, M, fire.x + 2, fire.y), LIT, 'next to the campfire is lit');
  assert.equal(lightAt(S, M, fire.x + 10, fire.y), DIM, 'edge of campfire light is dim');
  assert.equal(lightAt(S, M, fire.x + 18, fire.y), DARK, 'beyond it is dark');
});

test('light: held torch lights you up, water puts it out, smoke blinds', () => {
  const G = new Game({ seed: 6 });
  G.state.time = 1 * 60;
  const { eid } = G.addPlayer('a', char('ranger'));
  const me = G.ent(eid);
  G.place(me, me.x + 12, me.y + 12);
  const before = lightAt(G.state, G.map, me.x, me.y);
  me.eq.offhand = { id: 'lit_torch', q: 1 };
  assert.equal(lightAt(G.state, G.map, me.x + 2, me.y), LIT);
  assert.ok(lightAt(G.state, G.map, me.x, me.y) > before);
  applyElement(G, me.x, me.y, 'water');
  assert.equal(me.eq.offhand.id, 'torch', 'torch doused');
  G.state.time = 12 * 60;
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
  G.place(me, me.x + 30, me.y + 30);
  const bandit = G.addEnt(makeEnemy('bandit', me.x + 2, me.y, 'gh'));
  const wolf = G.addEnt(makeEnemy('wolf', me.x, me.y + 2, 'gh'));
  G.state.time = 12 * 60;
  const day = hitChance(G.state, G.map, me, bandit).chance;
  G.state.time = 0;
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
  Math.random = rnd;
  assert.equal(surfaceAt(G.state, G.map, G.map.idx(b.x, b.y)).type, 'fire', 'oil ignited');
  assert.ok(b.st.burning, 'but the fire still catches the bandit');
  assert.ok(b.hp <= hp);
});

test('resting at night skips to morning', () => {
  const G = new Game({ seed: 10 });
  const { eid } = G.addPlayer('a', char('sellsword'));
  const me = G.ent(eid);
  G.state.time = 22 * 60;
  const fire = Object.values(G.state.entities).find((e) => e.type === 'campfire' && e.lit);
  G.place(me, fire.x + 1, fire.y);
  G.handleAction('a', { type: 'interact', target: fire.id, opt: 'rest' });
  assert.equal(phaseOf(G.state.time), 'day');
  assert.ok(G.state.time > 22 * 60);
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
  const { addStatus } = await import('../js/sim/rules.js');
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
  assert.ok(Math.abs(dist(10, 10, 18, 10) - 4) < 1e-9, 'along a row: 8 steps = 4 m');
  assert.ok(Math.abs(dist(10, 10, 10, 18) - 8 * Math.sqrt(3) / 4) < 1e-9, 'straight "down": 8 rows = 3.46 m');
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
    assert.ok(g[k] >= dist(me.x, me.y, x, y) * 2 - 1e-6, 'never shorter than the straight line');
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
const bodyCells = (G, e) => new Set([G.map.idx(e.x, e.y), ...neighbors(e.x, e.y).filter(([x, y]) => G.map.inb(x, y)).map(([x, y]) => G.map.idx(x, y))]);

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
  const { G, me, tx, ty } = openRun(16);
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
  const { G, me, tx, ty } = openRun(16);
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
  assert.ok(Math.abs(me.mp - 9 * 2) < 1e-6, 'the turn starts with the full movement');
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
  const { stairGeom, onFlight } = await import('../js/sim/stairs.js');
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
  goto(a, cell(5));
  assert.deepEqual([a.x, a.y], cell(5), 'walks on across the upper floor');
  assert.equal(a.floor, 1);
  const reloaded = new Game({ save: JSON.parse(JSON.stringify(G.serialize())), headless: true });
  assert.equal(reloaded.ent(a.id).floor, 1, 'floor survives save and load');
  // no way out of the upper floor except down the stairs, and no walking over the opening
  goto(a, cell(-1));
  assert.deepEqual([a.x, a.y], cell(-1), 'walks back down the flight');
  assert.equal(a.floor || 0, 0, 'ground floor again once back past the threshold');
  goto(a, cell(2));
  goto(a, cell(5));
  assert.equal(a.floor, 1);
  G.handleAction('a', { type: 'move', x: G.state.spawn.x, y: G.state.spawn.y });
  assert.equal(a.floor || 0, 0, 'leaving the hall from upstairs goes down the stairs');
  assert.deepEqual([a.x, a.y], [G.state.spawn.x, G.state.spawn.y], 'and carries on to the target');
  // upstairs, the slab edge beside the foot of the flight is not a way down: walking there goes round by the head
  assert.ok(!walkable(G.upperMap(), G.index, g.cx - 3, g.cy), 'no stepping off the slab onto the foot of the flight');
  G.place(a, ...cell(-4)); a.floor = 1;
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
  const { stairGeom } = await import('../js/sim/stairs.js');
  const G = new Game({ level: 0, headless: true });
  const a = G.ent(G.addPlayer('a', char('sellsword', 'A')).eid);
  const g = stairGeom(G.state.levelInfo);
  G.place(a, g.cx, g.cy); a.floor = 0;
  G.handleAction('a', { type: 'move', x: g.cx + 4, y: g.cy - 1 }); // upper floor, seen from mid-flight
  assert.equal(a.floor, 1, 'climbs the flight and carries on');
  assert.deepEqual([a.x, a.y], [g.cx + 4, g.cy - 1]);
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
const questAction = (game, role, action) => ({ type: 'interact', target: site(game, role).id, opt: 'quest:' + action });
const wardens = (game) => Object.values(game.state.entities).filter((entity) => entity.grp === 'ash_stockade');
const saveCopy = (game) => JSON.parse(JSON.stringify(game.serialize()));

function courierGame() {
  const game = new Game({ headless: true });
  const player = game.ent(game.addPlayer('p', char('sellsword')).eid);
  const act = (action) => game.handleAction('p', action);
  const interact = (role, action) => act(questAction(game, role, action));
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
  assert.match(game.drain().priv.at(-1).msg, /8 gold/i);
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
  game.place(player, 67, 46);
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
  restored.handleAction('p', questAction(restored, 'mara', 'accept'));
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
    guest.send(questAction(game, 'mara', 'accept'));
    guest.send({ type: 'move', x: 51, y: 54 });
    guest.send(questAction(game, 'wagon_note', 'read_note'));
    const guestPlayer = game.ent(guest.myEid);
    const gold = countItem(guestPlayer, 'gold');
    guest.send(questAction(game, 'sentry', 'bribe'));
    guest.send(questAction(game, 'sentry', 'bribe'));
    assert.equal(countItem(guestPlayer, 'gold'), gold - 8);
    const late = connect(transport, 'quest-late');
    try {
      late.pick(heroChar('pell'));
      assert.deepEqual(late.state.quests, game.state.quests);
      assert.ok(late.state.quests[courier].clues.includes('wagon_note'));
      assert.ok(late.state.quests[courier].visited.includes('wagon_turn'));
      guest.send(questAction(game, 'cell', 'escort'));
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
    assert.deepEqual(defaultOptionsOf(game.state, player, contact).map((option) => option.id), ['quest:report']);
    act({ type: 'interact', target: contact.id, opt: 'quest:report' });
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
    kill: { edges: [{ on: 'enemy_defeated', target: 'wolf', when: [{ questStatus: [courier, 'active'] }], to: 'clock' }] },
    clock: { edges: [{ on: 'phase_changed', target: 'dusk', when: [{ phase: 'dusk' }], to: 'rest' }] },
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
    assert.equal(steps.node, 'clock');
    game.state.time = 18 * 60 + 28;
    game.realtimeRound();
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
    const labels = () => defaultOptionsOf(game.state, player, contact).map(({ label }) => label);
    assert.deepEqual(labels(), ['Check 0', 'Check 1', 'Check 2', 'Check 3', 'Check 5', 'Check 8']);
    player.eq.weapon.d = { coat: 'fire', ch: 1 };
    ally.downed = true;
    game.setWorldTime(game.state.time + 30);
    assert.equal(labels().length, requirements.length);
    chest.items = [];
    player.skills.find((skill) => skill.id === 'cleave').cd = 1;
    game.place(player, player.x + 5, player.y);
    assert.deepEqual(labels(), ['Check 0', 'Check 1', 'Check 4', 'Check 5', 'Check 6', 'Check 7']);
  } finally { QUESTS.pop(); }
});

for (const [name, fn] of tests) {
  try { await fn(); passed++; console.log('✓', name); } catch (e) { console.error('✗', name, '\n', e); process.exitCode = 1; }
}
console.log(`\n${passed}/${tests.length} tests passed`);
