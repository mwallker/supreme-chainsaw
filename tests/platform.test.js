// The browser is reached through js/platform/ only, see "The browser stays behind the adapter" in AGENTS.md. NOT_MOVED is what still does it by
// itself; it only gets shorter.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

/** These keep to the browser for good: a plain script that every page loads before all else. */
const ALWAYS = new Set(['ui/no-browser-menu.js']);
/** The 3D renderer is outside the rule for what three.js needs, but not for the interface it makes itself: those files are listed too. */
const NOT_MOVED = [
  'main.js',
  'render/buildings/brush.js',
  'render/buildings/keepsake.js',
  'render/buildings/showroom.js',
  'render/buildings/textures.js',
  'render/buildings/workshop.js',
  'render/fx.js',
  'render/goods/goods.js',
  'render/goods/showroom.js',
  'render/ground.js',
  'render/masonry/showroom.js',
  'render/mesh-view.js',
  'render/overdraw.js',
  'render/renderer3d.js',
  'render/trees/showroom.js',
  'render/vfx/biomes.js',
  'render/vfx/caverns.js',
  'render/vfx/city.js',
  'render/vfx/cliffs.js',
  'render/vfx/dialogue-preview.js',
  'render/vfx/drylands.js',
  'render/vfx/dummy-preview.js',
  'render/vfx/frost.js',
  'render/vfx/meadow.js',
  'render/vfx/pointing-preview.js',
  'render/vfx/river.js',
  'render/vfx/roads.js',
  'render/vfx/settings.js',
  'render/vfx/status/bodies.js',
  'render/vfx/transition-preview.js',
  'render/vfx/void.js',
  'render/vfx/walk-preview.js',
  'render/vfx/water-maps.js',
  'ui/components/pointer-editor.js',
  'ui/components/showroom.js',
  'ui/dom.js',
  'ui/draw-table.js',
  'ui/fps.js',
  'ui/frame-table.js',
  'ui/hud.js',
  'ui/hud/combat-bar.js',
  'ui/hud/input.js',
  'ui/hud/panels.js',
  'ui/hud/popups.js',
  'ui/hud/talk.js',
  'ui/inventory.js',
  'ui/skill-art.js',
  'ui/tools/download.js',
  'ui/tools/panel-rows.js',
  'ui/tools/styled.js',
];

const BROWSER = new RegExp([
  String.raw`\bdocument\.(body|head|documentElement|activeElement|createElement|createElementNS|getElementById|getElementsByClassName|querySelector|querySelectorAll|addEventListener|removeEventListener)\b`,
  String.raw`\bwindow\.(addEventListener|removeEventListener|devicePixelRatio|innerWidth|innerHeight|requestIdleCallback)\b`,
  String.raw`\.(innerHTML|insertAdjacentHTML|classList|dataset|addEventListener|removeEventListener|querySelector|querySelectorAll)\b`,
  String.raw`\.style\.\w`,
  String.raw`\b(requestAnimationFrame|cancelAnimationFrame|setTimeout|clearTimeout|setInterval|getComputedStyle|matchMedia|localStorage|sessionStorage|devicePixelRatio)\b`,
  String.raw`\bnew (ResizeObserver|MutationObserver|Image|ImageData|Option)\b`,
  String.raw`\blocation\.(href|assign|reload|search|hash)\b`,
  String.raw`\.(textContent|onclick|onchange|oninput|onkeydown|onpointer\w+)\s*=[^=]`,
  // building and finding elements with dom.js; its icon() is only text
  String.raw`import \{[^}]*(\bmake\b|\$)[^}]*\} from '[^']*dom\.js'`,
].join('|'));
/** What does not run on a page: the rules, the data and the network have their own limits in layers.test.js. */
const LOOKED_AT = /^(main\.js|ui\/|render\/)/;

const js = new URL('../js/', import.meta.url);
const found = readdirSync(js, { recursive: true }).map((f) => f.replaceAll('\\', '/'))
  .filter((f) => f.endsWith('.js') && LOOKED_AT.test(f) && !ALWAYS.has(f))
  .filter((f) => BROWSER.test(readFileSync(new URL(f, js), 'utf8').replace(/\/\*[\s\S]*?\*\/|^[ \t]*\/\/.*$/gm, '')))
  .sort();

assert.deepEqual(found.filter((f) => !NOT_MOVED.includes(f)), [], 'these reach the browser past js/platform/');
assert.deepEqual(NOT_MOVED.filter((f) => !found.includes(f)), [], 'these have moved: take them out of NOT_MOVED');

console.log(`Platform checks passed (${NOT_MOVED.length} files still to move)`);
