// Comprobación rápida con los datos reales: que carguen y que salgan rutas entre ciudades grandes.
import { readFileSync } from 'node:fs';
import { prepareNetwork, plan } from '../src/router/raptor.js';
import { lineLabel, agencyShort } from '../src/lines.js';

const net = prepareNetwork(JSON.parse(readFileSync(process.argv[2] || 'public/data/network.json', 'utf8')));
console.log(`${net.stops.length} paradas, ${net.routes.length} líneas, ${net.patterns.length} recorridos`);
if (net.stops.length < 10) { console.error('Muy pocas paradas: algo ha ido mal'); process.exit(1); }

const places = {
  Salou: [41.0770, 1.1400], Tarragona: [41.1180, 1.2440], Reus: [41.1540, 1.1080], Cambrils: [41.0700, 1.0560],
};
const d = new Date(Date.UTC(...net.start, 0, 0)); // fecha de inicio de la ventana (ayer)
d.setUTCDate(d.getUTCDate() + 1);
// próximo martes (día laborable)
while (d.getUTCDay() !== 2) d.setUTCDate(d.getUTCDate() + 1);
const date = d.toISOString().slice(0, 10);
let ok = 0;
for (const [a, b] of [['Salou', 'Tarragona'], ['Salou', 'Reus'], ['Cambrils', 'Tarragona']]) {
  const r = plan(net, { lat: places[a][0], lon: places[a][1] }, { lat: places[b][0], lon: places[b][1] }, { date, time: 9 * 60, maxWalkM: 1500 });
  console.log(`${a} → ${b} (${date} 09:00): ${r.journeys.length} opciones`);
  if (r.journeys.length) ok++;
}
if (!ok) { console.error('No sale ninguna ruta: revisa los datos'); process.exit(1); }

// Resumen para el log y para la página del workflow en GitHub
import { appendFileSync } from 'node:fs';
const byAgency = new Map();
for (const r of net.routes) byAgency.set(r.agency, (byAgency.get(r.agency) || 0) + 1);
const lines = ['## Ruta TGN · datos generados', '', `${net.groups.length} paradas · ${net.routes.length} líneas · ${net.patterns.length} recorridos`, '', '| Operador | Líneas |', '|---|---|'];
[...byAgency.entries()].sort((a, b) => b[1] - a[1]).forEach(([a, n]) => lines.push(`| ${a || '—'} | ${n} |`));
const ex = plan(net, { lat: places.Salou[0], lon: places.Salou[1] }, { lat: places.Reus[0], lon: places.Reus[1] }, { date, time: 9 * 60, maxWalkM: 1500 });
const hm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
lines.push('', `### Ejemplo: Salou → Reus, ${date} 09:00`);
for (const j of ex.journeys) {
  lines.push(`- ${hm(j.dep)} → ${hm(j.arr)}: ` + j.legs.map((l) => (l.type === 'walk' ? `🚶${l.min}′` : `**${lineLabel(net.routes[l.route])}** (${agencyShort(net.routes[l.route].agency)}) ${net.stops[l.from].name} → ${net.stops[l.to].name}`)).join(' · '));
}
const perTown = new Map();
for (const g of net.groups) perTown.set(g.town || '(sin municipio)', (perTown.get(g.town || '(sin municipio)') || 0) + 1);
lines.push('', '### Paradas por municipio (las 15 con más)', '');
[...perTown.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).forEach(([t, n]) => lines.push(`- ${t}: ${n}`));
lines.push('', `Paradas sin municipio: ${perTown.get('(sin municipio)') || 0} de ${net.groups.length}`);
const salou = net.groups.filter((g) => g.town === 'Salou').map((g) => g.name);
lines.push('', `Salou (${salou.length}): ${salou.slice(0, 40).join(' · ')}`);
lines.push('', '### Muestra de líneas (código · nombre largo · operador)', '');
const sample = net.routes.filter((r) => /plana|emt|reus transport|renfe/i.test(r.agency));
const seenAg = new Map();
for (const r of sample) { const n = seenAg.get(r.agency) || 0; if (n < 12) { lines.push(`- \`${r.short}\` · ${r.long} · ${r.agency}`); seenAg.set(r.agency, n + 1); } }
const modeCount = {};
for (const r of net.routes) modeCount[r.mode] = (modeCount[r.mode] || 0) + 1;
lines.push('', `### Modos: ${Object.entries(modeCount).map(([m, n]) => `${m} ${n}`).join(' · ')}`);
const fmt = (j) => `${hm(j.dep)}→${hm(j.arr)} ` + j.legs.filter((l) => l.type === 'ride').map((l) => `${net.routes[l.route].mode}:${lineLabel(net.routes[l.route])}`).join(' + ');
for (const modes of ['all', 'bus']) {
  const rr = plan(net, { lat: places.Salou[0], lon: places.Salou[1] }, { lat: places.Tarragona[0], lon: places.Tarragona[1] }, { date, time: 9 * 60, maxWalkM: 1500, modes });
  lines.push(`- Salou → Tarragona (${modes}): ${rr.journeys.map(fmt).join(' | ')}`);
  if (modes === 'bus' && rr.journeys.some((j) => j.legs.some((l) => l.type === 'ride' && net.routes[l.route].mode !== 'bus'))) { console.error('«Solo bus» deja pasar trenes'); process.exit(1); }
}
const salouTown = net.groups.find((g) => g.town === 'Salou');
const ct = plan(net, { lat: salouTown.lat, lon: salouTown.lon }, { town: 'Constantí', lat: 41.155, lon: 1.215 }, { date, time: 10 * 60 + 25, maxWalkM: 1000 });
lines.push('', `### Salou → Constantí (municipio), ${date} 10:25`);
ct.journeys.forEach((j) => lines.push(`- ${hm(j.dep)} → ${hm(j.arr)}: ` + j.legs.map((l) => (l.type === 'walk' ? `🚶${l.min}′` : `**${lineLabel(net.routes[l.route])}** ${net.stops[l.from].name} → ${net.stops[l.to].name} (${net.stops[l.to].town})`)).join(' · ')));
{
  const sat = new Date(Date.UTC(...net.start)); while (sat.getUTCDay() !== 6) sat.setUTCDate(sat.getUTCDate() + 1);
  const sd = sat.toISOString().slice(0, 10);
  const o = net.groups.find((g) => g.town === 'Salou' && /Barcelona, 8/.test(g.name)) || salouTown;
  const rs = plan(net, { name: o.name, lat: o.lat, lon: o.lon }, { town: 'Constantí', lat: 41.155, lon: 1.215 }, { date: sd, time: 600, maxWalkM: 1000, modes: 'bus', count: 6 });
  lines.push('', `### ${o.name} → Constantí, sábado ${sd} 10:00 (solo bus)`);
  rs.journeys.forEach((j) => lines.push(`- ${(j.tags || []).join(',') || '·'} ${hm(j.dep)} → ${hm(j.arr)} (${j.duration}′, ${j.transfers} tr.): ` + j.legs.filter((l) => l.type === 'ride').map((l) => lineLabel(net.routes[l.route])).join(' + ')));
}
const txt = lines.join('\n');
console.log(txt);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, txt + '\n');
