import { numberFor } from './line-numbers.js';

// Cómo se muestra cada línea al usuario.
// Las líneas de la Generalitat (Plana, HIFE…) traen como «número» un código interno (L1758)
// que no aparece en el bus: para esas se enseña el recorrido.

export const isInternalCode = (r) => !r.short || /^L\d{3,}$/.test(r.short);

const AGENCIES = [
  [/plana/i, 'Plana'], [/hife|fuente en segures/i, 'HIFE'], [/hispano igualadina/i, 'Igualadina'],
  [/alsina graells/i, 'Alsa'], [/penedès|penedes/i, 'Autocars del Penedès'], [/masats/i, 'Masats'],
  [/priorat/i, 'Bus Priorat'], [/^emt$/i, 'EMT Tarragona'], [/reus transport/i, 'Reus Transport'],
  [/cercan|rodalies/i, 'Rodalies'], [/renfe/i, 'Renfe'], [/marfina/i, 'Marfina'], [/castellví/i, 'Bus Castellví'],
];
export function agencyShort(name = '') {
  for (const [re, v] of AGENCIES) if (re.test(name)) return v;
  return name.replace(/,?\s*(S\.?A\.?U?|S\.?L\.?U?)\.?$/i, '').replace(/^(Autocars|Autocares|Empresa)\s+/i, '').trim() || name;
}

/** Recorrido corto: «Tarragona - Salou - BM Cambrils per La Pineda» → «Tarragona – BM Cambrils». */
export function shortRoute(long = '') {
  const clean = long.replace(/\s*\((hivern|estiu|.*?)\)\s*$/i, '').replace(/\s+per\s+.*$/i, '');
  const parts = clean.split(/\s+[-–]\s+/).filter(Boolean);
  const first = parts[0], last = parts[parts.length - 1];
  if (parts.length <= 2 && clean.length <= 26 && first !== last) return clean.replace(/\s+-\s+/g, ' – ');
  if (first === last && parts.length >= 3) return `${first} – ${parts[Math.floor(parts.length / 2)]} (circular)`;
  if (first === last) return `${first} (circular)`;
  return `${first} – ${last}`;
}

/**
 * Las líneas de la Generalitat llevan el número público dentro del nombre:
 * «(e5) Reus - Salou», «(N1) Reus - Tarragona (SN)», «(Clic.cat) TA5 La Pobla… - Gandesa».
 */
const cache = new Map();
export function parseLong(long = '') {
  if (cache.has(long)) return cache.get(long);
  let code = null, rest = long.trim();
  const m = rest.match(/^\(([^)]{1,10})\)\s*(.*)$/);
  if (m) {
    if (/clic/i.test(m[1])) {
      const t = m[2].match(/^([A-Z]{1,3}\d{1,3}[a-z]?)\s+(.*)$/);
      if (t) { code = t[1]; rest = t[2]; } else rest = m[2];
    } else if (m[1].length <= 6) { code = m[1]; rest = m[2]; }
  }
  const night = /\(SN\)/.test(rest);
  rest = rest.replace(/\s*\(SN\)/, '').replace(/\bECT\b/g, 'Estació del Camp').replace(/\s{2,}/g, ' ').trim();
  const out = { code, rest, night };
  cache.set(long, out);
  return out;
}

export function lineLabel(r) {
  if (!r) return '';
  const n = numberFor(r.id);
  if (n) return n;
  if (!isInternalCode(r)) return r.short;
  const p = parseLong(r.long);
  return p.code || shortRoute(p.rest) || r.short || '?';
}

/** ¿El distintivo es largo (recorrido) en vez de un número corto? */
export const longBadge = (r) => !numberFor(r.id) && isInternalCode(r) && !parseLong(r.long).code;

export function lineTitle(r) {
  if (!r) return '';
  if (!isInternalCode(r)) return r.long || r.short || agencyShort(r.agency);
  const p = parseLong(r.long);
  // si el bus lleva otro número, el código de la Generalitat (e6, N1…) se queda al lado del recorrido
  const code = numberFor(r.id) && p.code ? `${p.code} · ` : '';
  return `${code}${p.rest || r.short}${p.night ? ' · nocturno' : ''}`;
}
