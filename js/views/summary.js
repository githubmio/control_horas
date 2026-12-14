// Vista Resumen: selector de mes, totales, desglose por casa e historial.

import { store, amountOf } from '../store.js';
import { openEntryForm } from '../ui/entryForm.js';
import { confirmSheet } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { esc, money, hoursFmt, num, monthLabel, dayLabel, round2, pad, shareOrDownload } from '../utils.js';

const now = new Date();
const cursor = { y: now.getFullYear(), m: now.getMonth() }; // m: 0–11

function shiftMonth(delta) {
  const d = new Date(cursor.y, cursor.m + delta, 1);
  cursor.y = d.getFullYear();
  cursor.m = d.getMonth();
}

function computeTotals(entries) {
  let hours = 0, total = 0, paid = 0;
  for (const e of entries) {
    const a = amountOf(e);
    hours += e.hours;
    total += a;
    if (e.paid) paid += a;
  }
  return { hours: round2(hours), total: round2(total), paid: round2(paid), pending: round2(total - paid) };
}

function groupByHouse(entries) {
  const map = new Map();
  for (const e of entries) {
    if (!map.has(e.houseId)) map.set(e.houseId, []);
    map.get(e.houseId).push(e);
  }
  return [...map.entries()]
    .map(([houseId, list]) => ({ house: store.house(houseId), list, ...computeTotals(list) }))
    .sort((a, b) => b.total - a.total);
}

function groupByDay(entries) {
  const map = new Map();
  for (const e of entries) {
    if (!map.has(e.date)) map.set(e.date, []);
    map.get(e.date).push(e);
  }
  return [...map.entries()]; // ya viene ordenado desc por fecha
}

export function renderSummary(el) {
  const currency = store.get().settings.currency;
  const entries = store.entriesForMonth(cursor.y, cursor.m);
  const t = computeTotals(entries);
  const byHouse = groupByHouse(entries);
  const isCurrent = cursor.y === new Date().getFullYear() && cursor.m === new Date().getMonth();
  const paidPct = t.total > 0 ? Math.round((t.paid / t.total) * 100) : 0;

  el.innerHTML = `
    <div class="month-nav">
      <button class="icon-btn" data-action="prev" aria-label="Mes anterior">
        <svg viewBox="0 0 24 24" width="22" height="22"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <label class="month-label">
        <span>${monthLabel(cursor.y, cursor.m)}</span>
        <input type="month" data-action="pick" value="${cursor.y}-${pad(cursor.m + 1)}" aria-label="Elegir mes">
      </label>
      <button class="icon-btn" data-action="next" aria-label="Mes siguiente">
        <svg viewBox="0 0 24 24" width="22" height="22"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
    </div>
    ${!isCurrent ? '<button class="link-btn center" data-action="today">Volver al mes actual</button>' : ''}

    <section class="hero card">
      <p class="eyebrow">Ingresos del mes</p>
      <p class="hero-amount">${money(t.total, currency)}</p>
      <div class="hero-grid">
        <div><span>Horas</span><strong>${hoursFmt(t.hours)}</strong></div>
        <div><span>Cobrado</span><strong>${money(t.paid, currency)}</strong></div>
        <div><span>Pendiente</span><strong class="${t.pending > 0 ? 'pending' : ''}">${money(t.pending, currency)}</strong></div>
      </div>
      ${t.total > 0 ? `<div class="progress" aria-label="${paidPct}% cobrado"><i style="width:${paidPct}%"></i></div>` : ''}
    </section>

    ${entries.length === 0 ? `
      <div class="empty card">
        <p>No hay jornadas registradas en ${monthLabel(cursor.y, cursor.m).toLowerCase()}.</p>
        <button class="btn btn-primary" data-action="add">Añadir jornada</button>
      </div>` : `

    <div class="section-head">
      <h2>Por casa</h2>
      <button class="link-btn" data-action="export">Exportar CSV</button>
    </div>
    <section class="card list">
      ${byHouse.map((g) => {
        const share = t.total > 0 ? (g.total / t.total) * 100 : 0;
        return `
        <div class="house-row">
          <div class="house-row-main">
            <span class="dot" style="--c:${g.house?.color || '#94a3b8'}"></span>
            <div class="grow">
              <p class="title">${esc(g.house?.name || 'Casa eliminada')}</p>
              <p class="sub">${hoursFmt(g.hours)} · ${g.list.length} ${g.list.length === 1 ? 'jornada' : 'jornadas'}</p>
            </div>
            <div class="right">
              <p class="amount">${money(g.total, currency)}</p>
              ${g.pending > 0
                ? `<p class="sub pending">${money(g.pending, currency)} pend.</p>`
                : '<p class="sub ok">Cobrado</p>'}
            </div>
          </div>
          <div class="bar"><i style="width:${share}%;--c:${g.house?.color || '#94a3b8'}"></i></div>
          ${g.pending > 0 ? `<button class="link-btn small" data-action="pay-house" data-house="${g.house?.id}">Marcar mes como cobrado</button>` : ''}
        </div>`;
      }).join('')}
    </section>

    <div class="section-head"><h2>Registros</h2></div>
    ${groupByDay(entries).map(([date, list]) => {
      const dt = computeTotals(list);
      return `
      <div class="day-head">
        <span>${dayLabel(date)}</span>
        <span>${hoursFmt(dt.hours)} · ${money(dt.total, currency)}</span>
      </div>
      <section class="card list">
        ${list.map((e) => {
          const h = store.house(e.houseId);
          return `
          <div class="entry-row" data-action="edit" data-id="${e.id}" role="button" tabindex="0">
            <span class="stripe" style="--c:${h?.color || '#94a3b8'}"></span>
            <div class="grow">
              <p class="title">${esc(h?.name || 'Casa eliminada')}</p>
              <p class="sub">${num(e.hours)} h × ${money(e.rate, currency)}${e.note ? ` · ${esc(e.note)}` : ''}</p>
            </div>
            <div class="right">
              <p class="amount">${money(amountOf(e), currency)}</p>
              <button class="pill ${e.paid ? 'pill-ok' : 'pill-pending'}" data-action="toggle-paid" data-id="${e.id}"
                aria-label="${e.paid ? 'Marcar como pendiente' : 'Marcar como cobrado'}">
                ${e.paid ? 'Cobrado' : 'Pendiente'}
              </button>
            </div>
          </div>`;
        }).join('')}
      </section>`;
    }).join('')}
    `}
  `;

  el.onclick = async (ev) => {
    const t2 = ev.target.closest('[data-action]');
    if (!t2) return;
    const action = t2.dataset.action;
    if (action === 'pick') return; // lo gestiona onchange
    if (action === 'prev') { shiftMonth(-1); renderSummary(el); }
    else if (action === 'next') { shiftMonth(1); renderSummary(el); }
    else if (action === 'today') { const d = new Date(); cursor.y = d.getFullYear(); cursor.m = d.getMonth(); renderSummary(el); }
    else if (action === 'add') openEntryForm();
    else if (action === 'edit') openEntryForm(store.entry(t2.dataset.id));
    else if (action === 'toggle-paid') {
      ev.stopPropagation();
      store.togglePaid(t2.dataset.id);
    }
    else if (action === 'pay-house') {
      const g = byHouse.find((x) => x.house?.id === t2.dataset.house);
      if (!g) return;
      const ok = await confirmSheet({
        title: 'Marcar como cobrado',
        message: `Se marcarán como cobradas las jornadas pendientes de "${g.house.name}" en ${monthLabel(cursor.y, cursor.m).toLowerCase()} (${money(g.pending, currency)}).`,
        confirmText: 'Marcar cobrado',
      });
      if (ok) {
        store.setPaid(g.list.filter((e) => !e.paid).map((e) => e.id), true);
        toast('Marcado como cobrado');
      }
    }
    else if (action === 'export') exportCSV(entries, byHouse, t, currency);
  };

  el.onkeydown = (ev) => {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('.entry-row')) {
      ev.preventDefault();
      openEntryForm(store.entry(ev.target.dataset.id));
    }
  };

  const picker = el.querySelector('[data-action="pick"]');
  picker.onchange = () => {
    const [y, m] = picker.value.split('-').map(Number);
    if (y && m) { cursor.y = y; cursor.m = m - 1; renderSummary(el); }
  };
}

// ---------- Exportación CSV (compatible con Excel en español: ';' y coma decimal) ----------
function exportCSV(entries, byHouse, t, currency) {
  const n = (x) => round2(x).toFixed(2).replace('.', ',');
  const q = (s) => {
    const str = String(s ?? '');
    return /[;"\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const rows = [
    [`Resumen ${monthLabel(cursor.y, cursor.m)}`, `Moneda: ${currency}`],
    [],
    ['Fecha', 'Casa', 'Horas', 'Tarifa', 'Importe', 'Estado', 'Nota'],
    ...[...entries].reverse().map((e) => [
      e.date, store.house(e.houseId)?.name || '', n(e.hours), n(e.rate), n(amountOf(e)),
      e.paid ? 'Cobrado' : 'Pendiente', e.note,
    ]),
    [],
    ['Casa', 'Horas', 'Importe', 'Cobrado', 'Pendiente'],
    ...byHouse.map((g) => [g.house?.name || '', n(g.hours), n(g.total), n(g.paid), n(g.pending)]),
    ['TOTAL', n(t.hours), n(t.total), n(t.paid), n(t.pending)],
  ];
  const csv = '﻿' + rows.map((r) => r.map(q).join(';')).join('\r\n');
  shareOrDownload(`horas-${cursor.y}-${pad(cursor.m + 1)}.csv`, csv, 'text/csv;charset=utf-8');
}
