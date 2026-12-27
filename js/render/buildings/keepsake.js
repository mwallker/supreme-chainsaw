// Keeps the painted textures in the browser (IndexedDB), about 70 MB, so that only the first visit has to paint them. They
// are used again only while everything they were made with is unchanged: textures.js, all files it imports except three, and the images.
const NAME = 'emberwake.buildings', STORE = 'textures', START = new URL('./textures.js',import.meta.url).href;

const done = ask => new Promise((yes,no)=>{ ask.onsuccess = ()=>yes(ask.result); ask.onerror = ask.onblocked = ()=>no(ask.error || new Error('blocked')); });
async function open() {
  const ask = indexedDB.open(NAME,1);
  ask.onupgradeneeded = ()=>ask.result.createObjectStore(STORE);
  return Promise.race([done(ask), new Promise((_,no)=>setTimeout(no,2000,new Error('no answer')))]); // the houses wait for this
}
/**
 * A number for everything that has a part in the painting. `cache` is 'force-cache' when saving: the files as this visit got
 * them, and not newer ones that were published since.
 */
async function fingerprint(cache='default') {
  const texts = new Map(), images = new Set();
  const read = async url => {
    if (texts.has(url)) return;
    texts.set(url,'');
    const answer = await fetch(url,{cache});
    if (!answer.ok) throw new Error(url);
    const text = await answer.text();
    texts.set(url,text);
    for (const [,file] of text.matchAll(/file:'([\w.-]+)'/g)) images.add(new URL('../../../img/textures/'+file,import.meta.url).href);
    await Promise.all([...text.matchAll(/^(?:import|export)\b[^'"]*?from\s*['"](\.[^'"]+)['"]/gm)].map(m=>read(new URL(m[1],url).href)));
  };
  await read(START);
  let a = 2166136261, b = 5381;
  const add = v => { a = Math.imul(a^v,16777619); b = Math.imul(b,33)+v|0; };
  for (const url of [...texts.keys()].sort()) { const text = texts.get(url); for (let i=0;i<text.length;i++) add(text.charCodeAt(i)); }
  for (const url of [...images].sort()) { const answer = await fetch(url,{cache}); if (!answer.ok) throw new Error(url); for (const v of new Uint8Array(await answer.arrayBuffer())) add(v); }
  return `${texts.size}-${images.size}-${a>>>0}-${b>>>0}`;
}

/** The kept textures for a sheet of this size as {name: data}, or null. */
export async function recall(size) {
  let base;
  try {
    base = await open();
    const at = name => done(base.transaction(STORE).objectStore(STORE).get(name)), print = await at('print'+size);
    if (!print || print.print!==await fingerprint()) return null;
    const list = await Promise.all(print.names.map(name=>at(name+size)));
    return list.every(Boolean) ? Object.fromEntries(print.names.map((name,i)=>[name,list[i]])) : null;
  } catch { return null; } finally { base?.close(); } // a browser may forbid all of this, and then the textures are painted
}
/** Keep `textures`, {name: data}, in place of those that were kept for this size. */
export async function keep(size,textures) {
  let base;
  try {
    base = await open();
    const print = await fingerprint('force-cache'), change = base.transaction(STORE,'readwrite'), store = change.objectStore(STORE);
    for (const [name,data] of Object.entries(textures)) store.put(data,name+size);
    store.put({print,names:Object.keys(textures)},'print'+size);
    await new Promise((yes,no)=>{ change.oncomplete = yes; change.onerror = change.onabort = ()=>no(change.error); });
    return true;
  } catch (e) { console.warn('Building textures are not kept for the next visit:',e); return false; } finally { base?.close(); }
}
