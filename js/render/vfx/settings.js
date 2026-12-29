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
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
  const values = {};
  for (const [id, [, initial, min, max]] of Object.entries(fields)) {
    const v = saved?.[id];
    values[id] = Number.isFinite(v) ? Math.min(max/100, Math.max(min/100, v)) : initial/100;
  }
  return values;
}

export function mountEffects(el, values, key = campaignKey, fields = controls) {
  function save() {
    try { localStorage.setItem(key, JSON.stringify(values)); } catch {}
  }
  const reset = document.createElement('button');
  reset.textContent = key === campaignKey ? 'Restore defaults' : 'Reset sliders';
  const defaults = [];
  for (const [id, [title, initial, min, max]] of Object.entries(fields)) {
    const label = document.createElement('label');
    label.style.cssText = 'display:grid;grid-template-columns:1fr auto;gap:3px;margin:10px 0';
    const input = document.createElement('input');
    const output = document.createElement('output');
    input.type = 'range';
    input.name = id;
    input.min = min;
    input.max = max;
    input.value = Math.round(values[id]*100);
    input.style.cssText = 'grid-column:1/-1;width:100%;margin:0;padding:0;accent-color:#d97b32';
    output.value = input.value + '%';
    input.oninput = () => {
      values[id] = input.value/100;
      output.value = input.value + '%';
    };
    input.onchange = save;
    defaults.push(() => { input.value = initial; input.oninput(); });
    label.append(title, output, input);
    el.append(label);
  }
  reset.onclick = () => { defaults.forEach(fn => fn()); save(); };
  el.append(reset);
}
