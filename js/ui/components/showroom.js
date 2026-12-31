// The elements of the interface one by one, for ui-components.html: what one can choose from, how each is put on the stage, and its controls.
// To add an element, add it to ELEMENTS. If it has numbers to turn, give it a group of CONTROLS.
import { ITEMS } from '../../data/items.js';
import { TARGETS } from '../../data/targets.js';
import { mulberry32 } from '../../rng.js';
import { SKILLS } from '../../sim/skills.js';
import { CURSORS } from '../cursors.js';
import { dressInGlass, glassCanvas, MENU_OPTION, MENU_PANEL } from '../glass/glass.js';
import { planGlass } from '../glass/plan.js';
import { itemIcon } from '../item-art.js';
import { mountLoadingScreen } from '../loading-screen.js';
import { mountSettings } from '../settings-menu.js';
import { skillIcon } from '../skill-art.js';

const make = (tag, props = {}, ...children) => { const el = Object.assign(document.createElement(tag), props); el.append(...children); return el; };

// ---- controls: a title, then the range, the step and the usual value, and a unit; or a list of choices, or a box to tick. All values are numbers, 1 for a ticked box.
const AUTO = -1;
const px = (title, min, max, usual, step = 10) => ({ title, min, max, step, usual, unit: ' px' });
const percent = (title, min, max, usual = 100, hint = '') => ({ title, min, max, step: 5, usual, unit: '%', hint });
/** How many of something. The leftmost place leaves it to the amount of lines. */
const count = (title, max, hint) => ({ title, min: AUTO, max, step: 1, usual: AUTO, unit: '', hint });
const VIEW = { ONE: 0, LINES: 1, SEEDS: 2 };
const glassControls = (width, height, own) => ({
  '': {
    view: { title: 'Show', usual: VIEW.ONE, list: [[VIEW.ONE, 'This one'], [VIEW.LINES, 'Six amounts of lines'], [VIEW.SEEDS, 'Eight seeds']] },
    seed: { title: 'Seed', usual: 1, seed: true }, width, height,
  },
  Lines: {
    detail: percent('Amount of lines', 0, 200, 100, '0% is the frame, the arches and the stars alone. The sliders below set one kind of line by itself'),
    smooth: { title: 'Curves flow into straight lines', usual: 1, tick: true, hint: 'Without it, the arches cross the straight lines at an angle, as in the reference' },
    fan: count('Fan, short side', 8, 'Lines from each corner knot to the side with the star'), fanSide: count('Fan, long side', 6, 'Lines from each corner knot to the side without a star'),
    ties: count('Ties', 4, 'Short lines across the cells of a fan'), drops: count('Blue drops', 12, 'Along each of the two long sides'),
    strips: { title: 'Rail', usual: AUTO, list: [[AUTO, 'Auto'], [1, 'One strip'], [2, 'Two strips']] },
    arms: { title: 'Arms of the star', usual: AUTO, list: [[AUTO, 'Auto'], [0, 'Short'], [1, 'Long']] },
  },
  Proportions: { variety: percent('Variety', 0, 100, 100, 'How far the seed may stray from the reference'), lead: percent('Lead', 50, 200), border: percent('Rail width', 50, 200), corner: percent('Corners', 60, 160) },
  Glass: { texture: percent('Texture', 0, 200), field: percent('Middle: solid', 0, 100), ...own },
});
const CONTROLS = {
  panel: { title: 'Panel', sections: glassControls(px('Width', 240, 1100, 460), px('Height', 240, 1100, 700), { fade: percent('Middle: clear centre', 0, 100, 0) }) },
  option: { title: 'Menu option', sections: glassControls(px('Width', 160, 700, 330), px('Height', 36, 140, 60, 2), { wash: percent('Blue from the sides', 0, 100) }) },
  loading: { title: 'Loading screen', sections: { '': { progress: percent('Progress', 0, 100, 40) } } },
};
const fieldsOf = (group) => Object.assign({}, ...Object.values(CONTROLS[group].sections));

/** What the generator is asked for by the values of a group, leaving out whatever is as usual. */
function order(group, v, { seed = v.seed, detail = v.detail } = {}) {
  const { width, height } = v, { usual } = planGlass({ width, height, detail: detail / 100, ...(v.drops === AUTO ? {} : { drops: v.drops }) }), out = { ...(group === 'option' ? MENU_OPTION : MENU_PANEL), seed }, fields = fieldsOf(group);
  const share = { variety: v.variety, detail, texture: v.texture, field: v.field, fade: v.fade, wash: v.wash };
  for (const [id, value] of Object.entries(share)) if (value !== undefined && value !== fields[id].usual) out[id] = value / 100;
  for (const id of ['lead', 'border', 'corner']) if (v[id] !== 100) out[id] = +(usual[id] * v[id] / 100).toFixed(1);
  for (const id of ['fan', 'fanSide', 'ties', 'drops', 'strips']) if (v[id] !== AUTO) out[id] = v[id];
  if (v.arms !== AUTO) out.arms = !!v.arms;
  if (!v.smooth) out.smooth = false;
  return out;
}

// ---- elements
const sized = (el, v) => { el.style.width = `${v.width}px`; el.style.height = `${v.height}px`; return el; };
const tile = (picture, title) => make('figure', {}, picture, make('figcaption', { textContent: title }));
const html = (text) => { const el = make('div', { className: 'picture' }); el.innerHTML = text; return el; };
const gallery = (stage, tiles) => { stage.append(make('div', { className: 'gallery' }, ...tiles)); return {}; };
/** `update` may not take away an option that a call before has set, so everything that can be left out is named. */
const NOTHING = Object.fromEntries(['variety', 'detail', 'texture', 'field', 'fade', 'lead', 'border', 'corner', 'fan', 'fanSide', 'ties', 'drops', 'strips', 'arms', 'smooth'].map((id) => [id, undefined]));

/** One kind of frame: by itself as `alone()` builds it, or many small ones to pick from. */
function frames(stage, group, state, alone) {
  let shown = null, dressed = [];
  const clear = () => { for (const { frame } of dressed) frame.dispose(); dressed = []; stage.replaceChildren(); };
  const api = {
    update() {
      const v = state.values[group];
      if (v.view !== shown) {
        clear(); shown = v.view;
        const add = (el, change) => dressed.push({ el, change, frame: null });
        if (shown === VIEW.ONE) alone(stage, add);
        else {
          const list = shown === VIEW.LINES ? [0, 25, 50, 100, 150, 200].map((detail) => ({ detail })) : Array.from({ length: 8 }, (_, i) => ({ seed: v.seed + i }));
          stage.append(make('div', { className: `choices ${group}` }, ...list.map((change) => {
            const el = make('div'), title = change.detail === undefined ? `Seed ${change.seed}` : `${change.detail}%`;
            add(el, change);
            return make('button', { type: 'button', title: `Take ${title.toLowerCase()}`, onclick: () => state.set(group, { ...change, view: VIEW.ONE }) }, make('span', { className: 'shrunk' }, el), title);
          })));
        }
      }
      for (const one of dressed) {
        const small = shown !== VIEW.ONE, scale = small ? Math.min(1, group === 'panel' ? 210 / v.width : 330 / v.width, 320 / v.height) : 1;
        sized(one.el, v);
        if (small) { one.el.style.transform = `scale(${scale})`; sized(one.el.parentElement, { width: v.width * scale, height: v.height * scale }); }
        const options = { ...NOTHING, ...order(group, v, one.change), ratio: small ? scale * Math.min(2, devicePixelRatio) : undefined };
        if (one.frame) one.frame.update(options); else one.frame = dressInGlass(one.el, options);
      }
    },
    dispose: clear,
  };
  return api;
}
const optionButton = (title, props = {}) => make('button', { type: 'button', className: 'glass-option', ...props }, make('span', { textContent: title }));

/** `groups` names the controls of an element. `mount(stage, state)` may return { update(), dispose() }; the stage is emptied afterwards. */
export const ELEMENTS = {
  menu: {
    title: 'Main menu', kind: 'Stained glass', groups: ['panel', 'option'], note: 'The panel and the frame of the selected option together. Point at an option, or use the arrow keys.',
    mount(stage, state) {
      const buttons = ['New campaign', 'Continue', 'Join a friend', 'Settings', 'Credits'].map((title) => optionButton(title));
      const menu = make('div', { className: 'glass-menu' }, make('h1', { textContent: 'Emberwake' }), make('div', { className: 'options' }, ...buttons));
      const select = (button) => { for (const b of buttons) b.ariaCurrent = String(b === button); };
      for (const b of buttons) b.onpointerenter = b.onfocus = b.onclick = () => select(b);
      menu.onkeydown = (ev) => {
        const way = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
        if (way) { ev.preventDefault(); buttons[(buttons.findIndex((b) => b.ariaCurrent === 'true') + way + buttons.length) % buttons.length].focus(); }
      };
      select(buttons[0]);
      stage.append(menu);
      let dressed = null;
      return {
        update() {
          const { panel, option } = state.values, all = [[menu, 'panel', panel], ...buttons.map((b) => [b, 'option', option])];
          for (const [el, , v] of all) sized(el, v);
          if (dressed) all.forEach(([, group, v], i) => dressed[i].update({ ...NOTHING, ...order(group, v) }));
          else dressed = all.map(([el, group, v]) => dressInGlass(el, order(group, v)));
        },
        dispose() { for (const frame of dressed || []) frame.dispose(); },
      };
    },
  },
  panel: {
    title: 'Panel', kind: 'Stained glass', groups: ['panel'], note: 'The background of a menu or a window.',
    mount: (stage, state) => frames(stage, 'panel', state, (into, add) => { const el = make('div'); into.append(el); add(el); }),
  },
  option: {
    title: 'Menu option', kind: 'Stained glass', groups: ['option'], note: 'Only the selected option has a frame.',
    mount: (stage, state) => frames(stage, 'option', state, (into, add) => {
      const states = [['Selected', { ariaCurrent: 'true' }], ['Not selected', {}], ['Not available', { disabled: true }]];
      into.append(make('div', { className: 'states' }, ...states.map(([title, props]) => { const b = optionButton('Continue', props); add(b); return make('div', {}, make('small', { textContent: title }), b); })));
    }),
  },
  settings: {
    title: 'Settings window', kind: 'In the game now', note: 'This is the real window: what you change in it also counts for the game in this browser.',
    mount(stage) { stage.append(make('button', { type: 'button', textContent: 'Open the window', onclick: () => { settingsWindow ??= mountSettings(); settingsWindow.open(); } })); },
  },
  loading: {
    title: 'Loading screen', kind: 'In the game now', groups: ['loading'],
    mount(stage, state) {
      const world = { builtMap: true, loading: { label: 'Growing the trees', progress: 0, done: false } }, screen = mountLoadingScreen(world, stage, { holdKeys: false });
      return { update() { world.loading.progress = state.values.loading.progress / 100; }, dispose() { screen.remove(); } };
    },
  },
  items: { title: 'Item pictures', kind: 'In the game now', mount: (stage) => gallery(stage, Object.entries(ITEMS).filter(([id]) => itemIcon(id)).map(([id, item]) => tile(html(itemIcon(id)), item.n || id))) },
  skills: { title: 'Skill pictures', kind: 'In the game now', mount: (stage) => gallery(stage, Object.entries(SKILLS).map(([id, skill]) => tile(html(skillIcon(id)), skill.n || id))) },
  pointers: {
    title: 'Pointers', kind: 'In the game now', note: 'Point at a card to try it.',
    mount: (stage) => gallery(stage, Object.entries(CURSORS).map(([id, svg]) => {
      const card = tile(html(svg), TARGETS[id] ? id : id.replaceAll('-', ' '));
      card.style.cursor = `url("data:image/svg+xml,${encodeURIComponent(svg)}") 2 2, auto`;
      return card;
    })),
  },
};
let settingsWindow = null;

/** The page: `list` gets the selector, `stage` the element, `panel` its controls, `note` a word about it. The address keeps every choice. */
export function mountComponents({ list, stage, panel, note }) {
  const query = new URLSearchParams(location.search), values = {};
  const usualOf = (group) => Object.fromEntries(Object.entries(fieldsOf(group)).map(([id, f]) => [id, f.usual]));
  const fit = (f, value) => (f.seed ? Math.min(2 ** 32 - 1, value) : f.tick ? +!!value : f.list ? (f.list.some(([v]) => v === value) ? value : f.usual) : Math.min(f.max, Math.max(f.min, value)));
  for (const group of Object.keys(CONTROLS)) { // in the address: `panel=seed7-detail50`, only what is not as usual
    const fields = fieldsOf(group);
    values[group] = usualOf(group);
    for (const word of (query.get(group) || '').split('-')) {
      const [, id, value] = /^([a-zA-Z]+)(\d{1,10})$/.exec(word) || [];
      if (Object.hasOwn(fields, id)) values[group][id] = fit(fields[id], +value);
    }
  }
  let current = '', live = null, says = [], wait = 0;
  const state = { values, set(group, change) { Object.assign(values[group], change); refresh(); } };

  function remember() {
    const url = new URL(location.href);
    url.searchParams.set('show', current);
    for (const group of Object.keys(CONTROLS)) {
      const words = Object.entries(usualOf(group)).filter(([id, usual]) => values[group][id] !== usual).map(([id]) => id + values[group][id]);
      if (words.length) url.searchParams.set(group, words.join('-')); else url.searchParams.delete(group);
    }
    history.replaceState(null, '', url);
  }
  function refresh() { clearTimeout(wait); for (const say of says) say(); live?.update?.(); remember(); }
  const later = () => { for (const say of says) say(); clearTimeout(wait); wait = setTimeout(refresh, 60); };

  /** One control. Counts also say how many of the lines have found room. */
  function control(group, id, f) {
    const v = values[group], input = f.list ? make('select', {}, ...f.list.map(([value, title]) => new Option(title, value)))
      : make('input', f.tick ? { type: 'checkbox' } : f.seed ? { type: 'number', min: 0, max: 2 ** 32 - 1, required: true } : { type: 'range', min: f.min, max: f.max, step: f.step });
    input.id = `${group}-${id}`;
    const output = f.list || f.seed || f.tick ? null : make('output', { htmlFor: input.id });
    says.push(() => {
      if (f.tick) input.checked = !!v[id];
      else if (document.activeElement !== input || !f.seed) input.value = v[id];
      if (!output) return;
      if (f.min !== AUTO) { output.value = v[id] + f.unit; return; }
      const there = planGlass({ width: v.width, height: v.height, ...order(group, v) }).counts[id];
      output.value = v[id] === AUTO ? `Auto: ${there}` : there < v[id] ? `${v[id]}, room for ${there}` : String(v[id]);
    });
    if (f.list) input.onchange = () => { v[id] = +input.value; refresh(); };
    else if (f.tick) input.onchange = () => { v[id] = +input.checked; refresh(); };
    else input.oninput = () => { if (input.checkValidity()) { v[id] = input.valueAsNumber; later(); } };
    return make('label', { title: f.hint || '' }, f.title, ...(output ? [output] : []), input);
  }
  function controls(group, alone) {
    const { title, sections } = CONTROLS[group], box = make('details', { open: alone || group === 'panel' }, make('summary', { textContent: title }));
    for (const [name, fields] of Object.entries(sections)) {
      if (name) box.append(make('h3', { textContent: name }));
      for (const [id, f] of Object.entries(fields)) if (alone || id !== 'view') box.append(control(group, id, f));
    }
    const buttons = make('div', { className: 'buttons' });
    if (fieldsOf(group).seed) {
      buttons.append(make('button', { type: 'button', textContent: 'Another seed', onclick: () => state.set(group, { seed: Math.floor(mulberry32(values[group].seed + 1)() * 1e5) }) }),
        make('button', { type: 'button', textContent: 'Save as PNG', onclick: () => save(group) }));
    }
    buttons.append(make('button', { type: 'button', textContent: 'Reset', onclick: () => state.set(group, usualOf(group)) }));
    box.append(buttons);
    if (fieldsOf(group).seed) {
      const code = make('pre');
      says.push(() => {
        const own = Object.entries(order(group, values[group])).filter(([id, value]) => id === 'seed' || value !== (group === 'option' ? MENU_OPTION : MENU_PANEL)[id]).map(([id, value]) => `${id}: ${value}`);
        code.textContent = `dressInGlass(element, {\n  ...${group === 'option' ? 'MENU_OPTION' : 'MENU_PANEL'},\n  ${own.join(',\n  ')},\n});`;
      });
      box.append(make('h3', { textContent: 'In code' }), code);
    }
    return box;
  }
  async function save(group) {
    const { width, height, seed } = values[group], blob = await new Promise((done) => glassCanvas({ ...order(group, values[group]), width, height, ratio: 2 }).toBlob(done));
    const link = make('a', { href: URL.createObjectURL(blob), download: `glass-${group}-${seed}.png` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  const buttons = {};
  for (const kind of new Set(Object.values(ELEMENTS).map((e) => e.kind))) {
    list.append(make('h2', { textContent: kind }));
    for (const [id, element] of Object.entries(ELEMENTS)) if (element.kind === kind) list.append(buttons[id] = make('button', { type: 'button', textContent: element.title, onclick: () => show(id) }));
  }
  function show(id) {
    live?.dispose?.();
    stage.replaceChildren();
    current = id; says = [];
    const element = ELEMENTS[id], groups = element.groups || [];
    for (const [key, button] of Object.entries(buttons)) button.ariaCurrent = String(key === id);
    note.textContent = element.note || '';
    panel.replaceChildren(...groups.map((group) => controls(group, groups.length === 1)));
    panel.hidden = !groups.length;
    live = element.mount(stage, state) || null;
    refresh();
  }
  show(Object.hasOwn(ELEMENTS, query.get('show')) ? query.get('show') : 'menu');
}
