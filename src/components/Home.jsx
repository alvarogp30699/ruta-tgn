import { useEffect, useState } from 'react';
import { call } from '../api.js';
import LineBadge from './LineBadge.jsx';
import { Star, Chevron, Walk } from './Icons.jsx';
import { madridNow, hm } from '../util.js';
import { lineLabel, lineTitle } from '../lines.js';

/** Próximas salidas de cada ruta guardada, en la pantalla de inicio. */
function FavCard({ fav, routes, settings, asQuery, onOpen, changeById }) {
  const [list, setList] = useState(null);
  const [now, setNow] = useState(madridNow());
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const n = madridNow();
      setNow(n);
      try {
        const r = await call('plan', {
          from: asQuery(fav.from), to: asQuery(fav.to),
          opts: { date: n.date, time: n.min, ...settings, count: 3 },
        });
        if (alive) setList(r.journeys.slice(0, 3));
      } catch { if (alive) setList([]); }
    };
    load();
    const t = setInterval(load, 60000);
    return () => { alive = false; clearInterval(t); };
  }, [fav]); // eslint-disable-line react-hooks/exhaustive-deps

  const lines = new Set((list || []).flatMap((j) => j.legs.filter((l) => l.type === 'ride').map((l) => l.route)));
  const changed = [...lines].map((r) => changeById.get(routes[r].id)).filter(Boolean);

  return (
    <button className="card fav-card" onClick={() => onOpen(fav)}>
      <div className="fav-head">
        <span className="row-ic star"><Star on size={16} /></span>
        <b>{fav.from.label} → {fav.to.label}</b>
        <Chevron size={18} className="muted" />
      </div>
      {list === null && <div className="muted small fav-empty">Buscando…</div>}
      {list && !list.length && <div className="muted small fav-empty">Sin salidas en las próximas horas</div>}
      {list && list.map((j) => {
        const first = j.legs.find((l) => l.type === 'ride');
        const mins = j.dep - now.min;
        return (
          <div key={j.key} className="fav-row">
            <span className={`fav-in ${mins <= 10 ? 'soon' : ''}`}>{mins <= 0 ? 'ya' : mins < 60 ? `${mins} min` : hm(j.dep)}</span>
            <span className="fav-lines">
              {j.legs.map((l, i) => (l.type === 'ride'
                ? <LineBadge key={i} route={routes[l.route]} size="sm" />
                : <span key={i} className="walk-chip"><Walk size={13} />{l.min}</span>))}
            </span>
            <span className="fav-times">{hm(first.dep)} → {hm(j.arr)}</span>
          </div>
        );
      })}
      {changed.map((c) => <div key={c.id} className="change-mini">⚠ Cambios en {lineLabel(routes.find((r) => r.id === c.id) || { short: c.short, long: c.long })}: {c.notes[0]}</div>)}
    </button>
  );
}

export default function Home({ favRoutes, routes, settings, asQuery, onOpen, changes, onChanges }) {
  const changeById = new Map(changes.map((c) => [c.id, c]));
  return (
    <>
      {favRoutes.length > 0 && <div className="list-title">Tus rutas · próximas salidas</div>}
      {favRoutes.map((f, i) => (
        <FavCard key={`${f.from.label}>${f.to.label}`} fav={f} routes={routes} settings={settings} asQuery={asQuery} onOpen={onOpen} changeById={changeById} />
      ))}
      {favRoutes.length === 0 && (
        <div className="tip card">
          <b>Guarda tus rutas de siempre</b>
          <p>Busca una ruta y toca «Guardar»: al abrir la app verás aquí sus próximas salidas sin tener que buscar.</p>
        </div>
      )}
      {changes.length > 0 && (
        <button className="card row card-row changes-link" onClick={onChanges}>
          <span className="row-ic warn">⚠</span>
          <span className="row-main"><b>Cambios de horario</b><small>{changes.length} línea{changes.length > 1 ? 's' : ''} con cambios en los próximos días</small></span>
          <Chevron size={18} className="muted" />
        </button>
      )}
    </>
  );
}

export function ChangesList({ changes, routes, onLine }) {
  const byId = new Map(routes.map((r) => [r.id, r]));
  return (
    <div className="card list-card">
      {changes.map((c) => {
        const r = byId.get(c.id);
        return (
          <button key={c.id} className="row line-row change-row" onClick={() => r && onLine(r.i)}>
            {r && <LineBadge route={r} size="sm" />}
            <span className="row-main">
              <b>{r ? lineTitle(r) : c.long}</b>
              <small>{c.kind === 'nueva' ? 'Línea nueva · ' : c.kind === 'suprimida' ? 'Deja de circular · ' : ''}{c.notes.slice(0, 3).join(' · ')}</small>
            </span>
          </button>
        );
      })}
    </div>
  );
}
