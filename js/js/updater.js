// Comprobación de versión nueva.
// Lee js/version.js directamente del servidor (sin caché) y lo compara con la
// versión que se está ejecutando. Si cambió, la app se recarga sola cuando no
// hay ningún formulario abierto.

import { APP_VERSION, APP_BUILD } from './version.js';

const CHECK_EVERY_MS = 10 * 60 * 1000;  // con la app abierta y visible
const RETRY_GUARD_MS = 10 * 60 * 1000;  // evita bucles si el hosting aún sirve archivos viejos
const FLAG = 'horas.update.v1';

/** "2026-12-21T08:25" → "21/12/2026 08:25" */
export function formatBuild(iso = APP_BUILD) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(iso || '');
  if (!m) return iso || '';
  return `${m[3]}/${m[2]}/${m[1]}${m[4] ? ` ${m[4]}:${m[5]}` : ''}`;
}

export const versionLabel = () => `v${APP_VERSION} · ${formatBuild()}`;

export async function fetchRemoteVersion() {
  const res = await fetch(`./js/version.js?check=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(String(res.status));
  const txt = await res.text();
  const version = /APP_VERSION\s*=\s*['"]([^'"]+)['"]/.exec(txt)?.[1];
  const build = /APP_BUILD\s*=\s*['"]([^'"]+)['"]/.exec(txt)?.[1] || '';
  if (!version) throw new Error('version.js sin APP_VERSION');
  return { version, build };
}

const readFlag = () => { try { return JSON.parse(sessionStorage.getItem(FLAG)) || null; } catch { return null; } };
const writeFlag = (v) => { try { v ? sessionStorage.setItem(FLAG, JSON.stringify(v)) : sessionStorage.removeItem(FLAG); } catch {} };

/**
 * Arranca las comprobaciones automáticas.
 * @param {{ reload: () => void, notify: (msg: string) => void, beforeReload?: () => Promise<void> }} opts
 */
let checkFn = null;

/** Comprobación manual (botón "Buscar actualización"). */
export const checkForUpdate = () => (checkFn ? checkFn(true) : Promise.resolve('error'));

export function startUpdateChecks({ reload, notify, beforeReload }) {
  // ¿Venimos de una recarga por actualización?
  const flag = readFlag();
  if (flag?.from && flag.from !== APP_VERSION) {
    writeFlag(null);
    setTimeout(() => notify(`Actualizada a la versión ${APP_VERSION}`), 400);
  }

  let busy = false;
  async function check(manual = false) {
    if (busy || (!manual && !navigator.onLine)) return 'error';
    busy = true;
    try {
      const remote = await fetchRemoteVersion();
      const isNew = remote.version !== APP_VERSION || (remote.build && remote.build !== APP_BUILD);
      if (!isNew) { writeFlag(null); return 'same'; }

      // Si ya recargamos hace poco para esta misma versión y seguimos en la vieja,
      // el hosting todavía no sirve los archivos nuevos: esperamos un rato.
      const f = readFlag();
      if (!manual && f?.to === remote.version && Date.now() - f.at < RETRY_GUARD_MS) return 'new';

      writeFlag({ from: APP_VERSION, to: remote.version, at: Date.now() });
      notify(`Nueva versión ${remote.version}: actualizando…`);
      await beforeReload?.().catch(() => {});
      setTimeout(reload, 900);
      return 'new';
    } catch {
      return 'error';
    } finally {
      busy = false;
    }
  }

  checkFn = check;
  setTimeout(() => check(), 4000);
  setInterval(() => { if (!document.hidden) check(); }, CHECK_EVERY_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  window.addEventListener('online', () => check());

  return check;
}

export { APP_VERSION, APP_BUILD };
