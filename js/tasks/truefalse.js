// truefalse: Wahr / Falsch

import { h, icon } from '../ui.js';

export function truefalse(task, env) {
  let value = null;
  const make = (v, label, ic) =>
    h('button.option.tf', { type: 'button', role: 'radio', 'aria-checked': 'false', onclick: () => pick(v) }, h('span.option-key', icon(ic)), h('span.option-text', label));
  const bTrue = make(true, 'Wahr', 'check');
  const bFalse = make(false, 'Falsch', 'x');
  const el = h('div.options.tf-row', { role: 'radiogroup' }, bTrue, bFalse);

  function pick(v) {
    value = v;
    bTrue.classList.toggle('selected', v === true);
    bFalse.classList.toggle('selected', v === false);
    bTrue.setAttribute('aria-checked', String(v === true));
    bFalse.setAttribute('aria-checked', String(v === false));
    env.onChange();
  }

  return {
    el,
    isReady: () => value !== null,
    check() {
      const correct = value === task.answer;
      for (const [b, v] of [[bTrue, true], [bFalse, false]]) {
        b.disabled = true;
        if (v === task.answer) b.classList.add(value === v ? 'correct' : 'missed');
        else if (value === v) b.classList.add('wrong');
      }
      return { correct, given: value ? 'Wahr' : 'Falsch' };
    },
    solutionHtml: () => (task.answer ? 'Wahr' : 'Falsch'),
    keyHandler(e) {
      const k = e.key.toLowerCase();
      if (k === 'w' || k === '1') return pick(true), true;
      if (k === 'f' || k === '2') return pick(false), true;
      return false;
    },
  };
}
