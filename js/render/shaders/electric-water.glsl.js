// Water with a charge in it.
import { waves } from './water.glsl.js';

export const electricWaterVertex = /* glsl */ `
varying vec2 world;
varying float mask;
void main() {
  world = position.xz;
  mask = color.a;
  gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);
}`;

export const electricWaterFragment = /* glsl */ `
varying vec2 world;
varying float mask;
uniform float time, strike, glow;
uniform vec2 center;
${waves}
void main() {
  vec2 p = world;
  float age = max(0.0,time-strike);
  float radius = length(p-center);
  vec3 w = waterWaves(p,time);
  float wave = radius - age*3.4 + 0.045*w.x + 0.022*w.z;
  float crest = 1.0-smoothstep(0.018,0.055,abs(wave));
  float wake = 1.0-smoothstep(0.012,0.04,abs(wave+0.31));
  float sweep = 1.0-smoothstep(0.34,0.92,age);
  float ripple = (crest + 0.55*wake)*sweep*smoothstep(-0.88,0.38,w.y+0.45*w.z);
  float trough = (1.0-smoothstep(0.03,0.12,abs(wave+0.10)))*sweep;
  float flash = exp(-radius*2.3-7.0*age);
  p += 0.04*w.xy;
  p += 0.065*sin(p.yx*9.0+time*2.1) + 0.023*sin(p.yx*21.0-time*3.0)
     + 0.008*sin(p.yx*52.0+time*4.0);
  float x = sin(p.x*7.0+p.y*2.4+time*1.6);
  float y = sin(p.y*8.6-p.x*3.2-time*1.3);
  float z = sin(dot(p,vec2(4.5,6.1))+time*2.4);
  // Concentrate light where two waves meet, then move the bright
  // sections along the ridges between discharges.
  float lowest = min(min(x,y),z);
  float middle = min(max(x,y),max(min(x,y),z));
  float ridge = middle-lowest;
  float flow = 0.5+0.5*sin(p.x*5.0+p.y*6.0-time*5.5);
  // Normalize the line width where two wave slopes nearly coincide.
  float width = clamp(fwidth(ridge),0.025,0.17);
  float line = 1.0-smoothstep(0.15*width,1.12*width,ridge);
  float activeFlow = smoothstep(0.28,0.76,flow);
  float edge = smoothstep(0.12,0.90,mask+0.10*w.z);
  // Keep the trough translucent and the electrical filaments narrow.
  vec3 color = vec3(0.015,0.075,0.24)*(0.66+0.22*w.x);
  color += vec3(0.10,0.25,0.76)*exp(-ridge*6.0)*(0.12+0.33*flow);
  color += vec3(0.29,0.84,1.0)*line*(0.14+0.76*activeFlow);
  color += vec3(0.48,0.76,0.88)*(ripple+flash);
  float alpha = 0.16 + 0.31*trough + 0.23*line*activeFlow;
  gl_FragColor = vec4(color*(0.42+0.64*glow),alpha)*edge;
}`;
