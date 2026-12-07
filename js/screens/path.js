// Lernpfad (Roadmap): vertikaler Zickzack-Pfad, Einheiten als Abschnitte, Wiederholen + Schnelltest

import { h, icon, progressBar, stars, toast } from '../ui.js';
import { lessonStates, overallProgress, buildTaskIndex, flattenLessons, isCheckpoint } from '../progress.js';
import { dueTaskIds, todayStr, MAX_REVIEW } from '../review.js';
import { shuffle } from '../check.js';
import { store, loadPackage } from '../store.js';
import { deckCounts, packageCardCounts, allDecksDirection, ALL_KEY } from '../cards.js';
import * as db from '../db.js';
import { nowIso } from '../review.js';

const OFFSETS = [0, 0.75, 1.15, 0.75, 0, -0.75, -1.15, -0.75];
export const QUICK_COUNT = 15;

export async function renderPath(root, app, pid) {
  const data = await loadPackage(pid);
  if (!data) return app.notFound();
  const { pkg, progress } = data;
  app.setAccent(pkg.color);
  app.setHeader({ title: pkg.title, back: '#/', icon: pkg.icon });

  const states = lessonStates(pkg, progress, { unlockAll: store.settings.unlockAll });
  const prog = overallProgress(pkg, progress);
  const taskIndex = buildTaskIndex(pkg);
  const due = dueTaskIds(progress.review, taskIndex, todayStr());
  const unlockedRefs = flattenLessons(pkg)
    .filter(({ lesson }) => states.get(lesson.id).state !== 'locked')
    .flatMap(({ lesson }) => lesson.tasks.map((task) => ({ task, lesson })));

  const reviewBtn = h(
    'button.btn.action',
    { type: 'button', disabled: !due.length, onclick: () => app.startReview(pkg) },
    icon('repeat'),
    h('span', 'Wiederholen', h('small', due.length ? `${due.length} fällig` : 'nichts fällig'))
  );
  const quickBtn = h(
    'button.btn.action',
    { type: 'button', disabled: !unlockedRefs.length, onclick: () => app.startQuick(pkg) },
    icon('bolt'),
    h('span', 'Schnelltest', h('small', `${Math.min(QUICK_COUNT, unlockedRefs.length)} Aufgaben`))
  );
  const top = h(
    'section.path-top',
    h('div.path-stats', h('span.path-count', `${prog.done} von ${prog.total} Lektionen`), h('span.path-pct', `${Math.round(prog.ratio * 100)} %`)),
    progressBar(prog.ratio),
    h('div.path-actions', reviewBtn, quickBtn)
  );
  if (pkg.description) top.prepend(h('p.path-desc', pkg.description));
  const hasLessons = prog.total > 0;
  if (!hasLessons) top.replaceChildren(...(pkg.description ? [h('p.path-desc', pkg.description)] : []));

  // Karteikarten-Sets
  let decksSection = null;
  if (pkg.decks?.length) {
    const today = todayStr();
    decksSection = h('section.decks', h('h2.unit-head.decks-head', h('small', 'Karteikarten'), pkg.decks.length === 1 ? 'Kartenset' : 'Kartensets'));
    if (pkg.decks.length > 1) {
      const all = packageCardCounts(pkg, progress, today);
      const n = all.due + all.newToday;
      // Richtung für alle Sets: wie im Set eingestellt oder einheitlich
      const L = pkg.decks[0].labels || {};
      const same = pkg.decks.every((d) => (d.labels?.front || '') === (L.front || '') && (d.labels?.back || '') === (L.back || ''));
      const fl = (same && L.front) || 'Vorderseite';
      const bl = (same && L.back) || 'Rückseite';
      const dirSel = h('select.select', { 'aria-label': 'Richtung für alle Sets' });
      const cur = allDecksDirection(progress);
      for (const [v, label] of [['deck', 'wie im Set eingestellt'], ['front-back', `${fl} → ${bl}`], ['back-front', `${bl} → ${fl}`], ['both', 'beide Richtungen']]) {
        dirSel.append(h('option', { value: v, selected: v === cur || null }, label));
      }
      dirSel.addEventListener('change', async () => {
        progress.deckPrefs ||= {};
        progress.deckPrefs[ALL_KEY] = dirSel.value === 'deck' ? { updatedAt: nowIso() } : { direction: dirSel.value, updatedAt: nowIso() };
        await db.putProgress(progress);
        app.refresh();
      });
      decksSection.append(h('label.inline-row.decks-dir', h('span', 'Richtung'), dirSel));
      decksSection.append(
        h('div.path-actions.decks-all',
          h('button.btn.action', { type: 'button', disabled: !n, onclick: () => app.startAllDecks(pkg) }, icon('copy'),
            h('span', 'Alle Sets lernen', h('small', n ? `${n} Karten heute` : 'für heute fertig'))),
          h('button.btn.action', { type: 'button', onclick: () => app.startAllDecks(pkg, { cram: true }) }, icon('bolt'),
            h('span', 'Alle frei üben', h('small', `${all.total} Karten`))))
      );
    }
    for (const deck of pkg.decks) {
      const c = deckCounts(deck, progress, today);
      const todo = c.due + c.newToday;
      decksSection.append(
        h('button.deck-card', { type: 'button', onclick: () => app.go(`#/p/${encodeURIComponent(pkg.id)}/d/${encodeURIComponent(deck.id)}`) },
          h('span.deck-icon', { 'aria-hidden': 'true' }, '🗂️'),
          h('span.deck-info', h('span.deck-title', deck.title), h('span.deck-sub', `${deck.cards.length} Karten · ${c.learned}/${c.total} gelernt`)),
          h('span.deck-todo', { class: todo ? 'has' : null }, todo ? `${todo}` : '✓'))
      );
    }
  }

  const path = h('div.path');
  let n = 0;
  let currentNode = null;
  (pkg.units || []).forEach((unit, ui) => {
    path.append(h('h2.unit-head', h('small', `Einheit ${ui + 1}`), unit.title));
    const col = h('div.unit-nodes');
    for (const lesson of unit.lessons) {
      const st = states.get(lesson.id);
      const cp = isCheckpoint(lesson);
      const offset = cp ? 0 : OFFSETS[n % OFFSETS.length];
      n++;
      const ic = st.state === 'locked' ? 'lock' : cp ? 'trophy' : st.state === 'done' ? 'check' : 'lesson';
      const label =
        `${lesson.title} – ` +
        (st.state === 'locked' ? 'gesperrt' : st.state === 'done' ? `erledigt, ${st.stars} von 3 Sternen` : 'offen');
      const node = h(
        'button.node',
        {
          type: 'button',
          class: [`is-${st.state}`, cp ? 'is-checkpoint' : '', st.current ? 'is-current' : ''].filter(Boolean).join(' '),
          'aria-label': label,
          onclick: () => {
            if (st.state === 'locked') toast(cp ? 'Schließe zuerst die Lektionen davor ab' : 'Noch gesperrt – schließe zuerst die vorherige Lektion ab');
            else app.go(`#/p/${encodeURIComponent(pkg.id)}/l/${encodeURIComponent(lesson.id)}`);
          },
        },
        h('span.node-circle', icon(ic))
      );
      const wrap = h(
        'div.node-wrap',
        { style: { '--x': String(offset) }, dataset: { lesson: lesson.id } },
        st.current ? h('span.node-bubble', cp ? 'Checkpoint' : 'Start') : null,
        node,
        st.state === 'done' ? stars(st.stars, 3, 'node-stars') : null,
        h('span.node-title', lesson.title)
      );
      if (st.current) currentNode = wrap;
      col.append(wrap);
    }
    path.append(col);
  });

  const screen = h('div.screen.path-screen', top.childNodes.length ? top : null, decksSection, hasLessons ? path : null);
  root.replaceChildren(screen);

  // 3D-Gans (nur mit eingeschalteter Erklär-Gans): steht an der aktuellen Lektion, läuft nach Fortschritt weiter
  if (store.settings.goose) {
    const order = flattenLessons(pkg).map((x) => x.lesson.id);
    const target = order.find((id) => states.get(id).current) || order[order.length - 1];
    import('../gans3d.js').then((m) => m.attachGooseWalker(path, pkg.id, order, target)).catch((e) => console.warn('Gans:', e));
  }
  if (currentNode && !app.restoringScroll) {
    requestAnimationFrame(() => {
      const r = currentNode.getBoundingClientRect();
      if (r.bottom > window.innerHeight - 40) currentNode.scrollIntoView({ block: 'center', behavior: 'instant' });
    });
  }
}

/** Aufgaben für den Schnelltest: zufällig aus allen freigeschalteten Lektionen */
export function quickRefs(pkg, progress) {
  const states = lessonStates(pkg, progress, { unlockAll: store.settings.unlockAll });
  const refs = flattenLessons(pkg)
    .filter(({ lesson }) => states.get(lesson.id).state !== 'locked')
    .flatMap(({ lesson }) => lesson.tasks.map((task) => ({ task, lesson })));
  return shuffle(refs).slice(0, QUICK_COUNT);
}

/** Fällige Wiederholungen (höchstens 20), in gemischter Reihenfolge */
export function reviewRefs(pkg, progress) {
  const index = buildTaskIndex(pkg);
  const ids = dueTaskIds(progress.review, index, todayStr()).slice(0, MAX_REVIEW);
  return shuffle(ids.map((id) => ({ task: index.get(id).task, lesson: index.get(id).lesson })));
}
