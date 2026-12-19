import { useEffect, useMemo, useRef, useState } from 'react';
import { Back, Locate, Pin, Search, Star, Stop, Clock, Close } from './Icons.jsx';
import LineBadge from './LineBadge.jsx';
import { norm } from '../util.js';

const BBOX = '0.15,40.50,1.66,41.60';

export function searchStops(stops, q, limit = 8) {
  const tokens = norm(q).split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const out = [];
  for (const s of stops) {
    const n = s.norm;
    if (tokens.every((t) => n.includes(t))) {
      const score = (n.startsWith(tokens[0]) ? 0 : 1) + n.length / 200;
      out.push([score, s]);
    }
  }
  return out.sort((a, b) => a[0] - b[0]).slice(0, limit).map((x) => x[1]);
}

async function geocode(q, signal) {
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&bbox=${BBOX}&lat=41.1&lon=1.2`;
  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const js = await res.json();
  return js.features.map((f) => {
    const p = f.properties;
    const main = [p.name, p.street && p.housenumber ? `${p.street} ${p.housenumber}` : p.street].filter(Boolean)[0] || p.city;
    const sub = [p.street && p.name ? p.street : null, p.city || p.town || p.village, p.county].filter(Boolean).join(', ');
    return { kind: 'address', label: main, sub, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] };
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

  const stopHits = useMemo(() => searchStops(stops, q), [stops, q]);

  useEffect(() => {
    if (onlyStops || q.trim().length < 3 || !navigator.onLine) { setAddr([]); return undefined; }
    const ctl = new AbortController();
    const t = setTimeout(() => { geocode(q, ctl.signal).then(setAddr).catch(() => {}); }, 350);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q, onlyStops]);

  const pickStop = (s) => onPick({ kind: 'stop', label: s.name, lat: s.lat, lon: s.lon, group: s.i });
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
        {stopHits.length > 0 && <div className="list-title">Paradas y estaciones</div>}
        {stopHits.map((s) => (
          <button key={s.i} className="row" onClick={() => pickStop(s)}>
            <span className="row-ic"><Stop size={18} /></span>
            <span className="row-main">
              <b>{s.name}</b>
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
