import { useEffect, useMemo, useRef, useState } from 'react';
import { call } from '../api.js';
import LineBadge from './LineBadge.jsx';
import { Back, Search, Chevron } from './Icons.jsx';
import { hm, madridNow, niceDate, addDays, norm } from '../util.js';
import { agencyShort, isInternalCode, lineTitle, longBadge, lineLabel } from '../lines.js';

export function LineView({ route, routes, onBack, onStop }) {
  const today = madridNow();
  const [date, setDate] = useState(today.date);
  const [data, setData] = useState(null);
  const [dir, setDir] = useState(0);
  const scroller = useRef(null);
  const r = routes[route];

  useEffect(() => { setData(null); call('line', { route, date }).then(setData); }, [route, date]);

  const d = data?.[dir];
  const nextCol = useMemo(() => {
    if (!d || date !== today.date) return -1;
    return d.trips.findIndex((t) => (t.times.find((x) => x != null) ?? 0) >= today.min);
  }, [d, date]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (nextCol > 0 && scroller.current) {
      const col = scroller.current.querySelector(`[data-col="${nextCol}"]`);
      if (col) scroller.current.scrollLeft = col.offsetLeft - 150;
    }
  }, [nextCol, d]);

  return (
    <div className="detail">
      <header className="line-head" style={{ background: `#${r.color}`, color: `#${r.text}` }}>
        <button className="icon-btn on-color" onClick={onBack} aria-label="Volver"><Back /></button>
        <div className="line-title">
          {!longBadge(r) && <span className="line-num">{lineLabel(r)}</span>}
          <span><b>{lineTitle(r)}</b><small style={{ color: 'inherit', opacity: 0.85 }}>{agencyShort(r.agency)}{isInternalCode(r) && r.short ? ` · código ${r.short}` : ''}</small></span>
        </div>
      </header>
      <div className="detail-body flat">
        <div className="day-pick">
          {[0, 1, 2, 3, 4, 5, 6].map((n) => {
            const v = addDays(today.date, n);
            return <button key={n} className={date === v ? 'on' : ''} onClick={() => setDate(v)}>{niceDate(v)}</button>;
          })}
        </div>
        {data && data.length > 1 && (
          <div className="seg dir-seg">
            {data.map((x, i) => <button key={i} className={dir === i ? 'on' : ''} onClick={() => setDir(i)}>→ {x.to}</button>)}
          </div>
        )}
        {!data && <p className="empty">Cargando horario…</p>}
        {d && !d.trips.length && <p className="empty">Esta línea no circula ese día.</p>}
        {d && d.trips.length > 0 && (
          <>
            <p className="muted small tt-info">{d.trips.length} salidas · desliza a los lados para ver más</p>
            <div className="tt" ref={scroller}>
              <table>
                <tbody>
                  {d.stops.map((name, si) => (
                    <tr key={si}>
                      <th><button onClick={() => onStop(name)}>{name}</button></th>
                      {d.trips.map((t, ti) => (
                        <td key={ti} data-col={ti} className={`${ti === nextCol ? 'next' : ''} ${t.times[si] != null && t.times[si] < today.min && date === today.date ? 'past' : ''}`}>
                          {t.times[si] != null ? hm(t.times[si]) : '·'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function LinesTab({ routes, lines, onOpen }) {
  const [q, setQ] = useState('');
  const groups = useMemo(() => {
    const tokens = norm(q).split(/\s+/).filter(Boolean);
    const m = new Map();
    for (const i of lines) {
      const r = routes[i];
      const text = norm(`${lineLabel(r)} ${r.long} ${r.agency} ${agencyShort(r.agency)}`);
      if (tokens.length && !tokens.every((t) => text.includes(t))) continue;
      const key = agencyShort(r.agency) || 'Otros';
      if (!m.has(key)) m.set(key, []);
      m.get(key).push(r);
    }
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [q, routes, lines]);

  return (
    <div className="page">
      <h1 className="page-title">Líneas</h1>
      <div className="fake-search real"><Search size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Número, pueblo u operador (p. ej. Plana)" /></div>
      {groups.map(([agency, list]) => (
        <section key={agency}>
          <div className="list-title">{agency} · {list.length}</div>
          <div className="card list-card">
            {list.map((r) => (
              <button key={r.i} className="row line-row" onClick={() => onOpen(r.i)}>
                {!longBadge(r) && <LineBadge route={r} />}
                <span className="row-main"><b>{lineTitle(r)}</b></span>
                <Chevron size={18} className="muted" />
              </button>
            ))}
          </div>
        </section>
      ))}
      {!groups.length && <p className="empty">Ninguna línea coincide con «{q}».</p>}
    </div>
  );
}
