// What a fire leaves on the surface of a creature, in two variants. See vfx/status/singed.js.
// Nothing here is glossy: burnt cloth and soot are matt. Only the smouldering edge and the hot spots shine by themselves.

const singedCommon = /* glsl */ `
uniform vec4 singed_burns[4]; // where the fire bit deepest, and how far it reached, in metres of a man
uniform vec4 singed_tip; // the end of the weapon, and how far round it stays clean
float singed_coat, singed_ember, singed_warm;
// 0 on the face and on the end of the weapon, 1 away from them.
float singed_clear() {
  vec3 face = mix(skinHead.xyz,0.5*(skinEyeL+skinEyeR),0.6);
  return smoothstep(0.85,1.45,length(skinAt-face)/min(skinHead.w,0.19*skinScale))*smoothstep(0.75,1.05,length(skinAt-singed_tip.xyz)/singed_tip.w);
}
vec3 singed_coal(float grit) { return mix(vec3(0.010,0.0065,0.0055),vec3(0.046,0.031,0.024),smoothstep(0.35,0.75,grit)); }
vec3 singed_fire(float h) { return mix(vec3(0.38,0.016,0.001),vec3(1.0,0.205,0.012),h); }
`;

// ------------------------------------------------------------ A: burnt patches with an edge that smoulders
export const singedCharHead = singedCommon + /* glsl */ `
float singed_ash;
vec3 singed_lean;
// The smouldering edge: it starts sharply where the front passes 0, and sinks back into the coal behind it. Never finer than a pixel.
float singed_edge(float front, float deep) {
  float pixel = length(vec2(dFdx(front),dFdy(front)));
  return smoothstep(-0.7*pixel-0.002,0.3*pixel+0.002,front)*exp(-max(0.0,front)/max(deep,0.8*pixel));
}
`;
export const singedCharColor = /* glsl */ `
float s = 1.0/skinScale;
vec2 broad = skinRead(skinNoise,0.055*s).rg, small = skinRead(skinNoise,0.15*s).rg;
// The burnt skin is a crust of charcoal plates. The front runs from plate to plate, so its edge is as broken as they are.
vec2 crust = skinSheet(skinAt*s*vec3(1.75,1.25,1.75),CHARCOAL);
float gap = 1.0-smoothstep(0.05,0.36,crust.x), front = -9.0;
for (int i = 0; i < 4; i++) front = max(front,singed_burns[i].w-length(skinAt-singed_burns[i].xyz)*s);
front += 0.24*(broad.r-0.5)+0.08*(small.g-0.5)+0.060*(crust.y-0.5)-0.25*(1.0-singed_clear())-0.6*(1.0-k_singed);
#ifdef SKIN_GLOWS
  front -= 0.2;
#endif
float soft = max(0.003,0.7*fwidth(front));
singed_coat = smoothstep(-soft,soft,front);
// Outwards in: cloth that is scorched and blistered, black plates, and in the middle plates that have burnt to ash.
float toast = smoothstep(-0.12,-0.005,front), rim = smoothstep(-0.030,-0.004,front);
// Ash is soft. It gathers in the gaps and dusts the plates in places, so the plates themselves stay black.
float powder = smoothstep(0.50,0.72,0.55*broad.g+0.45*small.r+0.10*(crust.y-0.5));
singed_ash = singed_coat*smoothstep(0.03,0.13,front)*clamp(0.80*gap+0.62*powder*(0.45+0.55*small.g),0.0,1.0);
vec3 own = diffuseColor.rgb, coal = mix(vec3(0.0050,0.0036,0.0032),vec3(0.021,0.0165,0.0150),smoothstep(0.30,0.95,0.5*crust.x+0.5*crust.y));
vec3 dust = mix(vec3(0.034,0.027,0.023),vec3(0.088,0.075,0.066),0.35*crust.y+0.65*small.g);
vec3 scorched = own*mix(vec3(0.62,0.42,0.28),vec3(0.17,0.095,0.055),rim)*(0.70+0.6*crust.x);
singed_lean = skinLean*max(singed_coat,0.35*toast);
vec3 burnt = mix(mix(own,scorched,toast),mix(coal,dust,singed_ash),singed_coat);
diffuseColor.rgb = burnt*mix(1.0,sheetLight(skinFace,(1.2-0.8*singed_ash)*singed_lean,skinSun),max(singed_coat,toast));
diffuseColor.a = mix(diffuseColor.a,1.0,0.9*singed_coat); // a slime does not shine through it
// The fire still sits in the gaps near the edge, here and there, and eats its way on slowly.
float heat = smoothstep(0.44,0.66,skinReadAt(skinNoise,skinAt-vec3(0.010,0.018,0.012)*skinTime,0.075*s).g);
singed_ember = heat*singed_coat*max(0.9*singed_edge(front,0.010),gap*(1.0-smoothstep(0.04,0.17,front)));
singed_warm = heat*singed_coat*(1.0-smoothstep(0.0,0.085,front))*(0.25+0.6*(1.0-crust.x));
`;
export const singedCharShine = /* glsl */ `
float flick = 0.88+0.12*sin(skinTime*2.1+skinAt.x*9.0+skinAt.y*7.0);
outgoingLight += diffuseColor.rgb*0.42*sLit*singed_coat;
// Fresh charcoal has a dull, silvery sheen on its plates.
outgoingLight += sLit*singed_coat*(1.0-singed_ash)*skinGlint(normalize(skinFace)+1.2*singed_lean,14.0)*vec3(0.040,0.039,0.041);
outgoingLight += flick*(singed_fire(0.9*min(1.0,singed_ember))*singed_ember*0.95+vec3(0.20,0.013,0.001)*singed_warm);
`;

// ------------------------------------------------------------ B: soot that the smoke has drawn upwards from a few hot places
export const singedSootHead = singedCommon + /* glsl */ `
uniform vec4 singed_hot; // how much each place glows right now
`;
export const singedSootColor = /* glsl */ `
float s = 1.0/skinScale, away = singed_clear();
vec2 broad = skinRead(skinNoise,0.055*s).rg, small = skinRead(skinNoise,0.18*s).rg, run = skinReadAt(skinNoise,skinAt*vec3(1.0,0.17,1.0),0.12*s).rg;
float grit = skinRead(skinNoise,0.52*s).r, soot = 0.0, veil = 0.0, hole = 0.0, hot = 0.0;
for (int i = 0; i < 4; i++) {
  vec3 to = (skinAt-singed_burns[i].xyz)*s;
  to.y += 0.10*max(0.0,sUp); // on a back it lies as one blot
  float wide = singed_burns[i].w*(0.80+0.55*smoothstep(0.0,0.5,to.y)+0.25*max(0.0,sUp)), side = length(to.xz)+0.30*(run.r-0.5)+0.08*(small.r-0.5);
  float lick = (1.0-smoothstep(0.45*wide,wide,side))*smoothstep(-0.11,0.02,to.y+0.10*(small.g-0.5))*(1.0-smoothstep(0.16,0.74,to.y+0.50*(run.g-0.5)));
  soot += lick-soot*lick;
  veil = max(veil,(1.0-smoothstep(0.6*wide,1.6*wide,length(to.xz)))*smoothstep(-0.30,0.05,to.y)*(1.0-0.6*smoothstep(0.3,1.0,to.y)));
  if (singed_burns[i].w > 0.0) {
    float far = length((skinAt-singed_burns[i].xyz)*s)+0.11*(small.g-0.5)+0.05*(grit-0.5);
    hole = max(hole,1.0-smoothstep(0.042,0.080,far)); hot = max(hot,(1.0-smoothstep(0.0,0.054,far))*singed_hot[i]);
  }
}
// Round the smears hangs a thin veil of it, uneven but without a pattern of its own.
soot = max(soot,veil*(0.08+0.58*smoothstep(0.30,0.75,0.7*run.g+0.3*small.r)));
soot *= away*smoothstep(0.0,0.8,k_singed);
#ifdef SKIN_GLOWS
  soot *= 0.25; veil *= 0.25; hole *= 0.25; hot *= 0.25;
#endif
// The heat took some of the colour, unevenly.
vec3 own = diffuseColor.rgb;
float faded = away*k_singed*(0.15+0.70*veil*(0.6+0.8*broad.g));
own = mix(own,dot(own,vec3(0.2126,0.7152,0.0722))*vec3(1.02,0.90,0.80),0.62*faded)*(1.0-0.36*faded);
singed_coat = max(soot*(0.80+0.30*grit),hole*k_singed);
diffuseColor.rgb = mix(own,mix(vec3(0.020,0.0155,0.0135),singed_coal(grit),hole),min(0.96,singed_coat));
diffuseColor.a = mix(diffuseColor.a,1.0,0.85*singed_coat);
singed_ember = hot*k_singed*smoothstep(0.36,0.58,0.75*grit+0.25*small.r)*1.7;
singed_warm = hot*k_singed*(0.1+0.8*grit);
`;
export const singedSootShine = /* glsl */ `
outgoingLight += diffuseColor.rgb*0.40*sLit*singed_coat;
outgoingLight += singed_fire(min(1.0,singed_ember))*singed_ember+vec3(0.26,0.016,0.001)*singed_warm;
`;
