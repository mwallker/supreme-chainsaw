import { hx, hz, worldToHex } from '../../sim/hex.js';
import { daylight } from '../../sim/light.js';
import { makeEnemy } from '../../sim/entities.js';
import { stage } from '../vfx/biomes.js';
import { cottagePlan, covers, options } from './plan.js';
import { buildCottage } from './cottage.js';
import { layOutElements } from './catalog.js';
import { buildingMaterials } from './textures.js';
import { chimneySmoke } from './smoke.js';

const titles = {size:'Size', wear:'Wear', ivy:'Ivy'};
const origin = {x:hx(stage.x,stage.y), z:hz(stage.x,stage.y)};

/** The building on the stage and its controls. `rebuild` is called when its outline changes. */
export function mountBuilding(r,panel,rebuild) {
  const choice = {seed:718, roof:'auto', storeys:'auto', ...Object.fromEntries(Object.entries(options).map(([id,o])=>[id,o.initial]))};
  // A shared link keeps the house: seed, roof, the sliders in percent, then the storeys.
  const saved = new URLSearchParams(location.search).get('house')?.split('-');
  if (saved) {
    if (/^\d{1,10}$/.test(saved[0]) && +saved[0]<2**32) choice.seed = +saved[0];
    if (['auto','shingle','thatch'].includes(saved[1])) choice.roof = saved[1];
    Object.keys(titles).forEach((id,i)=>{ if (/^\d{1,3}$/.test(saved[i+2] || '')) choice[id] = Math.min(100,+saved[i+2])/100; });
  }
  if (['1','2'].includes(saved?.[5])) choice.storeys = saved[5];
  let plan, model, smoke, shared, floor = 0, opened = 0, inside = false, figure = false, shown = false, kit = false, distant = false;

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
  const roof = row('Roof',make('select',{id:'houseRoof'}));
  for (const [id,name] of [['auto','From seed'],['shingle','Shingles'],['thatch','Thatch']]) roof.add(new Option(name,id));
  const storeys = row('Storeys',make('select',{id:'houseStoreys'}));
  for (const [id,name] of [['auto','From seed'],['1','One'],['2','Two']]) storeys.add(new Option(name,id));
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
  tick('Look inside',on=>{ inside = on; });
  tick('Show a bandit for scale',on=>{ figure = on; stand(); });
  tick('Show the distant model',on=>{ distant = on; model?.recede?.(on); });
  tick('Show the building elements',on=>{ kit = on; clear(); rebuild(); });
  const reset = make('button',{textContent:'Reset building settings'});
  panel.append(reset);
  seed.onchange = ()=>{ if (!seed.checkValidity()) { seed.reportValidity(); return; } choice.seed = seed.valueAsNumber; apply(); };
  roof.onchange = ()=>{ choice.roof = roof.value; apply(); };
  storeys.onchange = ()=>{ choice.storeys = storeys.value; apply(); };
  another.onclick = ()=>{ choice.seed = Math.floor(Math.random()*1e5); apply(); };
  reset.onclick = ()=>{
    Object.assign(choice,{seed:718, roof:'auto', storeys:'auto'});
    for (const {id} of sliders) choice[id] = options[id].initial;
    apply();
  };
  function sync() {
    seed.value = choice.seed;
    roof.value = choice.roof;
    storeys.value = choice.storeys;
    for (const {id,input} of sliders) { input.value = Math.round(choice[id]*100); input.oninput(); }
  }
  function apply() {
    plan = cottagePlan(choice);
    sync();
    clear();
    rebuild();
  }

  function clear() {
    model?.dispose(); smoke?.dispose();
    model = smoke = null;
    r.hearths = [];
  }
  function build() {
    shared ||= buildingMaterials(r.lowPower,r.lowPower ? 2 : 8);
    if (kit) {
      model = layOutElements(shared.materials);
      model.group.position.set(origin.x,r.gy(origin.x,origin.z)+.12,origin.z);
      r.scene.add(model.group);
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
    r.scene.add(model.group);
    smoke = chimneySmoke();
    smoke.mesh.position.set(...model.flue);
    model.group.add(smoke.mesh);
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
    /** Changes whenever the ground around the building has to be dressed again. */
    get key() { return JSON.stringify([choice.seed,choice.size,choice.roof,choice.storeys,kit]); },
    get address() { return [choice.seed,choice.roof,...sliders.map(({id})=>Math.round(choice[id]*100)),...(choice.storeys==='auto' ? [] : [choice.storeys])].join('-'); },
    built:(x,z)=>kit ? Math.abs(x-origin.x)<7.6 && Math.abs(z-origin.z)<8.4 : covers(plan,x-origin.x,z-origin.z,.12),
    /** Put the building on freshly made ground, or take it away. */
    show(on) {
      shown = on;
      clear();
      if (on) build();
      stand();
      r.gl.shadowMap.needsUpdate = true;
    },
    update(dt,seconds) {
      if (!model) return;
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
    get triangles() { return model?.triangles; },
    get model() { return model; },
  };
}
