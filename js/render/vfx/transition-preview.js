import * as THREE from 'three';
import { waves } from './water.js';
import { bakeArrival, origins, ignitionAt } from './transitions.js';

const mask = `
  varying vec2 spreadPosition;
  uniform sampler2D arrivalMap, spreadNoise;
  uniform vec3 spreadArea;
  uniform float progress, softness, noiseAmount, noiseScale;
  float coverage() {
    if (progress >= 1.0) return 1.0;
    if (progress <= 0.0) return 0.0;
    vec2 p = (spreadPosition-spreadArea.xy)/spreadArea.z;
    float arrival = texture2D(arrivalMap,p*0.5+0.5).r;
    vec2 uv = p*noiseScale;
    float grain = 0.7*texture2D(spreadNoise,uv).r
                + 0.3*texture2D(spreadNoise,uv*3.1+0.37).r;
    // Keep source points anchored and the last edge inside the timeline.
    arrival += noiseAmount*(grain-0.5)*min(arrival,1.0-arrival)*1.9;
    float front = mix(-softness,1.0+softness,progress);
    return smoothstep(arrival-softness,arrival+softness,front);
  }
`;

// Keep the ice sheet and instanced crystals on the same front. Sample the
// root of each crystal so a single shard fades in as a whole.
function reveal(material, uniforms, {instanced, inverse, glow} = {}) {
  Object.assign(material.uniforms,uniforms);
  material.vertexShader = 'varying vec2 spreadPosition;\n' +
    material.vertexShader.replace('void main() {', `void main() {
      spreadPosition = ${instanced ? 'instanceMatrix[3].xz' : 'position.xz'};`);
  material.fragmentShader = mask + material.fragmentShader.replace('void main()', 'void shadeSurface()') + `
    void main() {
      shadeSurface();
      float amount = coverage();
      ${glow ? 'gl_FragColor.rgb += hotCoal * (4.0 * amount * (1.0-amount));' : ''}
      gl_FragColor.a *= ${inverse ? '1.0-amount' : 'amount'};
    }`;
}

// A shallow film reflects the sky, with a bright meniscus where drops merge.
function rainMaterial(uniforms, clock, daylight) {
  return new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, vertexColors:true, toneMapped:false,
    uniforms:{...uniforms,clock,daylight},
    vertexShader:`
      varying vec2 spreadPosition;
      varying float wet;
      void main() {
        spreadPosition = position.xz;
        wet = color.a;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);
      }`,
    fragmentShader:mask + waves + `
      varying float wet;
      uniform float clock, daylight;
      void main() {
        float amount = coverage();
        vec3 w = waterWaves(spreadPosition,clock);
        float slope = dot(w,vec3(0.35,0.8,0.5));
        vec3 sky = mix(vec3(0.045,0.25,0.39),vec3(0.34,0.76,0.89),
                       smoothstep(-0.45,0.85,slope));
        float rim = 4.0*amount*(1.0-amount);
        float shine = smoothstep(0.87,0.97,slope);
        sky += vec3(0.53,0.75,0.83)*(shine+0.65*rim);
        gl_FragColor = vec4(sky*mix(vec3(0.36,0.48,0.72),vec3(1.0),daylight),
                            wet*amount*(1.32+0.35*shine));
      }`
  });
}

export function transitionPreview(r, panel, key) {
  const side = 256;
  const map = new THREE.DataTexture(new Uint8Array(side*side),side,side,THREE.RedFormat);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  const noise = r.p.flame.mesh.material.uniforms.noiseMap.value;
  const u = {
    arrivalMap:{value:map}, spreadNoise:{value:noise}, spreadArea:{value:new THREE.Vector3()},
    progress:{value:1}, softness:{value:0}, noiseAmount:{value:0}, noiseScale:{value:0},
  };
  reveal(r.surf.ice.mesh.material,u);
  reveal(r.p.iceChips.mesh.material,u,{instanced:true});
  reveal(r.surf.fire.mesh.material,u,{glow:true});
  // Reuse the footprint and animated oil uniforms without touching the oil scene.
  const oil = r.surf.oil.mesh.material;
  const fuel = new THREE.Mesh(r.surf.fire.mesh.geometry,oil.clone());
  fuel.material.uniforms = {...oil.uniforms};
  reveal(fuel.material,u,{inverse:true});
  fuel.frustumCulled = false;
  fuel.visible = false;
  fuel.renderOrder = r.surf.fire.mesh.renderOrder-1;
  r.scene.add(fuel);
  const water = r.surf.water.mesh;
  const puddle = water.material;
  const rain = rainMaterial(u,r.waterTime,r.surf.ice.mesh.material.uniforms.daylight);

  const fields = {
    duration:['Duration (s)',5,1,12,0.1],
    noiseAmount:['Noise strength',0.8,0,1,0.01],
    scale:['Noise size',0.16,0.03,0.5,0.01],
    softness:['Edge softness',0.035,0.005,0.15,0.005],
    x:['Origin X',0,-0.6,0.6,0.01,'point'],
    z:['Origin Z',0,-0.6,0.6,0.01,'point'],
    drops:['Rain spots',24,2,64,1,'spots'],
    seed:['Rain seed',17,1,100,1,'spots'],
  };
  const values = {};
  let saved, active, dirty = true;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
  const controls = panel.querySelector('.controls');
  for (const [name,[label,initial,min,max,step,mode]] of Object.entries(fields)) {
    const row = document.createElement('label');
    const input = document.createElement('input');
    const output = document.createElement('output');
    Object.assign(input,{type:'range',name,min,max,step,value:Number.isFinite(saved?.[name]) ? saved[name] : initial});
    if (mode) row.dataset.mode = mode;
    input.oninput = () => {
      values[name] = +input.value;
      output.value = input.value;
      if (mode) dirty = true;
    };
    input.onchange = () => {
      try { localStorage.setItem(key,JSON.stringify(values)); } catch {}
    };
    input.oninput();
    row.append(label,output,input);
    controls.append(row);
  }
  const file = panel.querySelector('[type=file]');
  const error = panel.querySelector('[role=status]');
  let pixels = noise.image;
  function flameGrowth(wx,wz) {
    const area = u.spreadArea.value;
    const x = (wx-area.x)/area.z, z = (wz-area.y)/area.z;
    const i = Math.floor((x+1)*side/2), j = Math.floor((z+1)*side/2);
    return ignitionAt(x,z,map.image.data[j*side+i]/255,u.progress.value,pixels,
      u.noiseScale.value,values.noiseAmount,values.softness);
  }
  function setNoise(texture) {
    pixels = noise.image;
    if (texture !== noise) {
      const {width,height} = texture.image;
      const ctx = new OffscreenCanvas(width,height).getContext('2d');
      ctx.drawImage(texture.image,0,0);
      pixels = ctx.getImageData(0,0,width,height);
    }
    if (u.spreadNoise.value !== noise) u.spreadNoise.value.dispose();
    u.spreadNoise.value = texture;
    error.textContent = '';
  }
  file.onchange = async () => {
    const image = file.files[0];
    if (!image) return setNoise(noise);
    try {
      const bitmap = await createImageBitmap(image);
      if (image !== file.files[0]) { bitmap.close(); return; }
      const texture = new THREE.Texture(bitmap);
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.minFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
      texture.needsUpdate = true;
      texture.addEventListener('dispose',()=>bitmap.close());
      setNoise(texture);
    } catch {
      if (image === file.files[0]) {
        setNoise(noise);
        error.textContent = 'Could not load image. Using built-in noise.';
      }
    }
  };
  panel.querySelector('button').onclick = () => {
    file.value = '';
    setNoise(noise);
    for (const input of controls.querySelectorAll('input')) {
      input.value = fields[input.name][1];
      input.oninput();
    }
    controls.querySelector('input').onchange();
  };
  return {
    get duration() { return values.duration; },
    select(preset,x,z,radius) {
      active = preset;
      fuel.visible = active?.from === 'oil';
      r.flameGrowth = fuel.visible ? flameGrowth : null;
      water.material = active?.to === 'water' ? rain : puddle;
      panel.hidden = !active;
      u.progress.value = active ? 0 : 1;
      if (!active) return;
      u.spreadArea.value.set(x,z,radius);
      for (const row of controls.querySelectorAll('[data-mode]')) row.hidden = row.dataset.mode !== active.spread;
      dirty = true;
    },
    update(seconds) {
      if (!active) return;
      if (dirty) {
        const data = new Float32Array(side*side);
        bakeArrival(data,side,origins(active.spread,values));
        map.image.data.set(data);
        map.needsUpdate = true;
        dirty = false;
      }
      u.noiseAmount.value = values.noiseAmount;
      u.noiseScale.value = 1/(values.scale*(u.spreadNoise.value === noise ? 128 : 1));
      u.softness.value = values.softness;
      u.progress.value = Math.min(1,seconds/values.duration);
    }
  };
}
