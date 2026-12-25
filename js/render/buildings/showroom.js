import { hx, hz, worldToHex } from '../../sim/hex.js';
import { daylight } from '../../sim/light.js';
import { makeEnemy } from '../../sim/entities.js';
import { stage } from '../vfx/biomes.js';
import { choices, cottagePlan, covers, options } from './plan.js';
import { buildCottage } from './cottage.js';
import { layOutElements } from './catalog.js';
import { buildingMaterials } from './textures.js';
import { chimneySmoke } from './smoke.js';

const titles = {size:'Size', wear:'Wear', ivy:'Ivy'};
/** The menus of the panel under their headings: the title of each choice in plan.js and of its values. */
const menus = {
  House:{storeys:['Storeys',{1:'One',2:'Two'}], roof:['Roof',{shingle:'Shingles',thatch:'Thatch'}], chimney:['Chimney',{outside:'Outside',inside:'Indoors'}]},
  Extensions:{wing:['Front wing',{none:'None',low:'One storey',tall:'Full height'}], leanTo:['Lean-to',{none:'None',yes:'Yes'}], canopy:['Door canopy',{none:'None',yes:'Yes'}]},
  Walls:{skin:['Wall style',{stone:'Fieldstone',timber:'Timber frame',plaster:'Plaster',boards:'Boards'}], gables:['Gables',{plain:'As walls',boards:'Boards'}]},
};
/** What a finished plan has for each choice, to show what the seed has picked. */
const picked = plan => ({storeys:plan.storeys, roof:plan.roof, chimney:plan.chimney.outside ? 'outside' : 'inside', wing:!plan.wing ? 'none' : plan.wingEave===plan.eave && plan.storeys===2 ? 'tall' : 'low',
  leanTo:plan.annex ? 'yes' : 'none', canopy:plan.canopy ? 'yes' : 'none', skin:plan.skin, gables:plan.boarded ? 'boards' : 'plain'});
const defaults = () => ({seed:718, ...Object.fromEntries([...Object.entries(choices).map(([id,all])=>[id,all[0]]),...Object.entries(options).map(([id,o])=>[id,o.initial])])});
const origin = {x:hx(stage.x,stage.y), z:hz(stage.x,stage.y)};

/** The building on the stage and its controls. `rebuild` is called when its outline changes. */
export function mountBuilding(r,panel,rebuild) {
  const choice = defaults();
  // A shared link keeps the house: seed, roof, the sliders in percent, then the storeys and other choices, such as `skin.boards`.
  const query = new URLSearchParams(location.search), saved = query.get('house')?.split('-');
  if (saved) {
    if (/^\d{1,10}$/.test(saved[0]) && +saved[0]<2**32) choice.seed = +saved[0];
    if (['auto','shingle','thatch'].includes(saved[1])) choice.roof = saved[1];
    Object.keys(titles).forEach((id,i)=>{ if (/^\d{1,3}$/.test(saved[i+2] || '')) choice[id] = Math.min(100,+saved[i+2])/100; });
  }
  for (const word of saved?.slice(5) || []) {
    const [id,value] = word.includes('.') ? word.split('.') : ['storeys',word];
    if (Object.hasOwn(choices,id) && choices[id].includes(value)) choice[id] = value;
  }
  let plan, model, smoke, shared, ready = false, staged = false, floor = 0, opened = 0, inside = false, figure = false, shown = false, kit = false, distant = false;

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
      select.add(new Option('Auto','auto'));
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
  tick('Show the distant model',on=>{ distant = on; model?.recede?.(on); });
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
      select.options[0].text = choice[id]==='auto' ? `Auto: ${names[id][now[id]].toLowerCase()}` : 'Auto'; // what the seed has picked
    }
    // A choice that this house has no room for.
    selects.canopy.disabled = !!plan.wing;
    selects.canopy.title = plan.wing ? 'Only a house without a front wing has a canopy' : '';
    selects.gables.disabled = plan.skin==='boards';
    selects.wing.options[3].disabled = plan.storeys===1;
    for (const {id,input} of sliders) { input.value = Math.round(choice[id]*100); input.oninput(); }
  }
  function apply() {
    plan = cottagePlan(choice);
    sync();
    clear();
    rebuild();
  }

  function clear() {
    model?.dispose(); smoke?.mesh.removeFromParent();
    model = null; staged = false;
    r.hearths = [];
  }
  /** Begin to paint the textures. A building that is chosen meanwhile waits for them behind the stage. Returns a promise for the start. */
  const prepare = () => (shared ||= buildingMaterials(r.lowPower,r.lowPower ? 2 : 8,query.get('work'))).materials.shop.begun;
  /** Bring the building on. The first one waits until its textures are painted and its shaders compiled. */
  function enter() {
    const own = model, on = () => { if (model!==own) return; r.scene.add(own.group); staged = true; r.gl.shadowMap.needsUpdate = true; };
    if (ready) on(); else Promise.all([shared.ready,r.warm(own.group)]).then(()=>{ ready = true; on(); });
  }
  function build() {
    if (kit) {
      model = layOutElements(shared.materials);
      model.group.position.set(origin.x,r.gy(origin.x,origin.z)+.12,origin.z);
      enter();
      return;
    }
    // Level the floor just above the highest ground under the house. The walls reach down to the rest.
    floor = -Infinity;
    const {main:{x0,x1,z0,z1},wing} = plan;
    for (let i=0;i<=8;i++) for (let j=0;j<=8;j++)
      floor = Math.max(floor,r.gy(origin.x+x0+(x1-x0)*i/8,origin.z+z0+((wing?.z1 ?? z1)-z0)*j/8));
    floor += .1;
    model = buildCottage(plan,shared.materials,(x,z)=>r.gy(origin.x+x,origin.z+z)-floor);
    model.group.position.set(origin.x,floor,origin.z);
    model.recede(distant);
    smoke ||= chimneySmoke();
    smoke.mesh.position.set(...model.flue);
    model.group.add(smoke.mesh);
    enter();
  }
  function stand() {
    const {entities} = r.view.state;
    delete entities.visitor;
    if (shown && figure) {
      const [x,z] = plan.door, [ox,oz] = plan.doorFacing;
      const [cx,cy] = worldToHex(origin.x+x+ox*1.5+oz*.55,origin.z+z+oz*1.5-ox*.55);
      entities.visitor = Object.assign(makeEnemy('bandit',cx,cy,'test'),{id:'visitor'});
    }
    r.lastScan = -Infinity;
  }

  plan = cottagePlan(choice);
  sync();
  return {
    prepare,
    /** Changes whenever the ground around the building has to be dressed again. */
    get key() { return JSON.stringify([choice.seed,choice.size,choice.storeys,choice.wing,choice.leanTo,kit]); },
    get address() { return [choice.seed,choice.roof,...sliders.map(({id})=>Math.round(choice[id]*100)),...(choice.storeys==='auto' ? [] : [choice.storeys]),
      ...Object.keys(selects).filter(id=>id!=='roof' && id!=='storeys' && choice[id]!==choices[id][0]).map(id=>id+'.'+choice[id])].join('-'); },
    built:(x,z)=>kit ? Math.abs(x-origin.x)<7.6 && Math.abs(z-origin.z)<8.4 : covers(plan,x-origin.x,z-origin.z,.12),
    /** Put the building on freshly made ground, or take it away. */
    show(on) {
      shown = on;
      clear();
      if (on) { prepare(); build(); }
      stand();
      r.gl.shadowMap.needsUpdate = true;
    },
    update(dt,seconds) {
      if (!staged) return;
      const camera = r.camera.position, day = daylight(r.view.state.time);
      shared.materials.glow.color.setScalar(1.15-.35*day); // a small warm accent by day; at night it carries the picture
      shared.materials.day.color.setRGB(.1+1.5*day,.13+1.5*day,.24+1.36*day); // the sky behind the windows
      if (kit) return;
      const target = inside ? 1 : 0, before = opened;
      const step = Math.max(0,dt)*2.5; // the page's first frame can start before its clock
      opened += Math.max(-step,Math.min(step,target-opened));
      model.swing(opened*opened*(3-2*opened));
      if (model.view(inside,camera.x-origin.x,camera.z-origin.z) || opened!==before) r.gl.shadowMap.needsUpdate = true;
      smoke.uniforms.seconds.value = seconds;
      smoke.uniforms.daylight.value = day;
      smoke.mesh.visible = !inside;
      const at = ([x,y,z],extra) => ({x:origin.x+x, y:floor+y, z:origin.z+z, ...extra});
      r.hearths = [at(model.lamp,{light:.5*(1-day)})];
      // The renderer keeps its lights 2.5 m apart, so a window beside the lantern would switch it off.
      if (day<.9) for (const w of model.windows) if (Math.hypot(w[0]-model.lamp[0],w[2]-model.lamp[2])>2.5) r.hearths.push(at(w,{light:.32*(1-day)}));
      if (inside) for (const fire of model.hearths) r.hearths.push(at(fire,{flame:.4, light:.35+.6*(1-day)}));
    },
    get triangles() { return staged ? model.triangles : undefined; },
    get model() { return model; },
  };
}
