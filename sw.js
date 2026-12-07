// Service Worker: cached alle App-Dateien versioniert → App läuft komplett offline.
// Update-Ablauf: neue Version installiert sich im Hintergrund und wartet; die App zeigt
// „Neue Version verfügbar – Neu laden“. Erst nach dem Tippen übernimmt sie (SKIP_WAITING).
importScripts('./version.js');

const CACHE = 'lernpfad-' + self.LERNPFAD_VERSION;

const FILES = [
  './index.html',
  './styles.css',
  './version.js',
  './manifest.webmanifest',
  './beispiel.lernpfad.json',
  './beispiel-vokabeln.lernpfad.json',
  './icons/icon.svg',
  './icons/gans.svg',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './js/boot.js',
  './js/app.js',
  './js/check.js',
  './js/cards.js',
  './js/cardsession.js',
  './js/db.js',
  './js/gans3d.js',
  './js/importer.js',
  './js/progress.js',
  './js/render.js',
  './js/review.js',
  './js/session.js',
  './js/store.js',
  './js/transfer.js',
  './js/ui.js',
  './js/validate.js',
  './js/screens/library.js',
  './js/screens/deck.js',
  './js/screens/lesson.js',
  './js/screens/path.js',
  './js/screens/result.js',
  './js/screens/settings.js',
  './js/screens/sources.js',
  './js/screens/summary.js',
  './js/tasks/index.js',
  './js/tasks/choice.js',
  './js/tasks/single.js',
  './js/tasks/multi.js',
  './js/tasks/truefalse.js',
  './js/tasks/cloze.js',
  './js/tasks/input.js',
  './js/tasks/order.js',
  './js/tasks/match.js',
  './js/tasks/flashcard.js',
  './vendor/markdown-it.min.js',
  './vendor/purify.min.js',
  './vendor/three.module.min.js',
  './vendor/katex/katex.min.js',
  './vendor/katex/katex.min.css',
  './vendor/katex/fonts/KaTeX_AMS-Regular.woff2',
  './vendor/katex/fonts/KaTeX_Caligraphic-Bold.woff2',
  './vendor/katex/fonts/KaTeX_Caligraphic-Regular.woff2',
  './vendor/katex/fonts/KaTeX_Fraktur-Bold.woff2',
  './vendor/katex/fonts/KaTeX_Fraktur-Regular.woff2',
  './vendor/katex/fonts/KaTeX_Main-Bold.woff2',
  './vendor/katex/fonts/KaTeX_Main-BoldItalic.woff2',
  './vendor/katex/fonts/KaTeX_Main-Italic.woff2',
  './vendor/katex/fonts/KaTeX_Main-Regular.woff2',
  './vendor/katex/fonts/KaTeX_Math-BoldItalic.woff2',
  './vendor/katex/fonts/KaTeX_Math-Italic.woff2',
  './vendor/katex/fonts/KaTeX_SansSerif-Bold.woff2',
  './vendor/katex/fonts/KaTeX_SansSerif-Italic.woff2',
  './vendor/katex/fonts/KaTeX_SansSerif-Regular.woff2',
  './vendor/katex/fonts/KaTeX_Script-Regular.woff2',
  './vendor/katex/fonts/KaTeX_Size1-Regular.woff2',
  './vendor/katex/fonts/KaTeX_Size2-Regular.woff2',
  './vendor/katex/fonts/KaTeX_Size3-Regular.woff2',
  './vendor/katex/fonts/KaTeX_Size4-Regular.woff2',
  './vendor/katex/fonts/KaTeX_Typewriter-Regular.woff2',
];

self.addEventListener('install', (event) => {
  // cache: 'reload' umgeht den HTTP-Cache (GitHub Pages cached Dateien ~10 Minuten)
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((u) => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('lernpfad-') && key !== CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(caches.match('./index.html', { cacheName: CACHE }).then((r) => r || fetch(req)));
    return;
  }
  event.respondWith(caches.match(req, { cacheName: CACHE, ignoreSearch: true }).then((r) => r || fetch(req)));
});
