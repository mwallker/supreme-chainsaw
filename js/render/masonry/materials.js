// The materials of walls and arcades: the ashlar, which repeats both ways, the sheet of dressed stones, and stained glass. Workers
// paint them once for each renderer (see paint/), and every wall shares them. Each is one draw call for all the masonry of a model.
import * as THREE from 'three';
import { SKY_WAY, SUN_WAY } from '../enums.js';
import { seesSky } from '../vfx/sky-shade.js';
import { workshop } from '../buildings/workshop.js';
import { perform } from './work.js';
import { BANDS, TILE } from './paint/ashlar.js';
import { UNIT } from './paint/limestone.js';
import { SIDE, pieces } from './paint/sheet.js';
import { masonryGlassGlow, masonryGlassHead, masonryJoint, masonryJointHead, masonryJointPass, masonryJointVertex, masonryOpenShade } from '../shaders/masonry.glsl.js';

/** What a face of the masonry is drawn with. */
export const SURFACE = Object.freeze({ ASHLAR: 'ashlar', DRESSED: 'dressed', GLASS: 'glass' });

/** One open texel: what a model sees before its joints are baked. */
function whiteTexel() {
  const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}
function texture(size, colorSpace, wrap) {
  const map = new THREE.DataTexture(new Uint8Array(size * size * 4), size, size);
  Object.assign(map, { colorSpace, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8 });
  if (wrap) map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}
/**
 * The materials for one renderer `r`: {materials, own, shop, glow, ready, dispose}. `ready` is a promise for the moment when they are
 * painted; `own()` makes those of one model, which can have the shade of its joints; `shop` also bakes that shade.
 * `way` can force where the work is done, see buildings/workshop.js.
 */
export function masonryMaterials(r, way) {
  const part = r.lowPower ? .5 : 1, wide = Math.round(TILE * UNIT * part), side = Math.round(SIDE * part);
  const maps = { ashlar: texture(wide, THREE.SRGBColorSpace, true), ashlarRelief: texture(wide, THREE.NoColorSpace, true), sheet: texture(side, THREE.SRGBColorSpace), sheetRelief: texture(side, THREE.NoColorSpace) };
  maps.sheet.image.data.fill(200); maps.sheetRelief.image.data.fill(128);
  const glow = { value: .55 }, open = whiteTexel();
  // Every model has its stone of its own, for the map of its joints; the shader is the same for all.
  const stone = (map, normalMap, key, joints) => {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, map, normalMap });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.joints = joints;
      shader.vertexShader = masonryJointVertex + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>' + masonryJointPass);
      shader.fragmentShader = masonryJointHead + shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>' + masonryJoint).replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + masonryOpenShade);
    };
    m.customProgramCacheKey = () => key;
    r.sunShade?.shade(m, SUN_WAY.HOUSE); seesSky(m, r.skyShade, SKY_WAY.SOLID);
    return m;
  };
  const stones = (joints) => ({ [SURFACE.ASHLAR]: stone(maps.ashlar, maps.ashlarRelief, 'masonry-ashlar', joints), [SURFACE.DRESSED]: stone(maps.sheet, maps.sheetRelief, 'masonry-dressed', joints) });
  const materials = stones({ value: open });
  // Glass lets the day through where its alpha says so: it shines a little by itself, the lead does not.
  const glass = materials[SURFACE.GLASS] = new THREE.MeshLambertMaterial({ vertexColors: true, map: maps.sheet, side: THREE.DoubleSide });
  glass.onBeforeCompile = (shader) => {
    shader.uniforms.glassGlow = glow;
    shader.fragmentShader = masonryGlassHead + shader.fragmentShader.replace('#include <emissivemap_fragment>', masonryGlassGlow);
  };
  glass.customProgramCacheKey = () => 'masonry-glass';
  r.sunShade?.shade(glass, SUN_WAY.HOUSE); seesSky(glass, r.skyShade, SKY_WAY.SOLID);
  /** The materials of one model: {materials, shade(map), dispose}. `shade` gives them the map of its joints, a texture of shade.js. */
  const own = () => {
    const joints = { value: open }, mine = { ...stones(joints), [SURFACE.GLASS]: glass };
    return { materials: mine, shade(map) { joints.value = map || open; }, dispose() { mine[SURFACE.ASHLAR].dispose(); mine[SURFACE.DRESSED].dispose(); } };
  };

  const shop = workshop(way, { thread: new URL('./work-thread.js', import.meta.url), act: perform, what: 'Walls' });
  const tasks = [...Array.from({ length: BANDS }, (_, band) => ({ band, size: wide })), ...pieces.map((piece) => ({ piece, size: side }))];
  const ready = shop.run(tasks).ready.then((done) => {
    if (!done) return false;
    for (const d of done) {
      const [color, relief, size] = d.band !== undefined ? [maps.ashlar, maps.ashlarRelief, wide] : [maps.sheet, maps.sheetRelief, side];
      const x = d.x || 0;
      for (let j = 0; j < d.h; j++) {
        const row = d.y + j;
        if (row < 0 || row >= size) continue;
        color.image.data.set(d.color.subarray(j * d.w * 4, (j * d.w + Math.min(d.w, size - x)) * 4), (row * size + x) * 4);
        relief.image.data.set(d.normal.subarray(j * d.w * 4, (j * d.w + Math.min(d.w, size - x)) * 4), (row * size + x) * 4);
      }
    }
    for (const t of Object.values(maps)) t.needsUpdate = true;
    return true;
  });
  return { materials, own, shop, glow, ready, dispose() { shop.dispose(); open.dispose(); for (const t of [...Object.values(maps), ...Object.values(materials)]) t.dispose(); } };
}
