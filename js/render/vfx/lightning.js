import * as THREE from 'three';

// Pack a strike, its forks and the contact splinters into one strip batch.
// Store the centerline in world space and expand across the view in the shader.
export function lightning(paths, seed, settings) {
  const pos = [], axes = [], tex = [], indices = [];
  let state = seed | 0;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  function strip(a, b, steps, width, scatter, taper) {
    const points = [];
    for (let i = 0; i <= steps; i++) {
      const p = a.clone().lerp(b, i/steps);
      if (i && i !== steps) {
        p.x += (random()-0.5)*scatter;
        p.y += (random()-0.35)*scatter;
        p.z += (random()-0.5)*scatter;
      }
      points.push(p);
    }
    const phase = random()*10;
    // Each segment gets a rounded cap. Shared strips can fold inside out
    // when an oblique camera projects a sharp bend onto itself.
    for (let i = 0; i < steps; i++) {
      const k = pos.length/3, u = (i+0.5)/steps;
      const radius = width*(1-u*taper)*(0.78+0.44*random());
      for (const end of [0,1]) for (const sign of [-1,1]) {
        pos.push(...points[i].toArray());
        axes.push(...points[i+1].toArray(), radius);
        tex.push(end, sign, phase+i);
      }
      indices.push(k,k+1,k+2,k+2,k+1,k+3);
    }
    return points;
  }
  for (const {start,end,surface} of paths) {
    if (surface) {
      strip(start,end,5,0.065,0.145,0.65);
      continue;
    }
    const length = start.distanceTo(end);
    const count = Math.max(5,Math.round(length*4.5));
    const spine = strip(start,end,count,0.195,Math.min(0.46,length*0.16),0.18);
    for (let i = 2; i < count-1; i += 5) {
      const tip = spine[i].clone().lerp(end,0.32);
      tip.x += (random()-0.5)*0.9;
      tip.y += (random()-0.5)*1.6;
      tip.z += (random()-0.5)*0.9;
      strip(spine[i],tip,4,0.094,0.16,0.96);
    }
    for (let i = 0; i < 10; i++) {
      const a = i*2.4, r = 0.18+0.4*random();
      const tip = end.clone().add(new THREE.Vector3(Math.cos(a)*r,random()*0.48-0.18,Math.sin(a)*r));
      strip(end,tip,2,0.14,0.10,1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('axis',new THREE.Float32BufferAttribute(axes,4));
  geo.setAttribute('pattern',new THREE.Float32BufferAttribute(tex,3));
  geo.setIndex(indices);
  const {start, end} = paths[0];
  const mat = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, side:THREE.DoubleSide, forceSinglePass:true,
    toneMapped:false, premultipliedAlpha:true,
    uniforms:{ origin:{value:start}, target:{value:end}, age:{value:0}, glow:{value:settings.glow}, pulse:{value:1} },
    vertexShader:`
      attribute vec4 axis;
      attribute vec3 pattern;
      varying vec4 v;
      uniform vec3 origin, target;
      uniform float age;
      vec3 displace(vec3 p) {
        // Shared points move together on the second pulse. Lock both contacts.
        float offset = min(0.06,0.12*min(distance(p,origin),distance(p,target)));
        float phase = dot(p,vec3(19.2,12.4,8.5));
        return p + offset*smoothstep(0.22,0.33,age)*sin(phase+vec3(2.0,4.0,0.0));
      }
      void main() {
        vec4 a = viewMatrix * vec4(displace(position),1.0);
        vec4 b = viewMatrix * vec4(displace(axis.xyz),1.0);
        vec2 delta = (b.xy/b.z - a.xy/a.z) * (a.z+b.z)*0.5;
        float len = length(delta);
        vec2 along = len>0.0001 ? delta/len : vec2(1.0,0.0);
        vec4 p = mix(a,b,pattern.x);
        float cap = pattern.x*2.0-1.0;
        p.xy += axis.w*(along*cap + vec2(-along.y,along.x)*pattern.y);
        gl_Position = projectionMatrix*p;
        v = vec4(pattern.x*len/axis.w+cap,pattern.y,len/axis.w,pattern.z);
      }`,
    fragmentShader:`
      uniform float age, glow, pulse;
      varying vec4 v;
      void main() {
        float d = length(vec2(v.x-clamp(v.x,0.0,v.z),v.y));
        float vein = abs(fract(v.x*0.43+v.w*0.37-age*3.0)-0.5);
        float core = 1.0-smoothstep(0.045,0.115,d);
        float blue = 1.0-smoothstep(0.08,0.18+0.26*vein,d);
        float halo = pow(max(0.0,1.0-d),2.6);
        vec3 c = vec3(0.38,0.10,0.96)*halo + vec3(0.02,0.54,0.96)*blue;
        // Keep the soft fringe emissive so overlaps never hide the core.
        c *= glow*(1.0-core);
        c += vec3(1.0,0.99,0.92)*core;
        gl_FragColor = vec4(c,core+glow*halo*0.47*(1.0-core))*min(1.0,pulse);
      }`
  });
  const mesh = new THREE.Mesh(geo,mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  function update(age) {
    const second = Math.exp(-Math.pow((age-0.39)*12,2));
    mat.uniforms.age.value = age;
    mat.uniforms.glow.value = settings.glow;
    mat.uniforms.pulse.value = (1-age)*(0.58+0.55*Math.exp(-age*9)+0.87*second);
    return settings.flash*(6*Math.exp(-age*11)+3.0*second);
  }
  return { mesh, update };
}
