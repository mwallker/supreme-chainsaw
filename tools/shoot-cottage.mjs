// Take close-ups of a cottage in the showroom. For work on its look, not a test. Needs Playwright.
// node tools/shoot-cottage.mjs OUT_DIR view,view [house] [--inside] [--far] [--plain] [--joints]
// Every picture shows the view twice, with textures and as a mesh. `--plain` leaves the mesh out, and
// `--joints` shows the shade between the parts (joints.js) in its place.
// It draws on the graphics card, in the installed Chrome or Edge, and keeps to two cores: see light-load.mjs.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url'; import { drawingFlags, installedBrowser, keepToTwoCores } from './light-load.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

// zoom, pitch and yaw of the camera, and the point to look at: metres from the middle of the house, height second
const VIEWS = {
  two:{zoom:1,pitch:.62,at:[0,2.4,0]}, game:{zoom:.8,at:[0,1,0]},
  face:{zoom:1.5,pitch:.5,yaw:-.55,at:[0,2.2,1.6]}, end:{zoom:1.6,pitch:.5,yaw:.5,at:[2.4,2.3,0]}, back:{zoom:1.7,yaw:Math.PI,at:[0,2.4,-1]},
  front:{zoom:1.15,pitch:.3,yaw:-.35,at:[0,1.3,1.5]}, side:{zoom:1.15,pitch:.3,yaw:.45,at:[1.5,1.3,0]}, // from low down, so the eaves do not hide the walls
  wall:{zoom:3.2,pitch:.42,yaw:-.35,at:[1.7,1.3,2.2]}, eaves:{zoom:2.8,pitch:.5,at:[1.9,1.5,2.35]},
  door:{zoom:2.7,pitch:.22,yaw:-.7,at:[0,.95,3.1]}, barrel:{zoom:4,pitch:.4,yaw:-1,at:[-1.5,.4,2.6]}, // the wood close by, house 1
  joint:{zoom:3.1,pitch:.5,at:[2.55,1.6,2.2]}, // where the barge boards of roof and lean-to meet, house 1
  daub:{zoom:2,pitch:.45,yaw:.6,at:[3,2.6,.2]}, // the plaster upstairs, on the gable of house 718
  ridge:{zoom:1.5,pitch:.6,yaw:-.3,at:[-.6,4.6,0]}, // the chimney in the thatch, house 718
  stack:{zoom:2.3,pitch:.35,yaw:-1.15,at:[-2.7,1.2,0]}, gable:{zoom:2.3,pitch:.4,yaw:-2.1,at:[-2.7,1.3,0]}, cap:{zoom:1.9,pitch:.95,yaw:-1.9,at:[-2.7,3.9,0]}, // the chimney of house 1
  panes:{zoom:2,pitch:.42,yaw:-.3,at:[.6,1.9,2.6]}, // the windows of the front
  plaster:{zoom:3,pitch:.55,yaw:-.1,at:[.3,1,-1.6]}, // the back wall, with --inside
  hall:{zoom:2.7,pitch:.6,yaw:-2.2,at:[.4,.6,2.2]}, // the way in, with --inside
  room:{zoom:2.1,pitch:.75,at:[0,.6,0]}, room2:{zoom:2.1,pitch:.6,yaw:1.2,at:[0,.6,0]}, // with --inside
};
const args = process.argv.slice(2), flags = args.filter(a=>a.startsWith('--')), [out,views='two',house='718-thatch-50-45-60-2'] = args.filter(a=>!a.startsWith('--'));
const wrong = views.split(',').filter(v=>!VIEWS[v]);
if (!out || wrong.length) { console.error(`Usage: node tools/shoot-cottage.mjs OUT_DIR view,view [house] [--inside] [--far] [--plain]\nViews: ${Object.keys(VIEWS).join(', ')}`); process.exit(1); }
fs.mkdirSync(out,{recursive:true});

/** Runs in the page: show the house in plain grey with the edges of its triangles, or bring its materials back. */
async function showMesh([on,joints]) {
  const THREE = await import('three'), meshes = [];
  window.house.model.group.traverseVisible(o=>{ if (o.isMesh && (o.userData.painted || o.geometry.index && o.material.vertexColors)) meshes.push(o); }); // not the smoke
  for (const m of meshes) {
    if (!on) { if (m.userData.painted) { m.material = m.userData.painted; m.userData.edges.removeFromParent(); m.userData.edges.geometry.dispose(); m.userData.edges.material.dispose(); delete m.userData.painted; } continue; }
    const {index,attributes,drawRange} = m.geometry, n = Math.min(index.count,drawRange.count), lines = [];
    for (let i=0;i<n;i+=3) { const [a,b,c] = [index.getX(i),index.getX(i+1),index.getX(i+2)]; lines.push(a,b,b,c,c,a); }
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position',attributes.position); geometry.setIndex(lines);
    m.userData.painted = m.material;
    if (joints && attributes.jointSpot) m.material = new THREE.ShaderMaterial({uniforms:{joints:{value:m.material.joints}}, vertexShader:'attribute vec2 jointSpot; varying vec2 at; void main() { at = jointSpot; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader:'uniform sampler2D joints; varying vec2 at; void main() { gl_FragColor = vec4(vec3(texture2D(joints,at).r),1.); }'});
    else m.material = new THREE.MeshLambertMaterial({color:0xcfc8bd, side:m.material.side, polygonOffset:true, polygonOffsetFactor:1.5, polygonOffsetUnits:2});
    m.add(m.userData.edges = new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color:0x14202e, visible:!joints})));
  }
}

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
keepToTwoCores();
const browser = await chromium.launch({executablePath:installedBrowser(), args:drawingFlags()});
try {
  const page = await browser.newPage({viewport:{width:1100,height:700}});
  page.on('pageerror',e=>console.log('page error:',e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/vfx-showroom.html?biome=meadow&ground=flat&effect=cottage&house=${house}`);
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
  const sheet = flags.includes('--plain') ? null : await browser.newPage({viewport:{width:2208,height:700}});
  const home = await page.evaluate(()=>({x:r.cam.x,y:r.cam.y,yaw:r.cam.yaw,pitch:r.cam.pitch}));
  for (const name of views.split(',')) {
    await page.evaluate(([view,home])=>{
      const zoom = document.querySelector('nav input'), cam = r.cam;
      zoom.value = Math.log2(view.zoom); cam.pitch = view.pitch ?? home.pitch; cam.yaw = home.yaw+(view.yaw ?? 0);
      // The camera aims at the ground, so step back until the line of sight meets the point.
      const back = view.at[1]/Math.tan(cam.pitch);
      cam.x = home.x+view.at[0]-Math.sin(cam.yaw)*back; cam.y = home.y+view.at[2]-Math.cos(cam.yaw)*back;
    },[VIEWS[name],home]);
    await frames(4);
    const file = path.join(out,`${house}-${name}.png`);
    const painted = await page.screenshot(flags.includes('--plain') ? {path:file} : {});
    if (!flags.includes('--plain')) {
      await page.evaluate(showMesh,[true,flags.includes('--joints')]); await frames(2);
      const mesh = await page.screenshot();
      await page.evaluate(showMesh,[false]);
      await sheet.setContent(`<body style="margin:0;display:flex;gap:8px;background:#000">${[painted,mesh].map(b=>`<img src="data:image/png;base64,${b.toString('base64')}">`).join('')}`);
      await sheet.screenshot({path:file});
    }
    console.log(file);
  }
} finally { await browser.close(); server.close(); }
