// Quellen: Chip im Text → Blatt mit Originaltext (==markiert==) und/oder Seitenfoto mit eingerahmten Bereichen

import { h, openSheet, openZoom, markBoxes, toast, reducedMotion } from '../ui.js';
import { renderMarkdown, assetUrl, registeredPackage, SOURCE_ICONS } from '../render.js';

const KIND_LABEL = { buch: 'Buch', arbeitsheft: 'Arbeitsheft', lernzettel: 'Lernzettel', mitschrift: 'Mitschrift', tafelbild: 'Tafelbild', folie: 'Folie', sonstiges: 'Quelle' };

export function openSourceSheet(pkg, id) {
  const src = pkg?.sources?.[id];
  if (!src) return toast('Quelle nicht gefunden');
  const content = h('div.source-view');
  const marks = Array.isArray(src.marks) ? src.marks : [];
  let firstMark = null;

  if (src.image) {
    const info = assetUrl(pkg, src.image);
    if (info?.url) {
      const img = h('img', { src: info.url, alt: info.alt, decoding: 'async' });
      const boxes = markBoxes(marks);
      firstMark = boxes[0] || null;
      const pic = h('div.source-pic', img, boxes);
      const fig = h(
        'button.source-figure',
        { type: 'button', 'aria-label': `${info.alt} – vergrößern`, onclick: () => openZoom(info.url, info.alt, marks) },
        pic
      );
      content.append(fig);
      if (marks.length) content.append(h('p.source-hint', 'Der markierte Bereich gehört zu diesem Abschnitt. Antippen zum Vergrößern.'));
      img.addEventListener('load', () => {
        // zum ersten markierten Bereich scrollen, falls die Seite höher als der Bildschirm ist
        if (!firstMark) return;
        const scroll = content.closest('.sheet-scroll');
        if (!scroll) return;
        const top = firstMark.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop;
        if (top > scroll.clientHeight * 0.6) scroll.scrollTo({ top: top - scroll.clientHeight * 0.3, behavior: reducedMotion() ? 'auto' : 'smooth' });
      });
    }
  }
  if (src.text) {
    content.append(h('h3.source-label', 'Auszug'), h('blockquote.source-text.md', { html: renderMarkdown(src.text, { pkg }) }));
  }
  if (!src.image && !src.text) {
    content.append(h('p.source-hint', 'Für diese Quelle gibt es keine Vorschau – schlag sie in deinen Unterlagen nach.'));
  }
  const title = h('h2.source-title', h('span.src-ico', { 'aria-hidden': 'true' }, SOURCE_ICONS[src.kind] || '📄'), h('span', h('small', KIND_LABEL[src.kind] || 'Quelle'), src.title));
  openSheet({ title, label: `Quelle: ${src.title}`, content, className: 'source-sheet' });
}

/** Klicks/Enter auf Quellen-Chips überall in der App (auch in Antwort-Buttons und der Feedback-Leiste) */
export function enableSourceLinks(root = document) {
  const open = (e) => {
    const chip = e.target.closest?.('.src-chip[data-source]');
    if (!chip) return;
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation();
    openSourceSheet(registeredPackage(chip.dataset.pkg), chip.dataset.source);
  };
  root.addEventListener('click', open, true);
  root.addEventListener('keydown', open, true);
}
