// What a building charge does to the surface of a body, in two variants, and the threads and hairs that stand off it. See vfx/status/static.js.
// Hair-thin and straw yellow, and never at rest: the strong blue strikes belong to "shocked".

const staticShared = /* glsl */ `
uniform float static_charge; // 1 or 2, and between them while it grows
float staticThread, staticHaze, staticThere; // the threads, the soft light round them, and where the charge is
/** Fine threads that wander over the skin and twitch: the lines on which two drifting fields are equal, bent in sharp corners. x how far from such a line, y a random patchiness, z beads that run along it. */
vec3 staticField() {
  vec4 a = skinReadAt(skinNoise,skinAt+vec3(0.05,-0.07,0.04)*skinTime,0.075), b = skinReadAt(skinNoise,skinAt-vec3(0.06,0.04,-0.05)*skinTime,0.095);
  vec3 p = skinAt/skinScale;
  float twitch = floor(skinTime*12.0);
  vec3 bend = abs(fract(vec3(dot(p,vec3(13.0,17.0,-11.0))+4.0*a.g+0.2*skinTime,dot(p,vec3(-31.0,24.0,27.0))+3.0*b.r+0.37*twitch,dot(p,vec3(52.0,41.0,-47.0))+0.71*twitch))-0.5)-0.25;
  return vec3(a.r-b.g+dot(bend,vec3(0.17,0.08,0.03)),a.g-0.5,smoothstep(0.42,0.60,skinReadAt(skinNoise,skinAt+vec3(-0.21,0.32,0.26)*skinTime,0.13).r));
}
/** Draws them where the charge is. They never get thinner than a pixel, but weaker, or a small body would be covered with them. */
void staticDraw(vec3 field) {
  float pixel = max(length(fwidth(skinAt)),0.00001)/skinScale, far = abs(field.x)/max(fwidth(field.x),0.0001), w = max(0.0012/pixel,0.22);
  staticThread = (1.0-smoothstep(w,w+0.75,far))*(0.30+0.90*field.z)*staticThere/(1.0+pixel/0.016);
}
/** Not on the eyes. */
float staticClear() { return smoothstep(0.06,0.13,min(length(skinAt-skinEyeL),length(skinAt-skinEyeR))/skinScale); }
/** The skin in that light steps back, most of all a pale one, or nothing of this would show on it by day. */
vec3 staticUnder(vec3 own) { return mix(vec3(1.0),vec3(0.48,0.44,0.36),staticHaze*mix(0.45,0.95,smoothstep(0.08,0.35,dot(own,vec3(0.21,0.72,0.07))))); }
/** The colour of the body under this light: half white, or a red body would look as if it burned. */
vec3 staticPale(vec3 own) { return mix(own,vec3(dot(own,vec3(0.21,0.72,0.07))),0.60); }
vec3 staticLight(vec3 own) { return staticThread*vec3(1.45,1.36,0.52)+staticHaze*(staticPale(own)*vec3(0.70,0.62,0.16)+vec3(0.045,0.040,0.009)); }
`;

// ------------------------------------------------------------ A: crawling sparks
export const staticCrawlHead = /* glsl */ `
${staticShared}
uniform vec4 static_sparks[10]; // where the crackling places are, and how strong
float staticRim;
`;
export const staticCrawlColor = /* glsl */ `
vec3 field = staticField();
staticThere = staticHaze = 0.0;
for (int i = 0; i < 10; i++) {
  float far = length(skinAt-static_sparks[i].xyz)/skinScale;
  staticThere = max(staticThere,static_sparks[i].w*(1.0-smoothstep(0.05,0.27,far+0.55*field.y)));
  staticHaze = max(staticHaze,static_sparks[i].w*exp(-far*far*42.0));
}
float few = k_static*staticClear()*mix(0.80,1.0,static_charge-1.0);
staticThere *= few; staticHaze *= few;
staticDraw(field);
float crackle = skinReadAt(skinNoise,skinAt+floor(skinTime*11.0)*vec3(0.53,0.29,0.41),0.17).r;
staticRim = k_static*smoothstep(0.48,0.64,crackle)*smoothstep(-0.55,0.05,sUp)*mix(0.22,0.60,static_charge-1.0);
diffuseColor.rgb *= staticUnder(diffuseColor.rgb);
`;
export const staticCrawlShine = /* glsl */ `
vec3 glow = staticLight(diffuseColor.rgb)+pow(1.0-max(0.0,dot(sV,sN)),2.8)*staticRim*vec3(0.50,0.47,0.15);
#ifdef SKIN_GLOWS
  glow *= 0.25;
#endif
outgoingLight += glow;
`;

// ------------------------------------------------------------ B: motes of charge
export const staticMotesHead = /* glsl */ `
${staticShared}
uniform vec4 static_motes[2]; // place, how bright
uniform vec4 static_touch[2]; // where a thread from it lands, how bright that is now
`;
// The charge in the skin gathers under the motes and follows them.
export const staticMotesColor = /* glsl */ `
vec3 field = staticField();
staticThere = staticHaze = 0.0;
for (int i = 0; i < 2; i++) {
  float under = length(skinAt-static_motes[i].xyz)/skinScale+0.40*field.y, hit = length(skinAt-static_touch[i].xyz)/skinScale+0.40*field.y;
  staticThere = max(staticThere,max(static_motes[i].w*(1.0-smoothstep(0.20,0.48,under)),static_touch[i].w*(1.0-smoothstep(0.06,0.32,hit))));
  staticHaze = max(staticHaze,0.7*max(static_motes[i].w*(1.0-smoothstep(0.10,0.46,under)),static_touch[i].w*(1.0-smoothstep(0.0,0.30,hit))));
}
staticThere *= k_static*staticClear(); staticHaze *= k_static*staticClear();
staticDraw(field);
diffuseColor.rgb *= staticUnder(diffuseColor.rgb);
`;
export const staticMotesShine = /* glsl */ `
vec3 glow = staticLight(diffuseColor.rgb);
float light = 0.0;
for (int i = 0; i < 2; i++) {
  vec3 way = static_motes[i].xyz-skinAt;
  float far = length(way), q = far/(0.24*skinScale);
  light += static_motes[i].w*(0.25+0.75*max(0.0,dot(sOut,way/max(far,0.001))))/(1.0+q*q*q);
  way = static_touch[i].xyz-skinAt;
  light += 1.3*static_touch[i].w*exp(-dot(way,way)/(0.009*skinScale*skinScale));
}
#ifdef SKIN_GLOWS
  glow *= 0.25; light *= 0.2;
#endif
outgoingLight += k_static*light*(staticPale(diffuseColor.rgb)*vec3(1.05,0.98,0.45)+vec3(0.060,0.055,0.015))+glow;
`;

// ------------------------------------------------------------ the threads in the air
// Ribbons that turn to the camera. The shader itself lays them: jagged ones along a bow from one place to another, over a third.
const staticRibbons = /* glsl */ `
uniform float k_static, static_charge, seconds, size;
varying vec4 at; // across, how far along, how bright, 1 for a jagged thread and 0 for a hair
vec3 staticFrom, staticOver, staticTo;
float staticSeed, staticLast, staticJag;
vec3 staticChance(float n) { return fract(sin(vec3(12.99,78.23,37.72)*(n+1.0)+vec3(4.1,7.3,9.7)*staticSeed)*43758.55)-0.5; }
vec3 staticNode(float i) {
  i = clamp(i,0.0,staticLast);
  float u = i/staticLast, v = 1.0-u;
  return staticFrom*v*v+staticOver*2.0*u*v+staticTo*u*u+(u*v > 0.0001 ? staticJag*staticChance(i) : vec3(0.0));
}
/** Half of its width is in metres, but at least so many pixels. */
void staticPlace(vec3 here, vec3 before, vec3 after, float side, float wide, float pixels) {
  vec4 p = modelViewMatrix*vec4(here,1.0), a = modelViewMatrix*vec4(before,1.0), b = modelViewMatrix*vec4(after,1.0);
  vec2 come = p.xy/p.z-a.xy/a.z, go = b.xy/b.z-p.xy/p.z;
  if (dot(come,come) < 1e-12) come = go;
  if (dot(go,go) < 1e-12) go = come;
  if (dot(come,come) < 1e-12) come = go = vec2(0.0,1.0);
  come = normalize(come);
  vec2 way = come+normalize(go);
  way = dot(way,way) > 0.001 ? normalize(way) : come;
  float pixel = -2.0*p.z/(projectionMatrix[1][1]*900.0);
  p.xy += vec2(-way.y,way.x)*side*max(wide*size,pixels*pixel)/max(0.6,dot(way,come));
  p.xyz *= 1.0-0.05*size/length(p.xyz); // a little nearer, or it would sink into the skin where it touches
  gl_Position = projectionMatrix*p;
}
`;
export const staticThreadFragment = /* glsl */ `
varying vec4 at;
void main() {
  float d = abs(at.x), soft = fwidth(at.x), thin = mix(0.45,0.10,at.w);
  float core = 1.0-smoothstep(thin,thin+max(0.10,0.8*soft),d), halo = at.w*0.75*(1.0-d)*(1.0-d);
  float a = at.z*max(core,halo);
  if (a < 0.004) discard;
  vec3 c = mix(vec3(0.92,0.84,0.28),vec3(1.0,0.99,0.78),core*mix(0.75*(1.0-at.y),1.0,at.w));
  gl_FragColor = vec4(c*a,0.80*a);
}`;

// A: each crackling place has an arc and a fork of it that finds nothing to hold on to.
export const staticArcVertex = /* glsl */ `
uniform vec4 static_from[10], static_over[10], static_to[10]; // how bright · its shape · nothing
attribute vec2 more; // side, 1 for the fork
${staticRibbons}
void main() { // position: which arc, node, the last node
  int i = int(position.x+0.5);
  staticFrom = static_from[i].xyz; staticOver = static_over[i].xyz; staticTo = static_to[i].xyz;
  staticSeed = static_over[i].w; staticLast = 8.0; staticJag = 0.060*size;
  if (more.y > 0.5) {
    vec3 out_ = normalize(staticOver-0.5*(staticFrom+staticTo)), root = staticNode(3.0+floor(2.9*fract(staticSeed*0.37)));
    out_ = normalize(out_+1.3*staticChance(20.0));
    staticFrom = root; staticTo = root+out_*size*(0.09+0.10*fract(staticSeed*0.71)); staticOver = 0.5*(staticFrom+staticTo);
    staticLast = position.z; staticJag = 0.040*size; staticSeed += 5.0;
  }
  float n = position.y;
  staticPlace(staticNode(n),staticNode(n-1.0),staticNode(n+1.0),more.x,0.014,2.3);
  at = vec4(more.x,n/staticLast,k_static*static_from[i].w*mix(1.0,0.75-0.55*n/staticLast,more.y),1.0);
}`;

// B: hairs that stand off the body and lean towards the motes; the feelers of the motes; the threads that jump from them.
export const staticHairVertex = /* glsl */ `
uniform vec4 static_motes[2], static_touch[2], static_jump[2]; // the last: over which place the thread goes, how bright it is
attribute vec3 grows; // of a hair: which way. Of a thread: which mote, which feeler (or -1 for the one that jumps), the last node
attribute vec4 more; // side, how far along (or the node), two random numbers (the first is -1 for a thread)
${staticRibbons}
vec3 staticHairAt(float u) {
  float grown = mix(0.80,1.0,static_charge-1.0)*k_static*(0.6+0.8*more.w), shake = floor(seconds*15.0+more.z*9.0);
  vec3 pull = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    vec3 to = static_motes[i].xyz-position;
    float far = length(to)/size;
    pull += static_motes[i].w*to/max(far*size,0.001)/(1.0+far*far*8.0);
  }
  vec3 way = grows+1.7*pull*u+0.10*u*vec3(sin(shake*7.1+more.w*40.0),sin(shake*3.7+more.z*50.0),sin(shake*5.3+more.w*70.0));
  return position+normalize(way)*0.15*size*grown*u;
}
void main() {
  if (more.z < 0.0) {
    int i = int(grows.x+0.5);
    vec4 mote = static_motes[i];
    float beat = floor(seconds*14.0+0.37*grows.y+0.5*grows.x), n = more.y, bright = mote.w;
    staticFrom = mote.xyz; staticLast = grows.z; staticSeed = mod(beat*1.7+grows.y*3.1+grows.x*5.3,61.0);
    if (grows.y < 0.0) {
      staticTo = static_touch[i].xyz; staticOver = static_jump[i].xyz; staticJag = 0.075*size;
      bright = static_jump[i].w;
    } else {
      float turn = (grows.y+0.9*(staticChance(30.0).x+0.5))*1.571+beat*0.4, up = 1.5*staticChance(31.0).x;
      staticTo = staticFrom+size*(0.10+0.10*(staticChance(32.0).x+0.5))*vec3(cos(turn)*sqrt(1.0-up*up),up,sin(turn)*sqrt(1.0-up*up));
      staticOver = 0.5*(staticFrom+staticTo); staticJag = 0.050*size;
      bright *= 1.0-0.75*n/staticLast;
    }
    staticPlace(staticNode(n),staticNode(n-1.0),staticNode(n+1.0),more.x,0.014,2.3);
    at = vec4(more.x,n/staticLast,k_static*bright,1.0);
    return;
  }
  float near = 0.0, many = mix(0.52,1.0,static_charge-1.0);
  for (int i = 0; i < 2; i++) near = max(near,static_motes[i].w*(1.0-smoothstep(0.15,0.60,length(static_motes[i].xyz-position)/size)));
  staticPlace(staticHairAt(more.y),staticHairAt(more.y-0.1),staticHairAt(more.y+0.1),more.x,0.0040*(1.0-0.6*more.y),0.75);
  at = vec4(more.x,more.y,k_static*step(more.z,many)*(1.0-smoothstep(0.40,1.0,more.y))*mix(0.62,1.0,near),0.0);
}`;
