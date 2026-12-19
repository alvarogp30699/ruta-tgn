import { useEffect, useMemo, useRef, useState } from 'react';
import { Back, Locate, Pin, Search, Star, Stop, Clock, Close } from './Icons.jsx';
import LineBadge from './LineBadge.jsx';
import { norm } from '../util.js';

const BBOX = '0.15,40.50,1.66,41.60';

/**
 * Busca paradas por nombre y por municipio.
 * Si lo escrito es un municipio («salou»), devuelve todas sus paradas.
 */
export function searchStops(stops, q, limit = 30) {
  const nq = norm(q).trim().replace(/\s+/g, ' ');
  const tokens = nq.split(' ').filter(Boolean);
  if (!tokens.length) return { list: [], town: null, towns: [] };
  // municipios que empiezan por lo escrito (para sugerir «ver todas las paradas de…»)
  const townCount = new Map();
  for (const s of stops) if (s.tnorm && s.tnorm.startsWith(nq)) townCount.set(s.town, (townCount.get(s.town) || 0) + 1);
  const towns = [...townCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([name, n]) => ({ name, n }));
  const exact = stops.find((s) => s.tnorm && s.tnorm === nq);
  if (exact) {
    const list = stops.filter((s) => s.tnorm === nq).sort((a, b) => b.routes.length - a.routes.length || a.name.localeCompare(b.name, 'es'));
    return { list, town: exact.town, towns: [] };
  }
  const out = [];
  for (const s of stops) {
    const text = `${s.norm} ${s.tnorm || ''}`;
    if (!tokens.every((t) => text.includes(t))) continue;
    const inName = tokens.every((t) => s.norm.includes(t));
    const score = (s.norm.startsWith(tokens[0]) ? 0 : inName ? 1 : 2) - Math.min(s.routes.length, 10) / 100;
    out.push([score, s]);
  }
  return { list: out.sort((a, b) => a[0] - b[0]).slice(0, limit).map((x) => x[1]), town: null, towns };
}

async function geocode(q, signal) {
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&bbox=${BBOX}&lat=41.1&lon=1.2`;
  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const js = await res.json();
  return js.features.map((f) => {
    const p = f.properties;
    const main = [p.name, p.street && p.housenumber ? `${p.street} ${p.housenumber}` : p.street].filter(Boolean)[0] || p.city;
    const city = p.city || p.town || p.village || p.district || '';
    // la población forma parte del nombre: «Constantí» a secas puede ser una calle de Reus
    const label = city && city !== main ? `${main}, ${city}` : main;
    const sub = [p.street && p.name ? p.street : null, p.county].filter(Boolean).join(', ');
    return { kind: 'address', label, sub, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], osmType: p.osm_value };
  });
}

export function gpsPlace() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Este dispositivo no permite ubicación'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ kind: 'gps', label: 'Mi ubicación', lat: p.coords.latitude, lon: p.coords.longitude }),
      () => reject(new Error('No se ha podido obtener tu ubicación')),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  });
}

export default function PlacePicker({ title, stops, routes, favorites = [], recents = [], onPick, onClose, allowGps = true, onlyStops = false }) {
  const [q, setQ] = useState('');
  const [addr, setAddr] = useState([]);
  const [msg, setMsg] = useState('');
  const inputRef = useRef(null);
  useEffect(() => { setTimeout(() => inputRef.current?.focus(), 60); }, []);

  const found = useMemo(() => searchStops(stops, q), [stops, q]);
  // municipios que coinciden con lo escrito (destino = cualquier parada del pueblo)
  const townHits = useMemo(() => {
    const nq = norm(q).trim();
    if (nq.length < 2 || onlyStops) return [];
    const m = new Map();
    for (const s of stops) {
      if (!s.tnorm || !s.tnorm.startsWith(nq)) continue;
      const t = m.get(s.town) || { town: s.town, n: 0, lat: 0, lon: 0 };
      t.n++; t.lat += s.lat; t.lon += s.lon;
      m.set(s.town, t);
    }
    return [...m.values()].map((t) => ({ ...t, lat: t.lat / t.n, lon: t.lon / t.n }))
      .sort((a, b) => (norm(a.town) === nq ? -1 : 0) - (norm(b.town) === nq ? -1 : 0) || b.n - a.n).slice(0, 3);
  }, [stops, q, onlyStops]);
  const stopHits = found.list;

  useEffect(() => {
    if (onlyStops || q.trim().length < 3 || !navigator.onLine) { setAddr([]); return undefined; }
    const ctl = new AbortController();
    const t = setTimeout(() => { geocode(q, ctl.signal).then(setAddr).catch(() => {}); }, 350);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q, onlyStops]);

  const pickStop = (s) => onPick({ kind: 'stop', label: s.name, sub: s.town, lat: s.lat, lon: s.lon, group: s.i });
  const useGps = async () => {
    setMsg('Buscando tu ubicación…');
    try { onPick(await gpsPlace()); } catch (e) { setMsg(e.message); }
  };

  return (
    <div className="sheet">
      <div className="sheet-head">
        <button className="icon-btn" onClick={onClose} aria-label="Volver"><Back /></button>
        <div className="search-field">
          <Search size={18} />
          <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)}
            placeholder={onlyStops ? 'Nombre de la parada' : `${title}: parada, calle o lugar`} />
          {q && <button className="icon-btn sm" onClick={() => setQ('')} aria-label="Borrar"><Close size={16} /></button>}
        </div>
      </div>
      <div className="sheet-body">
        {!q && allowGps && (
          <button className="row" onClick={useGps}>
            <span className="row-ic accent"><Locate size={18} /></span>
            <span className="row-main"><b>Mi ubicación</b><small>{msg || 'Usar el GPS del móvil'}</small></span>
          </button>
        )}
        {!q && favorites.length > 0 && <div className="list-title">Favoritos</div>}
        {!q && favorites.map((f, i) => (
          <button key={`f${i}`} className="row" onClick={() => onPick(f)}>
            <span className="row-ic star"><Star on size={18} /></span>
            <span className="row-main"><b>{f.name || f.label}</b><small>{f.label}</small></span>
          </button>
        ))}
        {!q && recents.length > 0 && <div className="list-title">Recientes</div>}
        {!q && recents.map((f, i) => (
          <button key={`r${i}`} className="row" onClick={() => onPick(f)}>
            <span className="row-ic"><Clock size={18} /></span>
            <span className="row-main"><b>{f.label}</b>{f.sub && <small>{f.sub}</small>}</span>
          </button>
        ))}
        {townHits.length > 0 && <div className="list-title">Municipios</div>}
        {townHits.map((t) => (
          <button key={`t${t.town}`} className="row" onClick={() => onPick({ kind: 'town', town: t.town, label: t.town, sub: 'municipio', lat: t.lat, lon: t.lon })}>
            <span className="row-ic accent"><Pin size={18} /></span>
            <span className="row-main"><b>{t.town}</b><small>Municipio · la parada más cómoda de las {t.n}</small></span>
          </button>
        ))}
        {found.towns.length > 0 && (
          <div className="town-chips">
            {found.towns.map((t) => (
              <button key={t.name} className="town-chip" onClick={() => setQ(t.name)}>Todas las paradas de <b>{t.name}</b> · {t.n}</button>
            ))}
          </div>
        )}
        {stopHits.length > 0 && <div className="list-title">{found.town ? `Paradas en ${found.town} · ${stopHits.length}` : 'Paradas y estaciones'}</div>}
        {stopHits.map((s) => (
          <button key={s.i} className="row" onClick={() => pickStop(s)}>
            <span className="row-ic"><Stop size={18} /></span>
            <span className="row-main">
              <b>{s.name}</b>
              {s.town && <small>{s.town}</small>}
              <span className="badges">{s.routes.slice(0, 6).map((r) => <LineBadge key={r} route={routes[r]} size="sm" icon={false} />)}{s.routes.length > 6 && <small>+{s.routes.length - 6}</small>}</span>
            </span>
          </button>
        ))}
        {addr.length > 0 && <div className="list-title">Direcciones y lugares</div>}
        {addr.map((a, i) => (
          <button key={`a${i}`} className="row" onClick={() => onPick(a)}>
            <span className="row-ic"><Pin size={18} /></span>
            <span className="row-main"><b>{a.label}</b>{a.sub && <small>{a.sub}</small>}</span>
          </button>
        ))}
        {q && !stopHits.length && !addr.length && (
          <p className="empty">Sin resultados para «{q}».{!onlyStops && !navigator.onLine && ' Sin conexión solo se pueden buscar paradas.'}</p>
        )}
      </div>
    </div>
  );
}
