// Compartir datos con un código (Firebase Firestore, plan gratuito).
//
// Quien comparte: cada cambio se envía a la nube (con un pequeño retraso para
// agrupar cambios seguidos). Sin conexión, queda pendiente y se envía al volver.
// Quien mira: escribe el código (o abre el enlace) y ve los datos en tiempo real,
// en modo solo lectura. Sus propios datos no se tocan.
//
// Cada código es un documento compartidos/{CODIGO} con los datos en JSON.
// Solo el dispositivo que lo creó puede modificarlo (ver firestore.rules).

import { store } from './store.js';
import { firebaseConfig } from './firebase-config.js';
import { APP_VERSION } from './version.js';
import { timeAgo } from './utils.js';

const SHARE_KEY = 'horas.share.v1';     // { code, name, lastSync, dirty, error }
const VIEW_KEY = 'horas.viewing.v1';    // { code, name, updatedAt, status, data }
const COLLECTION = 'compartidos';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sin 0/O, 1/I/L para no confundirse
const CODE_LEN = 10;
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
  if (!auth.currentUser) await m.signInAnonymously(auth);
  return auth.currentUser.uid;
}

async function docRef(code) {
  const { m, db } = await fb();
  return m.doc(db, COLLECTION, code);
}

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
  if (c === 'permission-denied') return 'Firebase no deja guardar. Revisa las reglas de Firestore o crea un código nuevo.';
  if (c === 'auth/operation-not-allowed' || c === 'auth/admin-restricted-operation' || c === 'auth/configuration-not-found') {
    return 'Activa el acceso "Anónimo" en Firebase → Authentication.';
  }
  if (c === 'auth/api-key-not-valid' || c === 'auth/invalid-api-key') return 'La configuración de Firebase no es válida (apiKey).';
  return e?.message || 'Error desconocido';
}

// ---------- Códigos ----------
export function newCode() {
  const r = crypto.getRandomValues(new Uint32Array(CODE_LEN));
  return Array.from(r, (n) => ALPHABET[n % ALPHABET.length]).join('');
}
export const formatCode = (c) => (c ? `${c.slice(0, 5)}-${c.slice(5)}` : '');

/** Acepta "abcde-fghjk", "ABCDEFGHJK" o un enlace con ?ver=... Devuelve el código o null. */
export function parseCode(input) {
  let s = String(input ?? '').trim();
  const m = /[?&]ver=([^&#\s]+)/i.exec(s);
  if (m) s = decodeURIComponent(m[1]);
  s = s.toUpperCase().replace(/[\s-]/g, '');
  if (s.length !== CODE_LEN) return null;
  return [...s].every((ch) => ALPHABET.includes(ch)) ? s : null;
}

export function shareLink(code) {
  const base = location.href.split('#')[0].split('?')[0];
  return `${base}?ver=${formatCode(code)}`;
}

// ---------- Estado de "Compartir" ----------
let share = read(SHARE_KEY);
let syncing = false;
let lastSentJSON = null;
const statusListeners = new Set();

export const getShare = () => share;
export const onStatus = (fn) => { statusListeners.add(fn); return () => statusListeners.delete(fn); };
const emit = () => statusListeners.forEach((fn) => fn());

function saveShare(patch) {
  share = patch === null ? null : { ...share, ...patch };
  write(SHARE_KEY, share);
  emit();
}

/** 'off' | 'syncing' | 'pending' | 'error' | 'ok' */
export function syncState() {
  if (!share?.code) return 'off';
  if (syncing) return 'syncing';
  if (share.error) return 'error';
  if (share.dirty) return 'pending';
  return 'ok';
}

export function syncText() {
  switch (syncState()) {
    case 'syncing': return 'Enviando cambios…';
    case 'error': return share.error;
    case 'pending': return navigator.onLine ? 'Cambios pendientes de enviar' : 'Sin conexión: se enviará al volver la conexión';
    case 'ok': return `Sincronizado ${timeAgo(share.lastSync)}`;
    default: return '';
  }
}

function payload(owner, json) {
  return { owner, name: share?.name || '', data: json, appVersion: APP_VERSION, schema: 1, updatedAtMs: Date.now() };
}

let pushTimer = null;
let pushAgain = false;

function schedulePush(delay = PUSH_DELAY_MS) {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => push(), delay);
}

async function push() {
  if (!share?.code || !isConfigured()) return;
  if (!navigator.onLine) { emit(); return; }
  if (syncing) { pushAgain = true; return; }
  syncing = true; emit();
  const json = JSON.stringify(store.snapshot());
  try {
    const owner = await deviceId();
    const { m } = await fb();
    await withTimeout(m.setDoc(await docRef(share.code), { ...payload(owner, json), updatedAt: m.serverTimestamp() }));
    lastSentJSON = json;
    syncing = false;
    saveShare({ lastSync: Date.now(), dirty: pushAgain, error: null });
  } catch (e) {
    syncing = false;
    saveShare({ dirty: true, error: errorText(e) });
  }
  if (pushAgain) { pushAgain = false; schedulePush(300); }
}

export const syncNow = () => push();

/** Activa "Compartir": crea un código nuevo y sube los datos. Necesita conexión. */
export async function startSharing(name) {
  if (!navigator.onLine) throw new Error('Necesitas conexión para crear el código');
  try {
    const owner = await deviceId();
    const { m } = await fb();
    const json = JSON.stringify(store.snapshot());
    for (let i = 0; i < 5; i++) {
      const code = newCode();
      const ref = await docRef(code);
      if ((await withTimeout(m.getDoc(ref))).exists()) continue; // código ya usado: otro
      share = { code, name: String(name || '').trim() };
      await withTimeout(m.setDoc(ref, { ...payload(owner, json), updatedAt: m.serverTimestamp() }));
      lastSentJSON = json;
      saveShare({ lastSync: Date.now(), dirty: false, error: null });
      return code;
    }
    throw new Error('No se pudo generar un código. Inténtalo de nuevo.');
  } catch (e) {
    share = null; write(SHARE_KEY, null); emit();
    throw new Error(errorText(e) || 'Sin conexión con el servidor. Inténtalo de nuevo.');
  }
}

/** Borra los datos de la nube y desactiva "Compartir". El código deja de funcionar. */
export async function stopSharing() {
  if (!share?.code) return;
  try {
    const { m } = await fb();
    await withTimeout(m.deleteDoc(await docRef(share.code)));
  } catch (e) {
    // Si ya no somos dueños del código (p. ej. se borraron los datos del navegador), solo lo olvidamos.
    if (e?.code !== 'permission-denied') throw new Error(errorText(e) || 'Sin conexión: no se pudo borrar de la nube.');
  }
  clearTimeout(pushTimer);
  lastSentJSON = null;
  saveShare(null);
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
  Promise.all([fb(), docRef(code)]).then(([{ m }, ref]) => {
    if (store.viewing()?.code !== code) return; // salió mientras cargaba
    unsubscribe = m.onSnapshot(ref, (snap) => {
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

  // Cada cambio en los datos propios → envío a la nube.
  store.subscribe(() => {
    if (!share?.code || store.viewing()) return;
    if (JSON.stringify(store.snapshot()) === lastSentJSON) return;
    if (!share.dirty) saveShare({ dirty: true });
    schedulePush();
  });

  const retry = () => { if (share?.code && share.dirty) schedulePush(500); else emit(); };
  window.addEventListener('online', retry);
  window.addEventListener('offline', emit);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) retry(); });
  if (share?.code && share.dirty) schedulePush(2000);
}
