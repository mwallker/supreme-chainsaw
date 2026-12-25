// Small material helpers shared by every render module.
import * as THREE from 'three';

const matCache = new Map();
export function lam(color, o = {}) {
  const k = color + JSON.stringify(o);
  let m = matCache.get(k);
  if (!m) matCache.set(k, (m = new THREE.MeshLambertMaterial({ color, ...o })));
  return m;
}
export const basic = (color, o = {}) => new THREE.MeshBasicMaterial({ color, ...o });
