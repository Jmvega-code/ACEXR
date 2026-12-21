"""Prepara _site para Pages. Solo copia recursos incluidos en el panel público."""

import hashlib
import json
from pathlib import Path
import re
import shutil

ROOT = Path(__file__).resolve().parents[1]
PAYLOAD = "data/acexr_daily.json"
ARC = {"arc/index.html", "arc/datos.js", "arc/manifest.webmanifest", "arc/icono-180.png", "arc/icono-512.png"}
PUBLIC_KEYS = {
    "updated_at", "latest_date", "days", "stages", "stage_maps", "stage_types_loaded", "photos",
}
EXCLUDED_KEYS = {
    "status", "status_days", "session", "rpe", "pain", "weekly", "sources", "source_url",
    "image_ref", "image_url", "local_file", "scored_at", "recorded_by",
}


def check_public(value):
    """Rechaza campos privados anidados, incluso en una ficha o un mapa."""
    if isinstance(value, dict):
        if EXCLUDED_KEYS.intersection(k.lower() for k in value):
            raise ValueError("El JSON contiene campos privados o de origen. Regenera los datos públicos.")
        for child in value.values():
            check_public(child)
    elif isinstance(value, list):
        for child in value:
            check_public(child)
    elif isinstance(value, str) and re.search(r"(?:file://|\b[A-Za-z]:[\\/]|^/|^\\\\|/workspace/)", value):
        raise ValueError("El JSON contiene una ruta interna.")


def manifest(root):
    daily = json.loads((root / PAYLOAD).read_text(encoding="utf-8"))
    if set(daily) != PUBLIC_KEYS or not isinstance(daily["photos"], dict):
        raise ValueError("Se esperaba el contrato público de acexr_daily.json.")
    check_public(daily)
    files = {"index.html", "styles.css", "app.js", ".nojekyll", "icons/apple-touch-icon.png", PAYLOAD}

    # Las comparaciones de nombres respetan mayúsculas incluso al validar en Windows.
    images = {file.name for file in (root / "images").iterdir()}
    for name in daily["photos"].values():
        if not isinstance(name, str) or not re.fullmatch(r"[\w-][\w. -]*\.(?:jpe?g|png|webp|avif)", name, re.I):
            raise ValueError("Cada foto debe ser un nombre de imagen sin ruta.")
        if name not in images:
            raise ValueError(f"No se encuentra la foto con estas mayúsculas: {name}")
        files.add(f"images/{name}")

    fonts = {file.name for file in (root / "fonts").iterdir()}
    css = (root / "styles.css").read_text(encoding="utf-8")
    used = set(re.findall(r"""url\(\s*['"]?(?:\./)?fonts/([\w.-]+\.woff2)""", css))
    licenses = {name for name in fonts if re.fullmatch(r"(?:[\w.-]+-)?OFL(?:-[\w.-]+)?\.txt", name)}
    if not used or not used <= fonts or not licenses:
        raise ValueError("Faltan fuentes locales o sus licencias OFL.")
    files.update(f"fonts/{name}" for name in used | licenses)
    return files


def arc_files(root):
    """Arc, la app de entrenos. Juan decidió publicar su historial el 2026-12-18.

    Solo salen los campos previstos: ni pulso, ni notas, ni motivos de los descansos.
    """
    if not (root / "arc").exists():
        return set()
    from actualizar_arc import CAMPOS, leer

    datos = leer(root / "arc/datos.js")
    if set(datos) != set(CAMPOS):
        raise ValueError("arc/datos.js no tiene los apartados previstos.")
    for name, fields in CAMPOS.items():
        if any(set(row) - fields for row in datos[name]):
            raise ValueError(f"arc/datos.js lleva campos no previstos en {name}.")
    html = (root / "arc/index.html").read_text(encoding="utf-8")
    belt = re.search(r'^const beltPhotoWeights = new Set\((\[[0-9, ]+\])\);$', html, re.M)
    if "beltPhotoWeights" in html and not belt:
        raise ValueError("No se pudo leer el registro de fotos de lastre de Arc.")
    weights = json.loads(belt[1]) if belt else []
    if len(set(weights)) != len(weights) or any(not 0 < lb <= 150 or lb % 5 for lb in weights):
        raise ValueError("Pesos de lastre no válidos.")
    # La ficha Peso usa la misma foto recortada.
    kinds = ["lastre"] + (["recorte"] if "./recorte-" in html else [])
    free = {"arc/free.webp"} if "./free.webp" in html else set()
    return ARC | free | widget_files(root) | {f"arc/{kind}-{lb:03d}.webp" for lb in weights for kind in kinds}


DIA = {"fecha", "titulo", "descanso", "ejercicios", "carrera", "minutos"}
EJERCICIO = {"nombre", "series", "reps", "lb"}


def widget_files(root):
    """Lo que lee el widget «Today»: el plan de cada día (sin motivos de los descansos) y la foto de Echo."""
    out = set()
    if (root / "arc/dias.json").exists():
        dias = json.loads((root / "arc/dias.json").read_text(encoding="utf-8"))
        if set(dias) != {"creado", "dias"}:
            raise ValueError("arc/dias.json no tiene los apartados previstos.")
        for d in dias["dias"]:
            if not set(d) <= DIA or any(not set(e) <= EJERCICIO for e in d.get("ejercicios", [])):
                raise ValueError("arc/dias.json lleva campos no previstos.")
            if "descanso" in d and (d["titulo"] != "Descanso" or d["descanso"] not in ("Sin entreno", "Descanso total")):
                raise ValueError("arc/dias.json no debe llevar el motivo de un descanso.")
        out.add("arc/dias.json")
    if (root / "arc/echo.jpg").exists():
        out.add("arc/echo.jpg")
    return out


def versioned_arc(root):
    html = (root / "arc/index.html").read_bytes().decode("utf-8")
    ref = 'src="./datos.js"'
    if html.count(ref) != 1:
        raise ValueError("arc/index.html debe enlazar datos.js una sola vez.")
    digest = hashlib.sha256((root / "arc/datos.js").read_bytes()).hexdigest()[:12]
    return html.replace(ref, f'src="./datos.js?v={digest}"').encode("utf-8")


def versioned_index(root):
    """Añade a app.js y styles.css una huella de su contenido.

    Pages deja cachear 10 minutos. Sin la huella, el navegador puede mezclar el
    HTML nuevo con código o estilos antiguos justo después de publicar.
    """
    html = (root / "index.html").read_bytes().decode("utf-8")
    for attr, name in (("href", "styles.css"), ("src", "app.js")):
        ref = f'{attr}="./{name}"'
        if html.count(ref) != 1:
            raise ValueError(f"index.html debe enlazar {name} una sola vez como {ref}.")
        digest = hashlib.sha256((root / name).read_bytes()).hexdigest()[:12]
        html = html.replace(ref, f'{attr}="./{name}?v={digest}"')
    return html.encode("utf-8")


def assemble(root=ROOT):
    target = root / "_site"
    for folder in (root / "data", root / "images", root / "fonts", root / "icons", root / "arc", target):
        if folder.is_symlink():
            raise ValueError("No se publican enlaces simbólicos.")
    files = manifest(root) | arc_files(root)
    index = versioned_index(root)
    # Una ejecución local previa nunca debe añadir ficheros extra al artefacto.
    for path in target.rglob("*"):
        rel = path.relative_to(target).as_posix()
        if path.is_symlink() or rel not in ({"data", "images", "fonts", "icons", "arc"} if path.is_dir() else files):
            raise ValueError("Hay archivos ajenos al sitio. Utiliza un directorio _site limpio.")
    for rel in sorted(files):
        src, dst = root / rel, target / rel
        if src.is_symlink() or not src.is_file() or (rel != ".nojekyll" and not src.stat().st_size):
            raise ValueError(f"Recurso inválido o vacío: {rel}")
        dst.parent.mkdir(parents=True, exist_ok=True)
        if rel == "index.html":
            dst.write_bytes(index)
        elif rel == "arc/index.html":
            dst.write_bytes(versioned_arc(root))
        else:
            shutil.copyfile(src, dst)
    return len(files)


if __name__ == "__main__":
    print(f"_site listo con {assemble()} archivos públicos.")
