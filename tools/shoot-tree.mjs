#!/usr/bin/env node
// Take pictures of a generated tree in the showroom. For work on its look, not a test. Needs Chrome or Edge and no packages,
// and draws on the real graphics card without opening a window.
//
//   node tools/shoot-tree.mjs OUT_DIR view,view [tree,tree] [--plain] [--biome empty] [--light night] [--far]
//   node tools/shoot-tree.mjs OUT_DIR --sheet alder,pine      the painted sheets
//   node tools/shoot-tree.mjs --measure                       how fast trees come and are drawn; leave the computer alone meanwhile
//
// `tree` is what the address of the showroom has after tree=, such as 7-elm-broad-summer. Every picture shows the view twice,
// with textures and as a mesh; `--plain` leaves the mesh out.
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';

// zoom, pitch and yaw of the camera, and the height to look at in metres; `up` counts from the foot to the top of the tree. With `fit` the camera steps back as far as the tree is high
const VIEWS = {
  whole:{fit:true,zoom:1.55,pitch:.42,up:.47}, game:{zoom:1,pitch:.92,up:.2}, near:{zoom:2.2,pitch:.64,up:.55}, side:{fit:true,zoom:1.5,pitch:.12,up:.5},
  crown:{zoom:2.6,pitch:.5,up:.72}, leaves:{zoom:5,pitch:.5,up:.62}, trunk:{zoom:3,pitch:.3,up:.17}, foot:{zoom:4,pitch:.5,up:.05}, under:{zoom:2.2,pitch:.05,up:.42},
  top:{fit:true,zoom:1.3,pitch:1.4,up:.5}, back:{fit:true,zoom:1.55,pitch:.42,yaw:Math.PI,up:.47}, wide:{fit:true,zoom:.62,pitch:.5,up:.4}, grove:{zoom:.5,pitch:.62,up:.2}, row:{fit:true,zoom:.52,pitch:.3,up:.45},
};
const args = process.argv.slice(2), options = {}, rest = [];
for (let i=0;i<args.length;i++) if (['--biome','--light','--sheet','--size','--query'].includes(args[i])) options[args[i].slice(2)] = args[++i]; else if (args[i].startsWith('--')) options[args[i].slice(2)] = true; else rest.push(args[i]);
const [out,views='whole',trees='718-alder'] = rest, wrong = views.split(',').filter(v=>!VIEWS[v]);
if (!out && !options.measure || wrong.length) { console.error(`Usage: node tools/shoot-tree.mjs OUT_DIR view,view [tree,tree] [--plain]\nViews: ${Object.keys(VIEWS).join(', ')}`); process.exit(1); }
if (out) fs.mkdirSync(out,{recursive:true});
const [width,height] = (options.size || '1100x800').split('x').map(Number), wait = ms=>new Promise(done=>setTimeout(done,ms)), PATIENCE = 15000; // for one step, in ms

/** Runs in the page: show the tree in plain grey with the edges of its triangles, or bring its material back. */
async function showMesh(on) {
  const THREE = await import('three');
  window.trees.model.group.traverseVisible(m=>{
    if (!m.isMesh || !m.geometry.attributes.sway || !m.count && m.isInstancedMesh) return;
    if (!on) { if (m.userData.painted) { m.material = m.userData.painted; m.userData.edges.removeFromParent(); m.userData.edges.children.forEach(l=>l.geometry.dispose()); delete m.userData.painted; } return; }
    const {index,attributes} = m.geometry, lines = [];
    for (let i=0;i<index.count;i+=3) { const [a,b,c] = [0,1,2].map(k=>index.getX(i+k)); lines.push(a,b,b,c,c,a); }
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position',attributes.position); geometry.setIndex(lines);
    m.userData.painted = m.material;
    m.material = new THREE.MeshLambertMaterial({color:0xcfc8bd, side:THREE.DoubleSide, polygonOffset:true, polygonOffsetFactor:1.5, polygonOffsetUnits:2});
    m.add(m.userData.edges = new THREE.Group());
    // Lines know no instances, so each tree gets its own.
    for (let i=0;i<m.count;i++) { const l = new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color:0x14202e})); m.getMatrixAt(i,l.matrix); l.matrixAutoUpdate = false; l.frustumCulled = false; m.userData.edges.add(l); }
  });
}

/** Runs in the page: press a button, and wait until new trees stand. Returns how long that took and the longest time without a frame. */
async function change(act) {
  const old = window.trees.model, begin = performance.now(); let last = begin, longest = 0;
  act(); const busy = performance.now()-begin;
  for (const end = begin+15000;performance.now()<end;) {
    await new Promise(requestAnimationFrame);
    const now = performance.now(); longest = Math.max(longest,now-last); last = now;
    if (window.trees.model && window.trees.model!==old) { if (window.settled) break; window.settled = now; }
  }
  const took = window.settled-begin; window.settled = 0;
  return {took,longest,busy};
}
/** Runs in the page: the mean time of a frame in ms, when frames follow each other without a pause and each waits for the graphics card. */
const pace = ()=>new Promise(done=>{
  const gl = window.r.gl.getContext(), pixel = new Uint8Array(4); let n = 0, begin;
  const next = ()=>{ gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel); const now = performance.now(); begin ??= now; if (now-begin>2500) done((now-begin)/n); else { n++; requestAnimationFrame(next); } };
  requestAnimationFrame(next);
});

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)),'..');
const TYPES = {'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'};
const SHEET = `<!doctype html><body style="margin:0;background:#7a6a58"><canvas></canvas><script type="module">
  import { paintSpecies } from '/js/render/trees/painter.js'; import { species } from '/js/blueprints/tree-species.js';
  window.show = id => { const t = performance.now(), {data,width} = paintSpecies(id), ms = performance.now()-t, high = data.length/4/width, c = document.querySelector('canvas'); c.width = width; c.height = high;
    const ramp = Object.values(species[id].seasons)[0].ramp.map(h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16))), picture = new ImageData(new Uint8ClampedArray(data),width,high), d = picture.data;
    for (let y=0,i=0;y<high;y++) for (let x=0;x<width;x++,i+=4) if (x<1024 || x>=1536 && y<512 || x>=1728 && y>=768) { const t = Math.min(2.999,Math.max(0,d[i]/255*3.4-.35)), k = Math.floor(t), wood = 1-d[i+2]/255; for (let m=0;m<3;m++) d[i+m] = (ramp[k][m]+(ramp[k+1][m]-ramp[k][m])*(t-k))*(1-wood)+[104,76,52][m]*wood; }
    const back = new OffscreenCanvas(width,high); back.getContext('2d').putImageData(picture,0,0); c.getContext('2d').drawImage(back,0,0); return ms; };
</script>`;
const server = http.createServer((ask,answer)=>{
  const name = decodeURIComponent(ask.url.split('?')[0]), file = path.join(ROOT,name);
  if (name==='/sheet') { answer.writeHead(200,{'content-type':'text/html'}); return answer.end(SHEET); }
  fs.readFile(file,(error,data)=>{
    if (error) { answer.writeHead(404); return answer.end(); }
    // The page keeps its renderer and trees to itself, so let this script reach them.
    if (file.endsWith('vfx-showroom.html')) data = data.toString().replace('const query = new URLSearchParams','window.r = r; window.trees = trees;\nconst query = new URLSearchParams');
    answer.writeHead(200,{'content-type':TYPES[path.extname(file)] || 'application/octet-stream','cache-control':'no-store'}); answer.end(data);
  });
}).listen(0,'127.0.0.1');
await new Promise(done=>server.on('listening',done));
const home = `http://127.0.0.1:${server.address().port}`;

const exe = [process.env.CHROME,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean).find(p=>fs.existsSync(p));
if (!exe) { console.error('No Chrome, Chromium or Edge found. Set CHROME=/path/to/browser.'); process.exit(1); }
const profile = fs.mkdtempSync(path.join(os.tmpdir(),'emberwake-tree-'));
const child = spawn(exe,['--headless=new','--remote-debugging-port=0','--user-data-dir='+profile,`--window-size=${width},${height}`,'--no-first-run','--no-default-browser-check','--disable-extensions','--disable-sync','--mute-audio',
  '--disable-background-timer-throttling','--disable-renderer-backgrounding','--force_high_performance_gpu','--ignore-gpu-blocklist',...(options.measure ? ['--disable-frame-rate-limit','--disable-gpu-vsync'] : []),'about:blank'],{stdio:'ignore'});
let socket;
try {
  let port, where;
  for (let i=0;i<100 && !where;i++) { try { [port,where] = fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n'); } catch { await wait(100); } }
  if (!where) throw new Error('The browser did not start.');
  socket = new WebSocket(`ws://127.0.0.1:${port}${where.trim()}`);
  await new Promise((done,fail)=>{ socket.onopen = done; socket.onerror = ()=>fail(new Error('No connection to the browser.')); });
  let id = 0, broken = ''; const pending = new Map(); // `broken` is the first error of a page: nothing is worth waiting for after it
  const send = (method,params={},sessionId)=>new Promise((done,fail)=>{
    const own = ++id, late = setTimeout(()=>{ pending.delete(own); fail(new Error(`No answer to ${method} within ${PATIENCE/1000} s: ${JSON.stringify(params).slice(0,160)}`)); },PATIENCE);
    pending.set(own,[v=>{ clearTimeout(late); done(v); },e=>{ clearTimeout(late); fail(e); }]);
    socket.send(JSON.stringify({id:own,method,params,sessionId}));
  });
  socket.onmessage = m=>{
    const d = JSON.parse(m.data), p = pending.get(d.id);
    if (p) { pending.delete(d.id); if (d.error) p[1](new Error(d.error.message)); else p[0](d.result); return; }
    if (d.method==='Runtime.exceptionThrown') { const e = d.params.exceptionDetails; broken ||= `page error: ${e.exception?.description || e.text} (${(e.url || '').split('/').pop()}:${e.lineNumber+1})`; }
    if (d.method==='Runtime.consoleAPICalled' && ['error','warning'].includes(d.params.type)) console.log('page:',d.params.args.map(a=>a.value ?? a.description).join(' ').slice(0,1500));
  };
  /** Open a page. Returns what can be done with it. */
  const open = async (url,w,h)=>{
    const {targetId} = await send('Target.createTarget',{url:'about:blank'}), {sessionId} = await send('Target.attachToTarget',{targetId,flatten:true}), call = (method,params)=>send(method,params,sessionId);
    await call('Page.enable'); await call('Runtime.enable');
    await call('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false});
    await call('Page.navigate',{url});
    const run = async (f,...a)=>{
      const {result,exceptionDetails} = await call('Runtime.evaluate',{expression:`(${f})(${a.map(v=>JSON.stringify(v)).join()})`,awaitPromise:true,returnByValue:true});
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
      return result.value;
    };
    const until = async (f,ms=PATIENCE)=>{ for (const end = Date.now()+ms;Date.now()<end;await wait(60)) { if (broken) throw new Error(broken); if (await run(f).catch(()=>false)) return; } throw new Error('Waited in vain for '+f); };
    return {run, until, frames:n=>run('n=>new Promise(done=>{ const next = ()=>n-- ? requestAnimationFrame(next) : done(); next(); })',n), close:()=>send('Target.closeTarget',{targetId}),
      picture:async ()=>Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64')};
  };
  if (options.measure) {
    const middle = list=>list.toSorted((a,b)=>a-b)[list.length>>1], ms = v=>v.toFixed(1)+' ms', most = list=>Math.max(...list), address = `${home}/vfx-showroom.html?biome=greenwood&ground=flat`;
    const settle = async page=>{ await page.until('()=>window.r && document.getElementById("startup").hidden'); await wait(500); };
    const press = (page,find)=>page.run(`()=>{ const act = ()=>{ ${find} }; return (${change})(act); }`);
    const page = await open(address,1920,1080);
    await settle(page);
    const bare = await page.run(pace.toString()), memory = ()=>page.run('()=>({...r.gl.info.memory})');
    const first = await press(page,'[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="Tree").click();');
    console.log(`First tree: there after ${ms(first.took)}, longest pause ${ms(first.longest)}, of which the showroom takes ${ms(first.busy)} to lay its ground again`);
    await wait(300);
    const kinds = ['alder','birch','elm','pine'], pick = (id,value)=>`const s = document.getElementById("tree-${id}"); s.value = "${value}"; s.onchange();`;
    for (const kind of kinds) await press(page,pick('species',kind)); // all four sheets are painted now
    const before = await memory(), all = [];
    for (let i=0;i<24;i++) {
      if (i%6===0) await press(page,pick('species',kinds[i/6]));
      all.push({...await press(page,'[...document.querySelectorAll("#tree button")].find(b=>b.textContent==="Another tree").click();'),...await page.run('()=>trees.model.counts')});
    }
    const list = id=>all.map(a=>a[id]);
    console.log(`24 more trees: there after ${ms(middle(list('took')))} (at most ${ms(most(list('took')))}), longest pause ${ms(middle(list('longest')))} (at most ${ms(most(list('longest')))})`);
    console.log(`Triangles: near ${middle(list('near'))} (at most ${most(list('near'))}), middle ${middle(list('middle'))}, far ${middle(list('far'))}, shadow ${middle(list('shadow'))}`);
    await wait(300);
    const after = await memory(), one = await page.run(pace.toString());
    console.log(`Left behind by them: ${after.geometries-before.geometries} meshes, ${after.textures-before.textures} textures`);
    const grove = await press(page,pick('scene','grove'));
    await wait(500);
    const wood = await page.run(pace.toString()), {triangles,many} = await page.run('()=>({triangles:trees.triangles, many:trees.model.many})');
    console.log(`Grove of ${many} trees: there after ${ms(grove.took)}, longest pause ${ms(grove.longest)}, ${triangles} triangles in view`);
    console.log(`A frame at 1920x1080: meadow ${ms(bare)}, with one tree ${ms(one)}, with the grove ${ms(wood)}`);
  } else if (options.sheet) {
    const page = await open(home+'/sheet',2048,1024);
    await page.until('()=>!!window.show');
    for (const id of options.sheet.split(',')) { console.log(id,Math.round(await page.run('id=>show(id)',id)),'ms'); await page.frames(2); fs.writeFileSync(path.join(out,`sheet-${id}.png`),await page.picture()); }
  } else for (const tree of trees.split(',')) {
    const page = await open(`${home}/vfx-showroom.html?biome=${options.biome || 'greenwood'}&ground=flat&effect=tree&tree=${tree}${options.query ? '&'+options.query : ''}`,width,height);
    await page.until('()=>window.trees?.triangles && document.getElementById("startup").hidden');
    await page.run(`()=>{ document.head.append(Object.assign(document.createElement('style'),{textContent:'body>*:not(#game){visibility:hidden!important}'})); }`);
    if (options.light) await page.run('t=>{ const c = document.getElementById("landLight"); c.value = t; c.dispatchEvent(new Event("input")); }',options.light);
    if (options.far) await page.run('()=>window.trees.model.recede(true)');
    await wait(400); await page.frames(4);
    console.log(tree,JSON.stringify(await page.run('()=>({triangles:trees.triangles, ...trees.model.counts})')));
    const start = await page.run('()=>({x:r.cam.x,y:r.cam.y,yaw:r.cam.yaw})'), pairs = [];
    for (const name of views.split(',')) {
      await page.run(`([view,home])=>{
        const zoom = {slider:document.querySelector('nav input'), set value(v) { this.slider.value = Math.log2(v); }}, cam = r.cam, high = trees.model.high*view.up;
        if (view.fit) view.zoom *= Math.min(1,6/trees.model.high);
        zoom.slider.min = -4; zoom.value = view.zoom; cam.pitch = view.pitch; cam.yaw = home.yaw+(view.yaw || 0);
        // The camera aims at the ground, so step back until the line of sight meets the point. That brings it nearer, so zoom out.
        const back = high/Math.tan(cam.pitch), far = 17/view.zoom;
        if (view.pitch<.3) { zoom.value = view.zoom; const own = r.camera.lookAt; r.camera.lookAt = function(x,y,z) { this.position.y += high; own.call(this,x,y+high,z); }; r.camera.straight = own; cam.x = home.x; cam.y = home.y; return; }
        if (r.camera.straight) { r.camera.lookAt = r.camera.straight; delete r.camera.straight; }
        zoom.value = 17/(far+high/Math.sin(cam.pitch)); cam.x = home.x-Math.sin(cam.yaw)*back; cam.y = home.y-Math.cos(cam.yaw)*back;
      }`,[VIEWS[name],start]);
      await page.frames(5);
      const file = path.join(out,`${tree}-${name}.png`), painted = await page.picture();
      if (options.plain) fs.writeFileSync(file,painted); else {
        await page.run(showMesh.toString(),true); await page.frames(3);
        pairs.push([file,painted,await page.picture()]);
        await page.run(showMesh.toString(),false); await page.frames(2);
      }
      if (await page.run('()=>!!r.camera.straight')) await page.run('()=>{ r.camera.lookAt = r.camera.straight; delete r.camera.straight; }');
    }
    await page.close();
    // Side by side, once the tree is done: a page behind another one draws no frames.
    const sheet = pairs.length ? await open('about:blank',width*2+8,height) : null;
    for (const [file,...both] of pairs) {
      await sheet.run('list=>{ document.body.style.cssText = "margin:0;display:flex;gap:8px;background:#000"; document.body.replaceChildren(...list.map(b=>Object.assign(new Image(),{src:"data:image/png;base64,"+b}))); return Promise.all([...document.images].map(i=>i.decode())).then(()=>1); }',both.map(b=>b.toString('base64')));
      fs.writeFileSync(file,await sheet.picture());
    }
    await sheet?.close();
  }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally {
  try { socket?.send(JSON.stringify({id:0,method:'Browser.close'})); } catch { /* already gone */ }
  for (let i=0;i<20 && child.exitCode===null;i++) await wait(100);
  child.kill(); server.close();
  try { fs.rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200}); } catch { /* the system clears it */ }
}
