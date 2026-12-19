// Comprobación rápida con los datos reales: que carguen y que salgan rutas entre ciudades grandes.
import { readFileSync } from 'node:fs';
import { prepareNetwork, plan } from '../src/router/raptor.js';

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
