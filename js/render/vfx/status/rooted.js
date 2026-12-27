// A creature that cannot move, because something that grows holds it by its feet. Two looks:
//   a  thick woody roots break out of the ground, wind round the legs and tighten now and then; leafy vines climb over them and up the body
//   b  a low tangle of thorny canes closes round the feet, with hooks that point inwards
// Both are one mesh that is grown for the body once: the shader lets it come out of the ground, tighten and stir.
import * as THREE from 'three';
import { hash } from '../../../rng.js';
import { MIST, CHIP, STAIN } from './sprites.js';
import { withLevels } from './detail.js';
import {
  rootedHeadA, rootedColorA, rootedShineA, rootedHeadB, rootedColorB, rootedShineB,
  rootedWoodVertexHead, rootedWoodVertex, rootedWoodHead, rootedWoodColor, rootedWoodNormal, rootedWoodShine,
} from '../../shaders/status-rooted.glsl.js';

const TAU = Math.PI * 2, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const lerp = (a, b, u) => a + (b - a) * u, clamp = (u) => Math.max(0, Math.min(1, u)), smooth = (a, b, u) => { const v = clamp((u - a) / (b - a)); return v * v * (3 - 2 * v); };
const paint = (hex) => new THREE.Color(hex), raw = (r, g, b) => new THREE.Color().setRGB(r, g, b);
// The wood and the leaves of the mesh.
const PALE = paint('#b0977a'), VINE = paint('#66733a'), VINE_OLD = paint('#6b4d33'), EARTH = paint('#4b3521');
const SOILED = raw(0.42, 0.33, 0.25), PLAIN = raw(1, 1, 1); // the colours of roots only tint their bark
const CANE = paint('#7f4f42'), CANE_GREEN = paint('#6a6d3a'), CANE_DARK = paint('#33211d'), THORN = paint('#cbab7c');
const LEAVES = [paint('#7f9140'), paint('#61792f'), paint('#98994a'), paint('#8f5a32')], TINT = new THREE.Color();
// The particles.
const SOIL = raw(0.17, 0.115, 0.07), CLOD = raw(0.36, 0.25, 0.15), DUST = raw(0.50, 0.41, 0.29), SHADE = raw(0.075, 0.075, 0.035);
const LEAF = [raw(0.45, 0.52, 0.20), raw(0.56, 0.54, 0.24), raw(0.52, 0.31, 0.15)];

// ------------------------------------------------------------ how it moves
const BEAT = 3.6; // seconds between two times that it tightens
const beatOf = (t, seed) => t / BEAT + seed * 0.37;
/** How tight it holds, 0..1: it takes hold at once and lets go slowly. */
const pullAt = (beat) => { const u = beat - Math.floor(beat); return smooth(0, 0.045, u) * (1 - smooth(0.16, 0.62, u)); };
/** How hard the body strains against it: more and more until the next pull, which jerks it back. */
const strainAt = (beat) => { const u = beat - Math.floor(beat); return smooth(0.66, 0.97, u) - (u < 0.25 ? 0.45 * Math.exp(-u * 26) * Math.cos(u * 60) : 0); };

// ------------------------------------------------------------ what it holds
const SLICES = 12, BINS = 16;
/** Cuts the body at a dozen heights up to `top`: how far it reaches there from the middle, to 16 sides. */
function slicesOf({ parts }, top) {
  const slices = Array.from({ length: SLICES }, () => new Array(BINS).fill(0)), corners = [V(), V(), V()];
  for (const { mesh: { geometry }, frame } of parts) {
    const { position } = geometry.attributes, index = geometry.index, n = index ? index.count : position.count;
    for (let i = 0; i + 2 < n; i += 3) {
      for (let j = 0; j < 3; j++) corners[j].fromBufferAttribute(position, index ? index.getX(i + j) : i + j).applyMatrix4(frame);
      const low = Math.min(corners[0].y, corners[1].y, corners[2].y), high = Math.max(corners[0].y, corners[1].y, corners[2].y);
      for (let l = Math.max(0, Math.floor(low / top * SLICES - 0.5)); l < SLICES && (l + 0.5) / SLICES * top <= high; l++) {
        const y = (l + 0.5) / SLICES * top, cut = [];
        for (let j = 0; j < 3; j++) {
          const a = corners[j], b = corners[(j + 1) % 3];
          if ((a.y < y) !== (b.y < y)) { const u = (y - a.y) / (b.y - a.y); cut.push([lerp(a.x, b.x, u), lerp(a.z, b.z, u)]); }
        }
        if (cut.length === 2) for (let k = 0; k <= 6; k++) {
          const x = lerp(cut[0][0], cut[1][0], k / 6), z = lerp(cut[0][1], cut[1][1], k / 6), bin = Math.round((Math.atan2(z, x) / TAU + 1) * BINS) % BINS;
          slices[l][bin] = Math.max(slices[l][bin], Math.hypot(x, z));
        }
      }
    }
  }
  return slices;
}

/** How far the legs, or the hem of a robe, reach from the middle towards an angle at a height. Arms and weapons do not count. */
function girthOf(body, layer) {
  if (layer.data.girth) return layer.data.girth;
  const { legs, scale } = body, tall = Math.max(0, ...legs.map((l) => l.tall)), top = scale, slices = slicesOf(body, top);
  // What sticks out on one side only is an arm or a weapon.
  const trunk = slices.map((ring) => { const middling = [...ring].sort((p, q) => p - q)[BINS / 2]; return ring.map((r, i) => Math.min(Math.max(r, 0.8 * ring[(i + 1) % BINS], 0.8 * ring[(i + BINS - 1) % BINS]), ring[(i + BINS / 2) % BINS] || r, legs.length > 2 ? Infinity : middling * 1.12)); });
  const read = (l, a) => { const turn = ((a / TAU * BINS) % BINS + BINS) % BINS, k = Math.floor(turn), ring = trunk[Math.max(0, Math.min(SLICES - 1, l))]; return lerp(ring[k % BINS], ring[(k + 1) % BINS], turn - k); };
  return (layer.data.girth = (a, y) => {
    let r = 0.07 * scale;
    for (const l of legs) r = Math.max(r, l.x * Math.cos(a) + l.z * Math.sin(a) + l.r * 0.85);
    if (y < tall * 0.85) return r;
    const l = clamp(y / top) * SLICES - 0.5, low = Math.floor(l);
    return Math.max(r, legs.length && low + 0.5 < tall / top * SLICES ? read(Math.ceil(l), a) : lerp(read(low, a), read(low + 1, a), l - low));
  });
}

// ------------------------------------------------------------ the mesh
/** A smooth curve through points. It measures its length in `fine` steps; three.js would take 200, which is most of the work for a rootlet. */
const curve = (points, fine) => Object.assign(new THREE.CatmullRomCurve3(points, false, 'centripetal'), { arcLengthDivisions: fine });

/** The rings or sides of a tube that a coarser shape keeps: about every `step`-th of `n`, and the last one. */
const kept = (n, step) => { const m = Math.max(3, Math.ceil(n / step)); return Array.from({ length: m + 1 }, (_, i) => Math.round(i * n / m)); };
const BACK = 2; // added to the third number of `grain` for a face that is lit as if it were seen from behind

const PARTS = { position: 3, normal: 3, color: 3, spine: 3, live: 4, grain: 3 };
let room = 4096; // corners
const desk = {}; // what every Growth writes on before mesh() copies it: fresh memory for each creature would cost as much as the work itself
for (const [name, n] of Object.entries(PARTS)) desk[name] = new Float32Array(room * n);

/**
 * Collects tubes, thorns, leaves and clods for one geometry. `live` is [when it has grown to here, its rhythm, how it tightens in x and z].
 * `levels` are the triangles for each level of detail, the finest first. All of them use the same corners.
 */
class Growth {
  count = 0; levels = [[], [], []];
  corner(p, n, c, spine, live, grain) { return this.point(p.x, p.y, p.z, n.x, n.y, n.z, c, spine, live, grain[0], grain[1], grain[2]); }
  point(x, y, z, nx, ny, nz, c, spine, live, across, along, kind) {
    if (this.count === room) {
      room *= 2;
      for (const [name, n] of Object.entries(PARTS)) { const had = desk[name]; (desk[name] = new Float32Array(room * n)).set(had); }
    }
    const { position: p, normal: n, color: k, spine: s, live: l, grain: g } = desk, i = this.count * 3, j = this.count * 4;
    p[i] = x; p[i + 1] = y; p[i + 2] = z; n[i] = nx; n[i + 1] = ny; n[i + 2] = nz; k[i] = c.r; k[i + 1] = c.g; k[i + 2] = c.b;
    s[i] = spine.x; s[i + 1] = spine.y; s[i + 2] = spine.z; g[i] = across; g[i + 1] = along; g[i + 2] = kind;
    l[j] = live[0]; l[j + 1] = live[1]; l[j + 2] = live[2]; l[j + 3] = live[3];
    return this.count++;
  }
  /** A triangle on the levels of detail `from` to `to`. */
  face(a, b, c, from = 0, to = 2) { for (let l = from; l <= to; l++) this.levels[l].push(a, b, c); }

  /**
   * A tapered root along a curve. `thick(u)` is its radius, `tone(u, up, ridge, inward)` its colour and `live(u, p)` as above.
   * It is not round: strands twist along it. `wrap` is the share of the bark that lies round it, with its seam below. Gives back a function for places on its surface.
   */
  tube(line, steps, sides, thick, tone, live, twist, wrap = 1) {
    const points = line.getSpacedPoints(steps), long = line.getLength(), shift = this.count * 3 * 0.137 % 1, way = points.map((p, i) => points[Math.min(steps, i + 1)].clone().sub(points[Math.max(0, i - 1)]).normalize());
    const across = [], first = this.count, wide = sides + 1;
    let n = Math.abs(way[0].y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0);
    for (let i = 0; i <= steps; i++) { n = n.clone().addScaledVector(way[i], -n.dot(way[i])).normalize(); across.push([n, way[i].clone().cross(n)]); }
    const ridge = (a, u) => 0.17 * Math.cos(2 * a + twist * u) + 0.10 * Math.cos(3 * a - twist * 1.7 * u);
    // Thousands of corners: they are worked out in plain numbers, without an object for each.
    const grid = new Float64Array((steps + 1) * sides * 3), ridges = new Float64Array((steps + 1) * sides);
    for (let i = 0, q = 0; i <= steps; i++) {
      const u = i / steps, r = thick(u), c = points[i], [e, f] = across[i];
      for (let k = 0; k < sides; k++, q++) {
        const a = k * TAU / sides + Math.PI, high = ridges[q] = ridge(a, u), x = Math.cos(a) * r * (1 + high), y = Math.sin(a) * r * (1 + high);
        grid[q * 3] = c.x + e.x * x + f.x * y; grid[q * 3 + 1] = c.y + e.y * x + f.y * y; grid[q * 3 + 2] = c.z + e.z * x + f.z * y;
      }
    }
    const thin = 0.6 * thick(0.3), g = grid;
    let run = shift;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps, c = points[i], l = live(u, c), hold = Math.hypot(l[2], l[3]) + 1e-6, next = Math.min(steps, i + 1) * sides, last = Math.max(0, i - 1) * sides;
      run += long / steps * wrap / (2 * TAU * Math.max(thick(u), thin)); // plates keep their proportions where the wood gets thinner
      for (let at = 0; at <= sides; at++) {
        const k = at % sides, p = (i * sides + k) * 3, a = (next + k) * 3, b = (last + k) * 3, d = (i * sides + (k + 1) % sides) * 3, e = (i * sides + (k + sides - 1) % sides) * 3;
        let ox = g[p] - c.x, oy = g[p + 1] - c.y, oz = g[p + 2] - c.z, size = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1;
        ox /= size; oy /= size; oz /= size;
        const ax = g[a] - g[b], ay = g[a + 1] - g[b + 1], az = g[a + 2] - g[b + 2], bx = g[d] - g[e], by = g[d + 1] - g[e + 1], bz = g[d + 2] - g[e + 2];
        let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
        size = (Math.sqrt(x * x + y * y + z * z) || 1) * (x * ox + y * oy + z * oz < 0 ? -1 : 1);
        x = lerp(x / size, ox, 0.35); y = lerp(y / size, oy, 0.35); z = lerp(z / size, oz, 0.35);
        size = Math.sqrt(x * x + y * y + z * z) || 1;
        this.point(g[p], g[p + 1], g[p + 2], x / size, y / size, z / size, tone(u, y / size, ridges[i * sides + k], (l[2] * ox + l[3] * oz) / hold), c, l, at / sides * wrap + shift, run, 0);
      }
    }
    for (const [level, along, round] of [[0, 1, 1], [1, 2, 1], [2, 3, 2]]) {
      const rows = kept(steps, along), rim = kept(sides, round), list = this.levels[level];
      for (let i = 1; i < rows.length; i++) for (let k = 1; k < rim.length; k++) {
        const a = first + rows[i - 1] * wide + rim[k - 1], b = first + rows[i] * wide + rim[k - 1], c = first + rows[i - 1] * wide + rim[k], d = first + rows[i] * wide + rim[k];
        list.push(a, c, b, c, d, b);
      }
    }
    return (u, a) => {
      const i = Math.min(steps, Math.round(u * steps)), v = i / steps, r = thick(v) * (1 + ridge(a, v));
      const p = points[i].clone().addScaledVector(across[i][0], Math.cos(a) * r).addScaledVector(across[i][1], Math.sin(a) * r), out = p.clone().sub(points[i]).normalize();
      return { p, out, way: way[i], spine: points[i], live: live(v, points[i]) };
    };
  }

  /** A thorn that leans along the wood and hooks over at its tip. */
  thorn({ p, out, way, spine, live }, long, wide, lean, foot, tip) {
    const side = way.clone().cross(out), ring = [];
    for (const [h, w, along] of [[-0.12, 1, 0], [0.55, 0.52, 0.16 * lean]]) ring.push([0, 1, 2].map((k) => {
      const a = k * TAU / 3, n = way.clone().multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a));
      return this.corner(p.clone().addScaledVector(out, h * long).addScaledVector(way, along * long).addScaledVector(n, w * wide), n, TINT.copy(foot).lerp(tip, h > 0 ? 0.6 : 0), spine, live, [0.01 * k, h * long, BACK]);
    }));
    const end = this.corner(p.clone().addScaledVector(out, 0.92 * long).addScaledVector(way, 0.62 * lean * long), out, tip, spine, live, [0, long, BACK]);
    for (let k = 0; k < 3; k++) {
      const j = (k + 1) % 3;
      this.face(ring[0][j], ring[0][k], ring[1][k], 0, 1); this.face(ring[1][j], ring[0][j], ring[1][k], 0, 1); this.face(ring[1][j], ring[1][k], end, 0, 1);
      this.face(ring[0][j], ring[0][k], end, 2);
    }
  }

  /** A leaf that is folded along its rib, arched, and hangs at its tip. It is widest near its stalk. */
  leaf(at, way, up, long, tint, live) {
    const side = way.clone().cross(up).normalize(), p = (along, out, high) => at.clone().addScaledVector(way, along * long).addScaledVector(side, out * long).addScaledVector(up, high * long);
    const arch = (a) => 0.16 * Math.sin(Math.PI * Math.min(1, a * 1.1)) - 0.20 * a * a, slope = (a) => way.clone().addScaledVector(up, 0.45 * Math.cos(Math.PI * a) - 0.4 * a).normalize(), rib = [], AT = [0, 0.13, 0.36, 0.62, 0.84, 1.06], HALF = [0, 0.23, 0.33, 0.25, 0.12, 0];
    // It has a back of its own, so that nothing else has to be drawn from both sides.
    for (const back of [0, BACK]) {
      const face = (a, b, c, from, to) => back ? this.face(a, c, b, from, to) : this.face(a, b, c, from, to);
      rib.length = 0;
      for (const a of AT) rib.push(this.corner(p(a, 0, arch(a)), slope(a).cross(side).negate(), tint, at, live, [0, a, 1 + back]));
      for (const s of [-1, 1]) {
        let last = rib[0], widest;
        for (let i = 1; i < 5; i++) {
          const n = slope(AT[i]).cross(side).negate().addScaledVector(side, -0.55 * s).normalize(), rim = this.corner(p(AT[i] - 0.05, HALF[i] * s, arch(AT[i]) + 0.35 * HALF[i]), n, tint, at, live, [1, AT[i] - 0.05, 1 + back]);
          if (i > 1) face(last, rim, rib[i - 1], 0, 1);
          face(rib[i - 1], rim, rib[i], 0, 1);
          if (i === 2) widest = rim;
          last = rim;
        }
        face(last, rib[5], rib[4], 0, 1);
        face(rib[0], widest, rib[5], 2);
      }
    }
  }

  /** A clod of earth that was broken up. It comes out of the ground from `spine`. */
  clod(x, y, z, size, seed, live) {
    const spine = V(x, y - size, z), ends = [[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1], [0, 1, 0]].map(([a, b, c], i) => {
      const s = size * (0.65 + 0.6 * hash(i, 3, seed)), turn = seed * 1.7, n = V(a * Math.cos(turn) - c * Math.sin(turn), b * 0.75, a * Math.sin(turn) + c * Math.cos(turn));
      return this.corner(V(x, y, z).addScaledVector(n, s).add(V(0, b ? 0 : -0.25 * size, 0)), n.add(V(0, 0.5, 0)).normalize(), TINT.copy(EARTH).multiplyScalar((b ? 1.15 : 0.6) * (0.75 + 0.5 * hash(seed, i, 4))), spine, live, [i * 0.03, hash(seed, 1, 1), 0.25]);
    });
    for (let i = 0; i < 4; i++) this.face(ends[i], ends[4], ends[(i + 1) % 4]);
  }

  mesh(body, layer, { moss, open }) {
    const geometry = new THREE.BufferGeometry();
    for (const [name, to] of [['position', 'position'], ['normal', 'normal'], ['color', 'color'], ['spine', 'rootedSpine'], ['live', 'rootedLive'], ['grain', 'rootedGrain']]) {
      geometry.setAttribute(to, new THREE.BufferAttribute(desk[name].slice(0, this.count * PARTS[name]), PARTS[name]));
    }
    const material = new THREE.MeshLambertMaterial({ vertexColors: true }), { shared } = body;
    const uniforms = {
      rootedGrow: layer.k, rootedPull: pullOf(layer), rootedSeconds: shared.seconds, rootedNoise: shared.noiseMap, rootedSheets: shared.sheets, rootedSun: shared.sun, rootedDay: shared.daylight, rootedWay: body.uniforms.skinWay,
      rootedOpen: { value: open }, rootedMoss: { value: moss }, rootedSize: { value: body.scale },
    };
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + rootedWoodVertexHead).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + rootedWoodVertex);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + rootedWoodHead)
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + rootedWoodColor).replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n' + rootedWoodNormal).replace('#include <opaque_fragment>', rootedWoodShine + '\n#include <opaque_fragment>');
    };
    material.customProgramCacheKey = () => `status rooted wood ${layer.look}`;
    const mesh = withLevels(new THREE.Mesh(geometry, material), this.levels);
    mesh.receiveShadow = true;
    return mesh;
  }
}

/** How tight it holds now: the wood and the skin read the same value. */
const pullOf = (layer) => (layer.data.pull ||= { value: 0 });

// ------------------------------------------------------------ a: gripping roots
/** The course of every root: from below the ground, over a hump, low round the legs, and then up the body like fingers. */
function rootsOf(body, layer) {
  if (layer.data.roots) return layer.data.roots;
  const { legs, scale: S, high } = body, { seed } = layer, girth = girthOf(body, layer), many = legs.length > 2;
  const tall = legs.length ? Math.max(...legs.map((l) => l.tall)) : 0, top = tall ? tall * (many ? 1.72 : 1.55) : Math.min(0.58 * high, 0.62 * S), roots = [];
  const wind = (entry, dir, turns, end, thick, far, hump, lag, middle, around) => {
    const r0 = around(entry, 0.05 * S), points = [], at = (a, r, y) => points.push(V(middle.x + r * Math.cos(a), y, middle.z + r * Math.sin(a)));
    const ground = (a, r) => body.gy(middle.x + r * Math.cos(a), middle.z + r * Math.sin(a));
    for (const [on, out, up] of [[-0.03, 1.50, -0.075 * S], [0.01, 1.18, -0.004 * S], [0.10, 0.80, 0.62 * hump], [0.22, 0.46, 0.95 * hump], [0.37, 0.18, 0.85 * hump]]) at(entry + dir * on, r0 + far * out, ground(entry + dir * on, r0 + far * out) + up);
    const n = Math.max(4, Math.ceil(turns * 9)), a0 = entry + dir * 0.5, turnTo = (v) => a0 + dir * turns * TAU * (1 - (1 - v) ** 1.5);
    for (let j = 1; j <= n; j++) {
      const v = j / n, a = turnTo(v), y = lerp(0.62 * hump, end, v ** 1.55) + 0.016 * S * (hash(j, roots.length, seed) - 0.5);
      at(a, Math.max(around(a, y), around(a, y + 0.05 * S)) + thick * lerp(0.75, 0.30, v) + 0.008 * S * hash(j, roots.length + 9, seed), y);
    }
    const a = turnTo(1) + dir * 0.32;
    at(a, around(a, end) + 0.010 * S, end + 0.012 * S); // the tip lies on the body like a finger
    const line = curve(points, 100);
    roots.push({ line, thick, lag, middle, climbs: true, foot: [points[1].x, points[1].z] });
  };
  // Round both legs together, or round the hem. They come from all sides and wind against each other.
  const middle = V(), turn = hash(1, 1, seed) * 1.2, wide = many ? 0.28 : 0.27; // long bodies hide what is close to them
  for (const [i, [dir, turns, end, thick, far, hump]] of [[1, 0.70, 0.86, 0.054, 0, 0.13], [-1, 0.55, 0.74, 0.044, 0.05, 0.10], [1, 0.60, 1, 0.048, 0.01, 0.15], [-1, 0.30, 0.92, 0.043, 0.03, 0.12], [1, 0.50, 0.70, 0.041, -0.02, 0.11]].entries()) {
    wind(turn + i * TAU / 5 + 0.35 * (hash(i, 2, seed) - 0.5), dir, turns * (many ? 0.6 : 1), top * end, thick * (many ? 1.2 : 1) * S, (wide + far) * S, hump * (many ? 1.6 : 1) * S, 0.045 * i, middle, girth);
  }
  // And one round each leg, where they stand far enough apart.
  if (many) for (const [i, leg] of legs.slice(0, 6).entries()) {
    wind(Math.atan2(leg.z, leg.x) + 0.3, i % 2 ? 1 : -1, 1.35, leg.tall * 0.92, 0.029 * S, 0.17 * S, 0.075 * S, 0.1 + 0.05 * (i % 3), V(leg.x, 0, leg.z), () => leg.r * 0.86);
  }
  return (layer.data.roots = roots);
}

/** A root stays strong for long, and is thin only at its tip. */
const taper = (u) => (1.10 - 0.55 * u ** 1.4) * (1 - 0.80 * smooth(0.55, 1, u));

/** Thin green vines that come up between the roots, wind round the body to its waist or higher, and carry leaves on both sides. */
function vines(growth, body, layer) {
  const { scale: S, legs, high } = body, { seed } = layer, girth = girthOf(body, layer), many = legs.length > 2;
  const top = many ? Math.max(...legs.map((l) => l.tall)) * 1.9 : Math.min(0.80 * high, 0.86 * S) * (legs.length ? 0.92 : 0.86);
  for (let i = 0; i < 4; i++) {
    const h = (j) => hash(i, j, seed + 31), dir = i % 2 ? -1 : 1, a0 = 0.7 + i * TAU / 4 + 0.7 * h(1), turns = (many ? 0.45 : 0.62) + 0.35 * h(2), end = top * (0.70 + 0.30 * h(3)), thick = (0.0105 + 0.004 * h(4)) * S, lag = 0.10 + 0.10 * h(5), points = [], n = 13;
    for (let j = 0; j <= n; j++) {
      const v = j / n, a = a0 + dir * turns * TAU * v ** 0.85 + 0.10 * Math.sin(v * 9 + i * 2), y = v < 0.16 ? lerp(-0.05 * S, 0.05 * S, v / 0.16) : lerp(0.05 * S, end, ((v - 0.16) / 0.84) ** 1.15);
      const r = Math.max(girth(a, y), girth(a, y + 0.03 * S)) + thick * 0.8 + 0.30 * S * Math.max(0, 1 - v / 0.22) + 0.006 * S * h(10 + j), x = r * Math.cos(a), z = r * Math.sin(a);
      points.push(V(x, y + body.gy(x, z) * (1 - v), z));
    }
    const line = curve(points, 100), old = (u) => 1 - smooth(0.05, 0.55, u);
    const live = (u) => [lag + (0.98 - lag) * u, i * 2.3 + seed, 0, 0];
    const on = growth.tube(line, 40, 5, (u) => thick * (1.15 - 0.75 * u ** 1.5), (u, up) => TINT.copy(VINE).lerp(VINE_OLD, 0.8 * old(u)).multiplyScalar(3.2 + 1.4 * up), live, 3, 0.3);
    const leaves = 11;
    for (let j = 0; j < leaves; j++) {
      const u = 0.20 + 0.79 * (j + 0.4 * h(40 + j)) / leaves, spot = on(u, 0), from = V(spot.p.x, 0, spot.p.z).normalize(), across = from.clone().cross(spot.way).normalize().multiplyScalar(j % 2 ? 1 : -1);
      // They lie against the body like tiles, and lift off it a little.
      const way = across.multiplyScalar(0.85).addScaledVector(spot.way, 0.55).addScaledVector(from, 0.30 + 0.25 * h(60 + j)).add(V(0, -0.20, 0)).normalize(), up = from.clone().multiplyScalar(0.8).add(V(0, 0.6, 0));
      up.addScaledVector(way, -up.dot(way)).normalize();
      growth.leaf(spot.spine.clone().addScaledVector(from, thick * 0.7), way, up, (0.062 + 0.038 * h(80 + j)) * S * (1 - 0.35 * u), LEAVES[Math.floor(h(100 + j) * 2.99)], spot.live);
    }
  }
}

function rootMesh(body, layer) {
  const growth = new Growth(), { scale: S } = body, { seed } = layer;
  const roots = rootsOf(body, layer);
  for (const [i, { line, thick, lag, middle, climbs }] of roots.entries()) {
    const main = thick > 0.034 * S, knots = hash(i, 5, seed) * 6;
    const radius = (u) => taper(u) * thick * (1 + 0.13 * Math.sin(u * 21 + knots) * Math.sin(u * 8 + knots * 2)) * (1 + 0.35 * (1 - smooth(0, 0.14, u)));
    const tone = (u, up, ridge, inward) => {
      TINT.setScalar(clamp(0.86 + 0.16 * up + 0.55 * ridge) * (1 - 0.55 * smooth(0.0, -0.9, up)) * (1 - 0.35 * clamp(inward) * (climbs ? 1 : 0)));
      return TINT.lerp(SOILED, 0.85 * (1 - smooth(0.05, 0.20, u)));
    };
    const live = (u, p) => {
      const x = middle.x - p.x, z = middle.z - p.z, d = Math.hypot(x, z) + 1e-6, hold = 0.020 * S * smooth(0.16, 0.42, u) * (main ? 1 : 0.4);
      return [lag + (0.98 - lag) * u, i * 1.9 + seed, x / d * hold, z / d * hold];
    };
    const on = growth.tube(line, main ? 38 : 22, main ? 9 : 6, radius, tone, live, 7 + 5 * hash(i, 2, seed), main ? 1 : 0.7);
    for (let j = 0; j < (main ? 6 : 2); j++) {
      const u = 0.16 + 0.70 * (j + hash(i, j, seed)) / (main ? 6 : 2), spot = on(u, hash(j, i, seed + 1) * TAU);
      if (spot.out.x * spot.live[2] + spot.out.z * spot.live[3] > 0.004 * S) continue; // not into the leg
      growth.thorn(spot, (0.040 + 0.026 * hash(i, j, seed + 2)) * S, 0.013 * S, 0.8, PLAIN, PLAIN);
    }
    // Rootlets come off its sides, feel over the ground and go back into it.
    for (let j = 0; main && j < 5; j++) {
      const from = on(0.07 + 0.075 * j + 0.03 * hash(i, j, seed + 7), (j % 2 ? 1.75 : -1.75) + 0.5 * hash(j, i, seed + 7)), p = from.p, out = V(from.out.x, 0, from.out.z).normalize(), side = V(-out.z, 0, out.x), long = (0.13 + 0.12 * hash(i, j, seed + 8)) * S, bend = (hash(j, i, seed + 9) - 0.5) * 0.9;
      const at = (d, up) => { const q = p.clone().addScaledVector(out, d * long).addScaledVector(side, bend * d * d * long); if (d) q.y = body.gy(q.x, q.z) + up * S; return q; };
      const root = curve([p.clone().addScaledVector(from.out, -0.012 * S), at(0.30, Math.max(0.018, (p.y / S) * 0.45)), at(0.62, 0.012), at(0.85, 0.006), at(1, -0.02)], 40), thin = (0.0085 + 0.005 * hash(i, j, seed + 10)) * S;
      growth.tube(root, 9, 5, (u) => thin * (1.25 - 0.95 * u), (u, up) => TINT.setScalar(0.80 + 0.2 * up).lerp(SOILED, 0.7 * smooth(0.6, 1, u)), (u) => [from.live[0] + 0.12 + 0.2 * u, from.live[1], 0, 0], 4, 0.35);
    }
    // The ground is broken where it came out.
    if (main) for (let j = 0; j < 5; j++) {
      const a = j * 1.3 + hash(i, j, seed + 4) * 1.2, r = (0.075 + 0.05 * hash(j, i, seed + 5)) * S, p = line.getPoint(0.035), x = p.x + r * Math.cos(a), z = p.z + r * Math.sin(a);
      growth.clod(x, body.gy(x, z) + 0.008 * S, z, (0.022 + 0.024 * hash(i, j, seed + 6)) * S, i * 7 + j, [0.02 * j, 0, 0, 0]);
    }
  }
  vines(growth, body, layer);
  return growth.mesh(body, layer, { moss: 0.85, open: 0 });
}

/** The roots that climb, for the shader on the body: 32 places with the radius there. */
function pathOf(body, layer) {
  const climbing = rootsOf(body, layer).filter((r) => r.thick > 0.034 * body.scale).slice(0, 4), n = 32 / climbing.length, path = [];
  for (const { line, thick } of climbing) for (let i = 0; i < n; i++) {
    const u = lerp(0.36, 0.98, i / (n - 1)), p = line.getPointAt(u);
    path.push(new THREE.Vector4(p.x, p.y, p.z, thick * taper(u) * (i ? 1 : -1)));
  }
  return path;
}

// ------------------------------------------------------------ b: thorn tangle
function caneMesh(body, layer) {
  const growth = new Growth(), { scale: S, legs, high } = body, { seed } = layer, girth = girthOf(body, layer), n = legs.length > 2 ? 14 : 13;
  const top = legs.length ? 0.40 * S : Math.max(0.36 * S, 0.5 * Math.min(high, 0.8));
  const hem = legs.length ? Math.max(...legs.map((l) => l.tall)) * 1.05 : 0;
  for (let i = 0; i < n; i++) {
    const h = (j) => hash(i, j, seed), dir = i % 4 < 2 ? 1 : -1, a0 = (i + 0.6 * h(1)) * TAU / n, hooks = i % 2 === 0, sweep = dir * (hooks ? 0.55 + 0.65 * h(2) : 1.2 + 0.8 * h(2)), up = top * (hooks ? 0.72 + 0.50 * h(3) : 0.42 + 0.30 * h(3)), thick = (hooks ? 0.022 + 0.008 * h(4) : 0.015 + 0.007 * h(4)) * S, out = (0.15 + 0.12 * h(5)) * S;
    // Half of them rise outside and strike inwards like claws. The others lie low across them and go back into the ground.
    const course = hooks ? [[0, out * 1.22, -0.08 * S], [0.13, out * 1.20, up * 0.30], [0.38, out * 0.94, up * 0.76], [0.64, out * 0.50, up], [0.86, 0.030 * S, up * 0.95], [1, -0.022 * S, up * 0.80]]
      : [[0, out, -0.07 * S], [0.12, out * 1.02, up * 0.55], [0.38, out * 0.50, up * 0.88], [0.62, out * 0.42, up * 0.78], [0.88, out * 0.95, up * 0.36], [1, out * 1.05, -0.05 * S]];
    const points = course.map(([v, r, y], j) => {
      const a = a0 + sweep * v, at = Math.max(girth(a, hooks ? Math.max(y, hem) : y), girth(a, y + 0.04 * S)) + r + thick + (j && j < 5 ? 0.055 * S * (h(20 + j) - 0.4) : 0), x = at * Math.cos(a), z = at * Math.sin(a);
      return V(x, body.gy(x, z) * (1 - v) + y + (j && j < 5 ? 0.06 * S * (h(90 + j) - 0.5) : 0), z);
    });
    const line = curve(points, 80), green = h(6) < 0.4, own = green ? CANE_GREEN : CANE, lag = 0.22 * h(7);
    const radius = (u) => thick * (hooks ? 1.15 - 1.0 * u ** 1.5 : 1.12 - 0.25 * u);
    const tone = (u, up, ridge, inward) => TINT.copy(own).lerp(PALE, clamp(0.36 * up + 1.2 * ridge)).lerp(CANE_DARK, clamp(0.60 * smooth(0.1, -0.9, up) - 1.3 * ridge + 0.3 * inward)).lerp(EARTH, 0.7 * (1 - smooth(0.02, 0.12, u)));
    const live = (u, p) => { const free = 0.055 * smooth(0.03, 0.3, u) * (hooks ? 1 : smooth(1, 0.75, u)); return [lag + (0.98 - lag) * u, i * 1.7 + seed, -p.x * free, -p.z * free]; };
    const on = growth.tube(line, 15, 5, radius, tone, live, 5);
    // A little heap of earth at its foot.
    const foot = line.getPoint(0.05);
    for (let j = 0; j < 4; j++) {
      const a = j * 1.57 + h(100 + j), r = (0.028 + 0.030 * h(104 + j)) * S, x = foot.x + r * Math.cos(a), z = foot.z + r * Math.sin(a);
      growth.clod(x, body.gy(x, z) + 0.006 * S, z, (0.022 + 0.020 * h(108 + j)) * S, i * 5 + j, [lag * 0.3, 0, 0, 0]);
    }
    const thorns = 7;
    for (let j = 0; j < thorns; j++) {
      // Along two sides of the cane, and more of them towards the body.
      const spot = on(0.12 + 0.84 * (j + 0.5 * h(30 + j)) / thorns, j * 2.4 + h(8) * 6);
      growth.thorn(spot, (0.046 + 0.030 * h(40 + j)) * S, 0.017 * S, hooks ? 0.9 : -0.8, own, THORN);
    }
    for (let j = 0; j < 3; j++) {
      const spot = on(0.18 + 0.27 * j + 0.12 * h(50 + j), h(60 + j) * TAU), way = spot.out.clone().multiplyScalar(0.8).addScaledVector(spot.way, 0.5).add(V(0.4 * Math.cos(a0), 0.2, 0.4 * Math.sin(a0))).normalize();
      growth.leaf(spot.p, way, V(0, 1, 0).addScaledVector(way, -way.y).normalize(), (0.070 + 0.045 * h(70 + j)) * S, LEAVES[Math.floor(h(80 + j) * 3.5)], spot.live);
    }
  }
  // Leaves lie where the canes come out of the ground.
  for (let i = 0; i < 22; i++) {
    const a = i * 2.4 + hash(i, 1, seed + 5), r = girth(a, 0.05 * S) + (0.10 + 0.24 * hash(i, 2, seed + 5)) * S, x = r * Math.cos(a), z = r * Math.sin(a), b = a + 2.2 * (hash(i, 3, seed + 5) - 0.5);
    const way = V(Math.cos(b), 0.25 + 0.4 * hash(i, 4, seed + 5), Math.sin(b)).normalize();
    growth.leaf(V(x, body.gy(x, z) + 0.01 * S, z), way, V(0, 1, 0).addScaledVector(way, -way.y).normalize(), (0.085 + 0.055 * hash(i, 5, seed + 5)) * S, LEAVES[Math.floor(hash(i, 6, seed + 5) * 4)], [0.25 * hash(i, 7, seed), i, 0, 0]);
  }
  return growth.mesh(body, layer, { moss: 0.25, open: 5.5 });
}

/** Scratches on whatever the canes reach: 12 of them, often two side by side. */
function cutsOf(body, layer) {
  const { spots, scale: S, legs, high } = body, { seed } = layer, top = legs.length ? 0.56 * S : Math.min(0.56 * S, high * 0.6);
  const girth = girthOf(body, layer), low = spots.filter((s) => s.y < top && s.y > 0.03 * S && Math.abs(s.ny) < 0.75 && Math.hypot(s.x, s.z) < 1.05 * girth(Math.atan2(s.z, s.x), s.y)), cuts = []; // not on a weapon
  for (let i = 0; cuts.length < 24; i++) {
    const s = (low.length ? low : spots)[(i * 5 + 1) % (low.length || spots.length)], n = V(s.nx, s.ny, s.nz), side = V(0, 1, 0).cross(n).normalize(), up = n.clone().cross(side);
    if (side.lengthSq() < 0.5) side.set(1, 0, 0);
    const a = (hash(i, 1, seed) < 0.5 ? 1 : -1) * (0.35 + 0.65 * hash(i, 2, seed)), way = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)), across = n.clone().cross(way);
    const long = (0.09 + 0.10 * hash(i, 3, seed)) * S, when = 0.3 + 0.7 * hash(i, 4, seed);
    for (let j = 0; j < (hash(i, 5, seed) < 0.6 ? 2 : 1) && cuts.length < 24; j++) {
      const from = V(s.x, s.y, s.z).addScaledVector(way, (-0.5 + 0.18 * j) * long).addScaledVector(across, 0.026 * S * j), to = from.clone().addScaledVector(way, long * (1 - 0.35 * j)).addScaledVector(across, 0.008 * S * j);
      cuts.push(new THREE.Vector4(from.x, from.y, from.z, (0.0095 - 0.0025 * j) * S), new THREE.Vector4(to.x, to.y, to.z, when));
    }
  }
  return cuts;
}

// ------------------------------------------------------------ particles
/** Where the ground breaks open, one after the other round the feet. */
function crumbs(body, air, u, strength, seed, places) {
  const { scale: S } = body, s = u * 0.55;
  for (let i = 0; i < 7; i++) {
    const [x, z] = places[i % places.length], a = hash(i, 1, seed) * TAU, far = (0.05 + (0.10 + 0.35 * hash(i, 2, seed)) * s) * S, y = 0.03 + (0.75 + 0.7 * hash(i, 3, seed)) * s - 3.4 * s * s;
    if (y < 0) continue;
    const size = (0.022 + 0.022 * hash(i, 4, seed)) * S;
    air.sprite(CHIP, x + far * Math.cos(a), body.gy(x, z) + y * S, z + far * Math.sin(a), size, size, CLOD, strength, i * 0.37 + seed, i + u * 4);
  }
}
const FEET = [[0, 0], [0, 0], [0, 0], [0, 0]];

export default {
  a: {
    name: 'gripping roots',
    grow: 0.9, fade: 0.6,
    skin: { head: rootedHeadA, color: rootedColorA, shine: rootedShineA, uniforms: (body, layer) => ({ rooted_pull: pullOf(layer), rooted_path: { value: pathOf(body, layer) } }) },
    build(body, layer) { layer.data.feet = rootsOf(body, layer).filter((r) => r.thick > 0.034 * body.scale).map((r) => r.foot); return rootMesh(body, layer); },
    update(body, k, t, dt, layer) {
      layer.data.pull.value = k * pullAt(beatOf(t, layer.seed));
      layer.data.rising = k < 1 && k > (layer.data.was || 0);
      layer.data.was = k;
    },
    // It tries to break loose, leans further and further, and is pulled back.
    pose(body, k, t, inner, layer) {
      const beat = beatOf(t, layer.seed), way = hash(Math.floor(beat + 0.3), 3, layer.seed) * TAU, strain = k * strainAt(beat), shake = 0.012 * strain * Math.sin(t * 31);
      inner.rotation.x += 0.075 * strain * Math.sin(way) + shake;
      inner.rotation.y += 0.10 * strain * Math.cos(way);
      inner.position.x += 0.030 * body.scale * strain * Math.cos(way);
      inner.position.z += 0.018 * body.scale * strain * Math.sin(way);
    },
    air(body, k, t, air, layer) {
      const { scale: S } = body, { data, seed } = layer, feet = data.feet || FEET, beat = beatOf(t, seed), u = beat - Math.floor(beat), turn = Math.floor(beat);
      // Dark, broken earth where the roots come out.
      for (let i = 0; i < feet.length; i++) air.flat(STAIN, feet[i][0], feet[i][1], 0.40 * S, 0.34 * S, SOIL, 0.85 * smooth(0, 0.35, k), seed + i * 1.7, i * 2.1, 0);
      air.flat(STAIN, 0, 0, 0.95 * S, 0.90 * S, SOIL, 0.55 * smooth(0.2, 0.8, k), seed + 9, seed, 0);
      if (data.rising) crumbs(body, air, (k * 1.8) % 1, 1, seed + Math.floor(k * 1.8) * 7, feet);
      else if (u < 0.17) crumbs(body, air, u / 0.17, k, seed + turn, feet);
      // A little dust at each pull.
      const puff = data.rising ? k : u * 2.6;
      if (puff < 1) for (let i = 0; i < 2; i++) { const [x, z] = feet[(i + turn * 2 & 3) % feet.length]; air.sprite(MIST, x, body.gy(x, z) + (0.07 + 0.10 * puff) * S, z, (0.26 + 0.24 * puff) * S, (0.17 + 0.12 * puff) * S, DUST, 0.42 * k * Math.sin(Math.PI * Math.min(1, puff + 0.1)), seed + i * 2.3, 0, puff); }
    },
  },
  b: {
    name: 'thorn tangle',
    grow: 0.8, fade: 0.6,
    skin: { head: rootedHeadB, color: rootedColorB, shine: rootedShineB, uniforms: (body, layer) => ({ rooted_pull: pullOf(layer), rooted_cuts: { value: cutsOf(body, layer) } }) },
    build: caneMesh,
    update(body, k, t, dt, layer) { layer.data.pull.value = k * pullAt(beatOf(t, layer.seed)); },
    // Every pull drives the thorns in: it flinches away from them.
    pose(body, k, t, inner, layer) {
      const beat = beatOf(t, layer.seed), u = beat - Math.floor(beat), way = hash(Math.floor(beat), 4, layer.seed) * TAU, start = k * smooth(0, 0.03, u) * Math.exp(-u * 9) * Math.cos(u * 26);
      inner.rotation.x += 0.070 * start * Math.sin(way);
      inner.rotation.y += 0.13 * start * Math.cos(way);
      inner.position.x += 0.016 * body.scale * start * Math.cos(way);
    },
    air(body, k, t, air, layer) {
      const { scale: S, widest } = body, { seed } = layer, r = Math.min(widest, 0.42 * S);
      // The shade inside the tangle.
      air.flat(STAIN, 0, 0, (2 * r + 0.42 * S), (2 * r + 0.36 * S), SHADE, 0.70 * smooth(0, 0.6, k), seed, seed, 0);
      // Leaves come off, tumble down and lie there for a while.
      for (let i = 0; i < 5; i++) {
        const v = t * (0.17 + 0.03 * (i % 3)) + i * 0.37 + seed * 0.17, u = v % 1, n = Math.floor(v), a = hash(i, n, seed) * TAU, fall = Math.min(1, u / 0.62), out = r + (0.10 + 0.34 * fall) * S, tip = fall < 1 ? Math.sin(fall * 13 + i) : 0.4;
        const x = out * Math.cos(a) + 0.05 * S * tip, z = out * Math.sin(a), size = (0.050 + 0.018 * (i % 3)) * S;
        air.sprite(CHIP, x, body.gy(x, z) + (0.02 + 0.36 * (1 - fall ** 1.4)) * S, z, size * 1.25, size * (0.35 + 0.35 * Math.abs(tip)), LEAF[(i + n) % 3], k * smooth(0, 0.08, u) * (1 - smooth(0.86, 1, u)), i * 0.61 + n, a + tip * 0.9);
      }
    },
  },
};
