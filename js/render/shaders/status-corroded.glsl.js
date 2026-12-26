// What acid does to the surface of a body: A dry pits with a crust and a wet rim, B a hissing film that runs and leaves bare spots.
// Both work out how deep a place lies inside the damage, in metres of a common person. See vfx/status/corroded.js, which says where the damage is.

const corrodedCommon = /* glsl */ `
/** Along the surface, away from the edge of the damage. */
vec3 corrodedInward(float depth) {
  vec3 dx = dFdx(skinWorld), dy = dFdy(skinWorld), n = normalize(skinFace), a = cross(dy,n), b = cross(n,dx);
  float area = dot(dx,a);
  vec3 to = (dFdx(depth)*a+dFdy(depth)*b)*sign(area)/max(abs(area),1e-9);
  return to/max(length(to),0.7/skinScale);
}
/** 1 on the eyes and close to them, which stay clear. */
float corrodedFace() { return 1.0-smoothstep(0.06,0.13,min(distance(skinAt,skinEyeL),distance(skinAt,skinEyeR))/skinScale); }
`;

// ------------------------------------------------------------ A: pits
export const corrodedPitHead = corrodedCommon + /* glsl */ `
uniform vec4 corrodedPits[16]; // middle and radius: eight pits, then a bite out of the edge of each
float corrodedPit, corrodedHole, corrodedWet, corrodedCrust;
/** x: depth inside the pits. y: depth inside the rust that has run down from them. */
vec2 corrodedDepth(vec3 at) {
  float best = -1.0, run = -1.0;
  for (int i = 0; i < 16; i++) {
    vec4 pit = corrodedPits[i];
    vec3 q = at-pit.xyz;
    float d = pit.w-length(q), join = max(0.0,0.06-abs(best-d))/0.06;
    best = max(best,d)+join*join*0.015; // no ridge stays between two pits that meet
    q.y *= q.y < 0.0 ? 0.24 : 1.0;
    run = max(run,pit.w*0.75-length(q));
  }
  return vec2(best,run);
}
`;
export const corrodedPitColor = /* glsl */ `
vec3 at = skinAt/skinScale, own = diffuseColor.rgb;
float px = length(fwidth(at));
vec2 broad = skinReadAt(skinNoise,at,0.13).rg, small = skinReadAt(skinNoise,at,0.42).rg, fine = skinReadAt(skinNoise,at,1.1).rg;
vec2 inside = corrodedDepth(at);
float depth = inside.x+0.100*(broad.x-0.5)+0.045*(small.x-0.5)-0.25*corrodedFace();
#ifdef SKIN_GLOWS
  depth -= 0.06;
#endif
vec3 inward = corrodedInward(depth);
vec2 spots = skinReadAt(skinNoise,at+3.0,0.21).gr;
float soft = max(0.004,0.6*px), luma = dot(own,vec3(0.2126,0.7152,0.0722));
// The edge has no line: rust bleeds into what is round a hole, runs down from it, and gets darker until the hole begins.
corrodedPit = smoothstep(-0.006-soft,0.011+soft,depth);
float streak = smoothstep(0.34,0.54,skinReadAt(skinNoise,at*vec3(1.0,0.14,1.0),0.50).r), halo = smoothstep(-0.050,0.004,depth+0.030*(fine.x-0.5));
float stain = max(halo*halo*0.95,smoothstep(-0.01,0.035,inside.y)*(0.40+0.55*streak));
vec3 color = mix(own,vec3(0.088,0.031,0.010)*(0.45+1.1*sqrt(luma)),0.88*stain);
// The floor is rough rust, darkest in the middle, with deeper holes in it, and lies in the shadow of its upper lip.
vec3 rust = mix(vec3(0.034,0.016,0.010),vec3(0.170,0.061,0.018),smoothstep(0.38,0.64,0.55*small.x+0.45*fine.y));
rust *= 1.0-0.45*smoothstep(0.020,0.075,depth);
rust *= 1.0-0.70*smoothstep(0.50,0.57,skinReadAt(skinNoise,at+7.0,0.62).g);
rust *= 1.0-0.60*max(0.0,-inward.y)*(1.0-smoothstep(0.012,0.055,depth));
corrodedHole = corrodedPit;
// Short pieces of a dirty crust are left, most of them on the lower lip.
float low = mix(smoothstep(0.05,0.70,inward.y),0.55,smoothstep(0.55,0.90,sUp)), wide = 0.006+0.075*max(0.0,small.y-0.42);
corrodedCrust = low*smoothstep(0.45,0.53,spots.x)*smoothstep(-0.007-soft,0.0,depth)*(1.0-smoothstep(wide,wide+0.007+soft,depth))*smoothstep(0.36,0.47,0.6*fine.y+0.4*small.x);
vec3 crust = mix(vec3(0.105,0.083,0.047),vec3(0.285,0.238,0.135),smoothstep(0.40,0.60,fine.x));
// In a few small spots the edge is still wet.
corrodedWet = smoothstep(0.52,0.60,skinReadAt(skinNoise,at+11.0,0.46).r)*smoothstep(0.50,0.58,spots.y)*(1.0-smoothstep(0.004,0.013+soft,abs(depth-0.007)))*(1.0-corrodedCrust);
color = mix(mix(color,rust,corrodedPit),crust,0.85*corrodedCrust);
diffuseColor.rgb = mix(color,vec3(0.135,0.158,0.026),0.80*corrodedWet);
diffuseColor.a = mix(diffuseColor.a,1.0,0.9*corrodedPit);
float lip = corrodedPit*(1.0-smoothstep(0.020,0.050,depth));
sBump += 1.1*lip*(1.0-corrodedCrust)*inward+max(corrodedPit,corrodedCrust)*1.0*(vec3(fine.x,small.x,fine.y)-0.5)-0.4*corrodedCrust*inward;
`;
export const corrodedPitShine = /* glsl */ `
float side = dot(sN-normalize(skinFace),skinSun);
outgoingLight *= 1.0+0.9*corrodedPit*clamp(side,-0.7,0.9);
outgoingLight += sLit*(diffuseColor.rgb*(0.16*corrodedHole+0.12*corrodedCrust+0.10*corrodedWet)
  +corrodedWet*(0.06*skinGlint(sN,24.0)+0.45*skinGlint(sN,110.0))*vec3(0.92,1.0,0.70));
`;

// ------------------------------------------------------------ B: running acid
export const corrodedFilmHead = corrodedCommon + /* glsl */ `
uniform vec4 corrodedFrom[16]; // where a tongue starts, and half its width
uniform vec4 corrodedRun[16]; // its whole way down, and how much of it the film has gone
uniform float corrodedFull[16]; // how much film there is, 0..1
float corrodedAcid, corrodedSheen, corrodedPool, corrodedBare, corrodedFoam, corrodedCrown, corrodedEnd;
/** s: how far down the tongue a place lies, 0..1. */
float corrodedTongue(vec3 q, vec3 run, float w, float far, out float s) {
  float u = clamp(dot(q,run)/max(dot(run,run),1e-6),0.0,far);
  s = u/max(far,0.01);
  if (w > 0.0) w *= 0.72-0.28*smoothstep(0.0,0.40,s)+0.22*smoothstep(0.78,0.97,s); // below 0 it is not there
  return w-length(q-run*u);
}
/** x: depth inside the film. y: depth inside what it has eaten bare. */
vec2 corrodedDepth(vec3 at) {
  float film = -1.0, bare = -1.0, s, other;
  corrodedEnd = 0.0;
  for (int i = 0; i < 16; i++) {
    vec4 from = corrodedFrom[i], run = corrodedRun[i];
    vec3 q = at-from.xyz;
    float d = corrodedTongue(q,run.xyz,from.w,run.w,s)-0.13*(1.0-corrodedFull[i]), join = max(0.0,0.03-abs(film-d))/0.03;
    corrodedEnd = mix(corrodedEnd,s,smoothstep(-0.012,0.012,d-film));
    film = max(film,d)+join*join*0.0075;
    // Where it hit, it has eaten widest.
    bare = max(bare,max(corrodedTongue(q,run.xyz*1.10,from.w*1.05,1.0,other)+0.018,from.w*2.25-length(q*vec3(1.0,0.75,1.0))));
  }
  return vec2(film,bare);
}
float corrodedChance(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
/** Bubbles that swell and burst, one at most in each cell. x: skin of the bubble, y: its crown. */
vec2 corrodedFizz(vec2 p, float size) {
  p /= size;
  vec2 cell = floor(p);
  float a = corrodedChance(cell), b = corrodedChance(cell+17.3), age = fract(skinTime*(0.22+0.35*b)+a*9.0);
  if (a < 0.58) return vec2(0.0);
  float gone = smoothstep(0.86,1.0,age), r = (0.20+0.26*b)*sqrt(min(1.0,age/0.7))*(1.0+0.25*gone);
  vec2 q = (fract(p)-0.5-(vec2(b,fract(a*7.7))-0.5)*(0.96-2.0*r))/max(r,0.02);
  float far = length(q), rim = smoothstep(0.45,0.88,far)*(1.0-smoothstep(0.90,1.04,far));
  return vec2(rim*(1.0-gone)*(0.65+0.35*q.y),(1.0-smoothstep(0.14,0.34,length((q-vec2(-0.28,0.38))*vec2(1.0,1.4))))*(1.0-gone));
}
`;
export const corrodedFilmColor = /* glsl */ `
vec3 at = skinAt/skinScale, own = diffuseColor.rgb, face = abs(sOut);
float px = length(fwidth(at));
vec2 broad = skinReadAt(skinNoise,at,0.13).rg, small = skinReadAt(skinNoise,at,0.42).rg, fine = skinReadAt(skinNoise,at,1.1).rg;
vec2 inside = corrodedDepth(at+0.060*vec3(broad.x-0.5,0.0,broad.y-0.5)); // it does not run straight
float clear = 0.25*corrodedFace();
#ifdef SKIN_GLOWS
  clear += 0.06;
#endif
float film = inside.x+0.030*(small.x-0.5)-clear, bare = inside.y+0.085*(broad.y-0.5)+0.030*(small.y-0.5)-clear, soft = max(0.003,0.6*px);
vec3 inward = corrodedInward(film);
corrodedAcid = smoothstep(-soft,0.010+soft,film);
corrodedBare = smoothstep(-0.014-soft,0.018+soft,bare);
// Under the acid the surface is eaten: dark, rough, with raw flecks and small pits. It fades out at the edge.
float deep = smoothstep(0.004,0.050,bare);
vec3 ground = mix(vec3(0.036,0.021,0.011),vec3(0.112,0.067,0.032),smoothstep(0.38,0.66,0.4*fine.x+0.6*small.y));
ground = mix(ground,vec3(0.017,0.011,0.007),0.75*deep*smoothstep(0.48,0.58,small.x));
vec3 color = mix(own,own*0.42,0.75*smoothstep(-0.045,0.0,bare));
color = mix(color,ground,0.92*corrodedBare);
// The film lets that show through. It gathers at the lower lip of a tongue, and only there it is dense.
float flow = skinReadAt(skinNoise,at*vec3(1.0,0.30,1.0)+vec3(0.0,skinTime*0.030,0.0),0.34).r;
float edge = max(0.0,inward.y)*(1.0-smoothstep(0.004,0.026,film));
corrodedPool = corrodedAcid*smoothstep(0.55,1.0,corrodedEnd)*(0.45+0.55*edge);
float dense = 0.14+0.30*smoothstep(0.42,0.58,flow)+0.10*smoothstep(0.1,0.6,corrodedEnd)+0.44*corrodedPool;
corrodedSheen = corrodedAcid*smoothstep(0.50,0.60,flow)*(1.0-smoothstep(0.62,0.72,flow));
color = mix(color,color*vec3(0.84,0.88,0.36)+vec3(0.026,0.028,0.002),corrodedAcid);
color = mix(color,mix(vec3(0.200,0.188,0.028),vec3(0.310,0.375,0.056),smoothstep(0.25,0.95,corrodedPool)),dense*corrodedAcid);
vec2 uv = face.y > max(face.x,face.z) ? at.xz : face.x > face.z ? at.zy : at.xy;
vec2 fizz = max(corrodedFizz(uv,0.030),0.9*corrodedFizz(uv+0.37,0.019));
float near = (1.0-smoothstep(0.10,0.30,px/0.030))*smoothstep(0.002,0.012,film)*(0.12+0.88*corrodedPool);
corrodedFoam = fizz.x*near;
corrodedCrown = fizz.y*near;
diffuseColor.rgb = mix(color,vec3(0.400,0.430,0.150),0.55*corrodedFoam);
diffuseColor.a = mix(diffuseColor.a,1.0,0.9*max(corrodedBare,corrodedAcid));
sBump += corrodedAcid*(-(0.25+0.65*corrodedPool)*(1.0-smoothstep(0.004,0.024,film))*inward+0.35*(vec3(small.x,broad.y,small.y)-0.5))+corrodedBare*(1.0-0.6*corrodedAcid)*0.9*(vec3(fine.x,small.x,fine.y)-0.5);
`;
export const corrodedFilmShine = /* glsl */ `
float side = dot(sN-normalize(skinFace),skinSun);
outgoingLight *= 1.0+0.8*max(corrodedBare,corrodedAcid)*clamp(side,-0.6,0.9);
float rim = pow(1.0-max(0.0,dot(sV,sN)),3.0);
outgoingLight += sLit*(diffuseColor.rgb*(0.14*corrodedBare+0.10*corrodedPool)
  +corrodedAcid*((0.05+0.06*corrodedPool)*skinGlint(sN,20.0)+(0.25+0.50*corrodedPool)*skinGlint(sN,120.0)+0.05*rim+0.30*corrodedCrown)*vec3(0.95,1.0,0.72)
  +corrodedSheen*(0.012+0.050*max(0.0,dot(sN,skinSun)))*vec3(0.95,1.0,0.72));
`;
