// Zusammenfassung einer Lektion (Bildschirm-Inhalt und Vollbild-Overlay während der Aufgaben)

import { h, icon, openSheet } from '../ui.js';
import { renderMarkdown } from '../render.js';

export function summaryView(pkg, lesson) {
  const wrap = h('div.summary');
  wrap.append(h('article.prose.md', { html: renderMarkdown(lesson.summary || '', { pkg }) }));
  if (Array.isArray(lesson.keyPoints) && lesson.keyPoints.length) {
    const ul = h('ul.keypoints-list');
    for (const kp of lesson.keyPoints) {
      ul.append(h('li', icon('check'), h('span.md', { html: renderMarkdown(kp, { pkg, inline: true }) })));
    }
    wrap.append(h('section.keypoints', h('h2.keypoints-title', icon('bulb'), 'Das Wichtigste'), ul));
  }
  return wrap;
}

/** Zusammenfassung als Vollbild-Overlay (Buch-Symbol in den Aufgaben) */
export function openSummarySheet(pkg, lesson) {
  openSheet({ title: lesson.title, label: `Zusammenfassung: ${lesson.title}`, content: summaryView(pkg, lesson) });
}
