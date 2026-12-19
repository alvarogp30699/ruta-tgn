import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { getStyle } from './MapView.jsx';
import { call } from '../api.js';
import LineBadge from './LineBadge.jsx';
import { hm, madridNow } from '../util.js';

/** Mapa con todas las paradas; al tocar una se ven sus próximas salidas. */
export default function StopsMap({ stops, routes, center, onOpen }) {
  const box = useRef(null);
  const map = useRef(null);
  const [sel, setSel] = useState(null);
  const [deps, setDeps] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getStyle().then((style) => {
      if (cancelled || !box.current) return;
      const m = new maplibregl.Map({
        container: box.current, style, center: center ? [center.lon, center.lat] : [1.14, 41.08],
        zoom: center ? 15 : 12, attributionControl: { compact: true }, fadeDuration: 0,
      });
      map.current = m;
      m.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }), 'top-right');
      m.on('load', () => {
        m.addSource('stops', {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: stops.map((s) => ({
              type: 'Feature', id: s.i,
              properties: { i: s.i, name: s.name, n: s.routes.length, color: `#${routes[s.routes[0]]?.color || '1565C0'}` },
              geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
            })),
          },
        });
        m.addLayer({
          id: 'stops', type: 'circle', source: 'stops',
          paint: {
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 2.5, 14, 6, 17, 10],
            'circle-color': '#fff', 'circle-stroke-color': ['get', 'color'],
            'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 10, 1.5, 15, 3.5],
          },
        });
        m.addLayer({
          id: 'stop-names', type: 'symbol', source: 'stops', minzoom: 15.5,
          layout: { 'text-field': ['get', 'name'], 'text-size': 11, 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-max-width': 9 },
          paint: { 'text-color': '#33414A', 'text-halo-color': '#fff', 'text-halo-width': 1.5 },
        });
        m.on('click', 'stops', (e) => { const i = e.features[0].properties.i; setSel(stops[i]); });
        m.on('mouseenter', 'stops', () => { m.getCanvas().style.cursor = 'pointer'; });
      });
    });
    return () => { cancelled = true; map.current?.remove(); map.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!sel) return;
    setDeps(null);
    const n = madridNow();
    call('departures', { group: sel.i, date: n.date, time: n.min, span: 120 }).then((d) => setDeps({ list: d.slice(0, 4), now: n.min }));
  }, [sel]);

  return (
    <div className="stops-map-wrap">
      <div ref={box} className="map stops-map" />
      {sel && (
        <div className="map-sheet card">
          <div className="ms-head">
            <span><b>{sel.name}</b>{sel.town && <small>{sel.town}</small>}</span>
            <button className="btn-secondary" onClick={() => onOpen(sel)}>Ver todo</button>
          </div>
          {!deps && <p className="muted small">Cargando…</p>}
          {deps && !deps.list.length && <p className="muted small">Sin salidas en las próximas 2 horas</p>}
          {deps && deps.list.map((d, k) => (
            <div key={k} className="ms-dep">
              <LineBadge route={routes[d.route]} size="sm" />
              <span className="dep-hs">{d.headsign}</span>
              <b className="cd">{d.time - deps.now < 60 ? `${Math.max(0, d.time - deps.now)} min` : hm(d.time)}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
