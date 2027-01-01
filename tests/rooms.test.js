// Rooms over different transports: the relay (server/relay.js with its client) and how transports are chosen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Emitter } from '../js/util.js';
import { Game } from '../js/gameplay/game.js';
import { ClientSession, HostSession } from '../js/net/session.js';
import { Channel } from '../js/net/channel.js';
import { joinRoom, openRoom } from '../js/net/rooms.js';
import { relay } from '../js/net/transports/relay.js';
import { Room } from '../server/relay.js';

// ---- Cloudflare's side and the browser's side of a WebSocket, joined in memory
const rooms = new Map(), sent = [];
class ServerSocket {
  constructor(client) { this.client = client; this.readyState = 1; }
  serializeAttachment(a) { this.kept = JSON.stringify(a); }
  deserializeAttachment() { return this.kept ? JSON.parse(this.kept) : null; }
  send(s) { assert.equal(this.readyState, 1, 'sent to a closed socket'); setImmediate(() => this.client.onmessage?.({ data: s })); }
  close(code = 1000) { if (this.readyState !== 1) return; this.readyState = 3; setImmediate(() => { this.client.readyState = 3; this.client.onclose?.({ code }); }); }
}
class BrowserSocket {
  constructor(url) {
    const u = new URL(url), name = u.pathname.split('/').pop();
    this.readyState = 1;
    this.server = new ServerSocket(this);
    if (!rooms.has(name)) {
      const all = [];
      rooms.set(name, { getWebSockets: (tag) => all.filter((x) => x.tags.includes(tag)).map((x) => x.ws), acceptWebSocket: (ws, tags) => all.push({ ws, tags }) });
    }
    this.ctx = rooms.get(name);
    this.role = u.searchParams.get('role');
    setImmediate(() => this.room.enter(this.server, this.role, u.searchParams.get('key') || ''));
  }
  get room() { return new Room(this.ctx); } // a new one each time, as if the room had slept since
  send(s) { sent.push({ role: this.role, s }); setImmediate(() => this.server.readyState === 1 && this.room.webSocketMessage(this.server, s)); }
  close() { setImmediate(() => { if (this.server.readyState !== 1) return; this.server.readyState = 2; this.room.webSocketClose(this.server); this.readyState = this.server.readyState = 3; this.onclose?.({ code: 1005 }); }); }
}
globalThis.WebSocket = BrowserSocket;
globalThis.EMBERWAKE_RELAY = 'wss://relay.test/';
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
const only = [relay];

test('a game of four over the relay', async () => {
  const host = new HostSession({ game: new Game({ seed: 3 }) });
  await openRoom(host, 'PARTY', only);
  host.setHostChar({ name: 'Hosty', cls: 'sellsword' });
  assert.ok(host.start().eid);
  const guests = [];
  for (let i = 0; i < 3; i++) {
    const cs = new ClientSession((await joinRoom('party', only)).channel);
    cs.hello('token' + i);
    cs.pick({ name: 'Guest' + 'ABC'[i], cls: 'elementalist' });
    guests.push(cs);
  }
  await settle();
  assert.equal(host.conns.size, 3);
  for (const cs of guests) assert.deepEqual(cs.state.entities[cs.myEid].name, host.game.ent(cs.myEid).name);

  // what all guests are told goes up once
  sent.length = 0;
  host.game.ent(host.hostEid).hp -= 1;
  host.flush();
  await settle();
  assert.equal(sent.filter((x) => x.role === 'host' && x.s.includes('"snap"')).length, 1);
  for (const cs of guests) assert.equal(cs.state.entities[host.hostEid].hp, host.game.ent(host.hostEid).hp);

  // a fifth is told that the party is full, by the game and not by the relay
  const fifth = new ClientSession((await joinRoom('party', only)).channel);
  let why;
  fifth.on('reject', (r) => { why = r; });
  fifth.hello('token9');
  await settle();
  assert.match(why, /party is full/);

  // one leaves, and gets the same character back
  const eid = guests[0].myEid;
  guests[0].ch.close();
  await settle();
  assert.equal(host.conns.size, 2);
  const back = new ClientSession((await joinRoom('party', only)).channel);
  back.hello('token0');
  await settle();
  assert.equal(back.myEid, eid);

  // the host goes: everyone hears of it
  let ended = 0;
  for (const cs of [...guests.slice(1), back]) cs.on('disconnected', () => ended++);
  host.close();
  await settle();
  assert.equal(ended, 3);
  await assert.rejects(joinRoom('party', only), /No game found/);
  for (const cs of [...guests, back, fifth]) clearInterval(cs.hb);
});

test('a host whose connection breaks opens the same room again', async () => {
  const host = new Emitter(), channels = [];
  host.attach = (room) => { host.room = room; room.on('conn', (ch) => channels.push(ch)); };
  await openRoom(host, 'again', only);
  const { channel } = await joinRoom('again', only);
  await settle();
  let gone = 0;
  channel.on('close', () => gone++);
  channels[0].on('close', () => gone++);
  host.room.ws.close();
  await settle();
  assert.equal(gone, 2);
  await new Promise((r) => setTimeout(r, 1100));
  await settle();
  const { channel: anew } = await joinRoom('again', only);
  await settle();
  assert.equal(channels.length, 2);
  // large messages pass in pieces, and in order
  const got = [];
  anew.on('msg', (m) => got.push(m));
  channels[1].send({ n: 'x'.repeat(600000) });
  channels[1].send({ n: 2 });
  await settle();
  assert.deepEqual(got.map((m) => m.n.length ?? m.n), [600000, 2]);
  host.room.close();
  await settle();
});

test('a taken code and a crowded room are refused', async () => {
  const host = { attach(room) { this.room = room; } }, other = { attach() {} };
  await openRoom(host, 'crowd', only);
  await assert.rejects(openRoom(other, 'crowd', only), /already taken/);
  for (let i = 0; i < Room.GUESTS; i++) await joinRoom('crowd', only);
  await assert.rejects(joinRoom('crowd', only), /Too many players/);
  host.room.close();
  await settle();
});

test('any transport will do, and one that is not set up is left alone', async () => {
  const way = (id, scope, works, ready) => ({
    id, scope, ready: () => ready,
    host: () => Object.assign(new Emitter(), { start: async () => { if (!works) throw new Error(id); }, close() {} }),
    join: async () => { if (!works) throw new Error(id); return new Channel(() => {}, () => {}); },
  });
  const session = { attach() {} }, bad = way('bad', 'internet', false, true), good = way('good', 'internet', true, true), here = way('here', 'browser', true, true), off = way('off', 'internet', true, false);
  await openRoom(session, 'x', [bad, good]);
  assert.equal((await joinRoom('x', [bad, good])).transport, good);
  assert.equal((await joinRoom('x', [good, here])).transport, here); // other tabs first
  await assert.rejects(openRoom(session, 'x', [here, bad, off]), /bad/);
  await assert.rejects(joinRoom('x', [way('tabs', 'browser', false, true), bad, off]), /bad/);
  await assert.rejects(openRoom(session, 'x', [here, off]), /No way to connect/);
});
