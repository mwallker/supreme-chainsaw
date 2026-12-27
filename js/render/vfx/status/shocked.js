// How a creature with the status "shocked" looks, in two variants. See statuses.js for the table.
// A strike comes about once a second: an arc, a weaker second one along the same way, and marks on the body that cool until the next.
// In between, a weak charge stays on the skin and a small arc jumps here and there, so that the status can be seen in a still moment too.
import * as THREE from 'three';
import { hash } from '../../../rng.js';
import { MIST, EMBER, STAIN, STREAK } from './sprites.js';
import { shockedOverHead, shockedOverColor, shockedOverShine, shockedDownHead, shockedDownColor, shockedDownShine, shockedArcVertex, shockedArcFragment } from '../../shaders/status-shocked.glsl.js';

const BLUE = new THREE.Color().setRGB(0.35, 0.55, 1.0), PALE = new THREE.Color().setRGB(0.70, 0.84, 1.0);
const SMOKE = new THREE.Color().setRGB(0.66, 0.67, 0.74), SCORCH = new THREE.Color().setRGB(0.10, 0.09, 0.11);
const V = new THREE.Vector3();
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const vectors = (n) => Array.from({ length: n }, () => new THREE.Vector3());

// ------------------------------------------------------------ when it strikes
// The last strike: its number, how long ago it was, how long until the next, how long since the one before; how bright its arc and its light are now.
const HELD = 0.3; // for so long a place on the ground moves with the feet, then it stays behind
const beat = { n: 0, age: 0, next: 0, before: 0, power: 1, arc: 0, flash: 0, after: 0 };
const startOf = (n, seed, length, slack) => (n - hash(seed, 5, 1)) * length + slack * hash(n, seed, 2);
function strike(t, seed, length, slack) {
  let n = Math.floor(t / length + hash(seed, 5, 1));
  if (startOf(n, seed, length, slack) > t) n--;
  const age = t - startOf(n, seed, length, slack), power = hash(n, seed, 3) < 0.18 ? 0.6 : 0.8 + 0.2 * hash(n, seed, 4);
  beat.n = n; beat.age = age; beat.power = power;
  beat.next = startOf(n + 1, seed, length, slack) - t;
  beat.before = t - startOf(n - 1, seed, length, slack);
  beat.arc = power * (age < 0.08 ? 1 : age < 0.12 ? 0.2 : clamp((0.32 - age) / 0.09, 0, 0.9));
  beat.flash = power * (Math.exp(-age * 12) + 0.8 * Math.exp(-(((age - 0.16) / 0.055) ** 2)));
  beat.after = power * Math.exp(-age * 1.25);
}

// The small arc of the pause: the number of its place, its shape there, how bright it is. It goes out for a moment before each new place.
const small = { place: 0, wave: 0, live: 0 };
function between(n, from) {
  const at = (beat.age - from) / 0.31, place = Math.floor(at), u = at - place - 0.10 * hash(n, place, 71), long = 0.62 + 0.24 * hash(n, place, 72);
  small.place = place; small.wave = u < 0.4 ? 0 : 1;
  small.live = at < 0 || u < 0 || u > long || hash(n, place, 73) < 0.06 ? 0 : 1 - 0.35 * u / long;
}

// ------------------------------------------------------------ the arcs
/** One mesh for all arcs of a body: ribbons along chains of nodes. `chains` says how many nodes each has. */
function ribbons(chains, { nodes, live }) {
  const links = [], more = [], index = [];
  let first = 0;
  chains.forEach((count, chain) => {
    for (let i = 0; i < count; i++) {
      const at = links.length / 3;
      for (const side of [-1, 0, 1]) { links.push(first + i, first + Math.max(0, i - 1), first + Math.min(count - 1, i + 1)); more.push(chain, side, i / (count - 1)); }
      if (i) index.push(at - 3, at - 2, at, at, at - 2, at + 1, at - 2, at - 1, at + 1, at + 1, at - 1, at + 2);
    }
    first += count;
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(links, 3));
  geometry.setAttribute('more', new THREE.Float32BufferAttribute(more, 3));
  geometry.setIndex(index);
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    defines: { NODES: first, CHAINS: chains.length }, uniforms: { shocked_nodes: { value: nodes }, shocked_live: { value: live } },
    vertexShader: shockedArcVertex, fragmentShader: shockedArcFragment,
    transparent: true, depthWrite: false, toneMapped: false, premultipliedAlpha: true, side: THREE.DoubleSide, forceSinglePass: true,
  }));
  mesh.frustumCulled = false; // its places are known only to the shader
  mesh.renderOrder = 5;
  return mesh;
}
const total = (chains) => chains.reduce((a, b) => a + b, 0);

/** Lays the nodes of a chain along `many` points, in sharp unequal bends. `wave` changes some of the bends for the second pulse. */
function lay(nodes, first, count, points, from, many, wide, narrow, jag, n, wave, body) {
  for (let i = 0; i < count; i++) {
    const end = i === 0 || i === count - 1, u = end ? i / (count - 1) : (i + 0.7 * (hash(n, i, 61) - 0.5)) / (count - 1), f = u * (many - 1), j = Math.min(many - 2, Math.floor(f));
    V.copy(points[from + j]).lerp(points[from + j + 1], f - j);
    if (!end) {
      V.x += jag * (hash(n, i, 62) - 0.5 + 0.5 * (hash(n + wave, i, 65) - 0.5));
      V.y += jag * (hash(n, i, 63) - 0.5 + 0.5 * (hash(n + wave, i, 66) - 0.5));
      V.z += jag * (hash(n, i, 64) - 0.5 + 0.5 * (hash(n + wave, i, 67) - 0.5));
      if (body) outside(body, V, 0.015 * body.scale, Math.hypot(V.x - body.x, V.z - body.z) + 0.06 * body.scale);
    }
    nodes[first + i].set(V.x, V.y, V.z, (wide + (narrow - wide) * u) * (end ? 1 : 0.7 + 0.6 * hash(n, i, 68)));
  }
}

/** Moves a place out of the body, so that an arc passes round it and not through it, but no farther from the middle than `most`. */
function outside(body, v, gap, most = 9) {
  const x = v.x - body.x, z = v.z - body.z, r = Math.max(0.001, Math.hypot(x, z));
  const out = clamp(Math.min(most, body.reachAt(clamp(v.y / body.high, 0, 1), Math.atan2(z, x)) + gap) - r, 0, 0.3 * body.scale) / r;
  v.x += x * out; v.z += z * out;
}
function shift(v, n) { v.set(hash(n, 1, 21) * 7, hash(n, 2, 21) * 7, hash(n, 3, 21) * 7); }

// ------------------------------------------------------------ A: where the arcs jump over the body
const OVER = [17, 6, 5, 11, 5, 7]; // the arc, two forks of it, a smaller arc elsewhere, its fork, the small one of the pause

/** Pairs of places on a body that an arc can jump between: hands and weapon first, then what sticks out most. The face and the feet stay free. */
function pairsOf(body) {
  const { spots, head, eyes, scale: s, high, legs } = body, far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), low = Math.max(0.28 * high, legs[0]?.tall || 0);
  const face = (p) => (body.r.head && far(p, head) < 1.2 * head.r) || eyes.some(([x, y, z]) => Math.hypot(p.x - x, p.y - y, p.z - z) < 0.14 * s);
  const clear = spots.filter((p) => p.y > low && !face(p)), from = clear.length > 12 ? clear : spots;
  const points = body.r.hands ? body.hands.filter(([, y]) => y > low).map(([x, y, z]) => ({ x, y, z, metal: true })) : []; // not the paws
  while (points.length < 12) {
    let best, most = -1;
    for (const p of from) {
      const free = points.reduce((d, q) => Math.min(d, far(p, q)), 9) * (0.7 + 0.3 * p.y / high + 0.2 * p.ny);
      if (free > most) { most = free; best = p; }
    }
    points.push({ x: best.x + 0.012 * best.nx, y: best.y + 0.012 * best.ny, z: best.z + 0.012 * best.nz });
  }
  const pairs = [], all = [], mid = new THREE.Vector3();
  points.forEach((a, i) => points.slice(i + 1).forEach((b) => {
    const pair = { a, b, metal: !!(a.metal || b.metal), long: far(a, b) };
    mid.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    const { x, z } = mid;
    outside(body, mid, 0);
    all.push(pair);
    if (pair.long > 0.24 * s && pair.long < (pair.metal ? 1.05 : 0.75) * s && Math.hypot(mid.x - x, mid.z - z) < 0.2 * s) pairs.push(pair);
  }));
  const usable = pairs.length ? pairs : all;
  const short = usable.filter((p) => p.long < 0.55 * s), squat = body.widest > 0.55 * high;
  // A beast or a slime is seen from above: there the arcs cross its back.
  const back = squat ? backOf(body, spots.filter((p) => p.ny > 0.25 && p.y > 0.45 * high && !eyes.some(([x, y, z]) => Math.hypot(p.x - x, p.y - y, p.z - z) < 0.18 * s)), far) : [];
  // For the small arcs: from each hand and the weapon to what is near, and over the top of the head.
  const near = (a, list) => list.reduce((best, b) => (Math.abs(far(a, b) - 0.28 * s) < Math.abs(far(a, best) - 0.28 * s) ? b : best)), crown = spots.filter((p) => p.y > head.y + 0.3 * head.r && !eyes.some(([x, y, z]) => Math.hypot(p.x - x, p.y - y, p.z - z) < 0.12 * s));
  const little = points.filter((p) => p.metal).map((a) => ({ a, b: near(a, from) }));
  if (crown.length > 1) for (let i = 0; i < 2; i++) { const a = crown[i * (crown.length >> 1)]; little.push({ a, b: near(a, crown.filter((p) => p !== a)) }); }
  return { pairs: usable, metal: usable.filter((p) => p.metal), short: short.length ? short : usable, back, little: back.length ? back : little.length ? little : usable };
}

/** Pairs that lead over the back of a body, with how far an arc has to rise at a third and at two thirds of the way to stay above it. */
function backOf(body, top, far) {
  const { scale: s, widest } = body, pairs = [];
  top.forEach((a, i) => top.slice(i + 1).forEach((b) => {
    const long = far(a, b), rise = (u) => {
      const x = a.x + (b.x - a.x) * u, y = a.y + (b.y - a.y) * u, z = a.z + (b.z - a.z) * u;
      return top.reduce((most, p) => (Math.hypot(p.x - x, p.z - z) < 0.16 * s ? Math.max(most, p.y - y + 0.07 * s) : most), 0.04 * s + 0.16 * long);
    };
    pairs.push({ a, b, long, rise: [rise(0.34), rise(0.68), rise(0.5)] });
  }));
  const large = pairs.filter((p) => p.long > 0.8 * widest && p.long < 1.7 * widest);
  return large.length ? large : pairs.sort((p, q) => q.long - p.long).slice(0, 6);
}

/** A place on the way from a to b, off the straight line and clear of the body: round it, or over its back. */
function bend(body, v, { a, b, rise }, u, n, i) {
  const s = body.scale;
  v.set(a.x + (b.x - a.x) * u + 0.10 * s * (hash(n, i, 11) - 0.5), a.y + (b.y - a.y) * u + s * (0.02 + 0.09 * hash(n, i, 12)), a.z + (b.z - a.z) * u + 0.10 * s * (hash(n, i, 13) - 0.5));
  if (rise) v.y += rise[i - 1];
  else outside(body, v, s * (0.05 + 0.07 * hash(n, i, 14)), Math.hypot(v.x - body.x, v.z - body.z) + 0.15 * s);
}
const pick = (list, n, i) => list[Math.floor(hash(n, i, 7) * list.length)];

/** A fork that finds nothing to hold on to: from a node away from the body. */
function fork(body, d, from, first, count, long, n) {
  const { tips, nodes } = d, { x, y, z, w } = nodes[from], r = Math.max(0.05, Math.hypot(x - body.x, z - body.z)), turn = 1.6 * (hash(n, 1, 42) - 0.5), cos = Math.cos(turn), sin = Math.sin(turn), ox = (x - body.x) / r, oz = (z - body.z) / r;
  tips[0].set(x, y, z);
  tips[1].set(x + (ox * cos - oz * sin) * long, y + (1.1 * hash(n, 2, 42) - 0.3) * long, z + (oz * cos + ox * sin) * long);
  lay(nodes, first, count, tips, 0, 2, 0.75 * w, 0.2 * w, 0.4 * long, n, 0, null);
}

/** What is left of the charge jumps a short way, each time at another place: hand, weapon, head, or the back. */
function crackleOver(body, d) {
  const key = d.n * 40 + small.place * 2 + small.wave;
  if (d.key === key) return;
  d.key = key;
  const { little } = d.places, s = body.scale, { last } = d, { a, b, rise } = little[(Math.floor(hash(d.n, 0, 9) * little.length) + small.place) % little.length], far = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), part = Math.min(1, 0.42 * s / Math.max(far, 0.01)), n = d.n + small.place * 17;
  last[0].copy(a); last[2].copy(b).lerp(last[0], 1 - part);
  if (rise) last[2].y += 1.2 * part * rise[0];
  last[1].copy(last[0]).lerp(last[2], 0.5); last[1].y += 0.07 * s;
  if (!rise) outside(body, last[1], 0.05 * s, Math.hypot(last[1].x - body.x, last[1].z - body.z) + 0.10 * s);
  lay(d.nodes, 44, 7, last, 0, 3, 0.080 * s, 0.060 * s, 0.09 * s, n, small.wave, null);
}

/** Chooses the arcs of a new strike, and shakes them for its second pulse. */
function routeOver(body, layer) {
  const d = layer.data, n = beat.n + layer.seed * 131, wave = beat.age > 0.1 ? 1 : 0, { path, side, nodes } = d, s = body.scale;
  if (d.n === n && d.wave === wave) return;
  if (d.n !== n) {
    const { pairs, metal, short, back } = d.places, main = back.length ? pick(back, n, 1) : metal.length && hash(n, 0, 6) < 0.6 ? pick(metal, n, 1) : pick(pairs, n, 2);
    path[0].copy(main.a); path[3].copy(main.b);
    bend(body, path[1], main, 0.34, n, 1); bend(body, path[2], main, 0.68, n, 2);
    // The second arc is somewhere else, so that one of them is seen from any side.
    let other = null, most = -1;
    for (let i = 0; i < 5; i++) {
      const pair = pick(back.length && i < 3 ? back : short, n, 3 + i), away = Math.hypot((pair.a.x + pair.b.x) / 2 - path[1].x, (pair.a.y + pair.b.y) / 2 - path[1].y, (pair.a.z + pair.b.z) / 2 - path[1].z);
      if (away > most) { most = away; other = pair; }
    }
    side[0].copy(other.a); side[2].copy(other.b);
    bend(body, side[1], other, 0.5, n, 3);
    d.over = !!main.rise; d.across = !!other.rise;
    shift(d.shift, n);
  }
  d.n = n; d.wave = wave;
  const wide = d.places.back.length ? 1.25 * s : s;
  lay(nodes, 0, 17, path, 0, 4, 0.100 * wide, 0.085 * wide, 0.10 * s, n, wave, d.over ? null : body);
  fork(body, d, 5 + (n & 1), 17, 6, (0.16 + 0.14 * hash(n, 1, 43)) * s, n + wave);
  fork(body, d, 11, 23, 5, (0.10 + 0.10 * hash(n, 2, 43)) * s, n + 5 + wave);
  lay(nodes, 28, 11, side, 0, 3, 0.070 * wide, 0.055 * wide, 0.085 * s, n + 9, wave, d.across ? null : body);
  fork(body, d, 32, 39, 5, (0.08 + 0.09 * hash(n, 3, 43)) * s, n + 11 + wave);
}

// ------------------------------------------------------------ B: where the arcs go into the ground
const DOWN = [15, 15, 11, 11, 11, 11, 11, 5, 5, 5, 9]; // two arcs along the legs, five that creep over the ground, twigs of three of them, the small one of the pause
const CREEP = 30, TWIG = 85, SMALL = 100;

/** Where arcs can go into the ground: outside of each leg, or all round a body without legs. `angle` leads away from the body, `from` is a place above on the leg or the hem. */
function rootsOf(body) {
  const { legs, scale: s, high } = body, roots = legs.map(({ x, z, r, tall }) => {
    const angle = Math.atan2(z - body.z + (legs.length < 3 ? 0.5 * Math.abs(x - body.x) : 0), x - body.x);
    return { angle, x: x + Math.cos(angle) * (r + 0.09 * s), z: z + Math.sin(angle) * (r + 0.09 * s), from: { x: x + Math.cos(angle) * r, y: tall, z: z + Math.sin(angle) * r } };
  });
  if (!roots.length) for (let i = 0; i < 5; i++) {
    const angle = 0.6 + i * 1.257, far = body.reachAt(0, angle) + 0.07 * s, up = body.reachAt(0.26, angle);
    roots.push({ angle, x: body.x + Math.cos(angle) * far, z: body.z + Math.sin(angle) * far, from: { x: body.x + Math.cos(angle) * up, y: 0.26 * high, z: body.z + Math.sin(angle) * up } });
  }
  return roots;
}

/** Chooses the arcs of a new strike, two of them from the hips to the ground, and lets those on the ground crackle. */
function routeDown(body, layer) {
  const d = layer.data, n = beat.n + layer.seed * 131, wave = beat.age > 0.1 ? 1 : 0, s = body.scale, { path, old, roots, nodes, angle } = d;
  if (d.n !== n) {
    const first = Math.floor(hash(n, 1, 7) * roots.length), step = 1 + Math.floor(hash(n, 2, 7) * (roots.length - 1));
    for (let i = 0; i < 2; i++) {
      const root = roots[(first + i * step) % roots.length], top = path[i * 3], knee = path[i * 3 + 1], foot = path[i * 3 + 2];
      old[i].copy(foot);
      foot.set(root.x + 0.08 * s * (hash(n, i, 8) - 0.5), 0, root.z + 0.08 * s * (hash(n, i, 9) - 0.5));
      foot.y = body.gy(foot.x, foot.z) + 0.02;
      const level = 0.46 + 0.20 * hash(n, i, 10), turn = root.angle + 0.5 * (hash(n, i, 11) - 0.5), far = Math.min(body.reachAt(level, turn), Math.hypot(foot.x - body.x, foot.z - body.z) + 0.12 * s);
      top.set(body.x + Math.cos(turn) * far, level * body.high, body.z + Math.sin(turn) * far);
      knee.copy(top).lerp(foot, 0.52);
      knee.x += 0.10 * s * (hash(n, i, 12) - 0.5); knee.z += 0.10 * s * (hash(n, i, 13) - 0.5);
      outside(body, knee, 0.03 * s, Math.hypot(foot.x - body.x, foot.z - body.z) + 0.10 * s);
      if (d.n === null) old[i].copy(foot);
      angle[i] = root.angle;
    }
    shift(d.shift, n);
  }
  if (d.n !== n || d.wave !== wave) for (let i = 0; i < 2; i++) lay(nodes, i * 15, 15, path, i * 3, 3, 0.080 * s, 0.105 * s, 0.09 * s, n + i, wave, null);
  const crackle = Math.floor(beat.age / 0.075), left = Math.max(0, beat.age - HELD);
  if (beat.age < 0.6 && (d.n !== n || d.crackle !== crackle)) for (let j = 0; j < 5; j++) {
    // Over the earth in low hops: flat on it, grass would hide them.
    const foot = path[(j & 1) * 3 + 2], way = angle[j & 1] + ((j >> 1) - 1) * 0.95 + 0.5 + 0.7 * (hash(n, j, 53) - 0.5) - 0.5 * (j & 1), long = (0.40 + 0.36 * hash(n, j, 54)) * s, first = CREEP + j * 11;
    const { creep } = d, cos = Math.cos(way), sin = Math.sin(way), aside = 0.22 * long * (hash(n, j, 55) - 0.5);
    const x = foot.x - body.move.x * left, z = foot.z - body.move.z * left;
    creep[0].set(x, foot.y, z);
    creep[1].set(x + cos * long * 0.5 - sin * aside, 0, z + sin * long * 0.5 + cos * aside);
    creep[2].set(x + cos * long, 0, z + sin * long);
    lay(nodes, first, 11, creep, 0, 3, 0.080 * s, 0.036 * s, 0.12 * s, n * 3 + j, crackle, null);
    for (let i = 1; i < 11; i++) { const node = nodes[first + i]; node.y = body.gy(node.x, node.z) + (i === 10 ? 0.02 : 0.04 + 0.09 * hash(n + crackle, i, 57)) * s; }
    if (j > 2) continue;
    const from = nodes[first + 4], turn = way + (hash(n, j, 58) < 0.5 ? -0.9 : 0.9), twig = 0.36 * long;
    d.tips[0].set(from.x, from.y, from.z);
    d.tips[1].set(from.x + Math.cos(turn) * twig, 0, from.z + Math.sin(turn) * twig);
    d.tips[1].y = body.gy(d.tips[1].x, d.tips[1].z) + 0.03 * s;
    lay(nodes, TWIG + j * 5, 5, d.tips, 0, 2, 0.050 * s, 0.016 * s, 0.06 * s, n + j, crackle, null);
  }
  d.n = n; d.wave = wave; d.crackle = crackle;
}

/** What is left of the charge jumps from one foot to the ground, each time from another one. */
function crackleDown(body, d) {
  const key = d.n * 40 + small.place * 2 + small.wave;
  if (d.key === key) return;
  d.key = key;
  const { roots, last, nodes } = d, s = body.scale, n = d.n + small.place * 17, { angle, x, z, from } = roots[(Math.floor(hash(d.n, 0, 9) * roots.length) + small.place) % roots.length], way = angle + 1.4 * (hash(n, 1, 74) - 0.5), long = (0.26 + 0.16 * hash(n, 2, 74)) * s;
  last[0].copy(from);
  last[1].set(x, body.gy(x, z) + 0.03 * s, z);
  last[2].set(x + Math.cos(way) * long, 0, z + Math.sin(way) * long);
  last[2].y = body.gy(last[2].x, last[2].z) + 0.02 * s;
  lay(nodes, SMALL, 9, last, 0, 3, 0.070 * s, 0.060 * s, 0.09 * s, n, small.wave, null);
  for (let i = 5; i < 8; i++) { const node = nodes[SMALL + i]; node.y = body.gy(node.x, node.z) + (0.04 + 0.08 * hash(n + small.wave, i, 75)) * s; }
}

// ------------------------------------------------------------ sparks and smoke
/** Splinters of light that fly off where an arc touches, and fall. */
function splinters(air, at, n, count, s, k) {
  for (let i = 0; i < count; i++) {
    const life = 0.16 + 0.22 * hash(n, i, 31), a = beat.age, u = a / life;
    if (u >= 1) continue;
    const turn = hash(n, i, 32) * 6.283, fast = s * (0.5 + 1.1 * hash(n, i, 33)), vx = Math.cos(turn) * fast, vz = Math.sin(turn) * fast, up = s * (0.3 + 1.3 * hash(n, i, 34)), vy = up - 5 * a;
    const x = at.x + vx * a, y = at.y + up * a - 2.5 * a * a, z = at.z + vz * a, tail = 0.045 + 0.03 * hash(n, i, 35);
    air.line(STREAK, x - vx * tail, y - vy * tail, z - vz * tail, x, y, z, 0.030 * s, PALE, k * (1 - u * u), 0, 0, 1);
  }
}

/** A thin wisp that rises from a scorched place. */
function smoke(air, x, y, z, age, s, strength, seed) {
  const u = (age - 0.12) / 1.5;
  if (u <= 0 || u >= 1) return;
  const size = (0.24 + 0.36 * u) * s;
  air.sprite(MIST, x + 0.05 * s * Math.sin(u * 5 + seed), y + (0.08 + 0.50 * u) * s, z, size, size * 1.6, SMOKE, strength * Math.min(1, u * 6) * (1 - u) ** 0.7, hash(seed, 1, 61), 0, 0.7 * u);
}

export default {
  a: {
    name: 'arcs over the body',
    grow: 0.25, fade: 0.5,
    skin: {
      head: shockedOverHead, color: shockedOverColor, shine: shockedOverShine,
      uniforms(body, layer) {
        const d = Object.assign(layer.data, { n: null, wave: 0, places: pairsOf(body), path: vectors(4), side: vectors(3), last: vectors(3), tips: vectors(2), shift: new THREE.Vector3() });
        d.nodes = Array.from({ length: total(OVER) }, () => new THREE.Vector4()); d.live = OVER.map((_, i) => (i === 0 || i === 3 || i === 5 ? new THREE.Vector3(0, -0.2, 1.2) : new THREE.Vector3(0, -0.2, 1)));
        return d.own = { shocked_flash: { value: 0 }, shocked_after: { value: 0 }, shocked_fresh: { value: 0 }, shocked_spark: { value: new THREE.Vector4() }, shocked_shift: { value: d.shift }, shocked_path: { value: d.path }, shocked_side: { value: new THREE.Vector4() } };
      },
    },
    build(body, layer) {
      const mesh = ribbons(OVER, layer.data);
      mesh.userData.follow = true;
      return mesh;
    },
    update(body, k, t, dt, layer) {
      strike(t, layer.seed, 0.78, 0.36);
      routeOver(body, layer);
      const { own, side, last, live, n } = layer.data;
      own.shocked_flash.value = beat.flash;
      own.shocked_fresh.value = beat.after;
      own.shocked_after.value = Math.max(0.42, beat.after);
      own.shocked_side.value.set(side[1].x, side[1].y, side[1].z, 0.75);
      for (let i = 0; i < 5; i++) live[i].x = k * beat.arc;
      between(n, 0.40);
      if (small.live) crackleOver(body, layer.data);
      live[5].x = k * small.live;
      own.shocked_spark.value.set(last[1].x, last[1].y, last[1].z, 0.55 * k * small.live);
    },
    air(body, k, t, air, layer) {
      strike(t, layer.seed, 0.78, 0.36);
      const { path, last, n } = layer.data, { scale: s } = body;
      air.sprite(EMBER, path[0].x, path[0].y, path[0].z, 0.24 * s, 0.24 * s, BLUE, k * beat.arc);
      air.sprite(EMBER, path[3].x, path[3].y, path[3].z, 0.32 * s, 0.32 * s, BLUE, k * beat.arc);
      between(n, 0.40);
      if (small.live) air.sprite(EMBER, last[0].x, last[0].y, last[0].z, 0.16 * s, 0.16 * s, BLUE, 0.8 * k * small.live);
      splinters(air, path[3], n, 5, s, k * beat.power);
      splinters(air, path[0], n + 1, 3, s, k * beat.power);
    },
  },
  b: {
    name: 'discharge into the ground',
    grow: 0.25, fade: 0.6,
    skin: {
      head: shockedDownHead, color: shockedDownColor, shine: shockedDownShine,
      uniforms(body, layer) {
        const d = Object.assign(layer.data, { n: null, wave: 0, crackle: 0, roots: rootsOf(body), path: vectors(6), old: vectors(2), creep: vectors(3), tips: vectors(2), angle: [0, 0], last: vectors(3), shift: new THREE.Vector3() });
        d.nodes = Array.from({ length: total(DOWN) }, () => new THREE.Vector4()); d.live = DOWN.map(() => new THREE.Vector3(0, -0.2, 1.2));
        return d.own = { shocked_flash: { value: 0 }, shocked_after: { value: 0 }, shocked_fresh: { value: 0 }, shocked_spark: { value: new THREE.Vector4() }, shocked_gather: { value: 0 }, shocked_climb: { value: 0 }, shocked_shift: { value: d.shift }, shocked_path: { value: d.path } };
      },
    },
    build(body, layer) { return ribbons(DOWN, layer.data); },
    update(body, k, t, dt, layer) {
      strike(t, layer.seed, 1.05, 0.40);
      routeDown(body, layer);
      const { own, live, last, n } = layer.data, { age, power } = beat;
      own.shocked_flash.value = beat.flash;
      own.shocked_fresh.value = beat.after;
      own.shocked_after.value = Math.max(0.36, beat.after);
      own.shocked_gather.value = clamp(1 - beat.next / 0.26, 0, 1);
      own.shocked_climb.value = 1 - Math.exp(-age * 11);
      live[0].x = live[1].x = k * beat.arc;
      between(n, 0.50);
      if (small.live) crackleDown(body, layer.data);
      live[10].x = k * small.live;
      own.shocked_spark.value.set(last[1].x, last[1].y + 0.08 * body.scale, last[1].z, 0.55 * k * small.live);
      // The discharge creeps on over the ground, and lets go behind itself.
      for (let j = 0; j < 5; j++) {
        const u = (age - 0.015 * j) / (0.34 + 0.16 * hash(n, j, 52)), there = u > 0 && u < 1 ? k * power * Math.min(1, 2.6 * (1 - u)) : 0, from = Math.max(-0.2, 1.5 * (u - 0.45)), to = Math.min(1, 0.25 + 3.5 * u);
        live[2 + j].set(there, from, to);
        if (j < 3) live[7 + j].set(there * clamp((to - 0.4) * 5, 0, 1) * clamp((0.5 - from) * 5, 0, 1), -0.2, 1);
      }
    },
    air(body, k, t, air, layer) {
      strike(t, layer.seed, 1.05, 0.40);
      const { path, old, last, n } = layer.data, { scale: s, move } = body, { age, power, before } = beat, mark = clamp(1.3 - age, 0, 1) * k * power, left = Math.max(0, age - HELD), past = Math.max(0, before - HELD);
      between(n, 0.50);
      if (small.live) {
        air.flat(EMBER, last[1].x, last[1].z, 0.55 * s, 0.42 * s, BLUE, 0.35 * k * small.live, 0, n);
        air.sprite(EMBER, last[1].x, last[1].y, last[1].z, 0.16 * s, 0.13 * s, BLUE, 0.8 * k * small.live);
      }
      for (let i = 0; i < 2; i++) {
        const foot = path[i * 3 + 2], x = foot.x - move.x * left, z = foot.z - move.z * left;
        // The earth is lit for a moment, then a scorched place stays, and smokes.
        air.flat(EMBER, x, z, 1.05 * s, 0.80 * s, BLUE, 0.5 * k * beat.flash, 0, n);
        air.sprite(EMBER, foot.x, foot.y + 0.04 * s, foot.z, 0.30 * s, 0.24 * s, BLUE, k * beat.arc);
        air.flat(STAIN, x, z, 0.26 * s, 0.19 * s, SCORCH, 0.5 * mark, hash(n, i, 51), n);
        smoke(air, x, foot.y, z, age, s, k * power, n + i);
        smoke(air, old[i].x - move.x * past, old[i].y, old[i].z - move.z * past, before, s, 0.8 * k, n - 1 + i);
        splinters(air, foot, n + i, 4, 0.8 * s, k * power);
      }
    },
  },
};
