// The elements of the interface one by one, for ui-components.html: what one can choose from, how each is put on the stage, and its controls.
// To add an element, add it to ELEMENTS. If it has numbers to turn, give it a group of CONTROLS.
import { CUT, DAMAGE, TIER } from '../../data/enums.js';
import { DARK_WINDOW, ITEM_SLOT, MENU_OPTION, MENU_PANEL, SKILL_SLOT, TITLE_GLASS } from '../../data/glass.js';
import { COAT, ITEMS, RARITY, rarityOf } from '../../data/items.js';
import { mulberry32 } from '../../rng.js';
import { ELEMENT_COLOR, elementColor } from '../../gameplay/elements.js';
import { SKILLS } from '../../gameplay/skills.js';
import { createComponent } from '../components.js';
import { optionButton } from '../main-menu.js';
import { BAR_SEED } from '../dawn-screen.js';
import { createDropMenu, dressField, dressPlate } from '../glass-plate.js';
import { dressInGlass, glassCanvas } from '../glass/glass.js';
import { planGlass } from '../glass/plan.js';
import { edgeOf } from '../glass/tile.js';
import { itemArt, itemPicture } from '../item-art.js';
import { createPicture, createView, wrap } from '../../platform/view.js';
import { ELEMENT, EVENT } from '../../platform/enums.js';
import { canvasBlob } from '../../platform/canvas.js';
import { pageAddress, pixelRatio, showAddress } from '../../platform/page.js';
import { delayed, everyFrame, now } from '../../platform/time.js';
import { skillArt, skillPicture } from '../skill-art.js';
import { SLOT } from '../slot.js';
import { pointerEditor } from './pointer-editor.js';
import { COMPONENT, MARK } from '../enums.js';
import { ACTION } from '../../gameplay/enums.js';
import { download } from '../tools/download.js';

// ---- controls: a title, then the range, the step and the usual value, and a unit; or a list of choices, or a box to tick. All values are numbers, 1 for a ticked box.
const AUTO = -1;
const px = (title, min, max, usual, step = 10) => ({ title, min, max, step, usual, unit: ' px' });
const percent = (title, min, max, usual = 100, hint = '') => ({ title, min, max, step: 5, usual, unit: '%', hint });
/** How many of something. The leftmost place leaves it to the amount of lines. */
const count = (title, max, hint) => ({ title, min: AUTO, max, step: 1, usual: AUTO, unit: '', hint });
/** Every picture that the elements show, for the page to load ahead. */
export const pictures = () => [...Object.keys(ITEMS).map(itemPicture).filter(Boolean), ...Object.keys(SKILLS).map(skillPicture)];

const VIEW = { ONE: 0, LINES: 1, SEEDS: 2 };
/** The sliders start at what js/data/glass.js says, so that the page shows what the game does. */
const share = (title, min, max, value, hint) => percent(title, min, max, Math.round(value * 100), hint);
const glassControls = (preset, width, height, own) => ({
  '': {
    view: { title: 'Show', usual: VIEW.ONE, list: [[VIEW.ONE, 'This one'], [VIEW.LINES, 'Six amounts of lines'], [VIEW.SEEDS, 'Eight seeds']] },
    seed: { title: 'Seed', usual: preset.seed, seed: true }, width, height,
  },
  Lines: {
    detail: share('Amount of lines', 0, 200, preset.detail, '0% is the frame, the arches and the stars alone. The sliders below set one kind of line by itself'),
    smooth: { title: 'Curves flow into straight lines', usual: +preset.smooth, tick: true, hint: 'Without it, the arches cross the straight lines at an angle, as in the reference' },
    fan: count('Fan, short side', 8, 'Lines from each corner knot to the side with the star'), fanSide: count('Fan, long side', 6, 'Lines from each corner knot to the side without a star'),
    ties: count('Ties', 4, 'Short lines across the cells of a fan'), drops: count('Blue drops', 12, 'Along each of the two long sides'),
    strips: { title: 'Rail', usual: AUTO, list: [[AUTO, 'Auto'], [1, 'One strip'], [2, 'Two strips']] },
    arms: { title: 'Arms of the star', usual: AUTO, list: [[AUTO, 'Auto'], [0, 'Short'], [1, 'Long']] },
  },
  Proportions: { variety: share('Variety', 0, 100, preset.variety, 'How far the seed may stray from the reference'), lead: percent('Lead', 50, 200), border: percent('Rail width', 50, 200), corner: percent('Corners', 60, 160) },
  Glass: { texture: share('Texture', 0, 200, preset.texture), field: share('Middle: solid', 0, 100, preset.field), ...own },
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
  panel: { title: 'Panel', sections: glassControls(MENU_PANEL, px('Width', 240, 1100, 460), px('Height', 240, 1100, 700), { fade: share('Middle: clear centre', 0, 100, MENU_PANEL.fade) }) },
  option: { title: 'Menu option', sections: glassControls(MENU_OPTION, px('Width', 160, 700, 330), px('Height', 36, 140, 60, 2), { wash: share('Blue from the sides', 0, 100, MENU_OPTION.wash) }) },
  dawn: { title: 'Loading screen', sections: {
    '': { view: { title: 'Show', usual: DAWN.STILL, list: [[DAWN.STILL, 'Where the slider is'], [DAWN.RUNS, 'From start to end'], [DAWN.FAILED, 'Loading failed']] }, progress: percent('Progress', 0, 100, 40), place: { title: 'Title', usual: 0, list: PLACES.map(([length], i) => [i, length]) } },
    Bar: { bar: { title: 'Seed', usual: BAR_SEED, min: 1, max: 40, step: 1, unit: '' }, pane: px('Length of a pane', 10, 90, 30, 2), loose: percent('Unevenness', 0, 100, 60), slant: percent('Slant of the seams', 0, 300, 110), lead: percent('Lead', 50, 200), texture: percent('Texture', 0, 200) },
  } },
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
  const shares = { variety: v.variety, detail, texture: v.texture, field: v.field, fade: v.fade, wash: v.wash };
  for (const [id, value] of Object.entries(shares)) if (value !== undefined && value !== fields[id].usual) out[id] = value / 100;
  for (const id of ['lead', 'border', 'corner']) if (v[id] !== 100) out[id] = +(usual[id] * v[id] / 100).toFixed(1);
  for (const id of ['fan', 'fanSide', 'ties', 'drops', 'strips']) if (v[id] !== AUTO) out[id] = v[id];
  if (v.arms !== AUTO) out.arms = !!v.arms;
  if (!!v.smooth !== !!fields.smooth.usual) out.smooth = !!v.smooth;
  return out;
}

// ---- elements
/** Short ways to the views of this page. */
const box = (classes, ...children) => createView(ELEMENT.BOX, { classes }, ...children);
const heading = (text) => createView(ELEMENT.HEADING, { text });
const caption = (text) => createView(ELEMENT.CAPTION, { text });
const figure = (...children) => createView(ELEMENT.FIGURE, {}, ...children);
function button(text, press, props = {}, ...children) {
  const view = createView(ELEMENT.BUTTON, { text, ...props }, ...children);
  if (press) view.onPress(press);
  return view;
}
const sized = (view, v) => view.setStyle('width', `${v.width}px`).setStyle('height', `${v.height}px`);
const tile = (picture, title) => figure(box('picture', createPicture(picture)), caption(title));
const gallery = (stage, tiles) => { stage.add(box('gallery', ...tiles)); return {}; };
/** `update` may not take away an option that a call before has set, so everything that can be left out is named. */
const NOTHING = Object.fromEntries(['variety', 'detail', 'texture', 'field', 'fade', 'lead', 'border', 'corner', 'fan', 'fanSide', 'ties', 'drops', 'strips', 'arms', 'smooth', 'heart', 'slant', 'regular', 'relief', 'tone', 'seam', 'sunk', 'vivid', 'cells', 'pane', 'stretch', 'loose', 'bow', 'facets', 'grain'].map((id) => [id, undefined]));

/** One kind of frame: by itself as `alone()` builds it, or many small ones to pick from. */
function frames(stage, group, state, alone) {
  let shown = null, dressed = [];
  const clear = () => { for (const { frame } of dressed) frame.dispose(); dressed = []; stage.clear(); };
  const api = {
    update() {
      const v = state.values[group];
      if (v.view !== shown) {
        clear(); shown = v.view;
        const add = (el, change) => dressed.push({ el, change, frame: null });
        if (shown === VIEW.ONE) alone(stage, add);
        else {
          const list = shown === VIEW.LINES ? [0, 25, 50, 100, 150, 200].map((detail) => ({ detail })) : Array.from({ length: 8 }, (_, i) => ({ seed: v.seed + i }));
          stage.add(box(`choices ${group}`, ...list.map((change) => {
            const el = box(''), title = change.detail === undefined ? `Seed ${change.seed}` : `${change.detail}%`;
            add(el, change);
            return button(undefined, () => state.set(group, { ...change, view: VIEW.ONE }), { title: `Take ${title.toLowerCase()}` }, createView(ELEMENT.TEXT, { classes: 'shrunk' }, el), title);
          })));
        }
      }
      for (const one of dressed) {
        const small = shown !== VIEW.ONE, scale = small ? Math.min(1, group === 'panel' ? 210 / v.width : 330 / v.width, 320 / v.height) : 1;
        sized(one.el, v);
        if (small) { one.el.setStyle('transform', `scale(${scale})`); sized(one.el.parent(), { width: v.width * scale, height: v.height * scale }); }
        const options = { ...NOTHING, ...order(group, v, one.change), ratio: small ? scale * Math.min(2, pixelRatio()) : undefined };
        if (one.frame) one.frame.update(options); else one.frame = dressInGlass(one.el, options);
      }
    },
    dispose: clear,
  };
  return api;
}

// ---- slots: what stands in them, and a board with every state and color of one kind, once in light glass and once in dark
const PACK = [['healing_potion', 2], ['iron_sword', 1], ['storm_staff', 1], ['iron_mail', 1], ['gold', 24], ['frost_bomb', 3], ['tinderbox', 1], ['flask_water', 1], ['torch', 1], ['bandage', 2], ['wood', 1], ['stone', 1],
  ['iron_ore', 1], ['cloth', 1], ['feather', 1], ['leather', 1], ['raw_meat', 1], ['flask_poison', 1], ['antidote', 1], ['arrows', 12, { coat: 'fire' }], ['dagger', 1, { coat: 'poison' }]], BAR = ['cleave', 'firebolt', 'frost_ray', 'lightning', 'mend', 'acid_splash', 'rain'];
const itemLook = (id) => ({ picture: itemArt(id), title: ITEMS[id].n, tint: RARITY[rarityOf({ id, q: 1 })].c, star: rarityOf({ id, q: 1 }) === TIER.LEGENDARY });
const skillLook = (id) => { const s = SKILLS[id]; return { picture: skillArt(id), title: s.n, cost: s.ap, tint: elementColor(s.damageType ?? s.effectType, elementColor(DAMAGE.PHYSICAL)) }; };
const withoutLook = ({ dark, ...options }) => options;
const slotGlass = (group, v) => ({ ...NOTHING, texture: undefined, ...withoutLook(order(group, v)) });
function slotBoard(stage, state, kind) {
  const usual = kind === SLOT.SKILL ? skillLook('firebolt') : itemLook('iron_sword'), extra = kind === SLOT.SKILL ? { key: 1 } : { count: 3 };
  const states = [['Usual', {}], ['Selected', { selected: true }], ['Not available', { off: true }], ...(kind === SLOT.SKILL ? [['Too few AP', { missing: 1 }], ['Cooling down', { wait: 2 }]] : []), ['Empty', { picture: '' }]];
  const colors = kind === SLOT.SKILL ? Object.entries(ELEMENT_COLOR).map(([id, tint]) => [id, { tint }]) : Object.entries(RARITY).map(([id, { n, c }]) => [n, { tint: c, star: id === TIER.LEGENDARY }]);
  const coated = kind === SLOT.ITEM ? [Object.values(COAT).map(({ n, c }) => [n, { ...itemLook('dagger'), tint: RARITY[TIER.RARE].c, count: 1, coat: c }])] : [];
  const slots = [];
  let shown = '';
  const clear = () => { for (const { slot } of slots.splice(0)) slot.dispose(); stage.clear(); };
  return {
    update() {
      const v = state.values[kind], sign = `${v.view} ${v.look} ${v.view === VIEW.SEEDS && v.seed}`;
      if (sign !== shown) {
        clear(); shown = sign;
        for (const dark of [false, true]) {
          if (v.look === (dark ? LOOK.LIGHT : LOOK.DARK)) continue;
          const rows = v.view === VIEW.SEEDS ? [Array.from({ length: 8 }, (_, i) => [`Seed ${v.seed + i}`, {}, v.seed + i])] : [states, colors, ...coated];
          stage.add(box(`slot-board${dark ? ' dark' : ''}`, ...rows.map((row) => box('', ...row.map(([title, change, seed]) => {
            const slot = createComponent(COMPONENT.SLOT, { kind, ...usual, ...extra, dark, ...change, pressed: seed === undefined ? undefined : () => state.set(kind, { seed, view: VIEW.ONE }) });
            slots.push({ slot, seed });
            return figure(slot.view, caption(title));
          })))));
        }
      }
      for (const { slot, seed } of slots) { slot.view.setStyle('width', `${v.size}px`).setStyle('height', `${v.size}px`); slot.update({ glass: { ...NOTHING, texture: undefined, ...withoutLook(order(kind, v, { seed })) } }); }
    },
    dispose: clear,
  };
}

/** `groups` names the controls of an element. `mount(stage, state)` may return { update(), dispose() }; the stage is emptied afterwards. */
export const ELEMENTS = {
  minimap: {
    title: 'Minimap', kind: 'HUD', note: 'A made-up land with one mark of each kind. A press shows the cell.',
    mount(stage) {
      const colors = ['#3f6b3a', '#5a7f3e', '#7d6a48', '#2f5e78'], random = mulberry32(7), land = Array.from({ length: 60 * 60 }, () => colors[Math.floor(random() * colors.length)]);
      const said = caption('Press the map');
      const map = createComponent(COMPONENT.MINIMAP, { pressed: ({ x, y }) => { said.setText(`Cell ${x}, ${y}`); } });
      map.map({ width: 60, height: 60, row: Math.sqrt(3) / 2, color: (i) => land[i] });
      map.show({ focus: { x: 30, y: 30 }, camera: { x: 30, y: 30, rx: 8, ry: 9 }, marks: Object.values(MARK).map((kind, i) => ({ x: 20 + (i % 5) * 5, y: 24 + Math.floor(i / 5) * 12, kind, color: kind === MARK.PLAYER || kind === MARK.SELF ? '#4f9dff' : '' })) });
      stage.add(figure(said, box('mm-show', map.view)));
      return { update() {}, dispose() {} };
    },
  },
  menu: {
    title: 'Main menu', kind: 'Stained glass', groups: ['panel', 'option'], note: 'The panel and the frame of the selected option together. Point at an option, or use the arrow keys.',
    mount(stage, state) {
      let menu = null;
      return {
        update() {
          const { panel, option } = state.values;
          menu ??= createComponent(COMPONENT.MAIN_MENU, {
            options: ['New campaign', 'Continue campaign', 'Settings'].map((title, i) => ({ id: `sample-${i}`, title })),
            join: { label: 'Join a friend’s campaign', placeholder: 'Room code', button: 'Join' },
            panel: order('panel', panel), option: order('option', option),
          });
          if (!menu.view.isInPage()) stage.add(menu.view);
          for (const one of menu.buttons) sized(one, option);
          menu.update({ ...NOTHING, ...order('panel', panel) }, { ...NOTHING, ...order('option', option) });
        },
        dispose() { menu?.dispose(); },
      };
    },
  },
  panel: {
    title: 'Panel', kind: 'Stained glass', groups: ['panel'], note: 'The background of a menu or a window.',
    mount: (stage, state) => frames(stage, 'panel', state, (into, add) => { const el = box(''); into.add(el); add(el); }),
  },
  option: {
    title: 'Menu option', kind: 'Stained glass', groups: ['option'], note: 'Only the selected option has a frame.',
    mount: (stage, state) => frames(stage, 'option', state, (into, add) => {
      const states = [['Selected', { current: true }], ['Not selected', {}], ['Not available', { disabled: true }]];
      into.add(box('states', ...states.map(([title, props]) => { const b = optionButton('Continue', props); add(b); return box('', createView(ELEMENT.NOTE, { text: title }), b); })));
    }),
  },
  dawn: {
    title: 'Loading screen', kind: 'Stained glass', groups: ['dawn'], note: 'The campaign and the playgrounds show it while they load, and so does this page. The rail, the lit panes and the gem of the bar are generated glass.',
    mount(stage, state) {
      let screen = null, shown = '', stop = null;
      const says = (share) => (share < .42 ? 'Loading battle artwork…' : share < .85 ? 'Loading the battlefield…' : share < 1 ? 'Placing combatants…' : 'Battle ready');
      const clear = () => { stop?.(); screen?.remove(); };
      return {
        update() {
          const v = state.values.dawn, sign = `${v.view} ${v.place}`, glass = { seed: v.bar, pane: v.pane, loose: v.loose / 100, slant: v.slant / 100, lead: v.lead === 100 ? undefined : .6 * v.lead / 100, texture: v.texture / 100 };
          if (sign !== shown) {
            clear(); shown = sign;
            screen = createComponent(COMPONENT.LOADING_SCREEN, { title: PLACES[v.place][1], parent: stage, glass });
            if (v.view === DAWN.FAILED) screen.fail('This could not be loaded. Check the connection, then try again.', () => state.set('dawn', { view: DAWN.RUNS }));
            if (v.view === DAWN.RUNS) {
              const start = now();
              stop = everyFrame((time) => { const share = (time - start) % 8000 / 7000; screen.show(share, says(share)); });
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
        const open = button('Open the backpack', () => show(true), { classes: 'glass-reopen', hidden: true });
        const pack = createComponent(COMPONENT.BACKPACK, { owner, dark, closed: () => show(false), send({ type, from, to }) {
          if (type !== ACTION.SWAP) return false;
          [owner.inv[from], owner.inv[to]] = [owner.inv[to], owner.inv[from]];
          for (const other of packs) if (other.pack !== pack && other.owner === owner) other.pack.refresh();
          return true;
        } });
        const show = (on) => { pack.view.set({ hidden: !on }); open.set({ hidden: on }); (on ? pack.view.firstWithClass('glass-close') : open).focus(); };
        const own = figure(caption(title), pack.view, open);
        packs.push({ pack, dark, figure: own, owner });
        return own;
      };
      const some = ownerOf(PACK), many = ownerOf([...PACK, ...PACK, ...PACK].slice(0, 58));
      stage.add(box('both-looks packs', add(some, true, 'Dark glass'), add(some, false, 'Light glass'), add(many, true, 'Dark glass, more than fits'), add(many, false, 'Light glass, more than fits')));
      return {
        update() {
          const { window: frame, item } = state.values, { dark: _, ...glass } = order('window', frame);
          for (const { pack, dark, figure: own } of packs) { own.set({ hidden: item.look === (dark ? LOOK.LIGHT : LOOK.DARK) }); pack.update({ slots: slotGlass('item', item), frame: { ...NOTHING, ...glass }, size: item.size }); }
        },
        dispose() { for (const { pack } of packs) pack.dispose(); },
      };
    },
  },
  close: {
    title: 'Close button', kind: 'Stained glass', groups: ['window'], note: 'The round button on the corner of a window, made of the same glass and lead as its frame. Above in its size, below four times as large.',
    mount(stage, state) {
      const parts = [true, false].map((dark) => {
        const close = createComponent(COMPONENT.CLOSE_BUTTON, { dark }), large = box('close-large');
        return { dark, close, large, figure: figure(caption(dark ? 'Dark glass' : 'Light glass'), close.view, large) };
      });
      stage.add(box('both-looks packs', ...parts.map((part) => part.figure)));
      return {
        update() {
          const { dark: _, ...glass } = order('window', state.values.window);
          for (const { dark, close, large } of parts) {
            close.update({ ...NOTHING, ...glass });
            large.clear().add(glassCanvas({ ...glass, dark, close: true, width: 40, height: 40, ratio: 8 }));
          }
        },
        dispose() { for (const { close } of parts) close.dispose(); },
      };
    },
  },
  controls: {
    title: 'Controls in a window', kind: 'Stained glass', groups: ['window'], note: 'A field for the search, a list that opens, and a choice of one from several. They are of the glass and lead of the window, and what is chosen, open or typed in glows like a chosen slot.',
    mount(stage, state) {
      const parts = [], ORDER = ['Slot order', 'Name', 'Quantity'].map((text) => ({ id: text, text }));
      const figures = [true, false].map((dark) => {
        const field = box('', createView(ELEMENT.SEARCH_FIELD, { placeholder: 'Search the backpack…', label: 'Search' })), kinds = ['All', 'Equipment', 'Materials'].map((text, i) => button(text, null, { pressed: !i }));
        const menu = createDropMenu({ dark, label: 'Sort items', icon: '<path d="M4 6h11M4 10h8M4 14h5M17 7v11m-3-3 3 3 3-3"/>', options: ORDER, value: 'Slot order' });
        for (const kind of kinds) kind.onPress(() => { for (const one of kinds) one.set({ pressed: one === kind }); });
        parts.push(menu, dressField(field, { dark }), ...kinds.map((kind) => dressPlate(kind, { dark })));
        return figure(caption(dark ? 'Dark glass' : 'Light glass'), box(`glass-window controls${dark ? ' dark' : ''}`, field, menu.view, box('kinds', ...kinds)));
      });
      stage.add(box('both-looks packs', ...figures));
      return { update() { const { dark: _, ...glass } = order('window', state.values.window); for (const part of parts) part.update({ ...NOTHING, ...glass }); }, dispose() { for (const part of parts) part.dispose(); } };
    },
  },
  skillbar: {
    title: 'Skill bar', kind: 'Stained glass', groups: ['skill'], note: 'The same bar in dark glass and in light glass. Skill 4 is cooling down, and skill 6 costs more AP than there are.',
    mount(stage, state) {
      const bars = [true, false].map((dark) => {
        const bar = createComponent(COMPONENT.SKILL_BAR, { dark, size: BAR.length + 1 });
        let chosen = 1;
        const show = () => bar.show(BAR.map((id, i) => ({ ...skillLook(id), key: i + 1, selected: i === chosen, wait: i === 3 ? 2 : 0, missing: i === 5 ? 1 : 0, pressed: () => { chosen = i; show(); } })));
        show();
        return { dark, bar, figure: figure(caption(dark ? 'Dark glass' : 'Light glass'), bar.view) };
      });
      stage.add(box('both-looks', ...bars.map((one) => one.figure)));
      return {
        update() {
          const { skill } = state.values;
          for (const { dark, bar, figure: own } of bars) {
            own.set({ hidden: skill.look === (dark ? LOOK.LIGHT : LOOK.DARK) });
            bar.glass(slotGlass('skill', skill), skill.size);
          }
        },
        dispose() { for (const { bar } of bars) bar.dispose(); },
      };
    },
  },
  title: {
    title: 'Title of a window', kind: 'Stained glass', groups: ['title'], note: 'Above as it stands in a window, dim and fading to the left. Below the glass by itself.',
    mount(stage, state) {
      const name = createView(ELEMENT.TEXT), header = createView(ELEMENT.HEADER, {}, name), sheet = box('title-sheet'), both = [header, sheet];
      stage.add(box('title-parts', createView(ELEMENT.SECTION, { classes: 'smoked-window' }, header), sheet));
      let dressed = null;
      return {
        update() {
          const v = state.values.title;
          name.setText(TITLES[v.window][0]);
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
    mount(stage) { stage.add(button('Open the window', () => { settingsWindow ??= createComponent(COMPONENT.SETTINGS); settingsWindow.open(); })); },
  },
  items: { title: 'Item pictures', kind: 'In the game now', mount: (stage) => gallery(stage, Object.entries(ITEMS).filter(([id]) => itemArt(id)).map(([id, item]) => tile(itemArt(id), item.n || id))) },
  skills: { title: 'Skill pictures', kind: 'In the game now', mount: (stage) => gallery(stage, Object.entries(SKILLS).map(([id, skill]) => tile(skillArt(id), skill.n || id))) },
  pointers: {
    title: 'Pointers', kind: 'In the game now', editor: true, note: 'Point at a card to try it, click it to change its sign.',
    mount: (stage, state, panel) => pointerEditor(stage, panel),
  },
};
let settingsWindow = null;

/** The page: `list` gets the selector, `stage` the element, `panel` its controls, `note` a word about it. The address keeps every choice. */
export function mountComponents(page) {
  const list = wrap(page.list), stage = wrap(page.stage), panel = wrap(page.panel), note = wrap(page.note);
  const query = new URL(pageAddress()).searchParams, values = {};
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
  let current = '', live = null, says = [];
  const soon = delayed(() => refresh());
  const state = { values, set(group, change) { Object.assign(values[group], change); refresh(); } };

  function remember() {
    const url = new URL(pageAddress());
    url.searchParams.set('show', current);
    for (const group of Object.keys(CONTROLS)) {
      const words = Object.entries(usualOf(group)).filter(([id, usual]) => values[group][id] !== usual).map(([id]) => id + values[group][id]);
      if (words.length) url.searchParams.set(group, words.join('-')); else url.searchParams.delete(group);
    }
    showAddress(url.href);
  }
  function refresh() { soon.cancel(); for (const say of says) say(); live?.update?.(); remember(); }
  const later = () => { for (const say of says) say(); soon.in(60); };

  /** One control. Counts also say how many of the lines have found room. */
  function control(group, id, f) {
    const v = values[group], key = `${group}-${id}`;
    const input = f.list ? createView(ELEMENT.SELECT, { id: key, options: f.list })
      : f.tick ? createView(ELEMENT.CHECKBOX, { id: key })
      : f.seed ? createView(ELEMENT.NUMBER_FIELD, { id: key, min: 0, max: 2 ** 32 - 1, required: true })
      : createView(ELEMENT.RANGE, { id: key, min: f.min, max: f.max, step: f.step });
    const output = f.list || f.seed || f.tick ? null : createView(ELEMENT.OUTPUT, { forId: key });
    says.push(() => {
      if (f.tick) input.set({ on: !!v[id] });
      else if (!input.hasFocus() || !f.seed) input.set({ value: v[id] });
      if (!output) return;
      if (f.min !== AUTO) { output.set({ value: v[id] + f.unit }); return; }
      const there = planGlass({ width: v.width, height: v.height, ...order(group, v) }).counts[id];
      output.set({ value: v[id] === AUTO ? `Auto: ${there}` : there < v[id] ? `${v[id]}, room for ${there}` : String(v[id]) });
    });
    if (f.list) input.listen(EVENT.CHANGE, () => { v[id] = +input.value; refresh(); });
    else if (f.tick) input.listen(EVENT.CHANGE, () => { v[id] = +input.on; refresh(); });
    else input.listen(EVENT.INPUT, () => { if (input.valid) { v[id] = input.number; later(); } });
    return createView(ELEMENT.LABEL, { title: f.hint || '' }, f.title, output, input);
  }
  function controls(group, alone) {
    const { title, sections } = CONTROLS[group], sheet = createView(ELEMENT.DETAILS, { open: alone || group === 'panel' }, createView(ELEMENT.SUMMARY, { text: title }));
    for (const [name, fields] of Object.entries(sections)) {
      if (name) sheet.add(heading(name));
      for (const [id, f] of Object.entries(fields)) if (alone || id !== 'view') sheet.add(control(group, id, f));
    }
    const buttons = box('buttons');
    if (fieldsOf(group).seed) {
      buttons.add(button('Another seed', () => state.set(group, { seed: Math.floor(mulberry32(values[group].seed + 1)() * 1e5) })), button('Save as PNG', () => save(group)));
    }
    buttons.add(button('Reset', () => state.set(group, usualOf(group))));
    sheet.add(buttons);
    if (fieldsOf(group).seed) {
      const code = createView(ELEMENT.PRE);
      says.push(() => {
        const own = Object.entries(order(group, values[group])).filter(([id, value]) => id === 'seed' || value !== PRESETS[group][1][id]).map(([id, value]) => `${id}: ${typeof value === 'string' ? `'${value}'` : value}`);
        code.setText(`dressInGlass(element, {\n  ...${PRESETS[group][0]},\n  ${own.join(',\n  ')},\n});`);
      });
      sheet.add(heading('In code'), code);
    }
    return sheet;
  }
  async function save(group) {
    const v = values[group], { width = v.size ?? 558, height = v.size ?? 400, seed } = v;
    download(await canvasBlob(glassCanvas({ ...order(group, values[group]), width, height, ratio: 2 })), `glass-${group}-${seed}.png`);
  }

  const buttons = {};
  for (const kind of new Set(Object.values(ELEMENTS).map((e) => e.kind))) {
    list.add(createView(ELEMENT.SUBTITLE, { text: kind }));
    for (const [id, element] of Object.entries(ELEMENTS)) if (element.kind === kind) list.add(buttons[id] = button(element.title, () => show(id)));
  }
  function show(id) {
    live?.dispose?.();
    stage.clear();
    current = id; says = [];
    const element = ELEMENTS[id], groups = element.groups || [];
    for (const [key, own] of Object.entries(buttons)) own.set({ current: key === id });
    note.setText(element.note || '');
    panel.clear().add(...groups.map((group) => controls(group, groups.length === 1)));
    panel.set({ hidden: !groups.length && !element.editor }); // an editor fills the panel itself
    live = element.mount(stage, state, panel) || null;
    refresh();
  }
  show(Object.hasOwn(ELEMENTS, query.get('show')) ? query.get('show') : 'menu');
}
