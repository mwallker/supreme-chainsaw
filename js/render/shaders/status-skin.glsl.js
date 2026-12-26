// The part of the shader on a body that all statuses share. vfx/status/bodies.js joins it with the pieces of the statuses that the body has.

export const skinBaseVertex = /* glsl */ `
attribute vec3 swell;
uniform mat4 skinFrame;
uniform float skinHigh, skinTime, skinScale;
varying vec3 skinAt, skinOut, skinWorld, skinFace;
`;
/** After begin_vertex. `skinAt` is a place on the body in metres, which stays when the body moves. */
export const skinBasePlace = /* glsl */ `
skinAt = (skinFrame*vec4(position,1.0)).xyz;
skinOut = mat3(skinFrame)*normal;
`;
/** When all statuses have moved the surface. */
export const skinBasePlaced = /* glsl */ `
skinWorld = (modelMatrix*vec4(transformed,1.0)).xyz;
skinFace = mat3(modelMatrix)*normal;
`;

export const skinBaseFragment = /* glsl */ `
uniform sampler2D skinNoise, skinCracks;
uniform float skinHigh, skinTime, skinScale, skinDay;
uniform vec3 skinSun, skinEyeL, skinEyeR;
uniform vec4 skinHead;
varying vec3 skinAt, skinOut, skinWorld, skinFace;
vec4 skinReadAt(sampler2D map, vec3 p, float scale) {
  vec3 w = pow(abs(normalize(skinOut)),vec3(4.0));
  w /= w.x+w.y+w.z;
  return texture2D(map,p.zy*scale+0.31)*w.x+texture2D(map,p.xz*scale)*w.y+texture2D(map,p.xy*scale+0.67)*w.z;
}
vec4 skinRead(sampler2D map, float scale) { return skinReadAt(map,skinAt,scale); }
float skinRise(float k) { return smoothstep(0.0,0.22,k*1.4-skinAt.y/skinHigh-0.20*(skinRead(skinNoise,0.21).r-0.5)); }
float skinFall(float k) { return smoothstep(0.0,0.22,k*1.4-1.0+skinAt.y/skinHigh-0.20*(skinRead(skinNoise,0.21).r-0.5)); }
float skinGlint(vec3 n, float sharp) { return pow(max(0.0,dot(normalize(n),normalize(normalize(cameraPosition-skinWorld)+skinSun))),sharp); }
`;
/** After color_fragment: what the pieces called `color` have in scope. */
export const skinBaseColor = /* glsl */ `
vec3 sOut = normalize(skinOut), sBump = vec3(0.0);
float sUp = sOut.y, sHigh = skinAt.y/skinHigh;
`;
/** Before opaque_fragment: what the pieces called `shine` have in scope. */
export const skinBaseShine = /* glsl */ `
vec3 sV = normalize(cameraPosition-skinWorld), sN = normalize(normalize(skinFace)+sBump);
float sLit = mix(0.05,1.0,skinDay);
`;
