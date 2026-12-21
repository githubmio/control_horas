// Vista Resumen: selector de mes, totales, desglose por casa e historial.

import { store, amountOf } from '../store.js';
import { openEntryForm } from '../ui/entryForm.js';
import { openPaySheet } from '../ui/paySheet.js';
import { isConfigured, getBackup } from '../cloud.js';
import { esc, money, hoursFmt, num, monthLabel, dayLabel, round2, pad, shareOrDownload, todayISO } from '../utils.js';

const now = new Date();
const cursor = { y: now.getFullYear(), m: now.getMonth() }; // m: 0–11

// Vista de los registros: lista por días o calendario del mes (se recuerda).
const MODE_KEY = 'horas.summaryMode';
let mode = (() => { try { return localStorage.getItem(MODE_KEY) || 'calendar'; } catch { return 'calendar'; } })();
let houseFilter = 'all';   // 'all' o id de casa (calendario)
let selectedDay = null;    // 'YYYY-MM-DD' seleccionado en el calendario

function shiftMonth(delta) {
  const d = new Date(cursor.y, cursor.m + delta, 1);
  cursor.y = d.getFullYear();
  cursor.m = d.getMonth();
  selectedDay = null;
}

const WEEKDAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const compactFmt = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
const compactBig = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });
/** Importe corto para la celda del calendario: 36 · 40,5 · 1.234 */
const compact = (n) => (n >= 1000 ? compactBig : compactFmt).format(round2(n));

function entryRow(e, currency) {
  const h = store.house(e.houseId);
  return `
    <div class="entry-row" data-action="edit" data-id="${e.id}" role="button" tabindex="0">
      <span class="stripe" style="--c:${h?.color || '#94a3b8'}"></span>
      <div class="grow">
        <p class="title">${esc(h?.name || 'Casa eliminada')}</p>
        <p class="sub">${hoursFmt(e.hours)} × ${money(e.rate, currency)}${e.note ? ` · ${esc(e.note)}` : ''}</p>
      </div>
      <div class="right">
        <p class="amount">${money(amountOf(e), currency)}</p>
        <button class="pill ${e.paid ? 'pill-ok' : 'pill-pending'}" data-action="toggle-paid" data-id="${e.id}"
          aria-label="${e.paid ? 'Marcar como pendiente' : 'Marcar como cobrado'}">
          ${e.paid ? 'Cobrado' : 'Pendiente'}
        </button>
      </div>
    </div>`;
}

function listView(entries, currency) {
  return groupByDay(entries).map(([date, list]) => {
    const dt = computeTotals(list);
    return `
      <div class="day-head">
        <span>${dayLabel(date)}</span>
        <span>${hoursFmt(dt.hours)} · ${money(dt.total, currency)}</span>
      </div>
      <section class="card list">${list.map((e) => entryRow(e, currency)).join('')}</section>`;
  }).join('');
}

function calendarView(entries, currency) {
  // Casas para el filtro: las que tienen registros este mes + las activas.
  const ids = new Set(entries.map((e) => e.houseId));
  store.activeHouses().forEach((h) => ids.add(h.id));
  const houses = [...ids].map((id) => store.house(id)).filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  if (houseFilter !== 'all' && !ids.has(houseFilter)) houseFilter = 'all';

  const filtered = houseFilter === 'all' ? entries : entries.filter((e) => e.houseId === houseFilter);
  const fHouse = houseFilter === 'all' ? null : store.house(houseFilter);
  const tint = fHouse?.color || 'var(--brand)';

  const byDay = new Map();
  for (const e of filtered) {
    if (!byDay.has(e.date)) byDay.set(e.date, []);
    byDay.get(e.date).push(e);
  }
  const dayTotals = new Map([...byDay].map(([d, l]) => [d, computeTotals(l)]));
  const maxDay = Math.max(0, ...[...dayTotals.values()].map((t) => t.total));
  const ft = computeTotals(filtered);

  const first = new Date(cursor.y, cursor.m, 1);
  const lead = (first.getDay() + 6) % 7; // lunes = 0
  const daysInMonth = new Date(cursor.y, cursor.m + 1, 0).getDate();
  const today = todayISO();

  let cells = '';
  for (let i = 0; i < lead; i++) cells += '<span class="cal-cell empty" aria-hidden="true"></span>';
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${cursor.y}-${pad(cursor.m + 1)}-${pad(d)}`;
    const t = dayTotals.get(iso);
    const level = t && maxDay > 0 ? 0.12 + 0.38 * (t.total / maxDay) : 0;
    const state = !t ? '' : t.pending > 0 ? (t.paid > 0 ? 'partial' : 'pending') : 'paid';
    const cls = ['cal-cell', t ? 'has' : '', iso === today ? 'today' : '', iso === selectedDay ? 'selected' : ''].join(' ');
    const label = t ? `${d}: ${money(t.total, currency)}, ${hoursFmt(t.hours)}` : String(d);
    cells += `
      <button type="button" class="${cls}" data-action="day" data-date="${iso}" aria-label="${label}"
        ${t ? `style="--lvl:${Math.round(level * 100)}%"` : ''}>
        <span class="cal-num">${d}</span>
        ${t ? `<span class="cal-amt">${compact(t.total)}</span><span class="cal-hrs">${hoursFmt(t.hours)}</span>
          <i class="cal-state ${state}"></i>` : ''}
      </button>`;
  }

  // Detalle del día seleccionado
  let detail = '';
  if (selectedDay) {
    const list = byDay.get(selectedDay) || [];
    const dt = computeTotals(list);
    detail = `
      <div class="day-head">
        <span>${dayLabel(selectedDay)}${fHouse ? ` · ${esc(fHouse.name)}` : ''}</span>
        <span>${list.length ? `${hoursFmt(dt.hours)} · ${money(dt.total, currency)}` : ''}</span>
      </div>
      ${list.length
        ? `<section class="card list">${list.map((e) => entryRow(e, currency)).join('')}</section>`
        : '<p class="cal-none">Sin jornadas este día.</p>'}
      <button class="btn btn-secondary block add-day" data-action="add-day" data-date="${selectedDay}">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>
        Añadir jornada este día
      </button>`;
  }

  return `
    <div class="chips scroll-x cal-filter">
      <button type="button" class="chip${houseFilter === 'all' ? ' selected' : ''}" data-action="filter" data-house="all">Todas</button>
      ${houses.map((h) => `
        <button type="button" class="chip house-chip${houseFilter === h.id ? ' selected' : ''}" data-action="filter" data-house="${h.id}" style="--c:${h.color}">
          <span class="dot"></span>${esc(h.name)}
        </button>`).join('')}
    </div>
    <section class="card cal" style="--tint:${tint}">
      <div class="cal-grid cal-week">${WEEKDAYS.map((w) => `<span>${w}</span>`).join('')}</div>
      <div class="cal-grid">${cells}</div>
      <div class="cal-foot">
        <div><span>${fHouse ? esc(fHouse.name) : 'Total del mes'}</span><strong>${money(ft.total, currency)}</strong></div>
        <div><span>Horas</span><strong>${hoursFmt(ft.hours)}</strong></div>
        <div><span>Pendiente</span><strong class="${ft.pending > 0 ? 'pending' : ''}">${money(ft.pending, currency)}</strong></div>
      </div>
      <p class="cal-legend"><i class="cal-state paid"></i>Cobrado <i class="cal-state partial"></i>Parcial <i class="cal-state pending"></i>Pendiente</p>
    </section>
    ${detail || '<p class="hint center-text">Toca un día para ver sus jornadas</p>'}`;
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

const ARROW = '<span class="chev">›</span>';

/** Avisos de la copia en la nube: guardar la clave, o recuperar si la app está vacía. */
function notices() {
  if (store.viewing()) return '';
  const s = store.get();
  const empty = !s.houses.length && !s.entries.length;
  if (empty) {
    return `
      <a class="card notice" href="#/ajustes">
        <div class="grow">
          <p class="title">¿Tenías datos guardados?</p>
          <p class="sub">${isConfigured() ? 'Recupéralos con tu clave de recuperación o con una copia (.json o CSV) en Ajustes.' : 'Recupéralos con una copia (.json o CSV) en Ajustes → Restaurar copia.'}</p>
        </div>${ARROW}
      </a>`;
  }
  const b = getBackup();
  if (isConfigured() && b?.key && !b.saved) {
    return `
      <a class="card notice warn" href="#/ajustes">
        <div class="grow">
          <p class="title">Guarda tu clave de recuperación</p>
          <p class="sub">Con ella recuperas tus datos si borras el navegador o cambias de móvil.</p>
        </div>${ARROW}
      </a>`;
  }
  return '';
}

export function renderSummary(el) {
  const currency = store.get().settings.currency;
  const entries = store.entriesForMonth(cursor.y, cursor.m);
  const t = computeTotals(entries);
  const byHouse = groupByHouse(entries);
  const isCurrent = cursor.y === new Date().getFullYear() && cursor.m === new Date().getMonth();
  const paidPct = t.total > 0 ? Math.round((t.paid / t.total) * 100) : 0;

  el.innerHTML = `
    ${notices()}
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
          ${g.pending > 0 && g.house ? `<button class="btn-pay" data-action="pay-house" data-house="${g.house.id}">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
            Cobrar pendientes</button>` : ''}
        </div>`;
      }).join('')}
    </section>

    <div class="section-head">
      <h2>Registros</h2>
      <div class="seg" role="tablist" aria-label="Vista de registros">
        <button type="button" role="tab" class="${mode === 'calendar' ? 'on' : ''}" aria-selected="${mode === 'calendar'}" data-action="mode" data-mode="calendar">Calendario</button>
        <button type="button" role="tab" class="${mode === 'list' ? 'on' : ''}" aria-selected="${mode === 'list'}" data-action="mode" data-mode="list">Lista</button>
      </div>
    </div>
    ${mode === 'calendar' ? calendarView(entries, currency) : listView(entries, currency)}
    `}
  `;

  el.onclick = async (ev) => {
    const t2 = ev.target.closest('[data-action]');
    if (!t2) return;
    const action = t2.dataset.action;
    if (action === 'pick') return; // lo gestiona onchange
    if (store.viewing() && ['add', 'add-day', 'edit', 'toggle-paid', 'pay-house'].includes(action)) { ev.stopPropagation(); return; }
    if (action === 'mode') {
      mode = t2.dataset.mode;
      try { localStorage.setItem(MODE_KEY, mode); } catch {}
      renderSummary(el); return;
    }
    if (action === 'filter') { houseFilter = t2.dataset.house; renderSummary(el); return; }
    if (action === 'day') {
      selectedDay = selectedDay === t2.dataset.date ? null : t2.dataset.date;
      renderSummary(el);
      if (selectedDay) el.querySelector('.cal')?.nextElementSibling?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    if (action === 'add-day') {
      const opts = { date: t2.dataset.date };
      openEntryForm(null, opts); return;
    }
    if (action === 'prev') { shiftMonth(-1); renderSummary(el); }
    else if (action === 'next') { shiftMonth(1); renderSummary(el); }
    else if (action === 'today') { const d = new Date(); cursor.y = d.getFullYear(); cursor.m = d.getMonth(); selectedDay = null; renderSummary(el); }
    else if (action === 'add') openEntryForm();
    else if (action === 'edit') openEntryForm(store.entry(t2.dataset.id));
    else if (action === 'toggle-paid') {
      ev.stopPropagation();
      store.togglePaid(t2.dataset.id);
    }
    else if (action === 'pay-house') {
      const g = byHouse.find((x) => x.house?.id === t2.dataset.house);
      if (g) openPaySheet(g.house, g.list.filter((e) => !e.paid), monthLabel(cursor.y, cursor.m).toLowerCase());
    }
    else if (action === 'export') exportCSV(entries, byHouse, t, currency);
  };

  el.onkeydown = (ev) => {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('.entry-row') && !store.viewing()) {
      ev.preventDefault();
      openEntryForm(store.entry(ev.target.dataset.id));
    }
  };

  const picker = el.querySelector('[data-action="pick"]');
  picker.onchange = () => {
    const [y, m] = picker.value.split('-').map(Number);
    if (y && m) { cursor.y = y; cursor.m = m - 1; selectedDay = null; renderSummary(el); }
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
    ['Fecha', 'Casa', 'Tiempo', 'Horas (decimal)', 'Tarifa', 'Importe', 'Estado', 'Nota'],
    ...[...entries].reverse().map((e) => [
      e.date, store.house(e.houseId)?.name || '', hoursFmt(e.hours), n(e.hours), n(e.rate), n(amountOf(e)),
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
