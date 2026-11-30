// multi: genau die richtige Menge an Optionen
import { createChoice } from './choice.js';
export const multi = (task, env) => createChoice(task, env, true);
