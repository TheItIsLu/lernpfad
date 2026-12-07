import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePackage, validateStand, validateAny, parseJsonText, formatIssue } from '../js/validate.js';
import { buildStand } from '../js/transfer.js';
import { example, clone, lines } from './helpers.js';
import { readFileSync } from 'node:fs';

const errs = (pkg) => lines(validatePackage(pkg).errors);
const has = (list, re) => assert.ok(list.some((l) => re.test(l)), `erwartet ${re}, bekommen:\n${list.join('\n')}`);

test('Beispielpaket ist gültig und deckt alles ab', () => {
  const pkg = example();
  const r = validatePackage(pkg);
  assert.deepEqual(lines(r.errors), []);
  assert.deepEqual(lines(r.warnings), []);
  const tasks = pkg.units.flatMap((u) => u.lessons.flatMap((l) => l.tasks));
  const types = new Set(tasks.map((t) => t.type));
  for (const t of ['single', 'multi', 'truefalse', 'cloze', 'input', 'order', 'match', 'flashcard']) assert.ok(types.has(t), t);
  assert.ok(pkg.units.some((u) => u.lessons.some((l) => l.kind === 'checkpoint')), 'Checkpoint');
  assert.ok(Object.values(pkg.assets).some((a) => a.type === 'svg'), 'SVG');
  const text = JSON.stringify(pkg);
  assert.ok(/\$\$/.test(text) && /\\\\frac/.test(text), 'Formeln');
  assert.ok(pkg.units[0].lessons[0].summary.includes('\n> '), 'Merke-Box');
  assert.ok(tasks.some((t) => t.type === 'cloze' && t.gaps.some((g) => g.choices)), 'cloze mit choices');
  assert.ok(tasks.some((t) => t.type === 'cloze' && t.gaps.some((g) => !g.choices)), 'cloze ohne choices');
  assert.ok(tasks.some((t) => t.type === 'input' && 'number' in t.answer), 'input Zahl');
  assert.ok(tasks.some((t) => t.type === 'input' && 'accept' in t.answer), 'input Text');
});

test('Index außerhalb der Optionen – Pfad und Meldung wie in der Spezifikation', () => {
  const p = example();
  p.units[0].lessons[0].tasks[1].options = ['a', 'b', 'c'];
  p.units[0].lessons[0].tasks[1].answer = 4;
  assert.ok(errs(p).includes('units[0].lessons[0].tasks[1].answer: Index 4, aber nur 3 Optionen'), errs(p).join('\n'));
});

test('kaputte Varianten werden mit Pfad gemeldet', () => {
  const cases = [
    [(p) => (p.formatVersion = 2), /^formatVersion: Version 2 wird nicht unterstützt/],
    [(p) => (p.format = 'lernpfadx'), /^format: muss "lernpfad" sein/],
    [(p) => (p.id = 'Exponentielles Wachstum'), /^id: ID „Exponentielles Wachstum“ ist nicht kebab-case/],
    [(p) => (p.version = 0), /^version: muss eine ganze Zahl ≥ 1 sein/],
    [(p) => (p.version = 1.5), /^version: muss eine ganze Zahl ≥ 1 sein/],
    [(p) => delete p.title, /^title: Pflichtfeld fehlt/],
    [(p) => (p.color = 'blau'), /^color: muss eine Hex-Farbe/],
    [(p) => { p.units = []; delete p.decks; }, /^units: braucht mindestens 1 Einheit, hat 0/],
    [(p) => (p.units[0].lessons[1].id = 'linear-oder-exponentiell'), /^units\[0\]\.lessons\[1\]\.id: Lektions-ID „linear-oder-exponentiell“ ist doppelt/],
    [(p) => (p.units[1].lessons[0].tasks[0].id = 'lin-1'), /^units\[1\]\.lessons\[0\]\.tasks\[0\]\.id: Aufgaben-ID „lin-1“ ist doppelt \(schon bei units\[0\]\.lessons\[0\]\.tasks\[0\]\.id\)/],
    [(p) => delete p.units[0].lessons[0].summary, /^units\[0\]\.lessons\[0\]\.summary: Pflichtfeld fehlt/],
    [(p) => (p.units[0].lessons[2].tasks = []), /^units\[0\]\.lessons\[2\]\.tasks: braucht mindestens 1 Aufgabe, hat 0/],
    [(p) => (p.units[0].lessons[2].passPercent = 120), /^units\[0\]\.lessons\[2\]\.passPercent: muss eine Zahl von 1 bis 100 sein/],
    [(p) => (p.units[0].lessons[0].kind = 'quiz'), /^units\[0\]\.lessons\[0\]\.kind: muss "lesson" oder "checkpoint" sein/],
    [(p) => (p.units[0].lessons[0].tasks[0].type = 'essay'), /tasks\[0\]\.type: unbekannter Aufgabentyp "essay"/],
    [(p) => delete p.units[0].lessons[0].tasks[0].explanation, /tasks\[0\]\.explanation: Pflichtfeld fehlt/],
    [(p) => (p.units[0].lessons[0].tasks[0].answer = 'false'), /tasks\[0\]\.answer: muss true oder false sein, ist Text/],
    [(p) => (p.units[0].lessons[0].tasks[3].answer = [0, 0]), /tasks\[3\]\.answer: enthält einen Index doppelt/],
    [(p) => (p.units[0].lessons[0].tasks[3].answer = []), /tasks\[3\]\.answer: braucht mindestens einen richtigen Index/],
    [(p) => (p.units[0].lessons[0].tasks[3].answer = [1, 9]), /tasks\[3\]\.answer\[1\]: Index 9, aber nur 4 Optionen/],
    [(p) => (p.units[0].lessons[0].tasks[1].options = ['nur eine']), /tasks\[1\]\.options: braucht 2–6 Optionen, hat 1/],
    [(p) => (p.units[0].lessons[0].tasks[1].answer = '0'), /tasks\[1\]\.answer: muss ein Index \(ganze Zahl ab 0\) sein, ist Text/],
    [(p) => p.units[0].lessons[0].tasks[5].gaps.pop(), /tasks\[5\]\.gaps: 1 Lücke, aber 2 Platzhalter im Text/],
    [(p) => (p.units[0].lessons[0].tasks[5].text = 'A [[2]] B [[1]]'), /tasks\[5\]\.text: Platzhalter müssen \[\[1\]\], \[\[2\]\], … in Reihenfolge/],
    [(p) => (p.units[0].lessons[0].tasks[5].gaps[0].choices = ['Summe', 'Produkt']), /tasks\[5\]\.gaps\[0\]\.choices: keine der choices steht in accept/],
    [(p) => (p.units[0].lessons[0].tasks[5].gaps[0].accept = []), /tasks\[5\]\.gaps\[0\]\.accept: braucht mindestens 1 Eintrag, hat 0/],
    [(p) => (p.units[0].lessons[0].tasks[6].answer = { number: 3, accept: ['3'] }), /tasks\[6\]\.answer: entweder "accept" \(Text\) oder "number" \(Zahl\)/],
    [(p) => (p.units[0].lessons[0].tasks[6].answer = { number: '320' }), /tasks\[6\]\.answer\.number: muss eine Zahl sein, ist Text/],
    [(p) => (p.units[0].lessons[0].tasks[6].answer = { number: 3, tolerance: -1 }), /tasks\[6\]\.answer\.tolerance: muss eine Zahl ≥ 0 sein/],
    [(p) => (p.units[0].lessons[1].tasks[4].items = ['a', 'b']), /tasks\[4\]\.items: braucht 3–7 Elemente, hat 2/],
    [(p) => (p.units[0].lessons[0].tasks[2].pairs = [['a', 'b'], ['c', 'd']]), /tasks\[2\]\.pairs: braucht 3–6 Paare, hat 2/],
    [(p) => (p.units[0].lessons[0].tasks[2].pairs[1] = ['nur links']), /tasks\[2\]\.pairs\[1\]: muss ein Paar \["links", "rechts"\] sein/],
    [(p) => (p.units[0].lessons[0].tasks[2].pairs[1][0] = p.units[0].lessons[0].tasks[2].pairs[0][0]), /tasks\[2\]\.pairs\[1\]\[0\]: linke Seite ist doppelt/],
    [(p) => delete p.units[0].lessons[0].tasks[4].front, /tasks\[4\]\.front: Pflichtfeld fehlt/],
    [(p) => (p.units[0].lessons[0].summary += '\n![x](asset:gibt-es-nicht)'), /^units\[0\]\.lessons\[0\]\.summary: Asset „gibt-es-nicht“ existiert nicht/],
    [(p) => (p.assets['verdopplung-punkte'].data = 'data:image/png;base64,' + p.assets['verdopplung-punkte'].data), /^assets\.verdopplung-punkte\.data: Base64 bitte ohne/],
    [(p) => (p.assets['verdopplung-punkte'].mime = 'image/gif'), /^assets\.verdopplung-punkte\.mime: muss image\/png, image\/jpeg, image\/webp sein/],
    [(p) => (p.assets['verdopplung-punkte'].data = '###kein base64###'), /^assets\.verdopplung-punkte\.data: ist kein gültiges Base64/],
    [(p) => delete p.assets['wachstum-vergleich'].alt, /^assets\.wachstum-vergleich\.alt: Pflichtfeld fehlt/],
    [(p) => (p.assets['wachstum-vergleich'].data = 'hallo'), /^assets\.wachstum-vergleich\.data: enthält kein <svg>-Element/],
  ];
  for (const [mutate, re] of cases) {
    const p = example();
    mutate(p);
    has(errs(p), re);
  }
});

test('Unbekannte Felder sind nur Warnungen', () => {
  const p = example();
  p.autor = 'KI';
  p.units[0].lessons[0].tasks[0].schwierigkeit = 2;
  const r = validatePackage(p);
  assert.deepEqual(r.errors, []);
  has(lines(r.warnings), /^autor: Unbekanntes Feld „autor“ wird ignoriert/);
  has(lines(r.warnings), /^units\[0\]\.lessons\[0\]\.tasks\[0\]\.schwierigkeit: Unbekanntes Feld/);
});

test('SVG-Inhalte: script/on*/externe hrefs sind Warnungen (werden entfernt)', () => {
  const p = example();
  p.assets['wachstum-vergleich'].data = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" onload="x()"><script>alert(1)</script><a href="https://x.org"><rect width="5" height="5"/></a></svg>';
  const r = validatePackage(p);
  assert.deepEqual(r.errors, []);
  const w = lines(r.warnings).join('\n');
  assert.match(w, /<script> wird entfernt/);
  assert.match(w, /Event-Attribute/);
  assert.match(w, /Externe Verweise/);
});

test('JSON-Fehler, Codeblock-Umrandung und Typ-Erkennung', () => {
  const bad = parseJsonText('{\n  "format": "lernpfad",\n  "id": x\n}');
  assert.ok(bad.error && /Kein gültiges JSON/.test(bad.error), bad.error);
  assert.deepEqual(parseJsonText('```json\n{"a":1}\n```').value, { a: 1 });
  assert.deepEqual(parseJsonText('﻿{"a":1}').value, { a: 1 });
  assert.equal(validateAny(example()).kind, 'package');
  assert.equal(validateAny({ format: 'lernpfad-stand' }).kind, 'stand');
  const unk = validateAny({ format: 'anki' });
  assert.equal(unk.kind, null);
  assert.match(formatIssue(unk.errors[0]), /Unbekanntes Format "anki"/);
  assert.match(formatIssue(validateAny([1, 2]).errors[0]), /muss ein JSON-Objekt sein, ist Liste/);
});

test('Lernstand: gültig, und kaputte Lernstände werden streng abgelehnt', () => {
  const pkg = example();
  const now = '2026-11-30T10:00:00.000Z';
  const stand = buildStand(
    [{ pkg, progress: { lessons: { 'linear-oder-exponentiell': { done: true, stars: 2, bestPercent: 85.7, updatedAt: now } }, review: { 'lin-2': { box: 1, due: '2026-12-01', mastered: false, updatedAt: now } } } }],
    ['2026-11-29', '2026-11-30']
  );
  const ok = validateStand(JSON.parse(JSON.stringify(stand)));
  assert.deepEqual(lines(ok.errors), []);
  assert.deepEqual(lines(ok.warnings), []);

  const b = clone(stand);
  b.packages[0].progress.lessons['linear-oder-exponentiell'].stars = 5;
  b.packages[0].progress.review['lin-2'].box = 0;
  b.packages[0].progress.review['lin-2'].due = '2026-13-01';
  delete b.packages[0].progress.review['lin-2'].updatedAt;
  b.packages[0].progress.review['gibt-es-nicht'] = { box: 2, due: '2026-12-01', updatedAt: now };
  b.packages[0].package.units[0].lessons[0].tasks[1].answer = 7;
  b.activeDays.push('gestern');
  const r = validateStand(b);
  const e = lines(r.errors);
  has(e, /^packages\[0\]\.progress\.lessons\.linear-oder-exponentiell\.stars: muss 0–3 sein/);
  has(e, /^packages\[0\]\.progress\.review\.lin-2\.box: muss 1–5 sein/);
  has(e, /^packages\[0\]\.progress\.review\.lin-2\.due: muss ein Datum/);
  has(e, /^packages\[0\]\.progress\.review\.lin-2\.updatedAt: Pflichtfeld fehlt/);
  has(e, /^packages\[0\]\.package\.units\[0\]\.lessons\[0\]\.tasks\[1\]\.answer: Index 7, aber nur 4 Optionen/);
  has(e, /^activeDays\[2\]: muss ein Datum/);
  has(lines(r.warnings), /^packages\[0\]\.progress\.review\.gibt-es-nicht: Aufgabe gibt es im Paket nicht/);

  const v2 = clone(stand);
  v2.formatVersion = 9;
  has(lines(validateStand(v2).errors), /^formatVersion: Version 9 wird nicht unterstützt/);
});

test('Quellen: gültig im Beispiel, Fehler werden mit Pfad gemeldet', () => {
  const ok = example();
  assert.ok(Object.keys(ok.sources).length >= 3);
  assert.deepEqual(lines(validatePackage(ok).errors), []);
  const cases = [
    [(p) => (p.units[0].lessons[0].summary += '\n\n[Heft](quelle:gibt-es-nicht)'), /^units\[0\]\.lessons\[0\]\.summary: Quelle „gibt-es-nicht“ existiert nicht/],
    [(p) => (p.sources['buch-s42-arten'].image = 'fehlt'), /^sources\.buch-s42-arten\.image: Asset „fehlt“ existiert nicht/],
    [(p) => (p.sources['buch-s42-arten'].marks[0].x = 120), /^sources\.buch-s42-arten\.marks\[0\]\.x: muss eine Prozentzahl von 0 bis 100 sein/],
    [(p) => (p.sources['buch-s42-arten'].marks[1] = { x: 50, y: 50, w: 60, h: 10 }), /^sources\.buch-s42-arten\.marks\[1\]: Bereich ragt über das Bild hinaus/],
    [(p) => delete p.sources['buch-s42-arten'].marks[0].h, /^sources\.buch-s42-arten\.marks\[0\]\.h: Pflichtfeld fehlt/],
    [(p) => (p.sources['lernzettel-wachstum'].marks = [{ x: 1, y: 1, w: 1, h: 1 }]), /^sources\.lernzettel-wachstum\.marks: Markierungen brauchen ein Bild/],
    [(p) => delete p.sources['lernzettel-wachstum'].title, /^sources\.lernzettel-wachstum\.title: Pflichtfeld fehlt/],
    [(p) => (p.sources = []), /^sources: muss ein Objekt/],
  ];
  for (const [mutate, re] of cases) {
    const p = example();
    mutate(p);
    has(errs(p), re);
  }
  const w = example();
  w.sources['lernzettel-wachstum'].kind = 'tafel';
  w.sources.extra = { title: 'Nur ein Titel' };
  const r = validatePackage(w);
  assert.deepEqual(r.errors, []);
  has(lines(r.warnings), /^sources\.lernzettel-wachstum\.kind: unbekannte Art "tafel"/);
  has(lines(r.warnings), /^sources\.extra: hat weder "text" noch "image"/);
  has(lines(r.warnings), /^sources\.extra: wird nirgends verwendet/);
});

test('Kartensets: Vokabel-Paket ohne Lektionen ist gültig, Fehler mit Pfad', () => {
  const vok = JSON.parse(readFileSync(new URL('../beispiel-vokabeln.lernpfad.json', import.meta.url), 'utf8'));
  const ok = validatePackage(vok);
  assert.deepEqual(lines(ok.errors), []);
  assert.deepEqual(lines(ok.warnings), []);
  const cases = [
    [(p) => delete p.decks[0].cards[0].back, /^decks\[0\]\.cards\[0\]\.back: Pflichtfeld fehlt/],
    [(p) => (p.decks[0].cards[1].id = 'give-up'), /^decks\[0\]\.cards\[1\]\.id: Karten-ID „give-up“ ist doppelt/],
    [(p) => (p.decks[0].defaults.mode = 'quiz'), /^decks\[0\]\.defaults\.mode: muss flip, type sein/],
    [(p) => (p.decks[0].cards[2].accept = { back: [] }), /^decks\[0\]\.cards\[2\]\.accept\.back: muss eine nicht-leere Liste/],
    [(p) => (p.decks[0].cards = []), /^decks\[0\]\.cards: braucht mindestens 1 Karte, hat 0/],
    [(p) => (p.decks = []), /^decks: braucht mindestens 1 Kartenset/],
  ];
  for (const [mutate, re] of cases) {
    const p = JSON.parse(JSON.stringify(vok));
    mutate(p);
    has(errs(p), re);
  }
});
