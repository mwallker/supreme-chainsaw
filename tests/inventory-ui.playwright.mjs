import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = process.cwd();
const baseline = new Map(['js/ui/inventory.js','css/style.css'].map(p => [p, execFileSync('git',['show',`HEAD:${p}`])]));
const mime = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.webp':'image/webp', '.jpg':'image/jpeg' };
async function server(old) {
  const instance = createServer(async (req,res) => {
    const name = decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/+/, '');
    const file = path.resolve(root, name);
    if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    try { const data = old && baseline.has(name) ? baseline.get(name) : await readFile(file); res.writeHead(200,{'Content-Type':mime[path.extname(name)]||'application/octet-stream'}); res.end(data); }
    catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => instance.listen(0,'127.0.0.1',resolve));
  return instance;
}
const oldServer = await server(true), newServer = await server(false);
let browser;
try {
  const chrome = process.env.PLAYWRIGHT_CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : undefined);
  browser = await chromium.launch({ headless:true, ...(chrome ? {executablePath:chrome} : {}) });
  const page = await browser.newPage({viewport:{width:1280,height:720}}), errors=[];
  page.on('pageerror', e => errors.push(e.message));
  const url = s => `http://127.0.0.1:${s.address().port}/tests/fixtures/inventory-harness.html`;
  const out = process.env.INVENTORY_SCREENSHOTS;
  const captureHiddenSearch = async name => {
    await page.getByRole('button',{name:'Search items',exact:true}).click();
    await page.getByRole('searchbox',{name:'Search item name'}).fill('bandage');
    await page.getByRole('button',{name:'Search items',exact:true}).click();
    await page.getByRole('button',{name:'All items',exact:true}).click();
    await page.mouse.move(50,50);
    await page.screenshot({path:path.join(out, name)});
  };
  await page.goto(url(oldServer)); await page.locator('.slot').first().waitFor(); await page.waitForLoadState('networkidle');
  if (out) { await page.screenshot({path:path.join(out,'inventory-isolated-before.png')}); await captureHiddenSearch('inventory-hidden-search-before.png'); }
  await page.goto(url(newServer)); await page.locator('.slot').first().waitFor();
  if (out) { await page.screenshot({path:path.join(out,'inventory-isolated-after.png')}); await captureHiddenSearch('inventory-hidden-search-after.png'); await page.reload(); await page.locator('.slot').first().waitFor(); }
  const scroll = page.getByRole('region',{name:'Inventory items'});
  assert.equal(await page.locator('.inventory-results .slot:not(.empty)').count(),32);
  assert.equal(await scroll.evaluate(el => el.scrollHeight > el.clientHeight),true);
  const bar = page.getByRole('scrollbar',{name:'Inventory scroll'});
  assert.equal(await bar.isVisible(),true);
  await bar.focus(); await page.keyboard.press('End');
  await page.waitForFunction(() => document.querySelector('.inventory-scroll').scrollTop > 0);
  await bar.press('Home'); await page.waitForFunction(() => document.querySelector('.inventory-scroll').scrollTop === 0);
  const box = await bar.boundingBox(); await page.mouse.move(box.x + box.width/2, box.y + 8); await page.mouse.down();
  await page.mouse.move(box.x + box.width/2, box.y + box.height - 8); await page.mouse.up();
  await page.waitForFunction(() => document.querySelector('.inventory-scroll').scrollTop > 0);
  await page.getByRole('button',{name:'Equipment',exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'Equipment',exact:true}).getAttribute('aria-pressed'),'true');
  assert.equal(await scroll.evaluate(el => el.scrollTop),0);
  assert.ok(await page.locator('.inventory-results .slot:not(.empty)').count() > 0);
  assert.ok(await page.locator('.inventory-results .slot:not(.empty)').count() < 32);
  await page.getByRole('button',{name:'All items',exact:true}).click();
  assert.equal(await bar.isVisible(),true);
  await page.getByRole('button',{name:'Search items',exact:true}).click();
  await page.getByRole('searchbox',{name:'Search item name'}).fill('bandage');
  assert.equal(await page.locator('.inventory-results .slot:not(.empty)').count(),1);
  assert.equal(await page.locator('.inventory-results .slot:not(.empty)').getAttribute('data-ref'),'5');
  await page.getByRole('button',{name:'Search items',exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'Search items',exact:true}).getAttribute('data-active'),'true');
  assert.equal(await page.locator('.inventory-results .slot:not(.empty)').count(),1);
  await page.getByRole('button',{name:'Search items',exact:true}).click();
  await page.locator('.inventory-results .slot:not(.empty)').click();
  assert.ok(await page.evaluate(() => window.fixtureMenu.some(x=>x.label==='Use')));
  await page.getByRole('searchbox',{name:'Search item name'}).fill('');
  await page.evaluate(() => { window.fixtureKeyBubbles = 0; window.addEventListener('keydown', () => window.fixtureKeyBubbles++); });
  await page.getByRole('combobox',{name:'Sort items'}).press('ArrowDown');
  assert.equal(await page.evaluate(() => window.fixtureKeyBubbles),0);
  await page.getByRole('combobox',{name:'Sort items'}).selectOption('quantity');
  assert.equal(await page.locator('.inventory-results .slot:not(.empty)').first().getAttribute('data-ref'),'4');
  await page.getByRole('button',{name:'Group by type'}).click();
  assert.ok(await page.locator('.inventory-group').count()>1);
  await page.evaluate(() => window.fixtureRender());
  assert.equal(await page.getByRole('button',{name:'Group by type'}).getAttribute('aria-pressed'),'true');
  assert.equal(await page.getByRole('combobox',{name:'Sort items'}).inputValue(),'quantity');
  assert.deepEqual(errors,[]);
  console.log('Isolated inventory: screenshots, categories, scroll, search, item menu, sorting, grouping and state passed');
} finally { if(browser) await browser.close(); await Promise.all([new Promise(r=>oldServer.close(r)),new Promise(r=>newServer.close(r))]); }
