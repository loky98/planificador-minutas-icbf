"""
Prepara la carpeta docs/ (el sitio de GitHub Pages):
  1. docs/py/        copia de maestro.py, migrar_maestro.py y generar_formatos.py (corren en el navegador con Pyodide)
  2. docs/plantillas/ las 3 plantillas ICBF que usa el generador, con la firma escaneada reemplazada por una imagen transparente
                     y sin nombres de personas en las propiedades del archivo
  3. docs/data/base.json  (solo con --desde-maestro) la base de datos inicial a partir del Excel maestro

Uso (desde la carpeta del proyecto):
  .venv\\Scripts\\python scripts\\preparar_web.py                  # actualiza py/ y plantillas/
  .venv\\Scripts\\python scripts\\preparar_web.py --desde-maestro  # además rehace base.json desde el maestro (¡reemplaza la base publicada!)
"""
import argparse
import base64
import json
import re
import shutil
import sys
import zipfile
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import maestro as mae  # noqa: E402
from migrar_maestro import F_CICLO, F_FORM, F_GUIA  # noqa: E402

ROOT = mae.ROOT
DOCS = ROOT / "docs"
PNG_TRANSPARENTE = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==")
FIRMAS = {F_CICLO["9-11"].name: ["xl/media/image1.png"]}  # imágenes de firma escaneada por plantilla


def copiar_py():
    dst = DOCS / "py"
    dst.mkdir(parents=True, exist_ok=True)
    for n in ("maestro.py", "migrar_maestro.py", "generar_formatos.py"):
        shutil.copy2(ROOT / "scripts" / n, dst / n)
    return dst


def limpiar_metadatos(nombre, datos):
    """Quita datos personales que las plantillas traen escondidos:
    autor y última modificación (docProps), la ruta de OneDrive donde se guardó (workbook.xml)
    y las rutas de carpetas personales de los vínculos a otros libros (externalLinks: queda solo el nombre del archivo)."""
    t = datos.decode("utf-8")
    if nombre in ("docProps/core.xml", "docProps/app.xml"):
        for etiqueta in ("dc:creator", "cp:lastModifiedBy", "Manager", "Company"):
            t = re.sub(r"(<%s(?:\s[^>]*)?>)[^<]*(</%s>)" % (etiqueta, etiqueta), r"\1\2", t)
    elif nombre == "xl/workbook.xml":
        t = re.sub(r"<mc:AlternateContent[^>]*>\s*<mc:Choice[^>]*>\s*<x15ac:absPath[^>]*/>\s*</mc:Choice>\s*</mc:AlternateContent>", "", t)
        t = re.sub(r"<x15ac:absPath[^>]*/>", "", t)
    elif nombre.startswith("xl/externalLinks/_rels/"):
        t = re.sub(r'Target="([^"]*)"', lambda m: 'Target="%s"' % re.split(r"[\/]", m.group(1))[-1], t)
    return t.encode("utf-8")


def con_datos_personales(nombre):
    return nombre in ("docProps/core.xml", "docProps/app.xml", "xl/workbook.xml") or nombre.startswith("xl/externalLinks/_rels/")


def copiar_plantillas():
    dst = DOCS / "plantillas"
    dst.mkdir(parents=True, exist_ok=True)
    for src in (F_CICLO["9-11"], F_FORM["9-11"], F_GUIA):
        quitar = set(FIRMAS.get(src.name, []))
        with zipfile.ZipFile(src) as zin, zipfile.ZipFile(dst / src.name, "w", zipfile.ZIP_DEFLATED) as zout:
            for item in zin.infolist():
                datos = PNG_TRANSPARENTE if item.filename in quitar else zin.read(item.filename)
                if con_datos_personales(item.filename):
                    datos = limpiar_metadatos(item.filename, datos)
                zout.writestr(item, datos)
    return dst


def base_desde_maestro(path=mae.MAESTRO):
    m = mae.leer_maestro(path)
    ing = {}
    for x in m["ingredientes"]:
        ing.setdefault(x["id"], []).append({"codigo": x["codigo"], "orden": x["orden"], "g": {k: v for k, v in x["g"].items() if v}})
    recetas = {}
    for r in m["recetas"]:
        recetas[r["id"]] = {
            "nombre": r["nombre"],
            "componente": r["componente"],
            "tipo": r["tipo"],
            "proc": str(r["proc"] or ""),
            "ing": sorted(ing.get(r["id"], []), key=lambda x: x["orden"]),
        }
    keys = [k for k, _ in mae.NUTRIENTES]
    recs = [
        {
            "etiqueta": r["grupo"],
            "min": {k: r.get("min_" + k) for k in keys},
            "rien": {k: r.get("rien_" + k) for k in keys},
            "ul": {k: r.get("ul_" + k) for k in mae.UL_NUT},
        }
        for r in m["recs"]
    ]
    ciclos = {}
    for g in m["grupos"]:
        filas = sorted((f for f in m["ciclo"] if f["grupo"] == g["codigo"]), key=lambda f: (f["dia"], mae.TIEMPOS.index(f["tiempo"]) if f["tiempo"] in mae.TIEMPOS else 99, f["orden"]))
        if filas:
            ciclos[g["codigo"]] = {
                "num_dias": max([g["dias"]] + [f["dia"] for f in filas]),
                "items": [{"dia": f["dia"], "tiempo": f["tiempo"], "orden": f["orden"], "componente": f["componente"], "receta": f["id"] or None, "libre": f["libre"], "nota": f["nota"]} for f in filas],
            }
    libres = []
    for f in m["ciclo"]:
        if not f["id"] and f["libre"] and f["libre"] not in libres:
            libres.append(f["libre"])
    return {
        "formato": 1,
        "version": datetime.now().isoformat(timespec="seconds"),
        "origen": "Importado de %s" % Path(path).name,
        "nutrientes": [[k, n] for k, n in mae.NUTRIENTES],
        "ul_nut": mae.UL_NUT,
        "tiempos": mae.TIEMPOS,
        "componentes": mae.COMPONENTES,
        "grupos": m["grupos"],
        "alimentos": m["alimentos"],
        "recetas": recetas,
        "recomendaciones": recs,
        "ciclos": ciclos,
        "libres": libres,
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--desde-maestro", action="store_true", help="rehace docs/data/base.json desde el Excel maestro")
    ap.add_argument("--maestro", default=str(mae.MAESTRO))
    a = ap.parse_args()
    print("py:", copiar_py())
    print("plantillas:", copiar_plantillas())
    if a.desde_maestro:
        base = base_desde_maestro(a.maestro)
        out = DOCS / "data" / "base.json"
        if out.exists():  # la minuta patrón no viene del maestro: se conserva
            previa = json.loads(out.read_text(encoding="utf-8"))
            if previa.get("minuta_patron"):
                base["minuta_patron"] = previa["minuta_patron"]
                print("Se conservó minuta_patron. Para recrear los grupos de la minuta: node scripts/aplicar_minuta_patron.js --escribir")
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(base, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print("base:", out, "%d KB" % (out.stat().st_size // 1024), {k: len(base[k]) for k in ("grupos", "alimentos", "recetas", "recomendaciones", "ciclos")})


if __name__ == "__main__":
    main()
