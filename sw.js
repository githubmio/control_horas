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

const CACHE_VERSION = 'horas-v6';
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

// Red primero. Si la red tarda más de NETWORK_TIMEOUT_MS y hay copia guardada, se usa la copia;
// si no hay copia, se sigue esperando a la red (antes fallaba y la app se quedaba en blanco).
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  // La comprobación de versión y el diagnóstico van siempre directos al servidor.
  if (url.searchParams.has('check')) return;
  event.respondWith((async () => {
    // 'no-cache' obliga a comprobar con el servidor si el archivo ha cambiado.
    const net = fetch(request, { cache: 'no-cache' }).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE_VERSION).then((c) => c.put(request, copy)); }
      return res;
    });
    net.catch(() => {});
    const cached = () => caches.match(request, { ignoreSearch: true });
    const fallback = async () => (await cached())
      || (request.mode === 'navigate' ? await caches.match('./index.html') : null);
    try {
      const first = await Promise.race([net, new Promise((r) => setTimeout(() => r('timeout'), NETWORK_TIMEOUT_MS))]);
      if (first === 'timeout') return (await fallback()) || await net;
      if (first.ok) return first;
      return (await fallback()) || first; // p. ej. 404: la copia si la hay; si no, el error real
    } catch {
      return (await fallback()) || Response.error();
    }
  })());
});
