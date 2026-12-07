// Dateien teilen/speichern (Web Share API, Download, optional Capacitor) und Lernstand-Format

import { todayStr } from './review.js';

export const STAND_FORMAT = 'lernpfad-stand';

/** Fortschritt fürs Exportieren (ohne interne Felder) */
export function exportableProgress(p) {
  return { lessons: p?.lessons || {}, review: p?.review || {}, cards: p?.cards || {}, deckPrefs: p?.deckPrefs || {} };
}

export function buildStand(entries, activeDays) {
  return {
    format: STAND_FORMAT,
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    packages: entries.map(({ pkg, progress }) => ({ package: pkg, progress: exportableProgress(progress) })),
    activeDays: [...(activeDays || [])].sort(),
  };
}

export const standFileName = (packageId) => `${packageId}_lernstand_${todayStr()}.json`;
export const allFileName = () => `lernpfad_alles_${todayStr()}.json`;
export const packageFileName = (packageId) => `${packageId}.lernpfad.json`;

const isNative = () => !!window.Capacitor?.isNativePlatform?.();

/**
 * Datei anbieten: zuerst Teilen-Menü, sonst Download.
 * Rückgabe: 'shared' | 'downloaded' | 'cancelled'
 *
 * Hinweis: Chrome auf Android lässt beim Teilen nur bestimmte Dateitypen zu – .json gehört
 * (Stand 2026) nicht dazu. Dann wird dieselbe Datei als Text (.json.txt) geteilt; der Import
 * erkennt den Inhalt unabhängig von der Endung.
 */
export async function offerFile({ filename, text, title }) {
  if (isNative()) {
    const r = await shareNative(filename, text, title);
    if (r) return r;
  }
  const candidates = [
    new File([text], filename, { type: 'application/json' }),
    new File([text], `${filename}.txt`, { type: 'text/plain' }),
  ];
  if (navigator.share && navigator.canShare) {
    for (const file of candidates) {
      let ok = false;
      try {
        ok = navigator.canShare({ files: [file] });
      } catch {}
      if (!ok) continue;
      try {
        await navigator.share({ files: [file], title });
        return 'shared';
      } catch (e) {
        if (e?.name === 'AbortError') return 'cancelled';
        break; // z. B. NotAllowedError → Download als Fallback
      }
    }
  }
  download(filename, text);
  return 'downloaded';
}

export function download(filename, text) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/**
 * Capacitor (APK): Datei in den Cache schreiben und über das native Teilen-Menü anbieten.
 * Braucht die Plugins @capacitor/filesystem und @capacitor/share. Ohne Bundler sind sie nicht
 * zwingend als Capacitor.Plugins.X registriert – dann direkt über die native Brücke aufrufen.
 */
async function shareNative(filename, text, title) {
  const cap = window.Capacitor;
  const available = (name) => !!cap?.Plugins?.[name] || (cap?.PluginHeaders || []).some((h) => h.name === name);
  const call = (plugin, method, opts) =>
    cap.Plugins?.[plugin]?.[method] ? cap.Plugins[plugin][method](opts) : cap.nativePromise(plugin, method, opts);
  if (!available('Filesystem') || !available('Share')) return null;
  try {
    const res = await call('Filesystem', 'writeFile', { path: filename, data: text, directory: 'CACHE', encoding: 'utf8' });
    await call('Share', 'share', { title, files: [res.uri] });
    return 'shared';
  } catch (e) {
    if (/cancel/i.test(String(e?.message || e))) return 'cancelled';
    return null;
  }
}

/** Datei als Text lesen */
export function readFile(file) {
  if (file.text) return file.text();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsText(file, 'utf-8');
  });
}

export function stableEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}
