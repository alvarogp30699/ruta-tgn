// Modo «en camino»: sigue el viaje con el GPS y avisa antes de salir y al llegar a tu parada.
// En iPhone solo funciona con la app abierta (iOS no deja a las webs usar el GPS en segundo plano).
import { useEffect, useRef, useState } from 'react';
import { madridNow, distM, hm } from '../util.js';
import { lineLabel } from '../lines.js';

function beep(ctx, times = 2) {
  if (!ctx) return;
  for (let k = 0; k < times; k++) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
    const t = ctx.currentTime + k * 0.35;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.start(t); o.stop(t + 0.3);
  }
}

async function notify(title, body) {
  try {
    navigator.vibrate?.([200, 100, 200]);
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) reg.showNotification(title, { body, tag: 'ruta-tgn', renotify: true, icon: 'icons/icon-192.png' });
    else new Notification(title, { body });
  } catch { /* sin notificaciones */ }
}

/** Calcula en qué punto del viaje estás. */
function status(j, stops, me, nowAbs) {
  const rides = j.legs.filter((l) => l.type === 'ride');
  for (let r = 0; r < rides.length; r++) {
    const l = rides[r];
    if (nowAbs < l.dep - 1) {
      // aún no has subido
      const s = stops[l.from];
      const dist = me ? distM(me.lat, me.lon, s.lat, s.lon) : null;
      return { phase: 'wait', leg: l, r, min: l.dep - nowAbs, stop: s, dist };
    }
    if (nowAbs <= l.arr + 2) {
      // en el vehículo: parada más cercana a partir de la última conocida
      let idx = l.stops.findIndex((x) => x.time >= nowAbs);
      if (idx < 0) idx = l.stops.length - 1;
      if (me) {
        let best = 1e9, bi = idx;
        l.stops.forEach((x, k) => { const d = distM(me.lat, me.lon, stops[x.stop].lat, stops[x.stop].lon); if (d < best) { best = d; bi = k; } });
        if (best < 400) idx = bi;
      }
      const left = l.stops.length - 1 - idx;
      const last = stops[l.to];
      const dist = me ? distM(me.lat, me.lon, last.lat, last.lon) : null;
      return { phase: 'ride', leg: l, r, left, stop: last, dist, min: Math.max(0, l.arr - nowAbs) };
    }
  }
  return { phase: 'done' };
}

export default function TripMode({ j, date, stops, routes, onPosition, onStop }) {
  const [me, setMe] = useState(null);
  const [now, setNow] = useState(madridNow());
  const fired = useRef(new Set());
  const audio = useRef(null);
  const lock = useRef(null);

  useEffect(() => {
    audio.current = new (window.AudioContext || window.webkitAudioContext)();
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
    navigator.wakeLock?.request('screen').then((l) => { lock.current = l; }).catch(() => {});
    const watch = navigator.geolocation?.watchPosition(
      (p) => { const v = { lat: p.coords.latitude, lon: p.coords.longitude }; setMe(v); onPosition?.(v); },
      () => {}, { enableHighAccuracy: true, maximumAge: 5000 },
    );
    const t = setInterval(() => setNow(madridNow()), 15000);
    return () => {
      clearInterval(t);
      if (watch != null) navigator.geolocation.clearWatch(watch);
      lock.current?.release?.();
      audio.current?.close?.();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // minutos absolutos respecto al día del viaje
  const dayDiff = Math.round((Date.parse(now.date) - Date.parse(date)) / 86400000);
  const nowAbs = now.min + dayDiff * 1440;
  const st = status(j, stops, me, nowAbs);

  useEffect(() => {
    const alert = (key, title, body) => {
      if (fired.current.has(key)) return;
      fired.current.add(key);
      beep(audio.current, 3);
      notify(title, body);
    };
    if (st.phase === 'wait' && st.min <= 3) alert(`w${st.r}`, `Sale en ${st.min} min`, `${lineLabel(routes[st.leg.route])} desde ${st.stop.name}`);
    if (st.phase === 'ride' && (st.left <= 1 || (st.dist != null && st.dist < 350))) alert(`a${st.r}`, 'Próxima parada: bájate', st.stop.name);
    if (st.phase === 'done') alert('done', 'Has llegado', '');
  });

  let main, sub;
  if (st.phase === 'wait') {
    main = st.min <= 0 ? `Sube ya al ${lineLabel(routes[st.leg.route])}` : `Tu ${lineLabel(routes[st.leg.route])} sale en ${st.min} min (${hm(st.leg.dep)})`;
    sub = `Desde ${st.stop.name}${st.dist != null ? ` · estás a ${Math.round(st.dist)} m` : ''}`;
  } else if (st.phase === 'ride') {
    main = st.left <= 1 ? '¡Bájate en la próxima!' : `Quedan ${st.left} paradas`;
    sub = `Bájate en ${st.stop.name} · ${hm(st.leg.arr)}`;
  } else {
    main = 'Has llegado';
    sub = 'Buen viaje';
  }
  return (
    <div className={`trip-banner ${st.phase === 'ride' && st.left <= 1 ? 'urgent' : ''}`}>
      <div className="pulse" />
      <div className="tb-main"><b>{main}</b><small>{sub}</small></div>
      <button className="tb-stop" onClick={onStop}>Terminar</button>
    </div>
  );
}
