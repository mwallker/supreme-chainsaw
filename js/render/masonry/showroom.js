// The panel of the playground for walls and arcades of dressed stone: the plan's choices and options, and what to show beside the
// wall to judge it by, a cottage and a bandit.
import { AUTO, BAY, COLUMN, CROWN, DOME_FORM, GLAZING, HOOD_END, MASONRY, TOWER_SHAPE } from '../../data/enums.js';
import { hx, hz } from '../../gameplay/hex.js';
import { placeAt } from '../../util.js';
import { stage } from '../vfx/biomes.js';
import { createCreature, createHouse, createMasonry, houseFootprint, masonryFootprint, prepareHouses, prepareMasonry } from '../models/world-models.js';
import { choices, masonryPlan, masonryReach, options } from '../../blueprints/masonry.js';

const titles = { bays: 'Bays', height: 'Height', ruin: 'Ruin' };
/** The menus of the panel: the title of each choice in blueprints/masonry.js and of its values. */
const menus = {
  kind: ['Build', { [MASONRY.WALL]: 'Wall with buttresses', [MASONRY.ARCADE]: 'Arcade on columns', [MASONRY.TOWER]: 'Tower', [MASONRY.GATE]: 'Gatehouse' }],
  bay: ['Bays', { [BAY.BLANK]: 'Blank', [BAY.WINDOW]: 'Pointed windows', [BAY.ARCH]: 'Open arches' }],
  column: ['Columns', { [COLUMN.ROUND]: 'Round', [COLUMN.OCTAGON]: 'Octagonal', [COLUMN.CLUSTER]: 'Clustered' }],
  glazing: ['Windows', { [GLAZING.STAINED]: 'Stained glass', [GLAZING.EMPTY]: 'Empty' }],
  hood: ['Hood ends', { [HOOD_END.RETURN]: 'Turned out', [HOOD_END.STOP]: 'Carved stops', [HOOD_END.BAND]: 'Band along the wall' }],
  shape: ['Plan', { [TOWER_SHAPE.SQUARE]: 'Square', [TOWER_SHAPE.OCTAGON]: 'Octagonal', [TOWER_SHAPE.ROUND]: 'Round' }],
  crown: ['Top', { [CROWN.SPIRE]: 'Stone spire', [CROWN.BATTLEMENT]: 'Parapet on corbels', [CROWN.DOME]: 'Copper dome' }],
  form: ['Dome', { [DOME_FORM.ROUND]: 'Round', [DOME_FORM.BELL]: 'Bell' }],
};
/** The menus and sliders that each kind of building has. */
const SHOWN = {
  [MASONRY.WALL]: ['bay', 'glazing', 'hood', 'portal', 'bays', 'height', 'ruin'],
  [MASONRY.ARCADE]: ['column', 'bays', 'height', 'ruin'],
  [MASONRY.TOWER]: ['shape', 'crown', 'form', 'merlons', 'height'],
  [MASONRY.GATE]: ['shape', 'crown', 'merlons', 'height'],
};
const MENUS = ['bay', 'column', 'glazing', 'hood', 'shape', 'crown', 'form'];
const defaults = () => ({ seed: 718, portal: false, merlons: false, ...Object.fromEntries([...Object.entries(choices).map(([id, all]) => [id, all[0]]), ...Object.entries(options).map(([id, o]) => [id, o.initial])]) });
const middle = { x: hx(stage.x, stage.y), z: hz(stage.x, stage.y) };
/** The front looks towards the camera of the playground, a little aslant, so that the buttresses and the depth of the arches show. */
const YAW = Math.PI * .25 - .45;

/** The wall or arcade on the stage and its controls. `rebuild` is called when its outline changes. */
export function mountMasonry(r, panel, rebuild) {
  const choice = defaults(), query = new URLSearchParams(location.search);
  // A shared link keeps it: seed, kind, bays, height and ruin in percent, then the other choices, such as `column.cluster`.
  const saved = query.get('walls')?.split('-') || [];
  if (/^\d{1,10}$/.test(saved[0] || '') && +saved[0] < 2 ** 32) choice.seed = +saved[0];
  if (choices.kind.includes(saved[1])) choice.kind = saved[1];
  if (/^\d$/.test(saved[2] || '')) choice.bays = +saved[2];
  if (/^\d{1,3}$/.test(saved[3] || '')) choice.height = +saved[3] / 100;
  if (/^\d{1,3}$/.test(saved[4] || '')) choice.ruin = Math.min(100, +saved[4]) / 100;
  for (const word of saved.slice(5)) { const [id, value] = word.split('.'); if (choices[id]?.includes(value)) choice[id] = value; if (word === 'portal') choice.portal = true; if (word === 'merlons') choice.merlons = true; }
  let plan, foot, houseFoot, model, cottage, visitor, shown = false, figure = false, beside = query.get('beside') === '1';

  // ---- controls
  const make = (tag, props) => Object.assign(document.createElement(tag), props);
  const row = (title, control, output) => { const label = make('label'); label.append(title, ...(output ? [output] : []), control); panel.append(label); return control; };
  const heading = (text) => panel.append(make('h3', { textContent: text }));
  const selects = {};
  const menu = (id) => {
    const [title, values] = menus[id], s = selects[id] = row(title, make('select', { id: 'walls-' + id }));
    if (choices[id][0] === AUTO) s.add(new Option('Auto', AUTO));
    for (const [value, name] of Object.entries(values)) s.add(new Option(name, value));
    s.onchange = () => { choice[id] = s.value; apply(); };
  };
  menu('kind');
  const seed = row('Seed', make('input', { type: 'number', id: 'wallsSeed', min: 0, max: 2 ** 32 - 1, required: true })), another = make('button', { textContent: 'Another one' });
  panel.append(another);
  heading('How it is built');
  for (const id of MENUS) menu(id);
  const sliders = Object.entries(titles).map(([id, title]) => {
    const o = options[id], output = make('output', { htmlFor: 'walls-' + id }), whole = id === 'bays';
    const input = row(title, make('input', { type: 'range', id: 'walls-' + id, min: whole ? o.min : o.min * 100, max: whole ? o.max : o.max * 100 }), output);
    input.oninput = () => { output.value = whole ? input.value : input.value + '%'; };
    input.onchange = () => { choice[id] = whole ? input.valueAsNumber : input.valueAsNumber / 100; apply(); };
    return { id, input, whole, label: input.parentElement };
  });
  const portal = row('Stepped sides of open arches', make('input', { type: 'checkbox', id: 'walls-portal' }));
  portal.onchange = () => { choice.portal = portal.checked; apply(); };
  const merlons = row('Merlons on the parapets', make('input', { type: 'checkbox', id: 'walls-merlons' }));
  merlons.onchange = () => { choice.merlons = merlons.checked; apply(); };
  heading('View');
  const tick = (title, on, change) => { const input = row(title, make('input', { type: 'checkbox', checked: on })); input.onchange = () => change(input.checked); };
  tick('Show a bandit for scale', figure, (on) => { figure = on; stand(); });
  tick('Show a cottage beside it', beside, (on) => { beside = on; decide(); api.changed?.(); clear(); rebuild(); });
  const reset = make('button', { textContent: 'Reset' });
  panel.append(reset);
  seed.onchange = () => { if (!seed.checkValidity()) { seed.reportValidity(); return; } choice.seed = seed.valueAsNumber; apply(); };
  another.onclick = () => { choice.seed = Math.floor(Math.random() * 1e5); apply(); };
  reset.onclick = () => { Object.assign(choice, defaults(), { kind: choice.kind }); apply(); };

  function sync() {
    seed.value = choice.seed;
    for (const [id, s] of Object.entries(selects)) s.value = choice[id];
    const shown = SHOWN[choice.kind];
    for (const id of MENUS) selects[id].parentElement.hidden = !shown.includes(id) || id === 'form' && plan.crown !== CROWN.DOME;
    for (const { id, label } of sliders) label.hidden = !shown.includes(id);
    portal.checked = choice.portal; portal.parentElement.hidden = !shown.includes('portal');
    merlons.checked = choice.merlons; merlons.parentElement.hidden = !shown.includes('merlons') || plan.kind === MASONRY.TOWER && plan.crown !== CROWN.BATTLEMENT;
    const auto = plan.kind === MASONRY.ARCADE ? { column: plan.columns[0].shape } : plan.kind === MASONRY.TOWER ? { shape: plan.shape, crown: plan.crown, form: plan.form } : plan.kind === MASONRY.GATE ? { shape: plan.tower.shape, crown: plan.tower.crown } : { hood: plan.hood };
    for (const [id, value] of Object.entries(auto)) if (choice[id] === AUTO) selects[id].options[0].text = 'Auto: ' + menus[id][1][value].toLowerCase(); else selects[id].options[0].text = 'Auto';
    for (const { id, input, whole } of sliders) { input.value = whole ? choice[id] : Math.round(choice[id] * 100); input.oninput(); }
  }
  function decide() {
    plan = masonryPlan(choice);
    foot = masonryFootprint({ ...middle, yaw: YAW, plan }); houseFoot = beside ? houseFootprint(cottageAt()) : null;
    sync();
  }
  function apply() { decide(); clear(); rebuild(); api.changed?.(); }
  /** Where the cottage stands: beyond the right end of the wall, a little in front. */
  const cottageAt = () => { const [x, z] = placeAt(middle.x, middle.z, YAW).out(masonryReach(plan).x + 4.6, 1.5); return { x, z, yaw: YAW, seed: 718, storeys: 1 }; };
  function clear() { model?.remove(); model = null; cottage?.remove(); cottage = null; }
  function build() {
    clear();
    model = createMasonry(r, { ...middle, yaw: YAW, plan });
    if (beside) cottage = createHouse(r, cottageAt());
  }
  function stand() {
    visitor?.remove(); visitor = null;
    if (!shown || !figure) return;
    const [x, z] = placeAt(middle.x, middle.z, YAW).out(-1.2, masonryReach(plan).z1 + 1);
    visitor = createCreature(r, 'creature:bandit', { x, z });
  }
  decide();
  const api = {
    prepare: () => { prepareMasonry(r); if (beside) prepareHouses(r); },
    get key() { return JSON.stringify([choice.seed, choice.kind, choice.bays, choice.ruin, choice.height, choice.portal, choice.merlons, choice.shape, choice.crown, choice.form, beside]); },
    get address() { return [choice.seed, choice.kind, choice.bays, Math.round(choice.height * 100), Math.round(choice.ruin * 100), ...MENUS.filter((id) => choice[id] !== choices[id][0]).map((id) => id + '.' + choice[id]), ...(choice.portal ? ['portal'] : []), ...(choice.merlons ? ['merlons'] : [])].join('-'); },
    built(x, z) { return foot(x, z) || !!houseFoot?.(x, z); },
    show(on) { shown = on; clear(); if (on) build(); stand(); r.gl.shadowMap.needsUpdate = true; },
    get triangles() { return model?.stands ? model.model.triangles : undefined; },
    get model() { return model?.model; },
    get plan() { return plan; },
  };
  return api;
}
