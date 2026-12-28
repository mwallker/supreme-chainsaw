// Every creature model. A creature without a builder here is drawn as a pink placeholder (see missing.js).
import * as THREE from 'three';
import { KIND, NPC } from '../../data/enums.js';
import { lam, basic } from '../materials.js';
import { missingCreature, pinkOut } from '../missing.js';
import { isReady } from '../status.js';
import { buildDummy } from '../vfx/training-dummy.js';
import { mergeParts } from './merge-parts.js';

const horn = new THREE.ConeGeometry(0.05, 0.22, 6);
horn.userData.shared = true; // stays when one of its creatures goes
const mesh = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; return m; };

/** Light that a creature gives off, from a height in metres. It takes a lamp of the renderer's pool: a light of its own would compile every shader of the world again. */
const glow = (color, strength, reach, y) => ({ color: new THREE.Color(color), strength, reach, x: 0, y, z: 0 });
/** Every person is the training dummy, at a scale of its own. `glows` is the light it gives off: colour, strength, reach and height. */
const person = (size = 1, glows = null) => (e, r, lowPower) => {
  buildDummy(e, r, lowPower);
  r.inner.scale.setScalar(size);
  r.h *= size;
  if (glows) r.glow = glow(...glows);
};

/**
 * key -> builder(entity, record). The record is { g, inner, h, float, squash } and, for the statuses, where things are on the model:
 * head [x, y, z, radius], eyes, hands, legs [[x, z], …] and leg [radius, height]. It starts as a person.
 */
export const CREATURES = {
  'creature:dummy': buildDummy,
  'player:sellsword': person(),
  'player:ranger': person(),
  'player:alchemist': person(),
  'player:elementalist': person(),
  'npc:villager': person(),
  'npc:townsfolk': person(),
  'creature:bandit': person(),
  'creature:bandit_archer': person(),
  'creature:storm_cultist': person(),
  'creature:skeleton': person(),
  'creature:ash_husk': person(),
  'creature:fire_imp': person(0.72, ['#ff7a2e', 1.5, 3, 0.58]),
  'creature:warlord': person(1.35),
  'creature:magma_warden': person(1.45, ['#ff6a1c', 2, 5, 1.3]),
  'creature:glass_colossus': person(1.55),
  'creature:storm_giant': person(1.8, ['#bcd0ff', 1.6, 5, 1.8]),
  'creature:wolf'(e, r) {
    const { inner } = r;
    const m = lam('#8d8d8d'), dk = lam('#6a6a6a');
    inner.add(mesh(new THREE.BoxGeometry(0.3, 0.28, 0.7), m, 0, 0.45, 0));
    inner.add(mesh(new THREE.BoxGeometry(0.24, 0.24, 0.3), m, 0, 0.58, 0.42), mesh(new THREE.BoxGeometry(0.12, 0.1, 0.16), dk, 0, 0.53, 0.62));
    inner.add(mesh(horn, dk, -0.08, 0.76, 0.38), mesh(horn, dk, 0.08, 0.76, 0.38));
    for (const [x, z] of [[-0.1, 0.25], [0.1, 0.25], [-0.1, -0.25], [0.1, -0.25]]) inner.add(mesh(new THREE.BoxGeometry(0.08, 0.32, 0.08), dk, x, 0.16, z));
    inner.add(mesh(new THREE.BoxGeometry(0.07, 0.07, 0.35), m, 0, 0.55, -0.48, 0.6, 0, 0));
    r.h = 0.8;
    Object.assign(r, { head: [0, 0.58, 0.42, 0.16], eyes: [[-0.07, 0.63, 0.58], [0.07, 0.63, 0.58]], hands: [[-0.1, 0.05, 0.3], [0.1, 0.05, 0.3], [0, 0.53, 0.7]], legs: [[-0.1, 0.25], [0.1, 0.25], [-0.1, -0.25], [0.1, -0.25]], leg: [0.055, 0.32] });
  },
  'creature:slime'(e, r) {
    const { inner } = r;
    inner.add(mesh(new THREE.SphereGeometry(0.4, 14, 10).scale(1, 0.75, 1).translate(0, 0.3, 0), new THREE.MeshStandardMaterial({ color: '#58b947', transparent: true, opacity: 0.75, roughness: 0.15 })));
    inner.add(mesh(new THREE.SphereGeometry(0.13, 8, 6), lam('#2e6b23'), 0, 0.3, 0));
    inner.add(mesh(new THREE.SphereGeometry(0.05, 6, 4), basic('#111'), -0.1, 0.42, 0.33), mesh(new THREE.SphereGeometry(0.05, 6, 4), basic('#111'), 0.1, 0.42, 0.33));
    r.squash = true; r.h = 0.7;
    Object.assign(r, { head: [0, 0.4, 0.08, 0.3], eyes: [[-0.1, 0.42, 0.37], [0.1, 0.42, 0.37]], hands: [[-0.38, 0.3, 0.1], [0.38, 0.3, 0.1]], legs: [] });
  },
  'creature:frost_wisp'(e, r) {
    const { inner } = r;
    inner.add(mesh(new THREE.SphereGeometry(0.2, 12, 10), basic('#e6f8ff'), 0, 0.5, 0));
    inner.add(mesh(new THREE.SphereGeometry(0.36, 12, 10), new THREE.MeshBasicMaterial({ color: '#8fdcff', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0.5, 0));
    r.glow = glow('#8fdcff', 2, 4, 0.5);
    r.float = true; r.h = 0.9;
    Object.assign(r, { head: [0, 0.5, 0, 0.2], eyes: [[-0.07, 0.53, 0.19], [0.07, 0.53, 0.19]], hands: [[-0.2, 0.5, 0], [0.2, 0.5, 0]], legs: [] });
  },
  'creature:hydra'(e, r) {
    const { inner } = r;
    const sk = lam('#4f8f4a');
    inner.add(mesh(new THREE.SphereGeometry(0.42, 10, 8).scale(1.1, 0.7, 1.4), sk, 0, 0.35, 0));
    for (const [ox, ang] of [[-0.25, -0.35], [0, 0], [0.25, 0.35]]) {
      inner.add(mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.85, 7), sk, ox, 0.8, 0.35, 0.45, 0, ang));
      inner.add(mesh(new THREE.SphereGeometry(0.12, 8, 6).scale(1, 0.8, 1.3), lam('#5fa55a'), ox + ang * 0.35, 1.2, 0.6));
      inner.add(mesh(new THREE.SphereGeometry(0.02, 5, 4), basic('#ffe45a'), ox + ang * 0.35 - 0.05, 1.24, 0.7), mesh(new THREE.SphereGeometry(0.02, 5, 4), basic('#ffe45a'), ox + ang * 0.35 + 0.05, 1.24, 0.7));
    }
    inner.scale.setScalar(1.3);
    r.h = 1.6;
    Object.assign(r, { head: [0, 1.2, 0.6, 0.13], eyes: [[-0.05, 1.24, 0.72], [0.05, 1.24, 0.72]], hands: [[-0.37, 1.2, 0.6], [0.37, 1.2, 0.6]], legs: [] });
  },
  'creature:sand_scorpion'(e, r) {
    const { inner } = r;
    const sh = lam('#b8914f');
    inner.add(mesh(new THREE.SphereGeometry(0.28, 8, 6).scale(1, 0.55, 1.4), sh, 0, 0.22, 0));
    inner.add(mesh(new THREE.SphereGeometry(0.14, 8, 6), sh, 0, 0.24, 0.36));
    for (const sx of [-1, 1]) inner.add(mesh(new THREE.BoxGeometry(0.06, 0.06, 0.34), sh, sx * 0.2, 0.2, 0.52, 0, sx * 0.4, 0), mesh(new THREE.SphereGeometry(0.07, 6, 4), lam('#8c6a34'), sx * 0.3, 0.2, 0.7));
    for (let i = 0; i < 4; i++) inner.add(mesh(new THREE.SphereGeometry(0.09 - i * 0.01, 6, 4), sh, 0, 0.3 + i * 0.12, -0.3 - i * 0.08));
    inner.add(mesh(new THREE.ConeGeometry(0.05, 0.14, 5), basic('#7a2a1a'), 0, 0.76, -0.55, 2.6, 0, 0));
    r.h = 0.6;
    Object.assign(r, { head: [0, 0.24, 0.36, 0.14], eyes: [[-0.05, 0.3, 0.48], [0.05, 0.3, 0.48]], hands: [[-0.3, 0.2, 0.7], [0.3, 0.2, 0.7], [0, 0.76, -0.55]], legs: [] });
  },
};

export const creatureKey = (e) => e.kind === KIND.PLAYER ? `player:${e.cls}` : e.kind === KIND.NPC ? (e.type === NPC.MERCHANT ? 'npc:villager' : 'npc:townsfolk') : `creature:${e.type}`;

export function buildCreature(e, lowPower = false) {
  const g = new THREE.Group(), inner = new THREE.Group();
  g.add(inner);
  const r = { g, inner, h: 1.1, float: false, squash: false, head: [0, 0.98, 0, 0.17], eyes: [[-0.06, 1, 0.165], [0.06, 1, 0.165]], hands: [[-0.3, 0.42, 0], [0.3, 0.42, 0]], legs: [[-0.09, 0], [0.09, 0]], leg: [0.07, 0.32] };
  const key = creatureKey(e), build = CREATURES[key];
  if (!build) missingCreature(r);
  else {
    build(e, r, lowPower);
    if (r.disposeRig) g.userData.disposeRig = r.disposeRig;
    if (!isReady(key)) pinkOut(g);
  }
  mergeParts(inner);
  return r;
}
