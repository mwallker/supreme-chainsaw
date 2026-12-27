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

/** The painted sheets of vfx/status/sheets.js. Each layer has which way the surface leans, how much light gets there, and its tone. */
export const statusSheets = /* glsl */ `
#define CHARCOAL 0.0
#define EATEN 1.0
#define MUD 2.0
#define BARK 3.0
#define FROTH 4.0
const float SHEET = 1.25; // tiles in a metre
/** Reads a sheet from three sides, at a place in metres of a body of common size. 'lean' is which way it leans there, in the frame of the body. Gives back how much light gets there, 0.5 on a plain face, and its tone, 0.5 on average. */
vec2 sheetRead(sampler2DArray sheets, vec3 at, vec3 face, float layer, out vec3 lean) {
  vec3 w = pow(abs(normalize(face)),vec3(8.0)), q = at*SHEET;
  w /= w.x+w.y+w.z;
  vec4 a = texture(sheets,vec3(q.zy+0.31,layer)), b = texture(sheets,vec3(q.xz,layer)), c = texture(sheets,vec3(q.xy+0.67,layer));
  vec2 la = (a.rg-0.502)*2.0, lb = (b.rg-0.502)*2.0, lc = (c.rg-0.502)*2.0;
  lean = vec3(0.0,la.y,la.x)*w.x+vec3(lb.x,0.0,lb.y)*w.y+vec3(lc,0.0)*w.z;
  return a.ba*w.x+b.ba*w.y+c.ba*w.z;
}
/** From the frame of a body into the world. 'way' is the cosine and the sine of the way it faces. */
vec3 sheetTurn(vec3 v, vec2 way) { return vec3(v.x*way.x+v.z*way.y,v.y,v.z*way.x-v.x*way.y); }
/** How much light a surface gets that leans by 'lean' from 'face', compared with a plain one: from the sun, and from the sky above. */
float sheetLight(vec3 face, vec3 lean, vec3 sun) {
  vec3 n = normalize(face), m = normalize(n+lean);
  return clamp(1.0+1.05*(max(dot(m,sun),0.0)-max(dot(n,sun),0.0))+0.55*(m.y-n.y)+0.18*dot(m-n,normalize(vec3(sun.z,0.4,-sun.x))),0.30,2.0);
}
`;

export const skinBaseFragment = statusSheets + /* glsl */ `
uniform sampler2D skinNoise, skinCracks;
uniform sampler2DArray skinSheets;
uniform vec2 skinWay; // cosine and sine of the way the body faces
uniform float skinHigh, skinTime, skinScale, skinDay;
uniform vec3 skinSun, skinEyeL, skinEyeR;
uniform vec4 skinHead;
varying vec3 skinAt, skinOut, skinWorld, skinFace;
vec4 skinReadAt(sampler2D map, vec3 p, float scale) {
  vec3 w = pow(abs(normalize(skinOut)),vec3(4.0));
  w /= w.x+w.y+w.z;
  return texture2D(map,p.zy*scale+0.31)*w.x+texture2D(map,p.xz*scale)*w.y+texture2D(map,p.xy*scale+0.67)*w.z;
}
vec3 skinLean; // how the sheet that was read last leans there, in the world
/** A painted sheet at a place in metres of a body of common size. x: how much light gets there, 0.5 on a plain face. y: its tone, 0.5 on average. */
vec2 skinSheet(vec3 at, float layer) {
  vec3 lean;
  vec2 seen = sheetRead(skinSheets,at,skinOut,layer,lean);
  skinLean = sheetTurn(lean,skinWay);
  return seen;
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
