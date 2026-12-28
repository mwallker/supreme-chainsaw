// The browser's own menu is closed on every page of the game.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

test('every page keeps the menu of the browser closed from its head on', () => {
  const root = new URL('../', import.meta.url), pages = readdirSync(root).filter((name) => name.endsWith('.html'));
  assert.ok(pages.includes('index.html') && pages.includes('vfx-showroom.html'));
  for (const page of pages) {
    const html = readFileSync(new URL(page, root), 'utf8'), at = html.indexOf('<script src="js/ui/no-browser-menu.js"></script>');
    assert.ok(at >= 0 && at < html.indexOf('<title>'), page);
  }
});
