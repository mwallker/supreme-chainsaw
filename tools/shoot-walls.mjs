// Take pictures of a wall or an arcade in the showroom. For work on its look, not a test. Needs Playwright.
// node tools/shoot-walls.mjs OUT_DIR view,view [walls,walls] [--plain] [--beside] [--biome greenwood] [--size 1400x900]
// `walls` is what the address of the showroom has after walls=, such as 718-arcade-4-100-35-column.cluster. Every picture shows the view
// twice, with textures and as a mesh; `--plain` leaves the mesh out. It draws on the graphics card, in the installed Chrome or Edge,
// and keeps to two cores: see light-load.mjs.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url'; import { drawingFlags, installedBrowser, keepToTwoCores } from './light-load.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

// zoom, pitch, the turn of the camera from the usual one, and the point to look at in the wall's own metres: along it, up, out of its front
const VIEWS = {
  game:{zoom:1,at:[0,1,0]}, tall:{zoom:.3,pitch:.28,at:[0,11,0]}, tallTop:{zoom:.9,pitch:.35,at:[0,15,1]}, door:{zoom:2,pitch:.2,at:[0,2,3]}, gate:{zoom:.42,pitch:.3,at:[0,6,0]}, gateNear:{zoom:1.3,pitch:.22,yaw:-.25,at:[0,3,3]}, gateTop:{zoom:1.1,pitch:.6,at:[0,10,1]}, whole:{zoom:.62,pitch:.5,at:[0,3,0]}, front:{zoom:1.1,pitch:.28,at:[0,3,1]}, low:{zoom:1.4,pitch:.1,yaw:-.3,at:[-1,2.5,2]},
  bay:{zoom:2.4,pitch:.35,at:[-2,3.6,.6]}, near:{zoom:5,pitch:.3,at:[-2,1.6,.5]}, column:{zoom:2.6,pitch:.3,at:[-1.5,2.2,0]}, capital:{zoom:5,pitch:.3,at:[-1.5,4.2,0]},
  crown:{zoom:2.2,pitch:.6,at:[0,6.5,0]}, back:{zoom:1,pitch:.5,yaw:Math.PI,at:[0,3,0]}, side:{zoom:1.1,pitch:.4,yaw:1.2,at:[0,3,0]}, top:{zoom:.9,pitch:1.2,at:[0,0,0]},
  beside:{zoom:.55,pitch:.5,at:[5,1.5,0]}, beside2:{zoom:.7,pitch:.3,yaw:-.45,at:[4,2.5,0]}, jamb:{zoom:3.2,pitch:.12,yaw:.9,at:[-3.2,1.2,.4]}, jambBack:{zoom:3.2,pitch:.12,yaw:Math.PI-.9,at:[-3.2,1.2,-.4]}, foot:{zoom:4.5,pitch:.2,yaw:.5,at:[-3,.4,0]}, footHigh:{zoom:4.5,pitch:.7,yaw:-.4,at:[-3,.4,0]}, buttressFoot:{zoom:4.5,pitch:.25,yaw:.7,at:[4,.4,1.6]}, buttressFoot2:{zoom:4.5,pitch:.5,yaw:-.8,at:[4,.4,1.6]}, stop:{zoom:3.4,pitch:.12,yaw:Math.PI-.25,at:[-4,3.2,-.4]}, archFoot:{zoom:3.4,pitch:.35,yaw:Math.PI-.6,at:[-4,.4,-.4]}, archFootFront:{zoom:3.4,pitch:.35,yaw:.6,at:[-.9,.4,.4]}, pair:{zoom:1.7,pitch:.32,yaw:-.45,at:[10.2,2,1.5]}, arch:{zoom:2.4,pitch:.75,at:[-1.5,3,1]}, beside3:{zoom:.7,pitch:.3,yaw:.5,at:[4,2.5,0]},
};
const args = process.argv.slice(2), options = {}, rest = [];
for (let i=0;i<args.length;i++) if (['--biome','--size','--query'].includes(args[i])) options[args[i].slice(2)] = args[++i]; else if (args[i].startsWith('--')) options[args[i].slice(2)] = true; else rest.push(args[i]);
const [out,views='game',list='718-wall-4-100-35'] = rest, wrong = views.split(',').filter(v=>!VIEWS[v]);
if (!out || wrong.length) { console.error(`Usage: node tools/shoot-walls.mjs OUT_DIR view,view [walls] [--plain] [--beside]\nViews: ${Object.keys(VIEWS).join(', ')}`); process.exit(1); }
fs.mkdirSync(out,{recursive:true});
const [width,height] = (options.size || '1300x850').split('x').map(Number);

/** Runs in the page: show the masonry in plain grey with the edges of its triangles, or bring its materials back. */
async function showMesh(on) {
  const THREE = await import('three');
  for (const m of window.walls.model.group.children) {
    if (!on) { if (m.userData.painted) { m.material = m.userData.painted; m.userData.edges.removeFromParent(); m.userData.edges.geometry.dispose(); delete m.userData.painted; } continue; }
    const {index,attributes} = m.geometry, lines = [];
    for (let i=0;i<index.count;i+=3) { const [a,b,c] = [index.getX(i),index.getX(i+1),index.getX(i+2)]; lines.push(a,b,b,c,c,a); }
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position',attributes.position); geometry.setIndex(lines);
    m.userData.painted = m.material;
    m.material = new THREE.MeshLambertMaterial({color:0xcfc8bd, side:m.material.side, polygonOffset:true, polygonOffsetFactor:1.5, polygonOffsetUnits:2});
    m.add(m.userData.edges = new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color:0x14202e})));
  }
}

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)),'..');
const TYPES = {'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'};
const server = http.createServer((ask,answer)=>{
  const file = path.join(ROOT,decodeURIComponent(ask.url.split('?')[0]));
  fs.readFile(file,(error,data)=>{
    if (error) { answer.writeHead(404); return answer.end(); }
    // The page keeps its renderer and walls to itself, so let this script reach them.
    if (file.endsWith('vfx-showroom.html')) data = data.toString().replace('const query = new URLSearchParams','window.r = r; window.walls = walls;\nconst query = new URLSearchParams');
    answer.writeHead(200,{'content-type':TYPES[path.extname(file)] || 'application/octet-stream','cache-control':'no-store'}); answer.end(data);
  });
}).listen(0,'127.0.0.1');
await new Promise(done=>server.on('listening',done));
keepToTwoCores();
const browser = await chromium.launch({executablePath:installedBrowser(), args:drawingFlags()});
try {
  for (const walls of list.split(',')) {
    const page = await browser.newPage({viewport:{width,height}});
    page.on('pageerror',e=>console.log('page error:',e.message));
    page.on('console',m=>{ if (['error','warning'].includes(m.type())) console.log('page:',m.text().slice(0,600)); });
    await page.goto(`http://127.0.0.1:${server.address().port}/vfx-showroom.html?biome=${options.biome || 'greenwood'}&ground=flat&effect=walls&walls=${walls}${options.beside ? '&beside=1' : ''}${options.query ? '&'+options.query : ''}`);
    const frames = n=>page.evaluate(n=>new Promise(done=>{ const next = ()=>n-- ? requestAnimationFrame(next) : done(); next(); }),n);
    await page.waitForFunction(()=>window.walls?.triangles && document.getElementById('startup')?.hidden !== false,null,{timeout:90000,polling:250});
    await page.waitForLoadState('networkidle');
    await page.addStyleTag({content:'body>*:not(canvas):not(:has(canvas)){visibility:hidden!important}'});
    if (options.beside) await page.waitForFunction(()=>[...window.r.scene.children].some(o=>o.name.startsWith('Houses/')),null,{timeout:60000,polling:250});
    // The shade of the joints is baked after the model stands.
    const shaded = await page.waitForFunction(()=>walls.model.group.children.every(m=>m.geometry.attributes.jointSpot || m.userData.surface==='glass'),null,{timeout:20000,polling:250}).then(()=>true,()=>false);
    if (!shaded) console.log('the joints were not baked in time');
    await page.waitForTimeout(800); await frames(4);
    console.log(walls,await page.evaluate(()=>({triangles:walls.triangles, calls:window.r.gl.info.render.calls, scene:window.r.gl.info.render.triangles})));
    if (options.another) {
      // "Another one" several times: only one wall may stand in the scene afterwards.
      for (let i = 0; i < 4; i++) { await page.evaluate(()=>[...document.querySelectorAll('#walls button')].find(b=>b.textContent==='Another one').click()); await page.waitForFunction(()=>window.walls?.triangles,null,{timeout:60000,polling:250}); await page.waitForTimeout(500); }
      console.log('walls in the scene after four new ones:', await page.evaluate(()=>{ let n = 0; window.r.scene.traverse(o=>{ if (o.name.startsWith('Walls/') && o.isGroup) n++; }); return n; }));
    }
    if (options.count) {
      // The same camera of the game, with the model and without it, after the frames settle.
      const count = async (shown)=>{ await page.evaluate((v)=>{ walls.model.group.visible = v; window.r.dirty?.(); },shown); await page.waitForTimeout(400); await frames(6); return page.evaluate(()=>({calls:window.r.gl.info.render.calls, triangles:window.r.gl.info.render.triangles})); };
      const without = await count(false), shown = await count(true);
      console.log('count',walls,{without,with:shown});
    }
    const sheet = options.plain ? null : await browser.newPage({viewport:{width:width*2+8,height}});
    const home = await page.evaluate(()=>({x:window.r.cam.x,y:window.r.cam.y,yaw:window.r.cam.yaw,pitch:window.r.cam.pitch}));
    for (const name of views.split(',')) {
      await page.evaluate(async ([view,home])=>{
        const THREE = await import('three'), zoom = document.querySelector('nav input'), cam = window.r.cam, g = walls.model.group;
        g.updateMatrixWorld(true);
        const p = g.localToWorld(new THREE.Vector3(...view.at));
        zoom.value = Math.log2(view.zoom); zoom.dispatchEvent(new Event('input')); cam.pitch = view.pitch ?? home.pitch; cam.yaw = home.yaw+(view.yaw ?? 0);
        // The camera aims at the point itself, as high above the ground as it lies.
        cam.focusHeight = p.y-g.position.y; window.r.camH = null;
        cam.x = p.x; cam.y = p.z;
      },[VIEWS[name],home]);
      await frames(6);
      const file = path.join(out,`${walls}-${name}.png`);
      const painted = await page.screenshot(options.plain ? {path:file} : {});
      if (!options.plain) {
        await page.evaluate(showMesh,true); await frames(3);
        const mesh = await page.screenshot();
        await page.evaluate(showMesh,false); await frames(2);
        await sheet.setContent(`<body style="margin:0;display:flex;gap:8px;background:#000">${[painted,mesh].map(b=>`<img src="data:image/png;base64,${b.toString('base64')}">`).join('')}`);
        await sheet.screenshot({path:file});
      }
      console.log(file);
    }
    await sheet?.close(); await page.close();
  }
} finally { await browser.close(); server.close(); }
