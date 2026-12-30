// Through a relay of our own, server/relay.js on Cloudflare: every player has one WebSocket to it, so it also works where browsers cannot
// reach each other, and players do not see each other's addresses. The host's browser still runs the game; the relay only passes text on.
import { Emitter } from '../../util.js';
import { Channel } from '../channel.js';

/** Address of the relay, wss://… . The build puts in what the environment variable EMBERWAKE_RELAY says; without it the relay is not used. */
const address = () => globalThis.EMBERWAKE_RELAY || '';

const CHUNK = 250000; // of a message, well below what the relay takes
const PATIENCE = 12000; // for the first answer
const PING = 25000, SILENCE = 130000; // a browser may slow the timers of a tab in the background down to one a minute
const REASONS = { 4404: 'No game found with that code.', 4409: 'This room code is already taken.', 4429: 'Too many players are connecting to this game.' };

/** Opens a socket and waits until the relay says 'ready'. `heard` gets everything after that, and `gone` the end of it. */
function connect(url, heard, gone) {
  return new Promise((resolve, reject) => {
    let ready = false, over = false;
    const ws = new WebSocket(url);
    const end = (code) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      if (ready) gone(); else reject(new Error(REASONS[code] || 'Could not reach the game service. Check your internet connection.'));
    };
    const timer = setTimeout(() => { end(); ws.close(); }, PATIENCE);
    ws.onmessage = ({ data }) => {
      if (over) return;
      if (ready) { heard(data); return; }
      if (data !== 'ready') return;
      ready = true;
      clearTimeout(timer);
      resolve(ws);
    };
    ws.onclose = (e) => end(e.code);
  });
}
const place = (code, query) => `${address().replace(/\/+$/, '')}/room/${encodeURIComponent(code.toLowerCase())}?${new URLSearchParams(query)}`;

/**
 * The host's side. Frames, with short ids that the relay gives to guests:
 *   relay to host   +id        a guest came       -id   it left      id|text       it says text
 *   host to relay   -id        send it away                          id,id|text    say text to these guests
 */
class RelayHost extends Emitter {
  constructor(code) {
    super();
    this.code = code;
    this.key = crypto.randomUUID(); // shows the relay that a new connection comes from the same host
    this.guests = new Map(); // id -> Channel
    this.queue = [];
    this.shut = false;
  }
  async start() { await this.open(); }
  async open() {
    const ws = await connect(place(this.code, { role: 'host', key: this.key }), (s) => this.hear(s), () => this.lost());
    if (this.shut) { ws.close(); return; }
    this.ws = ws;
    this.heard = Date.now();
    this.pulse = setInterval(() => {
      if (Date.now() - this.heard > SILENCE) { ws.close(); return; }
      ws.send('ping');
    }, PING);
  }
  hear(frame) {
    this.heard = Date.now();
    const id = frame.slice(1);
    if (frame[0] === '+') {
      const ch = new Channel((s) => this.say(id, s), () => this.sendAway(id), CHUNK);
      this.guests.set(id, ch);
      this.emit('conn', ch);
    } else if (frame[0] === '-') this.leave(id);
    else {
      const at = frame.indexOf('|');
      if (at > 0) this.guests.get(frame.slice(0, at))?.receive(frame.slice(at + 1));
    }
  }
  leave(id) {
    const ch = this.guests.get(id);
    this.guests.delete(id);
    ch?.closed();
  }
  /** The session tells every guest the same thing in turn. Such a run goes to the relay once. */
  say(id, text) {
    const last = this.queue.at(-1);
    if (last?.text === text && !last.ids.includes(id)) last.ids.push(id); else this.put({ ids: [id], text });
  }
  sendAway(id) {
    if (this.guests.delete(id)) this.put({ away: id });
  }
  put(item) {
    if (this.queue.push(item) === 1) queueMicrotask(() => this.flush());
  }
  flush() {
    const list = this.queue;
    this.queue = [];
    if (this.ws?.readyState !== 1) return;
    for (const { ids, text, away } of list) this.ws.send(away ? '-' + away : `${ids.join()}|${text}`);
  }
  /** The connection broke. The relay has sent all guests away; they come back with the same code once the room is open again. */
  async lost() {
    clearInterval(this.pulse);
    this.ws = null;
    for (const id of [...this.guests.keys()]) this.leave(id);
    for (let wait = 1000; !this.shut; wait = Math.min(wait * 2, 30000)) {
      await new Promise((done) => setTimeout(done, wait));
      if (this.shut) return;
      try { await this.open(); return; } catch { /* once more, later */ }
    }
  }
  close() {
    this.flush();
    this.shut = true;
    clearInterval(this.pulse);
    this.ws?.close();
  }
}

async function join(code) {
  let ch;
  const ws = await connect(place(code, { role: 'guest' }), (s) => ch.receive(s), () => ch.closed());
  ch = new Channel((s) => ws.send(s), () => ws.close(), CHUNK);
  return ch;
}

/** @type {import('../rooms.js').Transport} */
export const relay = { id: 'relay', scope: 'internet', ready: () => !!address(), host: (code) => new RelayHost(code), join };
