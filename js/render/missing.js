// What anything without a proper render handler (or rejected in status.js) looks like: flat, unlit pink.
import * as THREE from 'three';

export const PINK = '#ff00c8';
export const missingMaterial = (o = {}) => new THREE.MeshBasicMaterial({ color: PINK, toneMapped: false, fog: false, ...o });
/** Shared instance for models. Never mutate it. */
export const MISSING = missingMaterial({ side: THREE.DoubleSide });

/** Repaints a built model. Lights are dimmed to pink too, so nothing keeps its old look. */
export function pinkOut(root) {
  root.traverse((o) => {
    if (o.isLight) o.color.set(PINK);
    else if (o.material) o.material = MISSING;
  });
}

const box = new THREE.BoxGeometry(0.5, 0.8, 0.5).translate(0, 0.4, 0);
const body = new THREE.CylinderGeometry(0.22, 0.26, 0.7, 10).translate(0, 0.35, 0);
const head = new THREE.SphereGeometry(0.18, 12, 10).translate(0, 0.9, 0);

export function missingProp(group) { group.add(new THREE.Mesh(box.clone(), MISSING)); }
export function missingCreature(record) {
  record.inner.add(new THREE.Mesh(body.clone(), MISSING), new THREE.Mesh(head.clone(), MISSING));
}
export const missingPropGeometry = () => box.clone();
