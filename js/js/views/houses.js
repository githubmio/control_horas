// Vista Casas: listado de clientes activos y archivados.

import { store, amountOf } from '../store.js';
import { openHouseForm } from '../ui/houseForm.js';
import { esc, money, hoursFmt, round2 } from '../utils.js';

let showArchived = false;

function monthStats(houseId) {
  const d = new Date();
  const list = store.entriesForMonth(d.getFullYear(), d.getMonth()).filter((e) => e.houseId === houseId);
  return {
    hours: round2(list.reduce((s, e) => s + e.hours, 0)),
    total: round2(list.reduce((s, e) => s + amountOf(e), 0)),
  };
}

function row(h, currency) {
  const st = monthStats(h.id);
  return `
    <div class="house-item" data-action="edit" data-id="${h.id}" role="button" tabindex="0">
      <span class="avatar" style="--c:${h.color}">${esc((h.name.trim().split(/\s+/).pop() || "?").charAt(0).toUpperCase())}</span>
      <div class="grow">
        <p class="title">${esc(h.name)}</p>
        <p class="sub">${money(h.rate, currency)}/h</p>
      </div>
      <div class="right">
        <p class="amount">${money(st.total, currency)}</p>
        <p class="sub">${hoursFmt(st.hours)} este mes</p>
      </div>
    </div>`;
}

export function renderHouses(el) {
  const currency = store.get().settings.currency;
  const active = store.activeHouses();
  const archived = store.archivedHouses();

  el.innerHTML = `
    <button class="btn btn-secondary block" data-action="new">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>
      Nueva casa
    </button>

    ${active.length ? `
      <section class="card list">${active.map((h) => row(h, currency)).join('')}</section>
    ` : `
      <div class="empty card">
        <p>Aún no tienes casas. Crea la primera con su tarifa por hora.</p>
      </div>`}

    ${archived.length ? `
      <button class="link-btn" data-action="toggle-archived">
        ${showArchived ? 'Ocultar' : 'Ver'} archivadas (${archived.length})
      </button>
      ${showArchived ? `<section class="card list muted-list">${archived.map((h) => row(h, currency)).join('')}</section>` : ''}
    ` : ''}
  `;

  el.onclick = (ev) => {
    const t = ev.target.closest('[data-action]');
    if (!t) return;
    if (store.viewing() && t.dataset.action !== 'toggle-archived') return;
    if (t.dataset.action === 'new') openHouseForm();
    else if (t.dataset.action === 'edit') openHouseForm(store.house(t.dataset.id));
    else if (t.dataset.action === 'toggle-archived') { showArchived = !showArchived; renderHouses(el); }
  };
  el.onkeydown = (ev) => {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('.house-item') && !store.viewing()) {
      ev.preventDefault();
      openHouseForm(store.house(ev.target.dataset.id));
    }
  };
}
