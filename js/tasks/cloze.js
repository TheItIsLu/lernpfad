// cloze: Lückentext. Lücken mit choices → Antwort-Chips, sonst Eingabefeld.

import { h } from '../ui.js';
import { textMatches, shuffle } from '../check.js';

export function cloze(task, env) {
  const textEl = h('div.cloze-text.md', { html: env.md(task.text, { gaps: true }) });
  const slots = [...textEl.querySelectorAll('[data-gap]')];
  const values = task.gaps.map(() => '');
  const controls = [];
  const chipArea = h('div.chips', { 'aria-label': 'Antwortmöglichkeiten' });
  let active = -1;

  slots.forEach((slot) => {
    const gi = Number(slot.dataset.gap) - 1;
    const gap = task.gaps[gi];
    if (!gap) return;
    if (gap.choices) {
      const b = h('button.gap-btn', { type: 'button', 'aria-label': `Lücke ${gi + 1}`, onclick: () => setActive(gi) }, h('span.gap-val', ' '));
      slot.replaceWith(b);
      controls[gi] = b;
    } else {
      const maxLen = Math.max(...gap.accept.map((a) => a.length), 3);
      const inp = h('input.gap-input', {
        type: 'text',
        autocomplete: 'off',
        autocapitalize: 'off',
        spellcheck: 'false',
        'aria-label': `Lücke ${gi + 1}`,
        size: String(Math.min(Math.max(maxLen + 1, 4), 22)),
      });
      inp.addEventListener('input', () => {
        values[gi] = inp.value;
        env.onChange();
      });
      inp.addEventListener('focus', () => setActive(-1));
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation(); // sonst überspringt dasselbe Enter gleich die Rückmeldung
          if (e.repeat) return;
          const next = controls.slice(gi + 1).find((c) => c && c.tagName === 'INPUT');
          if (next) next.focus();
          else env.requestCheck();
        }
      });
      slot.replaceWith(inp);
      controls[gi] = inp;
    }
  });

  const shuffled = task.gaps.map((g) => (g.choices ? shuffle(g.choices, env.rng) : null));

  function setActive(gi) {
    active = gi;
    controls.forEach((c, i) => c?.classList.toggle('active', i === gi));
    chipArea.replaceChildren();
    if (gi < 0 || !task.gaps[gi]?.choices) return;
    chipArea.append(h('span.chips-label', `Lücke ${gi + 1}:`));
    for (const c of shuffled[gi]) {
      chipArea.append(
        h('button.chip', { type: 'button', class: values[gi] === c ? 'selected' : null, onclick: () => choose(gi, c) }, c)
      );
    }
  }

  function choose(gi, c) {
    values[gi] = c;
    controls[gi].querySelector('.gap-val').textContent = c;
    controls[gi].classList.add('filled');
    env.onChange();
    const next = task.gaps.findIndex((g, i) => g.choices && !values[i] && i !== gi);
    setActive(next >= 0 ? next : gi);
  }

  const firstChoice = task.gaps.findIndex((g) => g.choices);
  if (firstChoice >= 0) setActive(firstChoice);

  const el = h('div.cloze', textEl, chipArea);

  return {
    el,
    isReady: () => values.every((v) => v.trim() !== ''),
    focus() {
      const first = controls.find((c) => c && c.tagName === 'INPUT');
      if (first && !matchMedia('(pointer: coarse)').matches) first.focus();
    },
    check() {
      let allOk = true;
      task.gaps.forEach((g, i) => {
        const ok = textMatches(values[i], g.accept);
        if (!ok) allOk = false;
        const c = controls[i];
        if (!c) return;
        c.classList.add(ok ? 'correct' : 'wrong');
        c.disabled = true;
        if (c.tagName === 'INPUT') c.readOnly = true;
      });
      chipArea.replaceChildren();
      setActive(-1);
      return { correct: allOk, given: values.map((v, i) => `Lücke ${i + 1}: ${v || '(leer)'}`).join(' | ') };
    },
    solutionHtml() {
      const wrap = h('div.cloze-text.solution', { html: env.md(task.text, { gaps: true }) });
      for (const s of wrap.querySelectorAll('[data-gap]')) {
        const g = task.gaps[Number(s.dataset.gap) - 1];
        s.replaceWith(h('strong.gap-solution', g ? g.accept[0] : '?'));
      }
      return wrap.outerHTML;
    },
  };
}
