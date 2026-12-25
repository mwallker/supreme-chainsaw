import { SKILLS } from '../sim/skills.js';

/** The skill's icon; a skill without art shows its glyph instead. */
export function skillIcon(id) {
  const glyph = (SKILLS[id]?.i || '?').replace(/[<>&"]/g, '');
  return `<img class="skill-icon" src="./img/ui/hud/skills/${id}.png" alt="" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'skill-icon skill-glyph',textContent:'${glyph}'}))">`;
}
