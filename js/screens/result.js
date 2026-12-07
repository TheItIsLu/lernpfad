// Ergebnis-Bildschirm nach Lektion, Checkpoint, Wiederholung oder Schnelltest

import { h, icon, reducedMotion } from '../ui.js';
import { isCheckpoint, passPercentOf } from '../progress.js';

export function renderResult(root, app, r) {
  const pathHash = `#/p/${encodeURIComponent(r.pkg.id)}`;
  app.setAccent(r.pkg.color);
  app.setHeader({ title: r.pkg.title, back: pathHash, icon: r.pkg.icon });
  const toPath = r.mode === 'cards'
    ? h('button.btn.ghost.block', { type: 'button', onclick: () => app.backTo(r.deckHash) }, r.all ? 'Zur Übersicht' : 'Zum Kartenset')
    : h('button.btn.ghost.block', { type: 'button', onclick: () => app.backTo(pathHash) }, 'Zum Pfad');
  const box = h('div.result');
  const actions = h('div.result-actions');

  if (r.mode === 'lesson') {
    const cp = isCheckpoint(r.lesson);
    const failed = cp && !r.eval.passed;
    const starRow = h('div.result-stars', { 'aria-label': `${r.eval.stars} von 3 Sternen` });
    for (let i = 0; i < 3; i++) {
      const s = icon('star', `big-star ${i < r.eval.stars ? 'on' : 'off'}`);
      s.style.animationDelay = `${150 + i * 180}ms`;
      starRow.append(s);
    }
    const title = failed ? 'Checkpoint nicht bestanden' : cp ? 'Checkpoint bestanden!' : r.eval.stars === 3 ? 'Perfekt!' : 'Lektion geschafft!';
    box.append(
      failed ? h('div.result-emoji', '💪') : starRow,
      h('h1.result-title', title),
      h('p.result-sub', r.lesson.title),
      h(
        'div.result-stats',
        stat(`${r.firstTryCorrect}/${r.total}`, 'beim ersten Versuch'),
        stat(`${Math.round(r.eval.percent)} %`, cp ? `nötig: ${passPercentOf(r.lesson)} %` : 'Quote'),
        stat(String(r.mistakes), r.mistakes === 1 ? 'Fehler' : 'Fehler')
      )
    );
    if (r.improved) box.append(h('p.result-note', icon('star'), 'Neuer Bestwert gespeichert'));
    if (failed) {
      box.append(h('p.result-note', 'Wiederhole die Lektionen dieser Einheit und versuch es dann noch einmal.'));
      actions.append(h('button.btn.primary.block.big', { type: 'button', onclick: () => app.startLesson(r.pkg, r.lesson, { replace: true }) }, icon('repeat'), 'Nochmal versuchen'));
    } else if (r.nextLesson) {
      actions.append(
        h('button.btn.primary.block.big', { type: 'button', onclick: () => app.go(`${pathHash}/l/${encodeURIComponent(r.nextLesson.id)}`, { replace: true }) }, 'Weiter zur nächsten Lektion', icon('play'))
      );
    } else if (!cp || r.eval.passed) {
      box.append(h('p.result-note', '🎉 Du hast das Ende des Pfads erreicht.'));
    }
  } else if (r.mode === 'cards') {
    const again = r.counts?.[1] || 0;
    box.append(
      h('div.result-emoji', r.cram ? '⚡' : '🗂️'),
      h('h1.result-title', r.cram ? 'Freies Üben beendet' : 'Karten-Runde geschafft'),
      h('p.result-sub', r.deck.title),
      h('div.result-stats', stat(String(r.total), 'Karten'), stat(`${r.firstGood}/${r.total}`, 'sofort gewusst'), stat(String(again), 'Nochmal'))
    );
    const restart = () => (r.all ? app.startAllDecks(r.pkg, { replace: true }) : app.startDeck(r.pkg, r.deck, { replace: true }));
    if (!r.cram && r.remaining) actions.append(h('button.btn.primary.block.big', { type: 'button', onclick: restart }, icon('repeat'), `Weiterlernen (${r.remaining})`));
    else if (!r.cram) box.append(h('p.result-note', r.all ? '🎉 Für heute sind alle Kartensets erledigt.' : '🎉 Für heute ist dieses Set erledigt.'));
  } else if (r.mode === 'review') {
    box.append(
      h('div.result-emoji', '🔁'),
      h('h1.result-title', 'Wiederholung abgeschlossen'),
      h('div.result-stats', stat(`${r.firstTryCorrect}/${r.total}`, 'sofort gewusst'), stat(String(r.mastered || 0), 'gemeistert'), stat(String(r.remainingDue), 'noch fällig'))
    );
    if (r.remainingDue) actions.append(h('button.btn.primary.block.big', { type: 'button', onclick: () => app.startReview(r.pkg, { replace: true }) }, icon('repeat'), 'Weiter wiederholen'));
  } else {
    const pct = r.total ? Math.round((r.firstTryCorrect / r.total) * 100) : 0;
    box.append(
      h('div.result-emoji', pct >= 80 ? '⚡' : '🧠'),
      h('h1.result-title', 'Schnelltest beendet'),
      h('div.result-stats', stat(`${r.firstTryCorrect}/${r.total}`, 'richtig'), stat(`${pct} %`, 'Quote')),
      h('p.result-note', r.mistakes ? 'Falsch beantwortete Aufgaben findest du ab morgen in der Wiederholung.' : 'Alles richtig – stark!')
    );
    actions.append(h('button.btn.primary.block.big', { type: 'button', onclick: () => app.startQuick(r.pkg, { replace: true }) }, icon('bolt'), 'Neuer Schnelltest'));
  }
  actions.append(toPath);
  root.replaceChildren(h('div.screen.narrow.result-screen', box, actions));
  if (!reducedMotion() && r.mode === 'lesson' && !(isCheckpoint(r.lesson) && !r.eval.passed)) box.classList.add('animate');
}

function stat(value, label) {
  return h('div.stat', h('strong', value), h('span', label));
}
