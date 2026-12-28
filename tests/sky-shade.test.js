// The baked shade of the sky: its directions add up to an even sky, and every kind of material still finds the places in the shader that it changes.
import assert from 'node:assert/strict';
import { register } from 'node:module';

// The browser resolves "three" through an import map; do the same here.
const three = new URL('../vendor/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(
  `export const resolve = (s, c, next) => s === 'three' ? { url: ${JSON.stringify(three)}, shortCircuit: true } : next(s, c);`));
const THREE = await import('three');
const { barkSpan, seesSky, skyDirections, skySides } = await import('../js/render/vfx/sky-shade.js');
const { SKY_WAY } = await import('../js/render/enums.js');
const { WIDE, layout } = await import('../js/render/trees/atlas.js');

for (const count of [32, 64]) {
  const ways = skyDirections(count), sums = ways.map(skySides).reduce((all, s) => all.map((v, k) => v + s[k]));
  assert.equal(ways.length, count);
  for (const [x, y, z] of ways) { assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-9); assert.ok(y > .33, `a direction only ${y} above the ground`); }
  const even = sums.reduce((a, b) => a + b) / 4;
  for (const v of sums) assert.ok(Math.abs(v / even - 1) < .05, `one side of the sky counts ${v} and all of them ${even} on average`);

  // A long wall hides half of the sky from the ground at its foot, and nothing from itself: what `most` of the shader stands for.
  const seen = (side, faces) => ways.reduce((n, way) => n + (way[0] * faces[0] + way[2] * faces[1] > 0 ? skySides(way)[side] : 0), 0) / sums[side];
  for (let turn = 0; turn < Math.PI / 2; turn += .2) {
    const faces = [Math.cos(turn), Math.sin(turn)];
    for (const side of [0, 1]) assert.ok(Math.abs(seen(side, faces) - (.5 + .3 * faces[side])) < .08, `side ${side} of a wall turned by ${turn.toFixed(1)}: ${seen(side, faces).toFixed(2)}`);
  }
}

const sky = { uniforms: { skyStrength: { value: 0 } } }, keys = new Set();
for (const way of Object.values(SKY_WAY)) {
  const material = new THREE.MeshLambertMaterial(), { vertexShader, fragmentShader } = THREE.ShaderLib.lambert, shader = { uniforms: {}, vertexShader, fragmentShader };
  let before = null;
  material.onBeforeCompile = function () { before = this; };
  assert.equal(seesSky(material, sky, way), material);
  const copy = material.clone();
  copy.onBeforeCompile = material.onBeforeCompile;
  copy.onBeforeCompile(shader);
  assert.equal(before, copy, 'a copy keeps its own state');
  assert.equal(shader.uniforms.skyStrength, sky.uniforms.skyStrength, 'the uniforms are shared');
  assert.match(shader.fragmentShader, /reflectedLight\.indirectDiffuse \*=/, way);
  // Only the patch at the foot of a trunk takes some of the sun, from the ground and from what grows there.
  const sun = shader.fragmentShader.match(/reflectedLight\.directDiffuse \*= [^;]+/g) || [];
  assert.deepEqual(sun, { [SKY_WAY.GROUND]: ['reflectedLight.directDiffuse *= foot'], [SKY_WAY.PLANT]: ['reflectedLight.directDiffuse *= skyLeft.a'], [SKY_WAY.TREE]: ['reflectedLight.directDiffuse *= skyLeft.a'] }[way] || [], `${way}: sun and fires stay as bright as they are`);
  assert.match(shader.vertexShader, /sky(At|Left) =/, way);
  keys.add(material.customProgramCacheKey());
}
assert.equal(keys.size, Object.keys(SKY_WAY).length, 'each kind has a shader of its own');
const plain = new THREE.MeshLambertMaterial(), key = plain.customProgramCacheKey();
assert.equal(seesSky(plain, null).customProgramCacheKey(), key, 'without a sky a material stays as it is');

// The bake tells wood, which hides the sky fully, from leaves by the column of the bark on the sheet.
const [from, to] = barkSpan();
for (const [id, { x, w }] of Object.entries(layout)) if (id !== 'bark') assert.ok((x + w) / WIDE < from - 1e-3 || x / WIDE > to + 1e-3, `${id} lies in the column of the bark`);
console.log('Sky shade checks passed');
