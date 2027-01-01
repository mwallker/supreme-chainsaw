// Host & client sessions: host-authoritative state replication via per-entity JSON diffs.
import { Emitter } from '../util.js';
import { WorldMap, buildIndex } from '../gameplay/map.js';
import { sanitizeChar, characterNameKey } from '../data/heroes.js';

export const PROTOCOL = 9; // 9: talks that others listen to. 8: abilities come in stages, as 'cast' and 'impact' events. 7: shared quest state, vulnerable NPCs, dialogue and exploration
export const HOST_PID = 'host';
export const HOST_TOKEN = 'host'; // the host's own entry in `owners`
const HEARTBEAT_TIMEOUT = 30000; // generous: slow machines and background tabs stall main threads

const globalsOf = (s) => ({ combat: s.combat, players: s.players, recipes: s.recipes, quests: s.quests, talks: s.talks, round: s.round, spawn: s.spawn, seed: s.seed, time: s.time, level: s.level, levelInfo: s.levelInfo, activated: s.activated, victory: s.victory, maxPlayers: s.maxPlayers, envKills: s.envKills, gust: s.gust });

/**
 * The host side of a campaign. It has two phases:
 *  - 'lobby': players connect, create (or are assigned) characters; nothing is simulated yet.
 *  - 'play':  the world runs; late joiners and returning players can still drop in while slots are free.
 * Players are recognised by a token their browser keeps, so a returning player gets their own character
 * back (`owners`: token -> entity id, saved with the world). The host can reassign characters at any time.
 */
export class HostSession extends Emitter {
  /** opts: { game (a loaded world, or null for a new campaign), slots (max guests, default 3; 0 = solo), owners } */
  constructor(opts = {}) {
    super();
    this.slots = opts.slots ?? 3;
    this.owners = { ...(opts.owners || {}) };
    this.phase = 'lobby';
    this.guests = new Map(); // pid -> { pid, ch, token, char, eid, inGame }
    this.conns = new Map(); // pid -> Channel, players in the running world
    this.banned = new Set();
    this.transports = [];
    this.hostChar = null;
    this.hostEid = null;
    this.cache = { e: new Map(), s: new Map(), r: new Map(), g: '' };
    this.cacheStale = true;
    this.nextPid = 1;
    this.lastPing = 0;
    this.game = null;
    if (opts.game) this.setGame(opts.game);
  }
  setGame(game) {
    this.game = game;
    game.maxPlayers = game.state.maxPlayers = this.slots + 1;
    const own = this.owners[HOST_TOKEN];
    if (own != null && this.isPlayerEnt(own) && this.hostEid == null && !this.hostChar) this.hostEid = own;
    game.events.on('priv', ({ pid, msg }) => { if (pid === HOST_PID) this.emit('priv', msg); });
    // a new level means a new map: resend the world to everyone
    game.events.on('level', () => {
      const S = this.game.state;
      const msg = { t: 'level', W: this.game.map.W, H: this.game.map.H, tiles: this.game.map.encode(), snap: { e: S.entities, s: S.surfaces, r: S.ground, g: globalsOf(S) } };
      for (const ch of this.conns.values()) ch.send(msg);
      this.rebaseCache();
      this.emit('level');
    });
  }
  attach(transport) {
    this.transports.push(transport);
    transport.on('conn', (ch) => this.onConn(ch));
  }
  close() { for (const t of this.transports) t.close?.(); }
  isPlayerEnt(eid) { const e = this.game?.ent(eid); return !!(e && e.kind === 'player'); }

  // ------------------------------------------------------------ connections
  onConn(ch) {
    ch.lastSeen = Date.now();
    ch.on('msg', (m) => { ch.lastSeen = Date.now(); this.onMsg(ch, m); });
    ch.on('close', () => {
      const g = ch.pid && this.guests.get(ch.pid);
      if (!g) return;
      this.guests.delete(g.pid);
      if (g.inGame) { this.game.removePlayer(g.pid); this.conns.delete(g.pid); this.flush(); }
      this.changed();
    });
  }
  reject(ch, reason) { ch.send({ t: 'reject', reason }); setTimeout(() => ch.close(), 800); }
  onMsg(ch, m) {
    const g = ch.pid && this.guests.get(ch.pid);
    if (m.t === 'hello') {
      if (ch.pid) return;
      if (m.v !== PROTOCOL) return this.reject(ch, 'Version mismatch — refresh both browsers.');
      const token = typeof m.token === 'string' && m.token ? m.token.slice(0, 40) : 'anon-' + Math.random().toString(36).slice(2);
      if (token === HOST_TOKEN || this.banned.has(token)) return this.reject(ch, 'The host removed you from this game.');
      if (this.slots < 1) return this.reject(ch, 'This is a solo campaign — it cannot be joined.');
      // same browser again (a reload, or a dropped connection the heartbeat hasn't noticed yet): the new connection wins
      const stale = [...this.guests.values()].find((x) => x.token === token);
      if (stale) { stale.ch.send({ t: 'reject', reason: 'You connected to this game again from somewhere else.' }); stale.ch.close(); }
      const own = this.owners[token];
      const returning = own != null && this.isPlayerEnt(own) && !this.game.ent(own).online && this.hostEid !== own && ![...this.guests.values()].some((x) => x.eid === own);
      if (this.guests.size >= this.slots && !(this.phase === 'play' && returning)) return this.reject(ch, `The party is full (${this.slots + 1} players).`);
      const pid = 'p' + this.nextPid++ + Math.random().toString(36).slice(2, 5);
      const guest = { pid, ch, token, char: null, eid: returning ? own : null, inGame: false };
      ch.pid = pid;
      this.guests.set(pid, guest);
      if (this.phase === 'play' && returning) { const r = this.enterWorld(guest); if (r.error) this.sendLobby(guest, r.error); }
      this.changed();
    } else if (!g) {
      /* ignore anything before hello */
    } else if (m.t === 'pick' && !g.inGame) {
      const char = sanitizeChar(m.char);
      const err = this.pickError(char, g.pid);
      if (err) return g.ch.send({ t: 'pickError', reason: err });
      g.char = char; g.eid = null;
      if (this.phase === 'play') { const r = this.enterWorld(g); if (r.error) { g.char = null; g.ch.send({ t: 'pickError', reason: r.error }); } }
      this.changed();
    } else if (m.t === 'unpick' && !g.inGame) {
      g.char = null; g.eid = null;
      this.changed();
    } else if (m.t === 'act' && g.inGame) {
      this.game.handleAction(g.pid, m.a);
      this.flush();
    }
  }

  // ------------------------------------------------------------ lobby
  /** Why this character can't be picked by `pid` right now (null if it can). */
  pickError(char, pid) {
    const others = [...this.guests.values()].filter((x) => x.pid !== pid && x.char).map((x) => x.char);
    if (pid !== HOST_PID && this.hostChar) others.push(this.hostChar);
    const saved = this.game ? this.game.players() : [];
    const n = characterNameKey(char.name);
    if (char.hero && (others.some((c) => c.hero === char.hero) || saved.some((p) => p.hero === char.hero))) return `${char.name} has already been chosen by someone else.`;
    if (others.some((c) => characterNameKey(c.name) === n) || saved.some((p) => characterNameKey(p.name) === n)) return `The name ${char.name} is already taken in this party.`;
    return null;
  }
  setHostChar(char) {
    char = sanitizeChar(char);
    const err = this.pickError(char, HOST_PID);
    if (err) return { error: err };
    this.hostChar = char; this.hostEid = null;
    this.changed();
    return {};
  }
  /** Host decides who plays which saved character (eid) — null means "creates a new character". */
  assign(pid, eid) {
    if (eid != null) {
      if (!this.isPlayerEnt(eid)) return { error: 'No such character.' };
      if (this.game.ent(eid).online && this.phase === 'play') return { error: `${this.game.ent(eid).name} is being played right now.` };
      // whoever had it before goes back to choosing
      if (this.hostEid === eid && pid !== HOST_PID) this.hostEid = null;
      for (const x of this.guests.values()) if (x.eid === eid && x.pid !== pid && !x.inGame) x.eid = null;
    }
    if (this.phase === 'play') return this.reassign(pid, eid);
    if (pid === HOST_PID) { this.hostEid = eid; if (eid != null) this.hostChar = null; }
    else {
      const g = this.guests.get(pid);
      if (!g) return { error: 'That player left.' };
      g.eid = eid; g.char = null;
    }
    this.changed();
    return {};
  }
  kick(pid) {
    const g = this.guests.get(pid);
    if (!g) return;
    this.banned.add(g.token);
    this.reject(g.ch, 'The host removed you from this game.');
  }
  memberInfo() {
    const charInfo = (c) => c && { name: c.name, cls: c.cls, color: c.color, hero: c.hero || null };
    const entInfo = (eid) => { const e = this.game.ent(eid); return { name: e.name, cls: e.cls, color: e.color, hero: e.hero || null, level: e.level, eid, saved: true }; };
    const host = { pid: HOST_PID, host: true, char: this.hostEid != null ? entInfo(this.hostEid) : charInfo(this.hostChar) };
    const guests = [...this.guests.values()].map((g) => ({ pid: g.pid, inGame: g.inGame, char: g.eid != null ? entInfo(g.eid) : charInfo(g.char) }));
    return [host, ...guests];
  }
  lobbyInfo() {
    const members = this.memberInfo();
    const saved = this.game ? this.game.players().map((p) => ({ eid: p.id, name: p.name, cls: p.cls, color: p.color, level: p.level, hero: p.hero || null, online: !!p.online, by: members.find((m) => m.char?.eid === p.id)?.pid || null })) : [];
    const taken = new Set([...members.map((m) => m.char?.hero), ...saved.map((s) => s.hero)].filter(Boolean));
    return { phase: this.phase, slots: this.slots, members, saved, heroesTaken: [...taken] };
  }
  sendLobby(g, error) {
    if (g.inGame) return;
    g.ch.send({ t: 'lobby', you: g.pid, ...this.lobbyInfo(), error: error || null });
  }
  changed() {
    for (const g of this.guests.values()) this.sendLobby(g);
    this.emit('lobby');
    this.emit('players');
  }
  /** The host has a character and nobody who is already here is still creating theirs. Empty slots never block. */
  canStart() {
    if (this.phase !== 'lobby') return { error: 'Already started.' };
    if (this.hostEid == null && !this.hostChar) return { error: 'Choose your own character first.' };
    const waiting = [...this.guests.values()].filter((g) => g.eid == null && !g.char).length;
    if (waiting) return { error: `Waiting for ${waiting} player${waiting === 1 ? '' : 's'} to finish their character.` };
    return {};
  }
  /** Start the campaign: needs `game` for a new campaign. Returns { eid } of the host's character. */
  start(game) {
    const ok = this.canStart();
    if (ok.error) return ok;
    if (game && game !== this.game) this.setGame(game);
    const r = this.game.addPlayer(HOST_PID, this.hostChar || {}, this.hostEid != null ? { eid: this.hostEid } : { fresh: true });
    if (r.error) return r;
    this.hostEid = r.eid; this.hostChar = null;
    this.setOwner(HOST_TOKEN, r.eid);
    this.phase = 'play';
    for (const g of this.guests.values()) {
      const gr = this.enterWorld(g);
      if (gr.error) { g.char = null; g.eid = null; this.sendLobby(g, gr.error); }
    }
    this.flush();
    this.changed();
    return { eid: r.eid };
  }
  setOwner(token, eid) {
    for (const t in this.owners) if (this.owners[t] === eid) delete this.owners[t];
    this.owners[token] = eid;
  }
  /** Put a guest into the running world, on their assigned or newly created character. */
  enterWorld(g) {
    const r = this.game.addPlayer(g.pid, g.char || {}, g.eid != null ? { eid: g.eid } : { fresh: true });
    if (r.error) return r;
    this.flush(); // bring everyone else up to date, then rebase cache on current state
    g.eid = r.eid; g.char = null; g.inGame = true;
    this.setOwner(g.token, r.eid);
    this.conns.set(g.pid, g.ch);
    const S = this.game.state;
    g.ch.send({ t: 'welcome', pid: g.pid, eid: r.eid, W: this.game.map.W, H: this.game.map.H, tiles: this.game.map.encode(),
      snap: { e: S.entities, s: S.surfaces, r: S.ground, g: globalsOf(S) } });
    this.rebaseCache();
    return r;
  }
  /** During play: move a connected player (or the host) onto another, offline character. */
  reassign(pid, eid) {
    if (eid == null) return { error: 'Pick a character.' };
    const e = this.game.ent(eid);
    const g = pid === HOST_PID ? null : this.guests.get(pid);
    if (pid !== HOST_PID && !g?.inGame) return { error: 'That player is not in the game.' };
    if (e.online) return { error: `${e.name} is being played right now.` };
    this.game.removePlayer(pid);
    const r = this.game.addPlayer(pid, {}, { eid });
    if (r.error) return r;
    this.setOwner(pid === HOST_PID ? HOST_TOKEN : g.token, eid);
    if (pid === HOST_PID) { this.hostEid = eid; this.emit('reassign', eid); } else { g.eid = eid; g.ch.send({ t: 'reassign', eid }); }
    this.flush();
    this.changed();
    return { eid };
  }
  /** Who controls each character, for the host's party panel: eid -> pid. */
  controllers() {
    const out = {};
    for (const [pid, p] of Object.entries(this.game?.state.players || {})) out[p.eid] = pid;
    return out;
  }

  // ------------------------------------------------------------ replication
  rebaseCache() {
    const S = this.game.state;
    this.cache.e = new Map(Object.entries(S.entities).map(([id, e]) => [id, JSON.stringify(e)]));
    this.cache.s = new Map(Object.entries(S.surfaces).map(([k, s]) => [k, JSON.stringify(s)]));
    this.cache.r = new Map(Object.entries(S.ground || {}).map(([k, s]) => [k, JSON.stringify(s)]));
    this.cache.g = JSON.stringify(globalsOf(S));
    this.cacheStale = false;
  }
  diff() {
    const S = this.game.state, c = this.cache;
    let any = false;
    const E = {}, Sf = {}, Gr = {};
    for (const id in S.entities) {
      const s = JSON.stringify(S.entities[id]);
      if (c.e.get(id) !== s) { c.e.set(id, s); E[id] = S.entities[id]; any = true; }
    }
    for (const id of c.e.keys()) if (!(id in S.entities)) { c.e.delete(id); E[id] = null; any = true; }
    for (const k in S.surfaces) {
      const s = JSON.stringify(S.surfaces[k]);
      if (c.s.get(k) !== s) { c.s.set(k, s); Sf[k] = S.surfaces[k]; any = true; }
    }
    for (const k of c.s.keys()) if (!(k in S.surfaces)) { c.s.delete(k); Sf[k] = null; any = true; }
    const gr = S.ground || {};
    for (const k in gr) {
      const s = JSON.stringify(gr[k]);
      if (c.r.get(k) !== s) { c.r.set(k, s); Gr[k] = gr[k]; any = true; }
    }
    for (const k of c.r.keys()) if (!(k in gr)) { c.r.delete(k); Gr[k] = null; any = true; }
    const g = JSON.stringify(globalsOf(S));
    let G;
    if (g !== c.g) { c.g = g; G = globalsOf(S); any = true; }
    return any ? { e: E, s: Sf, r: Gr, g: G } : null;
  }
  /** Send pending state changes, logs, effects and private messages. */
  flush() {
    if (!this.game || this.phase !== 'play') return;
    const out = this.game.drain();
    if (this.conns.size) {
      if (this.cacheStale) this.rebaseCache();
      const d = this.diff();
      if (d || out.log.length || out.fx.length) {
        const msg = { t: 'snap', d, log: out.log, fx: out.fx };
        for (const ch of this.conns.values()) ch.send(msg);
      }
    } else this.cacheStale = true;
    for (const { pid, msg } of out.priv) if (pid !== HOST_PID) this.conns.get(pid)?.send({ t: 'priv', msg });
    this.emit('state');
  }
  /** Driven by the Worker timer (keeps running in background tabs, unlike main-thread intervals). */
  step() {
    if (this.phase === 'play') { this.game.tick(); this.flush(); }
    // heartbeat: ping clients (in the lobby too), drop peers that vanished without saying goodbye
    const now = Date.now();
    if (now - this.lastPing > 2000) {
      this.lastPing = now;
      for (const g of this.guests.values()) {
        if (now - g.ch.lastSeen > HEARTBEAT_TIMEOUT) g.ch.close();
        else g.ch.send({ t: 'ping' });
      }
    }
  }
}

export class ClientSession extends Emitter {
  constructor(ch) {
    super();
    this.ch = ch;
    this.state = null;
    this.lastSeen = Date.now();
    ch.on('msg', (m) => { this.lastSeen = Date.now(); this.onMsg(m); });
    ch.on('close', () => { clearInterval(this.hb); if (!this.rejected) this.emit('disconnected'); });
    this.hb = setInterval(() => { if (Date.now() - this.lastSeen > HEARTBEAT_TIMEOUT) ch.close(); }, 2000);
  }
  hello(token) { this.ch.send({ t: 'hello', v: PROTOCOL, token }); }
  pick(char) { this.ch.send({ t: 'pick', char }); }
  unpick() { this.ch.send({ t: 'unpick' }); }
  send(a) { this.ch.send({ t: 'act', a }); }
  get index() {
    if (this._dirty) { this._index = buildIndex(this.state, this.map); this._dirty = false; }
    return this._index;
  }
  onMsg(m) {
    switch (m.t) {
      case 'level':
        if (!this.state) return;
        this.map = WorldMap.decode(m.W, m.H, m.tiles);
        this.state = { entities: m.snap.e, surfaces: m.snap.s, ground: m.snap.r || {}, ...m.snap.g };
        this._dirty = true;
        this.emit('level');
        this.emit('state');
        break;
      case 'welcome':
        this.pid = m.pid;
        this.myEid = m.eid;
        this.map = WorldMap.decode(m.W, m.H, m.tiles);
        this.state = { entities: m.snap.e, surfaces: m.snap.s, ground: m.snap.r || {}, ...m.snap.g };
        this._dirty = true;
        this.emit('welcome');
        this.emit('state');
        break;
      case 'snap': {
        if (!this.state) return;
        const d = m.d;
        if (d) {
          for (const id in d.e) { if (d.e[id]) this.state.entities[id] = d.e[id]; else delete this.state.entities[id]; }
          for (const k in d.s) { if (d.s[k]) this.state.surfaces[k] = d.s[k]; else delete this.state.surfaces[k]; }
          for (const k in d.r) { if (d.r[k]) (this.state.ground ||= {})[k] = d.r[k]; else delete this.state.ground?.[k]; }
          if (d.g) Object.assign(this.state, d.g);
          this._dirty = true;
        }
        for (const l of m.log || []) this.emit('log', l);
        for (const f of m.fx || []) this.emit('fx', f);
        if (d) this.emit('state');
        break;
      }
      case 'priv': this.emit('priv', m.msg); break;
      case 'lobby': this.lobby = m; this.emit('lobby', m); break;
      case 'pickError': this.emit('pickError', m.reason); break;
      case 'reassign': this.myEid = m.eid; this.emit('reassign', m.eid); this.emit('state'); break;
      case 'reject': this.rejected = true; this.emit('reject', m.reason); break;
      case 'ping': this.ch.send({ t: 'pong' }); break;
    }
  }
}
