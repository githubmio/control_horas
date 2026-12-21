// Hoja inferior (bottom sheet) reutilizable para formularios y confirmaciones.

import { esc } from '../utils.js';

export function openSheet({ title, content, onMount, onClose }) {
  const root = document.getElementById('sheet-root');
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `
    <div class="sheet-backdrop" data-close></div>
    <section class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-grip" aria-hidden="true"></div>
      <header class="sheet-head">
        <h2>${esc(title)}</h2>
        <button type="button" class="icon-btn" data-close aria-label="Cerrar">
          <svg viewBox="0 0 24 24" width="20" height="20"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        </button>
      </header>
      <div class="sheet-body">${content}</div>
    </section>`;
  document.getElementById('toast').classList.remove('show');
  root.appendChild(wrap);
  document.body.classList.add('no-scroll');
  requestAnimationFrame(() => wrap.classList.add('open'));

  let closed = false;
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  function close() {
    if (closed) return;
    closed = true;
    wrap.classList.remove('open');
    document.removeEventListener('keydown', onKey);
    onClose?.();
    setTimeout(() => {
      wrap.remove();
      if (!root.children.length) document.body.classList.remove('no-scroll');
    }, 220);
  }

  document.addEventListener('keydown', onKey);
  wrap.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });

  const body = wrap.querySelector('.sheet-body');
  onMount?.(body, close);
  return { close, body };
}

/** Confirmación con estilo propio. Devuelve Promise<boolean>. */
export function confirmSheet({ title, message, confirmText = 'Confirmar', danger = false }) {
  return new Promise((resolve) => {
    let answered = false;
    openSheet({
      title,
      content: `
        <p class="sheet-text">${esc(message)}</p>
        <div class="actions">
          <button type="button" class="btn btn-ghost" data-close>Cancelar</button>
          <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(confirmText)}</button>
        </div>`,
      onMount(body, close) {
        body.querySelector('[data-ok]').onclick = () => { answered = true; resolve(true); close(); };
      },
      onClose() { if (!answered) resolve(false); },
    });
  });
}
