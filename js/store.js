// Capa de datos: todo vive en localStorage del dispositivo.
// Un único objeto JSON versionado facilita copias de seguridad y migraciones.

import { uid, round2, roundMinute, HOUSE_COLORS } from './utils.js';

const KEY = 'horas.data.v1';
const SCHEMA_VERSION = 1;

const DEFAULT_STATE = {
  version: SCHEMA_VERSION,
  settings: { currency: 'EUR', lastHouseId: null },
  houses: [],   // { id, name, rate, color, archived, createdAt }
  entries: [],  // { id, houseId, date:'YYYY-MM-DD', hours, rate, note, paid, createdAt, updatedAt }
};

const clone = (o) => JSON.parse(JSON.stringify(o));

function normalize(data) {
  const d = data && typeof data === 'object' ? data : {};
  return {
    version: SCHEMA_VERSION,
    settings: { ...DEFAULT_STATE.settings, ...(d.settings || {}) },
    houses: Array.isArray(d.houses) ? d.houses.filter((h) => h && h.id && h.name) : [],
    entries: Array.isArray(d.entries)
      ? d.entries.filter((e) => e && e.id && e.houseId && /^\d{4}-\d{2}-\d{2}$/.test(e.date))
          .map((e) => ({ note: '', paid: false, ...e, hours: Number(e.hours), rate: Number(e.rate) }))
      : [],
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? normalize(JSON.parse(raw)) : clone(DEFAULT_STATE);
  } catch {
    return clone(DEFAULT_STATE);
  }
}

let state = load();
const listeners = new Set();

// Modo "ver datos de otra persona": state pasa a ser una copia de solo lectura
// de los datos compartidos; los datos propios quedan apartados en ownState.
let ownState = null;
let viewing = null; // { code, name, updatedAt, status }

const notify = () => listeners.forEach((fn) => fn(state));

function commit() {
  if (viewing) throw new Error('Modo solo lectura');
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    console.error(e);
    alert('No se pudo guardar: el almacenamiento del dispositivo está lleno.');
  }
  notify();
}

/** Importe de un registro. La tarifa se guarda en cada registro (instantánea),
 *  así cambiar la tarifa de una casa no altera meses ya trabajados. */
export const amountOf = (e) => round2(e.hours * e.rate);

export const store = {
  get: () => state,
  /** Datos propios, aunque se esté viendo a otra persona (para sincronizar). */
  own: () => ownState || state,
  viewing: () => viewing,

  /** Entra o actualiza el modo lectura con datos compartidos. */
  showShared(data, meta) {
    if (!viewing) ownState = state;
    state = normalize(data);
    viewing = { ...meta };
    notify();
  },
  setViewingMeta(meta) {
    if (!viewing) return;
    viewing = { ...viewing, ...meta };
    notify();
  },
  exitShared() {
    if (!viewing) return;
    state = ownState;
    ownState = null;
    viewing = null;
    notify();
  },

  /** Instantánea que se envía a la nube. */
  snapshot() {
    const s = ownState || state;
    return { settings: { currency: s.settings.currency }, houses: s.houses, entries: s.entries };
  },

  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },

  // ---------- Casas ----------
  house: (id) => state.houses.find((h) => h.id === id) || null,
  activeHouses: () => state.houses.filter((h) => !h.archived).sort((a, b) => a.name.localeCompare(b.name, 'es')),
  archivedHouses: () => state.houses.filter((h) => h.archived).sort((a, b) => a.name.localeCompare(b.name, 'es')),
  entryCount: (houseId) => state.entries.filter((e) => e.houseId === houseId).length,

  saveHouse({ id, name, rate, color }) {
    const clean = { name: String(name).trim(), rate: round2(rate), color };
    if (id) {
      const h = this.house(id);
      Object.assign(h, clean);
    } else {
      const h = { id: uid(), archived: false, createdAt: Date.now(), ...clean };
      state.houses.push(h);
      id = h.id;
    }
    commit();
    return id;
  },

  setArchived(id, archived) {
    const h = this.house(id);
    if (!h) return;
    h.archived = archived;
    if (archived && state.settings.lastHouseId === id) state.settings.lastHouseId = null;
    commit();
  },

  /** Solo se puede borrar una casa sin registros; si tiene, se archiva. */
  deleteHouse(id) {
    if (this.entryCount(id) > 0) throw new Error('La casa tiene registros');
    state.houses = state.houses.filter((h) => h.id !== id);
    if (state.settings.lastHouseId === id) state.settings.lastHouseId = null;
    commit();
  },

  // ---------- Registros ----------
  entry: (id) => state.entries.find((e) => e.id === id) || null,

  saveEntry({ id, houseId, date, hours, rate, note, paid }) {
    const clean = {
      houseId, date,
      hours: roundMinute(hours),
      rate: round2(rate),
      note: String(note || '').trim(),
      paid: !!paid,
      updatedAt: Date.now(),
    };
    if (id) {
      Object.assign(this.entry(id), clean);
    } else {
      state.entries.push({ id: uid(), createdAt: Date.now(), ...clean });
    }
    state.settings.lastHouseId = houseId;
    commit();
  },

  deleteEntry(id) {
    state.entries = state.entries.filter((e) => e.id !== id);
    commit();
  },

  /** Restaura un registro borrado (para "Deshacer"). */
  restoreEntry(entry) {
    state.entries.push(entry);
    commit();
  },

  togglePaid(id) {
    const e = this.entry(id);
    if (e) { e.paid = !e.paid; e.updatedAt = Date.now(); commit(); }
  },

  setPaid(ids, paid) {
    const set = new Set(ids);
    state.entries.forEach((e) => { if (set.has(e.id)) { e.paid = paid; e.updatedAt = Date.now(); } });
    commit();
  },

  /** m: 0–11 */
  entriesForMonth(y, m) {
    const prefix = `${y}-${String(m + 1).padStart(2, '0')}-`;
    return state.entries
      .filter((e) => e.date.startsWith(prefix))
      .sort((a, b) => (b.date.localeCompare(a.date)) || (b.createdAt - a.createdAt));
  },

  // ---------- Ajustes y copias ----------
  setSetting(key, value) { state.settings[key] = value; commit(); },

  exportJSON() {
    return JSON.stringify({ app: 'horas', exportedAt: new Date().toISOString(), ...state }, null, 2);
  },

  importJSON(text) {
    const data = JSON.parse(text);
    if (!data || !Array.isArray(data.houses) || !Array.isArray(data.entries)) {
      throw new Error('El archivo no es una copia válida');
    }
    state = normalize(data);
    commit();
    return { houses: state.houses.length, entries: state.entries.length };
  },

  /** Añade jornadas de un CSV exportado por la app (sin borrar nada ni duplicar).
   *  rows: [{ house, date, hours, rate, paid, note }] */
  importRows(rows) {
    let added = 0, skipped = 0, newHouses = 0;
    const byName = (n) => state.houses.find((h) => h.name.trim().toLowerCase() === n.trim().toLowerCase());
    for (const r of rows) {
      let h = byName(r.house);
      if (!h) {
        const used = new Set(state.houses.map((x) => x.color));
        h = { id: uid(), name: r.house.trim(), rate: round2(r.rate), archived: false, createdAt: Date.now(),
          color: HOUSE_COLORS.find((c) => !used.has(c)) || HOUSE_COLORS[state.houses.length % HOUSE_COLORS.length] };
        state.houses.push(h);
        newHouses++;
      }
      const hours = roundMinute(r.hours), rate = round2(r.rate), note = String(r.note || '').trim();
      const dup = state.entries.some((e) => e.houseId === h.id && e.date === r.date
        && Math.abs(e.hours - hours) < 1e-6 && e.rate === rate && (e.note || '') === note);
      if (dup) { skipped++; continue; }
      state.entries.push({ id: uid(), houseId: h.id, date: r.date, hours, rate, note, paid: !!r.paid,
        createdAt: Date.now() + added, updatedAt: Date.now() });
      added++;
    }
    commit();
    return { added, skipped, newHouses };
  },

  reset() {
    state = clone(DEFAULT_STATE);
    commit();
  },
};

// En modo lectura no se permite modificar nada (la comprobación va antes de tocar los datos).
for (const k of ['saveHouse', 'setArchived', 'deleteHouse', 'saveEntry', 'deleteEntry', 'restoreEntry',
  'togglePaid', 'setPaid', 'setSetting', 'importJSON', 'importRows', 'reset']) {
  const fn = store[k];
  store[k] = function guarded(...args) {
    if (viewing) throw new Error('Estás viendo datos compartidos (solo lectura)');
    return fn.apply(this, args);
  };
}
