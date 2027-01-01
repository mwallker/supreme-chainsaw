// The elements of the interface one by one, for ui-components.html: what one can choose from, how each is put on the stage, and its controls.
// To add an element, add it to ELEMENTS. If it has numbers to turn, give it a group of CONTROLS.
import { TIER } from '../../data/enums.js';
import { COAT, ITEMS, RARITY, rarityOf } from '../../data/items.js';
import { TARGETS } from '../../data/targets.js';
import { mulberry32 } from '../../rng.js';
import { ELEMENT_COLOR, elementColor } from '../../sim/elements.js';
import { SKILLS } from '../../sim/skills.js';
import { createBackpack } from '../backpack.js';
import { createCloseButton } from '../close-button.js';
import { BAR_SEED, createDawnScreen } from '../dawn-screen.js';
import { createDropMenu, dressField, dressPlate } from '../glass-plate.js';
import { CURSORS } from '../cursors.js';
import { DARK_WINDOW, dressInGlass, glassCanvas, ITEM_SLOT, MENU_OPTION, MENU_PANEL, SKILL_SLOT, TITLE_GLASS } from '../glass/glass.js';
import { planGlass } from '../glass/plan.js';
import { CUT, edgeOf } from '../glass/tile.js';
import { itemIcon, itemPicture } from '../item-art.js';
import { mountLoadingScreen } from '../loading-screen.js';
import { mountSettings } from '../settings-menu.js';
import { skillIcon, skillPicture } from '../skill-art.js';
import { createSlot, SLOT } from '../slot.js';

const make = (tag, props = {}, ...children) => { const el = Object.assign(document.createElement(tag), props); el.append(...children); return el; };

// ---- controls: a title, then the range, the step and the usual value, and a unit; or a list of choices, or a box to tick. All values are numbers, 1 for a ticked box.
const AUTO = -1;
const px = (title, min, max, usual, step = 10) => ({ title, min, max, step, usual, unit: ' px' });
const percent = (title, min, max, usual = 100, hint = '') => ({ title, min, max, step: 5, usual, unit: '%', hint });
/** How many of something. The leftmost place leaves it to the amount of lines. */
const count = (title, max, hint) => ({ title, min: AUTO, max, step: 1, usual: AUTO, unit: '', hint });
/** Every picture that the elements show, for the page to load ahead. */
export const pictures = () => [...Object.keys(ITEMS).map(itemPicture).filter(Boolean), ...Object.keys(SKILLS).map(skillPicture)];

const VIEW = { ONE: 0, LINES: 1, SEEDS: 2 };
const glassControls = (width, height, own) => ({
  '': {
    view: { title: 'Show', usual: VIEW.ONE, list: [[VIEW.ONE, 'This one'], [VIEW.LINES, 'Six amounts of lines'], [VIEW.SEEDS, 'Eight seeds']] },
    seed: { title: 'Seed', usual: 1, seed: true }, width, height,
  },
  Lines: {
    detail: percent('Amount of lines', 0, 200, 100, '0% is the frame, the arches and the stars alone. The sliders below set one kind of line by itself'),
    smooth: { title: 'Curves flow into straight lines', usual: 0, tick: true, hint: 'Without it, the arches cross the straight lines at an angle, as in the reference' },
    fan: count('Fan, short side', 8, 'Lines from each corner knot to the side with the star'), fanSide: count('Fan, long side', 6, 'Lines from each corner knot to the side without a star'),
    ties: count('Ties', 4, 'Short lines across the cells of a fan'), drops: count('Blue drops', 12, 'Along each of the two long sides'),
    strips: { title: 'Rail', usual: AUTO, list: [[AUTO, 'Auto'], [1, 'One strip'], [2, 'Two strips']] },
    arms: { title: 'Arms of the star', usual: AUTO, list: [[AUTO, 'Auto'], [0, 'Short'], [1, 'Long']] },
  },
  Proportions: { variety: percent('Variety', 0, 100, 100, 'How far the seed may stray from the reference'), lead: percent('Lead', 50, 200), border: percent('Rail width', 50, 200), corner: percent('Corners', 60, 160) },
  Glass: { texture: percent('Texture', 0, 200), field: percent('Middle: solid', 0, 100), ...own },
});
const DAWN = { STILL: 0, RUNS: 1, FAILED: 2 }, PLACES = [['Usual', 'The Sunken Choir'], ['Short', 'Emberwake'], ['Long', 'The road through the drowned forest of the old kings'], ['Cyrillic', 'Затонувший хор, глава 12']];
const LOOK = { BOTH: 0, LIGHT: 1, DARK: 2 }, CUTS = [CUT.CELLS, CUT.TRIANGLES];
const slotControls = (size, { seed, cells = 8, heart = .36, relief = 1, tone = 0, sunk = 0, seam = .6, vivid = 1, texture = 1, facets = 0, grain = 0 }, edge, lead = 100) => ({
  '': {
    view: { title: 'Show', usual: VIEW.ONE, list: [[VIEW.ONE, 'States and colors'], [VIEW.SEEDS, 'Eight seeds']] },
    look: { title: 'Glass', usual: LOOK.BOTH, list: [[LOOK.BOTH, 'Light and dark'], [LOOK.LIGHT, 'Light'], [LOOK.DARK, 'Dark']] },
    seed: { title: 'Seed', usual: seed, seed: true }, size: px('Size', 32, 160, size, 2),
  },
  Panes: {
    cut: { title: 'Cut', usual: 0, list: [[0, 'Cells (Voronoi)'], [1, 'Triangles (Delaunay)']] },
    cells: { title: 'Panes round the middle', min: 3, max: 16, step: 1, usual: cells, unit: '' },
    heart: percent('Middle pane', 10, 60, heart * 100), slant: percent('Stretch along the diagonal', 100, 300, 150), regular: percent('Evenness', 0, 100, 50),
    relief: percent('Difference in tone', 0, 200, relief * 100), tone: { title: 'Lighter or darker', min: -50, max: 50, step: 5, usual: tone * 100, unit: '%' },
  },
  Lead: { lead: percent('Lead', 50, 200, lead), sunk: percent('Lines sunk into the glass', 0, 100, sunk * 100, '0% is lead on the glass, 100% a groove in it, with a dark and a bright side'), seam: percent('Lines between panes', 30, 120, seam * 100), border: percent('Rail width', 0, 200, edge), corner: percent('Cut corners', 0, 200, edge) },
  Glass: { vivid: percent('Color', 0, 150, vivid * 100), texture: percent('Texture', 0, 200, texture * 100), facets: percent('Steps in tone', 0, 200, facets * 100, 'Flat planes within each pane. 0% is a gradual change'), grain: percent('Grain', 0, 200, grain * 100) },
});
/** What the page calls each group of glass in code. */
const PRESETS = { panel: ['MENU_PANEL', MENU_PANEL], option: ['MENU_OPTION', MENU_OPTION], item: ['ITEM_SLOT', ITEM_SLOT], skill: ['SKILL_SLOT', SKILL_SLOT], title: ['TITLE_GLASS', TITLE_GLASS], window: ['DARK_WINDOW', DARK_WINDOW] };
/** The color of the glass behind the title of each window, after the painted ones of the campaign. */
const TITLES = [['Backpack', TITLE_GLASS.tint], ['Character', '#a3202c'], ['Container', '#c98a14'], ['Crafting', '#0f8f8c'], ['Journal', '#3f8a24'], ['Network', '#7d3a94'], ['Shop', '#2f69a8']];
const isSlot = (group) => group === 'item' || group === 'skill';
const CONTROLS = {
  item: { title: 'Item slot', sections: slotControls(50, ITEM_SLOT, 0, 65) },
  skill: { title: 'Skill slot', sections: slotControls(62, SKILL_SLOT, 100) },
  title: { title: 'Title glass', sections: {
    '': { seed: { title: 'Seed', usual: TITLE_GLASS.seed, seed: true }, window: { title: 'Color of', usual: 0, list: TITLES.map(([title], i) => [i, title]) }, width: px('Width', 240, 900, 420), height: px('Height', 40, 160, 60, 2) },
    Panes: { pane: px('Height of a pane', 24, 120, 62, 2), stretch: percent('Width of a pane', 100, 300, 210), loose: percent('Unevenness', 0, 100, 95), bow: percent('Bend of the lines', 0, 15, 5), relief: percent('Difference in tone', 0, 200) },
    Glass: { lead: percent('Lines between panes', 50, 200), vivid: percent('Color', 0, 150), texture: percent('Texture', 0, 200) },
  } },
  window: { title: 'Window', sections: { '': { seed: { title: 'Seed', usual: DARK_WINDOW.seed, seed: true }, lead: percent('Lead', 50, 200), texture: percent('Texture', 0, 200) } } },
  panel: { title: 'Panel', sections: glassControls(px('Width', 240, 1100, 460), px('Height', 240, 1100, 700), { fade: percent('Middle: clear centre', 0, 100, 0) }) },
  option: { title: 'Menu option', sections: glassControls(px('Width', 160, 700, 330), px('Height', 36, 140, 60, 2), { wash: percent('Blue from the sides', 0, 100) }) },
  dawn: { title: 'Loading screen', sections: {
    '': { view: { title: 'Show', usual: DAWN.STILL, list: [[DAWN.STILL, 'Where the slider is'], [DAWN.RUNS, 'From start to end'], [DAWN.FAILED, 'Loading failed']] }, progress: percent('Progress', 0, 100, 40), place: { title: 'Title', usual: 0, list: PLACES.map(([length], i) => [i, length]) } },
    Bar: { bar: { title: 'Seed', usual: BAR_SEED, min: 1, max: 40, step: 1, unit: '' }, pane: px('Length of a pane', 10, 90, 30, 2), loose: percent('Unevenness', 0, 100, 60), slant: percent('Slant of the seams', 0, 300, 110), lead: percent('Lead', 50, 200), texture: percent('Texture', 0, 200) },
  } },
  loading: { title: 'Loading screen', sections: { '': { progress: percent('Progress', 0, 100, 40) } } },
};
const fieldsOf = (group) => Object.assign({}, ...Object.values(CONTROLS[group].sections));

/** The same for a slot. */
function orderSlot(group, v, seed) {
  const fields = fieldsOf(group), { usual } = edgeOf({ width: v.size, height: v.size }), out = { ...PRESETS[group][1], seed };
  if (v.cut) out.cut = CUTS[v.cut];
  if (v.cells !== fields.cells.usual) out.cells = v.cells;
  for (const id of ['heart', 'slant', 'regular', 'relief', 'tone', 'seam', 'sunk', 'vivid', 'texture', 'facets', 'grain']) if (v[id] !== fields[id].usual) out[id] = v[id] / 100;
  for (const id of ['lead', 'border', 'corner']) if (v[id] !== fields[id].usual) out[id] = +(usual[id] * v[id] / 100).toFixed(1);
  if (v.look === LOOK.DARK) out.dark = true;
  return out;
}
/** The same for the glass behind a title. */
function orderTitle(v) {
  const fields = fieldsOf('title'), out = { ...TITLE_GLASS, seed: v.seed, tint: TITLES[v.window][1] };
  if (v.pane !== fields.pane.usual) out.pane = v.pane;
  for (const id of ['stretch', 'loose', 'bow', 'relief', 'vivid', 'texture']) if (v[id] !== fields[id].usual) out[id] = v[id] / 100;
  if (v.lead !== 100) out.lead = +(1.6 * v.lead / 100).toFixed(1);
  return out;
}
/** The same for a window with its title. */
function orderWindow(v) { return { ...DARK_WINDOW, seed: v.seed, ...(v.lead !== 100 && { lead: +(1.9 * v.lead / 100).toFixed(2) }), ...(v.texture !== 100 && { texture: v.texture / 100 }) }; }
/** What the generator is asked for by the values of a group, leaving out whatever is as usual. */
function order(group, v, { seed = v.seed, detail = v.detail } = {}) {
  if (isSlot(group)) return orderSlot(group, v, seed);
  if (group === 'title') return orderTitle(v);
  if (group === 'window') return orderWindow(v);
  const { width, height } = v, { usual } = planGlass({ width, height, detail: detail / 100, ...(v.drops === AUTO ? {} : { drops: v.drops }) }), out = { ...PRESETS[group][1], seed }, fields = fieldsOf(group);
  const share = { variety: v.variety, detail, texture: v.texture, field: v.field, fade: v.fade, wash: v.wash };
  for (const [id, value] of Object.entries(share)) if (value !== undefined && value !== fields[id].usual) out[id] = value / 100;
  for (const id of ['lead', 'border', 'corner']) if (v[id] !== 100) out[id] = +(usual[id] * v[id] / 100).toFixed(1);
  for (const id of ['fan', 'fanSide', 'ties', 'drops', 'strips']) if (v[id] !== AUTO) out[id] = v[id];
  if (v.arms !== AUTO) out.arms = !!v.arms;
  if (v.smooth) out.smooth = true;
  return out;
}

// ---- elements
const sized = (el, v) => { el.style.width = `${v.width}px`; el.style.height = `${v.height}px`; return el; };
const tile = (picture, title) => make('figure', {}, picture, make('figcaption', { textContent: title }));
const html = (text) => { const el = make('div', { className: 'picture' }); el.innerHTML = text; return el; };
const gallery = (stage, tiles) => { stage.append(make('div', { className: 'gallery' }, ...tiles)); return {}; };
/** `update` may not take away an option that a call before has set, so everything that can be left out is named. */
const NOTHING = Object.fromEntries(['variety', 'detail', 'texture', 'field', 'fade', 'lead', 'border', 'corner', 'fan', 'fanSide', 'ties', 'drops', 'strips', 'arms', 'smooth', 'heart', 'slant', 'regular', 'relief', 'tone', 'seam', 'sunk', 'vivid', 'cells', 'pane', 'stretch', 'loose', 'bow', 'facets', 'grain'].map((id) => [id, undefined]));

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

// ---- slots: what stands in them, and a board with every state and color of one kind, once in light glass and once in dark
const PACK = [['healing_potion', 2], ['iron_sword', 1], ['storm_staff', 1], ['iron_mail', 1], ['gold', 24], ['frost_bomb', 3], ['tinderbox', 1], ['flask_water', 1], ['torch', 1], ['bandage', 2], ['wood', 1], ['stone', 1],
  ['iron_ore', 1], ['cloth', 1], ['feather', 1], ['leather', 1], ['raw_meat', 1], ['flask_poison', 1], ['antidote', 1], ['arrows', 12, { coat: 'fire' }], ['dagger', 1, { coat: 'poison' }]], BAR = ['cleave', 'firebolt', 'frost_ray', 'lightning', 'mend', 'acid_splash', 'rain'];
const itemLook = (id) => ({ picture: itemIcon(id), title: ITEMS[id].n, tint: RARITY[rarityOf({ id, q: 1 })].c, star: rarityOf({ id, q: 1 }) === TIER.LEGENDARY });
const skillLook = (id) => { const s = SKILLS[id]; return { picture: skillIcon(id), title: s.n, cost: s.ap, tint: elementColor(s.damageType ?? s.effectType, elementColor('physical')) }; };
const withoutLook = ({ dark, ...options }) => options;
const slotGlass = (group, v) => ({ ...NOTHING, texture: undefined, ...withoutLook(order(group, v)) });
function slotBoard(stage, state, kind) {
  const usual = kind === SLOT.SKILL ? skillLook('firebolt') : itemLook('iron_sword'), extra = kind === SLOT.SKILL ? { key: 1 } : { count: 3 };
  const states = [['Usual', {}], ['Selected', { selected: true }], ['Not available', { off: true }], ...(kind === SLOT.SKILL ? [['Too few AP', { missing: 1 }], ['Cooling down', { wait: 2 }]] : []), ['Empty', { picture: '' }]];
  const colors = kind === SLOT.SKILL ? Object.entries(ELEMENT_COLOR).map(([id, tint]) => [id, { tint }]) : Object.entries(RARITY).map(([id, { n, c }]) => [n, { tint: c, star: id === TIER.LEGENDARY }]);
  const coated = kind === SLOT.ITEM ? [Object.values(COAT).map(({ n, c }) => [n, { ...itemLook('dagger'), tint: RARITY[TIER.RARE].c, count: 1, coat: c }])] : [];
  const slots = [];
  let shown = '';
  const clear = () => { for (const { slot } of slots.splice(0)) slot.dispose(); stage.replaceChildren(); };
  return {
    update() {
      const v = state.values[kind], sign = `${v.view} ${v.look} ${v.view === VIEW.SEEDS && v.seed}`;
      if (sign !== shown) {
        clear(); shown = sign;
        for (const dark of [false, true]) {
          if (v.look === (dark ? LOOK.LIGHT : LOOK.DARK)) continue;
          const rows = v.view === VIEW.SEEDS ? [Array.from({ length: 8 }, (_, i) => [`Seed ${v.seed + i}`, {}, v.seed + i])] : [states, colors, ...coated];
          stage.append(make('div', { className: `slot-board${dark ? ' dark' : ''}` }, ...rows.map((row) => make('div', {}, ...row.map(([title, change, seed]) => {
            const slot = createSlot({ kind, ...usual, ...extra, dark, ...change, pressed: seed === undefined ? undefined : () => state.set(kind, { seed, view: VIEW.ONE }) });
            slots.push({ slot, seed });
            return make('figure', {}, slot.element, make('figcaption', { textContent: title }));
          })))));
        }
      }
      for (const { slot, seed } of slots) { slot.element.style.width = slot.element.style.height = `${v.size}px`; slot.update({ glass: { ...NOTHING, texture: undefined, ...withoutLook(order(kind, v, { seed })) } }); }
    },
    dispose: clear,
  };
}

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
  dawn: {
    title: 'Loading screen', kind: 'Stained glass', groups: ['dawn'], note: 'This page shows it too while it loads. The rail, the lit panes and the gem of the bar are generated glass.',
    mount(stage, state) {
      let screen = null, shown = '', frame = 0;
      const says = (share) => (share < .42 ? 'Loading battle artwork…' : share < .85 ? 'Loading the battlefield…' : share < 1 ? 'Placing combatants…' : 'Battle ready');
      const clear = () => { cancelAnimationFrame(frame); screen?.remove(); };
      return {
        update() {
          const v = state.values.dawn, sign = `${v.view} ${v.place}`, glass = { seed: v.bar, pane: v.pane, loose: v.loose / 100, slant: v.slant / 100, lead: v.lead === 100 ? undefined : .6 * v.lead / 100, texture: v.texture / 100 };
          if (sign !== shown) {
            clear(); shown = sign;
            screen = createDawnScreen({ title: PLACES[v.place][1], parent: stage, glass });
            if (v.view === DAWN.FAILED) screen.fail('This could not be loaded. Check the connection, then try again.', () => state.set('dawn', { view: DAWN.RUNS }));
            if (v.view === DAWN.RUNS) {
              const start = performance.now(), run = (now) => { const share = (now - start) % 8000 / 7000; screen.show(share, says(share)); frame = requestAnimationFrame(run); };
              frame = requestAnimationFrame(run);
            }
          } else screen.glass(glass);
          if (v.view === DAWN.STILL) screen.show(v.progress / 100, says(v.progress / 100));
        },
        dispose: clear,
      };
    },
  },
  backpack: {
    title: 'Backpack', kind: 'Stained glass', groups: ['window', 'item'], note: 'The same backpack in dark glass and in light glass. It has the kinds, search and order of the one in the game. Drag items to swap them. The last pair holds more than four rows and scrolls.',
    mount(stage, state) {
      const ownerOf = (list) => ({ inv: list.map(([id, q, d]) => ({ id, q, d })), eq: {}, stats: {} }), packs = [];
      const add = (owner, dark, title) => {
        const open = make('button', { type: 'button', className: 'glass-reopen', textContent: 'Open the backpack', hidden: true, onclick: () => show(true) });
        const pack = createBackpack({ owner, dark, closed: () => show(false), send({ type, from, to }) {
          if (type !== 'swap') return false;
          [owner.inv[from], owner.inv[to]] = [owner.inv[to], owner.inv[from]];
          for (const other of packs) if (other.pack !== pack && other.owner === owner) other.pack.refresh();
          return true;
        } });
        const show = (on) => { pack.element.hidden = !on; open.hidden = on; (on ? pack.element.querySelector('.glass-close') : open).focus(); };
        const figure = make('figure', {}, make('figcaption', { textContent: title }), pack.element, open);
        packs.push({ pack, dark, figure, owner });
        return figure;
      };
      const some = ownerOf(PACK), many = ownerOf([...PACK, ...PACK, ...PACK].slice(0, 58));
      stage.append(make('div', { className: 'both-looks packs' }, add(some, true, 'Dark glass'), add(some, false, 'Light glass'), add(many, true, 'Dark glass, more than fits'), add(many, false, 'Light glass, more than fits')));
      return {
        update() {
          const { window: frame, item } = state.values, { dark: _, ...glass } = order('window', frame);
          for (const { pack, dark, figure } of packs) { figure.hidden = item.look === (dark ? LOOK.LIGHT : LOOK.DARK); pack.update({ slots: slotGlass('item', item), frame: { ...NOTHING, ...glass }, size: item.size }); }
        },
        dispose() { for (const { pack } of packs) pack.dispose(); },
      };
    },
  },
  close: {
    title: 'Close button', kind: 'Stained glass', groups: ['window'], note: 'The round button on the corner of a window, made of the same glass and lead as its frame. Above in its size, below four times as large.',
    mount(stage, state) {
      const parts = [true, false].map((dark) => {
        const button = createCloseButton({ dark }), large = make('div', { className: 'close-large' }), figure = make('figure', {}, make('figcaption', { textContent: dark ? 'Dark glass' : 'Light glass' }), button.element, large);
        return { dark, button, large, figure };
      });
      stage.append(make('div', { className: 'both-looks packs' }, ...parts.map(({ figure }) => figure)));
      return {
        update() {
          const { dark: _, ...glass } = order('window', state.values.window);
          for (const { dark, button, large } of parts) {
            button.update({ ...NOTHING, ...glass });
            const canvas = glassCanvas({ ...glass, dark, close: true, width: 40, height: 40, ratio: 8 });
            large.replaceChildren(canvas);
          }
        },
        dispose() { for (const { button } of parts) button.dispose(); },
      };
    },
  },
  controls: {
    title: 'Controls in a window', kind: 'Stained glass', groups: ['window'], note: 'A field for the search, a list that opens, and a choice of one from several. They are of the glass and lead of the window, and what is chosen, open or typed in glows like a chosen slot.',
    mount(stage, state) {
      const parts = [], ORDER = ['Slot order', 'Name', 'Quantity'].map((text) => ({ id: text, text }));
      const figures = [true, false].map((dark) => {
        const field = make('div', {}, make('input', { type: 'search', placeholder: 'Search the backpack…', ariaLabel: 'Search' })), kinds = ['All', 'Equipment', 'Materials'].map((textContent, i) => make('button', { type: 'button', textContent, ariaPressed: String(!i) }));
        const menu = createDropMenu({ dark, label: 'Sort items', icon: '<path d="M4 6h11M4 10h8M4 14h5M17 7v11m-3-3 3 3 3-3"/>', options: ORDER, value: 'Slot order' });
        for (const kind of kinds) kind.onclick = () => { for (const one of kinds) one.ariaPressed = String(one === kind); };
        parts.push(menu, dressField(field, { dark }), ...kinds.map((kind) => dressPlate(kind, { dark })));
        return make('figure', {}, make('figcaption', { textContent: dark ? 'Dark glass' : 'Light glass' }), make('div', { className: `glass-window controls${dark ? ' dark' : ''}` }, field, menu.element, make('div', { className: 'kinds' }, ...kinds)));
      });
      stage.append(make('div', { className: 'both-looks packs' }, ...figures));
      return { update() { const { dark: _, ...glass } = order('window', state.values.window); for (const part of parts) part.update({ ...NOTHING, ...glass }); }, dispose() { for (const part of parts) part.dispose(); } };
    },
  },
  skillbar: {
    title: 'Skill bar', kind: 'Stained glass', groups: ['skill'], note: 'The same bar in dark glass and in light glass. Skill 4 is cooling down, and skill 6 costs more AP than there are.',
    mount(stage, state) {
      const bars = [true, false].map((dark) => {
        const slots = [], bar = make('div', { className: 'bar' });
        const add = (look) => { const slot = createSlot({ kind: SLOT.SKILL, dark, ...look, pressed: () => { for (const other of slots) other.update({ selected: other === slot }); } }); slots.push(slot); bar.append(slot.element); };
        BAR.forEach((id, i) => add({ ...skillLook(id), key: i + 1, selected: i === 1, wait: i === 3 ? 2 : 0, missing: i === 5 ? 1 : 0 }));
        add({});
        return { dark, slots, figure: make('figure', {}, make('figcaption', { textContent: dark ? 'Dark glass' : 'Light glass' }), bar) };
      });
      stage.append(make('div', { className: 'both-looks' }, ...bars.map(({ figure }) => figure)));
      return {
        update() {
          const { skill } = state.values;
          for (const { dark, slots, figure } of bars) {
            figure.hidden = skill.look === (dark ? LOOK.LIGHT : LOOK.DARK);
            for (const slot of slots) { slot.element.style.width = slot.element.style.height = `${skill.size}px`; slot.update({ glass: slotGlass('skill', skill) }); }
          }
        },
        dispose() { for (const { slots } of bars) for (const slot of slots) slot.dispose(); },
      };
    },
  },
  title: {
    title: 'Title of a window', kind: 'Stained glass', groups: ['title'], note: 'Above as it stands in a window, dim and fading to the left. Below the glass by itself.',
    mount(stage, state) {
      const name = make('span'), header = make('header', {}, name), sheet = make('div', { className: 'title-sheet' }), both = [header, sheet];
      stage.append(make('div', { className: 'title-parts' }, make('section', { className: 'smoked-window' }, header), sheet));
      let dressed = null;
      return {
        update() {
          const v = state.values.title;
          name.textContent = TITLES[v.window][0];
          for (const el of both) sized(el, v);
          if (dressed) for (const glass of dressed) glass.update({ ...NOTHING, ...orderTitle(v) });
          else dressed = both.map((el) => dressInGlass(el, orderTitle(v)));
        },
        dispose() { for (const glass of dressed || []) glass.dispose(); },
      };
    },
  },
  item: { title: 'Item slot', kind: 'Stained glass', groups: ['item'], note: 'The glass has the color of the rarity. Legendary items have a star, and a coating shines from the lower edge.', mount: (stage, state) => slotBoard(stage, state, SLOT.ITEM) },
  skill: { title: 'Skill slot', kind: 'Stained glass', groups: ['skill'], note: 'The glass has the color of the element.', mount: (stage, state) => slotBoard(stage, state, SLOT.SKILL) },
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
        const own = Object.entries(order(group, values[group])).filter(([id, value]) => id === 'seed' || value !== PRESETS[group][1][id]).map(([id, value]) => `${id}: ${typeof value === 'string' ? `'${value}'` : value}`);
        code.textContent = `dressInGlass(element, {\n  ...${PRESETS[group][0]},\n  ${own.join(',\n  ')},\n});`;
      });
      box.append(make('h3', { textContent: 'In code' }), code);
    }
    return box;
  }
  async function save(group) {
    const v = values[group], { width = v.size ?? 558, height = v.size ?? 400, seed } = v, blob = await new Promise((done) => glassCanvas({ ...order(group, values[group]), width, height, ratio: 2 }).toBlob(done));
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
