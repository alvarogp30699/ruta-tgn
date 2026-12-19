import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { prepareNetwork, plan, departures, lineTimetable, legGeometry } from '../src/router/raptor.js';

const raw = JSON.parse(readFileSync(process.argv[2] || '/tmp/demo/network.json', 'utf8'));
const net = prepareNetwork(raw);
const byName = (n) => net.stops.findIndex((s) => s.name.includes(n));
const P = (n) => { const st = net.stops[byName(n)]; return { name: st.name, lat: st.lat, lon: st.lon }; };
const hm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const show = (j) => `${hm(j.dep)}→${hm(j.arr)} (${j.duration}′, ${j.transfers} transb.) ` +
  j.legs.map((l) => (l.type === 'walk' ? `🚶${l.min}` : `[${net.routes[l.route].short} ${hm(l.dep)} ${net.stops[l.from].name}→${net.stops[l.to].name}]`)).join(' ');

// 1) directo Cambrils → Tarragona, lunes 21/12/2026 a las 8:00
let r = plan(net, P('Cambrils - Port'), P("Tarragona - Estació d'autobusos"), { date: '2026-12-21', time: 480 });
console.log('Cambrils→Tarragona'); r.journeys.forEach((j) => console.log('  ', show(j)));
assert.ok(r.journeys.length >= 3);
assert.equal(r.journeys[0].transfers, 0);

// 2) con transbordo: Salou (calle Barcelona, por coordenadas) → Estació Camp AVE
r = plan(net, { lat: 41.0780, lon: 1.1310 }, P('Camp de Tarragona'), { date: '2026-12-21', time: 480 });
console.log('Salou→AVE'); r.journeys.forEach((j) => console.log('  ', show(j)));
assert.ok(r.journeys.length >= 2);
assert.ok(r.journeys.every((j) => j.transfers >= 1));

// 3) llegar antes de las 10:00
r = plan(net, P('Reus - Estació'), P('Camp de Tarragona'), { date: '2026-12-21', time: 600, arriveBy: true });
console.log('Reus→AVE llegar antes 10:00'); r.journeys.forEach((j) => console.log('  ', show(j)));
assert.ok(r.journeys.length && r.journeys.every((j) => j.arr <= 600));

// 4) festivo (25/12 usa horario de fin de semana)
r = plan(net, P('Cambrils - Port'), P("Tarragona - Estació d'autobusos"), { date: '2026-12-25', time: 480 });
const gaps = r.journeys.slice(1).map((j, i) => j.dep - r.journeys[i].dep);
console.log('Festivo gaps', gaps);
assert.ok(gaps.every((g) => g >= 60));

// 5) pasada la medianoche
r = plan(net, P('Cambrils - Port'), P("Tarragona - Estació d'autobusos"), { date: '2026-12-21', time: 23 * 60 + 40 });
console.log('Noche'); r.journeys.forEach((j) => console.log('  ', show(j)));
assert.ok(r.journeys[0].dep >= 23 * 60 + 40);

// 6) próximas salidas
const d = departures(net, byName("Salou - Estació"), '2026-12-21', 480);
console.log('Salidas Salou', d.slice(0, 6).map((x) => `${hm(x.time)} ${net.routes[x.route].short} → ${x.headsign}`));
assert.ok(d.length > 5);

// 7) bus + tren con transbordo a pie (Vila-seca)
r = plan(net, P('Cambrils - Centre'), P('Reus (tren)'), { date: '2026-12-21', time: 600 });
console.log('Cambrils→Reus tren'); r.journeys.forEach((j) => console.log('  ', show(j)));
assert.ok(r.journeys.length);
// 8) solo bus: no debe usar el tren
r = plan(net, P('Cambrils - Centre'), P('Reus (tren)'), { date: '2026-12-21', time: 600, modes: 'bus', maxWalkM: 1500 });
console.log('Solo bus'); r.journeys.forEach((j) => console.log('  ', show(j)));
assert.ok(r.journeys.every((j) => j.legs.every((l) => l.type === 'walk' || net.routes[l.route].mode === 'bus')));

// 9) horario de línea
const tt = lineTimetable(net, 0, '2026-12-21');
console.log('Línea e1:', tt.map((d) => `${d.to}: ${d.stops.length} paradas, ${d.trips.length} viajes`));
assert.ok(tt.length === 2 && tt[0].trips.length > 10);

// 10) geometría con trazado real
const g = legGeometry(net, 0, 0, 2);
console.log('Puntos del trazado:', g.length);
assert.ok(g.length > 3);

// 11) destino = municipio entero
r = plan(net, P('Cambrils - Port'), { town: 'Reus', lat: 41.15, lon: 1.11 }, { date: '2026-12-21', time: 480 });
console.log('Cambrils→(municipio) Reus'); r.journeys.forEach((j) => console.log('  ', show(j)));
assert.ok(r.journeys.length && r.journeys.every((j) => net.stops[j.legs.filter((l) => l.type === 'ride').at(-1).to].town === 'Reus'));
// 12) nunca dos tramos a pie seguidos
for (const j of r.journeys) j.legs.forEach((l, i) => assert.ok(!(l.type === 'walk' && j.legs[i + 1]?.type === 'walk')));

// 13) siempre hay una recomendada
r = plan(net, P('Cambrils - Port'), P("Tarragona - Estació d'autobusos"), { date: '2026-12-21', time: 480 });
assert.equal(r.journeys.filter((j) => j.tags?.includes('Recomendada')).length, 1);
console.log('Recomendada:', show(r.journeys.find((j) => j.tags?.includes('Recomendada'))));

console.log('\nOK, todas las pruebas pasan');
