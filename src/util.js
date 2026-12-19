export function madridNow() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
    }).formatToParts(new Date()).map((p) => [p.type, p.value]),
  );
  const h = Number(parts.hour) % 24;
  return { date: `${parts.year}-${parts.month}-${parts.day}`, min: h * 60 + Number(parts.minute) };
}

export const pad = (n) => String(n).padStart(2, '0');
export const hm = (m) => `${pad(Math.floor((((m % 1440) + 1440) % 1440) / 60))}:${pad(((m % 60) + 60) % 60)}`;
export const dayOffset = (m) => Math.floor(m / 1440);

export function dur(m) {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

export function addDays(date, n) {
  const [y, mo, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, mo - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

const DAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export function niceDate(date) {
  const today = madridNow().date;
  if (date === today) return 'Hoy';
  if (date === addDays(today, 1)) return 'Mañana';
  const [y, m, d] = date.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DAYS[wd]} ${d} ${MONTHS[m - 1]}`;
}

export const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ');

export function distM(lat1, lon1, lat2, lon2) {
  const x = ((lon2 - lon1) * Math.PI / 180) * Math.cos(((lat1 + lat2) / 2) * Math.PI / 180);
  const y = (lat2 - lat1) * Math.PI / 180;
  return 6371000 * Math.hypot(x, y);
}

export function store(key, fallback) {
  try { const v = localStorage.getItem(`rtgn:${key}`); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}
export function save(key, value) {
  try { localStorage.setItem(`rtgn:${key}`, JSON.stringify(value)); } catch { /* sin almacenamiento */ }
}

export function placeLabel(p) { return p ? p.label : ''; }
export const samePlace = (a, b) => a && b && a.label === b.label && Math.abs(a.lat - b.lat) < 1e-5;

export const euro = (v) => (v == null ? '' : `${v.toFixed(2).replace('.', ',')} €`);
