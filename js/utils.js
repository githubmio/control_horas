// Utilidades puras: formato, fechas, números y descargas.

export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export const pad = (n) => String(n).padStart(2, '0');
export const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayISO = () => toISO(new Date());

/** Redondeo a céntimos sin errores de coma flotante típicos (2.675 → 2.68). */
export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
  'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const monthLabel = (y, m) => `${cap(MONTHS[m])} ${y}`;

export function dayLabel(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const today = todayISO();
  const yest = new Date(); yest.setDate(yest.getDate() - 1);
  if (iso === today) return 'Hoy';
  if (iso === toISO(yest)) return 'Ayer';
  return cap(date.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' }));
}

const moneyFormatters = {};
export function money(n, currency = 'EUR') {
  moneyFormatters[currency] ??= new Intl.NumberFormat('es-ES', {
    style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
  return moneyFormatters[currency].format(round2(n));
}

const numFmt = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
export const num = (n) => numFmt.format(n);
/** Horas → "30'", "1h", "1h 15'" (redondeado al minuto). */
export function hm(h) {
  const total = Math.round((Number(h) || 0) * 60);
  const hh = Math.floor(total / 60), mm = total % 60;
  if (!hh) return `${mm}'`;
  return mm ? `${hh}h ${mm}'` : `${hh}h`;
}
export const hoursFmt = hm;

/** Redondea unas horas al minuto exacto (5 min = 0,0833… h, sin perder precisión). */
export const roundMinute = (h) => Math.round(Number(h) * 60) / 60;

/** 2.5 → "2 h 30 min" */
export function hoursLong(h) {
  const total = Math.round(h * 60);
  const hh = Math.floor(total / 60), mm = total % 60;
  if (!mm) return `${hh} h`;
  if (!hh) return `${mm} min`;
  return `${hh} h ${mm} min`;
}

/** Acepta "1h 15'", "1h15", "45'", "45 min", "2:30", "2,5" o "2.5". Devuelve horas o NaN. */
export function parseHours(str) {
  const s = String(str ?? '').trim().toLowerCase();
  if (!s) return NaN;
  if (/[hm'’]/.test(s)) {
    const m = /^(?:(\d+(?:[.,]\d+)?)\s*h)?\s*(?:(\d+)\s*(?:'|’|m|min|mins|minutos)?)?$/.exec(s);
    if (!m || (m[1] == null && m[2] == null)) return NaN;
    const hh = m[1] != null ? Number(m[1].replace(',', '.')) : 0;
    const mm = m[2] != null ? Number(m[2]) : 0;
    if (m[1] != null && m[2] != null && mm >= 60) return NaN;
    return hh + mm / 60;
  }
  if (s.includes(':')) {
    const [h, m = '0'] = s.split(':');
    const hh = Number(h || 0), mm = Number(m || 0);
    if (!Number.isFinite(hh) || !Number.isFinite(mm) || mm < 0 || mm >= 60) return NaN;
    return hh + mm / 60;
  }
  return Number(s.replace(',', '.'));
}

export const parseNum = (str) => Number(String(str ?? '').trim().replace(',', '.'));

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Comparte el archivo (hoja nativa en móvil) o lo descarga como respaldo. */
export async function shareOrDownload(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  try {
    const file = new File([blob], filename, { type: mime });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: filename });
      return;
    }
  } catch (e) {
    if (e?.name === 'AbortError') return;
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export const HOUSE_COLORS = ['#2563eb', '#059669', '#d97706', '#dc2626', '#7c3aed', '#db2777', '#0891b2', '#475569'];

/** Marca de tiempo (ms) → "ahora mismo", "hace 5 min", "hace 2 h", "el 12/11 a las 10:20". */
export function timeAgo(ms) {
  if (!ms) return '';
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 45) return 'ahora mismo';
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 6 * 3600) return `hace ${Math.round(s / 3600)} h`;
  const d = new Date(ms);
  const today = new Date();
  const hhmm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (d.toDateString() === today.toDateString()) return `hoy a las ${hhmm}`;
  return `el ${pad(d.getDate())}/${pad(d.getMonth() + 1)} a las ${hhmm}`;
}

/** Lee un CSV exportado por la app (Resumen → Exportar CSV): ';', coma decimal, comillas opcionales.
 *  Devuelve [{ house, date, hours, rate, paid, note }] o lanza un error. */
export function parseExportCSV(text) {
  const rows = [];
  let row = [], field = '', q = false;
  const s = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ';') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }

  const start = rows.findIndex((r) => r[0]?.trim() === 'Fecha' && r[1]?.trim() === 'Casa');
  if (start < 0) throw new Error('El archivo no es un CSV exportado por la app');
  const num = (x) => {
    const t = String(x ?? '').trim();
    return Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t);
  };
  const out = [];
  for (const r of rows.slice(start + 1)) {
    if (!r[0]?.trim()) break; // fin de la tabla de jornadas
    const [date, house, , hours, rate, , estado, note] = r.map((x) => (x ?? '').trim());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !house || !(num(hours) > 0) || !(num(rate) >= 0)) {
      throw new Error(`Fila no válida en el CSV: ${r.join(';')}`);
    }
    out.push({ date, house, hours: num(hours), rate: num(rate), paid: /^cobrado$/i.test(estado || ''), note: note || '' });
  }
  if (!out.length) throw new Error('El CSV no tiene jornadas');
  return out;
}
