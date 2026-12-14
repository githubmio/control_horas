// Punto de entrada: enrutado por hash, botón flotante y registro del service worker.

import { store } from './store.js';
import { renderSummary } from './views/summary.js';
import { renderHouses } from './views/houses.js';
import { renderSettings } from './views/settings.js';
import { openEntryForm } from './ui/entryForm.js';

const routes = {
  resumen: { title: 'Resumen', render: renderSummary },
  casas: { title: 'Casas', render: renderHouses },
  ajustes: { title: 'Ajustes', render: renderSettings },
};

const view = document.getElementById('view');
const title = document.getElementById('title');

const currentRoute = () => {
  const r = location.hash.replace(/^#\/?/, '');
  return routes[r] ? r : 'resumen';
};

function render() {
  const r = currentRoute();
  title.textContent = routes[r].title;
  document.querySelectorAll('.tab').forEach((t) => {
    const on = t.dataset.route === r;
    t.classList.toggle('active', on);
    if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  });
  routes[r].render(view);
}

window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
store.subscribe(render);

document.getElementById('fab').addEventListener('click', () => openEntryForm());

// Atajo desde el icono instalado (manifest shortcuts) o URL ?nuevo
if (new URLSearchParams(location.search).has('nuevo')) setTimeout(() => openEntryForm(), 50);

// Pide al navegador que no borre los datos locales bajo presión de espacio.
navigator.storage?.persist?.().catch(() => {});

// Instalación (Android/Chrome): guardamos el evento para el botón de Ajustes.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.__installPrompt = e;
  if (currentRoute() === 'ajustes') render();
});

// ---------- Actualizaciones automáticas ----------
// Los datos (localStorage) no se tocan al actualizar: solo cambia el código.
const sheetOpen = () => document.getElementById('sheet-root').children.length > 0;

function reloadWhenIdle() {
  if (!sheetOpen()) { location.reload(); return; }
  // Hay un formulario abierto: esperamos a que se cierre para no perder lo escrito.
  const obs = new MutationObserver(() => {
    if (!sheetOpen()) { obs.disconnect(); location.reload(); }
  });
  obs.observe(document.getElementById('sheet-root'), { childList: true });
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;

  // Si se publica un sw.js nuevo, toma el control y recargamos una vez.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return; // primera instalación: no hace falta
    reloading = true;
    reloadWhenIdle();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      // Al volver a la app tras un rato en segundo plano, buscamos versión nueva.
      let hiddenAt = 0;
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) { hiddenAt = Date.now(); return; }
        reg.update().catch(() => {});
        // En el móvil la app puede seguir "viva" horas: si estuvo en segundo plano
        // más de 30 min, recargamos para coger los archivos nuevos del servidor.
        if (hiddenAt && Date.now() - hiddenAt > 30 * 60 * 1000 && navigator.onLine) reloadWhenIdle();
      });
    }).catch(console.warn);
  });
}

render();
