// What lightning does to the surface of a shocked body: the light of the arcs that jump over it, and the fine branching marks that glow after them.
// See vfx/status/shocked.js, which sets the places of the arcs and how bright they are at the moment.

const shockedShared = /* glsl */ `
uniform float shocked_flash, shocked_after, shocked_fresh; // the last is what the marks cool with, without the rest that stays in the pause
uniform vec3 shocked_shift;
uniform vec4 shocked_spark; // the small arc of the pause: place, how bright
vec3 shockedOut, shockedWarp;
float shockedMark, shockedBruise, shockedCharge, shockedHaze, shockedRim;
/** The light that an arc from a to b throws on this place: x close to it, y its wide weak fringe. Only what faces the arc gets much of it. */
vec2 shockedLight(vec3 a, vec3 b) {
  vec3 ab = b-a, to = a+ab*clamp(dot(skinAt-a,ab)/max(dot(ab,ab),0.0001),0.0,1.0)-skinAt;
  float far = length(to), q = far/(0.23*skinScale);
  float face = 0.20+0.80*max(0.0,dot(shockedOut,to/max(far,0.001)));
  return vec2(exp(-1.1*q*q),exp(-1.05*q))*face;
}
/** To be called first. The warp keeps branches from running straight for long. Read it before any other map: as an argument of skinReadAt() it makes that read the wrong texture (seen in Chrome on Windows). */
void shockedBegin(vec3 way) {
  shockedOut = way;
  shockedWarp = 0.08*(vec3(skinRead(skinNoise,0.13).rg,skinRead(skinNoise,0.21).r)-0.5);
}
/** Thin branches, like those that lightning leaves on skin. They thin out while they cool. */
float shockedBranch(vec3 p, float hot) {
  p += shockedWarp;
  float wide = skinReadAt(skinCracks,p,0.21).r, fine = skinReadAt(skinCracks,p+1.7,0.50).r, edge = mix(0.36,0.14,hot);
  return max(smoothstep(edge,edge+0.24,wide),0.7*smoothstep(edge+0.08,edge+0.34,fine));
}
/** The weak charge that stays on the skin between two strikes: light crawls along a few branches and flickers, and the edges are cold. Not on the eyes. Returns the cold tone under it. */
vec3 shockedLinger(float zone, vec3 p) {
  zone *= smoothstep(0.08,0.17,min(length(skinAt-skinEyeL),length(skinAt-skinEyeR))/skinScale)*k_shocked;
  float crawl = skinReadAt(skinNoise,skinAt+vec3(0.06,-0.10,0.05)*skinTime,0.055).g, there = zone*smoothstep(0.42,0.58,crawl);
  p += shockedWarp+2.3;
  float wide = skinReadAt(skinCracks,p,0.30).r, fine = skinReadAt(skinCracks,p+1.1,0.62).r;
  float blink = 0.74+0.26*sin(skinTime*29.0+crawl*14.0)*sin(skinTime*11.7);
  shockedCharge = there*blink*max(smoothstep(0.12,0.40,wide),0.85*smoothstep(0.14,0.44,fine));
  shockedHaze = there*blink;
  shockedRim = zone*(0.55+0.45*smoothstep(0.35,0.65,crawl))*(0.6+0.4*blink);
  return mix(vec3(1.0),vec3(0.42,0.58,0.98),0.40*there);
}
/** quiet is 1 in the pause and less while an arc burns, which outshines all this. */
vec3 shockedGlow(vec3 toEye, vec3 n, float quiet) {
  float rim = pow(1.0-max(0.0,dot(toEye,n)),2.3);
  return quiet*(shockedCharge*vec3(0.20,0.40,1.05)+shockedHaze*vec3(0.008,0.030,0.105)*mix(0.35,1.0,skinDay)+rim*shockedRim*vec3(0.30,0.54,1.10)*mix(0.30,0.85,skinDay));
}
/** The colour of the body under the light of an arc: half white, or a red body would turn pink. */
vec3 shockedUnder(vec3 own) { return mix(own,vec3(dot(own,vec3(0.21,0.72,0.07))),0.65); }
/** From violet, nearly cold, to blue and white. */
vec3 shockedHeat(float hot) { return mix(vec3(0.20,0.30,1.20),vec3(0.42,0.66,1.35),smoothstep(0.30,1.0,hot))*sqrt(hot); }
`;

export const shockedOverHead = /* glsl */ `
uniform vec3 shocked_path[4];
uniform vec4 shocked_side;
${shockedShared}`;
// Round the places where the arc touched, the body looks darker and colder for a moment, so that the marks show by day too.
export const shockedOverColor = /* glsl */ `
shockedBegin(sOut);
float ragged = skinRead(skinNoise,0.16).r-0.5, spread = (0.24+0.20*shocked_after)*skinScale;
float far = min(length(skinAt-shocked_path[0]),length(skinAt-shocked_path[3]));
far = min(far,length(skinAt-shocked_side.xyz)+0.15*spread);
shockedBruise = (1.0-smoothstep(0.25*spread,spread,far+0.30*skinScale*ragged))*k_shocked;
shockedMark = shockedBranch(skinAt+shocked_shift,shocked_after)*shockedBruise;
diffuseColor.rgb *= mix(vec3(1.0),vec3(0.40,0.45,0.68),0.45*shockedBruise*shocked_fresh);
diffuseColor.rgb *= shockedLinger(smoothstep(0.32,0.56,sHigh),skinAt);
`;
export const shockedOverShine = /* glsl */ `
vec2 light = shockedLight(shocked_path[0],shocked_path[1]);
light = max(light,shockedLight(shocked_path[1],shocked_path[2]));
light = max(light,shockedLight(shocked_path[2],shocked_path[3]));
light = max(light,shocked_side.w*shockedLight(shocked_side.xyz,shocked_side.xyz+0.001));
light *= shocked_flash*k_shocked;
light = max(light,shocked_spark.w*shockedLight(shocked_spark.xyz,shocked_spark.xyz+0.001));
float hot = shockedMark*min(1.0,shocked_after+0.5*shocked_flash);
vec3 rest = shockedGlow(sV,sN,1.0-0.6*min(1.0,shocked_flash));
#ifdef SKIN_GLOWS
  light *= 0.3; hot *= 0.3; rest *= 0.2;
#endif
// The rest of the body steps back while the arc burns.
outgoingLight *= 1.0-0.22*shocked_flash*k_shocked*(1.0-light.y);
vec3 under = shockedUnder(diffuseColor.rgb);
outgoingLight += (under*2.8+0.10)*light.x*vec3(0.60,0.90,1.50)+(under*2.0+0.03)*light.y*vec3(0.16,0.26,0.85);
outgoingLight += max(rest,shockedHeat(hot));
`;

export const shockedDownHead = /* glsl */ `
uniform vec3 shocked_path[6];
uniform float shocked_gather, shocked_climb;
${shockedShared}`;
// Before a strike the charge runs down the body in branches. After it, they cool on the legs.
export const shockedDownColor = /* glsl */ `
shockedBegin(sOut);
float ragged = skinRead(skinNoise,0.10).r-0.5, level = sHigh+0.55*ragged;
float front = 1.05-1.25*shocked_gather, run = smoothstep(front-0.03,front+0.05,level)*(1.0-smoothstep(front+0.10,front+0.55,level))*smoothstep(0.0,0.12,shocked_gather);
float legs = (1.0-smoothstep(0.12,0.30+0.30*shocked_after,level))*shocked_after;
shockedBruise = max(run,legs)*k_shocked;
shockedMark = shockedBranch((skinAt+shocked_shift)*vec3(1.0,0.70,1.0),shockedBruise)*shockedBruise;
diffuseColor.rgb *= mix(vec3(1.0),vec3(0.42,0.47,0.70),0.45*k_shocked*max(run,legs*shocked_fresh));
diffuseColor.rgb *= shockedLinger(1.0-smoothstep(0.30,0.56,sHigh),skinAt*vec3(1.0,0.75,1.0));
`;
export const shockedDownShine = /* glsl */ `
vec2 light = shockedLight(shocked_path[0],shocked_path[1]);
light = max(light,shockedLight(shocked_path[1],shocked_path[2]));
light = max(light,shockedLight(shocked_path[3],shocked_path[4]));
light = max(light,shockedLight(shocked_path[4],shocked_path[5]));
// The earth lights up where the arcs go in, and that light climbs the body from there.
float reach = (0.13+0.21*shocked_climb)*skinHigh, climb = 0.0;
for (int i = 2; i < 6; i += 3) {
  vec3 to = shocked_path[i]-skinAt;
  float far = length(to);
  climb = max(climb,exp(-far*far/(reach*reach))*(0.35+0.65*max(0.0,dot(shockedOut,to/max(far,0.001)))));
}
float hot = shockedMark;
vec3 rest = shockedGlow(sV,sN,1.0-0.6*min(1.0,shocked_flash));
#ifdef SKIN_GLOWS
  light *= 0.3; climb *= 0.3; hot *= 0.3; rest *= 0.2;
#endif
light *= shocked_flash*k_shocked;
light = max(light,shocked_spark.w*shockedLight(shocked_spark.xyz,shocked_spark.xyz+0.001));
climb *= shocked_flash*k_shocked;
outgoingLight *= 1.0-0.22*shocked_flash*k_shocked*(1.0-climb);
vec3 under = shockedUnder(diffuseColor.rgb);
outgoingLight += (under*2.8+0.06)*(light.x*vec3(0.60,0.90,1.50)+climb*vec3(0.28,0.52,1.30))+(under*2.0+0.03)*light.y*vec3(0.12,0.20,0.62);
outgoingLight += max(rest,shockedHeat(hot));
`;

// The arcs of a body in one mesh. Its corners know only the numbers of their nodes (this one, the one before, the one after); a strike sets where the nodes are.
export const shockedArcVertex = /* glsl */ `
uniform vec4 shocked_nodes[NODES]; // place, half the width
uniform vec3 shocked_live[CHAINS]; // how bright, and from where to where it is there now
attribute vec3 more; // chain, side, how far along
varying vec2 at;
varying vec3 live;
vec3 shockedSeen(float node) { return (modelViewMatrix*vec4(shocked_nodes[int(node+0.5)].xyz,1.0)).xyz; }
void main() {
  vec3 p = shockedSeen(position.x), a = shockedSeen(position.y), b = shockedSeen(position.z);
  vec2 here = p.xy/p.z, come = a.xy/a.z-here, go = here-b.xy/b.z;
  if (dot(come,come) < 1e-10) come = go;
  if (dot(go,go) < 1e-10) go = come;
  if (dot(come,come) < 1e-10) come = go = vec2(1.0,0.0);
  come = normalize(come);
  vec2 way = come+normalize(go);
  way = dot(way,way) > 0.001 ? normalize(way) : come;
  float wide = shocked_nodes[int(position.x+0.5)].w*max(1.0,-0.035*p.z);
  p.xy += vec2(-way.y,way.x)*more.y*wide/max(0.62,dot(way,come));
  p *= 1.0-0.06/length(p); // a little nearer, or it would sink into the skin where it touches
  at = more.yz;
  live = shocked_live[int(more.x+0.5)];
  gl_Position = projectionMatrix*vec4(p,1.0);
}`;
export const shockedArcFragment = /* glsl */ `
varying vec2 at;
varying vec3 live;
void main() {
  float d = abs(at.x), soft = fwidth(at.x), thin = max(0.050,0.30*soft);
  float core = 1.0-smoothstep(thin,thin+max(0.05,0.65*soft),d);
  float blue = 1.0-smoothstep(0.16,0.16+max(0.20,1.2*soft),d), rest = 1.0-d;
  float edge = max(0.88*blue,0.46*rest*rest);
  vec3 c = mix(vec3(0.34,0.24,0.98),vec3(0.22,0.50,1.0),blue);
  c = mix(c*edge,vec3(0.97,0.99,1.0),core);
  float there = live.x*smoothstep(live.y-0.02,live.y+0.10,at.y+0.02)*(1.0-smoothstep(live.z-0.08,live.z+0.01,at.y));
  if (there < 0.004) discard;
  gl_FragColor = vec4(c,max(core,0.92*edge))*there;
}`;
