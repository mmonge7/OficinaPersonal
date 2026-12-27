// Guarda la app para que abra al instante y sin conexión. Los datos no pasan por aquí.
// Cambia VERSION en cada publicación para que los dispositivos descarguen la nueva.
const VERSION = 'oficina-v13';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/main.js', 'js/store.js', 'js/rooms.js', 'js/muebles.js', 'js/hoy.js', 'js/casa.js', 'js/dieta.js', 'js/agenda.js', 'vendor/ical.min.js', 'js/gym.js', 'js/medidas.js', 'js/extras.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // no-cache: pregunta siempre a GitHub Pages si hay versión nueva (si no, el navegador reutiliza la suya 10 minutos)
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
});
