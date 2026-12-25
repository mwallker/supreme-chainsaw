// Small comparative landscape studies for the showroom only.
import { mountRoads } from './roads.js';
import { LEVELS } from '../../data/levels.js';
import { WX } from '../../sim/weather.js';
import { clockText } from '../../sim/light.js';
import { initWeather } from '../../ui/weather.js';
import { vnoise } from '../../rng.js';
import { CELL, ROW } from '../../sim/hex.js';

// Every effect plays on the same spot in every biome. Keep it flat, dry and clear.
export const stage = {x:40, y:40, radius:4.3};

// `bank` is the row the camera visits when no effect is selected. `river` is how the
// biome's own water starts out, and is missing where there is none to change.

const profiles = {
  greenwood: { bank:51, river:'flowing', cover:1, foliage:0xffffff, rock:0xffffff },
  marsh: { bank:52, river:'still', cover:1.2, foliage:0xb5ce9e, rock:0xbdbcc7, dark:0x383836, light:0x858052 },
  barrow: { bank:51, river:'frozen', cover:.12, foliage:0xadb8d0, rock:0xbccae4, dark:0x7991ac, light:0xe4e9e9 },
  ashlands: { bank:52, cover:.045, foliage:0x986548, rock:0x8e8390, dark:0x312c34, light:0x79635b },
  dunes: { bank:54, river:'flowing', cover:.12, foliage:0xffbc76, rock:0xffddaa, dark:0xad7754, light:0xf5cc81 },
};
export const biomes = LEVELS.filter(l=>profiles[l.id]).map(l=>({
  ...profiles[l.id], id:l.id, name:l.name.replace(/^[IV]+\. (The )?/,'')
}));

// Standalone architectural study, outside the campaign.
biomes.push({id:'city', name:'Old Town', bank:40, cover:.55, foliage:0xd9cf96,
  rock:0xeee7db, dark:0x463b32, light:0x958560});

// Plain grey room for judging an effect without scenery. See empty.js.
biomes.unshift({id:'empty', name:'Empty', bank:stage.y});

export function biomeWater({id,bank},x,y,seed) {
  if (id==='city' || id==='empty') return false;
  if (Math.hypot(x,(y-stage.y)*ROW*CELL)<stage.radius) return false;
  const edge = (vnoise(x*.65,2,seed)-.5)*3;
  if (id==='dunes') return (x/3.6)**2+((y-56)/4.3)**2 < 1+edge*.18;
  if (id==='marsh') return y>48 && y<63 && (Math.abs(y-56)<2 || vnoise(x*.55,y*.21,seed)>.48);
  const width = id==='ashlands' ? 5 : 10;
  const near = bank+edge+1.6*Math.sin(x*(id==='ashlands' ? 1.6 : .88));
  return y>near && y<near+width;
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
    /** The wind of the chosen weather. */
    get wind() { return sky.wx.wind; },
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
