import { keepJson, readJson } from '../../platform/storage.js';
import { createView, wrap } from '../../platform/view.js';
import { ELEMENT, EVENT } from '../../platform/enums.js';
const campaignKey = 'emberwake.vfx.v1';
const controls = {
  density: ['Fire density', 62, 10, 140],
  brightness: ['Fire brightness', 79, 30, 125],
  fireLight: ['Fire light', 75, 0, 150],
  scorch: ['Burning ground', 90, 0, 100],
  glow: ['Lightning glow', 85, 0, 125],
  flash: ['Effect flash', 80, 0, 125],
  blastDensity: ['Blast density', 50, 10, 140],
  blastSize: ['Blast fireball size', 90, 30, 160],
  blastSparks: ['Blast sparks', 100, 0, 200],
  blastSmoke: ['Blast smoke', 100, 0, 200],
  blastDebris: ['Blast debris', 100, 0, 200],
  blastDust: ['Blast dust', 100, 0, 200],
};

export const roomControls = {
  intensity: ['Fire intensity', 100, 0, 200],
  transparency: ['Fire transparency', 40, 0, 100],
  lightRange: ['Light range', 100, 10, 200],
  ...controls,
};

// The painted look of the whole picture (paint-filter.js). The campaign uses these initial values.
export const paintControls = {
  amount: ['Strength', 100, 0, 100],
  detail: ['Fine detail', 85, 0, 100],
  stroke: ['Brush size', 100, 20, 350],
  flow: ['Stroke length', 80, 0, 200],
  outline: ['Ink outlines', 70, 0, 150],
  relief: ['Paint thickness', 60, 0, 200],
  steps: ['Light steps', 35, 0, 100],
  richness: ['Color richness', 50, 0, 150],
  contrast: ['Contrast', 100, 50, 200],
};

// How much there is of each part of a biome's own colours, `grade` in palettes.js. 100% is what the biome asks for.
export const gradeControls = {
  shade: ['Tint of the shade', 100, 0, 200],
  light: ['Tint of the light', 100, 0, 200],
  colour: ['Change of saturation', 100, 0, 200],
  contrast: ['Change of contrast', 100, 0, 200],
};

export function loadEffects(key = campaignKey, fields = controls) {
  const saved = readJson(key);
  const values = {};
  for (const [id, [, initial, min, max]] of Object.entries(fields)) {
    const v = saved?.[id];
    values[id] = Number.isFinite(v) ? Math.min(max/100, Math.max(min/100, v)) : initial/100;
  }
  return values;
}

/** Puts a row for each of `fields` into a view, which writes into `values` as it is turned, and a button that takes them all back. */
export function mountEffects(view, values, key = campaignKey, fields = controls) {
  function save() {
    keepJson(key, values);
  }
  const defaults = [], into = wrap(view); // a page may hand in an element of its own
  for (const [id, [title, initial, min, max]] of Object.entries(fields)) {
    const input = createView(ELEMENT.RANGE, { name: id, min, max, value: Math.round(values[id]*100), style: { gridColumn: '1/-1', width: '100%', margin: '0', padding: '0', accentColor: '#d97b32' } });
    const output = createView(ELEMENT.OUTPUT, { value: input.value + '%' });
    const show = () => {
      values[id] = input.value/100;
      output.set({ value: input.value + '%' });
    };
    input.listen(EVENT.INPUT, show);
    input.listen(EVENT.CHANGE, save);
    defaults.push(() => { input.set({ value: initial }); show(); });
    into.add(createView(ELEMENT.LABEL, { style: { display: 'grid', gridTemplateColumns: '1fr auto', gap: '3px', margin: '10px 0' } }, title, output, input));
  }
  const reset = createView(ELEMENT.BUTTON, { text: key === campaignKey ? 'Restore defaults' : 'Reset sliders' });
  reset.onPress(() => { defaults.forEach(fn => fn()); save(); });
  into.add(reset);
}
