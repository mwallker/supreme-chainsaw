// Levels of detail for what stands about a body: roots, thorns, a heap of mud. Every level is a list of triangles over the same corners, one behind
// the other in one index, so changing it only moves the part of the index that is drawn.
import * as THREE from 'three';
import { finest } from '../../detail.js';

const FROM = [150, 50], SLACK = 0.85; // pixels to a metre of a body of common size from which a level is used; it is left a little later than it is taken up

/** Gives a mesh its triangles: `levels` are lists of corners, the finest first. */
export function withLevels(mesh, levels) {
  const all = new Uint16Array(levels.reduce((n, list) => n + list.length, 0)), parts = [];
  if (mesh.geometry.attributes.position.count > 65535) throw new RangeError('Too many corners for a status');
  let from = 0;
  for (const list of levels) { all.set(list, from); parts.push([from, list.length]); from += list.length; }
  mesh.geometry.setIndex(new THREE.BufferAttribute(all, 1));
  mesh.geometry.setDrawRange(...parts[0]);
  mesh.userData.levels = parts;
  return mesh;
}

/** The level of detail for a size in pixels, when it `was` another one before. */
export function detailLevel(pixels, was = -1) {
  const level = FROM.findIndex((from, i) => pixels >= from * (i >= was && was >= 0 ? SLACK : 1));
  return level < 0 ? FROM.length : level;
}

/** Draws the mesh of a status in the detail that suits its size. */
export function showLevel(mesh, pixels) {
  const { levels, level } = mesh.userData;
  if (!levels) return;
  const now = Math.min(levels.length - 1, Math.max(finest, detailLevel(pixels, level)));
  if (now === level) return;
  mesh.userData.level = now;
  mesh.geometry.setDrawRange(...levels[now]);
}
