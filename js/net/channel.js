import { Emitter } from '../util.js';

const CHUNK = 12000; // of a message; WebRTC does not carry larger ones everywhere

/** A message pipe with JSON encoding + chunking for big snapshots. Emits 'msg', 'close'. */
export class Channel extends Emitter {
  constructor(sendRaw, closeRaw, chunk = CHUNK) {
    super();
    this.chunk = chunk;
    this.sendRaw = sendRaw;
    this.closeRaw = closeRaw;
    this.parts = new Map();
    this.dead = false;
  }
  send(obj) {
    if (this.dead) return;
    const s = JSON.stringify(obj);
    try {
      if (s.length <= this.chunk) return this.sendRaw(s);
      const id = Math.random().toString(36).slice(2, 8);
      const n = Math.ceil(s.length / this.chunk);
      for (let i = 0; i < n; i++) this.sendRaw(`\u0001${id}|${i}|${n}|${s.slice(i * this.chunk, (i + 1) * this.chunk)}`);
    } catch (err) {
      console.warn('send failed', err);
    }
  }
  receive(raw) {
    if (typeof raw !== 'string') return;
    let s = raw;
    if (raw.charCodeAt(0) === 1) {
      const a = raw.indexOf('|'), b = raw.indexOf('|', a + 1), c = raw.indexOf('|', b + 1);
      const id = raw.slice(1, a), i = +raw.slice(a + 1, b), n = +raw.slice(b + 1, c);
      let p = this.parts.get(id);
      if (!p) this.parts.set(id, (p = { n, got: 0, arr: [] }));
      if (p.arr[i] == null) { p.arr[i] = raw.slice(c + 1); p.got++; }
      if (p.got < p.n) return;
      this.parts.delete(id);
      s = p.arr.join('');
    }
    let m;
    try { m = JSON.parse(s); } catch { return; }
    this.emit('msg', m);
  }
  closed() {
    if (this.dead) return;
    this.dead = true;
    this.emit('close');
  }
  close() {
    try { this.closeRaw?.(); } catch { /* ignore */ }
    this.closed();
  }
}
