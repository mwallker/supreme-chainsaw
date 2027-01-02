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
import { wrap } from '../../platform/view.js';
import { ELEMENT } from '../../platform/enums.js';
import { findById } from '../../platform/page.js';

export { biomes, biomeWater, hill, stage, layoutBiome, reliefOf, SIDE };
export { dressBiome } from './land.js';

const SIDES = ['N','NE','E','SE','S','SW','W','NW'];

export function mountBiomes(r, panel, rebuild) {
  const get = name=>findById(name), box = wrap(panel);
  let turned = '';
  const seed = get('landSeed'), light = get('landLight'), weather = get('landWeather'), force = get('windStrength'), from = get('windFrom'), arrow = get('windArrow'), tufts = get('grassReport');
  for (const [id,w] of Object.entries(WX)) weather.addOption(id,w.n);
  for (const [id,l] of Object.entries(LIGHTING)) if (id!==LIGHT.CAVE) light.addOption(id,l.n); // halls have theirs of themselves
  const full = get('grassFull'), none = get('grassNone'), thin = get('grassThin');
  full.set({initial:SPARSE.full}); none.set({initial:SPARSE.none});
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
      input.set({value:tones[plantKind.value][i]});
      input.parent().firstOfKind(ELEMENT.OUTPUT).set({value:input.value+'%'});
    });
  }
  function applyTones() {
    for (const [kind,uniform] of Object.entries(landscape.plantTones || {}))
      uniform.value.fromArray(tones[kind]).multiplyScalar(.01);
    showPlant();
  }
  function update() {
    if (!active) return;
    const str = force.number/100, bearing = from.number, turn = bearing*Math.PI/180; // north is -z, east is +x
    const under = !!active.look?.air?.deep; // no weather and no wind below the ground
    state.light = sky.light = under ? LIGHT.CAVE : light.value;
    sky.wx = {kind:under ? WEATHER.CLEAR : weather.value,wind:{str:under ? 0 : str,dx:-Math.sin(turn),dz:Math.cos(turn),from:SIDES[Math.round(bearing/45)%8],name:str>1?'Gale':'Breeze'}};
    state.wx = sky.wx; // fog and storm clouds take the sun away
    get('windStrengthValue').set({value:force.value+'%'});
    get('windFromValue').setText(`${bearing}° ${sky.wx.wind.from}`);
    for (const key of ['vegetation','variation','brush','grassStrength','coverage','reliefScale']) {
      if (!landscape[key]) continue;
      const percent = get(key).number;
      get(key+'Value').set({value:percent+'%'});
      landscape[key].value = percent/100;
    }
    get('skyShadeValue').set({value:get('skyShade').value+'%'});
    r.skyShade.strength = get('skyShade').number/100;
    get('grassFullValue').set({value:full.value+' m'});
    get('grassNoneValue').set({value:none.value+' m'});
    for (const input of [full,none]) input.set({disabled:!thin.on});
    landscape.thinning?.set(thin.on ? {full:full.number,none:none.number} : {full:1e4,none:2e4});
    if (landscape.stoneVariation) landscape.stoneVariation.value = landscape.variation.value;
    if (active.river) {
      landscape.still.value = river.value!==RIVER.FLOWING;
      landscape.frozen.value = river.value===RIVER.FROZEN;
    }
    if (landscape.pads) landscape.pads.visible = [BIOME.GREENWOOD,BIOME.MARSH].includes(active.id) && river.value!==RIVER.FROZEN;
    get('ripple').set({hidden:!active.river || river.value!==RIVER.STILL});
  }
  for (const input of [thin,...box.fields(ELEMENT.RANGE,ELEMENT.SELECT)]) input.whenInput(update);
  // The two distances push each other along.
  // These were views of their own above, so their handlers take the place of the common one.
  full.whenInput(()=>{ none.set({value:Math.max(none.number,full.number+1)}); update(); });
  none.whenInput(()=>{ full.set({value:Math.min(full.number,none.number-1)}); update(); });
  // Every weather brings its usual wind, which can then be changed.
  const usualWind = ()=>{ force.set({value:[WEATHER.STORM,WEATHER.DUST].includes(weather.value) ? 200 : 100}); };
  weather.whenInput(()=>{ usualWind(); update(); });
  plantKind.whenInput(showPlant);
  for (const input of sliders) input.whenInput(()=>{
    tones[plantKind.value] = sliders.map(s=>s.number);
    applyTones();
  });
  get('plantReset').press(()=>{
    tones[plantKind.value] = defaults[plantKind.value];
    applyTones();
  });
  const roads = mountRoads(r,get,rebuild);
  seed.whenChanged(()=>{ if (seed.accepts()) rebuild(); });
  get('landReset').press(()=>{
    Object.assign(tones,defaults);
    for (const input of box.fields()) input.set({value:input.initialValue});
    thin.set({on:true});
    weather.set({value:WEATHER.CLEAR});
    light.set({value:LIGHT.DAY});
    get('landGround').set({value:RELIEF.HILL});
    if (active.river) river.set({value:active.river});
    roads.reset();
    rebuild();
  });
  return {
    roads,
    /** The wind that is set in the panel. */
    get wind() { return sky.wx.wind; },
    /** Keeps the arrow of the wind and the numbers for the grass right while the camera moves. */
    follow() {
      const {dx,dz} = sky.wx.wind, sin = Math.sin(r.cam.yaw), cos = Math.cos(r.cam.yaw);
      const turn = `rotate(${Math.round(Math.atan2(dx*sin+dz*cos,dx*cos-dz*sin)*180/Math.PI)}deg)`;
      if (turned!==turn) arrow.setStyle('transform', turned = turn);
      if (!landscape?.thinning || !box.isShown()) return;
      const {drawn,all,places} = landscape.thinning.report(r.camera), left = ({away,share}) => away<500 ? `${Math.round(share*100)}% at ${away.toFixed(away<10 ? 1 : 0)} m` : 'the horizon';
      const text = `Tufts sent: ${drawn.toLocaleString('en-US')} of ${all.toLocaleString('en-US')} (${all ? Math.round(drawn/all*100) : 0}%)\nLeft at the top edge: ${left(places[2])}\nIn the middle: ${left(places[1])}\nAt the bottom edge: ${left(places[0])}`;
      tufts.setText(text);
    },
    get seed() { return seed.valid ? seed.number : 718; },
    select(profile, preview) {
      roads.cancel();
      get('streetControls').set({hidden:profile.id!==BIOME.CITY});
      if (profile!==active && profile.river) river.set({value:profile.river});
      active = profile;
      landscape = preview;
      plantKind.choices().forEach((option,i) => plantKind.setOption(i, {hidden: !landscape.plantTones?.[option.value] ||
        (option.value===PLANT.PAD && ![BIOME.GREENWOOD,BIOME.MARSH].includes(profile.id))}));
      if (!plantKind.value || plantKind.choices()[plantKind.chosenIndex].hidden)
        plantKind.set({value:plantKind.choices().find(o=>!o.hidden)?.value || ''});
      get('plantColors').set({hidden:!landscape.plantTones});
      applyTones();
      // Show only what this biome has.
      river.parent().set({hidden:!profile.river});
      const under = !!profile.look?.air?.deep;
      for (const input of [light,weather,force,from,get('landGround')]) input.around(ELEMENT.LABEL).set({hidden:under});
      seed.parent().set({hidden:profile.id===BIOME.EMPTY});
      get('grassThinning').set({hidden:!landscape.thinning || under});
      get('skyShade').parent().set({hidden:!SkyShade.serves(profile)});
      for (const key of ['vegetation','variation','brush']) get(key).parent().set({hidden:!landscape[key]});
      if (under) for (const row of [get('vegetation').parent(), get('plantColors')]) row.set({hidden:true});
      // The painted blades only exist on turf. Bare soils use the brush texture.
      get('grassStrength').parent().set({hidden:profile.id!==BIOME.GREENWOOD});
      update();
    }
  };
}
