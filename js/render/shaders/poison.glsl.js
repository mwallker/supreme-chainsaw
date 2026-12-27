// Poison on the ground, its bubbles and the rings they leave.

export const poisonVertex = /* glsl */ `
varying vec2 world;
varying float mask;
void main() {
  world = position.xz;
  mask = color.a;
  gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);
}`;

export const poisonFragment = /* glsl */ `
uniform sampler2D noiseMap;
uniform float time, daylight;
varying vec2 world;
varying float mask;
float noiseAt(vec2 p) {
  vec2 f = fract(p);
  vec2 uv = floor(p)+f*f*(3.0-2.0*f)+0.5;
  return texture2D(noiseMap,uv/128.0).r;
}
void main() {
  vec2 drift = vec2(0.13,-0.09)*time;
  vec2 curl = vec2(noiseAt(world*1.6+drift),noiseAt(world.yx*1.9-drift+12.0))-0.5;
  vec2 q = world + curl*0.43;
  float eddy = noiseAt(q*2.7-drift);
  float fine = noiseAt(q*7.3+drift);
  float film = eddy*0.72+fine*0.28;
  float depth = mask+0.29*(fine-0.5)+0.24*curl.x;
  float edge = smoothstep(0.15,0.22,depth);
  float lip = 1.0-smoothstep(0.30,0.47,depth);
  float vein = 1.0-smoothstep(0.009,0.044,abs(film-0.64));
  vec3 pigment = mix(vec3(0.07,0.24,0.15),vec3(0.20,0.48,0.115),smoothstep(0.21,0.60,film));
  pigment += vec3(0.16,0.16,0.01)*smoothstep(0.48,0.52,film);
  pigment = mix(pigment,vec3(0.57,0.82,0.10),smoothstep(0.68,0.74,film));
  vec3 light = vec3(0.40,0.47,0.10)*vein*(0.16+0.84*fine);
  vec3 color = pigment*(0.57+0.43*daylight)+light;
  color = mix(color,vec3(0.73,0.97,0.21),lip*(0.48+0.48*eddy));
  gl_FragColor = vec4(color,edge*(0.72+0.14*film));
}`;

export const bubbleVertex = /* glsl */ `
varying vec3 viewNormal;
varying vec3 eye;
void main() {
  vec4 p = modelViewMatrix*instanceMatrix*vec4(position,1.0);
  viewNormal = normalMatrix*mat3(instanceMatrix)*normal;
  eye = -p.xyz;
  gl_Position = projectionMatrix*p;
}`;

export const bubbleFragment = /* glsl */ `
varying vec3 viewNormal;
varying vec3 eye;
void main() {
  vec3 n = normalize(viewNormal);
  float rim = 1.0-smoothstep(0.15,0.60,dot(n,normalize(eye)));
  float glint = smoothstep(0.93,0.97,dot(n,normalize(vec3(-0.4,0.57,0.73))));
  vec3 color = mix(vec3(0.14,0.38,0.045),vec3(0.66,0.96,0.08),smoothstep(-0.5,0.65,n.y));
  color = mix(color,vec3(0.81,1.0,0.28),rim);
  gl_FragColor = vec4(mix(color,vec3(1.0,1.0,0.78),glint),0.66+0.29*max(glint,rim));
}`;

export const rippleVertex = /* glsl */ `
varying float fade;
void main() {
  fade = instanceMatrix[1].y;
  gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);
}`;

export const rippleFragment = /* glsl */ `
varying float fade;
void main() { gl_FragColor = vec4(0.85,1.0,0.41,0.65*fade); }`;
