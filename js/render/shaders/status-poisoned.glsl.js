// What poison does to the surface of a body: A veins that carry it under the skin, B the light and the damp of the vapour round the waist.
// See vfx/status/poisoned.js.

// Poison is in the body, not in what a person holds: 1 on the arms and the body, 0 on weapon, staff, shield and pack.
const alive = /* glsl */ `
uniform float poisonedPerson; // turns metres into those of a person of common size; 0 for all others
float poisonedAlive() {
  vec3 at = skinAt*poisonedPerson;
  float x = abs(at.x), held = max(step(0.312+0.15*(at.y-0.6),x),max(step(0.075,abs(at.z))*step(0.25,x),step(0.81,at.y)*step(0.24,x)));
  return 1.0-step(0.01,poisonedPerson)*max(held,step(at.z,-0.245));
}
`;

export const poisonedVeinHead = /* glsl */ `${alive}
uniform vec4 poisonedNeck; // where the veins start, and how far they reach
uniform vec3 poisonedAxis; // away from the body there
float poisonedZone, poisonedVein, poisonedCore, poisonedPale;
float poisonedChance(float n) { return fract(sin(n*12.9898+4.1)*43758.5453); }
// Adds a piece of a vein: \`far\` from its middle, \`w\` half as wide as it is. What is thinner than a pixel gets fainter, not wider.
void poisonedDraw(float far, float w, float px, float pallor) {
  float least = 0.90*px, wide = max(w,least), there = smoothstep(0.0,0.002,w)*pow(min(1.0,max(w,0.0)/least),0.3);
  poisonedVein = max(poisonedVein,there*(1.0-smoothstep(0.25*wide,wide+max(0.010,px),far)));
  poisonedCore = max(poisonedCore,there*(1.0-smoothstep(0.15*wide,wide+0.35*px,far)));
  poisonedPale = max(poisonedPale,there*exp(-far*far/pallor));
}
// Fine twigs that leave a vein on both sides in turn, bend away with the blood and taper to nothing. Some are missing, and none starts before \`first\`.
void poisonedTwigs(float a, float path, float first, float own, float w, float px) {
  float side = a > 0.0 ? 1.0 : 0.0, root = path-pow(abs(a),0.85)*(0.70+0.43*own), s = root*4.6+own*7.0+side*0.41, n = poisonedChance(floor(s)*3.7+own*31.0+side*11.0);
  if (n > 0.38) poisonedDraw(abs(fract(s)-0.5)*0.155,0.50*w*(1.0-abs(a)/(0.04+0.12*n))*smoothstep(first,first+0.03,root),px,0.0010);
}
// Four veins leave the neck, to the front, the back and the sides, unlike in strength and length and with bare skin between them. Each sends off two branches.
// \`p\` is seen from the neck, \`path\` is the way the blood has gone from there, \`reach\` the same as a part of the whole.
void poisonedVeins(vec3 p, float path, float reach, float w, float px) {
  float r = max(length(p.xz),0.03), turn = atan(p.z,p.x)*0.63662+0.14, id = floor(turn+0.5), n = mod(id,4.0), own = n < 0.5 ? 0.31 : n < 1.5 ? 0.62 : n < 2.5 ? 0.12 : 0.87;
  w *= (n < 0.5 ? 0.66 : n < 1.5 ? 1.0 : n < 2.5 ? 0.80 : 0.95)*(1.0-smoothstep(0.34,0.49,abs(turn-id)));
  reach *= n < 0.5 ? 1.35 : n > 1.5 && n < 2.5 ? 1.20 : 1.0;
  float a = (turn-id)*r*1.5708, way = n < 0.5 ? 1.0 : -1.0, fork = 0.05+0.16*own;
  float b = a-way*(0.075+0.06*own)*smoothstep(fork,fork+0.26,path), c = a+way*(0.06+0.05*own)*smoothstep(fork+0.13,fork+0.36,path);
  float wa = w*(1.0-smoothstep(0.30,1.02,reach)), wb = 0.62*w*smoothstep(fork,fork+0.04,path)*(1.0-smoothstep(0.30,0.86,reach)), wc = 0.48*w*smoothstep(fork+0.13,fork+0.17,path)*(1.0-smoothstep(0.40,0.94,reach));
  poisonedDraw(abs(a),wa,px,0.0068);
  poisonedDraw(abs(b),wb,px,0.0042);
  poisonedDraw(abs(c),wc,px,0.0028);
  poisonedTwigs(a,path,0.02,own,wa,px);
  poisonedTwigs(b,path,fork+0.05,own+0.37,wb*1.2,px);
}
`;
export const poisonedVeinColor = /* glsl */ `
vec3 at = skinAt/skinScale, own = diffuseColor.rgb;
float broad = skinReadAt(skinNoise,at,0.055).r, small = skinReadAt(skinNoise,at,0.17).r, luma = dot(own,vec3(0.2126,0.7152,0.0722));
vec3 across = normalize(cross(poisonedAxis,vec3(0.0,0.0,1.0))), p = at-poisonedNeck.xyz;
p = vec3(dot(p,across),dot(p,poisonedAxis),dot(p,cross(across,poisonedAxis)));
float above = p.y;
// Veins wander in soft bends.
p += 0.030*sin(p.yzx*vec3(12.0,10.0,13.0)+vec3(1.3,4.1,2.2))+0.010*sin(p.yxy*vec3(29.0,25.0,31.0)+vec3(0.4,2.6,5.0))+0.0025*sin(p.yzy*vec3(83.0,71.0,77.0));
float path = max(0.0,length(p.xz)+abs(p.y)-0.12), reach = path/poisonedNeck.w, px = 0.7*length(fwidth(at));
// They grow from the neck. The face stays clear.
float zone = smoothstep(0.0,0.25,k_poisoned*1.45-reach-0.25*(small-0.5))*(1.0-smoothstep(0.02,0.15,above));
zone *= poisonedAlive()*smoothstep(0.07,0.15,min(distance(skinAt,skinEyeL),distance(skinAt,skinEyeR))/skinScale);
vec3 arm = abs(skinAt*poisonedPerson);
zone *= 1.0-0.65*step(0.23+0.15*(arm.y-0.6),arm.x)*step(arm.z,0.045); // little of it gets into the arms
#ifdef SKIN_GLOWS
  zone *= 0.12;
#endif
// A slow swell of poison runs from the neck outwards.
float beat = pow(0.5+0.5*cos(6.2832*(path*1.05-skinTime*0.40)),4.0);
poisonedVein = poisonedCore = poisonedPale = 0.0;
poisonedVeins(p,path,reach,0.0145*(0.85+0.30*small)*(1.0+0.35*beat),px);
poisonedVein *= zone; poisonedCore *= zone; poisonedPale *= zone;
poisonedZone = zone*(1.0-smoothstep(0.55,1.10,reach+0.40*(broad-0.5)));
// The body keeps its own colour, a little duller. Only close to the veins has it lost its blood.
vec3 pale = vec3(0.27,0.40,0.12)*(0.35+1.05*sqrt(luma));
vec3 sick = mix(own,vec3(luma)*vec3(0.92,1.04,0.70),0.16*poisonedZone);
sick = mix(sick,pale,0.08*poisonedZone+0.46*poisonedPale);
sick = mix(sick,mix(vec3(0.036,0.100,0.030),vec3(0.060,0.155,0.028),beat),0.80*poisonedVein);
diffuseColor.rgb = mix(sick,mix(vec3(0.006,0.032,0.013),vec3(0.018,0.070,0.016),beat),0.88*poisonedCore);
// The veins stand out from the skin a little.
float lift = 0.0045*poisonedVein*(1.0-smoothstep(0.008,0.02,px));
vec3 n = normalize(skinFace), ex = dFdx(skinWorld), ey = dFdy(skinWorld), rx = cross(ey,n), ry = cross(n,ex);
float area = dot(ex,rx);
sBump -= clamp(sign(area)*(dFdx(lift)*rx+dFdy(lift)*ry)/max(abs(area),1e-9),vec3(-0.45),vec3(0.45));
`;
export const poisonedVeinShine = /* glsl */ `
float side = dot(sN-normalize(skinFace),skinSun);
outgoingLight *= 1.0+0.8*poisonedVein*clamp(side,-0.6,0.8);
outgoingLight += sLit*(diffuseColor.rgb*0.12*poisonedZone+(0.02*poisonedZone+0.16*poisonedVein)*skinGlint(sN,30.0)*vec3(0.80,0.92,0.55));
`;

export const poisonedVapourHead = /* glsl */ `${alive}
uniform float poisonedWaist; // how high the vapour stains the body, as a part of its height
float poisonedDeep, poisonedAll, poisonedSweat;
`;
export const poisonedVapourColor = /* glsl */ `
vec3 at = skinAt/skinScale, own = diffuseColor.rgb;
// One stain from the feet to the waist. Its border hangs in a few large, soft lobes that turn slowly with the vapour.
float round_ = atan(skinAt.z,skinAt.x), lobes = 0.55*sin(round_*2.0+skinTime*0.26+1.0)+0.30*sin(round_*3.0-skinTime*0.19+2.3)+0.15*sin(round_*5.0+skinTime*0.31+at.y*4.0);
float luma = dot(own,vec3(0.2126,0.7152,0.0722)), tone = 0.35+1.4*sqrt(luma), top = poisonedWaist*(1.0+0.28*lobes)*k_poisoned;
poisonedAll = k_poisoned*mix(0.35,1.0,poisonedAlive());
#ifdef SKIN_GLOWS
  poisonedAll *= 0.15;
#endif
poisonedSweat = poisonedAll*(1.0-smoothstep(0.88,0.95,skinAt.y*poisonedPerson)); // a hood does not sweat
poisonedDeep = poisonedAll*(1.0-smoothstep(top*0.70,top*1.10,sHigh));
// Bottle green at the feet, where the vapour lies thick, and olive where it ends.
vec3 murk = mix(vec3(0.024,0.078,0.021),vec3(0.115,0.190,0.034),smoothstep(0.10,0.95,sHigh/max(top,0.01)))*tone;
diffuseColor.rgb = mix(own,murk,0.90*poisonedDeep);
vec2 damp = skinReadAt(skinNoise,at,0.13).rg;
sBump += (vec3(damp,1.0-damp.x)-0.5)*0.35*poisonedSweat;
`;
export const poisonedVapourShine = /* glsl */ `
// The cloud throws its colour on what is above it, most on what faces down and out. The skin is damp with sweat.
float near = poisonedAll*exp(-pow((sHigh-0.85*poisonedWaist)/0.22,2.0))*(0.80+0.20*cos(atan(skinAt.z,skinAt.x)*2.0-skinTime*0.9))*(0.75-0.45*sUp);
float shown = dot(outgoingLight,vec3(0.2126,0.7152,0.0722));
outgoingLight = mix(outgoingLight,vec3(0.72,1.05,0.20)*shown,0.45*near);
outgoingLight += sLit*(near*vec3(0.022,0.036,0.004)+diffuseColor.rgb*0.22*poisonedDeep);
outgoingLight += sLit*poisonedSweat*(0.24*skinGlint(sN,26.0)+0.07*pow(1.0-max(0.0,dot(sV,sN)),3.0))*vec3(0.88,1.0,0.66);
`;
