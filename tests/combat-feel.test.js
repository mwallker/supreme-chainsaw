// How a fight feels: creatures do not go to and fro, nobody walks in the turn of another, the camera glides, figures get up speed and slow
// down, and the reach of a chosen ability can be seen.
import assert from 'node:assert/strict';
import { WALK, PAUSE } from '../js/data/pace.js';
import { T } from '../js/data/tiles.js';
import { Game } from '../js/gameplay/game.js';
import { makeEnemy, moveRange } from '../js/gameplay/entities.js';

import { areaRadius, dist, withinRange } from '../js/util.js';
import { CameraFollow, whoseView } from '../js/render/camera-follow.js';
import { report, standing, stride } from '../js/render/stride.js';
import { Input } from '../js/ui/hud/input.js';

const chance = Math.random;
const seeded = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** A fight on an empty field: heroes who do nothing against `types`. Fire lies between them if `fire`. */
function fight(types, { heroes = 2, fire = false, seed = 1, ...options } = {}) {
  Math.random = seeded(seed);
  const G = new Game({ level: 0, ...options }), cx = G.map.W >> 1, cy = G.map.H >> 1;
  Object.assign(G.state, { wx: 'clear', time: 720 });
  for (const e of Object.values(G.state.entities)) if (e.kind === 'enemy' || dist(e.x, e.y, cx, cy) < 18) delete G.state.entities[e.id];
  for (const [x, y] of withinRange(cx, cy, 18)) if (G.map.inb(x, y)) { const k = G.map.idx(x, y); G.map.tiles[k] = T.DIRT; G.map.elev[k] = 1; delete G.state.surfaces[k]; delete G.state.ground[k]; }
  if (fire) for (const [x, y] of withinRange(cx - 3, cy - 2, 2.2)) G.state.surfaces[G.map.idx(x, y)] = { type: 'fire', t: 9 };
  G.state.levelInfo.walls = [];
  G.map.invalidateNav();
  G.dirtyIndex = true;
  const players = Array.from({ length: heroes }, (_, i) => G.ent(G.addPlayer('p' + i, { name: 'P' + i, cls: i ? 'elementalist' : 'sellsword', color: '#4fa3ff', attrs: { might: 4, finesse: 4, intellect: 4, vigor: 5 } }).eid));
  players.forEach((p, i) => G.place(p, cx + i * 4, cy + i * 3));
  const foes = types.map((t, i) => G.addEnt(makeEnemy(t, cx - 9 + i * 2, cy - 8 + i * 5, 'g')));
  for (const e of [...players, ...foes]) e.hp = e.maxHp = 400;
  return { G, players, foes };
}

// ---- nobody goes to and fro
let turns = 0, walked = 0;
for (const types of [['wolf', 'wolf', 'wolf'], ['bandit', 'bandit_archer', 'ash_husk'], ['storm_cultist', 'fire_imp', 'slime']]) for (const fire of [false, true]) for (const heroes of [1, 2]) for (const seed of [1, 2]) {
  const { G, foes } = fight(types, { heroes, fire, seed, headless: true }), deeds = [], ends = new Map();
  const walk = G.startPath, blow = G.perform;
  G.startPath = function (e, path, ...rest) { const from = [e.x, e.y]; walk.call(this, e, path, ...rest); deeds.push({ from, to: [e.x, e.y] }); };
  G.perform = function (...a) { deeds.push('blow'); return blow.apply(this, a); };
  G.startCombat(foes.map((e) => e.id));
  for (let guard = 0; G.state.combat?.round <= 5 && guard < 200; guard++) {
    const { active, round } = G.state.combat, e = G.ent(active);
    deeds.length = 0;
    if (e.kind === 'enemy') {
      G.botPlayers.clear();
      const { botStep } = await import('../js/gameplay/bots.js');
      while (G.state.combat?.active === active && botStep(G, e) != null) G.flushTimers();
      turns++;
      const idle = [];
      for (const d of deeds) {
        if (d === 'blow') { idle.length = 0; continue; }
        walked++;
        for (const was of idle) assert.ok(dist(...was, ...d.to) > 0.1 || dist(...d.from, ...d.to) < 0.1, `${e.type} came back without a blow in round ${round}: ${JSON.stringify(deeds)}`);
        idle.push(d.from);
      }
      assert.ok(deeds.filter((d) => d !== 'blow').length <= 3, `${e.type} walked ${JSON.stringify(deeds)}`);
    }
    if (e.kind === 'enemy' && !fire) { // the heroes stand still, so from turn to turn there is no reason to go away and come back
      const list = ends.get(e.id) || ends.set(e.id, []).get(e.id), [a, b] = list.slice(-2), now = [e.x, e.y];
      if (a && b) assert.ok(dist(...a, ...b) < 0.1 || dist(...a, ...now) > 0.1, `${e.type} paces from turn to turn: ${JSON.stringify([...list, now])}`);
      list.push(now);
    }
    e.hp = 400;
    G.flushTimers();
    if (G.state.combat?.active === active) G.endTurn(active);
    G.flushTimers();
  }
}
assert.ok(turns > 100 && walked > 30, `there was something to see: ${turns} turns, ${walked} walks`);

// ---- one after another: whoever has the turn waits for the camera, and nobody else walks
{
  let now = 0;
  const { G, players, foes } = fight(['wolf', 'bandit'], { clock: () => now }), began = new Map(), seen = new Set();
  G.startCombat(foes.map((e) => e.id));
  let turn = '';
  for (; now < 60000 && G.state.combat.round < 4; now += 100) {
    G.tick(now);
    const { active, round } = G.state.combat, key = `${round}:${active}`;
    if (key !== turn) { turn = key; began.set(key, now); }
    for (const e of [...players, ...foes]) if (G.rtOf(e.id).path.length) {
      assert.equal(e.id, active, 'only the one whose turn it is walks');
      if (!seen.has(key)) assert.ok(now - began.get(key) >= PAUSE.begin - 100, 'the camera has time to come over');
      seen.add(key);
    }
    if (players.some((p) => p.id === active)) G.endTurn(active);
  }
  assert.ok(seen.size >= 2, 'they did walk');
}
Math.random = chance;

// ---- figures
/** Walks a line with a corner, told of it ten times a second with some jitter. Returns the speed in every frame, and the figure. */
function journey(fps, pace) {
  const corner = [6, 0], end = [6, 4], long = 10, at = (s) => (s <= 6 ? [s, 0] : [6, Math.min(4, s - 6)]), p = standing(0, 0), speeds = [], jitter = [0, 25, -15, 30, 5, -20];
  let told = 0, n = 0, next = 100;
  for (let ms = 0; ms < (long / pace) * 1000 + 1500; ms += 1000 / fps) {
    if (ms >= next) {
      const s = Math.min(long, (pace * ms) / 1000);
      if (s > told) report(p, ...at(s), told < 6 && s >= 6 ? [corner] : undefined, pace);
      told = s;
      next = 100 * (++n + 1) + jitter[n % jitter.length];
    }
    stride(p, pace, 1 / fps);
    assert.ok((Math.abs(p.z) < 0.2 && p.x < 6.01) || Math.abs(p.x - 6) < 0.2, `on the line: ${p.x}, ${p.z}`);
    speeds.push(p.speed);
  }
  assert.deepEqual([p.x, p.z], end, 'it arrives exactly');
  assert.equal(p.speed, 0);
  return speeds;
}
for (const fps of [30, 60, 144]) {
  const pace = 1000 / WALK.fight, speeds = journey(fps, pace), steps = speeds.slice(1).map((v, i) => Math.abs(v - speeds[i]) * fps);
  assert.ok(Math.max(...speeds) < pace * 1.35, `no dashes at ${fps}: ${Math.max(...speeds)}`);
  assert.ok(Math.max(...steps) < pace * 16, `it does not start or stop at once at ${fps}: ${Math.max(...steps)}`);
  const going = speeds.slice(Math.round(fps * 0.7), Math.round(fps * 1.5));
  assert.ok(Math.min(...going) > pace * 0.7, `an even pace between the reports at ${fps}: ${Math.min(...going)}`);
}
{
  const p = standing(0, 0);
  report(p, 9, 0, undefined, 3);
  assert.deepEqual([p.x, p.speed], [9, 0], 'who is put elsewhere does not walk there');
  report(p, 12, 0, undefined, 3);
  for (let i = 0; i < 40; i++) stride(p, 3, 1 / 60);
  assert.ok(p.x > 11.9, 'a shove is quicker than a walk');
}

// ---- the camera
{
  const glide = (fps) => {
    const follow = new CameraFollow(), cam = { x: 0, y: 0 }, way = [];
    follow.update(cam, { id: 'a', x: 5, z: 5 }, 1 / fps);
    assert.deepEqual([cam.x, cam.y], [5, 5], 'it begins at the character');
    let before = 0;
    for (let i = 1; i <= 3 * fps; i++) {
      const { x } = cam;
      follow.update(cam, { id: 'b', x: 17, z: 5 }, 1 / fps);
      const speed = (cam.x - x) * fps;
      assert.ok(speed >= 0 && cam.x <= 17 + 1e-9, 'straight there, and not beyond');
      assert.ok(Math.abs(speed - before) < 95 / fps, `no jerk at ${fps}: ${before} to ${speed}`);
      before = speed;
      if (i % (fps / 2) === 0) way.push(cam.x);
    }
    assert.deepEqual([cam.x, cam.y], [17, 5], 'it comes to rest exactly there, or the shadows would be drawn for ever');
    return way;
  };
  const slow = glide(30), quick = glide(144);
  slow.forEach((x, i) => assert.ok(Math.abs(x - quick[i]) < 0.15, `the same at 30 and 144 pictures: ${x}, ${quick[i]}`));
  assert.ok(slow[1] > 15, `most of the way in a second: ${slow[1]}`);

  const follow = new CameraFollow(), cam = { x: 0, y: 0 }, run = (who, s, how) => { for (let i = 0; i < s * 60; i++) follow.update(cam, who, 1 / 60, how); };
  run({ id: 'a', x: 0, z: 0 }, 0.1);
  follow.pan(cam, 4, 0);
  run({ id: 'a', x: 0, z: 0 }, 2);
  assert.equal(cam.x, 4, 'a view moved by hand stays');
  run({ id: 'a', x: 0.5, z: 0 }, 3, { seen: false });
  assert.equal(cam.x, 4, 'also when the character walks where nobody sees it');
  run({ id: 'a', x: 1, z: 0 }, 3);
  assert.equal(cam.x, 1, 'but it goes back to one that walks on the screen');
  follow.lookAt(-5, 0);
  run({ id: 'a', x: 1, z: 0 }, 3);
  assert.equal(cam.x, -5);
  run({ id: 'b', x: 3, z: 0 }, 3);
  assert.equal(cam.x, 3, 'the next turn takes the camera along');
  follow.lookAt(-5, 0);
  for (let i = 0; i < 180; i++) follow.update(cam, { id: 'b', x: 3 + i * 0.05, z: 0 }, 1 / 60, { own: false });
  assert.equal(cam.x, -5, 'a look elsewhere is not cut short by a foe who walks');
  follow.home();
  run({ id: 'b', x: 12, z: 0 }, 3);
  for (const zoom of [1, 4]) {
    let x = 12, behind = 0;
    for (let i = 0; i < 240; i++) { x += 1000 / WALK.free / 60; follow.update(cam, { id: 'b', x, z: 0 }, 1 / 60, { zoom }); behind = Math.max(behind, x - cam.x); }
    assert.ok(behind < 2.5 / zoom, `who runs stays in view at zoom ${zoom}: ${behind}`);
    for (; x > 12; x -= 0.1) follow.update(cam, { id: 'b', x, z: 0 }, 1 / 60);
    run({ id: 'b', x: 12, z: 0 }, 3);
  }
  follow.update(cam, { id: 'b', x: 90, z: 0 }, 1 / 60);
  assert.equal(cam.x, 90, 'who is put elsewhere takes the camera along at once');

  const me = { id: 'me', kind: 'player', online: true }, foe = { id: 'foe', kind: 'enemy' }, dead = { id: 'dead', kind: 'enemy', dead: true }, entities = { me, foe, dead };
  const view = (active, before) => whoseView({ entities, combat: active && { active, order: ['me', 'foe', 'dead'] } }, me, before).id;
  assert.deepEqual([view(null, 'foe'), view('foe'), view('me', 'foe'), view('dead', 'foe'), view(null, 'dead')], ['me', 'foe', 'me', 'foe', 'me']);
}

// ---- the reach of an ability
{
  const { G, players: [me], foes: [foe] } = fight(['bandit'], { headless: true }), sent = [], canvas = {};
  globalThis.document = { elementFromPoint: () => over, querySelector: () => null };
  let over = {}; // the bar
  me.skills = ['firebolt', 'frost_nova', 'rally'].map((id) => ({ id, cd: 0 }));
  const cell = [me.x - 3, me.y], view = { state: G.state, map: G.map, index: G.index, myEid: me.id, send: (a) => sent.push(a) };
  let prepared = null;
  const input = Object.assign(Object.create(Input.prototype), { v: view, popups: { hideCtx() {}, toast() {} }, bar: { renderActions() {} }, setHint() {}, hideTileTip() {},
    r: { cv: canvas, overlay: null, prepareArea: (area) => { prepared = area; }, isWalking: () => false, screenToTile: () => cell, targetAt: () => null }, cursor() {}, ptr: { x: 1, y: 1 }, mouse: { x: 1, y: 1 }, targeting: null });
  input.useSkill('firebolt');
  input.frame();
  assert.deepEqual([input.r.overlay.range.r, input.r.overlay.range.x, input.r.overlay.aoe], [7, me.x, undefined], 'the reach shows while the pointer is still on the bar');
  over = canvas;
  input.frame();
  assert.deepEqual([input.r.overlay.range.r, input.r.overlay.aoe.x, input.r.overlay.valid], [7, cell[0], true], 'and what it would hit under the pointer');
  input.cancelTargeting();
  assert.equal(input.r.overlay, null);
  input.useSkill('firebolt');
  input.frame();
  assert.equal(input.r.overlay?.range.r, 7, 'also when it is chosen again over the same cell');
  input.useSkill('frost_nova');
  input.frame();
  assert.deepEqual([input.r.overlay.aoe, input.r.overlay.range], [{ x: me.x, y: me.y, r: areaRadius(1) }, undefined], 'a burst has its circle round the caster');
  assert.deepEqual(sent, [], 'and waits for a word');
  input.useSkill('frost_nova');
  assert.deepEqual([sent, input.targeting], [[{ type: 'skill', id: 'frost_nova' }], null], 'the second press uses it');
  input.useSkill('frost_nova');
  input.confirmTarget(...cell);
  input.useSkill('rally');
  assert.deepEqual(sent.map((a) => a.id), ['frost_nova', 'frost_nova', 'rally'], 'so does a click, and what has no circle works at once');
  input.useSkill('firebolt');
  G.state.combat = { active: foe.id, order: [me.id, foe.id] };
  input.frame();
  assert.deepEqual([input.targeting, input.r.overlay], [null, null], 'nothing is aimed in the turn of another');

  // the area one can walk to goes as soon as he sets off, and comes back where he stops
  G.state.combat = { active: me.id, order: [me.id, foe.id] };
  me.mp = 8;
  const settle = () => { for (let i = 0; i < 200; i++) input.frame(); };
  settle();
  const { area } = input.r.overlay;
  assert.ok(area, 'it shows in the own turn');
  input.send({ type: 'move', x: me.x + 1, y: me.y });
  input.frame();
  assert.equal(input.r.overlay, null, 'it goes with the order');
  me.route = [[me.x + 1, me.y]]; me.x += 1; me.mp = 7;
  over = null;
  settle();
  assert.equal(input.r.overlay, null, 'and is not there on the way, wherever the pointer is');
  over = canvas;
  delete me.route;
  settle();
  assert.deepEqual([input.r.overlay.area === area, input.r.overlay.area.x], [false, me.x], 'and follows once he stands');

  // while others have their turn the next area is looked for, and the ground may change after that
  const wait = () => { settle(); input.placesAt -= 1000; settle(); };
  G.state.combat.active = foe.id;
  wait();
  assert.equal(input.r.overlay, null, 'nothing shows in the turn of another');
  assert.deepEqual([prepared.x, prepared.budget > 0], [me.x, true], 'but the area is ready');
  G.state.combat.active = me.id; me.mp = moveRange(me);
  input.frame();
  assert.equal(input.r.overlay.area, prepared, 'and shows in the first frame');
  G.state.combat.active = foe.id;
  wait();
  const stale = prepared;
  G.map.nav.rebake(G.map.idx(me.x, me.y));
  G.state.combat.active = me.id;
  settle();
  assert.ok(input.r.overlay.area !== stale, 'an area from before the ground changed is not used');
}
console.log('Combat feel checks passed');
