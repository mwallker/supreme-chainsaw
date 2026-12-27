// Bolts of lightning and their sparks.

export const boltVertex = /* glsl */ `
attribute vec4 axis;
attribute vec3 following;
attribute vec3 pattern;
varying vec3 v;
uniform vec3 origin, target;
uniform float age;
vec3 displace(vec3 p) {
  // Shared points move together on the second pulse. Lock both contacts.
  float offset = min(0.06,0.12*min(distance(p,origin),distance(p,target)));
  float phase = dot(p,vec3(19.2,12.4,8.5));
  return p + offset*smoothstep(0.22,0.33,age)*sin(phase+vec3(2.0,4.0,0.0));
}
vec2 projected(vec3 point) {
  vec4 p = viewMatrix * vec4(displace(point),1.0);
  return p.xy / -p.z;
}
void main() {
  vec4 p = viewMatrix * vec4(displace(position),1.0);
  vec2 center = p.xy / -p.z;
  vec2 incoming = center - projected(axis.xyz);
  vec2 outgoing = projected(following) - center;
  // Endpoints and segments seen end-on use the other tangent.
  if (length(incoming)<0.00001) incoming = outgoing;
  if (length(outgoing)<0.00001) outgoing = incoming;
  if (length(incoming)<0.00001) incoming = outgoing = vec2(1.0,0.0);
  vec2 before = normalize(incoming);
  vec2 sum = before + normalize(outgoing);
  vec2 tangent = length(sum)>0.0001 ? normalize(sum) : before;
  // Limit the miter at tight turns to avoid long spikes.
  float cosine = dot(tangent,before);
  float scale = 1.0 / max(0.65,cosine);
  float reach = min(length(incoming),length(outgoing)) * -p.z;
  float turn = abs(dot(vec2(-tangent.y,tangent.x),before));
  scale = min(scale, max(0.44,0.46*reach/max(axis.w*turn,0.0001)));
  p.xy += vec2(-tangent.y,tangent.x)*pattern.y*axis.w*scale;
  gl_Position = projectionMatrix*p;
  v = pattern;
}`;

export const boltFragment = /* glsl */ `
uniform float age, glow, pulse;
varying vec3 v;
void main() {
  float d = abs(v.y);
  float vein = abs(fract(v.x*0.67+v.z*0.37-age*3.0)-0.5);
  // A narrow ivory filament with angular cyan and violet facets.
  // Keep only a faint outer glow beyond the painted edge.
  float core = 1.0-smoothstep(0.053,0.107,d);
  float cyan = 1.0-smoothstep(0.124,0.176,d-0.18*vein);
  float violet = 1.0-smoothstep(0.243,0.317,d-0.25*vein);
  float halo = 0.19*(1.0-smoothstep(0.26,0.73,d));
  float edge = glow*(0.78*violet + halo)*(1.0-core);
  vec3 band = mix(vec3(0.39,0.14,0.90),vec3(0.24,0.82,1.0),cyan);
  vec3 c = band*edge + vec3(1.0,0.99,0.92)*core;
  gl_FragColor = vec4(c,min(1.0,core+0.64*edge))*min(1.0,pulse);
}`;

export const boltSparkVertex = /* glsl */ `
attribute vec4 motion;
attribute vec3 timing;
attribute vec2 corner;
uniform float age;
varying vec4 colorFade;
void main() {
  float t = clamp((age-timing.x)/timing.y,0.0,1.0);
  float fade = smoothstep(0.0,0.12,t)*(1.0-smoothstep(0.48,1.0,t));
  vec3 gravity = vec3(0.0,-0.43*motion.w,0.0);
  vec4 p = viewMatrix*vec4(position + t*(motion.xyz + t*gravity),1.0);
  vec2 v = (mat3(viewMatrix)*(motion.xyz + 2.0*t*gravity)).xy;
  vec2 dir = length(v)>0.0001 ? normalize(v) : vec2(1.0,0.0);
  float size = (0.55+0.45*motion.w)*(1.0-0.58*t);
  p.xy += size*(dir*corner.x*0.095 + vec2(-dir.y,dir.x)*corner.y*0.017);
  gl_Position = projectionMatrix*p;
  colorFade = vec4(mix(vec3(0.52,0.28,1.0),vec3(0.52,0.98,1.0),timing.z),fade);
}`;

export const boltSparkFragment = /* glsl */ `
varying vec4 colorFade;
void main() { gl_FragColor = colorFade; }`;
