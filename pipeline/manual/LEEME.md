# Horarios añadidos a mano

Pon aquí un `.zip` en formato GTFS con las líneas que no estén en los datos oficiales
(por ejemplo, los lanzaderas de BusPlana a la estación del AVE). El proceso diario los
mezcla con el resto automáticamente.

Un GTFS mínimo lleva estos ficheros de texto (CSV) dentro del zip:

- `agency.txt` – `agency_id,agency_name,agency_url,agency_timezone`
- `stops.txt` – `stop_id,stop_name,stop_lat,stop_lon`
- `routes.txt` – `route_id,agency_id,route_short_name,route_long_name,route_type,route_color`
  (`route_type` 3 = bus, 2 = tren)
- `calendar.txt` – `service_id,monday,…,sunday,start_date,end_date`
- `trips.txt` – `route_id,service_id,trip_id,trip_headsign`
- `stop_times.txt` – `trip_id,arrival_time,departure_time,stop_id,stop_sequence`

`tests/make_demo_gtfs.py` es un ejemplo de cómo generar uno con Python.
