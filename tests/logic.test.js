import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeText, textMatches, parseNumber, numberMatches, permutation, sameSet } from '../js/check.js';
import { applyReviewAnswer, wrongEntry, addIfAbsent, dueTaskIds, addDays, INTERVALS } from '../js/review.js';
import {
  lessonStates, evaluateLesson, recordLessonResult, mergeProgress, pruneProgress, computeStreak, unionDays,
  buildTaskIndex, overallProgress, emptyProgress,
} from '../js/progress.js';
import { buildStand } from '../js/transfer.js';
import { validateStand, parseJsonText } from '../js/validate.js';
import { example } from './helpers.js';

test('Textvergleich nach Spezifikation', () => {
  assert.equal(normalizeText('  Die   Differenz. '), 'die differenz');
  assert.ok(textMatches('differenz', ['Differenz']));
  assert.ok(textMatches(' DIFFERENZ.', ['Differenz']));
  assert.ok(textMatches('Wachstums faktor', ['Wachstums  Faktor']));
  assert.ok(!textMatches('Differenzen', ['Differenz']));
  assert.ok(!textMatches('', ['']), 'leere Eingabe ist nie richtig');
  assert.ok(textMatches('e.g', ['e.g.']), 'nur ein Punkt am Ende wird ignoriert');
});

test('Zahlvergleich: Komma/Punkt, Toleranz, Einheit', () => {
  assert.equal(parseNumber('1,04'), 1.04);
  assert.equal(parseNumber(' 1.04 '), 1.04);
  assert.equal(parseNumber('-2,5'), -2.5);
  assert.equal(parseNumber('−3'), -3);
  assert.equal(parseNumber('4 g', 'g'), 4);
  assert.ok(Number.isNaN(parseNumber('1.000,5')));
  assert.ok(Number.isNaN(parseNumber('zwölf')));
  assert.ok(numberMatches('1,04', { number: 1.04 }));
  assert.ok(numberMatches('320', { number: 320 }));
  assert.ok(!numberMatches('321', { number: 320 }));
  assert.ok(numberMatches('3,15', { number: 3.14, tolerance: 0.01 }));
  assert.ok(!numberMatches('3,16', { number: 3.14, tolerance: 0.01 }));
  assert.ok(numberMatches('0,3', { number: 0.1 + 0.2 }), 'Gleitkomma-Rundung');
});

test('Mischen: Antwort-Indizes bleiben über die Permutation korrekt', () => {
  for (let i = 0; i < 200; i++) {
    const p = permutation(4);
    assert.ok(sameSet(p, [0, 1, 2, 3]));
    const answer = 2;
    const displayIdx = p.indexOf(answer);
    assert.equal(p[displayIdx], answer);
  }
  for (let i = 0; i < 100; i++) assert.notDeepEqual(permutation(3, { differ: true }), [0, 1, 2]);
});

test('Leitner: Boxen 1–5 mit 1/2/4/8/16 Tagen, dann gemeistert; falsch → Box 1', () => {
  const now = '2026-11-30T10:00:00.000Z';
  let e = wrongEntry('2026-11-30', now);
  assert.deepEqual(e, { box: 1, due: '2026-12-01', mastered: false, updatedAt: now });
  const days = ['2026-12-01'];
  for (let box = 2; box <= 5; box++) {
    e = applyReviewAnswer(e, true, e.due, now);
    assert.equal(e.box, box);
    assert.equal(e.due, addDays(days[days.length - 1], INTERVALS[box - 1]));
    days.push(e.due);
  }
  e = applyReviewAnswer(e, true, e.due, now);
  assert.equal(e.mastered, true);
  const back = applyReviewAnswer({ box: 4, due: '2026-12-10', updatedAt: now }, false, '2026-12-10', now);
  assert.equal(back.box, 1);
  assert.equal(back.due, '2026-12-11');
});

test('Fällige Aufgaben: nur vorhandene, nicht gemeisterte, älteste zuerst', () => {
  const pkg = example();
  const idx = buildTaskIndex(pkg);
  const rev = {
    'lin-2': { box: 2, due: '2026-11-29', updatedAt: 'x' },
    'lin-3': { box: 1, due: '2026-11-25', updatedAt: 'x' },
    'lin-4': { box: 1, due: '2026-12-05', updatedAt: 'x' },
    'lin-6': { box: 5, due: '2026-11-01', mastered: true, updatedAt: 'x' },
    'geloescht': { box: 1, due: '2026-11-01', updatedAt: 'x' },
  };
  assert.deepEqual(dueTaskIds(rev, idx, '2026-11-30'), ['lin-3', 'lin-2']);
  const r = {};
  assert.equal(addIfAbsent(r, 'lin-5', '2026-11-30', 'n'), true);
  assert.equal(addIfAbsent(r, 'lin-5', '2026-11-30', 'n'), false);
});

test('Freischaltung: nacheinander, Checkpoint muss bestanden sein, „alles freischalten“', () => {
  const pkg = example();
  const p = emptyProgress(pkg.id);
  let s = lessonStates(pkg, p);
  assert.equal(s.get('linear-oder-exponentiell').state, 'open');
  assert.equal(s.get('linear-oder-exponentiell').current, true);
  assert.equal(s.get('exponentialfunktion').state, 'locked');
  p.lessons['linear-oder-exponentiell'] = { done: true, stars: 2, updatedAt: 'x' };
  p.lessons['exponentialfunktion'] = { done: true, stars: 3, updatedAt: 'x' };
  p.lessons['grundlagen-check'] = { done: false, passed: false, stars: 0, bestPercent: 50, updatedAt: 'x' };
  s = lessonStates(pkg, p);
  assert.equal(s.get('grundlagen-check').state, 'open');
  assert.equal(s.get('halbwertszeit').state, 'locked', 'nächste Einheit erst nach bestandenem Checkpoint');
  p.lessons['grundlagen-check'] = { done: true, passed: true, stars: 2, updatedAt: 'x' };
  s = lessonStates(pkg, p);
  assert.equal(s.get('halbwertszeit').state, 'open');
  assert.equal(overallProgress(pkg, p).done, 3);
  assert.equal(lessonStates(pkg, emptyProgress(pkg.id), { unlockAll: true }).get('anwendungen-check').state, 'open');
});

test('Sterne und Checkpoint-Auswertung; Bessere Sterne bleiben', () => {
  const pkg = example();
  const lesson = pkg.units[0].lessons[0];
  const cp = pkg.units[0].lessons[2];
  assert.equal(evaluateLesson(lesson, 7, 7).stars, 3);
  assert.equal(evaluateLesson(lesson, 6, 7).stars, 2); // 85,7 %
  assert.equal(evaluateLesson(lesson, 5, 7).stars, 1); // 71,4 %
  assert.equal(evaluateLesson({ ...lesson, tasks: Array(5) }, 4, 5).stars, 2, '80 % → 2 Sterne');
  const fail = evaluateLesson(cp, 4, 6); // 66,7 % < 80
  assert.deepEqual([fail.passed, fail.done, fail.stars], [false, false, 0]);
  const pass = evaluateLesson(cp, 5, 6); // 83,3 %
  assert.deepEqual([pass.passed, pass.done, pass.stars], [true, true, 2]);
  const p = emptyProgress(pkg.id);
  recordLessonResult(p, lesson, evaluateLesson(lesson, 7, 7), 't1');
  recordLessonResult(p, lesson, evaluateLesson(lesson, 5, 7), 't2');
  assert.equal(p.lessons[lesson.id].stars, 3);
  assert.equal(p.lessons[lesson.id].done, true);
  recordLessonResult(p, cp, pass, 't3');
  recordLessonResult(p, cp, fail, 't4');
  assert.equal(p.lessons[cp.id].passed, true, 'bestanden bleibt bestanden');
});

test('Lernstand übertragen: zwei Geräte werden korrekt zusammengeführt', () => {
  const pkg = example();
  // Handy
  const handy = {
    packageId: pkg.id,
    lessons: {
      'linear-oder-exponentiell': { done: true, stars: 3, bestPercent: 100, updatedAt: '2026-11-20T08:00:00.000Z' },
      exponentialfunktion: { done: true, stars: 1, bestPercent: 62.5, updatedAt: '2026-11-21T08:00:00.000Z' },
      'grundlagen-check': { done: true, passed: true, stars: 2, bestPercent: 83.3, updatedAt: '2026-11-22T08:00:00.000Z' },
    },
    review: {
      'lin-2': { box: 3, due: '2026-12-02', mastered: false, updatedAt: '2026-11-28T10:00:00.000Z' },
      'expf-3': { box: 1, due: '2026-11-23', mastered: false, updatedAt: '2026-11-22T08:00:00.000Z' },
      'lin-5': { box: 5, due: '2026-12-20', mastered: true, updatedAt: '2026-11-29T09:00:00.000Z' },
    },
  };
  // Tablet
  const tablet = {
    packageId: pkg.id,
    lessons: {
      'linear-oder-exponentiell': { done: true, stars: 2, bestPercent: 85.7, updatedAt: '2026-11-25T08:00:00.000Z' },
      exponentialfunktion: { done: true, stars: 3, bestPercent: 100, updatedAt: '2026-11-26T08:00:00.000Z' },
      'grundlagen-check': { done: false, passed: false, stars: 0, bestPercent: 50, updatedAt: '2026-11-27T08:00:00.000Z' },
      halbwertszeit: { done: true, stars: 2, bestPercent: 83.3, updatedAt: '2026-11-28T08:00:00.000Z' },
    },
    review: {
      'lin-2': { box: 1, due: '2026-11-30', mastered: false, updatedAt: '2026-11-29T18:00:00.000Z' }, // neuer → gewinnt
      'expf-3': { box: 2, due: '2026-11-25', mastered: false, updatedAt: '2026-11-21T08:00:00.000Z' }, // älter → verliert
      'hwz-2': { box: 1, due: '2026-11-29', mastered: false, updatedAt: '2026-11-28T08:00:00.000Z' }, // nur Tablet
      'lin-5': { box: 2, due: '2026-12-01', mastered: false, updatedAt: '2026-11-20T09:00:00.000Z' }, // älter: gemeistert bleibt
    },
  };
  const handyDays = ['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-28', '2026-11-29'];
  const tabletDays = ['2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-30'];

  // Export am Tablet → Datei → Import am Handy (inkl. JSON-Rundreise und strenger Validierung)
  const file = JSON.stringify(buildStand([{ pkg, progress: tablet }], tabletDays));
  const parsed = parseJsonText(file).value;
  assert.deepEqual(validateStand(parsed).errors, []);
  const incoming = pruneProgress(parsed.packages[0].progress, pkg);
  const { progress: m, lessonsTaken, reviewTaken } = mergeProgress(handy, incoming);

  assert.deepEqual(m.lessons['linear-oder-exponentiell'], { done: true, stars: 3, bestPercent: 100, updatedAt: '2026-11-25T08:00:00.000Z' });
  assert.equal(m.lessons.exponentialfunktion.stars, 3, 'höhere Sternzahl zählt');
  assert.equal(m.lessons['grundlagen-check'].passed, true, 'bestanden bleibt bestanden');
  assert.equal(m.lessons['grundlagen-check'].done, true);
  assert.equal(m.lessons['grundlagen-check'].stars, 2);
  assert.equal(m.lessons.halbwertszeit.done, true, 'nur am Tablet erledigt → übernommen');
  assert.equal(m.review['lin-2'].box, 1, 'neuerer Zeitstempel gewinnt');
  assert.equal(m.review['expf-3'].box, 1, 'älterer Zeitstempel verliert');
  assert.equal(m.review['hwz-2'].box, 1);
  assert.equal(m.review['lin-5'].mastered, true);
  assert.equal(lessonsTaken, 2, 'exponentialfunktion (Sterne) + halbwertszeit (neu)');
  assert.equal(reviewTaken, 2, 'lin-2 + hwz-2');

  // Symmetrie: andersherum kommt derselbe Stand heraus
  const back = mergeProgress(tablet, handy).progress;
  for (const id of Object.keys(m.lessons)) {
    const { updatedAt: _a, ...x } = m.lessons[id];
    const { updatedAt: _b, ...y } = back.lessons[id];
    assert.deepEqual(x, y, id);
  }
  assert.deepEqual(back.review, m.review);

  // Streak aus der Vereinigung der aktiven Tage
  const days = unionDays(handyDays, tabletDays);
  assert.equal(computeStreak(handyDays, '2026-11-30'), 2, 'Handy allein: 28.+29.');
  assert.equal(computeStreak(tabletDays, '2026-11-30'), 1, 'Tablet allein: nur 30. (29. fehlt)');
  assert.equal(computeStreak(days, '2026-11-30'), 6, '25.–30. lückenlos (am 23./24. war kein Gerät aktiv)');
  assert.equal(computeStreak(days, '2026-12-01'), 6, 'heute noch nichts gemacht → Streak lebt noch');
  assert.equal(computeStreak(days, '2026-12-02'), 0);

  // Erneuter Import derselben Datei ändert nichts mehr
  const again = mergeProgress(m, incoming);
  assert.equal(again.lessonsTaken, 0);
  assert.equal(again.reviewTaken, 0);
});

test('Update: Fortschritt bleibt nur für IDs erhalten, die es weiterhin gibt', () => {
  const pkg = example();
  const p = {
    packageId: pkg.id,
    lessons: { 'linear-oder-exponentiell': { done: true, stars: 3, updatedAt: 'x' }, 'alte-lektion': { done: true, stars: 1, updatedAt: 'x' } },
    review: { 'lin-2': { box: 2, due: '2026-12-01', updatedAt: 'x' }, 'alt-1': { box: 1, due: '2026-12-01', updatedAt: 'x' } },
  };
  const pr = pruneProgress(p, pkg);
  assert.deepEqual(Object.keys(pr.lessons), ['linear-oder-exponentiell']);
  assert.deepEqual(Object.keys(pr.review), ['lin-2']);
});
