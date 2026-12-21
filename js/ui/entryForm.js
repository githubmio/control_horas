// Formulario rápido de jornada.
// Flujo mínimo: [+] → [chip de horas] → [Guardar] = 3 toques.
// La casa se preselecciona con la última usada y la fecha es hoy.

import { store, amountOf } from '../store.js';
import { openSheet, confirmSheet } from './sheet.js';
import { openHouseForm } from './houseForm.js';
import { toast } from './toast.js';
import { esc, todayISO, parseHours, parseNum, money, num, hoursLong, round2 } from '../utils.js';

const QUICK_HOURS = [1, 2, 3, 4, 5, 6];

export function openEntryForm(entry = null) {
  if (store.viewing()) { toast('Estás viendo datos compartidos (solo lectura)'); return; }
  const s = store.get();
  const active = store.activeHouses();

  if (!entry && !active.length) {
    toast('Primero crea una casa');
    openHouseForm(null, () => openEntryForm());
    return;
  }

  const isEdit = !!entry;
  const currency = s.settings.currency;
  const initialHouse = isEdit
    ? entry.houseId
    : (active.find((h) => h.id === s.settings.lastHouseId) || active[0]).id;

  // En edición, la casa puede estar archivada: la incluimos igualmente.
  const houses = isEdit && !active.some((h) => h.id === entry.houseId)
    ? [...active, store.house(entry.houseId)].filter(Boolean)
    : active;

  const data = {
    houseId: initialHouse,
    date: entry?.date || todayISO(),
    hours: entry?.hours ?? null,
    rate: entry?.rate ?? store.house(initialHouse).rate,
    note: entry?.note || '',
    paid: entry?.paid || false,
  };

  const houseChips = houses.map((h) => `
    <button type="button" class="chip house-chip${h.id === data.houseId ? ' selected' : ''}"
      data-house="${h.id}" style="--c:${h.color}" aria-pressed="${h.id === data.houseId}">
      <span class="dot"></span>${esc(h.name)}
    </button>`).join('');

  const quick = QUICK_HOURS.map((h) =>
    `<button type="button" class="chip chip-num${data.hours === h ? ' selected' : ''}" data-quick="${h}">${h} h</button>`).join('');

  openSheet({
    title: isEdit ? 'Editar jornada' : 'Nueva jornada',
    content: `
      <form class="form" novalidate>
        <div class="field">
          <label>Casa</label>
          <div class="chips scroll-x">${houseChips}</div>
        </div>

        <div class="field">
          <label for="e-hours">Horas</label>
          <div class="stepper">
            <button type="button" class="step-btn" data-step="-0.25" aria-label="Restar 15 minutos">−</button>
            <input id="e-hours" name="hours" type="text" inputmode="decimal" autocomplete="off"
              placeholder="0" value="${data.hours != null ? num(data.hours) : ''}">
            <button type="button" class="step-btn" data-step="0.25" aria-label="Sumar 15 minutos">+</button>
          </div>
          <p class="hint" data-hours-hint>Admite 2,5 o 2:30 · −/+ ajustan 15 min</p>
          <div class="chips quick">${quick}</div>
        </div>

        <div class="row2">
          <div class="field">
            <label for="e-date">Fecha</label>
            <input id="e-date" name="date" type="date" value="${data.date}" required>
          </div>
          <div class="field">
            <label for="e-rate">Tarifa/h (${esc(currency)})</label>
            <input id="e-rate" name="rate" type="text" inputmode="decimal" value="${num(data.rate)}">
          </div>
        </div>

        <div class="field">
          <label for="e-note">Nota <span class="optional">(opcional)</span></label>
          <input id="e-note" name="note" type="text" maxlength="80" placeholder="Ej. limpieza a fondo"
            value="${esc(data.note)}" autocomplete="off">
        </div>

        <label class="switch-row">
          <span>
            <strong>Cobrado</strong>
            <small>Márcalo cuando te hayan pagado esta jornada</small>
          </span>
          <input type="checkbox" name="paid" class="switch" ${data.paid ? 'checked' : ''}>
        </label>

        <div class="amount-preview">
          <span>Importe</span>
          <strong data-amount>${money(0, currency)}</strong>
        </div>

        <p class="error" hidden></p>

        <div class="actions">
          ${isEdit ? '<button type="button" class="btn btn-ghost danger-text" data-delete>Eliminar</button>' : ''}
          <button type="submit" class="btn btn-primary grow">Guardar</button>
        </div>
      </form>`,
    onMount(body, close) {
      const form = body.querySelector('form');
      const amountEl = body.querySelector('[data-amount]');
      const hintEl = body.querySelector('[data-hours-hint]');
      const err = body.querySelector('.error');
      const defaultHint = hintEl.textContent;

      const readHours = () => parseHours(form.hours.value);
      const readRate = () => parseNum(form.rate.value);

      function refresh() {
        const h = readHours(), r = readRate();
        const ok = Number.isFinite(h) && h > 0 && Number.isFinite(r);
        amountEl.textContent = money(ok ? round2(h * r) : 0, currency);
        hintEl.textContent = ok ? `${hoursLong(h)} × ${money(r, currency)}` : defaultHint;
        body.querySelectorAll('[data-quick]').forEach((b) =>
          b.classList.toggle('selected', Number(b.dataset.quick) === h));
        err.hidden = true;
      }

      // Selección de casa: actualiza la tarifa con la de la casa elegida.
      body.querySelector('.scroll-x').onclick = (e) => {
        const b = e.target.closest('[data-house]');
        if (!b) return;
        data.houseId = b.dataset.house;
        body.querySelectorAll('[data-house]').forEach((c) => {
          const on = c === b;
          c.classList.toggle('selected', on);
          c.setAttribute('aria-pressed', on);
        });
        if (!isEdit || data.houseId !== entry.houseId) {
          form.rate.value = num(store.house(data.houseId).rate);
        } else {
          form.rate.value = num(entry.rate);
        }
        refresh();
      };

      body.querySelectorAll('[data-quick]').forEach((b) => {
        b.onclick = () => { form.hours.value = num(Number(b.dataset.quick)); refresh(); };
      });

      body.querySelectorAll('[data-step]').forEach((b) => {
        b.onclick = () => {
          const cur = readHours();
          const base = Number.isFinite(cur) ? cur : 0;
          // Ajusta al bloque de 15 min más cercano y suma/resta.
          const next = Math.max(0, Math.round((base + Number(b.dataset.step)) * 4) / 4);
          form.hours.value = next ? num(next) : '';
          refresh();
        };
      });

      form.hours.oninput = refresh;
      form.rate.oninput = refresh;

      form.onsubmit = (e) => {
        e.preventDefault();
        const hours = readHours();
        const rate = readRate();
        const date = form.date.value;
        if (!Number.isFinite(hours) || hours <= 0) return showError('Indica cuántas horas has trabajado.');
        if (hours > 24) return showError('Una jornada no puede superar las 24 horas.');
        if (!Number.isFinite(rate) || rate < 0) return showError('La tarifa no es válida.');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return showError('Selecciona una fecha.');

        const payload = {
          id: entry?.id, houseId: data.houseId, date, hours, rate,
          note: form.note.value, paid: form.paid.checked,
        };
        store.saveEntry(payload);
        close();
        const h = store.house(data.houseId);
        toast(`${isEdit ? 'Actualizado' : 'Guardado'} · ${h.name} · ${money(amountOf(payload), currency)}`);
      };

      body.querySelector('[data-delete]')?.addEventListener('click', async () => {
        const ok = await confirmSheet({
          title: 'Eliminar jornada',
          message: '¿Seguro que quieres borrar este registro?',
          confirmText: 'Eliminar', danger: true,
        });
        if (!ok) return;
        const backup = { ...store.entry(entry.id) };
        store.deleteEntry(entry.id);
        close();
        toast('Registro eliminado', { label: 'Deshacer', onClick: () => store.restoreEntry(backup) });
      });

      function showError(msg) { err.textContent = msg; err.hidden = false; }

      refresh();
    },
  });
}
