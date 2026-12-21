// Vista Ajustes: moneda, compartir con código, ver datos de otra persona,
// copia de seguridad, versión y borrado.

import { store } from '../store.js';
import { confirmSheet } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { todayISO, shareOrDownload, esc } from '../utils.js';
import { APP_VERSION, formatBuild, checkForUpdate } from '../updater.js';
import {
  isConfigured, getShare, startSharing, stopSharing, changeCode, setShareName, syncNow,
  formatCode, shareLink, startViewing, stopViewing, viewingText,
} from '../cloud.js';

const CURRENCIES = [
  ['EUR', 'Euro (€)'], ['USD', 'Dólar estadounidense ($)'], ['GBP', 'Libra (£)'],
  ['MXN', 'Peso mexicano ($)'], ['ARS', 'Peso argentino ($)'], ['COP', 'Peso colombiano ($)'],
  ['CLP', 'Peso chileno ($)'],
];

const EYE = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';

function versionBlock() {
  return `
    <div class="section-head"><h2>Aplicación</h2></div>
    <section class="card list">
      <div class="setting-row">
        <div class="grow">
          <p class="title">Versión ${esc(APP_VERSION)}</p>
          <p class="sub">Publicada el ${esc(formatBuild())}</p>
        </div>
        <button class="btn btn-ghost btn-sm" data-action="check-update">Comprobar</button>
      </div>
    </section>`;
}

function shareBlock() {
  if (!isConfigured()) {
    return `
      <div class="section-head"><h2>Compartir</h2></div>
      <section class="card form-card">
        <p class="title">Compartir con un código</p>
        <p class="sub" style="margin-top:4px">Para que otra persona vea tus datos hace falta conectar la app a Firebase
          (gratis). Las instrucciones están en el README, apartado "Compartir con un código".</p>
      </section>`;
  }

  const sh = getShare();
  if (!sh?.code) {
    return `
      <div class="section-head"><h2>Compartir</h2></div>
      <section class="card form-card form">
        <div>
          <p class="title">Compartir con un código</p>
          <p class="sub" style="margin-top:4px">Se crea un código que puedes dar a otra persona para que vea tus casas y jornadas
            (sin poder cambiarlas). Cada cambio que hagas se envía solo.</p>
        </div>
        <div class="field">
          <label for="share-name">Tu nombre <span class="optional">(lo verá quien tenga el código)</span></label>
          <input type="text" id="share-name" maxlength="40" autocomplete="name" placeholder="Por ejemplo, Rebeca">
        </div>
        <button class="btn btn-primary block" data-action="share-start">Activar y crear código</button>
      </section>`;
  }

  return `
    <div class="section-head"><h2>Compartir</h2></div>
    <section class="card share-card">
      <p class="eyebrow">Tu código</p>
      <p class="share-code" aria-label="Código ${esc(formatCode(sh.code))}">${esc(formatCode(sh.code))}</p>
      <p data-sync-status class="sub"></p>
      <div class="actions">
        <button class="btn btn-primary grow" data-action="share-link">Enviar enlace</button>
        <button class="btn btn-ghost grow" data-action="share-copy">Copiar código</button>
      </div>
    </section>
    <section class="card list">
      <div class="setting-row">
        <div class="grow field">
          <label for="share-name">Nombre que ven los demás</label>
          <input type="text" id="share-name" maxlength="40" value="${esc(sh.name || '')}" placeholder="Sin nombre">
        </div>
      </div>
      <button class="setting-row" data-action="share-sync">
        <div class="grow"><p class="title">Sincronizar ahora</p><p class="sub">Normalmente no hace falta: se envía solo</p></div>
        <span class="chev">›</span>
      </button>
      <button class="setting-row" data-action="share-new">
        <div class="grow"><p class="title">Cambiar código</p><p class="sub">El código actual dejará de funcionar</p></div>
        <span class="chev">›</span>
      </button>
      <button class="setting-row" data-action="share-stop">
        <div class="grow"><p class="title danger-text">Dejar de compartir</p><p class="sub">Borra la copia de la nube</p></div>
      </button>
    </section>`;
}

function viewOtherBlock() {
  if (!isConfigured()) return '';
  return `
    <div class="section-head"><h2>Ver datos de otra persona</h2></div>
    <section class="card form-card">
      <form class="code-form" data-form="view">
        <input type="text" id="view-code" placeholder="ABCDE-FGHJK" autocomplete="off" autocapitalize="characters"
          spellcheck="false" maxlength="40" aria-label="Código compartido">
        <button class="btn btn-secondary" type="submit">Ver</button>
      </form>
      <p class="hint" style="margin-top:8px">Solo lectura. Tus datos no se tocan y puedes volver a ellos cuando quieras.</p>
    </section>`;
}

function viewingBlock(v) {
  return `
    <section class="card share-card viewing-card">
      <div class="viewing-head">${EYE}<p class="title">Estás viendo los datos de ${esc(v.name || 'otra persona')}</p></div>
      <p class="sub">Código ${esc(formatCode(v.code))} · solo lectura</p>
      <p class="sub ${v.status === 'gone' ? 'danger-text' : ''}">${esc(viewingText(v))}</p>
      <button class="btn btn-primary block" data-action="exit-view" style="margin-top:14px">Volver a mis datos</button>
    </section>`;
}

export function renderSettings(el) {
  const v = store.viewing();

  if (v) {
    el.innerHTML = viewingBlock(v) + versionBlock();
    el.onclick = (ev) => {
      const a = ev.target.closest('[data-action]')?.dataset.action;
      if (a === 'exit-view') { stopViewing(); toast('Has vuelto a tus datos'); }
      else if (a === 'check-update') manualUpdate();
    };
    return;
  }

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

    ${shareBlock()}
    ${viewOtherBlock()}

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

    ${versionBlock()}

    ${canInstall ? `
      <button class="btn btn-secondary block" data-action="install">Instalar en la pantalla de inicio</button>` : ''}

    <p class="footnote">
      ${getShare()?.code
        ? 'Tus datos se guardan en este dispositivo y, mientras compartes, también una copia en la nube que solo puede ver quien tenga tu código.'
        : 'Tus datos no salen del dispositivo.'}
      Haz una copia de seguridad de vez en cuando:
      si borras los datos del navegador o cambias de móvil, la copia es la forma de recuperarlos.
    </p>
  `;

  // Rellena el texto de estado de la sincronización
  window.dispatchEvent(new Event('horas:chrome'));

  el.querySelector('#currency').onchange = (e) => {
    store.setSetting('currency', e.target.value);
    toast('Moneda actualizada');
  };

  const nameInput = el.querySelector('#share-name');
  if (nameInput && getShare()?.code) {
    nameInput.onchange = () => { setShareName(nameInput.value); toast('Nombre actualizado'); };
  }

  const viewForm = el.querySelector('[data-form="view"]');
  if (viewForm) {
    viewForm.onsubmit = async (e) => {
      e.preventDefault();
      const btn = viewForm.querySelector('button');
      btn.disabled = true;
      try {
        await startViewing(viewForm.querySelector('#view-code').value);
        location.hash = '#/resumen';
        toast('Viendo datos compartidos');
      } catch (err) {
        toast(err.message);
        btn.disabled = false;
      }
    };
  }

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
    } else if (a === 'check-update') {
      manualUpdate();
    } else if (a === 'share-start') {
      await busy(t, async () => {
        await startSharing(el.querySelector('#share-name')?.value || '');
        toast('Código creado. Ya puedes enviarlo.');
      });
      renderSettings(el);
    } else if (a === 'share-link') {
      const sh = getShare();
      const url = shareLink(sh.code);
      const text = `Datos de horas${sh.name ? ` de ${sh.name}` : ''}. Código: ${formatCode(sh.code)}`;
      try {
        if (navigator.share) await navigator.share({ title: 'Horas', text, url });
        else { await copy(`${text}\n${url}`); toast('Enlace copiado'); }
      } catch (e) {
        if (e?.name !== 'AbortError') { await copy(`${text}\n${url}`); toast('Enlace copiado'); }
      }
    } else if (a === 'share-copy') {
      await copy(formatCode(getShare().code));
      toast('Código copiado');
    } else if (a === 'share-sync') {
      await syncNow();
      toast(getShare()?.error || (getShare()?.dirty ? 'No se pudo enviar ahora; se reintentará' : 'Datos enviados'));
    } else if (a === 'share-new') {
      const ok = await confirmSheet({
        title: 'Cambiar código',
        message: 'Se creará un código nuevo y el actual dejará de funcionar. Tendrás que enviar el nuevo a quien quieras que siga viendo tus datos.',
        confirmText: 'Cambiar código', danger: true,
      });
      if (!ok) return;
      await busy(t, async () => { await changeCode(); toast('Código nuevo creado'); });
      renderSettings(el);
    } else if (a === 'share-stop') {
      const ok = await confirmSheet({
        title: 'Dejar de compartir',
        message: 'Se borrará la copia de la nube y el código dejará de funcionar. Tus datos en este dispositivo no se tocan.',
        confirmText: 'Dejar de compartir', danger: true,
      });
      if (!ok) return;
      await busy(t, async () => { await stopSharing(); toast('Ya no compartes tus datos'); });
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

async function busy(btn, fn) {
  btn.disabled = true;
  btn.classList.add('loading');
  try { await fn(); } catch (err) { toast(err.message || 'Algo ha fallado'); }
  finally { btn.disabled = false; btn.classList.remove('loading'); }
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch {}
    ta.remove();
  }
}

async function manualUpdate() {
  toast('Buscando actualización…');
  const r = await checkForUpdate();
  if (r === 'same') toast(`Ya tienes la última versión (${APP_VERSION})`);
  else if (r === 'error') toast('No se pudo comprobar (¿sin conexión?)');
}
