// Zusammenfassung einer Lektion (Bildschirm-Inhalt und Vollbild-Overlay während der Aufgaben)

import { h, icon, iconButton, registerOverlay } from '../ui.js';
import { renderMarkdown } from '../render.js';

export function summaryView(pkg, lesson) {
  const wrap = h('div.summary');
  wrap.append(h('article.prose.md', { html: renderMarkdown(lesson.summary || '', { assets: pkg.assets }) }));
  if (Array.isArray(lesson.keyPoints) && lesson.keyPoints.length) {
    const ul = h('ul.keypoints-list');
    for (const kp of lesson.keyPoints) {
      ul.append(h('li', icon('check'), h('span.md', { html: renderMarkdown(kp, { assets: pkg.assets, inline: true }) })));
    }
    wrap.append(h('section.keypoints', h('h2.keypoints-title', icon('bulb'), 'Das Wichtigste'), ul));
  }
  return wrap;
}

/** Zusammenfassung als Vollbild-Overlay (Buch-Symbol in den Aufgaben) */
export function openSummarySheet(pkg, lesson) {
  let close;
  const panel = h(
    'div.summary-sheet',
    { role: 'dialog', 'aria-modal': 'true', 'aria-label': `Zusammenfassung: ${lesson.title}` },
    h('header.sheet-head', h('h2', lesson.title), iconButton('x', 'Schließen', () => close())),
    h('div.sheet-scroll', summaryView(pkg, lesson))
  );
  const onKey = (e) => e.key === 'Escape' && close();
  document.body.append(panel);
  document.addEventListener('keydown', onKey);
  close = registerOverlay(() => {
    panel.remove();
    document.removeEventListener('keydown', onKey);
  });
  panel.querySelector('.icon-btn').focus();
}
