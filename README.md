# Planificador de minutas ICBF

Página web para armar ciclos de menú (planes de alimentación) de los grupos de edad ICBF en un calendario, con el cubrimiento de la minuta patrón en vivo, y exportar los formatos oficiales:

- Ciclo de menús (F2.G36.PP)
- Formulación de minutas (F4.G6.PP)
- Guía de preparaciones (F5.G36.PP)

Desde la misma página se editan alimentos (TCAC), precios, recetas, gramos por grupo, grupos y metas.

**Abrir:** https://loky98.github.io/planificador-minutas-icbf/

Cómo se usa, cómo publicar cambios para el equipo y los límites de GitHub Pages: [Guia_Planificador.md](Guia_Planificador.md).

## Contenido
| Carpeta / archivo | Qué es |
|---|---|
| `docs/` | El sitio publicado en GitHub Pages (HTML + JavaScript, sin servidor) |
| `docs/data/base.json` | Base publicada: alimentos, recetas, gramos, grupos, metas y ciclos de referencia |
| `docs/py/`, `docs/plantillas/` | Generador de formatos en Python (corre en el navegador con Pyodide) y plantillas ICBF sin firma ni datos personales |
| `scripts/` | Scripts originales del flujo con Excel maestro y `preparar_web.py`, que actualiza `docs/py`, `docs/plantillas` y, con `--desde-maestro`, `base.json` |
| `iniciar.bat` | Abre una copia local del sitio en `http://localhost:8765` para probar cambios |
| `Guia_Uso_Maestro.md`, `Analisis_Flujo_Plan_Alimentacion.md` | Documentación del flujo anterior con el Excel maestro |
