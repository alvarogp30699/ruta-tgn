import { useEffect, useState } from 'react';
import { walkRoute } from '../walk.js';
import TripMode from './TripMode.jsx';
import LineBadge from './LineBadge.jsx';
import MapView from './MapView.jsx';
import { Back, Walk, Chevron, Bell, Share, ModeIcon, Locate } from './Icons.jsx';
import { hm, dur, dayOffset, addDays, niceDate, pad, euro } from '../util.js';
import { agencyShort, lineLabel, lineTitle } from '../lines.js';

function DayTag({ m }) {
  const d = dayOffset(m);
  return d > 0 ? <span className="day-tag">+{d} día</span> : null;
}

export function JourneyCard({ j, routes, stops, onClick }) {
  const firstRide = j.legs.find((l) => l.type === 'ride');
  return (
    <button className={`card journey ${j.tags?.includes('Recomendada') ? 'recommended' : ''}`} onClick={onClick}>
      {j.tags?.length > 0 && <div className="j-tags">{j.tags.map((t) => <span key={t} className={`j-tag ${t === 'Recomendada' ? 'rec' : 'fast'}`}>{t === 'Recomendada' ? '★ ' : '⚡ '}{t}</span>)}</div>}
      <div className="j-top">
        <span className="j-times">{hm(j.dep)} <span className="arrow">→</span> {hm(j.arr)}<DayTag m={j.arr} /></span>
        <span className="j-dur">{dur(j.duration)}</span>
      </div>
      <div className="j-chain">
        {j.legs.map((l, i) => (
          <span key={i} className="chain-item">
            {i > 0 && <Chevron size={14} className="chain-sep" />}
            {l.type === 'walk'
              ? <span className="walk-chip"><Walk size={15} />{l.min}</span>
              : <LineBadge route={routes[l.route]} />}
          </span>
        ))}
      </div>
      <div className="j-meta">
        Sale <b>{hm(firstRide.dep)}</b> de {stops[firstRide.from].name}
        <span className="dot">·</span>{j.transfers === 0 ? 'Directo' : `${j.transfers} transbordo${j.transfers > 1 ? 's' : ''}`}
        {j.walkMin > 0 && <><span className="dot">·</span>{j.walkMin} min a pie</>}
        {j.fare?.zones > 0 && <><span className="dot">·</span><span className="fare-chip">{j.fare.unknown ? '≈ ' : ''}{j.fare.zones} zona{j.fare.zones > 1 ? 's' : ''} · {euro(j.fare.perTrip)}</span></>}
      </div>
    </button>
  );
}

function icsFor(j, date, routes, stops, from, to) {
  const first = j.legs.find((l) => l.type === 'ride');
  const stamp = (m) => {
    const d = addDays(date, dayOffset(m)).replaceAll('-', '');
    const mm = ((m % 1440) + 1440) % 1440;
    return `${d}T${pad(Math.floor(mm / 60))}${pad(mm % 60)}00`;
  };
  const desc = j.legs.map((l) => (l.type === 'walk'
    ? `A pie ${l.min} min`
    : `${hm(l.dep)} ${lineLabel(routes[l.route])} desde ${stops[l.from].name} (dir. ${l.headsign}) → ${stops[l.to].name} ${hm(l.arr)}`)).join('\\n');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ruta TGN//ES', 'BEGIN:VEVENT',
    `UID:${Date.now()}@ruta-tgn`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART;TZID=Europe/Madrid:${stamp(j.dep)}`, `DTEND;TZID=Europe/Madrid:${stamp(j.arr)}`,
    `SUMMARY:${lineLabel(routes[first.route]) || 'Bus'} ${hm(first.dep)} · ${from.label} → ${to.label}`,
    `LOCATION:${stops[first.from].name}`, `DESCRIPTION:${desc}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Sal ya hacia la parada', 'TRIGGER:-PT10M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
}

export function JourneyDetail({ j, date, routes, stops, from, to, onBack, onLine, shareUrl }) {
  const [open, setOpen] = useState({});
  const [live, setLive] = useState(false);
  const [me, setMe] = useState(null);
  const [walks, setWalks] = useState({});
  // caminos a pie reales (si hay conexión)
  useEffect(() => {
    let alive = true;
    j.legs.forEach((l, i) => {
      if (l.type !== 'walk') return;
      const a = l.from == null ? from : stops[l.from];
      const b = l.to == null ? to : stops[l.to];
      walkRoute(a, b).then((v) => { if (alive && v) setWalks((w) => ({ ...w, [i]: v })); });
    });
    return () => { alive = false; };
  }, [j]); // eslint-disable-line react-hooks/exhaustive-deps
  const jGeo = { ...j, legs: j.legs.map((l, i) => (walks[i] ? { ...l, walkGeom: walks[i].coords } : l)) };
  const remind = () => {
    const blob = new Blob([icsFor(j, date, routes, stops, from, to)], { type: 'text/calendar' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ruta-${hm(j.dep).replace(':', '')}.ics`;
    a.click();
  };
  const share = async () => {
    const text = `${from.label} → ${to.label}, ${niceDate(date).toLowerCase()}\n` + j.legs.map((l) => (l.type === 'walk'
      ? `🚶 ${l.min} min a pie`
      : `🚌 ${hm(l.dep)} ${lineLabel(routes[l.route])} desde ${stops[l.from].name} → ${stops[l.to].name} (${hm(l.arr)})`)).join('\n');
    try { await navigator.share({ title: 'Ruta TGN', text, url: shareUrl }); } catch { navigator.clipboard?.writeText(`${text}\n${shareUrl || ''}`); }
  };

  return (
    <div className="detail">
      <div className="detail-map">
        <MapView journey={jGeo} stops={stops} routes={routes} from={from} to={to} me={live ? me : null} height="38vh" />
        <button className="fab-back" onClick={onBack} aria-label="Volver"><Back /></button>
      </div>
      <div className="detail-body">
        <div className="detail-sum">
          <div>
            <div className="j-times big">{hm(j.dep)} → {hm(j.arr)}<DayTag m={j.arr} /></div>
            <div className="muted">{niceDate(date)} · {dur(j.duration)} · {j.transfers === 0 ? 'directo' : `${j.transfers} transbordo${j.transfers > 1 ? 's' : ''}`}</div>
          </div>
          <div className="detail-actions">
            <button className="round-btn" onClick={remind} title="Recordatorio en el calendario"><Bell size={19} /></button>
            <button className="round-btn" onClick={share} title="Compartir"><Share size={19} /></button>
          </div>
        </div>

        {live
          ? <TripMode j={j} date={date} stops={stops} routes={routes} onPosition={setMe} onStop={() => { setLive(false); setMe(null); }} />
          : <button className="btn-primary full" onClick={() => setLive(true)}><Locate size={18} /> Empezar viaje · te aviso al llegar</button>}

        <ol className="timeline">
          {j.legs[0].type === 'walk' && <li className="tl-place">
            <span className="tl-time">{hm(j.dep)}</span><span className="tl-dot pin-a-dot" />
            <span className="tl-text"><b>{from.label}</b></span>
          </li>}
          {j.legs.map((l, i) => {
            if (l.type === 'walk') {
              const real = walks[i];
              const min = real ? real.min : l.min;
              const next = j.legs[i + 1];
              const prevEnd = i === 0 ? null : (j.legs[i - 1].type === 'ride' ? j.legs[i - 1].arr : j.legs[i - 1].end);
              const tight = real && next?.type === 'ride' && prevEnd != null && prevEnd + real.min > next.dep;
              return (
                <li key={i} className="tl-walk">
                  <span className="tl-time" /><span className="tl-line walk" />
                  <span className="tl-text muted walk-text">
                    <span><Walk size={16} /> Caminar {min} min{real ? ` · ${real.m < 1000 ? `${real.m} m` : `${(real.m / 1000).toFixed(1).replace('.', ',')} km`}` : ''}{l.to != null ? ` hasta ${stops[l.to].name}` : ''}</span>
                    {i === 0 && next?.type === 'ride' && <span className="walk-hint">Sal a las <b>{hm(next.dep - min - 1)}</b> para llegar con margen</span>}
                    {tight && <span className="walk-warn">⚠ Por las calles son {real.min} min: vas muy justo para el de las {hm(next.dep)}</span>}
                  </span>
                </li>
              );
            }
            const r = routes[l.route];
            const mid = l.stops.slice(1, -1);
            return (
              <li key={i} className="tl-ride" style={{ '--c': `#${r.color}` }}>
                {l.wait > 0 && i > 0 && <div className="tl-wait"><span className="tl-time" /><span className="tl-text muted">Espera {l.wait} min</span></div>}
                <div className="tl-row">
                  <span className="tl-time strong">{hm(l.dep)}</span><span className="tl-dot ring" />
                  <span className="tl-text"><b>{stops[l.from].name}</b></span>
                </div>
                <div className="tl-row tl-vehicle">
                  <span className="tl-time" /><span className="tl-line solid" />
                  <span className="tl-text">
                    <span className="ride-head"><button onClick={() => onLine?.(l.route)} className="badge-btn"><LineBadge route={r} /></button> <span className="dir">dirección {l.headsign}</span></span>
                    <span className="ride-sub"><ModeIcon mode={r.mode} size={14} /> {lineTitle(r)}{r.agency ? ` · ${agencyShort(r.agency)}` : ''}</span>
                    {mid.length > 0 && (
                      <button className="link-btn" onClick={() => setOpen({ ...open, [i]: !open[i] })}>
                        {open[i] ? 'Ocultar' : 'Ver'} {mid.length} parada{mid.length > 1 ? 's' : ''} intermedia{mid.length > 1 ? 's' : ''} · {l.arr - l.dep} min
                      </button>
                    )}
                    {mid.length === 0 && <span className="muted small">{l.arr - l.dep} min, sin paradas intermedias</span>}
                    {open[i] && (
                      <ul className="mid-stops">
                        {mid.map((x, n) => <li key={n}><span>{hm(x.time)}</span>{stops[x.stop].name}</li>)}
                      </ul>
                    )}
                  </span>
                </div>
                <div className="tl-row">
                  <span className="tl-time strong">{hm(l.arr)}</span><span className="tl-dot ring" />
                  <span className="tl-text"><b>{stops[l.to].name}</b><small className="muted">Bájate aquí</small></span>
                </div>
              </li>
            );
          })}
          {j.legs[j.legs.length - 1].type === 'walk' && <li className="tl-place">
            <span className="tl-time">{hm(j.arr)}</span><span className="tl-dot pin-b-dot" />
            <span className="tl-text"><b>{to.label}</b></span>
          </li>}
        </ol>
        {j.fare && (
          <section className="card fare-card">
            <div className="fare-head"><b>Precio con títulos ATM</b>{j.fare.zones > 0 && <span className="zones-pill">{j.fare.zones} zona{j.fare.zones > 1 ? 's' : ''}</span>}</div>
            {j.fare.zones > 0 && (
              <ul className="fare-list">
                {j.fare.titles.map((t) => (
                  <li key={t.name}><span>{t.name}</span><span>{euro(t.price)}{t.perTrip != null && <small> · {euro(t.perTrip)}/viaje</small>}</span></li>
                ))}
              </ul>
            )}
            {j.fare.warnings?.map((w, i) => <p key={i} className="fare-warn">{w}</p>)}
            <p className="muted small">{j.fare.note || ''}{j.fare.note ? '. ' : ''}El billete sencillo lo vende cada operador y su precio varía. Un mismo título ATM permite transbordos durante 1 h 15 min (1 zona), 1 h 30 min (2) o 1 h 45 min (3).</p>
          </section>
        )}
        <p className="disclaimer">Horarios programados según los datos oficiales. Pueden variar por tráfico o incidencias.</p>
      </div>
    </div>
  );
}
