// Every creature model. A creature without a builder here is drawn as a pink placeholder (see missing.js).
import * as THREE from 'three';
import { ENEMIES } from '../../data/enemies.js';
import { lam, basic } from '../materials.js';
import { missingCreature, pinkOut } from '../missing.js';
import { isReady } from '../status.js';
import { buildDummy } from '../vfx/training-dummy.js';
import { mergeParts } from './merge-parts.js';

const G = {
  torso: new THREE.CylinderGeometry(0.19, 0.24, 0.52, 10),
  robe: new THREE.ConeGeometry(0.3, 0.8, 10),
  head: new THREE.SphereGeometry(0.16, 12, 10),
  leg: new THREE.BoxGeometry(0.1, 0.32, 0.11),
  arm: new THREE.BoxGeometry(0.08, 0.38, 0.08),
  blade: new THREE.BoxGeometry(0.04, 0.6, 0.09),
  hood: new THREE.ConeGeometry(0.2, 0.32, 10),
  horn: new THREE.ConeGeometry(0.05, 0.22, 6),
  staff: new THREE.CylinderGeometry(0.025, 0.03, 1.2, 6),
  orb: new THREE.SphereGeometry(0.09, 10, 8),
  shield: new THREE.CylinderGeometry(0.22, 0.22, 0.05, 14),
  bow: new THREE.TorusGeometry(0.32, 0.018, 4, 16, Math.PI),
  flask: new THREE.SphereGeometry(0.06, 8, 6),
  pack: new THREE.BoxGeometry(0.3, 0.32, 0.16),
};
for (const shape of Object.values(G)) shape.userData.shared = true; // stays when one of its creatures goes
const mesh = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; return m; };

function humanoid(inner, { body, head = '#e3b48b', legs, robe = false }) {
  const legM = lam(legs || new THREE.Color(body).multiplyScalar(0.55).getStyle());
  if (robe) { inner.add(mesh(G.robe, lam(body), 0, 0.42, 0)); inner.userData.robe = true; }
  else {
    inner.add(mesh(G.leg, legM, -0.09, 0.16, 0), mesh(G.leg, legM, 0.09, 0.16, 0));
    inner.add(mesh(G.torso, lam(body), 0, 0.58, 0));
  }
  inner.add(mesh(G.arm, lam(body), -0.27, 0.6, 0, 0, 0, 0.15), mesh(G.arm, lam(body), 0.27, 0.6, 0, 0, 0, -0.15));
  inner.add(mesh(G.head, lam(head), 0, 0.98, 0));
}
/** Light that a creature gives off, from a height in metres. It takes a lamp of the renderer's pool: a light of its own would compile every shader of the world again. */
const glow = (color, strength, reach, y) => ({ color: new THREE.Color(color), strength, reach, x: 0, y, z: 0 });
const sword = (inner, c = '#d8dde2') => { inner.add(mesh(G.blade, lam(c), 0.33, 0.62, 0.14, 0.9, 0, 0)); inner.userData.tip = [0.33, 0.81, 0.38]; };
const staff = (inner, orb) => { inner.add(mesh(G.staff, lam('#7a5530'), 0.33, 0.62, 0.05)); inner.add(mesh(G.orb, basic(orb), 0.33, 1.24, 0.05)); inner.userData.tip = [0.33, 1.24, 0.05]; };
const bow = (inner) => { inner.add(mesh(G.bow, lam('#8a5a30'), -0.32, 0.65, 0.1, 0, Math.PI / 2, Math.PI / 2)); inner.userData.tip = [-0.32, 0.65, 0.4]; };

function player(e, { inner }) {
  humanoid(inner, { body: e.color, robe: e.cls === 'elementalist' });
  if (e.cls === 'sellsword') sword(inner);
  const off = e.eq?.offhand?.id;
  if (off === 'wooden_shield' || off === 'iron_shield') inner.add(mesh(G.shield, lam(off === 'iron_shield' ? '#b9c0c6' : '#8a5a30'), -0.32, 0.6, 0.05, Math.PI / 2, 0, 0.1));
  if (off === 'torch' || off === 'lit_torch') inner.add(mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.5, 6), lam('#6b4526'), -0.3, 0.75, 0.12, 0.25, 0, 0), mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.08, 6), lam(off === 'lit_torch' ? '#3a2a1a' : '#d9cfb8'), -0.3, 0.99, 0.12));
  if (e.cls === 'ranger') { bow(inner); inner.add(mesh(G.hood, lam('#3e5a2e'), 0, 1.12, 0)); inner.add(mesh(G.pack, lam('#6b4a2a'), 0, 0.62, -0.2)); }
  if (e.cls === 'alchemist') { inner.add(mesh(G.pack, lam('#6b4a2a'), 0, 0.62, -0.2)); ['#e8435a', '#6fcf3f', '#ff9a2e'].forEach((c, i) => inner.add(mesh(G.flask, basic(c), -0.12 + i * 0.12, 0.4, 0.22))); }
  if (e.cls === 'elementalist') { staff(inner, '#c3a6ff'); inner.add(mesh(G.hood, lam('#2c2a48'), 0, 1.15, 0, 0, 0, 0)); }
}

/**
 * key -> builder(entity, record). The record is { g, inner, h, float, squash } and, for the statuses, where things are on the model:
 * head [x, y, z, radius], eyes, hands (the last one is the tip of a weapon, if it holds one), legs [[x, z], …] and leg [radius, height]. It starts as a person.
 */
export const CREATURES = {
  'creature:dummy': buildDummy,
  'player:sellsword': player,
  'player:ranger': player,
  'player:alchemist': player,
  'player:elementalist': player,
  'npc:villager'(e, { inner }) {
    humanoid(inner, { body: '#c9a15e' });
    inner.add(mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.03, 14), lam('#5a3a1a'), 0, 1.1, 0), mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.2, 12), lam('#5a3a1a'), 0, 1.2, 0));
    inner.add(mesh(new THREE.BoxGeometry(0.4, 0.5, 0.25), lam('#7a5530'), 0, 0.68, -0.25));
  },
  'npc:townsfolk'(e, { inner }) { humanoid(inner, { body: e.color || '#c9a15e' }); },
  'creature:wolf'(e, r) {
    const { inner } = r;
    const m = lam('#8d8d8d'), dk = lam('#6a6a6a');
    inner.add(mesh(new THREE.BoxGeometry(0.3, 0.28, 0.7), m, 0, 0.45, 0));
    inner.add(mesh(new THREE.BoxGeometry(0.24, 0.24, 0.3), m, 0, 0.58, 0.42), mesh(new THREE.BoxGeometry(0.12, 0.1, 0.16), dk, 0, 0.53, 0.62));
    inner.add(mesh(G.horn, dk, -0.08, 0.76, 0.38), mesh(G.horn, dk, 0.08, 0.76, 0.38));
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
  'creature:fire_imp'(e, r) {
    const { inner } = r;
    humanoid(inner, { body: '#c9401f', head: '#e2552b' });
    inner.add(mesh(G.horn, lam('#2a1a10'), -0.08, 1.15, 0), mesh(G.horn, lam('#2a1a10'), 0.08, 1.15, 0));
    inner.scale.setScalar(0.72);
    r.glow = glow('#ff7a2e', 1.5, 3, 0.58);
    r.h = 0.85;
  },
  'creature:storm_giant'(e, r) {
    const { inner } = r;
    humanoid(inner, { body: '#6f86b8', head: '#b9c6e6', legs: '#4d5f8a' });
    inner.add(mesh(new THREE.SphereGeometry(0.04, 6, 4), basic('#fff6a0'), -0.06, 1.0, 0.14), mesh(new THREE.SphereGeometry(0.04, 6, 4), basic('#fff6a0'), 0.06, 1.0, 0.14));
    inner.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.2, 6), lam('#c9b93a'), 0.4, 0.8, 0.1), mesh(new THREE.OctahedronGeometry(0.14), basic('#fff38a'), 0.4, 1.45, 0.1));
    inner.scale.setScalar(1.8);
    r.glow = glow('#bcd0ff', 1.6, 5, 1.8);
    r.h = 2;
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
  'creature:ash_husk'(e, { inner }) {
    humanoid(inner, { body: '#56504b', head: '#6a635d', legs: '#3f3a36' });
    inner.add(mesh(new THREE.SphereGeometry(0.035, 6, 4), basic('#ff9a3a'), -0.06, 1.0, 0.14), mesh(new THREE.SphereGeometry(0.035, 6, 4), basic('#ff9a3a'), 0.06, 1.0, 0.14));
    sword(inner, '#3a3330');
  },
  'creature:magma_warden'(e, r) {
    const { inner } = r;
    humanoid(inner, { body: '#3a2a24', head: '#4a3228', legs: '#2a1f1a' });
    inner.add(mesh(G.horn, lam('#2a1a10'), -0.12, 1.12, 0, 0, 0, 0.5), mesh(G.horn, lam('#2a1a10'), 0.12, 1.12, 0, 0, 0, -0.5));
    inner.add(mesh(new THREE.BoxGeometry(0.34, 0.3, 0.2), basic('#ff6a1c'), 0, 0.78, 0.12));
    inner.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 6), lam('#3a2a20'), 0.38, 0.7, 0.1), mesh(new THREE.BoxGeometry(0.06, 0.4, 0.34), basic('#ff8a2e'), 0.38, 1.15, 0.22));
    inner.scale.setScalar(1.45);
    r.glow = glow('#ff6a1c', 2, 5, 1.3);
    r.h = 1.6;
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
  'creature:glass_colossus'(e, r) {
    const { inner } = r;
    humanoid(inner, { body: '#9fd8c8', head: '#bfece0', legs: '#7ab8a8' });
    for (const [px, py, pz] of [[-0.25, 1.1, 0], [0.25, 1.1, 0], [0, 1.25, 0.1]]) inner.add(mesh(new THREE.ConeGeometry(0.07, 0.3, 5), lam('#d8f6ee'), px, py, pz));
    inner.add(mesh(new THREE.SphereGeometry(0.035, 6, 4), basic('#fff6a0'), -0.06, 1.0, 0.14), mesh(new THREE.SphereGeometry(0.035, 6, 4), basic('#fff6a0'), 0.06, 1.0, 0.14));
    inner.scale.setScalar(1.55);
    r.h = 1.7;
  },
  'creature:skeleton'(e, { inner }) {
    humanoid(inner, { body: '#e8e2cf', head: '#f0ead8', legs: '#cfc8b2' });
    inner.add(mesh(new THREE.SphereGeometry(0.035, 6, 4), basic('#111'), -0.06, 1.0, 0.14), mesh(new THREE.SphereGeometry(0.035, 6, 4), basic('#111'), 0.06, 1.0, 0.14));
    sword(inner, '#9a7a5a');
  },
  'creature:storm_cultist'(e, { inner }) {
    humanoid(inner, { body: '#c9b93a', robe: true });
    inner.add(mesh(G.hood, lam('#5a5320'), 0, 1.12, 0));
    staff(inner, '#fff38a');
  },
  'creature:bandit_archer'(e, { inner }) {
    humanoid(inner, { body: '#b5651d' });
    inner.add(mesh(G.hood, lam('#5a3010'), 0, 1.12, 0));
    bow(inner);
  },
  'creature:warlord'(e, r) {
    const { inner } = r;
    humanoid(inner, { body: '#8f2424', legs: '#3a2a20' });
    inner.add(mesh(G.horn, lam('#e8e2cf'), -0.12, 1.12, 0, 0, 0, 0.5), mesh(G.horn, lam('#e8e2cf'), 0.12, 1.12, 0, 0, 0, -0.5));
    inner.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 6), lam('#5a3a1a'), 0.35, 0.7, 0.1), mesh(new THREE.BoxGeometry(0.05, 0.35, 0.3), lam('#c9cfd4'), 0.35, 1.15, 0.22));
    inner.scale.setScalar(1.35);
    r.h = 1.5;
  },
  'creature:bandit'(e, { inner }) {
    humanoid(inner, { body: ENEMIES.bandit.color });
    inner.add(mesh(G.hood, lam('#5a1a10'), 0, 1.12, 0));
    sword(inner);
  },
};

export const creatureKey = (e) => e.kind === 'player' ? `player:${e.cls}` : e.kind === 'npc' ? (e.type === 'merchant' ? 'npc:villager' : 'npc:townsfolk') : `creature:${e.type}`;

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
  const { tip } = inner.userData;
  if (tip) r.hands = [r.hands[tip[0] < 0 ? 1 : 0], tip];
  if (inner.userData.robe) r.legs = [];
  mergeParts(inner);
  return r;
}
