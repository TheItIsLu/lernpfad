// Bibliothek: eine Karte pro Paket, „+“ zum Importieren, Menü pro Paket

import * as db from '../db.js';
import { h, icon, iconButton, progressBar, dialog, menuSheet, confirmDialog, toast } from '../ui.js';
import { overallProgress, buildTaskIndex } from '../progress.js';
import { dueTaskIds, todayStr } from '../review.js';
import { importFiles, importText, exportStandFor, sharePackage } from '../importer.js';
import { DEFAULT_ACCENT } from '../store.js';
import { deckCounts } from '../cards.js';

export async function renderLibrary(root, app) {
  app.setHeader({ title: 'Lernpfad', back: null, settings: true });
  app.setAccent(null);
  const recs = (await db.getAllPackages()).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  const list = h('div.lib-list');
  const today = todayStr();

  for (const rec of recs) {
    const pkg = rec.data;
    const progress = await db.getProgress(pkg.id);
    const prog = overallProgress(pkg, progress);
    const due = dueTaskIds(progress.review, buildTaskIndex(pkg), today).length + (pkg.decks || []).reduce((n, d) => n + deckCounts(d, progress, today).due, 0);
    const color = pkg.color || DEFAULT_ACCENT;
    const card = h(
      'article.pkg-card',
      { style: { '--pkg': color } },
      h(
        'button.pkg-main',
        { type: 'button', onclick: () => app.go(`#/p/${encodeURIComponent(pkg.id)}`), 'aria-label': `${pkg.title} öffnen` },
        h('span.pkg-icon', pkg.icon || '📘'),
        h(
          'span.pkg-info',
          h('span.pkg-title', pkg.title),
          h('span.pkg-sub', [pkg.subject, prog.total ? `${prog.done}/${prog.total} Lektionen` : null, pkg.decks?.length ? `${pkg.decks.reduce((n, d) => n + d.cards.length, 0)} Karten` : null].filter(Boolean).join(' · ')),
          progressBar(prog.total ? prog.ratio : cardRatio(pkg, progress), 'pkg-progress'),
          due ? h('span.pkg-due', icon('repeat'), `${due} fällig`) : null
        )
      ),
      iconButton('more', `Menü für ${pkg.title}`, () => packageMenu(pkg, app), 'pkg-menu')
    );
    list.append(card);
  }

  const fab = h('button.fab', { type: 'button', 'aria-label': 'Paket importieren', title: 'Paket importieren', onclick: () => openImport(app) }, icon('plus'));
  const content = h('div.screen.library');
  if (recs.length) content.append(list);
  else {
    content.append(
      h(
        'div.empty',
        h('div.empty-art', '🧭'),
        h('h2', 'Noch keine Lernpakete'),
        h('p', 'Importiere eine Lernpaket-Datei (.lernpfad.json) über das „+“ unten rechts – oder probiere das Beispielpaket aus.'),
        h('div.empty-actions',
          h('button.btn.ghost', { type: 'button', onclick: () => loadExample(app) }, icon('play'), 'Beispielpaket laden'),
          h('button.btn.ghost', { type: 'button', onclick: () => loadExample(app, 'beispiel-vokabeln.lernpfad.json') }, icon('copy'), 'Vokabel-Beispiel laden'))
      )
    );
  }
  root.replaceChildren(content, fab);
}

async function loadExample(app, file = 'beispiel.lernpfad.json') {
  try {
    const res = await fetch(file, { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.status);
    if (await importText(await res.text(), file)) app.refresh();
  } catch {
    toast('Beispiel konnte nicht geladen werden');
  }
}

export async function openImport(app) {
  const fileInput = h('input', { type: 'file', multiple: true, hidden: true });
  const ta = h('textarea.json-input', { rows: '6', placeholder: '{ "format": "lernpfad", … }', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off' });
  let finish;
  fileInput.addEventListener('change', () => {
    if (fileInput.files?.length) finish({ files: [...fileInput.files] });
  });
  const body = h(
    'div.import-body',
    h('label.btn.primary.block.file-label', icon('file'), 'Datei auswählen', fileInput),
    h('p.import-hint', 'Lernpaket (.lernpfad.json) oder gespeicherter Lernstand – die App erkennt den Typ selbst.'),
    h('div.or', h('span', 'oder JSON-Text einfügen')),
    ta
  );
  const v = await dialog({
    title: 'Importieren',
    body,
    sheet: true,
    actions: [
      { label: 'Abbrechen', value: false, kind: 'ghost' },
      { label: 'Text importieren', value: 'text', kind: 'primary' },
    ],
    onOpen: (_d, f) => (finish = f),
  });
  let changed = false;
  if (v?.files) changed = await importFiles(v.files);
  else if (v === 'text') {
    if (!ta.value.trim()) {
      toast('Kein Text eingefügt');
      return;
    }
    changed = await importText(ta.value, 'eingefügter Text');
  }
  if (changed) app.refresh();
}

async function packageMenu(pkg, app) {
  const v = await menuSheet(pkg.title, [
    { label: 'Lernstand speichern', icon: 'download', value: 'stand' },
    { label: 'Paket teilen', icon: 'share', value: 'share' },
    { label: 'Fortschritt zurücksetzen', icon: 'reset', value: 'reset', danger: true },
    { label: 'Paket löschen', icon: 'trash', value: 'delete', danger: true },
  ]);
  if (v === 'stand') await exportStandFor(pkg.id);
  else if (v === 'share') await sharePackage(pkg.id);
  else if (v === 'reset') {
    if (await confirmDialog({ title: 'Fortschritt zurücksetzen?', text: `Sterne, Freischaltungen und Wiederholungen von „${pkg.title}“ werden gelöscht. Das Paket bleibt erhalten.`, ok: 'Zurücksetzen', danger: true })) {
      await db.resetProgress(pkg.id);
      toast('Fortschritt zurückgesetzt');
      app.refresh();
    }
  } else if (v === 'delete') {
    if (await confirmDialog({ title: 'Paket löschen?', text: `„${pkg.title}“ und der zugehörige Fortschritt werden von diesem Gerät gelöscht.`, ok: 'Löschen', danger: true })) {
      await db.deletePackage(pkg.id);
      toast('Paket gelöscht');
      app.refresh();
    }
  }
}

function cardRatio(pkg, progress) {
  let learned = 0;
  let total = 0;
  for (const d of pkg.decks || []) {
    const c = deckCounts(d, progress, todayStr());
    learned += c.learned;
    total += c.total;
  }
  return total ? learned / total : 0;
}
