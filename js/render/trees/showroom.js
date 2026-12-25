import { hx, hz, worldToHex } from '../../sim/hex.js';
import { makeEnemy } from '../../sim/entities.js';
import { mulberry32 } from '../../rng.js';
import { stage } from '../vfx/biomes.js';
import { kinds, options, treePlan } from './plan.js';
import { species } from './species.js';
import { treeMaterials } from './textures.js';
import { plantTrees } from './tree.js';

const titles = {size:'Size', leaves:'Foliage', age:'Age', burnt:'Burnt'};
const scenes = {one:'One tree', shapes:'All shapes', seasons:'All seasons', fire:'Burning down', grove:'Grove'};
const defaults = () => ({seed:718, species:'auto', shape:'auto', season:'auto', scene:'one', ...Object.fromEntries(Object.entries(options).map(([id,o])=>[id,o.initial]))});
const origin = {x:hx(stage.x,stage.y), z:hz(stage.x,stage.y)};
const all = id => [...new Set(kinds.flatMap(k=>Object.keys(species[k][id])))];

/** The trees on the stage and their controls. */
export function mountTrees(r,panel) {
  const choice = defaults(), query = new URLSearchParams(location.search), shapes = all('shapes'), seasons = all('seasons');
  // A shared link keeps the tree: its seed, then the names of what was chosen and the sliders in percent, in any order.
  const saved = query.get('tree')?.split('-') || [], numbers = saved.filter(w=>/^\d{1,10}$/.test(w)).map(Number);
  if (numbers.length && numbers[0]<2**32) choice.seed = numbers[0];
  Object.keys(titles).forEach((id,i)=>{ if (numbers[i+1]<=100) choice[id] = numbers[i+1]/100; });
  for (const word of saved) for (const [id,list] of [['species',kinds],['shape',shapes],['season',seasons],['scene',Object.keys(scenes)]]) if (list.includes(word)) choice[id] = word;

  let plan, model, coming, shared, shown = false, figure = false, distant = false, still = false;

  // ---- controls
  const make = (tag,props) => Object.assign(document.createElement(tag),props);
  const row = (title,control,output) => { const label = make('label'); label.append(title,...(output ? [output] : []),control); panel.append(label); return control; };
  const seed = row('Seed',make('input',{type:'number', id:'treeSeed', min:0, max:2**32-1, required:true})), another = make('button',{textContent:'Another tree'});
  panel.append(another);
  const heading = text => panel.append(make('h3',{textContent:text}));
  const selects = {}, select = (id,title,values)=>{
    const s = selects[id] = row(title,make('select',{id:'tree-'+id}));
    for (const [value,name] of values) s.add(new Option(name,value));
    s.onchange = ()=>{ choice[id] = s.value; apply(); };
  };
  heading('Tree');
  select('species','Species',[['auto','Auto'],...kinds.map(k=>[k,species[k].title])]);
  select('shape','Shape',[['auto','Auto']]);
  select('season','Season',[['auto','Auto']]);
  const sliders = Object.entries(titles).map(([id,title])=>{
    const output = make('output',{htmlFor:'tree-'+id}), input = make('input',{type:'range', id:'tree-'+id, min:0, max:100});
    row(title,input,output);
    input.oninput = ()=>{ output.value = input.value+'%'; };
    input.onchange = ()=>{ choice[id] = input.valueAsNumber/100; apply(); };
    return {id,input};
  });
  heading('View');
  select('scene','Show',Object.entries(scenes));
  const tick = (title,onchange)=>{ const input = make('input',{type:'checkbox'}); input.onchange = ()=>onchange(input.checked); return row(title,input); };
  tick('Show a bandit for scale',on=>{ figure = on; stand(); });
  tick('Show the distant model',on=>{ distant = on; model?.recede(on); });
  tick('No wind',on=>{ still = on; });
  const reset = make('button',{textContent:'Reset tree'});
  panel.append(reset);
  seed.onchange = ()=>{ if (!seed.checkValidity()) { seed.reportValidity(); return; } choice.seed = seed.valueAsNumber; apply(); };
  another.onclick = ()=>{ choice.seed = Math.floor(Math.random()*1e5); apply(); };
  reset.onclick = ()=>{ Object.assign(choice,defaults()); apply(); };
  /** Fill a menu with what this species has. Its first entry says what the seed has picked. */
  function fill(id,list) {
    const s = selects[id];
    s.replaceChildren(new Option(choice[id]==='auto' ? 'Auto: '+list[plan[id]].title.toLowerCase() : 'Auto','auto'),...Object.entries(list).map(([value,{title}])=>new Option(title,value)));
    s.value = choice[id];
  }
  function sync() {
    const own = species[plan.species];
    seed.value = choice.seed;
    selects.species.value = choice.species;
    selects.species.options[0].text = choice.species==='auto' ? 'Auto: '+own.title.toLowerCase() : 'Auto';
    fill('shape',own.shapes); fill('season',own.seasons);
    selects.scene.value = choice.scene;
    for (const {id,input} of sliders) { input.value = Math.round(choice[id]*100); input.oninput(); }
  }
  function decide() {
    choice.biome = r.scenery?.biome?.id; // the palette of the ground, see vfx/palettes.js
    plan = treePlan(choice);
    if (choice.shape!=='auto' && !species[plan.species].shapes[choice.shape]) { choice.shape = 'auto'; plan = treePlan(choice); } // the new species does not grow like that
    sync();
  }
  function apply() { decide(); if (shown) build(); api.changed?.(); }

  // ---- trees
  /** Stand a tree at x, z. What grows and lies at its foot follows the ground. */
  const place = (plan,x,z,yaw=0,scale=1,tint) => {
    const y = r.gy(x,z);
    const rise = (dx,dz)=>Math.max(-.3,Math.min(.3,r.gy(x+dx,z+dz)-y));
    if (scale===1) {
      for (const h of [...plan.herbs,...plan.tufts,...plan.stones]) h.at[1] = rise(h.at[0],h.at[2]);
      for (const s of plan.spurs) s.ground = s.points.map(p=>rise(p[0],p[2]));
    }
    return {plan, at:[x,y,z], yaw, scale, tint};
  };
  /** Rows across the usual view, one behind the other: the river runs in front. */
  const lined = (list,gap,wide) => list.map((own,i)=>{
    const rows = Math.ceil(list.length/wide), k = Math.floor(i/wide), many = Math.min(wide,list.length-k*wide), a = (i%wide-(many-1)/2)*gap, b = (k-rows+.25)*gap*.95, c = Math.SQRT1_2;
    return place(own,origin.x+(a+b)*c,origin.z+(b-a)*c);
  });
  function trees() {
    const own = species[plan.species];
    if (choice.scene==='shapes') return lined(Object.keys(own.shapes).map((shape,i)=>treePlan({...choice, seed:choice.seed+i, species:plan.species, shape, season:plan.season})),6,own.evergreen ? 3 : 4);
    if (choice.scene==='seasons') return lined(Object.keys(own.seasons).map(season=>treePlan({...choice, species:plan.species, shape:plan.shape, season})),5.6,4);
    if (choice.scene==='fire') return lined([0,.25,.5,.75,1].map(burnt=>treePlan({...choice, species:plan.species, shape:plan.shape, season:plan.season, burnt})),5.6,5);
    if (choice.scene==='grove') {
      // A wood of a few plans, each of which stands in it many times. It leaves the water and the paths free.
      const rand = mulberry32(choice.seed), some = choice.species==='auto' ? kinds : [plan.species], plans = some.flatMap(k=>Array.from({length:some.length>1 ? 2 : 5},(_,i)=>treePlan({...choice, seed:choice.seed+i*17, species:k, season:plan.season}))), list = [];
      for (let tries=0;tries<900 && list.length<70;tries++) {
        const x = 3+rand()*34, z = 2.5+rand()*28, y = r.gy(x,z), size = .72+.5*rand(), kin = Math.floor(rand()*plans.length), warm = .92+.16*rand();
        if (y<-.02 || r.view.map.tile(...worldToHex(x,z))===undefined || list.some(t=>Math.hypot(t.at[0]-x,t.at[2]-z)<2.5) || Math.hypot(x-origin.x,z-origin.z)<2.6) continue;
        list.push(place(plans[kin],x,z,rand()*Math.PI*2,size,[warm,.95+.1*rand(),2-warm-.06]));
      }
      return list;
    }
    return [place(plan,origin.x,origin.z)];
  }
  function clear() { coming?.dispose(); if (model!==coming) model?.dispose(); model = coming = null; }
  /** Grow the trees that are chosen. The ones on the stage stay until the new ones can take their place. */
  function build() {
    prepare();
    if (coming && coming!==model) coming.dispose();
    const next = coming = plantTrees(trees(),shared);
    next.recede(distant);
    next.ready.then(async done=>{
      if (!done || coming!==next) return;
      await r.warm(next.group);
      if (coming!==next) return;
      model?.dispose();
      model = next;
      r.scene.add(next.group);
      r.gl.shadowMap.needsUpdate = true;
    });
  }
  const prepare = () => (shared ||= treeMaterials(r.lowPower,r.lowPower ? 2 : 8,query.get('work'))).shop.begun;
  function stand() {
    const {entities} = r.view.state;
    delete entities.woodsman;
    if (shown && figure) {
      const [cx,cy] = worldToHex(origin.x+1.5,origin.z+.5);
      entities.woodsman = Object.assign(makeEnemy('bandit',cx,cy,'test'),{id:'woodsman'});
    }
    r.lastScan = -Infinity;
  }
  decide();
  const api = {
    prepare,
    get key() { return 'tree'; },
    turf:true, // no path is worn where trees stand
    get address() { return [choice.seed,...['species','shape','season'].filter(id=>choice[id]!=='auto').map(id=>choice[id]),...sliders.map(({id})=>Math.round(choice[id]*100)),...(choice.scene==='one' ? [] : [choice.scene])].join('-'); },
    built:()=>false,
    show(on) {
      shown = on;
      if (on) { decide(); build(); } else clear(); // the biome may have changed
      stand();
      r.gl.shadowMap.needsUpdate = true;
    },
    /** Whether the wind is switched off. The switch is in this panel, so it counts only while the panel is there. */
    get still() { return shown && still; },
    update() { model?.look(r.camera); },
    get triangles() { return model?.triangles; },
    get model() { return model; },
  };
  return api;
}
