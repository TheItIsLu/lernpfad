// Markdown + KaTeX + Assets, alles durch DOMPurify. Keine Netzwerkzugriffe auf Inhalte.

const { markdownit, katex, DOMPurify } = window;

// ---------------------------------------------------------------- Formeln (markdown-it-Plugin)

const isWs = (c) => c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d;

function mathInline(state, silent) {
  const src = state.src;
  const start = state.pos;
  if (src.charCodeAt(start) !== 0x24 /* $ */) return false;

  // $$…$$ mitten im Text → abgesetzte Formel
  if (src.charCodeAt(start + 1) === 0x24) {
    const end = src.indexOf('$$', start + 2);
    if (end < 0) return false;
    const content = src.slice(start + 2, end);
    if (!content.trim()) return false;
    if (!silent) {
      const t = state.push('math_display_inline', 'math', 0);
      t.content = content;
      t.markup = '$$';
    }
    state.pos = end + 2;
    return true;
  }

  // $…$: öffnendes $ nicht vor Leerraum, schließendes nicht nach Leerraum und nicht vor Ziffer
  if (start + 1 >= state.posMax || isWs(src.charCodeAt(start + 1))) return false;
  let end = start + 1;
  for (;;) {
    end = src.indexOf('$', end);
    if (end < 0 || end >= state.posMax) return false;
    let bs = 0;
    for (let k = end - 1; k > start && src.charCodeAt(k) === 0x5c; k--) bs++;
    if (bs % 2 === 0) break;
    end++;
  }
  if (isWs(src.charCodeAt(end - 1))) return false;
  const after = src.charCodeAt(end + 1);
  if (after >= 0x30 && after <= 0x39) return false;
  if (!silent) {
    const t = state.push('math_inline', 'math', 0);
    t.content = src.slice(start + 1, end);
    t.markup = '$';
  }
  state.pos = end + 1;
  return true;
}

function mathBlock(state, startLine, endLine, silent) {
  let pos = state.bMarks[startLine] + state.tShift[startLine];
  let max = state.eMarks[startLine];
  if (state.sCount[startLine] - state.blkIndent >= 4) return false;
  if (pos + 2 > max || state.src.slice(pos, pos + 2) !== '$$') return false;
  pos += 2;
  let first = state.src.slice(pos, max);
  let last = '';
  let next = startLine;
  let found = false;
  const trimmed = first.trim();
  if (trimmed.length > 2 && trimmed.endsWith('$$')) {
    const inner = trimmed.slice(0, -2);
    if (inner.includes('$$')) return false; // "$$a$$ Text $$b$$" → Inline-Regel
    first = inner;
    found = true;
  } else if (first.includes('$$')) {
    return false; // Text nach dem schließenden $$ → Absatz mit Inline-Formel
  }
  if (!found) {
    for (next = startLine + 1; next < endLine; next++) {
      pos = state.bMarks[next] + state.tShift[next];
      max = state.eMarks[next];
      if (pos < max && state.sCount[next] < state.blkIndent) break;
      const line = state.src.slice(pos, max);
      const i = line.indexOf('$$');
      if (i >= 0) {
        if (line.slice(i + 2).trim()) return false;
        last = line.slice(0, i);
        found = true;
        break;
      }
    }
  }
  if (!found) return false;
  if (silent) return true;
  const middle = next > startLine + 1 ? state.getLines(startLine + 1, next, state.tShift[startLine], true) : '';
  const t = state.push('math_block', 'math', 0);
  t.block = true;
  t.content = [first, middle, last].join('\n').trim();
  t.map = [startLine, next + 1];
  t.markup = '$$';
  state.line = next + 1;
  return true;
}

const mathCache = new Map();
function tex(src, display, env) {
  const key = (display ? 'D' : 'I') + src;
  if (!env?.mathErrors && mathCache.has(key)) return mathCache.get(key);
  let html;
  try {
    html = katex
      .renderToString(src, { displayMode: display, throwOnError: true, strict: 'ignore', trust: false, output: 'htmlAndMathml' })
      // DOMPurify lässt <semantics>/<annotation> nicht zu und würde den TeX-Quelltext als MathML-Text stehen lassen
      .replace(/<annotation\b[^>]*>[\s\S]*?<\/annotation>/g, '')
      .replace(/<\/?semantics>/g, '');
  } catch (e) {
    env?.mathErrors?.push(`Formel-Fehler in ${display ? '$$' : '$'}${src.length > 40 ? src.slice(0, 40) + '…' : src}${display ? '$$' : '$'}: ${String(e.message || e).replace(/^KaTeX parse error: /, '')}`);
    html = `<code class="math-error" title="Formel konnte nicht dargestellt werden">${escapeHtml(src)}</code>`;
  }
  if (mathCache.size > 3000) mathCache.clear();
  mathCache.set(key, html);
  return html;
}

// ---------------------------------------------------------------- Assets

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const assetUrlCache = new WeakMap(); // assets-Objekt -> Map(id -> {url})

// SVG bereinigen: kein script, kein foreignObject, keine on…-Attribute, keine externen hrefs. Ergebnis: wohlgeformtes SVG-XML.
export function sanitizeSvg(svgText) {
  const frag = withMode('svg', () =>
    DOMPurify.sanitize(svgText, {
      USE_PROFILES: { svg: true, svgFilters: true },
      FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'object', 'embed'],
      RETURN_DOM_FRAGMENT: true,
    })
  );
  const svg = frag.querySelector('svg');
  if (!svg) return null;
  // Event-Attribute & externe Verweise (doppelt abgesichert, falls DOMPurify-Konfiguration sich ändert)
  for (const el of [svg, ...svg.querySelectorAll('*')]) {
    for (const attr of [...el.attributes]) {
      const n = attr.name.toLowerCase();
      if (n.startsWith('on')) el.removeAttribute(attr.name);
      else if ((n === 'href' || n === 'xlink:href') && !isSafeSvgHref(attr.value, el)) el.removeAttribute(attr.name);
    }
  }
  // feste Größe aus viewBox ableiten, damit <img> eine Eigengröße hat
  const vb = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  const hasAbs = (a) => /^\s*[\d.]+\s*(px)?\s*$/.test(svg.getAttribute(a) || '');
  if (vb.length === 4 && vb[2] > 0 && vb[3] > 0 && !(hasAbs('width') && hasAbs('height'))) {
    svg.setAttribute('width', String(vb[2]));
    svg.setAttribute('height', String(vb[3]));
  }
  return new XMLSerializer().serializeToString(svg);
}

function isSafeSvgHref(v, el) {
  const val = String(v).trim();
  if (val.startsWith('#')) return true;
  return el.localName === 'image' && /^data:image\/(png|jpeg|webp|gif);base64,/i.test(val);
}

function assetInfo(assets, id) {
  if (!assets || !Object.prototype.hasOwnProperty.call(assets, id)) return null;
  let cache = assetUrlCache.get(assets);
  if (!cache) assetUrlCache.set(assets, (cache = new Map()));
  if (cache.has(id)) return cache.get(id);
  const a = assets[id];
  let url = null;
  let width = null;
  if (a.type === 'svg') {
    const clean = sanitizeSvg(a.data);
    if (clean) {
      url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(clean);
      const w = /^<svg[^>]*?\swidth="([\d.]+)(px)?"/.exec(clean);
      if (w) width = Math.round(Number(w[1]) * 1.5); // Vektorgrafik etwas größer als die Nennbreite zeigen
    }
  } else if (a.type === 'image') {
    url = `data:${a.mime};base64,${String(a.data).replace(/\s+/g, '')}`;
  }
  const info = { url, width, alt: a.alt || '', type: a.type };
  cache.set(id, info);
  return info;
}

/** URL + Alt-Text eines Assets (für Quellen-Ansicht) */
export function assetUrl(pkg, id) {
  return assetInfo(pkg?.assets, id);
}

/** Prüft ein SVG für den Import: Warnungen, falls es nicht wohlgeformt ist oder nach der Bereinigung leer bleibt */
export function svgWarnings(data) {
  const out = [];
  const doc = new DOMParser().parseFromString(data, 'image/svg+xml');
  const perr = doc.querySelector('parsererror');
  if (perr) {
    const msg = (perr.textContent || '').split('\n').find((l) => l.trim()) || '';
    out.push(`SVG ist kein wohlgeformtes XML (Anzeige wird trotzdem versucht): ${msg.trim().slice(0, 140)}`);
  }
  if (!sanitizeSvg(data)) out.push('SVG enthält nach der Bereinigung kein <svg>-Element');
  return out;
}

// ---------------------------------------------------------------- markdown-it

// html: true nur, damit markdown-it rohes HTML als eigene Tokens erkennt – die werden unten verworfen
// („Kein rohes HTML – die App entfernt es“). Der Text zwischen den Tags bleibt erhalten.
const md = markdownit({ html: true, linkify: false, typographer: false, breaks: false });
md.inline.ruler.after('escape', 'math_inline', mathInline);
md.block.ruler.before('fence', 'math_block', mathBlock, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });
md.renderer.rules.math_inline = (tokens, i, o, env) => tex(tokens[i].content, false, env);
md.renderer.rules.math_display_inline = (tokens, i, o, env) => `<span class="math-display">${tex(tokens[i].content, true, env)}</span>`;
md.renderer.rules.math_block = (tokens, i, o, env) => `<div class="math-display">${tex(tokens[i].content, true, env)}</div>\n`;

md.renderer.rules.image = (tokens, i, options, env, self) => {
  const token = tokens[i];
  const src = token.attrGet('src') || '';
  const caption = self.renderInlineAsText(token.children || [], options, env).trim();
  const m = /^asset:(.+)$/.exec(src);
  if (!m) return `<span class="img-missing">[Externes Bild nicht geladen${caption ? `: ${escapeHtml(caption)}` : ''}]</span>`;
  const id = decodeURIComponent(m[1]);
  const info = assetInfo(env?.assets, id);
  if (!info || !info.url) return `<span class="img-missing">[Bild fehlt: ${escapeHtml(id)}]</span>`;
  return (
    `<span class="figure${info.type === 'svg' ? ' figure-svg' : ''}">` +
    `<img src="${info.url}"${info.width ? ` width="${info.width}"` : ''} alt="${escapeHtml(info.alt)}" title="${escapeHtml(info.alt)}" decoding="async">` +
    (caption ? `<span class="figcaption">${escapeHtml(caption)}</span>` : '') +
    `</span>`
  );
};
md.renderer.rules.html_inline = () => '';
md.renderer.rules.html_block = () => '';
md.renderer.rules.table_open = () => '<div class="table-wrap"><table>\n';
md.renderer.rules.table_close = () => '</table></div>\n';
// ---------------------------------------------------------------- ==Markierung==

function markInline(state, silent) {
  const src = state.src;
  const start = state.pos;
  if (src.charCodeAt(start) !== 0x3d || src.charCodeAt(start + 1) !== 0x3d) return false;
  const end = src.indexOf('==', start + 2);
  if (end < 0 || end + 2 > state.posMax) return false;
  const inner = src.slice(start + 2, end);
  if (!inner.trim() || /^\s|\s$/.test(inner)) return false;
  if (!silent) {
    const oldMax = state.posMax;
    state.push('mark_open', 'mark', 1);
    state.pos = start + 2;
    state.posMax = end;
    state.md.inline.tokenize(state);
    state.posMax = oldMax;
    state.push('mark_close', 'mark', -1);
  }
  state.pos = end + 2;
  return true;
}
md.inline.ruler.before('emphasis', 'mark', markInline);

// ---------------------------------------------------------------- Erklär-Gans: > [!gans] …

const GANS = /^\[!gans\][ \t]*\n?/i;
md.core.ruler.after('block', 'gans', (state) => {
  const t = state.tokens;
  for (let i = 0; i < t.length; i++) {
    if (t[i].type !== 'blockquote_open' || t[i + 1]?.type !== 'paragraph_open' || t[i + 2]?.type !== 'inline') continue;
    if (!GANS.test(t[i + 2].content)) continue;
    t[i + 2].content = t[i + 2].content.replace(GANS, '');
    t[i].meta = { gans: true };
    for (let j = i + 1; j < t.length; j++) {
      if (t[j].type === 'blockquote_close' && t[j].level === t[i].level) {
        t[j].meta = { gans: true };
        break;
      }
    }
  }
});
md.renderer.rules.blockquote_open = (tokens, i) =>
  tokens[i].meta?.gans
    ? '<div class="gans-block"><span class="gans-img" aria-hidden="true"></span><div class="gans-bubble md">\n'
    : '<blockquote class="merke">\n';
md.renderer.rules.blockquote_close = (tokens, i) => (tokens[i].meta?.gans ? '</div></div>\n' : '</blockquote>\n');

// ---------------------------------------------------------------- Quellen: [Buch S. 42](quelle:buch-s42)

export const SOURCE_ICONS = { buch: '📖', arbeitsheft: '📒', lernzettel: '📝', mitschrift: '✍️', tafelbild: '🧑‍🏫', folie: '🖥️', sonstiges: '📄' };
const pkgRegistry = new Map(); // Paket-ID → Paket (für Klicks auf Quellen-Chips)
export const registeredPackage = (id) => pkgRegistry.get(id);

const defaultLinkOpen = md.renderer.rules.link_open || ((tokens, i, o, env, self) => self.renderToken(tokens, i, o));
const defaultLinkClose = md.renderer.rules.link_close || ((tokens, i, o, env, self) => self.renderToken(tokens, i, o));
md.renderer.rules.link_open = (tokens, i, o, env, self) => {
  const href = tokens[i].attrGet('href') || '';
  const m = /^quelle:(.+)$/i.exec(href);
  if (!m) return defaultLinkOpen(tokens, i, o, env, self);
  for (let j = i + 1; j < tokens.length; j++) {
    if (tokens[j].type === 'link_close' && tokens[j].level === tokens[i].level) {
      tokens[j].meta = { src: true };
      break;
    }
  }
  const id = decodeURIComponent(m[1]);
  const source = env?.sources?.[id];
  if (!source) return '<span class="src-chip missing" title="Quelle fehlt im Paket">📄 ';
  return `<span class="src-chip" role="button" tabindex="0" data-source="${escapeHtml(id)}" data-pkg="${escapeHtml(env.pkgId || '')}"><span class="src-ico" aria-hidden="true">${SOURCE_ICONS[source.kind] || '📄'}</span>`;
};
md.renderer.rules.link_close = (tokens, i, o, env, self) => (tokens[i].meta?.src ? '</span>' : defaultLinkClose(tokens, i, o, env, self));

// ---------------------------------------------------------------- DOMPurify

let purifyMode = 'md';
function withMode(mode, fn) {
  const prev = purifyMode;
  purifyMode = mode;
  try {
    return fn();
  } finally {
    purifyMode = prev;
  }
}

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (purifyMode !== 'md') return;
  if (node.tagName === 'IMG') {
    const src = node.getAttribute('src') || '';
    if (!/^data:image\/(svg\+xml|png|jpeg|webp);/i.test(src)) node.removeAttribute('src');
  }
  if (node.tagName === 'A') {
    const href = node.getAttribute('href') || '';
    if (/^https?:/i.test(href)) {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    } else node.removeAttribute('href');
  }
});

const PURIFY_MD = { ADD_ATTR: ['target'], FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select'] };

/**
 * Markdown → bereinigtes HTML.
 * opts: { pkg (für Assets + Quellen), assets, inline, gaps (Platzhalter [[n]] in Lücken-Spans umwandeln), env }
 */
export function renderMarkdown(src, { pkg, assets, inline = false, gaps = false, env = {} } = {}) {
  if (pkg?.id) pkgRegistry.set(pkg.id, pkg);
  const e = { assets: assets || pkg?.assets, sources: pkg?.sources, pkgId: pkg?.id, ...env };
  let html = inline ? md.renderInline(String(src ?? ''), e) : md.render(String(src ?? ''), e);
  if (gaps) html = html.replace(/\[\[(\d+)\]\]/g, '<span class="gap-slot" data-gap="$1"></span>');
  return withMode('md', () => DOMPurify.sanitize(html, PURIFY_MD));
}

/** Formel-Fehler in einem Markdown-Text finden (für Import-Warnungen) */
export function mathWarnings(src) {
  const env = { mathErrors: [] };
  md.render(String(src ?? ''), env);
  return env.mathErrors;
}

/** Element mit gerendertem Markdown */
export function mdEl(tag, src, opts = {}) {
  const el = document.createElement(tag);
  el.className = opts.className || '';
  el.innerHTML = renderMarkdown(src, opts);
  return el;
}
