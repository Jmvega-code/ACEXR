#!/usr/bin/env python3
"""Genera los datos públicos de AceXR para el sitio y la copia local.

Sin argumentos usa exclusivamente los archivos de data/ del repositorio.
Los CSV opcionales aportan histórico. Nunca se leen datos privados de Pulso.
"""
import argparse
from collections import Counter, defaultdict
import csv
import datetime as dt
import json
import math
import os
import statistics
import sys

DATA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data")
DEF_RESULTS = os.path.join(DATA, "daily-results.jsonl")
DEF_TYPES = os.path.join(DATA, "stage-types.json")
DEF_METADATA = os.path.join(DATA, "stage-metadata.json")
DEF_MAPS = os.path.join(DATA, "stage-maps.json")
DEF_TIPS = os.path.join(DATA, "stage-tips.json")
DEF_BASELINE = os.path.join(DATA, "history-baseline.json")
DEF_OUT = os.path.join(DATA, "acexr_daily.json")
DEF_LOCAL = os.path.join(DATA, "acexr_local.js")
DAYS_WINDOW = 90
TREND_WINDOW = 30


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
    with open(path, encoding="utf-8") as fh:
        for i, line in enumerate(fh, 1):
            line = line.strip()
            if not line:
                continue
            try:
                obj = json.loads(line)
            except json.JSONDecodeError as error:
                raise ValueError(f"{path}:{i} JSON no válido") from error
            if not isinstance(obj, dict):
                raise ValueError(f"{path}:{i} se esperaba un objeto")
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
    if not path:
        return None, {}
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
    before = valid_date(data.get("before"))
    if not before:
        raise ValueError("La línea base necesita una fecha de corte 'before'")
    return before, {k.strip(): v for k, v in data["stages"].items()}


def stage_type(types, name):
    # Regla de Calibre: stage no listado = speed.
    return types.get(name, "speed")


def r2(v, nd=2):
    return None if v is None else round(v, nd)


def total_of(values):
    # sum() no redondea igual en todas las versiones de Python; fsum sí.
    return math.fsum(values)


def norm_scored_at(v, *, include_seconds=False):
    """Usar minutos para deduplicar CSV y conservar segundos para ordenar."""
    s = str(v or "").strip()
    if not s:
        return ""
    output = "%Y-%m-%dT%H:%M:%S.%f" if include_seconds else "%Y-%m-%dT%H:%M"
    try:
        return dt.datetime.fromisoformat(s).strftime(output)
    except ValueError:
        pass
    for fmt in ("%m/%d/%Y, %I:%M %p", "%m/%d/%Y, %H:%M"):
        try:
            return dt.datetime.strptime(s, fmt).strftime(output)
        except ValueError:
            continue
    return s


def attempt_key(scored_at, stage, ace):
    return (norm_scored_at(scored_at), stage, None if ace is None else round(ace, 2))


def read_history_csv(paths):
    out = []
    for path in dict.fromkeys(paths):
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
                    if not valid_date(sa):
                        warn(f"{path}:{fh.line_num} fecha inválida, se omite el intento")
                        continue
                    out.append({"stage": stage, "ace": ace,
                                "date": sa[:10],
                                "key": attempt_key(x.get("Scored At"), stage, ace), "src": path})
        except (OSError, csv.Error) as e:
            warn("historico ilegible %s: %s" % (path, e))
    return out


def covers_baseline(older, base, n_daily):
    """Solo se sustituye el agregado anterior al corte si se puede reconciliar."""
    if len(older) != base["attempts"]:
        return False
    if base.get("best_ace") is not None and r2(max(older)) != r2(base["best_ace"]):
        return False
    # sum_ace se reconstruyó con una media histórica publicada a dos decimales.
    # Considerar también el posible redondeo individual de los CSV.
    tolerance = 0.005 * (n_daily + 2 * len(older) + 1)
    return abs(total_of(older) - base["sum_ace"]) <= tolerance


def summarize_history(ch, rows, base, before, n_daily, first_day):
    """Un solo histórico por stage para las tarjetas, la tabla y los récords."""
    # Para un stage sin línea base, un CSV que duplica solo el día actual
    # no basta para inferir que se conoce el récord anterior.
    known = bool(base) or any(d < first_day for d, _, _ in rows)
    if base.get("attempts"):
        older = [ace for d, ace, _ in rows if d < before]
        if covers_baseline(older, base, n_daily):
            base = {}
        else:
            if older:
                warn(f"{ch}: histórico previo al {before} incompleto o incompatible, se conserva la línea base")
            # No sumar filas que ya forman parte del agregado. Sí se conservan
            # los intentos nuevos del CSV a partir de la fecha de corte.
            rows = [r for r in rows if r[0] >= before]

    count = base.get("attempts", 0)
    total = base.get("sum_ace", 0)
    record = base.get("best_ace")
    if count and record is None:
        # Se sabe cuántos intentos hubo, pero no el récord. Esperar una marca
        # explícita de Calibre antes de deducir nuevos récords.
        known = False
    day_counts = Counter()
    day_best = {}
    marked = set()
    for d, ace, flagged in rows:
        day_counts[d] += 1
        day_best[d] = max(ace, day_best.get(d, ace))
        if flagged:
            marked.add(d)

    # Ascendente para decidir si se batió el récord EN ESA FECHA. El porcentaje
    # y el nivel se calculan después contra el récord actual y pueden cambiar.
    prior = {}
    known_days = set()
    for d in sorted(day_counts):
        prior[d] = count
        today = r2(day_best[d])
        if d in marked:
            known = True
        if known:
            known_days.add(d)
            if record is not None and today > record:
                marked.add(d)
        record = max(today, record) if record is not None else today
        count += day_counts[d]
    total += total_of(ace for _, ace, _ in rows)
    return {
        "best": record, "avg": r2(total / count) if count else None,
        "count": count, "prior": prior, "known_days": known_days, "pb_days": marked,
    }


def build_history(raw, csv_rows, baseline, before):
    """Conservar la multiplicidad máxima por intento entre JSONL y exportaciones."""
    hist = defaultdict(list)
    counts = Counter()
    first = {}
    for r in raw:
        ch = row_name(r)[0]
        ace = num(r.get("value"))
        d = valid_date(r.get("date"))
        if not ch or ch.lower() == "none" or ace is None or not d:
            continue
        first[ch] = min(first.get(ch, d), d)
        counts[attempt_key(r.get("scored_at"), ch, ace)] += 1
        hist[ch].append((d, ace, r.get("pb") is True))

    daily_counts = {ch: len(rows) for ch, rows in hist.items()}
    per_csv = Counter()
    for c in csv_rows:
        key = c["key"]
        per_csv[c["src"], key] += 1
        if per_csv[c["src"], key] > counts[key]:
            counts[key] += 1
            hist[c["stage"]].append((c["date"], c["ace"], False))

    return {
        ch: summarize_history(ch, hist[ch], baseline.get(ch, {}), before, n, first[ch])
        for ch, n in daily_counts.items()
    }


def level_vs_pb(pct, prior, known):
    """Nivel personal frente al PB actual, independiente de las marcas pasadas."""
    if pct is None:
        return None
    if not known:
        return "Histórico incompleto"
    if prior == 0:
        return "Referencia inicial"
    if pct >= 98:
        return "Pico (≥98% PB)"
    if pct >= 90:
        return "Alto (90–97% PB)"
    if pct >= 80:
        return "Sólido (80–89% PB)"
    return "Base (<80% PB)"


def stage_stats(d, item, today_rows, hist):
    aces_today = [x["ace"] for x in today_rows]
    times_today = [x["time_s"] for x in today_rows if x["time_s"] is not None]
    prior = hist["prior"].get(d, 0)
    hist_best = hist["best"]
    pct = None
    if hist_best is not None and hist_best > 0:
        pct = round(min(100.0, item["ace_score"] / hist_best * 100.0), 1)
    return {
        "avg_ace_score": r2(total_of(aces_today) / len(aces_today)) if aces_today else None,
        "avg_time_s": r2(total_of(times_today) / len(times_today)) if times_today else None,
        "hist_best_ace": hist_best,
        "hist_avg_ace": hist["avg"],
        "hist_attempts": hist["count"],
        "hist_prior_attempts": prior,
        "pb": d in hist["pb_days"],
        "pct_of_pb": pct,
        "level_vs_pb": level_vs_pb(pct, prior, d in hist["known_days"]),
    }


def public_photos(metadata):
    """Usar únicamente el nombre del archivo, también para rutas de Windows."""
    photos = {}
    for name, stage in metadata.items():
        raw = stage.get("local_file")
        if isinstance(raw, str) and raw:
            filename = raw.replace("\\", "/").split("/")[-1]
            if filename and filename not in (".", ".."):
                photos[name.strip()] = filename
    return photos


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
        fields = ("source_label", "units", "box_size_yd", "dist_min_yd", "dist_max_yd", "approximate", "note")
        compact = {field: v[field] for field in fields if field in v}
        for group, keys in (
            ("boxes", ("label", "x_yd", "y_yd")),
            ("targets", ("id", "x_yd", "y_yd", "shape", "size_label", "stop", "no_shoot")),
            ("barriers", ("x1_yd", "y1_yd", "x2_yd", "y2_yd")),
        ):
            if group in v:
                compact[group] = [{k: x[k] for k in keys if k in x} for x in v[group]]
        ks = str(k)
        out[ks] = compact
        out.setdefault(ks.strip(), compact)
    return out


def read_stage_tips(path):
    """stage-tips.json -> consejos por stage, solo con los campos que enseña la página."""
    if not path or not os.path.exists(path):
        return {}
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
        period = data["_meta"]["periodo"]
        return {
            name.strip(): {
                "periodo": tip.get("periodo", period),
                "datos": tip["datos"],
                "plan": tip["plan"],
                "tecnica": list(tip["tecnica"]),
                "practica": tip["practica"],
            }
            for name, tip in data["stages"].items()
        }
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as e:
        warn("stage-tips ilegible: %r" % e)
        return {}


def build(results_path=DEF_RESULTS, status_path=None, types_path=DEF_TYPES, weekly_dir=None,
          today=None, history_paths=None, images_path=None, metadata_path=None,
          maps_path=None, baseline_path=None, max_bytes=0, tips_path=None):
    # Se mantienen los parámetros antiguos para llamadas existentes. No se leen.
    del status_path, weekly_dir, images_path
    types, types_loaded = read_types(types_path)
    metadata = read_stage_metadata(DEF_METADATA if metadata_path is None else metadata_path)
    maps = read_stage_maps(DEF_MAPS if maps_path is None else maps_path)
    tips = read_stage_tips(DEF_TIPS if tips_path is None else tips_path)
    raw = read_jsonl(results_path)
    csv_rows = read_history_csv(history_paths or [])
    before, baseline = read_baseline(DEF_BASELINE if baseline_path is None else baseline_path)
    history = build_history(raw, csv_rows, baseline, before)

    # Agrupar una sola vez por día y stage, conservando la secuencia completa.
    day_attempts = defaultdict(list)
    played_days = set()
    for i, r in enumerate(raw):
        d = valid_date(r.get("date"))
        ch, _ = row_name(r)
        if not d:
            continue
        if not ch or ch.lower() == "none":
            played_days.add(d)
            continue
        ace = num(r.get("value"))
        if ace is None:
            continue
        played_days.add(d)
        day_attempts[d, ch].append({
            "row": r, "ace": ace, "time_s": num(r.get("time_s")),
            "timestamp": norm_scored_at(r.get("scored_at"), include_seconds=True),
            "attempt": num(r.get("attempt")), "order": i,
        })

    latest = max(played_days, default=None)
    today = today or dt.date.today()
    anchor = dt.date.fromisoformat(latest) if latest else today
    cutoff = (anchor - dt.timedelta(days=DAYS_WINDOW - 1)).isoformat()
    tcut = (anchor - dt.timedelta(days=TREND_WINDOW - 1)).isoformat()

    by_day = {}
    by_stage = {}
    totals = set()
    for (d, ch), rows_day in day_attempts.items():
        winner = max(rows_day, key=lambda x: x["ace"])
        row = winner["row"]
        _, is_total = row_name(row)
        if is_total:
            totals.add(ch)
        # El portal agrupa los totales sin Stage, mezclando series en "attempts".
        n = len(rows_day)
        if not is_total:
            n = max(n, max(int(num(x["row"].get("attempts")) or 0) for x in rows_day))
        item = {
            "challenge": ch,
            "series": "" if is_total else str(row.get("series") or ""),
            "match_total": is_total,
            "ace_score": r2(winner["ace"]),
            "hit_factor": r2(num(row.get("hit_factor")), 3),
            "time_s": r2(winner["time_s"]),
            "points": int(num(row.get("points")) or 0),
            "shots": int(num(row.get("shots")) or 0),
            "attempts": n,
            "type": stage_type(types, ch),
            "daily_challenge_identified": any(x["row"].get("daily_challenge_identified") is True for x in rows_day),
        }
        item.update(stage_stats(d, item, rows_day, history[ch]))
        has_times = all(x["timestamp"] for x in rows_day)
        ordered = sorted(rows_day, key=lambda x: (
            x["timestamp"] if has_times else "",
            x["attempt"] if x["attempt"] is not None else x["order"] + 1,
            x["order"],
        ))
        item["attempt_scores"] = [r2(x["ace"]) for x in ordered]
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
        days.append({"date": d, "best": items})

    stages = []
    for ch, pts in by_stage.items():
        pts.sort()
        recent = [p for p in pts if p[0] >= tcut]
        rec_aces = [a for _, a in recent if a is not None]
        stages.append({
            "challenge": ch,
            "type": stage_type(types, ch),
            "match_total": ch in totals,
            "best_ace": history[ch]["best"],
            "median_ace_30d": r2(statistics.median(rec_aces)) if rec_aces else None,
            "best_ace_30d": r2(max(rec_aces)) if rec_aces else None,
            "last_ace": pts[-1][1],
            "last_date": pts[-1][0],
            "days_played": len(pts),
            "days_played_30d": len(recent),
            "trend_30d": [{"date": d, "ace": a} for d, a in recent],
        })
    stages.sort(key=lambda s: (-s["days_played_30d"], s["last_date"] and -int(s["last_date"].replace("-", "")), s["challenge"]))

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
        "photos": public_photos(metadata),
        "stages": stages,
        "stage_maps": used_maps,
        "stage_tips": {s["challenge"]: tips[s["challenge"].strip()] for s in stages if s["challenge"].strip() in tips},
        "stage_types_loaded": types_loaded,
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
    # Compatibilidad con comandos antiguos. El modo público no carga estas fuentes.
    for flag in ("--status", "--weekly", "--images"):
        ap.add_argument(flag, help=argparse.SUPPRESS)
    ap.add_argument("--no-status", action="store_true", help="compatibilidad, siempre se excluyen los datos de Pulso")
    ap.add_argument("--types", default=DEF_TYPES)
    ap.add_argument("--out", help="JSON de salida. Sin --out se actualizan los dos archivos de data/")
    ap.add_argument("--history", nargs="*", help="CSV históricos opcionales del portal")
    ap.add_argument("--metadata", default=DEF_METADATA)
    ap.add_argument("--maps", default=DEF_MAPS)
    ap.add_argument("--baseline", default=DEF_BASELINE)
    ap.add_argument("--max-bytes", type=int, default=0, help="recorte opcional para el antiguo slot, 0 = sin límite")
    ap.add_argument("--local-out", help="copia JavaScript para abrir index.html sin servidor")
    ap.add_argument("--stdout", action="store_true", help="imprime el JSON en stdout")
    a = ap.parse_args()
    out = build(a.results, types_path=a.types, history_paths=a.history, metadata_path=a.metadata,
                maps_path=a.maps, baseline_path=a.baseline, max_bytes=a.max_bytes)
    text = json.dumps(out, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    dest = a.out or DEF_OUT
    local = a.local_out or (DEF_LOCAL if not a.out else None)
    write_atomic(dest, text)
    if local:
        write_atomic(local, 'window.ACEXR_LOCAL={"daily":' + text + '};\n')
    warn("escrito %s (%d bytes, %d dias, %d stages)" % (dest, len(text.encode()), len(out["days"]), len(out["stages"])))
    if a.stdout:
        print(text)


if __name__ == "__main__":
    main()
