// The kit that every element of the masonry is modelled with: flat faces, faces with openings, the sides of an opening, mouldings swept
// along a line, and turned shapes. All of them go into one geometry for each material, so that a whole wall is three draw calls.
// Only what makes the outline is a shape; the stones are painted, and one painting shows several of them.
import * as THREE from 'three';
import { named } from '../named.js';
import { SURFACE } from './materials.js';
import { TILE } from './paint/ashlar.js';
import { layout, spot } from './paint/sheet.js';
import { UNIT } from './paint/limestone.js';

/** How large a piece of the sheet is in units of the world. */
const sizeOf = (id) => [layout[id].w / UNIT, layout[id].h / UNIT];

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

const sink = () => ({ position: [], normal: [], uv: [], color: [], index: [] });

export class Mason {
  /** `shift` moves the ashlar along the wall, so that no two walls show the same stones in the same place. */
  constructor({ shift = 0 } = {}) {
    this.sinks = { [SURFACE.ASHLAR]: sink(), [SURFACE.DRESSED]: sink(), [SURFACE.GLASS]: sink() };
    this.shift = shift;
    this.frame = null;
  }
  /**
   * Model with `draw()` in the frame of one face of a tower: its x runs along the face, its z out of it, and both turn by `turn` round
   * the upright through `at` ([x, y, z]). Every element then works on that face as on a straight wall. Frames nest: one within another
   * is in the space of the outer one, as a face of a tower that stands beside a gate.
   */
  within({ at, turn }, draw) {
    const before = this.frame, c = Math.cos(turn), s = Math.sin(turn);
    this.frame = { at, c, s, outer: before };
    try { draw(); } finally { this.frame = before; }
  }
  /** A point of the frame in the world, and a way: x' = x cos + z sin, z' = -x sin + z cos, frame by frame outwards. */
  #place(p, way = false) {
    for (let f = this.frame; f; f = f.outer) {
      const x = f.c * p[0] + f.s * p[2], z = -f.s * p[0] + f.c * p[2];
      p = way ? [x, p[1], z] : [f.at[0] + x, f.at[1] + p[1], f.at[2] + z];
    }
    return p;
  }
  /** The ashlar at a point of a face that looks towards `n`: its courses lie level, and run on round every corner. */
  ashlarAt(p, n) {
    const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    if (ay > ax && ay > az) return [(p[0] + this.shift) / TILE, p[2] / TILE];
    return [((az >= ax ? p[0] : p[2]) + this.shift) / TILE, -p[1] / TILE];
  }
  /**
   * A flat face through `points`, in ring order, that looks towards `n`. It may be concave. `uv` gives each point its place on the
   * texture; left out, the face shows ashlar. `tone` darkens or lightens it; `normals` makes it round in the light.
   */
  face(surface, points, n, uv, tone = 1, normals) {
    if (this.frame) { points = points.map((p) => this.#place(p)); n = this.#place(n, true); normals &&= normals.map((v) => this.#place(v, true)); }
    const s = this.sinks[surface], first = s.position.length / 3, k = [0, 1, 2].sort((a, b) => Math.abs(n[b]) - Math.abs(n[a]))[0];
    points.forEach((p, i) => {
      s.position.push(...p); s.normal.push(...(normals ? normals[i] : n)); s.uv.push(...(uv ? uv[i] : this.ashlarAt(p, n)));
      const c = Array.isArray(tone) ? tone : [tone, tone, tone]; s.color.push(...c);
    });
    const flat = points.map((p) => new THREE.Vector2(p[(k + 1) % 3], p[(k + 2) % 3]));
    const triangles = points.length === 3 ? [[0, 1, 2]] : points.length === 4 && convex(flat) ? [[0, 1, 2], [0, 2, 3]] : THREE.ShapeUtils.triangulateShape(flat, []);
    for (const [a, b, c] of triangles) this.#triangle(s, first, points, a, b, c, n);
  }
  #triangle(s, first, points, a, b, c, n) {
    const turned = dot(cross(sub(points[b], points[a]), sub(points[c], points[a])), n) < 0;
    s.index.push(first + a, first + (turned ? c : b), first + (turned ? b : c));
  }
  /**
   * A flat face with holes: `outline` and each of `holes` are rings of [u, v] in the plane, and `at(u, v)` is the point in the world.
   * It shows ashlar, or what `uv(u, v)` gives; `normal(u, v)` makes it round in the light.
   */
  plane(outline, holes, at, n, tone = 1, { uv, normal } = {}) {
    const s = this.sinks[SURFACE.ASHLAR], first = s.position.length / 3, all = [outline, ...holes].flat(), points = all.map(([u, v]) => this.#place(at(u, v)));
    n = this.#place(n, true);
    points.forEach((p, i) => {
      const [u, v] = all[i];
      s.position.push(...p); s.normal.push(...(normal ? this.#place(normal(u, v), true) : n)); s.uv.push(...(uv ? uv(u, v) : this.ashlarAt(p, n))); s.color.push(tone, tone, tone);
    });
    const v2 = (ring) => ring.map(([u, v]) => new THREE.Vector2(u, v));
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(v2(outline), holes.map(v2))) this.#triangle(s, first, points, a, b, c, n);
  }
  /** A face of the sheet: `st` gives each point its place in the piece `id`, from 0 to 1. */
  dressed(id, points, n, st, tone = 1, normals) { this.face(SURFACE.DRESSED, points, n, st.map(([u, v]) => spot(id, u, v)), tone, normals); }
  /**
   * The sides of an opening through a wall, from `z0` to `z1`: along the line of [x, y] points `line`, which goes round the opening
   * with the opening on its left, seen from +z. `closed` joins its last point to the first. Returns nothing; the sides look into the opening.
   * `paint(t, z, i)` may give the [u, v] of the sheet for point i of the line, `t` along it and z through the wall; otherwise they show ashlar.
   */
  reveal(line, z0, z1, { closed = false, paint, piece, tone = 1, smooth = false } = {}) {
    const n = line.length, ends = closed ? n : n - 1, normal = (i) => { const a = line[i], b = line[(i + 1) % n]; return unit([-(b[1] - a[1]), b[0] - a[0], 0]); };
    const at = (i) => { // a corner of a curve shares the light of both its sides
      if (!smooth) return null;
      const before = i > 0 || closed ? normal((i - 1 + n) % n) : normal(i), after = i < n - 1 || closed ? normal(i % n) : before;
      return unit(add(before, after));
    };
    let length = 0;
    const along = [0];
    for (let i = 1; i <= ends; i++) along.push(length += Math.hypot(line[i % n][0] - line[i - 1][0], line[i % n][1] - line[i - 1][1]));
    for (let i = 0; i < ends; i++) {
      const a = line[i], b = line[(i + 1) % n], f = normal(i), ring = [[...a, z0], [...b, z0], [...b, z1], [...a, z1]];
      const lit = smooth ? [at(i), at(i + 1), at(i + 1), at(i)] : null;
      if (paint) { const j = (i + 1) % n; this.dressed(piece, ring, f, [paint(along[i], z0, i), paint(along[i + 1], z0, j), paint(along[i + 1], z1, j), paint(along[i], z1, i)], tone, lit); }
      else this.face(SURFACE.ASHLAR, ring, f, null, tone, lit);
    }
    return length;
  }
  /**
   * A moulding swept along `path`, a list of points with the way `out` from the wall at each: `profile` is a list of [out, up] from the
   * face, from where it leaves the wall to where it returns. It shows the strip of `piece` along the way, from `from` metres.
   * `capped` closes both ends, or those of [start, end] that are true.
   */
  sweep(path, profile, { piece, from = 0, capped = true, up = [0, 1, 0], long = TILE, tone = 1 }) {
    const rows = path.map(({ p, out, s, up: own }) => profile.map(([o, h]) => add(add(p, out, o), own || up, h)).map((q) => ({ q, s })));
    let across = [0];
    for (let i = 1; i < profile.length; i++) across.push(across[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]));
    const total = across.at(-1) || 1, inner = [Math.max(...profile.map(([o]) => o)) / 3, profile.reduce((sum, [, h]) => sum + h, 0) / profile.length];
    across = across.map((a) => a / total);
    for (let i = 1; i < rows.length; i++) for (let k = 1; k < profile.length; k++) {
      const a = rows[i - 1][k - 1], b = rows[i][k - 1], c = rows[i][k], d = rows[i - 1][k], ring = [a.q, b.q, c.q, d.q];
      // The face looks away from the inside of the moulding.
      const n = unit(cross(sub(b.q, a.q), sub(d.q, a.q))), { p, out, up: own } = path[i], middle = add(add(p, out, inner[0]), own || up, inner[1]);
      const facing = dot(n, sub(add(a.q, c.q), add(middle, middle))) < 0 ? n.map((v) => -v) : n;
      this.dressed(piece, ring, facing, [[(from + a.s) / long, across[k - 1]], [(from + b.s) / long, across[k - 1]], [(from + c.s) / long, across[k]], [(from + d.s) / long, across[k]]], tone);
    }
    const ends = Array.isArray(capped) ? capped : [capped, capped];
    for (const [row, way, on] of [[0, -1, ends[0]], [path.length - 1, 1, ends[1]]]) {
      if (!on) continue;
      const along = unit(sub(path[Math.min(path.length - 1, row + 1)].p, path[Math.max(0, row - 1)].p)).map((v) => v * way), ring = rows[row].map((r) => r.q);
      this.dressed(piece, ring, along, profile.map(([o, h]) => [.1 + o * .6, .2 + h * .6]), tone);
    }
  }
  /**
   * A turned shape round the upright line through `c`: `profile` is a list of [radius, y], from the foot up, and the drums of the sheet
   * wrap once round it, each row of the profile showing the part `v` of them, turned by `shift` sides. Round unless `facets`.
   */
  lathe(c, profile, { sides = 10, turn = 0, v, piece, facets = false, tone = 1, part = 1, shift = 0 }) {
    for (let i = 1; i < profile.length; i++) {
      const [r0, y0] = profile[i - 1], [r1, y1] = profile[i], l = Math.hypot(r1 - r0, y1 - y0) || 1;
      const p = (r, y, a) => [c[0] + Math.cos(a) * r, c[1] + y, c[2] + Math.sin(a) * r], nrm = (a) => [Math.cos(a) * (y1 - y0) / l, (r0 - r1) / l, Math.sin(a) * (y1 - y0) / l];
      for (let k = 0; k < sides * part; k++) {
        const a = turn + k / sides * Math.PI * 2, b = turn + (k + 1) / sides * Math.PI * 2;
        const ring = [p(r0, y0, a), p(r0, y0, b), p(r1, y1, b), p(r1, y1, a)], u0 = ((k + shift) % sides) / sides, u1 = u0 + 1 / sides;
        const st = [[u0, v[i - 1]], [u1, v[i - 1]], [u1, v[i]], [u0, v[i]]];
        const keep = [0, 1, 2, 3].filter((m) => !(m < 2 && r0 === 0 && m === 1) && !(m >= 2 && r1 === 0 && m === 3));
        const lit = facets ? null : [a, b, b, a].map(nrm);
        this.dressed(piece, keep.map((m) => ring[m]), nrm((a + b) / 2), keep.map((m) => st[m]), tone, lit && keep.map((m) => lit[m]));
      }
    }
  }
  /** An upright box of ashlar from [x0, y0, z0] to [x1, y1, z1]. `skip` names the faces left out: front, back, right, left, top, bottom. */
  box([x0, y0, z0], [x1, y1, z1], { skip = ['bottom'], tone = 1, piece } = {}) {
    const faces = {
      front: [[[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]], back: [[[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1]],
      right: [[[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0]], left: [[[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]],
      top: [[[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0]], bottom: [[[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]],
    };
    for (const [name, [ring, n]] of Object.entries(faces)) {
      if (skip.includes(name)) continue;
      if (!piece) { this.face(SURFACE.ASHLAR, ring, n, null, tone); continue; }
      // As much of the painting as the face is large, so that its stones keep their size.
      const [w, h] = [Math.hypot(...sub(ring[1], ring[0])), Math.hypot(...sub(ring[3], ring[0]))], [pw, ph] = sizeOf(piece), su = Math.min(.92, w / pw), sv = Math.min(.92, h / ph), u0 = .04 + (.92 - su) * .5, v0 = .04 + (.92 - sv) * .5;
      this.dressed(piece, ring, n, [[u0, v0 + sv], [u0 + su, v0 + sv], [u0 + su, v0], [u0, v0]], tone);
    }
  }
  get triangles() { return Object.values(this.sinks).reduce((n, s) => n + s.index.length / 3, 0); }
  /** One mesh for each material that has faces, in a group named after `name`. */
  finish(materials, name) {
    const group = new THREE.Group();
    for (const [surface, s] of Object.entries(this.sinks)) {
      if (!s.index.length) continue;
      const geometry = new THREE.BufferGeometry(), set = (id, list, n) => geometry.setAttribute(id, new THREE.Float32BufferAttribute(list, n));
      set('position', s.position, 3); set('normal', s.normal, 3); set('uv', s.uv, 2); set('color', s.color, 3);
      geometry.setIndex(s.index);
      geometry.computeBoundingSphere();
      const mesh = new THREE.Mesh(geometry, materials[surface]);
      mesh.name = named('Walls', `${name} ${surface}`);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.surface = surface;
      group.add(mesh);
    }
    return group;
  }
}

/** Whether a ring of four points in the plane bends the same way at every corner. */
function convex(ring) {
  let sign = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], c = ring[(i + 2) % ring.length], z = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(z) < 1e-12) continue;
    if (sign && Math.sign(z) !== sign) return false;
    sign = Math.sign(z);
  }
  return true;
}
