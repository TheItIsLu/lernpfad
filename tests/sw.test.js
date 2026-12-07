import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const walk = (dir) => readdirSync(path.join(ROOT, dir)).flatMap((f) => {
  const rel = `${dir}/${f}`;
  return statSync(path.join(ROOT, rel)).isDirectory() ? walk(rel) : [rel];
});

test('Service Worker cached jede App-Datei (sonst fehlt sie offline)', () => {
  const sw = readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const listed = new Set([...sw.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]));
  const needed = [
    'index.html', 'styles.css', 'version.js', 'manifest.webmanifest', 'beispiel.lernpfad.json', 'beispiel-vokabeln.lernpfad.json',
    ...walk('js'), ...walk('icons'),
    ...walk('vendor').filter((f) => !/LICENSE/.test(f)),
  ];
  const missing = needed.filter((f) => !listed.has(f));
  assert.deepEqual(missing, [], 'in sw.js FILES ergänzen');
  for (const f of listed) assert.ok(statSync(path.join(ROOT, f)).isFile(), `${f} existiert nicht`);
});

test('index.html lädt nur lokale Dateien (kein CDN)', () => {
  const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /(src|href)="(https?:)?\/\//);
  assert.match(html, /Content-Security-Policy/);
});
