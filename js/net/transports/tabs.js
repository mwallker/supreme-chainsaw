// BroadcastChannel between the tabs of one browser: for testing, and it works without the internet.
import { Emitter } from '../../util.js';
import { Channel } from '../channel.js';
import { onPageClosing } from '../../platform/page.js';
import { after } from '../../platform/time.js';

const PREFIX = 'emberwake-';

class TabsHost extends Emitter {
  constructor(code) { super(); this.code = code; this.mode = 'tabs'; this.peers = new Map(); }
  async start() {
    this.bc = new BroadcastChannel(PREFIX + this.code);
    this.bc.onmessage = (ev) => {
      const m = ev.data;
      if (!m || m.to !== 'host') return;
      if (m.k === 'hello' && !this.peers.has(m.from)) {
        const ch = new Channel((s) => this.bc.postMessage({ to: m.from, from: 'host', k: 'data', d: s }), () => this.bc.postMessage({ to: m.from, from: 'host', k: 'bye' }));
        this.peers.set(m.from, ch);
        ch.on('close', () => this.peers.delete(m.from));
        this.bc.postMessage({ to: m.from, from: 'host', k: 'ack' });
        this.emit('conn', ch);
      } else if (m.k === 'data') this.peers.get(m.from)?.receive(m.d);
      else if (m.k === 'bye') this.peers.get(m.from)?.closed();
    };
    onPageClosing(() => { for (const ch of this.peers.values()) ch.close(); });
  }
  close() { this.bc?.close(); }
}
function tabsConnect(code, timeout = 2500) {
  return new Promise((res, rej) => {
    const me = 'c' + Math.random().toString(36).slice(2, 9);
    const bc = new BroadcastChannel(PREFIX + code);
    let ch = null;
    const stop = after(timeout, () => { bc.close(); rej(new Error('No host tab found with that code.')); });
    bc.onmessage = (ev) => {
      const m = ev.data;
      if (!m || m.to !== me) return;
      if (m.k === 'ack' && !ch) {
        stop();
        ch = new Channel((s) => bc.postMessage({ to: 'host', from: me, k: 'data', d: s }), () => bc.postMessage({ to: 'host', from: me, k: 'bye' }));
        ch.on('close', () => bc.close());
        onPageClosing(() => ch.close());
        res(ch);
      } else if (m.k === 'data') ch?.receive(m.d);
      else if (m.k === 'bye') ch?.closed();
    };
    bc.postMessage({ to: 'host', from: me, k: 'hello' });
  });
}

/** @type {import('../rooms.js').Transport} */
export const tabs = { id: 'tabs', scope: 'browser', host: (code) => new TabsHost(code), join: (code) => tabsConnect(code) };
