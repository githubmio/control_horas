// Punto de entrada: enrutado por hash, botón flotante, versión, actualizaciones,
// sincronización en la nube y registro del service worker.

import { store } from './store.js';
import { renderSummary } from './views/summary.js';
import { renderHouses } from './views/houses.js';
import { renderSettings } from './views/settings.js';
import { openEntryForm } from './ui/entryForm.js';
import { confirmSheet } from './ui/sheet.js';
import { toast } from './ui/toast.js';
import { esc } from './utils.js';
import { APP_VERSION, startUpdateChecks, versionLabel } from './updater.js';
import {
  initCloud, onStatus, syncState, syncText, stopViewing, startViewing, viewingText,
  parseCode, formatCode, isConfigured, getBackup,
} from './cloud.js';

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
  updateChrome();
}

// ---------- Cabecera: versión, estado de sincronización y modo lectura ----------
const verEl = document.getElementById('ver');
const dotEl = document.getElementById('sync-dot');
const viewbar = document.getElementById('viewbar');
verEl.textContent = versionLabel();
document.getElementById('meta').title = `Versión ${APP_VERSION}`;

function updateChrome() {
  const v = store.viewing();
  document.body.classList.toggle('readonly', !!v);

  viewbar.hidden = !v;
  if (v) {
    viewbar.innerHTML = `
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>
      <div class="grow">
        <p class="viewbar-title">Viendo a ${esc(v.name || formatCode(v.code))}</p>
        <p class="viewbar-sub ${v.status === 'gone' ? 'danger-text' : ''}">${esc(viewingText(v))} · solo lectura</p>
      </div>
      <button type="button" class="viewbar-btn" data-exit-view>Salir</button>`;
  }

  const st = v ? 'off' : syncState();
  dotEl.hidden = st === 'off';
  dotEl.className = `sync-dot ${st}`;
  dotEl.title = syncText();
  document.querySelectorAll('[data-sync-status]').forEach((el) => {
    el.textContent = syncText();
    el.className = `sub sync-${st}`;
  });
}

viewbar.addEventListener('click', (e) => {
  if (!e.target.closest('[data-exit-view]')) return;
  stopViewing();
  toast('Has vuelto a tus datos');
});

window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
store.subscribe(render);
onStatus(updateChrome);
// Re-pinta la vista si cambia el estado de la copia en la nube (clave creada / guardada),
// salvo que se esté escribiendo en un campo de Ajustes.
let backupSig = '';
onStatus(() => {
  const b = getBackup();
  const sig = `${b?.key || ''}|${b?.saved ? 1 : 0}`;
  if (sig === backupSig) return;
  const first = !backupSig;
  backupSig = sig;
  if (!first) renderWhenIdle();
});
let idleWait = null;
function renderWhenIdle() {
  clearTimeout(idleWait);
  const busy = document.getElementById('sheet-root').children.length
    || (currentRoute() === 'ajustes' && document.activeElement?.matches?.('input[type="text"], textarea'));
  if (busy) { idleWait = setTimeout(renderWhenIdle, 500); return; }
  render();
}
window.addEventListener('horas:chrome', updateChrome);
setInterval(updateChrome, 30 * 1000); // refresca "hace X min"

document.getElementById('fab').addEventListener('click', () => openEntryForm());

initCloud();

// Atajo desde el icono instalado (manifest shortcuts) o URL ?nuevo
const params = new URLSearchParams(location.search);
if (params.has('nuevo')) setTimeout(() => openEntryForm(), 50);

// Enlace compartido: ?ver=ABCDE-FGHJK
if (params.has('ver')) {
  const code = parseCode(params.get('ver'));
  history.replaceState(null, '', location.pathname + (location.hash || '#/resumen'));
  if (code && store.viewing()?.code !== code) {
    setTimeout(async () => {
      if (!isConfigured()) { toast('Esta app no tiene configurada la opción de compartir'); return; }
      const ok = await confirmSheet({
        title: 'Ver datos compartidos',
        message: `Vas a ver los datos del código ${formatCode(code)} en modo solo lectura. Tus propios datos no se tocan.`,
        confirmText: 'Ver datos',
      });
      if (!ok) return;
      try {
        await startViewing(code);
        location.hash = '#/resumen';
        toast('Viendo datos compartidos');
      } catch (err) { toast(err.message); }
    }, 300);
  }
}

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
const typing = () => document.activeElement?.matches?.('input[type="text"], textarea');

function reloadWhenIdle() {
  if (!sheetOpen() && !typing()) { location.reload(); return; }
  // Hay un formulario abierto: esperamos a que se cierre para no perder lo escrito.
  const wait = setInterval(() => {
    if (!sheetOpen() && !typing()) { clearInterval(wait); location.reload(); }
  }, 1000);
}

let swReg = null;

startUpdateChecks({
  notify: (msg) => toast(msg),
  reload: reloadWhenIdle,
  // Antes de recargar, que el service worker también se renueve.
  beforeReload: async () => { await swReg?.update?.(); },
});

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
      swReg = reg || null;
      let hiddenAt = 0;
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) { hiddenAt = Date.now(); return; }
        reg?.update?.().catch(() => {});
        // Respaldo por si se publicó sin cambiar el número de versión: si estuvo
        // más de 30 min en segundo plano, recargamos para coger los archivos nuevos.
        if (hiddenAt && Date.now() - hiddenAt > 30 * 60 * 1000 && navigator.onLine) reloadWhenIdle();
      });
    }).catch(console.warn);
  });
}

render();
window.__horasOK = true; // la app ha arrancado (ver index.html)
