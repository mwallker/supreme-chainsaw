// How a creature with the status "static" looks, in two variants. See statuses.js for the table.
//   a  threads of light crawl over the skin, and tiny arcs hop along it
//   b  a mote for each charge drifts round the body; the hairs of the body stand up and lean towards it
// Nothing here waits for a strike: the charge is always there, small and yellow, and a second one makes it clearly denser.
import * as THREE from 'three';
import { hash } from '../../../rng.js';
import { DOT, EMBER } from './sprites.js';
import { staticCrawlHead, staticCrawlColor, staticCrawlShine, staticMotesHead, staticMotesColor, staticMotesShine, staticArcVertex, staticHairVertex, staticThreadFragment } from '../../shaders/status-static.glsl.js';

const STRAW = new THREE.Color().setRGB(0.91, 0.88, 0.46), PALE = new THREE.Color().setRGB(1, 0.99, 0.80);
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3();
const { sin, cos, min, max, floor, hypot } = Math;
const clamp = (x, a, b) => min(b, max(a, x));

/** The number of charges, 1 or 2, but a new one takes a moment to come. */
function charge(layer, dt) {
  const { charge: c } = layer.data;
  c.value += clamp(clamp(layer.n.value, 1, 2) - c.value, -2.5 * dt, 2.5 * dt);
  return c.value - 1;
}

const vectors = (n) => Array.from({ length: n }, () => new THREE.Vector4());

/** The one mesh of a look. Its shader lays the ribbons, so three.js cannot know where they are. */
function ribbons(attributes, index, uniforms, vertexShader, body, layer) {
  const geometry = new THREE.BufferGeometry();
  for (const [name, [list, size]] of Object.entries(attributes)) geometry.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  geometry.setIndex(index);
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: { ...uniforms, static_charge: layer.data.charge, k_static: layer.k, seconds: body.shared.seconds, size: { value: body.scale } }, vertexShader, fragmentShader: staticThreadFragment,
    transparent: true, depthWrite: false, toneMapped: false, premultipliedAlpha: true, side: THREE.DoubleSide, forceSinglePass: true,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.userData.follow = true;
  return mesh;
}
/** Joins the pairs of corners of a ribbon with so many steps. */
function strip(index, first, steps) {
  for (let j = 0; j < steps; j++) { const k = first + j * 2; index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
}

// ------------------------------------------------------------ A
const ARCS = 10, FEW = 4; // crackling places with two charges, with one

/** Places where an arc can stand, each with those that it can hop to. */
function placesOf(body) {
  const { spots, eyes, high, head, scale: s, x, z } = body, clear = (px, py, pz) => !eyes.some(([ex, ey, ez]) => hypot(px - ex, py - ey, pz - ez) < 0.11 * s), far = (p, q) => hypot(p.x - q.x, p.y - q.y, p.z - q.z);
  const seen = spots.filter((p) => p.y > 0.22 * high && p.ny > -0.4 && (p.ny > 0.5 || hypot(p.x - x, p.z - z) > 0.5 * body.reachAt(p.y / high, Math.atan2(p.z - z, p.x - x))) && clear(p.x, p.y, p.z));
  const places = (seen.length > 12 ? seen : spots).map((p) => ({ ...p, near: [], good: p.ny - (p.y > head.y ? 0.45 : 0) })), off = (d) => Math.abs(d - 0.19 * s);
  for (const p of places) p.near = places.filter((q) => q !== p && p.nx * q.nx + p.ny * q.ny + p.nz * q.nz > -0.1 && clear((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2)).sort((q, r) => off(far(p, q)) - off(far(p, r))).slice(0, 5);
  return places;
}

/** One of these places, and rather one that faces up, as those are seen best; but the head belongs to other statuses. */
function pick(places, n, i, seed) {
  const p = places[floor(hash(n, i, seed) * places.length)], q = places[floor(hash(n, i, seed + 50) * places.length)];
  return p.good > q.good ? p : q;
}
/** Sends an arc on: mostly from where it ended, so that it crawls, and sometimes to another part of the body. */
function hop(arc, i, d, t, seed, s) {
  const n = ++arc.turn, { places } = d, walks = arc.to && hash(n, i, seed) < 0.72, from = walks ? arc.to : pick(places, n, i, seed + 1), to = from.near.length ? pick(from.near, n, i, seed + 2) : from;
  const up = (0.05 + 0.16 * hash(n, i, seed + 6)) * s, u = 0.35 + 0.3 * hash(n, i, seed + 7), spark = d.sparks.value[i];
  arc.born = t + 0.05 * hash(n, i, seed + 3);
  arc.gone = arc.born + 0.13 + 0.17 * hash(n, i, seed + 4);
  arc.to = to;
  arc.throws = hash(n, i, seed + 5) < 0.4;
  d.from.value[i].set(from.x, from.y, from.z, 0);
  d.to.value[i].set(to.x, to.y, to.z, 0);
  N.set(from.nx + to.nx, from.ny + to.ny + 0.2, from.nz + to.nz).normalize();
  arc.out.copy(N);
  d.over.value[i].set(from.x + (to.x - from.x) * u + N.x * up, from.y + (to.y - from.y) * u + N.y * up, from.z + (to.z - from.z) * u + N.z * up, 0);
  if (!walks) spark.set(from.x, from.y, from.z, 0);
}

// ------------------------------------------------------------ B
const EVERY = 0.62; // seconds from one turning point of a mote to the next

/** The top of the head: a staff may be higher. */
const topOf = ({ high, head }) => min(high, head.y + 2.2 * head.r);

const angleOf = (n, i, seed) => (n * 1.05 + 0.9 * hash(n, i, seed)) * (i ? -1 : 1) + i * 2.6;
/** Where a mote is: it goes from one turning point to the next, now quickly, now slowly, high and low. The two go opposite ways round. */
function moteAt(to, i, body, t, seed) {
  const { x, z, high, scale: s } = body, top = topOf(body), now = t / EVERY + seed * 0.37 + i * 0.5, n = floor(now), u = now - n, ease = u * u * (3 - 2 * u);
  const a = angleOf(n, i, seed) + (angleOf(n + 1, i, seed) - angleOf(n, i, seed)) * ease, l = 0.48 + 0.36 * (hash(n, i, seed + 1) * (1 - ease) + hash(n + 1, i, seed + 1) * ease);
  const r = min(body.reachAt(l * top / high, a), 0.85 * body.widest) + (0.15 + 0.04 * sin(t * 3.1 + i * 2)) * s;
  return to.set(x + r * cos(a), l * top + 0.08 * s + 0.02 * s * sin(t * 5.3 + i), z + r * sin(a));
}

/** The hairs: ribbons on what is high up on the body and looks outwards or up. */
function hairs(body, layer) {
  const { parts, eyes, scale: s } = body, faces = [], COUNT = 72, STEPS = 4, top = topOf(body), low = 0.52 * top;
  let area = 0;
  for (const { mesh: { geometry }, frame } of parts) {
    const { position } = geometry.attributes, index = geometry.index, n = index ? index.count : position.count;
    for (let i = 0; i < n; i += 3) {
      [A, B, C].forEach((v, j) => v.fromBufferAttribute(position, index ? index.getX(i + j) : i + j).applyMatrix4(frame));
      N.copy(B).sub(A).cross(C.clone().sub(A));
      const size = N.length();
      N.normalize();
      if (max(A.y, B.y, C.y) < low || N.y < -0.1 || !size) continue;
      area += size * (0.35 + max(0, N.y));
      faces.push({ upTo: area, a: A.clone(), b: B.clone(), c: C.clone(), n: N.clone() });
    }
  }
  const roots = [], grows = [], more = [], index = [];
  for (let i = 0, count = 0; i < COUNT * 4 && count < COUNT && faces.length; i++) {
    const at = hash(i, 1, 77) * area, { a, b, c, n } = faces.find((f) => f.upTo >= at) || faces.at(-1);
    let u = hash(i, 2, 77), v = hash(i, 3, 77);
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    A.copy(a).addScaledVector(B.copy(b).sub(a), u).addScaledVector(C.copy(c).sub(a), v);
    if (A.y < low || A.y > top || eyes.some(([x, y, z]) => hypot(A.x - x, A.y - y, A.z - z) < 0.11 * s)) continue;
    N.copy(n); N.y += 0.45; N.x += 0.3 * (hash(i, 4, 77) - 0.5); N.z += 0.3 * (hash(i, 5, 77) - 0.5); N.normalize();
    strip(index, roots.length / 3, STEPS);
    for (let j = 0; j <= STEPS; j++) for (const side of [-1, 1]) { roots.push(A.x, A.y, A.z); grows.push(N.x, N.y, N.z); more.push(side, j / STEPS, count / COUNT, hash(i, 7, 77)); }
    count++;
  }
  // The threads of the motes are in the same mesh: four short feelers of each, and one that jumps to the body.
  for (let mote = 0; mote < 2; mote++) for (let feeler = -1; feeler < 4; feeler++) {
    const last = feeler < 0 ? 11 : 4;
    strip(index, roots.length / 3, last);
    for (let j = 0; j <= last; j++) for (const side of [-1, 1]) { roots.push(0, 0, 0); grows.push(mote, feeler, last); more.push(side, j, -1, 0); }
  }
  const { motes, touch, jump } = layer.data;
  return ribbons({ position: [roots, 3], grows: [grows, 3], more: [more, 4] }, index, { static_motes: motes, static_touch: touch, static_jump: jump }, staticHairVertex, body, layer);
}

/** When the thread of a mote jumps, and to which place. It strikes a few times in a row, then rests. */
function strike(d, i, body, t, seed, dt) {
  const mote = d.motes.value[i], touch = d.touch.value[i], jump = d.jump.value[i], s = body.scale, now = t / 0.85 + i * 0.45 + seed * 0.21, n = floor(now), age = (now - n) * 0.85 - 0.2 * hash(n, i, seed + 8);
  jump.w = age > 0 && age < 0.40 ? (age % 0.14 < 0.105 ? (1 - 0.8 * age) * mote.w : 0) : 0;
  if (jump.w && d.last[i] !== n) {
    d.last[i] = n;
    let most = Infinity;
    for (let j = 0; j < body.spots.length; j++) {
      const p = body.spots[j], far = hypot(p.x - mote.x, p.y - mote.y, p.z - mote.z) * (0.7 + 0.6 * hash(j, n, i)), away = p.nx * (mote.x - p.x) + p.ny * (mote.y - p.y) + p.nz * (mote.z - p.z);
      if (far < most && away > 0) { most = far; touch.x = p.x; touch.y = p.y; touch.z = p.z; }
    }
  }
  jump.x = (mote.x + touch.x) / 2 + 0.14 * s * (hash(n, i, seed + 9) - 0.5); jump.y = (mote.y + touch.y) / 2 + 0.07 * s; jump.z = (mote.z + touch.z) / 2 + 0.14 * s * (hash(n, i, seed + 10) - 0.5);
  touch.w = max(jump.w, touch.w * Math.exp(-dt * 6));
}

export default {
  a: {
    name: 'crawling sparks',
    grow: 0.4, fade: 0.4,
    skin: {
      head: staticCrawlHead, color: staticCrawlColor, shine: staticCrawlShine,
      uniforms(body, layer) {
        const d = Object.assign(layer.data, { charge: { value: clamp(layer.n.value, 1, 2) }, places: placesOf(body), sparks: { value: vectors(ARCS) }, from: { value: vectors(ARCS) }, over: { value: vectors(ARCS) }, to: { value: vectors(ARCS) } });
        d.arcs = d.sparks.value.map(() => ({ turn: 0, born: 0, gone: 0, throws: false, to: null, out: new THREE.Vector3() }));
        return { static_charge: d.charge, static_sparks: d.sparks };
      },
    },
    build(body, layer) {
      const position = [], more = [], index = [], { from, over, to } = layer.data;
      for (let i = 0; i < ARCS; i++) for (const fork of [0, 1]) {
        const last = fork ? 4 : 8;
        strip(index, position.length / 3, last);
        for (let j = 0; j <= last; j++) for (const side of [-1, 1]) { position.push(i, j, last); more.push(side, fork); }
      }
      return ribbons({ position: [position, 3], more: [more, 2] }, index, { static_from: from, static_over: over, static_to: to }, staticArcVertex, body, layer);
    },
    update(body, k, t, dt, layer) {
      const d = layer.data, second = charge(layer, dt), count = FEW + (ARCS - FEW) * second, ease = 1 - Math.exp(-14 * dt);
      for (let i = 0; i < ARCS; i++) {
        const arc = d.arcs[i], spark = d.sparks.value[i], over = d.over.value[i], there = clamp(count - i, 0, 1);
        if (t > arc.gone) hop(arc, i, d, t, layer.seed, body.scale);
        d.from.value[i].w = t < arc.born ? 0 : there * (0.85 + 0.15 * second) * (0.75 + 0.25 * hash(floor(t * 30), i, 5));
        over.w = (arc.turn * 7 + i * 3 + floor((t - arc.born) / 0.07) * 1.7) % 61;
        // The light on the skin glides after the arcs.
        spark.x += (over.x - 0.1 * body.scale * arc.out.x - spark.x) * ease; spark.y += (over.y - 0.1 * body.scale * arc.out.y - spark.y) * ease; spark.z += (over.z - 0.1 * body.scale * arc.out.z - spark.z) * ease;
        spark.w += (there - spark.w) * ease;
      }
    },
    air(body, k, t, air, layer) {
      const { arcs, from, to } = layer.data, { scale: s } = body;
      for (let i = 0; i < ARCS; i++) {
        const { born, out, throws } = arcs[i], a = from.value[i], c = to.value[i], there = k * a.w, age = t - born;
        if (there < 0.01) continue;
        air.sprite(EMBER, c.x, c.y, c.z, 0.13 * s, 0.13 * s, STRAW, 0.9 * there);
        // Some throw off a speck of light.
        if (throws) air.sprite(EMBER, c.x + out.x * age * 0.9 * s, c.y + (0.03 + out.y * age * 0.9 + 0.5 * age - 3 * age * age) * s, c.z + out.z * age * 0.9 * s, 0.055 * s, 0.055 * s, STRAW, there * (1 - 2.5 * age));
      }
    },
  },
  b: {
    name: 'motes of charge',
    grow: 0.5, fade: 0.4,
    skin: {
      head: staticMotesHead, color: staticMotesColor, shine: staticMotesShine,
      uniforms(body, layer) {
        const d = Object.assign(layer.data, { charge: { value: clamp(layer.n.value, 1, 2) }, motes: { value: vectors(2) }, touch: { value: vectors(2) }, jump: { value: vectors(2) }, last: [null, null] });
        return { static_charge: d.charge, static_motes: d.motes, static_touch: d.touch };
      },
    },
    build: hairs,
    update(body, k, t, dt, layer) {
      const d = layer.data, second = charge(layer, dt);
      for (let i = 0; i < 2; i++) {
        moteAt(d.motes.value[i], i, body, t, layer.seed).w = i ? second : 1;
        strike(d, i, body, t, layer.seed, dt);
      }
    },
    air(body, k, t, air, layer) {
      const { motes, touch, jump } = layer.data, { scale: s } = body;
      for (let i = 0; i < 2; i++) {
        const { x, y, z, w } = motes.value[i], there = k * w, to = touch.value[i];
        if (there < 0.01) continue;
        // A soft trail where it came from, a glow, a hot middle.
        moteAt(A, i, body, t - 0.07, layer.seed); moteAt(B, i, body, t - 0.17, layer.seed);
        air.line(DOT, A.x, A.y, A.z, x, y, z, 0.055 * s, STRAW, 0.42 * there, 0, 0, 1);
        air.line(DOT, B.x, B.y, B.z, A.x, A.y, A.z, 0.035 * s, STRAW, 0.24 * there, 0, 0, 1);
        air.sprite(EMBER, x, y, z, 0.30 * s, 0.30 * s, STRAW, 0.6 * there);
        air.sprite(DOT, x, y, z, 0.085 * s, 0.085 * s, PALE, there, 0, 0, 0, 1);
        if (jump.value[i].w) air.sprite(EMBER, to.x, to.y, to.z, 0.15 * s, 0.15 * s, STRAW, there * jump.value[i].w);
      }
    },
  },
};
