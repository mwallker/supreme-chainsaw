// When things are run, through the adapter.

export const now = () => performance.now();
/** Runs `run` after `ms`. Returns what takes it back. */
export function after(ms, run) {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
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
