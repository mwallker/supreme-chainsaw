#!/usr/bin/env node
// Stress test of the renderer: a meadow full of grass, a wood, and a village that grows to 20 houses, with the camera circling round it.
// Opens stress-test.html in a hidden Chrome or Edge on the real graphics card, without the limit of the screen's refresh rate, and measures
// one circle for each number of houses. Prints a table and writes it with pictures to .perf/stress/. Needs no packages.
//
//   npm run stress                             0 to 20 houses in steps of 4, about 45 seconds
//   npm run stress -- --steps 0,10,20          only these numbers
//   npm run stress -- --trees 800 --grass game --query "far=1&time=1380"
//
//   --frames N      frames of a circle, 360 by default    --laps N   measured circles for each number of houses, 3 by default
//   --size 1920x1080
//   --trees N       400 by default                        --grass FULL-NONE   in metres, or `game`
//   --query "a=b"   more for the address, see stress-test.html                --headed   show the window
//
// To watch instead of measure: npm run dev, then http://localhost:8080/stress-test.html. CHROME=/path/to/chrome chooses a browser.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'), OUT = path.join(ROOT,'.perf','stress');
const KNOWN = ['steps','frames','trees','grass','size','query','laps'], options = {steps:'0,4,8,12,16,20', frames:'360', laps:'3', size:'1920x1080'};
const stop = message => { console.error(message); process.exit(1); };
for (let args = process.argv.slice(2);args.length;) {
  const name = args.shift().replace(/^--/,'');
  if (name==='headed') options.headed = true;
  else if (KNOWN.includes(name) && args.length) options[name] = args.shift();
  else stop(`Unknown option or missing value: ${name}. The options are listed at the top of tools/stress.mjs.`);
}
const steps = [...new Set(options.steps.split(',').map(Number))].sort((a,b)=>a-b), frames = +options.frames, laps = +options.laps, [width,height] = options.size.split('x').map(Number);
if (!steps.every(n=>Number.isInteger(n) && n>=0 && n<=20)) stop('--steps takes numbers of houses from 0 to 20, such as 0,10,20.');
if (![frames,laps].every(n=>Number.isInteger(n) && n>0) || !(width>0 && height>0)) stop('--frames and --laps take a whole number and --size two, such as 1920x1080.');
const wait = ms => new Promise(done=>setTimeout(done,ms));

const TYPES = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.woff2':'font/woff2'};
const server = http.createServer((ask,answer)=>{
  const file = path.join(ROOT,path.posix.normalize(decodeURIComponent(ask.url.split('?')[0])));
  if (!file.startsWith(ROOT+path.sep)) { answer.writeHead(403); return answer.end(); }
  fs.readFile(file,(error,data)=>{
    if (error) { answer.writeHead(404); return answer.end(); }
    // An isolated page gets a finer clock.
    answer.writeHead(200,{'content-type':TYPES[path.extname(file)] || 'application/octet-stream','cache-control':'no-store','cross-origin-opener-policy':'same-origin','cross-origin-embedder-policy':'require-corp'});
    answer.end(data);
  });
}).listen(0,'127.0.0.1');
await new Promise(done=>server.on('listening',done));

const exe = [process.env.CHROME,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean).find(p=>fs.existsSync(p));
if (!exe) stop('No Chrome, Chromium or Edge found. Set CHROME=/path/to/browser.');
const profile = fs.mkdtempSync(path.join(os.tmpdir(),'emberwake-stress-'));
const child = spawn(exe,[...(options.headed ? [] : ['--headless=new']),'--remote-debugging-port=0','--user-data-dir='+profile,`--window-size=${width},${height}`,'--no-first-run','--no-default-browser-check',
  '--disable-extensions','--disable-sync','--mute-audio','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows',
  '--force_high_performance_gpu','--ignore-gpu-blocklist','--disable-frame-rate-limit','--disable-gpu-vsync','about:blank'],{stdio:'ignore'});
let socket;
try {
  let port, where;
  for (let i=0;i<100 && !where;i++) { try { [port,where] = fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n'); } catch { /* not yet */ } if (!where) await wait(100); }
  if (!where) throw new Error('The browser did not start.');
  socket = new WebSocket(`ws://127.0.0.1:${port}${where.trim()}`);
  await new Promise((done,fail)=>{ socket.onopen = done; socket.onerror = ()=>fail(new Error('No connection to the browser.')); });
  let id = 0, session;
  const pending = new Map();
  socket.onmessage = m => { const d = JSON.parse(m.data), p = pending.get(d.id); if (!p) return; pending.delete(d.id); if (d.error) p[1](new Error(d.error.message)); else p[0](d.result); };
  socket.onclose = () => { for (const p of pending.values()) p[1](new Error('The browser closed.')); };
  const call = (method,params = {}) => new Promise((done,fail)=>{ pending.set(++id,[done,fail]); socket.send(JSON.stringify({id,method,params,sessionId:session})); });
  /** Run an expression in the page. Fails with the first error of the page, or when nothing comes for two minutes. */
  const run = async expression => {
    let late;
    const {result,exceptionDetails} = await Promise.race([call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true}),new Promise((_,fail)=>{ late = setTimeout(()=>fail(new Error('No answer within two minutes: '+expression)),120000); })]).finally(()=>clearTimeout(late));
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  };
  const healthy = async () => { const error = await run('window.stressError'); if (error) throw new Error('The page failed: '+error); };

  const {targetInfos} = await call('Target.getTargets');
  session = (await call('Target.attachToTarget',{targetId:targetInfos.find(t=>t.type==='page').targetId,flatten:true})).sessionId;
  await call('Page.enable');
  await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  const query = new URLSearchParams(options.query || '');
  for (const name of ['trees','grass']) if (options[name]) query.set(name,options[name]);
  query.set('measure','1');
  await call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/stress-test.html?${query}`});
  for (const end = Date.now()+120000;!await run('!!window.stress');await wait(100)) { await healthy(); if (Date.now()>end) throw new Error('The scene was not ready within two minutes.'); }

  const {card,trees,lowPower} = await run('({card:stress.card,trees:stress.trees,lowPower:stress.lowPower})');
  const lines = [], say = line => { lines.push(line); console.log(line); };
  fs.rmSync(OUT,{recursive:true,force:true}); fs.mkdirSync(OUT,{recursive:true});
  say(`${card}\n${width}x${height}, ${trees} trees, ${laps} circles of ${frames} frames${lowPower ? ', reduced quality' : ''}`);
  if (/swiftshader|llvmpipe|basic render/i.test(card)) say('WARNING: drawn by the processor, not by a graphics card.');
  const columns = [['houses',r=>r.houses],['fps',r=>(1000/r.frame).toFixed(0)],['frame ms',r=>r.frame.toFixed(2)],['p95 ms',r=>r.p95.toFixed(2)],['worst ms',r=>r.worst.toFixed(1)],['script ms',r=>r.script.toFixed(2)],
    ['card ms',r=>r.gpu===null ? '-' : r.gpu.toFixed(2)],['calls',r=>r.calls.toFixed(0)],['triangles',r=>(r.triangles/1e6).toFixed(2)+'M'],['tufts',r=>(r.tufts/1000).toFixed(0)+'k'],['build ms',r=>r.build ? r.build.toFixed(0) : '-']];
  const wide = columns.map(([name])=>Math.max(9,name.length)+1), row = cells => cells.map((c,i)=>String(c).padStart(wide[i])).join('');
  say(''); say(row(columns.map(([name])=>name)));
  const results = [];
  for (const count of steps) {
    const before = results.at(-1)?.houses || 0, took = await run(`stress.grow(${count})`);
    await run(`stress.lap(${frames},1)`); // grass and shaders come with the first circle
    const result = {...await run(`stress.lap(${frames},${laps})`), build:count>before ? took/(count-before) : null};
    await healthy();
    results.push(result);
    say(row(columns.map(([,cell])=>cell(result))));
    if (count===steps[0] || count===steps.at(-1) || count===12) for (const turn of [0,.25,.5,.75]) {
      await run(`stress.look(${turn})`);
      fs.writeFileSync(path.join(OUT,`houses-${String(count).padStart(2,'0')}-${turn*360}.png`),Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
    }
  }
  const first = results[0], last = results.at(-1), houses = last.houses-first.houses;
  const each = key => (last[key]-first[key])/houses;
  if (houses) say(`\nOne more house costs on average ${last.gpu===null || first.gpu===null ? '' : each('gpu').toFixed(3)+' ms of the card, '}${each('script').toFixed(3)} ms of script, ${each('calls').toFixed(1)} draw calls and ${Math.round(each('triangles')).toLocaleString('en-US')} triangles a frame.`);
  fs.writeFileSync(path.join(OUT,'last.txt'),lines.join('\n')+'\n');
  fs.writeFileSync(path.join(OUT,'last.json'),JSON.stringify({date:new Date().toISOString(),card,width,height,trees,frames,laps,query:query.toString(),results},null,1));
  console.log(`\nPictures and numbers: ${path.relative(process.cwd(),OUT)}`);
} catch (e) { console.error(e.message); process.exitCode = 1; } finally {
  try { socket?.send(JSON.stringify({id:0,method:'Browser.close'})); } catch { /* already gone */ }
  for (let i=0;i<20 && child.exitCode===null;i++) await wait(100);
  child.kill(); server.close();
  try { fs.rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200}); } catch { /* the system clears it */ }
}
