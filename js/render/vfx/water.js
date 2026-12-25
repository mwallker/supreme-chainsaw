import * as THREE from 'three';

// Shared world coordinates keep reflected crests and the charge in phase.
export const waves = `
  float waterHash(vec2 cell) {
    vec3 n = fract(cell.xyx*vec3(0.1031,0.1030,0.0973));
    n += dot(n,n.yzx + 33.33);
    return fract((n.x+n.y)*n.z);
  }
  float current(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.0-2.0*f);
    return 2.0*mix(mix(waterHash(i),waterHash(i+vec2(1,0)),f.x),
                   mix(waterHash(i+vec2(0,1)),waterHash(i+vec2(1)),f.x),f.y)-1.0;
  }
  // Two trains of short waves that cross at a flat angle. They run against each other at the same speed, so that the water does not seem to
  // slide one way. With one train alone it looks combed, and with round waves like smoke.
  float ripples(vec2 p, float t) {
    return 0.74*(current(mat2(0.93,0.36,-0.36,0.93)*p*vec2(1.0,2.9) + vec2(-0.10,-0.66)*t)
               + current(mat2(0.36,0.93,-0.93,0.36)*p*vec2(1.1,2.7) + vec2(-0.11,0.62)*t));
  }
  // The swell is slow and wide, and bends the ripples on it. The points where two trains cross slide sideways, so the finer ripples get
  // their time backwards and slide the other way.
  vec3 waterWaves(vec2 p, float t) {
    float swell = current(p*0.49 + vec2(0.08,-0.13)*t);
    vec2 q = p + vec2(0.21,-0.16)*swell;
    float chop = ripples(q*1.4,0.8*t);
    float wind = ripples(q*3.4 + 0.15*chop,-1.2*t);
    return vec3(swell,chop,wind);
  }`;

// Retain scene lighting, shadows and fog on puddles. Open water is painted by river.js.
export function shadeWater(material, clock) {
  material.customProgramCacheKey = () => 'water-puddle';
  material.onBeforeCompile = shader => {
    shader.uniforms.waterTime = clock;
    shader.vertexShader = 'varying vec2 waterPos;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nwaterPos = (modelMatrix*vec4(position,1.0)).xz;'
    );
    shader.fragmentShader = `varying vec2 waterPos;
      uniform float waterTime;
      ${waves}
    ` + shader.fragmentShader.replace('#include <normal_fragment_begin>', `
      #include <normal_fragment_begin>
      vec3 w = waterWaves(waterPos, waterTime);
      float slope = dot(w,vec3(0.26,0.52,0.22));
      vec3 tilt = vec3(w.y*0.095,0.0,0.16*slope);
      normal = normalize(normal + mat3(viewMatrix)*tilt);
      float grazing = 1.0-max(0.0,dot(normal,normalize(vViewPosition)));
      float facet = smoothstep(-0.26,-0.14,slope) + smoothstep(0.24,0.34,slope);
      diffuseColor.rgb *= 0.75 + 0.12*facet + 0.15*w.x;
      diffuseColor.rgb += vec3(0.025,0.10,0.15)*grazing;
      float shine = w.z + 0.50*w.y + 0.27*w.x;
      float glint = 0.7*smoothstep(1.06,1.42,shine);
      totalEmissiveRadiance += vec3(0.002,0.014,0.022)*(0.16*facet + grazing + glint);
      diffuseColor.rgb += vec3(0.22,0.40,0.45)*glint;
      diffuseColor.a *= 1.0+0.18*glint;
    `);
  };
  return material;
}

// One instanced burst. Sample the ballistic path from the strike clock so
// pause, replay and frame-rate changes keep the spray aligned with the wake.
export function waterSpray(origin, seed) {
  const mesh = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial({ color: '#b8faff', toneMapped: false }),
    22
  );
  mesh.position.copy(origin);
  mesh.frustumCulled = false;
  const drop = new THREE.Object3D();
  const drops = Array.from({length:mesh.count}, (_,i) => {
    const a = i*2.4 + seed*0.001;
    const speed = 1.65 + 0.87*Math.sin(5.3*i);
    return { x:Math.cos(a)*speed, z:Math.sin(a)*speed, y:2.55+0.94*Math.cos(3.7*i), size:0.029+0.012*Math.sin(2.1*i) };
  });
  function update(k) {
    const t = k*0.72;
    drops.forEach(({x,y,z,size},i) => {
      const height = t*(y-4.9*t);
      const width = size*Math.min(1,Math.max(0,height)*10);
      drop.position.set(x*t,height,z*t);
      drop.scale.set(width,width*1.65,width);
      drop.rotation.set(0,0,t*5+i);
      drop.updateMatrix();
      mesh.setMatrixAt(i,drop.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }
  return { mesh, update };
}
