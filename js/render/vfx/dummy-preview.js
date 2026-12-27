import { createCreature } from '../models/world-models.js';
import { hx, hz } from '../../sim/hex.js';
import { wear } from './statuses.js';
import { STATUS } from '../../sim/rules.js';
import { SKILLS } from '../../sim/skills.js';
import { actions, skills, releaseAt, releaseFx } from './dummy-motion.js';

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
      return st.burning ? 'fire' : ground?.controls || (actor.action === 'lightning' ? 'bolt' : null);
    },
    update(age,cast) {
      const once = actor.action === 'downed' || actor.action === 'revive';
      const phase = once ? Math.min(age,1.999) : age%2;
      timeline.value = Math.floor(phase*1000);
      const label = phase.toFixed(2)+' s';
      if (seconds.value !== label) seconds.value = label;
      const prev = actor.age;
      actor.age = age;
      if (actor.st.frozen || actor.st.stunned || (once && age>=2)) return;
      const release = Math.floor(age/2)*2 + releaseAt(actor.action);
      if (prev < release && age >= release && age-release < .7) {
        const fx = releaseFx(actor.action,actor);
        if (fx) cast(fx,release);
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
