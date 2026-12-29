// Boot: title screen, solo/multiplayer setup, character creation, lobby, hosting/joining, main loop.
import { initWeather } from './ui/weather.js';
import { CLASSES, ATTRS, FREE_POINTS, PLAYER_COLORS } from './data/classes.js';
import { HEROES, heroChar, normalizeCustomName } from './data/heroes.js';
import { ITEMS } from './data/items.js';
import { TILES } from './data/tiles.js';
import { ENEMIES } from './data/enemies.js';
import { SKILLS } from './sim/skills.js';
import { Game } from './sim/game.js';
import { questMarkers } from './sim/quests.js';
import { HostSession, ClientSession, HOST_PID } from './net/session.js';
import { PeerHost, peerConnect, TabsHost, tabsConnect } from './net/transport.js';
import { Renderer } from './render/renderer3d.js';
import { loadBiomes } from './render/vfx/biome-parts.js';
import { LEVELS } from './data/levels.js';
import { UI } from './ui/hud.js';
import { mountSettings } from './ui/settings-menu.js';
import { skillIcon } from './ui/skill-art.js';
import { countWork, mountFps } from './ui/fps.js';
import { mountLoadingScreen } from './ui/loading-screen.js';
import { STAGE, frameCost } from './render/frame-cost.js';
import { trackGpuMemory } from './render/gpu-cost.js';
import { OverdrawView } from './render/overdraw.js';
import { esc, randomCode, pick, dist } from './util.js';
import { hx, hz, ROW, CELL } from './sim/hex.js';

// Keep the game and its controls inside the part of a mobile page that is actually visible,
// including when the browser has zoomed or panned its visual viewport.
function syncVisibleViewport() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const style = document.documentElement.style;
  style.setProperty('--visible-left', `${viewport.offsetLeft}px`);
  style.setProperty('--visible-top', `${viewport.offsetTop}px`);
  style.setProperty('--visible-width', `${viewport.width}px`);
  style.setProperty('--visible-height', `${viewport.height}px`);
}
syncVisibleViewport();
window.visualViewport?.addEventListener('resize', syncVisibleViewport);
window.visualViewport?.addEventListener('scroll', syncVisibleViewport);

const $ = (s) => document.querySelector(s);
const NAMES = ['Aldric', 'Brenna', 'Corvin', 'Dagny', 'Ember', 'Fenna', 'Garrick', 'Hollis', 'Isolde', 'Jory', 'Kestrel', 'Lirael', 'Maren', 'Niall', 'Orla', 'Pell', 'Quill', 'Rook', 'Sable', 'Tamsin', 'Ulric', 'Vesna', 'Wren', 'Yara'];

const screens = ['title', 'newgame', 'create', 'lobby', 'connecting', 'game'];
function showScreen(id) { for (const s of screens) $('#' + s).classList.toggle('hidden', s !== id); }

// ------------------------------------------------------------------ saves (host only) & player identity
// One campaign save per browser. It holds the world plus `owners` (player token -> character id),
// so the same people get the same characters back.
const SAVE_KEY = 'emberwake-save-v3';
const OLD_KEYS = { solo: 'emberwake-save-solo', multi: 'emberwake-save-multi' };
const LEGACY_KEY = 'emberwake-save-v2';
function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (s?.world) return s;
    // older versions kept a solo and a multiplayer save (or a host-only v2 save): take the newest
    const found = [];
    for (const kind of Object.keys(OLD_KEYS)) { const o = JSON.parse(localStorage.getItem(OLD_KEYS[kind])); if (o?.world) found.push({ ...o, kind }); }
    const old = JSON.parse(localStorage.getItem(LEGACY_KEY));
    if (old?.world) {
      const host = Object.values(old.world.state.entities).find((e) => e.kind === 'player' && e.name === old.hostChar?.name);
      found.push({ kind: 'multi', owners: host ? { host: host.id } : {}, world: old.world, at: old.at });
    }
    return found.sort((x, y) => (y.at || 0) - (x.at || 0))[0] || null;
  } catch { return null; }
}
function writeSave(kind, data) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 4, kind, at: Date.now(), ...data })); return true; } catch { return false; }
}
/** A random id this browser keeps, so the host recognises a returning player. Per tab when playing from tabs of one browser. */
function playerToken(perTab) {
  const key = 'emberwake-token';
  try {
    const store = perTab ? sessionStorage : localStorage;
    let t = store.getItem(key);
    if (!t) { t = randomCode(10) + Date.now().toString(36); store.setItem(key, t); }
    return t;
  } catch { return 'anon-' + randomCode(10); }
}
const partyOf = (save) => Object.values(save.world.state.entities).filter((e) => e.kind === 'player');
const saveLabel = (save) => `${save.kind === 'solo' ? 'Solo' : 'Multiplayer'}: ${partyOf(save).map((p) => p.name).join(', ')} · ${new Date(save.at).toLocaleString()}`;
const inviteLink = (code) => `${location.origin}${location.pathname}#join=${code}`;

// ------------------------------------------------------------------ title: new campaign / continue
const settings = mountSettings();
function initTitle() {
  for (const button of ['#btn-settings', '#menubar [data-act=settings]']) $(button).onclick = () => settings.open(); // on the title and in the game
  const params = new URLSearchParams(location.hash.slice(1));
  const save = loadSave();
  if (save) { $('#btn-continue').classList.remove('hidden'); $('#btn-continue-info').textContent = saveLabel(save); }
  $('#btn-new').onclick = () => openNewGame();
  $('#btn-continue').onclick = () => continueCampaign();
  $('#btn-join').onclick = () => {
    const code = $('#join-code').value.trim().toUpperCase();
    if (!code) { $('#join-code').focus(); return; }
    startClient(code);
  };
  $('#join-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btn-join').click(); });
  if (params.get('join')) { // invite link
    $('#join-code').value = params.get('join').toUpperCase();
    history.replaceState(null, '', location.pathname + location.search);
    startClient($('#join-code').value);
  }
}

// ------------------------------------------------------------------ new campaign: solo or multiplayer
function openNewGame() {
  const old = loadSave();
  $('#ng-warn').classList.toggle('hidden', !old);
  if (old) $('#ng-warn').textContent = `Starting a new campaign replaces your saved one (${saveLabel(old)}).`;
  showScreen('newgame');
}
function initNewGame() {
  $('#ng-back').onclick = () => showScreen('title');
  document.querySelectorAll('.mode').forEach((el) => (el.onclick = () => {
    if (el.dataset.m === 'solo') openCreation({ title: 'Solo campaign — choose your character', go: 'Begin adventure', onBack: () => showScreen('newgame'), onDone: (char) => startSolo(char, null) });
    else openHostLobby();
  }));
}

// ------------------------------------------------------------------ character creation (heroes or custom)
const cc = { tab: 'hero', hero: null, name: pick(NAMES), cls: 'sellsword', color: PLAYER_COLORS[0], alloc: { might: 0, finesse: 0, intellect: 0, vigor: 0 } };
let ccOpts = null;
/** opts: { title, go, onDone(char) → (error string | undefined), onBack, taken: hero ids already chosen } */
function openCreation(opts) {
  ccOpts = { taken: [], ...opts };
  $('#cc-title').textContent = opts.title || 'Choose your character';
  $('#cc-go').textContent = opts.go || 'Begin';
  $('#cc-name').value = cc.name;
  $('#cc-status').textContent = opts.status || '';
  ccError(null);
  if (cc.hero && ccOpts.taken.includes(cc.hero)) cc.hero = null;
  renderCreation();
  showScreen('create');
}
/** Update which heroes are taken while the screen is open (others pick in parallel). */
function creationTaken(taken, status) {
  if (!ccOpts) return;
  ccOpts.taken = taken;
  if (status != null) $('#cc-status').textContent = status;
  if (!$('#create').classList.contains('hidden')) renderCreation();
}
function ccError(msg) { $('#cc-error').classList.toggle('hidden', !msg); $('#cc-error').textContent = msg || ''; }
function renderCreation() {
  document.querySelectorAll('.cc-tabs button').forEach((b) => b.classList.toggle('sel', b.dataset.tab === cc.tab));
  $('#cc-heroes').classList.toggle('hidden', cc.tab !== 'hero');
  $('#cc-custom').classList.toggle('hidden', cc.tab !== 'custom');
  const taken = new Set(ccOpts?.taken || []);
  $('#cc-heroes').innerHTML = Object.entries(HEROES).map(([id, h]) => {
    const c = CLASSES[h.cls];
    return `<div class="hero ${id === cc.hero ? 'sel' : ''} ${taken.has(id) && id !== cc.hero ? 'taken' : ''}" data-h="${id}">
      <div class="hh"><div class="por" style="background:${h.color}">${c.glyph}</div><div><h3>${esc(h.name)}</h3><span class="ti">${esc(h.title)} · ${c.n}</span></div></div>
      <p>${esc(h.bio)}</p>
      <div class="st">${taken.has(id) && id !== cc.hero ? '<b class="need">Taken by another player</b>' : `Keepsake: ${h.keep.map(([it, q]) => (q > 1 ? q + '× ' : '') + ITEMS[it].n).join(', ')}`}</div>
    </div>`;
  }).join('');
  document.querySelectorAll('.hero').forEach((el) => (el.onclick = () => { if (el.classList.contains('taken')) return; cc.hero = el.dataset.h; renderCreation(); }));
  $('#cc-go').disabled = cc.tab === 'hero' && (!cc.hero || taken.has(cc.hero));
  $('#cc-colors').innerHTML = PLAYER_COLORS.map((c) => `<div class="swatch ${c === cc.color ? 'sel' : ''}" style="background:${c}" data-c="${c}"></div>`).join('');
  document.querySelectorAll('.swatch').forEach((el) => (el.onclick = () => { cc.color = el.dataset.c; renderCreation(); }));
  $('#cc-classes').innerHTML = Object.entries(CLASSES).map(([id, c]) => `
    <div class="cls ${id === cc.cls ? 'sel' : ''}" data-c="${id}">
      <div class="glyph" style="color:${id === cc.cls ? cc.color : '#eadfcb'}">${c.glyph}</div>
      <h3>${c.n}</h3><p>${esc(c.d)}</p>
      <div class="sk">${c.skills.map((id) => `<span class="class-skill">${skillIcon(id)}${SKILLS[id].n}</span>`).join('')}</div>
    </div>`).join('');
  document.querySelectorAll('.cls').forEach((el) => (el.onclick = () => { cc.cls = el.dataset.c; cc.alloc = { might: 0, finesse: 0, intellect: 0, vigor: 0 }; renderCreation(); }));
  const base = CLASSES[cc.cls].attrs;
  const used = Object.values(cc.alloc).reduce((a, b) => a + b, 0);
  $('#cc-attrs').innerHTML = `<b>Attributes</b> <small>(${FREE_POINTS - used} point${FREE_POINTS - used === 1 ? "" : "s"} left)</small>` + Object.entries(ATTRS).map(([k, a]) => `
    <div class="attr-row"><span class="an">${a.n}</span><button data-k="${k}" data-d="-1" ${cc.alloc[k] ? '' : 'disabled'}>−</button><span class="av">${base[k] + cc.alloc[k]}</span><button data-k="${k}" data-d="1" ${used < FREE_POINTS ? '' : 'disabled'}>+</button><small>${a.d}</small></div>`).join('');
  document.querySelectorAll('#cc-attrs button').forEach((b) => (b.onclick = () => { cc.alloc[b.dataset.k] += +b.dataset.d; renderCreation(); }));
  const attrs = finalAttrs();
  const c = CLASSES[cc.cls];
  const kit = [...Object.values(c.eq), ...c.inv.map(([id, q]) => (q > 1 ? `${q}× ` : '') + id)].map((x) => { const id = x.replace(/^\d+× /, ''); return x.replace(id, ITEMS[id].n); });
  $('#cc-summary').innerHTML = `<b>${c.n}</b> · ${18 + attrs.vigor * 4} HP · 3 AP (+3/turn)${c.passive === 'quick_toss' ? ' · <b>Quick Toss</b>: throwing costs 1 AP' : ''}<br><br><b>Starting kit:</b> ${kit.join(', ')}<br><br><small>Everyone shares the village supply chest: axe, pickaxe, hammer, mortar, flasks… Combine, coat and throw everything.</small>`;
}
function finalAttrs() { const b = CLASSES[cc.cls].attrs; return Object.fromEntries(Object.keys(b).map((k) => [k, b[k] + cc.alloc[k]])); }
function currentChar() {
  if (cc.tab === 'hero') return cc.hero ? heroChar(cc.hero) : null;
  const name = normalizeCustomName($('#cc-name').value) || pick(NAMES);
  return { name, cls: cc.cls, color: cc.color, attrs: finalAttrs() };
}
function initCreation() {
  document.querySelectorAll('.cc-tabs button').forEach((b) => (b.onclick = () => { cc.tab = b.dataset.tab; ccError(null); renderCreation(); }));
  $('#cc-random').onclick = () => { cc.name = pick(NAMES); $('#cc-name').value = cc.name; };
  $('#cc-name').oninput = ({ target, isComposing }) => {
    if (isComposing) return;
    cc.name = normalizeCustomName(target.value);
    if (target.value !== cc.name) target.value = cc.name;
  };
  $('#cc-back').onclick = () => ccOpts?.onBack?.();
  $('#cc-go').onclick = async () => {
    const char = currentChar();
    if (!char) return ccError('Pick a hero first.');
    ccError(null);
    const err = await ccOpts.onDone(char);
    if (err) ccError(err);
  };
}

// ------------------------------------------------------------------ connecting screen helpers
function connScreen(title, html) {
  $('#conn-title').textContent = title;
  $('#conn-body').innerHTML = html;
  showScreen('connecting');
}
function connError(msg) {
  connScreen('Could not connect', `<p class="need">${esc(msg)}</p>`);
  $('#conn-cancel').textContent = 'Back';
}
$('#conn-cancel').onclick = () => location.reload();

// ------------------------------------------------------------------ host: shared
/** Fixed-rate session ticks on a worker timer (keeps running in background tabs). Lobby pings ride on it too. */
function startTicker(session) {
  if (session.ticker) return;
  const step = () => countWork(() => session.step());
  try {
    const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),100)'], { type: 'text/javascript' })));
    w.onmessage = step;
    session.ticker = w;
  } catch { session.ticker = setInterval(step, 100); }
}
const charLine = (c) => c ? `<b>${esc(c.name)}</b> <span class="subtle">${c.level ? 'Lv ' + c.level + ' ' : ''}${CLASSES[c.cls].n}${c.hero ? ' · ' + esc(HEROES[c.hero].title) : ''}</span>` : '';
const portrait = (c) => `<div class="por" style="background:${c ? c.color : '#554'}">${c ? CLASSES[c.cls].glyph : '?'}</div>`;

/**
 * Open the room: one short code, reachable from this browser (other tabs) and over the internet (peer-to-peer).
 * The internet part starts in the background, so the code is usable immediately.
 */
function openRoom(session, net, changed) {
  net.mode = 'room';
  net.code = randomCode(5);
  net.online = null; // null = still connecting
  const tabs = new TabsHost(net.code);
  session.attach(tabs);
  tabs.start().catch(() => {});
  const peer = new PeerHost(net.code);
  session.attach(peer);
  peer.start().then(() => { net.online = true; }).catch((err) => { net.online = false; net.error = err.message; }).finally(changed);
}

/** Enter the running world as the host (solo or multiplayer). */
function runHostGame(session, meta, eid, loaded) {
  const game = session.game;
  const net = meta.net;
  const view = {
    isHost: true, net, session, solo: meta.kind === 'solo',
    get state() { return game.state; },
    get map() { return game.map; },
    get index() { return game.index; },
    myEid: eid,
    send(a) { game.handleAction(HOST_PID, a); session.flush(); },
    save() { return writeSave(meta.kind, { owners: session.owners, world: game.serialize() }); },
  };
  const ui = enterGame(view);
  window.__host = { game, session };
  game.events.on('log', (m) => ui.log(m.text, m.cls));
  game.events.on('fx', (f) => ui.r.addFx(f));
  session.on('priv', (m) => ui.priv(m));
  session.on('state', () => ui.update());
  session.on('lobby', () => { if (ui.isOpen('net')) ui.renderPanel('net'); });
  session.on('reassign', (e) => { view.myEid = e; ui.update(true); ui.r.cam && (ui.r.cam.ox = ui.r.cam.oy = 0); });
  net.changed = () => { if (ui.isOpen('net')) ui.renderPanel('net'); };
  game.drain();
  ui.log(loaded ? 'Campaign loaded. Welcome back.' : 'Welcome to Emberwake. The village supply chest (north of the campfire) has tools for everyone.', 'sys');
  if (meta.kind === 'solo') ui.log('Solo campaign: the world is yours alone.', 'sys');
  else if (net.code) ui.log(`Room ${net.code} is open: friends can join at any time, and a player who drops out gets their character back.`, 'good');
  startTicker(session);
  view.save();
  setInterval(() => view.save(), 60000);
  ui.update(true);
  if (meta.showCode) ui.toggle('net'); // the invitation popup: room code + party
}

// ------------------------------------------------------------------ solo
async function startSolo(char, save) {
  connScreen(save ? 'Loading campaign…' : 'Creating world…', '<p class="subtle">Raising mountains, planting herbs, hiding bandits…</p>');
  await new Promise((r) => setTimeout(r, 30));
  const game = new Game(save ? { save: save.world } : {});
  const session = new HostSession({ game, slots: 0, owners: save?.owners });
  if (!save) session.setHostChar(char);
  else if (session.hostEid == null) { const p = game.players()[0]; if (p) session.assign(HOST_PID, p.id); }
  const r = session.start();
  if (r.error) return connError(r.error);
  runHostGame(session, { kind: 'solo', net: { mode: 'solo' } }, r.eid, !!save);
}

// ------------------------------------------------------------------ continue: load the campaign right away, players join as it runs
async function continueCampaign() {
  const save = loadSave();
  if (!save) return;
  if (save.kind === 'solo') return startSolo(null, save);
  connScreen('Loading campaign…', '<p class="subtle">Waking the world…</p>');
  await new Promise((r) => setTimeout(r, 30));
  const game = new Game({ save: save.world });
  const session = new HostSession({ game, owners: save.owners });
  if (session.hostEid == null) { const p = game.players()[0]; if (p) session.assign(HOST_PID, p.id); }
  const net = {};
  openRoom(session, net, () => net.changed?.());
  const r = session.start();
  if (r.error) return connError(r.error);
  runHostGame(session, { kind: 'multi', net, showCode: true }, r.eid, true);
}

// ------------------------------------------------------------------ new multiplayer campaign: invite and wait
function openHostLobby() {
  const session = new HostSession({});
  const net = {};
  const lobby = { session, net };
  window.__host = { session }; // handy for debugging
  session.on('lobby', () => renderHostLobby(lobby));
  startTicker(session);
  openRoom(session, net, () => renderHostLobby(lobby));
  showScreen('lobby');
  renderHostLobby(lobby);
}
function renderHostLobby(lobby) {
  const { session, net } = lobby;
  if (session.phase !== 'lobby') return;
  const info = session.lobbyInfo();
  creationTaken(info.heroesTaken.filter((h) => h !== session.hostChar?.hero));
  if ($('#lobby').classList.contains('hidden')) return;
  $('#lb-title').textContent = 'Invite your friends';
  let h = `<p>Tell your friends this code: <b class="gold code">${net.code}</b> <button id="lb-copy">Copy code</button> <button id="lb-link">Copy invite link</button><br>
    <span class="subtle">They press “Join a friend’s campaign” on the start screen and enter it. Everyone can pick a character while they wait.</span></p>`;
  if (net.online === false) h += `<p class="need">No internet connection to the game service. Friends can only join from this browser for now.</p>`;
  info.members.forEach((m, i) => {
    h += `<div class="lb-row">${portrait(m.char)}<span class="nm">${m.host ? 'You (host)' : `Player ${i + 1}`} ${m.char ? '<span class="lb-tag ok">ready</span>' : '<span class="lb-tag">creating a character…</span>'}<br>${charLine(m.char)}</span>`;
    h += m.host ? `<button id="lb-mychar">${m.char ? 'Change character' : 'Choose your character'}</button>` : `<button data-kick="${m.pid}">Remove</button>`;
    h += '</div>';
  });
  if (info.members.length === 1) h += `<div class="lb-row empty">${portrait(null)}<span class="nm">Waiting for friends to join…</span></div>`;
  const can = session.canStart();
  h += `<div class="row end"><span class="subtle">${esc(can.error || (info.members.length > 1 ? 'Ready when you are — more players can still join later.' : 'You can start alone: friends can join while you play.'))}</span><button id="lb-leave">Leave</button><button id="lb-start" class="big" ${can.error ? 'disabled' : ''}>Start campaign</button></div>`;
  $('#lb-body').innerHTML = h;
  $('#lb-copy').onclick = () => navigator.clipboard?.writeText(net.code);
  $('#lb-link').onclick = () => navigator.clipboard?.writeText(inviteLink(net.code));
  document.querySelectorAll('[data-kick]').forEach((b) => (b.onclick = () => session.kick(b.dataset.kick)));
  $('#lb-mychar').onclick = () => openHostCreation(lobby);
  $('#lb-leave').onclick = () => { if (confirm('Close the lobby?')) location.reload(); };
  $('#lb-start').onclick = () => startHostCampaign(lobby);
}
function openHostCreation(lobby) {
  const { session } = lobby;
  openCreation({
    title: 'Your character', go: 'Done', taken: session.lobbyInfo().heroesTaken.filter((h) => h !== session.hostChar?.hero),
    status: 'Your friends are choosing at the same time.',
    onBack: () => { showScreen('lobby'); renderHostLobby(lobby); },
    onDone: (char) => {
      const r = session.setHostChar(char);
      if (r.error) return r.error;
      showScreen('lobby');
      renderHostLobby(lobby);
    },
  });
}
async function startHostCampaign(lobby) {
  const { session, net } = lobby;
  const can = session.canStart();
  if (can.error) return alert(can.error);
  connScreen('Creating world…', '<p class="subtle">Raising mountains, planting herbs, hiding bandits…</p>');
  await new Promise((r) => setTimeout(r, 30));
  const r = session.start(new Game({}));
  if (r.error) { showScreen('lobby'); renderHostLobby(lobby); return alert(r.error); }
  runHostGame(session, { kind: 'multi', net }, r.eid, false);
}

// ------------------------------------------------------------------ client
/** Try this browser's other tabs and the internet at the same time; the first to answer wins. */
function connectToRoom(code) {
  return new Promise((resolve, reject) => {
    let done = false, failed = 0, peerErr = null;
    const win = (ch, perTab) => { if (done) return ch.close(); done = true; resolve({ ch, perTab }); };
    const fail = () => { if (++failed === 2 && !done) reject(peerErr); };
    tabsConnect(code, 2500).then((ch) => win(ch, true), fail);
    peerConnect(code).then((ch) => win(ch, false), (err) => { peerErr = err; fail(); });
  });
}
async function startClient(code) {
  let ch, perTab;
  try {
    connScreen('Connecting…', `<p>Looking for room <b>${esc(code)}</b>…</p>`);
    ({ ch, perTab } = await connectToRoom(code));
  } catch (err) { return connError(err.message); }
  connScreen('Joining…', '<p>Connected. Asking the host for a seat…</p>');
  const cs = new ClientSession(ch);
  window.__client = cs; // handy for debugging
  let ui = null, creating = false;
  const me = () => cs.lobby?.members.find((m) => m.pid === cs.lobby.you);
  const create = () => {
    creating = true;
    const running = cs.lobby.phase === 'play';
    openCreation({
      title: running ? 'Join the campaign — choose your character' : 'Choose your character', go: running ? 'Join the party' : 'Ready',
      taken: cs.lobby.heroesTaken, status: running ? 'The campaign is already under way.' : 'The others are choosing at the same time.',
      onBack: () => { if (running) location.reload(); else { creating = false; renderClientLobby(cs, create); } },
      onDone: (char) => { cs.pick(char); $('#cc-status').textContent = 'Sending…'; },
    });
  };
  cs.on('reject', (reason) => connError(reason));
  cs.on('pickError', (reason) => { if (!creating) create(); ccError(reason); });
  cs.on('lobby', (m) => {
    if (ui) return;
    if (me()?.char) { creating = false; return renderClientLobby(cs, create); } // our pick was accepted, or the host assigned one
    if (creating) { creationTaken(m.heroesTaken); if (m.error) ccError(m.error); return; }
    if (m.phase === 'play' || !cs.offered) { cs.offered = true; create(); if (m.error) ccError(m.error); return; } // straight to creation
    renderClientLobby(cs, create);
  });
  cs.on('welcome', () => {
    const view = {
      isHost: false, net: { mode: 'room', code },
      get state() { return cs.state; },
      get map() { return cs.map; },
      get index() { return cs.index; },
      get myEid() { return cs.myEid; },
      send(a) { cs.send(a); },
    };
    ui = enterGame(view);
    ui.log('You joined the party.', 'sys');
    ui.update(true);
  });
  cs.on('reassign', () => { if (ui) { ui.toast('The host gave you another character.', 'info'); ui.update(true); } });
  cs.on('state', () => ui?.update());
  cs.on('log', (m) => ui?.log(m.text, m.cls));
  cs.on('fx', (f) => ui?.r.addFx(f));
  cs.on('priv', (m) => ui?.priv(m));
  cs.on('disconnected', () => {
    if (!ui) return connError('Connection closed by host.');
    ui.log('Disconnected from host.', 'bad');
    ui.toast('Disconnected from the host. Join again with the same code: you get your character back.');
  });
  cs.hello(playerToken(perTab));
}
function renderClientLobby(cs, create) {
  const L = cs.lobby, mine = L.members.find((m) => m.pid === L.you);
  showScreen('lobby');
  $('#lb-title').textContent = 'Lobby — waiting for the host to start';
  let h = L.error ? `<p class="need">${esc(L.error)}</p>` : '';
  if (mine?.char?.saved) h += `<p>The host has given you <b>${esc(mine.char.name)}</b> from the saved campaign.</p>${mine.char.hero ? `<p class="bio">${esc(HEROES[mine.char.hero].bio)}</p>` : ''}`;
  else if (mine?.char) h += `<p>You will play <b>${esc(mine.char.name)}</b>.</p>`;
  else h += '<p>Create your character while the others do the same.</p>';
  L.members.forEach((m, i) => {
    h += `<div class="lb-row">${portrait(m.char)}<span class="nm">${m.host ? 'Host' : m.pid === L.you ? 'You' : `Player ${i + 1}`} ${m.char ? '<span class="lb-tag ok">ready</span>' : '<span class="lb-tag">creating a character…</span>'}<br>${charLine(m.char)}</span></div>`;
  });
  h += `<div class="row end"><button id="lb-leave">Leave</button>${mine?.char?.saved ? '' : `<button id="lb-edit" class="big">${mine?.char ? 'Change character' : 'Create character'}</button>`}</div>`;
  $('#lb-body').innerHTML = h;
  $('#lb-leave').onclick = () => location.reload();
  if ($('#lb-edit')) $('#lb-edit').onclick = () => { if (mine?.char) cs.unpick(); create(); };
}
// ------------------------------------------------------------------ game
function enterGame(view) {
  showScreen('game');
  const renderer = new Renderer($('#view'), view, { tools: { trackGpuMemory, OverdrawView } });
  mountLoadingScreen(renderer); // a level loads behind it, what is near the player first
  settings.attach(renderer);
  const ui = new UI(view, renderer);
  initWeather(view, renderer);
  const mm = $('#minimap'), mctx = mm.getContext('2d');
  let base = null, baseMap = null, sc = 1, scy = 1, mapOffsetX = 0, mapOffsetY = 0;
  const rebuildBase = () => {
    const map = view.map;
    baseMap = map;
    mm.width = 200; mm.height = 200;
    sc = Math.max(mm.width / map.W, mm.height / (map.H * ROW)); scy = sc * ROW;
    base = document.createElement('canvas');
    base.width = map.W; base.height = map.H;
    const bctx = base.getContext('2d');
    const img = bctx.createImageData(map.W, map.H);
    for (let i = 0; i < map.tiles.length; i++) {
      const c = parseInt(TILES[map.tiles[i]].c.slice(1), 16);
      img.data[i * 4] = (c >> 16) & 255; img.data[i * 4 + 1] = (c >> 8) & 255; img.data[i * 4 + 2] = c & 255; img.data[i * 4 + 3] = 255;
    }
    bctx.putImageData(img, 0, 0);
  };
  mm.onclick = (ev) => {
    const me = view.state.entities[view.myEid];
    const r = mm.getBoundingClientRect();
    const tx = Math.round(((ev.clientX - r.left) * mm.width / r.width + mapOffsetX) / sc);
    const ty = Math.round(((ev.clientY - r.top) * mm.height / r.height + mapOffsetY) / scy);
    renderer.cam.ox = hx(tx, ty) - hx(me.x, me.y);
    renderer.cam.oy = hz(tx, ty) - hz(me.x, me.y);
  };
  const drawMini = () => {
    if (view.map !== baseMap) rebuildBase();
    const S = view.state, info = S.levelInfo;
    const player = S.entities[view.myEid];
    mapOffsetX = Math.max(0, Math.min(view.map.W * sc - mm.width, player.x * sc - mm.width / 2));
    mapOffsetY = Math.max(0, Math.min(view.map.H * scy - mm.height, player.y * scy - mm.height / 2));
    mctx.clearRect(0, 0, mm.width, mm.height);
    mctx.save();
    mctx.translate(-mapOffsetX, -mapOffsetY);
    mctx.imageSmoothingEnabled = false;
    mctx.drawImage(base, 0, 0, view.map.W * sc, view.map.H * scy);
    const ps = Object.values(S.entities).filter((e) => e.kind === 'player');
    const alive = new Set(Object.values(S.entities).filter((e) => e.kind === 'enemy' && !e.dead).map((e) => e.grp));
    if (info) {
      for (const c of info.checkpoints) { mctx.fillStyle = '#ffb347'; mctx.fillRect(c.x * sc - 2, c.y * scy - 2, 4, 4); }
      for (const en of info.encounters) if (alive.has(en.id)) { mctx.strokeStyle = en.boss ? '#ff3030' : '#e06060'; mctx.lineWidth = en.boss ? 2 : 1.5; mctx.beginPath(); mctx.arc(en.x * sc, en.y * scy, en.boss ? 6 : 4.5, 0, 7); mctx.stroke(); }
      mctx.fillStyle = '#7fd8ff'; mctx.fillRect(info.exit.x * sc - 2.5, info.exit.y * scy - 2.5, 5, 5);
    }
    for (const e of Object.values(S.entities)) {
      if (e.kind === 'enemy' && !e.dead && ps.some((p) => dist(p.x, p.y, e.x, e.y) < 14)) { mctx.fillStyle = ENEMIES[e.type].boss ? '#ff2222' : '#e04848'; mctx.fillRect(e.x * sc - 1, e.y * scy - 1, 3, 3); }
      else if (e.kind === 'npc' && !e.questId) { mctx.fillStyle = '#ffd86b'; mctx.fillRect(e.x * sc - 1, e.y * scy - 1, 3, 3); }
    }
    for (const e of questMarkers(S)) {
      const x = e.x * sc, y = e.y * scy;
      mctx.fillStyle = '#87e4c5';
      mctx.strokeStyle = '#183c38';
      mctx.lineWidth = 1;
      mctx.beginPath();
      mctx.moveTo(x, y - 5);
      mctx.lineTo(x + 4, y);
      mctx.lineTo(x, y + 5);
      mctx.lineTo(x - 4, y);
      mctx.closePath();
      mctx.fill();
      mctx.stroke();
    }
    for (const p of ps) { mctx.fillStyle = p.color; mctx.beginPath(); mctx.arc(p.x * sc, p.y * scy, p.id === view.myEid ? 3.5 : 2.5, 0, 7); mctx.fill(); if (p.id === view.myEid) { mctx.strokeStyle = '#fff'; mctx.lineWidth = 1; mctx.stroke(); } }
    const R = 13 / renderer.cam.zoom;
    mctx.strokeStyle = 'rgba(255,255,255,0.6)'; mctx.lineWidth = 1;
    mctx.beginPath(); mctx.ellipse((renderer.cam.x / CELL) * sc, (renderer.cam.y / CELL) * scy / ROW, (R / CELL) * sc, (R / CELL) * scy / ROW, 0, 0, 2 * Math.PI); mctx.stroke();
    mctx.restore();
  };
  const panel = mountFps(renderer.gl, { overdraw: renderer.overdraw });
  let last = performance.now(), lastMini = 0;
  const loop = (now) => {
    panel.begin(now);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    ui.panCamera(dt);
    renderer.frame(dt, now);
    frameCost.stage(STAGE.INTERFACE);
    ui.frame();
    frameCost.stage(STAGE.MINIMAP);
    if (now - lastMini > 250) { lastMini = now; drawMini(); }
    panel.end();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  window.__game = { view, ui, renderer }; // handy for debugging
  return ui;
}

await loadBiomes(LEVELS.map((l) => l.biome)); // the code of the campaign's biomes, and of no others
initTitle();
initNewGame();
initCreation();
