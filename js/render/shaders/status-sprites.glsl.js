// The small things in the air and on the ground round a body: mist, drops, sparks, clods. All of them are drawn in one call, see vfx/status/sprites.js.

import { stillClock } from './stillness.glsl.js';

export const spriteVertex = /* glsl */ `
${stillClock}
flat varying float clock;
attribute vec4 spot, span, tint, more; // middle and kind · size and way of facing · colour and strength · seed, age, slope of the ground
varying vec2 p;
varying vec4 color_, extra;
varying float kind, glow;
void main() {
  clock = clockAt(spot.xz);
  p = position.xy*2.0;
  kind = spot.w;
  color_ = tint;
  extra = more;
  float way = floor(span.w);
  glow = fract(span.w)*2.05;
  vec3 at = spot.xyz;
  if (way < 0.5) { // towards the camera
    float c = cos(span.z), s = sin(span.z);
    vec2 q = position.xy*span.xy;
    q = vec2(q.x*c-q.y*s,q.x*s+q.y*c);
    vec4 middle = viewMatrix*vec4(at,1.0);
    middle.xy += q;
    gl_Position = projectionMatrix*middle;
    return;
  }
  if (way < 1.5) { // stretched between two places
    vec3 side = cross(span.xyz,cameraPosition-at);
    at += span.xyz*p.y+side/max(0.0001,length(side))*position.x*more.z;
  } else { // on the ground
    float c = cos(span.z), s = sin(span.z);
    vec2 q = position.xy*span.xy;
    q = vec2(q.x*c-q.y*s,q.x*s+q.y*c);
    at += vec3(q.x,dot(q,more.zw),q.y);
  }
  gl_Position = projectionMatrix*viewMatrix*vec4(at,1.0);
}`;

export const spriteFragment = /* glsl */ `
uniform sampler2D noiseMap;
uniform float daylight;
flat varying float clock;
uniform vec3 sun;
varying vec2 p;
varying vec4 color_, extra;
varying float kind, glow;
float chance(float n) { return fract(sin(n*127.1+extra.x*311.7)*43758.5453); }
void main() {
  float r = length(p), age = extra.y, seed = extra.x, a = 0.0, cover = 1.0, own = glow, s = p.y*0.5+0.5;
  vec3 c = color_.rgb;
  vec3 light = normalize((viewMatrix*vec4(sun,0.0)).xyz);
  if (kind < 0.5) { // mist
    vec2 d = p*vec2(0.016,0.012)+seed*vec2(7.3,3.1)+vec2(0.0,-clock*0.006);
    float wisp = texture2D(noiseMap,d).r*0.72+texture2D(noiseMap,d*2.6).g*0.28;
    a = pow(max(0.0,1.0-r),1.25)*smoothstep(0.12+0.42*age,0.72+0.22*age,wisp);
    c *= 0.78+0.42*wisp;
  } else if (kind < 1.5) { // glint
    vec2 q = abs(p);
    a = clamp(0.045/(q.x*q.y*14.0+0.05)-0.10,0.0,1.0)*(1.0-smoothstep(0.35,1.0,r));
    cover = 0.4;
  } else if (kind < 2.5) { // dot
    a = 1.0-smoothstep(0.30,1.0,r);
  } else if (kind < 3.5) { // drop
    float y = p.y+0.35, w = y < 0.0 ? sqrt(max(0.0,0.40-y*y)) : 0.632*pow(max(0.0,1.0-y/1.35),1.35), d = abs(p.x)/max(w,0.001);
    a = 1.0-smoothstep(0.82,1.0,d);
    float clear = smoothstep(0.08,0.16,dot(c,vec3(0.333))); // oil shines less than what is clear
    c = mix(c*0.55,c*1.15,smoothstep(-0.2,0.9,d));
    c += mix(0.22,1.0,clear)*((1.0-smoothstep(0.10,0.26,length(p-vec2(-0.20,-0.18))))*0.8+0.25*(1.0-smoothstep(0.0,0.3,abs(p.y+0.72)))*(1.0-d));
  } else if (kind < 4.5) { // bubble
    float burst = smoothstep(0.85,1.0,age), rim = smoothstep(0.52,0.90,r)*(1.0-smoothstep(0.94,1.0,r));
    float torn = step(burst*0.9,0.5+0.5*sin(atan(p.y,p.x)*7.0+seed*40.0));
    a = (r < 1.0 ? 0.26 : 0.0)*(1.0-burst)+0.72*rim*torn*(1.0-0.6*burst);
    float crown = 1.0-smoothstep(0.10,0.27,length((p-vec2(-0.30,0.42))*vec2(1.0,1.5)));
    c = c*(0.72+0.38*p.y)+crown*0.75*(1.0-burst);
    a = max(a,crown*0.9*(1.0-burst));
  } else if (kind < 5.5) { // ember
    float core = exp(-r*r*7.0);
    a = core+0.22*pow(max(0.0,1.0-r),2.0);
    c = mix(c,vec3(1.0,0.96,0.80),core*core*0.8);
    cover = 0.0; own = 1.0;
  } else if (kind < 6.5) { // chip
    float turn = atan(p.y,p.x), edge = 0.74+0.15*sin(turn*3.0+seed*40.0)+0.09*sin(turn*5.0+seed*17.0);
    a = 1.0-smoothstep(edge-0.09,edge,r);
    vec3 n = normalize(vec3(floor(p*2.2+seed*3.0)/2.2-seed*3.0/2.2+0.22,0.65));
    c *= 0.50+0.72*max(0.0,dot(n,light));
  } else if (kind < 7.5) { // ripple
    float ring = 0.16+0.78*age, w = max(0.055,fwidth(r)*1.2);
    a = ((1.0-smoothstep(0.0,w,abs(r-ring)))+0.45*(1.0-smoothstep(0.0,w,abs(r-ring*0.60))))*(1.0-age)*(1.0-smoothstep(0.92,1.0,r));
  } else if (kind < 8.5) { // stain
    vec2 at = p*0.020+seed*vec2(5.1,9.7);
    float lobe = texture2D(noiseMap,at).r*0.65+texture2D(noiseMap,at*2.7).g*0.35, edge = 0.80+0.62*(lobe-0.5);
    edge = min(edge,0.97);
    a = 1.0-smoothstep(edge-0.13,edge,r);
    c *= 0.86+0.30*smoothstep(edge-0.40,edge-0.10,r);
    float sheen = smoothstep(0.54,0.70,texture2D(noiseMap,p.yx*vec2(0.010,0.034)+seed+vec2(0.0,clock*0.002)).r);
    c += sheen*age*vec3(0.34,0.40,0.46)*(1.0-smoothstep(edge-0.35,edge-0.05,r));
  } else if (kind < 9.5) { // bolt
    float x = 0.0, hold = smoothstep(0.0,0.10,s)*smoothstep(1.0,0.90,s), f = s*6.0, from = chance(floor(f)), to = chance(floor(f)+1.0), lean = (to-from)*3.75;
    x += (mix(from,to,fract(f))-0.5)*1.25;
    f = s*15.0+0.4; from = chance(floor(f)+50.0); to = chance(floor(f)+51.0);
    x += (mix(from,to,fract(f))-0.5)*0.42;
    lean += (to-from)*3.15;
    // In a short, wide bolt the thread runs mostly sideways: measure across it, or it breaks up into dots.
    float squat = length(vec2(dFdx(p.y),dFdy(p.y)))/max(0.00001,length(vec2(dFdx(p.x),dFdy(p.x))));
    float d = abs(p.x-x*hold)/sqrt(1.0+lean*lean*hold*hold*squat*squat), thin = max(0.045,fwidth(p.x)*0.75), core = 1.0-smoothstep(thin,thin*2.1,d);
    a = max(core,0.62*exp(-d*6.5)*(1.0-smoothstep(0.75,1.0,abs(p.x))));
    c = mix(c,vec3(1.0,0.99,0.95),core);
    cover = 0.45*core; own = 1.0;
  } else if (kind < 10.5) { // streak
    a = pow(s,1.5)*(1.0-smoothstep(0.15,1.0,abs(p.x)/(0.20+0.80*s)))*(1.0-smoothstep(0.93,1.0,s));
    cover = mix(1.0,0.25,glow);
  } else { // strand
    float bulb = sqrt(max(0.0,1.0-pow((s-0.86)/0.14,2.0))), w = max(0.24+0.34*pow(1.0-s,3.0)+0.08*s,step(0.72,s)*bulb*0.92);
    if (s > 0.86) w = bulb*0.92;
    float d = abs(p.x)/max(w,0.001);
    a = 1.0-smoothstep(0.80,1.0,d);
    c = c*(0.80+0.35*(1.0-d))+0.16*(1.0-smoothstep(0.05,0.30,abs(p.x/max(w,0.001)+0.38)));
  }
  a *= color_.a;
  if (a < 0.004) discard;
  c *= mix(mix(vec3(0.15,0.20,0.33),vec3(1.0),daylight),vec3(1.0),min(1.0,own));
  gl_FragColor = vec4(c*a,min(1.0,a)*cover);
}`;
