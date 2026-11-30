// Registry: ein Modul pro Aufgabentyp
import { single } from './single.js';
import { multi } from './multi.js';
import { truefalse } from './truefalse.js';
import { cloze } from './cloze.js';
import { input } from './input.js';
import { order } from './order.js';
import { match } from './match.js';
import { flashcard } from './flashcard.js';

export const TASKS = { single, multi, truefalse, cloze, input, order, match, flashcard };

/**
 * Jedes Modul liefert:
 *  el            – DOM-Element
 *  isReady()     – ist eine Antwort gegeben?
 *  check()       – { correct, given } und markiert die Eingabe
 *  solutionHtml()– richtige Lösung (bereinigtes HTML)
 *  selfGraded/actions – nur flashcard: eigene Buttons statt „Prüfen“
 *  focus?(), keyHandler?(e)
 */
export function createTask(task, env) {
  return TASKS[task.type](task, env);
}
