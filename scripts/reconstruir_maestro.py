"""
Reconstruye el maestro con el formato v2 a partir de su propio contenido.

Sirve para:
  - convertir el maestro v1 (2 grupos fijos) al formato v2 (N grupos);
  - volver a preparar fórmulas, listas y filas vacías si el libro se desordenó.
Antes de escribir guarda una copia en 'respaldos/'. Conserva todos los datos editables
(grupos, alimentos, recetas, ingredientes, ciclo, recomendaciones, diferencias).

Uso:  python scripts/reconstruir_maestro.py [--maestro RUTA]
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import maestro  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--maestro", default=str(maestro.MAESTRO))
    a = ap.parse_args()
    m = maestro.leer_maestro(a.maestro)
    print("Leído maestro v%d: %d grupos, %d alimentos, %d recetas, %d ingredientes, %d filas de ciclo" % (m["version"], len(m["grupos"]), len(m["alimentos"]), len(m["recetas"]), len(m["ingredientes"]), len(m["ciclo"])))
    for av in m.get("avisos", []):
        print("AVISO:", av)
    print("Respaldo:", maestro.respaldar(a.maestro))
    maestro.escribir_maestro(m, a.maestro)
    print("Maestro v2 escrito en", a.maestro, "— ábralo o ejecute scripts/recalcular_excel.ps1 para calcular las fórmulas.")


if __name__ == "__main__":
    main()
