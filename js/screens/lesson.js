// Lektion: Zusammenfassung → „Das Wichtigste“ → „Aufgaben starten“; Checkpoint: Intro-Seite

import { h, icon, stars } from '../ui.js';
import { lessonStates, flattenLessons, isCheckpoint, passPercentOf } from '../progress.js';
import { store, loadPackage } from '../store.js';
import { summaryView } from './summary.js';

export async function renderLesson(root, app, pid, lid) {
  const data = await loadPackage(pid);
  if (!data) return app.notFound();
  const { pkg, progress } = data;
  const found = flattenLessons(pkg).find((x) => x.lesson.id === lid);
  if (!found) return app.notFound();
  const { lesson, unit } = found;
  const st = lessonStates(pkg, progress, { unlockAll: store.settings.unlockAll }).get(lesson.id);
  const pathHash = `#/p/${encodeURIComponent(pkg.id)}`;
  app.setAccent(pkg.color);
  app.setHeader({ title: unit.title, back: pathHash, icon: pkg.icon });

  if (st.state === 'locked') {
    root.replaceChildren(
      h('div.screen.narrow', h('div.empty', h('div.empty-art', '🔒'), h('h2', 'Noch gesperrt'), h('p', 'Schließe zuerst die vorherigen Lektionen ab.'), h('button.btn.primary', { type: 'button', onclick: () => app.backTo(pathHash) }, 'Zum Pfad')))
    );
    return;
  }

  const entry = progress.lessons[lesson.id];
  const startLabel = isCheckpoint(lesson) ? (entry ? 'Checkpoint wiederholen' : 'Checkpoint starten') : st.state === 'done' ? 'Nochmal üben' : 'Aufgaben starten';
  const startBtn = h('button.btn.primary.block.big', { type: 'button', onclick: () => app.startLesson(pkg, lesson) }, icon('play'), startLabel);

  const head = h(
    'header.lesson-head',
    h('h1.lesson-title', lesson.title),
    st.state === 'done' ? h('div.lesson-best', stars(st.stars), entry?.bestPercent != null ? h('span', `Bestwert ${Math.round(entry.bestPercent)} %`) : null) : null
  );

  let main;
  if (isCheckpoint(lesson)) {
    const pp = passPercentOf(lesson);
    main = h(
      'div.checkpoint-intro',
      h('div.cp-badge', icon('trophy')),
      h('p.cp-text', `${lesson.tasks.length} Aufgaben aus der ganzen Einheit „${unit.title}“.`),
      h('p.cp-text', `Bestanden ab ${pp} % beim ersten Versuch. Erst dann öffnet sich die nächste Einheit.`),
      entry && !entry.passed ? h('p.cp-text.muted', `Dein bester Versuch: ${Math.round(entry.bestPercent || 0)} %`) : null
    );
  } else {
    main = summaryView(pkg, lesson);
  }

  root.replaceChildren(h('div.screen.lesson-screen', head, main, h('div.sticky-cta', startBtn)));
}
