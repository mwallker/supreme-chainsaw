// The conversations of the game: the engine of dialogue.js with the lines of data/dialogues.js and the deeds of the quests. This is the only
// place that knows all three.
import { DIALOGUES, FALLBACK } from '../data/dialogues.js';
import { Dialogues } from './dialogue.js';
import { questTalk } from './quests.js';

export const talks = new Dialogues({ dialogues: DIALOGUES, fallback: FALLBACK }, questTalk);
