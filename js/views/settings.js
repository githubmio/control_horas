// Vista Ajustes: moneda, copia de seguridad, restauración y borrado.

import { store } from '../store.js';
import { confirmSheet } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { todayISO, shareOrDownload } from '../utils.js';

const CURRENCIES = [
  ['EUR', 'Euro (€)'], ['USD', 'Dólar estadounidense ($)'], ['GBP', 'Libra (£)'],
  ['MXN', 'Peso mexicano ($)'], ['ARS', 'Peso argentino ($)'], ['COP', 'Peso colombiano ($)'],
  ['CLP', 'Peso chileno ($)'],
];

export function renderSettings(el) {
  const s = store.get();
  const canInstall = !!window.__installPrompt;

  el.innerHTML = `
    <section class="card form-card">
      <div class="field">
        <label for="currency">Moneda</label>
        <select id="currency">
          ${CURRENCIES.map(([c, l]) => `<option value="${c}" ${c === s.settings.currency ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
      </div>
    </section>

    <div class="section-head"><h2>Tus datos</h2></div>
    <section class="card list">
      <div class="setting-row">
        <div class="grow">
          <p class="title">Datos guardados en este dispositivo</p>
          <p class="sub">${s.houses.length} casas · ${s.entries.length} jornadas</p>
        </div>
      </div>
      <button class="setting-row" data-action="backup">
        <div class="grow">
          <p class="title">Exportar copia de seguridad</p>
          <p class="sub">Archivo .json con todas tus casas y jornadas</p>
        </div>
        <span class="chev">›</span>
      </button>
      <label class="setting-row">
        <div class="grow">
          <p class="title">Restaurar copia</p>
          <p class="sub">Sustituye los datos actuales por los del archivo</p>
        </div>
        <span class="chev">›</span>
        <input type="file" accept="application/json,.json" data-action="restore" hidden>
      </label>
      <button class="setting-row" data-action="reset">
        <div class="grow">
          <p class="title danger-text">Borrar todos los datos</p>
          <p class="sub">No se puede deshacer</p>
        </div>
      </button>
    </section>

    ${canInstall ? `
      <button class="btn btn-secondary block" data-action="install">Instalar en la pantalla de inicio</button>` : ''}

    <p class="footnote">
      Tus datos no salen del dispositivo. Haz una copia de seguridad de vez en cuando:
      si borras los datos del navegador o cambias de móvil, la copia es la forma de recuperarlos.
    </p>
  `;

  el.querySelector('#currency').onchange = (e) => {
    store.setSetting('currency', e.target.value);
    toast('Moneda actualizada');
  };

  el.onclick = async (ev) => {
    const t = ev.target.closest('[data-action]');
    if (!t) return;
    const a = t.dataset.action;
    if (a === 'backup') {
      await shareOrDownload(`horas-copia-${todayISO()}.json`, store.exportJSON(), 'application/json');
    } else if (a === 'reset') {
      const ok = await confirmSheet({
        title: 'Borrar todo',
        message: 'Se eliminarán todas las casas y jornadas de este dispositivo. ¿Quieres continuar?',
        confirmText: 'Borrar todo', danger: true,
      });
      if (ok) { store.reset(); toast('Datos borrados'); }
    } else if (a === 'install') {
      const p = window.__installPrompt;
      if (!p) return;
      p.prompt();
      await p.userChoice;
      window.__installPrompt = null;
      renderSettings(el);
    }
  };

  el.querySelector('[data-action="restore"]').onchange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const ok = await confirmSheet({
      title: 'Restaurar copia',
      message: `Los datos actuales se sustituirán por los de "${file.name}".`,
      confirmText: 'Restaurar', danger: true,
    });
    if (!ok) return;
    try {
      const r = store.importJSON(await file.text());
      toast(`Copia restaurada: ${r.houses} casas, ${r.entries} jornadas`);
    } catch (err) {
      toast(err.message || 'No se pudo leer el archivo');
    }
  };
}
