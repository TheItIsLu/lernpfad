// Lernpfad – Einstieg: Router, Kopfzeile, Theme, Service Worker, Runden starten/auswerten

import * as db from './db.js';
import { h, icon, iconButton, toast, onNavigationPop, closeAllOverlays, confirmDialog, enableFigureZoom } from './ui.js';
import { store, initStore, applyAccent, applyGoose, currentStreak, markActiveToday } from './store.js';
import { enableSourceLinks } from './screens/sources.js';
import { todayStr, nowIso, wrongEntry, applyReviewAnswer, addIfAbsent, dueTaskIds } from './review.js';
import { evaluateLesson, recordLessonResult, lessonStates, flattenLessons, buildTaskIndex } from './progress.js';
import { createSession, renderSession } from './session.js';
import { renderLibrary } from './screens/library.js';
import { renderPath, quickRefs, reviewRefs } from './screens/path.js';
import { renderLesson } from './screens/lesson.js';
import { renderResult } from './screens/result.js';
import { renderSettings } from './screens/settings.js';
import { renderDeck } from './screens/deck.js';
import { renderCardSession } from './cardsession.js';
import { buildDeckSession, buildPackageSession, packageCardCounts, rateCard, deckCounts } from './cards.js';

const main = document.getElementById('main');
const appbar = document.getElementById('appbar');
const scrollMemory = new Map();
let routeToken = 0;
let currentHash = null;
let sessionView = null;

const enc = encodeURIComponent;
const dec = (s) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

// ---------------------------------------------------------------- Navigation

const app = {
  restoringScroll: false,

  go(hash, { replace = false } = {}) {
    const cur = history.state || {};
    const state = replace ? { depth: cur.depth || 0, prev: cur.prev ?? null } : { depth: (cur.depth || 0) + 1, prev: location.hash || '#/' };
    history[replace ? 'replaceState' : 'pushState'](state, '', hash);
    route(false);
  },

  /** Zurück zu einem früheren Bildschirm – über die History, wenn er direkt dahinter liegt */
  backTo(hash) {
    if (history.state?.prev === hash) history.back();
    else app.go(hash, { replace: true });
  },

  refresh() {
    const y = window.scrollY;
    route(false, { keepScroll: y });
  },

  notFound() {
    toast('Nicht gefunden');
    app.go('#/', { replace: true });
  },

  setHeader({ title, back, icon: emoji, settings = false }) {
    const left = back ? iconButton('back', 'Zurück', () => app.backTo(back)) : h('span.appbar-logo', { 'aria-hidden': 'true' }, h('img', { src: 'icons/icon.svg', alt: '' }));
    const streak = currentStreak();
    const activeToday = store.activeDays.includes(todayStr());
    const right = h(
      'div.appbar-right',
      h('span.streak', { class: streak ? (activeToday ? 'on' : 'pending') : 'off', title: `${streak} ${streak === 1 ? 'Tag' : 'Tage'} in Folge`, 'aria-label': `Streak: ${streak} ${streak === 1 ? 'Tag' : 'Tage'}` }, icon('flame'), h('span', String(streak))),
      settings ? iconButton('settings', 'Einstellungen', () => app.go('#/settings')) : null
    );
    appbar.replaceChildren(h('div.appbar-inner', left, h('h1.appbar-title', emoji ? h('span.appbar-emoji', emoji) : null, h('span', title)), right));
    document.title = title === 'Lernpfad' ? 'Lernpfad' : `${title} – Lernpfad`;
  },

  setAccent(color) {
    applyAccent(color);
  },

  applyTheme,

  async startLesson(pkg, lesson, { replace = true } = {}) {
    const progress = await db.getProgress(pkg.id);
    beginSession({ mode: 'lesson', pkg, lesson, refs: lesson.tasks.map((task) => ({ task, lesson })), progress }, replace);
  },

  async startReview(pkg, { replace = false } = {}) {
    const progress = await db.getProgress(pkg.id);
    const refs = reviewRefs(pkg, progress);
    if (!refs.length) return toast('Gerade ist nichts zur Wiederholung fällig');
    beginSession({ mode: 'review', pkg, refs, progress }, replace);
  },

  async startQuick(pkg, { replace = false } = {}) {
    const progress = await db.getProgress(pkg.id);
    const refs = quickRefs(pkg, progress);
    if (!refs.length) return toast('Noch keine Aufgaben freigeschaltet');
    beginSession({ mode: 'quick', pkg, refs, progress }, replace);
  },

  startDeck(pkg, deck, opts = {}) {
    return beginDeck(pkg, deck, opts);
  },

  startAllDecks(pkg, opts = {}) {
    return beginAllDecks(pkg, opts);
  },
};

async function beginDeck(pkg, deck, { cram = false, replace = false } = {}) {
  const progress = await db.getProgress(pkg.id);
  const items = buildDeckSession(deck, progress, todayStr(), { cram });
  if (!items.length) return toast('Gerade ist keine Karte fällig');
  const { prefs } = deckCounts(deck, progress, todayStr());
  const hash = `#/p/${enc(pkg.id)}/d/${enc(deck.id)}/s`;
  store.session = { kind: 'cards', active: true, pkg, deck, items, mode: prefs.mode, cram, progress, hash };
  app.go(hash, { replace });
}

/** Alle Kartensets eines Pakets in einer Runde */
async function beginAllDecks(pkg, { cram = false, replace = false } = {}) {
  const progress = await db.getProgress(pkg.id);
  const items = buildPackageSession(pkg, progress, todayStr(), { cram });
  if (!items.length) return toast('Gerade ist keine Karte fällig');
  const hash = `#/p/${enc(pkg.id)}/karten/s`;
  const deck = { id: '*', title: 'Alle Kartensets' };
  store.session = { kind: 'cards', all: true, active: true, pkg, deck, items, mode: 'flip', cram, progress, hash };
  app.go(hash, { replace });
}

function cardHooks(s) {
  const deckHash = s.all ? `#/p/${enc(s.pkg.id)}` : `#/p/${enc(s.pkg.id)}/d/${enc(s.deck.id)}`;
  const today = todayStr();
  return {
    onGrade(item, grade) {
      s.progress.cards[item.key] = rateCard(s.progress.cards[item.key], grade, today, nowIso());
      db.putProgress(s.progress).catch((e) => toast(`Speichern fehlgeschlagen: ${e.message || e}`));
    },
    async onFinish(stats) {
      if (!s.cram) await markActiveToday();
      await db.putProgress(s.progress);
      const c = s.all ? packageCardCounts(s.pkg, s.progress, today) : deckCounts(s.deck, s.progress, today);
      store.session = null;
      store.result = { mode: 'cards', all: !!s.all, pkg: s.pkg, deck: s.deck, cram: s.cram, ...stats, remaining: c.due + c.newToday, deckHash };
      app.go(`#/p/${enc(s.pkg.id)}/r`, { replace: true });
    },
    onAbort() {
      store.session = null;
      app.backTo(deckHash);
    },
  };
}

function beginSession({ mode, pkg, lesson, refs, progress }, replace) {
  const s = createSession({ mode, pkg, lesson, refs });
  s.progress = progress;
  s.mastered = 0;
  store.session = s;
  app.go(`#/p/${enc(pkg.id)}/s`, { replace });
}

function sessionHooks(s) {
  const pathHash = `#/p/${enc(s.pkg.id)}`;
  const progress = s.progress;
  const today = todayStr();
  return {
    onAnswer(item, correct, isFirst) {
      const id = item.task.id;
      const now = nowIso();
      if (s.mode === 'review') {
        if (!isFirst) return;
        const before = progress.review[id];
        const after = applyReviewAnswer(before, correct, today, now);
        if (after.mastered && !before?.mastered) s.mastered++;
        progress.review[id] = after;
      } else if (!correct) {
        progress.review[id] = wrongEntry(today, now); // falsch → (zurück) in Box 1
      } else return;
      db.putProgress(progress).catch((e) => toast(`Speichern fehlgeschlagen: ${e.message || e}`));
    },

    async onFinish(stats) {
      const now = nowIso();
      const result = { mode: s.mode, pkg: s.pkg, lesson: s.lesson, ...stats };
      if (s.mode === 'lesson') {
        const before = progress.lessons[s.lesson.id];
        const ev = evaluateLesson(s.lesson, stats.firstTryCorrect, stats.total);
        recordLessonResult(progress, s.lesson, ev, now);
        if (ev.done) for (const t of s.lesson.tasks) if (t.type === 'flashcard') addIfAbsent(progress.review, t.id, today, now);
        result.eval = ev;
        result.improved = !!before && (ev.stars > (before.stars || 0) || (ev.done && !before.done));
        const flat = flattenLessons(s.pkg);
        const i = flat.findIndex((x) => x.lesson.id === s.lesson.id);
        const next = flat[i + 1]?.lesson;
        const states = lessonStates(s.pkg, progress, { unlockAll: store.settings.unlockAll });
        result.nextLesson = next && states.get(next.id).state !== 'locked' && ev.done ? next : null;
        await markActiveToday();
      } else if (s.mode === 'review') {
        result.mastered = s.mastered;
        result.remainingDue = dueTaskIds(progress.review, buildTaskIndex(s.pkg), today).length;
        await markActiveToday();
      }
      await db.putProgress(progress);
      store.session = null;
      store.result = result;
      app.go(`${pathHash}/r`, { replace: true });
    },

    onAbort() {
      store.session = null;
      app.backTo(pathHash);
    },
  };
}

// ---------------------------------------------------------------- Router

const routes = [
  [/^#\/?$/, (root) => renderLibrary(root, app)],
  [/^#\/settings$/, (root) => renderSettings(root, app)],
  [/^#\/p\/([^/]+)$/, (root, m) => renderPath(root, app, dec(m[1]))],
  [/^#\/p\/([^/]+)\/l\/([^/]+)$/, (root, m) => renderLesson(root, app, dec(m[1]), dec(m[2]))],
  [/^#\/p\/([^/]+)\/s$/, (root, m) => renderSessionRoute(root, dec(m[1]))],
  [/^#\/p\/([^/]+)\/r$/, (root, m) => renderResultRoute(root, dec(m[1]))],
  [/^#\/p\/([^/]+)\/d\/([^/]+)$/, (root, m) => renderDeck(root, app, dec(m[1]), dec(m[2]))],
  [/^#\/p\/([^/]+)\/d\/([^/]+)\/s$/, (root, m) => renderCardSessionRoute(root, dec(m[1]))],
  [/^#\/p\/([^/]+)\/karten\/s$/, (root, m) => renderCardSessionRoute(root, dec(m[1]))],
];

function renderCardSessionRoute(root, pid) {
  const s = store.session;
  if (!s || s.kind !== 'cards' || s.pkg.id !== pid || !s.active) return app.go(`#/p/${enc(pid)}`, { replace: true });
  sessionView = renderCardSession(root, s, cardHooks(s));
}

function renderSessionRoute(root, pid) {
  const s = store.session;
  if (!s || s.pkg.id !== pid || !s.active) return app.go(`#/p/${enc(pid)}`, { replace: true });
  sessionView = renderSession(root, s, sessionHooks(s));
}

function renderResultRoute(root, pid) {
  const r = store.result;
  if (!r || r.pkg.id !== pid) return app.go(`#/p/${enc(pid)}`, { replace: true });
  renderResult(root, app, r);
}

async function route(fromPop, { keepScroll } = {}) {
  const hash = location.hash || '#/';
  const s = store.session;
  const sessionHash = s ? s.hash || `#/p/${enc(s.pkg.id)}/s` : null;

  // Zurück-Taste während einer Runde: erst nachfragen
  if (fromPop && s?.active && currentHash === sessionHash && hash !== sessionHash) {
    const ok = await confirmDialog({ title: 'Runde abbrechen?', text: 'Das Ergebnis dieser Runde wird nicht gewertet.', ok: 'Abbrechen', cancel: 'Weiterlernen', danger: true });
    if (!ok) {
      history.pushState({ ...(history.state || {}), prev: history.state?.prev ?? null }, '', sessionHash);
      return;
    }
    s.active = false;
    store.session = null;
  }
  if (currentHash && currentHash !== hash) {
    scrollMemory.set(currentHash, window.scrollY);
    await closeAllOverlays();
  }
  if (sessionView && hash !== sessionHash) {
    sessionView.cleanup();
    sessionView = null;
  }
  currentHash = hash;
  const token = ++routeToken;
  const view = h('div.view');
  const inSession = /\/s$/.test(hash);
  document.body.classList.toggle('in-session', inSession);
  let matched = false;
  for (const [re, render] of routes) {
    const m = hash.match(re);
    if (!m) continue;
    matched = true;
    app.restoringScroll = fromPop && scrollMemory.has(hash);
    try {
      await render(view, m);
    } catch (e) {
      console.error(e);
      view.replaceChildren(h('div.screen.narrow', h('div.empty', h('h2', 'Da ist etwas schiefgelaufen'), h('p', String(e.message || e)), h('button.btn.primary', { type: 'button', onclick: () => app.go('#/', { replace: true }) }, 'Zur Bibliothek'))));
    }
    break;
  }
  if (token !== routeToken) return; // inzwischen weiter navigiert
  if (!matched) return app.go('#/', { replace: true });
  if (view.childNodes.length) main.replaceChildren(view);
  if (keepScroll != null) window.scrollTo(0, keepScroll);
  else if (fromPop && scrollMemory.has(hash)) window.scrollTo(0, scrollMemory.get(hash));
  else window.scrollTo(0, 0);
  app.restoringScroll = false;
}

onNavigationPop(() => route(true));

// ---------------------------------------------------------------- Theme

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

function applyTheme() {
  const t = store.settings.theme;
  const root = document.documentElement;
  if (t === 'light' || t === 'dark') root.dataset.theme = t;
  else delete root.dataset.theme;
  const dark = t === 'dark' || (t !== 'light' && darkQuery.matches);
  root.style.colorScheme = dark ? 'dark' : 'light';
  const color = dark ? '#121318' : '#f6f6fa';
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
  document.head.append(h('meta', { name: 'theme-color', content: color }));
}
darkQuery.addEventListener?.('change', () => applyTheme());

// ---------------------------------------------------------------- Service Worker + Update-Hinweis

function setupServiceWorker() {
  if (!('serviceWorker' in navigator) || window.Capacitor?.isNativePlatform?.() || location.protocol === 'file:') return;
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Nur bei echten Updates neu laden (nicht bei der allerersten Installation)
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });
  const showUpdate = (worker) =>
    toast('Neue Version verfügbar', {
      action: 'Neu laden',
      persistent: true,
      id: 'update',
      onAction: () => worker.postMessage({ type: 'SKIP_WAITING' }),
    });
  navigator.serviceWorker
    .register('sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w?.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) showUpdate(w);
        });
      });
      const check = () => reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
      setInterval(check, 30 * 60 * 1000);
    })
    .catch((e) => console.warn('Service Worker nicht registriert:', e));
}

// ---------------------------------------------------------------- Start

async function start() {
  window.addEventListener('unhandledrejection', (e) => {
    console.error(e.reason);
    toast(`Fehler: ${e.reason?.message || e.reason}`);
  });
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  try {
    await initStore();
  } catch (e) {
    main.replaceChildren(h('div.screen.narrow', h('div.empty', h('h2', 'Speicher nicht verfügbar'), h('p', `Die App kann ihre Daten nicht speichern (${e.message || e}). Im privaten Modus funktioniert IndexedDB teils nicht.`))));
    return;
  }
  applyTheme();
  applyGoose();
  enableFigureZoom(document);
  enableSourceLinks(document);
  if (!history.state) history.replaceState({ depth: 0, prev: null }, '', location.hash || '#/');
  route(false);
  setupServiceWorker();
  // Beim ersten Start dauerhaften Speicher anfragen
  if (!(await db.getMeta('persistAsked', false))) {
    await db.setMeta('persistAsked', true);
    try {
      await navigator.storage?.persist?.();
    } catch {}
  }
}

start();
