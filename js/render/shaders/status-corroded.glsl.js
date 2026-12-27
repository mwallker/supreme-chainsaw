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
float corrodedAcid, corrodedPool, corrodedBare, corrodedFoam, corrodedCrown, corrodedEnd;
vec3 corrodedLean;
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
`;
export const corrodedFilmColor = /* glsl */ `
vec3 at = skinAt/skinScale, own = diffuseColor.rgb;
float px = length(fwidth(at));
vec2 broad = skinReadAt(skinNoise,at,0.13).rg, small = skinReadAt(skinNoise,at,0.42).rg;
vec2 inside = corrodedDepth(at+0.050*vec3(broad.x-0.5,0.0,broad.y-0.5)); // it does not run straight
float clear = 0.25*corrodedFace();
#ifdef SKIN_GLOWS
  clear += 0.06;
#endif
// The surface is eaten into bowls that cut into each other. At the edge of the damage only the deepest of them have broken through.
vec2 eaten = skinSheet(at,EATEN);
vec3 floorLean = skinLean;
float hollow = 1.0-smoothstep(0.18,0.60,eaten.x), film = inside.x+0.016*(small.x-0.5)-clear, bare = inside.y+0.060*(broad.y-0.5)-clear;
float gnawed = bare+0.050*(hollow-0.35)+0.040*(0.5-eaten.y), soft = max(0.002,0.7*px);
vec3 inward = corrodedInward(film);
corrodedAcid = smoothstep(-soft,0.003+soft,film);
corrodedBare = smoothstep(-soft,0.004+soft,gnawed);
// Rust in the open, nearly black in the bowls, raw and pale on the lips between them.
vec3 ground = mix(vec3(0.016,0.009,0.006),vec3(0.165,0.066,0.022),smoothstep(0.15,0.70,0.65*eaten.x+0.35*eaten.y));
ground = mix(ground,vec3(0.330,0.225,0.130),smoothstep(0.62,0.90,eaten.x)*(0.35+0.65*smoothstep(0.35,0.60,small.y)));
ground *= sheetLight(skinFace,1.5*floorLean,skinSun);
vec3 color = mix(own,own*vec3(0.50,0.40,0.28),0.85*smoothstep(-0.040,0.0,gnawed));
color = mix(color,ground,corrodedBare);
// The acid is a clear, thick liquid: the floor shows through it, sour green, and it gathers in a heavy lip at its lower end.
float body = smoothstep(0.0,0.030,film), lip = corrodedAcid*(1.0-smoothstep(0.003,0.016,film))*smoothstep(-0.25,0.75,inward.y);
float flow = skinReadAt(skinNoise,at*vec3(1.0,0.22,1.0)+vec3(0.0,skinTime*0.030,0.0),0.30).r;
corrodedPool = corrodedAcid*max(smoothstep(0.55,1.0,corrodedEnd)*(0.4+0.6*body),0.85*lip);
vec3 liquid = color*vec3(0.62,0.78,0.14)+mix(vec3(0.018,0.026,0.001),vec3(0.150,0.200,0.010),clamp(0.70*corrodedPool+0.16*body+0.50*(flow-0.42),0.0,1.0));
color = mix(color,liquid,corrodedAcid);
color *= 1.0-0.45*(1.0-corrodedAcid)*smoothstep(-0.014,0.0,film); // it throws a thin shadow
// Froth floats where it is thickest, and is carried down with it.
vec2 froth = skinSheet(at+vec3(0.0,skinTime*0.016,0.0),FROTH);
float foam = corrodedAcid*smoothstep(0.57,0.68,0.42*corrodedPool+0.55*small.x+0.18*broad.y+0.14*(froth.x-0.5));
corrodedFoam = foam;
corrodedCrown = foam*smoothstep(0.80,0.95,froth.y);
vec3 bubbles = mix(vec3(0.040,0.052,0.003),vec3(0.290,0.340,0.062),smoothstep(0.10,0.62,froth.y))*sheetLight(skinFace,1.4*skinLean,skinSun);
diffuseColor.rgb = mix(color,bubbles,0.88*foam);
diffuseColor.a = mix(diffuseColor.a,1.0,0.9*max(corrodedBare,corrodedAcid));
// The liquid bulges between its edges, and lies smooth over the rough floor.
corrodedLean = mix(corrodedBare*1.2*floorLean,-1.15*(1.0-smoothstep(0.002,0.022,film))*inward+0.22*(vec3(small.x,broad.y,small.y)-0.5)+0.25*floorLean,corrodedAcid*(1.0-foam))+foam*1.3*skinLean;
sBump += corrodedLean;
`;
export const corrodedFilmShine = /* glsl */ `
float rim = pow(1.0-max(0.0,dot(sV,sN)),3.0), wet = corrodedAcid*(1.0-0.7*corrodedFoam), sky = pow(max(0.0,dot(sN,normalize(sV+vec3(0.0,1.1,0.0)))),22.0);
outgoingLight += sLit*(diffuseColor.rgb*(0.20*corrodedBare+0.22*corrodedAcid)
  +wet*(0.10*skinGlint(sN,16.0)+1.05*skinGlint(sN,90.0)+0.26*sky+0.10*rim)*vec3(0.95,1.0,0.74)
  +0.42*corrodedCrown*vec3(0.95,1.0,0.72));
`;
