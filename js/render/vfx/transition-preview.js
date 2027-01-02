import { SURFACE } from '../../gameplay/enums.js';
import { SPREAD } from '../enums.js';
import { smokeVolume } from './smoke.js';
import * as THREE from 'three';
import { bakeArrival, origins, ignitionAt } from './transitions.js';
import { spreadMask, surfaceMask, revealVertex, revealFragment, rainVertex, rainFragment } from '../shaders/transitions.glsl.js';
import { keepJson, readJson } from '../../platform/storage.js';
import { createView, wrap } from '../../platform/view.js';
import { ELEMENT } from '../../platform/enums.js';
import { pixelsOf, readPicture } from '../../platform/canvas.js';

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
  const saved = readJson(key);
  let active, dirty = true;
  const box = wrap(panel), controls = box.firstWithClass('controls');
  const save = () => keepJson(key,values);
  for (const [name,[label,initial,min,max,step,mode]] of Object.entries(fields)) {
    const input = createView(ELEMENT.RANGE, { name, min, max, step, value: Number.isFinite(saved?.[name]) ? saved[name] : initial });
    const output = createView(ELEMENT.OUTPUT);
    const show = () => {
      values[name] = +input.value;
      output.set({ value: input.value });
      if (mode && mode !== "volume") dirty = true;
    };
    input.whenInput(show).whenChanged(save);
    show();
    controls.add(createView(ELEMENT.LABEL, mode ? { data: { mode } } : {}, label, output, input));
  }
  const file = box.firstOfKind(ELEMENT.FILE_FIELD);
  const error = box.firstWithRole('status');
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
      pixels = pixelsOf(texture.image);
    }
    if (u.spreadNoise.value !== noise) u.spreadNoise.value.dispose();
    u.spreadNoise.value = texture;
    error.setText('');
  }
  file.whenChanged(async () => {
    const image = file.chosenFile;
    if (!image) return setNoise(noise);
    try {
      const bitmap = await readPicture(image);
      if (image !== file.chosenFile) { bitmap.close(); return; }
      const texture = new THREE.Texture(bitmap);
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.minFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
      texture.needsUpdate = true;
      texture.addEventListener('dispose',()=>bitmap.close());
      setNoise(texture);
    } catch {
      if (image === file.chosenFile) {
        setNoise(noise);
        error.setText('Could not load image. Using built-in noise.');
      }
    }
  });
  box.firstOfKind(ELEMENT.BUTTON).press(() => {
    file.forgetFile();
    setNoise(noise);
    for (const input of controls.fields()) {
      const name = input.name;
      input.set({ value: fields[name][1] });
      values[name] = +input.value;
      input.parent().firstOfKind(ELEMENT.OUTPUT).set({ value: input.value });
    }
    dirty = true;
    save();
  });
  return {
    get duration() { return values.duration; },
    select(preset,x,z,radius) {
      active = preset;
      r.liveTransitions = !active; // the demos draw their own front; the game's per-cell one would double it
      clouds.select(active,x,z,radius);
      box.firstOfKind(ELEMENT.STRONG).setText(active?.volume ? active.label : 'Surface transition');
      fuel.visible = active?.from === SURFACE.OIL;
      r.flameGrowth = fuel.visible ? flameGrowth : null;
      water.material = active?.to === SURFACE.WATER ? rain : puddle;
      box.set({ hidden: !active });
      u.progress.value = active ? 0 : 1;
      if (!active) return;
      u.spreadArea.value.set(x,z,radius);
      for (const row of controls.children()) {
        const mode = row.data('mode');
        if (mode) row.set({ hidden: mode === 'volume' ? !active.volume : mode !== active.spread });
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
