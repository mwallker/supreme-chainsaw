// Creatures and objects are put together from small parts, and each part would be a draw call of its own, and one more into the shadow
// map. Nothing moves a single part afterwards, so the finished model is baked into as few meshes as its materials allow.
import * as THREE from 'three';

// The colours of the parts become colours of the vertices. One material for all that is lit and one for all that glows by itself.
export const LIT = new THREE.MeshLambertMaterial({ vertexColors: true }), GLOWING = new THREE.MeshBasicMaterial({ vertexColors: true });
// A part goes into one of these if its material is a plain one: it differs from them in its colour, and in flat shading, which is baked.
const FREE = new Set(['uuid', 'name', 'version', 'color', 'flatShading', 'vertexColors', 'userData', '_listeners']);
const plain = (material) => {
  const model = material.isMeshLambertMaterial ? LIT : material.isMeshBasicMaterial ? GLOWING : null;
  if (!model || material.vertexColors) return null;
  const same = (a, b) => a === b || (a?.equals ? a.equals(b) : false);
  for (const key of Object.keys(material)) if (!FREE.has(key) && !same(material[key], model[key])) return null;
  return model;
};

/** Joins shapes: [{ geometry, matrix, color, flat }]. With `color`, a THREE.Color, the vertices get colours. */
function join(parts) {
  const shapes = parts.map(({ geometry, matrix, flat }) => {
    const shape = flat && geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (flat) shape.computeVertexNormals(); // each triangle has its own corners now, so they get its normal
    return shape.applyMatrix4(matrix);
  });
  const corners = shapes.reduce((n, s) => n + s.attributes.position.count, 0), ends = shapes.reduce((n, s) => n + (s.index || s.attributes.position).count, 0);
  const position = new Float32Array(corners * 3), normal = new Float32Array(corners * 3), index = new (corners > 65535 ? Uint32Array : Uint16Array)(ends);
  const color = parts[0].color && new Float32Array(corners * 3), box = new THREE.Box3();
  let at = 0, end = 0;
  shapes.forEach((shape, i) => {
    const { count } = shape.attributes.position;
    position.set(shape.attributes.position.array, at * 3);
    normal.set(shape.attributes.normal.array, at * 3);
    if (color) for (let k = 0; k < count; k++) parts[i].color.toArray(color, (at + k) * 3);
    if (shape.index) for (const k of shape.index.array) index[end++] = at + k; else for (let k = 0; k < count; k++) index[end++] = at + k;
    at += count;
    // The room that the parts took, each turned as a box: what is measured by it, such as a shell of ice, keeps its size.
    const { geometry, matrix } = parts[i];
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    box.union(geometry.boundingBox.clone().applyMatrix4(matrix));
  });
  const joined = new THREE.BufferGeometry();
  joined.setAttribute('position', new THREE.BufferAttribute(position, 3));
  joined.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  if (color) joined.setAttribute('color', new THREE.BufferAttribute(color, 3));
  joined.setIndex(new THREE.BufferAttribute(index, 1));
  joined.computeBoundingSphere();
  joined.boundingBox = box;
  return joined;
}

/**
 * Bakes the meshes right below `group` into one for all plain lit parts, one for all that glow, and one for each other solid material.
 * See-through parts stay as they are, for they are drawn from back to front, and so do lines and lights.
 */
export function mergeParts(group) {
  const sets = new Map();
  for (const part of group.children) {
    const { material, geometry } = part;
    if (!part.isMesh || part.children.length || Array.isArray(material) || material.transparent) continue;
    const shared = plain(material), key = `${(shared || material).uuid} ${part.castShadow} ${part.receiveShadow}`;
    if (!sets.has(key)) sets.set(key, { material: shared || material, first: part, parts: [] });
    part.updateMatrix();
    sets.get(key).parts.push({ part, geometry, matrix: part.matrix, color: shared && material.color, flat: shared && material.flatShading });
  }
  for (const { material, first, parts } of sets.values()) {
    if (parts.length < 2) continue;
    const mesh = new THREE.Mesh(join(parts), material);
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    group.remove(...parts.map(({ part }) => part)); // their shapes never got to the card, so there is nothing to free
    group.add(mesh);
  }
}
