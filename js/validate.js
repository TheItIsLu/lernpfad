// Strenge Validierung von Lernpaketen ("lernpfad") und Lernständen ("lernpfad-stand").
// Reines JS ohne DOM. Optionale Zusatzprüfungen (SVG-Parser, Formeln) kommen über `opts` aus der App.

import { normalizeText } from './check.js';

export const SUPPORTED_FORMAT_VERSIONS = [1];
export const SUPPORTED_STAND_VERSIONS = [1];
export const TASK_TYPES = ['single', 'multi', 'truefalse', 'cloze', 'input', 'order', 'match', 'flashcard'];
export const IMAGE_MIMES = ['image/png', 'image/jpeg', 'image/webp'];

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const ASSET_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/;

const ROOT_KEYS = ['format', 'formatVersion', 'id', 'version', 'title', 'subject', 'description', 'icon', 'color', 'assets', 'sources', 'units', 'decks'];
export const DECK_DIRECTIONS = ['front-back', 'back-front', 'both'];
export const DECK_MODES = ['flip', 'type'];
export const SOURCE_KINDS = ['buch', 'arbeitsheft', 'lernzettel', 'mitschrift', 'tafelbild', 'folie', 'sonstiges'];
const UNIT_KEYS = ['id', 'title', 'lessons'];
const LESSON_KEYS = ['id', 'kind', 'title', 'summary', 'keyPoints', 'tasks', 'passPercent'];
const TASK_BASE_KEYS = ['id', 'type', 'prompt', 'explanation', 'hint'];
const TASK_EXTRA_KEYS = {
  single: ['options', 'answer', 'shuffle'],
  multi: ['options', 'answer', 'shuffle'],
  truefalse: ['answer'],
  cloze: ['text', 'gaps'],
  input: ['answer'],
  order: ['items'],
  match: ['pairs'],
  flashcard: ['front', 'back'],
};

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const quote = (s) => `„${s}“`;

function typeName(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'Liste';
  return { string: 'Text', number: 'Zahl', boolean: 'Wahrheitswert', object: 'Objekt' }[typeof v] || typeof v;
}

const join = (base, key) => (base ? `${base}.${key}` : key);
const idx = (base, i) => `${base}[${i}]`;

class Report {
  constructor() {
    this.errors = [];
    this.warnings = [];
  }
  err(path, msg) {
    this.errors.push({ path, msg });
  }
  warn(path, msg) {
    this.warnings.push({ path, msg });
  }
}

export function formatIssue({ path, msg }) {
  return path ? `${path}: ${msg}` : msg;
}

/** JSON-Text einlesen (BOM und ```-Codeblock-Umrandung werden toleriert) */
export function parseJsonText(text) {
  let t = String(text ?? '').replace(/^﻿/, '').trim();
  const fence = t.match(/^```[a-zA-Z]*\s*\n([\s\S]*?)\n?```\s*$/);
  if (fence) t = fence[1].trim();
  if (!t) return { error: 'Die Datei bzw. der Text ist leer.' };
  try {
    return { value: JSON.parse(t) };
  } catch (e) {
    let msg = e.message || String(e);
    const pos = /position (\d+)/.exec(msg);
    if (pos && !/line \d+/.test(msg)) {
      const before = t.slice(0, Number(pos[1]));
      const line = before.split('\n').length;
      const col = before.length - before.lastIndexOf('\n');
      msg += ` (Zeile ${line}, Spalte ${col})`;
    }
    return { error: `Kein gültiges JSON: ${msg}` };
  }
}

// ---------------------------------------------------------------- Feld-Helfer

function checkKnown(r, obj, allowed, path) {
  for (const k of Object.keys(obj)) {
    if (!allowed.includes(k)) r.warn(join(path, k), `Unbekanntes Feld ${quote(k)} wird ignoriert`);
  }
}

function reqString(r, obj, key, path, { nonEmpty = true } = {}) {
  const p = join(path, key);
  if (!(key in obj)) {
    r.err(p, 'Pflichtfeld fehlt');
    return undefined;
  }
  return checkString(r, obj[key], p, { nonEmpty });
}

function optString(r, obj, key, path, { nonEmpty = true } = {}) {
  if (!(key in obj)) return undefined;
  return checkString(r, obj[key], join(path, key), { nonEmpty });
}

function checkString(r, v, p, { nonEmpty = true } = {}) {
  if (typeof v !== 'string') {
    r.err(p, `muss Text sein, ist ${typeName(v)}`);
    return undefined;
  }
  if (nonEmpty && !v.trim()) r.err(p, 'darf nicht leer sein');
  return v;
}

function reqArray(r, obj, key, path, min, max, what = ['Eintrag', 'Einträge']) {
  const p = join(path, key);
  if (!(key in obj)) {
    r.err(p, 'Pflichtfeld fehlt');
    return undefined;
  }
  const v = obj[key];
  if (!Array.isArray(v)) {
    r.err(p, `muss eine Liste sein, ist ${typeName(v)}`);
    return undefined;
  }
  if (v.length < min || (max != null && v.length > max)) {
    const range = max == null ? `mindestens ${min}` : min === max ? `genau ${min}` : `${min}–${max}`;
    const n = max == null || min === max ? min : max;
    const word = Array.isArray(what) ? (n === 1 ? what[0] : what[1]) : what;
    r.err(p, `braucht ${range} ${word}, hat ${v.length}`);
  }
  return v;
}

function checkId(r, v, path, seen, label) {
  if (typeof v !== 'string') {
    r.err(path, v === undefined ? 'Pflichtfeld fehlt' : `muss Text sein, ist ${typeName(v)}`);
    return;
  }
  if (!KEBAB.test(v)) r.err(path, `ID ${quote(v)} ist nicht kebab-case (nur a–z, 0–9 und einzelne Bindestriche)`);
  if (seen) {
    if (seen.has(v)) r.err(path, `${label}-ID ${quote(v)} ist doppelt (schon bei ${seen.get(v)})`);
    else seen.set(v, path);
  }
}

// ---------------------------------------------------------------- Markdown

const ASSET_REF = /\(\s*<?asset:([^)\s>"']*)/g;
const SOURCE_REF = /\]\(\s*<?quelle:([^)\s>"']*)/gi;
const EXT_IMG = /!\[[^\]]*\]\(\s*<?(?:https?:|data:|\/\/|file:)/i;
const RAW_HTML = /<\/?(?:b|i|u|s|br|div|span|p|sup|sub|img|a|strong|em|table|thead|tbody|tr|td|th|ul|ol|li|h[1-6]|small|code|pre|font|center|hr|script|style|iframe|svg|math|details|summary|mark|kbd)\b[^>]*>/i;

function checkMarkdown(r, ctx, text, path) {
  if (typeof text !== 'string') return;
  ASSET_REF.lastIndex = 0;
  let m;
  while ((m = ASSET_REF.exec(text))) {
    const id = m[1];
    if (!id) r.err(path, 'Bildverweis „asset:“ ohne Asset-ID');
    else if (!ctx.assetIds.has(id)) {
      const known = [...ctx.assetIds];
      r.err(path, `Asset ${quote(id)} existiert nicht${known.length ? ` (vorhanden: ${known.join(', ')})` : ' (das Paket hat keine Assets)'}`);
    } else ctx.usedAssets.add(id);
  }
  SOURCE_REF.lastIndex = 0;
  while ((m = SOURCE_REF.exec(text))) {
    const id = m[1];
    if (!id) r.err(path, 'Quellenverweis „quelle:“ ohne Quellen-ID');
    else if (!ctx.sourceIds.has(id)) {
      const known = [...ctx.sourceIds];
      r.err(path, `Quelle ${quote(id)} existiert nicht${known.length ? ` (vorhanden: ${known.join(', ')})` : ' (das Paket hat keine sources)'}`);
    } else ctx.usedSources.add(id);
  }
  if (EXT_IMG.test(text)) r.warn(path, 'Externe Bilder werden nicht geladen – bitte als Asset einbinden');
  if (RAW_HTML.test(text)) r.warn(path, 'Enthält rohes HTML – die App entfernt es');
  if (ctx.opts.checkMarkdown) {
    for (const w of ctx.opts.checkMarkdown(text) || []) r.warn(path, w);
  }
}

function mdString(r, ctx, obj, key, path, required) {
  const v = required ? reqString(r, obj, key, path) : optString(r, obj, key, path);
  if (v !== undefined) checkMarkdown(r, ctx, v, join(path, key));
  return v;
}

function mdList(r, ctx, list, path) {
  list.forEach((v, i) => {
    const p = idx(path, i);
    if (checkString(r, v, p) !== undefined) checkMarkdown(r, ctx, v, p);
  });
}

function warnDuplicates(r, list, path, what) {
  const seen = new Map();
  list.forEach((v, i) => {
    if (typeof v !== 'string') return;
    const n = normalizeText(v);
    if (seen.has(n)) r.warn(idx(path, i), `${what} doppelt (gleich wie [${seen.get(n)}])`);
    else seen.set(n, i);
  });
}

// ---------------------------------------------------------------- Assets

const B64 = /^[A-Za-z0-9+/]*={0,2}$/;
const MAGIC = { 'image/png': 'iVBORw0KGgo', 'image/jpeg': '/9j/', 'image/webp': 'UklGR' };

function checkAssets(r, ctx, assets) {
  if (assets === undefined) return;
  if (!isObj(assets)) {
    r.err('assets', `muss ein Objekt (Asset-ID → Asset) sein, ist ${typeName(assets)}`);
    return;
  }
  for (const [id, a] of Object.entries(assets)) {
    const p = `assets.${id}`;
    if (!ASSET_ID.test(id)) {
      r.err(p, `Asset-ID ${quote(id)} ist ungültig (erlaubt: Buchstaben, Ziffern, - _ .; keine Leerzeichen)`);
    }
    ctx.assetIds.add(id);
    if (!isObj(a)) {
      r.err(p, `muss ein Objekt sein, ist ${typeName(a)}`);
      continue;
    }
    checkKnown(r, a, ['type', 'alt', 'data', 'mime'], p);
    reqString(r, a, 'alt', p);
    const type = a.type;
    if (!('type' in a)) r.err(join(p, 'type'), 'Pflichtfeld fehlt');
    else if (type !== 'svg' && type !== 'image') r.err(join(p, 'type'), `muss "svg" oder "image" sein, ist ${JSON.stringify(type)}`);
    const data = reqString(r, a, 'data', p);
    if (type === 'svg') {
      if ('mime' in a) r.warn(join(p, 'mime'), 'wird bei SVG ignoriert');
      if (typeof data === 'string') {
        if (!/<svg[\s>]/i.test(data)) r.err(join(p, 'data'), 'enthält kein <svg>-Element');
        else if (ctx.opts.checkSvg) {
          for (const w of ctx.opts.checkSvg(data) || []) r.warn(join(p, 'data'), w);
        }
        if (/<script[\s>]/i.test(data)) r.warn(join(p, 'data'), '<script> wird entfernt');
        if (/<foreignObject[\s>]/i.test(data)) r.warn(join(p, 'data'), '<foreignObject> wird entfernt');
        if (/\son[a-z]+\s*=/i.test(data)) r.warn(join(p, 'data'), 'Event-Attribute (on…) werden entfernt');
        if (/href\s*=\s*["']\s*(?!#)[^"']+/i.test(data)) r.warn(join(p, 'data'), 'Externe Verweise (href) werden entfernt');
      }
    } else if (type === 'image') {
      if (!('mime' in a)) r.err(join(p, 'mime'), `Pflichtfeld fehlt (${IMAGE_MIMES.join(', ')})`);
      else if (!IMAGE_MIMES.includes(a.mime)) r.err(join(p, 'mime'), `muss ${IMAGE_MIMES.join(', ')} sein, ist ${JSON.stringify(a.mime)}`);
      if (typeof data === 'string' && data) {
        if (/^data:/i.test(data)) r.err(join(p, 'data'), 'Base64 bitte ohne „data:…;base64,“-Präfix');
        else {
          const clean = data.replace(/\s+/g, '');
          if (!B64.test(clean) || clean.length % 4 !== 0) r.err(join(p, 'data'), 'ist kein gültiges Base64');
          else if (MAGIC[a.mime] && !clean.startsWith(MAGIC[a.mime])) r.warn(join(p, 'data'), `Inhalt sieht nicht nach ${a.mime} aus`);
          if (clean.length > 700000) r.warn(join(p, 'data'), `Bild ist groß (${Math.round((clean.length * 3) / 4 / 1024)} KB)`);
        }
      }
    }
  }
}

// ---------------------------------------------------------------- Aufgaben

function checkOptionsAnswer(r, ctx, t, p, multi) {
  const options = reqArray(r, t, 'options', p, 2, 6, 'Optionen');
  if (options) {
    mdList(r, ctx, options, join(p, 'options'));
    warnDuplicates(r, options, join(p, 'options'), 'Option');
  }
  if ('shuffle' in t && typeof t.shuffle !== 'boolean') r.err(join(p, 'shuffle'), `muss true oder false sein, ist ${typeName(t.shuffle)}`);
  const ap = join(p, 'answer');
  if (!('answer' in t)) {
    r.err(ap, 'Pflichtfeld fehlt');
    return;
  }
  const n = Array.isArray(options) ? options.length : null;
  const checkIndex = (v, path) => {
    if (!isInt(v)) {
      r.err(path, `muss ein Index (ganze Zahl ab 0) sein, ist ${typeName(v)} ${JSON.stringify(v)}`);
      return false;
    }
    if (v < 0) {
      r.err(path, `Index ${v} ist negativ`);
      return false;
    }
    if (n !== null && v >= n) {
      r.err(path, `Index ${v}, aber nur ${n} Optionen`);
      return false;
    }
    return true;
  };
  if (!multi) checkIndex(t.answer, ap);
  else {
    if (!Array.isArray(t.answer)) r.err(ap, `muss eine Liste von Indizes sein, ist ${typeName(t.answer)}`);
    else if (t.answer.length === 0) r.err(ap, 'braucht mindestens einen richtigen Index');
    else {
      t.answer.forEach((v, i) => checkIndex(v, idx(ap, i)));
      if (new Set(t.answer).size !== t.answer.length) r.err(ap, 'enthält einen Index doppelt');
    }
  }
}

function checkCloze(r, ctx, t, p) {
  const text = mdString(r, ctx, t, 'text', p, true);
  const gaps = reqArray(r, t, 'gaps', p, 1, null, ['Lücke', 'Lücken']);
  let nums = [];
  if (typeof text === 'string') {
    nums = [...text.matchAll(/\[\[(\d+)\]\]/g)].map((m) => Number(m[1]));
    if (nums.length === 0) r.err(join(p, 'text'), 'enthält keine Platzhalter [[1]], [[2]], …');
    else if (!nums.every((v, i) => v === i + 1)) {
      r.err(join(p, 'text'), `Platzhalter müssen [[1]], [[2]], … in Reihenfolge und je einmal vorkommen, gefunden: ${nums.map((v) => `[[${v}]]`).join(', ')}`);
    }
  }
  if (!Array.isArray(gaps)) return;
  if (typeof text === 'string' && nums.length !== gaps.length) {
    r.err(join(p, 'gaps'), `${gaps.length} ${gaps.length === 1 ? 'Lücke' : 'Lücken'}, aber ${nums.length} Platzhalter im Text`);
  }
  gaps.forEach((g, i) => {
    const gp = idx(join(p, 'gaps'), i);
    if (!isObj(g)) {
      r.err(gp, `muss ein Objekt { "accept": [...] } sein, ist ${typeName(g)}`);
      return;
    }
    checkKnown(r, g, ['accept', 'choices'], gp);
    const accept = reqArray(r, g, 'accept', gp, 1, null, ['Eintrag', 'Einträge']);
    if (accept) accept.forEach((v, j) => checkString(r, v, idx(join(gp, 'accept'), j)));
    if ('choices' in g) {
      const choices = g.choices;
      if (!Array.isArray(choices)) r.err(join(gp, 'choices'), `muss eine Liste sein, ist ${typeName(choices)}`);
      else {
        if (choices.length < 2) r.err(join(gp, 'choices'), `braucht mindestens 2 Auswahlmöglichkeiten, hat ${choices.length}`);
        choices.forEach((v, j) => checkString(r, v, idx(join(gp, 'choices'), j)));
        warnDuplicates(r, choices, join(gp, 'choices'), 'Auswahl');
        if (Array.isArray(accept) && accept.length) {
          const acc = new Set(accept.filter((x) => typeof x === 'string').map(normalizeText));
          if (!choices.some((c) => typeof c === 'string' && acc.has(normalizeText(c)))) {
            r.err(join(gp, 'choices'), 'keine der choices steht in accept – die Lücke wäre unlösbar');
          }
        }
      }
    }
  });
}

function checkInput(r, t, p) {
  const ap = join(p, 'answer');
  if (!('answer' in t)) {
    r.err(ap, 'Pflichtfeld fehlt');
    return;
  }
  const a = t.answer;
  if (!isObj(a)) {
    r.err(ap, `muss ein Objekt sein ({ "accept": [...] } oder { "number": … }), ist ${typeName(a)}`);
    return;
  }
  const hasAccept = 'accept' in a;
  const hasNumber = 'number' in a;
  if (hasAccept && hasNumber) {
    r.err(ap, 'entweder "accept" (Text) oder "number" (Zahl) – nicht beides');
    return;
  }
  if (!hasAccept && !hasNumber) {
    r.err(ap, 'braucht "accept" (Text) oder "number" (Zahl)');
    return;
  }
  if (hasAccept) {
    checkKnown(r, a, ['accept'], ap);
    const acc = reqArray(r, a, 'accept', ap, 1, null, ['Eintrag', 'Einträge']);
    if (acc) acc.forEach((v, j) => checkString(r, v, idx(join(ap, 'accept'), j)));
  } else {
    checkKnown(r, a, ['number', 'tolerance', 'unit'], ap);
    if (typeof a.number !== 'number' || !Number.isFinite(a.number)) r.err(join(ap, 'number'), `muss eine Zahl sein, ist ${typeName(a.number)}`);
    if ('tolerance' in a && (typeof a.tolerance !== 'number' || !(a.tolerance >= 0))) {
      r.err(join(ap, 'tolerance'), `muss eine Zahl ≥ 0 sein, ist ${JSON.stringify(a.tolerance)}`);
    }
    if ('unit' in a) checkString(r, a.unit, join(ap, 'unit'), { nonEmpty: false });
  }
}

function checkMatch(r, ctx, t, p) {
  const pairs = reqArray(r, t, 'pairs', p, 3, 6, 'Paare');
  if (!pairs) return;
  const pp = join(p, 'pairs');
  const seenLeft = new Map();
  pairs.forEach((pair, i) => {
    const ip = idx(pp, i);
    if (!Array.isArray(pair) || pair.length !== 2) {
      r.err(ip, 'muss ein Paar ["links", "rechts"] sein');
      return;
    }
    pair.forEach((v, j) => {
      if (checkString(r, v, idx(ip, j)) !== undefined) checkMarkdown(r, ctx, v, idx(ip, j));
    });
    if (typeof pair[0] === 'string') {
      // gleiche linke Seiten wären nicht unterscheidbar; gleiche rechte Seiten (Kategorien) sind erlaubt
      const key = normalizeText(pair[0]);
      if (seenLeft.has(key)) r.err(idx(ip, 0), `linke Seite ist doppelt (gleich wie [${seenLeft.get(key)}][0])`);
      else seenLeft.set(key, i);
    }
  });
}

function checkTask(r, ctx, t, p) {
  if (!isObj(t)) {
    r.err(p, `Aufgabe muss ein Objekt sein, ist ${typeName(t)}`);
    return;
  }
  checkId(r, t.id, join(p, 'id'), ctx.taskIds, 'Aufgaben');
  const type = t.type;
  if (!('type' in t)) {
    r.err(join(p, 'type'), `Pflichtfeld fehlt (${TASK_TYPES.join(', ')})`);
    return;
  }
  if (!TASK_TYPES.includes(type)) {
    r.err(join(p, 'type'), `unbekannter Aufgabentyp ${JSON.stringify(type)} (erlaubt: ${TASK_TYPES.join(', ')})`);
    return;
  }
  checkKnown(r, t, [...TASK_BASE_KEYS, ...TASK_EXTRA_KEYS[type]], p);
  const isCard = type === 'flashcard';
  mdString(r, ctx, t, 'prompt', p, !isCard);
  mdString(r, ctx, t, 'explanation', p, !isCard);
  mdString(r, ctx, t, 'hint', p, false);
  switch (type) {
    case 'single':
      checkOptionsAnswer(r, ctx, t, p, false);
      break;
    case 'multi':
      checkOptionsAnswer(r, ctx, t, p, true);
      break;
    case 'truefalse':
      if (!('answer' in t)) r.err(join(p, 'answer'), 'Pflichtfeld fehlt');
      else if (typeof t.answer !== 'boolean') r.err(join(p, 'answer'), `muss true oder false sein, ist ${typeName(t.answer)} ${JSON.stringify(t.answer)}`);
      break;
    case 'cloze':
      checkCloze(r, ctx, t, p);
      break;
    case 'input':
      checkInput(r, t, p);
      break;
    case 'order': {
      const items = reqArray(r, t, 'items', p, 3, 7, 'Elemente');
      if (items) {
        mdList(r, ctx, items, join(p, 'items'));
        warnDuplicates(r, items, join(p, 'items'), 'Element');
      }
      break;
    }
    case 'match':
      checkMatch(r, ctx, t, p);
      break;
    case 'flashcard':
      mdString(r, ctx, t, 'front', p, true);
      mdString(r, ctx, t, 'back', p, true);
      break;
  }
}

// ---------------------------------------------------------------- Paket

/**
 * Validiert ein Lernpaket. `base` ist ein Pfad-Präfix (für Lernstände).
 * opts.checkSvg(data) -> Fehlertext | null, opts.checkMarkdown(text) -> [Warnungen]
 */
export function validatePackage(pkg, opts = {}, r = new Report(), base = '') {
  const P = (k) => join(base, k);
  if (!isObj(pkg)) {
    r.err(base, `Die Datei muss ein JSON-Objekt sein, ist ${typeName(pkg)}`);
    return r;
  }
  if (pkg.format !== 'lernpfad') r.err(P('format'), `muss "lernpfad" sein, ist ${JSON.stringify(pkg.format)}`);
  if (!('formatVersion' in pkg)) {
    r.err(P('formatVersion'), 'Pflichtfeld fehlt');
    return r;
  }
  if (!SUPPORTED_FORMAT_VERSIONS.includes(pkg.formatVersion)) {
    r.err(P('formatVersion'), `Version ${JSON.stringify(pkg.formatVersion)} wird nicht unterstützt (unterstützt: ${SUPPORTED_FORMAT_VERSIONS.join(', ')})`);
    return r;
  }
  checkKnown(r, pkg, ROOT_KEYS, base);
  checkId(r, pkg.id, P('id'));
  if (!('version' in pkg)) r.err(P('version'), 'Pflichtfeld fehlt');
  else if (!isInt(pkg.version) || pkg.version < 1) r.err(P('version'), `muss eine ganze Zahl ≥ 1 sein, ist ${JSON.stringify(pkg.version)}`);
  reqString(r, pkg, 'title', base);
  optString(r, pkg, 'subject', base);
  optString(r, pkg, 'description', base);
  const icon = optString(r, pkg, 'icon', base);
  if (typeof icon === 'string' && [...icon].length > 8) r.warn(P('icon'), 'sollte ein einzelnes Emoji sein');
  if ('color' in pkg && !(typeof pkg.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(pkg.color))) {
    r.err(P('color'), `muss eine Hex-Farbe #RRGGBB sein, ist ${JSON.stringify(pkg.color)}`);
  }

  const ctx = { opts, assetIds: new Set(), usedAssets: new Set(), sourceIds: new Set(), usedSources: new Set(), lessonIds: new Map(), taskIds: new Map(), unitIds: new Map() };
  // Pfade in Asset-Fehlern relativ zur Basis
  const ar = base ? prefixed(r, base) : r;
  checkAssets(ar, ctx, pkg.assets);
  checkSources(r, ctx, pkg, P);

  const hasDecks = Array.isArray(pkg.decks) && pkg.decks.length > 0;
  // Ein Paket darf auch nur aus Kartensets bestehen
  const units = hasDecks && !('units' in pkg) ? undefined : reqArray(r, pkg, 'units', base, hasDecks ? 0 : 1, null, ['Einheit', 'Einheiten']);
  checkDecks(r, ctx, pkg, P);
  if (units) {
    units.forEach((u, ui) => {
      const up = idx(P('units'), ui);
      if (!isObj(u)) {
        r.err(up, `Einheit muss ein Objekt sein, ist ${typeName(u)}`);
        return;
      }
      checkKnown(r, u, UNIT_KEYS, up);
      checkId(r, u.id, join(up, 'id'), ctx.unitIds, 'Einheiten');
      reqString(r, u, 'title', up);
      const lessons = reqArray(r, u, 'lessons', up, 1, null, ['Lektion', 'Lektionen']);
      if (!lessons) return;
      lessons.forEach((l, li) => {
        const lp = idx(join(up, 'lessons'), li);
        if (!isObj(l)) {
          r.err(lp, `Lektion muss ein Objekt sein, ist ${typeName(l)}`);
          return;
        }
        checkKnown(r, l, LESSON_KEYS, lp);
        checkId(r, l.id, join(lp, 'id'), ctx.lessonIds, 'Lektions');
        reqString(r, l, 'title', lp);
        const kind = 'kind' in l ? l.kind : 'lesson';
        if (kind !== 'lesson' && kind !== 'checkpoint') {
          r.err(join(lp, 'kind'), `muss "lesson" oder "checkpoint" sein, ist ${JSON.stringify(kind)}`);
        }
        if (kind === 'checkpoint') {
          if ('summary' in l) r.warn(join(lp, 'summary'), 'wird bei Checkpoints ignoriert');
          if ('keyPoints' in l) r.warn(join(lp, 'keyPoints'), 'wird bei Checkpoints ignoriert');
          if ('passPercent' in l && !(typeof l.passPercent === 'number' && l.passPercent >= 1 && l.passPercent <= 100)) {
            r.err(join(lp, 'passPercent'), `muss eine Zahl von 1 bis 100 sein, ist ${JSON.stringify(l.passPercent)}`);
          }
        } else {
          mdString(r, ctx, l, 'summary', lp, true);
          if ('passPercent' in l) r.warn(join(lp, 'passPercent'), 'gilt nur für Checkpoints und wird ignoriert');
          if ('keyPoints' in l) {
            const kp = l.keyPoints;
            if (!Array.isArray(kp)) r.err(join(lp, 'keyPoints'), `muss eine Liste sein, ist ${typeName(kp)}`);
            else {
              if (!kp.length) r.warn(join(lp, 'keyPoints'), 'ist leer');
              mdList(r, ctx, kp, join(lp, 'keyPoints'));
            }
          }
        }
        const tasks = reqArray(r, l, 'tasks', lp, 1, null, ['Aufgabe', 'Aufgaben']);
        if (tasks) tasks.forEach((t, ti) => checkTask(r, ctx, t, idx(join(lp, 'tasks'), ti)));
      });
    });
  }
  for (const id of ctx.assetIds) {
    if (!ctx.usedAssets.has(id)) r.warn(P(`assets.${id}`), 'wird nirgends verwendet');
  }
  for (const id of ctx.sourceIds) {
    if (!ctx.usedSources.has(id)) r.warn(P(`sources.${id}`), 'wird nirgends verwendet (Verweis: [Titel](quelle:' + id + '))');
  }
  return r;
}

// ---------------------------------------------------------------- Kartensets (Karteikarten)

function checkDecks(r, ctx, pkg, P) {
  if (!('decks' in pkg)) return;
  const decks = pkg.decks;
  if (!Array.isArray(decks)) return r.err(P('decks'), `muss eine Liste von Kartensets sein, ist ${typeName(decks)}`);
  if (!decks.length && !('units' in pkg)) r.err(P('decks'), 'braucht mindestens 1 Kartenset (oder "units")');
  const deckIds = new Map();
  decks.forEach((d, di) => {
    const dp = idx(P('decks'), di);
    if (!isObj(d)) return r.err(dp, `Kartenset muss ein Objekt sein, ist ${typeName(d)}`);
    checkKnown(r, d, ['id', 'title', 'description', 'labels', 'defaults', 'cards'], dp);
    checkId(r, d.id, join(dp, 'id'), deckIds, 'Kartenset');
    reqString(r, d, 'title', dp);
    optString(r, d, 'description', dp);
    if ('labels' in d) {
      if (!isObj(d.labels)) r.err(join(dp, 'labels'), `muss ein Objekt { "front", "back" } sein, ist ${typeName(d.labels)}`);
      else {
        checkKnown(r, d.labels, ['front', 'back'], join(dp, 'labels'));
        optString(r, d.labels, 'front', join(dp, 'labels'));
        optString(r, d.labels, 'back', join(dp, 'labels'));
      }
    }
    if ('defaults' in d) {
      const fp = join(dp, 'defaults');
      if (!isObj(d.defaults)) r.err(fp, `muss ein Objekt sein, ist ${typeName(d.defaults)}`);
      else {
        checkKnown(r, d.defaults, ['direction', 'mode'], fp);
        if ('direction' in d.defaults && !DECK_DIRECTIONS.includes(d.defaults.direction)) r.err(join(fp, 'direction'), `muss ${DECK_DIRECTIONS.join(', ')} sein, ist ${JSON.stringify(d.defaults.direction)}`);
        if ('mode' in d.defaults && !DECK_MODES.includes(d.defaults.mode)) r.err(join(fp, 'mode'), `muss ${DECK_MODES.join(', ')} sein, ist ${JSON.stringify(d.defaults.mode)}`);
      }
    }
    const cards = reqArray(r, d, 'cards', dp, 1, null, ['Karte', 'Karten']);
    if (!cards) return;
    const cardIds = new Map();
    const fronts = new Map();
    cards.forEach((c, ci) => {
      const cp = idx(join(dp, 'cards'), ci);
      if (!isObj(c)) return r.err(cp, `Karte muss ein Objekt sein, ist ${typeName(c)}`);
      checkKnown(r, c, ['id', 'front', 'back', 'accept', 'note', 'hint'], cp);
      checkId(r, c.id, join(cp, 'id'), cardIds, 'Karten');
      const front = mdString(r, ctx, c, 'front', cp, true);
      mdString(r, ctx, c, 'back', cp, true);
      mdString(r, ctx, c, 'note', cp, false);
      mdString(r, ctx, c, 'hint', cp, false);
      if (typeof front === 'string') {
        const k = normalizeText(front);
        if (fronts.has(k)) r.warn(join(cp, 'front'), `gleiche Vorderseite wie [${fronts.get(k)}]`);
        else fronts.set(k, ci);
      }
      if ('accept' in c) {
        const ap = join(cp, 'accept');
        if (!isObj(c.accept)) r.err(ap, `muss ein Objekt { "front": [...], "back": [...] } sein, ist ${typeName(c.accept)}`);
        else {
          checkKnown(r, c.accept, ['front', 'back'], ap);
          for (const side of ['front', 'back']) {
            if (!(side in c.accept)) continue;
            const list = c.accept[side];
            if (!Array.isArray(list) || !list.length) r.err(join(ap, side), 'muss eine nicht-leere Liste von Texten sein');
            else list.forEach((v, i) => checkString(r, v, idx(join(ap, side), i)));
          }
        }
      }
    });
  });
}

// ---------------------------------------------------------------- Quellen

function checkSources(r, ctx, pkg, P) {
  const sources = pkg.sources;
  if (sources === undefined) return;
  if (!isObj(sources)) {
    r.err(P('sources'), `muss ein Objekt (Quellen-ID → Quelle) sein, ist ${typeName(sources)}`);
    return;
  }
  for (const id of Object.keys(sources)) ctx.sourceIds.add(id);
  for (const [id, src] of Object.entries(sources)) {
    const p = P(`sources.${id}`);
    if (!ASSET_ID.test(id)) r.err(p, `Quellen-ID ${quote(id)} ist ungültig (erlaubt: Buchstaben, Ziffern, - _ .; keine Leerzeichen)`);
    if (!isObj(src)) {
      r.err(p, `muss ein Objekt sein, ist ${typeName(src)}`);
      continue;
    }
    checkKnown(r, src, ['title', 'kind', 'text', 'image', 'marks'], p);
    reqString(r, src, 'title', p);
    if ('kind' in src && !SOURCE_KINDS.includes(src.kind)) {
      r.warn(join(p, 'kind'), `unbekannte Art ${JSON.stringify(src.kind)} – erwartet: ${SOURCE_KINDS.join(', ')}`);
    }
    mdString(r, ctx, src, 'text', p, false);
    if ('image' in src) {
      if (typeof src.image !== 'string') r.err(join(p, 'image'), `muss eine Asset-ID sein, ist ${typeName(src.image)}`);
      else if (!ctx.assetIds.has(src.image)) r.err(join(p, 'image'), `Asset ${quote(src.image)} existiert nicht`);
      else ctx.usedAssets.add(src.image);
    }
    if ('marks' in src) {
      const mp = join(p, 'marks');
      if (!('image' in src)) r.err(mp, 'Markierungen brauchen ein Bild ("image")');
      if (!Array.isArray(src.marks)) r.err(mp, `muss eine Liste von Bereichen { "x", "y", "w", "h" } sein, ist ${typeName(src.marks)}`);
      else src.marks.forEach((m, i) => {
        const ip = idx(mp, i);
        if (!isObj(m)) return r.err(ip, `muss ein Objekt { "x", "y", "w", "h" } sein, ist ${typeName(m)}`);
        checkKnown(r, m, ['x', 'y', 'w', 'h'], ip);
        for (const k of ['x', 'y', 'w', 'h']) {
          const v = m[k];
          if (!(k in m)) r.err(join(ip, k), 'Pflichtfeld fehlt');
          else if (typeof v !== 'number' || v < 0 || v > 100) r.err(join(ip, k), `muss eine Prozentzahl von 0 bis 100 sein, ist ${JSON.stringify(v)}`);
        }
        if ([m.x, m.y, m.w, m.h].every((v) => typeof v === 'number')) {
          if (m.w <= 0 || m.h <= 0) r.err(ip, 'Breite und Höhe müssen größer als 0 sein');
          if (m.x + m.w > 100.5 || m.y + m.h > 100.5) r.err(ip, `Bereich ragt über das Bild hinaus (x + w = ${m.x + m.w}, y + h = ${m.y + m.h})`);
        }
      });
    }
    if (!('text' in src) && !('image' in src)) r.warn(p, 'hat weder "text" noch "image" – es wird nur der Titel angezeigt');
  }
}

function prefixed(r, base) {
  return { err: (p, m) => r.err(join(base, p), m), warn: (p, m) => r.warn(join(base, p), m) };
}

// ---------------------------------------------------------------- Lernstand

function isValidDate(s) {
  if (typeof s !== 'string' || !DATE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
const isValidIso = (s) => typeof s === 'string' && ISO.test(s) && !Number.isNaN(Date.parse(s));

function checkIsoField(r, obj, key, path) {
  const p = join(path, key);
  if (!(key in obj)) r.err(p, 'Pflichtfeld fehlt');
  else if (!isValidIso(obj[key])) r.err(p, `muss ein ISO-Zeitstempel sein (z. B. 2026-11-30T14:05:00.000Z), ist ${JSON.stringify(obj[key])}`);
}

export function validateProgress(prog, pkg, r, path) {
  if (!isObj(prog)) {
    r.err(path, `muss ein Objekt sein, ist ${typeName(prog)}`);
    return;
  }
  checkKnown(r, prog, ['packageId', 'lessons', 'review', 'cards', 'deckPrefs'], path);
  validateCardProgress(prog, pkg, r, path);
  if ('packageId' in prog && isObj(pkg) && prog.packageId !== pkg.id) {
    r.warn(join(path, 'packageId'), `passt nicht zur Paket-ID ${quote(pkg.id)} – wird ignoriert`);
  }
  const lessonIds = new Set();
  const taskIds = new Set();
  if (isObj(pkg) && Array.isArray(pkg.units)) {
    for (const u of pkg.units) {
      for (const l of (isObj(u) && Array.isArray(u.lessons) ? u.lessons : [])) {
        if (!isObj(l)) continue;
        lessonIds.add(l.id);
        for (const t of Array.isArray(l.tasks) ? l.tasks : []) if (isObj(t)) taskIds.add(t.id);
      }
    }
  }
  for (const key of ['lessons', 'review']) {
    const p = join(path, key);
    if (!(key in prog)) {
      r.err(p, 'Pflichtfeld fehlt');
      continue;
    }
    if (!isObj(prog[key])) {
      r.err(p, `muss ein Objekt sein, ist ${typeName(prog[key])}`);
      continue;
    }
    for (const [id, e] of Object.entries(prog[key])) {
      const ep = join(p, id);
      const known = key === 'lessons' ? lessonIds.has(id) : taskIds.has(id);
      if (!known) r.warn(ep, `${key === 'lessons' ? 'Lektion' : 'Aufgabe'} gibt es im Paket nicht – wird ignoriert`);
      if (!isObj(e)) {
        r.err(ep, `muss ein Objekt sein, ist ${typeName(e)}`);
        continue;
      }
      if (key === 'lessons') {
        checkKnown(r, e, ['done', 'stars', 'passed', 'bestPercent', 'updatedAt'], ep);
        if (typeof e.done !== 'boolean') r.err(join(ep, 'done'), 'muss true oder false sein');
        if (!isInt(e.stars) || e.stars < 0 || e.stars > 3) r.err(join(ep, 'stars'), `muss 0–3 sein, ist ${JSON.stringify(e.stars)}`);
        if ('passed' in e && typeof e.passed !== 'boolean') r.err(join(ep, 'passed'), 'muss true oder false sein');
        if ('bestPercent' in e && !(typeof e.bestPercent === 'number' && e.bestPercent >= 0 && e.bestPercent <= 100)) {
          r.err(join(ep, 'bestPercent'), 'muss eine Zahl von 0 bis 100 sein');
        }
      } else {
        checkKnown(r, e, ['box', 'due', 'mastered', 'updatedAt'], ep);
        if (!isInt(e.box) || e.box < 1 || e.box > 5) r.err(join(ep, 'box'), `muss 1–5 sein, ist ${JSON.stringify(e.box)}`);
        if (!isValidDate(e.due)) r.err(join(ep, 'due'), `muss ein Datum JJJJ-MM-TT sein, ist ${JSON.stringify(e.due)}`);
        if ('mastered' in e && typeof e.mastered !== 'boolean') r.err(join(ep, 'mastered'), 'muss true oder false sein');
      }
      checkIsoField(r, e, 'updatedAt', ep);
    }
  }
}

function validateCardProgress(prog, pkg, r, path) {
  const decks = new Map((isObj(pkg) && Array.isArray(pkg.decks) ? pkg.decks : []).filter(isObj).map((d) => [d.id, new Set((Array.isArray(d.cards) ? d.cards : []).filter(isObj).map((c) => c.id))]));
  if ('cards' in prog) {
    const p = join(path, 'cards');
    if (!isObj(prog.cards)) r.err(p, `muss ein Objekt sein, ist ${typeName(prog.cards)}`);
    else for (const [key, e] of Object.entries(prog.cards)) {
      const ep = join(p, key);
      const [deckId, cardId, dir] = key.split('/');
      if (!decks.get(deckId)?.has(cardId) || !['f', 'r'].includes(dir)) r.warn(ep, 'Karte gibt es im Paket nicht – wird ignoriert');
      if (!isObj(e)) {
        r.err(ep, `muss ein Objekt sein, ist ${typeName(e)}`);
        continue;
      }
      checkKnown(r, e, ['due', 'interval', 'ease', 'reps', 'lapses', 'introduced', 'updatedAt'], ep);
      if (!isValidDate(e.due)) r.err(join(ep, 'due'), `muss ein Datum JJJJ-MM-TT sein, ist ${JSON.stringify(e.due)}`);
      if (!(typeof e.interval === 'number' && e.interval >= 0)) r.err(join(ep, 'interval'), 'muss eine Zahl ≥ 0 sein');
      if (!(typeof e.ease === 'number' && e.ease >= 1 && e.ease <= 5)) r.err(join(ep, 'ease'), 'muss eine Zahl von 1 bis 5 sein');
      for (const k of ['reps', 'lapses']) if (k in e && !(isInt(e[k]) && e[k] >= 0)) r.err(join(ep, k), 'muss eine ganze Zahl ≥ 0 sein');
      if ('introduced' in e && !isValidDate(e.introduced)) r.err(join(ep, 'introduced'), 'muss ein Datum JJJJ-MM-TT sein');
      checkIsoField(r, e, 'updatedAt', ep);
    }
  }
  if ('deckPrefs' in prog) {
    const p = join(path, 'deckPrefs');
    if (!isObj(prog.deckPrefs)) r.err(p, `muss ein Objekt sein, ist ${typeName(prog.deckPrefs)}`);
    else for (const [id, e] of Object.entries(prog.deckPrefs)) {
      const ep = join(p, id);
      if (!decks.has(id) && id !== '*') r.warn(ep, 'Kartenset gibt es im Paket nicht – wird ignoriert');
      if (!isObj(e)) {
        r.err(ep, `muss ein Objekt sein, ist ${typeName(e)}`);
        continue;
      }
      checkKnown(r, e, ['direction', 'mode', 'newPerDay', 'updatedAt'], ep);
      if ('direction' in e && !DECK_DIRECTIONS.includes(e.direction)) r.err(join(ep, 'direction'), `muss ${DECK_DIRECTIONS.join(', ')} sein`);
      if ('mode' in e && !DECK_MODES.includes(e.mode)) r.err(join(ep, 'mode'), `muss ${DECK_MODES.join(', ')} sein`);
      if ('newPerDay' in e && !(isInt(e.newPerDay) && e.newPerDay >= 0 && e.newPerDay <= 9999)) r.err(join(ep, 'newPerDay'), 'muss eine ganze Zahl ≥ 0 sein');
      checkIsoField(r, e, 'updatedAt', ep);
    }
  }
}

export function validateStand(obj, opts = {}) {
  const r = new Report();
  if (!isObj(obj)) {
    r.err('', `Die Datei muss ein JSON-Objekt sein, ist ${typeName(obj)}`);
    return r;
  }
  if (obj.format !== 'lernpfad-stand') r.err('format', `muss "lernpfad-stand" sein, ist ${JSON.stringify(obj.format)}`);
  if (!SUPPORTED_STAND_VERSIONS.includes(obj.formatVersion)) {
    r.err('formatVersion', `Version ${JSON.stringify(obj.formatVersion)} wird nicht unterstützt (unterstützt: ${SUPPORTED_STAND_VERSIONS.join(', ')})`);
    return r;
  }
  checkKnown(r, obj, ['format', 'formatVersion', 'exportedAt', 'packages', 'activeDays'], '');
  checkIsoField(r, obj, 'exportedAt', '');
  const pkgs = reqArray(r, obj, 'packages', '', 1, null, ['Paket', 'Pakete']);
  const ids = new Map();
  if (pkgs) {
    pkgs.forEach((entry, i) => {
      const p = idx('packages', i);
      if (!isObj(entry)) {
        r.err(p, `muss ein Objekt { "package": …, "progress": … } sein, ist ${typeName(entry)}`);
        return;
      }
      checkKnown(r, entry, ['package', 'progress'], p);
      if (!('package' in entry)) r.err(join(p, 'package'), 'Pflichtfeld fehlt');
      else {
        validatePackage(entry.package, opts, r, join(p, 'package'));
        const id = entry.package?.id;
        if (typeof id === 'string') {
          if (ids.has(id)) r.err(join(p, 'package.id'), `Paket ${quote(id)} ist doppelt (schon bei ${ids.get(id)})`);
          else ids.set(id, p);
        }
      }
      if (!('progress' in entry)) r.err(join(p, 'progress'), 'Pflichtfeld fehlt');
      else validateProgress(entry.progress, entry.package, r, join(p, 'progress'));
    });
  }
  if (!('activeDays' in obj)) r.err('activeDays', 'Pflichtfeld fehlt');
  else if (!Array.isArray(obj.activeDays)) r.err('activeDays', `muss eine Liste sein, ist ${typeName(obj.activeDays)}`);
  else obj.activeDays.forEach((d, i) => {
    if (!isValidDate(d)) r.err(idx('activeDays', i), `muss ein Datum JJJJ-MM-TT sein, ist ${JSON.stringify(d)}`);
  });
  return r;
}

/** Erkennt den Dateityp und validiert. kind: 'package' | 'stand' | null */
export function validateAny(obj, opts = {}) {
  if (isObj(obj) && obj.format === 'lernpfad-stand') return { kind: 'stand', ...pick(validateStand(obj, opts)) };
  if (isObj(obj) && obj.format === 'lernpfad') return { kind: 'package', ...pick(validatePackage(obj, opts)) };
  const r = new Report();
  if (!isObj(obj)) r.err('', `Die Datei muss ein JSON-Objekt sein, ist ${typeName(obj)}`);
  else r.err('format', `Unbekanntes Format ${JSON.stringify(obj.format)} – erwartet "lernpfad" (Lernpaket) oder "lernpfad-stand" (Lernstand)`);
  return { kind: null, ...pick(r) };
}

const pick = (r) => ({ errors: r.errors, warnings: r.warnings });
