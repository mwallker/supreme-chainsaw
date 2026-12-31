// Loads what a page needs, stage by stage, and tells how far it has got. It knows no screen: whoever calls it shows the numbers, as ui-components.html does with dawn-screen.js.

/**
 * `stages` are { label, share, jobs }: `share` is how much of the bar the stage takes, and `jobs()` gives its jobs when its turn comes, as functions that return promises. So a stage
 * may need what the one before has loaded. The jobs of a stage run together. `told(share, label)` hears of each that is done, with 0 to 1 for all stages. The first job that fails ends it all.
 */
export async function loadStages(stages, told) {
  const all = stages.reduce((sum, stage) => sum + stage.share, 0);
  let before = 0;
  for (const { label, share, jobs } of stages) {
    const list = jobs(), start = before;
    let done = 0;
    told(start / all, label);
    await Promise.all(list.map((job) => job().then(() => { done++; told((start + share * done / list.length) / all, label); })));
    before += share;
  }
  told(1);
}

/** Pictures stay in memory while the page holds them, so an element that needs one later has it at once. */
const held = [];
/** A job that loads a picture. One that is missing does not stop the page: whoever shows it has something else for that case. */
export const picture = (src) => () => new Promise((done) => {
  const img = new Image();
  img.onload = img.onerror = () => done();
  img.src = src;
  held.push(img);
});
