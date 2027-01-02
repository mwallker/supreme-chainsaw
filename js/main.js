// Boot: title screen, solo/multiplayer setup, character creation, lobby, hosting/joining, main loop.
import { initWeather } from './ui/weather.js';
import { createPicture, createView, nativeOf } from './platform/view.js';
import { ELEMENT, EVENT } from './platform/enums.js';
import { ask, copyText, findById, onVisiblePart, pageAddress, pageRoot, reload, showAddress, tell, withClass } from './platform/page.js';
import { every, everyEvenHidden, everyFrame, now, wait } from './platform/time.js';
import { keepText, readText } from './platform/storage.js';
import { CLASSES, ATTRS, FREE_POINTS, PLAYER_COLORS } from './data/classes.js';
import { HEROES, heroChar, normalizeCustomName } from './data/heroes.js';
import { ITEMS } from './data/items.js';
import { SKILLS } from './gameplay/skills.js';
import { Game } from './gameplay/game.js';
import { HostSession, ClientSession, HOST_PID } from './net/session.js';
import { joinRoom, openRoom } from './net/rooms.js';
import { Renderer } from './render/renderer3d.js';
import { loadBiomes } from './render/vfx/biome-parts.js';
import { LEVELS } from './data/levels.js';
import { UI } from './ui/hud.js';
import { createComponent } from './ui/components.js';
import { styleCursors } from './ui/cursors.js';
import { skillArt } from './ui/skill-art.js';
import { mountMinimap } from './ui/hud/minimap.js';
import { countWork, mountFps } from './ui/fps.js';
import { mountLoadingScreen } from './ui/loading-screen.js';
import { STAGE, frameCost } from './render/frame-cost.js';
import { trackGpuMemory } from './render/gpu-cost.js';
import { OverdrawView } from './render/overdraw.js';
import { randomCode, pick } from './util.js';
import { COMPONENT, TITLE_OPTION } from './ui/enums.js';

// Keep the game and its controls inside the part of a mobile page that is actually visible,
// including when the browser has zoomed or panned it.
onVisiblePart((seen) => {
  for (const [name, value] of Object.entries(seen)) pageRoot().setStyle(`--visible-${name}`, `${value}px`);
});

const NAMES = ['Aldric', 'Brenna', 'Corvin', 'Dagny', 'Ember', 'Fenna', 'Garrick', 'Hollis', 'Isolde', 'Jory', 'Kestrel', 'Lirael', 'Maren', 'Niall', 'Orla', 'Pell', 'Quill', 'Rook', 'Sable', 'Tamsin', 'Ulric', 'Vesna', 'Wren', 'Yara'];

const screens = ['title', 'newgame', 'create', 'lobby', 'connecting', 'game'];
function showScreen(id) { for (const s of screens) findById(s).setClass('hidden', s !== id); }

// Short ways to the views that the screens are made of.
const box = (classes, ...children) => createView(ELEMENT.BOX, { classes }, ...children);
const text = (classes, ...children) => createView(ELEMENT.TEXT, { classes }, ...children);
const para = (classes, ...children) => createView(ELEMENT.PARAGRAPH, { classes }, ...children);
const strong = (...children) => createView(ELEMENT.STRONG, {}, ...children);
const note = (...children) => createView(ELEMENT.NOTE, {}, ...children);
const br = () => createView(ELEMENT.BREAK);
function button(label, press, props = {}) {
  const view = createView(ELEMENT.BUTTON, { text: label, ...props });
  if (press) view.onPress(press);
  return view;
}
const fill = (id, ...children) => findById(id).clear().add(...children);

// ------------------------------------------------------------------ saves (host only) & player identity
// One campaign save per browser. It holds the world plus `owners` (player token -> character id),
// so the same people get the same characters back.
const SAVE_KEY = 'emberwake-save-v3';
const OLD_KEYS = { solo: 'emberwake-save-solo', multi: 'emberwake-save-multi' };
const LEGACY_KEY = 'emberwake-save-v2';
function loadSave() {
  try {
    const s = JSON.parse(readText(SAVE_KEY));
    if (s?.world) return s;
    // older versions kept a solo and a multiplayer save (or a host-only v2 save): take the newest
    const found = [];
    for (const kind of Object.keys(OLD_KEYS)) { const o = JSON.parse(readText(OLD_KEYS[kind])); if (o?.world) found.push({ ...o, kind }); }
    const old = JSON.parse(readText(LEGACY_KEY));
    if (old?.world) {
      const host = Object.values(old.world.state.entities).find((e) => e.kind === 'player' && e.name === old.hostChar?.name);
      found.push({ kind: 'multi', owners: host ? { host: host.id } : {}, world: old.world, at: old.at });
    }
    return found.sort((x, y) => (y.at || 0) - (x.at || 0))[0] || null;
  } catch { return null; }
}
function writeSave(kind, data) {
  try { return keepText(SAVE_KEY, JSON.stringify({ v: 4, kind, at: Date.now(), ...data })); } catch { return false; }
}
/** A random id this browser keeps, so the host recognises a returning player. Per tab when playing from tabs of one browser. */
function playerToken(perTab) {
  const key = 'emberwake-token';
  const kept = readText(key, { tab: perTab });
  if (kept) return kept;
  const token = randomCode(10) + Date.now().toString(36);
  return keepText(key, token, { tab: perTab }) ? token : 'anon-' + randomCode(10);
}
const partyOf = (save) => Object.values(save.world.state.entities).filter((e) => e.kind === 'player');
const saveLabel = (save) => `${save.kind === 'solo' ? 'Solo' : 'Multiplayer'}: ${partyOf(save).map((p) => p.name).join(', ')} · ${new Date(save.at).toLocaleString()}`;
const inviteLink = (code) => { const at = new URL(pageAddress()); return `${at.origin}${at.pathname}#join=${code}`; };

// ------------------------------------------------------------------ title: new campaign / continue
styleCursors();
const settings = createComponent(COMPONENT.SETTINGS);
function initTitle() {
  findById('menubar').children().find((item) => item.data('act') === 'settings').press(() => settings.open());
  const address = new URL(pageAddress()), params = new URLSearchParams(address.hash.slice(1));
  const save = loadSave();
  const menu = createComponent(COMPONENT.MAIN_MENU, {
    options: [
      { id: TITLE_OPTION.NEW, title: 'New campaign', chosen: () => openNewGame() },
      { id: TITLE_OPTION.CONTINUE, title: 'Continue campaign', hidden: !save, note: save ? saveLabel(save) : '', chosen: () => continueCampaign() },
      { id: TITLE_OPTION.SETTINGS, title: 'Settings', chosen: () => settings.open() },
    ],
    join: { label: 'Join a friend’s campaign', placeholder: 'Room code', button: 'Join', submit: (code) => startClient(code) },
  });
  findById('title').add(menu.view);
  if (params.get('join')) { // invite link
    const code = params.get('join').toUpperCase();
    menu.code(code);
    showAddress(address.pathname + address.search);
    startClient(code);
  }
}

// ------------------------------------------------------------------ new campaign: solo or multiplayer
function openNewGame() {
  const old = loadSave();
  findById('ng-warn').setClass('hidden', !old);
  if (old) findById('ng-warn').setText(`Starting a new campaign replaces your saved one (${saveLabel(old)}).`);
  showScreen('newgame');
}
function initNewGame() {
  findById('ng-back').press(() => showScreen('title'));
  for (const mode of withClass('mode')) mode.press(() => {
    if (mode.data('m') === 'solo') openCreation({ title: 'Solo campaign — choose your character', go: 'Begin adventure', onBack: () => showScreen('newgame'), onDone: (char) => startSolo(char, null) });
    else openHostLobby();
  });
}

// ------------------------------------------------------------------ character creation (heroes or custom)
const cc = { tab: 'hero', hero: null, name: pick(NAMES), cls: 'sellsword', color: PLAYER_COLORS[0], alloc: { might: 0, finesse: 0, intellect: 0, vigor: 0 } };
let ccOpts = null;
/** opts: { title, go, onDone(char) → (error string | undefined), onBack, taken: hero ids already chosen } */
function openCreation(opts) {
  ccOpts = { taken: [], ...opts };
  findById('cc-title').setText(opts.title || 'Choose your character');
  findById('cc-go').setText(opts.go || 'Begin');
  findById('cc-name').set({ value: cc.name });
  findById('cc-status').setText(opts.status || '');
  ccError(null);
  if (cc.hero && ccOpts.taken.includes(cc.hero)) cc.hero = null;
  renderCreation();
  showScreen('create');
}
/** Update which heroes are taken while the screen is open (others pick in parallel). */
function creationTaken(taken, status) {
  if (!ccOpts) return;
  ccOpts.taken = taken;
  if (status != null) findById('cc-status').setText(status);
  if (!findById('create').hasClass('hidden')) renderCreation();
}
function ccError(msg) { findById('cc-error').setClass('hidden', !msg).setText(msg || ''); }
const tabs = () => withClass('cc-tabs')[0].children();
function heroCard(id, h, taken) {
  const c = CLASSES[h.cls], gone = taken.has(id) && id !== cc.hero;
  const card = box(`hero ${id === cc.hero ? 'sel' : ''} ${gone ? 'taken' : ''}`,
    box('hh', createView(ELEMENT.BOX, { classes: 'por', text: c.glyph, style: { background: h.color } }),
      box('', createView(ELEMENT.HEADING, { text: h.name }), text('ti', `${h.title} · ${c.n}`))),
    para('', h.bio),
    box('st', gone ? createView(ELEMENT.STRONG, { classes: 'need', text: 'Taken by another player' }) : `Keepsake: ${h.keep.map(([it, q]) => (q > 1 ? q + '× ' : '') + ITEMS[it].n).join(', ')}`));
  card.onPress(() => { if (gone) return; cc.hero = id; renderCreation(); });
  return card;
}
function renderCreation() {
  for (const tab of tabs()) tab.setClass('sel', tab.data('tab') === cc.tab);
  findById('cc-heroes').setClass('hidden', cc.tab !== 'hero');
  findById('cc-custom').setClass('hidden', cc.tab !== 'custom');
  const taken = new Set(ccOpts?.taken || []);
  fill('cc-heroes', ...Object.entries(HEROES).map(([id, h]) => heroCard(id, h, taken)));
  findById('cc-go').set({ disabled: cc.tab === 'hero' && (!cc.hero || taken.has(cc.hero)) });
  fill('cc-colors', ...PLAYER_COLORS.map((color) => {
    const swatch = createView(ELEMENT.BOX, { classes: `swatch ${color === cc.color ? 'sel' : ''}`, style: { background: color } });
    swatch.onPress(() => { cc.color = color; renderCreation(); });
    return swatch;
  }));
  fill('cc-classes', ...Object.entries(CLASSES).map(([id, c]) => {
    const card = box(`cls ${id === cc.cls ? 'sel' : ''}`,
      createView(ELEMENT.BOX, { classes: 'glyph', text: c.glyph, style: { color: id === cc.cls ? cc.color : '#eadfcb' } }),
      createView(ELEMENT.HEADING, { text: c.n }), para('', c.d),
      box('sk', ...c.skills.map((skill) => text('class-skill', createPicture(skillArt(skill)), SKILLS[skill].n))));
    card.onPress(() => { cc.cls = id; cc.alloc = { might: 0, finesse: 0, intellect: 0, vigor: 0 }; renderCreation(); });
    return card;
  }));
  const base = CLASSES[cc.cls].attrs;
  const used = Object.values(cc.alloc).reduce((a, b) => a + b, 0);
  const step = (k, by, disabled) => button(by < 0 ? '−' : '+', () => { cc.alloc[k] += by; renderCreation(); }, { disabled });
  fill('cc-attrs', strong('Attributes'), ' ', note(`(${FREE_POINTS - used} point${FREE_POINTS - used === 1 ? '' : 's'} left)`),
    ...Object.entries(ATTRS).map(([k, a]) => box('attr-row', text('an', a.n), step(k, -1, !cc.alloc[k]), text('av', String(base[k] + cc.alloc[k])), step(k, 1, used >= FREE_POINTS), note(a.d))));
  const attrs = finalAttrs();
  const c = CLASSES[cc.cls];
  const kit = [...Object.values(c.eq).map((id) => ITEMS[id].n), ...c.inv.map(([id, q]) => (q > 1 ? `${q}× ` : '') + ITEMS[id].n)];
  fill('cc-summary', strong(c.n), ` · ${18 + attrs.vigor * 4} HP · 3 AP (+3/turn)`, c.passive === 'quick_toss' && ' · ', c.passive === 'quick_toss' && strong('Quick Toss'), c.passive === 'quick_toss' && ': throwing costs 1 AP',
    br(), br(), strong('Starting kit:'), ` ${kit.join(', ')}`, br(), br(), note('Everyone shares the village supply chest: axe, pickaxe, hammer, mortar, flasks… Combine, coat and throw everything.'));
}
function finalAttrs() { const b = CLASSES[cc.cls].attrs; return Object.fromEntries(Object.keys(b).map((k) => [k, b[k] + cc.alloc[k]])); }
function currentChar() {
  if (cc.tab === 'hero') return cc.hero ? heroChar(cc.hero) : null;
  const name = normalizeCustomName(findById('cc-name').value) || pick(NAMES);
  return { name, cls: cc.cls, color: cc.color, attrs: finalAttrs() };
}
function initCreation() {
  for (const tab of tabs()) tab.press(() => { cc.tab = tab.data('tab'); ccError(null); renderCreation(); });
  const name = findById('cc-name');
  findById('cc-random').press(() => { cc.name = pick(NAMES); name.set({ value: cc.name }); });
  name.listen(EVENT.INPUT, ({ composing }) => {
    if (composing) return;
    cc.name = normalizeCustomName(name.value);
    if (name.value !== cc.name) name.set({ value: cc.name });
  });
  findById('cc-back').press(() => ccOpts?.onBack?.());
  findById('cc-go').press(async () => {
    const char = currentChar();
    if (!char) return ccError('Pick a hero first.');
    ccError(null);
    const err = await ccOpts.onDone(char);
    if (err) ccError(err);
  });
}

// ------------------------------------------------------------------ connecting screen helpers
function connScreen(title, ...body) {
  findById('conn-title').setText(title);
  fill('conn-body', ...body);
  showScreen('connecting');
}
function connError(msg) {
  connScreen('Could not connect', para('need', msg));
  findById('conn-cancel').setText('Back');
}
findById('conn-cancel').press(reload);

// ------------------------------------------------------------------ host: shared
/** Fixed-rate session ticks on a worker timer (keeps running in background tabs). Lobby pings ride on it too. */
function startTicker(session) {
  if (session.ticker) return;
  session.ticker = everyEvenHidden(100, () => countWork(() => session.step()));
}
const charLine = (c) => (c ? [strong(c.name), ' ', text('subtle', `${c.level ? 'Lv ' + c.level + ' ' : ''}${CLASSES[c.cls].n}${c.hero ? ' · ' + HEROES[c.hero].title : ''}`)] : []);
const portrait = (c) => createView(ELEMENT.BOX, { classes: 'por', text: c ? CLASSES[c.cls].glyph : '?', style: { background: c ? c.color : '#554' } });
/** A row of the lobby: who a member is, and what can be done about them. */
const memberRow = (m, who, ...right) => box('lb-row', portrait(m.char),
  text('nm', `${who} `, text(m.char ? 'lb-tag ok' : 'lb-tag', m.char ? 'ready' : 'creating a character…'), br(), ...charLine(m.char)), ...right);

/**
 * Open the room: one short code, reachable from this browser (other tabs) and over the internet, see net/rooms.js.
 * The internet part starts in the background, so the code is usable immediately.
 */
function hostRoom(session, net, changed) {
  net.mode = 'room';
  net.code = randomCode(5);
  net.online = null; // null = still connecting
  openRoom(session, net.code).then(() => { net.online = true; }).catch((err) => { net.online = false; net.error = err.message; }).finally(changed);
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
  globalThis.__host = { game, session };
  game.events.on('log', (m) => ui.log(m.text, m.cls));
  game.events.on('fx', (f) => ui.r.addFx(f));
  session.on('priv', (m) => ui.priv(m));
  session.on('state', () => ui.update());
  session.on('lobby', () => { if (ui.isOpen('net')) ui.renderPanel('net'); });
  session.on('reassign', (e) => { view.myEid = e; ui.update(true); ui.r.lookAt(); });
  net.changed = () => { if (ui.isOpen('net')) ui.renderPanel('net'); };
  game.drain();
  ui.log(loaded ? 'Campaign loaded. Welcome back.' : 'Welcome to Emberwake. The village supply chest (north of the campfire) has tools for everyone.', 'sys');
  if (meta.kind === 'solo') ui.log('Solo campaign: the world is yours alone.', 'sys');
  else if (net.code) ui.log(`Room ${net.code} is open: friends can join at any time, and a player who drops out gets their character back.`, 'good');
  startTicker(session);
  view.save();
  every(60000, () => view.save());
  ui.update(true);
  if (meta.showCode) ui.toggle('net'); // the invitation popup: room code + party
}

// ------------------------------------------------------------------ solo
async function startSolo(char, save) {
  connScreen(save ? 'Loading campaign…' : 'Creating world…', para('subtle', 'Raising mountains, planting herbs, hiding bandits…'));
  await wait(30);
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
  connScreen('Loading campaign…', para('subtle', 'Waking the world…'));
  await wait(30);
  const game = new Game({ save: save.world });
  const session = new HostSession({ game, owners: save.owners });
  if (session.hostEid == null) { const p = game.players()[0]; if (p) session.assign(HOST_PID, p.id); }
  const net = {};
  hostRoom(session, net, () => net.changed?.());
  const r = session.start();
  if (r.error) return connError(r.error);
  runHostGame(session, { kind: 'multi', net, showCode: true }, r.eid, true);
}

// ------------------------------------------------------------------ new multiplayer campaign: invite and wait
function openHostLobby() {
  const session = new HostSession({});
  const net = {};
  const lobby = { session, net };
  globalThis.__host = { session }; // handy for debugging
  session.on('lobby', () => renderHostLobby(lobby));
  startTicker(session);
  hostRoom(session, net, () => renderHostLobby(lobby));
  showScreen('lobby');
  renderHostLobby(lobby);
}
function renderHostLobby(lobby) {
  const { session, net } = lobby;
  if (session.phase !== 'lobby') return;
  const info = session.lobbyInfo();
  creationTaken(info.heroesTaken.filter((h) => h !== session.hostChar?.hero));
  if (findById('lobby').hasClass('hidden')) return;
  findById('lb-title').setText('Invite your friends');
  const parts = [para('', 'Tell your friends this code: ', createView(ELEMENT.STRONG, { classes: 'gold code', text: net.code }), ' ',
    button('Copy code', () => copyText(net.code), { id: 'lb-copy' }), ' ', button('Copy invite link', () => copyText(inviteLink(net.code)), { id: 'lb-link' }), br(),
    text('subtle', 'They press “Join a friend’s campaign” on the start screen and enter it. Everyone can pick a character while they wait.'))];
  if (net.online === false) parts.push(para('need', 'No internet connection to the game service. Friends can only join from this browser for now.'));
  info.members.forEach((m, i) => parts.push(memberRow(m, m.host ? 'You (host)' : `Player ${i + 1}`,
    m.host ? button(m.char ? 'Change character' : 'Choose your character', () => openHostCreation(lobby), { id: 'lb-mychar' }) : button('Remove', () => session.kick(m.pid)))));
  if (info.members.length === 1) parts.push(box('lb-row empty', portrait(null), text('nm', 'Waiting for friends to join…')));
  const can = session.canStart();
  parts.push(box('row end', text('subtle', can.error || (info.members.length > 1 ? 'Ready when you are — more players can still join later.' : 'You can start alone: friends can join while you play.')),
    button('Leave', () => { if (ask('Close the lobby?')) reload(); }, { id: 'lb-leave' }),
    button('Start campaign', () => startHostCampaign(lobby), { id: 'lb-start', classes: 'big', disabled: !!can.error })));
  fill('lb-body', ...parts);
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
  if (can.error) return tell(can.error);
  connScreen('Creating world…', para('subtle', 'Raising mountains, planting herbs, hiding bandits…'));
  await wait(30);
  const r = session.start(new Game({}));
  if (r.error) { showScreen('lobby'); renderHostLobby(lobby); return tell(r.error); }
  runHostGame(session, { kind: 'multi', net }, r.eid, false);
}

// ------------------------------------------------------------------ client
async function startClient(code) {
  let ch, perTab;
  try {
    connScreen('Connecting…', para('', 'Looking for room ', strong(code), '…'));
    const { channel, transport } = await joinRoom(code);
    ch = channel; perTab = transport.scope === 'browser';
  } catch (err) { return connError(err.message); }
  connScreen('Joining…', para('', 'Connected. Asking the host for a seat…'));
  const cs = new ClientSession(ch);
  globalThis.__client = cs; // handy for debugging
  let ui = null, creating = false;
  const me = () => cs.lobby?.members.find((m) => m.pid === cs.lobby.you);
  const create = () => {
    creating = true;
    const running = cs.lobby.phase === 'play';
    openCreation({
      title: running ? 'Join the campaign — choose your character' : 'Choose your character', go: running ? 'Join the party' : 'Ready',
      taken: cs.lobby.heroesTaken, status: running ? 'The campaign is already under way.' : 'The others are choosing at the same time.',
      onBack: () => { if (running) reload(); else { creating = false; renderClientLobby(cs, create); } },
      onDone: (char) => { cs.pick(char); findById('cc-status').setText('Sending…'); },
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
  findById('lb-title').setText('Lobby — waiting for the host to start');
  const parts = [L.error && para('need', L.error)];
  if (mine?.char?.saved) parts.push(para('', 'The host has given you ', strong(mine.char.name), ' from the saved campaign.'), mine.char.hero && para('bio', HEROES[mine.char.hero].bio));
  else if (mine?.char) parts.push(para('', 'You will play ', strong(mine.char.name), '.'));
  else parts.push(para('', 'Create your character while the others do the same.'));
  L.members.forEach((m, i) => parts.push(memberRow(m, m.host ? 'Host' : m.pid === L.you ? 'You' : `Player ${i + 1}`)));
  parts.push(box('row end', button('Leave', reload, { id: 'lb-leave' }),
    !mine?.char?.saved && button(mine?.char ? 'Change character' : 'Create character', () => { if (mine?.char) cs.unpick(); create(); }, { id: 'lb-edit', classes: 'big' })));
  fill('lb-body', ...parts);
}
// ------------------------------------------------------------------ game
function enterGame(view) {
  showScreen('game');
  const renderer = new Renderer(nativeOf(findById('view')), view, { tools: { trackGpuMemory, OverdrawView } });
  mountLoadingScreen(renderer); // a level loads behind it, what is near the player first
  settings.attach(renderer);
  const ui = new UI(view, renderer);
  initWeather(view, renderer);
  const drawMinimap = mountMinimap(view, renderer);
  const panel = mountFps(renderer.gl, { overdraw: renderer.overdraw });
  let last = now(), lastMini = 0;
  everyFrame((time) => {
    panel.begin(time);
    const dt = Math.min(0.1, (time - last) / 1000);
    last = time;
    ui.panCamera(dt);
    renderer.frame(dt, time);
    frameCost.stage(STAGE.INTERFACE);
    ui.frame();
    frameCost.stage(STAGE.MINIMAP);
    if (time - lastMini > 250) { lastMini = time; drawMinimap(); }
    panel.end();
  });
  globalThis.__game = { view, ui, renderer }; // handy for debugging
  return ui;
}

await loadBiomes(LEVELS.map((l) => l.biome)); // the code of the campaign's biomes, and of no others
initTitle();
initNewGame();
initCreation();
