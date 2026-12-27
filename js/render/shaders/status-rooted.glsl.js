import { statusSheets } from './status-skin.glsl.js';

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
float reach = 0.55*(1.0-smoothstep(0.0,0.09,near))*(1.0-smoothstep(0.34,0.52,up))+0.45*(1.0-smoothstep(0.0,0.34,up));
rooted_moss = on*smoothstep(0.02,0.28,reach)*smoothstep(0.52,0.64,0.50*broad.x+0.34*small.y+0.45*reach-0.02);
// It grows in small cushions.
vec2 tuft = skinSheet(skinAt/skinScale*0.42,FROTH);
rooted_moss = smoothstep(0.42,0.50,rooted_moss*0.75+0.55*(tuft.x-0.35)+0.10*tuft.y);
vec3 own = diffuseColor.rgb;
#ifdef SKIN_GLOWS
  rooted_moss *= 0.3; press *= 0.3;
#endif
vec3 moss = mix(vec3(0.018,0.027,0.006),vec3(0.150,0.180,0.036),clamp(0.95*tuft.x+0.25*tuft.y+0.25*(small.x-0.5)+0.15*sUp-0.12,0.0,1.0))*sheetLight(skinFace,0.9*skinLean,skinSun);
own = mix(own,moss,rooted_moss);
own *= mix(vec3(1.0),vec3(0.24,0.25,0.18),press);
diffuseColor.rgb = own;
sBump += rooted_moss*skinLean;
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
// rootedGrain: the place on the bark, then what it is: 0 wood, 0.25 earth, 1 a leaf.
export const rootedWoodVertexHead = /* glsl */ `
attribute vec3 rootedSpine, rootedGrain;
attribute vec4 rootedLive;
uniform float rootedGrow, rootedPull, rootedOpen, rootedSeconds;
varying vec3 rooted_grain, rooted_at, rooted_world, rooted_face;
varying float rooted_up, rooted_side; // rooted_side is -1 on the back of a leaf
`;
export const rootedWoodVertex = /* glsl */ `
{
  float back = step(1.5,rootedGrain.z), grown = smoothstep(0.0,0.24,rootedGrow*1.24-rootedLive.x), blade = step(0.5,rootedGrain.z-2.0*back);
  // A tightening root swells like a muscle, one part after the other.
  float swell = 1.0+(1.0-blade)*rootedPull*0.13*(0.5+0.5*sin(rootedLive.x*19.0-rootedSeconds*5.0+rootedLive.y));
  transformed = mix(rootedSpine,position,grown*swell);
  transformed += blade*normal*0.09*distance(position,rootedSpine)*sin(rootedSeconds*1.9+rootedLive.y*3.0);
  transformed.xz += rootedLive.zw*(rootedPull-rootedOpen*(1.0-rootedGrow));
  rooted_grain = rootedGrain-vec3(0.0,0.0,2.0*back);
  rooted_side = 1.0-2.0*back;
}
rooted_at = position;
rooted_up = normal.y;
rooted_world = (modelMatrix*vec4(transformed,1.0)).xyz;
rooted_face = mat3(modelMatrix)*normal;
`;
export const rootedWoodHead = statusSheets + /* glsl */ `
uniform sampler2D rootedNoise;
uniform sampler2DArray rootedSheets;
uniform float rootedDay, rootedMoss, rootedSize;
uniform vec2 rootedWay;
uniform vec3 rootedSun;
varying vec3 rooted_grain, rooted_at, rooted_world, rooted_face;
varying float rooted_up, rooted_side; // rooted_side is -1 on the back of a leaf
float rooted_thin;
`;
export const rootedWoodColor = /* glsl */ `
{
  // The painted bark of the trees lies round the wood. Its paint is also its relief.
  float leafy = step(0.5,rooted_grain.z), earthy = step(0.1,rooted_grain.z)*(1.0-leafy);
  vec3 spot = vec3(rooted_grain.xy,BARK), at = rooted_at/rootedSize;
  vec4 bark = texture(rootedSheets,spot);
  vec2 broad = texture2D(rootedNoise,(at.xz+at.y*vec2(0.7,-0.6))*0.09).rg;
  vec3 n = normalize(rooted_face)*sign(rooted_side), dx = dFdx(rooted_world), dy = dFdy(rooted_world), a = cross(dy,n), b = cross(n,dx);
  vec2 ux = dFdx(rooted_grain.xy), uy = dFdy(rooted_grain.xy);
  float area = dot(dx,a), rise = texture(rootedSheets,spot+vec3(0.005,0.0,0.0)).a-bark.a, climb = texture(rootedSheets,spot+vec3(0.0,0.005,0.0)).a-bark.a;
  vec3 lean = -0.011*rootedSize*(rise*(a*ux.x+b*uy.x)+climb*(a*ux.y+b*uy.y))/(0.005*(abs(area) < 1e-9 ? 1e-9 : area));
  lean *= min(1.0,0.9/max(length(lean),0.001));
  vec3 own = pow(bark.rgb,vec3(2.2));
  float pale = dot(own,vec3(0.3,0.59,0.11));
  vec3 wood = mix(vec3(pale),own,0.95)*0.98/(1.0+1.3*pale)*diffuseColor.rgb*(0.78+0.44*broad.x);
  // Moss sits in cushions on what faces the sky, and creeps into the furrows first.
  vec3 soft; vec2 tuft = sheetRead(rootedSheets,at*0.42,rooted_face,FROTH,soft);
  float moss = rootedMoss*smoothstep(0.54,0.60,0.62*broad.y+0.30*clamp(rooted_up,-0.6,1.0)+0.25*(0.5-bark.a)+0.30*(tuft.x-0.5)-0.02);
  wood = mix(wood*sheetLight(n,lean,rootedSun),mix(vec3(0.026,0.036,0.008),vec3(0.135,0.152,0.034),clamp(0.95*tuft.x+0.25*tuft.y+0.15*rooted_up-0.17,0.0,1.0))*sheetLight(n,0.9*sheetTurn(soft,rootedWay),rootedSun),min(1.0,moss*1.15));
  wood = mix(wood,diffuseColor.rgb*(0.7+0.6*broad.x),earthy);
  // A leaf: a pale rib in the middle, side veins that run forwards from it, plump between them, darker and a little browned at its rim.
  float rib = 1.0-smoothstep(0.03,0.11,rooted_grain.x), run = (rooted_grain.y-0.30*rooted_grain.x)*7.0, off = abs(fract(run)-0.5), wide = fwidth(run);
  float vein = (1.0-smoothstep(0.05,0.13+wide,0.5-off))*(1.0-smoothstep(0.25,0.7,wide))*(1.0-smoothstep(0.6,1.0,rooted_grain.x));
  vec3 leaf = diffuseColor.rgb*(0.74+0.42*broad.x+0.22*(off*2.0-0.5)*(1.0-smoothstep(0.25,0.7,wide)))*(1.0-0.30*smoothstep(0.55,1.0,rooted_grain.x));
  leaf = mix(leaf,leaf*1.55+vec3(0.020,0.022,0.006),max(rib,0.6*vein));
  leaf = mix(leaf,vec3(0.115,0.066,0.022),0.55*smoothstep(0.80,1.0,rooted_grain.x)*smoothstep(0.45,0.62,broad.y));
  rooted_thin = leafy*max(0.0,-dot(n,rootedSun)); // the sun shines through it
  diffuseColor.rgb = mix(wood,leaf,leafy);
}
`;
/** After normal_fragment_begin: only front faces are drawn, and those on the back of a leaf face the other way. */
export const rootedWoodNormal = /* glsl */ `
normal *= sign(rooted_side);
`;
export const rootedWoodShine = /* glsl */ `
outgoingLight += diffuseColor.rgb*(vec3(0.15,0.17,0.20)+0.55*rooted_thin*vec3(1.0,1.15,0.35))*rootedDay; // the shaded side stays readable
`;
