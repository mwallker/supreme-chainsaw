import * as THREE from 'three';

// The wind of a scene. Everything that sways shares these uniforms, so one gust bends the grass and the trees above it.
export const breeze = {seconds:{value:0}, wind:{value:new THREE.Vector3()}};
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

/** For the head of a vertex shader. Slow gusts travel over the land: gustAt() is their strength at a place, from .1 to 1. */
export const gusts = `
uniform float seconds;
uniform vec3 wind;
float standAt(vec2 place) { return dot(place,vec2(.31,.23)); }
float gustAt(float stand) { return .55+.45*sin(seconds*.61-stand)*sin(seconds*.23+stand*.4); }
`;

/**
 * Bends an instanced plant, after <begin_vertex>. `seed` is a number from 0 to 1 of its own. Every point turns about the root and the
 * higher ones turn further, so roots stay put, blades keep their length and petals stay on their stem. It is a function of the
 * place only, so a plant does not jump when its level of detail changes. `give` is how far the plant bends, and `stiff` the height in
 * metres where it has half of that.
 */
export const bending = (give=1.4,stiff=.15) => `
{
  vec2 root = instanceMatrix[3].xz;
  float force = length(wind);
  vec2 along = wind.xz/max(force,.0001), across = vec2(-along.y,along.x);
  float gust = gustAt(standAt(root)), beat = seed*6.283;
  // Waves run downwind through the meadow. Their crests are bent, or they would look like ruled lines.
  float wave = sin(dot(root,along)*1.4-seconds*2.6+.9*sin(dot(root,across)*.9+seconds*.3)+beat*.12);
  float quiver = sin(seconds*(5.+2.*seed)+beat+dot(position.xz,vec2(9.,7.)));
  vec2 lean = force*(along*(gust*(.32+.36*wave)+.035*quiver)+across*gust*.08*sin(seconds*1.7+beat));
  float angle = length(lean), turn = angle/(1.+.45*angle)*${give.toFixed(2)}*position.y/(position.y+${stiff.toFixed(2)}); // even a gale does not lay it flat
  vec3 scale2 = vec3(dot(instanceMatrix[0],instanceMatrix[0]),dot(instanceMatrix[1],instanceMatrix[1]),dot(instanceMatrix[2],instanceMatrix[2]));
  scale2 = max(scale2,vec3(1e-8)); // a plant hidden under fire or ice is scaled to nothing
  float high = position.y*sqrt(scale2.y);
  vec2 push = lean/max(angle,.0001)*sin(turn)*high;
  // From the world back to the plant, which is turned and stretched.
  transformed += vec3(push.x,(cos(turn)-1.)*high,push.y)*mat3(instanceMatrix)/scale2;
}
`;
