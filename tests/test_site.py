"""Pruebas de empaquetado con un sitio ficticio en un directorio temporal."""

import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from assemble_site import assemble


class SiteTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.data = {
            "updated_at": "2026-12-17T19:00:00-08:00", "latest_date": "2026-12-17",
            "days": [{"date": "2026-12-17", "best": [{"challenge": "Demo"}]}],
            "stages": [], "stage_maps": {}, "stage_types_loaded": True,
            "photos": {"Demo": "demo.JPG"},
        }
        self.assets = {
            "index.html", ".nojekyll", "app.js", "styles.css", "data/acexr_daily.json",
            "images/demo.JPG", "fonts/test.woff2", "fonts/test-OFL.txt",
        }
        for name in self.assets:
            self.write(name, "demo")
        self.write("styles.css", "@font-face { src: url('./fonts/test.woff2') }")

    def write(self, name, text):
        path = self.root / name
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_text(text, encoding="utf-8")

    def build(self):
        self.write("data/acexr_daily.json", json.dumps(self.data))
        return assemble(self.root)

    def test_solo_publica_los_archivos_permitidos(self):
        for name in ("data/acexr_local.js", "data/daily-results.jsonl", "images/otra.jpg",
                     "fonts/notes.txt", "README.md", "docs/ejemplo.md", "scripts/build.py"):
            self.write(name, "no publicar")
        self.assertEqual(self.build(), len(self.assets))
        site = self.root / "_site"
        files = {p.relative_to(site).as_posix() for p in site.rglob("*") if p.is_file()}
        self.assertEqual(files, self.assets)

    def test_bloquea_campos_privados_y_rutas(self):
        for field in ("status", "session", "pain", "rpe", "sources", "weekly", "local_file"):
            with self.subTest(field=field), self.assertRaises(ValueError):
                self.data["days"][0]["best"] = [{field: "demo"}]
                self.build()
        for path in ("/workspace/demo", r"C:\datos\demo", "file:///tmp/demo"):
            with self.subTest(path=path), self.assertRaises(ValueError):
                self.data["days"][0]["best"] = [{"description": path}]
                self.build()

    def test_fotos_sin_rutas_ni_errores_de_mayusculas(self):
        for name in ("../demo.JPG", "demo.jpg", "ausente.png"):
            with self.subTest(name=name), self.assertRaises(ValueError):
                self.data["photos"]["Demo"] = name
                self.build()

    def test_falta_una_fuente(self):
        self.write("styles.css", "@font-face { src: url(fonts/missing.woff2) }")
        with self.assertRaises(ValueError):
            self.build()

    def test_bloquea_restos_de_otras_publicaciones(self):
        self.write("_site/data/antiguo.json", "{}")
        with self.assertRaises(ValueError):
            self.build()
