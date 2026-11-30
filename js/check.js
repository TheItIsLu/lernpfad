// Antwortprüfung nach Spezifikation (reines JS, ohne DOM – auch in Node testbar)

/** Textvergleich: trimmen, Leerraum zusammenfassen, Groß/klein ignorieren, Punkt am Ende ignorieren. */
export function normalizeText(s) {
  return String(s ?? '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.$/, '')
    .trim()
    .toLowerCase();
}

export function textMatches(input, accept) {
  const n = normalizeText(input);
  if (n === '') return false;
  return accept.some((a) => normalizeText(a) === n);
}

/**
 * Zahl aus Benutzereingabe lesen. Komma und Punkt sind Dezimaltrennzeichen.
 * Eine angehängte Einheit (z. B. "3,1 m/s") wird toleriert, wenn sie der erwarteten entspricht.
 * Gibt NaN zurück, wenn keine eindeutige Zahl erkennbar ist.
 */
export function parseNumber(input, unit) {
  let s = String(input ?? '').trim().replace(/−/g, '-').replace(/\s+/g, ' ');
  if (unit) {
    const u = String(unit).trim().toLowerCase();
    if (u && s.toLowerCase().endsWith(u)) s = s.slice(0, s.length - u.length).trim();
  }
  s = s.replace(/\s/g, '');
  if ((s.match(/[.,]/g) || []).length > 1) return NaN; // keine Tausendertrennzeichen
  s = s.replace(',', '.');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return NaN;
  return Number(s);
}

export function numberMatches(input, spec) {
  const x = parseNumber(input, spec.unit);
  if (!Number.isFinite(x)) return false;
  const tol = typeof spec.tolerance === 'number' ? spec.tolerance : 0;
  // winziger Puffer gegen Gleitkomma-Rundung (0.1 + 0.2 ≠ 0.3)
  const eps = 1e-9 * Math.max(1, Math.abs(spec.number));
  return Math.abs(x - spec.number) <= tol + eps;
}

export function sameSet(a, b) {
  if (a.length !== b.length) return false;
  const s = new Set(a);
  return b.every((x) => s.has(x)) && s.size === new Set(b).size;
}

/** Fisher-Yates; rng austauschbar für Tests */
export function shuffle(arr, rng = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Permutation der Indizes 0..n-1, auf Wunsch garantiert ungleich der Ausgangsreihenfolge. */
export function permutation(n, { differ = false, rng = Math.random } = {}) {
  const base = [...Array(n).keys()];
  if (n < 2) return base;
  for (let tries = 0; tries < 50; tries++) {
    const p = shuffle(base, rng);
    if (!differ || p.some((v, i) => v !== i)) return p;
  }
  return base.slice(1).concat(base[0]);
}
