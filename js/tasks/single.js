// single: genau eine richtige Option
import { createChoice } from './choice.js';
export const single = (task, env) => createChoice(task, env, false);
