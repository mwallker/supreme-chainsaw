// The browser is reached through js/platform/ only, see "The browser stays behind the adapter" in AGENTS.md.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

/** These keep to the browser for good: a plain script that every page loads before all else. */
const ALWAYS = new Set(['ui/no-browser-menu.js']);
/** These make canvases only to draw textures for three.js on them, which is on the 3D side of the boundary. */
const TEXTURES = new Set([
  'render/buildings/brush.js',
  'render/vfx/city.js',
  'render/vfx/frost.js',
  'render/vfx/meadow.js',
  'render/vfx/void.js',
  'render/vfx/water-maps.js',
]);
/** These are the adapters of the network, each to one way the browser has of reaching another: WebRTC, WebSocket and BroadcastChannel. */
const TRANSPORTS = /^net\/transports\//;

const BROWSER = new RegExp([
  String.raw`\bdocument\.(body|head|documentElement|activeElement|createElement|createElementNS|getElementById|getElementsByClassName|querySelector|querySelectorAll|addEventListener|removeEventListener)\b`,
  String.raw`\bwindow\.(addEventListener|removeEventListener|devicePixelRatio|innerWidth|innerHeight|requestIdleCallback)\b`,
  String.raw`\.(innerHTML|insertAdjacentHTML|classList|dataset|querySelector|querySelectorAll)\b`,
  // not the `dispose` that materials and geometries of three.js tell of
  String.raw`\.(addEventListener|removeEventListener)\b(?!\(\s*'dispose')`,
  String.raw`\.style\.\w`,
  String.raw`\b(requestAnimationFrame|cancelAnimationFrame|setTimeout|clearTimeout|setInterval|getComputedStyle|matchMedia|localStorage|sessionStorage|devicePixelRatio)\b`,
  String.raw`\bnew (ResizeObserver|MutationObserver|Image|ImageData|Option)\b`,
  String.raw`\blocation\.(href|assign|reload|search|hash)\b`,
  String.raw`\.(textContent|onclick|onchange|oninput|onkeydown|onpointer\w+)\s*=[^=]`,
  // called without saying of what
  String.raw`(?<![\w.])(addEventListener|removeEventListener|confirm|alert)\(`,
  String.raw`\bnavigator\.`,
  String.raw`(?<![\w.])inner(Width|Height)\b`,
  // not setAttribute, which geometries of three.js have
  String.raw`\.(appendChild|insertBefore|getBoundingClientRect)\b`,
  String.raw`\blocation\.(origin|pathname)\b`,
].join('|'));
/** The rules and the data run on no page: they have their own limits in layers.test.js. */
const LOOKED_AT = /^(main\.js|ui\/|render\/|net\/)/;

const js = new URL('../js/', import.meta.url);
const found = readdirSync(js, { recursive: true }).map((f) => f.replaceAll('\\', '/'))
  .filter((f) => f.endsWith('.js') && LOOKED_AT.test(f) && !ALWAYS.has(f) && !TEXTURES.has(f) && !TRANSPORTS.test(f))
  .filter((f) => BROWSER.test(readFileSync(new URL(f, js), 'utf8').replace(/\/\*[\s\S]*?\*\/|^[ \t]*\/\/.*$/gm, '')))
  .sort();

assert.deepEqual(found, [], 'these reach the browser past js/platform/');

// The element behind a view is handed out for what is on the 3D side of the boundary only: the canvas that the renderer draws on.
const NATIVE = new Set(['main.js', 'render/renderer3d.js']);
const behind = readdirSync(js, { recursive: true }).map((f) => f.replaceAll('\\', '/'))
  .filter((f) => f.endsWith('.js') && !f.startsWith('platform/') && !NATIVE.has(f))
  .filter((f) => /\bnativeOf\b|\.native\b/.test(readFileSync(new URL(f, js), 'utf8').replace(/\/\*[\s\S]*?\*\/|^[ \t]*\/\/.*$/gm, '')));
assert.deepEqual(behind, [], 'these take the element behind a view');

// The code of the pages keeps to the same rule: their module scripts are looked at. Plain scripts are the exceptions: ui/no-browser-menu.js, and the
// one in vfx-showroom.html that reports failures, which has to work when no module loads. The element behind a view is for the renderer's canvas.
const root = new URL('../', import.meta.url);
const pages = readdirSync(root).filter((f) => f.endsWith('.html'))
  .filter((f) => [...readFileSync(new URL(f, root), 'utf8').matchAll(/<script type="module">([\s\S]*?)<\/script>/g)]
    .some(([, code]) => BROWSER.test(code.replace(/\/\*[\s\S]*?\*\/|^[ \t]*\/\/.*$/gm, ''))));
assert.deepEqual(pages, [], 'these pages reach the browser past js/platform/');
// A page has no other script of its own than a module, or it would not be looked at.
const plain = readdirSync(root).filter((f) => f.endsWith('.html'))
  .filter((f) => [...readFileSync(new URL(f, root), 'utf8').matchAll(/<script>/g)].length > (f === 'vfx-showroom.html' ? 1 : 0));
assert.deepEqual(plain, [], 'these pages have a plain script');

console.log('Platform checks passed');
