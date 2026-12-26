// Mud on a body and the heap of mud round its feet. See vfx/status/mired.js.
// Mud is opaque and mostly matt. It shines only where water stands in its hollows, and it is lightest where it dries: along its upper edge and on its lumps.

/** The colour of mud: `wet` 0..1 is how much water stands in it, `dry` 0..1 how far it has crumbled. */
const miredTone = /* glsl */ `
vec3 miredTone(float wet, float dry) {
  vec3 mud = mix(vec3(0.076,0.045,0.020),vec3(0.215,0.138,0.064),smoothstep(0.10,0.95,dry));
  return mix(mud,vec3(0.036,0.021,0.011),0.75*wet);
}
`;

// ------------------------------------------------------------ on the body
// `mired_spat` are the splashes: place and radius, for a body of common size. `mired_top` is how high the mud reaches there.
export const miredHead = miredTone + /* glsl */ `
uniform vec4 mired_spat[24];
uniform float mired_top, mired_rough, mired_seed;
uniform vec3 mired_grip, mired_tip;
float miredCover, miredWet, miredLip;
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
vec2 broad = skinRead(skinNoise,0.050/skinScale).rg, fine = skinRead(skinNoise,0.15/skinScale).rg;
vec2 above = skinReadAt(skinNoise,skinAt+vec3(0.35,1.0,0.25)*0.015*skinScale,0.15/skinScale).rg, grain = skinRead(skinNoise,0.46/skinScale).rg;
float depth = miredDepth(k_mired,broad,fine,grain);
#ifdef SKIN_GLOWS
  depth -= 0.05;
#endif
miredCover = smoothstep(0.0,0.004+0.5*min(fwidth(depth),0.02),depth);
float thick = smoothstep(0.015,0.16,depth);
miredWet = smoothstep(0.05,0.24,depth)*smoothstep(0.38,0.62,broad.y+0.35*(0.5-fine.x)+0.10*thick);
float dry = 0.90*(1.0-smoothstep(0.06,0.40,depth))*smoothstep(0.20,0.50,broad.x+0.3*(fine.y-0.5))+0.6*(fine.x-0.42)+0.45*(grain.y-0.5)+0.12;
vec3 mud = miredTone(miredWet,dry);
// Lumps, and an edge that stands off the body: light from above, dark below.
float lit = 1.7*(fine.x-above.x)+0.8*(fine.y-above.y)+0.30*miredLip*(1.0-smoothstep(0.003,0.022,depth));
mud *= clamp(1.0+lit+0.65*(grain.x-0.5),0.58,1.45);
vec3 damp = diffuseColor.rgb*mix(1.0,0.82,smoothstep(-0.010,0.0,depth));
mud += (1.0-skinDay)*vec3(0.014,0.026,0.046); // by night it is no hole in a pale body
diffuseColor.rgb = mix(damp,mud,miredCover);
diffuseColor.a = mix(diffuseColor.a,1.0,miredCover); // a slime does not shine through it
sBump += miredCover*1.3*vec3(fine.x-above.x,0.5*(fine.x-0.5),fine.y-above.y);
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
  outgoingLight += miredCover*sLit*(diffuseColor.rgb*0.38+miredWet*(vec3(0.030,0.030,0.029)*sky+vec3(0.013,0.011,0.008)*upright+vec3(0.115,0.103,0.085)*skinGlint(sN,24.0)));
}
`;

// ------------------------------------------------------------ the heap on the ground, added to a Lambert material
// miredBlob: for a bubble its middle (x, y, z) and its rhythm, for the rest what it is: w -1 the heap, -1.3 a clod in it, -2 a strand with its axis in xyz.
export const miredHeapVertexHead = /* glsl */ `
attribute vec4 miredBlob;
uniform float miredGrow, miredHold, miredPull, miredSeconds, miredFoot;
uniform vec2 miredSlope, miredDrag;
varying vec3 mired_at, mired_world, mired_out;
varying float mired_blob;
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
`;
export const miredHeapHead = miredTone + /* glsl */ `
uniform sampler2D miredNoise;
uniform float miredDay, miredSize, miredHold;
uniform vec3 miredSun;
varying vec3 mired_at, mired_world, mired_out;
varying float mired_blob;
float miredPool;
vec3 miredBump;
`;
export const miredHeapColor = /* glsl */ `
{
  vec2 at = (mired_at.xz+mired_at.y*vec2(0.6,-0.5))/miredSize;
  vec2 broad = texture2D(miredNoise,at*0.055+0.13).rg, fine = texture2D(miredNoise,at*0.17).rg, above = texture2D(miredNoise,at*0.17+vec2(0.0026,-0.0018)).rg, grain = texture2D(miredNoise,at*0.50+0.37).rg;
  float low = 1.0-smoothstep(0.02,0.11,mired_at.y/miredSize);
  miredPool = max(smoothstep(0.42,0.66,broad.y+0.45*(0.5-fine.x)+0.10*(1.0-low))*(1.0+0.7*min(mired_blob,0.0)),max(0.6*mired_blob,0.6*(1.0-miredHold))); // freshly stirred mud is wet
  vec3 mud = miredTone(miredPool,0.14-0.25*min(mired_blob,0.0)+0.45*(fine.x-0.42)+0.35*(grain.y-0.5)+0.55*low*smoothstep(0.32,0.6,broad.x));
  diffuseColor.rgb = mud*clamp(1.0+1.2*(fine.x-above.x)+0.6*(fine.y-above.y)+0.55*(1.0-0.6*miredPool)*(grain.x-0.5),0.58,1.45);
  miredBump = 1.2*vec3(fine.x-above.x,0.0,fine.y-above.y);
}
`;
export const miredHeapShine = /* glsl */ `
{
  vec3 v = normalize(cameraPosition-mired_world), n = normalize(normalize(mired_out)+miredBump);
  float sky = smoothstep(0.25,0.95,reflect(-v,n).y), sun = pow(max(0.0,dot(n,normalize(v+miredSun))),32.0), lit = mix(0.05,1.0,miredDay);
  outgoingLight += lit*(diffuseColor.rgb*0.22+miredPool*(vec3(0.021,0.020,0.018)*sky+vec3(0.105,0.092,0.072)*sun));
}
`;
