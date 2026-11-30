// Boot: title screen, solo/multiplayer setup, character creation, lobby, hosting/joining, main loop.
import { CLASSES, ATTRS, FREE_POINTS, PLAYER_COLORS } from './data/classes.js';
import { HEROES, heroChar } from './data/heroes.js';
import { ITEMS } from './data/items.js';
import { TILES } from './data/tiles.js';
import { ENEMIES } from './data/enemies.js';
import { SKILLS } from './sim/skills.js';
import { Game } from './sim/game.js';
import { HostSession, ClientSession, HOST_PID } from './net/session.js';
import { PeerHost, peerConnect, ManualHost, manualAnswer, TabsHost, tabsConnect } from './net/transport.js';
import { Renderer } from './render/renderer3d.js';
import { UI } from './ui/hud.js';
import { esc, randomCode, pick } from './util.js';
import { hx, hz, ROW, CELL } from './sim/hex.js';

const $ = (s) => document.querySelector(s);
const NAMES = ['Aldric', 'Brenna', 'Corvin', 'Dagny', 'Ember', 'Fenna', 'Garrick', 'Hollis', 'Isolde', 'Jory', 'Kestrel', 'Lirael', 'Maren', 'Niall', 'Orla', 'Pell', 'Quill', 'Rook', 'Sable', 'Tamsin', 'Ulric', 'Vesna', 'Wren', 'Yara'];

const screens = ['title', 'newgame', 'create', 'lobby', 'connecting', 'game'];
function showScreen(id) { for (const s of screens) $('#' + s).classList.toggle('hidden', s !== id); }
const radio = (name) => document.querySelector(`input[name=${name}]:checked`).value;
const MODE_NAMES = { peerjs: 'Online', manual: 'Manual', tabs: 'Local tabs' };

// ------------------------------------------------------------------ saves (host only) & player identity
// One save per kind: the solo campaign and the multiplayer campaign this browser hosts.
// A save holds the world plus `owners` (player token -> character id), so the same people get the same characters back.
const SAVE_KEYS = { solo: 'emberwake-save-solo', multi: 'emberwake-save-multi' };
const LEGACY_KEY = 'emberwake-save-v2';
function loadSave(kind) {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEYS[kind]));
    if (s?.world) return s;
    if (kind !== 'multi') return null;
    const old = JSON.parse(localStorage.getItem(LEGACY_KEY)); // before solo/multiplayer: host matched by name
    if (!old?.world) return null;
    const host = Object.values(old.world.state.entities).find((e) => e.kind === 'player' && e.name === old.hostChar?.name);
    return { v: 3, kind: 'multi', slots: 3, net: 'peerjs', owners: host ? { host: host.id } : {}, world: old.world, at: old.at };
  } catch { return null; }
}
function writeSave(kind, data) {
  try { localStorage.setItem(SAVE_KEYS[kind], JSON.stringify({ v: 3, kind, at: Date.now(), ...data })); return true; } catch { return false; }
}
/** A random id this browser keeps, so the host recognises a returning player. Per tab in Local tabs mode. */
function playerToken(mode) {
  const key = 'emberwake-token';
  try {
    const store = mode === 'tabs' ? sessionStorage : localStorage;
    let t = store.getItem(key);
    if (!t) { t = randomCode(10) + Date.now().toString(36); store.setItem(key, t); }
    return t;
  } catch { return 'anon-' + randomCode(10); }
}
const partyOf = (save) => Object.values(save.world.state.entities).filter((e) => e.kind === 'player');
const saveLabel = (save) => `${partyOf(save).map((p) => p.name).join(', ')} · ${new Date(save.at).toLocaleString()}`;

// ------------------------------------------------------------------ title
function initTitle() {
  const params = new URLSearchParams(location.hash.slice(1));
  if (params.get('join')) $('#join-code').value = params.get('join').toUpperCase();
  if (params.get('mode')) { const r = document.querySelector(`input[name=net][value=${params.get('mode')}]`); if (r) r.checked = true; }
  const solo = loadSave('solo'), multi = loadSave('multi');
  if (solo) { $('#btn-cont-solo').classList.remove('hidden'); $('#btn-cont-solo').innerHTML = `Continue solo campaign <small>(${esc(saveLabel(solo))})</small>`; }
  if (multi) { $('#btn-cont-multi').classList.remove('hidden'); $('#btn-cont-multi').innerHTML = `Continue multiplayer campaign <small>(${esc(saveLabel(multi))})</small>`; }
  $('#btn-new').onclick = () => openNewGame();
  $('#btn-cont-solo').onclick = () => { const s = loadSave('solo'); if (s) startSolo(null, s); };
  $('#btn-cont-multi').onclick = () => { const s = loadSave('multi'); if (s) openHostLobby({ slots: Math.max(1, Math.min(3, partyOf(s).length - 1 || s.slots || 1)), mode: s.net || 'peerjs', save: s }); };
  $('#btn-join').onclick = () => {
    const code = $('#join-code').value.trim().toUpperCase();
    const mode = radio('net');
    if (!code && mode !== 'manual') { $('#join-code').focus(); $('#join-code').placeholder = 'Enter the host\'s code'; return; }
    startClient(mode, code);
  };
  $('#join-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btn-join').click(); });
}

// ------------------------------------------------------------------ new campaign: solo or multiplayer
const ng = { mode: null, slots: 1 };
function openNewGame() {
  ng.mode = null;
  renderNewGame();
  showScreen('newgame');
}
function renderNewGame() {
  document.querySelectorAll('.mode').forEach((el) => el.classList.toggle('sel', el.dataset.m === ng.mode));
  $('#multi-opts').classList.toggle('hidden', ng.mode !== 'multi');
  $('#ng-slots').innerHTML = [1, 2, 3].map((n) => `<button data-n="${n}" class="${n === ng.slots ? 'sel' : ''}">${n}</button>`).join('');
  $('#ng-slots-note').textContent = `${ng.slots + 1} players in total, you included.`;
  document.querySelectorAll('#ng-slots button').forEach((b) => (b.onclick = () => { ng.slots = +b.dataset.n; renderNewGame(); }));
  $('#ng-go').disabled = !ng.mode;
  $('#ng-go').textContent = ng.mode === 'multi' ? 'Open lobby' : 'Choose your character';
  const old = ng.mode && loadSave(ng.mode);
  $('#ng-warn').classList.toggle('hidden', !old);
  if (old) $('#ng-warn').textContent = `Starting a new ${ng.mode === 'solo' ? 'solo' : 'multiplayer'} campaign will replace the saved one (${saveLabel(old)}) once it begins.`;
}
function initNewGame() {
  document.querySelectorAll('.mode').forEach((el) => (el.onclick = () => { ng.mode = el.dataset.m; renderNewGame(); }));
  $('#ng-back').onclick = () => showScreen('title');
  $('#ng-go').onclick = () => {
    if (ng.mode === 'solo') {
      openCreation({ title: 'Solo campaign — choose your character', go: 'Begin adventure', onBack: () => showScreen('newgame'), onDone: (char) => startSolo(char, null) });
    } else if (ng.mode === 'multi') openHostLobby({ slots: ng.slots, mode: radio('hnet'), save: null });
  };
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
      <div class="sk">${c.skills.map((s) => SKILLS[s].i + ' ' + SKILLS[s].n).join('<br>')}</div>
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
  $('#cc-summary').innerHTML = `<b>${c.n}</b> · ${18 + attrs.vigor * 4} HP · 6 AP (+4/turn)${c.passive === 'quick_toss' ? ' · <b>Quick Toss</b>: throwing costs 1 AP' : ''}<br><br><b>Starting kit:</b> ${kit.join(', ')}<br><br><small>Everyone shares the village supply chest: axe, pickaxe, hammer, mortar, flasks… Combine, coat and throw everything.</small>`;
}
function finalAttrs() { const b = CLASSES[cc.cls].attrs; return Object.fromEntries(Object.keys(b).map((k) => [k, b[k] + cc.alloc[k]])); }
function currentChar() {
  if (cc.tab === 'hero') return cc.hero ? heroChar(cc.hero) : null;
  const name = $('#cc-name').value.trim().slice(0, 16) || pick(NAMES);
  return { name, cls: cc.cls, color: cc.color, attrs: finalAttrs() };
}
function initCreation() {
  document.querySelectorAll('.cc-tabs button').forEach((b) => (b.onclick = () => { cc.tab = b.dataset.tab; ccError(null); renderCreation(); }));
  $('#cc-random').onclick = () => { cc.name = pick(NAMES); $('#cc-name').value = cc.name; };
  $('#cc-name').oninput = () => (cc.name = $('#cc-name').value);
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
  try {
    const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),100)'], { type: 'text/javascript' })));
    w.onmessage = () => session.step();
    session.ticker = w;
  } catch { session.ticker = setInterval(() => session.step(), 100); }
}
const charLine = (c) => c ? `<b>${esc(c.name)}</b> <span class="subtle">${c.level ? 'Lv ' + c.level + ' ' : ''}${CLASSES[c.cls].n}${c.hero ? ' · ' + esc(HEROES[c.hero].title) : ''}</span>` : '';
const portrait = (c) => `<div class="por" style="background:${c ? c.color : '#554'}">${c ? CLASSES[c.cls].glyph : '?'}</div>`;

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
    save() { return writeSave(meta.kind, { slots: session.slots, net: net.mode, owners: session.owners, world: game.serialize() }); },
  };
  const ui = enterGame(view);
  window.__host = { game, session };
  game.events.on('log', (m) => ui.log(m.text, m.cls));
  game.events.on('fx', (f) => ui.r.addFx(f));
  session.on('priv', (m) => ui.priv(m));
  session.on('state', () => ui.update());
  session.on('lobby', () => { if (ui.isOpen('net')) ui.renderPanel('net'); ui.renderNetInfo(); });
  session.on('reassign', (e) => { view.myEid = e; ui.update(true); ui.r.cam && (ui.r.cam.ox = ui.r.cam.oy = 0); });
  game.drain();
  ui.log(loaded ? 'Campaign loaded. Welcome back.' : 'Welcome to Emberwake. Press H for help. The village supply chest (north of the campfire) has tools for everyone.', 'sys');
  if (meta.kind === 'solo') ui.log('Solo campaign: the world is yours alone.', 'sys');
  else if (net.code) ui.log(`Room ${net.code} stays open: a player who drops out can rejoin and gets their character back.`, 'good');
  startTicker(session);
  view.save();
  setInterval(() => view.save(), 60000);
  ui.renderNetInfo();
  ui.update(true);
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

// ------------------------------------------------------------------ multiplayer: host lobby
async function openHostLobby({ slots, mode, save }) {
  const game = save ? new Game({ save: save.world }) : null;
  const session = new HostSession({ game, slots, owners: save?.owners });
  const net = { mode, code: null, manual: null, error: null, starting: true };
  const lobby = { session, net, save, inviteEl: null };
  window.__host = { session }; // handy for debugging
  session.on('lobby', () => renderHostLobby(lobby));
  startTicker(session);
  showScreen('lobby');
  renderHostLobby(lobby);
  try {
    if (mode === 'peerjs') { net.code = randomCode(5); const t = new PeerHost(net.code); await t.start(); session.attach(t); }
    else if (mode === 'tabs') { net.code = randomCode(4); const t = new TabsHost(net.code); await t.start(); session.attach(t); }
    else { net.manual = new ManualHost(); session.attach(net.manual); }
  } catch (err) { net.error = err.message; }
  net.starting = false;
  renderHostLobby(lobby);
}
function renderHostLobby(lobby) {
  const { session, net, save } = lobby;
  if (session.phase !== 'lobby') return;
  const info = session.lobbyInfo();
  const inLobby = !$('#lobby').classList.contains('hidden');
  creationTaken(info.heroesTaken.filter((h) => h !== session.hostChar?.hero));
  if (!inLobby) return;
  $('#lb-title').textContent = save ? 'Multiplayer lobby — continuing your campaign' : 'Multiplayer lobby — new campaign';
  let h = '';
  // connection
  if (net.starting) h += '<p class="subtle">Opening the room…</p>';
  else if (net.error) h += `<p class="need">Networking unavailable: ${esc(net.error)}</p><p class="subtle">Go back and try another connection mode.</p>`;
  else if (net.code) h += `<p>Room code (${MODE_NAMES[net.mode]}): <b class="gold code">${net.code}</b> <button id="lb-copy">Copy</button><br><span class="subtle">${net.mode === 'tabs' ? 'Open this page in another tab, choose "Local tabs", enter the code and press Join.' : 'Friends choose "Online" on the title screen, enter this code and press Join.'}</span></p>`;
  else if (net.manual) h += `<p><b>Manual invites</b> — one code exchange per player.</p><button id="lb-invite" ${info.members.length - 1 >= info.slots ? 'disabled' : ''}>Create invite code</button><div id="invite-area"></div>`;
  // slots
  h += `<div class="row"><b>Invited players:</b> <span class="seg">${[1, 2, 3].map((n) => `<button data-slots="${n}" class="${n === info.slots ? 'sel' : ''}" ${n < info.members.length - 1 ? 'disabled' : ''}>${n}</button>`).join('')}</span> <small>${info.slots + 1} players in total.</small></div>`;
  // members
  const savedOpts = (pid, cur) => info.saved.length ? `<select data-assign="${pid}">${pid === HOST_PID ? '' : `<option value="">— creates a new character —</option>`}${info.saved.map((c) => `<option value="${c.eid}" ${cur === c.eid ? 'selected' : ''}>${esc(c.name)} (Lv ${c.level} ${CLASSES[c.cls].n})${c.by && c.by !== pid ? ' — taken' : ''}</option>`).join('')}${pid === HOST_PID ? `<option value="" ${cur == null ? 'selected' : ''}>— a new character —</option>` : ''}</select>` : '';
  const ready = (c) => c ? '<span class="lb-tag ok">ready</span>' : '<span class="lb-tag">creating a character…</span>';
  info.members.forEach((m, i) => {
    h += `<div class="lb-row">${portrait(m.char)}<span class="nm">${m.host ? 'You (host)' : `Player ${i + 1}`} ${ready(m.char)}<br>${m.char ? charLine(m.char) : ''}</span>`;
    h += savedOpts(m.pid, m.char?.eid ?? null);
    if (m.host) h += `<button id="lb-mychar">${!m.char ? 'Create character' : m.char.saved ? 'New character instead' : 'Change character'}</button>`;
    else h += `<button data-kick="${m.pid}">Remove</button>`;
    h += '</div>';
  });
  for (let i = info.members.length - 1; i < info.slots; i++) h += `<div class="lb-row empty">${portrait(null)}<span class="nm">Free slot — waiting for a player to join…</span></div>`;
  if (info.saved.length) {
    const free = info.saved.filter((c) => !c.by);
    h += `<p class="subtle">Saved party: ${info.saved.map((c) => esc(c.name)).join(', ')}. Players are recognised by their browser and get their own character back; pick from the lists to reassign.${free.length ? ` Not playing this session: ${free.map((c) => esc(c.name)).join(', ')}.` : ''}</p>`;
  }
  const can = session.canStart();
  h += `<div class="row end"><span class="subtle">${esc(can.error || 'Everyone is ready.')}</span><button id="lb-leave">Leave</button><button id="lb-start" class="big" ${can.error ? 'disabled' : ''}>Start campaign</button></div>`;
  $('#lb-body').innerHTML = h;
  if (lobby.inviteEl && $('#invite-area')) $('#invite-area').replaceWith(lobby.inviteEl); // keep a half-done code exchange
  // wire up
  $('#lb-copy') && ($('#lb-copy').onclick = () => navigator.clipboard?.writeText(net.code));
  document.querySelectorAll('[data-slots]').forEach((b) => (b.onclick = () => session.setSlots(+b.dataset.slots)));
  document.querySelectorAll('[data-kick]').forEach((b) => (b.onclick = () => session.kick(b.dataset.kick)));
  document.querySelectorAll('[data-assign]').forEach((sel) => (sel.onchange = () => {
    const r = session.assign(sel.dataset.assign, sel.value === '' ? null : sel.value);
    if (r.error) alert(r.error);
    if (sel.dataset.assign === HOST_PID && sel.value === '') openHostCreation(lobby);
  }));
  $('#lb-mychar').onclick = () => openHostCreation(lobby);
  $('#lb-leave').onclick = () => { if (confirm('Close the lobby?')) location.reload(); };
  $('#lb-start').onclick = () => startHostCampaign(lobby);
  if ($('#lb-invite')) $('#lb-invite').onclick = () => makeInvite(lobby);
}
async function makeInvite(lobby) {
  const area = $('#invite-area');
  lobby.inviteEl = area;
  area.innerHTML = '<p class="subtle">Generating… (gathering network routes)</p>';
  const inv = await lobby.net.manual.createInvite();
  area.innerHTML = `<p>1. Send this code to your friend:</p><textarea rows="4" readonly>${inv.code}</textarea><button class="cp">Copy</button>
    <p>2. Paste their reply code here:</p><textarea class="ans" rows="4"></textarea><button class="acc">Connect</button>`;
  area.querySelector('.cp').onclick = () => navigator.clipboard?.writeText(inv.code);
  area.querySelector('.acc').onclick = async () => {
    try { await inv.accept(area.querySelector('.ans').value); area.innerHTML = '<p class="have">Connecting… they will appear in the list.</p>'; }
    catch (err) { alert('Invalid reply code: ' + err.message); }
  };
}
function openHostCreation(lobby) {
  const { session } = lobby;
  openCreation({
    title: 'Your character', go: 'Done', taken: session.lobbyInfo().heroesTaken.filter((h) => h !== session.hostChar?.hero),
    status: 'The others are choosing at the same time.',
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
  const { session, net, save } = lobby;
  const can = session.canStart();
  if (can.error) return alert(can.error);
  connScreen(save ? 'Loading campaign…' : 'Creating world…', '<p class="subtle">Raising mountains, planting herbs, hiding bandits…</p>');
  await new Promise((r) => setTimeout(r, 30));
  const r = session.start(session.game || new Game({}));
  if (r.error) { showScreen('lobby'); renderHostLobby(lobby); return alert(r.error); }
  runHostGame(session, { kind: 'multi', net }, r.eid, !!save);
}

// ------------------------------------------------------------------ client
async function startClient(mode, code) {
  let ch;
  try {
    if (mode === 'manual') ch = await manualJoinFlow();
    else {
      connScreen('Connecting…', `<p>Looking for room <b>${esc(code)}</b>…</p>`);
      ch = mode === 'tabs' ? await tabsConnect(code) : await peerConnect(code);
    }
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
      isHost: false, net: { mode, code },
      get state() { return cs.state; },
      get map() { return cs.map; },
      get index() { return cs.index; },
      get myEid() { return cs.myEid; },
      send(a) { cs.send(a); },
    };
    ui = enterGame(view);
    ui.log('You joined the party. Press H for help.', 'sys');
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
  cs.hello(playerToken(mode));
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
  for (let i = L.members.length - 1; i < L.slots; i++) h += `<div class="lb-row empty">${portrait(null)}<span class="nm">Free slot — waiting for a player…</span></div>`;
  h += `<div class="row end"><button id="lb-leave">Leave</button>${mine?.char?.saved ? '' : `<button id="lb-edit" class="big">${mine?.char ? 'Change character' : 'Create character'}</button>`}</div>`;
  $('#lb-body').innerHTML = h;
  $('#lb-leave').onclick = () => location.reload();
  if ($('#lb-edit')) $('#lb-edit').onclick = () => { if (mine?.char) cs.unpick(); create(); };
}
function manualJoinFlow() {
  return new Promise((resolve, reject) => {
    connScreen('Manual connection', `<p>1. Paste the <b>invite code</b> the host sent you:</p><textarea id="offer" rows="5"></textarea>
      <div class="row end"><button id="mk-ans" class="big">Generate reply code</button></div><div id="ans-area"></div>`);
    $('#mk-ans').onclick = async () => {
      try {
        $('#ans-area').innerHTML = '<p class="subtle">Working…</p>';
        const { code, ready } = await manualAnswer($('#offer').value);
        $('#ans-area').innerHTML = `<p>2. Send this <b>reply code</b> back to the host:</p><textarea rows="5" readonly>${code}</textarea>
          <div class="row end"><button id="cp-ans">Copy</button></div><p class="subtle">3. Waiting for the host to accept…</p>`;
        $('#cp-ans').onclick = () => navigator.clipboard?.writeText(code);
        resolve(await ready);
      } catch (err) { reject(new Error('That invite code did not work: ' + err.message)); }
    };
  });
}

// ------------------------------------------------------------------ game
function enterGame(view) {
  showScreen('game');
  const renderer = new Renderer($('#view'), view);
  const ui = new UI(view, renderer);
  const mm = $('#minimap'), mctx = mm.getContext('2d');
  let base = null, baseMap = null, sc = 1, scy = 1; // rows are √3/2 apart in the world
  const rebuildBase = () => {
    const map = view.map;
    baseMap = map;
    mm.width = 200; mm.height = Math.round((200 * map.H * ROW) / map.W);
    sc = mm.width / map.W; scy = sc * ROW;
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
    const tx = Math.round((ev.clientX - r.left) / sc), ty = Math.round((ev.clientY - r.top) / scy);
    renderer.cam.ox = hx(tx, ty) - hx(me.x, me.y);
    renderer.cam.oy = hz(tx, ty) - hz(me.x, me.y);
  };
  const drawMini = () => {
    if (view.map !== baseMap) rebuildBase();
    mctx.imageSmoothingEnabled = false;
    mctx.drawImage(base, 0, 0, mm.width, mm.height);
    const S = view.state, info = S.levelInfo;
    const ps = Object.values(S.entities).filter((e) => e.kind === 'player');
    const alive = new Set(Object.values(S.entities).filter((e) => e.kind === 'enemy' && !e.dead).map((e) => e.grp));
    if (info) {
      for (const c of info.checkpoints) { mctx.fillStyle = '#ffb347'; mctx.fillRect(c.x * sc - 2, c.y * scy - 2, 4, 4); }
      for (const en of info.encounters) if (alive.has(en.id)) { mctx.strokeStyle = en.boss ? '#ff3030' : '#e06060'; mctx.lineWidth = en.boss ? 2 : 1.5; mctx.beginPath(); mctx.arc(en.x * sc, en.y * scy, en.boss ? 6 : 4.5, 0, 7); mctx.stroke(); }
      mctx.fillStyle = '#7fd8ff'; mctx.fillRect(info.exit.x * sc - 2.5, info.exit.y * scy - 2.5, 5, 5);
    }
    for (const e of Object.values(S.entities)) {
      if (e.kind === 'enemy' && !e.dead && ps.some((p) => Math.abs(p.x - e.x) < 28 && Math.abs(p.y - e.y) < 28)) { mctx.fillStyle = ENEMIES[e.type].boss ? '#ff2222' : '#e04848'; mctx.fillRect(e.x * sc - 1, e.y * scy - 1, 3, 3); }
      else if (e.kind === 'npc') { mctx.fillStyle = '#ffd86b'; mctx.fillRect(e.x * sc - 1, e.y * scy - 1, 3, 3); }
    }
    for (const p of ps) { mctx.fillStyle = p.color; mctx.beginPath(); mctx.arc(p.x * sc, p.y * scy, p.id === view.myEid ? 3.5 : 2.5, 0, 7); mctx.fill(); if (p.id === view.myEid) { mctx.strokeStyle = '#fff'; mctx.lineWidth = 1; mctx.stroke(); } }
    const R = 13 / renderer.cam.zoom;
    mctx.strokeStyle = 'rgba(255,255,255,0.6)'; mctx.lineWidth = 1;
    mctx.beginPath(); mctx.arc((renderer.cam.x / CELL) * sc, (renderer.cam.y / CELL) * sc, (R / CELL) * sc, 0, 7); mctx.stroke();
  };
  let last = performance.now(), lastMini = 0;
  const loop = (now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    ui.panCamera(dt);
    renderer.frame(dt, now);
    ui.frame();
    if (now - lastMini > 250) { lastMini = now; drawMini(); }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  window.__game = { view, ui, renderer }; // handy for debugging
  return ui;
}

initTitle();
initNewGame();
initCreation();
