"""Pruebas de empaquetado con un sitio ficticio en un directorio temporal."""

import json
from pathlib import Path
import re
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
            "images/demo.JPG", "icons/apple-touch-icon.png", "fonts/test.woff2", "fonts/test-OFL.txt",
        }
        for name in self.assets:
            self.write(name, "demo")
        self.write("styles.css", "@font-face { src: url('./fonts/test.woff2') }")
        self.html = '<link href="./styles.css" /><script src="./app.js" defer></script>'
        self.write("index.html", self.html)

    def write(self, name, text):
        path = self.root / name
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_text(text, encoding="utf-8")

    def build(self):
        self.write("data/acexr_daily.json", json.dumps(self.data))
        return assemble(self.root)

    def test_solo_publica_los_archivos_permitidos(self):
        for name in ("data/acexr_local.js", "data/daily-results.jsonl", "images/otra.jpg",
                     "fonts/notes.txt", "icons/otro.png", "README.md", "docs/ejemplo.md", "scripts/build.py"):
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

    def published(self):
        self.build()
        html = (self.root / "_site/index.html").read_text(encoding="utf-8")
        return re.findall(r'"\./(styles\.css|app\.js)\?v=([0-9a-f]{12})"', html)

    def test_la_version_cambia_solo_con_el_contenido(self):
        before = self.published()
        self.assertEqual([name for name, _ in before], ["styles.css", "app.js"])
        self.assertEqual(self.published(), before)
        self.write("app.js", "cambio")
        after = self.published()
        self.assertEqual(after[0], before[0])
        self.assertNotEqual(after[1], before[1])
        # El original sigue sin versión: se abre también con doble clic.
        self.assertEqual((self.root / "index.html").read_text(encoding="utf-8"), self.html)

    def arc(self, **extra):
        datos = {"sesiones": [{"fecha": "2026-12-17", **extra}], "carreras": [], "peso": [], "vo2max": []}
        for name in ("arc/manifest.webmanifest", "arc/icono-180.png", "arc/icono-512.png"):
            self.write(name, "demo")
        self.write("arc/index.html", '<script src="./datos.js"></script>')
        self.write("arc/datos.js", "Object.assign(globalThis.ARC_DATA, " + json.dumps(datos) + ");\n")

    def test_arc_publica_solo_sus_archivos_y_versiona_los_datos(self):
        self.arc(dolor=0)
        self.write("arc/notas.txt", "no publicar")
        self.assertEqual(self.build(), len(self.assets) + 5)
        self.assertFalse((self.root / "_site/arc/notas.txt").exists())
        html = (self.root / "_site/arc/index.html").read_text(encoding="utf-8")
        self.assertRegex(html, r'"\./datos\.js\?v=[0-9a-f]{12}"')

    def test_arc_publica_exactamente_las_fotos_de_lastre_registradas(self):
        self.arc()
        self.write("arc/index.html", '<script src="./datos.js"></script>\n'
                   'const beltPhotoWeights = new Set([5, 35]);')
        self.write("arc/lastre-005.webp", "demo")
        self.write("arc/lastre-035.webp", "demo")
        self.write("arc/lastre-010.webp", "no publicar")
        self.assertEqual(self.build(), len(self.assets) + 7)
        self.assertTrue((self.root / "_site/arc/lastre-005.webp").exists())
        self.assertTrue((self.root / "_site/arc/lastre-035.webp").exists())
        self.assertFalse((self.root / "_site/arc/lastre-010.webp").exists())
        (self.root / "arc/lastre-035.webp").unlink()
        with self.assertRaises(ValueError):
            self.build()

    def test_arc_publica_los_recortes_de_la_ficha_peso(self):
        self.arc()
        self.write("arc/index.html", '<script src="./datos.js"></script>\n'
                   "const beltPhotoWeights = new Set([5]);\nsrc='./recorte-'")
        self.write("arc/lastre-005.webp", "demo")
        with self.assertRaises(ValueError):
            self.build()
        self.write("arc/recorte-005.webp", "demo")
        self.write("arc/recorte-010.webp", "no publicar")
        self.assertEqual(self.build(), len(self.assets) + 7)
        self.assertTrue((self.root / "_site/arc/recorte-005.webp").exists())
        self.assertFalse((self.root / "_site/arc/recorte-010.webp").exists())

    def test_arc_bloquea_campos_no_previstos(self):
        self.arc(notas="demo")
        with self.assertRaises(ValueError):
            self.build()

    def test_falla_si_no_puede_versionar(self):
        self.write("index.html", self.html.replace("./app.js", "app.js"))
        with self.assertRaises(ValueError):
            self.build()
