import assert from 'node:assert/strict';
import { bakeArrival, origins, transitions } from '../js/render/vfx/transitions.js';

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
console.log('Surface transition checks passed');
