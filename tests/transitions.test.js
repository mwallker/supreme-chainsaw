import assert from 'node:assert/strict';
import { ignitionAt, bakeArrival, origins, transitions } from '../js/render/vfx/transitions.js';

const settings = {x:0,z:0,drops:24,seed:17};
function field(preset,options) {
  const values = new Float32Array(101*101);
  bakeArrival(values,101,origins(preset.spread,options));
  return values;
}
const middle = 50*101+50;
const freeze = field(transitions.freeze,settings);
assert.equal(freeze[middle],0);
assert.ok(freeze[middle+10] < freeze[middle+40]);
assert.equal(freeze[middle+10],freeze[middle-10]);
assert.ok(field(transitions.freeze,{...settings,x:0.5})[middle+25] < 5);

const spots = origins('spots',settings);
assert.equal(spots.length,24);
assert.ok(spots.every(([x,z])=>Math.hypot(x,z)<=0.84));
assert.ok(spots[0][2] < spots.at(-1)[2]);
const rain = field(transitions.rain,settings);
assert.deepEqual(rain,field(transitions.rain,settings));
assert.notDeepEqual(rain,field(transitions.rain,{...settings,seed:18}));
for (const map of [freeze,rain]) {
  assert.ok(map.every(v=>Number.isInteger(v) && v>=0 && v<=255));
  assert.ok(map.includes(255));
}
assert.deepEqual(field(transitions.ignition,settings),freeze);
const growth = (progress,red) => ignitionAt(-0.2,0.3,0.5,progress,
  {width:1,height:1,data:[red,0,0,255]},1,0.8,0.035);
assert.equal(growth(0,0),0);
assert.equal(growth(1,255),1);
assert.equal(growth(0.5,0),1);
assert.equal(growth(0.5,255),0);
assert.ok(Math.abs(growth(0.5,127)-0.5)<0.05);
console.log('Surface transition checks passed');

// Live per-cell transitions driven by simulation changes
import { classify, diff, plan, progress, HOP_MS, MAX_SPREAD_MS, RAIN_SPREAD_MS, FADE_MS } from '../js/render/vfx/surface-transitions.js';
assert.equal(classify('water',{type:'ice'}),'freeze');
assert.equal(classify('oil',{type:'fire',h:240}),'ignite');
assert.equal(classify(undefined,{type:'water'}),'rain');
assert.equal(classify(undefined,{type:'water',h:300}),null); // a spill already fades in hop by hop
assert.equal(classify('ice',{type:'water'}),null);           // thaw is not animated here
assert.equal(classify('water',{type:'water'}),null);
assert.equal(classify('oil',null),null);

const W = 10, dist = (x,y,ox,oy) => Math.abs(x-ox)+Math.abs(y-oy), flat = () => 0.5;
const prev = new Map([[12,{type:'water',s:{type:'water',t:3}}],[13,{type:'water',s:{type:'water',t:3}}],[40,{type:'oil',s:{type:'oil',t:5}}]]);
const cur = {12:{type:'ice',t:4},13:{type:'water',t:3},40:{type:'fire',t:3,h:200},77:{type:'water',t:2}};
const changes = diff(prev,cur);
assert.deepEqual(changes.map(c=>[c.tile,c.kind]).sort((a,b)=>a[0]-b[0]),[[12,'freeze'],[40,'ignite'],[77,'rain']]);
assert.deepEqual(changes.find(c=>c.tile===12).from,{type:'water',t:3}); // the old surface is kept for the ghost
assert.equal(changes.find(c=>c.tile===77).from,null);

// freeze spreads outward from the origin and starts at zero
const row = [20,21,22,23,24].map(tile=>({tile,kind:'freeze',from:{type:'water'}}));
const frozen = plan(row,{W,origins:[[0,2]],dist,hash:flat}); // tile 20 = (0,2)
const delays = row.map(c=>frozen.get(c.tile).delay);
assert.equal(delays[0],0);
assert.ok(delays.every((d,i)=>i===0||d>delays[i-1]));
assert.ok(Math.abs(delays[1]-delays[0]-HOP_MS)<1);
// without an origin it starts in the middle of the group
const centred = plan(row,{W,dist,hash:flat});
assert.equal(centred.get(22).delay,0);
assert.equal(centred.get(20).delay,centred.get(24).delay);
// a huge lake never takes longer than MAX_SPREAD_MS to start
const lake = Array.from({length:60},(_,i)=>({tile:i,kind:'freeze',from:{type:'water'}}));
const big = plan(lake,{W:60,origins:[[0,0]],dist,hash:flat});
assert.ok(Math.max(...[...big.values()].map(p=>p.delay))<=MAX_SPREAD_MS+1);
assert.equal(Math.min(...[...big.values()].map(p=>p.delay)),0);

// ignition follows the simulation's own hop delay; rain is staggered and deterministic
const burn = plan(changes.filter(c=>c.kind==='ignite'),{W,dist,hash:flat}).get(40);
assert.equal(burn.delay,200); assert.equal(burn.dur,FADE_MS.ignite);
const drops = [1,2,3,4].map(tile=>({tile,kind:'rain',from:null}));
const hashed = (x,y,k)=>((x*31+y*17+k*7)%13)/13;
const wet = plan(drops,{W,dist,hash:hashed});
assert.ok([...wet.values()].every(p=>p.delay>=0&&p.delay<RAIN_SPREAD_MS&&p.from===null));
assert.deepEqual([...wet],[...plan(drops,{W,dist,hash:hashed})]);

// progress eases from 0 to 1 and waits for the delay
const rec = {t0:1000,delay:200,dur:800};
assert.equal(progress(rec,1000),0);
assert.equal(progress(rec,1200),0);
assert.ok(Math.abs(progress(rec,1600)-0.5)<1e-9);
assert.equal(progress(rec,2000),1);
assert.equal(progress(rec,9999),1);
console.log('Live surface transition checks passed');
