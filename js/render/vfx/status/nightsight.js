// How a creature with the status "nightsight" looks, in two variants. See statuses.js for the table.
//   a  eyes like a cat's: slits of violet light that breathe, blink, and light the face round them
//   b  smaller eyes, with a rim of moonlight on head and shoulders, and wisps from the eyes when it walks
// A good state that lasts long, so it is quiet: restrained by day, and clear at night.
import * as THREE from 'three';
import { hash } from '../../../rng.js';
import { DOT } from './sprites.js';
import { nightsightEyesHead, nightsightEyesColor, nightsightCatShine, nightsightMoonHead, nightsightMoonShine } from '../../shaders/status-nightsight.glsl.js';

const rgb = (r, g, b) => new THREE.Color().setRGB(r, g, b);
const VIOLET = rgb(0.68, 0.46, 1), PALE = rgb(0.88, 0.78, 1), SILVER = rgb(0.80, 0.72, 1);
const FROM = new THREE.Vector3(), TO = new THREE.Vector3();
const { sin, max, min, floor, abs, exp, PI } = Math;

/** The first thing that one meets on the way to a place in the face, from before it and a little above: where that is, and how far it faces up. */
function surfaceAt({ parts }, x, y, z) {
  const way = new THREE.Vector3(0, -0.5, -0.866), ray = new THREE.Ray(new THREE.Vector3(x, y, z).addScaledVector(way, -9), way), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), hit = new THREE.Vector3();
  let best = null, close = Infinity;
  for (const { mesh: { geometry }, frame } of parts) {
    const { position } = geometry.attributes, { index } = geometry, n = index ? index.count : position.count;
    const corner = (i, to) => to.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(frame);
    for (let i = 0; i + 2 < n; i += 3) {
      if (!ray.intersectTriangle(corner(i, a), corner(i + 1, b), corner(i + 2, c), false, hit) || hit.distanceTo(ray.origin) >= close) continue;
      const face = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      close = hit.distanceTo(ray.origin);
      best = { at: hit.clone(), up: face.y * Math.sign(face.z || 1) };
    }
  }
  return best;
}

/** The model's own eyeball round a place: a small ball that shines by itself. Not so a piece of a larger body, whose corners are not all as far from their middle. */
function ballAt({ parts }, [x, y, z], reach) {
  const eye = new THREE.Vector3(x, y, z), box = new THREE.Box3(), corners = [];
  for (const { mesh, own, frame } of parts) {
    if (!own.isMeshBasicMaterial) continue;
    const { position } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(frame);
      if (p.distanceTo(eye) < reach) { corners.push(p); box.expandByPoint(p); }
    }
  }
  if (corners.length < 8) return null;
  const at = box.getCenter(new THREE.Vector3()), r = max(...corners.map((p) => p.distanceTo(at)));
  return corners.every((p) => p.distanceTo(at) > 0.85 * r) ? { at, r } : null;
}

/** Puts the eyes on the surface, or on the eyeballs if the model has any. Under a hood they would be hidden from above, so there they shine through its front, over the brim. */
function placeEyes(body, layer, part) {
  const { head, scale, parts } = body, gap = abs(body.eyes[1][0] - body.eyes[0][0]) / 2, balls = body.eyes.map((eye) => ballAt(body, eye, 1.2 * gap));
  const ball = balls[0] && balls[1] ? min(balls[0].r, balls[1].r) : 0, size = part * (ball ? min(gap, 1.22 * ball) : gap);
  const eyes = body.eyes.map(([x, y, z], i) => {
    if (ball) return balls[i].at.clone().add(TO.set(0, 0.5, 0.866).multiplyScalar(ball));
    const own = surfaceAt(body, x, y, z), hood = own?.up > 0.46;
    return (hood ? surfaceAt(body, head.x + 0.86 * (x - head.x), y + 0.08 * scale, z) : own)?.at || new THREE.Vector3(x, y, z);
  });
  // How wide the head is there: what flies back from the eyes passes beside it.
  let wide = abs(eyes[1].x - head.x) + size;
  for (const { mesh, frame } of parts) {
    const { position } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const p = FROM.fromBufferAttribute(position, i).applyMatrix4(frame), x = abs(p.x - head.x);
      if (abs(p.y - eyes[0].y) < 0.8 * head.r && abs(p.z - head.z) < 1.2 * head.r && x < 1.6 * head.r) wide = max(wide, x);
    }
  }
  Object.assign(layer.data, { eyes, size, wide, state: { value: new THREE.Vector2(0, 1) }, turn: { value: 0 } });
  return { nightsight_left: { value: eyes[0] }, nightsight_right: { value: eyes[1] }, nightsight_size: { value: size }, nightsight_ball: { value: ball }, nightsight_state: layer.data.state };
}

/** Head and upper body as two rounded blocks, for the light along their outline. */
function blocksOf({ spots, head, x, z, scale, parts }) {
  const flat = spots.filter((p) => p.ny > 0.8).map((p) => p.y).sort((a, b) => a - b), ledge = flat.length ? flat[flat.length >> 1] : head.y - head.r;
  const near = spots.filter((p) => p.y > 0.45 * ledge && p.y < ledge + 0.02), far = (list) => list.sort((a, b) => a - b)[floor(list.length * 0.8)] || 0.2 * scale;
  const reach = new THREE.Vector3().setScalar(0.6 * head.r), middle = new THREE.Vector3(head.x, head.y, head.z);
  for (const { mesh, frame } of parts) {
    const { position } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const p = FROM.fromBufferAttribute(position, i).applyMatrix4(frame).sub(middle);
      if (p.length() < 1.3 * head.r) reach.max(p.set(abs(p.x), abs(p.y), abs(p.z)));
    }
  }
  return {
    nightsight_ledge: { value: ledge },
    nightsight_head: { value: reach },
    nightsight_chest: { value: new THREE.Vector3(x, ledge - 0.22 * scale, z) },
    nightsight_wide: { value: new THREE.Vector3(far(near.map((p) => abs(p.x - x))), 0.22 * scale, far(near.map((p) => abs(p.z - z)))) },
  };
}

/** The light breathes slowly, and the eyes blink every few seconds, never on the beat. They open when the status comes. */
function look({ g, day }, k, t, { seed, data }) {
  const u = (t + seed * 1.9) / 4.7, turn = floor(u), at = (u - turn - 0.7 * hash(turn, 3, seed)) * 4.7 / 0.17;
  const shut = at > 0 && at < 1 ? sin(PI * at) : 0;
  data.state.value.set(k * k * (3 - 2 * k) * (1 - shut), (0.90 + 0.10 * sin(t * 1.2 + seed)) * (1.35 + 0.55 * (1 - day)));
  data.turn.value = g.rotation.y;
}

/** What comes from an eye stays behind a walking body, but not far. */
const lag = (age) => 0.75 * (1 - exp(-1.33 * age));

export default {
  a: {
    name: "cat's eyes",
    grow: 0.6, fade: 0.5,
    skin: { head: nightsightEyesHead, color: nightsightEyesColor, shine: nightsightCatShine, uniforms: (body, layer) => placeEyes(body, layer, 0.76) },
    update(body, k, t, dt, layer) { look(body, k, t, layer); },
    air(body, k, t, air, { seed, data }) {
      const { scale, move, held, day } = body, night = 1 - day;
      // Now and then a speck of the light comes loose at the corner of an eye, and is gone.
      for (let i = 0; i < 2; i++) {
        const rate = 0.21 + 0.04 * i, life = t * rate + i * 0.53 + seed * 0.17, turn = floor(life), u = (life - turn) / 0.8;
        if (u >= 1) continue;
        const eye = data.eyes[i], side = i ? 1 : -1, late = lag(u / rate), out = min(1, 3 * u);
        FROM.set(eye.x + side * (data.size + (0.05 + 0.07 * hash(i, turn, seed)) * scale * out + 0.02 * scale * sin(t * 1.7 + i * 3) * u), eye.y + (0.02 + 0.34 * u) * scale, eye.z + 0.02 * scale - 0.06 * scale * u).applyMatrix4(held.matrix);
        const x = FROM.x - move.x * late, z = FROM.z - move.z * late, bright = k * min(1, 6 * u, 2.2 * (1 - u)), size = (0.030 - 0.010 * u) * scale;
        air.sprite(DOT, x, FROM.y, z, 2.9 * size, 2.9 * size, VIOLET, (0.26 + 0.14 * night) * bright, 0, 0, 0, 1);
        air.sprite(DOT, x, FROM.y, z, size, size, PALE, 0.95 * bright, 0, 0, 0, 1);
      }
    },
  },
  b: {
    name: 'moonlit',
    grow: 0.8, fade: 0.6,
    skin: {
      head: nightsightEyesHead + nightsightMoonHead, color: nightsightEyesColor, shine: nightsightMoonShine,
      uniforms: (body, layer) => ({ ...placeEyes(body, layer, 0.55), ...blocksOf(body), nightsight_turn: layer.data.turn }),
    },
    update(body, k, t, dt, layer) { look(body, k, t, layer); },
    air(body, k, t, air, { seed, data }) {
      const { scale, move, pace, held, day } = body, walks = min(1, pace / 0.8), steps = 5, long = 0.42 + 0.16 * walks;
      // A wisp of light hangs at the outer corner of each eye: at rest it rises, short and faint, and a walk draws it out past the head.
      for (let i = 0; i < 2; i++) {
        const eye = data.eyes[i], side = i ? 1 : -1, beside = data.wide - side * (eye.x - body.head.x) - 0.8 * data.size;
        for (let j = 0; j < steps; j++) {
          const near = 1 - (j + 0.5) / steps;
          for (let e = 0; e < 2; e++) {
            const age = long * max(0, j + 0.5 + (e ? -0.85 : 0.85)) / steps, to = e ? TO : FROM, out = 1 - exp(-16 * age);
            to.set(eye.x + side * (0.8 * data.size + (walks * (beside + 0.02 * scale) + 0.02 * scale) * out + 0.016 * scale * out * sin(t * 2.6 - age * 11 + i * 2.4 + seed)), eye.y + 0.2 * data.size + (0.36 - 0.44 * walks) * age * scale + 0.02 * scale * walks * out * sin(t * 3.1 - age * 9 + i * 2 + seed), eye.z + 0.02 * scale).applyMatrix4(held.matrix);
            to.x -= move.x * age; to.z -= move.z * age;
          }
          air.line(DOT, FROM.x, FROM.y, FROM.z, TO.x, TO.y, TO.z, (0.030 + 0.030 * near) * scale, near > 0.8 ? SILVER : VIOLET, k * near * (0.30 + 0.30 * walks) * (1.25 - 0.40 * day), 0, 0, 1);
        }
      }
    },
  },
};
