// Formulario de alta/edición de casa (cliente).

import { store } from '../store.js';
import { openSheet, confirmSheet } from './sheet.js';
import { toast } from './toast.js';
import { esc, parseNum, HOUSE_COLORS } from '../utils.js';

/**
 * @param {object|null} house  casa a editar, o null para crear
 * @param {(id:string)=>void} [onSaved]  callback tras guardar
 */
export function openHouseForm(house = null, onSaved) {
  if (store.viewing()) { toast('Estás viendo datos compartidos (solo lectura)'); return; }
  const isEdit = !!house;
  const used = new Set(store.get().houses.map((h) => h.color));
  let color = house?.color || HOUSE_COLORS.find((c) => !used.has(c)) || HOUSE_COLORS[0];
  const currency = store.get().settings.currency;
  const count = isEdit ? store.entryCount(house.id) : 0;

  const swatches = HOUSE_COLORS.map((c) => `
    <button type="button" class="swatch${c === color ? ' selected' : ''}" data-color="${c}"
      style="--c:${c}" aria-label="Color ${c}" aria-pressed="${c === color}"></button>`).join('');

  openSheet({
    title: isEdit ? 'Editar casa' : 'Nueva casa',
    content: `
      <form class="form" novalidate>
        <div class="field">
          <label for="h-name">Nombre</label>
          <input id="h-name" name="name" type="text" maxlength="40" autocomplete="off"
            placeholder="Ej. Casa García" value="${esc(house?.name || '')}" required>
        </div>
        <div class="field">
          <label for="h-rate">Tarifa por hora (${esc(currency)})</label>
          <input id="h-rate" name="rate" type="text" inputmode="decimal" placeholder="0,00"
            value="${house ? String(house.rate).replace('.', ',') : ''}" required>
          ${isEdit ? '<p class="hint">El cambio solo afecta a los registros nuevos.</p>' : ''}
        </div>
        <div class="field">
          <label>Color</label>
          <div class="swatches">${swatches}</div>
        </div>
        <p class="error" hidden></p>
        <div class="actions">
          ${isEdit ? `
            <button type="button" class="btn btn-ghost" data-archive>${house.archived ? 'Restaurar' : 'Archivar'}</button>
            ${count === 0 ? '<button type="button" class="btn btn-ghost danger-text" data-delete>Eliminar</button>' : ''}
          ` : ''}
          <button type="submit" class="btn btn-primary grow">Guardar</button>
        </div>
      </form>`,
    onMount(body, close) {
      const form = body.querySelector('form');
      const err = body.querySelector('.error');
      if (!isEdit) setTimeout(() => form.name.focus(), 250);

      body.querySelector('.swatches').onclick = (e) => {
        const b = e.target.closest('[data-color]');
        if (!b) return;
        color = b.dataset.color;
        body.querySelectorAll('.swatch').forEach((s) => {
          const on = s === b;
          s.classList.toggle('selected', on);
          s.setAttribute('aria-pressed', on);
        });
      };

      form.onsubmit = (e) => {
        e.preventDefault();
        const name = form.name.value.trim();
        const rate = parseNum(form.rate.value);
        if (!name) return showError('Escribe un nombre.');
        if (!Number.isFinite(rate) || rate < 0) return showError('La tarifa debe ser un número válido.');
        const dup = store.get().houses.some((h) => h.id !== house?.id && h.name.toLowerCase() === name.toLowerCase());
        if (dup) return showError('Ya existe una casa con ese nombre.');
        const id = store.saveHouse({ id: house?.id, name, rate, color });
        close();
        toast(isEdit ? 'Casa actualizada' : 'Casa creada');
        onSaved?.(id);
      };

      body.querySelector('[data-archive]')?.addEventListener('click', () => {
        store.setArchived(house.id, !house.archived);
        close();
        toast(house.archived ? 'Casa archivada' : 'Casa restaurada');
      });

      body.querySelector('[data-delete]')?.addEventListener('click', async () => {
        const ok = await confirmSheet({
          title: 'Eliminar casa',
          message: `¿Eliminar "${house.name}"? Esta acción no se puede deshacer.`,
          confirmText: 'Eliminar', danger: true,
        });
        if (!ok) return;
        store.deleteHouse(house.id);
        close();
        toast('Casa eliminada');
      });

      function showError(msg) { err.textContent = msg; err.hidden = false; }
    },
  });
}
