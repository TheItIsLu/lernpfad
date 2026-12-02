// UI-Helfer: DOM, Icons, Overlays (mit Zurück-Taste), Dialoge, Toasts, Bild-Zoom, Zwischenablage

// ---------------------------------------------------------------- DOM

/** h('button.btn.primary', { onclick }, 'Text', child) */
export function h(sel, attrs, ...children) {
  const [tag, ...classes] = sel.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) {
    children.unshift(attrs);
    attrs = null;
  }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'class') el.className += (el.className ? ' ' : '') + v;
    else if (k === 'style' && typeof v === 'object') {
      for (const [prop, val] of Object.entries(v)) {
        if (prop.startsWith('--')) el.style.setProperty(prop, val); // CSS-Variablen gehen nur so
        else el.style[prop] = val;
      }
    }
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------- Icons (eigene, schlichte Linien-Icons)

const P = {
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  more: '<circle cx="12" cy="5" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="1.6" fill="currentColor" stroke="none"/>',
  book: '<path d="M2.5 5h6a3.5 3.5 0 0 1 3.5 3.5V20a2.5 2.5 0 0 0-2.5-2.5h-7zM21.5 5h-6A3.5 3.5 0 0 0 12 8.5V20a2.5 2.5 0 0 1 2.5-2.5h7z"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  flame: '<path fill="currentColor" stroke="none" d="M12.6 2.3c.4 3.1 4.9 5.6 4.9 11a5.5 5.5 0 0 1-11 0c0-2.4 1.1-4.1 2.3-5.4.2 1.7 1 2.9 2.4 3.1-.6-3.1-.1-6 1.4-8.7z"/>',
  star: '<path fill="currentColor" stroke="none" d="M12 2.6l2.9 6 6.5.8-4.8 4.5 1.3 6.5L12 17.2l-5.9 3.2 1.3-6.5-4.8-4.5 6.5-.8z"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  grip: '<g fill="currentColor" stroke="none"><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/></g>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4.5a2.5 2.5 0 0 0 2.6 4.5M17 6h2.5a2.5 2.5 0 0 1-2.6 4.5"/>',
  repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  share: '<path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15"/>',
  reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>',
  paste: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  bulb: '<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2V17h6v-.3c0-.8.4-1.5 1-2A7 7 0 0 0 12 2z"/>',
  info: '<circle cx="12" cy="12" r="9.5"/><path d="M12 11v6M12 7.5v.01"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.01"/>',
  play: '<path fill="currentColor" stroke="none" d="M8 5.5v13a1 1 0 0 0 1.5.9l10.2-6.5a1 1 0 0 0 0-1.7L9.5 4.6A1 1 0 0 0 8 5.5z"/>',
  lesson: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
};

export function icon(name, cls = '') {
  const span = document.createElement('span');
  span.className = `icon ${cls}`.trim();
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${P[name] || ''}</svg>`;
  return span;
}

export function iconButton(name, label, onclick, cls = '') {
  return h('button.icon-btn', { type: 'button', 'aria-label': label, title: label, onclick, class: cls || null }, icon(name));
}

export function stars(n, max = 3, cls = '') {
  const wrap = h('span.stars', { class: cls || null, 'aria-label': `${n} von ${max} Sternen` });
  for (let i = 0; i < max; i++) wrap.append(icon('star', i < n ? 'star on' : 'star off'));
  return wrap;
}

export function progressBar(ratio, cls = '') {
  const bar = h('div.progress', { class: cls || null, role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(ratio * 100)) });
  bar.append(h('div.progress-fill', { style: { width: `${Math.max(0, Math.min(1, ratio)) * 100}%` } }));
  return bar;
}

// ---------------------------------------------------------------- Overlays + Zurück-Taste
// Jedes Overlay legt einen History-Eintrag an; die Android-Zurück-Taste schließt es.

const overlays = [];
const pendingBacks = [];
let popHandler = null;

/** Router registriert hier seinen popstate-Handler (wird aufgerufen, wenn kein Overlay betroffen ist) */
export function onNavigationPop(fn) {
  popHandler = fn;
}

window.addEventListener('popstate', (e) => {
  if (pendingBacks.length) {
    pendingBacks.shift()();
    return;
  }
  const top = overlays[overlays.length - 1];
  if (top) {
    top.dismiss(true);
    return;
  }
  if (e.state && e.state.overlay) return; // vorwärts auf alten Overlay-Eintrag: ignorieren
  popHandler?.(e);
});

/**
 * Overlay registrieren. teardown(value) räumt das DOM ab.
 * Rückgabe: close(value) -> Promise (löst auf, wenn der History-Eintrag entfernt ist)
 */
export function registerOverlay(teardown) {
  history.pushState({ ...(history.state || {}), overlay: true }, '');
  const entry = { closed: false };
  entry.dismiss = (fromPop, value) => {
    if (entry.closed) return Promise.resolve();
    entry.closed = true;
    overlays.splice(overlays.indexOf(entry), 1);
    teardown(value, fromPop);
    if (fromPop) return Promise.resolve();
    return new Promise((res) => {
      pendingBacks.push(res);
      history.back();
    });
  };
  overlays.push(entry);
  return (value) => entry.dismiss(false, value);
}

export const overlayOpen = () => overlays.length > 0;

/** Alle Overlays schließen (z. B. vor einer Navigation) */
export async function closeAllOverlays() {
  while (overlays.length) await overlays[overlays.length - 1].dismiss(false);
}

// ---------------------------------------------------------------- Dialoge

/**
 * Allgemeiner Dialog. actions: [{ label, value, kind: 'primary'|'danger'|'ghost', icon }]
 * Rückgabe: Promise<value> (undefined bei Abbruch/Zurück)
 */
export function dialog({ title, body, actions = [{ label: 'OK', value: true, kind: 'primary' }], sheet = false, className = '', onOpen, dismissible = true }) {
  return new Promise((resolve) => {
    const dlg = h('dialog.dlg', { class: [sheet ? 'sheet' : '', className].filter(Boolean).join(' ') || null });
    const box = h('div.dlg-box');
    if (title) box.append(h('h2.dlg-title', title));
    if (body != null) box.append(body instanceof Node ? body : h('div.dlg-text', String(body)));
    const actionRow = h('div.dlg-actions');
    let closeFn;
    // Erst auflösen, wenn der History-Eintrag des Dialogs wirklich entfernt ist –
    // sonst kollidiert ein direkt danach geöffneter Dialog mit dem noch laufenden history.back().
    const finish = (value) => closeFn(value).then(() => resolve(value));
    for (const a of actions) {
      actionRow.append(
        h(`button.btn.${a.kind || 'ghost'}`, { type: 'button', onclick: () => finish(a.value) }, a.icon ? icon(a.icon) : null, a.label)
      );
    }
    if (actions.length) box.append(actionRow);
    dlg.append(box);
    document.body.append(dlg);
    closeFn = registerOverlay((_value, fromPop) => {
      try {
        dlg.close();
      } catch {}
      dlg.remove();
      if (fromPop) resolve(undefined); // Zurück-Taste = Abbrechen
    });
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      if (dismissible) finish(undefined);
    });
    dlg.addEventListener('click', (e) => {
      if (dismissible && e.target === dlg) finish(undefined);
    });
    dlg.showModal();
    onOpen?.(dlg, finish);
  });
}

export function confirmDialog({ title, text, ok = 'OK', cancel = 'Abbrechen', danger = false }) {
  return dialog({
    title,
    body: text,
    actions: [
      { label: cancel, value: false, kind: 'ghost' },
      { label: ok, value: true, kind: danger ? 'danger' : 'primary' },
    ],
  }).then((v) => v === true);
}

export function infoDialog(title, text) {
  return dialog({ title, body: text, actions: [{ label: 'OK', value: true, kind: 'primary' }] });
}

/** Liste von Fehlern/Warnungen mit Kopieren-Button */
export function issuesDialog({ title, intro, errors = [], warnings = [], copyHeader = '' }) {
  const body = h('div.issues');
  if (intro) body.append(h('p.dlg-text', intro));
  const list = (items, kind, label) => {
    if (!items.length) return;
    body.append(h('h3.issues-head', { class: kind }, icon(kind === 'error' ? 'alert' : 'info'), `${label} (${items.length})`));
    const ul = h('ul.issues-list', { class: kind });
    items.slice(0, 300).forEach((t) => ul.append(h('li', t)));
    if (items.length > 300) ul.append(h('li', `… und ${items.length - 300} weitere`));
    body.append(ul);
  };
  list(errors, 'error', 'Fehler');
  list(warnings, 'warning', 'Warnungen');
  const text = [copyHeader, ...(errors.length ? ['Fehler:', ...errors.map((e) => `- ${e}`)] : []), ...(warnings.length ? ['Warnungen:', ...warnings.map((w) => `- ${w}`)] : [])]
    .filter(Boolean)
    .join('\n');
  return dialog({
    title,
    body,
    className: 'wide',
    actions: [
      { label: 'Kopieren', value: 'copy', kind: 'ghost', icon: 'copy' },
      { label: 'Schließen', value: true, kind: 'primary' },
    ],
  }).then(async (v) => {
    if (v === 'copy') {
      const ok = await copyText(text);
      toast(ok ? 'Liste in die Zwischenablage kopiert' : 'Kopieren nicht möglich');
    }
  });
}

/** Auswahl-Menü als Bottom-Sheet. items: [{ label, icon, value, danger }] */
export function menuSheet(title, items) {
  return new Promise((resolve) => {
    const list = h('div.menu-list');
    let finishRef;
    for (const it of items) {
      list.append(
        h('button.menu-item', { type: 'button', class: it.danger ? 'danger' : null, onclick: () => finishRef(it.value) }, icon(it.icon || 'info'), h('span', it.label))
      );
    }
    dialog({ title, body: list, sheet: true, actions: [], onOpen: (_d, finish) => (finishRef = finish) }).then(resolve);
  });
}

// ---------------------------------------------------------------- Toasts

let toastBox = null;
export function toast(msg, { action, onAction, timeout = 3200, persistent = false, id } = {}) {
  if (!toastBox) {
    toastBox = h('div.toasts', { role: 'status', 'aria-live': 'polite' });
    document.body.append(toastBox);
  }
  if (id) toastBox.querySelector(`[data-id="${id}"]`)?.remove();
  const t = h('div.toast', { dataset: id ? { id } : {} }, h('span', msg));
  const remove = () => {
    t.classList.add('out');
    setTimeout(() => t.remove(), reducedMotion() ? 0 : 200);
  };
  if (action) t.append(h('button.toast-action', { type: 'button', onclick: () => { remove(); onAction?.(); } }, action));
  toastBox.append(t);
  if (!persistent) setTimeout(remove, timeout);
  return remove;
}

// ---------------------------------------------------------------- Zwischenablage

export async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = h('textarea', { style: { position: 'fixed', top: '-1000px', opacity: '0' } });
    ta.value = text;
    (document.querySelector('dialog[open]') || document.body).append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- Bild im Vollbild (Pinch-Zoom, Doppeltipp, Ziehen)

/** Markierte Bereiche (Prozent der Bildgröße) über ein Bild legen */
export function markBoxes(marks = []) {
  return marks.map((m) =>
    h('span.mark-box', { 'aria-hidden': 'true', style: { left: `${m.x}%`, top: `${m.y}%`, width: `${m.w}%`, height: `${m.h}%` } })
  );
}

export function openZoom(src, alt, marks = []) {
  const img = h('img.zoom-img', { src, alt: alt || '', draggable: 'false' });
  const pic = h('div.zoom-pic', img, markBoxes(marks));
  const stage = h('div.zoom-stage', pic);
  const caption = alt ? h('div.zoom-caption', alt) : null;
  const root = h('div.zoom', { role: 'dialog', 'aria-modal': 'true', 'aria-label': alt || 'Bild' }, stage, caption);
  let close;
  root.append(iconButton('x', 'Schließen', () => close()));
  document.body.append(root);
  close = registerOverlay(() => {
    root.remove();
    document.removeEventListener('keydown', onKey);
  });
  const onKey = (e) => e.key === 'Escape' && close();
  document.addEventListener('keydown', onKey);

  let scale = 1, tx = 0, ty = 0;
  const pts = new Map();
  let startDist = 0, startScale = 1, last = null, lastTap = 0, moved = false;
  const apply = () => (pic.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`);
  const clamp = () => {
    scale = Math.min(6, Math.max(1, scale));
    if (scale === 1) tx = ty = 0;
  };
  stage.addEventListener('pointerdown', (e) => {
    stage.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = false;
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      startDist = Math.hypot(a.x - b.x, a.y - b.y);
      startScale = scale;
    }
    last = { x: e.clientX, y: e.clientY };
  });
  stage.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      scale = startScale * (Math.hypot(a.x - b.x, a.y - b.y) / (startDist || 1));
      clamp();
      moved = true;
    } else if (pts.size === 1 && scale > 1 && last) {
      tx += e.clientX - last.x;
      ty += e.clientY - last.y;
      moved = true;
    }
    last = { x: e.clientX, y: e.clientY };
    apply();
  });
  const up = (e) => {
    pts.delete(e.pointerId);
    last = pts.size ? [...pts.values()][0] : null;
    if (e.type === 'pointerup' && !moved && pts.size === 0) {
      const now = Date.now();
      if (now - lastTap < 300) {
        scale = scale > 1 ? 1 : 2.5;
        tx = ty = 0;
        clamp();
        apply();
        lastTap = 0;
      } else lastTap = now;
    }
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    scale *= e.deltaY < 0 ? 1.15 : 1 / 1.15;
    clamp();
    apply();
  }, { passive: false });
  return close;
}

/** Vollbild-Blatt mit Titel und Schließen-Knopf (Zusammenfassung, Quellen) */
export function openSheet({ title, content, label, className = '' }) {
  let close;
  const scroll = h('div.sheet-scroll', content);
  const panel = h(
    'div.summary-sheet',
    { role: 'dialog', 'aria-modal': 'true', 'aria-label': label || title, class: className || null },
    h('header.sheet-head', typeof title === 'string' ? h('h2', title) : title, iconButton('x', 'Schließen', () => close())),
    scroll
  );
  const onKey = (e) => e.key === 'Escape' && close();
  document.body.append(panel);
  document.addEventListener('keydown', onKey);
  close = registerOverlay(() => {
    panel.remove();
    document.removeEventListener('keydown', onKey);
  });
  panel.querySelector('.sheet-head .icon-btn').focus();
  return { panel, scroll, close };
}

/** Klick auf Grafiken in Inhalten → Vollbild (nicht in Antwort-Buttons) */
export function enableFigureZoom(root = document) {
  root.addEventListener('click', (e) => {
    const img = e.target.closest?.('.figure img');
    if (!img || img.closest('.no-zoom, button, .option, .chip, .match-btn, .order-item')) return;
    e.preventDefault();
    openZoom(img.src, img.alt);
  });
}

/** Kleine FLIP-Animation für Umordnungen */
export function flip(container, mutate) {
  if (reducedMotion()) return mutate();
  const kids = [...container.children];
  const before = new Map(kids.map((k) => [k, k.getBoundingClientRect().top]));
  mutate();
  for (const k of container.children) {
    const b = before.get(k);
    if (b == null || k.classList.contains('dragging')) continue;
    const d = b - k.getBoundingClientRect().top;
    if (!d) continue;
    k.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
  }
}
