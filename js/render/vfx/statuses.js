// Creature status visuals for the statuses that had none: wet, shocked, stunned, static, rooted, singed, slippery,
// mired, blinded, corroded, resolute and nightsight. Each is a small cycle of coloured motes drawn into a shared
// octahedron pool, in the same style as chillMotes and oilDrips. `actor` is the renderer's creature record
// (`g` group, `h` height); `t` is the effect clock in seconds.

// Position of mote i of n at cycle phase k, spread around the actor at radius r.
const ring = (actor, i, k, r, spin) => {
  const a = i * 2.4 + k * spin + actor.g.rotation.y;
  return [Math.cos(a) * r, Math.sin(a) * r];
};
const cycle = (t, i, rate) => (t * (rate + 0.05 * (i % 3)) + i * 0.37) % 1;
const fade = k => Math.sin(Math.PI * k);

const LOOKS = {
  // Water beads running down the body and dripping off.
  wet(pool, a, t, {x,y,z}) {
    for (let i = 0; i < 8; i++) {
      const k = cycle(t, i, 0.7), [dx,dz] = ring(a, i, 0, 0.27, 0), s = 0.034 * fade(k);
      pool.add(x+dx, y+a.h*(0.95-0.9*k*k), z+dz, s, s*1.7, s, 0, i % 2 ? '#8fd0ff' : '#d8f1ff', i);
    }
  },
  // Quick blue-white sparks jumping over the body.
  shocked(pool, a, t, {x,y,z}) {
    for (let i = 0; i < 7; i++) {
      const k = cycle(t, i, 2.2), [dx,dz] = ring(a, i, Math.floor(t * 9 + i) * 1.7, 0.2 + 0.12 * ((i * 5) % 3), 0);
      const s = 0.05 * fade(k);
      pool.add(x+dx, y+a.h*(0.15+0.8*((i * 0.37 + Math.floor(t * 9)) % 1)), z+dz, s*0.5, s*2.2, s*0.5, i*1.3, i % 2 ? '#fff6a0' : '#bfe8ff', i, i, i*0.7);
    }
  },
  // Gold stars circling the head.
  stunned(pool, a, t, {x,y,z}) {
    for (let i = 0; i < 4; i++) {
      const ang = t * 3.2 + i * Math.PI / 2, s = 0.06;
      pool.add(x+Math.cos(ang)*0.26, y+a.h*1.12+Math.sin(t*6+i)*0.02, z+Math.sin(ang)*0.26, s, s, s, ang, '#ffe14d', i, t*4);
    }
  },
  // Charge building: pale flickering motes drawn toward the body, brighter in bursts.
  static(pool, a, t, {x,y,z}) {
    for (let i = 0; i < 6; i++) {
      const k = cycle(t, i, 0.9), [dx,dz] = ring(a, i, k, 0.5 * (1-k) + 0.12, 3);
      const s = 0.038 * fade(k) * (0.6 + 0.4 * Math.sin(t * 40 + i * 5));
      pool.add(x+dx, y+a.h*(0.2+0.6*((i*0.29)%1)), z+dz, s, s, s, k*6, '#f4ee8a', i);
    }
  },
  // Thorny green shoots curling up from the ground around the legs.
  rooted(pool, a, t, {x,y,z}) {
    for (let i = 0; i < 6; i++) {
      const [dx,dz] = ring(a, i, 0, 0.3, 0), sway = Math.sin(t * 1.5 + i) * 0.04;
      const h = a.h * (0.35 + 0.12 * (i % 3));
      pool.add(x+dx+sway, y+h*0.5, z+dz, 0.05, h, 0.05, i, i % 2 ? '#7cc35a' : '#4e8a36', i, sway*2, sway*2);
    }
  },
  // Soot flecks and the odd ember lifting off charred skin.
  singed(pool, a, t, {x,y,z}) {
    for (let i = 0; i < 7; i++) {
      const k = cycle(t, i, 0.5), [dx,dz] = ring(a, i, k, 0.26, 1), s = 0.03 * fade(k);
      pool.add(x+dx, y+a.h*(0.3+0.9*k), z+dz, s, s, s, k*4, i % 4 === 0 ? '#ff8a2a' : '#2b2420', i);
    }
  },
  // Glints skating across the ground at the feet.
  slippery(pool, a, t, {x,y,z}) {
    for (let i = 0; i < 5; i++) {
      const k = cycle(t, i, 0.8), [dx,dz] = ring(a, i, k, 0.18 + 0.2 * k, 2), s = 0.04 * fade(k);
      pool.add(x+dx, y+0.05, z+dz, s*2.4, s*0.4, s*0.8, a.g.rotation.y + i, '#e6f6ff', i);
    }
  },
  // Mud clumps clinging to the legs, a few dropping away.
  mired(pool, a, t, {x,y,z}) {
    for (let i = 0; i < 7; i++) {
      const k = cycle(t, i, 0.35), [dx,dz] = ring(a, i, 0, 0.26 + 0.04 * (i % 2), 0), s = 0.055 + 0.015 * (i % 3);
      const drop = Math.max(0, k - 0.7) / 0.3;
      pool.add(x+dx, y+0.1+0.08*(i%3)-drop*0.1, z+dz, s, s*0.7*(1-drop*0.6), s, i, i % 2 ? '#7a5a2e' : '#5b4322', i);
    }
  },
  // A slow grey haze swirling over the eyes.
  blinded(pool, a, t, {x,y,z}) {
    for (let i = 0; i < 6; i++) {
      const ang = t * 1.8 + i * Math.PI / 3, s = 0.05 + 0.015 * Math.sin(t * 3 + i);
      pool.add(x+Math.cos(ang)*0.22, y+a.h*0.9+Math.sin(ang*2)*0.03, z+Math.sin(ang)*0.22, s*1.6, s*0.6, s*1.6, ang, i % 2 ? '#9a9a9a' : '#6f6f6f', i);
    }
  },
  // Lime acid bubbles eating at the armour and dripping down.
  corroded(pool, a, t, {x,y,z}) {
    for (let i = 0; i < 7; i++) {
      const k = cycle(t, i, 0.6), [dx,dz] = ring(a, i, 0, 0.28, 0), s = 0.036 * fade(k);
      pool.add(x+dx, y+a.h*(0.8-0.5*k*k), z+dz, s, s*(1+k), s, i, i % 2 ? '#c4dc58' : '#8fa83a', i);
    }
  },
  // A thin warm-sand halo that shimmers up the body once.
  resolute(pool, a, t, {x,y,z}) {
    for (let i = 0; i < 8; i++) {
      const k = (t * 0.6 + i / 8) % 1, [dx,dz] = ring(a, i, 0, 0.3, 0), s = 0.03 * fade(k);
      pool.add(x+dx, y+a.h*k, z+dz, s, s*2, s, i, '#ecd9b0', i);
    }
  },
  // Two violet points at eye height with motes drifting off.
  nightsight(pool, a, t, {x,y,z}) {
    const f = a.g.rotation.y, pulse = 0.04 + 0.01 * Math.sin(t * 4);
    for (const side of [-1, 1]) {
      pool.add(x+Math.sin(f)*0.2+Math.cos(f)*0.07*side, y+a.h*0.88, z+Math.cos(f)*0.2-Math.sin(f)*0.07*side, pulse, pulse, pulse, 0, '#c9a8ff', side);
    }
    for (let i = 0; i < 4; i++) {
      const k = cycle(t, i, 0.5), [dx,dz] = ring(a, i, k, 0.3, 1.5), s = 0.026 * fade(k);
      pool.add(x+dx, y+a.h*(0.5+0.6*k), z+dz, s, s, s, k*5, '#b48cff', i);
    }
  },
};

export const STATUS_LOOKS = Object.keys(LOOKS);
// Every status with a look somewhere: these motes, plus flames, bubbles, drips, frost motes and the ice shell
// that the renderer draws itself. Anything else gets pink motes.
export const STATUS_HANDLED = [...STATUS_LOOKS, 'burning', 'poisoned', 'oiled', 'chilled', 'frozen'];

// Draw every status of this creature that has a look here. Skips a status the creature has at 0 or less.
export function statusMotes(pool, actor, st, t, show = () => true) {
  const pos = actor.g.position;
  for (const name of STATUS_LOOKS) if ((st[name] > 0 || st[name] === true) && show(name)) LOOKS[name](pool, actor, t, pos);
}
