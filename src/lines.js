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

export function lineLabel(r) {
  if (!r) return '';
  if (isInternalCode(r)) return shortRoute(r.long) || r.short || '?';
  return r.short;
}

export function lineTitle(r) {
  return r.long || r.short || agencyShort(r.agency);
}
