"""
Lectura y escritura del libro maestro (versión 2: N grupos de edad).

Modelo de datos (dict):
  grupos       [{codigo, nombre, etiqueta, dias, activo}]
  alimentos    OrderedDict codigo -> {nombre, pct, nut[9], unidad, precio}
  recetas      [{id, nombre, componente, tipo, proc}]
  ingredientes [{id, orden, codigo, g: {grupo: gramos}}]
  ciclo        [{grupo, dia, tiempo, orden, componente, id, libre, nota}]
  recs         [{grupo (etiqueta), min_k, rien_k, ul_k}]
  difs         [{tipo, grupo, dia, detalle, revisado}]
  referencia   {(grupo, dia): kcal del archivo original}

leer_maestro() acepta el maestro v1 (2 grupos fijos) o v2; escribir_maestro() siempre escribe v2.
"""
import collections
import re
import shutil
import warnings
from datetime import datetime
from pathlib import Path

import openpyxl
from openpyxl.formatting.rule import CellIsRule, FormulaRule
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter as L
from openpyxl.worksheet.datavalidation import DataValidation

warnings.filterwarnings("ignore")

ROOT = Path(__file__).resolve().parent.parent
MAESTRO = ROOT / "Maestro_Plan_Alimentacion.xlsx"
RESPALDOS = ROOT / "respaldos"

NUTRIENTES = [
    ("kcal", "Calorías (kcal)"),
    ("prot", "Proteína (g)"),
    ("grasa", "Grasa (g)"),
    ("cho", "Carbohidratos (g)"),
    ("vita", "Vitamina A (ER)"),
    ("ca", "Calcio (mg)"),
    ("fe", "Hierro (mg)"),
    ("zn", "Zinc (mg)"),
    ("na", "Sodio (mg)"),
]
UL_NUT = ["vita", "ca", "fe", "zn", "na"]
TIEMPOS = ["DESAYUNO", "REFRIGERIO AM", "ALMUERZO", "REFRIGERIO PM", "CENA", "REFRIGERIO NOCTURNO"]
COMPONENTES = ["LÁCTEO", "PROTEINA", "CEREAL O DERIVADO", "FRUTA", "VERDURAS", "TÚBERCULOS O RAÍCES O PLÁTANOS", "CARNES", "LEGUMINOSAS", "GRASA", "AZÚCARES", "AGUA"]

# columnas de Receta_Ingredientes
RI_PRIMERA_G = 17  # Q: primera columna de gramos por grupo
RI_MAX_GRUPOS = 30  # Q..AT
RI_ULTIMA_G = RI_PRIMERA_G + RI_MAX_GRUPOS - 1
MAX_DIAS = 42


def encabezado_gramos(grupo):
    return "Peso bruto %s (g)" % grupo


# ----------------------------------------------------------------- utilidades


def _txt(v):
    if v is None:
        return ""
    return re.sub(r"\s+", " ", str(v).replace("\t", " ")).strip()


def _num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def respaldar(path=MAESTRO):
    path = Path(path)
    if not path.exists():
        return None
    RESPALDOS.mkdir(exist_ok=True)
    dst = RESPALDOS / ("%s_%s%s" % (path.stem, datetime.now().strftime("%Y%m%d_%H%M%S"), path.suffix))
    shutil.copy2(path, dst)
    return dst


# ----------------------------------------------------------------- lectura


def leer_maestro(path=MAESTRO):
    wb = openpyxl.load_workbook(path)
    v2 = "Grupos" in wb.sheetnames
    m = {"version": 2 if v2 else 1}

    # grupos
    grupos = []
    if v2:
        for r in wb["Grupos"].iter_rows(min_row=2, max_row=1 + RI_MAX_GRUPOS, max_col=5, values_only=True):
            if r[0] is None or not _txt(r[0]):
                continue
            grupos.append(
                {
                    "codigo": _txt(r[0]),
                    "nombre": _txt(r[1]) or _txt(r[0]),
                    "etiqueta": _txt(r[2]),
                    "dias": int(_num(r[3]) or 28),
                    "activo": _txt(r[4]).lower() not in ("no", "n", "0", "false"),
                }
            )
    else:
        grupos = [
            {"codigo": "6-8", "nombre": "6 a 8 meses", "etiqueta": "6 - 8 meses protección sin bienestarina", "dias": 28, "activo": True},
            {"codigo": "9-11", "nombre": "9 a 11 meses", "etiqueta": "9 - 11 meses protección sin bienestarina", "dias": 28, "activo": True},
        ]
    m["grupos"] = grupos
    codigos = [g["codigo"] for g in grupos]

    # alimentos (misma estructura en v1 y v2)
    alimentos = collections.OrderedDict()
    for r in wb["Alimentos"].iter_rows(min_row=2, max_col=14, values_only=True):
        if r[0] is None or not _txt(r[0]):
            continue
        cod = _txt(r[0]).upper()
        if cod.endswith(".0") and cod[:-2].isdigit():
            cod = cod[:-2]
        alimentos[cod] = {"nombre": _txt(r[1]), "pct": _num(r[2]), "nut": [_num(x) or 0.0 for x in r[3:12]], "unidad": _num(r[12]), "precio": _num(r[13])}
    m["alimentos"] = alimentos

    # recetas
    recetas = []
    for r in wb["Recetas"].iter_rows(min_row=2, max_col=5, values_only=True):
        if r[0] is None or not _txt(r[0]):
            continue
        recetas.append({"id": _txt(r[0]), "nombre": _txt(r[1]), "componente": _txt(r[2]).upper(), "tipo": _txt(r[3]), "proc": r[4] or ""})
    m["recetas"] = recetas

    # ingredientes
    ws = wb["Receta_Ingredientes"]
    if v2:
        cols_g = {}
        for c in range(RI_PRIMERA_G, RI_ULTIMA_G + 1):
            h = _txt(ws.cell(1, c).value)
            mm = re.match(r"^Peso bruto (.+) \(g\)$", h)
            if mm:
                cols_g[mm.group(1).strip()] = c
    else:
        cols_g = {"6-8": 6, "9-11": 7}
    ingredientes = []
    for row in ws.iter_rows(min_row=2, max_col=RI_ULTIMA_G):
        idr, cod = _txt(row[0].value), _txt(row[3].value)
        if not idr or not cod:
            continue
        cod = cod.upper()
        if cod.endswith(".0") and cod[:-2].isdigit():
            cod = cod[:-2]
        g = {gr: (_num(row[c - 1].value) or 0.0) for gr, c in cols_g.items()}
        ingredientes.append({"id": idr, "orden": _num(row[2].value) or 0, "codigo": cod, "g": g})
    m["ingredientes"] = ingredientes
    for gr in cols_g:
        if gr not in codigos:
            m.setdefault("avisos", []).append("Receta_Ingredientes tiene la columna de gramos '%s' pero el grupo no está en Grupos." % gr)

    # ciclo (mismas columnas en v1 y v2)
    ciclo = []
    for r in wb["Ciclo"].iter_rows(min_row=2, max_col=11, values_only=True):
        if r[0] is None or r[3] is None or not _txt(r[0]):
            continue
        try:
            dia = int(_num(r[3]))
        except TypeError:
            continue
        ciclo.append(
            {
                "grupo": _txt(r[0]),
                "dia": dia,
                "tiempo": _txt(r[4]).upper(),
                "orden": _num(r[5]) or 0,
                "componente": _txt(r[6]).upper(),
                "id": _txt(r[7]),
                "libre": _txt(r[9]),
                "nota": _txt(r[10]),
            }
        )
    m["ciclo"] = ciclo

    # recomendaciones (mismas columnas)
    recs = []
    for r in wb["Recomendaciones"].iter_rows(min_row=2, max_col=24, values_only=True):
        if r[0] is None or not _txt(r[0]) or _txt(r[0]).startswith("Fuente"):
            continue
        d = {"grupo": _txt(r[0])}
        for i, (k, _) in enumerate(NUTRIENTES):
            d["min_" + k] = _num(r[1 + i])
            d["rien_" + k] = _num(r[10 + i])
        for i, k in enumerate(UL_NUT):
            d["ul_" + k] = _num(r[19 + i])
        recs.append(d)
    m["recs"] = recs

    # diferencias
    difs = []
    if "Diferencias" in wb.sheetnames:
        for r in wb["Diferencias"].iter_rows(min_row=2, max_col=5, values_only=True):
            if r[0]:
                difs.append({"tipo": r[0], "grupo": r[1] or "", "dia": r[2] if r[2] is not None else "", "detalle": r[3] or "", "revisado": r[4] or ""})
    m["difs"] = difs

    # referencia (totales del archivo original)
    ref = {}
    if v2 and "Referencia_Original" in wb.sheetnames:
        for r in wb["Referencia_Original"].iter_rows(min_row=2, max_col=3, values_only=True):
            if r[0] and r[1] is not None and r[2] is not None:
                ref[(_txt(r[0]), int(r[1]))] = float(r[2])
    elif not v2 and "Resumen_Dias" in wb.sheetnames:
        grupo = None
        for r in wb["Resumen_Dias"].iter_rows(values_only=True):
            if isinstance(r[0], str) and r[0].startswith("Grupo "):
                grupo = r[0].split()[1]
            elif grupo and isinstance(r[0], int) and len(r) > 21 and isinstance(r[21], (int, float)):
                ref[(grupo, r[0])] = float(r[21])
    m["referencia"] = ref
    return m


# ----------------------------------------------------------------- cálculo en Python (para validar)


def totales_modelo(m):
    """{(grupo, dia): [9 nutrientes]} calculado directamente desde el modelo."""
    ing = collections.defaultdict(list)
    for x in m["ingredientes"]:
        ing[x["id"]].append(x)
    tot = collections.defaultdict(lambda: [0.0] * len(NUTRIENTES))
    for f in m["ciclo"]:
        if not f["id"]:
            continue
        t = tot[(f["grupo"], f["dia"])]
        for x in ing.get(f["id"], []):
            a = m["alimentos"].get(x["codigo"])
            if not a:
                continue
            gr = x["g"].get(f["grupo"], 0.0)
            pct = a["pct"] if a["pct"] is not None else 100
            for i in range(len(NUTRIENTES)):
                t[i] += gr * pct / 100 * a["nut"][i] / 100
    return tot


# ----------------------------------------------------------------- escritura

FONT = "Arial"
F_HDR = Font(name=FONT, bold=True, color="FFFFFF")
FILL_HDR = PatternFill("solid", fgColor="2F5597")
FILL_IN = PatternFill("solid", fgColor="FFF2CC")
FILL_G = PatternFill("solid", fgColor="E2EFDA")
FONT_IN = Font(name=FONT, color="0000FF")
FONT_N = Font(name=FONT)
FONT_V = Font(name=FONT, color="008000")
FONT_B = Font(name=FONT, bold=True)
FMT_NUM = "#,##0.0;-#,##0.0;;@"  # oculta los ceros


def _hdr(ws, cols, widths, fila=1):
    for i, (h, w) in enumerate(zip(cols, widths), 1):
        c = ws.cell(fila, i, h)
        c.font, c.fill = F_HDR, FILL_HDR
        c.alignment = Alignment(wrap_text=True, vertical="center", horizontal="center")
        ws.column_dimensions[L(i)].width = w
    ws.row_dimensions[fila].height = 34
    ws.freeze_panes = ws.cell(fila + 1, 1)


def _estilo(ws, r1, r2, cols_in=(), cols_v=(), ncol=None, fmt_num_desde=None):
    ncol = ncol or ws.max_column
    for r in range(r1, r2 + 1):
        for c in range(1, ncol + 1):
            cell = ws.cell(r, c)
            if c in cols_in:
                cell.font, cell.fill = FONT_IN, FILL_IN
            elif c in cols_v:
                cell.font = FONT_V
            else:
                cell.font = FONT_N
            if fmt_num_desde and c >= fmt_num_desde:
                cell.number_format = FMT_NUM


def escribir_maestro(m, path=MAESTRO):
    wb = openpyxl.Workbook()
    grupos = m["grupos"]
    codigos = [g["codigo"] for g in grupos]
    if len(codigos) > RI_MAX_GRUPOS:
        raise ValueError("Máximo %d grupos." % RI_MAX_GRUPOS)
    n_ing = len(m["ingredientes"])
    CAP_RI = max(3000, n_ing + 1500)
    CAP_CI = max(5000, len(m["ciclo"]) + 2000)
    CAP_RE = len(m["recetas"]) + 300
    RI = "Receta_Ingredientes"
    rng = lambda col: "%s!$%s$2:$%s$%d" % (RI, col, col, CAP_RI)

    # ---------------- LEEME
    wl = wb.active
    wl.title = "LEEME"

    # ---------------- Grupos
    wg = wb.create_sheet("Grupos")
    _hdr(wg, ["Código del grupo", "Nombre (aparece en los formatos)", "Etiqueta en Recomendaciones", "Días del ciclo", "Activo (sí/no)", "Columna de gramos", "Filas en el ciclo", "Recetas con gramos"], [12, 26, 48, 10, 10, 18, 11, 11])
    for i, g in enumerate(grupos, 2):
        wg.cell(i, 1, g["codigo"])
        wg.cell(i, 2, g["nombre"])
        wg.cell(i, 3, g["etiqueta"])
        wg.cell(i, 4, g["dias"])
        wg.cell(i, 5, "sí" if g["activo"] else "no")
    for i in range(2, 2 + RI_MAX_GRUPOS):
        wg.cell(i, 6, '=IF($A%d="","",IF(ISNUMBER(MATCH("Peso bruto "&$A%d&" (g)",%s!$%s$1:$%s$1,0)),"OK","FALTA columna"))' % (i, i, RI, L(RI_PRIMERA_G), L(RI_ULTIMA_G)))
        wg.cell(i, 7, '=IF($A%d="","",COUNTIF(Ciclo!$A:$A,$A%d))' % (i, i))
        wg.cell(i, 8, '=IF($A%d="","",IFERROR(COUNTIF(INDEX(%s!$%s$2:$%s$%d,0,MATCH("Peso bruto "&$A%d&" (g)",%s!$%s$1:$%s$1,0)),">0"),0))' % (i, RI, L(RI_PRIMERA_G), L(RI_ULTIMA_G), CAP_RI, i, RI, L(RI_PRIMERA_G), L(RI_ULTIMA_G)))
    _estilo(wg, 2, 1 + RI_MAX_GRUPOS, cols_in=(1, 2, 3, 4, 5), ncol=8)
    dv = DataValidation(type="list", formula1="=Recomendaciones!$A$2:$A$200", allow_blank=True)
    wg.add_data_validation(dv)
    dv.add("C2:C%d" % (1 + RI_MAX_GRUPOS))
    dv = DataValidation(type="list", formula1='"sí,no"', allow_blank=True)
    wg.add_data_validation(dv)
    dv.add("E2:E%d" % (1 + RI_MAX_GRUPOS))
    wg.conditional_formatting.add("F2:F%d" % (1 + RI_MAX_GRUPOS), CellIsRule(operator="equal", formula=['"FALTA columna"'], fill=PatternFill("solid", fgColor="F8CBAD")))
    wg.column_dimensions["J"].width = 70
    for i, t in enumerate(
        [
            "Cómo agregar un grupo de edad",
            "Recomendado: python scripts/crear_grupo.py (copia el ciclo y los gramos de otro grupo).",
            "A mano: (1) una fila aquí; (2) en Receta_Ingredientes, en la siguiente",
            "columna amarilla libre de gramos, escriba el encabezado exacto",
            "'Peso bruto <código> (g)'; (3) agregue sus filas en Ciclo.",
            "La columna F debe decir OK.",
        ],
        2,
    ):
        wg.cell(i, 10, t).font = Font(name=FONT, bold=(i == 2), italic=(i > 2))

    # ---------------- Alimentos
    wa = wb.create_sheet("Alimentos")
    cols = ["Código TCAC", "Nombre del alimento", "Parte comestible (%)"] + [h + " /100 g" for _, h in NUTRIENTES] + ["Unidad de compra (g o cc)", "Costo unidad de compra ($)"]
    _hdr(wa, cols, [12, 45, 11] + [11] * len(NUTRIENTES) + [12, 13])
    for i, (cod, a) in enumerate(m["alimentos"].items(), 2):
        vals = [int(cod) if cod.isdigit() else cod, a["nombre"], a["pct"] if a["pct"] is not None else 100] + list(a["nut"]) + [a["unidad"], a["precio"]]
        for j, v in enumerate(vals, 1):
            wa.cell(i, j, v)
    na = len(m["alimentos"])
    _estilo(wa, 2, na + 1, cols_in=(13, 14), ncol=14)
    _estilo(wa, na + 2, na + 201, cols_in=tuple(range(1, 15)), ncol=14)
    wa.auto_filter.ref = "A1:N1"

    # ---------------- Recetas
    wr = wb.create_sheet("Recetas")
    cols = ["ID receta", "Preparación", "Componente", "Tipo (sección en la Guía)", "Procedimiento", "Usos en el ciclo"] + ["Calorías %s" % g for g in codigos]
    _hdr(wr, cols, [9, 44, 24, 26, 60, 9] + [10] * len(codigos))
    for i, r in enumerate(m["recetas"], 2):
        wr.cell(i, 1, r["id"])
        wr.cell(i, 2, r["nombre"])
        wr.cell(i, 3, r["componente"])
        wr.cell(i, 4, r["tipo"])
        wr.cell(i, 5, r["proc"])
    for i in range(2, CAP_RE + 2):
        wr.cell(i, 6, '=IF($A%d="","",COUNTIF(Ciclo!$H:$H,$A%d))' % (i, i))
        for j, g in enumerate(codigos):
            gc = L(RI_PRIMERA_G + j)
            wr.cell(i, 7 + j, '=IF($A%d="","",SUMPRODUCT((%s=$A%d)*%s*%s*%s)/10000)' % (i, rng("A"), i, rng(gc), rng("F"), rng("G")))
    _estilo(wr, 2, CAP_RE + 1, cols_in=(1, 2, 3, 4, 5), ncol=6 + len(codigos), fmt_num_desde=7)
    wr.auto_filter.ref = "A1:%s1" % L(6 + len(codigos))
    dvc = DataValidation(type="list", formula1='"%s"' % ",".join(COMPONENTES), allow_blank=True, showErrorMessage=False)
    wr.add_data_validation(dvc)
    dvc.add("C2:C%d" % (CAP_RE + 1))

    # ---------------- Receta_Ingredientes
    wi = wb.create_sheet(RI)
    cols = ["ID receta", "Preparación", "Orden", "Código TCAC", "Ingrediente", "% comestible"] + [h + " /100 g" for _, h in NUTRIENTES] + ["Costo por g bruto ($)"]
    cols += [encabezado_gramos(g) for g in codigos]
    _hdr(wi, cols, [9, 36, 6, 10, 36, 9] + [9] * len(NUTRIENTES) + [9] + [12] * len(codigos))
    # encabezados reservados para nuevos grupos
    for c in range(RI_PRIMERA_G + len(codigos), RI_ULTIMA_G + 1):
        h = wi.cell(1, c)
        h.fill, h.font = FILL_IN, Font(name=FONT, color="7F7F7F", italic=True)
        h.value = None
        wi.column_dimensions[L(c)].width = 12
    ings = sorted(m["ingredientes"], key=lambda x: (x["id"], x["orden"]))
    for i, x in enumerate(ings, 2):
        wi.cell(i, 1, x["id"])
        wi.cell(i, 3, x["orden"])
        wi.cell(i, 4, int(x["codigo"]) if x["codigo"].isdigit() else x["codigo"])
        for j, g in enumerate(codigos):
            v = x["g"].get(g, 0.0)
            wi.cell(i, RI_PRIMERA_G + j, v if v else 0)
    for i in range(2, CAP_RI + 1):
        wi.cell(i, 2, '=IF($A%d="","",IFERROR(INDEX(Recetas!$B:$B,MATCH($A%d,Recetas!$A:$A,0)),"¿ID?"))' % (i, i))
        wi.cell(i, 5, '=IF($D%d="","",IFERROR(INDEX(Alimentos!$B:$B,MATCH($D%d,Alimentos!$A:$A,0)),"¿CÓDIGO?"))' % (i, i))
        wi.cell(i, 6, '=IF($D%d="",0,IFERROR(INDEX(Alimentos!$C:$C,MATCH($D%d,Alimentos!$A:$A,0)),100))' % (i, i))
        for j in range(len(NUTRIENTES)):
            ac = L(4 + j)
            wi.cell(i, 7 + j, '=IF($D%d="",0,IFERROR(INDEX(Alimentos!$%s:$%s,MATCH($D%d,Alimentos!$A:$A,0)),0))' % (i, ac, ac, i))
        wi.cell(i, 16, '=IF($D%d="",0,IFERROR(INDEX(Alimentos!$N:$N,MATCH($D%d,Alimentos!$A:$A,0))/INDEX(Alimentos!$M:$M,MATCH($D%d,Alimentos!$A:$A,0)),0))' % (i, i, i))
    _estilo(wi, 2, CAP_RI, cols_in=(1, 3, 4) + tuple(range(RI_PRIMERA_G, RI_ULTIMA_G + 1)), cols_v=(2, 5), ncol=RI_ULTIMA_G)
    for r in range(2, CAP_RI + 1):
        for c in range(6, 17):
            wi.cell(r, c).number_format = FMT_NUM
        wi.cell(r, 16).number_format = "#,##0.000;-#,##0.000;;@"
    wi.auto_filter.ref = "A1:%s1" % L(RI_PRIMERA_G + max(len(codigos), 1) - 1)

    # ---------------- Ciclo
    wc = wb.create_sheet("Ciclo")
    cols = ["Grupo", "Semana", "Día de la semana", "Menú N° (Día)", "Tiempo de comida", "Orden", "Componente", "ID receta", "Preparación (se muestra en el ciclo)", "Texto libre (sin receta)", "Nota"] + [h for _, h in NUTRIENTES] + ["Costo ($)"]
    _hdr(wc, cols, [8, 8, 9, 9, 16, 7, 26, 10, 46, 26, 30] + [10] * (len(NUTRIENTES) + 1))
    ciclo = sorted(m["ciclo"], key=lambda f: (codigos.index(f["grupo"]) if f["grupo"] in codigos else 99, f["dia"], TIEMPOS.index(f["tiempo"]) if f["tiempo"] in TIEMPOS else 99, f["orden"]))
    for i, f in enumerate(ciclo, 2):
        for c, v in ((1, f["grupo"]), (4, f["dia"]), (5, f["tiempo"]), (6, f["orden"]), (7, f["componente"]), (8, f["id"] or None), (10, f["libre"] or None), (11, f["nota"] or None)):
            wc.cell(i, c, v)
    gq = "%s!$%s$2:$%s$%d" % (RI, L(RI_PRIMERA_G), L(RI_ULTIMA_G), CAP_RI)
    gh = "%s!$%s$1:$%s$1" % (RI, L(RI_PRIMERA_G), L(RI_ULTIMA_G))
    for i in range(2, CAP_CI + 1):
        wc.cell(i, 2, '=IF($D%d="","",INT(($D%d-1)/7)+1)' % (i, i))
        wc.cell(i, 3, '=IF($D%d="","",MOD($D%d-1,7)+1)' % (i, i))
        wc.cell(i, 9, '=IF($H%d="",IF($J%d="","",$J%d),IFERROR(INDEX(Recetas!$B:$B,MATCH($H%d,Recetas!$A:$A,0)),"¿ID?"))' % (i, i, i, i))
        cols_fac = [L(7 + j) for j in range(len(NUTRIENTES))] + ["P"]
        for j, fc in enumerate(cols_fac):
            extra = "*%s" % rng("F") if fc != "P" else ""
            div = "/10000" if fc != "P" else ""
            wc.cell(
                i,
                12 + j,
                '=IF(OR($H{r}="",$A{r}=""),0,IFERROR(SUMPRODUCT(({a}=$H{r})*INDEX({gq},0,MATCH("Peso bruto "&$A{r}&" (g)",{gh},0)){extra}*{fc}){div},0))'.format(r=i, a=rng("A"), gq=gq, gh=gh, extra=extra, fc=rng(fc), div=div),
            )
    _estilo(wc, 2, CAP_CI, cols_in=(1, 4, 5, 6, 7, 8, 10), cols_v=(9,), ncol=11 + len(NUTRIENTES) + 1, fmt_num_desde=12)
    wc.auto_filter.ref = "A1:%s1" % L(11 + len(NUTRIENTES) + 1)
    for formula, col, err in (
        ("=Grupos!$A$2:$A$%d" % (1 + RI_MAX_GRUPOS), "A", True),
        ('"%s"' % ",".join(TIEMPOS), "E", True),
        ('"%s"' % ",".join(COMPONENTES), "G", False),
        ("=Recetas!$A$2:$A$%d" % (CAP_RE + 1), "H", True),
    ):
        dv = DataValidation(type="list", formula1=formula, allow_blank=True, showErrorMessage=err)
        wc.add_data_validation(dv)
        dv.add("%s2:%s%d" % (col, col, CAP_CI))

    # ---------------- Recomendaciones
    wre = wb.create_sheet("Recomendaciones")
    cols = ["Grupo de edad (como en ICBF)"] + ["Minuta patrón · %s" % h for _, h in NUTRIENTES] + ["RIEN · %s" % h for _, h in NUTRIENTES] + ["UL máx. · %s" % h for k, h in NUTRIENTES if k in UL_NUT]
    _hdr(wre, cols, [46] + [11] * (len(cols) - 1))
    for i, r in enumerate(m["recs"], 2):
        vals = [r["grupo"]] + [r["min_" + k] for k, _ in NUTRIENTES] + [r["rien_" + k] for k, _ in NUTRIENTES] + [r["ul_" + k] for k in UL_NUT]
        for j, v in enumerate(vals, 1):
            wre.cell(i, j, v)
    _estilo(wre, 2, len(m["recs"]) + 1, ncol=len(cols))
    wre.cell(len(m["recs"]) + 3, 1, "Fuente: hoja 'Recomendaciones' del Documento de formulación de minutas ICBF. No cambie los textos de la columna A: son la llave del grupo.").font = Font(name=FONT, italic=True)

    def col_rec(pref, k):
        if pref == "min":
            return L(2 + [x for x, _ in NUTRIENTES].index(k))
        if pref == "rien":
            return L(11 + [x for x, _ in NUTRIENTES].index(k))
        return L(20 + UL_NUT.index(k))

    # ---------------- Referencia_Original
    wo = wb.create_sheet("Referencia_Original")
    _hdr(wo, ["Grupo", "Día", "Calorías del archivo original (kcal)"], [10, 8, 22])
    for i, ((g, d), v) in enumerate(sorted(m["referencia"].items(), key=lambda kv: (kv[0][0], kv[0][1])), 2):
        wo.cell(i, 1, g)
        wo.cell(i, 2, d)
        wo.cell(i, 3, v)
    _estilo(wo, 2, len(m["referencia"]) + 1, ncol=3)

    # ---------------- Resumen_Dias
    ws = wb.create_sheet("Resumen_Dias", 1)
    ws["A1"] = "Resumen nutricional por día — elija el grupo en la celda amarilla"
    ws["A1"].font = Font(name=FONT, bold=True, size=12)
    ws["A2"] = "Meta: 90 %–110 % de la minuta patrón en calorías y macronutrientes; micronutrientes ≥ 90 % y sin superar el UL. Verde = cumple, rojo = revisar."
    ws["A2"].font = Font(name=FONT, italic=True)
    ws["A3"], ws["A3"].font = "Grupo:", FONT_B
    ws["B3"] = codigos[0] if codigos else ""
    ws["B3"].font, ws["B3"].fill = Font(name=FONT, bold=True, color="0000FF", size=12), FILL_IN
    dv = DataValidation(type="list", formula1="=Grupos!$A$2:$A$%d" % (1 + RI_MAX_GRUPOS), allow_blank=False)
    ws.add_data_validation(dv)
    dv.add("B3")
    ws["D3"], ws["D3"].font = "Etiqueta:", FONT_B
    ws["E3"] = '=IFERROR(INDEX(Grupos!$C:$C,MATCH($B$3,Grupos!$A:$A,0)),"¿grupo?")'
    ws["E3"].font = FONT_V
    ws["M3"], ws["M3"].font = "Días:", FONT_B
    ws["N3"] = "=IFERROR(INDEX(Grupos!$D:$D,MATCH($B$3,Grupos!$A:$A,0)),28)"
    ws["N3"].font = FONT_V
    NN = len(NUTRIENTES)
    pc0 = 2 + NN + 2  # primera columna de %
    hdr = ["Día"] + [h for _, h in NUTRIENTES] + ["Costo ($)", ""] + ["% " + h.split(" (")[0] for _, h in NUTRIENTES] + ["Total original (kcal)", "Diferencia (kcal)"]
    for j, h in enumerate(hdr, 1):
        c = ws.cell(5, j, h)
        if h:
            c.font, c.fill = F_HDR, FILL_HDR
            c.alignment = Alignment(wrap_text=True, horizontal="center", vertical="center")
    ws.row_dimensions[5].height = 32
    ws.cell(6, 1, "Minuta patrón").font = FONT_B
    ws.cell(7, 1, "UL (máximo)").font = FONT_B
    for j, (k, _) in enumerate(NUTRIENTES):
        c = col_rec("min", k)
        ws.cell(6, 2 + j, "=IFERROR(INDEX(Recomendaciones!$%s:$%s,MATCH($E$3,Recomendaciones!$A:$A,0)),0)" % (c, c)).font = FONT_V
        if k in UL_NUT:
            c = col_rec("ul", k)
            ws.cell(7, 2 + j, '=IFERROR(1*INDEX(Recomendaciones!$%s:$%s,MATCH($E$3,Recomendaciones!$A:$A,0)),"")' % (c, c)).font = FONT_V
        ws.cell(6, 2 + j).number_format = FMT_NUM
    first = 8
    last = first + MAX_DIAS - 1
    for d in range(1, MAX_DIAS + 1):
        r = first + d - 1
        ws.cell(r, 1, '=IF(%d<=$N$3,%d,"")' % (d, d)).font = FONT_N
        for j in range(NN + 1):
            cc = L(12 + j)
            c = ws.cell(r, 2 + j, '=IF($A%d="","",SUMIFS(Ciclo!$%s:$%s,Ciclo!$A:$A,$B$3,Ciclo!$D:$D,$A%d))' % (r, cc, cc, r))
            c.number_format, c.font = "#,##0.0", FONT_N
        for j in range(NN):
            vc = L(2 + j)
            c = ws.cell(r, pc0 + j, '=IF($A%d="","",IFERROR(%s%d/%s$6,0))' % (r, vc, r, vc))
            c.number_format, c.font = "0%", FONT_N
        oc = pc0 + NN
        c = ws.cell(r, oc, '=IF($A%d="","",IF(COUNTIFS(Referencia_Original!$A:$A,$B$3,Referencia_Original!$B:$B,$A%d)=0,"",SUMIFS(Referencia_Original!$C:$C,Referencia_Original!$A:$A,$B$3,Referencia_Original!$B:$B,$A%d)))' % (r, r, r))
        c.number_format, c.font = "#,##0.0", FONT_N
        c = ws.cell(r, oc + 1, '=IF(OR($A%d="",%s%d=""),"",B%d-%s%d)' % (r, L(oc), r, r, L(oc), r))
        c.number_format, c.font = "#,##0.0", FONT_N
    pr = last + 1
    ws.cell(pr, 1, "Promedio").font = FONT_B
    for j in range(NN + 1):
        c = ws.cell(pr, 2 + j, "=IFERROR(AVERAGE(%s%d:%s%d),0)" % (L(2 + j), first, L(2 + j), last))
        c.number_format, c.font = "#,##0.0", FONT_B
    for j in range(NN):
        c = ws.cell(pr, pc0 + j, "=IFERROR(AVERAGE(%s%d:%s%d),0)" % (L(pc0 + j), first, L(pc0 + j), last))
        c.number_format, c.font = "0%", FONT_B
    red, green = PatternFill("solid", fgColor="F8CBAD"), PatternFill("solid", fgColor="C6EFCE")

    def semaforo(rango_ini, rango_fin, fila_ul=None):
        for j, (k, _) in enumerate(NUTRIENTES):
            Lc = L(pc0 + j)
            rg = "%s%d:%s%d" % (Lc, rango_ini, Lc, rango_fin)
            if k in ("kcal", "prot", "grasa", "cho"):
                ws.conditional_formatting.add(rg, CellIsRule(operator="between", formula=["0.9", "1.1"], fill=green))
                ws.conditional_formatting.add(rg, CellIsRule(operator="notBetween", formula=["0.9", "1.1"], fill=red))
            else:
                if fila_ul:
                    V = L(2 + j)
                    ws.conditional_formatting.add(rg, FormulaRule(formula=['AND(ISNUMBER(%s$%d),ISNUMBER(%s%d),%s%d>%s$%d)' % (V, fila_ul, V, rango_ini, V, rango_ini, V, fila_ul)], fill=red))
                ws.conditional_formatting.add(rg, CellIsRule(operator="lessThan", formula=["0.9"], fill=red))
                ws.conditional_formatting.add(rg, CellIsRule(operator="greaterThanOrEqual", formula=["0.9"], fill=green))

    semaforo(first, pr, fila_ul=7)

    # tabla de todos los grupos
    t0 = pr + 3
    ws.cell(t0, 1, "Promedio diario de todos los grupos").font = Font(name=FONT, bold=True, size=11)
    hdr2 = ["Grupo", "Días"] + ["Prom. " + h for _, h in NUTRIENTES[:1]] + [""] * (NN - 1 + 2)
    th = t0 + 1
    for j, h in enumerate(["Grupo", "Calorías/día (kcal)"], 1):
        c = ws.cell(th, j, h)
        c.font, c.fill = F_HDR, FILL_HDR
        c.alignment = Alignment(wrap_text=True, horizontal="center")
    for j, (_, h) in enumerate(NUTRIENTES):
        c = ws.cell(th, pc0 + j, "% " + h.split(" (")[0])
        c.font, c.fill = F_HDR, FILL_HDR
        c.alignment = Alignment(wrap_text=True, horizontal="center")
    ws.row_dimensions[th].height = 30
    for k in range(RI_MAX_GRUPOS):
        r = th + 1 + k
        gref = "Grupos!$A$%d" % (2 + k)
        ws.cell(r, 1, '=IF(%s="","",%s)' % (gref, gref)).font = FONT_V
        dias = "INDEX(Grupos!$D:$D,%d)" % (2 + k)
        et = "INDEX(Grupos!$C:$C,%d)" % (2 + k)
        c = ws.cell(r, 2, '=IF($A%d="","",IFERROR(SUMIFS(Ciclo!$L:$L,Ciclo!$A:$A,$A%d)/%s,0))' % (r, r, dias))
        c.number_format = "#,##0.0"
        for j, (kk, _) in enumerate(NUTRIENTES):
            cc = L(12 + j)
            mc = col_rec("min", kk)
            c = ws.cell(r, pc0 + j, '=IF($A{r}="","",IFERROR(SUMIFS(Ciclo!${cc}:${cc},Ciclo!$A:$A,$A{r})/{d}/INDEX(Recomendaciones!${mc}:${mc},MATCH({et},Recomendaciones!$A:$A,0)),0))'.format(r=r, cc=cc, d=dias, mc=mc, et=et))
            c.number_format, c.font = "0%", FONT_N
    semaforo(th + 1, th + RI_MAX_GRUPOS)
    ws.column_dimensions["A"].width = 14
    for j in range(2, pc0 + NN + 3):
        ws.column_dimensions[L(j)].width = 11
    ws.column_dimensions[L(2 + NN + 1)].width = 3
    ws.freeze_panes = "B6"

    # ---------------- Diferencias
    wd = wb.create_sheet("Diferencias")
    _hdr(wd, ["Tipo de hallazgo", "Grupo", "Día", "Detalle", "Revisado (sí/no)"], [40, 8, 12, 120, 12])
    for i, d in enumerate(m["difs"], 2):
        for j, k in enumerate(["tipo", "grupo", "dia", "detalle", "revisado"], 1):
            wd.cell(i, j, d.get(k, ""))
    _estilo(wd, 2, len(m["difs"]) + 1, cols_in=(5,), ncol=5)
    wd.auto_filter.ref = "A1:E1"

    # ---------------- LEEME (al final, con conteos)
    texto = [
        ("Libro maestro del plan de alimentación — versión 2 (varios grupos de edad)", True, 13),
        ("Guía completa: Guia_Uso_Maestro.md (carpeta del proyecto).", False, 11),
        ("", False, 11),
        ("Colores", True, 11),
        ("Amarillo con texto azul = usted lo edita · Negro = fórmula (no tocar) · Verde = traído de otra hoja.", False, 11),
        ("Las filas amarillas vacías al final de cada hoja ya tienen fórmulas: para agregar, escriba en la siguiente fila vacía.", False, 11),
        ("", False, 11),
        ("Tareas frecuentes", True, 11),
        ("Cambiar un plato → Ciclo, columna H (ID receta).", False, 11),
        ("Cambiar una cantidad → Receta_Ingredientes, columna 'Peso bruto <grupo> (g)'.", False, 11),
        ("Nuevo alimento → Alimentos, siguiente fila vacía (código único). Nueva receta → Recetas + sus filas en Receta_Ingredientes.", False, 11),
        ("Nuevo grupo de edad → python scripts/crear_grupo.py (ver guía).", False, 11),
        ("Revisar el resultado → Resumen_Dias (elija el grupo en B3).", False, 11),
        ("Generar los formatos ICBF → ejecutar actualizar_formatos.ps1 (con Excel cerrado).", False, 11),
        ("", False, 11),
        ("Capacidad preparada: %d filas de ingredientes, %d filas de ciclo, %d recetas, %d grupos." % (CAP_RI - 1, CAP_CI - 1, CAP_RE, RI_MAX_GRUPOS), False, 10),
        ("Contenido actual: %d grupos · %d alimentos · %d recetas · %d ingredientes · %d filas de ciclo." % (len(grupos), na, len(m["recetas"]), n_ing, len(m["ciclo"])), False, 10),
    ]
    wl.column_dimensions["A"].width = 130
    for i, (t, b, s) in enumerate(texto, 1):
        wl.cell(i, 1, t).font = Font(name=FONT, bold=b, size=s)

    wb.save(path)
    return path
