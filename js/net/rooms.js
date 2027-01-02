// Rooms: how players find each other by a short code, whatever carries their messages. The game itself (session.js, main.js) only
// sees Channels, so a new way to connect is a new file in transports/ and its place in TRANSPORTS. See docs/NETWORK.md.
import { peerjs } from './transports/peerjs.js';
import { relay } from './transports/relay.js';
import { tabs } from './transports/tabs.js';
import { wait } from '../platform/time.js';

/**
 * What a player can wait for on the host's side: `start()` opens the room and settles once it is open, `close()` ends it, and it emits
 * 'conn' with a Channel for every guest.
 * @typedef {import('../util.js').Emitter & { start(): Promise<void>, close(): void }} Room
 *
 * A way to connect.
 * @typedef {object} Transport
 * @property {string} id
 * @property {'browser' | 'internet'} scope    'browser' reaches only this browser
 * @property {(code: string) => Room} host
 * @property {(code: string) => Promise<import('./channel.js').Channel>} join    fails with a message for the player
 * @property {() => boolean} [ready]    false while it is not set up; it is not used then
 */

/** All of them are tried at once, by the host and by guests. When all fail, a guest is told why by the first of the internet ones. @type {Transport[]} */
export const TRANSPORTS = [tabs, relay, peerjs];
/** Milliseconds that other tabs get to answer first. A second tab is a player of its own only when it knows that the host is in this browser. */
const HEAD_START = 300;
const inUse = (list) => list.filter((t) => t.ready?.() ?? true);

/**
 * Opens the room `code` for a HostSession on every transport. The promise is for the internet: it settles when the first transport
 * has the room open there, and fails when none has. The code is usable in this browser at once.
 */
export async function openRoom(session, code, transports = TRANSPORTS) {
  const online = [];
  for (const t of inUse(transports)) {
    const room = t.host(code);
    session.attach(room);
    const open = room.start();
    if (t.scope === 'internet') online.push(open); else open.catch(() => {});
  }
  try { await Promise.any(online); } catch (e) { throw e.errors?.[0] || new Error('No way to connect over the internet is set up.'); }
}

/** Joins the room `code`: the first transport that reaches it wins. Returns the Channel and the transport it came by. */
export function joinRoom(code, transports = TRANSPORTS) {
  const list = inUse(transports), errors = new Map(), later = wait(HEAD_START);
  return new Promise((resolve, reject) => {
    let done = false;
    for (const t of list) t.join(code).then(async (channel) => {
      if (t.scope === 'internet') await later;
      if (done) { channel.close(); return; }
      done = true;
      resolve({ channel, transport: t });
    }, (error) => {
      errors.set(t, error);
      if (errors.size === list.length) reject(errors.get(list.find((x) => x.scope === 'internet') || t));
    });
  });
}
