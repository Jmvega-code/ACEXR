#!/usr/bin/env python3
"""Builder del slot "acexr_daily" de la Page Obsidian Arc.

Lee (solo lectura) las tres fuentes compartidas y escribe el JSON del slot:
  - /workspace/vega-shared/acexr/daily-results.jsonl   (Calibre, un intento por linea)
  - /workspace/vega-shared/training/daily-status.jsonl (Pulso, un dia por linea)
  - /workspace/vega-shared/acexr/stage-types.json      (Calibre, {"stages": {...}})
  - /workspace/vega-shared/acexr/weekly-stats/*.md     (Nexo, opcional)
  - /workspace/acexr/scores-*.csv                      (exports del portal de
    AceXR; solo para las stats historicas por stage, deduplicados con el jsonl)
Salida: /workspace/vega-shared/obsidian-arc/acexr_daily.json (y stdout con --stdout).
Solo stdlib. Ver ADR-acexr-daily-challenges.md.
"""
import argparse, csv, datetime as dt, glob, json, os, statistics, sys

SHARED = "/workspace/vega-shared"
DEF_RESULTS = SHARED + "/acexr/daily-results.jsonl"
DEF_STATUS = SHARED + "/training/daily-status.jsonl"
DEF_TYPES = SHARED + "/acexr/stage-types.json"
DEF_WEEKLY = SHARED + "/acexr/weekly-stats"
# Exports historicos del portal (Stage,Series,Ace Score,...,Scored At). Se usan
# todos los que existan; el mas nuevo contiene al anterior y se deduplica.
DEF_IMAGES = SHARED + "/acexr/stage-images.json"
DEF_METADATA = SHARED + "/acexr/stage-metadata.json"
DEF_MAPS = SHARED + "/acexr/stage-maps.json"
DEF_HISTORY = sorted(glob.glob("/workspace/acexr/scores-*.csv"))
DEF_OUT = SHARED + "/obsidian-arc/acexr_daily.json"
DAYS_WINDOW = 90
TREND_WINDOW = 30
MAX_STAGES = 15
# Línea base del histórico (resumen por stage) para cuando no hay CSV.
DEF_BASELINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "history-baseline.json")
SESSIONS = {"heavy_squat", "light_bench_run", "heavy_pull", "run", "heavy_bench", "light_legs_run", "rest", "skipped"}


def warn(msg):
    print("[acexr-builder] " + msg, file=sys.stderr)


def num(v):
    if v is None or isinstance(v, bool):
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if f == f and f not in (float("inf"), float("-inf")) else None


def valid_date(s):
    try:
        dt.date.fromisoformat(str(s)[:10])
        return str(s)[:10]
    except ValueError:
        return None


def read_jsonl(path):
    rows = []
    if not os.path.exists(path):
        warn("no existe " + path)
        return rows
    with open(path, encoding="utf-8") as fh:
        for i, line in enumerate(fh, 1):
            line = line.strip()
            if not line:
                continue
            try:
                obj = json.loads(line)
            except json.JSONDecodeError:
                warn("%s:%d linea malformada, se ignora" % (path, i))
                continue
            if isinstance(obj, dict):
                rows.append(obj)
    return rows


def read_types(path):
    if not os.path.exists(path):
        return {}, False
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, json.JSONDecodeError) as e:
        warn("stage-types ilegible: %s" % e)
        return {}, False
    stages = data.get("stages", data) if isinstance(data, dict) else {}
    out = {str(k): v for k, v in stages.items() if not str(k).startswith("_") and v in ("speed", "precision")}
    return out, True


def row_name(r):
    """(nombre, es_total). El portal deja Stage vacío en los totales de match
    (p. ej. Steel Challenge): ahí el nombre es la serie."""
    ch = str(r.get("challenge") or "").strip()
    if ch:
        return ch, False
    return str(r.get("series") or "").strip(), True


def read_baseline(path):
    if not path or not os.path.exists(path):
        return {}
    try:
        with open(path, encoding="utf-8") as fh:
            stages = json.load(fh).get("stages", {})
    except (OSError, json.JSONDecodeError, AttributeError) as e:
        warn("history-baseline ilegible: %s" % e)
        return {}
    return {str(k).strip(): v for k, v in stages.items() if isinstance(v, dict)}


def mark_pbs(raw, csv_rows, baseline):
    """Índices de raw que son PB. Respeta la marca de Calibre y añade las que
    falten, solo si se conoce con seguridad el mejor resultado anterior."""
    first = {}
    for r in raw:
        ch, d = row_name(r)[0], valid_date(r.get("date"))
        if ch and d:
            first[ch] = min(d, first.get(ch, d))
    best = {ch: b["best_ace"] for ch, b in baseline.items() if num(b.get("best_ace")) is not None}
    from_csv = {}
    for c in csv_rows:
        if c["date"] and c["stage"] in first and c["date"] < first[c["stage"]]:
            from_csv[c["stage"]] = max(c["ace"], from_csv.get(c["stage"], c["ace"]))
    best.update(from_csv)
    out = set()
    order = sorted(range(len(raw)), key=lambda i: (str(raw[i].get("date") or ""), norm_scored_at(raw[i].get("scored_at")), i))
    for i in order:
        r = raw[i]
        ch, ace = row_name(r)[0], num(r.get("value"))
        if not ch or ch.lower() == "none" or ace is None:
            continue
        flagged = r.get("pb") is True
        if flagged or (ch in best and ace > best[ch] + 0.005):
            out.add(i)
            best[ch] = max(ace, best.get(ch, ace))
    return out


def stage_type(types, name):
    # Regla de Calibre: stage no listado = speed.
    return types.get(name, "speed")


def r2(v, nd=2):
    return None if v is None else round(v, nd)


def latest_weekly(folder):
    files = sorted(glob.glob(os.path.join(folder, "*-W*.md")))
    if not files:
        return {"file": "", "week": "", "summary": ""}
    path = files[-1]
    try:
        with open(path, encoding="utf-8") as fh:
            text = fh.read()
    except OSError:
        return {"file": "", "week": "", "summary": ""}
    lines = [l.strip() for l in text.splitlines() if l.strip() and not l.strip().startswith("#") and not l.strip().startswith("|---")]
    summary = " ".join(lines[:3])[:400]
    return {"file": path, "week": os.path.basename(path)[:-3], "summary": summary}


def norm_scored_at(v):
    """Normaliza scored_at a 'YYYY-MM-DDTHH:MM' (minuto). Acepta ISO (jsonl) y
    'M/D/YYYY, HH:MM AM' (CSV del portal)."""
    s = str(v or "").strip()
    if not s:
        return ""
    try:
        return dt.datetime.fromisoformat(s).strftime("%Y-%m-%dT%H:%M")
    except ValueError:
        pass
    for fmt in ("%m/%d/%Y, %I:%M %p", "%m/%d/%Y, %H:%M"):
        try:
            return dt.datetime.strptime(s, fmt).strftime("%Y-%m-%dT%H:%M")
        except ValueError:
            continue
    return s


def attempt_key(scored_at, stage, ace):
    return (norm_scored_at(scored_at), stage, None if ace is None else round(ace, 2))


def read_history_csv(paths):
    out = []
    for path in paths:
        if not os.path.exists(path):
            continue
        try:
            with open(path, encoding="utf-8-sig", newline="") as fh:
                for x in csv.DictReader(fh):
                    stage = (x.get("Stage") or "").strip() or (x.get("Series") or "").strip()
                    ace = num(x.get("Ace Score"))
                    if not stage or ace is None:
                        continue
                    sa = norm_scored_at(x.get("Scored At"))
                    out.append({"stage": stage, "ace": ace,
                                "date": sa[:10] if len(sa) >= 10 else None,
                                "key": attempt_key(x.get("Scored At"), stage, ace), "src": path})
        except (OSError, csv.Error) as e:
            warn("historico ilegible %s: %s" % (path, e))
    return out


def build_history(raw, csv_rows, baseline=None):
    """Intentos historicos por stage, sin contar dos veces el mismo intento.
    Base: daily-results.jsonl. De los CSV solo se anaden los intentos cuya clave
    (scored_at al minuto + stage + ace_score) no este ya cubierta, contando
    multiplicidades: si una clave sale n veces en el jsonl y m en un CSV, se
    anaden max(0, m - n). Entre CSV se toma el maximo por clave, no la suma."""
    hist = {}
    base = {}
    for r in raw:
        ch = row_name(r)[0]
        ace = num(r.get("value"))
        d = valid_date(r.get("date"))
        if not ch or ch.lower() == "none" or ace is None or not d:
            continue
        k = attempt_key(r.get("scored_at"), ch, ace)
        base[k] = base.get(k, 0) + 1
        hist.setdefault(ch, []).append({"ace": ace, "date": d})
    per_csv = {}
    for c in csv_rows:
        keys = per_csv.setdefault(c["src"], {})
        keys.setdefault(c["key"], []).append(c)
    extra = {}
    for keys in per_csv.values():
        for k, lst in keys.items():
            if len(lst) > len(extra.get(k, [])):
                extra[k] = lst
    for k, lst in extra.items():
        n_new = len(lst) - base.get(k, 0)
        for c in lst[:max(0, n_new)]:
            hist.setdefault(c["stage"], []).append({"ace": c["ace"], "date": c["date"]})
    # "known": el histórico anterior al registro está cubierto (CSV o línea base).
    in_csv = {c["stage"] for c in csv_rows}
    out = {}
    for ch, rows in hist.items():
        base_row = {} if ch in in_csv else (baseline or {}).get(ch, {})
        out[ch] = {"rows": rows, "base": base_row, "known": ch in in_csv or bool(base_row)}
    return out


def level_vs_pb(pb, pct, prior, known=True):
    """Nivel personal vs el PB de Juan (no es un rango oficial de AceXR)."""
    if pct is None:
        return None
    if prior == 0:
        return "Referencia inicial" if known else "Histórico incompleto"
    if pb or pct >= 98:
        return "Pico (≥98% PB)"
    if pct >= 90:
        return "Alto (90–97% PB)"
    if pct >= 80:
        return "Sólido (80–89% PB)"
    return "Base (<80% PB)"


def stage_stats(d, item, today_rows, hist):
    aces_today = [x["ace"] for x in today_rows]
    times_today = [x["time_s"] for x in today_rows if x["time_s"] is not None]
    hist_rows, base = hist["rows"], hist["base"]
    h_aces = [x["ace"] for x in hist_rows]
    base_n = int(num(base.get("attempts")) or 0)
    n_hist = len(h_aces) + base_n
    prior = base_n + sum(1 for x in hist_rows if x["date"] and x["date"] < d)
    bests = h_aces + [v for v in [num(base.get("best_ace"))] if v is not None]
    hist_best = max(bests) if bests else None
    best_today = item.get("ace_score")
    pct = None
    if hist_best is not None and hist_best > 0 and best_today is not None:
        pct = round(min(100.0, best_today / hist_best * 100.0), 1)
    return {
        "avg_ace_score": r2(sum(aces_today) / len(aces_today)) if aces_today else None,
        "avg_time_s": r2(sum(times_today) / len(times_today)) if times_today else None,
        "hist_best_ace": r2(hist_best),
        "hist_avg_ace": r2((sum(h_aces) + (num(base.get("sum_ace")) or 0)) / n_hist) if n_hist else None,
        "hist_attempts": n_hist,
        "hist_prior_attempts": prior,
        "pct_of_pb": pct,
        "level_vs_pb": level_vs_pb(bool(item.get("pb")), pct, prior, hist["known"]),
    }


def read_stage_images(path):
    """stage-images.json -> {nombre de stage: asset_ref}. Vacio si no existe."""
    if not path or not os.path.exists(path):
        return {}
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, json.JSONDecodeError) as e:
        warn("stage-images ilegible: %s" % e)
        return {}
    stages = data.get("stages", {}) if isinstance(data, dict) else {}
    out = {}
    for k, v in stages.items():
        ref = v.get("asset_ref") if isinstance(v, dict) else v
        if isinstance(ref, str) and ref.startswith("asset:"):
            out[str(k).strip()] = ref
    return out




def read_stage_metadata(path):
    """stage-metadata.json -> dict indexado por nombre exacto y por nombre.strip()."""
    if not path or not os.path.exists(path):
        return {}
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, json.JSONDecodeError) as e:
        warn("stage-metadata ilegible: %s" % e)
        return {}
    raw_stages = data.get("stages", data) if isinstance(data, dict) else {}
    out = {}
    for k, v in raw_stages.items():
        if not isinstance(v, dict) or str(k).startswith("_"):
            continue
        ks = str(k)
        out[ks] = v
        out.setdefault(ks.strip(), v)
    return out


def read_stage_maps(path):
    """stage-maps.json -> dict indexado por nombre exacto y por nombre.strip().
    Devuelve mapas compactos (sin source_url) para el slot."""
    if not path or not os.path.exists(path):
        return {}
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, json.JSONDecodeError) as e:
        warn("stage-maps ilegible: %s" % e)
        return {}
    raw_stages = data.get("stages", data) if isinstance(data, dict) else {}
    out = {}
    for k, v in raw_stages.items():
        if not isinstance(v, dict) or str(k).startswith("_"):
            continue
        if not isinstance(v.get("targets"), list) or not v["targets"]:
            continue
        compact = {kk: vv for kk, vv in v.items() if kk not in ("source_url", "cross_check")}
        ks = str(k)
        out[ks] = compact
        out.setdefault(ks.strip(), compact)
    return out


def build(results_path, status_path, types_path, weekly_dir, today=None, history_paths=None, images_path=None, metadata_path=None, maps_path=None, baseline_path=None, max_bytes=0):
    types, types_loaded = read_types(types_path)
    images = read_stage_images(DEF_IMAGES if images_path is None else images_path)
    metadata = read_stage_metadata(DEF_METADATA if metadata_path is None else metadata_path)
    maps = read_stage_maps(DEF_MAPS if maps_path is None else maps_path)
    raw = read_jsonl(results_path)
    status_rows = read_jsonl(status_path) if status_path else []
    csv_rows = read_history_csv(DEF_HISTORY if history_paths is None else history_paths)
    baseline = read_baseline(DEF_BASELINE if baseline_path is None else baseline_path)
    history = build_history(raw, csv_rows, baseline)
    pb_rows = mark_pbs(raw, csv_rows, baseline)

    # Intentos del dia por (dia, stage), del jsonl.
    day_attempts = {}
    for r in raw:
        d = valid_date(r.get("date"))
        ch = row_name(r)[0]
        ace = num(r.get("value"))
        if not d or not ch or ch.lower() == "none" or ace is None:
            continue
        day_attempts.setdefault((d, ch), []).append({"ace": ace, "time_s": num(r.get("time_s")),
                                                     "attempt": num(r.get("attempt")), "order": len(day_attempts.get((d, ch), []))})

    # Mejor intento por (dia, stage) por Ace Score.
    best = {}
    played_days = set()
    for i, r in enumerate(raw):
        d = valid_date(r.get("date"))
        ch, is_total = row_name(r)
        if not d:
            continue
        if not ch or ch.lower() == "none":
            played_days.add(d)  # dia registrado sin nada
            continue
        ace = num(r.get("value"))
        if ace is None:
            continue
        played_days.add(d)
        key = (d, ch)
        cur = best.get(key)
        att_total = num(r.get("attempts"))
        if cur is None:
            cur = {"n": 0, "attempts_max": 0, "pb_any": False, "dci": False, "row": None, "total": is_total}
            best[key] = cur
        cur["n"] += 1
        if att_total:
            cur["attempts_max"] = max(cur["attempts_max"], int(att_total))
        cur["pb_any"] = cur["pb_any"] or i in pb_rows
        cur["dci"] = cur["dci"] or bool(r.get("daily_challenge_identified") is True)
        if cur["row"] is None or ace > num(cur["row"].get("value")):
            cur["row"] = r

    status = {}
    for s in status_rows:
        d = valid_date(s.get("date"))
        if not d:
            continue
        sess = s.get("session")
        status[d] = {
            "session": sess if sess in SESSIONS else (str(sess) if sess else None),
            "rpe": r2(num(s.get("rpe")), 1),
            "pain": r2(num(s.get("pain")), 1),
        }

    all_days = sorted(played_days | {d for d, _ in best})
    latest = all_days[-1] if all_days else None
    today = today or dt.date.today()
    anchor = dt.date.fromisoformat(latest) if latest else today
    cutoff = (anchor - dt.timedelta(days=DAYS_WINDOW - 1)).isoformat()
    tcut = (anchor - dt.timedelta(days=TREND_WINDOW - 1)).isoformat()

    by_day = {}
    by_stage = {}
    for (d, ch), cur in best.items():
        row = cur["row"]
        item = {
            "challenge": ch,
            "series": "" if cur["total"] else str(row.get("series") or ""),
            "match_total": cur["total"],
            "ace_score": r2(num(row.get("value"))),
            "hit_factor": r2(num(row.get("hit_factor")), 3),
            "time_s": r2(num(row.get("time_s"))),
            "points": int(num(row.get("points")) or 0),
            "shots": int(num(row.get("shots")) or 0),
            # El portal agrupa todos los totales sin Stage: ahi "attempts" mezcla series.
            "attempts": cur["n"] if cur["total"] else max(cur["n"], cur["attempts_max"]),
            "pb": cur["pb_any"],
            "type": stage_type(types, ch),
            "daily_challenge_identified": cur["dci"],
        }
        rows_day = day_attempts.get((d, ch), [])
        item.update(stage_stats(d, item, rows_day, history[ch]))
        # Intentos reales del dia en orden cronologico (por numero de intento), max 30.
        ordered = sorted(rows_day, key=lambda x: (x["attempt"] if x["attempt"] is not None else x["order"] + 1, x["order"]))
        item["attempt_scores"] = [round(x["ace"], 1) for x in ordered][-30:]
        item["image_ref"] = images.get(ch) or images.get(ch.strip(), "")
        # stage_maps se guarda una sola vez en el nivel superior (deduplicado) para ahorrar tamano.
        m = metadata.get(ch) or metadata.get(ch.strip())
        if isinstance(m, dict):
            if m.get("description"):
                item["description"] = str(m["description"]).strip()
            if m.get("creator"):
                item["creator"] = str(m["creator"]).strip()
            gt = num(m.get("gold_threshold"))
            if gt is not None:
                item["gold_threshold"] = r2(gt, 2)
            mr = num(m.get("mandatory_reloads"))
            if mr is not None:
                item["mandatory_reloads"] = int(mr)
            if isinstance(m.get("uprange_start"), bool):
                item["uprange_start"] = m["uprange_start"]
            if m.get("coach_note"):
                item["coach_note"] = str(m["coach_note"]).strip()
            sa = m.get("sample_attempt")
            if isinstance(sa, dict):
                if num(sa.get("accuracy_pct")) is not None:
                    item["sample_accuracy_pct"] = r2(num(sa.get("accuracy_pct")), 1)
                if num(sa.get("precision_pct")) is not None:
                    item["sample_precision_pct"] = r2(num(sa.get("precision_pct")), 1)
                if num(sa.get("speed")) is not None:
                    item["sample_speed"] = r2(num(sa.get("speed")), 2)
                if num(sa.get("misses")) is not None:
                    item["sample_misses"] = int(num(sa.get("misses")))
                if num(sa.get("penalties")) is not None:
                    item["sample_penalties"] = int(num(sa.get("penalties")))
                if num(sa.get("ace_score")) is not None:
                    item["sample_ace_score"] = r2(num(sa.get("ace_score")), 2)
        by_stage.setdefault(ch, []).append((d, item["ace_score"]))
        if d >= cutoff:
            by_day.setdefault(d, []).append(item)

    days = []
    for d in sorted(set(by_day) | {x for x in played_days if x >= cutoff}, reverse=True):
        items = sorted(by_day.get(d, []), key=lambda x: -(x["ace_score"] or 0))
        days.append({"date": d, "best": items, "status": status.get(d)})

    totals = {ch for (_, ch), cur in best.items() if cur["total"]}
    stages = []
    for ch, pts in by_stage.items():
        pts.sort()
        recent = [p for p in pts if p[0] >= tcut]
        aces = [a for _, a in pts if a is not None]
        rec_aces = [a for _, a in recent if a is not None]
        stages.append({
            "challenge": ch,
            "type": stage_type(types, ch),
            "match_total": ch in totals,
            "best_ace": r2(max(aces)) if aces else None,
            "median_ace_30d": r2(statistics.median(rec_aces)) if rec_aces else None,
            "best_ace_30d": r2(max(rec_aces)) if rec_aces else None,
            "last_ace": pts[-1][1],
            "last_date": pts[-1][0],
            "days_played": len(pts),
            "days_played_30d": len(recent),
            "trend_30d": [{"date": d, "ace": a} for d, a in recent],
        })
    stages.sort(key=lambda s: (-s["days_played_30d"], s["last_date"] and -int(s["last_date"].replace("-", "")), s["challenge"]))
    # Los totales de match no ocupan plaza de stage.
    keep = {s["challenge"] for s in [s for s in stages if not s["match_total"]][:MAX_STAGES]}
    stages = [s for s in stages if s["match_total"] or s["challenge"] in keep]

    status_days = [dict(date=d, **v) for d, v in sorted(status.items(), reverse=True) if d >= cutoff][:DAYS_WINDOW]

    # Solo incluir en stage_maps los stages realmente presentes en los dias visibles (deduplicados).
    used_maps = {}
    for day_obj in days:
        for b_item in day_obj.get("best", []):
            ch_key = b_item.get("challenge", "")
            if ch_key and ch_key not in used_maps:
                smap = maps.get(ch_key) or maps.get(ch_key.strip())
                if isinstance(smap, dict):
                    used_maps[ch_key] = smap

    out = {
        "updated_at": dt.datetime.now().astimezone().isoformat(timespec="seconds"),
        "latest_date": latest or "",
        "days": days,
        "status_days": status_days,
        "stages": stages,
        "stage_maps": used_maps,
        "stage_types_loaded": types_loaded,
        "weekly": latest_weekly(weekly_dir),
        "sources": {"results": results_path, "status": status_path, "stage_types": types_path, "stage_metadata": DEF_METADATA if metadata_path is None else metadata_path, "stage_maps": DEF_MAPS if maps_path is None else maps_path,
                    "history": [p for p in (DEF_HISTORY if history_paths is None else history_paths) if os.path.exists(p)]},
    }
    # Recorte opcional: solo hace falta para el slot de la Page (--max-bytes 55000).
    while max_bytes and len(json.dumps(out, ensure_ascii=False, separators=(",", ":")).encode()) > max_bytes and len(out["days"]) > 7:
        out["days"] = out["days"][: int(len(out["days"]) * 0.8)]
    return out


def write_atomic(path, text):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(text)
    os.replace(tmp, path)


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--results", default=DEF_RESULTS)
    ap.add_argument("--status", default=DEF_STATUS)
    ap.add_argument("--no-status", action="store_true", help="no incluye sesion, RPE ni dolor. Obligatorio para este repo, que es publico")
    ap.add_argument("--types", default=DEF_TYPES)
    ap.add_argument("--weekly", default=DEF_WEEKLY)
    ap.add_argument("--out", default=DEF_OUT)
    ap.add_argument("--history", nargs="*", default=None, help="CSV historicos del portal (por defecto /workspace/acexr/scores-*.csv)")
    ap.add_argument("--images", default=None, help="stage-images.json (por defecto /workspace/vega-shared/acexr/stage-images.json)")
    ap.add_argument("--metadata", default=None, help="stage-metadata.json (por defecto /workspace/vega-shared/acexr/stage-metadata.json)")
    ap.add_argument("--maps", default=None, help="stage-maps.json (por defecto /workspace/vega-shared/acexr/stage-maps.json)")
    ap.add_argument("--baseline", default=None, help="history-baseline.json (por defecto ../data/ junto al script)")
    ap.add_argument("--max-bytes", type=int, default=0, help="recorta dias antiguos si el JSON lo supera; 0 = sin limite. La Page necesita 55000")
    ap.add_argument("--local-out", default=None, help="escribe tambien un .js con los datos para abrir index.html sin servidor")
    ap.add_argument("--stdout", action="store_true", help="imprime el JSON en stdout")
    a = ap.parse_args()
    out = build(a.results, "" if a.no_status else a.status, a.types, a.weekly, history_paths=a.history, images_path=a.images, metadata_path=a.metadata, maps_path=a.maps, baseline_path=a.baseline, max_bytes=a.max_bytes)
    text = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    write_atomic(a.out, text)
    if a.local_out:
        with open(a.metadata or DEF_METADATA, encoding="utf-8") as fh:
            meta = json.load(fh)
        local = {"daily": out, "meta": {"stages": {k: {"local_file": v.get("local_file")} for k, v in meta.get("stages", {}).items()}}}
        write_atomic(a.local_out, "window.ACEXR_LOCAL=" + json.dumps(local, ensure_ascii=False, separators=(",", ":")) + ";\n")
    warn("escrito %s (%d bytes, %d dias, %d stages)" % (a.out, len(text.encode()), len(out["days"]), len(out["stages"])))
    if a.stdout:
        print(text)


if __name__ == "__main__":
    main()
