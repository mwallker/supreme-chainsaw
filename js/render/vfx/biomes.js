// Small comparative landscape studies for the showroom only.
import { mountRoads } from './roads.js';
import { LEVELS } from '../../data/levels.js';
import { WX } from '../../sim/weather.js';
import { clockText } from '../../sim/light.js';
import { initWeather } from '../../ui/weather.js';
import { vnoise } from '../../rng.js';

const profiles = {
  greenwood: { bank:51, cover:1, foliage:0xffffff, rock:0xffffff },
  marsh: { bank:52, cover:1.2, foliage:0xb5ce9e, rock:0xbdbcc7, dark:0x383836, light:0x858052 },
  barrow: { bank:51, cover:.12, foliage:0xadb8d0, rock:0xbccae4, dark:0x7991ac, light:0xe4e9e9 },
  ashlands: { bank:52, cover:.045, foliage:0x986548, rock:0x8e8390, dark:0x312c34, light:0x79635b },
  dunes: { bank:54, cover:.12, foliage:0xffbc76, rock:0xffddaa, dark:0xad7754, light:0xf5cc81 },
};
export const biomes = LEVELS.filter(l=>profiles[l.id]).map(l=>({
  ...profiles[l.id], id:l.id, name:l.name.replace(/^[IV]+\. (The )?/,'')
}));

// Standalone architectural study, outside the campaign.
biomes.push({id:'city', name:'Old Town', bank:40, cover:.55, foliage:0xd9cf96,
  rock:0xeee7db, dark:0x463b32, light:0x958560});

export function biomeWater({id,bank},x,y,seed) {
  if (id==='city') return false;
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
  let active, landscape, overlay, previousTime;
  const state = r.view.state;
  // The weather overlay only needs a clock and a pinned sky, not a campaign.
  const sky = {levelInfo:{},wx:'clear'};
  function update() {
    if (!active) return;
    state.time = sky.time = time.valueAsNumber;
    const kind = weather.value;
    const str = ['storm','dust'].includes(kind) ? 2 : 1;
    sky.wx = {kind,wind:{str,dx:1,dz:0,from:'W',name:str===2?'Gale':'Breeze'}};
    get('landClock').value = clockText(state.time);
    for (const key of ['vegetation','variation','brush','coverage','reliefScale']) {
      if (!landscape[key]) continue;
      const percent = get(key).valueAsNumber;
      get(key+'Value').value = percent+'%';
      landscape[key].value = percent/100;
    }
    landscape.stoneVariation.value = landscape.variation.value;
  }
  for (const input of panel.querySelectorAll('input[type=range],select')) input.oninput = update;
  const roads = mountRoads(r,get,rebuild);
  seed.onchange = ()=>{
    if (!seed.checkValidity()) { seed.reportValidity(); return; }
    rebuild();
  };
  get('landReset').onclick = ()=>{
    for (const input of panel.querySelectorAll('input')) input.value = input.defaultValue;
    weather.value = 'clear';
    roads.reset();
    rebuild();
  };
  return {
    roads,
    get seed() { return seed.checkValidity() ? seed.valueAsNumber : 718; },
    select(profile, preview) {
      if (profile && !active) {
        previousTime = state.time;
        overlay = initWeather({state:sky},r);
      } else if (!profile && active) {
        overlay.destroy();
        state.time = previousTime;
      }
      roads.cancel();
      get('streetControls').hidden = profile?.id!=='city';
      active = profile;
      landscape = preview;
      update();
    }
  };
}
