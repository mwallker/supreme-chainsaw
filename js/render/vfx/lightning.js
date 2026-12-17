import * as THREE from 'three';

// Pack a strike, its forks and the contact splinters into one strip batch.
// Store the centerline in world space and expand across the view in the shader.
export function lightning(paths, seed, settings) {
  const pos = [], axes = [], tex = [], neighbors = [], indices = [];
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
    // Share a cross-section at each bend. Both segments meet at the
    // same edge so the glow is drawn only once along the seam.
    for (let i = 0; i <= steps; i++) {
      const k = pos.length/3;
      const radius = width*(1-i/steps*taper)*(i === steps ? 1 : 0.94+0.12*random());
      for (const sign of [-1,0,1]) {
        pos.push(...points[i].toArray());
        axes.push(...points[Math.max(0,i-1)].toArray(), radius);
        neighbors.push(...points[Math.min(steps,i+1)].toArray());
        tex.push(i, sign, phase);
      }
      if (i) {
        // Keep the filament on the path even where the wide fringe folds.
        indices.push(k-3,k-2,k,k,k-2,k+1, k-2,k-1,k+1,k+1,k-1,k+2);
      }
    }
    return points;
  }
  // Defer particle randomization until all paths are built so the same
  // strike seed retains its bends and fork locations.
  const bursts = [];
  for (const {start,end,surface} of paths) {
    if (surface) {
      const arc = strip(start,end,5,0.065,0.145,0.65);
      bursts.push([arc[2], 1, 0.38]);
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
      bursts.push([tip, 3, 0.56]);
    }
    bursts.push([end, 18, 1]);
    for (let i = 0; i < 10; i++) {
      const a = i*2.4, r = 0.18+0.4*random();
      const tip = end.clone().add(new THREE.Vector3(Math.cos(a)*r,random()*0.48-0.18,Math.sin(a)*r));
      strip(end,tip,2,0.14,0.10,1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('axis',new THREE.Float32BufferAttribute(axes,4));
  geo.setAttribute('following',new THREE.Float32BufferAttribute(neighbors,3));
  geo.setAttribute('pattern',new THREE.Float32BufferAttribute(tex,3));
  geo.setIndex(indices);
  const {start, end} = paths[0];
  const mat = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, side:THREE.DoubleSide, forceSinglePass:true,
    toneMapped:false, premultipliedAlpha:true,
    uniforms:{ origin:{value:start}, target:{value:end}, age:{value:0}, glow:{value:settings.glow}, pulse:{value:1} },
    vertexShader:`
      attribute vec4 axis;
      attribute vec3 following;
      attribute vec3 pattern;
      varying vec3 v;
      uniform vec3 origin, target;
      uniform float age;
      vec3 displace(vec3 p) {
        // Shared points move together on the second pulse. Lock both contacts.
        float offset = min(0.06,0.12*min(distance(p,origin),distance(p,target)));
        float phase = dot(p,vec3(19.2,12.4,8.5));
        return p + offset*smoothstep(0.22,0.33,age)*sin(phase+vec3(2.0,4.0,0.0));
      }
      vec2 projected(vec3 point) {
        vec4 p = viewMatrix * vec4(displace(point),1.0);
        return p.xy / -p.z;
      }
      void main() {
        vec4 p = viewMatrix * vec4(displace(position),1.0);
        vec2 center = p.xy / -p.z;
        vec2 incoming = center - projected(axis.xyz);
        vec2 outgoing = projected(following) - center;
        // Endpoints and segments seen end-on use the other tangent.
        if (length(incoming)<0.00001) incoming = outgoing;
        if (length(outgoing)<0.00001) outgoing = incoming;
        if (length(incoming)<0.00001) incoming = outgoing = vec2(1.0,0.0);
        vec2 before = normalize(incoming);
        vec2 sum = before + normalize(outgoing);
        vec2 tangent = length(sum)>0.0001 ? normalize(sum) : before;
        // Limit the miter at tight turns to avoid long spikes.
        float cosine = dot(tangent,before);
        float scale = 1.0 / max(0.65,cosine);
        float reach = min(length(incoming),length(outgoing)) * -p.z;
        float turn = abs(dot(vec2(-tangent.y,tangent.x),before));
        scale = min(scale, max(0.44,0.46*reach/max(axis.w*turn,0.0001)));
        p.xy += vec2(-tangent.y,tangent.x)*pattern.y*axis.w*scale;
        gl_Position = projectionMatrix*p;
        v = pattern;
      }`,
    fragmentShader:`
      uniform float age, glow, pulse;
      varying vec3 v;
      void main() {
        float d = abs(v.y);
        float vein = abs(fract(v.x*0.67+v.z*0.37-age*3.0)-0.5);
        // A narrow ivory filament with angular cyan and violet facets.
        // Keep only a faint outer glow beyond the painted edge.
        float core = 1.0-smoothstep(0.053,0.107,d);
        float cyan = 1.0-smoothstep(0.124,0.176,d-0.18*vein);
        float violet = 1.0-smoothstep(0.243,0.317,d-0.25*vein);
        float halo = 0.19*(1.0-smoothstep(0.26,0.73,d));
        float edge = glow*(0.78*violet + halo)*(1.0-core);
        vec3 band = mix(vec3(0.39,0.14,0.90),vec3(0.24,0.82,1.0),cyan);
        vec3 c = band*edge + vec3(1.0,0.99,0.92)*core;
        gl_FragColor = vec4(c,min(1.0,core+0.64*edge))*min(1.0,pulse);
      }`
  });
  const mesh = new THREE.Mesh(geo,mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.add(sparks(bursts, random, mat.uniforms.age));
  function update(age) {
    const second = Math.exp(-Math.pow((age-0.39)*12,2));
    mat.uniforms.age.value = age;
    mat.uniforms.glow.value = settings.glow;
    mat.uniforms.pulse.value = (1-age)*(0.58+0.55*Math.exp(-age*9)+0.87*second);
    return settings.flash*(6*Math.exp(-age*11)+3.0*second);
  }
  return { mesh, update };
}

// Tapered cyan and violet sparks share the strike clock for pause and replay.
// One mesh per event, released with the parent arc.
function sparks(bursts, random, age) {
  const positions = [], motion = [], timing = [], corners = [], indices = [];
  for (const [origin, count, scale] of bursts) {
    for (let i = 0; i < count; i++) {
      const angle = random()*Math.PI*2;
      const speed = scale*(0.36 + random()*0.72);
      const rise = scale*(0.2 + random()*0.74);
      const delay = (random()<0.3 ? 0.34 : 0) + random()*0.12;
      const duration = 0.30 + random()*0.23;
      const tint = random();
      const k = positions.length/3;
      for (let j = 0; j < 4; j++) {
        positions.push(origin.x, origin.y, origin.z);
        motion.push(Math.cos(angle)*speed, rise, Math.sin(angle)*speed, scale);
        timing.push(delay, duration, tint);
      }
      corners.push(-1,0, 0,-1, 0.55,0, 0,1);
      indices.push(k,k+1,k+2,k,k+2,k+3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('motion',new THREE.Float32BufferAttribute(motion,4));
  geo.setAttribute('timing',new THREE.Float32BufferAttribute(timing,3));
  geo.setAttribute('corner',new THREE.Float32BufferAttribute(corners,2));
  geo.setIndex(indices);
  const mat = new THREE.ShaderMaterial({
    uniforms: { age },
    transparent:true, depthWrite:false, toneMapped:false, blending:THREE.AdditiveBlending,
    vertexShader:`
      attribute vec4 motion;
      attribute vec3 timing;
      attribute vec2 corner;
      uniform float age;
      varying vec4 colorFade;
      void main() {
        float t = clamp((age-timing.x)/timing.y,0.0,1.0);
        float fade = smoothstep(0.0,0.12,t)*(1.0-smoothstep(0.48,1.0,t));
        vec3 gravity = vec3(0.0,-0.43*motion.w,0.0);
        vec4 p = viewMatrix*vec4(position + t*(motion.xyz + t*gravity),1.0);
        vec2 v = (mat3(viewMatrix)*(motion.xyz + 2.0*t*gravity)).xy;
        vec2 dir = length(v)>0.0001 ? normalize(v) : vec2(1.0,0.0);
        float size = (0.55+0.45*motion.w)*(1.0-0.58*t);
        p.xy += size*(dir*corner.x*0.095 + vec2(-dir.y,dir.x)*corner.y*0.017);
        gl_Position = projectionMatrix*p;
        colorFade = vec4(mix(vec3(0.52,0.28,1.0),vec3(0.52,0.98,1.0),timing.z),fade);
      }`,
    fragmentShader:`
      varying vec4 colorFade;
      void main() { gl_FragColor = colorFade; }`
  });
  const mesh = new THREE.Mesh(geo,mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}
