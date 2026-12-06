"""
Valida los archivos de 'Salida/' contra el maestro v2 (ejecutar después de recalcular con Excel).

Para cada grupo (activos o los indicados con --grupo):
  1. Ninguna fórmula con error (#N/A, #DIV/0!, #REF!...) en las hojas 'Día N' de la formulación.
  2. Totales de cada hoja 'Día N' = totales calculados desde el maestro, nutriente por nutriente.
  3. El Ciclo de menús contiene el nombre de cada preparación del ciclo del grupo.
  4. La Guía contiene todas las recetas usadas por los grupos.

Uso:  python scripts/validar_salida.py [--grupo 6-8] [--maestro RUTA] [--salida CARPETA]
Sale con código 1 si encuentra problemas.
"""
import argparse
import json
import re
import sys
import warnings
from pathlib import Path

import openpyxl

sys.path.insert(0, str(Path(__file__).resolve().parent))
import generar_formatos as gen  # noqa: E402
import maestro as mae  # noqa: E402

warnings.filterwarnings("ignore")
COLS = [6, 7, 8, 9, 10, 12, 14, 16, 18]  # G,H,I,J,K,M,O,Q,S (0-based)
TOL = 0.05


def es_error(v):
    return isinstance(v, str) and v.startswith("#") and v.rstrip("!?").isupper() and len(v) <= 8


def totales_formulacion(path):
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    out, errores = {}, []
    for sn in wb.sheetnames:
        mm = re.search(r"D[ií]a\s*(\d+)", sn)
        if not mm:
            continue  # 'Tabla de composicion' y 'ANÁLISIS NUT' ya traen errores en la plantilla original
        ws = wb[sn]
        for row in ws.iter_rows(values_only=True):
            for v in row:
                if es_error(v):
                    errores.append("%s: %s" % (sn, v))
        for row in ws.iter_rows(min_row=12, max_col=23, values_only=True):
            if row[1] and "APORTE TOTAL" in str(row[1]).upper():
                out[int(mm.group(1))] = [row[c] or 0 for c in COLS]
                break
    return out, errores


def textos(path):
    wb = openpyxl.load_workbook(path, read_only=True)
    t = set()
    for ws in wb.worksheets:
        for row in ws.iter_rows(values_only=True):
            for v in row:
                if isinstance(v, str):
                    t.add(v.strip())
    return t


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--grupo", action="append")
    ap.add_argument("--maestro", default=str(mae.MAESTRO))
    ap.add_argument("--salida", default=str(gen.SALIDA))
    a = ap.parse_args(argv)
    sal = Path(a.salida)
    m = mae.leer_maestro(a.maestro)
    grupos = gen.seleccionar(m, a.grupo)
    recetas, _, ciclo = gen.preparar(m)
    esperado = mae.totales_modelo(m)
    nombres = [k for k, _ in mae.NUTRIENTES]
    informe = {"grupos": {}, "problemas": 0}

    for g in grupos:
        cod = g["codigo"]
        r = {"dias_revisados": 0, "diferencias": [], "errores": [], "faltan_en_ciclo": []}
        f_form = gen.salida_form(g, sal)
        if not f_form.exists():
            r["errores"].append("No existe %s" % f_form.name)
        else:
            tot, err = totales_formulacion(f_form)
            r["errores"] += err[:20]
            for d in range(1, g["dias"] + 1):
                e = esperado.get((cod, d), [0] * 9)
                s = tot.get(d)
                if s is None:
                    r["diferencias"].append("Día %d: no se encontró la fila de totales" % d)
                    continue
                r["dias_revisados"] += 1
                for k, ve, vs in zip(nombres, e, s):
                    if not isinstance(vs, (int, float)) or abs(ve - vs) > TOL * max(1, abs(ve)) / 10:
                        r["diferencias"].append("Día %d %s: maestro %.2f / salida %s" % (d, k, ve, vs))
        f_ciclo = gen.salida_ciclo(g, sal)
        if not f_ciclo.exists():
            r["errores"].append("No existe %s" % f_ciclo.name)
        else:
            tx = " || ".join(textos(f_ciclo))
            for f in ciclo:
                if f["grupo"] == cod and f["dia"] <= g["dias"] and f["texto"] and f["texto"].strip() not in tx:
                    r["faltan_en_ciclo"].append("Día %d %s: %s" % (f["dia"], f["tiempo"], f["texto"]))
        informe["grupos"][cod] = r
        informe["problemas"] += len(r["diferencias"]) + len(r["errores"]) + len(r["faltan_en_ciclo"])

    f_guia = gen.salida_guia(grupos, sal)
    if f_guia.exists():
        tx = textos(f_guia)
        cods = {g["codigo"] for g in grupos}
        usadas = {f["id"] for f in ciclo if f["grupo"] in cods and f["id"]}
        faltan = sorted(recetas[i]["nombre"] for i in usadas if recetas[i]["nombre"].strip() not in tx)
        informe["guia"] = {"recetas_usadas": len(usadas), "faltan": faltan}
        informe["problemas"] += len(faltan)
    else:
        informe["guia"] = {"error": "No existe %s" % f_guia.name}
        informe["problemas"] += 1

    print(json.dumps(informe, ensure_ascii=False, indent=1))
    print("RESULTADO:", "OK" if informe["problemas"] == 0 else "%d problemas" % informe["problemas"])
    return 0 if informe["problemas"] == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
