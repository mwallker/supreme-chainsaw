#!/usr/bin/env node
// Dev server with hot reload. Zero dependencies, no build step.
//
//   npm run dev            -> http://localhost:8080
//   PORT=3000 npm run dev  (or: node tools/dev-server.mjs 3000)
//
// - CSS changes are swapped in place (no reload, game state is kept).
// - JS / HTML / data changes reload the page.
// - Restarting this server reconnects open tabs and reloads them.
// The client snippet is injected into served HTML only; no source file knows about it.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.argv[2] || process.env.PORT || 8080);
const WATCH = ['index.html', 'vfx-showroom.html', 'ui-components.html', 'stress-test.html', 'blockout.html', 'css', 'js', 'img', 'vendor'];
const DEBOUNCE_MS = 60;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

const CLIENT = `<script>(() => {
  if (window.__hotReload) return; window.__hotReload = true;
  const toast = (text, bad) => {
    let el = document.getElementById('__hot-toast');
    if (!el) {
      el = document.createElement('div'); el.id = '__hot-toast';
      el.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:2147483647;padding:6px 12px;' +
        'font:12px/1.4 ui-monospace,Consolas,monospace;color:#fff;border-radius:6px;pointer-events:none;' +
        'opacity:0;transition:opacity .25s;box-shadow:0 2px 10px #0008';
      (document.body || document.documentElement).appendChild(el);
    }
    el.textContent = text; el.style.background = bad ? '#a33' : '#2a6';
    el.style.opacity = '1'; clearTimeout(el._t); el._t = setTimeout(() => { el.style.opacity = '0'; }, 1400);
  };
  const swapCss = (file) => {
    let hit = 0;
    for (const link of document.querySelectorAll('link[rel="stylesheet"]')) {
      const url = new URL(link.href);
      if (url.origin !== location.origin || url.pathname !== '/' + file) continue;
      hit++;
      const next = link.cloneNode();
      next.href = url.pathname + '?t=' + Date.now();
      next.onload = () => { link.remove(); toast('css  ' + file); };
      next.onerror = () => next.remove();
      link.after(next); // old sheet stays until the new one is ready: no flash
    }
    return hit;
  };
  let wasDown = false;
  const es = new EventSource('/__hot');
  es.addEventListener('css', (e) => { if (!swapCss(e.data)) location.reload(); });
  es.addEventListener('reload', (e) => { toast('reload  ' + e.data); setTimeout(() => location.reload(), 80); });
  es.onerror = () => { wasDown = true; toast('dev server offline', true); };
  es.onopen = () => { if (wasDown) location.reload(); };
})();</script>`;

const clients = new Set();
const send = (event, data) => {
  for (const res of clients) res.write(`event: ${event}\ndata: ${data}\n\n`);
};

// ---- static files ----
function resolveFile(urlPath) {
  let rel;
  try { rel = decodeURIComponent(urlPath); } catch { return null; }
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(ROOT, '.' + path.posix.normalize('/' + rel));
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return null; // path traversal
  const parts = path.relative(ROOT, file).split(path.sep);
  if (parts.some((p) => p === '.git' || p === 'node_modules')) return null;
  return file;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/__hot') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
    });
    res.write('retry: 500\n\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }

  const file = resolveFile(url.pathname);
  if (!file) { res.writeHead(403).end('Forbidden'); return; }

  fs.stat(file, (err, st) => {
    if (!err && st.isDirectory()) {
      res.writeHead(301, { Location: url.pathname.replace(/\/?$/, '/') }).end();
      return;
    }
    if (err || !st.isFile()) { res.writeHead(404).end('Not found'); return; }

    const ext = path.extname(file).toLowerCase();
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    };

    if (ext === '.html') {
      fs.readFile(file, 'utf8', (e, html) => {
        if (e) { res.writeHead(500).end('Read error'); return; }
        const out = html.includes('</body>') ? html.replace('</body>', CLIENT + '</body>') : html + CLIENT;
        res.writeHead(200, headers).end(req.method === 'HEAD' ? undefined : out);
      });
      return;
    }

    headers['Content-Length'] = st.size;
    res.writeHead(200, headers);
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
});

// ---- watching ----
// Windows also reports a file when it is only read, because that updates its access time.
// Without this check, loading the page would reload it, over and over. A file counts as
// changed only when its write time or size does.
const stamps = new Map(); // path -> write time and size
function stampOf(rel) {
  try {
    const st = fs.statSync(path.join(ROOT, rel));
    return st.isFile() ? `${st.mtimeMs}:${st.size}` : null;
  } catch { return null; }
}
function remember(rel) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) return;
  if (fs.statSync(full).isDirectory()) {
    for (const name of fs.readdirSync(full)) remember(`${rel}/${name}`);
  } else stamps.set(rel, stampOf(rel));
}

const pending = new Map();
function onChange(rel) {
  rel = rel.split(path.sep).join('/');
  clearTimeout(pending.get(rel));
  pending.set(rel, setTimeout(() => {
    pending.delete(rel);
    // Editors write via temp files / renames: only report files that exist now.
    const stamp = stampOf(rel);
    if (!stamp) { stamps.delete(rel); return; }
    if (stamps.get(rel) === stamp) return; // only read, not written
    stamps.set(rel, stamp);
    if (rel.endsWith('.css')) { log('css   ', rel); send('css', rel); }
    else { log('reload', rel); send('reload', rel); }
  }, DEBOUNCE_MS));
}

for (const entry of WATCH) {
  const target = path.join(ROOT, entry);
  if (!fs.existsSync(target)) continue;
  remember(entry);
  const isDir = fs.statSync(target).isDirectory();
  fs.watch(target, { recursive: isDir }, (_evt, name) => {
    if (!name) return;
    const rel = isDir ? path.join(entry, name) : entry;
    if (/(^|[\\/])(\.|~)|~$|\.(swp|tmp)$/.test(path.basename(rel))) return; // editor temp files
    if (fs.existsSync(path.join(ROOT, rel)) && !fs.statSync(path.join(ROOT, rel)).isFile()) return;
    onChange(rel);
  }).on('error', (e) => log('watch ', `${entry}: ${e.message}`));
}

// Keep SSE connections alive through proxies / idle timeouts.
setInterval(() => { for (const res of clients) res.write(': ping\n\n'); }, 20000).unref();

function log(tag, msg) {
  const t = new Date().toLocaleTimeString('en-GB');
  console.log(`\x1b[90m${t}\x1b[0m ${tag} ${msg}`);
}

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is busy. Try: PORT=${PORT + 1} npm run dev`);
  } else {
    console.error(e);
  }
  process.exit(1);
});

server.listen(PORT, () => {
  console.log(`\nEmberwake dev server (hot reload)\n  game      http://localhost:${PORT}/\n  showroom  http://localhost:${PORT}/vfx-showroom.html\n`);
});
