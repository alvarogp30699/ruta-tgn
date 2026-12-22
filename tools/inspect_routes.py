"""Muestra todos los campos de las líneas que coinciden con un texto en cada GTFS configurado."""
import csv, io, json, re, sys, zipfile, urllib.request
sys.path.insert(0, "pipeline")
import build  # noqa

pat = re.compile(sys.argv[1] if len(sys.argv) > 1 else r"Salou", re.I)
cfg = json.load(open("pipeline/feeds.json", encoding="utf-8"))
for feed in cfg["feeds"]:
    if feed["id"] not in ("gen", "reu"):
        continue
    path = build.download(feed)
    if not path:
        continue
    g = build.Gtfs(path)
    ag = {r.get("agency_id", ""): r.get("agency_name", "") for r in g.rows("agency.txt")}
    print(f"\n===== {feed['name']} =====")
    hits = []
    for r in g.rows("routes.txt"):
        a = ag.get(r.get("agency_id", ""), "")
        if "plana" in a.lower() and pat.search(" ".join(r.values())):
            hits.append(r["route_id"])
            print(json.dumps({**r, "_agency": a}, ensure_ascii=False))
    # un viaje de ejemplo de cada línea (todos sus campos)
    seen = set()
    for t in g.rows("trips.txt"):
        if t.get("route_id") in hits and t["route_id"] not in seen:
            seen.add(t["route_id"])
            print("  viaje:", json.dumps(t, ensure_ascii=False))
