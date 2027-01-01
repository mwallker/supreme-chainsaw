import { SURFACE } from '../../gameplay/enums.js';
import { SPREAD } from '../enums.js';
import { smokeVolume } from './smoke.js';
import * as THREE from 'three';
import { bakeArrival, origins, ignitionAt } from './transitions.js';
import { spreadMask, surfaceMask, revealVertex, revealFragment, rainVertex, rainFragment } from '../shaders/transitions.glsl.js';

// Keep the ice sheet and instanced crystals on the same front. Sample the
// root of each crystal so a single shard fades in as a whole.
function reveal(material, uniforms, {instanced, inverse, glow} = {}) {
  Object.assign(material.uniforms,uniforms);
  material.vertexShader = 'varying vec2 spreadPosition;\n' +
    material.vertexShader.replace('void main() {', revealVertex(instanced));
  material.fragmentShader = surfaceMask + material.fragmentShader.replace('void main()', 'void shadeSurface()') + revealFragment(glow,inverse);
}

// A shallow film reflects the sky, with a bright meniscus where drops merge.
function rainMaterial(uniforms, daylight, skyNoise, outline) {
  return new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, vertexColors:true, toneMapped:false,
    uniforms:{...uniforms,...outline,daylight,skyNoise:{value:skyNoise}},
    vertexShader:rainVertex,
    fragmentShader:surfaceMask + rainFragment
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
  const clouds = smokeVolume(r,spreadMask,u);
  reveal(r.surf.ice.mesh.material,u);
  reveal(r.p.iceChips.mesh.material,u,{instanced:true});
  reveal(r.surf.fire.mesh.material,u,{glow:true});
  // Reuse the footprint and animated oil uniforms without touching the oil scene.
  const oil = r.surf.oil.mesh.material;
  const fuel = new THREE.Mesh(r.surf.fire.mesh.geometry,oil.clone());
  // The oil layer is empty here, so take the outline of the fire that replaces it.
  fuel.material.uniforms = {...oil.uniforms,...r.surf.fire.U};
  reveal(fuel.material,u,{inverse:true});
  fuel.frustumCulled = false;
  fuel.visible = false;
  fuel.renderOrder = r.surf.fire.mesh.renderOrder-.05;
  fuel.name = 'Surfaces/Oil';
  r.scene.add(fuel);
  const water = r.surf.water.mesh;
  const puddle = water.material;
  const rain = rainMaterial(u,r.surf.ice.mesh.material.uniforms.daylight,noise,r.surf.water.U);

  const fields = {
    duration:['Duration (s)',5,1,12,0.1],
    noiseAmount:['Noise strength',0.8,0,1,0.01],
    scale:['Noise size',0.16,0.03,0.5,0.01],
    softness:['Edge softness',0.035,0.005,0.15,0.005],
    x:['Origin X',0,-0.6,0.6,0.01,SPREAD.POINT],
    z:['Origin Z',0,-0.6,0.6,0.01,SPREAD.POINT],
    intensity:['Intensity',1,0,2,0.01,'volume'],
    density:['Density',1,0,2,0.01,'volume'],
    transparency:['Transparency',0.08,0,1,0.01,'volume'],
    brightness:['Brightness',1,0.3,1.8,0.01,'volume'],
    height:['Height',1,0.2,1.6,0.01,'volume'],
    speed:['Speed',1,0,2,0.01,'volume'],
    drops:['Rain spots',24,2,64,1,SPREAD.SPOTS],
    seed:['Rain seed',17,1,100,1,SPREAD.SPOTS],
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
      if (mode && mode !== "volume") dirty = true;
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
      r.liveTransitions = !active; // the demos draw their own front; the game's per-cell one would double it
      clouds.select(active,x,z,radius);
      panel.querySelector('strong').textContent = active?.volume ? active.label : 'Surface transition';
      fuel.visible = active?.from === SURFACE.OIL;
      r.flameGrowth = fuel.visible ? flameGrowth : null;
      water.material = active?.to === SURFACE.WATER ? rain : puddle;
      panel.hidden = !active;
      u.progress.value = active ? 0 : 1;
      if (!active) return;
      u.spreadArea.value.set(x,z,radius);
      for (const row of controls.querySelectorAll('[data-mode]')) {
        row.hidden = row.dataset.mode === 'volume' ? !active.volume : row.dataset.mode !== active.spread;
      }
      dirty = true;
    },
    update(seconds) {
      if (!active) return;
      clouds.update(seconds,values);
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
