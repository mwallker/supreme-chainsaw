// Where the sun does not get to: the shade of trees, houses, walls and cliffs on the ground. The trees and houses come from the plans that the
// renderer draws, and the sun from data/lighting.js, so a cell is in the shade where one sees shade. Nothing here needs a browser.
//
// All points on one sunbeam meet the level of zero in the same place. So a grid of such places holds how high the beam is caught, and a
// point lies in the shade if that is above it. render/vfx/sun-shade.js does the same with pictures.
import { sunWay } from '../data/lighting.js';
import { KIND } from '../data/enums.js';
import { covers, roofHeight } from '../blueprints/house.js';
import { placeAt } from '../util.js';
import { housePlan, housesOf } from './houses.js';
import { CELL, HEX_R, hx, hz, worldToHex } from './hex.js';
import { ELEV } from './map.js';
import { BURNT, standingTree } from './trees.js';

const PIXEL = 0.25; // world units
const ABOVE = 0.2; // a place is only shaded by what is that much higher: not by the ground that it is part of
const LEAVES = 0.94, BOUGHS = 0.82; // the outline of a pad of leaves and of a whorl of boughs is ragged: how wide it is on the average
const SPOTS = [[0, 0], ...Array.from({ length: 6 }, (_, i) => [Math.cos(i * Math.PI / 3) * 0.6 * HEX_R, Math.sin(i * Math.PI / 3) * 0.6 * HEX_R])]; // in every cell
const NEEDED = 4; // of them have to be in the shade

/** How high every sunbeam is caught, over the ground of `map`. `way` points to the sun. */
function beams(map, [sx, sy, sz]) {
  const lx = sx / sy, lz = sz / sy, high = Math.max(...map.elev) * ELEV + 1; // a point as high as y meets zero at x - y * lx
  const x0 = Math.min(0, -high * lx), z0 = Math.min(0, -high * lz);
  const w = Math.ceil((hx(map.W, 1) + high * Math.abs(lx)) / PIXEL), h = Math.ceil((hz(0, map.H) + high * Math.abs(lz)) / PIXEL), top = new Float32Array(w * h).fill(-1);
  const put = (i, y) => { if (y > top[i]) top[i] = y; };
  /** An ellipsoid around x, y, z with the radius r, and half as high as `half`. */
  function blob(x, y, z, r, half) {
    const px = (x - y * lx - x0) / PIXEL, pz = (z - y * lz - z0) / PIXEL, a = r * r, b = half * half;
    const xx = (a + b * lx * lx) / PIXEL ** 2, zz = (a + b * lz * lz) / PIXEL ** 2, xz = b * lx * lz / PIXEL ** 2, det = xx * zz - xz * xz, rx = Math.sqrt(xx), rz = Math.sqrt(zz);
    for (let j = Math.max(0, Math.ceil(pz - rz - 0.5)); j <= Math.min(h - 1, pz + rz - 0.5); j++) for (let i = Math.max(0, Math.ceil(px - rx - 0.5)); i <= Math.min(w - 1, px + rx - 0.5); i++) {
      const u = i + 0.5 - px, v = j + 0.5 - pz;
      if (zz * u * u - 2 * xz * u * v + xx * v * v <= det) put(i + j * w, y);
    }
  }
  const step = PIXEL / Math.max(Math.abs(lx), Math.abs(lz), 0.5);
  /** Something upright that fills the pixel round x, z from y0 to y1. */
  function post(x, z, y0, y1) {
    for (let y = y1; ; y -= step) {
      if (y < y0) y = y0;
      const i = Math.floor((x - y * lx - x0) / PIXEL), j = Math.floor((z - y * lz - z0) / PIXEL);
      if (i >= 0 && j >= 0 && i < w && j < h) put(i + j * w, y);
      if (y === y0) return;
    }
  }
  const caught = (x, y, z) => {
    const i = Math.floor((x - y * lx - x0) / PIXEL), j = Math.floor((z - y * lz - z0) / PIXEL);
    return i >= 0 && j >= 0 && i < w && j < h && top[i + j * w] > y + ABOVE;
  };
  return { top, blob, post, caught };
}

function castTree({ blob }, { x, z, yaw, scale }, plan, y) {
  const { out } = placeAt(x, z, yaw);
  for (const { at, r, h } of plan.pads) { const [px, pz] = out(at[0] * scale, at[2] * scale); blob(px, y + at[1] * scale, pz, r * scale * LEAVES, h * scale); }
  for (const { at, r, droop, wind } of plan.whorls) { // boughs reach out and hang down, like the lower half of a cone
    const [px, pz] = out((at[0] + wind[0] / 2) * scale, (at[2] + wind[1] / 2) * scale), drop = r * droop * scale;
    blob(px, y + at[1] * scale - drop * 0.6, pz, r * scale * BOUGHS, drop * 0.3);
  }
  for (const { points } of plan.trunks) for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], n = Math.max(1, Math.ceil((b[1] - a[1]) * scale / PIXEL));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, at = (j) => (a[j] + (b[j] - a[j]) * t) * scale, [px, pz] = out(at(0), at(2)), r = at(3);
      blob(px, y + at(1), pz, r, r);
    }
  }
}
function castHouse({ post }, house, y) {
  const plan = housePlan(house), { out } = placeAt(house.x, house.z, house.yaw), { main, wing, annex, eave } = plan, own = { ...plan, annex: null, door: [Infinity, Infinity] };
  const EAVES = 0.25, x0 = main.x0 - (annex?.out || 0) - EAVES, x1 = main.x1 + (annex?.out || 0) + EAVES, z1 = (wing?.z1 ?? main.z1) + EAVES;
  for (let v = main.z0 - EAVES; v <= z1; v += PIXEL * 0.7) for (let u = x0; u <= x1; u += PIXEL * 0.7) {
    const [px, pz] = out(u, v);
    if (covers(own, u, v)) post(px, pz, y, y + roofHeight(plan, u, v));
    else if (covers(own, u, v, EAVES)) { const roof = y + roofHeight(plan, u, v); post(px, pz, roof - 0.1, roof); }
    else if (annex && v > annex.z0 && v < annex.z1 && (annex.side > 0 ? u > main.x1 && u < main.x1 + annex.out : u < main.x0 && u > main.x0 - annex.out)) { const roof = y + Math.min(1.5, eave * 0.8); post(px, pz, roof - 0.1, roof); }
  }
}
/** The hall of the village, and the houses of old saves: a box under a roof, as renderer3d.js draws them. */
function castHall({ post }, { ax, az, bx, bz, rot = 0, splitLevel }, y) {
  const { out } = placeAt((ax + bx) / 2, (az + bz) / 2, -rot), w = (bx - ax) / 2 + 0.25, d = (bz - az) / 2, low = y + (splitLevel ? 4.8 : 1.65);
  for (let v = -d; v <= d; v += PIXEL * 0.7) for (let u = -w; u <= w; u += PIXEL * 0.7) post(...out(u, v), y, low + (d - Math.abs(v)) * Math.tan(0.42));
}
/** Walls that stand by themselves. Those of a house are part of it. */
function castWall({ post }, [ax, az, bx, bz, high, thick, ofHouse], ground) {
  if (ofHouse) return;
  const long = Math.hypot(bx - ax, bz - az) || 1, [dx, dz] = [(bx - ax) / long, (bz - az) / long];
  for (let u = 0; u <= long; u += PIXEL * 0.7) for (let v = -thick / 2; v <= thick / 2; v += PIXEL * 0.7) { const x = ax + dx * u - dz * v, z = az + dz * u + dx * v, y = ground(x, z); post(x, z, y, y + high); }
}
/** Cliffs. One level more is a slope that the sun shines on, so ground casts a shadow only from the second one on. */
function castLand({ post }, map) {
  const { W, H, elev } = map, BELOW = 0.6 * ELEV;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const own = elev[x + y * W];
    let low = own;
    for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1], [x + (y & 1 ? 1 : -1), y + 1], [x + (y & 1 ? 1 : -1), y - 1]]) if (map.inb(a, b)) low = Math.min(low, elev[a + b * W]);
    if (own - low < 2) continue;
    for (let v = -CELL / 2; v <= CELL / 2; v += PIXEL * 0.7) for (let u = -CELL / 2; u <= CELL / 2; u += PIXEL * 0.7) post(hx(x, y) + u, hz(x, y) + v, low * ELEV, own * ELEV - BELOW);
  }
}

const cache = new WeakMap();
/**
 * 1 for every cell in the shade, 0 for those in the sun of `light`, a row of data/lighting.js. `trees` changes when a tree falls or burns
 * down, and only then are the shadows of the trees worked out again. A map can also carry `stands`, things that are no entities:
 * { trees: [{ x, z, yaw, scale, plan }], houses }, as on the playground.
 */
export function shadeMap(state, map, light, trees) {
  const info = state.levelInfo, stands = map.stands, houses = [...housesOf(info), ...stands?.houses || []];
  const still = [light.sun.from, light.sun.height, houses.length, info?.buildings?.length, info?.walls?.length, info?.wallRev].join();
  let own = cache.get(map);
  if (own && own.still === still && own.stands === stands && own.trees === trees) return own.shade;
  const { W, H } = map, ground = (x, z) => { const [i, j] = worldToHex(x, z); return map.el(i, j) * ELEV; };
  if (!own || own.still !== still || own.stands !== stands) {
    const all = beams(map, sunWay(light.sun));
    castLand(all, map);
    for (const house of houses) castHouse(all, house, ground(house.x, house.z));
    for (const hall of info?.buildings || []) if (!hall.house) castHall(all, hall, ground((hall.ax + hall.bx) / 2, (hall.az + hall.bz) / 2));
    for (const wall of info?.walls || []) castWall(all, wall, ground);
    for (const tree of stands?.trees || []) castTree(all, tree, tree.plan, ground(tree.x, tree.z));
    own = { still, stands, beams: all, fixed: all.top.slice(), shade: null };
    cache.set(map, own);
  } else own.beams.top.set(own.fixed);
  own.trees = trees;
  for (const e of Object.values(state.entities)) if (e.kind === KIND.OBJECT && e.type in BURNT) {
    const tree = standingTree(state, map, e);
    castTree(own.beams, tree, tree.plan(e.type), map.el(e.x, e.y) * ELEV);
  }
  const shade = own.shade = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = x + y * W, cx = hx(x, y), cz = hz(x, y), up = map.elev[i] * ELEV;
    let n = 0;
    for (const [u, v] of SPOTS) if (own.beams.caught(cx + u, up, cz + v)) n++;
    if (n >= NEEDED) shade[i] = 1;
  }
  return shade;
}
