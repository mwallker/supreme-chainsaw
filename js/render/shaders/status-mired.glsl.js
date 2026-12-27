// Mud on a body and the heap of mud round its feet. See vfx/status/mired.js.
import { statusSheets } from './status-skin.glsl.js';

// Mud is opaque and mostly matt. It shines only where water stands in its hollows, and it is lightest where it dries: along its upper edge and on its lumps.

/** The colour of mud: `wet` 0..1 is how much water stands in it, `dry` 0..1 how far it has crumbled. */
const miredTone = /* glsl */ `
vec3 miredTone(float wet, float dry) {
  vec3 mud = mix(vec3(0.058,0.034,0.016),vec3(0.158,0.101,0.050),smoothstep(0.10,0.95,dry));
  return mix(mud,vec3(0.027,0.016,0.009),0.75*wet);
}
`;

// ------------------------------------------------------------ on the body
// `mired_spat` are the splashes: place and radius, for a body of common size. `mired_top` is how high the mud reaches there.
export const miredHead = miredTone + /* glsl */ `
uniform vec4 mired_spat[24];
uniform float mired_top, mired_rough, mired_seed;
uniform vec3 mired_grip, mired_tip;
float miredCover, miredWet, miredLip;
vec3 miredLean;
/** How deep a place lies inside the mud, in metres; below 0 it is free. Everything else follows from that. */
float miredDepth(float k, vec2 broad, vec2 fine, vec2 grain) {
  vec3 p = skinAt/skinScale;
  float turn = atan(p.z,p.x), lobes = 0.70*(broad.x-0.5)+0.050*sin(turn*2.0+mired_seed)+0.032*sin(turn*5.0+mired_seed*2.3);
  float best = mired_top*mix(-0.6,1.0,k*(2.0-k))+mired_rough*lobes+0.20*(fine.y-0.5)+0.045*(grain.x-0.5)-p.y;
  miredLip = 1.0;
  for (int i = 0; i < 24; i++) {
    vec4 spat = mired_spat[i];
    vec3 to = p-spat.xyz;
    // It sags: the lower end is drawn out into a run.
    float down = clamp(-to.y/max(spat.w,0.001),0.0,2.5);
    to = vec3(to.x*(1.0+0.45*down),to.y*(to.y < 0.0 ? 0.48 : 1.15),to.z*(1.0+0.45*down));
    float far = length(to), deep = spat.w*smoothstep(0.0,0.3,k*1.3-float(i)/24.0)*(1.0+1.1*(fine.x-0.5)+0.55*(grain.x-0.5))-far;
    if (deep > best) { best = deep; miredLip = to.y/max(far,0.001); }
  }
  // The face stays free, and what the hand holds: that is thin, and lies in a plane beside the arm.
  vec3 to = skinAt-0.5*(skinEyeL+skinEyeR), along = mired_tip-mired_grip, from = skinAt-mired_grip;
  float held = length(from-along*clamp(dot(from,along)/dot(along,along),0.0,1.0))/skinScale, beside = abs(from.x-along.x)/skinScale;
  return best-0.30*(1.0-smoothstep(0.75,1.35,length(to)/max(min(skinHead.w,0.28*skinHigh),0.02)))-0.80*(1.0-smoothstep(0.10,0.15,held))*(1.0-smoothstep(0.026,0.032,beside));
}
`;
export const miredColor = /* glsl */ `
vec2 broad = skinRead(skinNoise,0.050/skinScale).rg, fine = skinRead(skinNoise,0.15/skinScale).rg, clots = skinSheet(skinAt/skinScale,MUD);
// Its edge follows the clots.
float depth = miredDepth(k_mired,broad,fine,vec2(clots.y,clots.x))+0.050*(clots.x-0.5);
#ifdef SKIN_GLOWS
  depth -= 0.05;
#endif
miredCover = smoothstep(0.0,0.003+0.5*min(fwidth(depth),0.02),depth);
float thick = smoothstep(0.015,0.16,depth);
miredWet = smoothstep(0.03,0.20,depth)*smoothstep(0.40,0.60,0.75*broad.y+0.45*(0.5-clots.x)+0.12+0.10*thick);
float dry = 0.85*(1.0-smoothstep(0.02,0.30,depth))*smoothstep(0.25,0.55,broad.x+0.3*(fine.y-0.5))+0.75*(clots.y-0.42)+0.35*(clots.x-0.5)+0.18;
vec3 mud = miredTone(miredWet,dry)*(0.45+1.1*smoothstep(0.12,0.88,clots.x));
mud = mix(mud,vec3(0.190,0.150,0.105),0.8*smoothstep(0.86,0.96,clots.y)*(1.0-0.5*miredWet)); // small stones and bits of straw
miredLean = 1.25*skinLean;
mud *= sheetLight(skinFace,miredLean,skinSun)*(1.0+0.30*miredLip*(1.0-smoothstep(0.003,0.020,depth)));
vec3 damp = diffuseColor.rgb*mix(1.0,0.62,smoothstep(-0.012,0.0,depth));
mud += (1.0-skinDay)*vec3(0.014,0.026,0.046); // by night it is no hole in a pale body
diffuseColor.rgb = mix(damp,mud,miredCover);
diffuseColor.a = mix(diffuseColor.a,1.0,miredCover); // a slime does not shine through it
sBump += miredCover*miredLean;
`;
/** It is thick: boots of mud, and a hem that hangs heavy with it. */
export const miredVertex = /* glsl */ `
{
  float high = skinAt.y/skinScale;
  transformed += swell*k_mired*(0.016*(1.0-smoothstep(0.30,0.52,high))+0.016*(1.0-smoothstep(0.0,0.25,high)))*(1.0+0.5*sin(skinAt.x*31.0/skinScale+skinAt.z*23.0/skinScale));
}
`;
export const miredShine = /* glsl */ `
if (miredCover > 0.002) {
  float sky = smoothstep(0.25,0.95,reflect(-sV,sN).y), upright = smoothstep(0.70,1.0,dot(sN,normalize(vec3(sV.x,0.3,sV.z))));
  outgoingLight += miredCover*sLit*(diffuseColor.rgb*0.38+miredWet*(vec3(0.020,0.018,0.015)*sky+vec3(0.013,0.011,0.008)*upright+vec3(0.150,0.137,0.115)*skinGlint(sN,30.0)));
}
`;

// ------------------------------------------------------------ the heap on the ground, added to a Lambert material
// miredBlob: for a bubble its middle (x, y, z) and its rhythm, for the rest what it is: w -1 the heap, -1.3 a clod in it, -2 a strand with its axis in xyz.
export const miredHeapVertexHead = /* glsl */ `
attribute vec4 miredBlob;
attribute float miredToe; // 0 on the heap, 1 at its very edge
uniform float miredGrow, miredHold, miredPull, miredSeconds, miredFoot;
uniform vec2 miredSlope, miredDrag;
varying vec3 mired_at, mired_world, mired_out, mired_face;
varying float mired_blob, mired_toe;
`;
export const miredHeapVertex = /* glsl */ `
mired_blob = 0.0;
float mired_flat = miredGrow*(2.0-miredGrow)*mix(0.42,1.0,miredHold);
if (miredBlob.w >= 0.0) {
  // A bubble swells for a long time, bursts, and leaves the mud smooth for a while.
  float u = fract(miredSeconds*0.21+miredBlob.w), full = smoothstep(0.0,0.62,u), burst = smoothstep(0.66,0.70,u);
  vec3 off = (position-miredBlob.xyz)*vec3(1.0+0.35*burst,1.0-burst,1.0+0.35*burst)*full*(1.0-smoothstep(0.70,0.74,u))*miredHold*miredGrow;
  transformed = vec3(miredBlob.x,miredBlob.y*mired_flat,miredBlob.z)+off;
  mired_blob = full;
} else if (miredBlob.w < -1.5) {
  // A strand gets thinner as the body pulls at it, and is gone when it walks.
  transformed = miredBlob.xyz+(position-miredBlob.xyz)*(1.0-0.45*miredPull)*miredGrow*smoothstep(0.3,0.9,miredHold);
  transformed.y *= mix(0.2,1.0,miredGrow*miredHold);
  transformed.z -= 0.075*miredPull*transformed.y; // it follows the body, which leans back as it heaves
  mired_blob = -1.0;
} else {
  float far = length(position.xz);
  mired_blob = miredBlob.w < -1.1 ? -0.7 : 0.0;
  transformed.y *= mired_flat*(1.0+0.16*miredPull*(1.0-smoothstep(0.0,0.7,far/miredFoot)));
  transformed.xz *= mix(0.55,1.0,miredGrow)*mix(0.86,1.0,miredHold);
  transformed.xz -= miredDrag*smoothstep(0.2,1.0,far/miredFoot);
}
transformed.y += dot(miredSlope,transformed.xz)-0.03*(1.0-miredGrow);
mired_at = position;
mired_world = (modelMatrix*vec4(transformed,1.0)).xyz;
mired_out = mat3(modelMatrix)*normal;
mired_face = normal;
mired_toe = miredToe;
`;
export const miredHeapHead = miredTone + statusSheets + /* glsl */ `
uniform sampler2D miredNoise;
uniform sampler2DArray miredSheets;
uniform float miredDay, miredSize, miredHold;
uniform vec2 miredWay;
uniform vec3 miredSun;
varying vec3 mired_at, mired_world, mired_out, mired_face;
varying float mired_blob, mired_toe;
float miredPool;
vec3 miredBump;
`;
export const miredHeapColor = /* glsl */ `
{
  vec3 at = mired_at/miredSize, lean;
  vec2 flat_ = at.xz+at.y*vec2(0.6,-0.5), broad = texture2D(miredNoise,flat_*0.055+0.13).rg, clots = sheetRead(miredSheets,at,mired_face,MUD,lean);
  // It ends in clots and crumbs that lie on the ground, not in a line.
  if (mired_toe > 0.30+0.62*clots.x+0.55*(broad.x-0.5)) discard;
  float low = 1.0-smoothstep(0.02,0.11,at.y);
  miredPool = max(smoothstep(0.46,0.66,0.80*broad.y+0.50*(0.5-clots.x)+0.12)*(1.0+0.7*min(mired_blob,0.0)),max(0.6*mired_blob,0.6*(1.0-miredHold))); // freshly stirred mud is wet
  vec3 mud = miredTone(miredPool,0.20-0.20*min(mired_blob,0.0)+0.75*(clots.y-0.42)+0.45*(clots.x-0.5)+0.45*low*smoothstep(0.32,0.6,broad.x));
  mud *= 0.45+1.1*smoothstep(0.12,0.88,clots.x);
  mud = mix(mud,vec3(0.190,0.150,0.105),0.8*smoothstep(0.86,0.96,clots.y)*(1.0-0.5*miredPool));
  miredBump = 1.25*sheetTurn(lean,miredWay)*(1.0-max(0.0,mired_blob));
  diffuseColor.rgb = mud*sheetLight(mired_out,miredBump,miredSun);
}
`;
export const miredHeapShine = /* glsl */ `
{
  vec3 v = normalize(cameraPosition-mired_world), n = normalize(normalize(mired_out)+miredBump);
  float sky = smoothstep(0.25,0.95,reflect(-v,n).y), sun = pow(max(0.0,dot(n,normalize(v+miredSun))),32.0), lit = mix(0.05,1.0,miredDay);
  outgoingLight += lit*(diffuseColor.rgb*0.22+miredPool*(vec3(0.017,0.015,0.012)*sky+vec3(0.085,0.074,0.058)*sun));
}
`;
