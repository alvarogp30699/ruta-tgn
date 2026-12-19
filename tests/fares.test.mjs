import assert from 'node:assert/strict';
import { estimateFare, zoneAt } from '../src/fares.js';
const salou = { lat: 41.0770, lon: 1.1400 }, tgn = { lat: 41.1180, lon: 1.2440 }, hosp = { lat: 40.9935, lon: 0.9225 }, vendrell = { lat: 41.219, lon: 1.535 };
let f = estimateFare([salou, tgn], { date: '2026-12-21', depMin: 480, arrMin: 520, legsCount: 1 });
console.log('Salou→Tarragona', f.zones, 'zona', f.perTrip, '€/viaje T-10'); assert.equal(f.zones, 1); assert.equal(f.perTrip, 0.675);
f = estimateFare([hosp, salou], { date: '2026-12-21', depMin: 480, arrMin: 540, legsCount: 1 });
console.log("Hospitalet→Salou", f.zones, 'zonas'); assert.equal(f.zones, 2);
f = estimateFare([hosp, salou, tgn, vendrell], { date: '2027-02-01', depMin: 480, arrMin: 600, legsCount: 2 });
console.log('Hospitalet→Vendrell (2027)', f.zones, 'zonas', f.titles[0], f.warnings); assert.equal(f.zones, 3);
f = estimateFare([salou, tgn], { date: '2026-12-21', depMin: 23 * 60 + 30, arrMin: 24 * 60 + 10, legsCount: 1 });
assert.ok(f.warnings.some((w) => w.includes('nocturnos')));
assert.equal(zoneAt(41.5, 0.5), null);
// por municipio: Constantí (no está en la tabla) no puede salir como zona de Tarragona
f = estimateFare([{ ...salou, town: 'Salou' }, { lat: 41.155, lon: 1.215, town: 'Constantí' }], { date: '2026-12-21', depMin: 600, arrMin: 670, legsCount: 2 });
assert.ok(f.unknown); console.log('Salou→Constantí: zona desconocida marcada', f.zones);
f = estimateFare([{ ...salou, town: 'Salou' }, { ...hosp, town: "l'Hospitalet de l'Infant" }], { date: '2026-12-21', depMin: 600, arrMin: 670, legsCount: 1 });
assert.equal(f.zones, 2);
console.log('OK tarifas');
