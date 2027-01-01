// How a creature with the status "slippery" looks, in two variants. See statuses.js for the table.
//   a  it stands on a slick film that mirrors it, and a light wanders over the film and up the legs
//   b  its feet slip on curved smears, and it catches its balance again and again
// On ice, and anywhere else, the film is pale and cold; on oil it is dark with a violet sheen.
import * as THREE from 'three';
import { STATUS_ID } from '../../../data/enums.js';
import { SURFACE } from '../../../gameplay/enums.js';
import { hash } from '../../../rng.js';
import { GLINT, DOT, DROP, STAIN } from './sprites.js';
import { slipperyFilmVertex, slipperyFilmFragment, slipperySkidVertex, slipperySkidFragment, slipperyGlazeHead, slipperyGlazeColor, slipperyGlazeShine } from '../../shaders/status-slippery.glsl.js';

const rgb = (r, g, b) => new THREE.Color().setRGB(r, g, b);
const WATER = rgb(0.56, 0.66, 0.72), SHINE = rgb(0.86, 0.92, 0.95), INK = rgb(0.09, 0.065, 0.10), VIOLET = rgb(0.68, 0.65, 0.82);
const DAMP = rgb(0.24, 0.31, 0.35);
const liquid = new THREE.Color(), shine = new THREE.Color(), patch = new THREE.Color();
const { sin, cos, max, min, floor, hypot, PI } = Math;
const NODES = 20, STEPS = 14, TWIST = 0.5; // places of the trail, pieces of a smear, how far smears are turned from the way the body faces
const GLIDE = 0.48; // how much of its smear a foot slides along

// ------------------------------------------------------------ what both have in common
/** Where it touches the ground: its legs, or a robe or a slime as one thick foot. */
function feetOf(body) {
  if (body.legs.length) return body.legs.map(({ x, z, r, tall }) => new THREE.Vector4(x, z, r, tall));
  let r = 9;
  for (let i = 0; i < 9; i++) r = min(r, body.reachAt(0.04, i * PI / 4.5));
  return [new THREE.Vector4(body.x, body.z, r, body.high * 0.4)];
}
/** The shaders have room for four feet. */
const fill = (list, none) => [0, 1, 2, 3].map((i) => list[i] || none);
/** Colours for the mirror image: that of the legs, and that of what is above them. Arms and weapons do not count. */
function coloursOf({ parts, x, z, high, legs }, tall, wide) {
  const corner = new THREE.Vector3(), middle = new THREE.Vector3(), leg = rgb(0, 0, 0), robe = rgb(0, 0, 0), own = new THREE.Color();
  let count = 0, robes = 0;
  for (const { mesh: { geometry }, own: material, frame } of parts) {
    const { position, color } = geometry.attributes, index = geometry.index, n = index ? index.count : position.count;
    for (let i = 0; i + 2 < n; i += 3) {
      middle.set(0, 0, 0);
      for (let j = 0; j < 3; j++) middle.add(corner.fromBufferAttribute(position, index ? index.getX(i + j) : i + j).applyMatrix4(frame));
      middle.divideScalar(3);
      if (middle.y > high * 0.75 || hypot(middle.x - x, middle.z - z) > wide * 1.1) continue;
      own.set(1, 1, 1);
      if (color && material.vertexColors) own.fromBufferAttribute(color, index ? index.getX(i) : i);
      if (material.color) own.multiply(material.color);
      if (legs.length && middle.y < tall * 0.9) { leg.add(own); count++; } else { robe.add(own); robes++; }
    }
  }
  const shown = (sum, count) => sum.multiplyScalar(1 / max(1, count)).convertLinearToSRGB().multiplyScalar(0.85);
  shown(robe, robes);
  return [count ? shown(leg, count) : robe, robe];
}

function uniforms(body, layer) {
  const { x, z, scale, high, legs } = body, { data } = layer, feet = data.feet = feetOf(body), tall = feet[0].w, four = legs.length > 2;
  let foot = 0, trunk = 9;
  for (const f of feet) foot = max(foot, hypot(f.x - x, f.y - z) + f.z);
  for (let i = 0; i < 9; i++) trunk = min(trunk, body.reachAt(0.42, i * PI / 4.5));
  const [leg, robe] = coloursOf(body, tall, max(foot, trunk)), long = four ? max(...feet.map((f) => Math.abs(f.y - z))) + 0.05 * scale : trunk;
  data.oil = body.under === SURFACE.OIL ? 1 : 0;
  data.shared = {
    slippery_pool: { value: new THREE.Vector4(x, z, 0.8 * (foot / scale + 0.30), (layer.seed * 0.377) % 1) }, slippery_turn: { value: new THREE.Vector2(1, 0) },
    slippery_oil: { value: data.oil }, slippery_size: { value: scale },
  };
  data.ground = {
    slippery_feet: { value: fill(feet, new THREE.Vector4()) }, slippery_count: { value: feet.length }, slippery_leg: { value: leg }, slippery_robe: { value: robe }, slippery_trunk: { value: new THREE.Vector4(trunk, long, legs.length ? tall : 0, high * 0.8) },
    slippery_slope: { value: new THREE.Vector2() }, slippery_flow: { value: new THREE.Vector2() }, slippery_shift: { value: new THREE.Vector2() },
  };
  data.way = Array.from({ length: NODES }, () => new THREE.Vector4(body.g.position.x, body.g.position.y, body.g.position.z, 0));
  return {
    ...data.shared, slippery_top: { value: new THREE.Vector2(legs.length ? tall * 1.45 : high * 0.42, legs.length === 2 ? max(foot, trunk) : 9) }, slippery_stand: { value: [0, 1, 2, 3].map((i) => { const f = feet[i % feet.length]; return new THREE.Vector4(f.x, f.y, f.z, tall * 1.4); }) },
    slippery_hem: { value: legs.length ? new THREE.Vector4(tall * 0.92, max(foot, trunk), (four ? 0.52 : 0.27) * scale, four ? 3.4 : 1) : new THREE.Vector4(0, feet[0].z, high * 0.40, 1) },
  };
}

function onGround(geometry, body, layer, own, defines, vertexShader, fragmentShader) {
  const { shared, ground } = layer.data;
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    defines, uniforms: { ...body.shared, ...shared, ...ground, ...own, grow: layer.k }, vertexShader, fragmentShader,
    transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, forceSinglePass: true,
  }));
  mesh.frustumCulled = false; // its places are known only to the shader
  mesh.renderOrder = 3;
  return mesh;
}

/** The film takes the colour of what lies on the ground, or of the oil on the body itself. */
function follow(body, dt, { data }) {
  let oily = body.under === SURFACE.OIL;
  for (const other of body.list) if (other.id === STATUS_ID.OILED && other.on) oily = true;
  data.oil += ((oily ? 1 : 0) - data.oil) * min(1, dt * 3);
  data.shared.slippery_oil.value = data.oil;
  data.shared.slippery_turn.value.set(cos(body.g.rotation.y), sin(body.g.rotation.y));
  data.ground.slippery_slope.value.set(body.slope.x, body.slope.z);
  data.ground.slippery_flow.value.set(body.move.x, body.move.z);
}
function dip({ data }) { liquid.copy(WATER).lerp(INK, data.oil); shine.copy(SHINE).lerp(VIOLET, data.oil); patch.copy(DAMP).lerp(INK, data.oil); }

/** Drops thrown up from the feet, that fall back in an arc. */
function splash(body, k, t, air, layer, n, strength) {
  const { scale, move } = body, { feet } = layer.data, { seed } = layer;
  for (let i = 0; i < n; i++) {
    const at = t * 2.3 + i / n + seed * 0.13, turn = floor(at), s = (at - turn) / 2.3, f = feet[(i + turn) % feet.length], a = hash(i, turn, seed) * 2 * PI, out = (0.35 + 0.5 * hash(i, turn, 3)) * scale;
    const y = 0.03 * scale + (0.9 + 0.7 * hash(i, turn, 5)) * Math.sqrt(scale) * s - 4.9 * s * s, size = (0.030 + 0.022 * hash(i, turn, 7)) * scale;
    if (y < 0) continue;
    const r = f.z + out * s;
    air.sprite(DROP, f.x + r * cos(a) - 0.7 * move.x * s, y, f.y + r * sin(a) - 0.7 * move.z * s, size, size * 1.35, liquid, 0.95 * k * strength, i, 0, 0, 0.1);
  }
}

// ------------------------------------------------------------ B: slipping
const SLIP = { along: 0, kick: 0, sign: 1, since: 0, turn: 0 };
/** The feet shoot away, and swing back until the next slip, about every two seconds. */
function slip(t, seed) {
  const every = 1.9, at = t / every + seed * 0.37, turn = floor(at), s = (at - turn) * every - 0.35 * hash(turn, 1, seed), left = (1 - (at - turn)) * every;
  const push = s < 0 ? 0 : s < 0.13 ? sin(s / 0.13 * PI / 2) : Math.exp(-2.6 * (s - 0.13)) * cos(8.5 * (s - 0.13));
  SLIP.turn = turn; SLIP.since = s;
  SLIP.sign = hash(turn, 2, seed) < 0.6 ? 1 : -1;
  SLIP.kick = push * min(1, left * 5);
  SLIP.along = SLIP.sign * SLIP.kick * (0.75 + 0.25 * hash(turn, 3, seed)) + 0.07 * sin(t * 4.3 + seed);
}
/** The same curve as in the shader: feet slide along their smears. */
function pathX(long, s) { return long * (0.24 * sin(PI * s) * cos(TWIST) + s * sin(TWIST)); }
function pathZ(long, s) { return long * (s * cos(TWIST) - 0.24 * sin(PI * s) * sin(TWIST)); }

/** Ribbons: one for each foot, and one for each side of the trail. */
function smears(feet) {
  const place = [], more = [], index = [];
  const ribbon = (n, at, foot, trail) => {
    for (let i = 0; i <= n; i++) {
      const first = place.length / 3;
      for (const side of [-1, 1]) { place.push(at(i), side, foot); more.push(i / n, trail); }
      if (i) index.push(first - 2, first - 1, first, first, first - 1, first + 1);
    }
  };
  for (let f = 0; f < feet; f++) ribbon(STEPS, (i) => 2 * i / STEPS - 1, f, 0);
  for (const side of [-1, 1]) ribbon(NODES - 1, (i) => i, side, 1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(place, 3));
  geometry.setAttribute('more', new THREE.Float32BufferAttribute(more, 2));
  geometry.setIndex(index);
  return geometry;
}
/** Remembers the way the body came: the smears stay where they were made. */
function remember(body, way) {
  const { position } = body.g, step = 0.085 * body.scale, now = way[0], last = way[1];
  if (hypot(position.x - now.x, position.z - now.z) > 1.5) for (const p of way) p.set(position.x, position.y, position.z, 0);
  const far = hypot(position.x - last.x, position.z - last.z);
  now.set(position.x, position.y, position.z, last.w + far);
  if (far < step) return;
  for (let i = way.length - 1; i > 0; i--) way[i].copy(way[i - 1]);
}

export default {
  a: {
    name: 'slick film',
    grow: 0.8, fade: 0.6,
    skin: { head: slipperyGlazeHead, color: slipperyGlazeColor, shine: slipperyGlazeShine, uniforms },
    build: (body, layer) => onGround(new THREE.PlaneGeometry(1, 1), body, layer, null, {}, slipperyFilmVertex, slipperyFilmFragment),
    update(body, k, t, dt, layer) { follow(body, dt, layer); remember(body, layer.data.way); },
    air(body, k, t, air, layer) {
      const { x, z, scale } = body, { seed, data } = layer, wide = data.shared.slippery_pool.value.z * scale;
      dip(layer);
      const run = min(1, max(0, body.pace / scale - 0.25) * 2);
      // Now and then a small light flares up on the film.
      for (let i = 0; i < 1; i++) {
        const u = t * 0.36 + seed * 0.29, turn = floor(u), flare = sin(PI * (u - turn)) ** 6, a = hash(i, turn, seed) * 2 * PI, r = wide * (0.2 + 0.4 * hash(i, turn, 4)) * (1 - 0.3 * run), size = 0.13 * scale * flare;
        const px = x + r * cos(a), pz = z + r * sin(a);
        air.sprite(GLINT, px, body.gy(px, pz) + 0.07 * scale, pz, size, size, shine, 0.6 * k * flare);
      }
      if (run <= 0) return;
      splash(body, k, t, air, layer, 8, run);
      // Wet patches stay behind and dry up.
      const { position, rotation } = body.g, c = cos(rotation.y), s = sin(rotation.y), size = body.g.scale.x, { way } = data;
      for (let i = 1; i < NODES; i++) {
        const p = way[i], id = Math.round(p.w / (0.085 * scale));
        if (id % 3) continue;
        const dx = (p.x - position.x) / size, dz = (p.z - position.z) / size, w = (0.20 + 0.20 * hash(id, 8, seed)) * scale, side = (hash(id, 9, seed) - 0.5) * 0.35 * scale;
        air.flat(STAIN, dx * c - dz * s + side, dx * s + dz * c + side, w * 1.4, w, patch, 0.38 * k * run * min(1, (NODES - i) / 8), hash(id, 10, seed), id, 0.15);
      }
    },
  },
  b: {
    name: 'sliding',
    grow: 0.5, fade: 0.5,
    // Nothing is painted on the body: the owner rejected that in both looks.
    build(body, layer) {
      uniforms(body, layer);
      const { data } = layer;
      const { legs, scale, x } = body, wide = data.feet[0].z;
      data.long = legs.length > 2 ? 0.42 * scale : legs.length ? 0.50 * scale : wide + 0.36 * scale;
      data.marks = data.feet.map((f) => new THREE.Vector2(f.x, f.y));
      let apart = legs.length ? 0 : wide * 0.55;
      for (const m of data.marks) apart = max(apart, Math.abs(m.x - x));
      data.run = { value: 0 };
      const own = {
        slippery_marks: { value: fill(data.marks, new THREE.Vector2()) }, slippery_way: { value: data.way }, slippery_path: { value: new THREE.Vector3(data.long, cos(TWIST), sin(TWIST)) },
        slippery_apart: { value: apart }, slippery_wide: { value: legs.length ? 0.105 * scale : wide * 0.75 }, slippery_run: data.run,
      };
      return onGround(smears(data.marks.length), body, layer, own, { NODES }, slipperySkidVertex, slipperySkidFragment);
    },
    update(body, k, t, dt, layer) {
      follow(body, dt, layer);
      const { way, run } = layer.data;
      remember(body, way);
      const goes = body.pace > 0.3 * body.scale ? 1 : 0;
      run.value += (goes - run.value) * min(1, dt * (goes ? 6 : 1.6));
    },
    pose(body, k, t, inner, layer) {
      const { data, seed } = layer;
      slip(t, seed);
      const lean = data.lean ??= min(0.27, 0.08 * body.scale / max(0.05, body.reachAt(0, PI / 2))), calm = k * (1 - 0.45 * data.run.value), long = data.long * GLIDE;
      inner.position.x = calm * pathX(long, SLIP.along); inner.position.z = calm * pathZ(long, SLIP.along);
      data.ground.slippery_shift.value.set(inner.position.x, inner.position.z);
      inner.rotation.x = -calm * lean * (0.95 * SLIP.along + 0.25 + 0.18 * sin(t * 2.1 + seed));
      inner.rotation.y = calm * (0.26 * SLIP.along + 0.10 * sin(t * 1.4 + seed * 2));
    },
    air(body, k, t, air, layer) {
      const { scale } = body, { feet, run, ground } = layer.data, { seed } = layer, shift = ground.slippery_shift.value;
      slip(t, seed);
      dip(layer);
      const calm = 1 - run.value;
      // The edge of a sole flashes where it slips.
      const lead = feet[SLIP.turn % feet.length], flare = 0.2 + 0.8 * Math.abs(SLIP.kick), wide = 0.11 * scale * (0.5 + 0.5 * flare), front = SLIP.sign * lead.z * 1.2;
      air.sprite(GLINT, lead.x + shift.x + front * sin(TWIST), 0.06 * scale, lead.y + shift.y + front * cos(TWIST), wide, wide, shine, k * flare, 0, 0.6);
      // What lay under the foot sprays off ahead of it.
      const s = SLIP.since;
      if (s > 0 && s < 0.5) for (let i = 0; i < 9; i++) {
        const f = feet[i % feet.length], a = PI / 2 - TWIST + (hash(i, SLIP.turn, 21) - 0.5) * 1.5, fast = (0.45 + 0.75 * hash(i, SLIP.turn, 22)) * scale, y = 0.03 * scale + (0.5 + 1.0 * hash(i, SLIP.turn, 23)) * Math.sqrt(scale) * s - 4.9 * s * s;
        if (y < 0) continue;
        const r = SLIP.sign * (f.z + fast * s), size = (0.022 + 0.022 * hash(i, 24, seed)) * scale;
        air.sprite(i % 3 ? DROP : DOT, f.x + r * cos(a), y, f.y + r * sin(a), size, size * 1.3, liquid, 0.95 * k * calm, i, 0, 0, 0.1);
      }
      if (run.value > 0.1) splash(body, k, t, air, layer, 6, run.value);
    },
  },
};
