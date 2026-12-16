// Cache léger pour que le jeu s'ouvre vite (le réseau reste nécessaire pour relier les téléphones)
const CACHE = 'le2ny-party-v6';
const FILES = ['./', 'index.html', 'manette.html', 'css/host.css', 'css/manette.css', 'js/host.js', 'js/manette.js', 'js/shared.js',
  'js/avatar.js', 'js/world.js', 'js/bowling.js', 'js/audio.js', 'js/tennis.js', 'lib/three.module.js', 'lib/cannon-es.js', 'lib/peerjs.min.js',
  'lib/qrcode.js', 'icons/icon-192.png', 'memes/1.jpg', 'memes/2.jpg', 'memes/3.jpg', 'memes/4.jpg', 'memes/5.jpg', 'memes/6.jpg', 'memes/7.jpg', 'memes/8.jpg', 'memes/9.jpg', 'memes/10.jpg', 'icons/icon-512.png', 'manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
// Réseau d'abord (pour avoir les mises à jour), cache en secours
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => {
    const copy = r.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy));
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
