// Water on a wet body: cloth and hide soaked dark, trickles that run down (A), beads that hold on and slip (B). See vfx/status/wet.js.
// Water is clear, so nothing here is painted blue: it darkens what lies under it, bends the light, and shows by its bright and dark edges.

const wetCommon = /* glsl */ `
// Water that stands on this spot, how its surface leans (in the frame of the body), how bright its lower end is, and the dark line round it.
float wetHere, wetFilm, wetEnd, wetEdge;
vec3 wetLean;
float wetHash(vec2 c) {
  vec3 n = fract(c.xyx*vec3(0.1031,0.1030,0.0973));
  n += dot(n,n.yzx+33.33);
  return fract((n.x+n.y)*n.z);
}
// Turns a direction known on the body into the world, by how the normal turned.
vec3 wetTurn(vec3 v, vec3 from, vec3 to) {
  float size = length(from.xz)*length(to.xz);
  if (size < 0.01) return v;
  float c = dot(from.xz,to.xz)/size, s = (from.x*to.z-from.z*to.x)/size;
  return vec3(c*v.x-s*v.z,v.y,s*v.x+c*v.z);
}
// What is soaked gets darker and deeper in its own colour. What is dark already loses less, and by night everything does, or it would be lost.
vec3 wetSoak(vec3 own, float damp, float soaked) {
  float luma = dot(own,vec3(0.2126,0.7152,0.0722)), keep = mix(0.62,0.33,smoothstep(0.02,0.26,luma));
  vec3 deep = max(vec3(0.0),mix(vec3(luma),own,1.10))*vec3(0.95,1.0,1.05);
  return mix(own,deep*mix(1.0,keep,0.62+0.38*soaked),damp*mix(0.5,1.0,skinDay));
}
// The side in shade would turn black: it gets some light back, and the sunny side none.
vec3 wetShade(vec3 own, vec3 lit) { return own*vec3(0.34,0.39,0.44)*(1.0-smoothstep(0.10,0.75,dot(lit,vec3(1.0))/max(0.001,dot(own,vec3(1.0))))); }
// The front of the head stays readable.
float wetFace() { return 1.0-smoothstep(0.85,1.15,length(skinAt-skinHead.xyz)/max(0.01,skinHead.w)); }
// The film: one long soft light on each form, a little of the sky on what faces up, a narrow rim and a few sharp glints. Most of it stays dark, or it would look like frost.
vec3 wetSheen(vec3 n, vec3 v, float film, float slow) {
  vec3 run = vec3(0.0,skinTime*slow,0.0);
  vec2 broad = skinReadAt(skinNoise,skinAt*vec3(1.0,0.55,1.0)+run,0.070/skinScale).rg;
  vec2 fine = skinReadAt(skinNoise,skinAt*vec3(1.0,0.60,1.0)+1.6*run,0.17/skinScale).gr;
  vec3 uneven = vec3(broad.x,fine.y,broad.y)-0.5;
  float up = smoothstep(0.15,0.85,n.y), rim = pow(1.0-max(0.0,dot(v,n)),4.0);
  return film*(vec3(0.42,0.50,0.55)*(up*(0.13*smoothstep(0.40,0.72,broad.x)+0.02)+0.24*rim)
    +vec3(0.95,1.0,1.02)*(0.24*skinGlint(n+0.35*uneven,26.0)+0.55*skinGlint(n+0.75*uneven,80.0)));
}
`;

// ------------------------------------------------------------ A: running water
export const wetRunHead = wetCommon + /* glsl */ `
// Trickles in lanes side by side. "across" lies along the surface, "high" goes up; both in metres of a body of common size.
void wetRun(float across, float high, float soft, float weight, vec3 side, float salt) {
  if (weight < 0.02) return;
  const float WIDE = 0.088;
  float lane = floor(across/WIDE), r = wetHash(vec2(lane,salt)), q = wetHash(vec2(lane,salt+5.0));
  float x = across-(lane+0.5)*WIDE+WIDE*(0.20*(r-0.5)+0.15*sin(high*(13.0+9.0*q)+r*40.0)+0.06*sin(high*37.0+q*30.0));
  float gap = 0.40+0.45*q;
  float v = (high+skinTime*(0.15+0.20*r)+0.045*sin(skinTime*(0.9+r)+q*20.0))/gap+r*7.0;
  float turn = floor(v), h = (v-turn)*gap, left = 1.0-h/gap; // h: how far above the lower end
  if (wetHash(vec2(lane+turn*17.0,salt+9.0)) < 0.42) return;
  float bulb = exp(-pow((h-0.019)/0.014,2.0)), round_ = 1.0-min(h/0.016,1.0);
  float reach = (mix(0.0022,0.0068,left*left)+0.0095*bulb)*sqrt(max(0.0,1.0-round_*round_));
  float fade = weight*smoothstep(0.0,0.40,left);
  float inside = (1.0-smoothstep(reach-0.6*soft,reach+0.6*soft,abs(x)))*min(1.0,1.6*reach/soft)*fade;
  float round2 = (1.0-smoothstep(reach,reach+0.008+soft,abs(x)))*smoothstep(-0.004,0.012,h)*fade;
  wetEdge = max(wetEdge,round2*(0.35+0.65*bulb));
  if (inside > wetHere) {
    wetHere = inside;
    wetEnd = bulb;
    wetLean = side*clamp(x/max(reach,0.0005),-1.0,1.0)+vec3(0.0,bulb*clamp((h-0.016)/0.014,-1.0,1.0),0.0);
  }
}
`;

export const wetRunColor = /* glsl */ `
{
  float come = skinFall(k_wet), face = wetFace();
  #ifdef SKIN_GLOWS
    come *= 0.25;
  #endif
  vec2 broad = skinRead(skinNoise,0.055/skinScale).rg;
  float soaked = smoothstep(0.30,0.72,broad.x+0.60*(0.62-sHigh)+0.10);
  wetFilm = come*(0.55+0.45*soaked);
  wetHere = wetEnd = wetEdge = 0.0;
  wetLean = vec3(0.0);
  vec3 at = skinAt/skinScale, way = abs(sOut);
  vec2 soft = max(vec2(fwidth(at.x),fwidth(at.z)),vec2(0.0002));
  float steep = come*(1.0-smoothstep(0.55,0.85,way.y))*(1.0-0.55*face);
  wetRun(at.x,at.y,soft.x,steep*smoothstep(0.42,0.66,way.z/max(0.01,length(sOut.xz))),vec3(1.0,0.0,0.0),sOut.z > 0.0 ? 1.0 : 2.0);
  wetRun(at.z,at.y,soft.y,steep*smoothstep(0.42,0.66,way.x/max(0.01,length(sOut.xz))),vec3(0.0,0.0,1.0),sOut.x > 0.0 ? 3.0 : 4.0);
  vec3 own = diffuseColor.rgb;
  diffuseColor.rgb = wetSoak(own,come*(1.0-0.45*face),soaked);
  diffuseColor.rgb *= 1.0-0.34*wetEdge*(1.0-wetHere);
  diffuseColor.rgb = mix(diffuseColor.rgb,own*0.62,0.45*wetHere); // the water gathers some light from round it
}
`;

export const wetRunShine = /* glsl */ `
{
  outgoingLight += wetShade(diffuseColor.rgb,outgoingLight)*sLit*wetFilm;
  outgoingLight += sLit*wetSheen(sN,sV,wetFilm*(1.0-0.5*wetFace())*mix(0.55,1.0,smoothstep(1.3,2.1,length(skinAt-skinHead.xyz)/max(0.01,skinHead.w))),0.050);
  if (wetHere > 0.01) {
    // The path is clear, with a thin light on one side. At its end hangs a drop: dark above, and the light gathers at the bottom.
    // The path is clear, with a thin light on one side. At its end hangs a drop: dark above, and the light gathers at the bottom.
    vec3 lean = wetTurn(wetLean,normalize(skinOut),normalize(skinFace)), n = normalize(sN+1.15*lean+vec3(0.0,0.35,0.0));
    vec3 bright = normalize(vec3(skinSun.x,0.0,skinSun.z)+0.6*normalize(cross(sV,vec3(0.0,1.0,0.0))));
    float line = smoothstep(0.05,0.60,dot(lean,bright))*(1.0-wetEnd);
    float low = wetEnd*smoothstep(0.15,-0.75,wetLean.y), sky = pow(max(0.0,dot(n,normalize(sV+vec3(0.0,0.7,0.0)))),30.0);
    outgoingLight *= 1.0-wetHere*(0.06+0.30*wetEnd*smoothstep(-0.1,0.8,wetLean.y));
    outgoingLight += sLit*wetHere*((0.6*diffuseColor.rgb+vec3(0.16,0.20,0.22))*low+(0.45*diffuseColor.rgb+vec3(0.25,0.31,0.34))*line+0.18*diffuseColor.rgb
      +vec3(0.90,0.98,1.02)*((0.42+0.80*wetEnd)*skinGlint(n,34.0)+(0.14+0.44*wetEnd)*sky));
  }
}
`;

// ------------------------------------------------------------ B: heavy drops
export const wetBeadHead = wetCommon + /* glsl */ `
// Puts one drop on the body: d is the place in it, 1 at its rim. d.y goes up.
void wetDrop(vec2 d, float soft, float weight, vec3 side, vec3 up) {
  d.x *= 1.0+0.22*d.y; // heavier below
  float r = length(d), clear = smoothstep(0.55,1.30,1.0/soft);
  float inside = (1.0-smoothstep(1.0-soft,1.0+0.5*soft,r))*weight*clear;
  wetEdge = max(wetEdge,(1.0-smoothstep(0.80,1.35+soft,length(d-vec2(0.0,-0.30))))*weight*clear);
  if (inside > wetHere) {
    wetHere = inside;
    wetEnd = d.y;
    wetLean = (side*d.x+up*d.y)*min(1.0,1.0/max(r,0.01));
  }
}
// Beads that sit still and slowly swell. They keep together in places, and leave the rest free.
void wetBeads(vec2 at, float soft, float weight, vec3 side, vec3 up, float cell, float some, float salt) {
  if (weight < 0.02) return;
  vec2 c = floor(at/cell);
  float r = wetHash(c+salt), q = wetHash(c+salt+19.0), s = wetHash(c+salt+43.0);
  if (r > some) return;
  float size = mix(0.13,0.36,s*s)*(0.86+0.14*sin(skinTime*(0.4+0.5*q)+s*40.0));
  vec2 middle = (c+0.5+(0.48-size*1.25)*(2.0*vec2(q,fract(r*17.0+s))-1.0))*cell;
  size *= cell;
  wetDrop((at-middle)/size,soft/size,weight,side,up);
}
// Larger drops that hold on, slip a little way, and hold on again. The path they leave dries behind them.
void wetSlip(float across, float high, float soft, float weight, vec3 side, float salt) {
  if (weight < 0.02) return;
  const float WIDE = 0.066;
  float lane = floor(across/WIDE), r = wetHash(vec2(lane,salt)), q = wetHash(vec2(lane,salt+5.0));
  float x = across-(lane+0.5)*WIDE+WIDE*(0.36*(r-0.5)+0.07*sin(high*19.0+r*30.0));
  float gap = 0.24+0.18*q, far = gap*(0.30+0.18*r), u = skinTime*(0.30+0.28*q)+r*9.0, part = fract(u), slip = smoothstep(0.0,0.26,part);
  float v = (high+(floor(u)+slip)*far)/gap+q*7.0, turn = floor(v), h = (v-turn)*gap-0.026;
  float s = wetHash(vec2(lane+turn*17.0,salt+9.0));
  if (s < 0.28) return;
  float size = mix(0.0052,0.0100,(s-0.28)/0.72), path = size*0.42, long_ = far*slip+0.001;
  float trail = (1.0-smoothstep(path-0.6*soft,path+0.6*soft,abs(x)))*step(0.0,h)*(1.0-smoothstep(0.55,1.0,h/long_))*slip*(1.0-smoothstep(0.30,0.95,part))*weight*min(1.0,1.6*path/soft);
  wetEdge = max(wetEdge,0.55*trail);
  if (0.45*trail > wetHere) { wetHere = 0.45*trail; wetEnd = 0.2; wetLean = side*clamp(x/path,-1.0,1.0); }
  wetDrop(vec2(x,h*(1.0-0.22*slip*(1.0-smoothstep(0.20,0.45,part))))/size,soft/size,weight,side,vec3(0.0,1.0,0.0));
}
`;

export const wetBeadColor = /* glsl */ `
{
  float come = skinFall(k_wet), face = wetFace();
  #ifdef SKIN_GLOWS
    come *= 0.25;
  #endif
  vec2 broad = skinRead(skinNoise,0.060/skinScale).rg;
  float soaked = smoothstep(0.40,0.60,broad.y+0.50*(0.56-sHigh)); // damp in patches, more below
  wetFilm = come*(0.35+0.65*soaked);
  wetHere = wetEnd = wetEdge = 0.0;
  wetLean = vec3(0.0);
  vec3 at = skinAt/skinScale, way = abs(sOut);
  vec3 soft = max(vec3(fwidth(at.x),fwidth(at.y),fwidth(at.z)),vec3(0.0002));
  float flat_ = length(sOut.xz), steep = come*(1.0-smoothstep(0.55,0.80,way.y))*(1.0-0.45*face), some = 0.35+0.50*smoothstep(0.36,0.56,broad.x);
  float front = steep*smoothstep(0.50,0.68,way.z/max(0.01,flat_)), flank = steep*smoothstep(0.50,0.68,way.x/max(0.01,flat_)), top = come*smoothstep(0.62,0.85,sUp);
  float sf = max(soft.x,soft.y), ss = max(soft.z,soft.y), st = max(soft.x,soft.z);
  wetBeads(at.xy,sf,front,vec3(1.0,0.0,0.0),vec3(0.0,1.0,0.0),0.027,some,sOut.z > 0.0 ? 1.0 : 2.0);
  wetBeads(at.xy+0.31,sf,front,vec3(1.0,0.0,0.0),vec3(0.0,1.0,0.0),0.018,some,11.0);
  wetBeads(at.zy,ss,flank,vec3(0.0,0.0,1.0),vec3(0.0,1.0,0.0),0.027,some,sOut.x > 0.0 ? 3.0 : 4.0);
  wetBeads(at.zy+0.31,ss,flank,vec3(0.0,0.0,1.0),vec3(0.0,1.0,0.0),0.018,some,12.0);
  wetBeads(at.xz,st,top,vec3(1.0,0.0,0.0),vec3(0.0,0.0,1.0),0.030,some+0.12,5.0);
  wetBeads(at.xz+0.31,st,top,vec3(1.0,0.0,0.0),vec3(0.0,0.0,1.0),0.019,some+0.10,13.0);
  wetSlip(at.x,at.y,soft.x,front,vec3(1.0,0.0,0.0),sOut.z > 0.0 ? 6.0 : 7.0);
  wetSlip(at.z,at.y,soft.z,flank,vec3(0.0,0.0,1.0),sOut.x > 0.0 ? 8.0 : 9.0);
  vec3 own = diffuseColor.rgb;
  diffuseColor.rgb = wetSoak(own,come*(1.0-0.45*face),0.85*soaked);
  diffuseColor.rgb *= 1.0-0.50*wetEdge*(1.0-wetHere);
}
`;

export const wetBeadShine = /* glsl */ `
{
  outgoingLight += wetShade(diffuseColor.rgb,outgoingLight)*sLit*wetFilm;
  outgoingLight += sLit*wetSheen(sN,sV,0.85*wetFilm*(1.0-0.5*wetFace()),0.012);
  if (wetHere > 0.01) {
    // A drop is a lens: dark above, and the light gathers at the bottom.
    vec3 n = normalize(sN+1.10*wetTurn(wetLean,normalize(skinOut),normalize(skinFace))+vec3(0.0,0.25,0.0));
    float low = smoothstep(0.15,-0.80,wetEnd);
    outgoingLight *= 1.0-0.34*wetHere*smoothstep(-0.10,0.85,wetEnd);
    float spot = skinGlint(n,55.0), sky = pow(max(0.0,dot(n,normalize(sV+vec3(0.0,0.7,0.0)))),38.0);
    outgoingLight += sLit*wetHere*((0.55*diffuseColor.rgb+vec3(0.13,0.16,0.18))*low+vec3(0.95,1.02,1.06)*(1.2*spot+0.55*sky));
  }
}
`;
