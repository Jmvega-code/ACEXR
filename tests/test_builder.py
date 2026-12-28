import datetime as dt
import json
import os
import re
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
DATA = os.path.join(ROOT, "data")
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import build_acexr_page_data as B


def data(name):
    return os.path.join(DATA, name)


def original_rows():
    # Estas cifras de referencia no cambian al añadir días al registro vivo.
    with open(data("daily-results.jsonl"), encoding="utf-8") as fh:
        return [r for r in map(json.loads, filter(str.strip, fh)) if "2026-12-14" <= r["date"] <= "2026-12-17"]


def build(rows=None, **kw):
    if rows is None:
        rows = original_rows()
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp, "scores.jsonl")
        path.write_text("\n".join(json.dumps(r) for r in rows), encoding="utf-8")
        return B.build(path, history_paths=kw.pop("history", []), **kw)


def scores_csv(tmp, rows, name="scores.csv"):
    path = Path(tmp, name)
    path.write_text("Stage,Series,Ace Score,Scored At\n" + "\n".join(rows), encoding="utf-8")
    return path


def card(out, date, name):
    return next(b for d in out["days"] if d["date"] == date for b in d["best"] if b["challenge"] == name)


def row(date, stage, ace, n=1, pb=False, series=""):
    return {"date": date, "challenge": stage, "series": series, "value": ace, "time_s": 2.0, "attempt": n,
            "scored_at": "%sT10:%02d:00-08:00" % (date, n), "pb": pb}


class BuilderTest(unittest.TestCase):
    def test_conserva_pb_antiguo_sin_csv(self):
        b = card(build(), "2026-12-16", "Tim Herron Bill Drill")
        self.assertEqual((b["hist_best_ace"], b["hist_attempts"], b["pct_of_pb"]), (255.84, 100, 92.5))

    def test_tabla_y_tarjetas_comparten_pb_y_no_se_recortan_stages(self):
        out = build()
        cards = [b for d in out["days"] for b in d["best"]]
        stages = {s["challenge"]: s for s in out["stages"]}
        self.assertEqual(set(stages), {b["challenge"] for b in cards})
        self.assertEqual(sum(not s["match_total"] for s in stages.values()), 26)
        self.assertEqual(sum(s["match_total"] for s in stages.values()), 2)
        self.assertEqual(stages["Evil Turkey"]["best_ace"], 127.04)
        for b in cards:
            self.assertEqual(stages[b["challenge"]]["best_ace"], b["hist_best_ace"], b["challenge"])
        counts = {b["challenge"]: b["hist_attempts"] for b in cards if not b["match_total"]}
        self.assertEqual(sum(counts.values()), 714)

    def test_pb_del_dia_y_nivel_vs_pb_actual(self):
        out = build()
        b = card(out, "2026-12-15", "Steel Challenge")
        self.assertTrue(b["pb"])
        self.assertEqual((b["ace_score"], b["hist_best_ace"], b["pct_of_pb"]), (110.35, 114.26, 96.6))
        self.assertEqual(b["level_vs_pb"], "Alto (90–97% PB)")
        for day in out["days"]:
            for item in day["best"]:
                if (item["level_vs_pb"] or "").startswith("Pico"):
                    self.assertGreaterEqual(item["pct_of_pb"], 98)

    def test_todos_los_intentos_en_orden_a_dos_decimales(self):
        rows = original_rows()
        b = card(build(reversed(rows)), "2026-12-17", "V Crown (Right)")
        expected = [round(r["value"], 2) for r in rows if r["challenge"] == "V Crown (Right)"]
        self.assertEqual(len(expected), 38)
        self.assertEqual(b["attempt_scores"], expected)
        self.assertEqual(b["attempts"], len(expected))

    def test_totales_de_match_y_pb_sin_marcar(self):
        out = build()
        day = next(d for d in out["days"] if d["date"] == "2026-12-17")
        self.assertEqual(sum(b["attempts"] for b in day["best"]), 87)
        b = card(out, "2026-12-17", "Steel Challenge")
        self.assertEqual((b["ace_score"], b["attempts"], b["pb"], b["match_total"]), (114.26, 3, True, True))

    def test_no_inventa_pb_sin_historico(self):
        out = build([row("2026-12-20", "Nuevo", 50), row("2026-12-20", "Nuevo", 90, 2)])
        b = card(out, "2026-12-20", "Nuevo")
        self.assertFalse(b["pb"])
        self.assertEqual(b["level_vs_pb"], "Histórico incompleto")

    def test_medias_iguales_en_cualquier_python(self):
        # Suman 883,40 y la media cae justo en 110,425: sum() la redondeaba distinto antes y después de Python 3.12.
        aces = [38.23, 97.77, 116.25, 118.92, 119.42, 132.55, 135.48, 124.78]
        out = build([row("2026-12-21", "Nuevo", ace, n) for n, ace in enumerate(aces, 1)])
        b = card(out, "2026-12-21", "Nuevo")
        self.assertEqual((b["avg_ace_score"], b["hist_avg_ace"]), (110.42, 110.42))

    def test_no_marca_pb_por_debajo_de_la_linea_base(self):
        rows = [row("2026-12-20", "Tim Herron Bill Drill", 240), row("2026-12-21", "Tim Herron Bill Drill", 256)]
        out = build(rows)
        self.assertFalse(card(out, "2026-12-20", "Tim Herron Bill Drill")["pb"])
        self.assertTrue(card(out, "2026-12-21", "Tim Herron Bill Drill")["pb"])

    def test_csv_parcial_no_descarta_la_linea_base_ni_inventa_pb(self):
        name = "Tim Herron Bill Drill"
        for lines in (
            [f'{name},,200,"11/1/2026, 10:00 AM"'],
            [f"{name},,171.2432,2026-12-16T14:48:00-08:00"],
        ):
            with self.subTest(lines=lines), tempfile.TemporaryDirectory() as tmp:
                out = build(history=[scores_csv(tmp, lines)])
                b = card(out, "2026-12-16", name)
                self.assertEqual((b["hist_attempts"], b["hist_best_ace"], b["pb"]), (100, 255.84, False))

    def test_csv_parcial_anade_solo_filas_nuevas_posteriores_al_corte(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = scores_csv(tmp, [
                "Evil Turkey,,30,2026-12-01T09:00",
                "Evil Turkey,,140,2026-12-14T10:00",
                "Evil Turkey,,68.13,2026-12-15T20:34",
            ])
            out = build(history=[path])
        b = card(out, "2026-12-15", "Evil Turkey")
        self.assertEqual((b["hist_attempts"], b["hist_best_ace"], b["hist_prior_attempts"]), (34, 140, 33))
        self.assertEqual(next(s for s in out["stages"] if s["challenge"] == "Evil Turkey")["best_ace"], 140)

    def test_csv_completo_verifica_fecha_cantidad_suma_y_maximo(self):
        rows = [row("2026-12-15", "Demo", 95)]
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp, "baseline.json")
            base = {"attempts": 2, "sum_ace": 150, "best_ace": 100}
            path.write_text(json.dumps({"before": "2026-12-14", "stages": {"Demo": base}}))
            for old in ([50, 100], [45, 100], [30, 120]):
                with self.subTest(old=old):
                    csv = scores_csv(tmp, [f"Demo,,{ace},2026-12-13T10:0{i}" for i, ace in enumerate(old)])
                    b = card(build(rows, history=[csv], baseline_path=path), "2026-12-15", "Demo")
                    self.assertEqual((b["hist_attempts"], b["hist_avg_ace"], b["hist_best_ace"], b["pb"]),
                                     (3, 81.67, 100, False))

    def test_csv_completo_recupera_maximo_desconocido_y_deduplica_exportaciones(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp, "baseline.json")
            path.write_text(json.dumps({"before": "2026-12-14", "stages": {
                "Demo": {"attempts": 3, "sum_ace": 240, "best_ace": None},
            }}))
            lines = ['Demo,,70,"12/10/2026, 10:00 AM"'] * 2 + ["Demo,,100,2026-12-11T09:00"]
            exports = [scores_csv(tmp, lines, "a.csv"), scores_csv(tmp, lines, "b.csv")]
            out = build([row("2026-12-15", "Demo", 110)], history=exports, baseline_path=path)
        b = card(out, "2026-12-15", "Demo")
        self.assertEqual((b["hist_attempts"], b["hist_avg_ace"], b["pb"]), (4, 87.5, True))

    def test_no_pierde_dias(self):
        base = original_rows()
        src = sorted({r["date"] for r in base})
        rows = []
        for i in range(90):
            d = (dt.date(2026, 12, 14) + dt.timedelta(days=i)).isoformat()
            rows += [dict(r, date=d, scored_at=d + r["scored_at"][10:]) for r in base if r["date"] == src[i % 4]]
        self.assertEqual(len(build(rows)["days"]), 90)
        self.assertLess(len(build(rows, max_bytes=55000)["days"]), 90)

    def test_no_publica_datos_de_pulso(self):
        self.assertFalse(os.path.exists(data("daily-status.jsonl")))
        for name in ("acexr_daily.json", "acexr_local.js"):
            with open(data(name), encoding="utf-8") as fh:
                text = fh.read()
            for word in ('"rpe"', '"pain"', '"session"', '"status"', '"status_days"', '"weekly"',
                         '"sources"', '"image_ref"', '"source_url"', '"local_file"', '/workspace/'):
                self.assertNotIn(word, text, "%s: regenera con --no-status" % name)

    def test_cli_publica_solo_datos_permitidos_sin_no_status(self):
        with tempfile.TemporaryDirectory() as tmp:
            status = Path(tmp, "daily-status.jsonl")
            status.write_text('{"date":"2026-12-17","session":"privado","pain":5,"rpe":8}')
            Path(tmp, "2026-W51.md").write_text("resumen privado")
            out, local = Path(tmp, "daily.json"), Path(tmp, "local.js")
            subprocess.run([sys.executable, "-B", B.__file__, "--status", status, "--weekly", tmp,
                            "--out", out, "--local-out", local], check=True, capture_output=True)
            text = out.read_text(encoding="utf-8")
            self.assertEqual(local.read_text(encoding="utf-8"), 'window.ACEXR_LOCAL={"daily":' + text + '};\n')
            self.assertNotIn("privado", text)
            payload = json.loads(text)
            self.assertEqual(set(payload), {"days", "photos", "stages", "stage_maps", "stage_tips",
                                            "stage_types_loaded", "updated_at", "latest_date"})
            self.assertTrue(all(set(day) == {"date", "best"} for day in payload["days"]))

    def test_fotos_publicas_sin_rutas(self):
        photos = build()["photos"]
        self.assertIn("The Pendulum (Best 4 of 5)", photos)
        for key, name in photos.items():
            self.assertEqual(key, key.strip())
            self.assertNotRegex(name, r"[/\\]")
            self.assertTrue(Path(ROOT, "images", name).is_file(), name)
        self.assertEqual(B.public_photos({" Demo ": {"local_file": r"C:\files\img.JPG"}}),
                         {"Demo": "img.JPG"})

    def test_consejos_completos_y_con_blancos_que_existen(self):
        payload = build()
        tips, maps = payload["stage_tips"], payload["stage_maps"]
        self.assertTrue(set(maps) <= set(tips), "Falta el consejo de un stage con plano")
        for name, tip in tips.items():
            with self.subTest(stage=name):
                self.assertEqual(set(tip), {"periodo", "datos", "plan", "tecnica", "practica"})
                self.assertTrue(all(isinstance(tip[k], str) and tip[k].strip() for k in set(tip) - {"tecnica"}))
                self.assertGreaterEqual(len(tip["tecnica"]), 2)
                if name in maps:
                    text = " ".join([tip["plan"], *tip["tecnica"], tip["practica"]])
                    named = set(re.findall(r"\b(?:[TPSCDR]\d+|SP|PR|TS|PE|MV|PA)\b", text))
                    self.assertLessEqual(named, {t["id"] for t in maps[name]["targets"]})

    def test_json_versionado_corresponde_a_las_fuentes(self):
        saved = json.loads(Path(data("acexr_daily.json")).read_text(encoding="utf-8"))
        regenerated = B.build()
        saved.pop("updated_at")
        regenerated.pop("updated_at")
        self.assertEqual(saved, regenerated, "Regenera los datos con python3 scripts/build_acexr_page_data.py")

    def test_datos_locales_iguales_al_json(self):
        with open(data("acexr_daily.json"), encoding="utf-8") as fh:
            daily = json.load(fh)
        with open(data("acexr_local.js"), encoding="utf-8") as fh:
            local = json.loads(fh.read().strip()[len("window.ACEXR_LOCAL="):-1])
        self.assertEqual(local["daily"], daily)


if __name__ == "__main__":
    unittest.main()
