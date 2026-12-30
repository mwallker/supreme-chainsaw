import * as THREE from 'three';

// The wind of a scene. Everything that sways shares these uniforms, so one gust bends the grass and the trees above it.
// `windFocus` is the point {x, z} that the camera looks at: far from it nothing sways, see stillness.js.
export const breeze = {seconds:{value:0}, wind:{value:new THREE.Vector3()}, windFocus:{value:new THREE.Vector2()}};
const FORCE = [0,.85,1.9]; // calm, breeze, gale
/** `str` is 0, 1 or 2 in the campaign. The playground also has what is between. */
const forceOf = str => { const i = str<1 ? 0 : 1; return FORCE[i]+(FORCE[i+1]-FORCE[i])*(str-i); };
const CHANGE = 1.5; // how much the force can change in a second

/**
 * Let time pass by `dt` seconds. `wind` is that of the world, as windAt() gives it. The wind grows and dies down over a moment. To
 * turn, it dies down first: waves run along it, and they would race over the land if it swung round.
 */
export function blow(dt,{str,dx,dz}) {
  const now = breeze.wind.value, length = now.length(), far = Math.hypot(dx,dz), force = far ? forceOf(str) : 0;
  const turns = length>0 && force>0 && (now.x*dx+now.z*dz)/(length*far)<.9999, step = CHANGE*dt;
  const next = length+Math.max(-step,Math.min(step,(turns ? 0 : force)-length));
  breeze.seconds.value += dt;
  if (length>0) now.multiplyScalar(next/length); else if (force) now.set(dx/far*next,0,dz/far*next);
}

