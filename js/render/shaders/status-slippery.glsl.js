// The slick film of a slippery body: on the ground below it, and on its feet and legs. See vfx/status/slippery.js.
// It is pale and cold as on ice, or dark with a violet sheen as on oil: slippery_oil goes from the one to the other.
// All lengths are in metres of a body of the size of a man: they are divided by slippery_size.

/** What the ground and the body share: the light that lies on the film. The body mirrors the same light, so both have to agree on it. */
const slipperyLight = /* glsl */ `
uniform vec4 slippery_pool; // middle of the film, its radius, a random number
uniform vec2 slippery_turn; // cosine and sine of the way the body faces
uniform float slippery_oil, slippery_size;
/** The noise without the straight edges that it shows when it is drawn large. */
vec2 slipperySoft(sampler2D map, vec2 p) {
  vec2 size = vec2(textureSize(map,0)), q = p*size-0.5, f = fract(q);
  return texture2D(map,(floor(q)+f*f*(3.0-2.0*f)+0.5)/size).rg;
}
/** Broad sheets of sky on the film. They drift slowly. */
float slipperySheets(sampler2D map, vec2 g, float t) {
  vec2 p = g*0.030+slippery_pool.w*vec2(3.7,5.3);
  return 0.70*slipperySoft(map,p+vec2(0.0,t*0.0011)).r+0.30*slipperySoft(map,p*2.7-vec2(t*0.0016,0.0)).g;
}
/** The outline of a puddle, or of the hem of the film on a body: three slow waves. */
float slipperyWaves(float a) { float r = slippery_pool.w*40.0; return 0.50*sin(2.0*a+r)+0.32*sin(3.0*a+r*1.7)+0.18*sin(7.0*a+r*2.3); }
/** One soft bar of light wanders over the film, then there is a pause. */
float slipperySweep(vec2 g, float t) {
  float u = fract(t*0.24+slippery_pool.w), a = 0.6+slippery_pool.w*6.0;
  float off = dot(g,vec2(cos(a),sin(a)))+0.10*g.x*g.y/0.3-mix(-1.15,1.15,smoothstep(0.0,0.78,u))*slippery_pool.z;
  return exp(-off*off/0.0150);
}
`;

// ------------------------------------------------------------ on the ground
const slipperyGround = slipperyLight + /* glsl */ `
uniform sampler2D noiseMap;
uniform float daylight, seconds, grow;
uniform vec3 sun, slippery_leg, slippery_robe;
uniform vec4 slippery_feet[4]; // place, thickness, height
uniform int slippery_count; // how many there are; a shader for each number would have to be compiled when it is first needed
uniform vec2 slippery_shift; // how far the feet have slipped from there
uniform vec4 slippery_trunk; // thickness to the side and to the front, from where and to where it reaches
varying vec3 ground, look; // both in the frame of the body
/** The film is drawn a little nearer than it is, to lie over the short grass. Here it goes behind the feet again. */
float slipperyBehind(vec2 p, vec3 v) {
  float free = 1.0;
  vec2 way = v.xz+vec2(1e-5);
  for (int i = 0; i < 4; i++) {
    if (i >= slippery_count) break;
    vec2 to = slippery_feet[i].xy+slippery_shift-p;
    if (slippery_count > 1) { // legs are square
      vec2 half_ = abs(0.73*slippery_feet[i].z/way), mid = to/way, near = mid-half_, far = mid+half_;
      float s0 = max(near.x,near.y), s1 = min(far.x,far.y);
      free *= 1.0-step(s0,s1)*smoothstep(0.0,0.02*slippery_size,s1*v.y)*step(s0*v.y,slippery_feet[i].w);
    } else {
      float s = dot(to,way)/dot(way,way), up = s*v.y, off = length(to-way*s)/slippery_feet[i].z;
      free *= 1.0-(1.0-smoothstep(0.85,1.0,off))*smoothstep(0.0,0.03*slippery_size,up)*step(up,slippery_feet[i].w);
    }
  }
  return free;
}
/** What the film mirrors of the body: rgb and how much of it. */
vec4 slipperyMirror(vec2 p, vec3 v) {
  vec2 go = -v.xz/max(0.15,v.y), to = (slippery_pool.xy-p)/slippery_trunk.xy, by = go/slippery_trunk.xy; // go is for each metre up
  float s = dot(to,by)/max(0.0001,dot(by,by)), robe = (1.0-smoothstep(0.70,1.0,length(to-by*s)))*smoothstep(slippery_trunk.z-0.03,slippery_trunk.z+0.03,s)*(1.0-smoothstep(slippery_trunk.w*0.7,slippery_trunk.w,s)), leg = 0.0;
  for (int i = 0; i < 4; i++) {
    if (i >= slippery_count) break;
    to = slippery_feet[i].xy-p;
    s = dot(to,go)/max(0.0001,dot(go,go));
    leg = max(leg,(1.0-smoothstep(0.55,1.0,length(to-go*s)/slippery_feet[i].z))*step(0.0,s)*(1.0-smoothstep(slippery_feet[i].w*0.95,slippery_feet[i].w*1.15,s)));
  }
  return vec4(mix(slippery_robe,slippery_leg,leg/max(0.001,leg+robe)),max(leg,robe));
}
vec3 slipperyNight() { return mix(vec3(0.07,0.10,0.18),vec3(1.0),daylight); }
/** Lays a thin layer over what is there. Colours are multiplied by their cover until the end. */
void slipperyLay(inout vec4 film, vec3 c, float cover) { film = mix(film,vec4(c,1.0),cover); }
`;
const slipperyNearer = /* glsl */ `
vec4 slipperyPlace(vec3 w, float nearer) {
  vec4 v = viewMatrix*vec4(w,1.0), at = projectionMatrix*v, by = projectionMatrix*vec4(v.xyz*(1.0-nearer/length(v.xyz)),1.0);
  at.z = by.z/by.w*at.w;
  return at;
}
void slipperyFrame(vec3 w, out vec3 ground, out vec3 look) {
  mat3 back = transpose(mat3(modelMatrix));
  float size = dot(modelMatrix[0].xyz,modelMatrix[0].xyz);
  ground = back*(w-modelMatrix[3].xyz)/size;
  look = back*(cameraPosition-w);
}
`;

// A: a pool of film under the feet
export const slipperyFilmVertex = slipperyNearer + /* glsl */ `
uniform vec4 slippery_pool;
uniform vec2 slippery_slope;
uniform float slippery_size;
varying vec3 ground, look;
void main() {
  vec2 p = slippery_pool.xy+position.xy*2.6*slippery_pool.z*slippery_size;
  vec4 w = modelMatrix*vec4(p.x,dot(p,slippery_slope)+0.025,p.y,1.0);
  slipperyFrame(w.xyz,ground,look);
  gl_Position = slipperyPlace(w.xyz,0.16*slippery_size);
}`;
export const slipperyFilmFragment = slipperyGround + /* glsl */ `
uniform vec2 slippery_flow; // where the body goes, m/s
void main() {
  vec3 v = normalize(look);
  vec2 g = (ground.xz-slippery_pool.xy)/slippery_size, flow = slippery_flow/slippery_size;
  float pace = length(flow), run = min(1.0,pace);
  // It is drawn out behind a body that walks, and thinner there.
  vec2 way = pace > 0.01 ? flow/pace : vec2(0.0,1.0);
  float along = dot(g,way), across = dot(g,vec2(-way.y,way.x));
  vec2 q = vec2(across*(1.0+0.5*run),(along+0.14*run)*(1.0-0.16*run));
  // It has no rim. It thins out unevenly into damp ground, and the ground shows through all of it.
  float broad = slipperySoft(noiseMap,g*0.038+slippery_pool.w*7.0).r-0.5, fine = slipperySoft(noiseMap,g*0.130-slippery_pool.w*5.0).g-0.5;
  float inner = slippery_pool.z*(0.35+0.65*grow)*(1.0-0.30*run)*(1.08+0.18*slipperyWaves(atan(g.y,g.x)))-length(q)+0.22*broad, depth = inner+0.10*fine;
  float damp = smoothstep(0.0,0.13,depth)*smoothstep(0.0,0.3,grow), wet = smoothstep(0.03,0.19,depth+0.06*fine);
  if (damp < 0.01) discard;
  float wave = slipperySheets(noiseMap,g*2.2,seconds*2.0)-0.5;
  // Reflections on a wet floor are drawn out towards the one who looks.
  vec2 to = normalize(v.xz+0.0001), side = vec2(-to.y,to.x);
  float sky = slipperySheets(noiseMap,(side*dot(g,side)+to*dot(g,to)*0.40)*1.4,seconds)-0.10*dot(g,to), sheet = wet*smoothstep(0.34,0.78,sky), sweep = wet*slipperySweep(g,seconds)*(0.55+0.8*sky);
  vec4 body = slipperyMirror(ground.xz+wave*0.13*slippery_size,v);
  // Short pieces of a fine line, where the edge happens to catch the light.
  float line = (1.0-smoothstep(0.004,0.012+fwidth(depth),abs(inner-0.075)))*smoothstep(0.54,0.66,slipperySoft(noiseMap,g*0.120+slippery_pool.w*3.0).g);
  vec4 film = vec4(0.0);
  slipperyLay(film,mix(vec3(0.13,0.165,0.185),vec3(0.045,0.033,0.050),slippery_oil),damp*mix(0.32,0.80,slippery_oil));
  slipperyLay(film,mix(vec3(0.52,0.62,0.68),vec3(0.20,0.185,0.27),slippery_oil),0.34*sheet*(1.0-0.7*body.a));
  slipperyLay(film,body.rgb*mix(vec3(0.72,0.78,0.86),vec3(0.42,0.34,0.44),slippery_oil),0.58*wet*body.a);
  slipperyLay(film,mix(vec3(0.70,0.79,0.84),vec3(0.42,0.40,0.54),slippery_oil),min(0.5,0.38*sweep+0.24*line));
  gl_FragColor = vec4(film.rgb/max(0.001,film.a)*slipperyNight(),film.a*slipperyBehind(ground.xz,v));
}`;

// B: smears that the feet leave where they slip, and behind a body that walks
export const slipperySkidVertex = slipperyNearer + /* glsl */ `
uniform vec2 slippery_marks[4]; // where feet slip
uniform int slippery_count;
uniform vec4 slippery_way[NODES]; // the last places of the body in the world, and how far it had come there
uniform vec3 slippery_path; // half the length of a smear, cosine and sine of its turn
uniform vec2 slippery_slope;
uniform float slippery_size, slippery_apart, slippery_run, slippery_wide;
attribute vec2 more;
varying vec3 ground, look, smear; // smear: across, along in metres, how strong
vec2 slipperyPath(float s) {
  vec2 p = slippery_path.x*vec2(0.24*sin(3.14159*s),s);
  return vec2(p.x*slippery_path.y+p.y*slippery_path.z,p.y*slippery_path.y-p.x*slippery_path.z);
}
void main() {
  vec3 w;
  if (more.y < 0.5) { // under a foot
    float s = position.x;
    vec2 way = normalize(slipperyPath(s+0.02)-slipperyPath(s-0.02)), p = slippery_marks[int(position.z+0.5)]+slipperyPath(s);
    // One foot has come from behind and the other from the front, so that their smears do not lie side by side.
    float at = slippery_count == 1 || mod(position.z,2.0) > 0.5 ? -s : s;
    p += vec2(way.y,-way.x)*position.y*slippery_wide*(0.55+0.45*smoothstep(-0.9,0.1,at));
    w = (modelMatrix*vec4(p.x,dot(p,slippery_slope)+0.025,p.y,1.0)).xyz;
    smear = vec3(position.y,s*slippery_path.x/slippery_size+position.z*3.7,(1.0-slippery_run)*pow(smoothstep(-1.0,0.12,at),1.4)*(1.0-smoothstep(0.24,0.52,at)));
  } else { // behind the body
    int i = int(position.x+0.5);
    vec4 here = slippery_way[i];
    vec2 way = slippery_way[max(0,i-1)].xz-slippery_way[min(NODES-1,i+1)].xz;
    way = dot(way,way) > 1e-6 ? normalize(way) : vec2(0.0,1.0);
    float far = here.w/slippery_size, swing = far*7.0+position.z*0.8, pulse = fract(far*0.83+position.z*0.25);
    vec2 p = vec2(way.y,-way.x)*(position.z*slippery_apart+slippery_size*(0.055*sin(swing)+position.y*0.085*(0.55+0.45*smoothstep(0.1,0.5,pulse))));
    w = vec3(here.x+p.x,here.y+0.03,here.z+p.y);
    smear = vec3(position.y,far,slippery_run*smoothstep(0.05,0.60,pulse)*(1.0-smoothstep(0.66,0.80,pulse))*(1.0-smoothstep(0.45,1.0,position.x/float(NODES-1))));
  }
  slipperyFrame(w,ground,look);
  gl_Position = slipperyPlace(w,0.16*slippery_size);
}`;
export const slipperySkidFragment = slipperyGround + /* glsl */ `
uniform float slippery_wide; // half the width of a smear
varying vec3 smear;
void main() {
  vec3 v = normalize(look);
  // Wiped by a sole: soft at the sides, dense where the foot stopped, and faintly streaked along its way.
  vec2 r = slippery_pool.w*vec2(3.1,7.7);
  float broad = min(0.12,slippery_wide/slippery_size), rough = slipperySoft(noiseMap,vec2(smear.x*0.35*broad,smear.y*0.050)+r).r-0.5, streak = slipperySoft(noiseMap,vec2(smear.x*0.42*broad,smear.y*0.016)+r.yx).g-0.5;
  float side = 1.0-smoothstep(0.15,1.0,abs(smear.x)+0.45*rough), film_ = side*clamp(smear.z*grow*(1.12+1.0*rough+0.30*streak),0.0,1.0);
  if (film_ < 0.01) discard;
  float at = (fract(smear.y*0.8-seconds*0.25)-0.5)/0.20, glide = exp(-at*at);
  vec4 film = vec4(0.0);
  slipperyLay(film,mix(vec3(0.13,0.165,0.185),vec3(0.045,0.033,0.050),slippery_oil),film_*mix(0.34,0.84,slippery_oil));
  slipperyLay(film,mix(vec3(0.60,0.70,0.76),vec3(0.27,0.25,0.36),slippery_oil),film_*clamp(0.40+0.34*streak+0.12*glide,0.0,0.55));
  gl_FragColor = vec4(film.rgb/max(0.001,film.a)*slipperyNight(),film.a*slipperyBehind(ground.xz,v));
}`;

// ------------------------------------------------------------ on the body
const slipperyBody = slipperyLight + /* glsl */ `
uniform vec2 slippery_top; // how high the film climbs, and how far from the middle: hands and weapons stay dry
float slipperyCoat;
float slipperyDry() { return smoothstep(1.02,1.10,length(skinAt.xz-slippery_pool.xy)/slippery_top.y); }
vec2 slipperyTurned(vec2 w) { return vec2(w.x*slippery_turn.x-w.y*slippery_turn.y,w.x*slippery_turn.y+w.y*slippery_turn.x); }
/** The film below, as this place mirrors it: how much of it, and where. */
vec3 slipperySeen(vec3 v, vec3 n) {
  vec3 r = reflect(-v,n);
  float down = max(0.05,-r.y);
  vec2 g = (skinAt.xz+slipperyTurned(r.xz)*skinAt.y/down-slippery_pool.xy)/slippery_size;
  return vec3(g,smoothstep(0.02,0.30,-r.y));
}
vec3 slipperySoaked(vec3 own, float wet) {
  float luma = dot(own,vec3(0.2126,0.7152,0.0722));
  vec3 cold = mix(own*vec3(0.44,0.50,0.58),vec3(0.05,0.10,0.15)*(0.2+1.4*luma),0.22), dark = own*vec3(0.24,0.18,0.20)+vec3(0.004,0.002,0.005);
  return mix(own,mix(cold,dark,slippery_oil),wet);
}
`;
// A: the feet and the hem are glazed
export const slipperyGlazeHead = slipperyBody;
export const slipperyGlazeColor = /* glsl */ `
vec2 from = skinAt.xz-slippery_pool.xy;
float under = (slippery_top.x*k_slippery*1.1-skinAt.y)/skinScale+0.075*slipperyWaves(atan(from.y,from.x)+1.0);
slipperyCoat = smoothstep(0.0,0.10,under)*smoothstep(0.0,0.1,k_slippery)*(1.0-slipperyDry());
#ifdef SKIN_GLOWS
  slipperyCoat *= 0.3;
#endif
diffuseColor.rgb = slipperySoaked(diffuseColor.rgb,slipperyCoat*0.85);
vec2 fold = slipperySoft(skinNoise,vec2(from.x+from.y,skinAt.y*0.4)*0.05/skinScale);
sBump += 0.35*slipperyCoat*(vec3(fold.x,0.5,fold.y)-0.5);
`;
export const slipperyGlazeShine = /* glsl */ `
if (slipperyCoat > 0.002) {
  vec3 seen = slipperySeen(sV,sN);
  float there = seen.z*(1.0-smoothstep(slippery_pool.z*0.75,slippery_pool.z*1.35,length(seen.xy)));
  float sky = slipperySheets(skinNoise,seen.xy*2.2,skinTime), sweep = slipperySweep(seen.xy,skinTime);
  // Long thin strokes of light, as on wet leather.
  float gloss = smoothstep(0.58,0.70,skinReadAt(skinNoise,skinAt*vec3(1.0,0.14,1.0),0.17/skinScale).g), rim = pow(1.0-max(0.0,dot(sV,sN)),3.0);
  vec3 pale = mix(vec3(0.36,0.47,0.55),vec3(0.085,0.075,0.135),slippery_oil);
  gloss *= 1.0-smoothstep(0.0,0.4,-normalize(skinOut).y);
  vec3 light = pale*(there*(0.04+0.05*smoothstep(0.36,0.74,sky)+0.05*sweep)+0.06*gloss+0.12*rim)+diffuseColor.rgb*(0.10+0.16*there*sweep+0.20*gloss);
  light += skinGlint(sN,70.0)*mix(vec3(0.22,0.25,0.27),vec3(0.24,0.22,0.29),slippery_oil);
  #ifdef SKIN_GLOWS
    light *= 0.3;
  #endif
  outgoingLight += slipperyCoat*light*sLit;
}
`;
// B: what the feet throw up clings to the legs in tongues, wide below and thin above
export const slipperyStreakHead = slipperyBody + /* glsl */ `
uniform vec4 slippery_stand[4]; // the feet: place, thickness, how high it is thrown there
uniform vec4 slippery_hem; // what is above the legs: where it begins, its thickness, how high it is thrown there, how heavily
float slipperyStroke, slipperySole;
float slipperyHash(float a, float b) { return fract(sin(a*127.1+b*311.7+slippery_pool.w*917.0)*43758.5453); }
/** How deep a place lies inside the splash, in metres; how far across a tongue of it, and how high up. Legs have tongues of their own, and so has the hem above them. */
vec3 slipperyTongue(float k) {
  vec2 to = skinAt.xz-slippery_pool.xy;
  float near = 1e3, foot = 5.0, low = slippery_hem.x, r = slippery_hem.y, tall = slippery_hem.z;
  if (skinAt.y < low) for (int i = 0; i < 4; i++) {
    vec2 d = skinAt.xz-slippery_stand[i].xy;
    float off = length(d)-slippery_stand[i].z;
    if (off < near) { near = off; to = d; foot = float(i); low = 0.0; r = slippery_stand[i].z; tall = slippery_stand[i].w; }
  }
  float many = clamp(floor(6.28318*r/skinScale/0.15+0.5),4.0,12.0), turn = (atan(to.y,to.x)/6.28318+0.5)*many, cell = floor(turn), around = max(length(to),0.6*r)*6.28318/many;
  // They stand on a low rim, run into each other below, and are round and a little thicker at the top, like the fingers of a splash.
  float y = max(0.0,skinAt.y-low), rim = (foot < 4.0 ? 0.13 : 0.045*slippery_hem.w)*skinScale*(1.0+0.35*sin(turn*2.9+foot))*k-y;
  vec3 best = vec3(rim,0.0,0.0);
  for (float i = -1.0; i < 2.0; i++) {
    float id = mod(cell+i,many)+foot*13.0, chance = slipperyHash(id,1.0), wide = min(0.36*around,skinScale*mix(0.020,0.044,slipperyHash(id,4.0))*(foot < 4.0 ? 1.0 : 0.4+0.6*slippery_hem.w));
    float high = max(wide,tall*mix(0.28,1.0,chance)*k), u = y/high;
    float x = (turn-cell-i-0.5-0.6*(slipperyHash(id,2.0)-0.5))*around+0.05*skinScale*u*u*(slipperyHash(id,3.0)-0.30);
    float deep = wide*(0.62+0.38*smoothstep(0.45,0.95,u)+0.5*(1.0-smoothstep(0.0,0.35,u)))-length(vec2(x,max(0.0,y-high+wide)));
    float join = max(0.0,0.040*skinScale-abs(best.x-deep))/(0.040*skinScale);
    if (deep > best.x) best = vec3(deep,x/wide,u);
    best.x += join*join*0.010*skinScale;
  }
  return best;
}
`;
export const slipperyStreakColor = /* glsl */ `
vec3 tongue = slipperyTongue(k_slippery);
slipperyCoat = smoothstep(0.0,0.007*skinScale,tongue.x)*smoothstep(0.0,0.1,k_slippery)*(1.0-smoothstep(0.5,0.8,sUp))*(1.0-slipperyDry());
// A thin light runs up one side of each, brightest in its thick end.
slipperyStroke = slipperyCoat*(1.0-smoothstep(0.05,0.36,abs(tongue.y-0.28)))*smoothstep(0.15,0.55,tongue.z)*(1.0-smoothstep(0.90,0.97,tongue.z))*(0.35+0.65*smoothstep(0.60,0.85,tongue.z));
slipperySole = (1.0-smoothstep(0.012,0.055,skinAt.y/skinScale))*k_slippery;
#ifdef SKIN_GLOWS
  slipperyCoat *= 0.3; slipperyStroke *= 0.3;
#endif
diffuseColor.rgb = slipperySoaked(diffuseColor.rgb,max(slipperyCoat,0.6*slipperySole));
`;
export const slipperyStreakShine = /* glsl */ `
if (slipperyCoat+slipperySole > 0.002) {
  vec3 seen = slipperySeen(sV,sN);
  float sky = slipperySheets(skinNoise,seen.xy*2.2,skinTime), rim = pow(1.0-max(0.0,dot(sV,sN)),3.0);
  float flow = slipperySoft(skinNoise,vec2(skinAt.x+skinAt.z,skinAt.y*0.6+skinTime*0.03)*0.09/skinScale).r;
  vec3 pale = mix(vec3(0.40,0.51,0.58),vec3(0.090,0.078,0.140),slippery_oil);
  vec3 light = (pale+diffuseColor.rgb)*((0.26+0.28*slippery_hem.w)*slipperyStroke*smoothstep(0.24,0.50,flow)+0.035+0.12*rim)+skinGlint(sN,60.0)*0.3*pale;
  #ifdef SKIN_GLOWS
    light *= 0.3;
  #endif
  outgoingLight += (slipperyCoat*light+slipperySole*pale*(1.0-rim)*(0.08+0.24*smoothstep(0.42,0.66,sky)))*sLit;
}
`;
