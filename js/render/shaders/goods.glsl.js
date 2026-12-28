// The shade on the ground round a barrel, a crate or a chest, where the thing hides the sky. `foot` has half of its width and depth in metres and how round its
// corners are, and `room` how far the shade reaches.
export const footVertex = /* glsl */ `attribute vec3 foot;
uniform float room;
varying vec2 vAt;
flat varying vec3 vFoot;
void main() {
  vFoot = foot; vAt = position.xz*(foot.xy+room);
  gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(vAt.x,0.,vAt.y,1.);
}`;
export const footFragment = /* glsl */ `uniform float room;
varying vec2 vAt;
flat varying vec3 vFoot;
void main() {
  vec2 q = abs(vAt)-vFoot.xy+vFoot.z;
  float away = length(max(q,0.))+min(max(q.x,q.y),0.)-vFoot.z, left = clamp(1.-away/room,0.,1.);
  gl_FragColor = vec4(0.,0.,0.,.58*left*left*left); // black: any other colour would glow at night
}`;
