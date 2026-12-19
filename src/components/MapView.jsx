import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const FALLBACK = {
  version: 8,
  sources: {},
  layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#E6ECEF' } }],
};

let stylePromise = null;
export function getStyle() {
  if (!stylePromise) {
    stylePromise = Promise.race([
      fetch(STYLE_URL).then((r) => (r.ok ? STYLE_URL : FALLBACK)),
      new Promise((res) => setTimeout(() => res(FALLBACK), 4000)),
    ]).catch(() => FALLBACK);
  }
  return stylePromise;
}

/** Convierte un viaje en capas GeoJSON. */
function journeyGeo(journey, stops, routes, from, to) {
  const feats = [];
  const pts = [];
  const coord = (i) => [stops[i].lon, stops[i].lat];
  journey.legs.forEach((l) => {
    if (l.type === 'ride') {
      const line = l.geom && l.geom.length > 1 ? l.geom : l.stops.map((x) => coord(x.stop));
      pts.push(...line);
      feats.push({ type: 'Feature', properties: { kind: 'ride', color: `#${routes[l.route].color}` }, geometry: { type: 'LineString', coordinates: line } });
      l.stops.forEach((x, n) => feats.push({
        type: 'Feature',
        properties: { kind: n === 0 || n === l.stops.length - 1 ? 'major' : 'minor', color: `#${routes[l.route].color}` },
        geometry: { type: 'Point', coordinates: coord(x.stop) },
      }));
    } else {
      const a = l.from == null ? [from.lon, from.lat] : coord(l.from);
      const b = l.to == null ? [to.lon, to.lat] : coord(l.to);
      const line = l.walkGeom && l.walkGeom.length > 1 ? l.walkGeom : [a, b];
      pts.push(a, b);
      feats.push({ type: 'Feature', properties: { kind: 'walk' }, geometry: { type: 'LineString', coordinates: line } });
    }
  });
  return { feats, pts };
}

export default function MapView({ journey, stops, routes, from, to, point, me, height = '40vh' }) {
  const box = useRef(null);
  const map = useRef(null);
  const markers = useRef([]);

  useEffect(() => {
    let cancelled = false;
    getStyle().then((style) => {
      if (cancelled || !box.current) return;
      const m = new maplibregl.Map({
        container: box.current, style, center: [1.2, 41.1], zoom: 10,
        attributionControl: { compact: true }, fadeDuration: 0,
      });
      map.current = m;
      m.on('load', () => draw());
    });
    return () => { cancelled = true; map.current?.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function draw() {
    const m = map.current;
    if (!m || !m.isStyleLoaded()) return;
    markers.current.forEach((x) => x.remove());
    markers.current = [];
    let feats = [], pts = [];
    if (journey) ({ feats, pts } = journeyGeo(journey, stops, routes, from, to));
    if (point) pts.push([point.lon, point.lat]);
    const data = { type: 'FeatureCollection', features: feats };
    if (m.getSource('j')) m.getSource('j').setData(data);
    else {
      m.addSource('j', { type: 'geojson', data });
      m.addLayer({ id: 'walk', type: 'line', source: 'j', filter: ['==', 'kind', 'walk'],
        paint: { 'line-color': '#5F6B73', 'line-width': 3, 'line-dasharray': [0.1, 2] }, layout: { 'line-cap': 'round' } });
      m.addLayer({ id: 'ride-casing', type: 'line', source: 'j', filter: ['==', 'kind', 'ride'],
        paint: { 'line-color': '#fff', 'line-width': 8 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
      m.addLayer({ id: 'ride', type: 'line', source: 'j', filter: ['==', 'kind', 'ride'],
        paint: { 'line-color': ['get', 'color'], 'line-width': 5 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
      m.addLayer({ id: 'minor', type: 'circle', source: 'j', filter: ['==', 'kind', 'minor'],
        paint: { 'circle-radius': 3, 'circle-color': '#fff', 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 2 } });
      m.addLayer({ id: 'major', type: 'circle', source: 'j', filter: ['==', 'kind', 'major'],
        paint: { 'circle-radius': 6, 'circle-color': '#fff', 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 3 } });
    }
    const pin = (p, cls) => {
      if (!p) return;
      const el = document.createElement('div');
      el.className = `map-pin ${cls}`;
      markers.current.push(new maplibregl.Marker({ element: el }).setLngLat([p.lon, p.lat]).addTo(m));
    };
    if (journey) { pin(from, 'pin-a'); pin(to, 'pin-b'); }
    if (point) pin(point, 'pin-b');
    if (me) pin(me, 'pin-me');
    if (me && journey) { m.easeTo({ center: [me.lon, me.lat], zoom: Math.max(m.getZoom(), 15), duration: 400 }); return; }
    if (pts.length > 1) {
      const b = pts.reduce((bb, p) => bb.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0]));
      m.fitBounds(b, { padding: 48, duration: 0, maxZoom: 16 });
    } else if (pts.length === 1) m.jumpTo({ center: pts[0], zoom: 16 });
  }

  useEffect(() => { draw(); }); // redibuja cuando cambian los datos

  return <div ref={box} className="map" style={{ height }} />;
}
