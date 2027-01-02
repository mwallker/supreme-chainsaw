# Multiplayer connections

One campaign has up to 4 players: the host, whose browser runs the game, and 3 guests. They meet by a room code. How their messages
travel is separate from the game, so it can change without touching the campaign:

| Layer | File | Knows |
|---|---|---|
| Game over the network | `js/net/session.js` | who plays, what everyone is told. Has only `Channel`s |
| Rooms | `js/net/rooms.js` | which transports there are; opens and joins a room on all of them at once |
| Transports | `js/net/transports/*.js` | how to reach the other side. Know nothing of the game |
| Messages | `js/net/channel.js` | objects as text, large ones in pieces |

The number of players is `slots` of `HostSession`, whatever the transport.

## Transports

| Id | Way | Needs |
|---|---|---|
| `tabs` | between the tabs of one browser | nothing |
| `peerjs` | browser to browser (WebRTC); the public PeerJS broker introduces them | nothing of ours. Fails for some players behind strict networks |
| `relay` | everyone to our relay on Cloudflare (WebSocket) | the relay, see below. Off until its address is given |

The host opens the room on all that are set up, and a guest takes the first that answers. So with the relay on, PeerJS still helps when
the relay cannot be reached, and the other way round.

### Adding one

Write `js/net/transports/<id>.js` that exports a `Transport` (described in `rooms.js`) and add it to `TRANSPORTS`:

```js
export const mine = {
  id: 'mine',
  scope: 'internet',              // or 'browser'
  ready: () => true,              // false while it is not set up
  host: (code) => room,           // an Emitter with start() and close(), emits 'conn' with a Channel for each guest
  join: async (code) => channel,  // throws an Error with a message for the player
};
```

A `Channel` is given two functions, one that sends a text and one that closes the connection. The transport calls `receive(text)` on it for
what arrives, in the order it was sent, and `closed()` when the connection is gone. `tests/rooms.test.js` shows a whole game over one.

To switch one off, take it out of `TRANSPORTS`.

## The relay

`server/relay.js` is a Cloudflare Worker with one Durable Object for each room. It passes text on and keeps nothing. When the host's
connection breaks, the guests are sent away, and the host opens the same room again by itself; guests who join with the code get their
characters back.

Put it online (once, and after changes to `server/`):

```sh
cd server
npx wrangler login
npx wrangler deploy      # prints the address, https://emberwake-relay.<account>.workers.dev
```

Then give the page its address, with `wss://` in place of `https://`: in the page's Worker under **Settings** > **Build** > **Variables and secrets**
(the build reads it, so a variable of the running Worker does nothing) add `EMBERWAKE_RELAY` = `wss://emberwake-relay.<account>.workers.dev`
and build again. For a build by hand:

```sh
EMBERWAKE_RELAY=wss://emberwake-relay.<account>.workers.dev npm run build
```

Put the address of the page into `ORIGINS` in `server/wrangler.jsonc`, so that other sites cannot use the relay from their pages.

To try it on one computer, run `npx wrangler dev` in `server/` and set `globalThis.EMBERWAKE_RELAY = 'ws://localhost:8787'` before the game's
script starts.

### What it costs

By Cloudflare's prices of December 2026. A running game keeps its room awake, about 460 GB-s an hour. The free plan has 13,000 GB-s a day,
which is about 28 hours of play a day, all rooms together. Messages count far less: what the relay sends is free, and 20 that it receives
count as one of 100,000 requests a day. Something said to all guests is sent to the relay once. After the free amount rooms stop working until
the next day, and players connect through PeerJS. The paid plan starts at $5 a month and includes 400,000 GB-s, about 870 hours.

## How a game runs

The host's browser runs the authoritative simulation; there is no dedicated server. Clients send *intents* (move, attack, combine…); the host validates them and streams per-entity JSON diffs back at 10 Hz. Players never choose a connection type: one room code works for everything.

- Over the internet, players connect directly to the host (WebRTC). A free public broker (PeerJS) and public STUN servers are used only for the handshake. Where that fails for some players, a relay of our own can carry the messages instead (`server/`, off until it is deployed).
- Transports are separate from the game: This document tells how to add one and how to deploy the relay.
- Other tabs of the same browser connect without any server (`BroadcastChannel`), which is also how to test multiplayer on one computer: each tab is its own player. If the internet service is unreachable, the host sees a notice and the code still works for the same browser.
- A heartbeat frees the slot of anyone who disappears without saying goodbye.
- Simulation ticks run on a Worker timer so the host keeps working when the host's tab is in the background.

Internet play depends on the public PeerJS broker being up; some strict NATs need the relay.
