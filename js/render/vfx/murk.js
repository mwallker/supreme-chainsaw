// Soft noise kept in a picture, for the ground of the void and of the caverns.
import * as THREE from 'three';
import { mulberry32 } from '../../rng.js';

/** How many waves of the noise there are until it repeats. */
export const CELLS = 32;
let picture = null; // drawn once, for every world

/** Four soft noises from -1 to 1. One look at it costs far less than working them out for every pixel. */
export function murkMap() {
  if (picture) return picture;
  const size = 512, data = new Uint16Array(size*size*4), step = CELLS/size, half = THREE.DataUtils.toHalfFloat;
  for (let c=0;c<4;c++) {
    const random = mulberry32(61+c), grid = Float32Array.from({length:CELLS*CELLS},()=>random()*2-1), at = (i,j) => grid[(j%CELLS)*CELLS+i%CELLS];
    for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
      const u = x*step, v = y*step, i = Math.floor(u), j = Math.floor(v), s = (u-i)**2*(3-2*(u-i)), t = (v-j)**2*(3-2*(v-j));
      data[(y*size+x)*4+c] = half((at(i,j)*(1-s)+at(i+1,j)*s)*(1-t)+(at(i,j+1)*(1-s)+at(i+1,j+1)*s)*t);
    }
  }
  const map = new THREE.DataTexture(data,size,size,THREE.RGBAFormat,THREE.HalfFloatType);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return picture = map;
}
