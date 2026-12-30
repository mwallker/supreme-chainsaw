// Time that stands still far from the point that the camera looks at, see stillness.js.
import { STILL_FROM } from '../stillness.js';

/** For the head of a vertex shader: clockAt() is the time for what stands at a place. The uniforms are the time and `windFocus` of vfx/wind.js. */
export const stillClock = /* glsl */ `
uniform float seconds;
uniform vec2 windFocus;
float clockAt(vec2 place) { return distance(place,windFocus)>${STILL_FROM.toFixed(3)} ? 0. : seconds; }
`;
