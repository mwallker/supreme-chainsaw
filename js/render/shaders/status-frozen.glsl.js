// What frost does to the surface of a frozen body, and the clear ice round it. See vfx/status/frozen.js.

export const frozenHead = /* glsl */ `
float frozen_coat, frozen_seam, frozen_rime;
`;
/** The crust has a thickness of its own, uneven from place to place. */
export const frozenCrustVertex = /* glsl */ `
  float lump = 0.5+0.25*sin(skinAt.x*31.0+skinAt.y*17.0)+0.25*sin(skinAt.z*29.0-skinAt.y*23.0);
  transformed += swell*(0.010+0.020*lump)*smoothstep(0.0,0.3,k_frozen*1.4-skinAt.y/skinHigh);
`;
export const frozenColdColor = /* glsl */ `
  vec2 broad = skinRead(skinNoise,0.055).rg, small = skinRead(skinNoise,0.21).rg, dust = skinRead(skinNoise,0.85).rg;
  frozen_coat = skinRise(k_frozen);
  #ifdef SKIN_GLOWS
    frozen_coat *= 0.5; // no shade falls on it, so a full coat would outshine the rest
  #endif
  frozen_seam = smoothstep(0.25,0.8,skinRead(skinCracks,0.62).r);
  sBump += 0.35*(vec3(small.x,broad.y,small.y)-0.5);
  vec3 own = diffuseColor.rgb;
  float luma = dot(own,vec3(0.2126,0.7152,0.0722));
    // The body has lost its warmth. Frost gathers on what faces up, and in feathers over the rest.
    frozen_rime = smoothstep(0.50,0.95,0.52*sUp+0.46*broad.x+0.24*small.y+0.22*dust.x);
    vec3 cold = mix(own,vec3(0.20,0.40,0.56)*(0.22+1.7*luma),0.48);
    cold = mix(cold,vec3(0.56,0.74,0.84),0.78*frozen_rime+0.30*frozen_seam*(1.0-frozen_rime));
    diffuseColor.rgb = mix(own,cold,frozen_coat);
  #ifdef SKIN_GLOWS
    diffuseColor.rgb *= mix(1.0,mix(0.12,1.0,skinDay),2.0*frozen_coat); // what shone by itself goes dim under the ice
  #endif
`;
export const frozenColdShine = /* glsl */ `
  float rim = pow(1.0-max(0.0,dot(sV,sN)),3.0), glint = skinGlint(sN,70.0);
    outgoingLight += frozen_coat*sLit*(diffuseColor.rgb*vec3(0.20,0.28,0.34)+rim*vec3(0.07,0.15,0.21)+glint*0.25*vec3(0.8,0.95,1.0));
`;
export const frozenCrustColor = /* glsl */ `
  vec2 broad = skinRead(skinNoise,0.055).rg, small = skinRead(skinNoise,0.21).rg, dust = skinRead(skinNoise,0.85).rg;
  frozen_coat = skinRise(k_frozen);
  #ifdef SKIN_GLOWS
    frozen_coat *= 0.5; // no shade falls on it, so a full coat would outshine the rest
  #endif
  frozen_seam = smoothstep(0.25,0.8,skinRead(skinCracks,0.62).r);
  sBump += 0.75*(vec3(small.x,broad.y,small.y)-0.5);
  vec3 own = diffuseColor.rgb;
  float luma = dot(own,vec3(0.2126,0.7152,0.0722));
    // Clear ice over the body, milky where it is thick. What it covers shows through, darker and colder.
    float thick = smoothstep(0.36,0.66,0.62*broad.x+0.38*small.x+0.16*sUp-0.10*sHigh+0.05);
    frozen_rime = smoothstep(0.52,0.86,0.55*sUp+0.42*small.y+0.30*dust.x);
    vec3 below = mix(own*vec3(0.50,0.70,0.86),vec3(0.055,0.190,0.290),0.45);
    vec3 ice = mix(below,vec3(0.300,0.520,0.630),0.34+0.60*thick);
    ice = mix(ice,vec3(0.62,0.78,0.86),max(0.85*frozen_rime,0.70*frozen_seam));
    diffuseColor.rgb = mix(own,ice,frozen_coat);
    diffuseColor.a = mix(diffuseColor.a,1.0,0.7*frozen_coat);
  #ifdef SKIN_GLOWS
    diffuseColor.rgb *= mix(1.0,mix(0.12,1.0,skinDay),2.0*frozen_coat); // what shone by itself goes dim under the ice
  #endif
`;
export const frozenCrustShine = /* glsl */ `
  float rim = pow(1.0-max(0.0,dot(sV,sN)),3.0), glint = skinGlint(sN,70.0);
    outgoingLight += frozen_coat*sLit*(diffuseColor.rgb*vec3(0.30,0.42,0.50)+rim*vec3(0.16,0.28,0.34)+glint*(1.0-0.6*frozen_rime)*vec3(1.1,1.2,1.25));
`;

export const frozenIceVertex = /* glsl */ `
attribute vec3 corner;
varying vec3 at, out_, look, bary, world, face;
void main() {
  at = position;
  out_ = normal;
  bary = corner;
  vec4 w = modelMatrix*vec4(position,1.0);
  world = w.xyz;
  mat3 turn = mat3(modelMatrix);
  face = turn*normal;
  look = normalize(transpose(turn)*(cameraPosition-w.xyz));
  gl_Position = projectionMatrix*viewMatrix*w;
}`;

export const frozenIceFragment = /* glsl */ `
uniform sampler2D noiseMap, cracks;
uniform float daylight, grow, high, dense;
uniform vec3 sun;
varying vec3 at, out_, look, bary, world, face;
vec4 read(sampler2D map, vec3 p, float scale) {
  vec3 w = pow(abs(normalize(out_)),vec3(4.0));
  w /= w.x+w.y+w.z;
  return texture2D(map,p.zy*scale+0.31)*w.x+texture2D(map,p.xz*scale)*w.y+texture2D(map,p.xy*scale+0.67)*w.z;
}
void main() {
  vec2 broad = read(noiseMap,at,0.045).rg, small = read(noiseMap,at,0.19).rg;
  float up = at.y/high, reveal = grow*1.45-up-0.16*(small.x-0.5);
  if (reveal < 0.0) discard;
  float front = 1.0-smoothstep(0.0,0.14,reveal);
  vec3 V = normalize(cameraPosition-world), N = normalize(face);
  float back = gl_FrontFacing ? 0.0 : 1.0;
  N *= 1.0-2.0*back;
  // Fractures on the surface stay where they are. Those inside shift with the view, which gives the block its thickness.
  float seam = 0.62*smoothstep(0.30,0.90,read(cracks,at,0.40).r)*smoothstep(0.30,0.62,small.x+0.25*broad.y), deep = read(cracks,at-look*0.13+0.4,0.55).r;
  float veil = read(noiseMap,at-look*0.09,0.075).r;
  float milk = smoothstep(0.36,0.80,0.70*broad.x+0.30*small.y+0.36*(1.0-smoothstep(0.0,0.38,up))+0.20*smoothstep(0.80,1.0,up)-0.10);
  vec3 line = 1.0-smoothstep(vec3(0.0),max(fwidth(bary)*1.5,vec3(0.0001)),bary);
  // The edges are worn: bright in places, and lost in others.
  float edge = max(line.x,max(line.y,line.z))*smoothstep(0.34,0.66,broad.y);
  float light = 0.5+0.5*dot(N,sun), rim = pow(1.0-abs(dot(V,N)),3.0);
  float glint = pow(max(0.0,dot(normalize(N+0.22*(vec3(small.x,broad.x,small.y)-0.5)),normalize(V+sun))),90.0);
  float hung = step(1.5,bary.x); // an icicle: milky, without edges
  milk = max(milk,hung*(0.30+0.40*small.x)); light = mix(light,0.60+0.40*light,hung);
  vec3 ice = mix(vec3(0.13,0.31,0.44),vec3(0.47,0.70,0.79),light);
  ice += (veil-0.5)*vec3(0.06,0.13,0.16)+deep*vec3(0.12,0.24,0.29);
  ice = mix(ice,vec3(0.82,0.92,0.95),clamp(0.72*milk+0.45*rim,0.0,1.0));
  ice = mix(ice,vec3(0.95,0.99,1.0),clamp(0.85*seam+0.55*edge+glint+0.7*front,0.0,1.0));
  float cover = dense*(0.24+0.46*milk+0.34*rim+0.10*veil)+0.26*deep+0.55*seam+0.34*edge+glint+0.5*front;
  cover = mix(cover,0.86,hung)*(1.0-mix(0.68,1.0,hung)*back);
  gl_FragColor = vec4(ice*mix(vec3(0.13,0.19,0.33),vec3(1.0),daylight),min(0.93,cover));
}`;
