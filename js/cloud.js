// Nube (Firebase Firestore, plan gratuito): copia automática y compartir con un código.
//
// COPIA EN LA NUBE (siempre activa si Firebase está configurado)
//   Al abrir la app por primera vez se crea una "clave de recuperación" de 20
//   caracteres y desde ese momento cada cambio se guarda en copias/{CLAVE}.
//   Si se borran los datos del navegador o se cambia de móvil, basta con escribir
//   la clave en Ajustes → "Recuperar con mi clave" y vuelve todo.
//   Además se guarda una copia por día del mes (copias/{CLAVE}/historial/{DD}),
//   así que se puede volver a cómo estaban los datos cualquier día del último mes.
//
// COMPARTIR (opcional)
//   Quien comparte: cada cambio se envía también a compartidos/{CODIGO}.
//   Quien mira: escribe el código (o abre el enlace) y ve los datos en tiempo real,
//   en modo solo lectura. Sus propios datos no se tocan.
//   Solo el dispositivo que creó el código puede modificarlo, o el que recupere
//   la copia con la clave (ver firestore.rules: claves/ y propietarios/).

import { store } from './store.js';
import { firebaseConfig } from './firebase-config.js';
import { APP_VERSION } from './version.js';
import { timeAgo, pad } from './utils.js';

const SHARE_KEY = 'horas.share.v1';     // { code, name, lastSync, dirty, error, linkedKey }
const VIEW_KEY = 'horas.viewing.v1';    // { code, name, updatedAt, status, data }
const BACKUP_LS = 'horas.backup.v1';    // { key, saved, lastSync, dirty, error }
const COLLECTION = 'compartidos';
const BACKUPS = 'copias';
const HISTORY = 'historial';
const KEYS = 'claves';
const OWNERS = 'propietarios';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sin 0/O, 1/I/L para no confundirse
const CODE_LEN = 10;
const KEY_LEN = 20;
const PUSH_DELAY_MS = 1200;
const NET_TIMEOUT_MS = 15000;

export const isConfigured = () => !!(firebaseConfig && firebaseConfig.apiKey && firebaseConfig.projectId);

const read = (k) => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch { return null; } };
const write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };

// ---------- Firebase (solo se descarga si se usa) ----------
let fbPromise = null;
function fb() {
  if (!isConfigured()) return Promise.reject(new Error('Firebase no está configurado'));
  fbPromise ??= import('./vendor/firebase.js').then((m) => {
    const app = m.initializeApp(firebaseConfig);
    const auth = m.initializeAuth(app, { persistence: [m.indexedDBLocalPersistence, m.browserLocalPersistence] });
    const db = m.getFirestore(app);
    return { m, auth, db };
  }).catch((e) => { fbPromise = null; throw e; });
  return fbPromise;
}

/** Identidad anónima del dispositivo: es lo que le da permiso para modificar su código. */
async function deviceId() {
  const { m, auth } = await fb();
  await auth.authStateReady();
  if (!auth.currentUser) await withTimeout(m.signInAnonymously(auth));
  return auth.currentUser.uid;
}

async function ref(...path) {
  const { m, db } = await fb();
  return m.doc(db, ...path);
}
const docRef = (code) => ref(COLLECTION, code);

function withTimeout(promise, ms = NET_TIMEOUT_MS) {
  let t;
  return Promise.race([
    promise,
    new Promise((_, rej) => { t = setTimeout(() => rej(Object.assign(new Error('Sin respuesta del servidor'), { code: 'timeout' })), ms); }),
  ]).finally(() => clearTimeout(t));
}

const OFFLINE_CODES = new Set(['timeout', 'unavailable', 'deadline-exceeded', 'auth/network-request-failed']);

/** Mensaje entendible, o null si es un fallo de red (se reintentará solo). */
function errorText(e) {
  const c = e?.code || '';
  if (OFFLINE_CODES.has(c) || !navigator.onLine) return null;
  if (c === 'permission-denied') return 'Firebase no deja guardar: publica las reglas nuevas de firestore.rules en la consola de Firebase.';
  if (c === 'auth/operation-not-allowed' || c === 'auth/admin-restricted-operation' || c === 'auth/configuration-not-found') {
    return 'Activa el acceso "Anónimo" en Firebase → Authentication.';
  }
  if (c === 'auth/api-key-not-valid' || c === 'auth/invalid-api-key') return 'La configuración de Firebase no es válida (apiKey).';
  return e?.message || 'Error desconocido';
}

// ---------- Códigos y claves ----------
function randomCode(len) {
  const r = crypto.getRandomValues(new Uint32Array(len));
  return Array.from(r, (n) => ALPHABET[n % ALPHABET.length]).join('');
}
export const newCode = () => randomCode(CODE_LEN);
export const formatCode = (c) => (c ? `${c.slice(0, 5)}-${c.slice(5)}` : '');
export const formatKey = (k) => (k ? k.match(/.{1,5}/g).join('-') : '');

const clean = (s) => String(s ?? '').trim().toUpperCase().replace(/[\s-]/g, '');
const valid = (s, len) => s.length === len && [...s].every((ch) => ALPHABET.includes(ch));

/** Acepta "abcde-fghjk", "ABCDEFGHJK" o un enlace con ?ver=... Devuelve el código o null. */
export function parseCode(input) {
  let s = String(input ?? '').trim();
  const m = /[?&]ver=([^&#\s]+)/i.exec(s);
  if (m) s = decodeURIComponent(m[1]);
  s = clean(s);
  return valid(s, CODE_LEN) ? s : null;
}

/** Clave de recuperación: 20 caracteres, con o sin guiones/espacios. */
export function parseKey(input) {
  const s = clean(input);
  return valid(s, KEY_LEN) ? s : null;
}

export function shareLink(code) {
  const base = location.href.split('#')[0].split('?')[0];
  return `${base}?ver=${formatCode(code)}`;
}

// ---------- Estado ----------
let share = read(SHARE_KEY);
let backup = read(BACKUP_LS);
let backupError = null;   // error al crear la copia (aún sin clave)
let creating = false;
let syncing = false;
let lastShareJSON = null;
let lastBackupJSON = null;
const statusListeners = new Set();

export const getShare = () => share;
export const getBackup = () => backup;
export const onStatus = (fn) => { statusListeners.add(fn); return () => statusListeners.delete(fn); };
const emit = () => statusListeners.forEach((fn) => fn());

function saveShare(patch) {
  share = patch === null ? null : { ...share, ...patch };
  write(SHARE_KEY, share);
  emit();
}
function saveBackup(patch) {
  backup = patch === null ? null : { ...backup, ...patch };
  write(BACKUP_LS, backup);
  emit();
}

const ownEmpty = () => { const s = store.snapshot(); return !s.houses.length && !s.entries.length; };

/** 'off' | 'syncing' | 'pending' | 'error' | 'ok'  (copia en la nube + compartir) */
export function syncState() {
  if (!isConfigured()) return 'off';
  if (syncing || creating) return 'syncing';
  if (!backup?.key) return backupError ? 'error' : ownEmpty() ? 'off' : 'pending';
  if (backup.error || share?.error) return 'error';
  if (backup.dirty || share?.dirty) return 'pending';
  return 'ok';
}

export function syncText() {
  switch (syncState()) {
    case 'syncing': return 'Guardando en la nube…';
    case 'error': return backupError || backup?.error || share?.error || 'Error al guardar en la nube';
    case 'off':
      return isConfigured() && !backup?.key ? 'Se activará sola en cuanto añadas tu primera casa' : '';
    case 'pending':
      if (!backup?.key) return navigator.onLine ? 'Activando la copia en la nube…' : 'Sin conexión: la copia en la nube se activará al volver la conexión';
      return navigator.onLine ? 'Cambios pendientes de guardar en la nube' : 'Sin conexión: se guardará en la nube al volver la conexión';
    case 'ok': return `Guardado en la nube ${timeAgo(backup.lastSync)}`;
    default: return '';
  }
}

const sharePayload = (owner, json) =>
  ({ owner, name: share?.name || '', data: json, appVersion: APP_VERSION, schema: 1, updatedAtMs: Date.now() });

const backupPayload = (json) => ({
  data: json, shareCode: share?.code || '', shareName: share?.name || '',
  appVersion: APP_VERSION, schema: 1, updatedAtMs: Date.now(),
});

const dayId = () => pad(new Date().getDate()); // 01–31: una copia por día del mes, se reutiliza al mes siguiente

let pushTimer = null;
let pushAgain = false;

function schedulePush(delay = PUSH_DELAY_MS) {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => push(), delay);
}

async function push() {
  if (!isConfigured()) return;
  if (!backup?.key) { ensureBackup(); return; }
  if (!navigator.onLine) { emit(); return; }
  if (syncing) { pushAgain = true; return; }
  syncing = true; emit();
  pushAgain = false;
  const json = JSON.stringify(store.snapshot());
  try {
    const owner = await deviceId();
    const { m } = await fb();

    // 1) Copia en la nube (lo importante)
    if (backup?.key && backup.dirty) {
      try {
        const now = Date.now();
        await withTimeout(Promise.all([
          m.setDoc(await ref(BACKUPS, backup.key), { ...backupPayload(json), updatedAt: m.serverTimestamp() }),
          m.setDoc(await ref(BACKUPS, backup.key, HISTORY, dayId()), { data: json, updatedAtMs: now }),
        ]));
        lastBackupJSON = json;
        saveBackup({ lastSync: now, dirty: false, error: null });
      } catch (e) {
        saveBackup({ dirty: true, error: errorText(e) });
      }
    }

    // 2) Compartir
    if (share?.code && share.dirty) {
      try {
        await withTimeout(m.setDoc(await docRef(share.code), { ...sharePayload(owner, json), updatedAt: m.serverTimestamp() }));
        lastShareJSON = json;
        saveShare({ lastSync: Date.now(), dirty: false, error: null });
      } catch (e) {
        saveShare({ dirty: true, error: errorText(e) });
      }
    }

    await linkShareToKey();
  } catch (e) {
    // Sin identidad (normalmente sin conexión): todo queda pendiente.
    const err = errorText(e);
    if (backup?.key) saveBackup({ dirty: true, error: err });
    if (share?.code) saveShare({ dirty: true, error: err });
  }
  syncing = false; emit();
  if (pushAgain) { pushAgain = false; markDirty(); schedulePush(300); }
}

export const syncNow = () => push();

/** Marca como pendiente lo que haya cambiado desde el último envío. Devuelve si hay algo pendiente. */
function markDirty() {
  const json = JSON.stringify(store.snapshot());
  if (backup?.key && !backup.dirty && json !== lastBackupJSON) saveBackup({ dirty: true });
  if (share?.code && !share.dirty && json !== lastShareJSON) saveShare({ dirty: true });
  return !!(backup?.dirty || share?.dirty);
}

// ---------- Copia en la nube ----------

/** Crea la clave y la primera copia (si aún no hay). Se llama sola en cuanto hay datos
 *  (no antes, para no crear una clave vacía a quien viene a recuperar la suya). */
export async function ensureBackup(force = false) {
  if (!isConfigured() || backup?.key || creating) return;
  if (!force && ownEmpty()) { emit(); return; }
  if (!navigator.onLine) { emit(); return; }
  creating = true; backupError = null; emit();
  try {
    const owner = await deviceId();
    const { m } = await fb();
    for (let i = 0; i < 5; i++) {
      const key = randomCode(KEY_LEN);
      const r = await ref(BACKUPS, key);
      if ((await withTimeout(m.getDoc(r))).exists()) continue; // ya existe (casi imposible): otra
      const json = JSON.stringify(store.snapshot());
      await withTimeout(m.setDoc(r, { ...backupPayload(json), updatedAt: m.serverTimestamp() }));
      await withTimeout(Promise.all([
        m.setDoc(await ref(KEYS, owner), { key }),
        m.setDoc(await ref(BACKUPS, key, HISTORY, dayId()), { data: json, updatedAtMs: Date.now() }),
      ]));
      lastBackupJSON = json;
      creating = false;
      saveBackup({ key, saved: false, lastSync: Date.now(), dirty: false, error: null });
      await linkShareToKey();
      if (markDirty()) schedulePush(300);
      return;
    }
    throw new Error('No se pudo crear la clave. Inténtalo de nuevo.');
  } catch (e) {
    backupError = errorText(e);
  } finally {
    creating = false;
    emit();
  }
}

/** El usuario confirma que ha guardado la clave en otro sitio. */
export function markKeySaved(saved = true) {
  if (backup?.key) saveBackup({ saved });
}

/** Registra en la nube que el código de compartir pertenece a esta clave (para poder recuperarlo). */
async function linkShareToKey() {
  if (!share?.code || !backup?.key || share.linkedKey === backup.key) return;
  try {
    const { m } = await fb();
    await withTimeout(m.setDoc(await ref(OWNERS, share.code), { key: backup.key }));
    saveShare({ linkedKey: backup.key });
  } catch { /* se reintenta en el siguiente envío */ }
}

function parseData(str) {
  let data = {};
  try { data = JSON.parse(str || '{}'); } catch {}
  return {
    settings: data.settings || {},
    houses: Array.isArray(data.houses) ? data.houses : [],
    entries: Array.isArray(data.entries) ? data.entries : [],
  };
}

/** Busca la copia de una clave sin tocar nada. */
export async function peekBackup(input) {
  const key = parseKey(input);
  if (!key) throw new Error('La clave no es válida (son 20 letras y números)');
  if (!isConfigured()) throw new Error('Firebase no está configurado en esta app');
  let snap;
  try {
    const { m } = await fb();
    await deviceId();
    snap = await withTimeout(m.getDoc(await ref(BACKUPS, key)));
  } catch (e) {
    throw new Error(errorText(e) || 'Sin conexión: no se pudo buscar la copia');
  }
  if (!snap.exists()) throw new Error('No hay ninguna copia con esa clave. Revisa que esté bien escrita.');
  const d = snap.data();
  const data = parseData(d.data);
  return {
    key, data, shareCode: d.shareCode || '', shareName: d.shareName || '',
    updatedAt: d.updatedAtMs || null, houses: data.houses.length, entries: data.entries.length,
  };
}

/** Sustituye los datos del dispositivo por la copia y sigue guardando con esa clave. */
export async function restoreBackup(p) {
  if (store.viewing()) stopViewing();
  clearTimeout(pushTimer);
  const prevShare = share;
  backupError = null;
  saveBackup({ key: p.key, saved: true, lastSync: Date.now(), dirty: false, error: null });
  lastBackupJSON = null;
  store.importJSON(JSON.stringify(p.data));
  lastBackupJSON = JSON.stringify(store.snapshot());
  clearTimeout(pushTimer);
  saveBackup({ dirty: false });
  if (prevShare?.code) saveShare({ dirty: true });

  const result = { houses: p.houses, entries: p.entries, share: 'none' };
  try {
    const owner = await deviceId();
    const { m } = await fb();
    await withTimeout(m.setDoc(await ref(KEYS, owner), { key: p.key }));

    // Recuperar también el código de compartir (si lo había y este móvil no comparte ya otro).
    if (p.shareCode && !prevShare?.code) {
      try {
        share = { code: p.shareCode, name: p.shareName };
        const json = JSON.stringify(store.snapshot());
        await withTimeout(m.setDoc(await docRef(p.shareCode), { ...sharePayload(owner, json), updatedAt: m.serverTimestamp() }));
        lastShareJSON = json;
        saveShare({ lastSync: Date.now(), dirty: false, error: null, linkedKey: p.key });
        result.share = 'recovered';
      } catch {
        share = null; write(SHARE_KEY, null);
        result.share = 'lost';
        saveBackup({ dirty: true }); // la copia dejará de apuntar a ese código
      }
    }
  } catch { /* sin conexión: los datos ya están restaurados; lo demás se reintenta */ }
  if (markDirty()) schedulePush(300);
  emit();
  return result;
}

/** Copias diarias guardadas en la nube (último mes), de la más reciente a la más antigua. */
export async function listHistory() {
  if (!backup?.key) throw new Error('La copia en la nube aún no está activa');
  try {
    const { m } = await fb();
    await deviceId();
    const days = Array.from({ length: 31 }, (_, i) => pad(i + 1));
    const snaps = await withTimeout(Promise.all(days.map(async (d) => m.getDoc(await ref(BACKUPS, backup.key, HISTORY, d)))), 25000);
    return snaps.filter((s) => s.exists()).map((s) => {
      const d = s.data();
      const data = parseData(d.data);
      return { updatedAt: d.updatedAtMs || 0, data, houses: data.houses.length, entries: data.entries.length };
    }).sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (e) {
    throw new Error(errorText(e) || 'Sin conexión: no se pudieron cargar las copias');
  }
}

// ---------- Compartir ----------

/** Activa "Compartir": crea un código nuevo y sube los datos. Necesita conexión. */
export async function startSharing(name) {
  if (!navigator.onLine) throw new Error('Necesitas conexión para crear el código');
  try {
    const owner = await deviceId();
    const { m } = await fb();
    const json = JSON.stringify(store.snapshot());
    for (let i = 0; i < 5; i++) {
      const code = newCode();
      const r = await docRef(code);
      if ((await withTimeout(m.getDoc(r))).exists()) continue; // código ya usado: otro
      share = { code, name: String(name || '').trim() };
      await withTimeout(m.setDoc(r, { ...sharePayload(owner, json), updatedAt: m.serverTimestamp() }));
      lastShareJSON = json;
      saveShare({ lastSync: Date.now(), dirty: false, error: null });
      await linkShareToKey();
      if (backup?.key) { saveBackup({ dirty: true }); schedulePush(300); } // la copia recuerda el código
      return code;
    }
    throw new Error('No se pudo generar un código. Inténtalo de nuevo.');
  } catch (e) {
    share = null; write(SHARE_KEY, null); emit();
    throw new Error(errorText(e) || 'Sin conexión con el servidor. Inténtalo de nuevo.');
  }
}

/** Borra los datos compartidos de la nube y desactiva "Compartir". La copia en la nube se mantiene. */
export async function stopSharing() {
  if (!share?.code) return;
  try {
    const { m } = await fb();
    await withTimeout(m.deleteDoc(await docRef(share.code)));
  } catch (e) {
    // Si ya no somos dueños del código (p. ej. se borraron los datos del navegador), solo lo olvidamos.
    if (e?.code !== 'permission-denied') throw new Error(errorText(e) || 'Sin conexión: no se pudo borrar de la nube.');
  }
  lastShareJSON = null;
  saveShare(null);
  if (backup?.key) { saveBackup({ dirty: true }); schedulePush(300); }
}

/** Crea un código nuevo; el anterior deja de funcionar. */
export async function changeCode() {
  const name = share?.name || '';
  await stopSharing();
  return startSharing(name);
}

export function setShareName(name) {
  if (!share) return;
  saveShare({ name: String(name || '').trim(), dirty: true });
  if (backup?.key) saveBackup({ dirty: true });
  schedulePush(300);
}

// ---------- Ver datos de otra persona ----------
let viewCache = read(VIEW_KEY);
let unsubscribe = null;

function applyDoc(code, d) {
  let data = {};
  try { data = JSON.parse(d.data || '{}'); } catch {}
  const meta = { code, name: d.name || '', updatedAt: d.updatedAtMs || null, status: 'live' };
  viewCache = { ...meta, data };
  write(VIEW_KEY, viewCache);
  store.showShared(data, meta);
}

function watch(code) {
  unsubscribe?.(); unsubscribe = null;
  Promise.all([fb(), docRef(code)]).then(([{ m }, r]) => {
    if (store.viewing()?.code !== code) return; // salió mientras cargaba
    unsubscribe = m.onSnapshot(r, (snap) => {
      if (store.viewing()?.code !== code) return;
      if (!snap.exists()) {
        store.setViewingMeta({ status: 'gone' });
        if (viewCache) write(VIEW_KEY, { ...viewCache, status: 'gone' });
        return;
      }
      applyDoc(code, snap.data());
    }, () => store.setViewingMeta({ status: 'error' }));
  }).catch(() => store.setViewingMeta({ status: 'offline' }));
}

export async function startViewing(input) {
  const code = parseCode(input);
  if (!code) throw new Error('El código no es válido (son 10 letras y números)');
  if (share?.code === code) throw new Error('Ese es tu propio código');
  if (!isConfigured()) throw new Error('Firebase no está configurado en esta app');
  let snap;
  try {
    const { m } = await fb();
    snap = await withTimeout(m.getDoc(await docRef(code)));
  } catch (e) {
    throw new Error(errorText(e) || 'Sin conexión: no se pudo comprobar el código');
  }
  if (!snap.exists()) throw new Error('No hay datos compartidos con ese código');
  applyDoc(code, snap.data());
  watch(code);
}

export function stopViewing() {
  unsubscribe?.(); unsubscribe = null;
  viewCache = null;
  write(VIEW_KEY, null);
  store.exitShared();
}

export function viewingText(v = store.viewing()) {
  if (!v) return '';
  if (v.status === 'gone') return 'Este código ya no está activo';
  return v.updatedAt ? `Actualizado ${timeAgo(v.updatedAt)}` : 'Solo lectura';
}

// ---------- Arranque ----------
export function initCloud() {
  // Volver al modo lectura si se cerró la app viendo a otra persona (funciona sin conexión).
  if (viewCache?.code) {
    store.showShared(viewCache.data || {}, {
      code: viewCache.code, name: viewCache.name, updatedAt: viewCache.updatedAt,
      status: viewCache.status === 'gone' ? 'gone' : 'cached',
    });
    if (isConfigured()) watch(viewCache.code);
  }

  // Cada cambio en los datos propios → nube. (snapshot() usa siempre los datos propios.)
  store.subscribe(() => {
    if (store.viewing()) return;
    if (!backup?.key) { ensureBackup(); return; }
    if (markDirty()) schedulePush();
  });

  const retry = () => {
    if (!isConfigured()) return;
    if (!backup?.key) ensureBackup();
    else if (backup.dirty || share?.dirty) schedulePush(500);
    else emit();
  };
  window.addEventListener('online', retry);
  window.addEventListener('offline', emit);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) retry(); });
  setTimeout(retry, 1500);
}
