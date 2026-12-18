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
  // Wind stretches small ripples across the slower, bending swell.
  vec3 waterWaves(vec2 p, float t) {
    float swell = current(p*0.49 + vec2(0.08,-0.13)*t);
    vec2 q = mat2(0.86,0.51,-0.51,0.86)*p;
    q.y += 0.26*swell;
    float chop = current(q*vec2(1.45,3.8) - vec2(0.26,0.76)*t);
    q.y += 0.055*chop;
    float wind = current(q*vec2(3.1,13.4) + vec2(0.45,-1.62)*t);
    return vec3(swell,chop,wind);
  }`;

// Sample the terrain lattice directly so shallows follow irregular banks.
export function openWater(clock, { S, NX, NZ, h }, level) {
  const depths = Uint8Array.from(h, y => Math.round(255*THREE.MathUtils.clamp(level-y+0.12,0,1)));
  const bed = new THREE.DataTexture(depths,NX,NZ,THREE.RedFormat);
  bed.minFilter = bed.magFilter = THREE.LinearFilter;
  bed.needsUpdate = true;
  const material = new THREE.MeshStandardMaterial({
    color:'#216e95', transparent:true, opacity:0.72, roughness:0.36, metalness:0.08
  });
  material.addEventListener('dispose', () => bed.dispose());
  return shadeWater(material,clock,{ bed, size:new THREE.Vector3(NX,NZ,S) });
}

// Retain scene lighting, shadows and fog on both puddles and open water.
export function shadeWater(material, clock, terrain) {
  material.customProgramCacheKey = () => terrain ? 'water-open' : 'water-puddle';
  material.onBeforeCompile = shader => {
    shader.uniforms.waterTime = clock;
    if (terrain) {
      shader.defines.WATER_BED = 1;
      shader.uniforms.bed = { value:terrain.bed };
      shader.uniforms.grid = { value:terrain.size };
    }
    shader.vertexShader = 'varying vec2 waterPos;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nwaterPos = (modelMatrix*vec4(position,1.0)).xz;'
    );
    shader.fragmentShader = `varying vec2 waterPos;
      uniform float waterTime;
      #ifdef WATER_BED
        uniform sampler2D bed;
        uniform vec3 grid;
      #endif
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
      #ifdef WATER_BED
        float depth = texture2D(bed,(waterPos/grid.z+0.5)/grid.xy).r-0.12;
        float shoal = 1.0-smoothstep(0.0,0.34,depth+0.045*w.x);
        diffuseColor.rgb *= mix(vec3(0.62,0.66,0.84),vec3(1.3,1.52,1.1),shoal);
        float wash = depth+0.024*w.y+0.012*w.z;
        float foam = (1.0-smoothstep(0.005,0.018,abs(wash-0.026)))*smoothstep(-0.44,0.55,w.x+w.z);
        diffuseColor.rgb += vec3(0.30,0.45,0.43)*foam;
        diffuseColor.a += 0.18*foam-0.12*shoal;
      #endif
      float shine = w.z + 0.50*w.y + 0.27*w.x;
      float glint = smoothstep(0.99,1.14,shine);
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
