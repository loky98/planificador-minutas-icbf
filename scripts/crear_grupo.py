"""
Crea un grupo de edad nuevo en el maestro tomando otro grupo como punto de partida.

Copia del grupo de origen:
  - todas sus filas de la hoja Ciclo (mismos días, tiempos, componentes y recetas);
  - sus gramos en Receta_Ingredientes, a una nueva columna "Peso bruto <nuevo> (g)".
Los gramos se pueden escalar:
  --escalar        por la relación de calorías de la minuta patrón (etiqueta nueva / etiqueta origen);
  --factor 1.3     por un factor fijo.
Agrega la fila del grupo en la hoja Grupos. Antes de escribir guarda un respaldo en 'respaldos/'.

Ejemplo:
  python scripts/crear_grupo.py --desde 9-11 --nuevo 1-3a --nombre "1 a 3 años" ^
      --etiqueta "1 a 3 años 11 meses protección sin bienestarina" --escalar
Después: abrir el maestro (o recalcular_excel.ps1), ajustar platos y gramos del grupo nuevo
hasta que Resumen_Dias quede en verde, y generar los formatos.
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import maestro  # noqa: E402


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--desde", required=True, help="código del grupo de origen (ej. 9-11)")
    ap.add_argument("--nuevo", required=True, help="código corto del grupo nuevo (ej. 1-3a)")
    ap.add_argument("--nombre", help="nombre para los títulos y archivos (por defecto, el código)")
    ap.add_argument("--etiqueta", required=True, help="texto exacto de la columna A de Recomendaciones")
    ap.add_argument("--dias", type=int, help="días del ciclo (por defecto, los del grupo de origen)")
    esc = ap.add_mutually_exclusive_group()
    esc.add_argument("--escalar", action="store_true", help="escalar gramos por la relación de kcal de la minuta patrón")
    esc.add_argument("--factor", type=float, help="escalar gramos por este factor")
    ap.add_argument("--sin-ciclo", action="store_true", help="no copiar el ciclo (solo grupo y gramos)")
    ap.add_argument("--maestro", default=str(maestro.MAESTRO))
    a = ap.parse_args(argv)

    m = maestro.leer_maestro(a.maestro)
    if m["version"] != 2:
        raise SystemExit("El maestro es v1: ejecute primero scripts/reconstruir_maestro.py")
    grupos = {g["codigo"]: g for g in m["grupos"]}
    if a.desde not in grupos:
        raise SystemExit("No existe el grupo de origen '%s'. Grupos: %s" % (a.desde, ", ".join(grupos)))
    if a.nuevo in grupos:
        raise SystemExit("El grupo '%s' ya existe." % a.nuevo)
    if len(grupos) >= maestro.RI_MAX_GRUPOS:
        raise SystemExit("El maestro admite como máximo %d grupos." % maestro.RI_MAX_GRUPOS)
    recs = {r["grupo"]: r for r in m["recs"]}
    if a.etiqueta not in recs:
        cerca = [k for k in recs if a.etiqueta.lower()[:8] in k.lower()]
        raise SystemExit("La etiqueta '%s' no está en Recomendaciones.%s" % (a.etiqueta, (" Parecidas: " + " | ".join(cerca)) if cerca else ""))
    origen = grupos[a.desde]

    factor = 1.0
    if a.escalar:
        k0 = recs.get(origen["etiqueta"], {}).get("min_kcal")
        k1 = recs[a.etiqueta].get("min_kcal")
        if not k0 or not k1:
            raise SystemExit("No hay calorías de minuta patrón para calcular el factor; use --factor.")
        factor = float(k1) / float(k0)
    elif a.factor:
        factor = a.factor

    m["grupos"].append({"codigo": a.nuevo, "nombre": a.nombre or a.nuevo, "etiqueta": a.etiqueta, "dias": a.dias or origen["dias"], "activo": True})
    n_ing = 0
    for x in m["ingredientes"]:
        v = x["g"].get(a.desde, 0) or 0
        x["g"][a.nuevo] = round(v * factor, 1) if v else 0
        n_ing += 1 if v else 0
    n_ci = 0
    if not a.sin_ciclo:
        dias = a.dias or origen["dias"]
        nuevas = [dict(f, grupo=a.nuevo, nota="Copiado de %s" % a.desde) for f in m["ciclo"] if f["grupo"] == a.desde and f["dia"] <= dias]
        m["ciclo"].extend(nuevas)
        n_ci = len(nuevas)

    print("Respaldo:", maestro.respaldar(a.maestro))
    maestro.escribir_maestro(m, a.maestro)
    print("Grupo '%s' creado desde '%s': factor %.3f, %d ingredientes con gramos, %d filas de ciclo." % (a.nuevo, a.desde, factor, n_ing, n_ci))
    print("Siguiente paso: abra el maestro (o ejecute scripts/recalcular_excel.ps1), elija el grupo en Resumen_Dias y ajuste.")


if __name__ == "__main__":
    main()
