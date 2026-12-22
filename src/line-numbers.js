// Números que llevan los autobuses y que NO vienen en los datos abiertos.
// Clave: id de la línea («fuente:route_id», p. ej. la e6 de Plana es «gen:1729»; sale en la ficha
// de la línea). Valor: el número que pone en el bus. Lo que añadas aquí lo verá todo el mundo.
export const LINE_NUMBERS = {
  'gen:1729': '88', // (e6) Tarragona - Vila-seca - Salou · Plana (visto en el bus, dic 2026)
};

// Los que cada usuario pone desde la app (solo en su móvil)
const KEY = 'rtgn:lineNumbers';
let local = {};
try { local = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { local = {}; }

export function numberFor(id) {
  if (!id) return null;
  if (Object.prototype.hasOwnProperty.call(local, id)) return local[id] || null; // '' = quitar
  return LINE_NUMBERS[id] || null;
}

export function setLocalNumber(id, value) {
  local = { ...local, [id]: (value || '').trim() };
  try { localStorage.setItem(KEY, JSON.stringify(local)); } catch { /* sin almacenamiento */ }
}
