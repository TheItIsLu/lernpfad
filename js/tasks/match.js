// match: erst links, dann rechts tippen. Richtiges Paar → grün, falsches Paar → wackelt.
// Die Aufgabe zählt als falsch, sobald ein Paar falsch versucht wurde.

import { h, reducedMotion } from '../ui.js';
import { permutation, normalizeText } from '../check.js';

export function match(task, env) {
  const n = task.pairs.length;
  const perm = permutation(n, { differ: true, rng: env.rng }); // rechte Seite gemischt
  const matchedLeft = new Set();
  const matchedRight = new Set();
  const wrongAttempts = [];
  let selL = null;
  let selR = null;

  const leftBtns = task.pairs.map((p, i) =>
    h('button.match-btn', { type: 'button', dataset: { side: 'l', i: String(i) }, onclick: () => tap('l', i) }, h('span.md', { html: env.md(p[0], { inline: true }) }))
  );
  const rightBtns = perm.map((orig, j) =>
    h('button.match-btn', { type: 'button', dataset: { side: 'r', j: String(j), orig: String(orig) }, onclick: () => tap('r', j) }, h('span.md', { html: env.md(task.pairs[orig][1], { inline: true }) }))
  );
  const el = h('div.match', h('p.task-note', 'Tippe links und dann rechts, um Paare zu bilden'), h('div.match-grid', h('div.match-col', leftBtns), h('div.match-col', rightBtns)));

  function refresh() {
    leftBtns.forEach((b, i) => b.classList.toggle('selected', selL === i));
    rightBtns.forEach((b, j) => b.classList.toggle('selected', selR === j));
  }

  function tap(side, k) {
    if (side === 'l') {
      if (matchedLeft.has(k)) return;
      selL = selL === k ? null : k;
    } else {
      if (matchedRight.has(k)) return;
      selR = selR === k ? null : k;
    }
    refresh();
    if (selL !== null && selR !== null) attempt(selL, selR);
  }

  function attempt(i, j) {
    const rightText = task.pairs[perm[j]][1];
    const ok = normalizeText(task.pairs[i][1]) === normalizeText(rightText);
    const lb = leftBtns[i];
    const rb = rightBtns[j];
    selL = selR = null;
    refresh();
    if (ok) {
      matchedLeft.add(i);
      matchedRight.add(j);
      for (const b of [lb, rb]) {
        b.classList.add('matched');
        b.disabled = true;
      }
      env.onChange();
    } else {
      wrongAttempts.push(`${task.pairs[i][0]} ↔ ${rightText}`);
      for (const b of [lb, rb]) {
        b.classList.remove('shake');
        void b.offsetWidth;
        b.classList.add('shake', 'flash-wrong');
        setTimeout(() => b.classList.remove('shake', 'flash-wrong'), reducedMotion() ? 600 : 450);
      }
      navigator.vibrate?.(30);
    }
  }

  return {
    el,
    isReady: () => matchedLeft.size === n,
    check() {
      const correct = wrongAttempts.length === 0;
      if (!correct) el.classList.add('had-errors');
      return {
        correct,
        given: correct ? 'alle Paare auf Anhieb richtig' : `falsch versucht: ${wrongAttempts.join('; ')}`,
      };
    },
    solutionHtml: () =>
      `<ul class="pair-list">${task.pairs.map((p) => `<li>${env.md(p[0], { inline: true })} <span class="muted">→</span> ${env.md(p[1], { inline: true })}</li>`).join('')}</ul>`,
  };
}
