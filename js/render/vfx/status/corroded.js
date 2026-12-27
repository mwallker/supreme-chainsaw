// How a creature with the status "corroded" looks, in two variants. See statuses.js for the table.
//   a  pits eaten into the surface, with a rough rusty floor, a pale crust and a rim that is still wet
//   b  acid that runs down in short tongues, hisses, and leaves bare spots
// Each stack brings more damage and widens what is there. The shader and the particles use the same places.
import * as THREE from 'three';
import { hash } from '../../../rng.js';
import { MIST, DROP, BUBBLE, CHIP, STAIN } from './sprites.js';
import { corrodedPitHead, corrodedPitColor, corrodedPitShine, corrodedFilmHead, corrodedFilmColor, corrodedFilmShine } from '../../shaders/status-corroded.glsl.js';

const RUST = new THREE.Color().setRGB(0.42, 0.24, 0.12), DARK_RUST = new THREE.Color().setRGB(0.27, 0.16, 0.10), CRUST = new THREE.Color().setRGB(0.50, 0.45, 0.33);
const ACID = new THREE.Color().setRGB(0.58, 0.64, 0.25), SPILT = new THREE.Color().setRGB(0.42, 0.48, 0.17), PALE = new THREE.Color().setRGB(0.66, 0.70, 0.40), VAPOUR = new THREE.Color().setRGB(0.80, 0.79, 0.62);
const PLACES = 8, GRAVITY = 9.8, NONE = -0.12;
const SIZES = [0.135, 0.095, 0.110, 0.078, 0.095, 0.058, 0.080, 0.065]; // of the pits, in metres of a common person
const FULL = 1.07; // how much larger they are with three stacks
const SINCE = [1, 1, 1, 2, 2, 3, 3, 3]; // the stack that brings each of them

const ease = (x) => { const u = Math.max(0, Math.min(1, x)); return u * u * (3 - 2 * u); };
/** How far something loose stays behind when the body walks. */
const behind = (seconds) => 0.6 * (1 - Math.exp(-1.6 * seconds));

/** Places for the damage, far apart from each other and on different sides, so that the first three show from everywhere: on the body and not on the face, the lower legs or what the hands hold. */
function placesOf(body, seed, weigh) {
  const { spots, head, eyes, high, scale } = body, person = head.r < head.y * 0.25 && Math.abs(head.z) < head.r, unit = person ? head.y / 0.98 : scale;
  const far = (s, x, y, z) => Math.hypot(s.x - x, s.y - y, s.z - z);
  const low = person ? head.y * (body.legs.length ? 0.36 : 0.14) : high * (body.legs.length ? 0.34 : 0.2);
  const free = spots.filter((s) => s.y > low && s.ny > -0.35 && !(person && Math.hypot(s.x, s.z) > 0.305 * unit) && eyes.every((e) => far(s, ...e) > 0.17 * scale) && (person || body.legs.length || far(s, body.x, high / 2, body.z) > high * 0.42));
  const from = free.length >= PLACES ? free : spots, found = [];
  // On a tail or an arm there is little to see: a place is worth more with much surface round it.
  const wide = (s) => Math.min(4, spots.filter((q) => far(s, q.x, q.y, q.z) < 0.24 * scale && s.nx * q.nx + s.ny * q.ny + s.nz * q.nz > 0.5).length);
  const worth = from.map((s, i) => weigh(s) * wide(s) * (0.8 + 0.4 * hash(i, 21, seed)) * (far(s, head.x, head.y, head.z) < head.r * 1.6 && (person || body.legs.length) ? 0.3 : 1));
  while (found.length < PLACES) {
    const apart = found.length < 3 ? 0.25 : 0;
    let best = 0, most = -1;
    from.forEach((s, i) => {
      const value = worth[i] * Math.min(0.9, ...found.map((q) => far(s, q.x, q.y, q.z) / scale + apart * (1 - s.nx * q.nx - s.ny * q.ny - s.nz * q.nz)));
      if (value > most) { most = value; best = i; }
    });
    found.push(from[best]);
  }
  return found;
}
/** Which way a liquid runs from a place on the surface. On a flat top it runs outwards. */
function downFrom({ x, z, nx, ny, nz }, body) {
  const way = new THREE.Vector3(nx * ny, ny * ny - 1, nz * ny);
  if (way.length() < 0.35) way.set(x - body.x, 0, z - body.z).addScaledVector(new THREE.Vector3(nx, ny, nz), -((x - body.x) * nx + (z - body.z) * nz));
  return way.lengthSq() > 1e-6 ? way.normalize() : way.set(0, -1, 0);
}
/** A slime is one large lump and has room for more, and so has the back of an animal. */
const roomOf = ({ legs, head, high }) => (legs.length === 4 ? 1.15 : !legs.length && head.r > high * 0.3 ? 1.45 : 1);

/** The number of stacks, which grows smoothly when another one comes. */
function eaten(layer, dt) {
  const { data, n } = layer;
  data.n = data.n === undefined ? n.value : data.n + (n.value - data.n) * (1 - Math.exp(-dt * 2.5));
  return data.n;
}
/** How much of damage number i there is, 0..1. */
const share = (i, n, k) => ease(n - SINCE[i] + 1) * ease(k * 1.5 - 0.5 * i / PLACES);

function pits(body, { data, seed }) {
  const { scale } = body, room = roomOf(body), places = placesOf(body, seed, (s) => 1 + (body.legs.length === 4 ? 1.1 : 0.45) * Math.max(0, s.ny) + 0.5 * s.y / body.high);
  const list = places.map((s) => new THREE.Vector4(s.x / scale, s.y / scale, s.z / scale, NONE)), normal = new THREE.Vector3(), side = new THREE.Vector3();
  // A bite out of the edge of each, so that none is round.
  data.bites = places.map((s, i) => {
    const a = 2 * Math.PI * hash(i, 31, seed);
    normal.set(s.nx, s.ny, s.nz);
    side.set(Math.cos(a), Math.sin(a), hash(i, 32, seed) - 0.5).addScaledVector(normal, -(Math.cos(a) * s.nx + Math.sin(a) * s.ny + (hash(i, 32, seed) - 0.5) * s.nz)).normalize();
    list.push(new THREE.Vector4(0, 0, 0, NONE));
    return side.clone();
  });
  data.places = places; data.list = list; data.sizes = SIZES.map((size, i) => size * room * (0.88 + 0.24 * hash(i, 33, seed)));
  // Clean skin stays between them, even when all are there: a later one is no larger than its place allows.
  data.sizes.forEach((size, i) => {
    for (let j = 0; j < i; j++) data.sizes[i] = Math.max(0.042, Math.min(data.sizes[i], (Math.hypot(list[i].x - list[j].x, list[i].y - list[j].y, list[i].z - list[j].z) - 0.05) / (1.2 * FULL) - data.sizes[j]));
  });
  return { corrodedPits: { value: list } };
}

function tongues(body, { data, seed }) {
  const { scale, high } = body, room = roomOf(body), places = placesOf(body, seed, (s) => (0.2 + 1.5 * Math.min(0.75, s.y / high)) * (Math.abs(s.ny) < 0.8 ? 1 : body.legs.length === 4 ? 1.3 : 0.85));
  data.places = places;
  data.from = places.map((s) => new THREE.Vector4(s.x / scale, s.y / scale, s.z / scale, NONE));
  // Long and narrow, down to the lower edge of the body at most.
  const floor = (body.legs.length ? body.legs[0].tall : 0.03 * scale) / scale;
  data.way = places.map((s, i) => {
    const way = downFrom(s, body), long = room * (0.27 + 0.24 * hash(i, 41, seed));
    return way.multiplyScalar(way.y < -0.2 ? Math.max(0.12, Math.min(long, (s.y / scale - floor) / -way.y / 1.28)) : long * 0.7);
  });
  // A second tongue beside each, of another length, that runs while the first one dries.
  const side = new THREE.Vector3();
  places.forEach((s, i) => {
    const off = room * (0.045 + 0.03 * hash(i, 42, seed)) * (hash(i, 43, seed) < 0.5 ? -1 : 1), { x, y, z } = data.from[i];
    side.set(s.nx, s.ny, s.nz).cross(data.way[i]).normalize().multiplyScalar(off);
    side.addScaledVector(data.way[i], 0.20 + 0.25 * hash(i, 45, seed)); // it starts lower
    data.from.push(new THREE.Vector4(x + side.x, y + side.y, z + side.z, NONE));
    data.way.push(data.way[i].clone().multiplyScalar(0.45 + 0.4 * hash(i, 44, seed)));
  });
  data.run = data.way.map((v) => new THREE.Vector4(v.x, v.y, v.z, 0));
  data.full = new Array(2 * PLACES).fill(0);
  data.sizes = data.from.map((_, i) => room * (0.024 + 0.22 * SIZES[i % PLACES]) * (i < PLACES ? 1 : 0.8) * (0.88 + 0.24 * hash(i, 33, seed)));
  return { corrodedFrom: { value: data.from }, corrodedRun: { value: data.run }, corrodedFull: { value: data.full } };
}

export default {
  a: {
    name: 'pitted',
    grow: 1.2, fade: 0.9,
    skin: { head: corrodedPitHead, color: corrodedPitColor, shine: corrodedPitShine, uniforms: pits },
    update(body, k, t, dt, layer) {
      const { list, bites, sizes } = layer.data, n = eaten(layer, dt);
      for (let i = 0; i < PLACES; i++) {
        const there = share(i, n, k), pit = list[i], bite = list[i + PLACES], r = sizes[i] * (0.80 + 0.09 * n), side = bites[i];
        pit.w = NONE + (r - NONE) * there;
        bite.set(pit.x + side.x * r * 0.85, pit.y + side.y * r * 0.85, pit.z + side.z * r * 0.85, NONE + (r * 0.52 - NONE) * there);
      }
    },
    air(body, k, t, air, { data, seed }) {
      const { scale, move } = body, { places, bites, list, n } = data, many = 3 + Math.round(n * 2);
      // Flakes of rust come loose at the edge of a pit, fall, and lie there for a while.
      for (let i = 0; i < many; i++) {
        const life = 4.2 + 0.5 * (i % 3), u = t / life + i * 0.37 + seed * 0.17, turn = Math.floor(u), age = (u - turn) * life, at = Math.floor(hash(i, turn, seed) * PLACES), r = list[at].w * scale;
        if (r <= 0) continue;
        const s = places[at], side = bites[at], out = r * 0.8, y0 = s.y + side.y * out, fall = Math.sqrt(2 * Math.max(0.02, y0) / (0.6 * GRAVITY)), air_ = Math.min(age, fall), late = behind(age) * 0.4 + Math.max(0, age - fall);
        const off = 0.015 * scale + 0.10 * scale * air_, x = s.x + side.x * out + s.nx * off - move.x * late, z = s.z + side.z * out + s.nz * off - move.z * late;
        const size = scale * (0.026 + 0.026 * hash(i, turn, seed + 3)), color = i % 3 === 2 ? CRUST : i % 2 ? DARK_RUST : RUST, look = hash(i, turn, seed + 7);
        if (age < fall) air.sprite(CHIP, x, y0 - 0.3 * GRAVITY * age * age, z, size * (0.45 + 0.55 * Math.abs(Math.cos(age * 7 + i))), size, color, k * Math.min(1, age * 10), look, age * 5 + i);
        else air.flat(CHIP, x, z, size * 1.15, size, color, k * Math.min(1, (life - age) * 1.2), look, i * 1.7);
      }
      // The wet rim still fizzes a little.
      for (let i = 0; i < 2 + n; i++) {
        const u = t * (0.75 + 0.12 * i) + i * 0.41 + seed * 0.23, turn = Math.floor(u), age = u - turn, at = Math.floor(hash(i, turn, seed + 11) * PLACES), r = list[at].w * scale;
        if (r <= 0) continue;
        const s = places[at], side = bites[at], turned = hash(i, turn, seed + 12) < 0.5 ? 1.45 : -0.95, size = scale * (0.016 + 0.018 * hash(i, turn, seed + 13)) * Math.sqrt(Math.min(1, age * 2));
        air.sprite(BUBBLE, s.x + side.x * r * turned + s.nx * size * 0.4, s.y + side.y * r * turned + s.ny * size * 0.4, s.z + side.z * r * turned + s.nz * size * 0.4, size, size, ACID, 0.9 * k, i * 0.31, 0, age);
      }
    },
  },
  b: {
    name: 'hissing acid',
    grow: 1.2, fade: 0.9,
    skin: { head: corrodedFilmHead, color: corrodedFilmColor, shine: corrodedFilmShine, uniforms: tongues },
    update(body, k, t, dt, layer) {
      const { from, run, way, full, sizes } = layer.data, { seed } = layer, n = eaten(layer, dt), more = Math.max(0, n - 2), long = 0.70 + 0.16 * n + 0.10 * more;
      for (let i = 0; i < 2 * PLACES; i++) {
        const at = i % PLACES, there = share(at, n, k), life = 8 + 3 * hash(at, 51, seed), u = t / life + at * 0.37 + (i < PLACES ? 0 : 0.5), age = u - Math.floor(u);
        from[i].w = NONE + (sizes[i] * (0.76 + 0.12 * n + 0.04 * more) - NONE) * there;
        // The film creeps down, rests, dries up, and wells out again above.
        run[i].set(way[i].x * long, way[i].y * long, way[i].z * long, 0.25 + 0.75 * (1 - (1 - Math.min(1, age / 0.55)) ** 2));
        full[i] = Math.min(1, age * 14, (1 - age) * 9);
      }
    },
    air(body, k, t, air, { data, seed }) {
      const { scale, move } = body, { places, from, run, full, n } = data;
      // Thin vapour rises where the acid works.
      for (let i = 0; i < 3 + 2 * n; i++) {
        const rate = 0.42 + 0.05 * (i % 3), u = t * rate + i * 0.37 + seed * 0.17, turn = Math.floor(u), age = u - turn, at = i % PLACES;
        if (from[at].w <= 0) continue;
        const s = places[at], late = behind(age / rate), size = scale * (0.15 + 0.26 * age), sway = 0.05 * scale * age * Math.sin(t * 1.3 + i * 2.1), off = scale * (0.07 + 0.17 * age);
        air.sprite(MIST, s.x + s.nx * off + sway - move.x * late, s.y + scale * (0.04 + 0.42 * age), s.z + s.nz * off - move.z * late, size, size * 1.7, VAPOUR, 0.52 * k * full[at] * Math.sin(Math.PI * Math.sqrt(age)), (i * 0.23 + turn * 0.31) % 1, 0, 0.55 * age);
      }
      // Froth stands off the film and bursts,
      for (let i = 0; i < 1 + n; i++) {
        const u = t * (0.62 + 0.09 * (i % 4)) + i * 0.41 + seed * 0.23, turn = Math.floor(u), age = u - turn, at = Math.floor(hash(i, turn, seed + 11) * PLACES), a = from[at], r = run[at];
        if (a.w <= 0 || full[at] < 0.6) continue;
        const s = places[at], along = r.w * (0.78 + 0.22 * hash(i, turn, seed + 12)), size = scale * (0.016 + 0.018 * hash(i, turn, seed + 13)) * Math.sqrt(Math.min(1, age * 1.6)), off = size * 0.35;
        air.sprite(BUBBLE, (a.x + r.x * along) * scale + s.nx * off, (a.y + r.y * along) * scale + s.ny * off, (a.z + r.z * along) * scale + s.nz * off, size, size, PALE, 0.9 * k, i * 0.31, 0, age);
      }
      // and a drop falls from the end of a tongue now and then, and smokes on the ground.
      for (let i = 0; i < 1 + n; i++) {
        const u = t * 0.36 + i * 0.29 + seed * 0.31, turn = Math.floor(u), age = (u - turn) / 0.36, at = Math.floor(hash(i, turn, seed + 21) * PLACES), a = from[at], r = run[at];
        if (a.w <= 0) continue;
        const s = places[at], size = scale * 0.042, y = (a.y + r.y * r.w) * scale - 0.5 * GRAVITY * age * age, fallen = Math.sqrt(2 * Math.max(0.02, (a.y + r.y * r.w) * scale) / GRAVITY), late = behind(Math.min(age, fallen)) + Math.max(0, age - fallen);
        const x = (a.x + r.x * r.w) * scale + s.nx * (0.03 + 0.1 * Math.min(age, fallen)) * scale - move.x * late, z = (a.z + r.z * r.w) * scale + s.nz * (0.03 + 0.1 * Math.min(age, fallen)) * scale - move.z * late;
        if (age < fallen) { air.sprite(DROP, x, y, z, size, size * 1.6, ACID, 0.95 * k * Math.min(1, age * 12)); continue; }
        const since = (age - fallen) / (1 / 0.36 - fallen), spot = scale * (0.07 + 0.03 * Math.min(1, since * 8));
        air.flat(STAIN, x, z, spot * 1.15, spot, SPILT, 0.75 * k * (1 - since), (turn * 0.37 + i * 0.13) % 1, i, 0.15);
        air.sprite(MIST, x, scale * (0.06 + 0.16 * since), z, scale * (0.10 + 0.14 * since), scale * (0.14 + 0.18 * since), VAPOUR, 0.5 * k * (1 - since), i * 0.21, 0, 0.5 * since);
      }
    },
  },
};
