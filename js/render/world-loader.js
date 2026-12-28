// Loads a world a piece at a time, so that a page stays alive while it does, and says when the world is fit to be seen.
// It knows nothing of levels, maps or what is built: its owner gives it jobs, promises and tests, and calls `frame()` once a frame.
//
//   const load = new WorldLoader({ focus: [x, z] })     focus: where the player is, frozen for the whole load
//   load.job(gen(), 'Ground')       runs in order: a function, a generator (one step at a time; NEXT_FRAME ends the frame's turn),
//                                   or what returns a promise, which is waited for
//   load.wait(promise, 'Trees')     counts until it settles
//   load.until(() => test, 'Land')  counts until it holds
//   load.frame()                    each frame: runs jobs while the budget lasts, then counts calm frames
//
// The load is `done` once every job has run, every promise has settled, every test holds, and `calm` frames in a row have been
// shorter than `slow` ms: the driver of the graphics card compiles shaders again when they are first drawn, which no promise shows.
// After `limit` ms of frames it waits no longer: the jobs that are left still run, and then it is done. The limit counts the time
// between frames, at most `GAP` ms each, so that a page in a hidden tab, which gets no frames, does not spend it. `ready` is a
// promise for the end.

const clock = () => performance.now();
const GAP = 100; // ms of one frame at most that count towards the limit
/** What a generator yields to stop for this frame and go on in the next one, as when it waits for the frame to do something. */
export const NEXT_FRAME = Symbol('next frame');

/** `list` ordered by the distance of `at(item)`, an [x, z], from `focus`: what is near comes first. */
export function nearFirst(list, focus, at = (item) => [item.x, item.z]) {
  if (!focus) return [...list];
  const away = (item) => { const [x, z] = at(item); return (x - focus[0]) ** 2 + (z - focus[1]) ** 2; };
  return list.map((item) => [away(item), item]).sort((a, b) => a[0] - b[0]).map(([, item]) => item);
}

export class WorldLoader {
  /**
   * `budget` is the time in ms that jobs may take in one frame; one step always runs. `calm` frames in a row under `slow` ms end
   * the load. `now` is the clock, for tests.
   */
  constructor({ focus = null, budget = 12, calm = 10, slow = 50, limit = 30000, now = clock } = {}) {
    Object.assign(this, { focus, budget, calm, slow, limit, now });
    this.spent = 0; // ms of frames so far, towards the limit
    this.jobs = [];
    this.running = null; // the job that is under way: { name, steps } or { name, promise }
    this.waits = [];
    this.tests = [];
    this.ran = 0;
    this.quiet = 0;
    this.last = null;
    this.done = false;
    this.cancelled = false;
    this.label = '';
    this.ready = new Promise((resolve) => { this.finish = resolve; });
  }
  /** Something to do, after everything that was given before. */
  job(run, name = '') { this.jobs.push({ run, name }); return this; }
  /** Something that comes by itself. A failure counts as settled, so that the load never hangs. */
  wait(promise, name = '') {
    const w = { name, settled: false };
    this.waits.push(w);
    Promise.resolve(promise).catch(() => {}).finally(() => { w.settled = true; });
    return promise;
  }
  /** Something that holds at last. */
  until(test, name = '') { this.tests.push({ test, name }); return this; }
  /** Whether jobs are still to run, or one is waited for. */
  get busy() { return !!this.running || this.jobs.length > 0; }
  /** How far it has got, from 0 to 1. */
  get progress() {
    const parts = this.ran + this.jobs.length + (this.running ? 1 : 0) + this.waits.length + this.tests.length + 1;
    const done = this.ran + this.waits.filter((w) => w.settled).length + this.tests.filter((t) => t.held).length + Math.min(1, this.quiet / this.calm);
    return this.done ? 1 : Math.min(0.99, done / parts);
  }
  /** Gives up: nothing more runs, and `ready` never comes. */
  cancel() { this.cancelled = true; this.jobs = []; this.running = null; }

  /** Called once a frame by the owner. Runs jobs until the budget is spent, then sees whether the load is done. Returns `done`. */
  frame() {
    if (this.done || this.cancelled) return this.done;
    const start = this.now();
    if (this.last !== null) {
      const gap = start - this.last;
      this.spent += Math.min(gap, GAP);
      if (!this.busy) this.quiet = gap < this.slow ? this.quiet + 1 : 0;
    }
    const late = this.spent > this.limit, stop = start + this.budget;
    let stepped = false;
    while (!this.cancelled && (!stepped || this.now() < stop)) {
      if (!this.running) {
        const next = this.jobs.shift();
        if (!next) break;
        this.label = next.name || this.label;
        const out = typeof next.run === 'function' ? next.run() : next.run;
        if (out && typeof out.next === 'function') this.running = { name: next.name, steps: out };
        else if (out && typeof out.then === 'function') { const job = this.running = { name: next.name, promise: out, over: false }; out.catch(() => {}).finally(() => { job.over = true; }); }
        else this.ran++;
        stepped = true;
        continue;
      }
      if (this.running.steps) {
        const { done, value } = this.running.steps.next();
        stepped = true;
        if (typeof value === 'string' && value) this.label = value;
        if (done) { this.running = null; this.ran++; }
        if (value === NEXT_FRAME) break;
        continue;
      }
      if (this.running.over || late) { this.running = null; this.ran++; continue; } // a promise that takes too long is given up
      break; // a promise that is not yet kept: nothing else may run before it
    }
    const end = this.now();
    for (const t of this.tests) if (!t.held) t.held = !!t.test();
    const waiting = this.waits.find((w) => !w.settled) || this.tests.find((t) => !t.held);
    if (!this.busy && waiting) this.label = waiting.name || this.label;
    if (this.busy || waiting) this.quiet = 0;
    this.last = end;
    if (!this.busy && (late || (!waiting && this.quiet >= this.calm))) {
      this.done = true;
      this.finish();
    }
    return this.done;
  }
}
