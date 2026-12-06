"""
Generador de los formatos oficiales ICBF a partir de Maestro_Plan_Alimentacion.xlsx (v2, N grupos).

Para cada grupo de edad activo (o los indicados con --grupo) escribe en 'Salida/':
  - Ciclo de menus - <grupo>.xlsx          (formato F2.G36.PP, semanas según los días del ciclo)
  - Formulacion de minutas - <grupo>.xlsx  (formato F4.G6.PP, una hoja 'Día N' con fórmulas por día)
y una sola Guía de preparaciones con una columna de gramos por grupo:
  - Guia de preparaciones - <grupos>.xlsx  (formato F5.G36.PP)

Las plantillas son los archivos de 'Documentacion inicial/' (no se modifican).

Uso:
  python scripts/generar_formatos.py                      # todos los grupos activos
  python scripts/generar_formatos.py --grupo 1-3a         # solo un grupo (se puede repetir)
Luego recalcular con scripts/recalcular_excel.ps1 (o usar actualizar_formatos.ps1, que hace todo).
"""
import argparse
import collections
import copy
import json
import math
import re
import sys
import warnings
from pathlib import Path

import openpyxl
from openpyxl.cell.cell import MergedCell
from openpyxl.styles import Alignment
from openpyxl.utils import get_column_letter as L
from openpyxl.worksheet.pagebreak import Break, ColBreak
from openpyxl.workbook.defined_name import DefinedName

sys.path.insert(0, str(Path(__file__).resolve().parent))
import maestro as mae  # noqa: E402
from migrar_maestro import F_CICLO, F_FORM, F_GUIA, limpiar  # noqa: E402

warnings.filterwarnings("ignore")

ROOT = mae.ROOT
SALIDA = ROOT / "Salida"
PLANTILLA_CICLO = F_CICLO["9-11"]  # tiene 4 bloques semanales con todos los componentes
PLANTILLA_FORM = F_FORM["9-11"]
TIEMPOS = mae.TIEMPOS
COMPONENTES = mae.COMPONENTES
NOMBRE_TIEMPO = {
    "DESAYUNO": "DESAYUNO",
    "REFRIGERIO AM": "REFRIGERIO DE LA MAÑANA",
    "ALMUERZO": "ALMUERZO",
    "REFRIGERIO PM": "REFRIGERIO DE LA TARDE",
    "CENA": "COMIDA / CENA",
    "REFRIGERIO NOCTURNO": "REFRIGERIO NOCTURNO",
}
NOMBRE_TIEMPO_DIA = {"REFRIGERIO AM": "REFRIGERIO AM", "REFRIGERIO PM": "REFRIGERIO PM"}

avisos = []


def aviso(t):
    avisos.append(t)


def archivo(nombre):
    return re.sub(r'[\\/:*?"<>|]', "-", nombre).strip()


def salida_ciclo(g, sal):
    return sal / archivo("Ciclo de menus - %s.xlsx" % g["nombre"])


def salida_form(g, sal):
    return sal / archivo("Formulacion de minutas - %s.xlsx" % g["nombre"])


def salida_guia(grupos, sal):
    return sal / archivo("Guia de preparaciones - %s.xlsx" % ", ".join(g["codigo"] for g in grupos))


# ----------------------------------------------------------------- datos


def preparar(m):
    recetas = {r["id"]: r for r in m["recetas"]}
    ing = collections.defaultdict(list)
    for x in m["ingredientes"]:
        ing[x["id"]].append(x)
    for k in ing:
        ing[k].sort(key=lambda x: x["orden"])
    ciclo = []
    for f in m["ciclo"]:
        rid = f["id"]
        if rid and rid not in recetas:
            aviso("Ciclo: el ID '%s' (grupo %s, día %d) no existe en Recetas; se omitió." % (rid, f["grupo"], f["dia"]))
            rid = ""
        t = f["tiempo"] if f["tiempo"] in TIEMPOS else None
        if t is None:
            aviso("Ciclo: tiempo de comida '%s' no reconocido (grupo %s, día %d); se omitió." % (f["tiempo"], f["grupo"], f["dia"]))
            continue
        ciclo.append(dict(f, id=rid, texto=recetas[rid]["nombre"] if rid else f["libre"], semana=(f["dia"] - 1) // 7 + 1, dsem=(f["dia"] - 1) % 7 + 1))
    ciclo.sort(key=lambda f: (f["grupo"], f["dia"], TIEMPOS.index(f["tiempo"]), f["orden"]))
    return recetas, ing, ciclo


def estilos(ws, fila, c1, c2):
    return [copy.copy(ws.cell(fila, c)._style) for c in range(c1, c2 + 1)]


def aplicar(ws, fila, c1, st):
    for i, s in enumerate(st):
        ws.cell(fila, c1 + i)._style = copy.copy(s)


def desagrupar(ws, cond):
    for mg in list(ws.merged_cells.ranges):
        if cond(mg):
            ws.unmerge_cells(str(mg))


def poner(ws, r, c, v):
    cell = ws.cell(r, c)
    if not isinstance(cell, MergedCell):
        cell.value = v


def codigo_excel(c):
    return int(c) if c.isdigit() else c


# ----------------------------------------------------------------- 1. Ciclo de menús

W = 15  # columnas por bloque semanal (componente + 7 días × 2)


def generar_ciclo(g, ciclo, out):
    wb = openpyxl.load_workbook(PLANTILLA_CICLO)
    ws = wb["CICLO DE MENUS"]
    st_t, st_c, st_a = estilos(ws, 9, 1, W), estilos(ws, 10, 1, W), estilos(ws, 24, 1, W)
    st_f1, st_f2 = estilos(ws, 41, 1, W), estilos(ws, 42, 1, W)
    h_t, h_c = ws.row_dimensions[9].height or 17, ws.row_dimensions[10].height or 23
    cab = {(r, c): (ws.cell(r, c).value, copy.copy(ws.cell(r, c)._style)) for r in range(1, 9) for c in range(1, W + 1)}
    cab_merges = [mg for mg in ws.merged_cells.ranges if mg.max_row <= 8 and mg.max_col <= W]
    cab_alto = {r: ws.row_dimensions[r].height for r in range(1, 9)}
    anchos = {c: ws.column_dimensions[L(c)].width for c in range(1, W + 1)}

    filas = [f for f in ciclo if f["grupo"] == g["codigo"] and f["dia"] <= g["dias"]]
    nsem = max(1, math.ceil(g["dias"] / 7))
    ultima_col = W * nsem

    # estructura: tiempos y componentes presentes
    orden_comp = collections.OrderedDict()
    for f in filas:
        orden_comp.setdefault(f["tiempo"], collections.OrderedDict()).setdefault(f["componente"] or "OTROS", None)

    def clave_comp(c):
        return (c == "AGUA", COMPONENTES.index(c) if c in COMPONENTES else len(COMPONENTES))

    estructura = [(t, sorted(orden_comp[t], key=clave_comp)) for t in TIEMPOS if t in orden_comp]
    celdas = collections.defaultdict(list)
    for f in filas:
        if f["texto"]:
            lst = celdas[(f["dia"], f["tiempo"], f["componente"] or "OTROS")]
            if f["texto"] not in lst:
                lst.append(f["texto"])

    # limpiar cuerpo y bloques sobrantes
    desagrupar(ws, lambda mg: mg.min_row >= 9 or mg.min_col > ultima_col)
    maxc = max(ws.max_column, ultima_col)
    for r in range(1, ws.max_row + 1):
        for c in range(1, maxc + 1):
            if r >= 9 or c > ultima_col:
                cell = ws.cell(r, c)
                cell.value = None
                cell.style = "Normal"
        if r >= 9 and r in ws.row_dimensions:
            ws.row_dimensions[r].height = None

    for w in range(nsem):
        c0 = 1 + W * w
        if w >= 4:  # la plantilla trae 4 semanas: copiar el encabezado del bloque 1
            for (r, c), (v, s) in cab.items():
                cell = ws.cell(r, c0 + c - 1)
                cell.value, cell._style = v, copy.copy(s)
            for mg in cab_merges:
                ws.merge_cells(start_row=mg.min_row, start_column=mg.min_col + W * w, end_row=mg.max_row, end_column=mg.max_col + W * w)
            for c, wd in anchos.items():
                ws.column_dimensions[L(c0 + c - 1)].width = wd
        poner(ws, 7, c0, "SEMANA No. %d" % (w + 1))
        poner(ws, 5, c0 + 8, "GRUPO DE EDAD: %s" % g["nombre"])
        poner(ws, 8, c0, "COMPONENTE")
        for d in range(1, 8):
            n = w * 7 + d
            poner(ws, 8, c0 + 1 + 2 * (d - 1), "DÍA %d" % n if n <= g["dias"] else "")
    for r, h in cab_alto.items():
        ws.row_dimensions[r].height = h

    r = 9
    for t, comps in estructura:
        for w in range(nsem):
            c0 = 1 + W * w
            aplicar(ws, r, c0, st_t)
            ws.cell(r, c0, NOMBRE_TIEMPO.get(t, t))
            ws.merge_cells(start_row=r, start_column=c0, end_row=r, end_column=c0 + W - 1)
        ws.row_dimensions[r].height = h_t
        r += 1
        for comp in comps:
            lineas = len(comp) // 13 + 1
            for w in range(nsem):
                c0 = 1 + W * w
                textos = [" + ".join(celdas.get((w * 7 + d, t, comp), [])) for d in range(1, 8)]
                es_agua = comp == "AGUA"
                aplicar(ws, r, c0, st_a if es_agua else st_c)
                ws.cell(r, c0, comp)
                validos = [x for d, x in enumerate(textos, 1) if w * 7 + d <= g["dias"]]
                if es_agua and validos and len(set(validos)) == 1 and validos[0] and len(validos) == 7:
                    ws.cell(r, c0 + 1, validos[0])
                    ws.merge_cells(start_row=r, start_column=c0 + 1, end_row=r, end_column=c0 + W - 1)
                else:
                    for d in range(1, 8):
                        c = c0 + 1 + 2 * (d - 1)
                        ws.cell(r, c, textos[d - 1] or None)
                        ws.merge_cells(start_row=r, start_column=c, end_row=r, end_column=c + 1)
                        lineas = max(lineas, len(textos[d - 1]) // 26 + 1)
            ws.row_dimensions[r].height = max(h_c, 12.5 * lineas + 5)
            r += 1
    fr = r + 3
    for w in range(nsem):
        c0 = 1 + W * w
        aplicar(ws, fr, c0, st_f1)
        aplicar(ws, fr + 1, c0, st_f2)
        ws.cell(fr, c0 + 1, "Nutricionista Dietista EAS")
        ws.cell(fr, c0 + 6, "Nutricionista Dietista ICBF")
        ws.cell(fr, c0 + 12, "Fecha de aprobación:______________")
        ws.cell(fr + 1, c0 + 1, "T.P.")
        ws.cell(fr + 1, c0 + 6, "T.P.")
        ws.merge_cells(start_row=fr, start_column=c0 + 1, end_row=fr, end_column=c0 + 2)
        ws.merge_cells(start_row=fr, start_column=c0 + 6, end_row=fr, end_column=c0 + 7)
        ws.merge_cells(start_row=fr, start_column=c0 + 12, end_row=fr, end_column=c0 + 14)
    ws.print_area = "A1:%s%d" % (L(ultima_col), fr + 1)
    # la firma escaneada de la plantilla va 3 filas encima de la línea de firma (fila 41 en la plantilla)
    imgs = []
    for im in ws._images:
        w = (im.anchor._from.col) // W
        if w < nsem:
            im.anchor._from.row = fr - 4
            if hasattr(im.anchor, "to") and im.anchor.to is not None:
                im.anchor.to.row = fr - 4 + (im.anchor.to.row - 37)
            imgs.append(im)
    ws._images = imgs
    ws.col_breaks = ColBreak()  # una semana por página (de ancho)
    for w in range(1, nsem):
        ws.col_breaks.append(Break(id=W * w))
    if not filas:
        aviso("Ciclo %s: el grupo no tiene filas en la hoja Ciclo." % g["codigo"])
    wb.save(out)


# ----------------------------------------------------------------- 2. Guía de preparaciones


def generar_guia(grupos, recetas, ing, alimentos, ciclo, out):
    N = len(grupos)
    cods = [g["codigo"] for g in grupos]
    wb = openpyxl.load_workbook(F_GUIA)
    ws = wb["GUÍA DE PREPARACIONES"]
    st_tipo, st_rec = estilos(ws, 12, 1, 6), estilos(ws, 13, 1, 6)
    st_h8, st_h9 = copy.copy(ws["C8"]._style), copy.copy(ws["C9"]._style)
    h_tipo = ws.row_dimensions[12].height
    ancho = {c: ws.column_dimensions[c].width for c in "ABCDEF"}
    desagrupar(ws, lambda mg: True)
    if ws.max_column > 7:
        ws.delete_cols(8, ws.max_column - 7)
    ws.delete_rows(10, ws.max_row)
    # columnas de gramos: la plantilla trae 2 (C y D)
    if N > 2:
        ws.insert_cols(5, N - 2)
    elif N == 1:
        ws.delete_cols(4, 1)
    cT, cP = 3 + N, 4 + N  # total y procedimiento
    for i, g in enumerate(grupos):
        c = 3 + i
        ws.cell(8, c)._style = copy.copy(st_h8)
        ws.cell(9, c)._style = copy.copy(st_h9)
        ws.cell(9, c, "1\n(%s)" % g["nombre"])
        ws.column_dimensions[L(c)].width = 16
    ws.cell(8, 3, "PESO BRUTO POR CANTIDAD BENEFICIARIOS (g)")
    ws.column_dimensions["A"].width, ws.column_dimensions["B"].width = ancho["A"], ancho["B"]
    ws.column_dimensions[L(cT)].width, ws.column_dimensions[L(cP)].width = ancho["E"], ancho["F"]
    for rg in ("A5:A6", "A8:A9", "B8:B9", "%s8:%s9" % (L(cT), L(cT)), "%s8:%s9" % (L(cP), L(cP)), "A7:%s7" % L(cP)):
        ws.merge_cells(rg)
    if N > 1:
        for r in (2, 5, 6, 8):
            ws.merge_cells(start_row=r, start_column=3, end_row=r, end_column=2 + N)

    usadas, vistos = [], set()
    for f in ciclo:
        if f["grupo"] in cods and f["id"] and f["id"] not in vistos:
            vistos.add(f["id"])
            usadas.append(f["id"])
    tipo_comp = collections.defaultdict(collections.Counter)
    for r in recetas.values():
        if r["tipo"] and r["componente"]:
            tipo_comp[r["componente"]][r["tipo"]] += 1

    def tipo(r):
        return r["tipo"] or (tipo_comp[r["componente"]].most_common(1)[0][0] if tipo_comp.get(r["componente"]) else r["componente"] or "OTRAS")

    def clave(rid):
        r = recetas[rid]
        comp = r["componente"]
        return (COMPONENTES.index(comp) if comp in COMPONENTES else len(COMPONENTES), tipo(r), r["nombre"])

    usadas.sort(key=clave)
    fila, seccion = 10, None
    for rid in usadas:
        r = recetas[rid]
        sec = tipo(r)
        if sec != seccion:
            seccion = sec
            for c in range(1, cP + 1):
                ws.cell(fila, c)._style = copy.copy(st_tipo[0 if c == 1 else 1])
            ws.cell(fila, 1, sec.upper())
            ws.merge_cells(start_row=fila, start_column=1, end_row=fila, end_column=cP)
            ws.row_dimensions[fila].height = h_tipo
            fila += 1
        lista = [x for x in ing.get(rid, []) if any(x["g"].get(c, 0) for c in cods)]
        if not lista:
            aviso("Guía: la receta %s '%s' no tiene gramos para %s." % (rid, r["nombre"], ", ".join(cods)))
            continue
        ini = fila
        for x in lista:
            for c in range(1, cP + 1):
                plantilla_col = c if c <= 2 else 3 if c <= 2 + N else 5 if c == cT else 6
                ws.cell(fila, c)._style = copy.copy(st_rec[plantilla_col - 1])
            ws.cell(fila, 2, alimentos.get(x["codigo"], {}).get("nombre") or x["codigo"])
            for i, cg in enumerate(cods):
                ws.cell(fila, 3 + i, x["g"].get(cg, 0))
            ws.cell(fila, cT, "=SUM(C%d:%s%d)" % (fila, L(2 + N), fila))
            ws.cell(fila, 2).alignment = Alignment(wrap_text=True, vertical="center", horizontal="left")
            for c in range(3, cT + 1):
                ws.cell(fila, c).alignment = Alignment(vertical="center", horizontal="center")
            fila += 1
        ws.cell(ini, 1, r["nombre"]).alignment = Alignment(wrap_text=True, vertical="center")
        ws.cell(ini, cP, r["proc"]).alignment = Alignment(wrap_text=True, vertical="top")
        if fila - 1 > ini:
            ws.merge_cells(start_row=ini, start_column=1, end_row=fila - 1, end_column=1)
            ws.merge_cells(start_row=ini, start_column=cP, end_row=fila - 1, end_column=cP)
        proc = str(r["proc"] or "")
        lin = max(sum(len(p) // 36 + 1 for p in proc.split("\n")) if proc else 1, len(r["nombre"]) // 22 + 1)
        alto = max(15.0, 12.75 * lin / (fila - ini) + 2)
        for rr in range(ini, fila):
            ws.row_dimensions[rr].height = min(alto, 409)
    ws.print_area = "A1:%s%d" % (L(cP), fila)
    wb.save(out)


# ----------------------------------------------------------------- 3. Documento de formulación

COLS_NUT = [("G", 6), ("H", 8), ("I", 9), ("J", 10), ("K", 28), ("M", 14), ("O", 15), ("Q", 19), ("S", 16)]
PARES = ["K", "M", "O", "Q", "S"]
SIG = {"K": "L", "M": "N", "O": "P", "Q": "R", "S": "T"}
REC_MINUTA = {"G": 14, "H": 15, "I": 18, "J": 21, "K": 24, "M": 25, "O": 26, "Q": 27, "S": 28}
REC_RIEN = {"G": 2, "H": 3, "I": 5, "J": 7}
REC_RIEN_MICRO = {"K": 9, "M": 10, "O": 11, "Q": 12, "S": 13}
REC_UL = {"K": 29, "M": 30, "O": 31, "Q": 32, "S": 33}
COLS_TCAC = [6, 8, 9, 10, 28, 14, 15, 19, 16]  # mismo orden que maestro.NUTRIENTES


def preparar_libro_formulacion(wb, alimentos, recs):
    for n in list(wb.defined_names.keys()):
        t = wb.defined_names[n].attr_text or ""
        if "[" in t or "#REF" in t:
            del wb.defined_names[n]
    # nota: las partes de vínculos externos se conservan; quitarlas deja el libro ilegible para Excel
    # Recomendaciones: añadir grupos del maestro que no estén en la hoja del libro
    wr = wb["Recomendaciones"]
    existentes = {limpiar(wr.cell(r, 1).value) for r in range(1, wr.max_row + 1)}
    ultima = max(r for r in range(1, wr.max_row + 1) if wr.cell(r, 1).value is not None)
    nuevos = 0
    for d in recs:
        if d["grupo"] in existentes:
            continue
        ultima += 1
        nuevos += 1
        wr.cell(ultima, 1, d["grupo"])
        for col, k in zip([2, 3, 5, 7, 9, 10, 11, 12, 13], [k for k, _ in mae.NUTRIENTES]):
            wr.cell(ultima, col, d["rien_" + k])
        for col, k in zip([14, 15, 18, 21, 24, 25, 26, 27, 28], [k for k, _ in mae.NUTRIENTES]):
            wr.cell(ultima, col, d["min_" + k])
        for col, k in zip([29, 30, 31, 32, 33], mae.UL_NUT):
            wr.cell(ultima, col, d["ul_" + k])
    wb.defined_names["Recomnutrientes"] = DefinedName("Recomnutrientes", attr_text="Recomendaciones!$A$2:$AG$%d" % max(44, ultima))
    if nuevos:
        aviso("Formulación: se agregaron %d grupos nuevos a la hoja Recomendaciones del libro." % nuevos)
    # alimentos nuevos del maestro
    tc = wb["Tabla de composicion"]
    existentes, ultima = set(), 2
    for r in range(3, tc.max_row + 1):
        v = tc.cell(r, 1).value
        if v is not None and str(v).strip():
            existentes.add(str(v).strip().upper())
            ultima = r
    nuevos = 0
    for cod, a in alimentos.items():
        if cod in existentes:
            continue
        ultima += 1
        nuevos += 1
        tc.cell(ultima, 1, codigo_excel(cod))
        tc.cell(ultima, 2, a["nombre"])
        tc.cell(ultima, 4, a["pct"] if a["pct"] is not None else 100)
        for v, c in zip(a["nut"], COLS_TCAC):
            tc.cell(ultima, c, v)
    wb.defined_names["FORMATOICBF"] = DefinedName("FORMATOICBF", attr_text="'Tabla de composicion'!$A$2:$AI$%d" % max(1688, ultima))
    if nuevos:
        aviso("Formulación: se agregaron %d alimentos nuevos del maestro a la Tabla de composición." % nuevos)


def generar_formulacion(g, recetas, ing, alimentos, ciclo, recs, out):
    cod = g["codigo"]
    wb = openpyxl.load_workbook(PLANTILLA_FORM)
    preparar_libro_formulacion(wb, alimentos, recs)
    if g["etiqueta"] not in {d["grupo"] for d in recs}:
        aviso("Formulación %s: la etiqueta '%s' no está en Recomendaciones; las metas saldrán con error." % (cod, g["etiqueta"]))
    hojas = {}
    for sn in wb.sheetnames:
        mm = re.search(r"D[ií]a\s*(\d+)", sn)
        if mm:
            hojas[int(mm.group(1))] = wb[sn]
    plantilla = hojas[1]
    NC = 23
    st_ing = estilos(plantilla, 13, 1, NC)
    st_tot = [estilos(plantilla, r, 1, NC) for r in range(44, 49)]
    st_fir = [estilos(plantilla, r, 1, NC) for r in (54, 55)]
    alto_tot = [plantilla.row_dimensions[r].height for r in range(44, 49)]
    alto_ing = plantilla.row_dimensions[13].height
    for n in sorted(hojas):
        if n > g["dias"]:
            wb.remove(hojas.pop(n))
    for n in range(1, g["dias"] + 1):
        if n not in hojas:
            hojas[n] = wb.copy_worksheet(plantilla)
    for n in range(1, g["dias"] + 1):
        ws = hojas[n]
        ws.title = "Día %d" % n
        ws["U5"] = g["etiqueta"]
        ws["B7"] = "ANÁLISIS CONTENIDO NUTRICIONAL — %s" % g["nombre"].upper()
        ws["A8"] = "MENÚ Nº %d" % n
        desagrupar(ws, lambda mg: mg.max_row >= 12)
        for r in range(12, max(ws.max_row, 80) + 1):
            for c in range(1, NC + 1):
                cell = ws.cell(r, c)
                cell.value = None
                cell.style = "Normal"
            if r in ws.row_dimensions:
                ws.row_dimensions[r].height = None

        filas = [f for f in ciclo if f["grupo"] == cod and f["dia"] == n and f["id"]]
        r = 12
        bloques = []
        for t in TIEMPOS:
            ft = [f for f in filas if f["tiempo"] == t]
            if not ft:
                continue
            ini_t = r
            for f in ft:
                lista = [x for x in ing.get(f["id"], []) if x["g"].get(cod, 0) > 0]
                if not lista:
                    aviso("Formulación %s día %d: '%s' no tiene gramos para este grupo; se omitió." % (cod, n, f["texto"]))
                    continue
                ini_p = r
                for x in lista:
                    aplicar(ws, r, 1, st_ing)
                    ws.row_dimensions[r].height = alto_ing
                    ws.cell(r, 3, codigo_excel(x["codigo"]))
                    ws.cell(r, 4, "=+VLOOKUP($C%d,FORMATOICBF,2,FALSE)" % r)
                    ws.cell(r, 5, x["g"][cod])
                    ws.cell(r, 6, "=+VLOOKUP($C%d,FORMATOICBF,4,FALSE)*E%d/100" % (r, r))
                    for col, k in COLS_NUT:
                        ws["%s%d" % (col, r)] = "=+VLOOKUP($C%d,FORMATOICBF,%d,FALSE)*$F%d/100" % (r, k, r)
                    a = alimentos.get(x["codigo"], {})
                    ws.cell(r, 21, a.get("unidad"))
                    ws.cell(r, 22, a.get("precio"))
                    ws.cell(r, 23, "=IFERROR(E%d*V%d/U%d,0)" % (r, r, r))
                    for c in PARES:
                        ws.merge_cells("%s%d:%s%d" % (c, r, SIG[c], r))
                    r += 1
                ws.cell(ini_p, 2, f["texto"]).alignment = Alignment(wrap_text=True, vertical="center")
                if r - 1 > ini_p:
                    ws.merge_cells(start_row=ini_p, start_column=2, end_row=r - 1, end_column=2)
            if r > ini_t:
                bloques.append((t, ini_t, r - 1))
        for t, a_, b_ in bloques:
            ws.cell(a_, 1, NOMBRE_TIEMPO_DIA.get(t, t)).alignment = Alignment(wrap_text=True, vertical="center", horizontal="center")
            if b_ > a_:
                ws.merge_cells(start_row=a_, start_column=1, end_row=b_, end_column=1)
        ult = max(r - 1, 12)
        t = r + 1
        for i in range(5):
            aplicar(ws, t + i, 1, st_tot[i])
            ws.row_dimensions[t + i].height = alto_tot[i]
        ws.cell(t, 2, "APORTE TOTAL DEL DÍA")
        ws.cell(t + 1, 2, "APORTE DE LA MINUTA PATRON")
        ws.cell(t + 2, 2, "RIEN PARA EL GRUPO DE EDAD")
        ws.cell(t + 4, 2, "% CUBRIMIENTO DEL DÍA")
        for col, _ in COLS_NUT:
            ws["%s%d" % (col, t)] = "=SUM(%s12:%s%d)" % (col, col, ult)
            ws["%s%d" % (col, t + 1)] = "=+VLOOKUP($U$5,Recomnutrientes,%d,FALSE)" % REC_MINUTA[col]
            ws["%s%d" % (col, t + 4)] = "=IFERROR(%s%d/%s%d,0)" % (col, t, col, t + 1)
            ws["%s%d" % (col, t + 4)].number_format = "0%"
        for col, k in REC_RIEN.items():
            ws["%s%d" % (col, t + 2)] = "=+VLOOKUP($U$5,Recomnutrientes,%d,FALSE)" % k
            ws.merge_cells("%s%d:%s%d" % (col, t + 2, col, t + 3))
        for col in PARES:
            ws["%s%d" % (col, t + 2)] = "UL="
            ws["%s%d" % (SIG[col], t + 2)] = '=IFERROR(+VLOOKUP($U$5,Recomnutrientes,%d,FALSE),"")' % REC_UL[col]
            ws["%s%d" % (col, t + 3)] = "=+VLOOKUP($U$5,Recomnutrientes,%d,FALSE)" % REC_RIEN_MICRO[col]
            for rr in (t, t + 1, t + 3, t + 4):
                ws.merge_cells("%s%d:%s%d" % (col, rr, SIG[col], rr))
        for rr in (t, t + 1, t + 4):
            ws.merge_cells("B%d:F%d" % (rr, rr))
        ws.merge_cells("B%d:F%d" % (t + 2, t + 3))
        ws.cell(t, 21, "COSTO TOTAL $")
        ws.merge_cells("U%d:V%d" % (t, t + 4))
        ws.cell(t, 23, "=SUM(W12:W%d)" % ult)
        ws.merge_cells("W%d:W%d" % (t, t + 4))
        fz = t + 10
        aplicar(ws, fz, 1, st_fir[0])
        aplicar(ws, fz + 1, 1, st_fir[1])
        ws.cell(fz, 1, "Nutricionista Dietista EAS")
        ws.cell(fz, 5, "Nutricionista Dietista ICBF")
        ws.cell(fz, 19, "Fecha de aprobación:______________")
        ws.cell(fz + 1, 1, "T.P.")
        ws.cell(fz + 1, 5, "T.P.")
        ws.merge_cells("A%d:B%d" % (fz, fz))
        ws.merge_cells("E%d:H%d" % (fz, fz))
        ws.merge_cells("S%d:V%d" % (fz, fz))
        ws.print_area = "A1:W%d" % (fz + 1)
        if not filas:
            aviso("Formulación %s: el día %d no tiene platos con receta." % (cod, n))
    wb.save(out)


# ----------------------------------------------------------------- principal


def seleccionar(m, pedidos):
    grupos = m["grupos"]
    if pedidos:
        sel = [g for g in grupos if g["codigo"] in pedidos]
        faltan = set(pedidos) - {g["codigo"] for g in sel}
        if faltan:
            raise SystemExit("Grupos no encontrados en la hoja Grupos: %s" % ", ".join(sorted(faltan)))
        return sel
    return [g for g in grupos if g["activo"]]


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--grupo", action="append", help="código del grupo (se puede repetir); por defecto todos los activos")
    ap.add_argument("--maestro", default=str(mae.MAESTRO))
    ap.add_argument("--salida", default=str(SALIDA))
    a = ap.parse_args(argv)
    sal = Path(a.salida)
    sal.mkdir(exist_ok=True)
    m = mae.leer_maestro(a.maestro)
    if m["version"] != 2:
        raise SystemExit("El maestro es v1: ejecute primero scripts/reconstruir_maestro.py")
    for av in m.get("avisos", []):
        aviso(av)
    grupos = seleccionar(m, a.grupo)
    recetas, ing, ciclo = preparar(m)
    archivos = []
    for g in grupos:
        out = salida_ciclo(g, sal)
        generar_ciclo(g, ciclo, out)
        archivos.append(out)
        out = salida_form(g, sal)
        generar_formulacion(g, recetas, ing, m["alimentos"], ciclo, m["recs"], out)
        archivos.append(out)
    out = salida_guia(grupos, sal)
    generar_guia(grupos, recetas, ing, m["alimentos"], ciclo, out)
    archivos.append(out)
    print(json.dumps({"grupos": [g["codigo"] for g in grupos], "archivos": [str(p) for p in archivos], "avisos": avisos}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
