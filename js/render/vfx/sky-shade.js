// Ambient occlusion between the things of a world, baked once: a place between two houses sees less of the sky than an open meadow, so less of
// the light of the sky reaches it. Sun, fires and lamps are not dimmed. What the parts of one house do to each other is in buildings/joints.js.
//
// The sky is taken apart into some directions. For each of them all that stands in the way is drawn once into a map, and every place looks up
// in it whether that part of the sky is open. The sum is kept in two textures, which every material reads by its place in the world:
//   a grid of points through the air, with the sky to the four sides, for walls, trunks and rocks
//   a finer map of the ground, for the ground itself and what grows on it
// A few directions are done in a frame. When something was built or taken away, all of it is done again, and the old bake stays until then.
import * as THREE from 'three';
import { BIOME, SKY_WAY } from '../enums.js';
import { frameCost } from '../frame-cost.js';
import { WIDE, layout } from '../trees/atlas.js';
import { blockerFragment, blockerVertex, trunkFootFragment, trunkFootVertex, gridFillFragment, gridLayerFragment, gridRayFragment, groundMapFragment, groundRayFragment, skyHead, skyWay, wholeVertex } from '../shaders/sky-shade.glsl.js';

const CELL = .5;      // units between two points of the grid
const HEAD_ROOM = 9;  // units of the grid above the highest ground: a house of two storeys
const LOWEST = .34;   // sine of the lowest direction: what stands low in the sky gives little light and would need a very wide map
const CROWN = .6;     // how much of the light the leaves of a crown keep; its wood keeps all
const QUIET = 250;    // ms without a change before it is baked again: things often come together
const FADE = 600;     // ms in which the first bake of a world appears
const FOOT_DARK = .6;  // how much light the patch at the foot of a trunk takes, of the sun too: contact would not show in full sun otherwise
const footReach = thick => 3.2*thick+.9; // units from the middle of a trunk to the edge of its patch
/** Where the bark lies across the sheet of every species, in texture coordinates. Nothing else lies above or below it, so this tells wood from leaves. */
export const barkSpan = () => [layout.bark.x/WIDE,(layout.bark.x+layout.bark.w)/WIDE];

/** Directions of the sky as [x, y, z], closer together above, as a level place gets most of its light from there. */
export function skyDirections(count) {
  return Array.from({length:count},(_,i)=>{
    const flat = Math.sqrt((i+.5)/count*(1-LOWEST*LOWEST)), a = i*2.39996;
    return [flat*Math.cos(a),Math.sqrt(1-flat*flat),flat*Math.sin(a)];
  });
}
/** How much a direction counts for the sky to the east, south, west and north. These are the lobes that `skyBeside` puts together again. */
export const skySides = ([x,y,z]) => [x,z,-x,-z].map(v=>Math.max(0,.8*v+.6*y));

const white = (Kind,...size) => { const t = new Kind(new Uint8Array([255,255,255,255]),...size); t.needsUpdate = true; return t; };

export class SkyShade {
  #strength = 0; #allowed = false; #stale = false; #since = 0; #baked = false; #begun = 0; #run = null; #targets = null; #tools = null; #none; #ready = false; #warming = false;
  constructor(r) {
    this.r = r;
    this.#none = {grid:white(THREE.Data3DTexture,1,1,1), ground:white(THREE.DataTexture,1,1)};
    /** Shared by all materials that look into the bake. */
    this.uniforms = {skyGrid:{value:this.#none.grid}, skyGround:{value:this.#none.ground}, skyBox:{value:new THREE.Vector4(1,1,0,1)}, skyCell:{value:1}, skyStrength:{value:0}};
    /** What the last bake took: {directions, frames, ms}, where ms is the time of the script. */
    this.cost = null;
  }
  /** 0 is off, and nothing is baked. 1 is what the sky gives, and more is darker than that. */
  get strength() { return this.#strength; }
  set strength(value) {
    this.#strength = value;
    if (value>0 && !this.#baked && !this.#run) this.touch();
  }
  /** Whether a bake is due or under way. */
  get busy() { return this.#strength>0 && this.#allowed && this.#stale; }
  /** Whether it is baked for a biome: for all of them but the grey floor, on which effects are judged by themselves. */
  static serves(biome) { return !!biome && biome.id!==BIOME.EMPTY; }
  /** Another world has been built. */
  renew(biome) {
    this.#allowed = SkyShade.serves(biome);
    this.#baked = false;
    this.#neutral();
    this.#free();
    this.touch();
  }
  /** Something that stands still has come or gone. Also call it before the shape of such a thing is freed. */
  touch() {
    this.#stop();
    this.#stale = true;
    this.#since = performance.now();
  }
  /** Called for every frame, before the scene is drawn. */
  step() {
    const {uniforms, r} = this, now = performance.now();
    uniforms.skyStrength.value = this.#baked ? this.#strength*Math.min(1,(now-this.#begun)/FADE) : 0;
    if (!this.busy) return;
    if (!this.#run) {
      // Behind the loading screen: once everything stands.
      const waits = r.loading && !r.loading.done;
      if (!this.#ready) { this.#warm(); return; }
      if (waits ? r.loading.busy || r.loading.waits.some(w=>!w.settled) : now-this.#since<QUIET) return;
    }
    const from = frameCost.mark(), start = performance.now(), {gl} = r, target = gl.getRenderTarget(), auto = gl.autoClear;
    gl.autoClear = false;
    try {
      this.#run ||= this.#begin();
      for (let n=r.loading ? 16 : 4;n && this.#run.next<this.#run.ways.length;n--) this.#direction(this.#run.ways[this.#run.next++]);
      this.#run.frames++;
      const last = this.#run.next===this.#run.ways.length;
      if (last) this.#finish();
      this.#run.ms += performance.now()-start;
      if (last) {
        this.cost = {directions:this.#run.ways.length, frames:this.#run.frames, ms:this.#run.ms};
        this.#stop();
        this.#stale = false;
        if (!this.#baked) this.#begun = r.loading ? -Infinity : performance.now();
        this.#baked = true;
      }
    } finally {
      gl.setRenderTarget(target);
      gl.autoClear = auto;
    }
    frameCost.did('Shade of the sky baked',from);
  }
  dispose() { this.#stop(); this.#neutral(); this.#free(); for (const t of Object.values(this.#none)) t.dispose(); for (const m of Object.values(this.#tools?.materials || {})) m.dispose(); this.#tools?.leaves.dispose(); this.#tools?.foot.dispose(); this.#tools?.quad.geometry.dispose(); }

  #neutral() { Object.assign(this.uniforms.skyGrid,{value:this.#none.grid}); Object.assign(this.uniforms.skyGround,{value:this.#none.ground}); this.uniforms.skyStrength.value = 0; }
  #free() { for (const t of Object.values(this.#targets || {})) t.dispose(); this.#targets = null; }
  /** Gives up what is under way. The bake before it stays. */
  #stop() {
    if (!this.#run) return;
    for (const one of this.#run.scratch) one.dispose();
    this.#run = null;
  }

  /** Compiles the shaders of the bake in the background: they take the driver up to seconds the first time. */
  #warm() {
    if (this.#warming) return;
    this.#warming = true;
    const {materials,leaves,foot} = this.#toolbox(), {gl} = this.r, scene = new THREE.Scene(), shape = new THREE.PlaneGeometry(), target = new THREE.WebGLRenderTarget(1,1), before = gl.getRenderTarget();
    const some = [new THREE.InstancedMesh(shape,materials.solid,1),new THREE.InstancedMesh(shape,leaves,1),new THREE.InstancedMesh(shape,foot,1)];
    scene.add(...some,...Object.values(materials).map(m=>new THREE.Mesh(shape,m)));
    gl.setRenderTarget(target); // a shader for the canvas would be another one
    const warmed = this.r.warm(scene,scene);
    gl.setRenderTarget(before);
    warmed.then(()=>{ this.#ready = true; for (const m of some) m.dispose(); shape.dispose(); target.dispose(); });
  }

  #toolbox() {
    if (this.#tools) return this.#tools;
    const shared = {lean:{value:new THREE.Vector2()}, from:{value:new THREE.Vector2()}, span:{value:new THREE.Vector2()}, low:{value:0}, blockers:{value:null}, crown:{value:CROWN}, bark:{value:new THREE.Vector2(...barkSpan().map((v,k)=>v+(k ? 1e-3 : -1e-3)))},
      heights:{value:null}, extent:{value:new THREE.Vector2()}, size:{value:new THREE.Vector2()}, lattice:{value:new THREE.Vector2()}, part:{value:0}, parts:{value:new THREE.Vector4()},
      grid:{value:[1,1,1]}, across:{value:1}, cell:{value:CELL}, seen:{value:null}, feet:{value:null}, footDark:{value:FOOT_DARK}, layer:{value:0}, tall:{value:1}};
    const plain = {depthTest:false, depthWrite:false, toneMapped:false}, add = {...plain, blending:THREE.CustomBlending, blendSrc:THREE.OneFactor, blendDst:THREE.OneFactor};
    const highest = {...add, blendEquation:THREE.MaxEquation, side:THREE.DoubleSide, vertexShader:blockerVertex, fragmentShader:blockerFragment};
    const whole = (fragmentShader,how) => new THREE.ShaderMaterial({uniforms:shared, vertexShader:wholeVertex, fragmentShader, blending:THREE.NoBlending, ...how});
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2,2)), page = new THREE.Scene(), scene = new THREE.Scene();
    quad.frustumCulled = false;
    quad.name = 'Baked once/Shade of the sky';
    page.add(quad);
    scene.matrixWorldAutoUpdate = false;
    return this.#tools = {shared, quad, page, scene, camera:new THREE.Camera(), leaves:new THREE.ShaderMaterial({...highest, defines:{LEAVES:1}, uniforms:{...shared,leaves:{value:null}}}), foot:new THREE.ShaderMaterial({...highest, uniforms:shared, vertexShader:trunkFootVertex, fragmentShader:trunkFootFragment}),
      materials:{solid:new THREE.ShaderMaterial({uniforms:shared,...highest}), groundRay:whole(groundRayFragment,add), gridRay:whole(gridRayFragment,add), fill:whole(gridFillFragment,plain), layer:whole(gridLayerFragment,plain), ground:whole(groundMapFragment,plain)}};
  }
  /** Fills a target, or a layer of it, with one of the materials. */
  #draw(material,target,layer) {
    const {quad,page,camera} = this.#tools, {gl} = this.r;
    quad.material = material;
    gl.setRenderTarget(target,layer);
    gl.render(page,camera);
  }

  /** Collects what stands in the way and makes the maps for it. */
  #begin() {
    const {r} = this, {lat,lowPower} = r, {NX,NZ,S,h} = lat, tools = this.#toolbox(), {shared,materials} = tools, scratch = [];
    let least = Infinity, most = -Infinity;
    for (const y of h) { if (y<least) least = y; if (y>most) most = y; }
    const extent = [(NX-1)*S,(NZ-1)*S], limit = Math.min(256,r.gl.capabilities.max3DTextureSize || 256);
    const cell = Math.max(CELL*(lowPower ? 1.5 : 1),Math.max(...extent)/(limit-1)), low = least-cell;
    const grid = [Math.floor(extent[0]/cell)+2,Math.min(64,Math.ceil((most+HEAD_ROOM-low)/cell)+1),Math.floor(extent[1]/cell)+2].map(n=>Math.min(limit,n));
    const across = Math.ceil(Math.sqrt(grid[1]*grid[2]/grid[0])), high = low+(grid[1]-1)*cell;
    const target = (w,k,type,format,more) => new THREE.WebGLRenderTarget(w,k,{type,format,depthBuffer:false,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,...more});
    const keep = t => { scratch.push(t); return t; };

    const wide = lowPower ? 1024 : 2048, size = [wide,Math.round(wide*extent[1]/extent[0])], smooth = {minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter};
    const heights = keep(new THREE.DataTexture(Uint16Array.from(h,THREE.DataUtils.toHalfFloat),NX,NZ,THREE.RedFormat,THREE.HalfFloatType));
    Object.assign(heights,smooth).needsUpdate = true;
    const sheet = [grid[0]*across,grid[2]*Math.ceil(grid[1]/across)], half = THREE.HalfFloatType;
    const run = {next:0, frames:0, ms:0, scratch, grid, cell, low, high, extent, size, meshes:[],
      blockers:keep(target(lowPower ? 2048 : 4096,lowPower ? 2048 : 4096,half,THREE.RGFormat)),
      ground:keep(target(...size,half,THREE.RedFormat,smooth)), air:keep(target(...sheet,half,THREE.RGBAFormat)), spare:keep(target(...sheet,half,THREE.RGBAFormat)),
      feet:keep(target(wide/2,Math.round(size[1]/2),THREE.UnsignedByteType,THREE.RedFormat,smooth)), trunks:[]};
    const ways = skyDirections(lowPower ? 32 : 64), sums = ways.map(skySides).reduce((all,s)=>all.map((v,k)=>v+s[k]),[0,0,0,0]);
    run.ways = ways.map(way=>({way, part:1/ways.length, parts:skySides(way).map((v,k)=>v/sums[k])}));

    shared.low.value = low; shared.cell.value = cell; shared.grid.value = grid; shared.across.value = across; shared.tall.value = high-low;
    shared.heights.value = heights; shared.extent.value.set(...extent); shared.size.value.set(...size); shared.lattice.value.set(NX,NZ);

    // `solid` is a mesh whose shape is drawn as it stands, also when it is hidden or draws nothing itself. The matrices of `wood` are those of all its trees.
    const block = (mesh,geometry,material) => {
      const {start,count} = geometry.drawRange;
      mesh.frustumCulled = mesh.matrixAutoUpdate = false;
      mesh.name = 'Baked once/Shade of the sky';
      if (count!==Infinity) { mesh.onBeforeRender = ()=>geometry.setDrawRange(0,Infinity); mesh.onAfterRender = ()=>geometry.setDrawRange(start,count); }
      mesh.material = material;
      run.meshes.push(mesh);
    };
    r.eachBlocker({
      solid(from) {
        from.updateWorldMatrix(true,false);
        const mesh = from.isInstancedMesh ? keep(new THREE.InstancedMesh(from.geometry,null,from.count)) : new THREE.Mesh(from.geometry);
        if (from.isInstancedMesh) mesh.instanceMatrix.array.set(from.instanceMatrix.array.subarray(0,from.count*16));
        mesh.matrixWorld.copy(from.matrixWorld);
        block(mesh,from.geometry,materials.solid);
      },
      wood(geometry,map,matrices) {
        if (!matrices.length) return;
        const mesh = keep(new THREE.InstancedMesh(geometry,null,matrices.length/16)), leaves = tools.leaves.clone();
        leaves.uniforms = {...shared,leaves:{value:map}};
        mesh.instanceMatrix.array.set(matrices);
        keep(leaves);
        block(mesh,geometry,leaves);
      },
      foot(x,z,thick) { run.trunks.push([x,z,thick]); },
    });
    for (const t of [run.ground,run.air]) this.#clear(t);
    return run;
  }
  /** Black is a clear map: no place lies lower than 0 in it. */
  #clear(target) {
    const {gl} = this.r, before = gl.getClearColor(new THREE.Color()), alpha = gl.getClearAlpha();
    gl.setRenderTarget(target);
    gl.setClearColor(0,0);
    gl.clear(true,false,false);
    gl.setClearColor(before,alpha);
  }
  #direction({way:[x,y,z],part,parts}) {
    const {shared,scene,camera,materials} = this.#tools, {blockers,ground,air,extent,low,high,meshes} = this.#run, {gl} = this.r;
    const lean = [x/y,z/y], ends = k=>[0,extent[k]].flatMap(v=>[v-lean[k]*low,v-lean[k]*high]), from = [0,1].map(k=>Math.min(...ends(k))), to = [0,1].map(k=>Math.max(...ends(k)));
    shared.lean.value.set(...lean); shared.from.value.set(...from); shared.span.value.set(to[0]-from[0],to[1]-from[1]);
    shared.part.value = part; shared.parts.value.set(...parts);
    this.#clear(blockers);
    scene.children = meshes; // borrowed without a new parent
    gl.setRenderTarget(blockers);
    gl.render(scene,camera);
    scene.children = [];
    shared.blockers.value = blockers.texture;
    this.#draw(materials.groundRay,ground);
    this.#draw(materials.gridRay,air);
    shared.blockers.value = null;
  }
  /** Draws the patches at the feet of all trunks. Where two meet, the darker one counts. */
  #drawFeet() {
    const {feet,trunks} = this.#run, {foot,quad,scene,camera} = this.#tools, {gl} = this.r;
    this.#clear(feet);
    if (!trunks.length) return;
    const mesh = new THREE.InstancedMesh(quad.geometry,foot,trunks.length), matrix = new THREE.Matrix4();
    trunks.forEach(([x,z,thick],i)=>{ const reach = footReach(thick); mesh.setMatrixAt(i,matrix.makeScale(reach,reach,thick/reach).setPosition(x,z,0)); });
    mesh.frustumCulled = false;
    mesh.name = 'Baked once/Shade of the sky';
    scene.children = [mesh];
    gl.setRenderTarget(feet);
    gl.render(scene,camera);
    scene.children = [];
    mesh.dispose();
  }
  /** Puts the sums into the textures that the materials read. */
  #finish() {
    const {shared,materials} = this.#tools, {ground,air,spare,feet,grid,size,cell,low,high,extent} = this.#run, {uniforms} = this;
    shared.seen.value = air.texture; this.#draw(materials.fill,spare);
    shared.seen.value = spare.texture; this.#draw(materials.fill,air);
    const [nx,ny,nz] = grid, old = this.#targets;
    if (old?.grid.width!==nx || old.grid.height!==nz || old.grid.depth!==ny || old.ground.width!==size[0] || old.ground.height!==size[1]) {
      this.#free();
      // The layers of the texture lie on each other from the ground up, so its second and third axes are z and y of the world.
      const layers = new THREE.WebGL3DRenderTarget(nx,nz,ny,{depthBuffer:false});
      Object.assign(layers.texture,{format:THREE.RGBAFormat,type:THREE.UnsignedByteType,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter});
      this.#targets = {grid:layers, ground:new THREE.WebGLRenderTarget(...size,{format:THREE.RGBAFormat,depthBuffer:false,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter,magFilter:THREE.LinearFilter})};
    }
    shared.seen.value = air.texture;
    for (let layer=0;layer<ny;layer++) { shared.layer.value = layer; this.#draw(materials.layer,this.#targets.grid,layer); }
    this.#drawFeet();
    shared.seen.value = ground.texture; shared.feet.value = feet.texture;
    this.#draw(materials.ground,this.#targets.ground);
    shared.seen.value = shared.feet.value = null;
    uniforms.skyGrid.value = this.#targets.grid.texture; uniforms.skyGround.value = this.#targets.ground.texture;
    uniforms.skyBox.value.set(...extent,low,high-low); uniforms.skyCell.value = cell;
  }
}

/** Lets a material look into the bake of `sky`, a SkyShade. `way` is one of SKY_WAY. Call it after everything else that changes the shader. */
export function seesSky(material, sky, way = SKY_WAY.SOLID) {
  if (!sky) return material;
  const {head,vertexLooks,vertex,fragment} = skyWay(way), {onBeforeCompile,customProgramCacheKey} = material;
  const key = customProgramCacheKey.call(material); // of the shader as it was: the usual one is made from the function
  material.onBeforeCompile = function(shader,gl) {
    onBeforeCompile.call(this,shader,gl);
    Object.assign(shader.uniforms,sky.uniforms);
    shader.vertexShader = head+(vertexLooks ? skyHead : '')+shader.vertexShader.replace('#include <fog_vertex>','#include <fog_vertex>\n'+vertex);
    shader.fragmentShader = head+(vertexLooks ? '' : skyHead)+shader.fragmentShader.replace('#include <aomap_fragment>','#include <aomap_fragment>\n'+fragment);
  };
  material.customProgramCacheKey = ()=>`${key}|sky-${way}`;
  return material;
}
