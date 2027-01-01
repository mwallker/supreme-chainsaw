import { OBJECT } from '../../data/objects.js';
import { LEAN_TO, ROOF, SKIN, WING } from '../../data/enums.js';
import { AUTO, CANOPY, CHIMNEY, FURNISHING, GABLES } from '../enums.js';
import { hx, hz, worldToHex } from '../../gameplay/hex.js';
import { stage } from '../vfx/biomes.js';
import { createCreature, createHouse, createHouseParts, houseFootprint, prepareHouses } from '../models/world-models.js';
import { houseAt } from '../../gameplay/houses.js';
import { houseShift } from '../../gameplay/walking.js';
import { choices, cottagePlan, options } from '../../blueprints/house.js';
import { stains } from '../../blueprints/woods.js';
import { layOutElements } from './catalog.js';

const titles = {size:'Size', wear:'Wear', ivy:'Ivy'};
/** The menus of the panel under their headings: the title of each choice in blueprints/house.js and of its values. */
const menus = {
  House:{storeys:['Storeys',{1:'One',2:'Two'}], roof:['Roof',{shingle:'Shingles',thatch:'Thatch'}], chimney:['Chimney',{outside:'Outside',inside:'Indoors'}]},
  Extensions:{wing:['Front wing',{none:'None',low:'One storey',tall:'Full height'}], leanTo:['Lean-to',{none:'None',yes:'Yes'}], canopy:['Door canopy',{none:'None',yes:'Yes'}]},
  Walls:{skin:['Wall style',{stone:'Fieldstone',timber:'Timber frame',plaster:'Plaster',boards:'Boards'}], gables:['Gables',{plain:'As walls',boards:'Boards'}],
    wood:['Wood',Object.fromEntries(Object.entries(stains).map(([id,{title}])=>[id,title]))]},
};
/** What a finished plan has for each choice, to show what the seed has picked. */
const picked = plan => ({storeys:plan.storeys, roof:plan.roof, chimney:plan.chimney.outside ? CHIMNEY.OUTSIDE : CHIMNEY.INSIDE, wing:!plan.wing ? WING.NONE : plan.wingEave===plan.eave && plan.storeys===2 ? WING.TALL : WING.LOW,
  leanTo:plan.annex ? LEAN_TO.YES : LEAN_TO.NONE, canopy:plan.canopy ? CANOPY.YES : CANOPY.NONE, skin:plan.skin, wood:plan.wood, gables:plan.boarded ? GABLES.BOARDS : GABLES.PLAIN});
const defaults = () => ({seed:718, ...Object.fromEntries([...Object.entries(choices).map(([id,all])=>[id,all[0]]),...Object.entries(options).map(([id,o])=>[id,o.initial])])});
const middle = {x:hx(stage.x,stage.y), z:hz(stage.x,stage.y)};

/** The building on the stage and its controls. `rebuild` is called when its outline changes. */
export function mountBuilding(r,panel,rebuild) {
  const choice = defaults();
  // A shared link keeps the house: seed, roof, the sliders in percent, then the storeys and other choices, such as `skin.boards`.
  const query = new URLSearchParams(location.search), saved = query.get('house')?.split('-');
  if (saved) {
    if (/^\d{1,10}$/.test(saved[0]) && +saved[0]<2**32) choice.seed = +saved[0];
    if ([AUTO,ROOF.SHINGLE,ROOF.THATCH].includes(saved[1])) choice.roof = saved[1];
    Object.keys(titles).forEach((id,i)=>{ if (/^\d{1,3}$/.test(saved[i+2] || '')) choice[id] = Math.min(100,+saved[i+2])/100; });
  }
  for (const word of saved?.slice(5) || []) {
    const [id,value] = word.includes('.') ? word.split('.') : ['storeys',word];
    if (Object.hasOwn(choices,id) && choices[id].includes(value)) choice[id] = value;
  }
  const origin = {...middle}; // each house stands where its walls suit the grid best, up to half a metre from the middle of the stage
  let plan, footprint, house, visitor, opened = 0, inside = false, figure = false, shown = false, kit = false, distant = false;

  // ---- controls
  const row = (title,control,output) => {
    const label = document.createElement('label');
    label.append(title,...(output ? [output] : []),control);
    panel.append(label);
    return control;
  };
  const make = (tag,props) => Object.assign(document.createElement(tag),props);
  const seed = row('Seed',make('input',{type:'number', id:'houseSeed', min:0, max:2**32-1, required:true}));
  const another = make('button',{textContent:'Another cottage'});
  panel.append(another);
  const heading = text => panel.append(make('h3',{textContent:text}));
  const selects = {}, names = {};
  for (const [title,list] of Object.entries(menus)) {
    heading(title);
    for (const [id,[label,values]] of Object.entries(list)) {
      const select = selects[id] = row(label,make('select',{id:'house-'+id}));
      names[id] = values;
      select.add(new Option('Auto',AUTO));
      for (const [value,name] of Object.entries(values)) select.add(new Option(name,value));
      select.onchange = ()=>{ choice[id] = select.value; apply(); };
    }
  }
  heading('Size and age');
  const sliders = Object.entries(titles).map(([id,title])=>{
    const output = make('output',{htmlFor:'house-'+id}), input = make('input',{type:'range', id:'house-'+id, min:0, max:100});
    row(title,input,output);
    input.oninput = ()=>{ output.value = input.value+'%'; };
    input.onchange = ()=>{ choice[id] = input.valueAsNumber/100; apply(); };
    return {id,input};
  });
  const tick = (title,onchange) => {
    const input = make('input',{type:'checkbox'});
    input.onchange = ()=>onchange(input.checked);
    return row(title,input);
  };
  heading('View');
  tick('Look inside',on=>{ inside = on; });
  tick('Show a bandit for scale',on=>{ figure = on; stand(); });
  tick('Show the distant model',on=>{ distant = on; if (house) house.distant = on; });
  tick('Show the building elements',on=>{ kit = on; clear(); rebuild(); });
  const reset = make('button',{textContent:'Reset house'});
  panel.append(reset);
  seed.onchange = ()=>{ if (!seed.checkValidity()) { seed.reportValidity(); return; } choice.seed = seed.valueAsNumber; apply(); };
  another.onclick = ()=>{ choice.seed = Math.floor(Math.random()*1e5); apply(); };
  reset.onclick = ()=>{ Object.assign(choice,defaults()); apply(); };
  function sync() {
    seed.value = choice.seed;
    const now = picked(plan);
    for (const [id,select] of Object.entries(selects)) {
      select.value = choice[id];
      select.options[0].text = choice[id]===AUTO ? `Auto: ${names[id][now[id]].toLowerCase()}` : 'Auto'; // what the seed has picked
    }
    // A choice that this house has no room for.
    selects.canopy.disabled = !!plan.wing;
    selects.canopy.title = plan.wing ? 'Only a house without a front wing has a canopy' : '';
    selects.gables.disabled = plan.skin===SKIN.BOARDS;
    selects.wing.options[3].disabled = plan.storeys===1;
    for (const {id,input} of sliders) { input.value = Math.round(choice[id]*100); input.oninput(); }
  }
  function decide() {
    plan = cottagePlan(choice);
    const [dx,dz] = houseShift(houseAt(0,0,{...choice}));
    origin.x = middle.x+dx; origin.z = middle.z+dz;
    footprint = houseFootprint({...origin,plan});
    sync();
  }
  function apply() {
    decide();
    clear();
    rebuild();
  }

  function clear() { house?.remove(); house = null; }
  /** Begin to paint the textures. A building that is chosen meanwhile waits for them behind the stage. Returns a promise for the start. */
  const prepare = () => prepareHouses(r,query.get('work')).begun;
  function build() {
    if (kit) { house = createHouseParts(r,origin,layOutElements); return; }
    house = createHouse(r,{...origin,plan,distant});
    Object.assign(house,{inside, door:ease()});
  }
  const ease = () => opened*opened*(3-2*opened);
  function stand() {
    visitor?.remove(); visitor = null;
    if (!shown || !figure) return;
    const [x,z] = plan.door, [ox,oz] = plan.doorFacing;
    visitor = createCreature(r,'creature:bandit',{x:origin.x+x+ox*1.5+oz*.55, z:origin.z+z+oz*1.5-ox*.55});
  }

  decide();
  return {
    prepare,
    /** Changes whenever the ground around the building has to be dressed again. */
    get key() { return JSON.stringify([choice.seed,choice.size,choice.storeys,choice.wing,choice.leanTo,kit]); },
    get address() { return [choice.seed,choice.roof,...sliders.map(({id})=>Math.round(choice[id]*100)),...(choice.storeys===AUTO ? [] : [choice.storeys]),
      ...Object.keys(selects).filter(id=>id!=='roof' && id!=='storeys' && choice[id]!==choices[id][0]).map(id=>id+'.'+choice[id])].join('-'); },
    /** The house as the rules know it, or null while its elements stand there instead. */
    get record() { return kit ? null : houseAt(origin.x,origin.z,{...choice}); },
    /** Its chests, which the rules take for objects and not for furniture. */
    get chests() { return kit ? [] : plan.furniture.filter(f=>f.kind===FURNISHING.CHEST).map(f=>{ const [x,y] = worldToHex(origin.x+f.x,origin.z+f.z); return {type:OBJECT.CHEST,x,y}; }); },
    /** How high its floor lies, once it stands. */
    get floor() { return house?.stands && !kit ? house.model.group.position.y : null; },
    built:(x,z)=>kit ? Math.abs(x-origin.x)<7.6 && Math.abs(z-origin.z)<8.4 : footprint(x,z),
    /** Put the building on freshly made ground, or take it away. */
    show(on) {
      shown = on;
      clear();
      if (on) { prepare(); build(); }
      stand();
      r.gl.shadowMap.needsUpdate = true;
    },
    /** Open or shut the house a little further. */
    update(dt) {
      if (!house?.stands || kit) return;
      const step = Math.max(0,dt)*2.5; // the page's first frame can start before its clock
      opened += Math.max(-step,Math.min(step,(inside ? 1 : 0)-opened));
      Object.assign(house,{inside, door:ease()});
    },
    get triangles() { return house?.stands ? house.model.triangles : undefined; },
    get model() { return house?.model; },
  };
}
