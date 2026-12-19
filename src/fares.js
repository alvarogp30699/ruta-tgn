// Tarifas integradas de la ATM Camp de Tarragona.
// ⚠ Revisa estos datos cuando cambien las tarifas: https://www.atmcamptarragona.cat/tarifes/
//
// Zonas por municipio: SOLO están los confirmados en fuentes oficiales. Si sabes la zona de
// otro municipio, añádelo con su centro aproximado y radio (km).

export const ZONES = [
  // zona 1
  { name: 'Tarragona', zone: '1', lat: 41.1189, lon: 1.2445, r: 6 },
  { name: 'Reus', zone: '1', lat: 41.1561, lon: 1.1069, r: 5 },
  { name: 'Salou', zone: '1', lat: 41.0763, lon: 1.1417, r: 3.2 },
  { name: 'Vila-seca', zone: '1', lat: 41.1110, lon: 1.1450, r: 3 },
  { name: 'La Pineda (Vila-seca)', zone: '1', lat: 41.0805, lon: 1.1820, r: 2 },
  { name: 'PortAventura', zone: '1', lat: 41.0870, lon: 1.1560, r: 1.5 },
  { name: 'Cambrils', zone: '1', lat: 41.0670, lon: 1.0590, r: 4 },
  { name: 'Altafulla', zone: '1', lat: 41.1420, lon: 1.3770, r: 2.5 },
  { name: 'Torredembarra', zone: '1', lat: 41.1460, lon: 1.3970, r: 2.5 },
  { name: 'La Selva del Camp', zone: '1', lat: 41.2140, lon: 1.1430, r: 2.5 },
  // zona 2.1
  { name: 'Mont-roig del Camp', zone: '2.1', lat: 41.0870, lon: 0.9580, r: 3 },
  { name: 'Miami Platja', zone: '2.1', lat: 41.0300, lon: 0.9900, r: 3.5 },
  { name: "L'Hospitalet de l'Infant", zone: '2.1', lat: 40.9930, lon: 0.9230, r: 3.5 },
  { name: "Vandellòs i l'Hospitalet", zone: '2.1', lat: 40.9930, lon: 0.9230, r: 0 }, // nombre del municipio en OSM
  // zona 2.4
  { name: 'El Vendrell', zone: '2.4', lat: 41.2190, lon: 1.5350, r: 3.5 },
  { name: "L'Arboç", zone: '2.4', lat: 41.2650, lon: 1.6000, r: 2 },
];

// Precios con la bonificación del 50 % (1, 2, 3 y 4 zonas; más de 4 zonas se paga como 4).
export const PRICE_TABLES = [
  {
    from: '2026-01-01',
    note: 'Tarifas 2026 con bonificación del 50 %',
    titles: {
      'T-10': [6.75, 13.35, 19.15, 24.20],
      'T-10/30': [5.45, 10.40, 14.95, 17.50],
      'T-50/30': [18.20, 33.50, 47.10, 58.90],
      'T-MES': [25.60, 40.15, 54.25, 67.80],
    },
  },
  {
    // Subida del 4,2 % aprobada; bonificación del 50 % hasta el 30/06/2027.
    // Solo la T-10 de 1 zona (7,05 €) y la T-MES de 1 zona (26,80 €) son cifras publicadas;
    // el resto es una estimación (+4,2 %) hasta que la ATM publique la tabla.
    from: '2027-01-01',
    note: 'Tarifas 2027 (algunas estimadas) con bonificación del 50 %',
    estimated: true,
    titles: {
      'T-10': [7.05, 13.90, 19.95, 25.20],
      'T-10/30': [5.70, 10.85, 15.60, 18.25],
      'T-50/30': [18.95, 34.90, 49.10, 61.35],
      'T-MES': [26.80, 41.85, 56.55, 71.00],
    },
  },
];

const TRIPS = { 'T-10': 10, 'T-10/30': 10, 'T-50/30': 50 };

function dist(a, b, c, d) {
  const x = ((d - b) * Math.PI / 180) * Math.cos(((a + c) / 2) * Math.PI / 180);
  const y = (c - a) * Math.PI / 180;
  return 6371 * Math.hypot(x, y);
}

const nrm = (t) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^(el|la|l'|els|les)\s*/, '').trim();
// municipio (nombre oficial de OSM) -> zona; La Pineda y PortAventura son de Vila-seca/Salou
const BY_TOWN = new Map(ZONES.filter((z) => !/\(|portaventura|miami/i.test(z.name)).map((z) => [nrm(z.name), z]));

/** Zona de una parada: por su municipio si lo sabemos; si no, por cercanía al centro. */
export function zoneOf(p) {
  if (p.zone !== undefined) return p.zone ? { zone: p.zone } : null;   // zona oficial (CSV de la ATM)
  if (p.town) return BY_TOWN.get(nrm(p.town)) || null;
  return zoneAt(p.lat, p.lon);
}

/** Zona de un punto (o null si no está en la tabla). */
export function zoneAt(lat, lon) {
  let best = null, bd = 1e9;
  for (const z of ZONES) {
    const d = dist(lat, lon, z.lat, z.lon);
    if (d <= z.r && d < bd) { bd = d; best = z; }
  }
  return best;
}

function table(date) {
  let t = PRICE_TABLES[0];
  for (const p of PRICE_TABLES) if (date >= p.from) t = p;
  return t;
}

/**
 * Estima la tarifa de un viaje.
 * points: [{lat, lon}] de todas las paradas por las que pasa en vehículo.
 * Devuelve { zones, unknown, perTrip, titles, note, warnings }.
 */
export function estimateFare(points, { date, depMin, arrMin, legsCount }) {
  const zones = new Set();
  let unknown = 0;
  for (const p of points) {
    const z = zoneOf(p);
    if (z) zones.add(z.zone); else unknown++;
  }
  const warnings = [];
  if (unknown && !zones.size) return { zones: 0, unknown: true, warnings: ['Zona desconocida para este recorrido'] };
  const n = Math.min(4, Math.max(1, zones.size));
  const t = table(date);
  const titles = Object.entries(t.titles).map(([name, prices]) => ({
    name, price: prices[n - 1], perTrip: TRIPS[name] ? prices[n - 1] / TRIPS[name] : null,
  }));
  const h = (((depMin % 1440) + 1440) % 1440) / 60;
  const ha = (((arrMin % 1440) + 1440) % 1440) / 60;
  if (h >= 23 || h < 6 || ha >= 23 || ha < 6) warnings.push('Los títulos ATM no valen en los buses nocturnos (23 h – 6 h)');
  const limit = [75, 90, 105, 105][n - 1];
  if (legsCount > 1 && arrMin - depMin > limit) warnings.push(`Con ${n} zona${n > 1 ? 's' : ''} el transbordo gratuito es dentro de ${limit === 75 ? '1 h 15 min' : limit === 90 ? '1 h 30 min' : '1 h 45 min'}; puede que se cobre otro viaje`);
  if (unknown) warnings.push('Parte del recorrido está fuera del sistema integrado ATM o sin zona conocida: el precio puede ser otro');
  if (t.estimated) warnings.push('Precios 2027 parcialmente estimados');
  return {
    zones: n, zoneList: [...zones].sort(), unknown: unknown > 0,
    perTrip: titles.find((x) => x.name === 'T-10').perTrip,
    titles, note: t.note, warnings,
  };
}

/** Tabla de precios vigente para una fecha (YYYY-MM-DD). */
export const priceTable = (date) => table(date);

/**
 * Coste al mes de hacer `trips` viajes de `zones` zonas con cada título (y la mejor combinación).
 * T-10 y T-10/30 valen 10 viajes; T-50/30, 50 viajes en 30 días; T-MES, ilimitado 30 días.
 */
export function monthlyCost(trips, zones, date) {
  const t = table(date).titles;
  const p = (k) => t[k][Math.min(4, Math.max(1, zones)) - 1];
  const opts = [
    { name: 'T-MES', cost: p('T-MES'), detail: 'viajes ilimitados 30 días' },
    { name: 'T-50/30', cost: Math.ceil(trips / 50) * p('T-50/30'), detail: `${Math.ceil(trips / 50)} × T-50/30` },
    { name: 'T-10/30', cost: Math.ceil(trips / 10) * p('T-10/30'), detail: `${Math.ceil(trips / 10)} × T-10/30 (personal, 30 días)` },
    { name: 'T-10', cost: Math.ceil(trips / 10) * p('T-10'), detail: `${Math.ceil(trips / 10)} × T-10 (se puede compartir)` },
  ];
  // combinación: T-50/30 + T-10/30 para el resto
  if (trips > 50) {
    const k = Math.floor(trips / 50), rest = trips - k * 50;
    const c = k * p('T-50/30') + Math.ceil(rest / 10) * p('T-10/30');
    opts.push({ name: 'T-50/30 + T-10/30', cost: c, detail: `${k} × T-50/30 + ${Math.ceil(rest / 10)} × T-10/30` });
  }
  return opts.map((o) => ({ ...o, perTrip: o.cost / Math.max(1, trips) })).sort((a, b) => a.cost - b.cost);
}
