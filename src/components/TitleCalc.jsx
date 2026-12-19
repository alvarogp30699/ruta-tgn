import { useState } from 'react';
import { monthlyCost, priceTable } from '../fares.js';
import { euro, madridNow } from '../util.js';

/** ¿Qué título de la ATM me sale más barato con los viajes que hago al mes? */
export default function TitleCalc({ initialZones = 1 }) {
  const [trips, setTrips] = useState(44);
  const [zones, setZones] = useState(initialZones);
  const date = madridNow().date;
  const opts = monthlyCost(trips, zones, date);
  const best = opts[0];
  return (
    <section className="card calc">
      <label>Viajes al mes: <b>{trips}</b>
        <input type="range" min="2" max="120" step="2" value={trips} onChange={(e) => setTrips(+e.target.value)} />
        <small>Ida y vuelta 5 días a la semana ≈ 44 viajes · cuenta cada transbordo dentro del tiempo como el mismo viaje</small>
      </label>
      <label>Zonas
        <div className="seg">
          {[1, 2, 3, 4].map((z) => <button key={z} className={zones === z ? 'on' : ''} onClick={() => setZones(z)}>{z}</button>)}
        </div>
      </label>
      <ul className="fare-list calc-list">
        {opts.map((o) => (
          <li key={o.name} className={o === best ? 'best' : ''}>
            <span><b>{o.name}</b><small>{o.detail}</small></span>
            <span>{euro(o.cost)}<small>{euro(o.perTrip)}/viaje</small></span>
          </li>
        ))}
      </ul>
      <p className="muted small">{priceTable(date).note}. Te compensa <b>{best.name}</b>{opts[1] ? `: ahorras ${euro(opts[1].cost - best.cost)} al mes frente a ${opts[1].name}` : ''}.</p>
    </section>
  );
}
