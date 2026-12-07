import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rateCard, GRADES, checkTyped, diffChars, answerVariants, buildDeckSession, deckCounts, cardKey, mergeCardMaps, typeable } from '../js/cards.js';
import { mergeProgress, pruneProgress } from '../js/progress.js';

const vok = JSON.parse(readFileSync(new URL('../beispiel-vokabeln.lernpfad.json', import.meta.url), 'utf8'));
const deck = vok.decks[0];
const card = (id) => deck.cards.find((c) => c.id === id);
const T = '2026-12-07';
const NOW = '2026-12-07T10:00:00.000Z';

test('Eintippen: „to“ vergessen → nur „to“ rot, Rest grün, Vorschlag „Schwer“', () => {
  const r = checkTyped('give up', card('give-up'), 'front');
  assert.equal(r.correct, false);
  assert.equal(r.suggest, GRADES.hard);
  const missing = r.diff.expected.filter((p) => !p.ok).map((p) => p.ch).join('');
  assert.equal(missing, 'to ');
  assert.ok(r.diff.typed.every((p) => p.ok), 'alles Getippte passt');
});

test('Eintippen: richtig, Groß/klein und Punkt egal, Alternativen und optionale Klammern', () => {
  assert.equal(checkTyped('  Aufgeben. ', card('give-up'), 'back').correct, true);
  assert.equal(checkTyped('sorgen für', card('take-care'), 'back').correct, true);
  assert.equal(checkTyped('verbessern', card('improve'), 'back').correct, true, '(sich) optional');
  assert.equal(checkTyped('sich verbessern', card('improve'), 'back').correct, true);
  assert.equal(checkTyped('to apologize', card('apologise'), 'front').correct, true);
  const wrong = checkTyped('Hund', card('give-up'), 'back');
  assert.equal(wrong.correct, false);
  assert.equal(wrong.suggest, GRADES.again);
  assert.equal(checkTyped('', card('give-up'), 'back').correct, false);
  assert.deepEqual(answerVariants(card('improve'), 'back'), ['(sich) verbessern', 'verbessern', 'sich verbessern']);
});

test('Vergleich markiert vertauschte/falsche Buchstaben', () => {
  const d = diffChars('zuverlässik', 'zuverlässig');
  assert.equal(d.typed.filter((p) => !p.ok).map((p) => p.ch).join(''), 'k');
  assert.equal(d.expected.filter((p) => !p.ok).map((p) => p.ch).join(''), 'g');
  assert.ok(d.ratio > 0.9);
});

test('Formel-Karten werden nicht eingetippt', () => {
  assert.equal(typeable({ front: 'x', back: 'Faktor $b$' }, 'back'), false);
  assert.equal(typeable({ front: 'x', back: 'Faktor $b$', accept: { back: ['b'] } }, 'back'), true);
});

test('Planung wie Anki: Nochmal / Schwer / Gut / Einfach', () => {
  let s = rateCard(undefined, GRADES.good, T, NOW);
  assert.deepEqual([s.interval, s.due, s.reps, s.introduced], [2, '2026-12-09', 1, T]);
  s = rateCard(s, GRADES.good, '2026-12-09', NOW);
  assert.equal(s.interval, 3);
  s = rateCard(s, GRADES.good, '2026-12-12', NOW);
  assert.equal(s.interval, Math.round(3 * 2.5));
  const easy = rateCard(s, GRADES.easy, '2026-12-19', NOW);
  assert.ok(easy.interval > s.interval * 2.5 && easy.ease > s.ease);
  const lapse = rateCard(s, GRADES.again, '2026-12-19', NOW);
  assert.deepEqual([lapse.interval, lapse.due, lapse.lapses], [0, '2026-12-19', 1]);
  assert.ok(lapse.ease < s.ease);
  assert.equal(rateCard(undefined, GRADES.easy, T, NOW).interval, 4);
  assert.equal(rateCard(undefined, GRADES.hard, T, NOW).interval, 1);
});

test('Runde: neue Karten pro Tag, beide Richtungen, fällige Karten', () => {
  const progress = { cards: {}, deckPrefs: { 'unit-1': { direction: 'both', mode: 'type', newPerDay: 5, updatedAt: NOW } } };
  let c = deckCounts(deck, progress, T);
  assert.deepEqual([c.total, c.fresh, c.newToday, c.due], [24, 24, 5, 0]);
  const items = buildDeckSession(deck, progress, T);
  assert.equal(items.length, 5);
  // 3 heute eingeführt → nur noch 2 neue
  for (const it of items.slice(0, 3)) progress.cards[it.key] = rateCard(undefined, GRADES.good, T, NOW);
  c = deckCounts(deck, progress, T);
  assert.equal(c.newToday, 2);
  // übermorgen sind die 3 fällig, 5 neue wieder möglich
  c = deckCounts(deck, progress, '2026-12-09');
  assert.deepEqual([c.due, c.newToday], [3, 5]);
  assert.equal(buildDeckSession(deck, progress, '2026-12-09').length, 8);
  assert.equal(buildDeckSession(deck, progress, T, { cram: true }).length, 24, 'freies Üben: alle');
  progress.deckPrefs['unit-1'].direction = 'back-front';
  assert.equal(deckCounts(deck, progress, T).total, 12);
});

test('Lernstand: Kartenstände und Einstellungen werden zusammengeführt (neuer gewinnt)', () => {
  const k1 = cardKey('unit-1', 'give-up', 'f');
  const k2 = cardKey('unit-1', 'reliable', 'r');
  const handy = { lessons: {}, review: {}, cards: { [k1]: { interval: 3, ease: 2.5, due: '2026-12-10', updatedAt: '2026-12-07T08:00:00Z' } }, deckPrefs: { 'unit-1': { mode: 'flip', updatedAt: '2026-12-01T00:00:00Z' } } };
  const tablet = { lessons: {}, review: {}, cards: { [k1]: { interval: 1, ease: 2.3, due: '2026-12-08', updatedAt: '2026-12-07T09:00:00Z' }, [k2]: { interval: 1, ease: 2.5, due: '2026-12-08', updatedAt: '2026-12-06T09:00:00Z' } }, deckPrefs: { 'unit-1': { mode: 'type', updatedAt: '2026-12-05T00:00:00Z' } } };
  const m = mergeProgress(handy, tablet);
  assert.equal(m.progress.cards[k1].interval, 1, 'neuerer Stand gewinnt');
  assert.ok(m.progress.cards[k2]);
  assert.equal(m.cardsTaken, 2);
  assert.equal(m.progress.deckPrefs['unit-1'].mode, 'type');
  const pruned = pruneProgress({ cards: { ...m.progress.cards, 'unit-1/gibts-nicht/f': {} }, deckPrefs: m.progress.deckPrefs }, vok);
  assert.deepEqual(Object.keys(pruned.cards).sort(), [k1, k2].sort());
  assert.equal(mergeCardMaps(m.progress.cards, tablet.cards).taken, 0);
});

test('Alle Sets eines Pakets: jede Karte kennt ihr Set, Limits pro Set', async () => {
  const { buildPackageSession, packageCardCounts } = await import('../js/cards.js');
  const progress = { cards: {}, deckPrefs: { 'unit-1': { direction: 'both', mode: 'type', newPerDay: 4, updatedAt: NOW } } };
  const items = buildPackageSession(vok, progress, T);
  // unit-1: 4 neue (Limit), unit-2: 6 neue (Standard 20, nur 6 Karten in eine Richtung)
  assert.equal(items.length, 10);
  assert.equal(items.filter((i) => i.deck.id === 'unit-1').length, 4);
  assert.ok(items.every((i) => i.mode === 'type' && i.deck));
  const c = packageCardCounts(vok, progress, T);
  assert.deepEqual([c.decks, c.total, c.newToday], [2, 24 + 6, 10]);
  assert.equal(buildPackageSession(vok, progress, T, { cram: true }).length, 30, 'frei üben: alle Karten aller Sets');
});

test('Alle Sets: einheitliche Richtung überschreibt die Set-Einstellung', async () => {
  const { buildPackageSession, packageCardCounts } = await import('../js/cards.js');
  const progress = { cards: {}, deckPrefs: { 'unit-1': { direction: 'both', updatedAt: NOW }, '*': { direction: 'back-front', updatedAt: NOW } } };
  const items = buildPackageSession(vok, progress, T, { cram: true });
  assert.equal(items.length, 12 + 6, 'nur eine Richtung je Karte');
  assert.ok(items.every((i) => i.dir === 'r'));
  assert.equal(packageCardCounts(vok, progress, T).total, 18);
  delete progress.deckPrefs['*'].direction; // „wie im Set“
  assert.equal(buildPackageSession(vok, progress, T, { cram: true }).length, 24 + 6);
  const kept = pruneProgress({ deckPrefs: { '*': { direction: 'front-back', updatedAt: NOW } } }, vok);
  assert.ok(kept.deckPrefs['*']);
});
