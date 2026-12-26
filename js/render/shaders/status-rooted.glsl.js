// What roots and thorns do to a body that they hold, and the wood they are made of. See vfx/status/rooted.js.

// ------------------------------------------------------------ a: gripping roots, on the body
// `rooted_path` follows the roots that climb the body: place and radius. A negative radius begins another root.
export const rootedHeadA = /* glsl */ `
uniform vec4 rooted_path[32];
uniform float rooted_pull;
float rooted_moss;
/** Metres to the surface of the nearest root. */
float rooted_near(vec3 p) {
  float best = 9.0;
  if (p.y > 0.95*skinScale) return best;
  for (int i = 1; i < 32; i++) {
    vec4 a = rooted_path[i-1], b = rooted_path[i];
    if (b.w < 0.0) continue;
    vec3 way = b.xyz-a.xyz;
    float h = clamp(dot(p-a.xyz,way)/max(dot(way,way),0.000001),0.0,1.0);
    best = min(best,length(p-a.xyz-way*h)-mix(abs(a.w),b.w,h));
  }
  return best;
}
`;
export const rootedColorA = /* glsl */ `
vec2 broad = skinRead(skinNoise,0.075).rg, small = skinRead(skinNoise,0.32).rg;
float up = skinAt.y/skinScale, on = smoothstep(0.0,0.3,k_rooted*1.35-up*0.9);
float near = rooted_near(skinAt)/skinScale;
// Pressed dark right under a root, and more so while it tightens.
float press = on*(1.0-smoothstep(0.0,0.050+0.020*rooted_pull,near+0.030*(small.x-0.5)));
// Moss comes up from the ground and spreads from the roots, with a ragged edge.
float reach = 0.55*(1.0-smoothstep(0.02,0.20,near))*(1.0-smoothstep(0.52,0.78,up))+0.45*(1.0-smoothstep(0.0,0.42,up));
rooted_moss = on*smoothstep(0.02,0.28,reach)*smoothstep(0.52,0.64,0.50*broad.x+0.34*small.y+0.45*reach-0.02);
// Hair roots feel their way over the body from there.
float hair = on*smoothstep(0.30,0.70,skinRead(skinCracks,0.50).r)*(1.0-smoothstep(0.08,0.26,near+0.16*(broad.y-0.5)));
vec3 own = diffuseColor.rgb;
#ifdef SKIN_GLOWS
  rooted_moss *= 0.3; press *= 0.3; hair *= 0.3;
#endif
own = mix(own,mix(vec3(0.060,0.078,0.020),vec3(0.200,0.215,0.055),small.x*0.9+0.25*sUp),0.88*rooted_moss);
own = mix(own,vec3(0.105,0.066,0.036),0.85*hair);
own *= mix(vec3(1.0),vec3(0.24,0.25,0.18),press);
diffuseColor.rgb = own;
sBump += rooted_moss*0.8*(vec3(small.x,broad.y,small.y)-0.5);
`;
export const rootedShineA = /* glsl */ `
outgoingLight += diffuseColor.rgb*0.16*rooted_moss*sLit; // moss catches light on the shaded side too
`;

// ------------------------------------------------------------ b: thorn tangle, on the body
// `rooted_cuts` holds the scratches in pairs: one end and the width, the other end and the moment it is torn.
export const rootedHeadB = /* glsl */ `
uniform vec4 rooted_cuts[24];
uniform float rooted_pull;
float rooted_fray;
/** x: the open scratch, y: its frayed edge. */
vec2 rooted_torn(vec3 p, vec3 n, float soft) {
  vec2 torn = vec2(0.0);
  for (int i = 0; i < 24; i += 2) {
    vec4 a = rooted_cuts[i], b = rooted_cuts[i+1];
    vec3 way = b.xyz-a.xyz, to = p-a.xyz;
    float done = clamp((k_rooted*1.4-b.w)/0.3,0.0,1.0), h = clamp(dot(to,way)/max(dot(way,way),0.000001),0.0,done);
    vec3 off = to-way*h;
    float deep = dot(off,n);
    if (abs(deep) > 0.07*skinScale) continue; // another side of the body
    // Deep where the thorn went in, thin where it let go.
    float wide = a.w*(1.0-0.8*h)*smoothstep(0.0,0.06,h+0.02)*done, far = length(off-n*deep);
    torn = max(torn,vec2(1.0-smoothstep(wide-soft,wide+soft,far),1.0-smoothstep(wide*2.0-soft,wide*2.8+soft,far))*step(0.0001,done));
  }
  return torn;
}
`;
export const rootedColorB = /* glsl */ `
vec2 small = skinRead(skinNoise,0.36).rg;
float up = skinAt.y/skinScale, on = smoothstep(0.0,0.3,k_rooted*1.35-up*0.9);
// The shade of the leaves plays over the legs.
vec3 sway = vec3(0.010*sin(skinTime*0.9),0.0,0.012*sin(skinTime*0.7+1.0));
float leaf = skinReadAt(skinNoise,(skinAt/skinScale+sway)*vec3(1.0,0.65,1.0),0.105).r;
float shade = on*smoothstep(0.38,0.55,leaf+0.08*(small.y-0.5))*(1.0-smoothstep(0.22,0.58,up+0.20*(small.x-0.5)));
shade = max(shade,on*0.75*(1.0-smoothstep(0.0,0.16,up)));
vec2 torn = rooted_torn(skinAt+0.010*skinScale*(vec3(small.x,small.y,small.x)-0.5),sOut,0.55*length(fwidth(skinAt)));
#ifdef SKIN_GLOWS
  torn *= 0.0; shade *= 0.3;
#endif
vec3 own = diffuseColor.rgb;
own *= mix(vec3(1.0),vec3(0.40,0.49,0.32),shade);
rooted_fray = torn.y*(1.0-torn.x);
own = mix(own,own*1.35+vec3(0.10,0.075,0.055),0.75*rooted_fray*(0.5+small.x));
own = mix(own,own*0.16+vec3(0.030,0.006,0.004),0.92*torn.x);
diffuseColor.rgb = own;
`;
export const rootedShineB = /* glsl */ `
outgoingLight += diffuseColor.rgb*0.22*rooted_fray*sLit;
`;

// ------------------------------------------------------------ the wood itself, added to a Lambert material
// rootedSpine: the middle of the root there. rootedLive: when it has grown to here, its own rhythm, and which way it tightens.
// rootedGrain: across and along the wood, then what it is: 0 wood, 0.25 earth, 1 a leaf.
export const rootedWoodVertexHead = /* glsl */ `
attribute vec3 rootedSpine, rootedGrain;
attribute vec4 rootedLive;
uniform float rootedGrow, rootedPull, rootedOpen, rootedSeconds;
varying vec3 rooted_grain, rooted_at;
varying float rooted_up;
`;
export const rootedWoodVertex = /* glsl */ `
{
  float grown = smoothstep(0.0,0.24,rootedGrow*1.24-rootedLive.x), blade = step(0.5,rootedGrain.z);
  // A tightening root swells like a muscle, one part after the other.
  float swell = 1.0+(1.0-blade)*rootedPull*0.13*(0.5+0.5*sin(rootedLive.x*19.0-rootedSeconds*5.0+rootedLive.y));
  transformed = mix(rootedSpine,position,grown*swell);
  transformed += blade*normal*0.09*distance(position,rootedSpine)*sin(rootedSeconds*1.9+rootedLive.y*3.0);
  transformed.xz += rootedLive.zw*(rootedPull-rootedOpen*(1.0-rootedGrow));
}
rooted_grain = rootedGrain;
rooted_at = position;
rooted_up = normal.y;
`;
export const rootedWoodHead = /* glsl */ `
uniform sampler2D rootedNoise;
uniform float rootedDay, rootedMoss, rootedSize;
varying vec3 rooted_grain, rooted_at;
varying float rooted_up;
`;
export const rootedWoodColor = /* glsl */ `
{
  // Fibres run along the wood, long and thin; broad tones and moss lie over them.
  vec2 along = rooted_grain.xy/rootedSize;
  float fibre = texture2D(rootedNoise,along*vec2(0.62,0.055)+rooted_grain.z*0.3).r, thread = texture2D(rootedNoise,along*vec2(1.7,0.13)+0.4).g;
  vec2 broad = texture2D(rootedNoise,(rooted_at.xz+rooted_at.y*vec2(0.7,-0.6))/rootedSize*0.09).rg;
  vec3 wood = diffuseColor.rgb*(0.52+0.60*smoothstep(0.30,0.66,fibre)+0.34*(thread-0.5))*(0.76+0.5*broad.x);
  wood = mix(wood,wood*0.34,0.8*(1.0-smoothstep(0.26,0.40,fibre))); // cracks between the plates
  float moss = rootedMoss*smoothstep(0.60,0.74,broad.y+0.16*rooted_up+0.24*(thread-0.5));
  wood = mix(wood,mix(vec3(0.052,0.062,0.018),vec3(0.165,0.170,0.050),thread*0.8+0.3*rooted_up),0.85*moss);
  wood = mix(wood,diffuseColor.rgb*(0.7+0.6*broad.x),step(0.1,rooted_grain.z));
  // A leaf: a pale rib in the middle and a darker edge.
  vec3 leaf = diffuseColor.rgb*(0.80+0.45*broad.x)*(1.0-0.28*smoothstep(0.55,1.0,rooted_grain.x));
  leaf = mix(leaf,leaf*1.5+0.02,1.0-smoothstep(0.05,0.13,rooted_grain.x));
  diffuseColor.rgb = mix(wood,leaf,step(0.5,rooted_grain.z));
}
`;
export const rootedWoodShine = /* glsl */ `
outgoingLight += diffuseColor.rgb*vec3(0.15,0.17,0.20)*rootedDay; // the shaded side stays readable
`;
