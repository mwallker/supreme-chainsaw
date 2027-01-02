// Every one-shot effect the simulation or the showroom can ask for. Handlers run with the renderer as `this`.
// An effect without a handler here is drawn as a pink marker (see missing.js).
import * as THREE from 'three';
import { FX, SURFACE } from '../gameplay/enums.js';
import { ELEMENT } from '../data/enums.js';
import { basic } from './materials.js';
import { explosion } from './vfx/explosion.js';
import { lightning } from './vfx/lightning.js';
import { waterSpray } from './vfx/water.js';
import { dischargePaths } from './vfx/electric-water.js';
import { surfaceAt } from '../gameplay/rules.js';
import { hx, hz } from '../gameplay/hex.js';
import { after } from '../platform/time.js';

/** Dedicated element visuals, keyed [element][fx type or reaction]. Handlers run with the renderer as `this`; returning false falls back to the generic fx. */
export const ELEMENT_FX = {
  explosion: {
    boom(f, { W, add }) {
      const origin = W(f.x, f.y, 0.075);
      const blast = explosion(origin, f.r ?? 1, f.variant === ELEMENT.POISON, this.p.flame.mesh.material.uniforms.noiseMap, this.lowPower, this.effects,
        Math.min(1, this.hemi.intensity / (1.5 * this.rig.fill))); // smoke darkens with the sky
      this.flashAt(W(f.x, f.y, 0.65), f.variant === ELEMENT.POISON ? '#bcff58' : '#ffae52', (10 + 6 * (f.r ?? 1)) * this.effects.flash);
      add(blast.mesh, 800, blast.update);
    },
  },
  frost: {
    beam(f, { W, add, now }) { return this.frostFx(f, W, add, true); },
    boom(f, { W, add, now }) { return this.frostFx(f, W, add, false); },
    freeze(f, { W }) { for (let i = 0; i < 10; i++) this.particle(W(f.x, f.y, 0.25), i % 2 ? '#e6f8ff' : '#9fe3ff', 0.7, 0.8, 0.8, 12, -1.5); },
    melt(f, { W }) { for (let i = 0; i < 12; i++) this.particle(W(f.x, f.y, 0.3), '#bfe8ff', 1.0, 0.7, 1.0, 10, -4); },
  },
  fire: {
    steam(f, { W }) { for (let i = 0; i < 14; i++) this.particle(W(f.x, f.y, 0.3), '#f4f7fa', 0.7, 1.6, 1.2, 28, 0.6); },
    melt(f, { W }) { for (let i = 0; i < 8; i++) this.particle(W(f.x, f.y, 0.3), '#d8eaf5', 0.8, 1.2, 1.0, 20, 0.4); },
  },
  water: { steam(f, { W }) { ELEMENT_FX.fire.steam.call(this, f, { W }); }, wash(f, { W }) { for (let i = 0; i < 10; i++) this.particle(W(f.x, f.y, 0.3), '#9fd0ff', 1.0, 0.6, 1.4, 9, -6); } },
  wind: {
    beam(f, { W, add }) { // a streak of pale gusts blowing from caster to target
      const a = W(f.fx, f.fy, 0.8), b = W(f.tx, f.ty, 0.7), n = 22;
      for (let i = 0; i < n; i++) after(i * 14, () => { const p = a.clone().lerp(b, i / n); this.particle(p, i % 2 ? '#ffffff' : '#cfe8ff', 0.5, 0.5, 0.2, 14, 0); });
    },
    boom(f, { W, add }) { // an expanding flat ring and outward swirling streaks; no fireball
      const c = W(f.x, f.y, 0.35), R = f.r + 0.8;
      const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 6, 32).rotateX(Math.PI / 2), basic(f.c || '#dff1ff', { transparent: true, depthWrite: false }));
      m.position.copy(c);
      add(m, 600, (k) => { const s = R * (0.2 + k * 0.9); m.scale.set(s, 1, s); m.material.opacity = 0.8 * (1 - k); });
      for (let i = 0; i < 18 + f.r * 8; i++) this.particle(c.clone(), i % 3 ? '#e8f4ff' : '#ffffff', 2.6 + f.r, 0.8, 0.2, 12, 0);
    },
    blow(f, { W }) { for (let i = 0; i < 8; i++) this.particle(W(f.x, f.y, 0.5), '#e8f4ff', 1.8, 0.6, 0.3, 10, 0); },
  },
  earth: {
    boom(f, { W, add }) { // a dust ring on the ground and falling grit; no fireball
      const c = W(f.x, f.y, 0.15), R = f.r + 0.7;
      const m = new THREE.Mesh(new THREE.RingGeometry(0.7, 1, 24).rotateX(-Math.PI / 2), basic(f.c || '#c9b48a', { transparent: true, side: THREE.DoubleSide, depthWrite: false }));
      m.position.copy(c);
      add(m, 600, (k) => { const s = R * (0.3 + k * 0.8); m.scale.set(s, 1, s); m.material.opacity = 0.9 * (1 - k); });
      for (let i = 0; i < 14 + f.r * 10; i++) this.particle(c.clone().setY(c.y + 1.2), i % 2 ? '#8a7a5a' : '#a89878', 1.2 + f.r * 0.6, 0.9, -1, 14, -9);
      for (let i = 0; i < 6 + f.r * 4; i++) this.particle(c.clone(), '#b8a888', 1.6 + f.r * 0.5, 1.1, 1.0, 26, 0.3);
    },
    smother(f, { W }) { for (let i = 0; i < 12; i++) this.particle(W(f.x, f.y, 0.9), '#8a7a5a', 0.6, 0.7, -1, 12, -8); },
    shatter(f, { W }) { for (let i = 0; i < 12; i++) this.particle(W(f.x, f.y, 0.3), i % 2 ? '#cdefff' : '#a89878', 1.6, 0.6, 1.6, 9, -7); },
  },
  nature: {
    boom(f, { W, add }) { // leaves and motes drifting up over a green ring
      const c = W(f.x, f.y, 0.15), R = f.r + 0.6;
      const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 24).rotateX(-Math.PI / 2), basic(f.c || '#8ee05a', { transparent: true, side: THREE.DoubleSide, depthWrite: false }));
      m.position.copy(c);
      add(m, 700, (k) => { const s = R * (0.2 + k * 0.9); m.scale.set(s, 1, s); m.material.opacity = 0.8 * (1 - k); });
      for (let i = 0; i < 16 + f.r * 10; i++) this.particle(c.clone(), i % 3 ? '#7ddc6a' : '#c8f08a', 1.0 + f.r * 0.6, 1.4, 1.6, 12, -0.4);
    },
    grow(f, { W }) { for (let i = 0; i < 10; i++) this.particle(W(f.x, f.y, 0.2), i % 2 ? '#7ddc6a' : '#c8f08a', 0.5, 1.2, 1.4, 11, -0.3); },
  },
  salt: { melt(f, { W }) { for (let i = 0; i < 10; i++) this.particle(W(f.x, f.y, 0.3), '#f4f4ef', 0.8, 0.8, 0.8, 9, -3); } },
};
/** fx type -> handler(f, { W, add, now }). */
export const FX_HANDLERS = {
  float(f) {
    this.addFloat(f);
  },
  banner(f) {
    this.showBanner(f.text);
  },
  shake(f) {
    this.shake = Math.max(this.shake, f.p * 0.012);
  },
  puff(f, { W }) {
    for (let i = 0; i < 10; i++) this.particle(W(f.x, f.y, 0.3), '#f4f7fa', 0.8, 1.4, 0.6, 26);
  },
  flare(f, { W }) {
    after(f.delay || 0, () => { for (let i = 0; i < 6; i++) this.particle(W(f.x, f.y, 0.2), i % 2 ? '#ffb347' : '#ff5a1f', 1.2, 0.7, 1.6, 18); });
  },
  chips(f, { W }) {
    for (let i = 0; i < 10; i++) this.particle(W(f.x, f.y, 0.5), f.c, 1.8, 0.6, 1.2, 9, -6);
  },
  debris(f, { W }) {
    for (let i = 0; i < 16; i++) this.particle(W(f.x, f.y, 0.4), '#9a6a3a', 2.4, 0.8, 2, 12, -7);
  },
  craft(f, { W }) {
    for (let i = 0; i < 14; i++) this.particle(W(f.x, f.y, 1), f.c || '#ffd86b', 0.9, 0.9, 1.2, 9);
  },
  levelup(f, { W }) {
    for (let i = 0; i < 40; i++) this.particle(W(f.x, f.y, 0.2), '#ffd86b', 1.2, 1.4, 2.2, 10);
  },
  rain(f) {
    for (let i = 0; i < 90; i++) after(i * 8, () => this.particle(new THREE.Vector3(hx(f.x, f.y) + (Math.random() - 0.5) * 5, this.th(f.x, f.y) + 4, hz(f.x, f.y) + (Math.random() - 0.5) * 5), '#9fd0ff', 0.05, 0.6, -6, 7, 0));
  },
  proj(f, { W, add }) {
    const a = W(f.fx, f.fy, 0.8), b = W(f.tx, f.ty, f.type === FX.THROW ? 0.2 : 0.7);
    const dur = f.ms || 120 + a.distanceTo(b) * 40;
    const m = new THREE.Mesh(f.type === FX.THROW ? new THREE.BoxGeometry(0.16, 0.2, 0.16) : new THREE.SphereGeometry(f.big ? 0.16 : 0.08, 8, 6), basic(f.c || '#fff'));
    add(m, dur, (k, dt) => {
      m.position.lerpVectors(a, b, k);
      if (f.type === FX.THROW) { m.position.y += Math.sin(k * Math.PI) * 1.6; m.rotation.set(5 * k, 0, 3 * k); }
      else if (dt && Math.random() < 0.6) this.particle(m.position.clone(), f.c || '#fff', 0.1, 0.25, 0, f.big ? 14 : 7, 0);
    });
  },
  throw(f, c) { FX_HANDLERS.proj.call(this, f, c); },
  beam(f, { W, add }) {
    const a = W(f.fx, f.fy, 0.8), b = W(f.tx, f.ty, 0.6);
    const len = a.distanceTo(b);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, len, 6).rotateX(Math.PI / 2), basic(f.c, { transparent: true, blending: THREE.AdditiveBlending }));
    m.position.lerpVectors(a, b, 0.5); m.lookAt(b);
    add(m, 350, (k) => { m.material.opacity = 1 - k; m.scale.set(1 - k * 0.5, 1 - k * 0.5, 1); });
  },
  bolt(f, { W, add, now }) {
    const bolt = f.type === FX.BOLT;
    const tiles = (f.tiles || []).slice(0,30);
    const [tx,ty] = bolt ? [f.tx,f.ty] : tiles[0] || [];
    if (tx == null) return;
    const map = this.view.map;
    const water = surfaceAt(this.view.state,map,map.idx(tx,ty))?.type === SURFACE.WATER;
    let paths;
    if (bolt) {
      paths = [{start:W(f.fx,f.fy,f.fh), end:W(tx,ty,water ? 0.075 : 0.6)}];
    } else if (water) {
      const u = this.chargedWater.mesh.material.uniforms;
      u.center.value.set(hx(tx,ty),hz(tx,ty));
      u.strike.value = now/1000;
      const spray = waterSpray(W(tx,ty,0.05),now);
      add(spray.mesh,720,spray.update);
      this.lastScan = -Infinity; // Refresh the charged footprint on the impact frame.
      paths = dischargePaths(tiles, (x,y) => W(x,y,0.075));
    } else {
      paths = tiles.map(([x,y], i) => {
        const center = W(x,y,0.11);
        const offset = new THREE.Vector3(Math.cos(i*2.4),0,Math.sin(i*2.4)).multiplyScalar(0.26);
        return { start: center.clone().sub(offset), end: center.add(offset), surface: true };
      });
    }
    if (!paths.length) return;
    const arc = lightning(paths, now, this.effects);
    if (bolt) {
      this.flashAt(W(f.tx, f.ty, 0), '#ad8aff', 6*this.effects.flash);
      this.flashOwner = arc;
    }
    add(arc.mesh, bolt ? 420 : 500, k => {
      const intensity = arc.update(k);
      if (this.flashOwner === arc) {
        this.flash.intensity = intensity;
        if (k >= 1) this.flashOwner = null;
      }
    });
  },
  zap(f, c) { FX_HANDLERS.bolt.call(this, f, c); },
  boom(f, { W, add }) {
    const c = W(f.x, f.y, 0.4);
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), basic(f.c || '#ff7a2e', { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.position.copy(c);
    const R = f.r + 0.7;
    add(m, 550, (k) => { const s = R * (0.25 + k * 0.9); m.scale.set(s, s * 0.7, s); m.material.opacity = 0.9 * (1 - k); });
    for (let i = 0; i < 12 + f.r * 14; i++) this.particle(c.clone(), i % 2 ? '#ffd27a' : f.c || '#ff6a1c', 1.6 + f.r, 0.7, 2.5, 16, -4);
    for (let i = 0; i < 6 + f.r * 5; i++) this.particle(c.clone(), '#555049', 0.8 + f.r * 0.5, 1.6, 1.4, 30, 0.6);
    this.flashAt(c, f.c || '#ffb060', 10 + f.r * 6);
  },
  splash(f, { W, add }) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 24).rotateX(-Math.PI / 2), basic(f.c, { transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    m.position.copy(W(f.x, f.y, 0.08));
    const R = (f.r || 0) + 0.5;
    add(m, 450, (k) => { const s = R * (0.3 + k); m.scale.set(s, 1, s); m.material.opacity = 1 - k; });
    for (let i = 0; i < 10; i++) this.particle(W(f.x, f.y, 0.2), f.c, 1.2, 0.5, 2, 10, -6);
  },
  hit(f, { W, add }) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), basic('#ffffff', { transparent: true, depthWrite: false }));
    m.position.copy(W(f.x, f.y, 0.6));
    add(m, 180, (k) => { m.material.opacity = 0.7 * (1 - k); m.scale.setScalar(1 + k); });
  },
  swing(f, { W, add }) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.035, 4, 16, Math.PI * 0.9).rotateX(Math.PI / 2), basic('#ffffff', { transparent: true, depthWrite: false }));
    m.position.copy(W(f.x, f.y, 0.65));
    const ang = f.tx != null ? Math.atan2(hx(f.tx, f.ty) - hx(f.x, f.y), hz(f.tx, f.ty) - hz(f.x, f.y)) : 0;
    add(m, 220, (k) => { m.rotation.y = ang - 0.9 + k * 1.4; m.material.opacity = 1 - k; });
  },
  ping(f, { W, add }) {
    const grp = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.5, 24).rotateX(-Math.PI / 2), basic(f.c || '#fff', { transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 4, 6).translate(0, 2, 0), basic(f.c || '#fff', { transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending }));
    grp.add(ring, beam);
    grp.position.copy(W(f.x, f.y, 0.05));
    add(grp, 2500, (k) => { const s = 1 + ((k * 5) % 1) * 1.5; ring.scale.set(s, 1, s); ring.material.opacity = 1 - k; beam.material.opacity = 0.6 * (1 - k); });
  },
};
