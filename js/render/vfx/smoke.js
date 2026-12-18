import * as THREE from 'three';
import { mulberry32 } from '../../rng.js';

// March through a bounded volume above the showroom's flat clearing.
export function smokeVolume(renderer, mask, shared) {
  const random = mulberry32(519);
  const noise = new THREE.Data3DTexture(Uint8Array.from({length:32**3},()=>random()*256),32,32,32);
  noise.format = THREE.RedFormat;
  noise.wrapS = noise.wrapT = noise.wrapR = THREE.RepeatWrapping;
  noise.minFilter = noise.magFilter = THREE.LinearFilter;
  noise.needsUpdate = true;

  const uniforms = {
    ...shared, volumeNoise:{value:noise}, daylight:renderer.surf.ice.mesh.material.uniforms.daylight,
    plume:{value:false}, clock:{value:0}, source:{value:new THREE.Vector2()},
    density:{value:1}, opacity:{value:1}, brightness:{value:1}, height:{value:1},
  };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, depthTest:false, side:THREE.BackSide,
    defines:{ STEPS:renderer.lowPower ? 14 : 28 },
    vertexShader:`
      varying vec3 world;
      void main(){
        world = (modelMatrix*vec4(position,1.)).xyz;
        gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:mask + `
      varying vec3 world;
      uniform highp sampler3D volumeNoise;
      uniform float clock, density, opacity, brightness, daylight, height;
      uniform vec2 source;
      uniform bool plume;
      float grain(vec3 p){ return texture(volumeNoise,p/32.).r; }
      void main(){
        vec3 ray = normalize(world-cameraPosition);
        vec3 eye = cameraPosition-vec3(spreadArea.x,0.,spreadArea.y);
        vec3 extent = vec3(spreadArea.z,height,spreadArea.z);
        vec3 a = (vec3(-extent.x,0.,-extent.z)-eye)/ray;
        vec3 b = (extent-eye)/ray;
        vec3 nearHit = min(a,b);
        float start = max(0.,max(nearHit.x,max(nearHit.y,nearHit.z)));
        float stepSize = (length(world-cameraPosition)-start)/float(STEPS);
        float jitter = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
        vec3 base = plume ? vec3(.54,.51,.49) : vec3(.81,.89,.94);
        base *= mix(vec3(.39,.49,.69),vec3(1.),daylight)*brightness;
        vec4 sum = vec4(0.);
        for(int i=0;i<STEPS;i++){
          vec3 p = eye+ray*(start+(float(i)+jitter)*stepSize);
          float h = p.y/height;
          vec2 uv = p.xz/spreadArea.z;
          float edge = 1.-smoothstep(.65,1.,length(uv));
          if(edge<=0.) continue;
          float front = coverageAt(uv);
          if(front<=0.) continue;
          vec3 flow = plume ? vec3(.12,.62,-.06) : vec3(.22,.015,-.09);
          vec3 q = (p-flow*clock)*(plume ? 1.65 : 1.3);
          q.y *= plume ? 1. : 2.4;
          vec3 curl = vec3(grain(q*.78),grain(q*.78+7.),grain(q*.78-5.))-.5;
          q += curl*1.25;
          float n = .56*grain(q)+.29*grain(q*2.15+clock*.12)+.15*grain(q*4.3);
          float shape = edge*front*(1.-smoothstep(.32,1.,h));
          if(plume){
            vec2 axis = source*(1.-.55*h)+vec2(.32,-.12)*h;
            float radius = length(uv-axis+curl.xz*(.08+.28*h));
            shape *= 1.-smoothstep(.02,.21+.55*h,radius);
          }
          float mass = shape*smoothstep(.38,.69,n-.09*h);
          // Light the upper faces of billows with a second sample toward the sky.
          float sky = grain(q+vec3(.12,.48,.09));
          float alpha = 1.-exp(-mass*density*stepSize*(plume ? 5. : 7.));
          float light = .68+.52*h+.66*(n-sky)+.42*curl.y;
          sum += (1.-sum.a)*alpha*vec4(base*light,1.);
          if(sum.a>.995) break;
        }
        gl_FragColor = vec4(sum.rgb/max(sum.a,.0001),sum.a*opacity);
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
      uniforms.source.value.set(values.x,values.z);
      uniforms.clock.value = seconds*values.speed;
      uniforms.height.value = mesh.scale.y = values.height*(uniforms.plume.value ? 2.85 : .85)*Math.sqrt(values.intensity);
      mesh.visible = values.intensity > 0;
      uniforms.opacity.value = 1-values.transparency;
      uniforms.density.value = values.intensity*values.density;
      uniforms.brightness.value = values.brightness;
    }
  };
}
