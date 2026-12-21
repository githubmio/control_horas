// Hoja de cobro por casa: lista las jornadas pendientes del mes con casillas.
// Permite marcar todo el mes de una vez o solo las jornadas elegidas.

import { store, amountOf } from '../store.js';
import { openSheet } from './sheet.js';
import { toast } from './toast.js';
import { esc, money, num, dayLabel, round2, hm } from '../utils.js';

/**
 * @param {object} house
 * @param {object[]} pending  jornadas pendientes de esa casa en el mes
 * @param {string} monthText  p. ej. "diciembre 2026"
 */
export function openPaySheet(house, pending, monthText) {
  if (store.viewing()) { toast('Estás viendo datos compartidos (solo lectura)'); return; }
  const currency = store.get().settings.currency;
  // Orden cronológico ascendente: así se cobra como en una factura.
  const list = [...pending].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  const selected = new Set(list.map((e) => e.id)); // por defecto, todo el mes

  const rows = list.map((e) => `
    <label class="pay-row">
      <input type="checkbox" class="check" data-id="${e.id}" checked>
      <div class="grow">
        <p class="title">${dayLabel(e.date)}</p>
        <p class="sub">${hm(e.hours)} × ${money(e.rate, currency)}${e.note ? ` · ${esc(e.note)}` : ''}</p>
      </div>
      <span class="amount">${money(amountOf(e), currency)}</span>
    </label>`).join('');

  openSheet({
    title: 'Registrar cobro',
    content: `
      <div class="pay-head">
        <span class="dot" style="--c:${house.color}"></span>
        <p><strong>${esc(house.name)}</strong> · ${esc(monthText)}</p>
      </div>

      <label class="pay-row pay-all">
        <input type="checkbox" class="check" data-all checked>
        <div class="grow">
          <p class="title">Todo el mes</p>
          <p class="sub">${list.length} ${list.length === 1 ? 'jornada pendiente' : 'jornadas pendientes'}</p>
        </div>
      </label>

      <div class="pay-list">${rows}</div>

      <div class="amount-preview">
        <span data-count></span>
        <strong data-total></strong>
      </div>

      <div class="actions">
        <button type="button" class="btn btn-primary grow" data-pay>Marcar como cobrado</button>
      </div>`,
    onMount(body, close) {
      const all = body.querySelector('[data-all]');
      const boxes = [...body.querySelectorAll('[data-id]')];
      const payBtn = body.querySelector('[data-pay]');

      function refresh() {
        const chosen = list.filter((e) => selected.has(e.id));
        const total = round2(chosen.reduce((s, e) => s + amountOf(e), 0));
        body.querySelector('[data-total]').textContent = money(total, currency);
        body.querySelector('[data-count]').textContent =
          `${chosen.length} de ${list.length} seleccionadas`;
        all.checked = chosen.length === list.length;
        all.indeterminate = chosen.length > 0 && chosen.length < list.length;
        payBtn.disabled = chosen.length === 0;
        payBtn.textContent = chosen.length ? `Marcar cobrado · ${money(total, currency)}` : 'Selecciona jornadas';
        boxes.forEach((b) => b.closest('.pay-row').classList.toggle('selected', b.checked));
      }

      all.onchange = () => {
        boxes.forEach((b) => { b.checked = all.checked; });
        selected.clear();
        if (all.checked) list.forEach((e) => selected.add(e.id));
        refresh();
      };
      boxes.forEach((b) => {
        b.onchange = () => {
          if (b.checked) selected.add(b.dataset.id); else selected.delete(b.dataset.id);
          refresh();
        };
      });

      payBtn.onclick = () => {
        const ids = [...selected];
        if (!ids.length) return;
        const total = round2(list.filter((e) => selected.has(e.id)).reduce((s, e) => s + amountOf(e), 0));
        store.setPaid(ids, true);
        close();
        toast(`Cobrado ${money(total, currency)} · ${house.name}`, {
          label: 'Deshacer',
          onClick: () => store.setPaid(ids, false),
        });
      };

      refresh();
    },
  });
}
