// Service worker con actualización automática.
//
// Estrategia "network-first": con conexión, siempre pide al servidor la última
// versión de cada archivo (y la guarda en caché). Sin conexión o si la red tarda
// demasiado, usa la copia guardada. Así, al subir archivos nuevos al hosting,
// la app se actualiza sola la próxima vez que se abre: no hace falta tocar nada aquí.
//
// js/vendor/firebase.js no se precarga: solo se descarga (y se guarda) si se usa Compartir.
//
// CACHE_VERSION solo sirve para limpiar cachés antiguas si algún día cambias
// la estructura de archivos; no es necesario subirla en cada cambio.

const CACHE_VERSION = 'horas-v5';
const NETWORK_TIMEOUT_MS = 3000;

const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/app.js',
  './js/store.js',
  './js/utils.js',
  './js/version.js',
  './js/updater.js',
  './js/cloud.js',
  './js/firebase-config.js',
  './js/ui/sheet.js',
  './js/ui/toast.js',
  './js/ui/entryForm.js',
  './js/ui/houseForm.js',
  './js/ui/paySheet.js',
  './js/views/summary.js',
  './js/views/houses.js',
  './js/views/settings.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) =>
      // cache: 'reload' evita que se guarde una copia vieja de la caché HTTP del navegador.
      Promise.all(ASSETS.map((url) =>
        fetch(new Request(url, { cache: 'reload' })).then((res) => res.ok && cache.put(url, res))
      ))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function fromNetwork(request) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), NETWORK_TIMEOUT_MS);
    // 'no-cache' obliga a comprobar con el servidor si el archivo ha cambiado.
    fetch(request, { cache: 'no-cache' }).then((res) => {
      clearTimeout(timer);
      if (!res.ok) return reject(new Error(String(res.status)));
      const copy = res.clone();
      caches.open(CACHE_VERSION).then((c) => c.put(request, copy));
      resolve(res);
    }, (err) => { clearTimeout(timer); reject(err); });
  });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  // La comprobación de versión va siempre directa al servidor, sin caché.
  if (url.searchParams.has('check')) return;
  event.respondWith(
    fromNetwork(request).catch(() =>
      caches.match(request, { ignoreSearch: true }).then((cached) =>
        cached || (request.mode === 'navigate' ? caches.match('./index.html') : Response.error())
      )
    )
  );
});
