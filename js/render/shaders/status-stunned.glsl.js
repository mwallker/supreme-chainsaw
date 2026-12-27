// What a stun does to the surface of a body. The pieces are joined into its material, see vfx/status/stunned.js.

// ------------------------------------------------------------ A: seeing stars
export const stunnedStarsHead = /* glsl */ `
uniform vec3 stunned_sparks[3]; // where the sparks are, in the frame of the body
uniform float stunned_reach;    // how far their light carries
float stunnedDaze, stunnedSwirl;
`;
// A pale, dull shimmer winds round the head like the dizziness itself: one stroke with a clear front that thins out behind.
export const stunnedStarsColor = /* glsl */ `
vec3 d = (skinAt-skinHead.xyz)/skinHead.w;
d.y *= d.y > 0.0 ? 0.55 : 1.15;
vec2 broad = skinRead(skinNoise,0.07).rg;
stunnedDaze = k_stunned*(1.0-smoothstep(0.85,1.75,length(d)+0.5*(broad.x-0.5)));
float turn = fract((atan(d.z,d.x+0.0001)-skinTime*2.1+d.y*3.0)/6.2832+0.30*(broad.y-0.5));
stunnedSwirl = smoothstep(0.0,0.09,turn)*pow(1.0-turn,1.6);
vec3 own = diffuseColor.rgb;
float luma = dot(own,vec3(0.2126,0.7152,0.0722));
vec3 pale = mix(own,mix(vec3(luma*1.3),vec3(0.40,0.33,0.24),0.5),0.70);
#ifdef SKIN_GLOWS
  diffuseColor.rgb = mix(own,own*0.45,stunnedDaze); // the eyes go dull
#else
  diffuseColor.rgb = mix(own,pale,stunnedDaze*(0.12+0.74*stunnedSwirl));
#endif
`;
// The sparks light what they pass.
export const stunnedStarsShine = /* glsl */ `
vec3 warm = vec3(0.0);
for (int i = 0; i < 3; i++) {
  vec3 way = stunned_sparks[i]-skinAt;
  float far = length(way), close = 1.0/(1.0+far*far/(stunned_reach*stunned_reach));
  warm += (0.35+0.65*max(0.0,dot(sOut,way/far)))*close*close*(1.0-0.25*float(i));
}
#ifndef SKIN_GLOWS
  outgoingLight += k_stunned*warm*(diffuseColor.rgb*vec3(1.9,1.25,0.55)+vec3(0.055,0.032,0.010));
#endif
outgoingLight += stunnedDaze*stunnedSwirl*diffuseColor.rgb*0.30*sLit;
`;

// ------------------------------------------------------------ B: slumped
export const stunnedLimpHead = /* glsl */ `
uniform vec2 stunned_jerk; // how far a twitch has run down the body, and how strong it is
float stunnedPall;
`;
// A body that is low and soft, such as a slime, sags: it spreads at the foot and sinks in at the top.
export const stunnedLimpVertex = /* glsl */ `
float soft = k_stunned*(1.0-smoothstep(0.64,0.74,skinHigh)), up = skinAt.y/skinHigh;
transformed += swell*soft*(0.10*pow(max(0.0,1.0-up/0.55),1.5)-0.06*smoothstep(0.80,1.0,up)+0.008*sin(skinTime*2.3+up*6.0));
`;
// The colour drains from the head down. The feet keep some of theirs.
export const stunnedLimpColor = /* glsl */ `
vec2 broad = skinRead(skinNoise,0.06).rg, small = skinRead(skinNoise,0.24).rg;
stunnedPall = skinFall(k_stunned)*mix(0.10,1.0,smoothstep(0.10,0.78,sHigh+0.34*(broad.x-0.5)+0.10*(small.y-0.5)));
vec3 own = diffuseColor.rgb;
float luma = dot(own,vec3(0.2126,0.7152,0.0722));
#ifdef SKIN_GLOWS
  diffuseColor.rgb = own*(1.0-0.78*stunnedPall*(1.0-0.8*stunned_jerk.y)); // eyes and orbs go out, and flare up in a twitch
#else
  // Pale and dark bodies all come to the same ashen tone.
  vec3 dull = mix(vec3(luma),vec3(0.118,0.106,0.098),0.72)*(0.54+0.80*mix(broad.y,small.x,0.35));
  diffuseColor.rgb = mix(own,dull,0.88*stunnedPall);
#endif
`;
// A twitch sends one weak gleam down the body, softly broken like light on creased cloth.
export const stunnedLimpShine = /* glsl */ `
float torn = skinRead(skinNoise,0.06).g;
float gap = sHigh-mix(1.15,-0.10,stunned_jerk.x)+0.45*(torn-0.5);
float flick = stunned_jerk.y*exp(-gap*gap/(gap > 0.0 ? 0.018 : 0.004));
float edge = pow(1.0-max(0.0,dot(sV,sN)),2.0);
#ifndef SKIN_GLOWS
  outgoingLight += stunnedPall*diffuseColor.rgb*0.20*sLit;
  outgoingLight += k_stunned*flick*(diffuseColor.rgb*vec3(0.75,0.66,0.52)+(0.015+0.12*edge)*vec3(1.0,0.88,0.66));
#endif
`;
