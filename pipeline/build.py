#!/usr/bin/env python3
"""
Ruta TGN – generador de datos.

Descarga los GTFS configurados en feeds.json, se queda solo con lo que pasa por
la provincia de Tarragona y escribe un JSON compacto que la app carga en el móvil.

Uso:
    python pipeline/build.py                      # descarga y genera public/data/network.json
    python pipeline/build.py --gtfs a.zip b.zip   # usa ficheros locales en vez de descargar
    python pipeline/build.py --out otra/ruta.json

Solo usa la librería estándar de Python (3.9+).
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import math
import re
import os
import sys
import time
import urllib.parse
import urllib.request
import zipfile
from collections import defaultdict
from datetime import date, datetime, timedelta

try:
    from zoneinfo import ZoneInfo
    TZ = ZoneInfo("Europe/Madrid")
except Exception:  # pragma: no cover
    TZ = None

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG_PATH = os.path.join(ROOT, "pipeline", "feeds.json")
CACHE_DIR = os.path.join(ROOT, "pipeline", ".cache")
# Súbelo cuando cambie la forma de generar los datos: así no se comparan con los de ayer
# (evita avisos de «cambios de horario» que en realidad son cambios del proceso)
PIPELINE_VERSION = 3
UA = "RutaTGN/1.0 (+https://github.com) python-urllib"


# ───────────────────────── utilidades ─────────────────────────

def log(*a):
    print(*a, file=sys.stderr, flush=True)


def today_madrid() -> date:
    if TZ:
        return datetime.now(TZ).date()
    return date.today()


def parse_time(s: str):
    """'HH:MM:SS' -> minutos (redondeado). Admite horas >= 24."""
    s = (s or "").strip()
    if not s:
        return None
    parts = s.split(":")
    try:
        h, m = int(parts[0]), int(parts[1])
        sec = int(parts[2]) if len(parts) > 2 else 0
    except ValueError:
        return None
    return h * 60 + m + (1 if sec >= 30 else 0)


def parse_date(s: str) -> date:
    s = s.strip()
    return date(int(s[0:4]), int(s[4:6]), int(s[6:8]))


def dist_m(lat1, lon1, lat2, lon2):
    x = math.radians(lon2 - lon1) * math.cos(math.radians((lat1 + lat2) / 2))
    y = math.radians(lat2 - lat1)
    return 6371000 * math.hypot(x, y)


def norm_color(c: str, default: str) -> str:
    c = (c or "").strip().lstrip("#")
    if len(c) == 6:
        try:
            int(c, 16)
            return c.upper()
        except ValueError:
            pass
    return default


def clean_name(s):
    """«Reus        -Torredembarra» -> «Reus - Torredembarra» (sin romper «Vila-seca»)."""
    s = re.sub(r"\s+-\s*|\s*-\s+", " - ", (s or "").strip())
    return re.sub(r"\s{2,}", " ", s)


def simplify(pts, keep, eps):
    """Douglas-Peucker que conserva siempre los índices de `keep`. Devuelve índices."""
    keep = sorted(keep)
    out = []
    for a, b in zip(keep, keep[1:]):
        stack, sel = [(a, b)], {a, b}
        while stack:
            i, j = stack.pop()
            if j - i < 2:
                continue
            (y1, x1), (y2, x2) = pts[i], pts[j]
            dx, dy = x2 - x1, y2 - y1
            norm_ = math.hypot(dx, dy) or 1e-12
            far, fk = -1, -1
            for k in range(i + 1, j):
                y0, x0 = pts[k]
                d = abs(dy * x0 - dx * y0 + x2 * y1 - y2 * x1) / norm_
                if d > far:
                    far, fk = d, k
            if far > eps:
                sel.add(fk)
                stack += [(i, fk), (fk, j)]
        out.extend(sorted(sel))
    if not out:
        out = keep
    return sorted(set(out))


def mode_of(route_type: str) -> str:
    try:
        t = int(route_type)
    except (TypeError, ValueError):
        return "bus"
    if t in (2,) or 100 <= t < 200:
        return "rail"
    if t in (0, 5, 6, 7, 11, 12) or 900 <= t < 1000:
        return "tram"
    if t == 1 or 400 <= t < 500:
        return "metro"
    if t == 4 or 1000 <= t < 1100:
        return "ferry"
    return "bus"


# ───────────────────────── lectura GTFS ─────────────────────────

class Gtfs:
    """Acceso perezoso a un GTFS en zip (también admite zips con subcarpeta)."""

    def __init__(self, path: str):
        self.zf = zipfile.ZipFile(path)
        self.names = {}
        for n in self.zf.namelist():
            base = n.rsplit("/", 1)[-1].lower()
            if base.endswith(".txt"):
                self.names.setdefault(base, n)

    def has(self, name):
        return name in self.names

    def rows(self, name):
        """Lee un CSV del zip en streaming (los GTFS grandes ocupan cientos de MB)."""
        if name not in self.names:
            return
        with self.zf.open(self.names[name]) as fh:
            head = fh.read(65536)
        enc = "utf-8-sig"
        try:
            head.decode("utf-8")
        except UnicodeDecodeError as e:
            if e.start < len(head) - 4:   # no es un carácter cortado al final del bloque
                enc = "latin-1"
        with self.zf.open(self.names[name]) as fh:
            text = io.TextIOWrapper(fh, encoding=enc, errors="replace", newline="")
            reader = csv.DictReader(text)
            for row in reader:
                yield {(k or "").strip(): (v or "").strip() for k, v in row.items()}


def download(feed: dict) -> str | None:
    os.makedirs(CACHE_DIR, exist_ok=True)
    dest = os.path.join(CACHE_DIR, f"{feed['id']}.zip")
    for url in feed["urls"]:
        for attempt in range(3):
            try:
                log(f"  ↓ {url} (intento {attempt + 1})")
                req = urllib.request.Request(url, headers={"User-Agent": UA})
                with urllib.request.urlopen(req, timeout=180) as r:
                    data = r.read()
                if not zipfile.is_zipfile(io.BytesIO(data)):
                    raise ValueError("la respuesta no es un zip")
                with open(dest, "wb") as fh:
                    fh.write(data)
                log(f"    ok, {len(data) / 1e6:.1f} MB")
                return dest
            except Exception as e:  # noqa: BLE001
                log(f"    fallo: {e}")
                time.sleep(2 + attempt * 3)
    return None


# ───────────────────────── municipios ─────────────────────────

OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter",
            "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]


def fetch_municipalities(cache_path):
    """Límites de los municipios de la provincia de Tarragona (OpenStreetMap)."""
    q = ('[out:json][timeout:180];'
         'area["boundary"="administrative"]["admin_level"="6"]["name"="Tarragona"]->.p;'
         'relation["boundary"="administrative"]["admin_level"="8"](area.p);out geom;')
    for url in OVERPASS:
        for attempt in range(2):
            try:
                log(f"  ↓ municipios desde {url}")
                req = urllib.request.Request(url, data=("data=" + urllib.parse.quote(q)).encode(),
                                             headers={"User-Agent": UA})
                with urllib.request.urlopen(req, timeout=240) as r:
                    data = json.loads(r.read().decode("utf-8"))
                if len(data.get("elements", [])) > 50:
                    with open(cache_path, "w", encoding="utf-8") as fh:
                        json.dump(data, fh)
                    return data
            except Exception as e:  # noqa: BLE001
                log(f"    fallo: {e}")
                time.sleep(5)
    if os.path.exists(cache_path):
        log("  (uso la copia en caché de los municipios)")
        with open(cache_path, encoding="utf-8") as fh:
            return json.load(fh)
    return None


def parse_municipalities(data):
    """Devuelve [(nombre, [segmentos], bbox)]; con regla par-impar no hace falta unir los anillos."""
    out = []
    for el in (data or {}).get("elements", []):
        name = (el.get("tags") or {}).get("name")
        if not name:
            continue
        segs = []
        for m in el.get("members", []):
            if m.get("type") != "way" or m.get("role") not in ("outer", "inner", ""):
                continue
            g = m.get("geometry") or []
            for p1, p2 in zip(g, g[1:]):
                segs.append((p1["lat"], p1["lon"], p2["lat"], p2["lon"]))
        if not segs:
            continue
        lats = [x for sg in segs for x in (sg[0], sg[2])]
        lons = [x for sg in segs for x in (sg[1], sg[3])]
        out.append((name, segs, (min(lats), max(lats), min(lons), max(lons))))
    return out


def town_of(munis, lat, lon):
    for name, segs, (a, b, c, d) in munis:
        if not (a <= lat <= b and c <= lon <= d):
            continue
        inside = False
        for y1, x1, y2, x2 in segs:
            if (y1 > lat) != (y2 > lat):
                x = x1 + (lat - y1) * (x2 - x1) / (y2 - y1)
                if x > lon:
                    inside = not inside
        if inside:
            return name
    return ""


# ───────────────────────── zonas ATM ─────────────────────────

ZONES_URL = ("https://ca.atm.cat/documents/662112/777552/municipis_per_zona_sector_tarifari_atm_CAT.csv/"
             "21fb292e-0597-6374-d1ce-e91535584702")


def norm_town(name: str) -> str:
    """«Aleixar, l'» y «l'Aleixar» -> «aleixar»."""
    import unicodedata
    n = unicodedata.normalize("NFD", name or "")
    n = "".join(c for c in n if unicodedata.category(c) != "Mn").lower()
    if "," in n:                         # forma invertida del CSV
        a, _, b = n.partition(",")
        n = f"{b.strip()} {a.strip()}"
    n = re.sub(r"^(el|la|els|les|l')\s*", "", n.replace("’", "'"))
    return re.sub(r"[^a-z0-9]", "", n)


def fetch_zones(cache_path):
    """{municipio normalizado: zona} de la ATM Camp de Tarragona (CSV oficial de atm.cat)."""
    text = None
    for attempt in range(3):
        try:
            log(f"  ↓ zonas ATM (intento {attempt + 1})")
            req = urllib.request.Request(ZONES_URL, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                raw = r.read()
            text = raw.decode("utf-8-sig", errors="replace")
            if "Municipi" not in text:
                raise ValueError("no parece el CSV de zonas")
            with open(cache_path, "w", encoding="utf-8") as fh:
                fh.write(text)
            break
        except Exception as e:  # noqa: BLE001
            log(f"    fallo: {e}")
            time.sleep(3)
    if text is None and os.path.exists(cache_path):
        log("  (uso la copia en caché de las zonas)")
        with open(cache_path, encoding="utf-8") as fh:
            text = fh.read()
    if text is None:
        # copia en el repo (CSV oficial 2025 de atm.cat): el servidor de la ATM a veces no
        # envía bien su certificado y la descarga falla; no se desactiva la verificación TLS
        local = os.path.join(ROOT, "pipeline", "zonas_atm.csv")
        if os.path.exists(local):
            log("  (uso pipeline/zonas_atm.csv del repositorio)")
            with open(local, encoding="utf-8") as fh:
                text = fh.read()
    zones = {}
    if not text:
        return zones
    for row in csv.reader(io.StringIO(text), delimiter=";"):
        if len(row) < 6 or row[4].strip() != "Tarragona":
            continue
        z = row[5].strip().replace(",", ".")
        if z and "fora" not in z.lower():
            zones[norm_town(row[1])] = z
    return zones


def zone_for(zones, town):
    if not town or not zones:
        return ""
    k = norm_town(town)
    if k in zones:
        return zones[k]
    for name, z in zones.items():          # «Vandellòs i l'Hospitalet» vs «… de l'Infant»
        if name.startswith(k) or k.startswith(name):
            return z
    return ""


# ───────────────────────── construcción ─────────────────────────

class Builder:
    def __init__(self, cfg: dict, start: date, munis=None):
        self.cfg = cfg
        self.munis = munis or []
        self.zones = {}
        self.town_cache = {}
        bb = cfg["region"]["bbox"]
        self.bbox = (bb["minLat"], bb["maxLat"], bb["minLon"], bb["maxLon"])
        self.start = start
        self.days = int(cfg.get("windowDays", 45))

        self.stops = []          # [name, lat, lon]
        self.stop_index = {}     # gid -> idx
        self.routes = []         # [short, long, color, text, mode, agency]
        self.route_index = {}
        self.svc = []            # bitstrings
        self.svc_index = {}      # bitstring -> idx (dedup)
        self.headsigns = []
        self.hs_index = {}
        self.patterns = {}       # (route_idx, tuple(stops)) -> list of trips
        self.feed_stats = []
        self.shape_pts = {}      # (feed, shape_id) -> [(lat, lon)]
        self.trip_keys = {}      # (origen, hora, destino, hora, días) -> feed (para quitar duplicados entre fuentes)
        self.pattern_shape = {}  # pattern key -> (feed, shape_id)

    def in_bbox(self, lat, lon):
        a, b, c, d = self.bbox
        if not (a <= lat <= b and c <= lon <= d):
            return False
        if not self.munis:          # sin municipios: solo el rectángulo
            return True
        return bool(self.town(lat, lon))

    def town(self, lat, lon):
        k = (round(lat, 6), round(lon, 6))
        if k not in self.town_cache:
            self.town_cache[k] = town_of(self.munis, lat, lon)
        return self.town_cache[k]

    def hs(self, text):
        text = text or ""
        if text not in self.hs_index:
            self.hs_index[text] = len(self.headsigns)
            self.headsigns.append(text)
        return self.hs_index[text]

    def services(self, g: Gtfs):
        """service_id -> bitstring de días activos en la ventana."""
        days = [self.start + timedelta(days=i) for i in range(self.days)]
        active = defaultdict(lambda: [False] * self.days)
        for r in g.rows("calendar.txt"):
            try:
                s, e = parse_date(r["start_date"]), parse_date(r["end_date"])
            except (KeyError, ValueError, IndexError):
                continue
            flags = [r.get(k) == "1" for k in
                     ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")]
            arr = active[r["service_id"]]
            for i, d in enumerate(days):
                if s <= d <= e and flags[d.weekday()]:
                    arr[i] = True
        for r in g.rows("calendar_dates.txt"):
            try:
                d = parse_date(r["date"])
            except (KeyError, ValueError, IndexError):
                continue
            i = (d - self.start).days
            if 0 <= i < self.days:
                active[r["service_id"]][i] = r.get("exception_type") == "1"
        out = {}
        for sid, arr in active.items():
            if any(arr):
                out[sid] = "".join("1" if x else "0" for x in arr)
        return out

    def add_feed(self, fid: str, meta: dict, path: str):
        log(f"• Procesando {meta.get('name', fid)}")
        g = Gtfs(path)

        # paradas
        local_stops = {}
        parents = {}
        for r in g.rows("stops.txt"):
            try:
                lat, lon = float(r["stop_lat"]), float(r["stop_lon"])
            except (KeyError, ValueError):
                continue
            local_stops[r["stop_id"]] = (r.get("stop_name") or r["stop_id"], lat, lon)
            if r.get("parent_station"):
                parents[r["stop_id"]] = r["parent_station"]

        agencies = {r.get("agency_id", ""): r.get("agency_name", "") for r in g.rows("agency.txt")}
        default_agency = next(iter(agencies.values()), meta.get("name", ""))

        routes = {}
        flt = (meta.get("agencyFilter") or "").lower()
        for r in g.rows("routes.txt"):
            if flt:
                ag = (agencies.get(r.get("agency_id", ""), default_agency) or "").lower()
                if flt not in ag:
                    continue
            routes[r["route_id"]] = r
        if flt:
            log(f"  líneas del operador «{flt}»: {len(routes)}")

        services = self.services(g)
        log(f"  servicios activos en la ventana: {len(services)}")

        trips = {}
        for r in g.rows("trips.txt"):
            if r.get("service_id") in services and r.get("route_id") in routes:
                trips[r["trip_id"]] = r
        log(f"  viajes con servicio: {len(trips)}")

        # trazados (shapes.txt), solo los que usan los viajes
        wanted = {t.get("shape_id") for t in trips.values() if t.get("shape_id")}
        pts = defaultdict(list)
        if wanted and g.has("shapes.txt"):
            for r in g.rows("shapes.txt"):
                sid = r.get("shape_id")
                if sid not in wanted:
                    continue
                try:
                    pts[sid].append((int(float(r.get("shape_pt_sequence") or 0)), float(r["shape_pt_lat"]), float(r["shape_pt_lon"])))
                except (KeyError, ValueError):
                    continue
        for sid, lst in pts.items():
            lst.sort()
            self.shape_pts[(fid, sid)] = [(la, lo) for _, la, lo in lst]
        log(f"  trazados: {len(pts)}")

        # stop_times agrupados por viaje
        st = defaultdict(list)
        for r in g.rows("stop_times.txt"):
            tid = r.get("trip_id")
            if tid not in trips:
                continue
            sid = r.get("stop_id")
            if sid not in local_stops:
                continue
            try:
                seq = int(float(r.get("stop_sequence") or 0))
            except ValueError:
                seq = 0
            st[tid].append((seq, sid, parse_time(r.get("arrival_time")), parse_time(r.get("departure_time"))))

        kept_trips = 0
        dup = 0
        used_routes = set()
        for tid, rows in st.items():
            rows.sort(key=lambda x: x[0])
            # interpolar horas que falten
            times = []
            for _, sid, a, d in rows:
                a = a if a is not None else d
                d = d if d is not None else a
                times.append([a, d])
            known = [i for i, t in enumerate(times) if t[0] is not None]
            if len(known) < 2:
                continue
            for i in range(len(times)):
                if times[i][0] is None:
                    prev = max(k for k in known if k < i) if any(k < i for k in known) else None
                    nxt = min(k for k in known if k > i) if any(k > i for k in known) else None
                    if prev is None or nxt is None:
                        continue
                    f = (i - prev) / (nxt - prev)
                    v = round(times[prev][1] + f * (times[nxt][0] - times[prev][1]))
                    times[i] = [v, v]
            # solo paradas dentro de la provincia
            seq = []
            for (_, sid, _, _), t in zip(rows, times):
                if t[0] is None:
                    continue
                name, lat, lon = local_stops[sid]
                if not self.in_bbox(lat, lon):
                    continue
                gid = f"{fid}:{sid}"
                if gid not in self.stop_index:
                    self.stop_index[gid] = len(self.stops)
                    self.stops.append([name, round(lat, 6), round(lon, 6)])
                idx = self.stop_index[gid]
                if seq and seq[-1][0] == idx:
                    seq[-1][2] = t[1]
                    continue
                seq.append([idx, t[0], t[1]])
            if len(seq) < 2:
                continue
            # horas no decrecientes
            ok = True
            last = -1
            for _, a, d in seq:
                if a < last or d < a:
                    ok = False
                    break
                last = d
            if not ok:
                continue

            trip = trips[tid]
            # el mismo tren puede venir en dos ficheros (Rodalies y Media Distancia de Renfe),
            # cada uno con su forma de describir los días: se compara día a día
            nm = lambda i: re.sub(r"[^a-z0-9]", "", self.stops[i][0].lower())
            dkey = (nm(seq[0][0]), seq[0][2], nm(seq[-1][0]), seq[-1][1])
            bits = services[trip["service_id"]]
            mask = int(bits[::-1], 2)
            owner = self.trip_keys.get(dkey)
            if owner is not None and owner[0] != fid:
                rest = mask & ~owner[1]            # días que la otra fuente no tiene
                if rest == 0:
                    dup += 1
                    continue
                if rest != mask:
                    dup += 1
                    bits = format(rest, f"0{len(bits)}b")[::-1]
            if owner is None or owner[0] == fid:
                self.trip_keys[dkey] = (fid, (owner[1] if owner else 0) | mask)
            rid = trip["route_id"]
            rkey = f"{fid}:{rid}"
            if rkey not in self.route_index:
                rr = routes[rid]
                mode = mode_of(rr.get("route_type"))
                default_bg = {"rail": "7B2D8E", "tram": "0B8043", "metro": "C62828"}.get(mode, "1565C0")
                self.route_index[rkey] = len(self.routes)
                self.routes.append([
                    clean_name(rr.get("route_short_name")),
                    clean_name(rr.get("route_long_name")),
                    norm_color(rr.get("route_color"), default_bg),
                    norm_color(rr.get("route_text_color"), "FFFFFF"),
                    mode,
                    agencies.get(rr.get("agency_id", ""), default_agency) or meta.get("name", ""),
                    rkey,
                ])
            ridx = self.route_index[rkey]
            used_routes.add(ridx)

            if bits not in self.svc_index:
                self.svc_index[bits] = len(self.svc)
                self.svc.append(bits)
            sidx = self.svc_index[bits]

            headsign = trip.get("trip_headsign") or self.stops[seq[-1][0]][0]
            key = (ridx, tuple(s[0] for s in seq))
            flat = []
            for _, a, d in seq:
                flat.extend([a, d])
            enc = [sidx, self.hs(headsign), flat[0]] + [flat[i] - flat[i - 1] for i in range(1, len(flat))]
            self.patterns.setdefault(key, []).append(enc)
            shp = trip.get("shape_id")
            if key not in self.pattern_shape and shp and (fid, shp) in self.shape_pts:
                self.pattern_shape[key] = (fid, shp)
            kept_trips += 1

        self.feed_stats.append({
            "id": fid,
            "name": meta.get("name", fid),
            "attribution": meta.get("attribution", meta.get("name", fid)),
            "routes": len(used_routes),
            "trips": kept_trips,
        })
        log(f"  → {kept_trips} viajes y {len(used_routes)} líneas en la provincia"
            + (f" ({dup} repetidos de otra fuente, descartados)" if dup else ""))

    def footpaths(self):
        w = self.cfg.get("walk", {})
        radius = float(w.get("transferRadiusM", 400))
        speed = float(w.get("speedMPerMin", 75))
        detour = float(w.get("detourFactor", 1.3))
        cell = radius / 111000.0
        grid = defaultdict(list)
        for i, (_, lat, lon, *_r) in enumerate(self.stops):
            grid[(int(lat / cell), int(lon / cell))].append(i)
        out = []
        for i, (_, lat, lon, *_r) in enumerate(self.stops):
            cx, cy = int(lat / cell), int(lon / cell)
            for dx in (-1, 0, 1):
                for dy in (-2, -1, 0, 1, 2):
                    for j in grid.get((cx + dx, cy + dy), ()):
                        if j <= i:
                            continue
                        d = dist_m(lat, lon, self.stops[j][1], self.stops[j][2])
                        if d <= radius:
                            out.append([i, j, max(1, math.ceil(d * detour / speed))])
        return out

    def geometry(self, key, stops, cache, shapes):
        """Trazado del patrón: (índice de forma, posición de cada parada en la forma)."""
        ref = self.pattern_shape.get(key)
        if not ref:
            return None
        line = self.shape_pts[ref]
        if len(line) < 2:
            return None
        idx = []
        j0 = 0
        for s in stops:
            _, la, lo = self.stops[s][:3]
            best, bj = 1e18, j0
            for j in range(j0, len(line)):
                d = (line[j][0] - la) ** 2 + ((line[j][1] - lo) * 0.75) ** 2
                if d < best:
                    best, bj = d, j
            if math.sqrt(best) * 111000 > 600:   # la forma no pasa por la parada
                return None
            idx.append(bj)
            j0 = bj
        seg = line[idx[0]: idx[-1] + 1]
        keep = {i - idx[0] for i in idx}
        out = simplify(seg, keep, 0.00007)
        new_index = {old: n for n, old in enumerate(out)}
        pos = [new_index[i - idx[0]] for i in idx]
        coords = tuple((round(seg[i][0], 5), round(seg[i][1], 5)) for i in out)
        if coords not in cache:
            cache[coords] = len(shapes)
            flat = []
            pla, plo = 0, 0
            for la, lo in coords:
                a, b = round(la * 1e5), round(lo * 1e5)
                flat.extend([a - pla, b - plo])
                pla, plo = a, b
            shapes.append(flat)
        return [cache[coords], pos]

    def assign_towns(self, munis):
        towns, idx = [], {}
        found = 0
        for st in self.stops:
            t = self.town(st[1], st[2]) if self.munis else ""
            if t:
                found += 1
            if t not in idx:
                idx[t] = len(towns)
                towns.append(t)
            st.append(idx[t])
        log(f"  municipio asignado a {found} de {len(self.stops)} paradas ({len(towns)} municipios)")
        return towns

    def result(self):
        towns = self.assign_towns(None)
        patterns = []
        shapes, cache = [], {}
        for key, trips in self.patterns.items():
            ridx, stops = key
            trips.sort(key=lambda t: t[2])
            p = {"r": ridx, "s": list(stops), "t": trips}
            geo = self.geometry(key, stops, cache, shapes)
            if geo:
                p["g"] = geo
            patterns.append(p)
        patterns.sort(key=lambda p: (p["r"], p["s"][0]))
        return {
            "v": 1,
            "generated": datetime.now(TZ).isoformat(timespec="minutes") if TZ else datetime.now().isoformat(),
            "region": self.cfg["region"]["name"],
            "start": self.start.isoformat(),
            "days": self.days,
            "feeds": self.feed_stats,
            "stops": self.stops,
            "towns": towns,
            "townZones": [zone_for(self.zones, t) for t in towns] if self.zones else None,
            "routes": self.routes,
            "svc": self.svc,
            "hs": self.headsigns,
            "patterns": patterns,
            "fp": self.footpaths(),
            "shapes": shapes,
        }


# ───────────────────────── cambios respecto a ayer ─────────────────────────

DIAS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"]
MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]


def nice(d: date) -> str:
    return f"{DIAS[d.weekday()]} {d.day} {MESES[d.month - 1]}"


def signature(data, first_day: date, days: int):
    """{route_id: {fecha: (n_salidas, primera, última)}} para los próximos días."""
    start = date.fromisoformat(data["start"])
    out = defaultdict(dict)
    acc = defaultdict(lambda: [0, 10 ** 9, -1])
    for p in data["patterns"]:
        r = data["routes"][p["r"]]
        rid = r[6] if len(r) > 6 else None
        if not rid:
            continue
        for t in p["t"]:
            bits = data["svc"][t[0]]
            for k in range(days):
                d = first_day + timedelta(days=k)
                i = (d - start).days
                if 0 <= i < len(bits) and bits[i] == "1":
                    a = acc[(rid, d)]
                    a[0] += 1
                    a[1] = min(a[1], t[2])
                    a[2] = max(a[2], t[2])
    for (rid, d), (n, lo, hi) in acc.items():
        out[rid][d] = (n, lo, hi)
    return out


def detect_changes(prev, new, today: date, horizon=21):
    """Compara con los datos de ayer. Devuelve lista de cambios por línea."""
    if not prev or "routes" not in prev:
        return []
    names = {r[6]: r for r in new["routes"] if len(r) > 6}
    pnames = {r[6]: r for r in prev["routes"] if len(r) > 6}
    a, b = signature(prev, today, horizon), signature(new, today, horizon)
    # solo fechas que estaban dentro de los datos de ayer
    pend = date.fromisoformat(prev["start"]) + timedelta(days=prev["days"] - 1)
    out = []
    for rid in sorted(set(a) | set(b)):
        dates, notes = [], []
        for k in range(horizon):
            d = today + timedelta(days=k)
            if d > pend:
                break
            x, y = a.get(rid, {}).get(d, (0, 0, 0)), b.get(rid, {}).get(d, (0, 0, 0))
            if x[0] != y[0]:
                dates.append(d)
                notes.append(f"{nice(d)}: {x[0]} → {y[0]} salidas")
            elif x[0] and (abs(x[1] - y[1]) > 5 or abs(x[2] - y[2]) > 5):
                dates.append(d)
                notes.append(f"{nice(d)}: cambian las horas de la primera o la última salida")
        if not dates:
            continue
        r = names.get(rid) or pnames.get(rid)
        kind = "nueva" if rid not in pnames else "suprimida" if rid not in names else "cambio"
        out.append({"id": rid, "short": r[0], "long": r[1], "agency": r[5], "kind": kind,
                    "from": dates[0].isoformat(), "detected": today.isoformat(), "notes": notes[:6]})
    return out


def merge_changes(prev, fresh, today: date, keep_days=10):
    """Conserva los avisos de días anteriores durante unos días (si no se han repetido)."""
    old = (prev or {}).get("changes", []) if prev else []
    ids = {c["id"] for c in fresh}
    kept = [c for c in old if c["id"] not in ids and
            (today - date.fromisoformat(c.get("detected", today.isoformat()))).days < keep_days]
    return (fresh + kept)[:200]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", default=CONFIG_PATH)
    ap.add_argument("--out", default=os.path.join(ROOT, "public", "data", "network.json"))
    ap.add_argument("--gtfs", nargs="*", help="GTFS locales (id=ruta.zip o ruta.zip)")
    ap.add_argument("--start", help="Fecha inicial YYYY-MM-DD (por defecto ayer)")
    ap.add_argument("--towns", help="JSON de Overpass con los municipios (en vez de descargarlo)")
    ap.add_argument("--prev", help="network.json de la ejecución anterior (para detectar cambios)")
    args = ap.parse_args()

    with open(args.config, encoding="utf-8") as fh:
        cfg = json.load(fh)

    start = date.fromisoformat(args.start) if args.start else today_madrid() - timedelta(days=1)
    if args.towns:
        with open(args.towns, encoding="utf-8") as fh:
            muni_data = json.load(fh)
    else:
        log("• Municipios de la provincia")
        os.makedirs(CACHE_DIR, exist_ok=True)
        muni_data = fetch_municipalities(os.path.join(CACHE_DIR, "municipios.json"))
    munis = parse_municipalities(muni_data)
    log(f"  {len(munis)} municipios" if munis else "  AVISO: sin municipios, se usa solo el rectángulo de feeds.json")
    b = Builder(cfg, start, munis)
    if args.towns:
        b.zones = {}
    else:
        log("• Zonas tarifarias ATM")
        b.zones = fetch_zones(os.path.join(CACHE_DIR, "zonas_atm.csv"))
        log(f"  {len(b.zones)} municipios con zona")

    sources = []  # (id, meta, path)
    if args.gtfs:
        for i, item in enumerate(args.gtfs):
            fid, _, path = item.partition("=") if "=" in item else (f"l{i}", "", item)
            sources.append((fid, {"name": os.path.basename(path)}, path))
    else:
        for feed in cfg["feeds"]:
            path = download(feed)
            if not path:
                if feed.get("required"):
                    log(f"ERROR: no se pudo descargar {feed['name']}")
                    sys.exit(1)
                log(f"  (se omite {feed['name']})")
                continue
            sources.append((feed["id"], feed, path))
        manual = os.path.join(ROOT, cfg.get("localFeedsDir", "pipeline/manual"))
        if os.path.isdir(manual):
            for n in sorted(os.listdir(manual)):
                if n.endswith(".zip"):
                    fid = "m" + os.path.splitext(n)[0][:12]
                    sources.append((fid, {"name": os.path.splitext(n)[0], "attribution": "Datos añadidos a mano"},
                                    os.path.join(manual, n)))

    for fid, meta, path in sources:
        b.add_feed(fid, meta, path)

    data = b.result()
    known = sum(1 for z in (data["townZones"] or []) if z)
    log(f"  zona ATM conocida en {known} de {len(data['towns'])} municipios con parada")
    prev = None
    if args.prev and os.path.exists(args.prev):
        try:
            with open(args.prev, encoding="utf-8") as fh:
                prev = json.load(fh)
        except Exception as e:  # noqa: BLE001
            log(f"  (no se pudo leer --prev: {e})")
    data["pv"] = PIPELINE_VERSION
    if prev and prev.get("pv") != PIPELINE_VERSION:
        log("  (datos de ayer de otra versión del proceso: hoy no se comparan)")
        prev = None
    today = today_madrid()
    fresh = detect_changes(prev, data, today)
    data["changes"] = merge_changes(prev, fresh, today)
    log(f"• Cambios de horario respecto a ayer: {len(fresh)} líneas ({len(data['changes'])} avisos activos)")
    for c in fresh[:15]:
        log(f"  - {c['short']} {c['long']} ({c['kind']}): {'; '.join(c['notes'][:2])}")
    if not data["patterns"]:
        log("ERROR: no ha salido ningún viaje dentro de la zona")
        sys.exit(1)

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, separators=(",", ":"))
    size = os.path.getsize(args.out) / 1e6
    log(f"✔ {args.out}: {len(data['stops'])} paradas, {len(data['routes'])} líneas, "
        f"{sum(len(p['t']) for p in data['patterns'])} viajes, {len(data['fp'])} transbordos a pie, "
        f"{len(data['shapes'])} trazados, {size:.1f} MB")


if __name__ == "__main__":
    main()
