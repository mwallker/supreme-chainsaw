# Speed of the building generator

Measured on 24 December 2026 at commit `f1c527f`, in a cloud container without a graphics card. This was an analysis only: the code of the generator has not been changed. The next step is to repeat the measurements on a PC with a graphics card, see [Measuring on a PC](#measuring-on-a-pc). Until then, trust the shares in the tables more than the milliseconds.

## In short

- **Baking the shade between parts takes 94 to 98% of the time of every house:** `bakeJoints()` in `joints.js`, 1.6 to 3 seconds. The page stands still meanwhile.
- **Opening the door for the first time** bakes the inside and stops the page for about another second.
- **The first house of a session** also waits about 6 seconds for the shared textures.
- **Plan and geometry are not the problem.** Together they take about 20 to 40 ms.
- **A graphics card does not make any of this faster as it is now.** The shade could [move there](#moving-work-to-the-graphics-card), with a fallback for machines without a card. Baking, painting and geometry are JavaScript on the processor. The card matters for what is not measured yet: compiling the shaders, uploading the textures and drawing.

## Where the time goes

| Stage | Time | How often |
|---|---|---|
| `cottagePlan()` | below 1 ms | every house |
| Geometry of the shell and the far model | 17–38 ms | every house |
| **`bakeJoints()` for the shell** | **1.6–3.0 s** | every house |
| Geometry of the inside | 4–5 ms | first look inside |
| **`bakeJoints()` for the inside** | **0.9–1.25 s** | first look inside |
| Ground of the showroom, `dressMeadow()` | 0.26–0.32 s | new outline, showroom only |
| **`buildingMaterials()`** | **6.0 s** | once |
| Shingles painted again when `roof-shingles.webp` arrives | 0.7 s | once |

Building the shell with its shade, by house (Node, three runs each, the first of them slightly slower):

| House | Triangles | Shell | Inside |
|---|---|---|---|
| Seed 8 | 7,600 | 1.6–1.7 s | 0.9 s |
| Seed 1, shingles, one storey | 8,446 | 1.7–1.8 s | 1.0–1.1 s |
| Seed 2 | 8,490 | 1.9 s | 1.2 s |
| Seed 1 in timber | 9,000 | 2.4 s | 1.1–1.2 s |
| Seed 718, thatch, two storeys | 10,980 | 2.4 s | 0.9 s |
| Seed 718 in timber | 11,630 | 3.0 s | 1.0–1.2 s |

### Inside the baking

About 80% of it is `open()`, which tests rays against triangles. The rest is spread over `nearest()` (5%), `soften()` (4%) and small things.

| | Seed 1, shell | Seed 718 in timber, shell | Seed 1, inside |
|---|---|---|---|
| Faces with a patch on the map | 2,174 | 2,964 | 757 |
| Texels of the patches | 484,000 | 745,000 | 231,000 |
| Points that send rays, both channels | 339,000 | 498,000 | 247,000 |
| of these for the second channel | 28% | 22% | 46% |
| Triangles looked at per point | 94 | 115 | 82 |
| Triangles that get all 24 rays, per point | 22 | 28 | 20 |

### Inside the shared textures

In the browser: the sheet 4.8 s, straw 0.55 s, iron 0.3 s, both normal maps 0.3 s, ivy 0.01 s. On the sheet the stone wall takes about 1 s, the shingles 0.85 s, the plaster inside 0.8 s, the plaster outside 0.4 s and the chimney 0.3 s. These five are estimates: each kind was painted alone, less the time that every such run needs anyway.

## What was tried

Tried on copies of `joints.js`, outside the repository. Every variant got the same recorded input, and its map was compared with the original byte by byte. Best of two runs, one thread:

| Variant | Seed 1: shell, inside | Seed 718 in timber: shell, inside | The map |
|---|---|---|---|
| As it is | 1.69 s, 1.08 s | 2.85 s, 1.02 s | |
| **One pass for both channels** | 1.41 s, 0.78 s | 2.55 s, 0.78 s | the same, but for 2 bytes that differ by 1 |
| One pass, 16 rays instead of 24 | 1.17 s, 0.62 s | 2.02 s, 0.62 s | differs by 1.4 to 2.6 of 255 on average, by up to 221 in single places |
| One pass, a point every 5 cm instead of 3.6 | 0.94 s, 0.49 s | 1.71 s, 0.49 s | coarser, not compared |
| One pass, both of these | 0.81 s, 0.40 s | 1.41 s, 0.42 s | coarser, not compared |

- **More threads.** One pass over the shell of seed 718 in timber, with the faces shared out: 2.76 s on one thread, 1.49 s on two, 1.01 s on four. The container has four cores.
- **No gain: a shorter list of neighbours.** Sorting out for every block of 4 by 4 points which triangles are near took as long as it saved. Rays cost the time, not the list.
- **No gain to expect: fewer triangles in the plan or simpler geometry code.** All of that takes 20 to 40 ms.

Nobody has looked at pictures of the coarser variants yet.

## Moving work to the graphics card

Looked into on 24 December 2026, not built or tried. The shares come from profiles; every time for a graphics card is an estimate.

| What | Now | Suits the card | Effort |
|---|---|---|---|
| **Shade between parts** | 1.6–3 s for a house, about 1 s more inside | **very well** | medium |
| Filters of the sheet: `gather()`, `occlude()`, `smooth()` | about 15% of the painting, 0.7 s | yes | small |
| Normal maps | 0.3 s | yes | small |
| Painting stone, wood and plaster | about 4 s, once | possible | large |
| Straw and ivy | 0.55 s | no, they are drawn on a canvas | |
| Plan and geometry | 20–40 ms | not worth it | |

### The shade in a shader

Every point of the map does the same work and needs no other point. In WebGL2:

1. The processor finds faces and neighbours and lays out the map, as now. That is about 0.1 s by the profile.
2. The triangles and the lists of neighbours go into textures.
3. A shader sends the rays and writes both channels in one pass.
4. A few more passes do what `soften()` does. They must stay inside each patch, and mark buried points, which have no value of their own in a map of bytes.
5. The material uses the finished texture as it is. Nothing is read back.

The largest house needs up to 500 million tests of a ray against a triangle. The estimate is tens of milliseconds on a separate card and up to hundreds on a built-in one, so a house would stop the page for 0.1 to 0.2 s.

- **Long passes** can freeze the screen or lose the WebGL context on a weak card. Share the patches out over several frames.
- **After a lost context** the map has to be baked again, because a render target does not come back by itself.
- **Cards round differently,** so compare pictures and not bytes.

### Fallback without a graphics card

The owner requires that houses also work where no graphics card is found. The look must stay the same: the fallback is slower, not simpler. Both ways use the same faces, neighbours, layout and ray directions, and give the material a map of the same form, so the rest of the generator does not know which one ran.

| Order | Way | Used when |
|---|---|---|
| 1 | Shader | a real card is found and the shader works |
| 2 | `bakeJoints()` in a worker | no card is found, or the shader failed |
| 3 | `bakeJoints()` on the page, as now | the worker cannot start |

Choose once for each renderer, and go down one step at any failure:

- **WebGL draws by software.** `WEBGL_debug_renderer_info` names the renderer: SwiftShader, llvmpipe, softpipe or Microsoft Basic Render Driver. A trial context with `failIfMajorPerformanceCaveat` that is refused says the same.
- **The name is hidden or unknown.** Do not take that for a missing card. Try the shader with a small first portion and measure it; if it is too slow, go on with the worker.
- **The shader does not compile, the render target is incomplete, or the textures are larger than the card allows.**
- **The context is lost while baking.** Use the worker for the rest of the session.

The house stands without this shade until its map is ready, and gets it then, in all three ways. A map that arrives after its house was disposed of is thrown away. If WebGL is missing altogether nothing can be drawn, and the page reports that already.

To test it, a switch in the address should force each way, such as `shade=gpu`, `shade=worker` and `shade=page`. The container has no card, so it takes the second way by itself; the first needs the PC.

### Leave as it is

- **The painting of the sheet.** Its noise comes from a table and could be repeated exactly in a shader, but nearly all painters would have to be written again, and their look is approved. Storing the finished sheet saves more for less work.
- **WebGPU.** The game draws with WebGL, so results would have to be passed between the two.
- **Shade worked out in every frame (SSAO).** It needs no baking, but costs time in every frame and changes the look.

## Suggested steps

Nothing here is decided or built.

Start with a trial of [the shade in a shader](#the-shade-in-a-shader) and compare its time and picture with today's on the PC. The worker of step 1 is needed either way, as the [fallback](#fallback-without-a-graphics-card). If the shader does not pay off, the worker is the only way.

1. **Bake in a worker.** The page would stop for about 40 ms instead of 2 to 3 seconds, and the shade would appear a little after the house. The worker can bake the inside right after the shell, so the door opens without a pause. `joints.js` first has to stop importing its vector functions from `kit.js`: that file imports `three` by its bare name, and import maps do not work in workers.
2. **One pass for both channels.** 10 to 17% faster outside, about 25% inside, and the look stays.
3. **Several workers.** Faces do not depend on each other, so they can be shared out.
4. **Do not paint the shared textures in every session.** Keep them in the browser after the first time, or store them as files made by the same painters. Alpha on the sheet marks wood (`grained` in `textures.js`), so a file format must keep it exactly. Waiting for `roof-shingles.webp` before painting saves the 0.7 s of painting the shingles twice.
5. **Only if that is not enough: a coarser map.** This changes the look, so compare pictures first.

If the campaign has fixed villages, their maps can also be stored: one takes 0.8 to 1.6 MB before compression, plus 0.5 MB for the inside.

## Found on the way

Both concern the showroom, where only one house stands at a time.

- **The ivy slider bakes all the shade again** (1.9 s), although ivy takes no part in it.
- **The shader of the house is linked again at every rebuild.** `dispose()` frees the last material that uses it, so WebGL drops the program. Keeping one such material alive would avoid that. What it costs on a real graphics card is not known. *Another cottage* links 14 programs, because the ground is made anew as well; a change of the ivy links the one of the house and one to four others.

## How it was measured

- **Machine.** Four virtual cores of an Intel Xeon at 2.3 GHz, Node 22.24 and Chrome for Testing 159. WebGL ran on the processor (SwiftShader), so **nothing here says how fast drawing, uploading textures or compiling shaders is.**
- **Stages in Node.** `buildCottage()` was called with empty materials, which leaves the baking out, and again with a stand-in for `materials.jointed`, which switches it on. `swing(.5)` opens the door and builds the inside. Six houses, three rounds. A `module.register` hook resolves `three` to `vendor/three.module.min.js`.
- **Whole path in the browser.** The showroom was served with timers round each stage, put in by the server and not in the files. Playwright changed the seed and the ivy as a user would. The seeds in the browser had one storey and shingles, so 718 is faster there than in the table above.
- **Inside the baking.** Counters in a copy of `joints.js`, and a profile by `node --cpu-prof` of seed 718 with thatch.
- **Variants.** The input of `bakeJoints()` was recorded once for each house and given to every copy.
- **Shaders.** `linkProgram` was wrapped to list every program that is linked after a change of the ivy.

## Measuring on a PC

Use a desktop Chrome or Edge. Run `npm run dev` and open:

`http://localhost:8080/vfx-showroom.html?biome=meadow&effect=cottage&house=718-thatch-50-45-60-2`

First open `chrome://gpu` and check that WebGL is hardware accelerated and names the right card; a laptop may use the slow one. Plug a laptop in. Close other tabs, and take every number three times. The snippets go into the console of the page (F12) and need no change to the code. They were tried in the container, except that it has no timer for the graphics card, so the third ran there with a stand-in.

### 1. Work of the processor

Compare with [Where the time goes](#where-the-time-goes). It takes about 45 seconds in the container, and the page stands still meanwhile.

```js
{
  const at = '/js/render/buildings/', [{cottagePlan},{buildCottage},{paintSheet}] = await Promise.all(['plan.js','cottage.js','textures.js'].map(f=>import(at+f)));
  const time = f=>{ const t = performance.now(), v = f(); return [Math.round(performance.now()-t),v]; }, rows = [];
  const baked = {jointed:()=>({dispose() {}})}; // switches the baking on without a graphics card
  const houses = {'1 stone':{seed:1,roof:'shingle',storeys:1}, '718 thatch':{seed:718,roof:'thatch',storeys:2}, '718 timber':{seed:718,roof:'thatch',storeys:2,skin:'timber'}};
  for (let round=1;round<=3;round++) for (const [house,choice] of Object.entries(houses)) {
    const plan = cottagePlan(choice), [geometry] = time(()=>buildCottage(plan,{})), [shell,model] = time(()=>buildCottage(plan,baked)), [inside] = time(()=>model.swing(.5));
    rows.push({house,round,geometry,'shell with shade':shell,'inside with shade':inside});
  }
  console.table(rows);
  console.log('shared sheet, ms:',time(()=>paintSheet())[0]);
}
```

### 2. Shaders and textures

This adds up the time that calls to WebGL hold up the page. Run it once, press *Another cottage*, wait for the house, then enter `glTimes()`.

```js
{
  const gl = WebGL2RenderingContext.prototype;
  let calls = {};
  for (const id of ['compileShader','linkProgram','getProgramParameter','getProgramInfoLog','getShaderInfoLog','texImage2D','texSubImage2D','generateMipmap','bufferData']) {
    const real = gl[id];
    gl[id] = function(...args) { const t = performance.now(); try { return real.apply(this,args); } finally { const c = calls[id] ||= {calls:0,ms:0}; c.calls++; c.ms += performance.now()-t; } };
  }
  window.glTimes = ()=>{ console.table(calls); calls = {}; };
}
```

A compiler works in the background, and the page waits for it in `getProgramParameter` or `getProgramInfoLog`. Chrome also keeps compiled shaders on disk. For the time of a first visit start it with `--disable-gpu-shader-disk-cache` and a fresh `--user-data-dir`. The textures are uploaded with the first house, before the snippet can run, so read them from a recording of the *Performance* panel that starts with a reload.

### 3. Drawing

The counter at the lower left (F3 hides it) shows the frame time, but never less than the screen allows, such as 16.7 ms at 60 Hz. This gives the time of the graphics card itself, as the middle of 120 frames:

```js
{
  const gl = document.querySelector('#view canvas').getContext('webgl2'), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!ext) console.log('This browser has no timer for the graphics card.');
  else {
    const open = [], times = [];
    let running = false, left = 120;
    const next = ()=>{
      if (running) gl.endQuery(ext.TIME_ELAPSED_EXT);
      running = left-->0;
      if (running) { const q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT,q); open.push(q); }
      while (open.length && gl.getQueryParameter(open[0],gl.QUERY_RESULT_AVAILABLE)) { const q = open.shift(); if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) times.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6); gl.deleteQuery(q); }
      if (running || open.length) requestAnimationFrame(next);
      else { times.sort((a,b)=>a-b); console.log(`graphics card: ${times[times.length>>1]?.toFixed(2)} ms, slowest ${times.at(-1)?.toFixed(2)} ms, ${times.length} frames`); }
    };
    requestAnimationFrame(next);
  }
}
```

A card slows itself down when it has little to do, so compare views taken one after the other rather than single numbers. Keep the size of the window, and take:

- the whole house, then the same view with *Show the distant model*: the difference is the price of the detailed house;
- a stone wall as close as the zoom allows, for the carved joints (up to 21 texture reads per pixel);
- beams close by, with `-skin.timber` at the end of the address, for the round edges.

### 4. Results

| | Container | PC |
|---|---|---|
| Processor, graphics card, browser | Xeon 2.3 GHz, none, Chrome 159 | |
| Seed 1: shell, inside | 1.7 s, 1.1 s | |
| Seed 718 thatch: shell, inside | 2.4 s, 0.9 s | |
| Seed 718 timber: shell, inside | 3.0 s, 1.0–1.2 s | |
| Shared sheet | 4.8 s | |
| Shaders after *Another cottage* | 0.5 s for 14 programs, by SwiftShader | |
| Drawing: whole house, distant model | not measurable | |
| Drawing: stone close by, beams close by | not measurable | |

**Reading the results.** Steps 1 to 4 above help on every machine. The PC shows how much they matter there, and whether shaders and drawing, which nobody has measured, cost more than the baking.
