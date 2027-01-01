// The three layers of an ability: rules (gameplay/skills.js), stages (data/casts.js), effects and motions (render/).
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';

const three = new URL('../vendor/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(
  `export const resolve = (s, c, next) => s === 'three' ? { url: ${JSON.stringify(three)}, shortCircuit: true } : next(s, c);`));

const { SKILLS } = await import('../js/gameplay/skills.js');
const { CASTS, castTiming } = await import('../js/data/casts.js');
const { EFFECTS, effect, travels } = await import('../js/render/effects.js');
const { MOTIONS, addMotion, move, pose, windingUp } = await import('../js/render/motions.js');
const { STAGES, rehearse } = await import('../js/render/stages.js');
const { FX_HANDLERS, ELEMENT_FX } = await import('../js/render/fx.js');
const { REACTIONS } = await import('../js/render/catalog.js');
const { Game } = await import('../js/gameplay/game.js');
const { makeEnemy } = await import('../js/gameplay/entities.js');
const { surfaceAt } = await import('../js/gameplay/rules.js');
const { T } = await import('../js/data/tiles.js');

// ---- every name leads somewhere
assert.ok(!/\bfx\(|castFx/.test(readFileSync(new URL('../js/gameplay/skills.js', import.meta.url), 'utf8')), 'a skill launches an effect itself; name it in data/casts.js');
for (const id of Object.keys(SKILLS)) assert.ok(CASTS[id], `${id} has no stages in data/casts.js`);
for (const [id, { n, windup, release = [], flight, impact = [], hurt = 'hit', receive = 'heal' }] of Object.entries(CASTS)) {
  assert.ok(SKILLS[id] || n, `${id} is no skill and has no name`);
  assert.ok(MOTIONS[windup.anim] && windup.ms >= 0, `${id}: no motion "${windup.anim}"`);
  for (const stage of [...release, ...impact, ...(flight ? [flight.effect] : [])]) {
    const name = stage.effect || stage;
    assert.ok(EFFECTS[name], `${id}: no effect "${name}"`);
  }
  assert.ok(MOTIONS[hurt] && MOTIONS[receive], `${id}: no motion for its target`);
  if (flight) assert.ok(travels(flight.effect), `${id}: "${flight.effect}" stays where it is`);
}
for (const [name, { n, type, element, reaction }] of Object.entries(EFFECTS)) {
  assert.ok(n, `effect ${name} has no name for the playground`);
  assert.ok(type === 'react' ? ELEMENT_FX[element]?.[reaction] || REACTIONS[`${element}.${reaction}`] : FX_HANDLERS[type], `effect ${name} has no handler`);
}
assert.equal(CASTS.spit.flight.effect, CASTS.acid_splash.flight.effect, 'two skills share an effect');
assert.equal(effect('fire-bolt', { c: undefined }).c, EFFECTS['fire-bolt'].c, 'a colour that is not given changes nothing');
assert.equal(effect('nothing', { x: 1, y: 1 }).type, 'nothing', 'an unknown effect reaches the pink marker');

// ---- in the simulation nothing happens before an ability lands
function duel(id, setup = () => {}) {
  let now = 0;
  const G = new Game({ seed: 9, clock: () => now });
  const { eid } = G.addPlayer('a', { name: 'Tess', cls: id === 'attack' || id === 'slam' ? 'sellsword' : 'elementalist', color: '#4fa3ff', attrs: { might: 4, finesse: 4, intellect: 6, vigor: 4 } });
  const me = G.ent(eid), near = id === 'attack' || id === 'slam';
  for (const other of Object.values(G.state.entities)) if (other !== me) G.removeEnt(other.id);
  for (let y = me.y - 6; y <= me.y + 6; y++) for (let x = me.x - 6; x <= me.x + 14; x++) if (G.map.inb(x, y)) { G.map.tiles[G.map.idx(x, y)] = T.GRASS; G.map.elev[G.map.idx(x, y)] = 0; }
  G.map.invalidateNav?.();
  G.state.surfaces = {};
  const foe = G.addEnt(makeEnemy('bandit', me.x + (near ? 1 : 5), me.y, 'duel'));
  foe.hp = foe.maxHp = 60;
  if (!near) me.skills = [{ id, cd: 0 }]; else if (id === 'slam') me.skills = [{ id, cd: 0 }];
  setup(G, foe);
  G.startCombat([foe.id], me.id);
  me.ap = 6;
  G.drain();
  const go = (ms) => { for (const end = now + ms; now < end;) { now += 5; G.tick(now); } };
  const act = () => G.handleAction('a', id === 'attack' ? { type: 'attack', target: foe.id } : { type: 'skill', id, x: foe.x, y: foe.y, target: foe.id });
  return { G, me, foe, go, act };
}
const lucky = (fn) => { const was = Math.random; Math.random = () => 0.5; try { fn(); } finally { Math.random = was; } };
const look = (G, foe) => JSON.stringify([foe.hp, foe.st, foe.x, foe.y, foe.dead, G.state.surfaces]);

for (const id of ['firebolt', 'attack', 'slam']) lucky(() => {
  const { G, me, foe, go, act } = duel(id, (G, foe) => { if (id === 'firebolt') G.state.surfaces[G.map.idx(foe.x, foe.y)] = { type: 'oil', t: 6 }; });
  const before = look(G, foe), ap = me.ap;
  act();
  const cast = G.outFx.find((f) => f.type === 'cast'), lands = cast.windup + cast.flight;
  assert.ok(me.ap < ap, `${id}: paid at once`);
  assert.ok(cast.by === me.id && cast.to === foe.id && cast.windup > 0 && (id === 'firebolt') === cast.flight > 0, `${id}: the event tells who, whom and how long`);
  go(lands - 15);
  assert.equal(look(G, foe), before, `${id}: nothing changes before it lands`);
  assert.ok(!G.outFx.some((f) => ['impact', 'hit', 'react'].includes(f.type)), `${id}: nor is there anything to see`);
  go(30);
  assert.ok(foe.hp < 60, `${id}: then it hurts`);
  const types = G.outFx.map((f) => f.type);
  assert.ok(types.indexOf('impact') < types.indexOf('hit'), `${id}: the blow follows the impact`);
  const hit = G.outFx.find((f) => f.type === 'hit');
  assert.deepEqual([hit.to, hit.id], [foe.id, id === 'attack' ? 'strike' : id], `${id}: the blow names its ability`);
  if (id === 'firebolt') assert.equal(surfaceAt(G.state, G.map, G.map.idx(foe.x, foe.y))?.type, 'fire', 'the oil burns');
  if (id === 'slam') assert.notEqual(foe.x, me.x + 1, 'thrown back');
});
// The same for every ability there is: from its beginning until it lands, the world stays as it was.
{
  const WEAPON = { strike: null, shot: 'short_bow', spark: 'oak_staff', aimed_shot: 'short_bow', flare_shot: 'short_bow' }, THROWN = { throw: 'fire_bomb', toss: 'stone' };
  const waits = [];
  for (const id of Object.keys(CASTS)) lucky(() => {
    let now = 0;
    const G = new Game({ seed: 9, clock: () => now }), s = SKILLS[id];
    const me = G.ent(G.addPlayer('a', { name: 'Tess', cls: 'elementalist', color: '#4fa3ff', attrs: { might: 4, finesse: 4, intellect: 6, vigor: 4 } }).eid);
    for (const other of Object.values(G.state.entities)) if (other !== me) G.removeEnt(other.id);
    for (let y = me.y - 8; y <= me.y + 8; y++) for (let x = me.x - 8; x <= me.x + 14; x++) if (G.map.inb(x, y)) { G.map.tiles[G.map.idx(x, y)] = T.GRASS; G.map.elev[G.map.idx(x, y)] = 0; }
    G.map.invalidateNav?.();
    G.state.surfaces = {};
    const close = s ? s.range <= 1 : id === 'strike', foe = G.addEnt(makeEnemy('bandit', me.x + (close ? 1 : 6), me.y, 'all'));
    foe.hp = foe.maxHp = 60;
    me.eq.weapon = WEAPON[id] ? { id: WEAPON[id], q: 1 } : null;
    me.eq.offhand = id === 'shield_bash' ? { id: 'wooden_shield', q: 1 } : null;
    me.inv = [{ id: 'arrows', q: 9 }, ...(THROWN[id] ? [{ id: THROWN[id], q: 1 }] : [])];
    me.skills = s ? [{ id, cd: 0 }] : [];
    G.startCombat([foe.id], me.id);
    me.ap = 6; me.hp = 5; foe.st = { oiled: 3 }; // something to heal and to wash off
    G.drain();
    const world = () => JSON.stringify([G.state.surfaces, G.state.ground, Object.values(G.state.entities).map((e) => (e === me ? [e.hp, e.mp, e.st, e.x, e.y] : e))]);
    const helps = s?.target === 'ally', before = world();
    G.handleAction('a', THROWN[id] ? { type: 'throw', ref: 1, x: foe.x, y: foe.y } : !s ? { type: 'attack', target: foe.id }
      : { type: 'skill', id, x: foe.x, y: foe.y, target: helps ? me.id : s.target === 'self' ? undefined : foe.id });
    const cast = G.outFx.find((f) => f.type === 'cast');
    assert.equal(cast?.id, id, `${id} begins`);
    const lands = cast.windup + cast.flight, until = (t) => { while (now < t) { now = Math.min(t, now + 5); G.tick(now); } };
    if (lands) {
      until(lands - 1);
      assert.ok(world() === before, `${id}: something happened before it landed`);
      assert.ok(!G.outFx.some((f) => f.type !== 'cast'), `${id}: something was seen before it landed`);
      waits.push(id);
    }
    until(lands + 1);
    assert.equal(G.outFx.filter((f) => f.type === 'impact' && f.id === id).length, 1, `${id} lands once`);
    assert.ok(world() !== before, `${id} did nothing`);
  });
  assert.equal(waits.length, Object.keys(CASTS).length - 1, 'only Dash is immediate');
}
// A kill waits too, and so does the end of a turn that was asked for meanwhile.
lucky(() => {
  const { G, foe, go, act } = duel('firebolt');
  foe.hp = 1;
  act();
  go(100);
  assert.ok(!foe.dead);
  go(1500);
  assert.ok(foe.dead && !G.state.combat, 'dead when it lands');
});
lucky(() => {
  const { G, me, go, act } = duel('firebolt');
  act();
  G.handleAction('a', { type: 'endTurn' });
  assert.equal(G.state.combat.active, me.id, 'the turn is not over while the bolt flies');
  go(900);
  assert.notEqual(G.state.combat.active, me.id, 'the order was kept');
});
// The places in the bags may shift when an attack lands, so orders that name one are not kept.
lucky(() => {
  const { G, me, go, act } = duel('firebolt');
  me.inv = [{ id: 'cloth', q: 1 }, { id: 'healing_potion', q: 2 }];
  me.hp = 5;
  act();
  G.drain();
  G.handleAction('a', { type: 'use', ref: 1 });
  assert.match(G.outPriv[0].msg, /Wait/);
  go(900);
  assert.equal(me.inv[1].q, 2, 'the potion was not drunk later');
});
{ // without a clock everything lands at once
  const G = new Game({ headless: true, seed: 3 });
  let landed = false;
  const { eid } = G.addPlayer('a', { name: 'Tess', cls: 'ranger', color: '#4fa3ff', attrs: { might: 3, finesse: 8, intellect: 2, vigor: 5 } });
  G.perform(G.ent(eid), 'firebolt', {}, () => { landed = true; });
  assert.ok(landed);
}

// ---- the renderer plays the stages in their order, on its own clock
{
  const seen = [], due = [], r = { creatures: new Map(), rpos: new Map(), spot: (x, y) => [x, y], later: (at, run) => due.push({ at, run }), hurry() {},
    addFx(f, now) { if (STAGES[f.type]) STAGES[f.type](r, f, now); else seen.push([f.type, now]); } };
  rehearse(r, 'tremor', { fx: 1, fy: 1, tx: 1, ty: 1 }, 0, 1000);
  assert.deepEqual(seen, []);
  while (due.length) { due.sort((a, b) => a.at - b.at); const { at, run } = due.shift(); run(at); }
  assert.deepEqual(seen, [['boom', 1380], ['shake', 1380]]);
  seen.length = 0;
  rehearse(r, 'firebolt', { fx: 1, fy: 1, tx: 5, ty: 1 }, 4, 1000, { hurt: true });
  while (due.length) { due.sort((a, b) => a.at - b.at); const { at, run } = due.shift(); run(at); }
  const { windup, flight } = castTiming('firebolt', 4);
  assert.deepEqual(seen, [['proj', 1000 + windup], ['hit', 1000 + windup + flight]]);
}
// ---- an ability names how its target moves
{
  const body = () => ({ act: null }), r = { creatures: new Map([['foe', body()], ['friend', body()]]), rpos: new Map(), spot: (x, y) => [x, y], addFx() {} };
  const { recoil } = await import('../js/render/stages.js'), at = { x: 3, y: 1, fx: 1, fy: 1, to: 'foe' };
  recoil(r, { ...at, id: 'slam' }, 0);
  assert.deepEqual([r.creatures.get('foe').act.m, r.creatures.get('foe').act.dx], [MOTIONS.stagger, 1]);
  recoil(r, at, 1000);
  assert.equal(r.creatures.get('foe').act.m, MOTIONS.hit);
  STAGES.impact(r, { id: 'mend', to: 'friend', tx: 1, ty: 1 }, 0);
  assert.equal(r.creatures.get('friend').act.m, MOTIONS.heal);
}
// ---- a body comes back to rest, however the motion ends
for (const name of Object.keys(MOTIONS)) for (const free of [true, false]) {
  const v = () => ({ x: 0, y: 0, z: 0 }), r = { inner: { rotation: v(), position: v() }, g: { rotation: { y: 1 } }, act: null };
  move(r, name, 0, 300, name === 'hit' || name === 'stagger' ? 1 : 0);
  pose(r, -8, true);
  assert.ok(r.act, 'a frame timed just before the event keeps the motion');
  let moved = 0;
  for (let t = 0; t < 300; t += 16) { r.inner.position.y = 0; pose(r, t, true); moved = Math.max(moved, ...[...Object.values(r.inner.rotation), ...Object.values(r.inner.position)].map(Math.abs)); }
  assert.ok(moved > 0.03 && windingUp(r, 299) && !windingUp(r, 300), name);
  { // a status gives the body a pose of its own each frame, and the motion comes on top
    const { rotation, position } = r.inner, posed = [rotation.x, position.z];
    Object.assign(rotation, { x: 0.1, y: 0 }); Object.assign(position, { x: 0, z: 0 });
    addMotion(r);
    assert.deepEqual([rotation.x, position.z], [0.1 + posed[0], posed[1]], `${name} on top of a status`);
  }
  r.inner.position.y = 0;
  pose(r, free ? 2000 : 320, free);
  assert.deepEqual([r.act, r.inner], [null, { rotation: v(), position: v() }], `${name} settles`);
}
console.log(`Cast checks passed (${Object.keys(CASTS).length} abilities, ${Object.keys(EFFECTS).length} effects, ${Object.keys(MOTIONS).length} motions)`);
