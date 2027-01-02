import { SKILLS } from '../gameplay/skills.js';

/** Where the picture of a skill is. Not every skill has one. */
export const skillPicture = (id) => `./img/ui/hud/skills/${id}.png`;

/** The skill's picture as data, for createPicture() of the platform; a skill without art shows its glyph instead. */
export const skillArt = (id) => ({ src: skillPicture(id), classes: 'skill-icon', glyph: SKILLS[id]?.i || '?', glyphClasses: 'skill-icon skill-glyph' });
