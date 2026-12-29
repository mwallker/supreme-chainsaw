// Straight from browser to browser over WebRTC. The free public PeerJS broker only introduces them to each other.
import { Emitter } from '../../util.js';
import { Channel } from '../channel.js';

const PREFIX = 'emberwake-';

let peerjsLoading = null;
function loadPeerJS() {
  if (window.Peer) return Promise.resolve(window.Peer);
  if (!peerjsLoading) {
    peerjsLoading = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
      s.onload = () => (window.Peer ? res(window.Peer) : rej(new Error('PeerJS failed to load')));
      s.onerror = () => { peerjsLoading = null; rej(new Error('Could not reach the game service. Check your internet connection.')); };
      document.head.appendChild(s);
    });
  }
  return peerjsLoading;
}
function wrapPeerConn(dc) {
  const ch = new Channel((s) => dc.send(s), () => dc.close());
  dc.on('data', (d) => ch.receive(d));
  dc.on('close', () => ch.closed());
  dc.on('error', () => ch.closed());
  return ch;
}

class PeerHost extends Emitter {
  constructor(code) { super(); this.code = code; this.mode = 'peerjs'; }
  async start() {
    const Peer = await loadPeerJS();
    await new Promise((res, rej) => {
      this.peer = new Peer(PREFIX + this.code.toLowerCase(), { debug: 1 });
      this.peer.on('open', res);
      this.peer.on('error', (e) => rej(new Error('PeerJS: ' + (e.type || e.message))));
    });
    this.peer.on('connection', (dc) => {
      dc.on('open', () => this.emit('conn', wrapPeerConn(dc)));
    });
    this.peer.on('disconnected', () => { try { this.peer.reconnect(); } catch { /* ignore */ } });
  }
  close() { this.peer?.destroy(); }
}
async function peerConnect(code) {
  const Peer = await loadPeerJS();
  const peer = new Peer({ debug: 1 });
  await new Promise((res, rej) => { peer.on('open', res); peer.on('error', (e) => rej(new Error('PeerJS: ' + (e.type || e.message)))); });
  return new Promise((res, rej) => {
    const dc = peer.connect(PREFIX + code.toLowerCase(), { reliable: true, serialization: 'raw' });
    const t = setTimeout(() => rej(new Error('No host answered with that code.')), 12000);
    peer.on('error', (e) => { clearTimeout(t); rej(new Error(e.type === 'peer-unavailable' ? 'No game found with that code.' : 'PeerJS: ' + e.type)); });
    dc.on('open', () => { clearTimeout(t); const ch = wrapPeerConn(dc); ch.on('close', () => peer.destroy()); res(ch); });
  });
}

/** @type {import('../rooms.js').Transport} */
export const peerjs = { id: 'peerjs', scope: 'internet', host: (code) => new PeerHost(code), join: peerConnect };
