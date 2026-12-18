#!/usr/bin/env python3
"""Pone en arc/datos.js los entrenos nuevos y los publica.

  python3 scripts/actualizar_arc.py EXPORTADOR            publica en main si hay cambios
  python3 scripts/actualizar_arc.py EXPORTADOR --local    solo escribe arc/datos.js aquí

EXPORTADOR comprueba los datos y escribe la copia limpia en la carpeta que recibe.
Solo salen los campos de CAMPOS. Si algo no cuadra, no publica nada.
"""
import json, pathlib, subprocess, sys, tempfile

RAIZ = pathlib.Path(__file__).resolve().parents[1]
INICIO = "Object.assign(globalThis.ARC_DATA, "
CAMPOS = {
    "sesiones": {"fecha", "ejercicios", "rpe", "dolor", "bici_min", "plan_mezclado"},
    "carreras": {"fecha", "km", "tiempo", "ritmo_min_km"},
    "peso": {"fecha", "lb", "kg", "exacta"},
    "vo2max": {"fecha", "vo2max"},
}


def orden(*a):
    r = subprocess.run(a, capture_output=True, text=True)
    if r.returncode:
        sys.exit("NO SE PUBLICA: " + (r.stdout + r.stderr).strip()[:1500])
    return r.stdout


def leer(archivo):
    texto = archivo.read_text(encoding="utf-8").strip()
    return json.loads(texto[len(INICIO):-2])


def escribir(exportador, raiz):
    with tempfile.TemporaryDirectory() as t:
        copia = pathlib.Path(t, "copia")
        orden(sys.executable, "-B", exportador, str(copia))
        datos = {}
        for k, campos in CAMPOS.items():
            f = copia / f"{k}.json"
            filas = json.loads(f.read_text(encoding="utf-8")) if f.exists() else []
            datos[k] = [{c: v for c, v in fila.items() if c in campos} for fila in filas]
    destino = raiz / "arc" / "datos.js"
    if destino.exists():
        antes = leer(destino)
        if antes == datos:
            return False
        for k in CAMPOS:
            if len(datos[k]) < len(antes[k]):
                sys.exit(f"NO SE PUBLICA: {k} tendría menos entradas que antes. Que lo revise Juan.")
    destino.write_text(INICIO + json.dumps(datos, ensure_ascii=False, separators=(",", ":")) + ");\n", encoding="utf-8")
    return True


def main():
    exportador = sys.argv[1]
    if "--local" in sys.argv:
        print("Datos escritos." if escribir(exportador, RAIZ) else "Sin cambios."); return
    git = ("git", "-C", str(RAIZ))
    orden(*git, "fetch", "-q", "origin", "main")
    with tempfile.TemporaryDirectory() as t:
        arbol = pathlib.Path(t, "arbol")
        orden(*git, "worktree", "add", "-q", "--detach", str(arbol), "origin/main")
        try:
            if not escribir(exportador, arbol):
                print("Arc pública ya está al día."); return
            en = ("git", "-C", str(arbol))
            orden(*en, "add", "arc/datos.js")
            orden(*en, "commit", "-q", "-m", "Actualiza los entrenos de Arc\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>")
            orden(*en, "push", "-q", "origin", "HEAD:refs/heads/main")
            print("Entrenos publicados en Arc.")
        finally:
            subprocess.run([*git, "worktree", "remove", "--force", str(arbol)], capture_output=True)


if __name__ == "__main__":
    main()
