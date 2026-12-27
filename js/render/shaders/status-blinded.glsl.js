// What a blinded creature has in its face: soot or sand. The pieces are joined into the material of the body, see vfx/status/blinded.js.

const blindedFace = /* glsl */ `
uniform float blinded_reach; // size of the face, in metres
// From the line between the eyes to a place, in sizes of the face.
vec3 blindedWay(vec3 p) {
  vec3 middle = (skinEyeL+skinEyeR)*0.5, half_ = (skinEyeR-skinEyeL)*0.5, d = p-middle;
  return (d-half_*clamp(dot(d,half_)/dot(half_,half_),-1.3,1.3))/blinded_reach;
}
`;

// ------------------------------------------------------------ A: soot in the eyes
export const blindedSootHead = blindedFace + /* glsl */ `
float blindedSoot;
`;
// A black band lies over the eyes like a blindfold. It is densest there and has soft, smudged edges; brow, chin and the back of the head stay clean.
export const blindedSootColor = /* glsl */ `
vec3 way = blindedWay(skinAt)*vec3(0.85,1.0,0.66);
vec2 broad = skinRead(skinNoise,0.075/skinScale).rg, small = skinRead(skinNoise,0.26/skinScale).rg;
way.y = way.y < 0.0 ? way.y*1.95 : max(0.0,way.y-0.25)*2.4; // a flat head, such as that of a wolf, is black on top too
float far = length(way)+0.30*(broad.x-0.5)+0.22*(small.x-0.5), edge = 1.28*k_blinded;
blindedSoot = 1.0-smoothstep(edge-0.58,edge,far);
blindedSoot = blindedSoot*blindedSoot*(3.0-2.0*blindedSoot)*smoothstep(0.0,0.2,k_blinded);
vec3 own = diffuseColor.rgb;
#ifdef SKIN_GLOWS
  diffuseColor.rgb = mix(own,own*0.10,blindedSoot); // eyes that glow are only just seen behind it
#else
  diffuseColor.rgb = mix(own,vec3(0.018,0.016,0.017)*(0.5+1.0*small.x),0.97*blindedSoot);
  diffuseColor.a = mix(diffuseColor.a,1.0,blindedSoot);
  sBump += 0.5*blindedSoot*(vec3(small.x,broad.y,small.y)-0.5);
#endif
`;
// Soot swallows the light, on a glossy body too.
export const blindedSootShine = /* glsl */ `
#ifndef SKIN_GLOWS
  outgoingLight = mix(outgoingLight,diffuseColor.rgb*(0.40+0.95*max(0.0,sN.y))*sLit,0.75*blindedSoot);
#endif
`;

// ------------------------------------------------------------ B: dust in the face
export const blindedSandHead = blindedFace + /* glsl */ `
float blindedSand;
`;
// A handful of dirt was thrown across the eyes, aslant: it sticks where it hit, and the dust of it veils what is round that and below.
export const blindedSandColor = /* glsl */ `
vec3 way = blindedWay(skinAt);
vec2 broad = skinRead(skinNoise,0.065/skinScale).rg, small = skinRead(skinNoise,0.22/skinScale).rg, fine = skinRead(skinNoise,0.85/skinScale).rg;
vec3 hit = way+vec3(0.22,-0.04,0.0);
vec3 aslant = vec3((0.90*hit.x-0.43*hit.y)*0.72,(0.43*hit.x+0.90*hit.y)*(hit.y > 0.0 ? 1.30 : 1.15),hit.z*0.80);
float far = length(aslant), ray = skinReadAt(skinNoise,skinScale*(0.080*normalize(aslant+vec3(0.0001))+0.010*aslant),0.50/skinScale).r;
float splash = 0.96-far+1.25*(ray-0.5)+0.35*(small.x-0.5);
// Its dust has run down the chest, less and less of it,
float down = max(0.0,-way.y), front = smoothstep(-1.3,-0.7,(skinAt.z-skinHead.z)/blinded_reach);
float side = (skinAt.x-skinHead.x)/blinded_reach+0.15+0.8*(broad.x-0.5);
float run = 0.56-0.13*down-0.42*abs(side)+0.9*(broad.y-0.5)-2.0*(1.0-front*smoothstep(0.05,0.45,down));
// and lies on shoulders and neck.
float lies = 0.95*smoothstep(0.56,0.85,sUp)-0.34*far+1.1*(broad.y-0.5)-0.15;
float gone = 1.5*(1.0-k_blinded), loose = max(splash,max(run,lies))-gone;
float thick = smoothstep(0.02,0.40,splash-gone), veil = smoothstep(-0.30,0.45,loose)*(0.62+0.38*small.x);
blindedSand = max(0.94*thick,0.78*veil)*smoothstep(0.0,0.15,k_blinded);
float clot = smoothstep(0.54,0.62,small.y)*thick, heap = smoothstep(0.35,0.70,small.x);
vec3 sand = mix(vec3(0.27,0.158,0.062),vec3(0.50,0.325,0.140),0.75*heap+0.25*fine.x);
sand = mix(sand,vec3(0.135,0.072,0.028),0.42*clot);
vec3 own = diffuseColor.rgb;
#ifdef SKIN_GLOWS
  diffuseColor.rgb = mix(own,sand*0.30*mix(0.05,1.0,skinDay),0.98*blindedSand);
#else
  diffuseColor.rgb = mix(own,sand,blindedSand);
  diffuseColor.a = mix(diffuseColor.a,1.0,blindedSand);
  sBump += 0.8*thick*(vec3(small.x,fine.x,small.y)-0.5);
#endif
`;
// Dry and matt. On the shaded side it stays readable.
export const blindedSandShine = /* glsl */ `
#ifndef SKIN_GLOWS
  vec3 dry = diffuseColor.rgb*sLit;
  outgoingLight = mix(outgoingLight,min(outgoingLight,dry*1.6)+dry*0.24,blindedSand);
#endif
`;
