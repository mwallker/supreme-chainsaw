import { idsOf } from '../../data/enums.js';
import { AUTO } from '../enums.js';
import { inMetres } from '../../data/scale.js';
import { hx, hz, worldToHex } from '../../gameplay/hex.js';
import { mulberry32 } from '../../rng.js';
import { stage } from '../vfx/biomes.js';
import { createCreature, createTrees, prepareTrees } from '../models/world-models.js';
import { kinds, options, treePlan } from '../../blueprints/tree.js';
import { species } from '../../blueprints/tree-species.js';

const titles = {size:'Size', leaves:'Foliage', age:'Age', burnt:'Burnt'};
const scenes = {one:'One tree', heights:'Eight seeds', shapes:'All shapes', seasons:'All seasons', fire:'Burning down', grove:'Grove'};
const SCENE = idsOf(scenes);
const defaults = () => ({seed:718, species:AUTO, shape:AUTO, season:AUTO, scene:SCENE.ONE, ...Object.fromEntries(Object.entries(options).map(([id,o])=>[id,o.initial]))});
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

  let plan, wood, coming, woodsman, shown = false, figure = false, distant = false, still = false;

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
  select('species','Species',[[AUTO,'Auto'],...kinds.map(k=>[k,species[k].title])]);
  select('shape','Shape',[[AUTO,'Auto']]);
  select('season','Season',[[AUTO,'Auto']]);
  const sliders = Object.entries(titles).map(([id,title])=>{
    const output = make('output',{htmlFor:'tree-'+id}), input = make('input',{type:'range', id:'tree-'+id, min:0, max:100});
    row(title,input,output);
    input.oninput = ()=>{ output.value = input.value+'%'; };
    input.onchange = ()=>{ choice[id] = input.valueAsNumber/100; apply(); };
    return {id,input};
  });
  const tall = make('output',{id:'treeHeight'}); // in real metres
  panel.append(tall);
  heading('View');
  select('scene','Show',Object.entries(scenes));
  const tick = (title,onchange)=>{ const input = make('input',{type:'checkbox'}); input.onchange = ()=>onchange(input.checked); return row(title,input); };
  tick('Show a bandit for scale',on=>{ figure = on; stand(); });
  tick('Show the distant model',on=>{ distant = on; for (const w of [wood,coming]) if (w) w.distant = on; });
  tick('No wind',on=>{ still = on; });
  const reset = make('button',{textContent:'Reset tree'});
  panel.append(reset);
  seed.onchange = ()=>{ if (!seed.checkValidity()) { seed.reportValidity(); return; } choice.seed = seed.valueAsNumber; apply(); };
  another.onclick = ()=>{ choice.seed = Math.floor(Math.random()*1e5); apply(); };
  reset.onclick = ()=>{ Object.assign(choice,defaults()); apply(); };
  /** Fill a menu with what this species has. Its first entry says what the seed has picked. */
  function fill(id,list) {
    const s = selects[id];
    s.replaceChildren(new Option(choice[id]===AUTO ? 'Auto: '+list[plan[id]].title.toLowerCase() : 'Auto',AUTO),...Object.entries(list).map(([value,{title}])=>new Option(title,value)));
    s.value = choice[id];
  }
  function sync() {
    const own = species[plan.species];
    seed.value = choice.seed;
    tall.value = `${inMetres(plan.high).toFixed(0)} m high, crown ${inMetres(plan.reach*2).toFixed(0)} m wide. A person is 1.8 m.`;
    selects.species.value = choice.species;
    selects.species.options[0].text = choice.species===AUTO ? 'Auto: '+own.title.toLowerCase() : 'Auto';
    fill('shape',own.shapes); fill('season',own.seasons);
    selects.scene.value = choice.scene;
    for (const {id,input} of sliders) { input.value = Math.round(choice[id]*100); input.oninput(); }
  }
  function decide() {
    choice.biome = r.scenery?.biome?.id; // the palette of the ground, see data/palettes.js
    plan = treePlan(choice);
    if (choice.shape!==AUTO && !species[plan.species].shapes[choice.shape]) { choice.shape = AUTO; plan = treePlan(choice); } // the new species does not grow like that
    sync();
  }
  function apply() { decide(); if (shown) build(); api.changed?.(); }

  // ---- trees
  /** Rows across the usual view, one behind the other: the river runs in front. */
  const lined = (list,wide) => list.map((own,i)=>{
    const gap = 1.5*Math.max(...list.map(p=>p.reach)), rows = Math.ceil(list.length/wide), k = Math.floor(i/wide), many = Math.min(wide,list.length-k*wide), a = (i%wide-(many-1)/2)*gap, b = (k-rows+.25)*gap*.95, c = Math.SQRT1_2;
    return {plan:own, x:origin.x+(a+b)*c, z:origin.z+(b-a)*c};
  });
  let placed = [];
  function trees() {
    const own = species[plan.species];
    if (choice.scene===SCENE.HEIGHTS) return lined(Array.from({length:8},(_,i)=>treePlan({...choice, seed:choice.seed+i, species:plan.species, shape:plan.shape, season:plan.season})),4);
    if (choice.scene===SCENE.SHAPES) return lined(Object.keys(own.shapes).map((shape,i)=>treePlan({...choice, seed:choice.seed+i, species:plan.species, shape, season:plan.season})),own.evergreen ? 3 : 4);
    if (choice.scene===SCENE.SEASONS) return lined(Object.keys(own.seasons).map(season=>treePlan({...choice, species:plan.species, shape:plan.shape, season})),4);
    if (choice.scene===SCENE.FIRE) return lined([0,.25,.5,.75,1].map(burnt=>treePlan({...choice, species:plan.species, shape:plan.shape, season:plan.season, burnt})),5);
    if (choice.scene===SCENE.GROVE) {
      // A wood of a few plans, each of which stands in it many times. It leaves the water and the paths free.
      const rand = mulberry32(choice.seed), some = choice.species===AUTO ? kinds : [plan.species], plans = some.flatMap(k=>Array.from({length:some.length>1 ? 2 : 5},(_,i)=>treePlan({...choice, seed:choice.seed+i*17, species:k, season:plan.season}))), list = [];
      for (let tries=0;tries<900 && list.length<70;tries++) {
        const x = 3+rand()*34, z = 2.5+rand()*28, y = r.gy(x,z), size = .8+.3*rand(), kin = Math.floor(rand()*plans.length), warm = .92+.16*rand();
        if (y<-.02 || r.view.map.tile(...worldToHex(x,z))===undefined || list.some(t=>Math.hypot(t.x-x,t.z-z)<.5*(t.plan.reach+plans[kin].reach)) || Math.hypot(x-origin.x,z-origin.z)<2.6) continue;
        list.push({plan:plans[kin], x, z, yaw:rand()*Math.PI*2, scale:size, tint:[warm,.95+.1*rand(),2-warm-.06]});
      }
      return list;
    }
    return [{plan,...origin}];
  }
  function clear() { for (const w of [wood,coming]) w?.remove(); wood = coming = null; }
  /** Grow the trees that are chosen. The ones on the stage stay until the new ones can take their place. */
  function build() {
    prepare();
    if (coming!==wood) coming?.remove();
    const next = coming = createTrees(r,placed = trees());
    next.distant = distant;
    next.ready.then(stands=>{
      if (!stands || coming!==next) return;
      wood?.remove();
      wood = next;
    });
  }
  const prepare = () => prepareTrees(r,query.get('work')).begun;
  function stand() {
    woodsman?.remove();
    woodsman = shown && figure ? createCreature(r,'creature:bandit',{x:origin.x+1.5, z:origin.z+.5}) : null;
  }
  decide();
  const api = {
    prepare,
    get key() { return 'tree'; },
    /** Where its trees stand, as {plan, x, z, yaw, scale}. */
    get places() { return placed; },
    /** How the camera sees all of it: the zoom, and the height to look at. */
    get zoom() { return (choice.scene===SCENE.ONE ? 10 : 6)/plan.high; },
    get focusHeight() { return plan.high*.45; },
    turf:true, // no path is worn where trees stand
    get address() { return [choice.seed,...['species','shape','season'].filter(id=>choice[id]!==AUTO).map(id=>choice[id]),...sliders.map(({id})=>Math.round(choice[id]*100)),...(choice.scene===SCENE.ONE ? [] : [choice.scene])].join('-'); },
    built:()=>false,
    show(on) {
      shown = on;
      if (on) { decide(); build(); } else clear(); // the biome may have changed
      stand();
      r.gl.shadowMap.needsUpdate = true;
    },
    /** Whether the wind is switched off. The switch is in this panel, so it counts only while the panel is there. */
    get still() { return shown && still; },
    get triangles() { return wood?.model.triangles; },
    get model() { return wood?.model; },
  };
  return api;
}
