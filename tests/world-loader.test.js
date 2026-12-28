// Loading a world a piece at a time: what is near comes first, a frame does no more than its budget, promises and tests are waited for,
// and the load ends only after calm frames, or at its time limit.
import assert from 'node:assert/strict';
import { NEXT_FRAME, WorldLoader, nearFirst } from '../js/render/world-loader.js';

// ---- a clock that only moves when it is told to
let clock = 0;
const now = () => clock, spend = (ms) => { clock += ms; };
const settle = () => new Promise((done) => setTimeout(done));

// what is near the focus first, without changing the list
{
  const list = [{ id: 'far', x: 90, z: 0 }, { id: 'near', x: 1, z: 1 }, { id: 'middle', x: 0, z: 30 }];
  assert.deepEqual(nearFirst(list, [0, 0]).map((p) => p.id), ['near', 'middle', 'far']);
  assert.deepEqual(nearFirst(list, null).map((p) => p.id), ['far', 'near', 'middle'], 'without a focus the order stays');
  assert.deepEqual(nearFirst([[5, 5], [0, 1]], [0, 0], (p) => p), [[0, 1], [5, 5]]);
  assert.equal(list[0].id, 'far');
}

// jobs run in order, as many as the budget of a frame allows, and at least one step
{
  const load = new WorldLoader({ budget: 10, calm: 2, now }), ran = [];
  load.job(() => { ran.push('a'); spend(6); }, 'A').job(() => { ran.push('b'); spend(6); }, 'B').job(() => { ran.push('c'); spend(30); }, 'C');
  load.frame();
  assert.deepEqual(ran, ['a', 'b'], 'the second job starts within the budget, the third does not');
  load.frame();
  assert.deepEqual(ran, ['a', 'b', 'c'], 'a job longer than the budget still runs');
  assert.equal(load.label, 'C');
  assert.equal(load.busy, false);
}

// a generator goes one step at a time, and NEXT_FRAME ends the turn of its frame
{
  const load = new WorldLoader({ budget: 10, calm: 1, now }), steps = [];
  load.job(function* () { steps.push(1); spend(4); yield 'Ground'; steps.push(2); spend(4); yield NEXT_FRAME; steps.push(3); yield 'Houses'; }(), 'Start');
  load.job(() => steps.push('after'));
  load.frame();
  assert.deepEqual(steps, [1, 2]);
  assert.equal(load.label, 'Ground', 'a step names what comes next');
  load.frame();
  assert.deepEqual(steps, [1, 2, 3, 'after']);
}

// a job that returns a promise holds the next one back until it is kept; a failure does not hang the load
{
  const load = new WorldLoader({ budget: 10, calm: 1, now }), order = [];
  let keep;
  load.job(() => new Promise((done) => { keep = done; }), 'Shaders').job(() => order.push('drawn'));
  load.frame(); load.frame();
  assert.deepEqual(order, [], 'nothing runs before the promise is kept');
  keep(); await settle();
  load.frame();
  assert.deepEqual(order, ['drawn']);
  const failing = new WorldLoader({ budget: 10, calm: 1, now });
  failing.job(() => Promise.reject(new Error('lost')));
  failing.job(() => order.push('went on'));
  failing.frame(); await settle(); failing.frame();
  assert.deepEqual(order, ['drawn', 'went on']);
}

// done after its promises and tests, and only after calm frames; a slow frame counts again from the start
{
  const load = new WorldLoader({ budget: 10, calm: 3, slow: 50, now });
  let keep, grown = false, ended = false;
  load.wait(new Promise((done) => { keep = done; }), 'Trees');
  load.until(() => grown, 'Grass');
  load.ready.then(() => { ended = true; });
  const frame = (ms = 16) => { spend(ms); return load.frame(); };
  for (let i = 0; i < 5; i++) assert.equal(frame(), false, 'waits for the trees');
  assert.equal(load.label, 'Trees');
  keep(); await settle();
  for (let i = 0; i < 5; i++) assert.equal(frame(), false, 'and for the grass');
  assert.equal(load.label, 'Grass');
  const before = load.progress;
  grown = true;
  frame(); frame();
  assert.ok(load.progress > before, 'calm frames count towards the progress');
  frame(200);
  frame(); frame();
  assert.equal(load.done, false, 'a slow frame starts the count again');
  assert.equal(frame(), true);
  assert.equal(load.progress, 1);
  await settle();
  assert.ok(ended, 'ready comes when it is done');
}

// the time limit ends the waiting, never the jobs: those that are left still run first
{
  const load = new WorldLoader({ limit: 1000, now });
  load.wait(new Promise(() => {}), 'Never');
  for (let i = 0; i < 11; i++) { spend(100); assert.equal(load.frame(), false); }
  spend(100); assert.equal(load.frame(), true, 'after a second of frames');
  const ran = [], jobs = new WorldLoader({ limit: 1000, budget: 10, now });
  jobs.job(() => new Promise(() => {}), 'Shaders').job(() => ran.push('drawn')).job(function* () { ran.push('one'); yield NEXT_FRAME; ran.push('two'); }());
  for (let i = 0; i < 11; i++) { spend(100); jobs.frame(); }
  assert.deepEqual(ran, [], 'nothing runs while the promise is waited for');
  spend(100); assert.equal(jobs.frame(), false, 'a promise that takes too long is given up, and the rest runs');
  assert.deepEqual(ran, ['drawn', 'one']);
  spend(100); assert.equal(jobs.frame(), true);
  assert.deepEqual(ran, ['drawn', 'one', 'two']);
}

// a hidden tab gets no frames for a long time: that does not use up the limit
{
  const load = new WorldLoader({ limit: 1000, now });
  load.wait(new Promise(() => {}), 'Never');
  load.frame(); spend(60000); load.frame();
  assert.equal(load.done, false);
  assert.ok(load.spent <= 100);
}

// a cancelled load does nothing more
{
  const gone = new WorldLoader({ now }), ran = [];
  gone.job(() => ran.push(1));
  gone.cancel();
  gone.frame();
  assert.deepEqual(ran, []);
  assert.equal(gone.done, false);
}
console.log('world loader: ok');
