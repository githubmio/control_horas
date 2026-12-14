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

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(console.warn));
}

render();
