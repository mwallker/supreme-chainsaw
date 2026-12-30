// The relay for multiplayer: a Cloudflare Worker with one Durable Object for each room. It passes text between a host and its guests and
// knows nothing of the game; who may play, and how many, is up to HostSession. The frames are described in js/net/transports/relay.js.
// How to put it online: docs/NETWORK.md.

const ROOM = /^\/room\/([a-z0-9]{4,12})$/;
const LARGEST = 1000000; // characters in a frame
const CLOSE = { away: 4000, replaced: 4001, noRoom: 4404, taken: 4409, full: 4429, tooLarge: 1009 };

export default {
  async fetch(request, env) {
    const url = new URL(request.url), code = ROOM.exec(url.pathname)?.[1];
    if (!code) return new Response('Not found', { status: 404 });
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('A WebSocket is needed here', { status: 426 });
    // ORIGINS: the pages that may use this relay, separated by commas. Empty lets every page in.
    const pages = (env.ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (pages.length && !pages.includes(request.headers.get('Origin'))) return new Response('Forbidden', { status: 403 });
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
  },
};

/**
 * Everything about a room is in its sockets, because Cloudflare may put a quiet room to sleep and forget its fields: tags to find them
 * by ('host', 'guest', and a guest's id) and an attachment with who it is.
 */
export class Room {
  /** Sockets of guests in one room. A game has 3 guests at most; the rest is for those who come back before their old socket is gone, and to be told that the party is full. */
  static GUESTS = 8;
  constructor(ctx) {
    this.ctx = ctx;
    // answers the host's 'ping' without waking the room
    if (globalThis.WebSocketRequestResponsePair) ctx.setWebSocketAutoResponse(new globalThis.WebSocketRequestResponsePair('ping', 'pong'));
  }
  async fetch(request) {
    const query = new URL(request.url).searchParams, [client, server] = Object.values(new globalThis.WebSocketPair());
    this.enter(server, query.get('role'), query.get('key') || '');
    return new Response(null, { status: 101, webSocket: client });
  }
  /** The open host, if there is one. A socket that is closing is still listed. */
  host() { return this.ctx.getWebSockets('host').find((ws) => ws.readyState === 1 && !ws.deserializeAttachment()?.gone); }

  enter(ws, role, key) {
    const host = this.host();
    // A page cannot read why a socket was refused, so it is accepted first and then closed with a code.
    if (role === 'host') {
      const other = host && host.deserializeAttachment().key !== key;
      this.ctx.acceptWebSocket(ws, [other ? 'refused' : 'host']);
      ws.serializeAttachment({ role: other ? 'refused' : 'host', key });
      if (other) { ws.close(CLOSE.taken, 'taken'); return; }
      if (host) this.end(host, CLOSE.replaced); // the same host again, before its old connection was found dead
      ws.send('ready');
      return;
    }
    const full = this.ctx.getWebSockets('guest').filter((g) => g.readyState === 1).length >= Room.GUESTS;
    if (!host || full) {
      this.ctx.acceptWebSocket(ws, ['refused']);
      ws.serializeAttachment({ role: 'refused' });
      ws.close(host ? CLOSE.full : CLOSE.noRoom, host ? 'full' : 'no room');
      return;
    }
    const id = crypto.randomUUID().slice(0, 8);
    this.ctx.acceptWebSocket(ws, ['guest', id]);
    ws.serializeAttachment({ role: 'guest', id });
    host.send('+' + id); // before the guest may speak
    ws.send('ready');
  }
  webSocketMessage(ws, frame) {
    const me = ws.deserializeAttachment();
    if (typeof frame !== 'string' || frame.length > LARGEST) { ws.close(CLOSE.tooLarge, 'too large'); this.left(ws); return; }
    if (me.gone || frame === 'ping') return;
    if (me.role === 'guest') { this.host()?.send(`${me.id}|${frame}`); return; }
    if (me.role !== 'host') return;
    if (frame[0] === '-') { for (const g of this.guest(frame.slice(1))) this.dismiss(g, CLOSE.away); return; }
    const at = frame.indexOf('|');
    if (at < 1) return;
    const text = frame.slice(at + 1);
    for (const id of frame.slice(0, at).split(',').slice(0, Room.GUESTS)) for (const g of this.guest(id)) g.send(text);
  }
  webSocketClose(ws) { this.left(ws); try { ws.close(); } catch { /* closed already */ } }
  webSocketError(ws) { this.left(ws); }

  guest(id) { return this.ctx.getWebSockets(id).filter((ws) => { const a = ws.deserializeAttachment(); return a?.id === id && !a.gone && ws.readyState === 1; }); }
  /** Closes a socket whose end is dealt with: when it is reported later, nothing more happens. */
  dismiss(ws, code) {
    ws.serializeAttachment({ ...ws.deserializeAttachment(), gone: true });
    ws.close(code);
  }
  /** Ends a host's connection and the room with it: guests would have missed something, so they have to come back. */
  end(host, code) {
    this.dismiss(host, code);
    for (const g of this.ctx.getWebSockets('guest')) if (g.readyState === 1) this.dismiss(g, CLOSE.away);
  }
  left(ws) {
    const me = ws.deserializeAttachment();
    if (!me || me.gone) return;
    ws.serializeAttachment({ ...me, gone: true });
    if (me.role === 'guest') this.host()?.send('-' + me.id);
    else if (me.role === 'host') for (const g of this.ctx.getWebSockets('guest')) if (g.readyState === 1) this.dismiss(g, CLOSE.away);
  }
}
