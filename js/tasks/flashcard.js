// flashcard: Karte antippen zum Umdrehen, dann Selbsteinschätzung „Gewusst“ / „Nicht gewusst“

import { h, icon } from '../ui.js';

export function flashcard(task, env) {
  let flipped = false;
  let graded = false;
  const front = h('div.card-face.front', h('span.card-label', 'Vorderseite'), h('div.md', { html: env.md(task.front) }));
  const back = h('div.card-face.back', h('span.card-label', 'Rückseite'), h('div.md', { html: env.md(task.back) }));
  const card = h('button.flashcard', { type: 'button', 'aria-label': 'Karte umdrehen', 'aria-pressed': 'false', onclick: () => turn() }, h('div.card-inner', front, back));
  const hint = h('p.task-note.center', 'Tippe auf die Karte, um sie umzudrehen');

  const actions = h('div.grade-row');
  const renderActions = () => {
    actions.replaceChildren();
    if (!flipped) {
      actions.append(h('button.btn.primary.block', { type: 'button', onclick: () => turn() }, 'Umdrehen'));
    } else {
      actions.append(
        h('button.btn.bad-soft', { type: 'button', onclick: () => grade(false) }, icon('x'), 'Nicht gewusst'),
        h('button.btn.ok-soft', { type: 'button', onclick: () => grade(true) }, icon('check'), 'Gewusst')
      );
    }
  };

  function turn() {
    if (graded) {
      card.classList.toggle('flipped');
      return;
    }
    flipped = true; // einmal umgedreht → Bewertung möglich
    card.classList.toggle('flipped');
    card.setAttribute('aria-pressed', String(card.classList.contains('flipped')));
    hint.textContent = 'Wusstest du es?';
    renderActions();
  }

  function grade(ok) {
    if (graded) return;
    graded = true;
    actions.querySelectorAll('button').forEach((b) => (b.disabled = true));
    env.grade({ correct: ok, given: ok ? 'Gewusst' : 'Nicht gewusst' });
  }

  renderActions();

  return {
    el: h('div.flash', card, hint),
    selfGraded: true,
    actions,
    isReady: () => false,
    check: () => null,
    solutionHtml: () => '',
    keyHandler(e) {
      if (e.key === ' ' && !graded) return turn(), true;
      if (flipped && !graded && (e.key === '1' || e.key.toLowerCase() === 'n')) return grade(false), true;
      if (flipped && !graded && (e.key === '2' || e.key.toLowerCase() === 'g')) return grade(true), true;
      return false;
    },
  };
}
