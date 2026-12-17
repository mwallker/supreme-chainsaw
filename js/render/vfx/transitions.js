import { mulberry32 } from '../../rng.js';

// Presets select the two states and how the change starts. All tuning is shared.
export const transitions = {
  freeze: { label:'Water → Ice · Freeze', from:'water', to:'ice', spread:'point' },
  rain: { label:'Dry ground → Water · Rain', from:'ground', to:'water', spread:'spots' },
};

// Coordinates are relative to the centre, in units of the footprint radius.
export function origins(spread, { x, z, drops, seed }) {
  if (spread === 'point') return [[x,z,0]];
  const random = mulberry32(seed);
  return Array.from({length:drops}, (_,i) => {
    const angle = random()*Math.PI*2;
    const r = Math.sqrt(random())*0.84;
    return [Math.cos(angle)*r, Math.sin(angle)*r, i/drops*0.22];
  });
}

// Bake the earliest arrival of any expanding front when the sources change.
// Normalizing over the disc keeps duration independent of drop distribution.
export function bakeArrival(data, side, sources) {
  let latest = 0;
  for (let j=0; j<side; j++) for (let i=0; i<side; i++) {
    const x = (i+0.5)*2/side-1, z = (j+0.5)*2/side-1;
    let first = Infinity;
    for (const [ox,oz,delay] of sources) {
      const dx = x-ox, dz = z-oz;
      first = Math.min(first, Math.sqrt(dx*dx+dz*dz)+delay);
    }
    data[j*side+i] = first;
    if (x*x+z*z <= 1) latest = Math.max(latest, first);
  }
  for (let i=0; i<data.length; i++) data[i] = Math.round(255*Math.min(1,data[i]/latest));
}
