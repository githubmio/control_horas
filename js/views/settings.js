// Vista Ajustes: moneda, compartir con código, ver datos de otra persona,
// copia de seguridad, versión y borrado.

import { store } from '../store.js';
import { confirmSheet, openSheet } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { todayISO, shareOrDownload, esc, timeAgo, parseExportCSV } from '../utils.js';
import { APP_VERSION, formatBuild, checkForUpdate } from '../updater.js';
import {
  isConfigured, getShare, startSharing, stopSharing, changeCode, setShareName, syncNow,
  formatCode, shareLink, startViewing, stopViewing, viewingText,
  getBackup, ensureBackup, markKeySaved, formatKey, peekBackup, restoreBackup, listHistory,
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

const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const countText = (h, e) => `${plural(h, 'casa', 'casas')} y ${plural(e, 'jornada', 'jornadas')}`;

function recoverForm() {
  return `
    <form class="code-form" data-form="recover">
      <input type="text" id="recover-key" placeholder="XXXXX-XXXXX-XXXXX-XXXXX" autocomplete="off" autocapitalize="characters"
        spellcheck="false" maxlength="40" aria-label="Clave de recuperación">
      <button class="btn btn-secondary" type="submit">Recuperar</button>
    </form>`;
}

function cloudBlock() {
  if (!isConfigured()) return '';
  const b = getBackup();

  if (!b?.key) {
    return `
      <div class="section-head"><h2>Copia en la nube</h2></div>
      <section class="card form-card form">
        <div>
          <p class="title">Guardado automático en la nube</p>
          <p data-sync-status class="sub"></p>
        </div>
        ${store.get().houses.length || store.get().entries.length ? '' : '<p class="hint">Si tenías datos, recupéralos primero con tu clave (abajo) o con Restaurar copia.</p>'}
        <button class="btn btn-ghost block" data-action="cloud-activate">Activar ahora con una clave nueva</button>
        <div>
          <p class="title">¿Ya tenías una clave de recuperación?</p>
          <p class="sub" style="margin:4px 0 10px">Escríbela para recuperar tus datos.</p>
          ${recoverForm()}
        </div>
      </section>`;
  }

  return `
    <div class="section-head"><h2>Copia en la nube</h2></div>
    <section class="card share-card" id="cloud-card">
      <p class="eyebrow">Tu clave de recuperación</p>
      <p class="share-code key-code" aria-label="Clave ${esc(formatKey(b.key))}">${esc(formatKey(b.key))}</p>
      <p data-sync-status class="sub"></p>
      ${b.saved ? '' : `
        <div class="warn-box">
          <span><strong>Guarda esta clave fuera del móvil</strong> (en un WhatsApp a ti misma, en el correo o en una foto).
          Si borras los datos del navegador o cambias de móvil, con ella recuperas todo.</span>
          <button class="btn btn-sm btn-ghost" data-action="key-saved">Ya la he guardado</button>
        </div>`}
      <div class="actions">
        <button class="btn btn-primary grow" data-action="key-send">Guardar clave</button>
        <button class="btn btn-ghost grow" data-action="key-copy">Copiar</button>
      </div>
    </section>
    <section class="card list">
      <button class="setting-row" data-action="history">
        <div class="grow"><p class="title">Copias de días anteriores</p><p class="sub">Vuelve a cómo estaban tus datos cualquier día del último mes</p></div>
        <span class="chev">›</span>
      </button>
      <button class="setting-row" data-action="cloud-sync">
        <div class="grow"><p class="title">Guardar ahora</p><p class="sub">Normalmente no hace falta: se guarda solo con cada cambio</p></div>
        <span class="chev">›</span>
      </button>
      <div class="setting-row" style="display:block">
        <p class="title">Recuperar con otra clave</p>
        <p class="sub" style="margin:4px 0 10px">Sustituye los datos de este móvil por los de esa clave.</p>
        ${recoverForm()}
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
        <div class="grow"><p class="title danger-text">Dejar de compartir</p><p class="sub">El código deja de funcionar (tu copia en la nube se mantiene)</p></div>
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

    ${cloudBlock()}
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
          <p class="title">Descargar copia de seguridad</p>
          <p class="sub">Archivo .json con todas tus casas y jornadas, para guardarlo donde quieras</p>
        </div>
        <span class="chev">›</span>
      </button>
      <label class="setting-row">
        <div class="grow">
          <p class="title">Restaurar copia</p>
          <p class="sub">Copia .json (sustituye los datos) o CSV de un mes (añade sus jornadas)</p>
        </div>
        <span class="chev">›</span>
        <input type="file" accept="application/json,.json,text/csv,.csv,text/plain" data-action="restore" hidden>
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
      ${isConfigured()
        ? `Tus datos se guardan en este dispositivo y, con cada cambio, en tu copia en la nube, que solo se puede abrir con tu clave de recuperación.
           ${getShare()?.code ? 'Quien tenga tu código para compartir puede ver tus datos, sin poder cambiarlos.' : ''}
           Guarda la clave fuera del móvil y descarga de vez en cuando una copia .json como seguridad extra.`
        : `Tus datos no salen del dispositivo. Haz una copia de seguridad de vez en cuando:
           si borras los datos del navegador o cambias de móvil, la copia es la forma de recuperarlos.`}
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

  el.querySelectorAll('[data-form="recover"]').forEach((form) => {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const btn = form.querySelector('button');
      await busy(btn, async () => {
        const p = await peekBackup(form.querySelector('input').value);
        const cur = store.get();
        const ok = await confirmSheet({
          title: 'Recuperar datos',
          message: `Copia encontrada${p.updatedAt ? ` (guardada ${timeAgo(p.updatedAt)})` : ''}: ${countText(p.houses, p.entries)}.`
            + (cur.houses.length || cur.entries.length
              ? ` Sustituirá los datos de este móvil (${countText(cur.houses.length, cur.entries.length)}).` : ''),
          confirmText: 'Recuperar',
        });
        if (!ok) return;
        const r = await restoreBackup(p);
        toast(`Datos recuperados: ${countText(r.houses, r.entries)}`);
        if (r.share === 'lost') {
          setTimeout(() => toast('El código para compartir anterior no se pudo recuperar: crea uno nuevo en Compartir'), 3500);
        }
      });
      renderSettings(el);
    };
  });

  el.onclick = async (ev) => {
    const t = ev.target.closest('[data-action]');
    if (!t) return;
    const a = t.dataset.action;
    if (a === 'cloud-activate') {
      await busy(t, async () => { await ensureBackup(true); });
      if (!getBackup()?.key) toast(navigator.onLine ? 'No se pudo activar. Inténtalo de nuevo.' : 'Necesitas conexión');
      renderSettings(el);
    } else if (a === 'key-saved') {
      markKeySaved(true);
      toast('Perfecto. Tus datos están a salvo');
      renderSettings(el);
    } else if (a === 'key-send') {
      const text = `Clave de recuperación de la app Horas:\n${formatKey(getBackup().key)}\n\nAjustes → Copia en la nube → Recuperar.`;
      try {
        if (navigator.share) await navigator.share({ title: 'Clave de recuperación de Horas', text });
        else { await copy(text); toast('Clave copiada. Pégala en un sitio seguro'); }
        markKeySaved(true);
        renderSettings(el);
      } catch (e) {
        if (e?.name !== 'AbortError') { await copy(text); toast('Clave copiada. Pégala en un sitio seguro'); }
      }
    } else if (a === 'key-copy') {
      await copy(formatKey(getBackup().key));
      toast('Clave copiada');
    } else if (a === 'cloud-sync') {
      await syncNow();
      const b = getBackup();
      toast(b?.error || (b?.dirty ? 'No se pudo guardar ahora; se reintentará' : 'Guardado en la nube'));
    } else if (a === 'history') {
      openHistory();
    } else if (a === 'backup') {
      await shareOrDownload(`horas-copia-${todayISO()}.json`, store.exportJSON(), 'application/json');
    } else if (a === 'reset') {
      const ok = await confirmSheet({
        title: 'Borrar todo',
        message: isConfigured()
          ? 'Se eliminarán todas las casas y jornadas de este dispositivo y de tu copia en la nube (las copias de días anteriores se conservan). ¿Quieres continuar?'
          : 'Se eliminarán todas las casas y jornadas de este dispositivo. ¿Quieres continuar?',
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
    try {
      const text = await file.text();
      if (/^\uFEFF?\s*\{/.test(text)) {
        const ok = await confirmSheet({
          title: 'Restaurar copia',
          message: `Los datos actuales se sustituirán por los de "${file.name}".`,
          confirmText: 'Restaurar', danger: true,
        });
        if (!ok) return;
        const r = store.importJSON(text);
        toast(`Copia restaurada: ${countText(r.houses, r.entries)}`);
      } else {
        const rows = parseExportCSV(text);
        const ok = await confirmSheet({
          title: 'Importar CSV',
          message: `Se añadirán ${plural(rows.length, 'jornada', 'jornadas')} de "${file.name}". No se borra nada y las jornadas que ya tengas no se duplican. Las casas que no existan se crean con la tarifa del archivo.`,
          confirmText: 'Importar',
        });
        if (!ok) return;
        const r = store.importRows(rows);
        toast(`Importadas ${plural(r.added, 'jornada', 'jornadas')}${r.skipped ? ` (${r.skipped} ya estaban)` : ''}`);
      }
    } catch (err) {
      toast(err.message || 'No se pudo leer el archivo');
    }
  };
}

function openHistory() {
  openSheet({
    title: 'Copias de días anteriores',
    content: '<p class="sheet-text" data-hist>Cargando copias…</p>',
    async onMount(body, close) {
      const box = body.querySelector('[data-hist]');
      let list;
      try { list = await listHistory(); } catch (e) { box.textContent = e.message; return; }
      if (!list.length) { box.textContent = 'Aún no hay copias diarias. Se guarda una cada día que hagas cambios.'; return; }
      box.outerHTML = `
        <p class="sheet-text">Elige una para volver a cómo estaban tus datos ese día. Se sustituyen los datos actuales.</p>
        <section class="card list">${list.map((h, i) => `
          <button class="setting-row history-row" data-i="${i}">
            <div class="grow"><p class="title">Guardada ${esc(timeAgo(h.updatedAt))}</p>
              <p class="sub">${esc(countText(h.houses, h.entries))}</p></div>
            <span class="chev">›</span>
          </button>`).join('')}</section>`;
      body.onclick = async (ev) => {
        const row = ev.target.closest('[data-i]');
        if (!row) return;
        const h = list[Number(row.dataset.i)];
        const ok = await confirmSheet({
          title: 'Volver a esta copia',
          message: `Tus datos actuales se sustituirán por la copia guardada ${timeAgo(h.updatedAt)} (${countText(h.houses, h.entries)}).`,
          confirmText: 'Restaurar', danger: true,
        });
        if (!ok) return;
        try {
          store.importJSON(JSON.stringify(h.data));
          toast('Copia restaurada');
          close();
        } catch (e) { toast(e.message); }
      };
    },
  });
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
