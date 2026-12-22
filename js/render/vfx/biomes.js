// Small comparative landscape studies for the showroom only.
import { mountRoads } from './roads.js';
import { WX } from '../../sim/weather.js';
import { clockText } from '../../sim/light.js';
import { initWeather } from '../../ui/weather.js';

import { biomes, biomeWater, stage, layoutBiome } from './biome-profiles.js';
import { dressMeadow } from './meadow.js';
import { dressEmpty } from './empty.js';
import { isReady } from '../status.js';
import { pinkOut } from '../missing.js';

export { biomes, biomeWater, stage, layoutBiome };

/** The one way to dress a biome's ground. A biome that is not ready leaves the terrain pink. */
export function dressBiome(r, biome, seed, road) {
  if (!isReady(`biome:${biome.id}`)) {
    const land = dressEmpty(r);
    pinkOut(r.terrain);
    return land;
  }
  return biome.id === 'empty' ? dressEmpty(r) : dressMeadow(r, seed, biome, road);
}

export function mountBiomes(r, panel, rebuild) {
  const get = name=>document.getElementById(name);
  const seed = get('landSeed'), time = get('landTime'), weather = get('landWeather');
  for (const [id,w] of Object.entries(WX)) weather.add(new Option(w.n,id));
  let active, landscape;
  const state = r.view.state;
  // The weather overlay only needs a clock and a pinned sky, not a campaign.
  const sky = {levelInfo:{},wx:'clear'};
  initWeather({state:sky},r);
  const river = get('landRiver');
  const plantKind = get('plantKind');
  const sliders = [get('plantVariation'),get('plantSaturation'),get('plantContrast')];
  // Percent variation, saturation and contrast. Keep edits across biome changes.
  const defaults = {
    grass:[10,100,100], herb:[15,94,95], flower:[12,95,95],
    lupine:[15,85,90], pad:[20,80,78],
  };
  const tones = {...defaults};
  function showPlant() {
    if (!plantKind.value) return;
    sliders.forEach((input,i)=>{
      input.value = tones[plantKind.value][i];
      input.parentElement.querySelector('output').value = input.value+'%';
    });
  }
  function applyTones() {
    for (const [kind,uniform] of Object.entries(landscape.plantTones || {}))
      uniform.value.fromArray(tones[kind]).multiplyScalar(.01);
    showPlant();
  }
  function update() {
    if (!active) return;
    state.time = sky.time = time.valueAsNumber;
    const kind = weather.value;
    const str = ['storm','dust'].includes(kind) ? 2 : 1;
    sky.wx = {kind,wind:{str,dx:1,dz:0,from:'W',name:str===2?'Gale':'Breeze'}};
    get('landClock').value = clockText(state.time);
    for (const key of ['vegetation','variation','brush','grassStrength','coverage','reliefScale']) {
      if (!landscape[key]) continue;
      const percent = get(key).valueAsNumber;
      get(key+'Value').value = percent+'%';
      landscape[key].value = percent/100;
    }
    if (landscape.stoneVariation) landscape.stoneVariation.value = landscape.variation.value;
    if (active.river) {
      landscape.still.value = river.value!=='flowing';
      landscape.frozen.value = river.value==='frozen';
    }
    if (landscape.pads) landscape.pads.visible = ['greenwood','marsh'].includes(active.id) && river.value!=='frozen';
    get('ripple').hidden = !active.river || river.value!=='still';
  }
  for (const input of panel.querySelectorAll('input[type=range],select')) input.oninput = update;
  plantKind.oninput = showPlant;
  for (const input of sliders) input.oninput = ()=>{
    tones[plantKind.value] = sliders.map(s=>s.valueAsNumber);
    applyTones();
  };
  get('plantReset').onclick = ()=>{
    tones[plantKind.value] = defaults[plantKind.value];
    applyTones();
  };
  const roads = mountRoads(r,get,rebuild);
  seed.onchange = ()=>{
    if (!seed.checkValidity()) { seed.reportValidity(); return; }
    rebuild();
  };
  get('landReset').onclick = ()=>{
    Object.assign(tones,defaults);
    for (const input of panel.querySelectorAll('input')) input.value = input.defaultValue;
    weather.value = 'clear';
    get('landGround').value = 'flat';
    if (active.river) river.value = active.river;
    roads.reset();
    rebuild();
  };
  return {
    roads,
    get seed() { return seed.checkValidity() ? seed.valueAsNumber : 718; },
    select(profile, preview) {
      roads.cancel();
      get('streetControls').hidden = profile.id!=='city';
      if (profile!==active && profile.river) river.value = profile.river;
      active = profile;
      landscape = preview;
      for (const option of plantKind.options) {
        option.hidden = !landscape.plantTones?.[option.value] ||
          (option.value==='pad' && !['greenwood','marsh'].includes(profile.id));
      }
      if (!plantKind.value || plantKind.selectedOptions[0].hidden)
        plantKind.value = [...plantKind.options].find(o=>!o.hidden)?.value || '';
      get('plantColors').hidden = !landscape.plantTones;
      applyTones();
      // Show only what this biome has.
      river.parentElement.hidden = !profile.river;
      seed.parentElement.hidden = profile.id==='empty';
      for (const key of ['vegetation','variation','brush']) get(key).parentElement.hidden = !landscape[key];
      // The painted blades only exist on turf. Bare soils use the brush texture.
      get('grassStrength').parentElement.hidden = profile.id!=='greenwood';
      update();
    }
  };
}
