"""
Exportación de formatos ICBF dentro del navegador (Pyodide) o en el PC.

La página arma el modelo con la misma forma que maestro.leer_maestro() (grupos, alimentos, recetas,
ingredientes, ciclo, recs) y llama a:
  exportar_plan(modelo_json, plan_json, carpeta)  -> genera Ciclo de menús, Formulación y Guía, y un .zip
  exportar_maestro(modelo_json, carpeta)          -> Maestro_Plan_Alimentacion.xlsx con toda la base (respaldo para Excel)
"""
import collections
import json
import re
import unicodedata
import zipfile
from pathlib import Path

import generar_formatos as gen
import maestro as mae


def _modelo(modelo_json):
    m = json.loads(modelo_json) if isinstance(modelo_json, str) else modelo_json
    m.setdefault("version", 2)
    m.setdefault("difs", [])
    m["referencia"] = {}
    m["alimentos"] = collections.OrderedDict(m["alimentos"])
    return m


def _slug(t):
    t = unicodedata.normalize("NFKD", t).encode("ascii", "ignore").decode()
    return re.sub(r"[^A-Za-z0-9]+", "-", t).strip("-").lower()[:40] or "plan"


def codigo_corto(etiqueta, usados=()):
    """Código para un grupo nuevo a partir de su etiqueta, p. ej. '1 a 3 años 11 meses protección sin bienestarina' -> '1-3a-sb'."""
    t = unicodedata.normalize("NFKD", etiqueta).encode("ascii", "ignore").decode().lower()
    partes = []
    for pre, cod in (("madres", "madres-gl"),) if "madres" in t else (("gestante", "gest"), ("lactante", "lact")):
        if pre in t:
            partes.append(cod)
    mm = re.search(r"(\d+)\s*(?:-|a)\s*(\d+)\s*(meses|anos)", t)
    m60 = re.search(r"mayores de (\d+)", t)
    if mm:
        partes.append("%s-%s%s" % (mm.group(1), mm.group(2), "m" if mm.group(3) == "meses" else "a"))
    elif m60:
        partes.append("%s+a" % m60.group(1))
    for clave, cod in (("sin bienestarina", "sb"), ("con bienestarina", "cb"), ("3 tiempos", "3t"), ("dimf", "dimf"), ("crn", "crn")):
        if clave in t:
            partes.append(cod)
    base = "-".join(partes) or _slug(etiqueta)[:12]
    cod, n = base[:18], 2
    while cod in usados:
        cod = "%s-%d" % (base[:15], n)
        n += 1
    return cod


def ciclo_de_plan(plan, codigo):
    """Ítems del plan como filas de la hoja Ciclo del grupo 'codigo' (orden según la fila del calendario)."""
    pos_fila = {(f["tiempo"], f["componente"]): i for i, f in enumerate(plan.get("filas", []))}
    vistos = collections.Counter()
    filas = []
    for it in plan.get("items", []):
        if not (it.get("receta") or it.get("libre")):
            continue
        if not 1 <= int(it["dia"]) <= int(plan["num_dias"]):
            continue
        clave = (it["dia"], it["tiempo"], it["componente"])
        vistos[clave] += 1
        filas.append(
            {
                "grupo": codigo,
                "dia": int(it["dia"]),
                "tiempo": it["tiempo"],
                "orden": pos_fila.get((it["tiempo"], it["componente"]), 90) * 10 + vistos[clave],
                "componente": it["componente"],
                "id": it.get("receta") or "",
                "libre": "" if it.get("receta") else (it.get("libre") or ""),
                "nota": it.get("nota") or "",
            }
        )
    return filas


def grupo_del_plan(plan, m):
    """(grupo para los formatos, grupo base de gramos, factor). Ver la guía: grupos con gramos propios o escalados."""
    base = next((x for x in m["grupos"] if x["codigo"] == plan["grupo"]), None)
    if base is None:
        raise ValueError("El grupo de gramos '%s' no existe en la base." % plan["grupo"])
    etiqueta = plan.get("etiqueta") or base["etiqueta"]
    factor = float(plan.get("factor") or 1.0)
    if etiqueta == base["etiqueta"] and abs(factor - 1.0) < 1e-9:
        return dict(base, dias=int(plan["num_dias"]), activo=True), base, 1.0
    codigos = {x["codigo"] for x in m["grupos"]}
    g = {"codigo": codigo_corto(etiqueta, codigos), "nombre": plan.get("nombre_grupo") or etiqueta, "etiqueta": etiqueta, "dias": int(plan["num_dias"]), "activo": True}
    return g, base, factor


def modelo_para_plan(plan, m):
    g, base, factor = grupo_del_plan(plan, m)
    m2 = dict(m)
    m2["grupos"] = [g]
    if g["codigo"] != base["codigo"]:
        m2["ingredientes"] = [dict(x, g=dict(x["g"], **{g["codigo"]: (x["g"].get(base["codigo"], 0.0) or 0.0) * factor})) for x in m["ingredientes"]]
    m2["ciclo"] = ciclo_de_plan(plan, g["codigo"])
    return m2


def _nombre_archivo(t):
    return re.sub(r'[\\/:*?"<>|]', "-", t).strip(" .") or "plan"


def exportar_plan(modelo_json, plan_json, carpeta):
    m = _modelo(modelo_json)
    plan = json.loads(plan_json) if isinstance(plan_json, str) else plan_json
    m2 = modelo_para_plan(plan, m)
    g = m2["grupos"][0]
    sal = Path(carpeta)
    sal.mkdir(parents=True, exist_ok=True)
    gen.avisos.clear()
    recetas, ing, ciclo = gen.preparar(m2)
    archivos = [gen.salida_ciclo(g, sal), gen.salida_form(g, sal), gen.salida_guia([g], sal)]
    gen.generar_ciclo(g, ciclo, archivos[0])
    gen.generar_formulacion(g, recetas, ing, m2["alimentos"], ciclo, m2["recs"], archivos[1])
    gen.generar_guia([g], recetas, ing, m2["alimentos"], ciclo, archivos[2])
    zpath = sal / ("%s.zip" % _nombre_archivo(plan.get("nombre") or "plan"))
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
        for p in archivos:
            z.write(p, p.name)
    tot = mae.totales_modelo(m2)
    return {
        "zip": str(zpath),
        "archivos": [p.name for p in archivos],
        "avisos": list(gen.avisos),
        "grupo": g["codigo"],
        "kcal_dia": {d: round(tot.get((g["codigo"], d), [0])[0], 1) for d in range(1, g["dias"] + 1)},
    }


def exportar_maestro(modelo_json, carpeta):
    m = _modelo(modelo_json)
    out = Path(carpeta) / "Maestro_Plan_Alimentacion.xlsx"
    out.parent.mkdir(parents=True, exist_ok=True)
    mae.escribir_maestro(m, out)
    return str(out)
