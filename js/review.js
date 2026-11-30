// Leitner-System und Datumshilfen (reines JS)

export const INTERVALS = [1, 2, 4, 8, 16]; // Tage für Box 1–5
export const MAX_REVIEW = 20;

const pad = (n) => String(n).padStart(2, '0');

/** Lokales Datum als JJJJ-MM-TT */
export function todayStr(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + n, 12); // mittags: keine Sommerzeit-Probleme
  return todayStr(dt);
}

export const nowIso = () => new Date().toISOString();

/** Falsch beantwortet (egal wo): zurück bzw. neu in Box 1 */
export function wrongEntry(today, now) {
  return { box: 1, due: addDays(today, INTERVALS[0]), mastered: false, updatedAt: now };
}

/** Ergebnis einer Wiederholung anwenden */
export function applyReviewAnswer(entry, correct, today, now) {
  if (!correct || !entry) return wrongEntry(today, now);
  if (entry.mastered) return { ...entry, updatedAt: now };
  if (entry.box >= 5) return { box: 5, due: entry.due, mastered: true, updatedAt: now };
  const box = entry.box + 1;
  return { box, due: addDays(today, INTERVALS[box - 1]), mastered: false, updatedAt: now };
}

/** Neue Karte (z. B. Flashcard einer abgeschlossenen Lektion) in Box 1 – nur wenn noch nicht vorhanden */
export function addIfAbsent(review, taskId, today, now) {
  if (review[taskId]) return false;
  review[taskId] = wrongEntry(today, now);
  return true;
}

/**
 * Fällige Aufgaben-IDs, älteste zuerst. taskIndex: Map taskId -> {...}
 * (Einträge zu Aufgaben, die es im Paket nicht mehr gibt, werden übersprungen.)
 */
export function dueTaskIds(review, taskIndex, today) {
  return Object.entries(review || {})
    .filter(([id, e]) => e && !e.mastered && e.due <= today && taskIndex.has(id))
    .sort((a, b) => (a[1].due < b[1].due ? -1 : a[1].due > b[1].due ? 1 : a[1].box - b[1].box))
    .map(([id]) => id);
}
