import { SKILLS } from '../gameplay/skills.js';

/** Where the picture of a skill is. Not every skill has one. */
export const skillPicture = (id) => `./img/ui/hud/skills/${id}.png`;

/** The skill's picture as data, for createPicture() of the platform; a skill without art shows its glyph instead. */
export const skillArt = (id) => ({ src: skillPicture(id), classes: 'skill-icon', glyph: SKILLS[id]?.i || '?', glyphClasses: 'skill-icon skill-glyph' });

/** The same as markup, for what is still written as text. */
export function skillIcon(id) {
  const glyph = (SKILLS[id]?.i || '?').replace(/[<>&"]/g, '');
  return `<img class="skill-icon" src="${skillPicture(id)}" alt="" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'skill-icon skill-glyph',textContent:'${glyph}'}))">`;
}
