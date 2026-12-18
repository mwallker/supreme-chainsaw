import * as THREE from 'three';

// A cluster of moving ellipsoids gives each cloud a scalloped silhouette.
// Coordinates are fractions of the clearing radius and the effect height.
function animate(puffs, plume, t, x, z) {
  for (let i=0; i<puffs.length; i++) {
    const group = Math.floor(i/4), lobe = i%4;
    const angle = group*2.4 + lobe*2.094 + .45*t;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    if (plume) {
      const age = (group/(puffs.length/4) + t*.21)%1;
      const scale = Math.sin(Math.PI*Math.pow(age,1.35));
      const size = (.09+.21*age)*Math.pow(scale,.45);
      const offset = lobe ? size*(lobe===3 ? 1.48 : .86) : 0;
      const bend = 5*age-t*1.6;
      puffs[i].set(
        x*(1-.65*age)+age*(.34+.16*Math.sin(bend))+dx*offset,
        .81*age+size*.22*Math.sin(angle),
        z*(1-.65*age)+age*(-.14+.15*Math.cos(bend))+dz*offset,
        size*[1,.74,.62,.32][lobe]);
    } else {
      const phase = group*2.4+.12*t;
      const distance = .59*Math.sqrt(group/(puffs.length/4));
      const size = .32+.055*Math.sin(group*4+t*.8);
      const offset = lobe ? size*.82 : 0;
      puffs[i].set(
        distance*Math.cos(phase)+dx*offset,
        .24+.09*Math.sin(angle)+.09*Math.cos(phase*3),
        distance*Math.sin(phase)+dz*offset,
        size*[1,.76,.58,.41][lobe]);
    }
  }
}

export function smokeVolume(renderer, mask, shared) {
  const puffs = Array.from({length:renderer.lowPower ? 24 : 36},()=>new THREE.Vector4());
  const uniforms = {
    ...shared, puffs:{value:puffs}, daylight:renderer.surf.ice.mesh.material.uniforms.daylight,
    plume:{value:false}, density:{value:1}, opacity:{value:1}, brightness:{value:1}, height:{value:1},
  };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, depthTest:false, side:THREE.BackSide,
    defines:{ COUNT:puffs.length },
    vertexShader:`
      varying vec3 world;
      void main(){
        world = (modelMatrix*vec4(position,1.)).xyz;
        gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:mask + `
      varying vec3 world;
      uniform vec4 puffs[COUNT];
      uniform float density, opacity, brightness, daylight, height;
      uniform bool plume;

      void main(){
        vec3 bounds = vec3(spreadArea.z,height,spreadArea.z);
        vec3 aspect = plume ? vec3(1.,.79,1.) : vec3(1.54,.87,.74);
        vec3 eye = (cameraPosition-vec3(spreadArea.x,0.,spreadArea.y))/bounds;
        vec3 view = normalize(world-cameraPosition);
        vec3 ray = normalize(view/(bounds*aspect));
        float nearest = 1e5;
        float depth = 0.;
        vec3 normal = vec3(0.);
        float elevation = 0.;
        // Intersect analytically so even thin wisps have a clean, stable edge.
        for(int i=0;i<COUNT;i++){
          vec3 center = (puffs[i].xyz-eye)/aspect;
          float d = dot(center,ray);
          vec3 lateral = ray*d-center;
          float r = puffs[i].w;
          float chord = r*r-dot(lateral,lateral);
          if(chord<=0.) continue;
          float halfWidth = sqrt(chord);
          float hit = d-halfWidth;
          vec3 p = eye+ray*aspect*hit;
          if(p.y<0. || p.y>1.) continue;
          float fade = (1.-smoothstep(.82,1.,length(p.xz)))*coverageAt(p.xz);
          if(fade<=0.) continue;
          depth += halfWidth*fade;
          // Blend adjoining lobes before quantizing the light to keep
          // their shared shadow shapes continuous during motion.
          float blend = smoothstep(-.105,.105,nearest-hit);
          normal = mix(normal,normalize((lateral-ray*halfWidth)/aspect),blend);
          elevation = mix(elevation,p.y,blend);
          nearest = min(nearest,hit);
        }
        if(depth<=0.) discard;

        // Ink shadows, broad midtones and a narrow sunlit crescent.
        normal = normalize(normal);
        float sun = dot(normal,normalize(vec3(-.72,.8,.42)));
        float rim = 1.-max(0.,dot(normal,-ray));
        float tone = sun+.35*elevation;
        vec3 shade = plume ? vec3(.225,.216,.32) : vec3(.39,.55,.73);
        vec3 mid = plume ? vec3(.425,.42,.55) : vec3(.65,.83,.92);
        vec3 light = plume ? vec3(.71,.68,.76) : vec3(.89,.97,1.);
        vec3 color = mix(shade,mid,smoothstep(.02,.07,tone));
        color = mix(color,light,smoothstep(.74,.79,tone));
        color = mix(color,plume ? vec3(1.,.96,.84) : vec3(1.),smoothstep(.93,.99,sun+rim*.48));
        color *= mix(vec3(.43,.56,.81),vec3(1.),daylight)*brightness;
        float alpha = (1.-exp(-depth*density*12.))*opacity;
        gl_FragColor = vec4(color,alpha*(plume ? 1. : .65));
      }`
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2,1,2).translate(0,.5,0),material);
  mesh.visible = false;
  renderer.scene.add(mesh);
  let active = false;
  return {
    select(preset,x,z,radius) {
      active = preset?.volume === true;
      mesh.visible = active;
      uniforms.plume.value = preset?.to === 'smoke';
      mesh.position.set(x,0,z);
      mesh.scale.set(radius,1,radius);
    },
    update(seconds,values) {
      if (!active) return;
      const plume = uniforms.plume.value;
      animate(puffs,plume,seconds*values.speed,values.x,values.z);
      uniforms.height.value = mesh.scale.y = values.height*(plume ? 2.85 : .85)*Math.sqrt(values.intensity);
      mesh.visible = values.intensity > 0;
      uniforms.opacity.value = 1-values.transparency;
      uniforms.density.value = values.intensity*values.density;
      uniforms.brightness.value = values.brightness;
    }
  };
}
