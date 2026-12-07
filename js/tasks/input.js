// input: freie Texteingabe oder Zahl (mit Toleranz, Komma oder Punkt)

import { h } from '../ui.js';
import { textMatches, numberMatches } from '../check.js';
import { escapeHtml } from '../render.js';

export const formatNumber = (x) => String(x).replace('.', ',');

export function input(task, env) {
  const a = task.answer;
  const isNum = 'number' in a;
  const inp = h('input.text-input', {
    type: 'text',
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
    enterkeyhint: 'done',
    inputmode: isNum && a.number >= 0 ? 'decimal' : 'text', // manche Android-Tastaturen haben bei "decimal" kein Minus
    placeholder: isNum ? 'Zahl eingeben' : 'Antwort eingeben',
    'aria-label': 'Antwort',
  });
  inp.addEventListener('input', () => env.onChange());
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation(); // sonst überspringt dasselbe Enter gleich die Rückmeldung
      if (!e.repeat) env.requestCheck();
    }
  });
  const el = h('div.input-row', inp, isNum && a.unit ? h('span.unit', a.unit) : null);

  return {
    el,
    isReady: () => inp.value.trim() !== '',
    focus() {
      if (!matchMedia('(pointer: coarse)').matches) inp.focus();
    },
    check() {
      const correct = isNum ? numberMatches(inp.value, a) : textMatches(inp.value, a.accept);
      inp.readOnly = true;
      inp.classList.add(correct ? 'correct' : 'wrong');
      return { correct, given: inp.value };
    },
    solutionHtml() {
      if (isNum) {
        const tol = a.tolerance ? ` <span class="muted">(± ${formatNumber(a.tolerance)})</span>` : '';
        return `${escapeHtml(formatNumber(a.number))}${a.unit ? ' ' + escapeHtml(a.unit) : ''}${tol}`;
      }
      const others = a.accept.slice(1, 4);
      return escapeHtml(a.accept[0]) + (others.length ? ` <span class="muted">(auch: ${others.map(escapeHtml).join(', ')})</span>` : '');
    },
  };
}
