// Ruta a pie real por las calles (Valhalla sobre OpenStreetMap, servicio público y gratuito).
// Solo se usa en el detalle del viaje; si no hay conexión se queda la estimación en línea recta.

const URL = 'https://valhalla1.openstreetmap.de/route';
const mem = new Map();

function decode6(str) {
  const out = [];
  let i = 0, lat = 0, lon = 0;
  while (i < str.length) {
    for (const k of [0, 1]) {
      let shift = 0, res = 0, b;
      do { b = str.charCodeAt(i++) - 63; res |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      const d = res & 1 ? ~(res >> 1) : res >> 1;
      if (k === 0) lat += d; else lon += d;
    }
    out.push([lon / 1e6, lat / 1e6]);
  }
  return out;
}

const key = (a, b) => `${a.lat.toFixed(5)},${a.lon.toFixed(5)}>${b.lat.toFixed(5)},${b.lon.toFixed(5)}`;

/** { min, coords, m } o null si no se puede calcular. */
export async function walkRoute(a, b) {
  const k = key(a, b);
  if (mem.has(k)) return mem.get(k);
  try {
    const cached = sessionStorage.getItem(`walk:${k}`);
    if (cached) { const v = JSON.parse(cached); mem.set(k, v); return v; }
  } catch { /* sin almacenamiento */ }
  if (!navigator.onLine) return null;
  const body = {
    locations: [{ lat: a.lat, lon: a.lon }, { lat: b.lat, lon: b.lon }],
    costing: 'pedestrian',
    costing_options: { pedestrian: { walking_speed: 4.5 } },
    directions_options: { units: 'kilometers', language: 'es-ES' },
    directions_type: 'none',
  };
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 6000);
  try {
    const res = await fetch(URL, { method: 'POST', body: JSON.stringify(body), signal: ctl.signal });
    if (!res.ok) return null;
    const js = await res.json();
    const trip = js.trip;
    const v = {
      min: Math.max(1, Math.round(trip.summary.time / 60)),
      m: Math.round(trip.summary.length * 1000),
      coords: trip.legs.flatMap((l) => decode6(l.shape)),
    };
    mem.set(k, v);
    try { sessionStorage.setItem(`walk:${k}`, JSON.stringify(v)); } catch { /* lleno */ }
    return v;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}
