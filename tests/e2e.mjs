// End-to-End-Test im echten Browser (Chromium über Playwright).
// Aufruf: npm run test:e2e   (braucht: npm i -D playwright && npx playwright install chromium)
//
// Prüft: Import, Pfad, Zusammenfassung (Formeln/SVG/Merke/Tabelle), alle Aufgabentypen, falsche Antworten
// mit Wiederholung, Hinweis, Buch-Symbol, Fehler melden, Zurück-Taste, Sterne, Schnelltest, Wiederholung
// (Leitner), Lernstand-Export und -Import zwischen zwei Geräten, fehlerhafte Dateien, Offline-Betrieb
// und den Update-Hinweis des Service Workers.

import http from 'node:http';
import { readFile, cp, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
function serve(dir) {
  const server = http.createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(dir, p);
    if (!file.startsWith(dir)) return res.writeHead(403).end();
    try {
      const data = await readFile(file);
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(data);
    } catch {
      res.writeHead(404).end('not found');
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}/` })));
}

const PKG = JSON.parse(readFileSync(path.join(ROOT, 'beispiel.lernpfad.json'), 'utf8'));
const TASKS = new Map(PKG.units.flatMap((u) => u.lessons.flatMap((l) => l.tasks.map((t) => [t.id, t]))));
const norm = (s) => s.trim().replace(/\s+/g, ' ').replace(/\.$/, '').toLowerCase();
const step = (msg) => console.log(`  ✓ ${msg}`);
const consoleErrors = [];

async function newDevice(browser, name) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(`[${name}] ${m.text()}`));
  page.on('pageerror', (e) => consoleErrors.push(`[${name}] ${e.message}`));
  return { ctx, page };
}

/** Aktuelle Aufgabe lösen. wrong=true → absichtlich falsch. Rückgabe: 'ok' | 'bad' */
async function solve(page, { wrong = false, drag = false } = {}) {
  const taskEl = page.locator('.session .task');
  await taskEl.waitFor();
  const id = await taskEl.getAttribute('data-id');
  const t = TASKS.get(id);
  assert.ok(t, `Aufgabe ${id} unbekannt`);
  const check = page.locator('.check-btn');
  if (t.type !== 'flashcard' && t.type !== 'order') assert.equal(await check.isDisabled(), true, 'Prüfen ist vor der Antwort deaktiviert');
  if (t.type === 'order') assert.equal(await check.isDisabled(), false, 'order: Reihenfolge ist sofort eine Antwort');
  switch (t.type) {
    case 'single': {
      const target = wrong ? (t.answer + 1) % t.options.length : t.answer;
      await page.click(`.option[data-orig="${target}"]`);
      break;
    }
    case 'multi': {
      if (wrong) await page.click(`.option[data-orig="${[...Array(t.options.length).keys()].find((i) => !t.answer.includes(i))}"]`);
      else for (const i of t.answer) await page.click(`.option[data-orig="${i}"]`);
      break;
    }
    case 'truefalse':
      await page.click(`.option.tf:has-text("${(t.answer !== wrong) ? 'Wahr' : 'Falsch'}")`);
      break;
    case 'cloze':
      for (const [i, g] of t.gaps.entries()) {
        if (g.choices) {
          await page.click(`.gap-btn[aria-label="Lücke ${i + 1}"]`);
          const right = g.choices.find((c) => g.accept.some((a) => norm(a) === norm(c)));
          const pick = wrong ? g.choices.find((c) => c !== right) : right;
          await page.locator('.chip', { hasText: pick }).first().click();
        } else {
          await page.fill(`.gap-input[aria-label="Lücke ${i + 1}"]`, wrong ? 'falsch' : `  ${g.accept[0].toUpperCase()}. `);
        }
      }
      break;
    case 'input': {
      const v = 'number' in t.answer ? String(t.answer.number).replace('.', ',') : t.answer.accept[0];
      await page.fill('.text-input', wrong ? '123456' : v);
      // Enter prüft – dieselbe Taste darf die Rückmeldung nicht überspringen
      await page.press('.text-input', 'Enter');
      await page.locator('.feedback.show').waitFor();
      await page.waitForTimeout(120);
      assert.equal(await page.locator(`.session .task[data-id="${id}"]`).count(), 1, 'Rückmeldung bleibt stehen');
      return (await page.locator('.feedback').getAttribute('class')).includes(' ok') ? 'ok' : 'bad';
    }
    case 'order': {
      if (wrong) break;
      if (drag) {
        // Drag & Drop mit der Maus: das Element, das nach oben gehört, ganz nach oben ziehen
        const items = page.locator('.order-item');
        const n = await items.count();
        let idx = -1;
        for (let i = 0; i < n; i++) if ((await items.nth(i).getAttribute('data-orig')) === '0') idx = i;
        if (idx > 0) {
          const from = await items.nth(idx).locator('.order-handle').boundingBox();
          const to = await items.nth(0).boundingBox();
          await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
          await page.mouse.down();
          for (let k = 1; k <= 12; k++) await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + ((to.y + 5 - from.y - from.height / 2) * k) / 12);
          await page.mouse.up();
          assert.equal(await items.nth(0).getAttribute('data-orig'), '0', 'Drag & Drop hat sortiert');
        }
      }
      // Rest per Pfeil-Buttons sortieren (Bubble-Sort)
      for (let pass = 0; pass < 10; pass++) {
        const origs = await page.locator('.order-item').evaluateAll((els) => els.map((e) => Number(e.dataset.orig)));
        const i = origs.findIndex((v, k) => k > 0 && origs[k - 1] > v);
        if (i < 0) break;
        await page.locator('.order-item').nth(i).locator('button[aria-label="Nach oben"]').click();
      }
      break;
    }
    case 'match': {
      if (wrong) {
        await page.click('.match-btn[data-side="l"][data-i="0"]');
        await page.click('.match-btn[data-side="r"][data-orig="1"]');
        await page.waitForTimeout(80);
        assert.equal(await page.locator('.match-btn.shake').count(), 2, 'falsches Paar wackelt');
      }
      for (let i = 0; i < t.pairs.length; i++) {
        await page.click(`.match-btn[data-side="l"][data-i="${i}"]`);
        await page.click(`.match-btn[data-side="r"][data-orig="${i}"]`);
      }
      assert.equal(await page.locator('.match-btn.matched').count(), t.pairs.length * 2);
      break;
    }
    case 'flashcard':
      await page.click('.flashcard');
      await page.click(`.grade-row button.${wrong ? 'bad-soft' : 'ok-soft'}`);
      break;
  }
  if (t.type !== 'flashcard') {
    assert.equal(await check.isDisabled(), false, `Prüfen aktiv nach Antwort (${id})`);
    await check.click();
  }
  await page.locator('.feedback.show').waitFor();
  const cls = await page.locator('.feedback').getAttribute('class');
  return cls.includes(' ok') ? 'ok' : 'bad';
}

async function playSession(page, { wrongIds = [], dragOnce = false, onTask } = {}) {
  const firstSeen = new Set();
  let dragged = !dragOnce;
  const results = [];
  await page.locator('.session .task').waitFor();
  while (await page.locator('.session .task').count()) {
    const id = await page.locator('.session .task').getAttribute('data-id');
    if (onTask) await onTask(id, page);
    const wrong = wrongIds.includes(id) && !firstSeen.has(id);
    firstSeen.add(id);
    const isOrder = TASKS.get(id).type === 'order';
    const r = await solve(page, { wrong, drag: isOrder && !dragged });
    if (isOrder) dragged = true;
    assert.equal(r, wrong ? 'bad' : 'ok', `Aufgabe ${id}: erwartet ${wrong ? 'falsch' : 'richtig'}`);
    results.push([id, r]);
    await page.click('.continue-btn');
    await page.waitForTimeout(30);
  }
  await page.locator('.result').waitFor();
  return results;
}

async function importViaText(page, text) {
  await page.click('.fab');
  await page.fill('.json-input', text);
  await page.click('dialog[open] button:has-text("Text importieren")');
}

async function closeDialog(page) {
  await page.locator('dialog[open] .dlg-actions button').last().click();
  await page.waitForTimeout(150);
}

async function exportStand(page) {
  await page.goto(page.url().split('#')[0] + '#/');
  await page.locator('.pkg-menu').first().click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.menu-item:has-text("Lernstand speichern")')]);
  return { name: dl.suggestedFilename(), path: await dl.path() };
}

async function readDb(page, store) {
  return page.evaluate(
    (store) =>
      new Promise((res) => {
        const r = indexedDB.open('lernpfad');
        r.onsuccess = () => {
          const q = r.result.transaction(store).objectStore(store).getAll();
          q.onsuccess = () => res(q.result);
        };
      }),
    store
  );
}

// ======================================================================================

const { server, url } = await serve(ROOT);
const browser = await chromium.launch();
const shots = process.env.SHOTS || null;
const shot = async (page, name) => shots && page.screenshot({ path: path.join(shots, `${name}.png`) });

try {
  console.log('Gerät A (Handy)');
  const A = await newDevice(browser, 'A');
  const pa = A.page;
  await pa.goto(url);
  await pa.locator('text=Noch keine Lernpakete').waitFor();

  // Fehlerhafte Datei → Fehlerliste mit Pfad, Kopieren, nichts importiert
  const broken = JSON.parse(JSON.stringify(PKG));
  broken.units[0].lessons[0].tasks[1].options = ['a', 'b', 'c'];
  broken.units[0].lessons[0].tasks[1].answer = 4;
  broken.units[0].lessons[0].tasks[5].gaps.pop();
  broken.extraFeld = true;
  await importViaText(pa, JSON.stringify(broken));
  await pa.locator('dialog[open] .issues').waitFor();
  const issueText = await pa.locator('dialog[open] .issues').innerText();
  assert.match(issueText, /units\[0\]\.lessons\[0\]\.tasks\[1\]\.answer: Index 4, aber nur 3 Optionen/);
  assert.match(issueText, /units\[0\]\.lessons\[0\]\.tasks\[5\]\.gaps: 1 Lücke, aber 2 Platzhalter/);
  assert.match(issueText, /extraFeld: Unbekanntes Feld/);
  await shot(pa, '01-fehlerliste');
  await pa.click('dialog[open] button:has-text("Kopieren")');
  await pa.waitForTimeout(200);
  assert.match(await pa.evaluate(() => navigator.clipboard.readText()), /Index 4, aber nur 3 Optionen/);
  assert.equal(await pa.locator('.pkg-card').count(), 0, 'fehlerhafte Datei wurde nicht importiert');
  step('fehlerhafte Datei abgelehnt, Fehlerliste mit Pfaden kopierbar');

  // Gültiges Paket als JSON-Text (in ```-Codeblock, wie aus einem Chat kopiert)
  await importViaText(pa, '```json\n' + JSON.stringify(PKG) + '\n```');
  await pa.locator('.pkg-card').waitFor();
  step('Paket per eingefügtem Text importiert');

  await pa.click('.pkg-main');
  await pa.locator('.path .node').first().waitFor();
  assert.equal(await pa.locator('.node.is-current').count(), 1);
  assert.equal(await pa.locator('.node.is-locked').count(), 4);
  assert.equal(await pa.locator('.node.is-checkpoint').count(), 2);
  assert.match(await pa.locator('.path-actions').innerText(), /nichts fällig/);
  await shot(pa, '02-pfad');
  step('Pfad: 1 offen (aktuell), 4 gesperrt, 2 Checkpoints');

  await pa.click('.node.is-current');
  await pa.locator('.prose').waitFor();
  assert.ok((await pa.locator('.prose .katex').count()) >= 1, 'Formeln gerendert');
  assert.ok((await pa.locator('.keypoints .katex').count()) >= 1, 'Formeln in „Das Wichtigste“');
  assert.equal(await pa.locator('.prose .katex-mathml').first().evaluate((e) => e.textContent.includes('\\frac')), false, 'kein TeX-Quelltext im MathML');
  assert.equal(await pa.locator('.prose .figure img[src^="data:image/svg+xml"]').count(), 1, 'SVG-Grafik');
  assert.equal(await pa.locator('.prose blockquote.merke').count(), 1, 'Merke-Box');
  assert.equal(await pa.locator('.prose .table-wrap table').count(), 1, 'Tabelle');
  assert.equal(await pa.locator('.prose pre code').count(), 1, 'Codeblock');
  assert.equal(await pa.locator('.keypoints li').count(), 3, 'Das Wichtigste');
  const figBg = await pa.locator('.prose .figure').evaluate((e) => getComputedStyle(e).backgroundColor);
  assert.equal(figBg, 'rgb(255, 255, 255)');
  await shot(pa, '03-zusammenfassung');
  // Grafik im Vollbild, Zurück-Taste schließt
  await pa.click('.prose .figure img');
  await pa.locator('.zoom').waitFor();
  assert.match(await pa.locator('.zoom-caption').innerText(), /blaue Gerade/);
  await pa.goBack();
  await pa.waitForTimeout(150);
  assert.equal(await pa.locator('.zoom').count(), 0);
  assert.equal(await pa.locator('.prose').count(), 1, 'Zurück schließt nur die Vollbild-Ansicht');
  step('Zusammenfassung: Formeln, SVG (helle Karte, Vollbild), Merke-Box, Tabelle, Code, Das Wichtigste');

  // Quellen: Chip → Blatt mit Seitenfoto + markierten Bereichen + Auszug; Zoom; Zurück-Taste
  assert.equal(await pa.locator('.prose .src-chip').count(), 3);
  assert.equal(await pa.locator('.gans-block').first().isVisible(), false, 'Gans standardmäßig aus');
  await pa.locator('.prose .src-chip', { hasText: 'Buch S. 42' }).click();
  await pa.locator('.source-sheet').waitFor();
  assert.equal(await pa.locator('.source-sheet .mark-box').count(), 2);
  assert.match(await pa.locator('.source-sheet .source-text').innerText(), /linearem Wachstum/);
  assert.equal(await pa.locator('.source-sheet .source-text mark').count(), 2);
  await pa.click('.source-figure');
  await pa.locator('.zoom .mark-box').first().waitFor();
  await pa.goBack();
  await pa.waitForTimeout(150);
  assert.equal(await pa.locator('.zoom').count(), 0);
  assert.equal(await pa.locator('.source-sheet').count(), 1);
  await pa.goBack();
  await pa.waitForTimeout(150);
  assert.equal(await pa.locator('.source-sheet').count(), 0);
  assert.equal(await pa.locator('.prose').count(), 1);
  await pa.locator('.prose .src-chip', { hasText: 'Lernzettel' }).click();
  await pa.locator('.source-sheet .source-text mark').first().waitFor();
  assert.equal(await pa.locator('.source-sheet .mark-box').count(), 0, 'Lernzettel: nur Text');
  await pa.click('.source-sheet .sheet-head button[aria-label="Schließen"]');
  await pa.waitForTimeout(150);
  step('Quellen: Chips öffnen Seitenfoto mit 2 markierten Bereichen + markierten Auszug, Zoom, Zurück-Taste');

  // Lektion 1 spielen: lin-2 absichtlich falsch
  await pa.click('.sticky-cta button');
  await pa.locator('.session').waitFor();
  let checkedExtras = false;
  const res1 = await playSession(pa, {
    wrongIds: ['lin-2'],
    dragOnce: true,
    onTask: async (id, page) => {
      if (id !== 'lin-2' || checkedExtras) return;
      checkedExtras = true;
      // Hinweis
      await page.click('.hint-btn');
      assert.match(await page.locator('.hint-box').innerText(), /Vorgänger/);
      // Buch-Symbol → Zusammenfassung; Zurück-Taste schließt sie
      await page.click('.session-head button[aria-label="Zusammenfassung öffnen"]');
      await page.locator('.summary-sheet .katex').first().waitFor();
      await page.goBack();
      await page.waitForTimeout(150);
      assert.equal(await page.locator('.summary-sheet').count(), 0);
      // Zurück-Taste in der Runde → Rückfrage → Weiterlernen
      await page.goBack();
      await page.locator('dialog[open]:has-text("Runde abbrechen?")').waitFor();
      await page.click('dialog[open] button:has-text("Weiterlernen")');
      await page.waitForTimeout(200);
      assert.equal(await page.locator('.session .task').count(), 1, 'Runde läuft weiter');
      assert.match(page.url(), /\/s$/);
    },
  });
  assert.deepEqual(res1.map((r) => r[0]), ['lin-1', 'lin-2', 'lin-3', 'lin-4', 'lin-5', 'lin-6', 'lin-7', 'lin-2']);
  step('Lektion 1: alle Typen gelöst, falsche Aufgabe kam am Ende erneut, Drag & Drop, Hinweis, Buch, Zurück-Taste');

  // Fehler melden wird in der Feedback-Leiste getestet (eigene Runde unten); hier Ergebnis prüfen
  await pa.locator('.result').waitFor();
  assert.equal(await pa.locator('.result-stars .on').count(), 2, '6/7 = 86 % → 2 Sterne');
  assert.match(await pa.locator('.result-stats').innerText(), /6\/7/);
  assert.match(await pa.locator('.result-stats').innerText(), /1\s*Fehler/);
  await shot(pa, '04-ergebnis');
  step('Ergebnis: 2 Sterne, 6/7, 1 Fehler');

  await pa.click('button:has-text("Weiter zur nächsten Lektion")');
  await pa.locator('.lesson-title:has-text("Die Exponentialfunktion")').waitFor();
  await pa.goBack();
  await pa.locator('.path').waitFor();
  assert.equal(await pa.locator('.node.is-done').count(), 1);
  assert.equal(await pa.locator('.node-wrap:has(.is-done) .stars .on').count(), 2);
  assert.match(await pa.locator('.streak').innerText(), /1/);
  step('„Weiter zur nächsten Lektion“, Zurück → Pfad: Lektion 1 erledigt mit 2 Sternen, Streak 1');

  // Lektion 1 nochmal perfekt → 3 Sterne werden übernommen
  await pa.click('.node.is-done');
  await pa.click('.sticky-cta button:has-text("Nochmal üben")');
  await playSession(pa);
  assert.equal(await pa.locator('.result-stars .on').count(), 3);
  await pa.click('button:has-text("Zum Pfad")');
  await pa.locator('.path').waitFor();
  assert.equal(await pa.locator('.node-wrap:has(.is-done) .stars .on').count(), 3);
  step('Wiederholt gespielt: bessere Sterne (3) übernommen');

  // Schnelltest: 1 Fehler → wandert in die Wiederholung; Fehler melden testen
  await pa.click('.path-actions button:has-text("Schnelltest")');
  await pa.locator('.session').waitFor();
  const quickFirst = await pa.locator('.session .task').getAttribute('data-id');
  let reported = false;
  const quickRes = await playSession(pa, {
    wrongIds: [quickFirst],
    onTask: async () => {},
  }).catch(async (e) => {
    throw e;
  });
  assert.ok(quickRes.length <= 15 && quickRes.length >= 8, 'Schnelltest aus freigeschalteten Lektionen');
  assert.equal(new Set(quickRes.map((r) => r[0])).size, quickRes.length, 'keine Wiederholung im Schnelltest');
  await pa.locator('.result-title:has-text("Schnelltest beendet")').waitFor();
  step(`Schnelltest: ${quickRes.length} Aufgaben aus den freigeschalteten Lektionen, ohne Sterne`);

  // Fehler melden: eigene Lektion starten, absichtlich falsch, Flagge
  await pa.click('button:has-text("Zum Pfad")');
  await pa.click('.node.is-current');
  await pa.click('.sticky-cta button');
  await pa.locator('.session .task').waitFor();
  const repId = await pa.locator('.session .task').getAttribute('data-id');
  await solve(pa, { wrong: true });
  await pa.click('.flag-btn');
  await pa.fill('dialog[open] textarea', 'Option B ist auch vertretbar');
  await pa.click('dialog[open] button:has-text("Kopieren")');
  await pa.waitForTimeout(250);
  const report = await pa.evaluate(() => navigator.clipboard.readText());
  for (const re of [/Paket-ID: exponentielles-wachstum/, /Version: 1/, new RegExp(`Aufgaben-ID: ${repId}`), /Aufgabentext: /, /Gegebene Antwort: /, /Anmerkung: Option B ist auch vertretbar/]) assert.match(report, re);
  reported = true;
  await shot(pa, '05-feedback-falsch');
  // Abbrechen über X
  await pa.click('.session-head button[aria-label="Abbrechen"]');
  await pa.click('dialog[open] button.danger');
  await pa.locator('.path').waitFor();
  step('Fehler melden: Paket-ID, Version, Aufgaben-ID, Text, Antwort, Anmerkung in der Zwischenablage; Abbrechen per X');

  const reviewA = (await readDb(pa, 'progress'))[0].review;
  assert.ok(reviewA['lin-2'] && reviewA['lin-2'].box === 1, 'falsch beantwortet → Box 1');
  assert.ok(reviewA['lin-5'] && reviewA['lin-5'].box === 1, 'Flashcard einer abgeschlossenen Lektion → Box 1');
  assert.ok(reviewA[quickFirst], 'Fehler aus dem Schnelltest → Wiederholung');
  assert.ok(reviewA[repId], 'Fehler aus abgebrochener Runde bleibt in der Wiederholung');
  step(`Leitner: ${Object.keys(reviewA).length} Aufgaben in Box 1 (Fehler + Flashcards)`);

  // Lernstand speichern (Desktop-Chromium: kein Teilen-Menü → Download)
  const standA = await exportStand(pa);
  assert.match(standA.name, /^exponentielles-wachstum_lernstand_\d{4}-\d{2}-\d{2}\.json$/);
  const standAJson = JSON.parse(await readFile(standA.path, 'utf8'));
  assert.equal(standAJson.format, 'lernpfad-stand');
  assert.equal(standAJson.packages.length, 1);
  step(`Lernstand gespeichert: ${standA.name}`);

  console.log('Gerät B (Tablet)');
  const B = await newDevice(browser, 'B');
  const pb = B.page;
  await pb.goto(url);
  await pb.click('text=Beispielpaket laden');
  await pb.locator('.pkg-card').waitFor();
  // Einstellungen: alles freischalten, dunkles Design
  await pb.click('button[aria-label="Einstellungen"]');
  await pb.click('label[for=unlock-all]');
  await pb.click('.segmented button:has-text("Dunkel")');
  await pb.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  await pb.click('label[for=goose]');
  await pb.waitForFunction(() => document.documentElement.dataset.gans === 'on');
  assert.equal(await pb.locator('#unlock-all').isChecked(), true);
  await shot(pb, '06-einstellungen-dunkel');
  await pb.goBack();
  await pb.click('.pkg-main');
  await pb.locator('.path .node').first().waitFor();
  assert.equal(await pb.locator('.node.is-locked').count(), 0, 'alle freigeschaltet');
  await pb.locator('.path .gans-walker').waitFor();
  step('Gans eingeschaltet: Gans steht auf dem Lernpfad');
  await pb.click('.node-wrap:has-text("Die Exponentialfunktion") .node');
  await pb.locator('.prose .katex').first().waitFor();
  assert.equal(await pb.locator('.gans-block').first().isVisible(), true, 'Gans eingeschaltet → Gans-Abschnitt sichtbar');
  assert.match(await pb.locator('.gans-block .gans-bubble').first().innerText(), /danach/);
  await shot(pb, '07-zusammenfassung-dunkel');
  await pb.click('.sticky-cta button');
  await playSession(pb);
  assert.equal(await pb.locator('.result-stars .on').count(), 3);
  await pb.click('button:has-text("Zum Pfad")');
  // Checkpoint 1 bestehen
  await pb.click('.node-wrap:has-text("Checkpoint: Grundlagen") .node');
  await pb.click('.sticky-cta button');
  await playSession(pb, { wrongIds: ['gc-6'] }); // order unverändert abgegeben → falsch; 5/6 = 83 % ≥ 80 → bestanden
  await pb.locator('.result-title:has-text("Checkpoint bestanden!")').waitFor();
  step('Tablet: Lektion 2 (3 Sterne) und Checkpoint 1 bestanden (5/6), Dunkelmodus');

  // Lernstand A auf B importieren
  await pb.goto(url + '#/');
  await pb.click('.fab');
  await pb.setInputFiles('dialog[open] input[type=file]', standA.path);
  await pb.locator('dialog[open]:has-text("Lernstand importiert")').waitFor();
  const summaryB = await pb.locator('dialog[open] .dlg-text').innerText();
  assert.match(summaryB, /1 Lektion und \d+ Wiederholungsstände übernommen/);
  console.log(`    B ← A: „${summaryB}“`);
  await closeDialog(pb);
  const progB = (await readDb(pb, 'progress'))[0];
  assert.equal(progB.lessons['linear-oder-exponentiell'].stars, 3);
  assert.equal(progB.lessons.exponentialfunktion.stars, 3);
  assert.equal(progB.lessons['grundlagen-check'].passed, true);
  step('Lernstand A → B zusammengeführt (Lektion 1 von A, eigene Lektion 2 + Checkpoint bleiben)');

  // Zurück: Lernstand B auf A importieren
  const standB = await exportStand(pb);
  await pa.goto(url + '#/');
  await pa.click('.fab');
  await pa.setInputFiles('dialog[open] input[type=file]', standB.path);
  await pa.locator('dialog[open]:has-text("Lernstand importiert")').waitFor();
  const summaryA = await pa.locator('dialog[open] .dlg-text').innerText();
  console.log(`    A ← B: „${summaryA}“`);
  assert.match(summaryA, /2 Lektionen und \d+ Wiederholungsstände übernommen/);
  await closeDialog(pa);
  const progA = (await readDb(pa, 'progress'))[0];
  assert.deepEqual(
    Object.fromEntries(Object.entries(progA.lessons).map(([k, v]) => [k, [v.done, v.stars, !!v.passed]])),
    Object.fromEntries(Object.entries(progB.lessons).map(([k, v]) => [k, [v.done, v.stars, !!v.passed]]))
  );
  assert.deepEqual(progA.review, progB.review, 'Wiederholungsstände identisch');
  await pa.click('.pkg-main');
  await pa.locator('.path .node').first().waitFor();
  assert.equal(await pa.locator('.node.is-done').count(), 3);
  assert.equal(await pa.locator('.node-wrap:has-text("Halbwertszeit") .node.is-current').count(), 1, 'Einheit 2 offen');
  step('Lernstand B → A: beide Geräte haben jetzt denselben Stand, Einheit 2 ist offen');

  // Gleiche Datei nochmal → nichts Neues
  await pa.goto(url + '#/');
  await pa.click('.fab');
  await pa.setInputFiles('dialog[open] input[type=file]', standB.path);
  await pa.locator('dialog[open]:has-text("Lernstand importiert")').waitFor();
  assert.match(await pa.locator('dialog[open] .dlg-text').innerText(), /schon alles auf dem neuesten Stand/);
  await closeDialog(pa);
  step('Erneuter Import derselben Datei: keine Änderungen');

  // Paket-Update (höhere Version) behält Fortschritt; gleiche Version → Rückfrage
  const v2 = JSON.parse(JSON.stringify(PKG));
  v2.version = 2;
  v2.units[0].lessons[0].title = 'Linear oder exponentiell? (überarbeitet)';
  v2.units[1].lessons[0].tasks.pop();
  await importViaText(pa, JSON.stringify(v2));
  await pa.locator('.toast:has-text("Version 2")').waitFor();
  const progA2 = (await readDb(pa, 'progress'))[0];
  assert.equal(progA2.lessons['linear-oder-exponentiell'].stars, 3);
  await importViaText(pa, JSON.stringify(v2));
  await pa.locator('dialog[open]:has-text("Paket ersetzen?")').waitFor();
  await pa.click('dialog[open] button:has-text("Abbrechen")');
  step('Update auf Version 2 behält den Fortschritt; gleiche Version fragt nach');

  // Wiederholung: zwei Tage später sind die Box-1-Aufgaben fällig
  await A.ctx.clock.install({ time: new Date(Date.now() + 2 * 86400e3 + 3600e3) });
  await pa.goto(url + '#/p/exponentielles-wachstum');
  await pa.locator('.path').waitFor();
  const dueText = await pa.locator('.path-actions').innerText();
  const due = Number(/(\d+) fällig/.exec(dueText)?.[1] || 0);
  assert.ok(due > 0, `Wiederholung fällig: ${dueText}`);
  await pa.click('.path-actions button:has-text("Wiederholen")');
  const revRes = await playSession(pa);
  assert.equal(revRes.length, Math.min(due, 20));
  await pa.locator('.result-title:has-text("Wiederholung abgeschlossen")').waitFor();
  const revAfter = (await readDb(pa, 'progress'))[0].review;
  for (const [id] of revRes) assert.equal(revAfter[id].box, 2, `${id} → Box 2`);
  step(`Wiederholung: ${revRes.length} fällige Aufgaben, richtig → Box 2`);

  // Alles sichern
  await pa.goto(url + '#/settings');
  const [dlAll] = await Promise.all([pa.waitForEvent('download'), pa.click('button:has-text("Alles sichern")')]);
  assert.match(dlAll.suggestedFilename(), /^lernpfad_alles_\d{4}-\d{2}-\d{2}\.json$/);
  step(`Alles sichern: ${dlAll.suggestedFilename()}`);

  // Paket teilen (Fallback Download, ohne Fortschritt)
  await pa.goto(url + '#/');
  await pa.locator('.pkg-menu').first().click();
  const [dlPkg] = await Promise.all([pa.waitForEvent('download'), pa.click('.menu-item:has-text("Paket teilen")')]);
  const shared = JSON.parse(await readFile(await dlPkg.path(), 'utf8'));
  assert.equal(shared.format, 'lernpfad');
  assert.ok(!('progress' in shared));
  step(`Paket teilen: ${dlPkg.suggestedFilename()} (nur Paket, kein Fortschritt)`);

  await A.ctx.close();
  await B.ctx.close();

  console.log('Karteikarten');
  const VOK = JSON.parse(readFileSync(path.join(ROOT, 'beispiel-vokabeln.lernpfad.json'), 'utf8')).decks[0];
  const D = await newDevice(browser, 'D');
  const pd = D.page;
  await pd.goto(url);
  await pd.click('text=Vokabel-Beispiel laden');
  await pd.click('.pkg-main');
  await pd.click('.deck-card');
  await pd.locator('.deck-screen').waitFor();
  await pd.click('.segmented button:has-text("Deutsch → Englisch")');
  await pd.waitForTimeout(150);
  assert.match(await pd.locator('.deck-actions .btn.primary').innerText(), /Lernen \(12\)/);
  await pd.click('.deck-actions .btn.primary');
  await pd.locator('.card-task').waitFor();
  let sawDiff = false;
  for (let i = 0; i < 30; i++) {
    const task = pd.locator('.card-task');
    if (!(await task.count())) break;
    const id = await task.getAttribute('data-card');
    if (process.env.DEBUG) console.log('    Karte', i, id, await task.getAttribute('data-dir'));
    const card = VOK.cards.find((x) => x.id === id);
    const answer = card.accept?.front?.[0] || card.front;
    const wrongOnPurpose = id === 'give-up' && !sawDiff;
    await pd.fill('.card-input', wrongOnPurpose ? 'give up' : answer);
    if (i === 0) {
      // Enter im Eingabefeld zeigt nur die Antwort – die Karte darf nicht übersprungen werden
      await pd.press('.card-input', 'Enter');
      await pd.locator('.grade-grid').waitFor();
      await pd.waitForTimeout(150);
      assert.equal(await pd.locator(`.card-task[data-card="${id}"] .carda`).count(), 1, 'Antwort bleibt sichtbar');
    } else await pd.click('.check-btn');
    await pd.locator('.grade-grid').waitFor();
    if (wrongOnPurpose) {
      assert.equal(await pd.locator('.type-diff .d-miss').count(), 3, '„to “ fehlt (3 Zeichen)');
      assert.equal(await pd.locator('.type-diff .d-bad').count(), 0);
      assert.match(await pd.locator('.grade-grid .suggested').innerText(), /Schwer/);
      await pd.click('.grade-grid .g-again');
      sawDiff = true;
    } else {
      assert.match(await pd.locator('.grade-grid .suggested').innerText(), /Gut/);
      await pd.click('.grade-grid .suggested');
    }
    await pd.waitForTimeout(40);
  }
  assert.ok(sawDiff);
  await pd.locator('.result-title:has-text("Karten-Runde geschafft")').waitFor();
  assert.match(await pd.locator('.result-stats').innerText(), /11\/12/);
  const progD = (await readDb(pd, 'progress'))[0];
  assert.equal(Object.keys(progD.cards).filter((k) => k.endsWith('/r')).length, 12);
  assert.equal(progD.cards['unit-1/give-up/r'].interval, 2, 'nach „Nochmal“ dann „Gut“ → 2 Tage');
  assert.equal(progD.deckPrefs['unit-1'].direction, 'back-front');
  await pd.click('button:has-text("Zum Kartenset")');
  await pd.locator('.deck-screen').waitFor();
  assert.match(await pd.locator('.deck-actions .btn.primary').innerText(), /Für heute fertig/);
  step('Karteikarten: Deutsch → Englisch eintippen, „to“ vergessen → nur „to“ rot, Nochmal kommt wieder, Planung gespeichert');
  const standD = await exportStand(pd);
  const standDJson = JSON.parse(await readFile(standD.path, 'utf8'));
  assert.equal(Object.keys(standDJson.packages[0].progress.cards).length, 12);
  step('Lernstand enthält die Kartenstände');
  await pd.goto(url + '#/p/englisch-vokabeln-unit-1');
  await pd.locator('.decks-all').waitFor();
  // einheitliche Richtung für alle Sets: Englisch → Deutsch
  await pd.selectOption('.decks-dir select', 'front-back');
  await pd.waitForFunction(() => document.querySelector('.decks-dir select')?.value === 'front-back');
  assert.match(await pd.locator('.decks-dir select option:checked').innerText(), /Englisch → Deutsch/);
  await pd.click('.decks-all button:has-text("Alle frei üben")');
  await pd.locator('.card-task').waitFor();
  const dirs = new Set();
  while (await pd.locator('.card-task').count()) {
    dirs.add(await pd.locator('.card-task').getAttribute('data-dir'));
    await pd.press('.card-input', 'Enter');
    await pd.locator('.grade-grid').waitFor();
    await pd.click('.grade-grid .g-good');
    await pd.waitForTimeout(30);
  }
  assert.deepEqual([...dirs], ['f'], 'nur Englisch → Deutsch');
  await pd.locator('.result-title:has-text("Freies Üben beendet")').waitFor();
  assert.match(await pd.locator('.result-stats').innerText(), /18/, '12 + 6 Karten, je eine Richtung');
  await pd.goto(url + '#/p/englisch-vokabeln-unit-1');
  await pd.locator('.decks-all').waitFor();
  await pd.selectOption('.decks-dir select', 'deck');
  await pd.waitForTimeout(200);
  step('Alle Sets: Richtung einheitlich wählbar (nur Englisch → Deutsch geübt)');
  await pd.click('.decks-all button:has-text("Alle Sets lernen")');
  await pd.locator('.card-task').waitFor();
  const firstDeckBadges = await pd.locator('.task-meta').innerText();
  assert.match(firstDeckBadges, /Unit 2/, 'heute sind nur noch Karten aus Unit 2 neu');
  let n2 = 0;
  while (await pd.locator('.card-task').count()) {
    const id = await pd.locator('.card-task').getAttribute('data-card');
    const card = JSON.parse(readFileSync(path.join(ROOT, 'beispiel-vokabeln.lernpfad.json'), 'utf8')).decks[1].cards.find((x) => x.id === id);
    await pd.fill('.card-input', card.accept?.back?.[0] || card.back);
    await pd.press('.card-input', 'Enter');
    await pd.locator('.grade-grid').waitFor();
    await pd.keyboard.press('Enter'); // zweites Enter übernimmt die vorgeschlagene Bewertung
    await pd.waitForTimeout(60);
    n2++;
  }
  assert.equal(n2, 6);
  await pd.locator('.result-title:has-text("Karten-Runde geschafft")').waitFor();
  assert.match(await pd.locator('.result-note').innerText(), /alle Kartensets erledigt/);
  step('Alle Sets lernen: Karten aus allen Sets in einer Runde, Enter prüft, zweites Enter bewertet');
  await D.ctx.close();

  console.log('Offline + Update-Hinweis');
  const tmp = await mkdtemp(path.join(tmpdir(), 'lernpfad-'));
  for (const f of ['index.html', 'styles.css', 'sw.js', 'version.js', 'manifest.webmanifest', 'beispiel.lernpfad.json', 'beispiel-vokabeln.lernpfad.json', 'js', 'vendor', 'icons']) await cp(path.join(ROOT, f), path.join(tmp, f), { recursive: true });
  const s2 = await serve(tmp);
  const C = await newDevice(browser, 'C');
  const pc = C.page;
  await pc.goto(s2.url);
  await pc.evaluate(() => navigator.serviceWorker.ready);
  await pc.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 10000 });
  await C.ctx.setOffline(true);
  await pc.reload();
  await pc.locator('text=Beispielpaket laden').waitFor();
  await pc.click('text=Beispielpaket laden');
  await pc.locator('.pkg-card').waitFor();
  await pc.click('.pkg-main');
  await pc.locator('.path .node').first().waitFor();
  await pc.click('.node.is-current');
  await pc.locator('.prose .katex').first().waitFor();
  const fontOk = await pc.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].some((f) => f.family.includes('KaTeX') && f.status === 'loaded');
  });
  assert.ok(fontOk, 'KaTeX-Schriften offline geladen');
  await C.ctx.setOffline(false);
  step('Offline: App, Beispielpaket, Formeln und KaTeX-Schriften laufen aus dem Cache');

  await writeFile(path.join(tmp, 'version.js'), "self.LERNPFAD_VERSION = '1.0.1-test';\n");
  await pc.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
  await pc.locator('.toast:has-text("Neue Version verfügbar")').waitFor({ timeout: 15000 });
  await shot(pc, '08-update-hinweis');
  await Promise.all([pc.waitForEvent('load'), pc.click('.toast-action:has-text("Neu laden")')]);
  await pc.goto(s2.url + '#/settings');
  await pc.locator('text=Version 1.0.1-test').waitFor();
  step('Update-Hinweis erscheint, „Neu laden“ aktiviert die neue Version');
  await C.ctx.close();
  s2.server.close();
  await rm(tmp, { recursive: true, force: true });

  assert.ok(reported);
  if (consoleErrors.length) throw new Error('Konsolenfehler:\n' + consoleErrors.join('\n'));
  console.log('\nE2E: alles bestanden');
} finally {
  await browser.close();
  server.close();
}
