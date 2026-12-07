// Import (Lernpaket oder Lernstand, automatisch erkannt) und Export-Abläufe mit Rückfragen

import * as db from './db.js';
import { parseJsonText, validateAny, formatIssue } from './validate.js';
import { svgWarnings, mathWarnings } from './render.js';
import { mergeProgress, pruneProgress, emptyProgress } from './progress.js';
import { store, mergeActiveDays } from './store.js';
import { buildStand, offerFile, standFileName, allFileName, packageFileName, stableEqual } from './transfer.js';
import { dialog, issuesDialog, infoDialog, toast } from './ui.js';

const validationOpts = { checkSvg: svgWarnings, checkMarkdown: mathWarnings };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const q = (s) => `„${s}“`;

/**
 * Text importieren. Rückgabe: true, wenn sich etwas geändert hat.
 * source: Dateiname o. ä. für Meldungen
 */
export async function importText(text, source = '') {
  const parsed = parseJsonText(text);
  if (parsed.error) {
    await issuesDialog({ title: 'Import nicht möglich', intro: source ? `Datei: ${source}` : null, errors: [parsed.error], copyHeader: `Lernpfad-Import${source ? ` (${source})` : ''}` });
    return false;
  }
  const res = validateAny(parsed.value, validationOpts);
  const errors = res.errors.map(formatIssue);
  const warnings = res.warnings.map(formatIssue);
  if (errors.length) {
    await issuesDialog({
      title: 'Datei fehlerhaft – nicht importiert',
      intro: `${source ? source + ': ' : ''}${plural(errors.length, 'Fehler', 'Fehler')} gefunden. Die Datei wurde nicht importiert.`,
      errors,
      warnings,
      copyHeader: `Die Lernpfad-Datei${source ? ` ${source}` : ''} ist fehlerhaft. Bitte korrigieren:`,
    });
    return false;
  }
  const changed = res.kind === 'stand' ? await importStand(parsed.value) : await importPackage(parsed.value);
  if (changed && warnings.length) {
    await issuesDialog({ title: 'Importiert – mit Hinweisen', intro: 'Die Datei wurde importiert. Folgendes ist aufgefallen:', warnings, copyHeader: 'Hinweise zur Lernpfad-Datei:' });
  }
  return changed;
}

async function askReplace(pkg, existing, forStand) {
  const rel = pkg.version === existing.version ? 'dieselbe Version' : 'eine ältere Version';
  const v = await dialog({
    title: 'Paket ersetzen?',
    body: `${q(existing.data.title)} ist schon vorhanden (Version ${existing.version}). Die Datei enthält ${rel} (${pkg.version}). ${
      forStand ? 'Der Lernstand wird in jedem Fall zusammengeführt.' : 'Dein Fortschritt bleibt erhalten.'
    }`,
    actions: [
      { label: forStand ? 'Behalten' : 'Abbrechen', value: false, kind: 'ghost' },
      { label: 'Ersetzen', value: true, kind: 'primary' },
    ],
  });
  return v === true;
}

async function importPackage(pkg) {
  const existing = await db.getPackage(pkg.id);
  if (!existing) {
    await db.savePackageAndProgress(pkg, emptyProgress(pkg.id), { isNew: true });
    toast(`${q(pkg.title)} importiert`);
    return true;
  }
  if (pkg.version <= existing.version && !(await askReplace(pkg, existing, false))) return false;
  const progress = pruneProgress(await db.getProgress(pkg.id), pkg);
  await db.savePackageAndProgress(pkg, progress, { isNew: false });
  toast(pkg.version > existing.version ? `${q(pkg.title)} auf Version ${pkg.version} aktualisiert – Fortschritt bleibt erhalten` : `${q(pkg.title)} ersetzt`);
  return true;
}

async function importStand(stand) {
  let lessons = 0;
  let reviews = 0;
  let cards = 0;
  const added = [];
  const updated = [];
  for (const entry of stand.packages) {
    const incoming = entry.package;
    const existing = await db.getPackage(incoming.id);
    let finalPkg = incoming;
    if (existing) {
      if (incoming.version > existing.version) updated.push(`${q(incoming.title)} → Version ${incoming.version}`);
      else if (incoming.version === existing.version && stableEqual(incoming, existing.data)) finalPkg = existing.data;
      else if (!(await askReplace(incoming, existing, true))) finalPkg = existing.data;
    } else added.push(q(incoming.title));
    const local = pruneProgress(await db.getProgress(incoming.id), finalPkg);
    const theirs = pruneProgress(entry.progress, finalPkg);
    const merged = mergeProgress(local, theirs);
    lessons += merged.lessonsTaken;
    reviews += merged.reviewTaken;
    cards += merged.cardsTaken || 0;
    await db.savePackageAndProgress(finalPkg, merged.progress, { isNew: !existing });
  }
  const daysBefore = store.activeDays.length;
  await mergeActiveDays(stand.activeDays || []);
  const newDays = store.activeDays.length - daysBefore;

  const parts = [];
  if (lessons || reviews || cards) {
    const bits = [plural(lessons, 'Lektion', 'Lektionen'), plural(reviews, 'Wiederholungsstand', 'Wiederholungsstände')];
    if (cards) bits.push(plural(cards, 'Kartenstand', 'Kartenstände'));
    parts.push(`${bits.slice(0, -1).join(', ')} und ${bits[bits.length - 1]} übernommen.`);
  }
  else parts.push('Kein neuerer Fortschritt gefunden – hier war schon alles auf dem neuesten Stand.');
  if (added.length) parts.push(`Neu hinzugefügt: ${added.join(', ')}.`);
  if (updated.length) parts.push(`Aktualisiert: ${updated.join(', ')}.`);
  if (newDays) parts.push(`${plural(newDays, 'Lerntag', 'Lerntage')} für den Streak ergänzt.`);
  await infoDialog('Lernstand importiert', parts.join(' '));
  return true;
}

export async function importFiles(files) {
  let changed = false;
  for (const f of files) {
    let text;
    try {
      text = await f.text();
    } catch (e) {
      await issuesDialog({ title: 'Datei nicht lesbar', errors: [`${f.name}: ${e.message || e}`] });
      continue;
    }
    if (await importText(text, f.name)) changed = true;
  }
  return changed;
}

// ---------------------------------------------------------------- Export

function resultToast(r, what) {
  if (r === 'shared') toast(`${what} geteilt`);
  else if (r === 'downloaded') toast(`${what} gespeichert (Downloads)`);
}

export async function exportStandFor(packageId) {
  const rec = await db.getPackage(packageId);
  if (!rec) return;
  const progress = await db.getProgress(packageId);
  const stand = buildStand([{ pkg: rec.data, progress }], store.activeDays);
  const r = await offerFile({ filename: standFileName(packageId), text: JSON.stringify(stand), title: `Lernstand: ${rec.data.title}` });
  resultToast(r, 'Lernstand');
}

export async function exportAll() {
  const recs = await db.getAllPackages();
  if (!recs.length) {
    toast('Noch keine Pakete vorhanden');
    return;
  }
  const entries = [];
  for (const rec of recs) entries.push({ pkg: rec.data, progress: await db.getProgress(rec.id) });
  const stand = buildStand(entries, store.activeDays);
  const r = await offerFile({ filename: allFileName(), text: JSON.stringify(stand), title: 'Lernpfad – alles gesichert' });
  resultToast(r, 'Sicherung');
}

export async function sharePackage(packageId) {
  const rec = await db.getPackage(packageId);
  if (!rec) return;
  const r = await offerFile({ filename: packageFileName(packageId), text: JSON.stringify(rec.data, null, 1), title: rec.data.title });
  resultToast(r, 'Paket');
}
