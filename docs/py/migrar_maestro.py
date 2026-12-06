"""
Migración de la documentación ICBF (6-8 y 9-11 meses) a un único libro maestro.

Lee (sin modificar) los archivos de 'Documentacion inicial/':
  - Documentos de formulación 6-8 y 9-11 (hojas Día N, Tabla de composición, Recomendaciones)
  - Ciclos de menús 6-8 y 9-11
  - Guía de preparaciones 6-11

Escribe 'Maestro_Plan_Alimentacion.xlsx' con:
  LEEME, Ciclo, Recetas, Receta_Ingredientes, Alimentos, Recomendaciones,
  Resumen_Dias, Diferencias

Uso:  python scripts/migrar_maestro.py
"""
import collections
import difflib
import json
import re
import sys
import unicodedata
import warnings
from pathlib import Path

import openpyxl
from openpyxl.formatting.rule import CellIsRule, FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

warnings.filterwarnings("ignore")

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "Documentacion inicial"
OUT = ROOT / "Maestro_Plan_Alimentacion.xlsx"

F_FORM = {
    "6-8": SRC / "10. Documento formulación de minutas ICBF (2) 6 - 8 meses.xlsx",
    "9-11": SRC / "10. Documento formulación de minutas ICBF (2) 9-11 meses.xlsx",
}
F_CICLO = {
    "6-8": SRC / "f2.g36.pp_formato_ciclo_de_menus_v1_0 6 a 8 meses.xlsx",
    "9-11": SRC / "Ciclo_de_Menus_9_a_11_meses_ICBF_Armonizado_Final.xlsx",
}
F_GUIA = SRC / "_formato_guia_de_preparaciones_v1 6 A 11 MESES.xlsx"

GRUPOS = ["6-8", "9-11"]
GRUPO_ETIQUETA = {  # texto de la celda U5 / columna A de Recomendaciones
    "6-8": "6 - 8 meses protección sin bienestarina",
    "9-11": "9 - 11 meses protección sin bienestarina",
}
GRUPO_CICLO = {"6-8": "6 a 8 meses", "9-11": "9 a 11 meses"}

# Nutrientes: (clave, encabezado, columna 1-based en la TCAC (A:AI))
NUTRIENTES = [
    ("kcal", "Calorías (kcal)", 6),
    ("prot", "Proteína (g)", 8),
    ("grasa", "Grasa (g)", 9),
    ("cho", "Carbohidratos (g)", 10),
    ("vita", "Vitamina A (ER)", 28),
    ("ca", "Calcio (mg)", 14),
    ("fe", "Hierro (mg)", 15),
    ("zn", "Zinc (mg)", 19),
    ("na", "Sodio (mg)", 16),
]
# columnas (letras) de la hoja Recomendaciones original para cada nutriente
REC_MINUTA = {"kcal": "N", "prot": "O", "grasa": "R", "cho": "U", "vita": "X", "ca": "Y", "fe": "Z", "zn": "AA", "na": "AB"}
REC_RIEN = {"kcal": "B", "prot": "C", "grasa": "E", "cho": "G", "vita": "I", "ca": "J", "fe": "K", "zn": "L", "na": "M"}
REC_UL = {"vita": "AC", "ca": "AD", "fe": "AE", "zn": "AF", "na": "AG"}

TIEMPOS = ["DESAYUNO", "REFRIGERIO AM", "ALMUERZO", "REFRIGERIO PM", "CENA"]

# ----------------------------------------------------------------- utilidades


def limpiar(s):
    if s is None:
        return ""
    s = str(s).replace("\t", " ").replace("\n", " ")
    return re.sub(r"\s+", " ", s).strip()


def norm(s):
    """Clave de comparación: sin tildes, minúsculas, espacios simples."""
    s = limpiar(s).lower()
    s = "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")
    return s


def codigo(c):
    if c is None:
        return ""
    if isinstance(c, float) and c.is_integer():
        c = int(c)
    return str(c).strip().upper()


def tiempo_std(t):
    t = norm(t)
    if not t:
        return None
    if "desayuno" in t:
        return "DESAYUNO"
    if "nocturno" in t:
        return "REFRIGERIO NOCTURNO"
    if "manana" in t or t.endswith(" am"):
        return "REFRIGERIO AM"
    if "almuerzo" in t:
        return "ALMUERZO"
    if "tarde" in t or t.endswith(" pm"):
        return "REFRIGERIO PM"
    if "cena" in t or "comida" in t:
        return "CENA"
    return None


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


# ----------------------------------------------------------------- lectura


def leer_tcac():
    wb = openpyxl.load_workbook(F_FORM["6-8"], data_only=True, read_only=True)
    ws = wb["Tabla de composicion"]
    alimentos = collections.OrderedDict()
    for row in ws.iter_rows(min_row=3, max_col=35, values_only=True):
        cod = codigo(row[0])
        if not cod or cod in alimentos:
            continue
        a = {"codigo": cod, "nombre": limpiar(row[1]), "pct": num(row[3])}
        for k, _, col in NUTRIENTES:
            a[k] = num(row[col - 1]) or 0.0
        a["unidad"] = num(row[32])
        a["precio"] = num(row[33])
        alimentos[cod] = a
    return alimentos


def leer_recomendaciones():
    wb = openpyxl.load_workbook(F_FORM["6-8"], data_only=True, read_only=True)
    ws = wb["Recomendaciones"]
    out = []
    from openpyxl.utils import column_index_from_string as ci

    for row in ws.iter_rows(min_row=3, max_row=60, max_col=33, values_only=True):
        if not row[0]:
            continue
        r = {"grupo": limpiar(row[0])}
        for k, _, _ in NUTRIENTES:
            r["min_" + k] = num(row[ci(REC_MINUTA[k]) - 1])
            r["rien_" + k] = num(row[ci(REC_RIEN[k]) - 1])
            r["ul_" + k] = num(row[ci(REC_UL[k]) - 1]) if k in REC_UL else None
        out.append(r)
    return out


def leer_dias(grupo):
    """Devuelve {dia: {'preps': [ {tiempo, nombre, ingredientes:[(cod,nombre,g)]} ], 'total': {...}}}"""
    wb = openpyxl.load_workbook(F_FORM[grupo], data_only=True, read_only=True)
    dias = {}
    for sn in wb.sheetnames:
        m = re.search(r"D[ií]a\s*(\d+)", sn)
        if not m:
            continue
        n = int(m.group(1))
        ws = wb[sn]
        preps, tiempo, actual, total = [], None, None, None
        for i, row in enumerate(ws.iter_rows(min_row=12, max_row=120, max_col=23, values_only=True)):
            a, b, c = row[0], row[1], row[2]
            if b and "APORTE TOTAL" in str(b).upper():
                total = {k: num(row[6 + j]) for j, (k, _, _) in enumerate([])}
                # columnas G..S intercaladas: G,H,I,J,K,M,O,Q,S
                idx = [6, 7, 8, 9, 10, 12, 14, 16, 18]
                total = {k: num(row[idx[j]]) or 0.0 for j, (k, _, _) in enumerate(NUTRIENTES)}
                break
            t = tiempo_std(a)
            if t:
                tiempo = t
            if limpiar(b):
                actual = {"tiempo": tiempo, "nombre": limpiar(b), "ingredientes": [], "fila": 12 + i}
                preps.append(actual)
            if c is not None and actual is not None:
                g = num(row[4])
                actual["ingredientes"].append((codigo(c), limpiar(row[3]), g if g is not None else 0.0))
        dias[n] = {"preps": preps, "total": total, "hoja": sn}
    return dias


def leer_ciclo(grupo):
    """Devuelve lista de filas: (semana, dia_semana, dia, tiempo, orden, componente, texto)."""
    wb = openpyxl.load_workbook(F_CICLO[grupo], data_only=True)
    ws = wb["CICLO DE MENUS"]
    filas = []
    for col in range(1, ws.max_column + 1):
        v = ws.cell(7, col).value
        if not (isinstance(v, str) and "SEMANA" in v.upper()):
            continue
        cab = ws.cell(5, col + 8).value or ""
        if GRUPO_CICLO[grupo] not in norm(cab):
            continue
        semana = int(re.search(r"(\d+)", v).group(1))
        # columnas de días en fila 8
        dcols = []
        for c2 in range(col + 1, col + 15):
            h = ws.cell(8, c2).value
            if isinstance(h, str) and "DÍA" in h.upper():
                dcols.append((int(re.search(r"(\d+)", h).group(1)), c2))
        tiempo, orden = None, 0
        for r in range(9, 40):
            lab = limpiar(ws.cell(r, col).value)
            if not lab:
                continue
            t = tiempo_std(lab)
            if t and lab.upper() == lab and not any(ws.cell(r, c2).value for _, c2 in dcols):
                tiempo, orden = t, 0
                continue
            if tiempo is None:
                continue
            orden += 1
            for dnum, c2 in dcols:
                # las semanas 2-4 pueden numerar los días 1-7 o 8-28
                dia = dnum if dnum > 7 else (semana - 1) * 7 + dnum
                dsem = (dia - 1) % 7 + 1
                txt = limpiar(ws.cell(r, c2).value)
                if not txt and norm(lab) == "agua":
                    txt = limpiar(ws.cell(r, dcols[0][1]).value)  # celda combinada
                if not txt:
                    continue
                filas.append(
                    {
                        "semana": semana,
                        "dsem": dsem,
                        "dia": dia,
                        "tiempo": tiempo,
                        "orden": orden,
                        "componente": lab.upper(),
                        "texto": txt,
                    }
                )
    return filas


def leer_guia(nombre_a_codigo):
    wb = openpyxl.load_workbook(F_GUIA, data_only=True, read_only=True)
    ws = wb["GUÍA DE PREPARACIONES"]
    recetas, tipo, actual = collections.OrderedDict(), None, None
    for row in ws.iter_rows(min_row=10, max_col=6, values_only=True):
        a, b = limpiar(row[0]), limpiar(row[1])
        if a and not b:
            tipo, actual = a, None
            continue
        if a:
            actual = {"nombre": a, "tipo": tipo, "proc": limpiar(row[5]), "ing": []}
            recetas.setdefault(norm(a), actual)
        if b and actual is not None:
            actual["ing"].append(
                {
                    "nombre": b,
                    "codigo": nombre_a_codigo.get(norm(b), ""),
                    "g": {"6-8": num(row[2]) or 0.0, "9-11": num(row[3]) or 0.0},
                }
            )
            if not actual["proc"] and limpiar(row[5]):
                actual["proc"] = limpiar(row[5])
    return recetas


# ----------------------------------------------------------------- modelo


def construir():
    alimentos = leer_tcac()
    nombre_a_codigo = {}
    for a in alimentos.values():
        nombre_a_codigo.setdefault(norm(a["nombre"]), a["codigo"])
    recs = leer_recomendaciones()
    dias = {g: leer_dias(g) for g in GRUPOS}
    ciclos = {g: leer_ciclo(g) for g in GRUPOS}
    guia = leer_guia(nombre_a_codigo)
    difs = []

    def dif(tipo, grupo, dia, detalle):
        difs.append({"tipo": tipo, "grupo": grupo, "dia": dia, "detalle": detalle})

    # 0) Pesos netos digitados a mano (sin fórmula) en las hojas Día
    for g in GRUPOS:
        wbf = openpyxl.load_workbook(F_FORM[g])
        for sn in wbf.sheetnames:
            mm = re.search(r"D[ií]a\s*(\d+)", sn)
            if not mm:
                continue
            ws = wbf[sn]
            for r in range(13, 120):
                c, fv, bruto = ws.cell(r, 3).value, ws.cell(r, 6).value, num(ws.cell(r, 5).value)
                if c is None or (isinstance(fv, str) and fv.startswith("=")):
                    continue
                a = alimentos.get(codigo(c), {})
                esperado = (bruto or 0) * (a.get("pct") or 100) / 100
                if fv is not None and abs((num(fv) or 0) - esperado) > 0.01:
                    dif(
                        "Peso neto digitado a mano (error en el original)",
                        g,
                        int(mm.group(1)),
                        "Hoja '%s' celda F%d: peso neto = %s g digitado, pero debería ser %s g (bruto %s g × %s %% comestible) para %s. El maestro usa el valor calculado."
                        % (sn, r, fmt(num(fv) or 0), fmt(esperado), fmt(bruto or 0), fmt(a.get("pct") or 100), a.get("nombre", c)),
                    )

    # 1) Recetas a partir de las hojas Día (fuente de los códigos y gramos reales)
    #    clave = nombre normalizado; variantes = composiciones distintas por grupo
    comp = collections.defaultdict(lambda: {g: collections.OrderedDict() for g in GRUPOS})
    nombre_vis = {}
    for g in GRUPOS:
        for n, d in sorted(dias[g].items()):
            for p in d["preps"]:
                k = norm(p["nombre"])
                nombre_vis.setdefault(k, p["nombre"])
                firma = tuple((c, round(gr, 4)) for c, _, gr in p["ingredientes"])
                comp[k][g].setdefault(firma, []).append(n)

    recetas = []  # dicts: id, nombre, clave, var, firmas{g: firma or None}
    idx_receta = {}  # (clave, grupo, firma) -> id
    contador = 0
    for k in sorted(comp, key=lambda x: nombre_vis[x]):
        nvar = max(len(comp[k][g]) for g in GRUPOS)
        variantes = {g: sorted(comp[k][g].items(), key=lambda kv: -len(kv[1])) for g in GRUPOS}
        for v in range(nvar):
            contador += 1
            rid = "R%03d" % contador
            nombre = nombre_vis[k] + ("" if v == 0 else " (variante %d)" % (v + 1))
            firmas = {}
            for g in GRUPOS:
                if v < len(variantes[g]):
                    firma, dias_uso = variantes[g][v]
                    firmas[g] = firma
                    idx_receta[(k, g, firma)] = rid
                    if v > 0:
                        dif(
                            "Receta con gramos distintos según el día",
                            g,
                            ", ".join(map(str, dias_uso)),
                            "'%s': se creó %s (%s). La versión más usada está en los días %s."
                            % (nombre_vis[k], nombre, rid, ", ".join(map(str, variantes[g][0][1]))),
                        )
                else:
                    firmas[g] = None
            recetas.append({"id": rid, "nombre": nombre, "clave": k, "var": v, "firmas": firmas})

    # ingredientes de cada receta: unión alineada por (código, ocurrencia)
    rec_ing = []
    for r in recetas:
        filas = collections.OrderedDict()
        for g in GRUPOS:
            f = r["firmas"][g]
            if not f:
                continue
            occ = collections.Counter()
            for c, gr in f:
                occ[c] += 1
                key = (c, occ[c])
                filas.setdefault(key, {"codigo": c, "g": {x: 0.0 for x in GRUPOS}})
                filas[key]["g"][g] = gr
        for orden, ((c, _), fr) in enumerate(filas.items(), 1):
            if c not in alimentos:
                dif("Código TCAC inexistente", "", "", "%s usa el código '%s', que no está en la TCAC." % (r["nombre"], c))
            rec_ing.append({"id": r["id"], "orden": orden, "codigo": c, "g": fr["g"]})

    # 2) Guía: procedimiento, tipo y comparación de gramos
    usadas_guia = set()
    for r in recetas:
        gk = r["clave"]
        cand = guia.get(gk)
        if cand is None:
            m = difflib.get_close_matches(gk, list(guia.keys()), n=1, cutoff=0.88)
            if m:
                cand = guia[m[0]]
                if r["var"] == 0:
                    dif("Nombre distinto entre Guía y hoja Día", "", "", "Día: '%s'  ↔  Guía: '%s'" % (r["nombre"], cand["nombre"]))
        r["tipo"] = cand["tipo"] if cand else ""
        r["proc"] = cand["proc"] if cand else ""
        if cand is None:
            if r["var"] == 0:
                dif("Receta sin ficha en la Guía", "", "", "'%s' (%s) no aparece en la Guía de preparaciones." % (r["nombre"], r["id"]))
            continue
        usadas_guia.add(norm(cand["nombre"]))
        if r["var"] > 0:
            continue
        mis = [x for x in rec_ing if x["id"] == r["id"]]
        for g in GRUPOS:
            if not r["firmas"][g]:
                continue
            gd = collections.defaultdict(float)
            for x in mis:
                gd[x["codigo"]] += x["g"][g]
            gg = collections.defaultdict(float)
            sin_cod = []
            for ing in cand["ing"]:
                if ing["codigo"]:
                    gg[ing["codigo"]] += ing["g"][g]
                elif ing["g"][g]:
                    sin_cod.append(ing["nombre"])
            if not any(gg.values()) and not sin_cod:
                dif("Guía sin gramos para el grupo", g, "", "'%s' se usa en %s meses pero en la Guía tiene 0 g para ese grupo." % (r["nombre"], g))
                continue
            difs_g = []
            for c in sorted(set(gd) | set(gg)):
                if abs(gd.get(c, 0) - gg.get(c, 0)) > 0.01 and (c in gd or gg.get(c, 0) > 0):
                    nom = alimentos.get(c, {}).get("nombre", c)
                    difs_g.append("%s: Día %s g / Guía %s g" % (nom, fmt(gd.get(c, 0)), fmt(gg.get(c, 0))))
            for s in sin_cod:
                difs_g.append("'%s' (Guía) sin código TCAC equivalente" % s)
            if difs_g:
                dif("Gramos distintos entre Guía y hoja Día", g, "", "'%s': %s" % (r["nombre"], "; ".join(difs_g)))
    for k, cand in guia.items():
        if k not in usadas_guia and not any(x["clave"] == k for x in recetas):
            recetas.append({"id": None, "nombre": cand["nombre"], "clave": k, "var": 0, "firmas": {g: None for g in GRUPOS}, "tipo": cand["tipo"], "proc": cand["proc"], "solo_guia": cand})

    # recetas que sólo existen en la Guía: se agregan con sus ingredientes codificados
    for r in recetas:
        if r["id"] is None:
            contador += 1
            r["id"] = "R%03d" % contador
            for orden, ing in enumerate(r["solo_guia"]["ing"], 1):
                if not ing["codigo"]:
                    dif("Ingrediente de la Guía sin código TCAC", "", "", "'%s' en '%s' (%s): asigne el código manualmente." % (ing["nombre"], r["nombre"], r["id"]))
                rec_ing.append({"id": r["id"], "orden": orden, "codigo": ing["codigo"], "g": dict(ing["g"])})

    # 3) Ciclo: une cada celda del ciclo con la preparación de la hoja Día N
    ciclo = []
    estandar = {"LÁCTEO", "PROTEINA", "CEREAL O DERIVADO", "FRUTA", "VERDURAS", "TÚBERCULOS O RAÍCES O PLÁTANOS", "CARNES", "LEGUMINOSAS", "AGUA"}
    for g in GRUPOS:
        raros = collections.defaultdict(set)
        for f in ciclos[g]:
            if f["componente"] not in estandar:
                raros[(f["componente"], f["tiempo"])].add(f["semana"])
        for (comp_r, t), sems in raros.items():
            dif("Componente no estándar en el Ciclo", g, "", "El rótulo '%s' (%s, semana %s) no es un componente de la minuta patrón; revise si corresponde a otro (p. ej. CEREAL O DERIVADO)." % (comp_r, t, ", ".join(map(str, sorted(sems)))))
        por_dia = collections.defaultdict(list)
        for f in ciclos[g]:
            por_dia[f["dia"]].append(f)
        for n in sorted(set(por_dia) | set(dias[g])):
            preps = list(dias[g].get(n, {"preps": []})["preps"])
            libres = list(range(len(preps)))
            filas_dia = sorted(por_dia.get(n, []), key=lambda f: (TIEMPOS.index(f["tiempo"]) if f["tiempo"] in TIEMPOS else 9, f["orden"]))
            for f in filas_dia:
                txt = f["texto"]
                rid, nota = "", ""
                es_libre = norm(txt).startswith("en la crema") or re.match(r"^agua\b(?!cate)", norm(txt)) is not None
                if not es_libre:
                    cands = [i for i in libres if preps[i]["tiempo"] == f["tiempo"]] or libres
                    mejor, score = None, 0
                    for i in cands:
                        s = difflib.SequenceMatcher(None, norm(txt), norm(preps[i]["nombre"])).ratio()
                        if s > score:
                            mejor, score = i, s
                    if mejor is not None and score >= 0.6:
                        p = preps[mejor]
                        libres.remove(mejor)
                        firma = tuple((c, round(gr, 4)) for c, _, gr in p["ingredientes"])
                        rid = idx_receta[(norm(p["nombre"]), g, firma)]
                        if norm(p["nombre"]) != norm(txt):
                            nota = "En la hoja Día se llama '%s'" % p["nombre"]
                            dif("Nombre distinto entre Ciclo y hoja Día", g, n, "Ciclo: '%s'  ↔  Día: '%s'" % (txt, p["nombre"]))
                    else:
                        nota = "Sin análisis en la hoja Día %d" % n
                        dif("Plato del ciclo sin análisis nutricional", g, n, "'%s' (%s, %s) no se encontró en la hoja Día %d." % (txt, f["tiempo"], f["componente"], n))
                ciclo.append(dict(f, grupo=g, id=rid, libre="" if rid else txt, nota=nota))
            for i in libres:
                p = preps[i]
                firma = tuple((c, round(gr, 4)) for c, _, gr in p["ingredientes"])
                rid = idx_receta[(norm(p["nombre"]), g, firma)]
                dif("Preparación analizada que no está en el ciclo", g, n, "'%s' (%s) está en la hoja Día %d pero no en el Ciclo de menús; se agregó al ciclo." % (p["nombre"], p["tiempo"], n))
                ciclo.append({"grupo": g, "semana": (n - 1) // 7 + 1, "dsem": (n - 1) % 7 + 1, "dia": n, "tiempo": p["tiempo"], "orden": 99, "componente": "(sin componente)", "texto": p["nombre"], "id": rid, "libre": "", "nota": "Agregado desde la hoja Día"})

    # componente principal de cada receta
    compo = collections.defaultdict(collections.Counter)
    tiempos_r = collections.defaultdict(set)
    for f in ciclo:
        if f["id"]:
            compo[f["id"]][f["componente"]] += 1
            tiempos_r[f["id"]].add(f["tiempo"])
    for r in recetas:
        c = compo.get(r["id"])
        c = collections.Counter({k: v for k, v in (c or {}).items() if not k.startswith("(")})
        r["componente"] = c.most_common(1)[0][0] if c else ""
    # recetas sin componente: heredar de otra variante del mismo plato, o deducir por el tipo de la Guía
    por_clave = {}
    for r in recetas:
        if r["componente"]:
            por_clave.setdefault(r["clave"], r["componente"])
    for r in recetas:
        if not r["componente"]:
            t = norm(r.get("tipo", ""))
            r["componente"] = por_clave.get(r["clave"]) or next(
                (comp for pal, comp in (("cereal", "CEREAL O DERIVADO"), ("fruta", "FRUTA"), ("proteina", "PROTEINA"), ("verdura", "VERDURAS"), ("carne", "CARNES"), ("tuberculo", "TÚBERCULOS O RAÍCES O PLÁTANOS"), ("leguminosa", "LEGUMINOSAS"), ("lacteo", "LÁCTEO")) if pal in t),
                "",
            )
    comp_id = {r["id"]: r["componente"] for r in recetas}
    for f in ciclo:
        if f["componente"] == "(sin componente)" and comp_id.get(f["id"]):
            f["componente"] = comp_id[f["id"]]
            f["nota"] += " (componente asignado: %s)" % comp_id[f["id"]]

    ciclo.sort(key=lambda f: (GRUPOS.index(f["grupo"]), f["dia"], TIEMPOS.index(f["tiempo"]) if f["tiempo"] in TIEMPOS else 9, f["orden"]))
    recetas.sort(key=lambda r: r["id"])
    return {
        "alimentos": alimentos,
        "recs": recs,
        "dias": dias,
        "recetas": recetas,
        "rec_ing": rec_ing,
        "ciclo": ciclo,
        "difs": difs,
    }


def fmt(x):
    return ("%.2f" % x).rstrip("0").rstrip(".")


# ----------------------------------------------------------------- escritura (formato v2)


def a_modelo(m):
    """Convierte el resultado de construir() al modelo del maestro v2 (scripts/maestro.py)."""
    import maestro

    claves = [k for k, _, _ in NUTRIENTES]
    return {
        "grupos": [{"codigo": g, "nombre": GRUPO_CICLO[g], "etiqueta": GRUPO_ETIQUETA[g], "dias": 28, "activo": True} for g in GRUPOS],
        "alimentos": collections.OrderedDict(
            (c, {"nombre": a["nombre"], "pct": a["pct"], "nut": [a[k] for k in claves], "unidad": a["unidad"], "precio": a["precio"]}) for c, a in m["alimentos"].items()
        ),
        "recetas": [{"id": r["id"], "nombre": r["nombre"], "componente": r.get("componente", ""), "tipo": r.get("tipo", ""), "proc": r.get("proc", "")} for r in m["recetas"]],
        "ingredientes": [{"id": x["id"], "orden": x["orden"], "codigo": x["codigo"], "g": dict(x["g"])} for x in m["rec_ing"]],
        "ciclo": [{k: f[k] for k in ("grupo", "dia", "tiempo", "orden", "componente", "id", "libre", "nota")} for f in m["ciclo"]],
        "recs": m["recs"],
        "difs": [dict(d, revisado="") for d in m["difs"]],
        "referencia": {(g, d): v["total"]["kcal"] for g in GRUPOS for d, v in m["dias"][g].items() if v.get("total")},
    }


def escribir(m):
    import maestro

    if OUT.exists():
        print("Respaldo del maestro anterior:", maestro.respaldar(OUT))
    return maestro.escribir_maestro(a_modelo(m), OUT)


def main():
    m = construir()
    out = escribir(m)
    resumen = collections.Counter(d["tipo"] for d in m["difs"])
    print(json.dumps({"archivo": str(out), "recetas": len(m["recetas"]), "ingredientes": len(m["rec_ing"]), "ciclo": len(m["ciclo"]), "diferencias": resumen}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    sys.exit(main())
