// Aufgaben-Runde: eine Aufgabe pro Bildschirm, Prüfen, Feedback-Leiste, Wiederholung falscher Aufgaben

import { h, icon, iconButton, progressBar, dialog, toast, copyText, confirmDialog, overlayOpen, reducedMotion } from './ui.js';
import { renderMarkdown } from './render.js';
import { createTask } from './tasks/index.js';
import { openSummarySheet } from './screens/summary.js';
import { formatNumber } from './tasks/input.js';

const PRAISE = ['Richtig!', 'Super!', 'Genau!', 'Sehr gut!', 'Stimmt!'];

/**
 * session: { mode: 'lesson'|'review'|'quick', pkg, lesson?, items: [{ task, lesson }], retryWrong }
 * hooks:   { onAnswer(item, correct, isFirst), onFinish(stats), onAbort() }
 */
export function createSession({ mode, pkg, lesson, refs, retryWrong }) {
  return {
    mode,
    pkg,
    lesson,
    retryWrong: retryWrong ?? mode !== 'quick',
    items: refs.map((r) => ({ task: r.task, lesson: r.lesson, first: null, attempts: 0 })),
    queue: refs.map((_, i) => i),
    solved: 0,
    mistakes: 0,
    active: true,
  };
}

export function renderSession(root, s, hooks) {
  const md = (src, opts = {}) => renderMarkdown(src, { pkg: s.pkg, ...opts });
  let current = null; // { item, mod, checked }
  let keyListener = null;

  const bar = progressBar(0, 'session-progress');
  const bookBtn = iconButton('book', 'Zusammenfassung öffnen', () => {
    if (current?.item.lesson.summary) openSummarySheet(s.pkg, current.item.lesson);
  });
  const head = h('header.session-head', iconButton('x', 'Abbrechen', () => abort()), bar, bookBtn);
  const body = h('main.session-body');
  const checkBtn = h('button.btn.primary.block.check-btn', { type: 'button', disabled: true, onclick: () => doCheck() }, 'Prüfen');
  const foot = h('footer.session-foot');
  const feedback = h('section.feedback', { 'aria-live': 'polite', hidden: true });
  const screen = h('div.session', head, body, foot, feedback);
  root.replaceChildren(screen);

  function updateProgress() {
    const total = s.items.length;
    const fill = bar.firstChild;
    const ratio = total ? s.solved / total : 0;
    fill.style.width = `${ratio * 100}%`;
    bar.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
  }

  async function abort() {
    const what = s.mode === 'lesson' ? (s.lesson?.kind === 'checkpoint' ? 'Checkpoint' : 'Lektion') : s.mode === 'review' ? 'Wiederholung' : 'Schnelltest';
    const ok = await confirmDialog({
      title: `${what} abbrechen?`,
      text: s.mode === 'review' ? 'Bereits beantwortete Wiederholungen bleiben gespeichert.' : 'Das Ergebnis dieser Runde wird nicht gewertet.',
      ok: 'Abbrechen',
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
    if (!s.queue.length) {
      s.active = false;
      cleanup();
      const firstTryCorrect = s.items.filter((it) => it.first === true).length;
      hooks.onFinish({ total: s.items.length, firstTryCorrect, mistakes: s.mistakes, items: s.items });
      return;
    }
    const idx = s.queue.shift();
    showTask(s.items[idx], idx);
  }

  function showTask(item, idx) {
    const { task } = item;
    feedback.hidden = true;
    feedback.classList.remove('show', 'ok', 'bad');
    screen.classList.remove('has-feedback');
    body.style.paddingBottom = '';
    bookBtn.hidden = !item.lesson.summary;

    const env = {
      md,
      rng: Math.random,
      onChange: () => (checkBtn.disabled = !(current?.mod.isReady() && !current.checked)),
      requestCheck: () => !checkBtn.disabled && doCheck(),
      grade: (res) => afterCheck(res),
    };
    const mod = createTask(task, env);
    current = { item, idx, mod, checked: false, hintShown: false };

    const meta = h('div.task-meta');
    if (item.attempts > 0) meta.append(h('span.badge.retry', icon('repeat'), 'Nochmal'));
    if (s.mode !== 'lesson') meta.append(h('span.badge.muted', item.lesson.title));
    const content = h('div.task', { dataset: { type: task.type, id: task.id } });
    if (meta.childNodes.length) content.append(meta);
    if (task.prompt) content.append(h('div.prompt.md', { html: md(task.prompt) }));
    if (task.hint) {
      const hintBox = h('div.hint-box.gans-say', { hidden: true }, h('span.gans-img', { 'aria-hidden': 'true' }), h('div.gans-bubble.md', { html: md(task.hint) }));
      const hintBtn = h('button.btn.ghost.small.hint-btn', { type: 'button', onclick: () => {
        hintBox.hidden = !hintBox.hidden;
        hintBtn.setAttribute('aria-expanded', String(!hintBox.hidden));
      } }, icon('bulb'), 'Hinweis');
      hintBtn.setAttribute('aria-expanded', 'false');
      content.append(hintBtn, hintBox);
    }
    content.append(h('div.task-ui', mod.el));
    body.replaceChildren(content);
    body.scrollTop = 0;
    window.scrollTo(0, 0);

    foot.replaceChildren(mod.selfGraded ? mod.actions : checkBtn);
    checkBtn.disabled = !mod.isReady(); // z. B. order: die gemischte Reihenfolge ist schon eine Antwort
    checkBtn.textContent = 'Prüfen';
    mod.focus?.();
    if (!reducedMotion()) content.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'ease-out' });
  }

  function doCheck() {
    if (!current || current.checked || !current.mod.isReady()) return;
    afterCheck(current.mod.check());
  }

  function afterCheck(res) {
    if (!current || current.checked) return;
    current.checked = true;
    checkBtn.disabled = true;
    const { item, idx, mod } = current;
    const isFirst = item.attempts === 0;
    item.attempts++;
    if (isFirst) item.first = res.correct;
    if (res.correct) s.solved++;
    else {
      s.mistakes++;
      if (s.retryWrong) s.queue.push(idx);
    }
    if (s.mode === 'quick') s.solved = s.items.filter((it) => it.attempts > 0).length;
    updateProgress();
    try {
      hooks.onAnswer(item, res.correct, isFirst);
    } catch (e) {
      console.error(e);
    }
    showFeedback(item, mod, res);
  }

  function showFeedback(item, mod, res) {
    const { task } = item;
    const ok = res.correct;
    const isCard = task.type === 'flashcard';
    let title;
    if (isCard) title = ok ? 'Gewusst!' : 'Nicht gewusst';
    else title = ok ? PRAISE[Math.floor(Math.random() * PRAISE.length)] : 'Leider falsch';
    const willRetry = !ok && s.retryWrong;

    const content = h('div.feedback-inner');
    content.append(
      h('div.feedback-head',
        h('span.feedback-icon', icon(ok ? 'check' : 'x')),
        h('h2.feedback-title', title),
        h('button.icon-btn.flag-btn', { type: 'button', 'aria-label': 'Fehler melden', title: 'Fehler melden', onclick: () => reportError(item, res) }, icon('flag'))
      )
    );
    const scroll = h('div.feedback-scroll');
    if (!ok && !isCard) {
      const sol = mod.solutionHtml();
      if (sol) scroll.append(h('div.feedback-label', 'Richtige Lösung:'), h('div.feedback-solution.md', { html: sol }));
    }
    if (task.explanation) scroll.append(h('div.feedback-expl.gans-say', h('span.gans-img', { 'aria-hidden': 'true' }), h('div.gans-bubble.md', { html: md(task.explanation) })));
    if (willRetry) scroll.append(h('p.feedback-note', icon('repeat'), 'Diese Aufgabe kommt am Ende noch einmal.'));
    if (scroll.childNodes.length) content.append(scroll);
    const cont = h('button.btn.block.continue-btn', { type: 'button', class: ok ? 'ok' : 'bad', onclick: () => next() }, 'Weiter');
    content.append(cont);

    feedback.replaceChildren(content);
    feedback.classList.add(ok ? 'ok' : 'bad');
    feedback.hidden = false;
    screen.classList.add('has-feedback');
    requestAnimationFrame(() => {
      feedback.classList.add('show');
      body.style.paddingBottom = `${feedback.offsetHeight + 16}px`;
      cont.focus({ preventScroll: true });
    });
    if (!ok) navigator.vibrate?.(40);
  }

  async function reportError(item, res) {
    const ta = h('textarea.report-note', { rows: '4', placeholder: 'Was stimmt nicht? (optional)' });
    const v = await dialog({
      title: 'Fehler melden',
      body: h('div', h('p.dlg-text', 'Beschreibe kurz das Problem. Danach wird alles Nötige in die Zwischenablage kopiert, damit du die Aufgabe korrigieren lassen kannst.'), ta),
      actions: [
        { label: 'Abbrechen', value: false, kind: 'ghost' },
        { label: 'Kopieren', value: true, kind: 'primary', icon: 'copy' },
      ],
      onOpen: () => setTimeout(() => ta.focus(), 50),
    });
    if (v !== true) return;
    const text = buildReport(s.pkg, item, res.given, ta.value.trim());
    const copied = await copyText(text);
    if (copied) toast('Fehlermeldung in die Zwischenablage kopiert');
    else {
      // Fallback: Text zum manuellen Kopieren anzeigen
      const out = h('textarea.report-note', { rows: '10', readonly: true });
      out.value = text;
      await dialog({ title: 'Bitte manuell kopieren', body: out, onOpen: () => out.select() });
    }
  }

  keyListener = (e) => {
    if (overlayOpen() || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.target.closest?.('textarea')) return;
    if (e.key === 'Enter') {
      if (current?.checked && !feedback.hidden) {
        e.preventDefault();
        next();
      } else if (e.target.tagName !== 'INPUT' && !checkBtn.disabled) {
        e.preventDefault();
        doCheck();
      }
      return;
    }
    if (e.target.tagName === 'INPUT' || current?.checked) return;
    if (current?.mod.keyHandler?.(e)) e.preventDefault();
  };
  document.addEventListener('keydown', keyListener);

  updateProgress();
  next();
  return { abort, cleanup };
}

// ---------------------------------------------------------------- Fehler melden

export function expectedAnswer(task) {
  switch (task.type) {
    case 'single':
      return task.options[task.answer];
    case 'multi':
      return task.answer.map((i) => task.options[i]).join(' | ');
    case 'truefalse':
      return task.answer ? 'Wahr' : 'Falsch';
    case 'cloze':
      return task.gaps.map((g, i) => `Lücke ${i + 1}: ${g.accept.join(' / ')}`).join(' | ');
    case 'input':
      if ('number' in task.answer) {
        const a = task.answer;
        return `${formatNumber(a.number)}${a.unit ? ' ' + a.unit : ''}${a.tolerance ? ` (± ${formatNumber(a.tolerance)})` : ''}`;
      }
      return task.answer.accept.join(' / ');
    case 'order':
      return task.items.join(' → ');
    case 'match':
      return task.pairs.map((p) => `${p[0]} → ${p[1]}`).join('; ');
    case 'flashcard':
      return task.back;
    default:
      return '';
  }
}

export function buildReport(pkg, item, given, note) {
  const { task, lesson } = item;
  const lines = [
    'Fehlermeldung aus Lernpfad',
    `Paket-ID: ${pkg.id}`,
    `Version: ${pkg.version}`,
    `Aufgaben-ID: ${task.id} (Typ: ${task.type}, Lektion: ${lesson.id})`,
    `Aufgabentext: ${task.prompt || task.front || ''}`,
  ];
  if (task.type === 'cloze') lines.push(`Lückentext: ${task.text}`);
  if (task.type === 'flashcard' && task.prompt) lines.push(`Vorderseite: ${task.front}`);
  lines.push(`Gegebene Antwort: ${given ?? '(keine)'}`);
  lines.push(`Hinterlegte Lösung: ${expectedAnswer(task)}`);
  lines.push(`Anmerkung: ${note || '(keine)'}`);
  return lines.join('\n');
}
