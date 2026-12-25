import { perform } from './work.js';

// The worker of a workshop.js. It does its tasks one after another.
let last = Promise.resolve();
postMessage({begun:true});
onmessage = ({data:{id,task}}) => {
  last = last.then(()=>perform(task)).then(({result,move})=>postMessage({id,result},move),e=>postMessage({id,error:String(e?.stack || e)}));
};
