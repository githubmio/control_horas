// Aviso breve en la parte inferior, con acción opcional (p. ej. "Deshacer").

let timer;

export function toast(message, action) {
  const el = document.getElementById('toast');
  clearTimeout(timer);
  el.innerHTML = '';
  const span = document.createElement('span');
  span.textContent = message;
  el.appendChild(span);
  if (action) {
    const btn = document.createElement('button');
    btn.textContent = action.label;
    btn.onclick = () => { action.onClick(); el.classList.remove('show'); };
    el.appendChild(btn);
  }
  el.classList.add('show');
  timer = setTimeout(() => el.classList.remove('show'), action ? 5000 : 2400);
}
