// Karteikarten-Runde (Anki-ähnlich): Frage → umdrehen oder eintippen → Nochmal / Schwer / Gut / Einfach

import { h, icon, iconButton, progressBar, confirmDialog, overlayOpen, reducedMotion } from './ui.js';
import { renderMarkdown, escapeHtml } from './render.js';
import { GRADES, rateCard, intervalLabel, checkTyped, typeable } from './cards.js';
import { todayStr } from './review.js';

const GRADE_INFO = [
  { g: GRADES.again, label: 'Nochmal', cls: 'g-again', key: '1' },
  { g: GRADES.hard, label: 'Schwer', cls: 'g-hard', key: '2' },
  { g: GRADES.good, label: 'Gut', cls: 'g-good', key: '3' },
  { g: GRADES.easy, label: 'Einfach', cls: 'g-easy', key: '4' },
];

/**
 * s: { pkg, deck, items: [{card, dir, key}], mode, cram, progress }
 * hooks: { onGrade(item, grade), onFinish(stats), onAbort() }
 */
export function renderCardSession(root, s, hooks) {
  const md = (src, opts = {}) => renderMarkdown(src, { pkg: s.pkg, ...opts });
  const total = s.items.length;
  const queue = s.items.map((it) => ({ ...it, again: 0 }));
  const done = new Set();
  const stats = { total, counts: { 1: 0, 2: 0, 3: 0, 4: 0 }, firstGood: 0 };
  const seen = new Set();
  let current = null;
  let keyListener = null;

  const bar = progressBar(0, 'session-progress');
  const head = h('header.session-head', iconButton('x', 'Abbrechen', () => abort()), bar, h('span.deck-count', { 'aria-live': 'polite' }));
  const body = h('main.session-body');
  const foot = h('footer.session-foot');
  const screen = h('div.session.card-session', head, body, foot);
  root.replaceChildren(screen);

  function updateProgress() {
    const ratio = total ? done.size / total : 1;
    bar.firstChild.style.width = `${ratio * 100}%`;
    head.querySelector('.deck-count').textContent = `${Math.max(0, total - done.size)}`;
  }

  async function abort() {
    const ok = await confirmDialog({
      title: 'Karten-Runde beenden?',
      text: s.cram ? 'Freies Üben wird nicht gespeichert.' : 'Bereits bewertete Karten bleiben gespeichert.',
      ok: 'Beenden',
      cancel: 'Weiterlernen',
      danger: true,
    });
    if (ok) {
      s.active = false;
      cleanup();
      hooks.onAbort();
    }
  }

  function cleanup() {
    if (keyListener) document.removeEventListener('keydown', keyListener);
    keyListener = null;
  }

  function next() {
    const item = queue.shift();
    if (!item) {
      s.active = false;
      cleanup();
      hooks.onFinish(stats);
      return;
    }
    show(item);
  }

  function show(item) {
    const { card, dir } = item;
    const askSide = dir === 'f' ? 'front' : 'back';
    const ansSide = dir === 'f' ? 'back' : 'front';
    const isNew = !s.cram && !s.progress.cards[item.key];
    const labels = item.deck?.labels || s.deck?.labels || {};
    const mode = item.mode || s.mode;
    const typing = mode === 'type' && typeable(card, ansSide);
    current = { item, askSide, ansSide, typing, labels, revealed: false, suggest: null };

    const meta = h('div.task-meta');
    if (isNew) meta.append(h('span.badge.new', 'Neu'));
    if (item.again) meta.append(h('span.badge.retry', icon('repeat'), 'Nochmal'));
    if (s.all && item.deck) meta.append(h('span.badge.muted', item.deck.title));
    if (mode === 'type' && !typing) meta.append(h('span.badge.muted', 'zum Umdrehen'));

    const q = h('div.cardq', h('span.card-label', labels[askSide] || (askSide === 'front' ? 'Vorderseite' : 'Rückseite')), h('div.cardq-text.md', { html: md(card[askSide]) }));
    const sheet = h('div.study-card', q);
    const content = h('div.task.card-task', { dataset: { card: card.id, dir } });
    if (meta.childNodes.length) content.append(meta);
    content.append(sheet);
    if (card.hint) {
      const hintBox = h('div.hint-box.gans-say', { hidden: true }, h('span.gans-img', { 'aria-hidden': 'true' }), h('div.gans-bubble.md', { html: md(card.hint) }));
      content.append(h('button.btn.ghost.small.hint-btn', { type: 'button', onclick: () => (hintBox.hidden = !hintBox.hidden) }, icon('bulb'), 'Hinweis'), hintBox);
    }
    let input = null;
    if (typing) {
      input = h('input.text-input.card-input', {
        type: 'text',
        autocomplete: 'off',
        autocapitalize: 'off',
        spellcheck: 'false',
        enterkeyhint: 'done',
        placeholder: `${labels[ansSide] || 'Antwort'} eintippen`,
        'aria-label': 'Antwort eintippen',
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          // Taste hier stoppen – sonst wertet die App dasselbe Enter gleich als Bewertung
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat) reveal();
        }
      });
      content.append(input);
    }
    current.sheet = sheet;
    current.input = input;
    current.content = content;
    body.replaceChildren(content);
    window.scrollTo(0, 0);
    foot.replaceChildren(h('button.btn.primary.block.check-btn', { type: 'button', onclick: () => reveal() }, typing ? 'Prüfen' : 'Antwort zeigen'));
    if (input && !matchMedia('(pointer: coarse)').matches) input.focus();
    if (!reducedMotion()) content.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 160, easing: 'ease-out' });
    updateProgress();
  }

  function reveal() {
    if (!current || current.revealed) return;
    current.revealed = true;
    const { item, ansSide, typing, sheet, input, content, labels } = current;
    const { card } = item;
    if (typing) {
      const res = checkTyped(input.value, card, ansSide);
      current.suggest = res.suggest;
      input.readOnly = true;
      input.classList.add(res.correct ? 'correct' : 'wrong');
      content.insertBefore(diffView(input.value, res), input.nextSibling);
    }
    sheet.append(
      h('hr.card-divider'),
      h('div.carda', h('span.card-label', labels[ansSide] || (ansSide === 'front' ? 'Vorderseite' : 'Rückseite')), h('div.carda-text.md', { html: md(card[ansSide]) })),
      card.note ? h('div.card-note.md', { html: md(card.note) }) : null
    );
    foot.replaceChildren(gradeButtons(item));
    const sug = foot.querySelector('.suggested');
    (sug || foot.querySelector('.g-good'))?.focus({ preventScroll: true });
  }

  function gradeButtons(item) {
    const row = h('div.grade-grid', { class: s.cram ? 'cram' : null });
    const today = todayStr();
    const infos = s.cram ? [GRADE_INFO[0], { ...GRADE_INFO[2], label: 'Gewusst' }] : GRADE_INFO;
    for (const gi of infos) {
      const preview = s.cram ? '' : gi.g === GRADES.again ? 'gleich' : intervalLabel(rateCard(s.progress.cards[item.key], gi.g, today, '').interval);
      row.append(
        h(`button.btn.grade.${gi.cls}`, { type: 'button', class: current.suggest === gi.g ? 'suggested' : null, onclick: () => grade(gi.g) },
          h('span.grade-label', gi.label), preview ? h('small', preview) : null)
      );
    }
    return row;
  }

  function grade(g) {
    if (!current?.revealed) return;
    const { item } = current;
    if (!seen.has(item.key)) {
      seen.add(item.key);
      stats.counts[g]++;
      if (g >= GRADES.good) stats.firstGood++;
    }
    if (!s.cram) hooks.onGrade(item, g);
    if (g === GRADES.again) {
      queue.splice(Math.min(queue.length, 3), 0, { ...item, again: item.again + 1 });
    } else done.add(item.key);
    current = null;
    next();
  }

  keyListener = (e) => {
    if (overlayOpen() || e.ctrlKey || e.metaKey || e.altKey || e.repeat || !current) return;
    if (e.target.tagName === 'INPUT' && !e.target.readOnly) return;
    if (e.target.closest?.('textarea')) return;
    if (!current.revealed) {
      if ((e.key === ' ' || e.key === 'Enter') && e.target.tagName !== 'INPUT') {
        e.preventDefault();
        reveal();
      }
      return;
    }
    const map = s.cram ? { 1: GRADES.again, 2: GRADES.good, ' ': GRADES.good } : { 1: 1, 2: 2, 3: 3, 4: 4, ' ': GRADES.good };
    if (e.key === 'Enter') {
      e.preventDefault();
      grade(current.suggest || GRADES.good);
    } else if (map[e.key]) {
      e.preventDefault();
      grade(map[e.key]);
    }
  };
  document.addEventListener('keydown', keyListener);

  updateProgress();
  next();
  return { cleanup, abort };
}

/** Anki-Vergleich: passende Zeichen grün, fehlende/falsche rot */
function diffView(typed, res) {
  const line = (parts, missing) =>
    parts.map((p) => `<span class="${p.ok ? 'd-ok' : missing ? 'd-miss' : 'd-bad'}">${p.ch === ' ' ? '&nbsp;' : escapeHtml(p.ch)}</span>`).join('');
  const wrap = h('div.type-diff', { class: res.correct ? 'is-correct' : null });
  if (res.correct) {
    wrap.append(h('div.diff-row', h('span.diff-label', icon('check'), 'Richtig'), h('span.diff-text', { html: line(res.diff.expected, false) })));
  } else {
    wrap.append(
      h('div.diff-row', h('span.diff-label', 'Deine Antwort'), h('span.diff-text', { html: typed.trim() ? line(res.diff.typed, false) : '<em class="muted">(leer)</em>' })),
      h('div.diff-row', h('span.diff-label', 'Richtig wäre'), h('span.diff-text', { html: line(res.diff.expected, true) })),
      h('div.diff-score', res.ratio >= 0.75 ? 'Fast richtig – nur Kleinigkeiten fehlen.' : `${Math.round(res.ratio * 100)} % Übereinstimmung`)
    );
  }
  return wrap;
}
