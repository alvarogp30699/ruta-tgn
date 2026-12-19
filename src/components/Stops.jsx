import { useEffect, useState } from 'react';
import { call } from '../api.js';
import LineBadge from './LineBadge.jsx';
import MapView from './MapView.jsx';
import PlacePicker, { gpsPlace } from './PlacePicker.jsx';
import StopsMap from './StopsMap.jsx';
import { Back, Locate, Search, Star, Stop, Chevron } from './Icons.jsx';
import { hm, madridNow, addDays } from '../util.js';

function Countdown({ t, now }) {
  const d = t - now;
  if (d <= 0) return <span className="cd now">ya</span>;
  if (d < 60) return <span className={`cd ${d <= 5 ? 'soon' : ''}`}>{d} min</span>;
  return <span className="cd">{hm(t)}</span>;
}

export function StopBoard({ stop, routes, isFav, onFav, onBack, onPlanFrom, onLine }) {
  const [deps, setDeps] = useState(null);
  const [clock, setClock] = useState(madridNow());
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const n = madridNow();
      setClock(n);
      const today = await call('departures', { group: stop.i, date: n.date, time: n.min, span: 180 });
      let list = today;
      if (list.length < 8) { // de madrugada: añade las primeras de mañana
        const tomorrow = await call('departures', { group: stop.i, date: addDays(n.date, 1), time: 0, span: 600 });
        list = list.concat(tomorrow.map((d) => ({ ...d, time: d.time + 1440 })));
      }
      if (alive) setDeps(list.slice(0, 40));
    };
    load();
    const t = setInterval(load, 30000);
    return () => { alive = false; clearInterval(t); };
  }, [stop.i]);

  return (
    <div className="detail">
      <div className="detail-map">
        <MapView point={stop} height="26vh" />
        <button className="fab-back" onClick={onBack} aria-label="Volver"><Back /></button>
      </div>
      <div className="detail-body">
        <div className="detail-sum">
          <div>
            <div className="stop-title">{stop.name}</div>
            {stop.town && <div className="muted small">{stop.town}</div>}
            <div className="badges">{stop.routes.map((r) => <button key={r} className="badge-btn" onClick={() => onLine?.(r)}><LineBadge route={routes[r]} size="sm" /></button>)}</div>
          </div>
          <button className={`round-btn ${isFav ? 'fav-on' : ''}`} onClick={onFav} aria-label="Favorito"><Star on={isFav} size={19} /></button>
        </div>
        <button className="btn-secondary full" onClick={onPlanFrom}>Planificar ruta desde aquí</button>
        <div className="list-title">Próximas salidas</div>
        {deps === null && <p className="empty">Cargando…</p>}
        {deps && !deps.length && <p className="empty">No hay salidas en las próximas horas.</p>}
        <ul className="deps">
          {deps && deps.map((d, i) => (
            <li key={i} className="dep">
              <button className="badge-btn" onClick={() => onLine?.(d.route)}><LineBadge route={routes[d.route]} /></button>
              <span className="dep-hs">{d.headsign}<small>{hm(d.time)}{d.time >= 1440 ? ' (mañana)' : ''}</small></span>
              <Countdown t={d.time} now={clock.min} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default function StopsTab({ stops, routes, favStops, onOpen }) {
  const [picker, setPicker] = useState(false);
  const [near, setNear] = useState(null);
  const [msg, setMsg] = useState('');
  const [mapMode, setMapMode] = useState(false);
  const [center, setCenter] = useState(null);
  const findNear = async () => {
    setMsg('Buscando tu ubicación…');
    try {
      const p = await gpsPlace();
      setCenter(p);
      const list = (await call('nearby', { lat: p.lat, lon: p.lon, radius: 800, limit: 12 })).map((n) => ({ ...n, stop: n.group }));
      setNear(list);
      setMsg(list.length ? '' : 'No hay paradas a menos de 800 m');
    } catch (e) { setMsg(e.message); }
  };
  return (
    <div className="page">
      <div className="title-row">
        <h1 className="page-title">Paradas</h1>
        <div className="seg mini-seg">
          <button className={!mapMode ? 'on' : ''} onClick={() => setMapMode(false)}>Lista</button>
          <button className={mapMode ? 'on' : ''} onClick={() => setMapMode(true)}>Mapa</button>
        </div>
      </div>
      {mapMode && <StopsMap stops={stops} routes={routes} center={center} onOpen={onOpen} />}
      {!mapMode && <>
      <button className="fake-search" onClick={() => setPicker(true)}><Search size={18} /> Buscar parada o estación</button>
      <button className="row card-row" onClick={findNear}>
        <span className="row-ic accent"><Locate size={18} /></span>
        <span className="row-main"><b>Paradas cerca de mí</b><small>{msg || 'Usa el GPS para ver las más cercanas'}</small></span>
      </button>
      {near && near.length > 0 && <div className="list-title">Cerca de ti</div>}
      {near && near.map((n) => {
        const s = stops[n.stop];
        return (
          <button key={n.stop} className="row card-row" onClick={() => onOpen(s)}>
            <span className="row-ic"><Stop size={18} /></span>
            <span className="row-main"><b>{s.name}</b>{s.town && <small>{s.town}</small>}<span className="badges">{s.routes.slice(0, 6).map((r) => <LineBadge key={r} route={routes[r]} size="sm" icon={false} />)}</span></span>
            <span className="row-end">{Math.round(n.dist)} m</span>
          </button>
        );
      })}
      <div className="list-title">Paradas favoritas</div>
      {!favStops.length && <p className="empty small">Toca la ★ dentro de una parada para tenerla aquí.</p>}
      {favStops.map((s) => {
        if (!s) return null;
        return (
          <button key={s.i} className="row card-row" onClick={() => onOpen(s)}>
            <span className="row-ic star"><Star on size={18} /></span>
            <span className="row-main"><b>{s.name}</b><span className="badges">{s.routes.slice(0, 6).map((r) => <LineBadge key={r} route={routes[r]} size="sm" icon={false} />)}</span></span>
            <Chevron size={18} className="muted" />
          </button>
        );
      })}
      </>}
      {picker && (
        <PlacePicker title="Parada" onlyStops allowGps={false} stops={stops} routes={routes}
          onClose={() => setPicker(false)} onPick={(p) => { setPicker(false); onOpen(stops[p.group]); }} />
      )}
    </div>
  );
}
