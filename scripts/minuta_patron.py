"""
Lee el anexo ICBF A14.G36.PP «Minuta patrón sin AAVN – Protección» (Excel exportado de PDF, una tabla por hoja)
y guarda en docs/data/base.json, clave "minuta_patron", las porciones de cada grupo de edad:

  minuta_patron[etiqueta] = {
      "grupo_anexo": "1-3 años y 11 meses", "tiempos": 5,
      "porciones": {clave: neto_g},                 # una cifra por clave (ver CLAVES), base para calcular gramos
      "filas": [{tiempo, clave, alimento, frecuencia, bruto, neto, servido}],   # tal cual el anexo, para consultar
      "aporte": {kcal, prot, ...}                   # «Aporte de la minuta patrón»
  }

La etiqueta es la de Recomendaciones (metas) del grupo «protección sin bienestarina» correspondiente.

Uso (desde la carpeta del proyecto):
  .venv\\Scripts\\python scripts\\minuta_patron.py "Documentacion inicial\\a14...xlsx"             # solo muestra la tabla
  .venv\\Scripts\\python scripts\\minuta_patron.py "Documentacion inicial\\a14...xlsx" --escribir  # además actualiza base.json
"""
import argparse
import json
import re
import sys
import unicodedata
from datetime import datetime
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
BASE = ROOT / "docs" / "data" / "base.json"
NUT = ["kcal", "prot", "grasa", "cho", "vita", "ca", "fe", "zn", "na"]

TIEMPOS = [
    ("DESAYUNO", "DESAYUNO"),
    ("REFRIGERIO DE LA MANANA", "REFRIGERIO AM"),
    ("ALMUERZO", "ALMUERZO"),
    ("REFRIGERIO DE LA TARDE", "REFRIGERIO PM"),
    ("CENA", "CENA"),
    ("REFRIGERIO NOCTURNO", "REFRIGERIO NOCTURNO"),
]

# grupo del anexo -> etiqueta en Recomendaciones
ETIQUETAS = [
    (r"^6-8 meses", "6 - 8 meses protección sin bienestarina"),
    (r"^9-11 meses", "9 - 11 meses protección sin bienestarina"),
    (r"^1-3 anos", "1 a 3 años 11 meses protección sin bienestarina"),
    (r"^4-5 anos", "4 a 5 años 11 meses protección sin bienestarina"),
    (r"^6-8 anos", "6 a 8 años 11 meses protección sin bienestarina"),
    (r"^9-13 anos", "9 a 13 años 11 meses protección sin bienestarina"),
    (r"^14-17 anos", "14 a 17 años 11 meses protección sin bienestarina"),
    (r"^18-59 anos", "18 a 59 años 11 meses Proteccion sin bienestarina"),
    (r"^mayores de 60", "Mayores de 60 años protección sin bienestarina"),
    (r"^gestantes 9-13", "Gestantes 9 - 13 años 11 meses protección sin bienestarina"),
    (r"^gestantes 14-17", "Gestantes 14 - 17 años 11 meses protección sin bienestarina"),
    (r"^gestantes mayores", "Gestantes mayores de 18 años protección sin bienestarina"),
    (r"^lactantes 9-13", "Lactantes 9 - 13 años 11 meses protección sin bienestarina"),
    (r"^lactantes 14-17", "Lactantea 14 - 17 años 11 meses protección sin bienestarina"),
    (r"^lactantes mayores", "Lactantes mayores de 18 años protección sin bienestarina"),
]


def norm(t):
    t = unicodedata.normalize("NFKD", str(t)).encode("ascii", "ignore").decode().upper()
    return re.sub(r"\s+", " ", t).strip()


def numero(t):
    """Primer número del texto: '150 cc o 20.5 g' -> 150; '9,6 g' -> 9.6; '45-90 g' -> 45."""
    if t is None:
        return None
    if isinstance(t, (int, float)):
        return float(t)
    m = re.search(r"\d+(?:[.,]\d+)?", str(t))
    return float(m.group(0).replace(",", ".")) if m else None


def clave_de(alimento, tiempo):
    a = norm(alimento)
    suf = {"DESAYUNO": "desayuno", "REFRIGERIO AM": "refrigerio", "REFRIGERIO PM": "refrigerio", "CENA": "cena", "ALMUERZO": "almuerzo", "REFRIGERIO NOCTURNO": "nocturno"}[tiempo]
    if a.startswith("LECHE DE CONTINUACION"):
        return "formula"
    if a.startswith("LECHE DE VACA"):
        return "leche_" + suf
    if a.startswith("YOGURT"):
        return "yogur_kumis"
    if a.startswith("QUESO"):
        return "queso_desayuno" if tiempo == "DESAYUNO" else "queso_refrigerio"
    if a.startswith("ACEITE") and tiempo == "DESAYUNO":
        return "aceite_desayuno"
    if a.startswith("CEREAL O DERIVADO"):
        return "cereal_desayuno" if tiempo == "DESAYUNO" else "cereal"
    for pre, c in (("HUEVO", "huevo"), ("CARNES MAGRAS", "carnes_magras"), ("GALLETAS", "galletas"), ("PAN ", "pan"), ("PONQU", "ponque"),
                   ("FRUTA", "fruta"), ("VERDURAS", "verduras"), ("TUBERCULOS", "tuberculos"), ("CARNE ROJA", "carne_roja"),
                   ("POLLO O PESCADO", "pollo_pescado"), ("LEGUMINOSA", "leguminosa"), ("ACEITE", "aceite")):
        if a.startswith(pre):
            return c
    return None


def leer_anexo(ruta):
    wb = openpyxl.load_workbook(ruta, read_only=True, data_only=True)
    grupos = {}
    g = tiempo = None
    frec_prev = ""
    for ws in wb.worksheets:
        for fila in ws.iter_rows(values_only=True):
            celdas = [(j, v) for j, v in enumerate(fila) if v not in (None, "")]
            if not celdas:
                continue
            textos = [str(v).replace("\n", " ").strip() for _, v in celdas]
            t0 = norm(textos[0])
            if t0 == "GRUPO DE EDAD":
                nombre = re.sub(r"\s+", " ", textos[1])
                tiempos_n = numero(textos[2]) if len(textos) > 2 else None
                g = {"grupo_anexo": nombre, "tiempos": int(tiempos_n) if tiempos_n else None, "filas": [], "aporte": None}
                grupos[nombre] = g
                tiempo = None
                continue
            if g is None:
                continue
            if len(celdas) == 1:
                tt = next((t for k, t in TIEMPOS if t0.startswith(k)), None)
                if tt:
                    tiempo = tt
                    continue
                if t0 in ("OTROS",) or t0.startswith("APORTE NUTRICIONAL"):
                    tiempo = None
                continue
            if t0.startswith("APORTE DE LA"):
                nums = [float(v) for _, v in celdas[1:] if isinstance(v, (int, float))]
                if len(nums) >= 9:
                    g["aporte"] = dict(zip(NUT, nums[:9]))
                tiempo = None
                continue
            if not tiempo or t0 in ("GRUPO ALIMENTO",) or t0.startswith("P. BRUTO"):
                continue
            clave = clave_de(textos[0], tiempo)
            if not clave:
                continue
            valores = [str(v).replace("\n", " ").strip() for j, v in celdas if j >= 2]
            if len(valores) < 2:
                continue
            frec = textos[1] if celdas[1][0] == 1 else frec_prev
            frec_prev = frec
            bruto, neto = valores[0], valores[1]
            servido = valores[2] if len(valores) > 2 else ""
            g["filas"].append({"tiempo": tiempo, "clave": clave, "alimento": textos[0], "frecuencia": re.sub(r"\s+", " ", frec),
                               "bruto": bruto, "neto": numero(neto), "servido": servido})
    return grupos


def etiqueta_de(grupo_anexo):
    t = norm(grupo_anexo).lower()
    for patron, et in ETIQUETAS:
        if re.search(patron, t):
            return et
    return None


def minuta_patron(ruta):
    out, avisos = {}, []
    for nombre, g in leer_anexo(ruta).items():
        et = etiqueta_de(nombre)
        if not et:
            continue  # 0-5 meses (fórmula por peso, no es minuta por porciones)
        porciones = {}
        for f in g["filas"]:
            if f["neto"] is not None and f["clave"] not in porciones:
                porciones[f["clave"]] = f["neto"]
        if not g["aporte"]:
            avisos.append("%s: no se encontró el aporte de la minuta patrón" % nombre)
        out[et] = {"grupo_anexo": nombre, "tiempos": g["tiempos"], "porciones": porciones, "filas": g["filas"], "aporte": g["aporte"]}
    return out, avisos


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("anexo")
    ap.add_argument("--escribir", action="store_true", help="guarda minuta_patron en docs/data/base.json")
    a = ap.parse_args()
    mp, avisos = minuta_patron(a.anexo)
    base = json.loads(BASE.read_text(encoding="utf-8"))
    metas = {r["etiqueta"]: r for r in base["recomendaciones"]}
    claves = []
    for v in mp.values():
        for k in v["porciones"]:
            if k not in claves:
                claves.append(k)
    print("%-28s %s" % ("grupo", " ".join("%-6s" % k[:6] for k in claves)))
    for et, v in mp.items():
        print("%-28s %s" % (v["grupo_anexo"][:28], " ".join("%-6s" % ("" if v["porciones"].get(k) is None else ("%g" % v["porciones"][k])) for k in claves)))
        if et not in metas:
            avisos.append("%s: la etiqueta «%s» no está en Recomendaciones" % (v["grupo_anexo"], et))
        elif v["aporte"]:
            dif = [k for k in NUT if metas[et]["min"].get(k) is not None and abs(metas[et]["min"][k] - v["aporte"][k]) > 0.15]
            if dif:
                avisos.append("%s: aporte del anexo distinto de la meta en %s" % (v["grupo_anexo"], ", ".join("%s (%g vs %g)" % (k, v["aporte"][k], metas[et]["min"][k]) for k in dif)))
    print("%d grupos" % len(mp))
    for x in avisos:
        print("AVISO:", x)
    if a.escribir:
        base["minuta_patron"] = mp
        base["version"] = datetime.now().isoformat(timespec="seconds")
        BASE.write_text(json.dumps(base, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print("Guardado en", BASE)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
