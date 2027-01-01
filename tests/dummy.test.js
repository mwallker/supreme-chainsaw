import assert from 'node:assert/strict';
import { SKILLS } from '../js/gameplay/skills.js';
import { STATUS } from '../js/data/statuses.js';
import { ITEMS } from '../js/data/items.js';
import { MOTIONS } from '../js/render/motions.js';
import { heldBy, OFFHANDS, WEAPONS } from '../js/render/vfx/dummy-gear.js';
import { actions, skills, poseAt, releaseAt } from '../js/render/vfx/dummy-motion.js';

for (const id of Object.keys(skills)) assert.ok(SKILLS[id],id);
const frames = [0,.28,.48,.75,.93,1.22,1.65];
const sample = (id,st={}) => frames.map(t=>poseAt(id,st,t));
const idle = sample('idle');
// Every entry of the list has a motion of its own.
const seen = new Map();
for (const id of [...Object.keys(actions), ...Object.keys(skills)]) {
  const motion = JSON.stringify(Array.from({length:40},(_,i)=>poseAt(id,{},i/20)));
  assert.ok(!seen.has(motion),`${id} moves like ${seen.get(motion)}`);
  seen.set(motion,id);
}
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
for (const id of ['walk','run','jump','knockback','drag'])
  for (const p of sample(id,{rooted:1,slippery:1})) {
    assert.deepEqual(p.feet,idle[0].feet);
    assert.equal(p.depth,0);
    assert.ok(p.lift <= 0);
  }
assert.ok(releaseAt('heavy') > releaseAt('attack'));
for (const id of ['walk','run']) {
  const p = poseAt(id,{},0);
  assert.ok(p.feet[1].z > p.feet[0].z && p.arms[1].z < p.arms[0].z,'opposite arm leads '+id);
}
const swing = t => poseAt('attack',{},t);
assert.equal(swing(.7).arms[1].curl,1,'grip the sword');
for (const [id,both] of [['attack',false],['cleave',false],['heavy',true],['slam',true]]) {
  const p = poseAt(id,{},.7);
  assert.deepEqual([p.both,p.shield],[both,!both],'the second hand has the handle or a shield: '+id);
}
assert.ok(poseAt('firebolt',{},.78).arms[1].curl<.1,'open the casting hand');
assert.equal(poseAt('shoot',{},.85).arms[1].hook,1,'hook the bowstring');
assert.equal(poseAt('shoot',{},1.14).arms[1].hook,0,'release the bowstring');
assert.ok(swing(.36).shift<0 && swing(.75).shift>0);
assert.ok(swing(.46).feet[0].y>0 && swing(.72).feet[0].y===0);
assert.ok(swing(.66).twist<swing(.5).twist && swing(.66).cock>1.4 && swing(.8).cock<1,'the wrist follows the torso');
// A walk always has a sole on the ground, a run has moments with neither.
const sole = f => f.y-(f.pitch>0 ? .13 : -.07)*Math.sin(f.pitch)-.065*(Math.cos(f.pitch)-1);
const aloft = (id,t) => poseAt(id,{},t).feet.filter(f=>sole(f)>.01).length;
const steps = Array.from({length:40},(_,i)=>i/40);
assert.ok(steps.some(t=>aloft('run',t/1.5)===2),'fly between the steps of a run');
assert.ok(steps.every(t=>aloft('walk',t)<2),'keep a boot down in a walk');
assert.ok(poseAt('jump',{},.34).lift<-.15);
assert.ok(poseAt('jump',{},.8).air>.35);
assert.ok(poseAt('jump',{},1.21).lift<-.14);
for (const t of [1.99,2,2.4,5]) {
  assert.equal(poseAt('downed',{},t).fall,1);
  assert.equal(poseAt('revive',{},t).fall,0);
}
assert.equal(poseAt('throw',{},.6).gear,'flask');
assert.equal(poseAt('throw',{},.75).gear,'');
// Whatever can be put in the hands has a look, and every motion of an ability that names a clip finds it.
for (const [id,item] of Object.entries(ITEMS)) {
  if (item.slot==='weapon') assert.ok(WEAPONS[id],`no look for the weapon ${id}`);
  if (item.slot==='offhand') assert.ok(OFFHANDS[id],`no look for ${id}`);
}
for (const [name,{clip}] of Object.entries(MOTIONS)) assert.ok(!clip || actions[clip] || skills[clip],`no clip "${clip}" for ${name}`);
assert.deepEqual(heldBy({kind:'player',eq:{weapon:{id:'dagger'},offhand:{id:'lit_torch'}}}),{right:'dagger',left:'litTorch'});
assert.equal(heldBy({kind:'player',eq:{weapon:{id:'nothing known'}}}).right,'missing');
assert.deepEqual(heldBy({kind:'npc',type:'merchant'}),{});
console.log('Training dummy checks passed');
