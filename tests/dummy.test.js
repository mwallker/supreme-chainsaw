import assert from 'node:assert/strict';
import { SKILLS } from '../js/sim/skills.js';
import { STATUS } from '../js/sim/rules.js';
import { actions, skills, poseAt, releaseFx } from '../js/render/vfx/dummy-motion.js';

assert.deepEqual(Object.keys(skills).sort(), Object.keys(SKILLS).sort());
const frames = [0,.28,.48,.75,.93,1.22,1.65];
const sample = (id,st={}) => frames.map(t=>poseAt(id,st,t));
const idle = sample('idle');
for (const id of [...Object.keys(actions), ...Object.keys(skills)]) {
  const poses = sample(id);
  if (id !== 'idle') assert.notDeepEqual(poses,idle,id);
  assert.deepEqual(sample(id),poses,'replay '+id);
  for (const pose of poses) {
    for (const value of [...Object.values(pose), ...pose.arms.flatMap(Object.values)])
      if (typeof value === 'number') assert.ok(Number.isFinite(value),id);
  }
  assert.deepEqual(poseAt(id,{frozen:1, burning:1},.75),poseAt('idle',{frozen:1},0));
  assert.deepEqual(sample(id,{stunned:1}),sample('idle',{stunned:1}));
}
for (const status of Object.keys(STATUS))
  assert.notDeepEqual(sample('idle',{[status]:1}),idle,status);
for (const id of ['walk','dash','jump','knockback','drag'])
  for (const p of sample(id,{rooted:1,slippery:1})) {
    assert.equal(p.stride,0);
    assert.equal(p.step,0);
    assert.equal(p.depth,0);
    assert.ok(p.lift <= 0);
  }
const stage = {x:40,y:40};
assert.equal(releaseFx('frost_ray',stage).element,'frost');
assert.equal(releaseFx('lightning',stage).type,'bolt');
assert.equal(releaseFx('attack',stage).type,'swing');
assert.equal(poseAt('throw',{},.6).gear,'flask');
assert.equal(poseAt('throw',{},.75).gear,'');
console.log('Training dummy checks passed');
