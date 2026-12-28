// How the wind of vfx/wind.js bends what grows.
import { STILL_EASE, STILL_FROM } from '../stillness.js';

/**
 * For the head of a vertex shader. Slow gusts travel over the land: gustAt() is their strength at a place, from .1 to 1. stirAt() is how much is
 * left of all movement there: none far from the point that the camera looks at, where everything leans as in a steady wind.
 */
export const gusts = /* glsl */ `
uniform float seconds;
uniform vec3 wind;
uniform vec2 windFocus;
const float STEADY = .55; // the middle of gustAt()
float stirAt(vec2 place) { return 1.-smoothstep(${(STILL_FROM-STILL_EASE).toFixed(1)},${STILL_FROM.toFixed(1)},distance(place,windFocus)); }
float standAt(vec2 place) { return dot(place,vec2(.31,.23)); }
float gustAt(float stand) { return .55+.45*sin(seconds*.61-stand)*sin(seconds*.23+stand*.4); }
`;

/**
 * Bends an instanced plant, after <begin_vertex>. `seed` is a number from 0 to 1 of its own. Every point turns about the root and the
 * higher ones turn further, so roots stay put, blades keep their length and petals stay on their stem. It is a function of the
 * place only, so a plant does not jump when its level of detail changes. `give` is how far the plant bends, and `stiff` the height in
 * metres where it has half of that.
 */
export const bending = (give=1.4,stiff=.15) => /* glsl */ `
{
  vec2 root = instanceMatrix[3].xz;
  float force = length(wind), stir = stirAt(root);
  vec2 along = wind.xz/max(force,.0001), across = vec2(-along.y,along.x);
  vec2 lean = force*along*STEADY*.32;
  if (stir>0.) {
    float gust = gustAt(standAt(root)), beat = seed*6.283;
    // Waves run downwind through the meadow. Their crests are bent, or they would look like ruled lines.
    float wave = sin(dot(root,along)*1.4-seconds*2.6+.9*sin(dot(root,across)*.9+seconds*.3)+beat*.12);
    float quiver = sin(seconds*(5.+2.*seed)+beat+dot(position.xz,vec2(9.,7.)));
    lean = mix(lean,force*(along*(gust*(.32+.36*wave)+.035*quiver)+across*gust*.08*sin(seconds*1.7+beat)),stir);
  }
  float angle = length(lean), turn = angle/(1.+.45*angle)*${give.toFixed(2)}*position.y/(position.y+${stiff.toFixed(2)}); // even a gale does not lay it flat
  vec3 scale2 = vec3(dot(instanceMatrix[0],instanceMatrix[0]),dot(instanceMatrix[1],instanceMatrix[1]),dot(instanceMatrix[2],instanceMatrix[2]));
  scale2 = max(scale2,vec3(1e-8)); // a plant hidden under fire or ice is scaled to nothing
  float high = position.y*sqrt(scale2.y);
  vec2 push = lean/max(angle,.0001)*sin(turn)*high;
  // From the world back to the plant, which is turned and stretched.
  transformed += vec3(push.x,(cos(turn)-1.)*high,push.y)*mat3(instanceMatrix)/scale2;
}
`;
