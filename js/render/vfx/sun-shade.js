// The shadows of all that stands still: cliffs, large stones, houses and trees. None of it moves and neither does the sun (data/lighting.js), so
// they are baked into one map of the whole land instead of being drawn again whenever the camera moves. The map does not hold the shadow itself
// but how high that is what keeps the sun out of a place. So everything can look up in it whether it lies in the shade: the ground, the water,
// grass, houses, trees, and creatures that walk through it. gameplay/shade.js answers the same for the rules, without a browser.
//
// When something is built, felled or burnt down, all of it is drawn anew, in one frame. Creatures, objects and an open house still have live shadows.
import * as THREE from 'three';
import { SUN_WAY } from '../enums.js';
import { frameCost } from '../measure.js';
import { sunRayVertex, sunShadeHead, sunTopsFragment, sunTopsVertex } from '../shaders/sun-shade.glsl.js';
import { SUNBEAM } from '../shaders/sunbeam.glsl.js';

const DEEP = 2; // units added to heights, so that 0 in the map means that there is nothing. No ground lies deeper than that.
/** For each kind of surface how it keeps out of its own shade: how far it moves along its normal, and how much higher something has to be that shades it. */
const WAYS = {
  [SUN_WAY.LAND]: ['', .012],
  [SUN_WAY.STONE]: ['.012+.09*length(turned[0])', .012],
  [SUN_WAY.HOUSE]: ['.07', .03],
  [SUN_WAY.TREE]: ['.05', .14], // leaves near by are not those that were baked
};

export class SunShade {
  #target = null; #stale = true; #scene = new THREE.Scene(); #camera = new THREE.Camera(); #seen = new WeakSet(); #leaves = new Map(); #solid; #both; #plain;
  constructor(r) {
    this.r = r;
    this.none = new THREE.DataTexture(new Float32Array(1), 1, 1, THREE.RedFormat, THREE.FloatType);
    this.none.needsUpdate = true;
    /** Shared by all materials that look into the map. */
    this.uniforms = { sunTops: { value: this.none }, sunExtent: { value: new THREE.Vector2(1, 1) }, sunLean: { value: new THREE.Vector2() } };
    const { uniforms } = this;
    this.#plain = { extent: uniforms.sunExtent, lean: uniforms.sunLean, deep: { value: DEEP } }; // a point is found where the sunbeam through it meets the level of zero
    // Only the sides of a solid thing that lie in the shade are drawn, or its sunny side would shade itself. The map is a mirror image, so those are the front ones.
    this.#solid = this.#tops({ side: THREE.FrontSide });
    this.#both = this.#tops({ side: THREE.DoubleSide });
    /** What the last bake took: { things, ms }, where ms is the time of the script. */
    this.cost = null;
  }
  #tops(how) {
    return new THREE.ShaderMaterial({ vertexShader: sunTopsVertex, fragmentShader: sunTopsFragment, uniforms: this.#plain, depthTest: false, depthWrite: false, toneMapped: false,
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, ...how });
  }
  /** Another world has been built, under the sun of `r.rig`. */
  renew() {
    const { r, uniforms } = this, { NX, NZ, S } = r.lat, wide = Math.min(r.lowPower ? 2048 : 4096, r.gl.capabilities.maxTextureSize), { sun } = r.rig;
    uniforms.sunExtent.value.set((NX - 1) * S, (NZ - 1) * S);
    uniforms.sunLean.value.set(-sun.x / sun.y, -sun.z / sun.y);
    const high = Math.round(wide * (NZ - 1) / (NX - 1));
    if (this.#target?.width !== wide || this.#target.height !== high) {
      this.#target?.dispose();
      this.#target = new THREE.WebGLRenderTarget(wide, high, { format: THREE.RedFormat, type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapNearestFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
      uniforms.sunTops.value = this.#target.texture;
    }
    this.#render([], true);
    this.touch();
  }
  /** Something that stands still has come or gone. */
  touch() { this.#stale = true; }
  get busy() { return this.#stale; }
  /** Called for every frame, before the scene is drawn. */
  step() {
    if (!this.#stale || !this.#target) return;
    this.#stale = false;
    const from = frameCost.mark(), start = performance.now(), things = [], own = [];
    /** `solid` is a mesh whose shape is drawn as it stands, also when it is hidden or draws nothing itself. The matrices of `wood` are those of all its trees. */
    const add = (thing, material, matrices) => {
      const { geometry } = thing, { start: first, count } = geometry.drawRange, mesh = matrices ? new THREE.InstancedMesh(geometry, material, matrices.length / 16) : new THREE.Mesh(geometry, material);
      if (matrices) { mesh.instanceMatrix.array.set(matrices); own.push(mesh); }
      if (thing.matrixWorld) mesh.matrixWorld.copy(thing.matrixWorld);
      if (count !== Infinity) { mesh.onBeforeRender = () => geometry.setDrawRange(0, Infinity); mesh.onAfterRender = () => geometry.setDrawRange(first, count); }
      things.push(mesh);
    };
    this.r.eachSunCaster({
      solid: (mesh) => { mesh.updateWorldMatrix(true, false); add(mesh, this.#solid, mesh.isInstancedMesh ? mesh.instanceMatrix.array.subarray(0, mesh.count * 16) : null); },
      wood: (geometry, map, matrices) => { if (matrices.length) add({ geometry }, this.#leafy(map), matrices); },
      foot() {}, // the patch at the foot of a trunk belongs to the shade of the sky
    });
    this.#render(things, true);
    for (const mesh of own) mesh.dispose();
    this.r.land?.sunStones?.((meshes) => this.draw(meshes));
    this.cost = { things: things.length, ms: performance.now() - start };
    frameCost.did('Shadows of what stands still baked', from);
  }
  /** Draws the InstancedMeshes of stones into the map, over what is there. */
  draw(meshes) {
    const worn = meshes.map((m) => [m.material, m.frustumCulled, m.parent]);
    for (const m of meshes) m.material = this.#both;
    this.#render(meshes, false);
    meshes.forEach((m, i) => { [m.material, m.frustumCulled] = worn[i]; });
  }
  #render(meshes, clear) {
    const { gl } = this.r, before = gl.getRenderTarget(), auto = gl.autoClear, tint = gl.getClearColor(new THREE.Color()), alpha = gl.getClearAlpha();
    for (const m of meshes) { m.frustumCulled = false; m.name ||= 'Baked once/Shadows'; }
    this.#scene.matrixWorldAutoUpdate = false;
    this.#scene.children = meshes; // borrowed without a new parent
    gl.setRenderTarget(this.#target);
    if (clear) { gl.setClearColor(0, 0); gl.clear(true, false, false); gl.setClearColor(tint, alpha); }
    gl.autoClear = false;
    gl.render(this.#scene, this.#camera);
    gl.autoClear = auto;
    gl.setRenderTarget(before);
    this.#scene.children = [];
  }
  #leafy(map) {
    if (!this.#leaves.has(map)) {
      const m = this.#tops({ side: THREE.DoubleSide, defines: { LEAVES: 1 } });
      m.uniforms = { ...this.#plain, leaves: { value: map } };
      this.#leaves.set(map, m);
    }
    return this.#leaves.get(map);
  }

  /** Keeps the sun off a lit material where the map says so. `way` is one of SUN_WAY. */
  shade(material, way = SUN_WAY.LAND) {
    // A clone of a material that looks into the map already does so too, see `jointed` in buildings/textures.js.
    if (this.#seen.has(material) || material.customProgramCacheKey().includes('|sun-') || !(material.isMeshLambertMaterial || material.isMeshStandardMaterial || material.isMeshPhongMaterial)) return material;
    this.#seen.add(material);
    const { onBeforeCompile, customProgramCacheKey } = material, key = customProgramCacheKey.call(material), [away, above] = WAYS[way], { uniforms } = this;
    material.customProgramCacheKey = () => `${key}|sun-${way}`;
    material.onBeforeCompile = function(shader, gl) {
      onBeforeCompile.call(this, shader, gl);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = 'uniform vec2 sunLean; varying vec3 sunRay;\n' + shader.vertexShader.replace('#include <project_vertex>', sunRayVertex(away));
      shader.fragmentShader = sunShadeHead(DEEP, above) + shader.fragmentShader.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin);
      // Leaves take shadows softly: the material of the trees has a place for that.
      shader.fragmentShader = shader.fragmentShader.includes('/*sun shade*/') ? shader.fragmentShader.replace('/*sun shade*/', '*(1.-inSunShade())') : shader.fragmentShader.replace(SUNBEAM, `${SUNBEAM}\ndirectLight.color *= 1.-inSunShade();`);
    };
    return material;
  }
  /** Lets everything that is drawn in the group look into the map. */
  shadeAll(group) { group.traverse((o) => { if (o.isMesh) for (const m of [o.material].flat()) this.shade(m); }); }
  dispose() { this.#target?.dispose(); this.none.dispose(); for (const m of [this.#solid, this.#both, ...this.#leaves.values()]) m.dispose(); }
}
