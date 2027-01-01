// How the flat things are drawn: terrain tiles, surfaces lying on the ground and states of the ground itself.
// A type that is not listed here is drawn pink (see missing.js).
import * as THREE from 'three';
import { GROUND_ID } from '../gameplay/enums.js';
import { T, TILES } from '../data/tiles.js';
import { GROUND } from '../gameplay/rules.js';
import { shadeWater } from './vfx/water.js';
import { iceMaterial } from './vfx/frost.js';
import { oilMaterial } from './vfx/oil.js';
import { poisonMaterial } from './vfx/poison.js';
import { scorchMaterial } from './vfx/fire.js';

/** Tile type -> top height and vertex colour of the campaign terrain mesh. */
export const TERRAIN = Object.fromEntries(Object.entries({
  DEEP: [-0.6], SHALLOW: [-0.24], SAND: [0.0], GRASS: [0.05], FOREST: [0.07], DIRT: [0.03], ROCKY: [0.12],
  MOUNTAIN: [0.6, '#6d665d'], FLOOR: [0.1, '#8a6440'], WALL: [0.1, '#857a6c'], ASH: [0.06, '#58544f'], LAVA: [-0.24, '#ff5a1c'],
}).map(([name, [h, color]]) => [T[name], { name, h, color: color || TILES[T[name]].c }]));
export const tileKey = (t) => `tile:${TERRAIN[t]?.name || t}`;

const standard = () => new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });

/**
 * Surface type -> colour, opacity and either `material` (a soft decal layer; layers are created in this order) or
 * `pool` (puffs from an instanced pool of the renderer).
 */
export const SURFACES = {
  water: { color: '#3f8fd9', opacity: 0.55, material: ({ waterTime }) => { const m = standard(); shadeWater(m, waterTime); return m; } },
  blood: { color: '#8a1418', opacity: 0.7, material: standard },
  oil: { color: '#21170b', opacity: 1, material: ({ flame }) => oilMaterial(flame.uniforms.noiseMap) },
  poison: { color: '#5bc43a', opacity: 1, material: ({ flame }) => poisonMaterial(flame.uniforms.noiseMap) },
  fire: { color: '#ff6a1c', opacity: 0.55, material: ({ flame }) => scorchMaterial(flame) },
  ice: { color: '#d4f1ff', opacity: 1, lift: 0.04, material: ({ flame }) => iceMaterial(flame.uniforms.noiseMap) },
  crust: { color: '#2c2724', opacity: 1, material: standard },
  smoke: { pool: 'smoke' },
  steam: { pool: 'steam' },
};

/** Ground state -> flat patch on the terrain. Swamp gas is deliberately not drawn (`hidden`). */
export const GROUND_LOOKS = Object.fromEntries(
  [GROUND_ID.CRATER, GROUND_ID.SNOW, GROUND_ID.RIME, GROUND_ID.SCORCH, GROUND_ID.MUD, GROUND_ID.VINES, GROUND_ID.RESIN, GROUND_ID.GAS].map((id) => [id, { color: GROUND[id].c, opacity: id === GROUND_ID.MUD ? 0.85 : 0.8, hidden: id === GROUND_ID.GAS }]));
