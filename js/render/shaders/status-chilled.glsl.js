// What cold does to the surface of a chilled body, in two variants. See vfx/status/chilled.js.
// It stays well below "frozen": the body keeps its own colour, and frost takes only its edges.

export const chilledHead = /* glsl */ `
float chilledRime, chilledCold;
vec3 chilledTone(vec3 own, float amount) {
  float luma = dot(own,vec3(0.2126,0.7152,0.0722));
  return mix(own,vec3(0.17,0.34,0.50)*(0.12+1.5*luma),amount);
}
// Frost grows in ferns: solid behind its front, and broken into branches and needles along it.
// 'reach' is how far a place lies behind the front (above 0) or before it (below 0).
float chilledFern(float reach, float needle, float branch) {
  float solid = smoothstep(0.02,0.30,reach+0.55*(needle-0.5));
  float feather = smoothstep(-0.13,0.09,reach)*branch;
  return max(solid,0.75*feather);
}
`;

// ------------------------------------------------------------ A: hoarfrost
export const chilledFrostHead = chilledHead + /* glsl */ `
uniform float chilled_ledge; // height of the shoulders or the back, in metres
`;
export const chilledFrostColor = /* glsl */ `
vec2 broad = skinRead(skinNoise,0.06).rg, small = skinRead(skinNoise,0.24).rg, fine = skinRead(skinNoise,0.62).rg;
float needle = skinReadAt(skinNoise,skinAt*vec3(1.0,0.35,1.0),0.75).r;
float branch = smoothstep(0.22,0.75,skinRead(skinCracks,0.85).r);
// It settles on what faces up, hangs over the edge of the shoulders, and takes the top of the head.
float eye = min(distance(skinAt,skinEyeL),distance(skinAt,skinEyeR))/skinScale, below = (chilled_ledge-skinAt.y)/skinScale;
float drape = (1.0-smoothstep(0.0,0.24,below))*step(-0.03,below);
float gather = 0.52*max(0.0,sUp)+0.40*drape+0.46*smoothstep(0.76,0.96,sHigh)+0.80*(broad.x-0.5)+0.35*(small.y-0.5);
gather -= 0.35*(1.0-smoothstep(0.05,0.12,eye))+1.1*(1.0-k_chilled);
gather -= 0.22*smoothstep(0.20,0.32,below)*(1.0-smoothstep(0.45,0.80,sUp)); // none strays over the skirts
chilledRime = chilledFern(gather-0.36,needle,branch);
chilledCold = k_chilled;
#ifdef SKIN_GLOWS
  chilledRime *= 0.3;
#endif
// A thin veil that the body shows through, with whiter ferns in it.
float thick = smoothstep(0.36,0.62,0.4*small.x+0.3*needle+0.3*fine.x);
vec3 frost = mix(vec3(0.27,0.39,0.48),vec3(0.52,0.66,0.74),max(0.65*thick,branch));
diffuseColor.rgb = mix(chilledTone(diffuseColor.rgb,0.32*chilledCold),frost,chilledRime*(0.46+0.26*thick+0.14*branch));
sBump += 0.5*chilledRime*(vec3(needle,small.x,small.y)-0.5);
`;

// ------------------------------------------------------------ both: hoarfrost above, cold from the ground below, and the own colour between them
export const chilledBothColor = /* glsl */ `
vec2 broad = skinRead(skinNoise,0.06).rg, small = skinRead(skinNoise,0.24).rg, fine = skinRead(skinNoise,0.62).rg;
float needle = skinReadAt(skinNoise,skinAt*vec3(1.0,0.28,1.0),0.75).r, branch = smoothstep(0.22,0.76,skinRead(skinCracks,0.85).r);
// Above it settles on what faces up, hangs over the edge of the shoulders, and takes the top of the head.
float eye = min(distance(skinAt,skinEyeL),distance(skinAt,skinEyeR))/skinScale, below = (chilled_ledge-skinAt.y)/skinScale;
float drape = (1.0-smoothstep(0.0,0.24,below))*step(-0.03,below);
float gather = 0.52*max(0.0,sUp)+0.40*drape+0.46*smoothstep(0.76,0.96,sHigh)+0.80*(broad.x-0.5)+0.35*(small.y-0.5);
gather -= 0.35*(1.0-smoothstep(0.05,0.12,eye))+1.1*(1.0-k_chilled);
gather -= 0.22*smoothstep(0.20,0.32,below)*(1.0-smoothstep(0.45,0.80,sUp)); // none strays over the skirts
float above = chilledFern(gather-0.36,needle,branch);
// Below it creeps up from the ground and gives way again, slowly.
float front = (0.23+0.03*sin(skinTime*0.45+4.0*broad.y))*k_chilled+0.34*(broad.x-0.5)*smoothstep(0.0,0.22,sHigh), foot = 1.0-smoothstep(0.0,0.24,sHigh);
float rise = chilledFern(2.4*(front-sHigh)+0.05+0.30*foot*k_chilled,needle,branch)*smoothstep(0.0,0.25,k_chilled);
chilledRime = max(above,0.92*rise);
chilledCold = k_chilled*max(0.34,1.0-smoothstep(0.18,0.80,sHigh+0.35*(broad.y-0.5)));
#ifdef SKIN_GLOWS
  chilledRime *= 0.3; chilledCold *= 0.5;
#endif
float thick = smoothstep(0.36,0.62,0.35*small.x+0.3*needle+0.35*fine.x);
vec3 frost = mix(vec3(0.27,0.39,0.48),vec3(0.52,0.66,0.74),max(0.62*thick,branch));
diffuseColor.rgb = mix(chilledTone(diffuseColor.rgb,0.70*chilledCold),frost,chilledRime*(0.44+0.24*thick+0.16*branch));
sBump += 0.5*chilledRime*(vec3(needle,small.x,small.y)-0.5);
`;

// ------------------------------------------------------------ B: cold that climbs from the ground
export const chilledMistColor = /* glsl */ `
vec2 broad = skinRead(skinNoise,0.06).rg, small = skinRead(skinNoise,0.24).rg, fine = skinRead(skinNoise,0.62).rg;
float needle = skinReadAt(skinNoise,skinAt*vec3(1.0,0.20,1.0),0.75).r;
float branch = smoothstep(0.24,0.78,skinRead(skinCracks,0.85).r);
// The front creeps up and gives way again, slowly.
float front = (0.25+0.03*sin(skinTime*0.45+4.0*broad.y))*k_chilled+0.34*(broad.x-0.5)*smoothstep(0.0,0.22,sHigh);
float foot = 1.0-smoothstep(0.0,0.24,sHigh);
chilledRime = chilledFern(2.4*(front-sHigh)+0.05+0.30*foot*k_chilled,needle,branch)*smoothstep(0.0,0.25,k_chilled);
chilledCold = k_chilled*(1.0-smoothstep(0.18,0.88,sHigh+0.35*(broad.y-0.5)));
#ifdef SKIN_GLOWS
  chilledRime *= 0.3; chilledCold *= 0.5;
#endif
// Densest on the ground, and hardly there at its front.
float thick = smoothstep(0.36,0.62,0.3*small.x+0.3*needle+0.4*fine.x);
vec3 frost = mix(vec3(0.28,0.39,0.47),vec3(0.47,0.60,0.68),max(0.45*thick,branch));
diffuseColor.rgb = mix(chilledTone(diffuseColor.rgb,0.74*chilledCold),frost,chilledRime*(0.36+0.10*thick+0.22*branch+0.14*foot));
sBump += 0.4*chilledRime*(vec3(needle,small.x,small.y)-0.5);
`;

// Frost is matte. The shaded side keeps a little cold light, or the frost there would turn black.
export const chilledShine = /* glsl */ `
float rim = pow(1.0-max(0.0,dot(sV,sN)),3.0);
outgoingLight += sLit*(diffuseColor.rgb*(chilledRime*vec3(0.27,0.32,0.36)+chilledCold*vec3(0.05,0.09,0.13))
  +rim*(0.35*chilledCold+0.65*chilledRime)*vec3(0.05,0.10,0.14)
  +skinGlint(sN,60.0)*chilledRime*vec3(0.10,0.12,0.13));
`;
