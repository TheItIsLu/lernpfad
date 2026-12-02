// Gemeinsamer App-Zustand: Einstellungen, aktive Tage (Streak), laufende Runde, Akzentfarbe

import * as db from './db.js';
import { todayStr } from './review.js';
import { computeStreak, unionDays } from './progress.js';

export const DEFAULT_ACCENT = '#5B5BD6'; // Indigo

export const store = {
  settings: { theme: 'system', unlockAll: false, goose: false },
  activeDays: [],
  session: null, // laufende Aufgaben-Runde
  result: null, // letztes Ergebnis (für den Ergebnis-Bildschirm)
};

export async function initStore() {
  store.settings = { ...store.settings, ...(await db.getMeta('settings', {})) };
  store.activeDays = await db.getMeta('activeDays', []);
}

export async function saveSettings(patch) {
  Object.assign(store.settings, patch);
  await db.setMeta('settings', store.settings);
  try {
    localStorage.setItem('lernpfad-theme', store.settings.theme);
  } catch {}
}

/** Erklär-Gans an/aus – rein über CSS, kein Neu-Rendern nötig */
export function applyGoose() {
  document.documentElement.dataset.gans = store.settings.goose ? 'on' : 'off';
}

export async function markActiveToday() {
  const t = todayStr();
  if (!store.activeDays.includes(t)) {
    store.activeDays = unionDays(store.activeDays, [t]);
    await db.setMeta('activeDays', store.activeDays);
  }
}

export async function mergeActiveDays(days) {
  store.activeDays = unionDays(store.activeDays, days);
  await db.setMeta('activeDays', store.activeDays);
}

export const currentStreak = () => computeStreak(store.activeDays, todayStr());

export async function loadPackage(id) {
  const rec = await db.getPackage(id);
  if (!rec) return null;
  return { pkg: rec.data, progress: await db.getProgress(id) };
}

// ---------------------------------------------------------------- Akzentfarbe

function luminance(hex) {
  const v = hex.slice(1).match(/../g).map((x) => parseInt(x, 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}

export function applyAccent(color) {
  const c = /^#[0-9a-fA-F]{6}$/.test(color || '') ? color : DEFAULT_ACCENT;
  const root = document.documentElement.style;
  root.setProperty('--accent', c);
  // Schrift auf Akzentflächen: Weiß nur, wenn der Kontrast reicht
  root.setProperty('--on-accent', luminance(c) > 0.2 ? '#16161d' : '#ffffff');
}
