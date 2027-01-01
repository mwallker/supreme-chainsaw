import { BARREL, idsOf } from '../../data/enums.js';
import { AUTO, GOODS_KIND } from '../enums.js';
import { CELL, ROW, hx, hz, worldToHex } from '../../gameplay/hex.js';
import { stage } from '../vfx/biomes.js';
import { createCreature, createGoods } from '../models/world-models.js';
import { prepareGoods } from './goods.js';
import { choices, goodsPlan, kinds, options, wood as woods } from './plan.js';
import { stains } from '../../blueprints/woods.js';

const titles = {barrel:'Barrel', crate:'Crate', chest:'Chest', strongbox:'Strongbox'};
/** The menus of each kind: the title of each choice in plan.js and of its values. */
const menus = {
  barrel:{shape:['Shape',{stout:'Stout',tall:'Tall',keg:'Keg',tub:'Tub'}], top:['Top',{lid:'Lid',open:'Open'}], hoops:['Hoops',{iron:'Iron',rope:'Rope',withy:'Split willow'}]},
  crate:{shape:['Build',{framed:'Framed',slatted:'Slats with gaps',strapped:'Iron straps'}], brace:['Braces',{none:'None',slant:'Slanting',cross:'Crossed'}], boards:['Boards',{level:'Level',upright:'Upright'}], top:['Top',{lid:'Lid',open:'Open'}]},
  chest:{trim:['Corners',{iron:'Iron',timber:'Timber'}], size:['Size',{small:'Small',long:'Long'}]},
};
menus.strongbox = menus.chest;
/** What the game knows of a thing, and shows on it. */
const lids = {shut:'Shut',locked:'Locked',open:'Open'};
const states = {barrel:{empty:'Nothing',water:'Water',oil:'Oil',poison:'Poison',powder:'Powder'}, crate:null, chest:lids, strongbox:lids};
const scenes = {one:'One', seeds:'Twelve seeds', states:'All states', yard:'All kinds', woods:'All woods'};
/** What is shown, and how: the keys of `scenes` and of the `states`. */
const SCENE = idsOf(scenes), STATE = Object.freeze({EMPTY:'empty', LOCKED:'locked', OPEN:'open'});
const origin = {x:hx(stage.x,stage.y), z:hz(stage.x,stage.y)};
const defaults = () => ({kind:GOODS_KIND.BARREL, seed:718, scene:SCENE.ONE, state:AUTO, wood:woods[0], wear:options.wear.initial, ...Object.fromEntries(kinds.flatMap(k=>Object.keys(choices[k]).map(id=>[id+'.'+k,AUTO])))});
const has = (o,k) => !!o && Object.hasOwn(o,k);

/** Barrels, crates and chests on the stage and their controls. */
export function mountGoods(r,panel) {
  const choice = defaults(), query = new URLSearchParams(location.search);
  // A shared link keeps the thing: its kind, seed and wear in percent, then the other choices such as `trim.iron`.
  const saved = query.get('goods')?.split('-') || [];
  if (kinds.includes(saved[0])) choice.kind = saved[0];
  if (/^\d{1,10}$/.test(saved[1] || '') && +saved[1]<2**32) choice.seed = +saved[1];
  if (/^\d{1,3}$/.test(saved[2] || '')) choice.wear = Math.min(100,+saved[2])/100;
  for (const word of saved.slice(3)) {
    const [id,value] = word.split('.');
    if (id==='scene' && has(scenes,value)) choice.scene = value; else if (id==='state' && has(states[choice.kind],value)) choice.state = value;
    else if (id==='wood' && woods.includes(value)) choice.wood = value;
    else if (choices[choice.kind][id]?.includes(value)) choice[id+'.'+choice.kind] = value;
  }
  let things = [], visitor = null, shown = false, figure = false;

  // ---- controls
  const make = (tag,props) => Object.assign(document.createElement(tag),props);
  const row = (title,control,output) => { const label = make('label'); label.append(title,...(output ? [output] : []),control); panel.append(label); return control; };
  const heading = text => panel.append(make('h3',{textContent:text}));
  const menu = (id,title,values,change = ()=>{}) => {
    const s = row(title,make('select',{id:'goods-'+id.replace('.','-')}));
    for (const [value,name] of Object.entries(values)) s.add(new Option(name,value));
    s.onchange = ()=>{ choice[id] = s.value; change(); apply(); };
    return s;
  };
  const kind = menu('kind','Kind',titles,()=>{ choice.state = AUTO; });
  const seed = row('Seed',make('input',{type:'number', id:'goodsSeed', min:0, max:2**32-1, required:true})), another = make('button',{textContent:'Another one'});
  panel.append(another);
  heading('How it is made');
  const selects = kinds.flatMap(k=>Object.entries(menus[k]).map(([id,[title,values]])=>({k,id,values,select:menu(id+'.'+k,title,{auto:'Auto',...values})})));
  const wood = menu('wood','Wood',{...Object.fromEntries(Object.entries(stains).map(([id,{title}])=>[id,title])),auto:'Auto'});
  const output = make('output',{htmlFor:'goods-wear'}), wear = row('Wear',make('input',{type:'range', id:'goods-wear', min:0, max:100}),output);
  wear.oninput = ()=>{ output.value = wear.value+'%'; };
  wear.onchange = ()=>{ choice.wear = wear.valueAsNumber/100; apply(); };
  const state = menu('state','State',{});
  heading('View');
  const scene = menu('scene','Show',scenes), scale = row('Show a bandit for scale',make('input',{type:'checkbox'})), reset = make('button',{textContent:'Reset'});
  scale.onchange = ()=>{ figure = scale.checked; stand(); };
  panel.append(reset);
  seed.onchange = ()=>{ if (!seed.checkValidity()) { seed.reportValidity(); return; } choice.seed = seed.valueAsNumber; apply(); };
  another.onclick = ()=>{ choice.seed = Math.floor(Math.random()*1e5); apply(); };
  reset.onclick = ()=>{ Object.assign(choice,defaults(),{kind:choice.kind}); apply(); };

  /** What createGoods() takes for a kind: the choices, and the fields that the game would have for a state. */
  const order = (k = choice.kind,own = choice.seed,as = choice.state) => ({seed:own, wear:choice.wear, wood:choice.wood, ...Object.fromEntries(Object.keys(choices[k]).map(id=>[id,choice[id+'.'+k]])),
    ...(k===GOODS_KIND.BARREL ? {liquid:as===AUTO ? STATE.EMPTY : as} : states[k]===lids ? {locked:as===STATE.LOCKED, open:as===STATE.OPEN} : {})});
  function sync() {
    const {look,wood:stain} = goodsPlan({kind:choice.kind,...order()}), own = states[choice.kind];
    kind.value = choice.kind; seed.value = choice.seed; scene.value = choice.scene; wood.value = choice.wood;
    wood.options[woods.length-1].text = choice.wood===AUTO ? 'Auto: '+stains[stain].title.toLowerCase() : 'Auto';
    wear.value = Math.round(choice.wear*100); wear.oninput();
    for (const {k,id,values,select} of selects) {
      select.parentElement.hidden = k!==choice.kind;
      select.value = choice[id+'.'+k];
      if (k===choice.kind) select.options[0].text = select.value===AUTO ? 'Auto: '+values[look[id]].toLowerCase() : 'Auto'; // what the seed has picked
    }
    state.parentElement.hidden = !own;
    state.replaceChildren(...Object.entries(own || {}).map(([value,name])=>new Option(name,value)));
    if (own) state.value = choice.state===AUTO ? Object.keys(own)[0] : choice.state;
    scene.options[2].disabled = !own;
    if (!own && choice.scene===SCENE.STATES) scene.value = choice.scene = SCENE.ONE;
  }
  function apply() { sync(); if (shown) build(); api.changed?.(); }

  // ---- things
  /** Rows across the usual view, each thing on the middle of a cell. Two cells along a row of the grid that runs away to the right, or one step square to it, leave a cell's room between things. */
  const lined = (list,wide) => list.map((made,i)=>{
    const rows = Math.ceil(list.length/wide), k = Math.floor(i/wide), many = Math.min(wide,list.length-k*wide), a = i%wide-Math.floor(many/2), b = k-Math.floor(rows/2);
    const [x,y] = worldToHex(origin.x+(a+b*.75*2)*CELL,origin.z+(b-a*2)*ROW*CELL);
    return [made,{x:hx(x,y), z:hz(x,y)}];
  });
  function list() {
    const {kind:k,seed:s} = choice, more = i=>s+i*17;
    if (choice.scene===SCENE.SEEDS) return lined(Array.from({length:12},(_,i)=>[k,order(k,more(i))]),4);
    if (choice.scene===SCENE.STATES) return lined(Object.keys(states[k]).map(as=>[k,order(k,s,as)]),5);
    if (choice.scene===SCENE.WOODS) return lined(kinds.flatMap(own=>Object.keys(stains).map(id=>[own,{...order(own,s,AUTO),wood:id}])),5);
    if (choice.scene===SCENE.YARD) return lined(kinds.flatMap((own,j)=>Array.from({length:4},(_,i)=>[own,order(own,more(i),own===GOODS_KIND.BARREL ? [STATE.EMPTY,BARREL.WATER,BARREL.OIL,BARREL.POWDER][i] : states[own]===lids && i===3-j%2 ? (j%2 ? STATE.LOCKED : STATE.OPEN) : AUTO)])),4);
    return lined([[k,order()]],1);
  }
  function clear() { for (const t of things) t.remove(); things = []; }
  function build() {
    clear();
    things = list().map(([[k,made],place],i)=>createGoods(r,k,{...place, yaw:Math.PI/4+.35+(choice.scene===SCENE.ONE ? 0 : ((i*7)%5-2)*.12), ...made}));
  }
  function stand() {
    visitor?.remove();
    visitor = shown && figure ? createCreature(r,'creature:bandit',{x:origin.x+(choice.scene===SCENE.ONE ? .8 : 2.2), z:origin.z-(choice.scene===SCENE.ONE ? .8 : 2.2)}) : null;
  }
  sync();
  const api = {
    prepare:()=>{ prepareGoods(r); },
    get address() { return [choice.kind,choice.seed,Math.round(choice.wear*100),...Object.keys(choices[choice.kind]).filter(id=>choice[id+'.'+choice.kind]!==AUTO).map(id=>id+'.'+choice[id+'.'+choice.kind]),
      ...(choice.wood===woods[0] ? [] : ['wood.'+choice.wood]),...(choice.state===AUTO ? [] : ['state.'+choice.state]),...(choice.scene===SCENE.ONE ? [] : ['scene.'+choice.scene])].join('-'); },
    show(on) { shown = on; if (on) build(); else clear(); stand(); },
  };
  return api;
}
