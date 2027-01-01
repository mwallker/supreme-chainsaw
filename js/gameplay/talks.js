// The conversations of the game: the engine of dialogue.js with the lines of data/dialogues.js and the deeds of the quests. This is the only
// place that knows all three.
import { DIALOGUES, FALLBACK } from '../data/dialogues.js';
import { Dialogues } from './dialogue.js';
import { questTalk } from './quests.js';

export const talks = new Dialogues({ dialogues: DIALOGUES, fallback: FALLBACK }, questTalk);
const dialogueBooks = new WeakMap();
/** Install a private dialogue book for one simulation. */
export function setDialogueDefinitions(state, dialogues) {
  dialogueBooks.set(state, new Dialogues({ dialogues, fallback: FALLBACK }, questTalk));
}
/** The campaign book remains the default for existing games and clients. */
export const talksFor = (state) => state && dialogueBooks.get(state) || talks;
