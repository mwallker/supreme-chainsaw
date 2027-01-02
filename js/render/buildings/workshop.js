import { perform } from './work.js';
import { after } from '../../platform/time.js';
import { processorCount } from '../../platform/page.js';

// Does the long work for buildings away from the page, so that the game goes on meanwhile: painting the shared textures
// (painter.js) and baking the shade between the parts of a house (joints.js). Where workers cannot start or one of them
// fails, the page does the same work by itself, a task at a time. That takes longer, but the result is the same.
// Trees use it for their own tasks, see js/render/trees/work.js.

/** More workers than this gain little, and a core each stays free for the page and for the graphics card. */
const MOST = 6;
const hands = () => Math.max(1,Math.min(MOST,(processorCount() || 2)-2));
const breath = () => new Promise(done=>after(0, done));

/** `way` can force 'page', or name a number of workers. Others than houses bring their own worker `thread` and what it does, `act`. */
export function workshop(way,{thread=new URL('./work-thread.js',import.meta.url),act=perform,most=MOST,what='Buildings'}={}) {
  const size = +way || Math.min(most,hands()), waiting = [], idle = [], busy = new Map(), jobs = new Set(); // `busy` has tasks by their number, and `jobs` how to cancel each
  let begin, present = 0;
  const begun = new Promise(done=>{ begin = done; });
  let onPage = way==='page' || typeof Worker==='undefined', workers = [], next = 0, working = false, closed = false;
  if (!onPage) try {
    for (let i=0;i<size;i++) {
      const w = new Worker(thread,{type:'module'});
      w.onmessage = ({data:{id,result,error,begun}})=>{
        if (begun) { idle.push(w); hand(); if (++present===size) after(5, begin); return; } // sent earlier, or in the last moment before the page gets busy, it would lie there
        if (error) { fail(error); return; }
        const own = busy.get(id);
        busy.delete(id); idle.push(w);
        own?.done(result);
        hand();
      };
      w.onerror = w.onmessageerror = e=>{ e.preventDefault?.(); fail(e.message || 'no worker'); };
      workers.push(w);
    }
  } catch (e) { fail(e); }
  after(onPage ? 0 : 300, begin);

  /** From now on the page works, also on what the workers had begun. */
  function fail(why) {
    if (onPage || closed) return;
    console.warn(what+' are made on the page: '+why);
    onPage = true;
    begin();
    for (const w of workers) w.terminate();
    waiting.unshift(...busy.values());
    busy.clear();
    hand();
  }
  function hand() {
    if (onPage) { work(); return; }
    while (idle.length && waiting.length) {
      const own = waiting.shift(), id = next++;
      busy.set(id,own);
      idle.shift().postMessage({id,task:own.task});
    }
  }
  async function work() {
    if (working) return;
    working = true;
    while (waiting.length) {
      const own = waiting.shift();
      try { own.done((await act(own.task,breath)).result); } catch (e) { own.fail(e); }
      await breath();
    }
    working = false;
  }
  return {
    /**
     * A promise for the moment when the workers have loaded their modules. They need the page for that, so whoever is about to
     * keep it busy should wait: it takes about 50 ms, and at most 300.
     */
    begun,
    /** In how many tasks to split something. */
    size,
    /** Whether the work is done away from the page. */
    get away() { return !onPage; },
    /** Do some tasks, see `perform`. Returns {ready, cancel}: a promise for the list of their results, or for nothing after `cancel`. */
    run(tasks) {
      let stop;
      const own = [], all = Promise.all(tasks.map(task=>new Promise((done,fail)=>own.push({task,done,fail})))), stopped = new Promise(done=>{ stop = done; });
      if (closed) stop(null); else { waiting.push(...own); hand(); }
      const cancel = ()=>{ for (const o of own) { const i = waiting.indexOf(o); if (i>=0) waiting.splice(i,1); } stop(null); };
      jobs.add(cancel);
      return {cancel, ready:Promise.race([all,stopped]).finally(()=>jobs.delete(cancel))};
    },
    dispose() { closed = true; for (const w of workers) w.terminate(); for (const cancel of jobs) cancel(); },
  };
}
