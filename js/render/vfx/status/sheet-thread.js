import { perform } from './sheets.js';

// The worker that paints the sheets of the statuses, see ../../buildings/workshop.js. It does its tasks one after another.
let last = Promise.resolve();
postMessage({ begun: true });
onmessage = ({ data: { id, task } }) => {
  last = last.then(() => perform(task)).then(({ result, move }) => postMessage({ id, result }, move), (e) => postMessage({ id, error: String(e?.stack || e) }));
};
