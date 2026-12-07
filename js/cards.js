// Karteikarten (Anki-ähnlich): Planung, Antwortvarianten, Zeichenvergleich. Reines JS, in Node testbar.

import { addDays } from './review.js';
import { normalizeText, shuffle } from './check.js';

export const DIRECTIONS = ['front-back', 'back-front', 'both'];
export const MODES = ['flip', 'type'];
export const DEFAULT_NEW_PER_DAY = 20;
export const GRADES = { again: 1, hard: 2, good: 3, easy: 4 };
const START_EASE = 2.5;
const MIN_EASE = 1.3;
const MAX_INTERVAL = 3650;

/** Schlüssel eines Kartenstands: Set / Karte / Richtung (f = Vorderseite gefragt, r = Rückseite gefragt) */
export const cardKey = (deckId, cardId, dir) => `${deckId}/${cardId}/${dir}`;

export function deckPrefs(deck, progress) {
  const d = deck.defaults || {};
  const p = progress?.deckPrefs?.[deck.id] || {};
  return {
    direction: DIRECTIONS.includes(p.direction) ? p.direction : DIRECTIONS.includes(d.direction) ? d.direction : 'front-back',
    mode: MODES.includes(p.mode) ? p.mode : MODES.includes(d.mode) ? d.mode : 'flip',
    newPerDay: Number.isInteger(p.newPerDay) && p.newPerDay >= 0 ? p.newPerDay : DEFAULT_NEW_PER_DAY,
  };
}

const dirsFor = (direction) => (direction === 'both' ? ['f', 'r'] : direction === 'back-front' ? ['r'] : ['f']);

/** Alle „Karten-Richtungen“ eines Sets gemäß Einstellung: [{ card, dir, key }] in Set-Reihenfolge */
export function deckItems(deck, direction) {
  const dirs = dirsFor(direction);
  const out = [];
  for (const card of deck.cards) for (const dir of dirs) out.push({ card, dir, key: cardKey(deck.id, card.id, dir) });
  return out;
}

/** Zählt neu / fällig / gelernt für ein Set */
export function deckCounts(deck, progress, today, direction) {
  const prefs = deckPrefs(deck, progress);
  if (DIRECTIONS.includes(direction)) prefs.direction = direction;
  const cards = progress?.cards || {};
  const items = deckItems(deck, prefs.direction);
  let fresh = 0;
  let due = 0;
  let learned = 0;
  let introducedToday = 0;
  for (const it of items) {
    const s = cards[it.key];
    if (!s) fresh++;
    else {
      learned++;
      if (s.due <= today) due++;
    }
  }
  for (const [key, s] of Object.entries(cards)) if (key.startsWith(deck.id + '/') && s.introduced === today) introducedToday++;
  const newToday = Math.min(fresh, Math.max(0, prefs.newPerDay - introducedToday));
  return { total: items.length, fresh, due, learned, newToday, prefs };
}

/** Karten für eine Lernrunde: fällige (älteste zuerst, gemischt) + neue des Tages; cram = alles üben */
export function buildDeckSession(deck, progress, today, { cram = false, rng = Math.random, direction } = {}) {
  const prefs = deckPrefs(deck, progress);
  if (DIRECTIONS.includes(direction)) prefs.direction = direction;
  const items = deckItems(deck, prefs.direction);
  if (cram) return shuffle(items, rng);
  const cards = progress?.cards || {};
  const due = items.filter((it) => cards[it.key] && cards[it.key].due <= today);
  due.sort((a, b) => (cards[a.key].due < cards[b.key].due ? -1 : cards[a.key].due > cards[b.key].due ? 1 : 0));
  const { newToday } = deckCounts(deck, progress, today, prefs.direction);
  const fresh = items.filter((it) => !cards[it.key]).slice(0, newToday);
  // neue Karten gleichmäßig zwischen die Wiederholungen streuen (wie Anki)
  const out = shuffle(due, rng);
  const D = out.length;
  fresh.forEach((it, i) => out.splice(Math.round(((i + 1) * D) / (fresh.length + 1)) + i, 0, it));
  return out;
}

/** Neuer Stand nach Bewertung (vereinfachtes SM-2, wie Anki) */
export function rateCard(state, grade, today, now) {
  const s = state ? { ...state } : { interval: 0, ease: START_EASE, reps: 0, lapses: 0, introduced: today };
  const ivl = s.interval || 0;
  if (grade === GRADES.again) {
    if (ivl >= 1) s.lapses = (s.lapses || 0) + 1;
    s.ease = Math.max(MIN_EASE, s.ease - 0.2);
    s.interval = 0;
  } else if (grade === GRADES.hard) {
    s.ease = Math.max(MIN_EASE, s.ease - 0.15);
    s.interval = ivl < 1 ? 1 : Math.max(ivl + 1, Math.round(ivl * 1.2));
  } else if (grade === GRADES.good) {
    s.interval = ivl < 1 ? 2 : ivl < 3 ? 3 : Math.round(ivl * s.ease);
  } else {
    s.interval = ivl < 1 ? 4 : Math.round(ivl * s.ease * 1.3);
    s.ease += 0.15;
  }
  s.interval = Math.min(MAX_INTERVAL, s.interval);
  s.ease = Math.round(s.ease * 100) / 100;
  s.reps = (s.reps || 0) + 1;
  s.due = addDays(today, s.interval);
  s.updatedAt = now;
  return s;
}

/** Vorschau-Text für die Bewertungsknöpfe */
export function intervalLabel(days) {
  if (days < 1) return 'gleich';
  if (days < 30) return `${days} T`;
  if (days < 365) return `${Math.round(days / 30)} Mon`;
  return `${Math.round((days / 365) * 10) / 10} J`;
}

// ---------------------------------------------------------------- Eintippen: Antworten + Vergleich

/** Markdown grob in Klartext umwandeln (für den Vergleich beim Eintippen) */
export function plainText(md) {
  return String(md ?? '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/==|\*\*|__|`/g, '')
    .replace(/(^|\s)[*_]([^*_]+)[*_](?=\s|$|[.,;:!?])/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Kann diese Seite sinnvoll eingetippt werden? (keine Formeln/Bilder/mehrzeiligen Texte) */
export function typeable(card, side) {
  if (card.accept?.[side]?.length) return true;
  const t = String(card[side] ?? '');
  return !/\$|!\[|\n\s*\n|^\s*[-*] /m.test(t) && plainText(t).length <= 120;
}

/** Erlaubte Antworten: accept-Liste oder Text; Klammerteile sind optional */
export function answerVariants(card, side) {
  const base = card.accept?.[side]?.length ? card.accept[side] : [plainText(card[side])];
  const out = [];
  for (const a of base) {
    out.push(a);
    if (/[()]/.test(a)) {
      out.push(a.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim());
      out.push(a.replace(/[()]/g, '').replace(/\s+/g, ' ').trim());
    }
  }
  return [...new Set(out.filter(Boolean))];
}

const fold = (s) => s.normalize('NFC').toLowerCase();

/**
 * Zeichenweiser Vergleich (längste gemeinsame Teilfolge, Groß/klein egal).
 * Rückgabe: { typed: [{ch, ok}], expected: [{ch, ok}], ratio }
 *  typed.ok = Zeichen passt; expected.ok = Zeichen wurde getroffen (sonst fehlt es)
 */
export function diffChars(typedRaw, expectedRaw) {
  const typed = [...String(typedRaw).replace(/\s+/g, ' ').trim()].slice(0, 300);
  const expected = [...String(expectedRaw).replace(/\s+/g, ' ').trim()].slice(0, 300);
  const a = typed.map(fold);
  const b = expected.map(fold);
  const n = a.length;
  const m = b.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const tOk = new Array(n).fill(false);
  const eOk = new Array(m).fill(false);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      tOk[i++] = true;
      eOk[j++] = true;
    } else if (L[i + 1][j] >= L[i][j + 1]) i++;
    else j++;
  }
  const lcs = L[0][0];
  return {
    typed: typed.map((ch, k) => ({ ch, ok: tOk[k] })),
    expected: expected.map((ch, k) => ({ ch, ok: eOk[k] })),
    ratio: n + m ? (2 * lcs) / (n + m) : 1,
  };
}

/**
 * Eingabe prüfen. Rückgabe: { correct, ratio, diff, expected, suggest }
 * suggest: vorgeschlagene Bewertung (richtig → gut, fast richtig → schwer, sonst nochmal)
 */
export function checkTyped(input, card, side) {
  const variants = answerVariants(card, side);
  const n = normalizeText(input);
  const exact = variants.find((v) => normalizeText(v) === n);
  if (exact && n) return { correct: true, ratio: 1, diff: diffChars(input, exact), expected: exact, suggest: GRADES.good };
  let best = null;
  for (const v of variants) {
    const d = diffChars(input, v);
    if (!best || d.ratio > best.diff.ratio) best = { diff: d, expected: v };
  }
  const ratio = n ? best.diff.ratio : 0;
  return { correct: false, ratio, diff: best.diff, expected: best.expected, suggest: ratio >= 0.75 ? GRADES.hard : GRADES.again };
}

// ---------------------------------------------------------------- Zusammenführen (Lernstand)

/** Kartenstände: pro Schlüssel gewinnt der neuere updatedAt; Einstellungen ebenso */
export function mergeCardMaps(local = {}, incoming = {}) {
  const out = {};
  let taken = 0;
  for (const key of new Set([...Object.keys(local), ...Object.keys(incoming)])) {
    const a = local[key];
    const b = incoming[key];
    if (a && (!b || Date.parse(a.updatedAt) >= Date.parse(b.updatedAt))) out[key] = { ...a };
    else {
      out[key] = { ...b };
      taken++;
    }
  }
  return { map: out, taken };
}

// ---------------------------------------------------------------- Alle Sets eines Pakets zusammen

/** Zählt über alle Sets eines Pakets (jedes Set mit seinen eigenen Einstellungen) */
/** Gewählte Richtung für „Alle Sets“ (gespeichert unter deckPrefs['*']); 'deck' = wie im jeweiligen Set */
export const ALL_KEY = '*';
export function allDecksDirection(progress) {
  const d = progress?.deckPrefs?.[ALL_KEY]?.direction;
  return DIRECTIONS.includes(d) ? d : 'deck';
}

export function packageCardCounts(pkg, progress, today, direction = allDecksDirection(progress)) {
  const sum = { total: 0, fresh: 0, due: 0, learned: 0, newToday: 0, decks: 0 };
  for (const deck of pkg.decks || []) {
    const c = deckCounts(deck, progress, today, direction);
    for (const k of ['total', 'fresh', 'due', 'learned', 'newToday']) sum[k] += c[k];
    sum.decks++;
  }
  return sum;
}

/** Eine Runde über alle Sets: fällige + neue Karten jedes Sets, gemischt; jede Karte kennt ihr Set und dessen Modus */
export function buildPackageSession(pkg, progress, today, { cram = false, rng = Math.random, direction = allDecksDirection(progress) } = {}) {
  const all = [];
  for (const deck of pkg.decks || []) {
    const { mode } = deckPrefs(deck, progress);
    for (const it of buildDeckSession(deck, progress, today, { cram, rng, direction })) all.push({ ...it, deck, mode });
  }
  return shuffle(all, rng);
}
