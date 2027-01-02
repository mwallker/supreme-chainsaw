// The playground's controls for the biome it shows. The ground itself is dressed by land.js, as in the campaign.
import { BIOME, PLANT, RELIEF, RIVER } from '../enums.js';
import { WEATHER } from '../../data/enums.js';
import { mountRoads } from './roads.js';
import { WX } from '../../gameplay/weather.js';
import { LIGHT, LIGHTING } from '../../data/lighting.js';
import { initWeather } from '../../ui/weather.js';

import { biomes, biomeWater, hill, layoutBiome, reliefOf, SIDE } from './biome-profiles.js';
import { stage } from './stage.js';
import { SPARSE } from './meadow.js';
import { SkyShade } from './sky-shade.js';

export { biomes, biomeWater, hill, stage, layoutBiome, reliefOf, SIDE };
export { dressBiome } from './land.js';

const SIDES = ['N','NE','E','SE','S','SW','W','NW'];

export function mountBiomes(r, panel, rebuild) {
  const get = name=>document.getElementById(name);
  const seed = get('landSeed'), light = get('landLight'), weather = get('landWeather'), force = get('windStrength'), from = get('windFrom'), arrow = get('windArrow'), tufts = get('grassReport');
  for (const [id,w] of Object.entries(WX)) weather.add(new Option(w.n,id));
  for (const [id,l] of Object.entries(LIGHTING)) if (id!==LIGHT.CAVE) light.add(new Option(l.n,id)); // halls have theirs of themselves
  const full = get('grassFull'), none = get('grassNone'), thin = get('grassThin');
  full.defaultValue = SPARSE.full; none.defaultValue = SPARSE.none;
  let active, landscape;
  const state = r.view.state;
  // The weather overlay only needs the light and a pinned sky, not a campaign.
  const sky = {levelInfo:{},wx:WEATHER.CLEAR};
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
    const str = force.valueAsNumber/100, bearing = from.valueAsNumber, turn = bearing*Math.PI/180; // north is -z, east is +x
    const under = !!active.look?.air?.deep; // no weather and no wind below the ground
    state.light = sky.light = under ? LIGHT.CAVE : light.value;
    sky.wx = {kind:under ? WEATHER.CLEAR : weather.value,wind:{str:under ? 0 : str,dx:-Math.sin(turn),dz:Math.cos(turn),from:SIDES[Math.round(bearing/45)%8],name:str>1?'Gale':'Breeze'}};
    state.wx = sky.wx; // fog and storm clouds take the sun away
    get('windStrengthValue').value = force.value+'%';
    get('windFromValue').textContent = `${bearing}° ${sky.wx.wind.from}`;
    for (const key of ['vegetation','variation','brush','grassStrength','coverage','reliefScale']) {
      if (!landscape[key]) continue;
      const percent = get(key).valueAsNumber;
      get(key+'Value').value = percent+'%';
      landscape[key].value = percent/100;
    }
    get('skyShadeValue').value = get('skyShade').value+'%';
    r.skyShade.strength = get('skyShade').valueAsNumber/100;
    get('grassFullValue').value = full.value+' m';
    get('grassNoneValue').value = none.value+' m';
    full.disabled = none.disabled = !thin.checked;
    landscape.thinning?.set(thin.checked ? {full:full.valueAsNumber,none:none.valueAsNumber} : {full:1e4,none:2e4});
    if (landscape.stoneVariation) landscape.stoneVariation.value = landscape.variation.value;
    if (active.river) {
      landscape.still.value = river.value!==RIVER.FLOWING;
      landscape.frozen.value = river.value===RIVER.FROZEN;
    }
    if (landscape.pads) landscape.pads.visible = [BIOME.GREENWOOD,BIOME.MARSH].includes(active.id) && river.value!==RIVER.FROZEN;
    get('ripple').hidden = !active.river || river.value!==RIVER.STILL;
  }
  for (const input of [thin,...panel.querySelectorAll('input[type=range],select')]) input.oninput = update;
  // The two distances push each other along.
  full.oninput = ()=>{ none.value = Math.max(none.valueAsNumber,full.valueAsNumber+1); update(); };
  none.oninput = ()=>{ full.value = Math.min(full.valueAsNumber,none.valueAsNumber-1); update(); };
  // Every weather brings its usual wind, which can then be changed.
  const usualWind = ()=>{ force.value = [WEATHER.STORM,WEATHER.DUST].includes(weather.value) ? 200 : 100; };
  weather.oninput = ()=>{ usualWind(); update(); };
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
    thin.checked = true;
    weather.value = WEATHER.CLEAR;
    light.value = LIGHT.DAY;
    get('landGround').value = RELIEF.HILL;
    if (active.river) river.value = active.river;
    roads.reset();
    rebuild();
  };
  return {
    roads,
    /** The wind that is set in the panel. */
    get wind() { return sky.wx.wind; },
    /** Keeps the arrow of the wind and the numbers for the grass right while the camera moves. */
    follow() {
      const {dx,dz} = sky.wx.wind, sin = Math.sin(r.cam.yaw), cos = Math.cos(r.cam.yaw);
      const turn = `rotate(${Math.round(Math.atan2(dx*sin+dz*cos,dx*cos-dz*sin)*180/Math.PI)}deg)`;
      if (arrow.style.transform!==turn) arrow.style.transform = turn;
      if (!landscape?.thinning || !panel.offsetParent) return;
      const {drawn,all,places} = landscape.thinning.report(r.camera), left = ({away,share}) => away<500 ? `${Math.round(share*100)}% at ${away.toFixed(away<10 ? 1 : 0)} m` : 'the horizon';
      const text = `Tufts sent: ${drawn.toLocaleString('en-US')} of ${all.toLocaleString('en-US')} (${all ? Math.round(drawn/all*100) : 0}%)\nLeft at the top edge: ${left(places[2])}\nIn the middle: ${left(places[1])}\nAt the bottom edge: ${left(places[0])}`;
      if (tufts.textContent!==text) tufts.textContent = text;
    },
    get seed() { return seed.checkValidity() ? seed.valueAsNumber : 718; },
    select(profile, preview) {
      roads.cancel();
      get('streetControls').hidden = profile.id!==BIOME.CITY;
      if (profile!==active && profile.river) river.value = profile.river;
      active = profile;
      landscape = preview;
      for (const option of plantKind.options) {
        option.hidden = !landscape.plantTones?.[option.value] ||
          (option.value===PLANT.PAD && ![BIOME.GREENWOOD,BIOME.MARSH].includes(profile.id));
      }
      if (!plantKind.value || plantKind.selectedOptions[0].hidden)
        plantKind.value = [...plantKind.options].find(o=>!o.hidden)?.value || '';
      get('plantColors').hidden = !landscape.plantTones;
      applyTones();
      // Show only what this biome has.
      river.parentElement.hidden = !profile.river;
      const under = !!profile.look?.air?.deep;
      for (const input of [light,weather,force,from,get('landGround')]) input.closest('label').hidden = under;
      seed.parentElement.hidden = profile.id===BIOME.EMPTY;
      get('grassThinning').hidden = !landscape.thinning || under;
      get('skyShade').parentElement.hidden = !SkyShade.serves(profile);
      for (const key of ['vegetation','variation','brush']) get(key).parentElement.hidden = !landscape[key];
      if (under) get('vegetation').parentElement.hidden = get('plantColors').hidden = true;
      // The painted blades only exist on turf. Bare soils use the brush texture.
      get('grassStrength').parentElement.hidden = profile.id!==BIOME.GREENWOOD;
      update();
    }
  };
}
