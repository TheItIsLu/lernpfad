// Fortschritt: Freischaltung, Sterne, Streak, Zusammenführen (reines JS)

import { addDays } from './review.js';
import { mergeCardMaps } from './cards.js';

export function emptyProgress(packageId) {
  return { packageId, lessons: {}, review: {}, cards: {}, deckPrefs: {} };
}

/** Alle Lektionen in Pfad-Reihenfolge */
export function flattenLessons(pkg) {
  const out = [];
  (pkg.units || []).forEach((unit, ui) =>
    unit.lessons.forEach((lesson) => out.push({ lesson, unit, unitIndex: ui, index: out.length }))
  );
  return out;
}

export const isCheckpoint = (lesson) => lesson.kind === 'checkpoint';
export const passPercentOf = (lesson) => (typeof lesson.passPercent === 'number' ? lesson.passPercent : 80);

/** Map taskId -> { task, lesson, unit } */
export function buildTaskIndex(pkg) {
  const m = new Map();
  for (const { lesson, unit } of flattenLessons(pkg)) {
    for (const task of lesson.tasks) m.set(task.id, { task, lesson, unit });
  }
  return m;
}

const isDone = (entry) => !!(entry && entry.done);

/**
 * Status aller Lektionen.
 * Rückgabe: Map lessonId -> { state: 'locked'|'open'|'done', current: bool, stars }
 * Linear: offen, wenn die vorherige erledigt ist (bei Checkpoints heißt erledigt = bestanden).
 */
export function lessonStates(pkg, progress, { unlockAll = false } = {}) {
  const flat = flattenLessons(pkg);
  const states = new Map();
  let currentSet = false;
  flat.forEach(({ lesson }, i) => {
    const entry = progress?.lessons?.[lesson.id];
    let state;
    if (isDone(entry)) state = 'done';
    else if (unlockAll || i === 0 || isDone(progress?.lessons?.[flat[i - 1].lesson.id])) state = 'open';
    else state = 'locked';
    const current = state === 'open' && !currentSet;
    if (current) currentSet = true;
    states.set(lesson.id, { state, current, stars: entry?.stars || 0, entry });
  });
  return states;
}

export function overallProgress(pkg, progress) {
  const flat = flattenLessons(pkg);
  const done = flat.filter(({ lesson }) => isDone(progress?.lessons?.[lesson.id])).length;
  return { done, total: flat.length, ratio: flat.length ? done / flat.length : 0 };
}

export function starsFor(percent) {
  if (percent >= 100) return 3;
  if (percent >= 80) return 2;
  return 1;
}

/** Auswertung einer Lektion/eines Checkpoints aus den Erstversuchen */
export function evaluateLesson(lesson, firstTryCorrect, total) {
  const percent = total ? Math.round((firstTryCorrect / total) * 1000) / 10 : 0;
  if (isCheckpoint(lesson)) {
    const passed = percent >= passPercentOf(lesson);
    return { percent, passed, done: passed, stars: passed ? starsFor(percent) : 0 };
  }
  return { percent, passed: undefined, done: true, stars: starsFor(percent) };
}

/** Ergebnis übernehmen – Besseres bleibt, Schlechteres überschreibt nichts. */
export function recordLessonResult(progress, lesson, result, now) {
  const old = progress.lessons[lesson.id];
  const entry = {
    done: !!(old?.done || result.done),
    stars: Math.max(old?.stars || 0, result.stars || 0),
    bestPercent: Math.max(old?.bestPercent || 0, result.percent || 0),
    updatedAt: now,
  };
  if (isCheckpoint(lesson)) entry.passed = !!(old?.passed || result.passed);
  progress.lessons[lesson.id] = entry;
  return entry;
}

const laterIso = (a, b) => (Date.parse(a || 0) >= Date.parse(b || 0) ? a : b);

export function mergeLessonEntry(a, b) {
  if (!a) return { ...b };
  if (!b) return { ...a };
  const m = {
    done: !!(a.done || b.done),
    stars: Math.max(a.stars || 0, b.stars || 0),
    updatedAt: laterIso(a.updatedAt, b.updatedAt),
  };
  if ('bestPercent' in a || 'bestPercent' in b) m.bestPercent = Math.max(a.bestPercent || 0, b.bestPercent || 0);
  if ('passed' in a || 'passed' in b) m.passed = !!(a.passed || b.passed);
  return m;
}

const sameLessonContent = (a, b) =>
  !!a && !!b && a.done === b.done && a.stars === b.stars && !!a.passed === !!b.passed &&
  (a.bestPercent || 0) === (b.bestPercent || 0);

/**
 * Zwei Fortschrittsstände zusammenführen (nie blind überschreiben).
 * - Lektionen: erledigt bleibt erledigt, höhere Sterne, bestanden bleibt bestanden
 * - Wiederholung: pro Aufgabe gewinnt der neuere updatedAt
 * Rückgabe: { progress, lessonsTaken, reviewTaken }
 */
export function mergeProgress(local, incoming) {
  const out = { packageId: local?.packageId ?? incoming?.packageId, lessons: {}, review: {} };
  let lessonsTaken = 0;
  let reviewTaken = 0;
  const L = local?.lessons || {};
  const I = incoming?.lessons || {};
  for (const id of new Set([...Object.keys(L), ...Object.keys(I)])) {
    const merged = mergeLessonEntry(L[id], I[id]);
    if (I[id] && !sameLessonContent(merged, L[id])) lessonsTaken++;
    out.lessons[id] = merged;
  }
  const RL = local?.review || {};
  const RI = incoming?.review || {};
  for (const id of new Set([...Object.keys(RL), ...Object.keys(RI)])) {
    const a = RL[id];
    const b = RI[id];
    if (a && (!b || Date.parse(a.updatedAt) >= Date.parse(b.updatedAt))) out.review[id] = { ...a };
    else {
      out.review[id] = { ...b };
      reviewTaken++;
    }
  }
  // Karteikarten + Set-Einstellungen: neuerer Stand gewinnt
  const cards = mergeCardMaps(local?.cards, incoming?.cards);
  out.cards = cards.map;
  out.deckPrefs = mergeCardMaps(local?.deckPrefs, incoming?.deckPrefs).map;
  return { progress: out, lessonsTaken, reviewTaken, cardsTaken: cards.taken };
}

/** Nur Fortschritt zu IDs behalten, die es im Paket gibt */
export function pruneProgress(progress, pkg) {
  const lessonIds = new Set(flattenLessons(pkg).map((x) => x.lesson.id));
  const taskIds = new Set(buildTaskIndex(pkg).keys());
  const out = { packageId: pkg.id, lessons: {}, review: {}, cards: {}, deckPrefs: {} };
  for (const [id, e] of Object.entries(progress?.lessons || {})) if (lessonIds.has(id)) out.lessons[id] = e;
  for (const [id, e] of Object.entries(progress?.review || {})) if (taskIds.has(id)) out.review[id] = e;
  const decks = new Map((pkg.decks || []).map((d) => [d.id, new Set(d.cards.map((c) => c.id))]));
  for (const [key, e] of Object.entries(progress?.cards || {})) {
    const [deckId, cardId, dir] = key.split('/');
    if (decks.get(deckId)?.has(cardId) && (dir === 'f' || dir === 'r')) out.cards[key] = e;
  }
  for (const [id, e] of Object.entries(progress?.deckPrefs || {})) if (decks.has(id) || (id === '*' && decks.size)) out.deckPrefs[id] = e;
  return out;
}

/** Streak: aufeinanderfolgende aktive Tage bis heute (oder bis gestern, solange heute noch nichts gemacht wurde) */
export function computeStreak(activeDays, today) {
  const set = new Set(activeDays || []);
  let day = set.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (set.has(day)) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

export function unionDays(a, b) {
  return [...new Set([...(a || []), ...(b || [])])].sort();
}
