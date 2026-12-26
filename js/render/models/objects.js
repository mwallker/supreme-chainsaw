// Every world object. Still ones are drawn from instanced pools (STATIC_PROPS), the rest are built one by one
// (PROPS). An object type without a handler here is drawn as a pink placeholder (see missing.js).
import * as THREE from 'three';
import { T } from '../../data/tiles.js';
import { ITEMS } from '../../data/items.js';
import { hash } from '../../rng.js';
import { lam, basic } from '../materials.js';
import { missingProp, pinkOut } from '../missing.js';
import { isReady } from '../status.js';
import { paintFor } from '../vfx/paint.js';

const C = new THREE.Color();
const mesh = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; return m; };
const stone = lam('#7d7a75'), wood = lam('#7a5130'), dark = lam('#3a2a1a');

const paints = new Map();
/** The colour of a plain crown or bush: the one that the palette `look` of the biome has for it, a little different for each plant, or else its own `green` as [hue, saturation, lightness]. */
function leafy(look, part, green, h, h2) {
  const hex = look?.simple?.[part];
  if (!hex) return C.setHSL(...green).getHex();
  if (!paints.has(hex)) paints.set(hex, paintFor(hex).map((v) => v ** 2.2));
  return C.setRGB(...paints.get(hex)).offsetHSL((h2 - 0.5) * 0.03, 0, (h - 0.5) * 0.06).getHex();
}

/** type -> add instances. `c` is { p: pools, map, look (palette of the biome), x, y, z (world), h, h2 (per-cell random), s (size) }. */
export const STATIC_PROPS = {
  tree(e, c) { tree(e, c, false); },
  burning_tree(e, c) { tree(e, c, true); },
  burnt_tree(e, { p, x, y, z, s }) { p.trunk.add(x, y, z, s * 0.9, 0.85 * s, s * 0.9, 0, '#1f1a16', e.id); },
  stump(e, { p, x, y, z, h }) { p.stump.add(x, y, z, 1, 1, 1, h * 6); },
  rock: boulder,
  ore: boulder,
  sulfur_rock: boulder,
  stone_wall(e, { p, x, y, z, h, h2 }) { p.rock.add(x, y + 0.3, z, ROCK * 0.62, ROCK * 1.25, ROCK * 0.62, h * 6, '#aaa395', e.id, h2, 0); },
  bush(e, { p, look, x, y, z, h, h2 }) {
    p.bush.add(x, y + 0.2, z, 1.1, 0.75, 1.1, h * 6, leafy(look, 'bush', [0.3, 0.45, 0.28 + h * 0.06], h, h2));
    if (!e.picked) for (let k = 0; k < 4; k++) p.herb.add(x + (hash(e.x, e.y, k) - 0.5) * 0.45, y + 0.28 + hash(e.x, e.y, k + 9) * 0.12, z + (hash(e.x, e.y, k + 4) - 0.5) * 0.45, 1, 1, 1, 0, ITEMS[e.herb]?.c || '#fff');
  },
};

function tree(e, { p, map, look, x, y, z, h, h2, s }, burning) {
  const pine = map.tile(e.x, e.y) === T.FOREST;
  p.trunk.add(x, y, z, s, pine ? 0.55 * s : 0.75 * s, s, 0, burning ? '#3b2a1a' : '#6b4526', e.id);
  if (pine) {
    const c = burning ? '#3d3020' : leafy(look, 'pine', [0.33 + h2 * 0.05, 0.45, 0.22 + h * 0.06], h, h2);
    p.pine.add(x, y + 0.4 * s, z, s, s, s, h * 6, c, e.id);
    p.pine.add(x, y + 0.85 * s, z, s * 0.72, s * 0.8, s * 0.72, h * 3, c, e.id);
  } else {
    const c = burning ? '#4a3a20' : leafy(look, 'round', [0.27 + h2 * 0.06, 0.5, 0.3 + h * 0.07], h, h2);
    p.round.add(x, y + 0.95 * s, z, s * 1.05, s * 0.95, s * 1.05, h * 6, c, e.id);
    p.round.add(x + 0.18 * s, y + 0.75 * s, z - 0.1, s * 0.6, s * 0.6, s * 0.6, h2 * 6, c, e.id);
  }
}

const ROCK = 0.38; // the shared stone shape has radius one
function boulder(e, { p, x, y, z, h, h2, s }) {
  const c = e.type === 'ore' ? '#9a7462' : e.type === 'sulfur_rock' ? '#b8ae62' : e.flinty ? '#7b858c' : '#8e9092';
  p.rock.add(x, y + 0.18, z, ROCK * s, ROCK * 0.75 * s, ROCK * s, h * 6, c, e.id, h2, 0);
}

/** type -> build(group, entity, { open, climb }). */
export const PROPS = {
  village_stairs(g, e) {
    for (let i = 0; i < 10; i++) g.add(mesh(new THREE.BoxGeometry(.24, .24 * (i + 1), 1), wood, -1.08 + i * .24, .12 * (i + 1), 0));
  },
  scaffold(g, e, { climb }) {
    // a timber frame against the rock face (+z points at the cliff), a ladder up the front
    const H = climb.h + 0.35, w = e.type === 'burning_scaffold' ? lam('#3b2a1a') : wood, plank = e.type === 'burning_scaffold' ? lam('#2d2016') : lam('#9a6b3e');
    for (const [px, pz] of [[-0.3, -0.15], [0.3, -0.15], [-0.3, 0.3], [0.3, 0.3]]) g.add(mesh(new THREE.BoxGeometry(0.07, H, 0.07), w, px, H / 2, pz));
    for (let y = 0.45; y < H; y += 0.45) {
      g.add(mesh(new THREE.BoxGeometry(0.66, 0.05, 0.05), w, 0, y, -0.15), mesh(new THREE.BoxGeometry(0.05, 0.05, 0.5), w, -0.3, y - 0.2, 0.08, 0.6, 0, 0));
    }
    g.add(mesh(new THREE.BoxGeometry(0.7, 0.05, 0.55), plank, 0, H - 0.3, 0.1)); // landing at the top
    for (let y = 0.2; y < H - 0.2; y += 0.22) g.add(mesh(new THREE.BoxGeometry(0.36, 0.035, 0.04), w, 0, y, -0.26)); // ladder rungs
    g.add(mesh(new THREE.BoxGeometry(0.04, H, 0.04), w, -0.18, H / 2, -0.27), mesh(new THREE.BoxGeometry(0.04, H, 0.04), w, 0.18, H / 2, -0.27));
    
  },
  burning_scaffold(g, e, c) { PROPS.scaffold(g, e, c); },
  ledge(g, e, { climb }) {
    // stone steps climbing into the rock face (+z)
    const n = Math.max(2, Math.round(climb.h / 0.3));
    for (let i = 0; i < n; i++) {
      const k = (i + 1) / n;
      g.add(mesh(new THREE.BoxGeometry(0.5 - i * 0.03, 0.14, 0.26), lam('#8d877e', { flatShading: true }), (hash(e.x, i, 3) - 0.5) * 0.12, k * climb.h - 0.05, -0.15 + k * 0.45, 0, (hash(e.x, e.y, i) - 0.5) * 0.4, 0));
    }
    
  },
  well(g, e) {
    g.add(mesh(new THREE.CylinderGeometry(0.42, 0.45, 0.5, 14, 1, true), lam('#8a8680', { side: THREE.DoubleSide }), 0, 0.25, 0));
    g.add(mesh(new THREE.CircleGeometry(0.4, 14).rotateX(-Math.PI / 2), lam('#1d4a70'), 0, 0.3, 0));
    g.add(mesh(new THREE.BoxGeometry(0.06, 1, 0.06), wood, -0.38, 0.5, 0), mesh(new THREE.BoxGeometry(0.06, 1, 0.06), wood, 0.38, 0.5, 0));
    g.add(mesh(new THREE.ConeGeometry(0.62, 0.35, 4), lam('#8b3a2a'), 0, 1.15, 0, 0, Math.PI / 4, 0));
  },
  trap(g, e) {
    const c = { powder: '#8a6a4a', frost: '#8fdcff', oil: '#d9a441' }[e.tk] || '#888';
    g.add(mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 8), lam('#4a4036'), 0, 0.02, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 6), basic(c), 0, 0.05, 0));
    g.add(mesh(new THREE.BoxGeometry(0.5, 0.012, 0.012), lam('#cfc4a8'), 0, 0.09, 0.0));
    
  },
  hive(g, e) {
    g.add(mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.3, 6), wood, 0, 0.65, 0));
    for (let i = 0; i < 4; i++) g.add(mesh(new THREE.CylinderGeometry(0.32 - i * 0.05, 0.36 - i * 0.05, 0.14, 10), lam(i % 2 ? '#c8962e' : '#e0b040'), 0, 1.38 + i * 0.13, 0));
    g.add(mesh(new THREE.CircleGeometry(0.06, 8), basic('#201208'), 0, 1.5, 0.33, 0, 0, 0));
  },
  bee_swarm(g, e) {
    for (let i = 0; i < 14; i++) { const a = i * 2.4; g.add(mesh(new THREE.SphereGeometry(0.035, 5, 4), basic(i % 2 ? '#f1c232' : '#2a2014'), Math.cos(a) * (0.15 + (i % 4) * 0.08), 0.6 + (i % 5) * 0.12, Math.sin(a) * (0.15 + (i % 3) * 0.1))); }
  },
  sluice(g, e) {
    const open = e.type === 'sluice_open';
    for (const px of [-0.6, 0.6]) g.add(mesh(new THREE.BoxGeometry(0.16, 1.5, 0.3), wood, px, 0.75, 0));
    g.add(mesh(new THREE.BoxGeometry(1.5, 0.14, 0.3), wood, 0, 1.5, 0));
    g.add(mesh(new THREE.BoxGeometry(1.1, 1.2, 0.1), lam('#5a4630'), 0, open ? 1.45 : 0.62, 0));
    g.add(mesh(new THREE.BoxGeometry(0.05, 0.5, 0.05), lam('#9aa3ab'), 0, 1.7, 0));
    
  },
  sluice_open(g, e) { PROPS.sluice(g, e); },
  frozen_falls(g, e) {
    const ice = lam('#bfe8ff', { flatShading: true, transparent: true, opacity: 0.85 });
    g.add(mesh(new THREE.BoxGeometry(1.1, 2.2, 0.5), ice, 0, 1.1, 0));
    for (const [px, h] of [[-0.35, 2.6], [0, 2.9], [0.35, 2.4]]) g.add(mesh(new THREE.ConeGeometry(0.18, h, 5), ice, px, h / 2, 0.15));
    for (const px of [-0.7, 0.7]) g.add(mesh(new THREE.DodecahedronGeometry(0.35), lam('#6f6a64', { flatShading: true }), px, 0.3, 0));
    
  },
  loose_rock(g, e) {
    for (const [px, py, pz, r] of [[0, 0.3, 0, 0.38], [0.35, 0.22, 0.1, 0.26], [-0.3, 0.2, 0.15, 0.24], [0.05, 0.62, -0.05, 0.22]]) g.add(mesh(new THREE.DodecahedronGeometry(r), lam('#8d877e', { flatShading: true }), px, py, pz));
  },
  lightning_rod(g, e) {
    const iron = lam('#9aa3ab');
    g.add(mesh(new THREE.CylinderGeometry(0.03, 0.05, 2.6, 6), iron, 0, 1.3, 0));
    g.add(mesh(new THREE.ConeGeometry(0.05, 0.3, 6), iron, 0, 2.75, 0));
    for (const a of [0, 2.1, 4.2]) g.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.45, 4), iron, Math.cos(a) * 0.1, 2.35, Math.sin(a) * 0.1, Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7));
    g.add(mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.12, 8), stone, 0, 0.06, 0));
    
  },
  oil_seep(g, e) {
    g.add(mesh(new THREE.CircleGeometry(0.62, 14).rotateX(-Math.PI / 2), basic('#15110d'), 0, 0.02, 0));
    g.add(mesh(new THREE.CircleGeometry(0.3, 12).rotateX(-Math.PI / 2), basic('#2b2217'), 0.12, 0.03, -0.08));
    for (const [px, pz] of [[0.5, 0.2], [-0.45, 0.3], [0.1, -0.55]]) g.add(mesh(new THREE.DodecahedronGeometry(0.1), stone, px, 0.06, pz));
  },
  fissure(g, e) {
    g.add(mesh(new THREE.CircleGeometry(0.7, 12).rotateX(-Math.PI / 2), basic('#241a14'), 0, 0.015, 0));
    g.add(mesh(new THREE.BoxGeometry(1.1, 0.02, 0.1), basic('#ff6a1c'), 0, 0.03, 0, 0, 0.5, 0));
    g.add(mesh(new THREE.BoxGeometry(0.7, 0.02, 0.08), basic('#ff9a3a'), 0.1, 0.035, 0.1, 0, -0.7, 0));
    g.add(mesh(new THREE.BoxGeometry(0.6, 0.02, 0.07), basic('#ff6a1c'), -0.1, 0.03, -0.15, 0, 1.4, 0));
  },
  fulgurite(g, e) {
    for (const [px, pz, h, rot] of [[0, 0, 0.5, 0.2], [0.18, 0.1, 0.32, -0.4], [-0.16, 0.12, 0.26, 0.5]]) g.add(mesh(new THREE.ConeGeometry(0.07, h, 5), lam('#c5eee2', { flatShading: true }), px, h / 2, pz, 0, rot, rot * 0.5));
  },
  geyser(g, e) {
    g.add(mesh(new THREE.CylinderGeometry(0.5, 0.62, 0.22, 9), lam('#8d877e', { flatShading: true }), 0, 0.11, 0));
    g.add(mesh(new THREE.CircleGeometry(0.22, 10).rotateX(-Math.PI / 2), basic('#222a30'), 0, 0.23, 0));
    g.add(mesh(new THREE.CircleGeometry(0.62, 12).rotateX(-Math.PI / 2), basic('#d7c9a0'), 0, 0.015, 0));
  },
  lantern(g, e) {
    g.add(mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.1, 6), wood, 0, 1.05, 0));
    g.add(mesh(new THREE.BoxGeometry(0.6, 0.05, 0.05), wood, 0.28, 2.05, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.35, 4), dark, 0.55, 1.85, 0));
    g.add(mesh(new THREE.BoxGeometry(0.2, 0.26, 0.2), lam('#2a2622'), 0.55, 1.58, 0));
    g.add(mesh(new THREE.BoxGeometry(0.13, 0.17, 0.13), basic('#ffb94a'), 0.55, 1.58, 0));
    g.add(mesh(new THREE.ConeGeometry(0.17, 0.1, 4), lam('#2a2622'), 0.55, 1.76, 0, 0, Math.PI / 4, 0));
  },
  campfire(g, e) {
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.add(mesh(new THREE.DodecahedronGeometry(0.09), stone, Math.cos(a) * 0.32, 0.06, Math.sin(a) * 0.32)); }
    g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.55, 6), wood, 0, 0.1, 0, 0, 0.6, Math.PI / 2), mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.55, 6), wood, 0, 0.12, 0, 0, -0.6, Math.PI / 2));
    if (e.lit) g.add(mesh(new THREE.CircleGeometry(0.25, 12).rotateX(-Math.PI / 2), basic('#ff8a2e'), 0, 0.03, 0));
  },
  forge(g, e) {
    g.add(mesh(new THREE.BoxGeometry(0.9, 0.7, 0.85), lam('#4a4540'), 0, 0.35, 0));
    g.add(mesh(new THREE.BoxGeometry(0.35, 0.9, 0.35), lam('#3a3632'), 0.22, 1.1, -0.2));
    g.add(mesh(new THREE.PlaneGeometry(0.45, 0.25), e.lit ? basic('#ff8a2e') : basic('#151210'), 0, 0.4, 0.43));
    g.add(mesh(new THREE.BoxGeometry(0.4, 0.18, 0.2), lam('#2a2a2a'), -0.6, 0.35, 0.2)); // anvil
  },
  workbench(g, e) {
    g.add(mesh(new THREE.BoxGeometry(0.95, 0.08, 0.55), lam('#9a6a3d'), 0, 0.55, 0));
    for (const [x, z] of [[-0.4, -0.22], [0.4, -0.22], [-0.4, 0.22], [0.4, 0.22]]) g.add(mesh(new THREE.BoxGeometry(0.07, 0.55, 0.07), wood, x, 0.27, z));
    g.add(mesh(new THREE.BoxGeometry(0.3, 0.04, 0.08), lam('#c0c4c8'), 0.15, 0.61, 0.05), mesh(new THREE.BoxGeometry(0.25, 0.15, 0.15), wood, -0.2, 0.66, 0));
  },
  alchemy(g, e) {
    g.add(mesh(new THREE.BoxGeometry(0.95, 0.08, 0.55), lam('#5b3f63'), 0, 0.55, 0));
    for (const [x, z] of [[-0.4, -0.22], [0.4, -0.22], [-0.4, 0.22], [0.4, 0.22]]) g.add(mesh(new THREE.BoxGeometry(0.07, 0.55, 0.07), dark, x, 0.27, z));
    ['#e8435a', '#6fcf3f', '#4aa3df'].forEach((c, i) => g.add(mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshStandardMaterial({ color: c, transparent: true, opacity: 0.8, emissive: c, emissiveIntensity: 0.3 }), -0.25 + i * 0.25, 0.68, 0)));
  },
  barrel(g, e) {
    g.add(mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.72, 14), wood, 0, 0.36, 0));
    const band = { oil: '#1d150b', water: '#3a85c9', poison: '#5bc43a', powder: '#d23c3c', empty: '#555' }[e.liquid] || '#555';
    g.add(mesh(new THREE.CylinderGeometry(0.295, 0.295, 0.12, 14), lam(band), 0, 0.36, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.03, 14), dark, 0, 0.12, 0), mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.03, 14), dark, 0, 0.6, 0));
    if (e.liquid === 'powder') g.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.2, 4), lam('#ddd'), 0.1, 0.8, 0));
    
  },
  crate(g, e) {
    g.add(mesh(new THREE.BoxGeometry(0.7, 0.65, 0.7), lam('#a0703d'), 0, 0.33, 0));
    g.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.71, 0.66, 0.71)), new THREE.LineBasicMaterial({ color: '#5a3a1a' })).translateY(0.33));
  },
  chest(g, e) {
    g.add(mesh(new THREE.BoxGeometry(0.75, 0.4, 0.48), lam('#7a4a22'), 0, 0.2, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.75, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI / 2), lam('#93602f'), 0, 0.4, 0));
    g.add(mesh(new THREE.BoxGeometry(0.1, 0.14, 0.04), lam(e.locked ? '#c0392b' : '#e8c547'), 0, 0.38, 0.25));
  },
  quest_cache(g, e) { PROPS.chest(g, e); },
  quest_ledger(g) {
    g.add(mesh(new THREE.BoxGeometry(0.55, 0.08, 0.46), wood, 0, 0.63, 0),
      mesh(new THREE.BoxGeometry(0.1, 0.62, 0.1), dark, 0, 0.31, 0),
      mesh(new THREE.BoxGeometry(0.32, 0.05, 0.23), lam('#d6bd87'), 0, 0.71, 0));
  },
  quest_cell(g, e, { open }) {
    const iron = lam('#38383a'), bar = new THREE.BoxGeometry(0.045, 1.58, 0.045);
    g.add(mesh(new THREE.BoxGeometry(1.48, 0.12, 1.24), wood, 0, 0.06, 0),
      mesh(new THREE.BoxGeometry(1.48, 0.15, 1.24), dark, 0, 1.69, 0));
    for (let i = -3; i <= 3; i++) {
      g.add(mesh(bar, iron, i * 0.22, 0.87, -0.55));
      if (!open || Math.abs(i) > 1) g.add(mesh(bar, iron, i * 0.22, 0.87, 0.55));
    }
    for (const x of [-0.66, 0.66]) for (const z of [-0.33, -0.11, 0.11, 0.33]) g.add(mesh(bar, iron, x, 0.87, z));
  },
  quest_hatch(g, e, { open }) {
    g.add(mesh(new THREE.BoxGeometry(0.9, 0.12, 0.72), dark, 0, 0.06, 0),
      mesh(new THREE.BoxGeometry(0.74, 0.09, 0.62), wood, 0, open ? 0.33 : 0.15, open ? -0.27 : 0, open ? 1.27 : 0));
  },
  exit(g, e, { open }) {
    const st = lam('#7a7d86', { flatShading: true });
    g.add(mesh(new THREE.BoxGeometry(0.35, 2.2, 0.45), st, -0.85, 1.1, 0), mesh(new THREE.BoxGeometry(0.35, 2.2, 0.45), st, 0.85, 1.1, 0));
    g.add(mesh(new THREE.BoxGeometry(2.2, 0.35, 0.55), st, 0, 2.35, 0));
    g.add(mesh(new THREE.PlaneGeometry(1.35, 2), open ? basic('#7fd8ff', { transparent: true, opacity: 0.75, side: THREE.DoubleSide, toneMapped: false }) : basic('#1a1d24', { side: THREE.DoubleSide }), 0, 1.1, 0));
    if (open) { const l = new THREE.PointLight('#7fd8ff', 4, 7, 1.5); l.position.set(0, 1.2, 0.6); g.add(l); }
    g.rotation.y = Math.PI / 2;
    
  },
  pile(g, e) {
    g.add(mesh(new THREE.SphereGeometry(0.2, 10, 8).scale(1, 0.7, 1), lam('#8a6a43'), 0, 0.14, 0));
    const it = e.items?.[0];
    if (it) g.add(mesh(new THREE.OctahedronGeometry(0.1), basic(ITEMS[it.id]?.c || '#fff'), 0, 0.4, 0));
    
  },
};

export function buildObject(e, open, climb) {
  const g = new THREE.Group(), build = PROPS[e.type];
  if (!build) missingProp(g);
  else {
    build(g, e, { open, climb });
    if (!isReady(`object:${e.type}`)) pinkOut(g);
  }
  return g;
}
