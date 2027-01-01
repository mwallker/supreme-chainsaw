import { SPREAD } from '../enums.js';
import { SURFACE } from '../../gameplay/enums.js';
import { mulberry32 } from '../../rng.js';

// Presets select the two states and how the change starts. All tuning is shared.
export const transitions = {
  freeze: { label:'Water → Ice · Freeze', from:SURFACE.WATER, to:SURFACE.ICE, spread:SPREAD.POINT },
  rain: { label:'Dry ground → Water · Rain', from:'ground', to:SURFACE.WATER, spread:SPREAD.SPOTS },
  ignition: { label:'Oil → Fire · Ignition', from:SURFACE.OIL, to:SURFACE.FIRE, spread:SPREAD.POINT },
  smoke: { label:'Smoke · Rising plume', to:SURFACE.SMOKE, spread:SPREAD.POINT, volume:true },
  fog: { label:'Fog · Ground mist', to:'fog', spread:SPREAD.POINT, volume:true },
};

// Coordinates are relative to the centre, in units of the footprint radius.
export function origins(spread, { x, z, drops, seed }) {
  if (spread === SPREAD.POINT) return [[x,z,0]];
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

// Match the repeating, linearly filtered red channel used by the spread shader.
// Flame instances and their point lights need the same field on the CPU.
function red({data,width,height},u,v) {
  const x = u*width-0.5, y = v*height-0.5;
  const i = Math.floor(x), j = Math.floor(y);
  const a = x-i, b = y-j;
  const at = (col,row) => data[4*((row%height+height)%height*width+(col%width+width)%width)];
  return ((at(i,j)*(1-a)+at(i+1,j)*a)*(1-b)+(at(i,j+1)*(1-a)+at(i+1,j+1)*a)*b)/255;
}

export function ignitionAt(x,z,arrival,progress,noise,scale,amount,softness) {
  if (progress <= 0 || progress >= 1) return progress <= 0 ? 0 : 1;

  const u = x*scale, v = z*scale;
  const grain = 0.7*red(noise,u,v)+0.3*red(noise,u*3.1+0.37,v*3.1+0.37);
  arrival += amount*(grain-0.5)*Math.min(arrival,1-arrival)*1.9;
  const t = Math.max(0,Math.min(1,(progress*(1+2*softness)-arrival)/(2*softness)));
  return t*t*(3-2*t);
}
