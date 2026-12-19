#!/usr/bin/env python3
"""Genera dos GTFS de EJEMPLO (horarios inventados) para probar la app sin conexión."""
import io
import os
import sys
import zipfile

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "demo")
os.makedirs(OUT, exist_ok=True)

STOPS = {
    "CAMP": ("Cambrils - Port", 41.0670, 1.0594),
    "CAMC": ("Cambrils - Centre", 41.0720, 1.0560),
    "SALB": ("Salou - C/ Barcelona", 41.0777, 1.1320),
    "SALE": ("Salou - Estació d'autobusos", 41.0763, 1.1394),
    "PAW":  ("PortAventura - Entrada", 41.0868, 1.1572),
    "VILA": ("Vila-seca - Centre", 41.1101, 1.1449),
    "TGNB": ("Tarragona - Estació d'autobusos", 41.1186, 1.2435),
    "TGNI": ("Tarragona - Imperial Tarraco", 41.1171, 1.2516),
    "PINE": ("La Pineda - Platja", 41.0800, 1.1830),
    "REUB": ("Reus - Estació d'autobusos", 41.1523, 1.1064),
    "REUH": ("Reus - Hospital Sant Joan", 41.1430, 1.1200),
    "URV":  ("Tarragona - Campus Sescelades", 41.1336, 1.2440),
    "AVE":  ("Estació Camp de Tarragona (AVE)", 41.1906, 1.2711),
}
RAIL_STOPS = {
    "RSAL": ("Salou-PortAventura (tren)", 41.0880, 1.1500),
    "RVIL": ("Vila-seca (tren)", 41.1095, 1.1460),
    "RTGN": ("Tarragona (tren)", 41.1110, 1.2530),
    "RREU": ("Reus (tren)", 41.1570, 1.1000),
}

# (route_id, short, long, color, stops, minutos entre paradas, primera, última, frecuencia laborable, frecuencia finde)
BUS = [
    ("L1", "e1", "Cambrils – Salou – Tarragona (DEMO)", "0066CC",
     ["CAMP", "CAMC", "SALB", "SALE", "PAW", "VILA", "TGNB"], [4, 6, 3, 5, 6, 12], 6 * 60, 23 * 60 + 50, 30, 60),
    ("L2", "e2", "Salou – La Pineda – Tarragona (DEMO)", "E65100",
     ["SALE", "PINE", "TGNI"], [8, 18], 7 * 60, 21 * 60, 60, 120),
    ("L3", "e3", "Reus – Vila-seca – Salou (DEMO)", "2E7D32",
     ["REUB", "REUH", "VILA", "PAW", "SALE"], [5, 9, 7, 5], 6 * 60 + 15, 22 * 60, 30, 60),
    ("L4", "e4", "Tarragona – Universitat – Estació Camp (DEMO)", "6A1B9A",
     ["TGNB", "URV", "AVE"], [7, 15], 6 * 60 + 10, 22 * 60 + 10, 30, 60),
    ("L5", "e5", "Reus – Tarragona (DEMO)", "C62828",
     ["REUB", "TGNB"], [25], 6 * 60, 22 * 60, 20, 40),
]
RAIL = [
    ("R14", "R14", "Reus – Tarragona (DEMO)", "8E24AA",
     ["RREU", "RVIL", "RSAL", "RTGN"], [6, 5, 9], 6 * 60 + 5, 22 * 60 + 5, 60, 60),
]


def hhmm(m):
    return f"{m // 60:02d}:{m % 60:02d}:00"


def write_feed(path, agency, stops, lines, route_type):
    files = {}
    files["agency.txt"] = f"agency_id,agency_name,agency_url,agency_timezone\nA,{agency},https://example.org,Europe/Madrid\n"
    files["stops.txt"] = "stop_id,stop_name,stop_lat,stop_lon\n" + "".join(
        f'{k},"{v[0]}",{v[1]},{v[2]}\n' for k, v in stops.items())
    files["calendar.txt"] = ("service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n"
                             "LAB,1,1,1,1,1,0,0,20240101,20301231\nFIN,0,0,0,0,0,1,1,20240101,20301231\n")
    files["calendar_dates.txt"] = "service_id,date,exception_type\nLAB,20261225,2\nFIN,20261225,1\n"
    routes, trips, st = ["route_id,agency_id,route_short_name,route_long_name,route_type,route_color,route_text_color"], \
        ["route_id,service_id,trip_id,trip_headsign,shape_id"], ["trip_id,arrival_time,departure_time,stop_id,stop_sequence"]
    shapes = ["shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence"]
    for rid, short, long_, color, seq, gaps, first, last, f_lab, f_fin in lines:
        for direction in (0, 1):
            s_ = seq if direction == 0 else list(reversed(seq))
            n_ = 0
            for a, b in zip(s_, s_[1:]):
                (_, la1, lo1), (_, la2, lo2) = stops[a], stops[b]
                for k in range(8):
                    f = k / 8
                    off = 0.0012 * (1 if direction == 0 else -1) * (f * (1 - f)) * 4
                    shapes.append(f"{rid}_{direction},{la1 + (la2 - la1) * f + off:.6f},{lo1 + (lo2 - lo1) * f - off:.6f},{n_}")
                    n_ += 1
            la, lo = stops[s_[-1]][1], stops[s_[-1]][2]
            shapes.append(f"{rid}_{direction},{la},{lo},{n_}")
        routes.append(f'{rid},A,{short},"{long_}",{route_type},{color},FFFFFF')
        for svc, freq in (("LAB", f_lab), ("FIN", f_fin)):
            for direction in (0, 1):
                s = seq if direction == 0 else list(reversed(seq))
                g = gaps if direction == 0 else list(reversed(gaps))
                t0 = first
                n = 0
                while t0 <= last:
                    tid = f"{rid}_{svc}_{direction}_{n}"
                    trips.append(f'{rid},{svc},{tid},"{stops[s[-1]][0]}",{rid}_{direction}')
                    t = t0
                    for i, sid in enumerate(s):
                        dwell = 1 if route_type == 2 and 0 < i < len(s) - 1 else 0
                        st.append(f"{tid},{hhmm(t)},{hhmm(t + dwell)},{sid},{i + 1}")
                        t += dwell + (g[i] if i < len(g) else 0)
                    t0 += freq
                    n += 1
    files["shapes.txt"] = "\n".join(shapes) + "\n"
    files["routes.txt"] = "\n".join(routes) + "\n"
    files["trips.txt"] = "\n".join(trips) + "\n"
    files["stop_times.txt"] = "\n".join(st) + "\n"
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        for n, c in files.items():
            z.writestr(n, c)


write_feed(os.path.join(OUT, "demo_bus.zip"), "Autobusos DEMO", STOPS, BUS, 3)
write_feed(os.path.join(OUT, "demo_tren.zip"), "Tren DEMO", RAIL_STOPS, RAIL, 2)
print("GTFS de ejemplo en", OUT)


# municipios de ejemplo (cuadrados) en formato Overpass
import json
def box(name, a, b, c, d):
    ring = [(a, c), (a, d), (b, d), (b, c), (a, c)]
    return {"type": "relation", "tags": {"name": name}, "members": [
        {"type": "way", "role": "outer", "geometry": [{"lat": y, "lon": x} for y, x in ring]}]}
towns = {"elements": [
    box("Cambrils", 41.04, 41.075, 1.00, 1.10), box("Salou", 41.05, 41.083, 1.10, 1.17),
    box("Vila-seca", 41.083, 41.13, 1.10, 1.22), box("Vila-seca", 41.07, 41.083, 1.17, 1.22), box("Tarragona", 41.09, 41.20, 1.22, 1.30),
    box("Reus", 41.13, 41.18, 1.05, 1.13)]}
with open(os.path.join(OUT, "municipios.json"), "w") as fh:
    json.dump(towns, fh)
