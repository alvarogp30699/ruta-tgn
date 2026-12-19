// Ruta TGN – motor de rutas (RAPTOR) que corre en el propio móvil.
// Funciona igual en un Web Worker que en Node (para los tests).

const INF = 1e9;
const WALK_SPEED = 75;      // m/min (4,5 km/h)
const DETOUR = 1.3;         // las calles no son líneas rectas
const TRANSFER_SLACK = 1;   // minutos mínimos para cambiar de vehículo

export function distM(lat1, lon1, lat2, lon2) {
  const x = ((lon2 - lon1) * Math.PI / 180) * Math.cos(((lat1 + lat2) / 2) * Math.PI / 180);
  const y = (lat2 - lat1) * Math.PI / 180;
  return 6371000 * Math.hypot(x, y);
}
export const walkMin = (m) => Math.max(1, Math.ceil((m * DETOUR) / WALK_SPEED));

// «Adrià Gual 1» y «Adrià Gual 2» (un andén por sentido) cuentan como la misma parada
export const baseName = (s) => s.replace(/\s+[1-4]$/, '').trim();
export const normName = (s) => baseName(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export function routeOrder(a, b) {
  return (a.mode === b.mode ? 0 : a.mode === 'bus' ? -1 : 1) ||
    a.short.localeCompare(b.short, 'es', { numeric: true }) || a.long.localeCompare(b.long, 'es');
}

const dayDiff = (a, b) => Math.round((Date.UTC(...b) - Date.UTC(...a)) / 86400000);
const ymd = (s) => { const [y, m, d] = s.split('-').map(Number); return [y, m - 1, d]; };

/** Prepara la red a partir del JSON generado por pipeline/build.py */
export function prepareNetwork(raw) {
  const towns = raw.towns || [];
  const tz = raw.townZones || null;
  const stops = raw.stops.map(([name, lat, lon, t], i) => ({ i, name, lat, lon, town: towns[t] || '', zone: tz ? (tz[t] || '') : undefined }));
  const routes = raw.routes.map(([short, long, color, text, mode, agency, id], i) => ({ i, short, long, color, text, mode, agency, id: id || `r${i}` }));
  const patterns = raw.patterns.map((p, pi) => {
    const n = p.s.length;
    const trips = p.t.map((t) => {
      const times = new Int32Array(n * 2);
      let acc = t[2];
      times[0] = acc;
      for (let k = 1; k < n * 2; k++) { acc += t[2 + k]; times[k] = acc; }
      return { svc: t[0], hs: t[1], times };
    });
    return { i: pi, route: p.r, stops: p.s, trips };
  });
  const stopPatterns = stops.map(() => []);
  patterns.forEach((p) => p.stops.forEach((s, pos) => stopPatterns[s].push([p.i, pos])));
  const foot = stops.map(() => []);
  for (const [a, b, m] of raw.fp) { foot[a].push([b, m]); foot[b].push([a, m]); }
  // rejilla para buscar paradas cercanas rápido
  const CELL = 0.01;
  const grid = new Map();
  stops.forEach((s) => {
    const k = `${Math.floor(s.lat / CELL)},${Math.floor(s.lon / CELL)}`;
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(s.i);
  });
  // líneas que pasan por cada parada (para mostrarlas)
  const stopRoutes = stopPatterns.map((list) => [...new Set(list.map(([p]) => patterns[p].route))]);

  // trazados reales
  const shapes = (raw.shapes || []).map((flat) => {
    const out = [];
    let la = 0, lo = 0;
    for (let k = 0; k < flat.length; k += 2) { la += flat[k]; lo += flat[k + 1]; out.push([lo / 1e5, la / 1e5]); }
    return out;
  });
  raw.patterns.forEach((p, i) => { if (p.g) patterns[i].geo = { shape: p.g[0], pos: p.g[1] }; });

  // agrupar paradas con el mismo nombre a menos de 300 m (los dos sentidos, varios operadores)
  const groups = [];
  const stopGroup = new Int32Array(stops.length).fill(-1);
  const byName = new Map();
  stops.forEach((s) => {
    const key = `${normName(s.name)}|${s.town}`;
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(s.i);
  });
  for (const [, list] of byName) {
    for (const i of list) {
      if (stopGroup[i] >= 0) continue;
      const g = { i: groups.length, name: baseName(stops[i].name), town: stops[i].town, stops: [i] };
      stopGroup[i] = g.i;
      for (const j of list) {
        if (stopGroup[j] >= 0) continue;
        if (distM(stops[i].lat, stops[i].lon, stops[j].lat, stops[j].lon) <= 300) { g.stops.push(j); stopGroup[j] = g.i; }
      }
      g.lat = g.stops.reduce((a, k) => a + stops[k].lat, 0) / g.stops.length;
      g.lon = g.stops.reduce((a, k) => a + stops[k].lon, 0) / g.stops.length;
      g.routes = [...new Set(g.stops.flatMap((k) => stopRoutes[k]))].sort((a, b) => routeOrder(routes[a], routes[b]));
      groups.push(g);
    }
  }
  return {
    meta: { generated: raw.generated, start: raw.start, days: raw.days, feeds: raw.feeds, region: raw.region },
    start: ymd(raw.start), stops, routes, patterns, stopPatterns, foot, grid, CELL, svc: raw.svc, hs: raw.hs, stopRoutes,
    shapes, groups, stopGroup, changes: raw.changes || [],
  };
}

export function nearbyStops(net, lat, lon, radiusM) {
  const out = [];
  const r = Math.ceil(radiusM / 1100) + 1; // ~1,1 km por celda
  const cx = Math.floor(lat / net.CELL), cy = Math.floor(lon / net.CELL);
  for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
    const list = net.grid.get(`${cx + dx},${cy + dy}`);
    if (!list) continue;
    for (const i of list) {
      const s = net.stops[i];
      const d = distM(lat, lon, s.lat, s.lon);
      if (d <= radiusM) out.push({ stop: i, dist: d, walk: walkMin(d) });
    }
  }
  return out.sort((a, b) => a.dist - b.dist);
}

/** Viajes activos de un patrón para un día (incluye los de la víspera que pasan de medianoche). */
function activeTrips(net, ctx, pi) {
  let list = ctx.cache.get(pi);
  if (list) return list;
  list = [];
  const p = net.patterns[pi];
  for (const off of [-1, 0, 1]) {
    const d = ctx.dayIdx + off;
    if (d < 0 || d >= net.meta.days) continue;
    const shift = off * 1440;
    for (const trip of p.trips) {
      const bits = net.svc[trip.svc];
      if (d < 0 || d >= bits.length || bits[d] !== '1') continue;
      const first = trip.times[0] + shift;
      const lastT = trip.times[trip.times.length - 1] + shift;
      if (lastT < ctx.minT || first > ctx.maxT) continue;
      list.push({ trip, shift });
    }
  }
  list.sort((a, b) => a.trip.times[0] + a.shift - (b.trip.times[0] + b.shift));
  ctx.cache.set(pi, list);
  return list;
}

const depAt = (ref, pos) => ref.trip.times[pos * 2 + 1] + ref.shift;
const arrAt = (ref, pos) => ref.trip.times[pos * 2] + ref.shift;

/** Busca el grupo de paradas con ese nombre más cercano a un punto (los índices cambian cada día). */
export function findGroup(net, name, lat, lon) {
  const key = normName(name);
  let best = null, bd = 600;
  for (const n of nearbyStops(net, lat, lon, 600)) {
    const g = net.groups[net.stopGroup[n.stop]];
    if (normName(g.name) === key && n.dist < bd) { bd = n.dist; best = g; }
  }
  return best;
}

function endpoint(net, pt, maxWalkM) {
  if (pt.town) {
    const list = net.stops.filter((s) => s.town === pt.town).map((s) => ({ stop: s.i, dist: 0, walk: 0 }));
    if (list.length) return { lat: pt.lat, lon: pt.lon, list, town: true };
  }
  const g = pt.name ? findGroup(net, pt.name, pt.lat, pt.lon) : null;
  if (g) {
    // parada elegida: sus andenes cuentan como 0 min y las pegadas, andando
    const inGroup = new Set(g.stops);
    const near = nearbyStops(net, g.lat, g.lon, Math.min(maxWalkM, 500)).map((n) => ({ ...n, walk: inGroup.has(n.stop) ? 0 : n.walk }));
    return { lat: g.lat, lon: g.lon, list: near };
  }
  return { lat: pt.lat, lon: pt.lon, list: nearbyStops(net, pt.lat, pt.lon, maxWalkM) };
}

/**
 * Una pasada de RAPTOR. Devuelve los viajes óptimos de Pareto (llegada, nº de transbordos).
 */
function raptor(net, ctx, access, egress, depTime, maxRounds) {
  const N = net.stops.length;
  const rounds = [];
  const best = new Float64Array(N).fill(INF);
  let tauPrev = new Float64Array(N).fill(INF);
  const lab0 = new Array(N);
  let marked = new Set();
  for (const a of access) {
    const t = depTime + a.walk;
    if (t < tauPrev[a.stop]) { tauPrev[a.stop] = t; best[a.stop] = t; lab0[a.stop] = { type: 'access', walk: a.walk }; marked.add(a.stop); }
  }
  rounds.push({ tau: tauPrev, lab: lab0 });
  const egressMap = new Map(egress.map((e) => [e.stop, e.walk]));
  let bestDest = INF;
  const results = [];

  for (let k = 1; k <= maxRounds && marked.size; k++) {
    const tau = Float64Array.from(tauPrev);
    const lab = new Array(N);
    // rutas a recorrer
    const queue = new Map();
    for (const s of marked) for (const [pi, pos] of net.stopPatterns[s]) {
      const cur = queue.get(pi);
      if (cur === undefined || pos < cur) queue.set(pi, pos);
    }
    const newMarked = new Set();
    for (const [pi, startPos] of queue) {
      const p = net.patterns[pi];
      if (ctx.modes && !ctx.modes.has(net.routes[p.route].mode)) continue;
      const trips = activeTrips(net, ctx, pi);
      if (!trips.length) continue;
      let ref = null, boardPos = -1, boardStop = -1;
      for (let pos = startPos; pos < p.stops.length; pos++) {
        const s = p.stops[pos];
        if (ref) {
          const arr = arrAt(ref, pos);
          if (arr < Math.min(best[s], bestDest)) {
            tau[s] = arr; best[s] = arr;
            lab[s] = { type: 'ride', pi, ref, boardPos, alightPos: pos, boardStop };
            newMarked.add(s);
          }
        }
        const prevT = tauPrev[s];
        if (prevT < INF && pos < p.stops.length - 1) {
          const prevLab = labelAt(rounds, k - 1, s);
          const slack = prevLab && prevLab.type !== 'access' ? TRANSFER_SLACK : 0;
          const need = prevT + slack;
          if (!ref || need <= depAt(ref, pos)) {
            let cand = null;
            for (const r of trips) { const d = depAt(r, pos); if (d >= need && (!cand || d < depAt(cand, pos))) cand = r; }
            if (cand && (!ref || depAt(cand, pos) < depAt(ref, pos) || (depAt(cand, pos) === depAt(ref, pos) && boardPos === -1))) {
              ref = cand; boardPos = pos; boardStop = s;
            }
          }
        }
      }
    }
    // transbordos andando
    for (const s of [...newMarked]) {
      for (const [t, m] of net.foot[s]) {
        const v = tau[s] + m;
        if (v < Math.min(best[t], bestDest) && v < tau[t]) {
          tau[t] = v; best[t] = v; lab[t] = { type: 'walk', from: s, walk: m };
          newMarked.add(t);
        }
      }
    }
    rounds.push({ tau, lab });
    // ¿llegamos al destino?
    let bestHere = INF, bestStop = -1;
    for (const [s, w] of egressMap) {
      if (lab[s] && tau[s] + w < bestHere) { bestHere = tau[s] + w; bestStop = s; }
    }
    if (bestStop >= 0 && bestHere < bestDest) {
      bestDest = bestHere;
      const j = reconstruct(net, rounds, k, bestStop, egressMap.get(bestStop));
      if (j) results.push(j);
    }
    tauPrev = tau;
    marked = newMarked;
  }
  return results;
}

function labelAt(rounds, k, s) {
  for (let r = k; r >= 0; r--) if (rounds[r].lab[s]) return rounds[r].lab[s];
  return null;
}
function roundOf(rounds, k, s) {
  for (let r = k; r >= 0; r--) if (rounds[r].lab[s]) return r;
  return -1;
}

function reconstruct(net, rounds, k, stop, egressWalk) {
  const legs = [];
  if (egressWalk > 0) legs.push({ type: 'walk', to: null, from: stop, min: egressWalk, final: true });
  let s = stop, r = roundOf(rounds, k, stop);
  let guard = 0;
  while (guard++ < 50) {
    const l = rounds[r].lab[s];
    if (!l) return null;
    if (l.type === 'access') {
      if (l.walk > 0) legs.push({ type: 'walk', from: null, to: s, min: l.walk, first: true });
      break;
    }
    if (l.type === 'walk') {
      legs.push({ type: 'walk', from: l.from, to: s, min: l.walk });
      s = l.from;
      continue;
    }
    const p = net.patterns[l.pi];
    const route = net.routes[p.route];
    legs.push({
      type: 'ride',
      route: route.i,
      pattern: l.pi,
      headsign: net.hs[l.ref.trip.hs],
      from: l.boardStop,
      to: s,
      dep: depAt(l.ref, l.boardPos),
      arr: arrAt(l.ref, l.alightPos),
      stops: p.stops.slice(l.boardPos, l.alightPos + 1).map((x, n) => ({
        stop: x, time: n === 0 ? depAt(l.ref, l.boardPos + n) : arrAt(l.ref, l.boardPos + n),
      })),
      tripKey: `${l.pi}:${l.ref.trip.times[0] + l.ref.shift}`,
      boardPos: l.boardPos,
      alightPos: l.alightPos,
      first: l.ref.trip.times[0] + l.ref.shift,
    });
    s = l.boardStop;
    r = roundOf(rounds, r - 1, s);
    if (r < 0) return null;
  }
  legs.reverse();
  return finishJourney(legs);
}

function finishJourney(rawLegs) {
  const legs = [];
  for (const l of rawLegs) {
    const prev = legs[legs.length - 1];
    if (l.type === 'walk' && prev && prev.type === 'walk') {
      prev.min += l.min;
      prev.to = l.to;
      if (l.final) prev.final = true;
    } else legs.push({ ...l });
  }
  const rides = legs.filter((l) => l.type === 'ride');
  if (!rides.length) return null;
  // horas de los tramos a pie
  let t = rides[0].dep;
  for (let i = 0; i < legs.length; i++) {
    const l = legs[i];
    if (l.type === 'ride') { t = l.arr; continue; }
    if (i === 0) { l.end = rides[0].dep; l.start = l.end - l.min; }
    else { l.start = t; l.end = t + l.min; t = l.end; }
  }
  // esperas
  for (let i = 1; i < legs.length; i++) {
    if (legs[i].type === 'ride') {
      const prevEnd = legs[i - 1].type === 'ride' ? legs[i - 1].arr : legs[i - 1].end;
      legs[i].wait = Math.max(0, legs[i].dep - prevEnd);
    }
  }
  const first = legs[0], last = legs[legs.length - 1];
  const dep = first.type === 'ride' ? first.dep : first.start;
  const arr = last.type === 'ride' ? last.arr : last.end;
  return {
    dep, arr, duration: arr - dep,
    transfers: rides.length - 1,
    walkMin: legs.filter((l) => l.type === 'walk').reduce((a, l) => a + l.min, 0),
    legs,
    key: rides.map((r) => r.tripKey).join('|'),
  };
}

function dominated(a, b) { // ¿b domina a a?
  return b.dep >= a.dep && b.arr <= a.arr && b.transfers <= a.transfers &&
    (b.dep > a.dep || b.arr < a.arr || b.transfers < a.transfers);
}

function pareto(list) {
  const uniq = new Map();
  for (const j of list) if (!uniq.has(j.key)) uniq.set(j.key, j);
  const all = [...uniq.values()];
  return all.filter((j) => !all.some((o) => o !== j && dominated(j, o)));
}

/**
 * Quita opciones que nadie elegiría:
 *  - otra sale ≥20 min más tarde y llega igual o antes (mejor quedarse en casa);
 *  - tarda mucho más que la más rápida (más del doble y +45 min).
 */
function prune(list) {
  if (list.length < 2) return list;
  const fastest = Math.min(...list.map((j) => j.duration));
  return list.filter((a) => {
    if (a.duration > Math.max(fastest * 2, fastest + 45)) return false;
    return !list.some((b) => b !== a && b.dep - a.dep >= 20 && b.arr <= a.arr);
  });
}

/** Etiquetas «Recomendada» y «Más rápida». refTime: hora a la que el usuario quiere salir. */
function tag(list, refTime, arriveBy) {
  if (!list.length) return list;
  // recomendada: llegar pronto (o salir tarde si es «llegar a»), penalizando transbordos y caminar
  const score = (j) => (arriveBy ? refTime - j.dep : j.arr - refTime) + 10 * j.transfers + 0.5 * j.walkMin;
  const best = list.reduce((a, b) => (score(b) < score(a) ? b : a));
  const fastest = list.reduce((a, b) => (b.duration < a.duration || (b.duration === a.duration && b.transfers < a.transfers) ? b : a));
  best.tags = ['Recomendada'];
  if (fastest !== best) fastest.tags = ['Más rápida'];
  return list;
}

function dayIndex(net, dateStr) {
  return dayDiff(net.start, ymd(dateStr));
}

/**
 * Busca rutas.
 * from/to: { stop } o { lat, lon }
 * opts: { date: 'YYYY-MM-DD', time: minutos, arriveBy: bool, maxWalkM, maxTransfers, count }
 */
export function plan(net, from, to, opts) {
  const maxWalkM = opts.maxWalkM ?? 1000;
  const maxRounds = (opts.maxTransfers ?? 3) + 1;
  const count = opts.count ?? 5;
  const modes = opts.modes === 'bus' ? new Set(['bus']) : null;
  const dayIdx = dayIndex(net, opts.date);
  if (dayIdx < 0 || dayIdx >= net.meta.days) return { error: 'fecha', journeys: [] };

  const A = endpoint(net, from, maxWalkM);
  const B = endpoint(net, to, maxWalkM);
  if (!A.list.length) return { error: 'origen', journeys: [] };
  if (!B.list.length) return { error: 'destino', journeys: [] };

  const direct = distM(A.lat, A.lon, B.lat, B.lon);
  const walkOnly = direct <= 2500 && !A.town && !B.town ? walkMin(direct) : null;

  const found = [];
  if (!opts.arriveBy) {
    let t = opts.time;
    const ctx = { dayIdx, cache: new Map(), minT: t - 60, maxT: t + 18 * 60, modes };
    for (let run = 0; run < count + 4 && found.length < count * 2; run++) {
      const res = raptor(net, ctx, A.list, B.list, t, maxRounds);
      if (!res.length) break;
      found.push(...res);
      const nextDep = Math.min(...res.map((j) => j.dep));
      t = Math.max(t + 1, nextDep + 1);
      if (t > opts.time + 12 * 60) break;
    }
    let js = prune(pareto(found)).sort((a, b) => a.dep - b.dep || a.arr - b.arr);
    if (walkOnly != null) js = js.filter((j) => j.arr < opts.time + walkOnly);
    return { journeys: tag(js.slice(0, count), opts.time, false), walkOnly, date: opts.date };
  }
  // llegar antes de…
  const target = opts.time;
  let t = target - 4 * 60;
  const ctx = { dayIdx, cache: new Map(), minT: t - 60, maxT: target + 60, modes };
  for (let run = 0; run < 25; run++) {
    const res = raptor(net, ctx, A.list, B.list, t, maxRounds);
    if (!res.length) break;
    found.push(...res);
    const nextDep = Math.min(...res.map((j) => j.dep));
    t = Math.max(t + 1, nextDep + 1);
    if (t > target) break;
  }
  const ok = tag(prune(pareto(found.filter((j) => j.arr <= target))).sort((a, b) => b.dep - a.dep).slice(0, count), target, true);
  return { journeys: ok, walkOnly, date: opts.date, arriveBy: true }; // la más tardía primero
}

/** Próximas salidas desde una parada (y las de enfrente / pegadas). */
export function departures(net, stopIdx, dateStr, time, spanMin = 120, limit = 40) {
  const dayIdx = dayIndex(net, dateStr);
  if (dayIdx < 0 || dayIdx >= net.meta.days) return [];
  const ctx = { dayIdx, cache: new Map(), minT: time - 5, maxT: time + spanMin };
  const out = [];
  for (const [pi, pos] of net.stopPatterns[stopIdx]) {
    const p = net.patterns[pi];
    if (pos === p.stops.length - 1) continue; // termina aquí
    for (const ref of activeTrips(net, ctx, pi)) {
      const d = depAt(ref, pos);
      if (d >= time && d <= time + spanMin) {
        out.push({ time: d, route: p.route, headsign: net.hs[ref.trip.hs], pattern: pi, pos, first: ref.trip.times[0] + ref.shift });
      }
    }
  }
  out.sort((a, b) => a.time - b.time);
  return out.slice(0, limit);
}

/** Próximas salidas de todas las paradas de un grupo. */
export function groupDepartures(net, groupIdx, dateStr, time, spanMin = 120, limit = 40) {
  const g = net.groups[groupIdx];
  if (!g) return [];
  return g.stops.flatMap((s) => departures(net, s, dateStr, time, spanMin, limit))
    .sort((a, b) => a.time - b.time).slice(0, limit);
}

/** Geometría [lon, lat] de un tramo en vehículo (trazado real si existe). */
export function legGeometry(net, pi, from, to) {
  const p = net.patterns[pi];
  if (p.geo && net.shapes[p.geo.shape]) {
    return net.shapes[p.geo.shape].slice(p.geo.pos[from], p.geo.pos[to] + 1);
  }
  return p.stops.slice(from, to + 1).map((s) => [net.stops[s].lon, net.stops[s].lat]);
}

/** Horario completo de una línea para un día, por sentidos. */
export function lineTimetable(net, routeIdx, dateStr) {
  const dayIdx = dayIndex(net, dateStr);
  const pats = net.patterns.filter((p) => p.route === routeIdx);
  // sentidos: agrupar por grupo de la última parada
  const dirs = new Map();
  for (const p of pats) {
    const last = net.stopGroup[p.stops[p.stops.length - 1]];
    if (!dirs.has(last)) dirs.set(last, []);
    dirs.get(last).push(p);
  }
  const ctx = { dayIdx, cache: new Map(), minT: -1e9, maxT: 1e9 };
  const out = [];
  for (const [lastG, list] of dirs) {
    // orden de paradas (por grupos): el recorrido más largo y se insertan las que falten
    list.sort((a, b) => b.stops.length - a.stops.length);
    const order = list[0].stops.map((s) => net.stopGroup[s]);
    for (const p of list.slice(1)) {
      let prev = -1;
      for (const s of p.stops) {
        const g = net.stopGroup[s];
        const at = order.indexOf(g);
        if (at >= 0) { prev = at; continue; }
        order.splice(prev + 1, 0, g);
        prev += 1;
      }
    }
    const trips = [];
    for (const p of list) {
      if (dayIdx < 0 || dayIdx >= net.meta.days) break;
      for (const ref of activeTrips(net, ctx, p.i)) {
        if (ref.shift !== 0) continue;
        const times = new Array(order.length).fill(null);
        p.stops.forEach((s, pos) => { times[order.indexOf(net.stopGroup[s])] = depAt(ref, pos); });
        trips.push({ times, headsign: net.hs[ref.trip.hs], pattern: p.i, first: ref.trip.times[0] });
      }
    }
    trips.sort((a, b) => a.times.find((x) => x != null) - b.times.find((x) => x != null));
    out.push({ to: net.groups[lastG].name, stops: order.map((g) => net.groups[g].name), trips });
  }
  return out.sort((a, b) => b.trips.length - a.trips.length);
}

/** Recorrido completo de un viaje concreto (para ver todas sus paradas). */
export function tripStops(net, pi, first, dateStr) {
  const dayIdx = dayIndex(net, dateStr);
  const ctx = { dayIdx, cache: new Map(), minT: -INF, maxT: INF };
  const ref = activeTrips(net, ctx, pi).find((r) => r.trip.times[0] + r.shift === first);
  if (!ref) return null;
  const p = net.patterns[pi];
  return p.stops.map((s, pos) => ({ stop: s, time: pos === 0 ? depAt(ref, pos) : arrAt(ref, pos) }));
}
