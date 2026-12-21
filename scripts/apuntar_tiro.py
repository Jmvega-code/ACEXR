#!/usr/bin/env python3
"""Añade a data/daily-results.jsonl los resultados del portal de AceXR y reconstruye los datos.

Uso: python3 scripts/apuntar_tiro.py resultados.csv [--probar]

El CSV lleva la cabecera del portal (Stage, Series, Ace Score, Hit Factor, Time (s),
Points, Shots, Scored At). Sirve el CSV descargado o las filas copiadas de la tabla
de portal.acexr.com/profile/scores (con dos decimales). Lo que ya está apuntado
no se repite. Después numera los intentos del día por stage, marca los récords
y ejecuta el builder. --probar enseña lo que haría sin escribir nada.
"""
import csv
import datetime as dt
import json
import os
import subprocess
import sys
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RESULTS = os.path.join(ROOT, "data", "daily-results.jsonl")
BASELINE = os.path.join(ROOT, "data", "history-baseline.json")
TYPES = os.path.join(ROOT, "data", "stage-types.json")
PT = ZoneInfo("America/Los_Angeles")
URL = "https://portal.acexr.com/profile/scores"


def num(text):
    text = (text or "").strip().rstrip("s").replace(",", "")
    return float(text) if text not in ("", "—", "-") else None


def parse(row):
    when = dt.datetime.strptime(row["Scored At"].strip(), "%m/%d/%Y, %I:%M %p").replace(tzinfo=PT)
    # El nombre del stage se guarda tal cual: alguno lleva un espacio final que forma parte de la clave.
    stage = row.get("Stage") or ""
    series = (row.get("Series") or "").strip()
    stage = "" if stage.strip() in ("", "—", "-") else stage
    series = "" if series in ("—", "-") else series
    if not stage.strip() and not series:
        sys.exit("NO SE APUNTA: una fila sin stage ni serie: " + json.dumps(row, ensure_ascii=False))
    return {
        "date": when.date().isoformat(), "challenge": stage, "series": series, "platform": "acexr",
        "metric": "ace_score", "value": num(row["Ace Score"]), "unit": "pts",
        "hit_factor": num(row["Hit Factor"]), "time_s": num(row["Time (s)"]),
        "points": int(num(row["Points"]) or 0), "shots": int(num(row["Shots"]) or 0),
        "scored_at": when.isoformat(), "attempt": None, "attempts": None, "rank": None, "pb": False,
        "daily_challenge_identified": False, "notes": "", "source_url": URL, "recorded_by": "claude",
    }


def key(r):
    return (r["challenge"], r["series"], r["scored_at"], round(r["value"] or 0, 2), round(r["time_s"] or 0, 2))


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    probar = "--probar" in sys.argv
    if len(args) != 1:
        sys.exit(__doc__)
    with open(RESULTS) as f:
        old = [json.loads(line) for line in f if line.strip()]
    with open(args[0], newline="") as f:
        reader = csv.DictReader(f)
        missing = {"Stage", "Series", "Ace Score", "Hit Factor", "Time (s)", "Points", "Shots", "Scored At"} - set(reader.fieldnames or [])
        if missing:
            sys.exit("NO SE APUNTA: faltan columnas " + ", ".join(sorted(missing)))
        incoming = [parse(r) for r in reader]
    # Lo anterior al registro diario ya está resumido en history-baseline.json.
    with open(BASELINE) as f:
        start = json.load(f).get("before", "0000")
    incoming = [r for r in incoming if r["date"] >= start]
    seen = {key(r) for r in old}
    new = []
    for r in incoming:
        if key(r) not in seen:
            seen.add(key(r))
            new.append(r)
    if not new:
        print("Nada nuevo: todo lo del portal ya estaba apuntado.")
        return
    new.sort(key=lambda r: r["scored_at"])
    rows = old + new
    # Intentos del día por stage (o serie), en orden de hora.
    groups = {}
    for r in rows:
        groups.setdefault((r["date"], r["challenge"], r["series"]), []).append(r)
    for g in groups.values():
        if any(r in new for r in g):
            g.sort(key=lambda r: r["scored_at"])
            for i, r in enumerate(g, 1):
                r["attempt"], r["attempts"] = i, len(g)
    # Récord: supera lo mejor anterior del stage, histórico incluido.
    with open(BASELINE) as f:
        base = json.load(f).get("stages", {})
    best = {}
    for r in sorted(old, key=lambda r: r["scored_at"]):
        if r["challenge"] and r["value"] is not None:
            best[r["challenge"]] = max(best.get(r["challenge"], 0), r["value"])
    for r in new:
        if r["challenge"] and r["value"] is not None:
            prev = max(best.get(r["challenge"], 0), (base.get(r["challenge"]) or {}).get("best_ace") or 0)
            r["pb"] = r["value"] > prev
            best[r["challenge"]] = max(prev, r["value"])
    with open(TYPES) as f:
        known = json.load(f).get("stages", {})
    unknown = sorted({r["challenge"] for r in new if r["challenge"] and r["challenge"] not in known and r["challenge"].strip() not in known})
    days = sorted({r["date"] for r in new})
    print(f"{len(new)} resultados nuevos de {', '.join(days)}; récords: {sum(r['pb'] for r in new)}.")
    for r in new:
        print(f"  {r['scored_at'][11:16]} {r['challenge'] or r['series']}: {r['value']}{' (récord)' if r['pb'] else ''}")
    if unknown:
        print("Stages sin tipo en stage-types.json (cuentan como speed): " + ", ".join(unknown))
    if probar:
        print("Prueba: no se ha escrito nada.")
        return
    with open(RESULTS, "w") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    subprocess.run([sys.executable, "-B", os.path.join(ROOT, "scripts", "build_acexr_page_data.py"), "--no-status"], check=True)
    print("Apuntado y datos reconstruidos.")


if __name__ == "__main__":
    main()
