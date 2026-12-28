// Funciona sem internet: tenta a rede por pouco tempo e usa a cópia guardada.
const CACHE = 'quebra-cabeca-v5';
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'js/app.js', 'js/puzzle.js', 'js/art.js', 'js/game.js', 'js/sound.js', 'js/store.js', 'js/backup.js', 'kit/transicoes.css', 'kit/transicoes.js', 'kit/melodia.js', 'kit/madeira.js', ...['montar', 'abrir', 'voltar', 'peca-0', 'peca-1', 'peca-2', 'peca-3', 'peca-4'].map((n) => `sons/${n}.wav`), 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('quebra-cabeca-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), saved = await cache.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(async (r) => { if (r.ok) await cache.put(e.request, r.clone()); return r; });
    if (!saved) return net;
    net.catch(() => {});
    return Promise.race([net.then((r) => (r.ok ? r : saved), () => saved), new Promise((ok) => setTimeout(() => ok(saved), 2500))]);
  })());
});
