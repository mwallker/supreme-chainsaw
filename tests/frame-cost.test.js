// Why a frame was slow: the cause belongs to the frame that had it, and what limits the frame rate is told rightly with and without waiting for the screen.
import assert from 'node:assert/strict';
import { FRAMES, FrameCost, Refresh, STAGE, STAGE_NAMES, causesOf, limitOf, timeShadows } from '../js/render/frame-cost.js';

// ---- a clock that only moves when it is told to
let clock = 1000;
Object.defineProperty(globalThis, 'performance', { value: { now: () => clock }, configurable: true });
const cost = new FrameCost();
let screen = 1000;
/** A frame that begins at the next picture of the screen after `wait` ms, and does `work`. */
const frame = (work = () => {}, wait = 10) => { screen += wait; clock = Math.max(clock, screen); cost.begin(screen); work(); cost.end(); };
const spend = (ms) => { clock += ms; };

assert.equal(cost.stage(STAGE.LAND), STAGE.REST); assert.equal(cost.mark(), 0, 'nothing is timed without a panel');
cost.did('Nothing', cost.mark()); cost.between(STAGE.SIMULATION, cost.mark()); cost.end();
assert.equal(cost.count, 0);

const told = []; cost.onStage = (stage) => told.push(stage);
frame(() => { spend(1); assert.equal(cost.stage(STAGE.LAND), STAGE.REST); spend(2); cost.stage(STAGE.LAND); cost.stage(STAGE.SCENE); spend(3); });
{ const from = cost.mark(); spend(4); cost.between(STAGE.SIMULATION, from); }
assert.equal(cost.count, 0, 'not over yet');
frame();
const first = cost.frame(0);
assert.deepEqual([first.ms, first.cpu, first.stages[STAGE.REST], first.stages[STAGE.LAND], first.stages[STAGE.SCENE], first.stages[STAGE.SIMULATION]], [10, 10, 1, 2, 3, 4]);
assert.deepEqual(told, [STAGE.LAND, STAGE.SCENE]);
for (let i = 0; i < 40; i++) frame();
cost.typical = 10;

// ---- the slow frame is the one with the work in it, not the next one
frame(() => { cost.stage(STAGE.SURFACES); const from = cost.mark(); spend(80); cost.did('Surfaces rebuilt', from); });
frame(() => cost.stage(STAGE.LAND), 90);
frame();
assert.equal(cost.hitches.length, 1);
const [hitch] = cost.hitches;
assert.equal(hitch.ms, 90);
assert.deepEqual(causesOf(hitch), ['Surfaces rebuilt 80 ms'], 'what was done, and not only the stage');
assert.equal(cost.frame(1), hitch, 'the graph shows the same frame');
hitch.gpu = 60; // the card answers later
assert.deepEqual(causesOf(hitch), ['Surfaces rebuilt 80 ms'], 'a card that waited for the page is not blamed');
hitch.gpu = 105;
assert.deepEqual(causesOf(hitch), ['GPU 105 ms', 'Surfaces rebuilt 80 ms']);

// a new shader: the driver works while no clock of the page runs
frame(() => cost.firstUse(2, ['Creatures', 'Slime'])); frame(() => {}, 120); frame();
assert.deepEqual(causesOf(cost.hitches[0]), ['2 new shaders (Creatures/Slime and others)']);
cost.work = { sent: 0, compiled: 0 };
frame(); frame(() => { cost.work.sent += 9 * 2 ** 20; }); frame(() => {}, 50); frame();
assert.deepEqual(causesOf(cost.hitches[0]), ['9 MB sent to the GPU']);
frame(); frame(() => {}, 50);
assert.match(causesOf(cost.hitches[0])[0], /^Cause not seen/, 'it does not guess');

// ---- what the browser reports afterwards
frame(() => spend(1));
const at = screen;
frame(() => {}, 100); frame();
cost.longFrame({ startTime: at + 5, duration: 100, styleAndLayoutStart: at + 65, scripts: [
  { startTime: at, duration: 1.2, invoker: 'FrameRequestCallback' }, // our own
  { startTime: at + 5, duration: 60, invoker: 'TimerHandler:setTimeout', sourceFunctionName: 'busy', sourceURL: 'http://x/js/net.js?v=2' }] });
assert.deepEqual(causesOf(cost.hitches[0]), ['busy in net.js 60 ms', 'Page layout 40 ms']);
// The browser calls late, with the time at which it should have: what kept the page busy belongs to the frame that it held up.
frame(); const begun = screen + 8;
screen += 10; clock = begun + 90; cost.begin(screen); cost.end();
frame(() => {}, 90); frame();
cost.longFrame({ startTime: begun, duration: 95, scripts: [{ startTime: begun, duration: 90, invoker: 'BUTTON.onclick' }, { startTime: begun + 90, duration: .1, invoker: 'FrameRequestCallback' }] });
assert.equal(cost.hitches[0].ms, 90); assert.deepEqual(causesOf(cost.hitches[0]), ['BUTTON.onclick 90 ms']);
frame(); clock = screen + 8;
{ const from = cost.mark(); spend(90); cost.did('World built', from); cost.work.sent += 5 * 2 ** 20; }
screen += 10; cost.begin(screen); cost.end(); frame(() => {}, 90); frame();
assert.deepEqual(causesOf(cost.hitches[0]), ['World built 90 ms', '5 MB sent to the GPU']);
frame(); clock = screen + 60; screen += 10; cost.begin(screen); cost.end(); frame(() => {}, 60); frame();
assert.deepEqual(causesOf(cost.hitches[0]), ['Page busy before the frame 50 ms'], 'too short for the browser to report');
frame(() => { cost.stage(STAGE.INTERFACE); spend(70); }); const forcing = screen; frame(() => {}, 80); frame();
cost.longFrame({ startTime: forcing, duration: 72, scripts: [{ startTime: forcing, duration: 70, forcedStyleAndLayoutDuration: 66, invoker: 'FrameRequestCallback' }] });
assert.deepEqual(causesOf(cost.hitches[0]), ['Interface, by a page layout 70 ms']);
// a step of the simulation is known by its stage, and not once more by its script
frame(); const step = screen + 1;
clock = step; { const from = cost.mark(); spend(70); cost.between(STAGE.SIMULATION, from); }
frame(() => {}, 80); frame();
cost.longFrame({ startTime: step, duration: 71, scripts: [{ startTime: step, duration: 70.5, invoker: 'Worker.onmessage' }] });
assert.deepEqual(causesOf(cost.hitches[0]), ['Simulation 70 ms']);

// ---- a pause is no slow frame, and slow frames outlive the graph
const before = cost.hitches.length;
cost.stop(); frame(() => {}, 5000); frame();
assert.equal(cost.hitches.length, before);
const kept = cost.hitches[0], long = kept.ms;
for (let i = 0; i < 2 * FRAMES; i++) frame();
assert.equal(cost.count, FRAMES); assert.equal(cost.last().length, FRAMES);
assert.equal(cost.hitches[0], kept); assert.equal(kept.ms, long, 'not written over');
assert.ok(!cost.last().includes(kept));
for (let i = 0; i < 20; i++) { frame(); frame(() => {}, 60); }
assert.equal(cost.hitches.length, 8, 'only the latest');

// ---- shadows are drawn within a picture
const drawn = [], renderer = { shadowMap: { enabled: true, autoUpdate: true, needsUpdate: false, render(...a) { drawn.push([cost.stageNow, a.length]); } } };
timeShadows(renderer, cost);
const { shadowMap } = renderer;
frame(() => {
  cost.stage(STAGE.SCENE); shadowMap.render([1], 2, 3); assert.equal(cost.stageNow, STAGE.SCENE);
  shadowMap.render([], 2, 3);
  shadowMap.autoUpdate = false; shadowMap.render([1], 2, 3);
  shadowMap.needsUpdate = true; shadowMap.render([1], 2, 3);
  cost.stage(STAGE.SMOOTHING); shadowMap.render([1], 2, 3);
});
assert.deepEqual(drawn, [[STAGE.SHADOWS, 3], [STAGE.SCENE, 3], [STAGE.SCENE, 3], [STAGE.SHADOWS, 3], [STAGE.SMOOTHING, 3]]);

// ---- what limits
const hz60 = 1000 / 60, limit = (ms, cpu, gpu, refresh = hz60) => limitOf({ frame: ms, cpu, gpu, refresh });
assert.equal(limit(16.7, 2, 5), 'screen');
assert.equal(limit(33.3, 3, 18), 'gpu', 'every second picture is missed, though the card rests for half of the time');
assert.equal(limit(33.3, 17, 6), 'cpu');
assert.equal(limit(30, 28, 29), 'cpu', 'the clock of the card runs on while it waits for the page');
assert.equal(limit(30, 8, 29), 'gpu');
assert.equal(limit(33.3, 3, 5), 'other');
assert.equal(limit(33.3, 3, null), 'unknown', 'a card that cannot be asked is not cleared of it');
assert.equal(limit(16.7, 3, null), 'screen');
assert.equal(limit(2, .4, 1.9, 2), 'gpu', 'without waiting for the screen');

const refresh = new Refresh(), many = (ms) => Array.from({ length: 60 }, (_, i) => ms + i % 2 * .1);
refresh.learn(many(8.3).slice(0, 10)); assert.equal(refresh.ms, hz60, 'too few to tell');
refresh.learn(many(8.3)); assert.equal(refresh.ms, 8.3);
refresh.learn(many(16.6)); assert.equal(refresh.ms, 8.3, 'evenly slow is no slower screen');
refresh.reset(); refresh.learn(many(16.6)); assert.equal(refresh.ms, 16.6, 'moved to another screen');
refresh.reset(); refresh.learn(many(20)); assert.equal(limit(20, 2, 3, refresh.ms), 'screen', 'one with 50 Hz');
refresh.reset(); refresh.learn(many(33.3));
assert.equal(limit(33.3, 3, 5, refresh.ms), 'other', 'evenly slow from the beginning');
assert.equal(limit(33.3, 3, null, refresh.ms), 'unknown');

// The stages are numbered in measure.js, which the drawing code loads, and named here.
assert.deepEqual(Object.values(STAGE), STAGE_NAMES.map((_, i) => i), 'a name for every stage');

console.log('Frame cost checks passed');
