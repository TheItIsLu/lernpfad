// Gemeinsame Basis für single + multi: Optionen (gemischt, außer shuffle:false); Antwort-Indizes werden über die Permutation mitgeführt

import { h, icon } from '../ui.js';
import { permutation, sameSet } from '../check.js';

const LETTERS = 'ABCDEF';

export function createChoice(task, env, multi) {
  const n = task.options.length;
  const perm = task.shuffle === false ? [...Array(n).keys()] : permutation(n, { rng: env.rng });
  const selected = new Set();
  const correctSet = new Set(multi ? task.answer : [task.answer]);

  const el = h('div.options', { role: multi ? 'group' : 'radiogroup' });
  if (multi) el.append(h('p.task-note', 'Mehrere Antworten möglich'));
  const buttons = perm.map((orig, i) => {
    const b = h(
      'button.option',
      {
        type: 'button',
        role: multi ? 'checkbox' : 'radio',
        'aria-checked': 'false',
        dataset: { orig: String(orig) },
        onclick: () => toggle(i),
      },
      h('span.option-key', multi ? icon('check') : LETTERS[i]),
      h('span.option-text.md', { html: env.md(task.options[orig], { inline: true }) })
    );
    el.append(b);
    return b;
  });

  function toggle(i) {
    if (multi) {
      selected.has(i) ? selected.delete(i) : selected.add(i);
    } else {
      selected.clear();
      selected.add(i);
    }
    buttons.forEach((b, j) => {
      b.classList.toggle('selected', selected.has(j));
      b.setAttribute('aria-checked', String(selected.has(j)));
    });
    env.onChange();
  }

  return {
    el,
    isReady: () => selected.size > 0,
    check() {
      const chosen = [...selected].map((i) => perm[i]);
      const correct = multi ? sameSet(chosen, [...correctSet]) : chosen[0] === task.answer;
      buttons.forEach((b, i) => {
        b.disabled = true;
        const orig = perm[i];
        const isSel = selected.has(i);
        if (correctSet.has(orig)) b.classList.add(isSel ? 'correct' : 'missed');
        else if (isSel) b.classList.add('wrong');
      });
      const given = chosen.sort((a, b) => a - b).map((o) => task.options[o]);
      return { correct, given: given.join(' | ') || '(keine)' };
    },
    solutionHtml() {
      const list = [...correctSet].sort((a, b) => a - b).map((o) => env.md(task.options[o], { inline: true }));
      return list.length === 1 ? list[0] : `<ul>${list.map((x) => `<li>${x}</li>`).join('')}</ul>`;
    },
    keyHandler(e) {
      const k = e.key.toUpperCase();
      const i = LETTERS.indexOf(k);
      const num = Number(e.key) - 1;
      const idx = i >= 0 && i < n ? i : num >= 0 && num < n ? num : -1;
      if (idx >= 0 && !buttons[idx].disabled) {
        toggle(idx);
        return true;
      }
      return false;
    },
  };
}
