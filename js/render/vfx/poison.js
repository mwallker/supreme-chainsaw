import * as THREE from 'three';

// The decal mask comes from the adjoining poison tiles. Sample in world
// coordinates so the viscous streaks continue across tile boundaries.
export function poisonMaterial(noiseMap) {
  return new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, vertexColors:true, toneMapped:false,
    polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2,
    uniforms:{ noiseMap, time:{value:0}, daylight:{value:1} },
    vertexShader:`
      varying vec2 world;
      varying float mask;
      void main() {
        world = position.xz;
        mask = color.a;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);
      }`,
    fragmentShader:`
      uniform sampler2D noiseMap;
      uniform float time, daylight;
      varying vec2 world;
      varying float mask;
      float noiseAt(vec2 p) {
        vec2 f = fract(p);
        vec2 uv = floor(p)+f*f*(3.0-2.0*f)+0.5;
        return texture2D(noiseMap,uv/128.0).r;
      }
      void main() {
        vec2 drift = vec2(0.13,-0.09)*time;
        vec2 curl = vec2(noiseAt(world*1.6+drift),noiseAt(world.yx*1.9-drift+12.0))-0.5;
        vec2 q = world + curl*0.43;
        float eddy = noiseAt(q*2.7-drift);
        float fine = noiseAt(q*7.3+drift);
        float film = eddy*0.72+fine*0.28;
        float depth = mask+0.29*(fine-0.5)+0.24*curl.x;
        float edge = smoothstep(0.15,0.22,depth);
        float lip = 1.0-smoothstep(0.30,0.47,depth);
        float vein = 1.0-smoothstep(0.009,0.044,abs(film-0.64));
        vec3 pigment = mix(vec3(0.07,0.24,0.15),vec3(0.20,0.48,0.115),smoothstep(0.21,0.60,film));
        pigment += vec3(0.16,0.16,0.01)*smoothstep(0.48,0.52,film);
        pigment = mix(pigment,vec3(0.57,0.82,0.10),smoothstep(0.68,0.74,film));
        vec3 light = vec3(0.40,0.47,0.10)*vein*(0.16+0.84*fine);
        vec3 color = pigment*(0.57+0.43*daylight)+light;
        color = mix(color,vec3(0.73,0.97,0.21),lip*(0.48+0.48*eddy));
        gl_FragColor = vec4(color,edge*(0.72+0.14*film));
      }`
  });
}

export function bubbleMaterial() {
  return new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, toneMapped:false,
    vertexShader:`
      varying vec3 viewNormal;
      varying vec3 eye;
      void main() {
        vec4 p = modelViewMatrix*instanceMatrix*vec4(position,1.0);
        viewNormal = normalMatrix*mat3(instanceMatrix)*normal;
        eye = -p.xyz;
        gl_Position = projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec3 viewNormal;
      varying vec3 eye;
      void main() {
        vec3 n = normalize(viewNormal);
        float rim = 1.0-smoothstep(0.15,0.60,dot(n,normalize(eye)));
        float glint = smoothstep(0.93,0.97,dot(n,normalize(vec3(-0.4,0.57,0.73))));
        vec3 color = mix(vec3(0.14,0.38,0.045),vec3(0.66,0.96,0.08),smoothstep(-0.5,0.65,n.y));
        color = mix(color,vec3(0.81,1.0,0.28),rim);
        gl_FragColor = vec4(mix(color,vec3(1.0,1.0,0.78),glint),0.66+0.29*max(glint,rim));
      }`
  });
}

// The local Y axis is unused by the horizontal ring. Its scale carries
// the remaining lifetime, allowing each ripple to fade in one draw.
export function rippleMaterial() {
  return new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, toneMapped:false,
    vertexShader:`
      varying float fade;
      void main() {
        fade = instanceMatrix[1].y;
        gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);
      }`,
    fragmentShader:`
      varying float fade;
      void main() { gl_FragColor = vec4(0.85,1.0,0.41,0.65*fade); }`
  });
}

// Sample the whole cycle from scene time so pausing and replay are exact.
export function bubbleCycle(bubbles, rings, x, y, z, seed, limit, t) {
  const phase = (t*(0.43+0.36*seed)+seed*13.7)%1;
  const radius = Math.min(0.039+0.066*seed,limit*0.72);
  if (phase < 0.55) {
    const r = radius*Math.sqrt(phase/0.55);
    if (r > 0.003) bubbles.add(x,y+0.28*r,z,r,r*0.9,r);
  } else if (phase < 0.76) {
    const k = (phase-0.55)/0.21;
    const r = radius+(Math.min(limit,2.4*radius)-radius)*k;
    rings.add(x,y+0.008,z,r,1-k,r);
    const size = radius*0.36*(1-k);
    const h = radius*9*k*(1-k);
    bubbles.add(x+Math.cos(seed*70)*k*radius,y+h,z+Math.sin(seed*70)*k*radius,size,size*1.3,size);
  }
}
