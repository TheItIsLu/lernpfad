// Kartenset: Übersicht, Einstellungen (Richtung, Modus, neue Karten/Tag), Lernen, freies Üben, Kartenliste

import * as db from '../db.js';
import { h, icon, openSheet, toast } from '../ui.js';
import { renderMarkdown } from '../render.js';
import { deckCounts, deckPrefs, cardKey } from '../cards.js';
import { todayStr, nowIso } from '../review.js';
import { loadPackage } from '../store.js';

const NEW_OPTIONS = [5, 10, 20, 30, 50, 100, 9999];

export async function renderDeck(root, app, pid, deckId) {
  const data = await loadPackage(pid);
  if (!data) return app.notFound();
  const { pkg, progress } = data;
  const deck = (pkg.decks || []).find((d) => d.id === deckId);
  if (!deck) return app.notFound();
  const pathHash = `#/p/${encodeURIComponent(pkg.id)}`;
  app.setAccent(pkg.color);
  app.setHeader({ title: pkg.title, back: pathHash, icon: pkg.icon });

  const today = todayStr();
  const L = deck.labels || {};
  const fl = L.front || 'Vorderseite';
  const bl = L.back || 'Rückseite';

  const counts = () => deckCounts(deck, progress, today);
  const stats = h('div.deck-stats');
  const startBtn = h('button.btn.primary.block.big', { type: 'button', onclick: () => app.startDeck(pkg, deck) });
  const doneNote = h('p.deck-done', { hidden: true });
  const refresh = () => {
    const c = counts();
    stats.replaceChildren(
      stat(c.newToday, 'neu heute', 'new'),
      stat(c.due, 'fällig', 'due'),
      stat(`${c.learned}/${c.total}`, 'gelernt', '')
    );
    const n = c.newToday + c.due;
    startBtn.replaceChildren(icon('play'), n ? `Lernen (${n})` : 'Für heute fertig');
    startBtn.disabled = !n;
    doneNote.hidden = !!n;
    doneNote.textContent = '🎉 Alles erledigt. Morgen kommen die nächsten Karten – oder übe frei weiter.';
  };

  const save = async (patch) => {
    const cur = deckPrefs(deck, progress);
    progress.deckPrefs ||= {};
    progress.deckPrefs[deck.id] = { ...cur, ...patch, updatedAt: nowIso() };
    await db.putProgress(progress);
    refresh();
  };

  const prefs = deckPrefs(deck, progress);
  const dirSeg = segmented(
    [
      ['front-back', `${fl} → ${bl}`],
      ['back-front', `${bl} → ${fl}`],
      ['both', 'Beide']
    ],
    prefs.direction,
    (v) => save({ direction: v })
  );
  const modeSeg = segmented(
    [
      ['flip', 'Umdrehen'],
      ['type', 'Eintippen'],
    ],
    prefs.mode,
    (v) => save({ mode: v })
  );
  const newSel = h('select.select', { 'aria-label': 'Neue Karten pro Tag' });
  for (const n of NEW_OPTIONS) newSel.append(h('option', { value: String(n), selected: n === prefs.newPerDay || null }, n === 9999 ? 'alle' : String(n)));
  if (!NEW_OPTIONS.includes(prefs.newPerDay)) newSel.prepend(h('option', { value: String(prefs.newPerDay), selected: true }, String(prefs.newPerDay)));
  newSel.addEventListener('change', () => save({ newPerDay: Number(newSel.value) }));

  refresh();
  root.replaceChildren(
    h(
      'div.screen.narrow.deck-screen',
      h('header.lesson-head', h('p.deck-kicker', icon('copy'), 'Kartenset'), h('h1.lesson-title', deck.title), deck.description ? h('p.path-desc', deck.description) : null),
      stats,
      h('div.deck-actions', startBtn, doneNote,
        h('div.deck-row',
          h('button.btn.ghost', { type: 'button', onclick: () => app.startDeck(pkg, deck, { cram: true }) }, icon('bolt'), 'Freies Üben'),
          h('button.btn.ghost', { type: 'button', onclick: () => openCardList(pkg, deck, progress) }, icon('lesson'), 'Alle Karten'))),
      h('section.set-group',
        h('h2', 'Abfragen'),
        h('p.set-label', 'Richtung'), dirSeg,
        h('p.set-label', 'Antwort'), modeSeg,
        h('p.set-note', 'Beim Eintippen vergleicht die App Zeichen für Zeichen: Passendes wird grün, Fehlendes rot. Teile in Klammern sind optional.'),
        h('label.inline-row', h('span', 'Neue Karten pro Tag'), newSel))
    )
  );
}

function stat(value, label, cls) {
  return h('div.stat', { class: cls || null }, h('strong', String(value)), h('span', label));
}

function segmented(options, value, onChange) {
  const seg = h('div.segmented', { role: 'radiogroup', style: { gridTemplateColumns: `repeat(${options.length}, 1fr)` } });
  const buttons = options.map(([val, label]) =>
    h('button', {
      type: 'button',
      role: 'radio',
      'aria-checked': String(val === value),
      class: val === value ? 'on' : null,
      onclick: () => {
        buttons.forEach((b) => {
          const on = b === buttons[options.findIndex((o) => o[0] === val)];
          b.classList.toggle('on', on);
          b.setAttribute('aria-checked', String(on));
        });
        onChange(val);
      },
    }, label)
  );
  seg.append(...buttons);
  return seg;
}

function openCardList(pkg, deck, progress) {
  const today = todayStr();
  const L = deck.labels || {};
  const list = h('div.card-list');
  const status = (key) => {
    const s = progress.cards[key];
    if (!s) return ['neu', 'st-new'];
    if (s.due <= today) return ['fällig', 'st-due'];
    const days = Math.round((Date.parse(s.due) - Date.parse(today)) / 864e5);
    return [`in ${days} T`, 'st-ok'];
  };
  for (const c of deck.cards) {
    const [st, cls] = status(cardKey(deck.id, c.id, 'f'));
    list.append(
      h('div.card-row',
        h('div.card-row-front.md', { html: renderMarkdown(c.front, { pkg, inline: !/\n/.test(c.front) }) }),
        h('div.card-row-back.md', { html: renderMarkdown(c.back, { pkg, inline: !/\n/.test(c.back) }) }),
        h('span.card-status', { class: cls }, st))
    );
  }
  const head = h('div.card-row.card-row-head', h('div', L.front || 'Vorderseite'), h('div', L.back || 'Rückseite'), h('span', 'Status'));
  openSheet({ title: `${deck.title} · ${deck.cards.length} Karten`, content: h('div', head, list) });
  if (!deck.cards.length) toast('Keine Karten');
}
