#!/usr/bin/env node
// GPU resource leak check. Serves the repo, opens tools/gl-leak.html in headless Chrome and
// verifies that cycling every effect through the renderer does not grow geometries, textures, programs,
// scene children or live fx. Skips (exit 0) when no Chrome/Chromium/Edge is installed.
//
//   npm run test:gl          (CHROME=/path/to/chrome to choose a browser; CYCLES=n; GL_SELFTEST_LEAK=1 must make it fail)
//
// It draws on the graphics card. SOFTWARE=1 draws on the processor instead, for a machine without a card, and takes all of its cores.
// On Windows the check and its browser keep to two cores, so that the computer stays free for other work; ALL_CORES=1 lifts that.

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const CANDIDATES = [process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean);
const exe = CANDIDATES.find((p) => fs.existsSync(p));
if (!exe) { console.log('SKIP: no Chrome/Chromium/Edge found (set CHROME=/path/to/browser)'); process.exit(0); }

const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(0, '127.0.0.1');
await new Promise((r) => server.on('listening', r));
if (process.platform === 'win32' && !process.env.ALL_CORES) { // the browser inherits it
  try { execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${process.pid}).ProcessorAffinity = 3`], { stdio: 'ignore' }); }
  catch { console.log('Could not keep to two cores'); }
}
const software = process.env.SOFTWARE || process.env.CI ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [];
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'emberwake-gl-'));
const chrome = spawn(exe, ['--headless=new', '--remote-debugging-port=0', ...software,
  '--ignore-gpu-blocklist', '--no-first-run', '--window-size=320,200', '--user-data-dir=' + profile, `http://127.0.0.1:${server.address().port}/tools/gl-leak.html?cycles=${process.env.CYCLES || 6}${process.env.GL_SELFTEST_LEAK ? '&leak' : ''}`], { stdio: 'ignore' });

let ws, code = 1;
const done = async () => {
  try { ws?.close(); } catch {}
  chrome.kill();
  server.close();
  await new Promise((r) => setTimeout(r, 300));
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
  process.exit(code);
};
try {
  let port;
  for (let i = 0; i < 100 && !port; i++) {
    try { port = +fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { await new Promise((r) => setTimeout(r, 200)); }
  }
  if (!port) throw new Error('browser did not start');
  let page;
  for (let i = 0; i < 50 && !page; i++) {
    try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page' && t.url.includes('gl-leak')); } catch {}
    if (!page) await new Promise((r) => setTimeout(r, 200));
  }
  if (!page) throw new Error('test page did not open');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pending = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); pending.get(d.id)?.(d); };
  const call = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  let report;
  for (let i = 0; i < +(process.env.GL_WAIT_HALF_SECONDS || 480) && !report; i++) {
    const r = await call('Runtime.evaluate', { expression: 'JSON.stringify(window.report)' });
    const v = r.result?.result?.value;
    if (v && v !== 'null') report = JSON.parse(v); else await new Promise((res) => setTimeout(res, 500));
  }
  if (!report) throw new Error('timed out waiting for the scenario to finish; last progress: ' + JSON.parse((await call('Runtime.evaluate', { expression: 'JSON.stringify(window.progress || null)' })).result?.result?.value));
  if (report.error) throw new Error(report.error);

  const problems = [...report.failures];
  const base = report.cycles[1], last = report.cycles.at(-1); // cycles 1-2 warm caches and shaders up
  for (const key of Object.keys(base)) if (last[key] > base[key]) problems.push(`${key} grew from ${base[key]} (cycle 2) to ${last[key]} (cycle ${report.cycles.length})`);
  console.log(`scenes: ${report.scenes.join(', ')}`);
  console.log(`cycle 2:  ${JSON.stringify(base)}\ncycle ${report.cycles.length}: ${JSON.stringify(last)}`);
  if (problems.length) { console.log('FAIL\n- ' + problems.join('\n- ')); } else { console.log('GPU resource counts are stable'); code = 0; }
} catch (e) {
  console.log('FAIL: ' + (e && e.message || e));
}
await done();
