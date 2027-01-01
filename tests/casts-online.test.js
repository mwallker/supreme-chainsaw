// The stages of an ability in a game over the network: what guests see, and when.
import assert from 'node:assert/strict';
import { register } from 'node:module';

const three = new URL('../vendor/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(
  `export const resolve = (s, c, next) => s === 'three' ? { url: ${JSON.stringify(three)}, shortCircuit: true } : next(s, c);`));

const { Emitter } = await import('../js/util.js');
const { Game } = await import('../js/gameplay/game.js');
const { makeEnemy } = await import('../js/gameplay/entities.js');
const { HostSession, ClientSession, HOST_PID, PROTOCOL } = await import('../js/net/session.js');
const { Channel } = await import('../js/net/channel.js');
const { T } = await import('../js/data/tiles.js');
const { Renderer } = await import('../js/render/renderer3d.js');
const { STAGES } = await import('../js/render/stages.js');

const sessions = [], wire = []; // everything the host sends, as text
const STEP = 100; // the host's timer, as in main.js

/** A host and guests on flat ground, with a clock of their own. Messages go through the real channels, as text. */
function party(guests = 2) {
  let now = 0;
  const G = new Game({ seed: 9, clock: () => now }), host = new HostSession({ game: G }), transport = new Emitter();
  G.dice.next = () => 0.5; // everything hits
  host.attach(transport);
  host.setHostChar({ name: 'Hosty', cls: 'sellsword' });
  assert.ok(host.start().eid);
  for (const e of Object.values(G.state.entities)) if (e.kind !== 'player') G.removeEnt(e.id);
  const me = G.ent(host.hostEid);
  for (let y = me.y - 10; y <= me.y + 10; y++) for (let x = me.x - 10; x <= me.x + 16; x++) if (G.map.inb(x, y)) { G.map.tiles[G.map.idx(x, y)] = T.GRASS; G.map.elev[G.map.idx(x, y)] = 0; }
  G.map.invalidateNav?.();
  G.state.surfaces = {};
  const join = (token, name) => {
    let a, b;
    a = new Channel((s) => { wire.push(s); b.receive(s); }, () => b.closed()); b = new Channel((s) => a.receive(s), () => a.closed());
    const cs = new ClientSession(b);
    cs.seen = []; cs.told = [];
    // what this guest sees, with the state it has at that very moment
    cs.on('fx', (f) => cs.seen.push({ ...f, at: now, hp: Object.fromEntries(Object.values(cs.state.entities).map((e) => [e.id, e.hp])) }));
    cs.on('priv', (m) => cs.told.push(m));
    sessions.push(cs);
    transport.emit('conn', a);
    cs.hello(token);
    if (name) cs.pick({ name, cls: 'elementalist' });
    return cs;
  };
  const all = Array.from({ length: guests }, (_, i) => join('token' + i, 'Guest' + 'AB'[i]));
  const go = (ms) => { for (const end = now + ms; now < end;) { now += STEP; host.step(); } };
  return { G, host, me, guests: all, join, go };
}
/** The caster's turn against a bandit 6 cells away. */
function fight(p, eid) {
  const { G, host } = p, e = G.ent(eid), foe = G.addEnt(makeEnemy('bandit', e.x + 6, e.y, 'net'));
  foe.hp = foe.maxHp = 60;
  e.skills = [{ id: 'firebolt', cd: 0 }];
  G.startCombat([foe.id], eid);
  e.ap = 6;
  host.flush();
  for (const g of p.guests) { g.seen.length = 0; g.told.length = 0; }
  return foe;
}
const bolt = (foe) => ({ type: 'skill', id: 'firebolt', x: foe.x, y: foe.y, target: foe.id });
const events = (cs) => cs.seen.filter((f) => ['cast', 'impact', 'hit'].includes(f.type)).map((f) => f.type);

try {
  // ---- a guest casts: everyone sees the same stages, and the damage comes with the impact
  {
    const p = party(), [a, b] = p.guests, foe = fight(p, a.myEid);
    a.send(bolt(foe));
    for (const g of [a, b]) assert.deepEqual([events(g), g.seen[0].by, g.seen[0].to], [['cast'], a.myEid, foe.id], 'the beginning goes out at once, to the other guest too');
    const { windup, flight, at } = a.seen[0];
    p.go(Math.floor((windup + flight) / STEP) * STEP);
    for (const g of [a, b]) assert.deepEqual([events(g), g.state.entities[foe.id].hp], [['cast'], 60], 'nobody is told of a blow that is still on its way');
    p.go(STEP);
    for (const g of [a, b]) {
      assert.deepEqual(events(g).slice(0, 3), ['cast', 'impact', 'hit']);
      const impact = g.seen.find((f) => f.type === 'impact');
      assert.equal(impact.hp[foe.id], p.G.ent(foe.id).hp, 'the state that comes with the impact is the one after it');
      assert.ok(impact.hp[foe.id] < 60);
      const late = impact.at - at - windup - flight;
      assert.ok(late >= 0 && late <= STEP, `the impact is ${late} ms late`);
    }
    assert.deepEqual(a.seen.map(({ type, at }) => [type, at]), b.seen.map(({ type, at }) => [type, at]), 'both guests see one and the same');
  }
  // ---- the host casts, and a guest's orders during a cast of its own wait at the host
  {
    const p = party(1), [g] = p.guests, foe = fight(p, p.me.id);
    p.G.handleAction(HOST_PID, bolt(foe));
    p.go(1000);
    assert.deepEqual(events(g).slice(0, 3), ['cast', 'impact', 'hit']);
  }
  {
    const p = party(1), [g] = p.guests, foe = fight(p, g.myEid);
    g.send(bolt(foe));
    g.send({ type: 'use', ref: 0 });
    assert.match(g.told.join(), /Wait/, 'the guest is told why an item has to wait');
    g.send({ type: 'endTurn' });
    assert.equal(g.state.combat.active, g.myEid);
    p.go(900);
    assert.ok(g.state.entities[foe.id].hp < 60 && g.state.combat.active !== g.myEid, 'first the bolt, then the end of the turn');
  }
  // ---- a guest leaves in the middle of a cast: it lands
  {
    const p = party(), [a, b] = p.guests, foe = fight(p, a.myEid), eid = a.myEid;
    a.send(bolt(foe));
    a.ch.close();
    const back = p.join('token0'); // the same browser again, before the bolt lands
    assert.equal(back.myEid, eid, 'it gets its character back');
    p.go(1000);
    assert.ok(b.state.entities[foe.id].hp < 60 && events(b).includes('impact'), 'the bolt still lands');
    assert.equal(events(back)[0], 'impact', 'who joins in between sees the end only');
    assert.ok(!p.G.rtOf(eid).casting, 'the character can act again');
  }
  // Its orders go with it. (Outside a fight: in one, the turn has passed on.)
  for (const leaves of [false, true]) {
    const p = party(), [a] = p.guests, eid = a.myEid, e = p.G.ent(eid), { x, y } = e;
    e.skills = [{ id: 'firebolt', cd: 0 }];
    a.send({ type: 'skill', id: 'firebolt', x: x + 5, y });
    a.send({ type: 'move', x: x - 4, y });
    assert.deepEqual([e.x, e.y], [x, y]);
    if (leaves) { a.ch.close(); p.join('token0'); }
    p.go(2500);
    assert.equal(e.x !== x || e.y !== y, !leaves, leaves ? 'the orders of the old connection are gone' : 'it walks once the bolt has landed');
  }
  // ---- a new level in the middle of a cast
  {
    const p = party(1), [g] = p.guests, foe = fight(p, g.myEid);
    let onLevel = -1;
    g.on('level', () => { onLevel = g.seen.length; });
    p.G.handleAction(HOST_PID, { type: 'ping', x: 1, y: 1 }); // not sent yet when the level changes
    g.send(bolt(foe));
    p.G.fx({ type: 'puff', x: 1, y: 1 });
    p.G.loadLevel(1);
    p.go(1500);
    assert.ok(onLevel >= 0 && !g.seen.slice(onLevel).some((f) => ['cast', 'impact', 'puff'].includes(f.type)), 'nothing from the old level is played on the new map');
    assert.ok(!p.G.rtOf(g.myEid).casting);
  }
  // ---- a page from before the stages cannot join
  {
    const p = party(0);
    let a, b, why;
    a = new Channel((s) => b.receive(s), () => {}); b = new Channel((s) => a.receive(s), () => {});
    b.on('msg', (m) => { if (m.t === 'reject') why = m.reason; });
    p.host.onConn(a);
    b.send({ t: 'hello', v: 7, token: 'old' });
    assert.ok(PROTOCOL >= 8 && /refresh/.test(why), 'it is asked to reload');
  }
  // ---- a guest's renderer, when the network is uneven
  {
    const seen = [], body = () => ({ act: null, e: {}, face: 0 });
    const r = Object.assign(Object.create(Renderer.prototype), { due: [], creatures: new Map([['me', body()], ['foe', body()]]), rpos: new Map([['me', { x: 0, z: 0 }]]),
      addFx(f, now) { if (STAGES[f.type]) STAGES[f.type](this, f, now); else seen.push([f.type, now]); } });
    const play = (id, castAt, impactAt, windup = 300, flight = 0) => {
      seen.length = 0;
      const f = { id, by: 'me', to: 'foe', fx: 1, fy: 1, tx: 5, ty: 1 };
      r.addFx({ ...f, type: 'cast', windup, flight }, castAt);
      for (let t = castAt; t < impactAt; t += 16) r.runDue(t);
      r.addFx({ ...f, type: 'impact' }, impactAt);
      seen.push(['landed', impactAt]);
      for (let t = impactAt; t < impactAt + 1000; t += 16) r.runDue(t);
      return seen.map(([type]) => type).join();
    };
    assert.equal(play('lightning', 0, 320), 'bolt,landed');
    assert.equal(play('lightning', 200, 300), 'bolt,landed', 'the beginning came late: the bolt still strikes first');
    assert.equal(play('firebolt', 0, 700, 300, 360), 'proj,landed');
    assert.equal(play('firebolt', 500, 660, 300, 360), 'landed', 'nothing flies after it has landed');
    r.later(50, () => seen.push(['other', 50]), 'foe');
    r.hurry('me', 10);
    assert.equal(r.due.length, 1, 'the abilities of others go on');
  }
  // the position of the dice never leaves the host, or a guest could foresee every roll
  assert.ok(wire.some((s) => s.includes('"welcome"')), 'the messages of the host are listened to');
  assert.ok(!wire.some((s) => /"dice"\s*:/.test(s)), 'the dice are not sent');
} finally {
  for (const cs of sessions) cs.ch.close();
}
console.log('Online cast checks passed');
