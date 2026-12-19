# Ruta TGN

App web instalable (PWA) para moverse en bus y tren por la provincia de Tarragona:
de A a B, qué línea coger, a qué hora, dónde hacer transbordo y cuánto se camina.

- **Datos oficiales y gratuitos** (GTFS): autobuses interurbanos de la Generalitat
  (incluida Empresa Plana), EMT Tarragona, Reus Transport (bus urbano de Reus) y Renfe
  (Rodalies y Media Distancia).
- **Funciones**: ruta A→B con transbordos (salir ahora / a una hora / llegar antes de),
  trazado real en el mapa, precio con títulos ATM Camp de Tarragona, modo «en camino» con
  avisos, horario completo de cada línea, próximas salidas por parada, favoritos, filtro
  solo bus y enlaces para compartir una búsqueda.
- **Sin servidor**: cada día un GitHub Action descarga los horarios, los filtra a la
  provincia y publica la app en GitHub Pages. Las rutas se calculan en el propio móvil.
- **Funciona sin conexión** una vez abierta (salvo el mapa de calles y la búsqueda de direcciones).

## Puesta en marcha (GitHub Pages)

1. Crea un repositorio en GitHub (puede ser privado si tu plan lo permite con Pages, o público) y sube esta carpeta:
   ```bash
   git init && git add . && git commit -m "Ruta TGN"
   git branch -M main
   git remote add origin https://github.com/TU_USUARIO/ruta-tgn.git
   git push -u origin main
   ```
2. En el repo: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Ve a **Actions → "Horarios y publicación" → Run workflow** (o espera al push).
   Tarda 2-3 minutos. La dirección será `https://TU_USUARIO.github.io/ruta-tgn/`.
4. En el iPhone: abre esa dirección en Safari → Compartir → **Añadir a pantalla de inicio**.

Después se actualiza sola cada noche. Si un día no se pueden descargar los datos de la
Generalitat, la publicación falla y se queda la versión del día anterior.

## Trabajar en local

```bash
npm install
npm run data      # descarga los horarios reales (necesita internet)
# o bien:
npm run demo      # genera horarios de EJEMPLO para probar sin internet
npm run dev       # http://localhost:5173
npm test          # pruebas del buscador
```

## Estructura

| Carpeta | Qué hay |
|---|---|
| `pipeline/build.py` | Descarga y convierte los GTFS (solo Python estándar) |
| `pipeline/feeds.json` | Fuentes de datos, zona (bbox) y parámetros de caminar |
| `pipeline/manual/` | GTFS hechos a mano para líneas que falten (p. ej. lanzaderas al AVE) |
| `src/router/raptor.js` | Buscador de rutas (algoritmo RAPTOR) |
| `src/worker.js` | Ejecuta el buscador en segundo plano |
| `src/components/` | Pantallas (buscador, resultados, detalle, paradas) |
| `.github/workflows/deploy.yml` | Actualización diaria y publicación |

## Añadir o cambiar fuentes

Edita `pipeline/feeds.json`. Cada fuente admite varias URL (se prueba la siguiente si una falla).
Para ampliar o reducir la zona cambia `region.bbox`.

Para añadir otro operador, ponlo como una fuente más (busca su GTFS en el Punto de Acceso
Nacional, nap.transportes.gob.es, o en mobilitydatabase.org).

## Tarifas ATM

Están en `src/fares.js`: tabla de precios por año y zonas por municipio. Solo están los
municipios cuya zona está confirmada en fuentes oficiales; si un recorrido pasa por otros, la app
lo marca como aproximado (≈). Para añadir uno, copia una línea de `ZONES` con su centro y radio.
Revisa los precios cuando la ATM publique la tabla definitiva de 2027.

## Modo «en camino»

Sigue el viaje con el GPS, mantiene la pantalla encendida y avisa con sonido (y notificación si
la app está instalada y tiene permiso) 3 min antes de que salga tu bus y en la penúltima parada.
En iPhone solo funciona **con la app abierta**: iOS no deja a las webs usar el GPS en segundo plano.

## Limitaciones conocidas

- Horarios **programados**, no en tiempo real (los operadores de la zona no publican tiempo real abierto).
- Los servicios privados que no estén en los datos de la Generalitat (lanzaderas BusPlana al AVE,
  buses de aeropuerto) no salen hasta que se añadan en `pipeline/manual/`.
- El GTFS de Renfe para Catalunya tiene huecos conocidos (p. ej. algunas circulaciones de la RT2).

## Créditos y licencias de datos

Generalitat de Catalunya (dades obertes), EMT Tarragona, Renfe Data. Mapa © OpenFreeMap y
colaboradores de OpenStreetMap. Búsqueda de direcciones: Photon (Komoot).
Si la haces pública, mantén estos créditos visibles (ya salen en Ajustes).
