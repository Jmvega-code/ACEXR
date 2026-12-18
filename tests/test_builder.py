import datetime as dt
import json
import os
import sys
import tempfile
import unittest

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
DATA = os.path.join(ROOT, "data")
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import build_acexr_page_data as B


def data(name):
    return os.path.join(DATA, name)


def build(rows=None, **kw):
    path = data("daily-results.jsonl")
    if rows is not None:
        tmp = tempfile.NamedTemporaryFile("w", suffix=".jsonl", delete=False, encoding="utf-8")
        tmp.write("\n".join(json.dumps(r) for r in rows))
        tmp.close()
        path = tmp.name
    try:
        return B.build(path, "", data("stage-types.json"), "/nope",
                       history_paths=kw.pop("history", []), images_path="/nope",
                       metadata_path=data("stage-metadata.json"), maps_path=data("stage-maps.json"), **kw)
    finally:
        if rows is not None:
            os.unlink(path)


def card(out, date, name):
    return next(b for d in out["days"] if d["date"] == date for b in d["best"] if b["challenge"] == name)


def row(date, stage, ace, n=1, pb=False, series=""):
    return {"date": date, "challenge": stage, "series": series, "value": ace, "time_s": 2.0, "attempt": n,
            "scored_at": "%sT10:%02d:00-08:00" % (date, n), "pb": pb}


class BuilderTest(unittest.TestCase):
    def test_conserva_pb_antiguo_sin_csv(self):
        b = card(build(), "2026-12-16", "Tim Herron Bill Drill")
        self.assertEqual((b["hist_best_ace"], b["hist_attempts"], b["pct_of_pb"]), (255.84, 100, 92.5))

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

    def test_no_marca_pb_por_debajo_de_la_linea_base(self):
        rows = [row("2026-12-20", "Tim Herron Bill Drill", 240), row("2026-12-21", "Tim Herron Bill Drill", 256)]
        out = build(rows)
        self.assertFalse(card(out, "2026-12-20", "Tim Herron Bill Drill")["pb"])
        self.assertTrue(card(out, "2026-12-21", "Tim Herron Bill Drill")["pb"])

    def test_csv_sustituye_a_la_linea_base(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "scores.csv")
            with open(path, "w", encoding="utf-8") as fh:
                fh.write('Stage,Series,Ace Score,Scored At\nTim Herron Bill Drill,,200,"11/1/2026, 10:00 AM"\n')
            b = card(build([row("2026-12-20", "Tim Herron Bill Drill", 210)], history=[path]), "2026-12-20", "Tim Herron Bill Drill")
        self.assertEqual((b["hist_attempts"], b["hist_best_ace"], b["pb"]), (2, 210, True))

    def test_no_pierde_dias(self):
        base = [json.loads(l) for l in open(data("daily-results.jsonl"), encoding="utf-8") if l.strip()]
        src = sorted({r["date"] for r in base})
        rows = []
        for i in range(30):
            d = (dt.date(2026, 12, 14) + dt.timedelta(days=i)).isoformat()
            rows += [dict(r, date=d, scored_at=d + r["scored_at"][10:]) for r in base if r["date"] == src[i % 4]]
        self.assertEqual(len(build(rows)["days"]), 30)
        self.assertLess(len(build(rows, max_bytes=55000)["days"]), 30)

    def test_no_publica_datos_de_pulso(self):
        self.assertFalse(os.path.exists(data("daily-status.jsonl")))
        for name in ("acexr_daily.json", "acexr_local.js"):
            with open(data(name), encoding="utf-8") as fh:
                text = fh.read()
            for word in ('"rpe"', '"pain"', '"session"'):
                self.assertNotIn(word, text, "%s: regenera con --no-status" % name)

    def test_datos_locales_iguales_al_json(self):
        with open(data("acexr_daily.json"), encoding="utf-8") as fh:
            daily = json.load(fh)
        with open(data("acexr_local.js"), encoding="utf-8") as fh:
            local = json.loads(fh.read().strip()[len("window.ACEXR_LOCAL="):-1])
        self.assertEqual(local["daily"], daily)


if __name__ == "__main__":
    unittest.main()
