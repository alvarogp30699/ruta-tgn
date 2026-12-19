import { useEffect, useMemo, useState } from 'react';
import { call } from './api.js';
import PlacePicker, { gpsPlace } from './components/PlacePicker.jsx';
import { JourneyCard, JourneyDetail } from './components/Journey.jsx';
import StopsTab, { StopBoard } from './components/Stops.jsx';
import LinesTab, { LineView } from './components/Lines.jsx';
import { Swap, Route, Stop, Info, Star, Walk, Chevron, Arrow, Bus, Share } from './components/Icons.jsx';
import { madridNow, niceDate, norm, store, save, addDays, dur, pad, distM } from './util.js';

const DATA_URL = new URL('data/network.json', document.baseURI).href;

// ── enlaces compartibles: ?de=lat,lon,nombre&a=lat,lon,nombre ──
const encPlace = (p) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)},${p.kind === 'stop' ? 's' : p.kind === 'town' ? 't' : 'a'},${p.kind === 'town' ? p.town : p.label}`;
function decPlace(v) {
  if (!v) return null;
  const [lat, lon, k, ...rest] = v.split(',');
  const label = rest.join(',');
  if (!label || Number.isNaN(+lat) || Number.isNaN(+lon)) return null;
  if (k === 't') return { kind: 'town', town: label, label, sub: 'municipio', lat: +lat, lon: +lon };
  return { kind: k === 's' ? 'stop' : 'address', label, lat: +lat, lon: +lon };
}
function shareLink(from, to) {
  if (!from || !to || from.kind === 'gps' || to.kind === 'gps') return location.href.split('?')[0];
  const u = new URL(location.href.split('?')[0]);
  u.searchParams.set('de', encPlace(from));
  u.searchParams.set('a', encPlace(to));
  return u.toString();
}
function fromUrl() {
  const q = new URLSearchParams(location.search);
  const de = decPlace(q.get('de')), a = decPlace(q.get('a'));
  if (de || a) history.replaceState(null, '', location.pathname);
  return { de, a };
}
const shared = fromUrl();

export default function App() {
  const [net, setNet] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const [tab, setTab] = useState('ruta');
  const [from, setFrom] = useState(() => shared.de || store('from', null));
  const [to, setTo] = useState(() => shared.a || store('to', null));
  const [picker, setPicker] = useState(null);
  const [when, setWhen] = useState(() => { const n = madridNow(); return { mode: 'now', date: n.date, time: `${pad(Math.floor(n.min / 60))}:${pad(n.min % 60)}` }; });
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState(null);
  const [stop, setStop] = useState(null);
  const [line, setLine] = useState(null);
  const [favRoutes, setFavRoutes] = useState(() => store('favRoutes', []));
  const [favStopsRaw, setFavStopsRaw] = useState(() => store('favStops2', []));
  const [recents, setRecents] = useState(() => store('recents', []).filter((p) => p.kind !== 'stop' || p.stop == null));
  const [settings, setSettings] = useState(() => ({ maxWalkM: 1000, maxTransfers: 3, modes: 'all', ...store('settings', {}) }));
  const [toast, setToast] = useState('');

  useEffect(() => {
    call('init', { url: DATA_URL }).then((d) => {
      const groups = d.groups.map(([name, lat, lon, routes, town], i) => ({ i, name, lat, lon, routes, town: town || '', norm: norm(name), tnorm: norm(town || '') }));
      const stops = d.stops.map(([name, lat, lon, town], i) => ({ i, name, lat, lon, town }));
      setNet({ ...d, groups, stops });
    }).catch((e) => setLoadErr(e.message));
  }, []);

  useEffect(() => save('from', from), [from]);
  useEffect(() => save('to', to), [to]);
  useEffect(() => save('favRoutes', favRoutes), [favRoutes]);
  useEffect(() => save('favStops2', favStopsRaw), [favStopsRaw]);
  useEffect(() => save('recents', recents), [recents]);
  useEffect(() => save('settings', settings), [settings]);
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(''), 2500); return () => clearTimeout(t); }, [toast]);

  // grupo de paradas por nombre y posición (los índices cambian con cada actualización de datos)
  const findGroup = (name, lat, lon) => {
    if (!net) return null;
    const k = norm(name);
    let best = null, bd = 600;
    for (const g of net.groups) {
      if (g.norm !== k) continue;
      const d = distM(lat, lon, g.lat, g.lon);
      if (d < bd) { bd = d; best = g; }
    }
    return best;
  };
  const favStops = useMemo(() => favStopsRaw.map((f) => findGroup(f.name, f.lat, f.lon)).filter(Boolean), [favStopsRaw, net]); // eslint-disable-line

  const rememberPlace = (p) => {
    if (p.kind === 'gps') return;
    setRecents((r) => [p, ...r.filter((x) => x.label !== p.label)].slice(0, 6));
  };
  const asQuery = (p) => (p.kind === 'stop' ? { name: p.label, lat: p.lat, lon: p.lon } : p.kind === 'town' ? { town: p.town, lat: p.lat, lon: p.lon } : { lat: p.lat, lon: p.lon });

  async function search(opts = {}) {
    if (!from || !to || !net) return;
    setBusy(true);
    setSel(null);
    let a = from, b = to;
    try {
      // «Mi ubicación» se pide de nuevo en cada búsqueda
      if (a.kind === 'gps') { a = await gpsPlace(); setFrom(a); }
      if (b.kind === 'gps') { b = await gpsPlace(); setTo(b); }
    } catch (e) { setToast(e.message); }
    let date = when.date, time;
    if (when.mode === 'now') { const n = madridNow(); date = n.date; time = n.min; }
    else { const [h, m] = when.time.split(':').map(Number); time = h * 60 + m; }
    if (opts.time != null) { time = opts.time; date = opts.date ?? date; }
    try {
      const r = await call('plan', {
        from: asQuery(a), to: asQuery(b),
        opts: { date, time, arriveBy: when.mode === 'arr' && opts.time == null, ...settings, count: 6 },
      });
      if (opts.append && res) {
        const keys = new Set(res.journeys.map((j) => j.key));
        setRes({ ...res, journeys: res.journeys.concat(r.journeys.filter((j) => !keys.has(j.key)).map((j) => ({ ...j, tags: undefined }))) });
      } else setRes(r);
    } catch (e) {
      setRes({ journeys: [], error: e.message });
    }
    setBusy(false);
  }

  // la búsqueda se lanza al cambiar origen/destino/hora (no al refrescar el GPS)
  const fromKey = from && (from.kind === 'gps' ? 'gps' : from.label + from.lat);
  const toKey = to && (to.kind === 'gps' ? 'gps' : to.label + to.lat);
  useEffect(() => { if (from && to && net) search(); /* eslint-disable-next-line */ }, [fromKey, toKey, net, when.mode, when.date, when.time, settings]);

  const isFavRoute = from && to && favRoutes.some((f) => f.from.label === from.label && f.to.label === to.label);
  const toggleFavRoute = () => {
    if (isFavRoute) setFavRoutes(favRoutes.filter((f) => !(f.from.label === from.label && f.to.label === to.label)));
    else setFavRoutes([...favRoutes, { from, to }]);
  };
  const favPlaces = useMemo(() => {
    const m = new Map();
    favRoutes.forEach((f) => [f.from, f.to].forEach((p) => p.kind !== 'gps' && m.set(p.label, p)));
    favStops.forEach((g) => m.set(g.name, { kind: 'stop', label: g.name, sub: g.town, lat: g.lat, lon: g.lon }));
    return [...m.values()].slice(0, 8);
  }, [favRoutes, favStops]);

  const shareSearch = async () => {
    const url = shareLink(from, to);
    try { await navigator.share({ title: `${from.label} → ${to.label}`, url }); } catch {
      try { await navigator.clipboard.writeText(url); setToast('Enlace copiado'); } catch { /* nada */ }
    }
  };

  if (loadErr) {
    return <div className="center-msg"><h2>No hay horarios</h2><p>{loadErr}</p><p className="muted">Genera los datos con <code>npm run data</code> o espera a que el proceso automático los publique.</p></div>;
  }
  if (!net) return <div className="center-msg"><div className="spinner" /><p>Cargando horarios…</p></div>;

  const openStopByName = (name) => {
    const g = net.groups.find((x) => x.name === name);
    if (g) { setLine(null); setStop(g); }
  };

  // pantallas de detalle (la línea se abre por encima de todo)
  if (line != null) {
    return <LineView route={line} routes={net.routes} onBack={() => setLine(null)} onStop={openStopByName} />;
  }
  if (sel) {
    return <JourneyDetail j={sel} date={res.date} routes={net.routes} stops={net.stops} from={from} to={to}
      onBack={() => setSel(null)} onLine={setLine} shareUrl={shareLink(from, to)} />;
  }
  if (stop) {
    const fav = favStopsRaw.some((f) => norm(f.name) === stop.norm && distM(f.lat, f.lon, stop.lat, stop.lon) < 600);
    return (
      <StopBoard stop={stop} routes={net.routes} isFav={fav} onLine={setLine}
        onFav={() => setFavStopsRaw(fav
          ? favStopsRaw.filter((f) => !(norm(f.name) === stop.norm && distM(f.lat, f.lon, stop.lat, stop.lon) < 600))
          : [...favStopsRaw, { name: stop.name, lat: stop.lat, lon: stop.lon }])}
        onBack={() => setStop(null)}
        onPlanFrom={() => { setFrom({ kind: 'stop', label: stop.name, sub: stop.town, lat: stop.lat, lon: stop.lon }); setStop(null); setTab('ruta'); }} />
    );
  }

  const lastDep = res?.journeys?.length ? Math.max(...res.journeys.map((j) => j.dep)) : null;

  return (
    <div className="app">
      <main className="content">
        {tab === 'ruta' && (
          <div className="page">
            <header className="hero">
              <div className="brand"><span className="logo"><Route size={20} /></span>Ruta TGN</div>
              <div className="hero-sub">Bus y tren · {net.meta.region}{settings.modes === 'bus' ? ' · solo bus' : ''}</div>
            </header>

            <section className="card form">
              <div className="ab">
                <div className="ab-fields">
                  <button className="field" onClick={() => setPicker('from')}>
                    <span className="dot-a" /><span className={from ? '' : 'ph'}>{from ? from.label : 'Origen'}{from?.sub && <em className="field-sub"> · {from.sub}</em>}</span>
                  </button>
                  <div className="ab-sep" />
                  <button className="field" onClick={() => setPicker('to')}>
                    <span className="dot-b" /><span className={to ? '' : 'ph'}>{to ? to.label : '¿A dónde vas?'}{to?.sub && <em className="field-sub"> · {to.sub}</em>}</span>
                  </button>
                </div>
                <button className="swap" onClick={() => { setFrom(to); setTo(from); }} aria-label="Intercambiar"><Swap size={20} /></button>
              </div>
              <div className="when">
                <div className="seg">
                  {[['now', 'Ahora'], ['dep', 'Salir a'], ['arr', 'Llegar a']].map(([k, l]) => (
                    <button key={k} className={when.mode === k ? 'on' : ''} onClick={() => setWhen({ ...when, mode: k })}>{l}</button>
                  ))}
                </div>
                {when.mode !== 'now' && (
                  <div className="when-inputs">
                    <input type="date" value={when.date} min={net.meta.start} max={addDays(net.meta.start, net.meta.days - 1)}
                      onChange={(e) => e.target.value && setWhen({ ...when, date: e.target.value })} />
                    <input type="time" value={when.time} onChange={(e) => e.target.value && setWhen({ ...when, time: e.target.value })} />
                  </div>
                )}
              </div>
            </section>

            {!(from && to) && (
              <>
                {favRoutes.length > 0 && <div className="list-title">Rutas favoritas</div>}
                {favRoutes.map((f, i) => (
                  <button key={i} className="row card-row" onClick={() => { setFrom(f.from); setTo(f.to); }}>
                    <span className="row-ic star"><Star on size={18} /></span>
                    <span className="row-main"><b>{f.from.label} → {f.to.label}</b></span>
                    <Chevron size={18} className="muted" />
                  </button>
                ))}
                {favRoutes.length === 0 && (
                  <div className="tip card">
                    <b>Busca tu primera ruta</b>
                    <p>Elige origen y destino: una parada, una calle o tu ubicación. Te diré qué líneas coger, dónde hacer transbordo, a qué hora sale cada una y cuánto cuesta.</p>
                  </div>
                )}
              </>
            )}

            {from && to && (
              <section>
                <div className="res-head">
                  <span>{busy ? 'Buscando…' : res ? `${niceDate(res.date || when.date)}${when.mode === 'arr' ? ` · llegar antes de ${when.time}` : ''}` : ''}</span>
                  <span className="res-actions">
                    <button className="fav-route" onClick={shareSearch} aria-label="Compartir búsqueda"><Share size={16} /></button>
                    <button className={`fav-route ${isFavRoute ? 'on' : ''}`} onClick={toggleFavRoute}><Star on={isFavRoute} size={16} /> {isFavRoute ? 'Guardada' : 'Guardar'}</button>
                  </span>
                </div>
                {res?.walkOnly != null && (
                  <div className="card walk-only"><Walk size={18} /> Andando tardas unos <b>{dur(res.walkOnly)}</b></div>
                )}
                {res && !busy && !res.journeys.length && (
                  <div className="card empty-card">
                    <b>No he encontrado conexión</b>
                    <p>{res.error === 'origen' ? 'No hay paradas cerca del origen.' : res.error === 'destino' ? 'No hay paradas cerca del destino.' : res.error === 'fecha' ? 'No hay horarios cargados para esa fecha.' : 'Prueba con otra hora, o sube la distancia a pie o los transbordos en Ajustes.'}</p>
                  </div>
                )}
                {res?.journeys.map((j) => <JourneyCard key={j.key} j={j} routes={net.routes} stops={net.stops} onClick={() => setSel(j)} />)}
                {res?.journeys.length > 0 && when.mode !== 'arr' && (
                  <button className="btn-secondary full" disabled={busy} onClick={() => search({ time: lastDep + 1, date: res.date, append: true })}>
                    Más tarde <Arrow size={16} />
                  </button>
                )}
              </section>
            )}
          </div>
        )}

        {tab === 'paradas' && <StopsTab stops={net.groups} routes={net.routes} favStops={favStops} onOpen={setStop} />}
        {tab === 'lineas' && <LinesTab routes={net.routes} lines={net.lines} onOpen={setLine} />}

        {tab === 'info' && (
          <div className="page">
            <h1 className="page-title">Ajustes</h1>
            <section className="card settings">
              <label>Transporte
                <div className="seg">
                  <button className={settings.modes === 'all' ? 'on' : ''} onClick={() => setSettings({ ...settings, modes: 'all' })}>Bus y tren</button>
                  <button className={settings.modes === 'bus' ? 'on' : ''} onClick={() => setSettings({ ...settings, modes: 'bus' })}>Solo bus</button>
                </div>
              </label>
              <label>Distancia máxima a pie hasta la parada
                <div className="seg">
                  {[500, 1000, 1500, 2000].map((m) => (
                    <button key={m} className={settings.maxWalkM === m ? 'on' : ''} onClick={() => setSettings({ ...settings, maxWalkM: m })}>{m < 1000 ? `${m} m` : `${m / 1000} km`}</button>
                  ))}
                </div>
              </label>
              <label>Transbordos como máximo
                <div className="seg">
                  {[0, 1, 2, 3].map((n) => (
                    <button key={n} className={settings.maxTransfers === n ? 'on' : ''} onClick={() => setSettings({ ...settings, maxTransfers: n })}>{n === 0 ? 'Directo' : n}</button>
                  ))}
                </div>
              </label>
            </section>
            <div className="list-title">Datos</div>
            <section className="card about">
              <p>Horarios actualizados el <b>{new Date(net.meta.generated).toLocaleString('es-ES', { dateStyle: 'long', timeStyle: 'short' })}</b>, válidos hasta el {niceDate(addDays(net.meta.start, net.meta.days - 1))}.</p>
              <p>{net.groups.length.toLocaleString('es-ES')} paradas · {net.routes.length} líneas</p>
              <ul className="feeds">
                {net.meta.feeds.map((f) => <li key={f.id}><b>{f.name}</b><small>{f.routes} líneas · {f.trips.toLocaleString('es-ES')} viajes · Fuente: {f.attribution}</small></li>)}
              </ul>
              <p className="muted small">Horarios programados, no en tiempo real. Tarifas: ATM Camp de Tarragona (estimación orientativa). Mapa © OpenFreeMap / OpenStreetMap. Direcciones: Photon (Komoot).</p>
            </section>
          </div>
        )}
      </main>

      <nav className="tabbar">
        <button className={tab === 'ruta' ? 'on' : ''} onClick={() => setTab('ruta')}><Route size={22} /><span>Ruta</span></button>
        <button className={tab === 'paradas' ? 'on' : ''} onClick={() => setTab('paradas')}><Stop size={22} /><span>Paradas</span></button>
        <button className={tab === 'lineas' ? 'on' : ''} onClick={() => setTab('lineas')}><Bus size={22} /><span>Líneas</span></button>
        <button className={tab === 'info' ? 'on' : ''} onClick={() => setTab('info')}><Info size={22} /><span>Ajustes</span></button>
      </nav>

      {picker && (
        <PlacePicker title={picker === 'from' ? 'Origen' : 'Destino'} stops={net.groups} routes={net.routes}
          favorites={favPlaces} recents={recents}
          onClose={() => setPicker(null)}
          onPick={(p) => { rememberPlace(p); picker === 'from' ? setFrom(p) : setTo(p); setPicker(null); }} />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
