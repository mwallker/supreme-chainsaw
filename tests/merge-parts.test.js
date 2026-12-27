// Models are baked into few meshes, and look the same: the same corners with the same colours, the same size and lights.
import assert from 'node:assert/strict';
import { register } from 'node:module';

const three = new URL('../vendor/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(
  `export const resolve = (s, c, next) => s === 'three' ? { url: ${JSON.stringify(three)}, shortCircuit: true } : next(s, c);`));
const THREE = await import('three');
const { mergeParts } = await import('../js/render/models/merge-parts.js');
const { CREATURES, buildCreature } = await import('../js/render/models/creatures.js');
const { PROPS, buildObject } = await import('../js/render/models/objects.js');
const { NOT_READY } = await import('../js/render/status.js');
const { lam, basic } = await import('../js/render/materials.js');

/** Every corner of every triangle for each way of being drawn: its place, its normal and its colour, nine numbers, in the order of the parts. */
function corners(group) {
  const ways = {}, p = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color(), turn = new THREE.Matrix3();
  for (const part of group.children) {
    if (!part.isMesh) continue;
    part.updateMatrix();
    turn.getNormalMatrix(part.matrix);
    const { material: m } = part, shape = m.flatShading && part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    if (m.flatShading) shape.computeVertexNormals();
    const { position, normal, color } = shape.attributes, total = (shape.index || position).count, list = ways[[m.type, m.side, m.transparent, part.castShadow]] ||= [];
    for (let i = 0; i < total; i++) {
      const k = shape.index ? shape.index.array[i] : i;
      p.fromBufferAttribute(position, k).applyMatrix4(part.matrix); n.fromBufferAttribute(normal, k).applyMatrix3(turn).normalize();
      if (m.vertexColors) c.fromBufferAttribute(color, k); else c.copy(m.color);
      list.push(p.x, p.y, p.z, n.x, n.y, n.z, c.r, c.g, c.b);
    }
  }
  return ways;
}
function same(name, a, b) {
  assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), `${name}: the ways it is drawn`);
  for (const way of Object.keys(b)) {
    assert.equal(a[way].length, b[way].length, `${name}: as many triangles`);
    assert.ok(a[way].every((v, i) => Math.abs(v - b[way][i]) < 1e-5), `${name}: corners, normals and colours`);
  }
}
const kinds = (group) => group.children.reduce((n, o) => {
  const kind = o.isMesh ? 'Mesh' : o.type;
  n[kind] = (n[kind] || 0) + 1;
  return n;
}, {});

// The builders by themselves give the parts, and buildCreature() and buildObject() the finished model.
const models = [], off = (id) => ({ eq: { offhand: { id } } });
for (const key of Object.keys(CREATURES)) {
  const [kind, id] = key.split(':'), base = { x: 3, y: 4, color: '#3a7fae', ...(kind === 'player' ? { kind, cls: id } : kind === 'npc' ? { kind, type: id === 'villager' ? 'merchant' : id } : { kind: 'enemy', type: id }) };
  for (const more of kind === 'player' ? [{}, ...['wooden_shield', 'iron_shield', 'torch', 'lit_torch'].map(off)] : [{}]) {
    const e = { ...base, ...more }, parts = new THREE.Group();
    CREATURES[key](e, { inner: parts });
    const model = buildCreature(e);
    // Articulated models keep the skinned meshes one level below the status pose.
    // Count those meshes and compare their bind poses with the same limits.
    const rig = (group) => group.children.find(child => child.children.some(o => o.isSkinnedMesh));
    if (rig(parts)) {
      const first = rig(parts).children.find(o => o.isSkinnedMesh);
      const second = rig(model.inner).children.find(o => o.isSkinnedMesh);
      assert.notEqual(first.skeleton, second.skeleton);
      assert.equal(first.geometry, second.geometry, 'the shape is there once for all people');
      assert.notEqual(first.skeleton.bones[0], second.skeleton.bones[0]);
    }
    models.push([`${key} ${more.eq?.offhand.id || ''}`, rig(parts) || parts, rig(model.inner) || model.inner]);
  }
}
for (const type of Object.keys(PROPS)) for (const more of [{}, { lit: true }, { locked: true }, { liquid: 'powder' }, { tk: 'frost' }, { items: [{ id: 'healing_potion' }] }]) for (const open of [false, true]) {
  const e = { kind: 'object', type, x: 3, y: 4, ...more }, climb = { h: 1.7, yaw: 0 }, parts = new THREE.Group();
  PROPS[type](parts, e, { open, climb });
  models.push([`${type} ${Object.keys(more)} ${open ? 'open' : ''}`, parts, buildObject(e, open, climb)]);
}
let before = 0, after = 0;
for (const [name, parts, model] of models) {
  same(name, corners(model), corners(parts));
  const was = kinds(parts), is = kinds(model), clear = parts.children.filter((o) => o.isMesh && o.material.transparent).length;
  before += was.Mesh; after += is.Mesh;
  assert.deepEqual({ ...is, Mesh: 0 }, { ...was, Mesh: 0 }, `${name}: lights and lines stay`);
  assert.equal(model.children.filter((o) => o.isMesh && o.material.transparent).length, clear, `${name}: so do see-through parts`);
  assert.ok(is.Mesh - clear <= 3, `${name} takes ${is.Mesh - clear} calls: plain lit parts, glowing ones and one other material should do`);
  const size = (group) => { group.position.set(0, 0, 0); group.rotation.set(0, 0, 0); return new THREE.Box3().setFromObject(group); }, a = size(parts), b = size(model);
  if (parts.scale.equals(model.scale)) assert.ok(a.min.distanceTo(b.min) + a.max.distanceTo(b.max) < 1e-5, `${name}: the size, which a shell of ice goes by`);
  // Another number of lights compiles every material of the world again. A model asks for a place in the renderer's pool with `glow` instead.
  model.traverse((o) => assert.ok(!o.isLight, `${name} has a light of its own`));
  model.traverse((o) => assert.ok(!o.isMesh || o.isSkinnedMesh || !o.material.vertexColors || !o.geometry.userData.shared, `${name}: its shape goes with it`));
}

// Both sides, clear and patterned materials keep their own mesh, a single part is not touched, and the shapes that parts share stay whole.
{
  const shape = new THREE.BoxGeometry(1, 1, 1), was = shape.attributes.position.array.slice(), group = new THREE.Group(), both = lam('#123456', { side: THREE.DoubleSide });
  const put = (material) => { const m = new THREE.Mesh(shape, material); m.position.x = group.children.length; group.add(m); return m; };
  const single = put(basic('#ff0000')), clear = [put(basic('#00ff00', { transparent: true })), put(basic('#00ff00', { transparent: true }))], fogless = put(basic('#0000ff', { fog: false }));
  put(lam('#111111')); put(lam('#222222', { flatShading: true })); put(both); put(both);
  mergeParts(group);
  assert.equal(group.children.length, 6);
  for (const kept of [single, ...clear, fogless]) assert.equal(kept.parent, group);
  assert.deepEqual(shape.attributes.position.array, was);
  assert.equal(group.children.filter((o) => o.material === both).length, 1);
}
// A model that was sent back is pink all over, in one call.
NOT_READY.add('creature:wolf');
const pink = buildCreature({ kind: 'enemy', type: 'wolf' }).inner;
NOT_READY.clear();
assert.equal(pink.children.length, 1); assert.equal(pink.children[0].material.color.getHexString(), 'ff00c8');
assert.equal(buildCreature({ kind: 'enemy', type: 'nobody' }).inner.children.length, 1);

console.log(`Merged models checks passed (${models.length} models, ${before} parts in ${after} meshes)`);
