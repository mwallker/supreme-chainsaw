import * as THREE from 'three';
import { neighbors } from '../../sim/hex.js';

// The flood starts at the strike. Give adjacent branches shared, off-center
// junctions so they cross the pool without tracing the hex grid.
export function dischargePaths(tiles, point) {
  const nodes = new Map();
  const paths = [];
  for (const [x,y] of tiles) {
    const end = point(x,y);
    let start, closest = Infinity;
    for (const [nx,ny] of neighbors(x,y)) {
      const p = nodes.get(nx+','+ny);
      if (!p) continue;
      const d = p.distanceToSquared(end);
      if (d < closest) { closest = d; start = p; }
    }
    const a = nodes.size*2.4;
    if (start) {
      end.x += Math.sin(a)*0.13;
      end.z += Math.cos(a)*0.13;
      paths.push({ start, end, surface:true });
    } else if (tiles.length === 1) {
      paths.push({ start:end, end:end.clone().add(new THREE.Vector3(0.17,0.07,0.08)), surface:true });
    }
    nodes.set(x+','+y,end);
  }
  return paths;
}

// World-space ripples and moving caustics share one continuous field across
// the charged area. Decal vertex alpha confines them to the surface boundary.
export function electricWaterMaterial() {
  return new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, vertexColors:true, toneMapped:false,
    premultipliedAlpha:true, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2,
    uniforms:{
      time:{value:0}, strike:{value:-10}, center:{value:new THREE.Vector2()}, glow:{value:1}
    },
    vertexShader:`
      varying vec2 world;
      varying float mask;
      void main() {
        world = position.xz;
        mask = color.a;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);
      }`,
    fragmentShader:`
      varying vec2 world;
      varying float mask;
      uniform float time, strike, glow;
      uniform vec2 center;
      void main() {
        vec2 p = world;
        float age = max(0.0,time-strike);
        float radius = length(p-center);
        float wave = radius - age*3.4;
        float ripple = exp(-abs(wave)*13.0) + 0.45*exp(-abs(wave+0.29)*21.0);
        ripple *= 1.0-smoothstep(0.22,1.3,age);
        float flash = exp(-radius*2.3-7.0*age);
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
        float line = 1.0-smoothstep(0.0,0.16,ridge);
        float glint = line*pow(flow,3.0);
        float field = 0.5+0.5*x*y;
        vec3 color = vec3(0.018,0.045,0.155) + vec3(0.0,0.14,0.24)*field;
        color += vec3(0.03,0.28,0.43)*exp(-ridge*5.0)*(0.24+flow);
        color += vec3(0.43,0.87,1.0)*(glint+0.65*ripple+flash);
        float edge = smoothstep(0.19,1.0,mask+0.15*z);
        gl_FragColor = vec4(color*edge*(0.6+0.55*glow),edge*0.28);
      }`
  });
}
