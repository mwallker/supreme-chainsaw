import assert from 'node:assert/strict';
import { SKILLS } from '../js/sim/skills.js';
import { STATUS } from '../js/sim/rules.js';
import { actions, skills, poseAt, releaseAt, releaseFx } from '../js/render/vfx/dummy-motion.js';

assert.deepEqual(Object.keys(skills).sort(), Object.keys(SKILLS).sort());
const frames = [0,.28,.48,.75,.93,1.22,1.65];
const sample = (id,st={}) => frames.map(t=>poseAt(id,st,t));
const idle = sample('idle');
for (const id of [...Object.keys(actions), ...Object.keys(skills)]) {
  const poses = sample(id);
  if (id !== 'idle') assert.notDeepEqual(poses,idle,id);
  assert.deepEqual(sample(id),poses,'replay '+id);
  for (const pose of poses) {
    for (const value of [...Object.values(pose), ...pose.arms.flatMap(Object.values), ...pose.feet.flatMap(Object.values)])
      if (typeof value === 'number') assert.ok(Number.isFinite(value),id);
  }
  assert.deepEqual(poseAt(id,{frozen:1, burning:1},.75),poseAt('idle',{frozen:1},0));
  assert.deepEqual(sample(id,{stunned:1}),sample('idle',{stunned:1}));
}
for (const status of Object.keys(STATUS))
  assert.notDeepEqual(sample('idle',{[status]:1}),idle,status);
for (const id of ['walk','dash','jump','knockback','drag'])
  for (const p of sample(id,{rooted:1,slippery:1})) {
    assert.deepEqual(p.feet,idle[0].feet);
    assert.equal(p.depth,0);
    assert.ok(p.lift <= 0);
  }
const stage = {x:40,y:40};
assert.equal(releaseFx('frost_ray',stage).element,'frost');
assert.equal(releaseFx('lightning',stage).type,'bolt');
// The weapon draws its own trail. No second ring at the actor's origin.
assert.equal(releaseFx('attack',stage),undefined);
assert.ok(releaseAt('aimed_shot') > releaseAt('shoot'));
for (const id of ['walk','dash']) {
  const p = poseAt(id,{},0);
  assert.ok(p.feet[1].z > p.feet[0].z && p.arms[1].z < p.arms[0].z,'opposite arm leads '+id);
}
const swing = t => poseAt('attack',{},t);
assert.equal(swing(.7).arms[1].curl,1,'grip the sword');
assert.ok(poseAt('firebolt',{},.78).arms[1].curl<.1,'open the casting hand');
assert.equal(poseAt('shoot',{},.85).arms[1].hook,1,'hook the bowstring');
assert.equal(poseAt('shoot',{},1.14).arms[1].hook,0,'release the bowstring');
assert.ok(swing(.36).shift<0 && swing(.75).shift>0);
assert.ok(swing(.46).feet[0].y>0 && swing(.72).feet[0].y===0);
assert.ok(swing(.68).twist<0 && swing(.68).slash>0,'wrist trails torso');
assert.ok(poseAt('jump',{},.34).lift<-.15);
assert.ok(poseAt('jump',{},.8).air>.35);
assert.ok(poseAt('jump',{},1.21).lift<-.14);
for (const t of [1.99,2,2.4,5]) {
  assert.equal(poseAt('downed',{},t).fall,1);
  assert.equal(poseAt('revive',{},t).fall,0);
}
assert.equal(poseAt('throw',{},.6).gear,'flask');
assert.equal(poseAt('throw',{},.75).gear,'');
console.log('Training dummy checks passed');
