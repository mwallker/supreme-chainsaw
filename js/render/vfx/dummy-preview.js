import { CLIP } from '../enums.js';
import { createCreature } from '../models/world-models.js';
import { hx, hz } from '../../gameplay/hex.js';
import { wear } from './statuses.js';
import { STATUS } from '../../data/statuses.js';
import { SKILLS } from '../../gameplay/skills.js';
import { actions, skills, releaseAt } from './dummy-motion.js';
import { effect } from '../effects.js';
import { rehearse } from '../stages.js';

// Actions that are no ability, and the effect that goes with each.
const EXTRAS = { hit:'hit', knockback:'hit', craft:'sparkle', drink:'splash', revive:'splash' };

// A visual mixer only. Don't apply combat rules here, so even mutually
// exclusive effects can be inspected together without changing a campaign.
export function dummyPreview(panel, renderer, stage, effects, refresh) {
  const action = panel.querySelector('#dummyAction');
  const timeline = panel.querySelector('#dummyTime');
  const seconds = panel.querySelector('#dummySeconds');
  const surface = panel.querySelector('#dummySurface');
  const buttons = panel.querySelector('#dummyStatuses');
  const clear = panel.querySelector('#dummyClear');
  const note = panel.querySelector('#dummyNote');
  const query = new URLSearchParams(location.search);
  const selected = new Set((query.get('status') || '').split(',').filter(k=>Object.hasOwn(STATUS,k)));
  let model, actor;
  for (const [label,entries] of [['Actions',actions],['Skills',skills]]) {
    const group = document.createElement('optgroup');
    group.label = label;
    for (const id of Object.keys(entries)) group.append(new Option(SKILLS[id]?.n || actions[id],id));
    action.append(group);
  }
  for (const id of ['fire-patch','water','electrified-water','ice-sheet','oil-slick','poison-pool'])
    surface.add(new Option(effects[id].label,id));
  for (const [field,key] of [[action,'action'],[surface,'surface']]) {
    const value = query.get(key);
    if ([...field.options].some(o=>o.value === value)) field.value = value;
    field.onchange = refresh;
  }
  for (const step of [-1,1]) {
    panel.querySelector(step < 0 ? '#dummyPrev' : '#dummyNext').onclick = () => {
      action.selectedIndex = (action.selectedIndex+step+action.length)%action.length;
      refresh();
    };
  }
  for (const [id,status] of Object.entries(STATUS)) {
    const b = document.createElement('button');
    b.value = id;
    b.textContent = status.n;
    b.title = status.d;
    b.style.setProperty('--swatch',status.c);
    b.onclick = () => {
      if (!selected.delete(id)) selected.add(id);
      refresh();
    };
    buttons.append(b);
  }
  clear.onclick = () => { selected.clear(); refresh(); };

  return {
    remove() { model?.remove(); model = null; },
    rewind() { actor.age = 0; },
    setup() {
      const ground = effects[surface.value];
      ground?.apply();
      model?.remove();
      model = createCreature(renderer,'creature:dummy',{
        x:hx(stage.x,stage.y), z:hz(stage.x,stage.y), yaw:0, previewStatuses:true, action:action.value, age:0,
      });
      actor = model.record;
      for (const id of selected) wear(actor,id);
      const {st} = actor;
      for (const b of buttons.children) b.setAttribute('aria-pressed',String(selected.has(b.value)));
      clear.disabled = !selected.size;
      note.textContent = st.frozen || st.stunned ? (st.frozen ? 'Frozen' : 'Stunned')+' interrupts the action.'
        : st.rooted ? 'Rooted keeps the feet planted.' : 'Combine statuses to compare their effects.';
      return st.burning ? 'fire' : ground?.controls || (actor.action === CLIP.LIGHTNING ? 'bolt' : null);
    },
    /** `start` is the time on the renderer's clock at which the animation began, in ms. */
    update(age,start) {
      const once = actor.action === CLIP.DOWNED || actor.action === CLIP.REVIVE;
      const phase = once ? Math.min(age,1.999) : age%2;
      timeline.value = Math.floor(phase*1000);
      const label = phase.toFixed(2)+' s';
      if (seconds.value !== label) seconds.value = label;
      const prev = actor.age;
      actor.age = age;
      if (actor.st.frozen || actor.st.stunned || (once && age>=2)) return;
      const release = Math.floor(age/2)*2 + releaseAt(actor.action);
      if (prev < release && age >= release && age-release < .7) {
        const {x,y,action:id} = actor, now = start+release*1000, extra = EXTRAS[id];
        if (extra) renderer.addFx(effect(extra,extra === 'splash' ? {x,y,c:'#77ffb4',r:.65} : {x,y}),now);
        // The dummy winds up by itself, and its sword draws the trail and its bow the arrow.
        else if (skills[id] && ![CLIP.CLEAVE,CLIP.SHOOT].includes(skills[id])) {
          const bash = id === CLIP.SHIELD_BASH, still = SKILLS[id].target === 'self', far = bash ? 1 : still ? 0 : 6;
          rehearse(renderer,id,{fx:x,fy:y,tx:x,ty:y+far,r:SKILLS[id].aoe},far,now,{windup:0,hurt:bash});
        }
      }
    },
    remember(params,active) {
      for (const [key,value] of [['action',action.value],['status',[...selected].join(',')],['surface',surface.value]]) {
        if (active && value) params.set(key,value);
        else params.delete(key);
      }
    },
  };
}
