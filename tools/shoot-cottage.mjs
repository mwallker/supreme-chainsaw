// Take close-ups of a cottage in the showroom. For work on its look, not a test. Needs Playwright.
// node tools/shoot-cottage.mjs OUT_DIR view,view [house] [--inside] [--far]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');

// zoom, pitch and yaw of the camera, and the point to look at: metres from the middle of the house, height second
const VIEWS = {
  two:{zoom:1,pitch:.62,at:[0,2.4,0]}, game:{zoom:.8,at:[0,1,0]},
  face:{zoom:1.5,pitch:.5,yaw:-.55,at:[0,2.2,1.6]}, end:{zoom:1.6,pitch:.5,yaw:.5,at:[2.4,2.3,0]}, back:{zoom:1.7,yaw:Math.PI,at:[0,2.4,-1]},
  wall:{zoom:3.2,pitch:.42,yaw:-.35,at:[1.7,1.3,2.2]}, eaves:{zoom:2.8,pitch:.5,at:[1.9,1.5,2.35]},
  stack:{zoom:2.3,pitch:.35,yaw:-1.15,at:[-2.7,1.2,0]}, gable:{zoom:2.3,pitch:.4,yaw:-2.1,at:[-2.7,1.3,0]}, cap:{zoom:1.9,pitch:.95,yaw:-1.9,at:[-2.7,3.9,0]}, // the chimney of house 1
  room:{zoom:2.1,pitch:.75,at:[0,.6,0]}, room2:{zoom:2.1,pitch:.6,yaw:1.2,at:[0,.6,0]}, // with --inside
};
const args = process.argv.slice(2), flags = args.filter(a=>a.startsWith('--')), [out,views='two',house='718-thatch-50-45-60-2'] = args.filter(a=>!a.startsWith('--'));
const wrong = views.split(',').filter(v=>!VIEWS[v]);
if (!out || wrong.length) { console.error(`Usage: node tools/shoot-cottage.mjs OUT_DIR view,view [house] [--inside] [--far]\nViews: ${Object.keys(VIEWS).join(', ')}`); process.exit(1); }
fs.mkdirSync(out,{recursive:true});

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)),'..');
const TYPES = {'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'};
const server = http.createServer((ask,answer)=>{
  const file = path.join(ROOT,decodeURIComponent(ask.url.split('?')[0]));
  fs.readFile(file,(error,data)=>{
    if (error) { answer.writeHead(404); return answer.end(); }
    // The page keeps its renderer and house to itself, so let this script reach them.
    if (file.endsWith('vfx-showroom.html')) data = data.toString().replace('const query = new URLSearchParams','window.r = r; window.house = house;\nconst query = new URLSearchParams');
    answer.writeHead(200,{'content-type':TYPES[path.extname(file)] || 'application/octet-stream'}); answer.end(data);
  });
}).listen(0,'127.0.0.1');
await new Promise(done=>server.on('listening',done));
const browser = await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
try {
  const page = await browser.newPage({viewport:{width:1100,height:700}});
  page.on('pageerror',e=>console.log('page error:',e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/vfx-showroom.html?biome=meadow&effect=cottage&house=${house}`);
  const frames = n=>page.evaluate(n=>new Promise(done=>{ const next = ()=>n-- ? requestAnimationFrame(next) : done(); next(); }),n);
  await page.waitForFunction(()=>window.house?.triangles,null,{timeout:60000,polling:250});
  await page.waitForLoadState('networkidle');
  await page.addStyleTag({content:'body>*:not(canvas):not(:has(canvas)){visibility:hidden!important}'});
  await frames(3);
  if (flags.includes('--inside')) {
    await page.evaluate(()=>[...document.querySelectorAll('label')].find(l=>l.textContent.includes('Look inside')).querySelector('input').click());
    await page.waitForTimeout(1500); await frames(4);
  }
  if (flags.includes('--far')) await page.evaluate(()=>window.house.model.recede(true));
  console.log(house,await page.evaluate(()=>({triangles:house.triangles,far:house.model.farTriangles,shadow:house.model.shadowTriangles})));
  const home = await page.evaluate(()=>({x:r.cam.x,y:r.cam.y,yaw:r.cam.yaw,pitch:r.cam.pitch}));
  for (const name of views.split(',')) {
    await page.evaluate(([view,home])=>{
      const zoom = document.querySelector('nav input'), cam = r.cam;
      zoom.max = 9; zoom.value = view.zoom; cam.pitch = view.pitch ?? home.pitch; cam.yaw = home.yaw+(view.yaw ?? 0);
      // The camera aims at the ground, so step back until the line of sight meets the point.
      const back = view.at[1]/Math.tan(cam.pitch);
      cam.x = home.x+view.at[0]-Math.sin(cam.yaw)*back; cam.y = home.y+view.at[2]-Math.cos(cam.yaw)*back;
    },[VIEWS[name],home]);
    await frames(4);
    const file = path.join(out,`${house}-${name}.png`);
    await page.screenshot({path:file}); console.log(file);
  }
} finally { await browser.close(); server.close(); }
