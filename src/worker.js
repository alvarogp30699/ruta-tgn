import {
  prepareNetwork, plan, groupDepartures, tripStops, nearbyStops, legGeometry, lineTimetable, routeOrder,
} from './router/raptor.js';
import { estimateFare } from './fares.js';

let net = null;

async function load(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`No se han podido cargar los horarios (${res.status})`);
  net = prepareNetwork(await res.json());
  const lines = net.routes.map((r) => r.i).sort((a, b) => routeOrder(net.routes[a], net.routes[b]));
  return {
    meta: net.meta,
    changes: net.changes,
    routes: net.routes,
    lines,
    stops: net.stops.map((s) => [s.name, s.lat, s.lon, s.town]),
    groups: net.groups.map((g) => [g.name, g.lat, g.lon, g.routes, g.town]),
  };
}

function enrich(result, date) {
  for (const j of result.journeys) {
    const pts = [];
    for (const l of j.legs) {
      if (l.type !== 'ride') continue;
      l.geom = legGeometry(net, l.pattern, l.boardPos, l.alightPos);
      for (const x of l.stops) pts.push(net.stops[x.stop]);
    }
    j.fare = estimateFare(pts, { date, depMin: j.dep, arrMin: j.arr, legsCount: j.legs.filter((l) => l.type === 'ride').length });
    if (j.legs.some((l) => l.type === 'ride' && /aeroport|aeropuerto|airport/i.test(`${net.routes[l.route].long} ${l.headsign}`))) {
      j.fare.warnings = [...(j.fare.warnings || []), 'Los títulos ATM no valen en los servicios al aeropuerto de Reus'];
    }
  }
  return result;
}

function nearbyGroups(lat, lon, radius, limit) {
  const seen = new Map();
  for (const n of nearbyStops(net, lat, lon, radius)) {
    const g = net.stopGroup[n.stop];
    if (!seen.has(g)) seen.set(g, { group: g, dist: n.dist });
  }
  return [...seen.values()].slice(0, limit);
}

self.onmessage = async ({ data }) => {
  const { id, cmd, args } = data;
  try {
    let result;
    if (cmd === 'init') result = await load(args.url);
    else if (!net) throw new Error('Datos no cargados');
    else if (cmd === 'plan') result = enrich(plan(net, args.from, args.to, args.opts), args.opts.date);
    else if (cmd === 'departures') result = groupDepartures(net, args.group, args.date, args.time, args.span);
    else if (cmd === 'trip') result = tripStops(net, args.pattern, args.first, args.date);
    else if (cmd === 'nearby') result = nearbyGroups(args.lat, args.lon, args.radius, args.limit || 10);
    else if (cmd === 'line') result = lineTimetable(net, args.route, args.date);
    self.postMessage({ id, result });
  } catch (e) {
    self.postMessage({ id, error: e.message || String(e) });
  }
};
