// When things are run, through the adapter.

export const now = () => performance.now();
/** Runs `run` after `ms`. Returns what takes it back. */
export function after(ms, run) {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
}
/** Runs `run` every `ms`. Returns what stops it. */
export function every(ms, run) {
  const timer = setInterval(run, ms);
  return () => clearInterval(timer);
}
/** The same, and on time also while the page is not looked at, where that can be: a worker keeps the time. */
export function everyEvenHidden(ms, run) {
  try {
    const worker = new Worker(URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${ms})`], { type: 'text/javascript' })));
    worker.onmessage = () => run();
    return () => worker.terminate();
  } catch { return every(ms, run); }
}
/** Runs `run` some time after it was last asked for: `in(ms)` asks, anew each time, and `cancel()` takes it back. */
export function delayed(run) {
  let stop = null;
  const cancel = () => stop?.();
  return { cancel, in(ms) { cancel(); stop = after(ms, run); } };
}
export const wait = (ms) => new Promise((done) => setTimeout(done, ms));
/** Runs `run(time)` before the next picture is shown. Returns what takes it back. */
export function nextFrame(run) {
  const frame = requestAnimationFrame(run);
  return () => cancelAnimationFrame(frame);
}
/** Runs `run(time)` before every picture from the next one on. Returns what stops it; `run` may call that. */
export function everyFrame(run) {
  let stopped = false, frame = 0;
  // The next one is asked for first, so that an error in `run` does not end it all. Stopping takes that back.
  const step = (time) => { if (stopped) return; frame = requestAnimationFrame(step); run(time); };
  frame = requestAnimationFrame(step);
  return () => { stopped = true; cancelAnimationFrame(frame); };
}
/** Runs `run` in a pause between pictures, or soon. */
export const whenIdle = (run) => { if (window.requestIdleCallback) requestIdleCallback(run, { timeout: 60 }); else setTimeout(run, 16); };
