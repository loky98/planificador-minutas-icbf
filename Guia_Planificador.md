# Planificador de minutas ICBF

Una página web para **armar planes de alimentación en un calendario**, ver las metas del grupo mientras se llenan, **editar recetas, gramos, alimentos, precios y metas**, y exportar los formatos ICBF. Ya no hace falta editar el Excel maestro.

- **Dirección del equipo:** https://loky98.github.io/planificador-minutas-icbf/ (GitHub Pages).
- No necesita instalar nada ni iniciar sesión. Funciona en Chrome o Edge actualizados.
- Para probar cambios del código antes de subirlos: doble clic en `iniciar.bat` (abre una copia en `http://localhost:8765`).

## Dónde queda cada cosa
| Qué | Dónde vive |
|---|---|
| **Base publicada**: alimentos (TCAC), recetas con ingredientes y gramos por grupo, grupos, metas, ciclos de referencia | `docs/data/base.json` en el repositorio. Todo el equipo la ve igual |
| **Mis cambios** a la base (recetas, gramos, precios… editados en la página) | Solo en el navegador de quien los hizo, hasta que se **publiquen** |
| **Planes** | Solo en el navegador donde se crearon. Se comparten descargándolos como archivo |

> Los datos del navegador se pierden si se borran los «datos de sitios» o se usa una ventana de incógnito. **Descargue un respaldo** con frecuencia (pestaña *Compartir y respaldos*).

## Pestañas
- **Planes**: lista de planes, crear, abrir, duplicar, descargar, eliminar (va a la papelera).
- **Recetas**: la lista muestra solo el nombre de cada receta; las que tienen **variaciones** aparecen una sola vez con el número de variaciones. Buscar por nombre, código o ingrediente; editar nombre, componente, tipo y procedimiento; agregar, quitar u ordenar ingredientes; **gramos (peso bruto) por grupo**; ver el aporte y el costo por porción. Crear, duplicar y eliminar recetas. Los filtros «Sin gramos para…» muestran las recetas que faltan para un grupo.
- **Alimentos y precios**: composición por 100 g, % comestible, **unidad de compra y precio** (se editan en la misma tabla). Nuevo, editar, eliminar (solo si ninguna receta lo usa). *Descargar lista (CSV)* abre en Excel; *Importar precios (CSV)* acepta columnas `codigo;precio;unidad` (con o sin encabezado).
- **Grupos y metas**: grupos con gramos propios (crear uno nuevo los calcula con la minuta patrón ICBF o con gramos de otro × un factor, y copia si quiere el ciclo de referencia; «Ver porciones» muestra el anexo) y las metas diarias de los 42 grupos de edad ICBF (minuta patrón, RIEN, UL).
- **Compartir y respaldos**: mis cambios (ver, deshacer uno por uno, descargar, importar, descartar), **publicar la base**, descargar/importar planes, papelera, respaldo completo y descarga del maestro en Excel.

### Variaciones de una receta
Una variación es la misma receta con otro corte (picado, en trocitos, entero, en filete), otro tiempo de comida (desayuno o merienda, con otro gramaje) u otra edad. Cada variación es una receta con su propio código, que es lo que usan los planes y los formatos; en *Recetas* se ven juntas como botones arriba del editor.
- **+ Nueva variación** copia la preparación y los ingredientes de la variación abierta. Se eligen los grupos que la usarán (botones 6-8 meses, 9-11 meses, Desde 1 año…) y, si se marca, esos grupos dejan de usar la variación actual y sus ciclos de referencia pasan a la nueva. Desmárquelo cuando la nueva sea para los mismos grupos con otro gramaje (desayuno y merienda).
- Los campos **Receta** (nombre que agrupa) y **Variación** (qué la distingue) se pueden cambiar a mano; **Nombre completo** es el que sale en la minuta y la guía de preparaciones.
- Ejemplos en la base: *Huevo duro* (R098 picado 6-8 meses, R097 en trocitos 9-11 meses, R210 entero desde 1 año), *Carne de cerdo con pimentón* (R027, R028, R211 en filete desde 1 año), *Leche entera* (R192–R195, una por tiempo de comida) y *Queso campesino* (R199 desayuno, R198 refrigerio).
- En el anexo de minuta patrón el pan, las galletas y el ponqué tienen el mismo peso en desayuno y en refrigerio; si el equipo usa otro gramaje en la merienda, se crea una variación y se ajustan sus gramos.

Los elementos cambiados se marcan **nuevo**, **editado** o **eliminado** hasta publicarlos.

## Grupos de edad
La lista trae los **42 grupos de Recomendaciones** (6 meses a mayores de 60 años, gestantes, lactantes, DIMF, CRN, con y sin bienestarina).
- **15 grupos con gramos propios**: 6–8 y 9–11 meses (gramos del maestro) y los 13 grupos «protección sin bienestarina» del **anexo de minuta patrón ICBF A14.G36.PP**: 1–3, 4–5, 6–8, 9–13, 14–17, 18–59 y mayores de 60 años, y gestantes y lactantes de 9–13, 14–17 y mayores de 18 años. Cada uno tiene su columna de gramos en todas las recetas y un ciclo de referencia de 28 días.
- **Cómo se calcularon**: cada receta tiene una *porción* de la minuta patrón (verduras, cereal, carne roja, pollo o pescado, fruta, leche del desayuno, etc.), que se deduce del componente y del ingrediente principal o se elige en *Recetas*. Gramos del grupo = gramos de 9–11 meses × porción neta del grupo ÷ porción neta de 9–11 (o de 6–8, si la receta solo tiene esos). El aceite de los platos sigue la porción de aceite. Ejemplo: arroz 15 g en 9–11 → 25 g en 1–3 años → 60 g en gestantes mayores de 18.
- **Lácteos desde 1 año**: recetas nuevas de leche entera (desayuno, refrigerio, cena y refrigerio nocturno), yogur, kumis y queso campesino, más queso y carne desmechada para el desayuno y ponqué, con las cantidades del anexo. La fórmula de continuación queda solo para menores de 1 año. La leche se registra en cc como si fueran gramos.
- **Ciclos de referencia** de los 13 grupos desde 1 año (propuesta del 12/12/2026, `scripts/proponer_ciclos.js`): la estructura de cada día sale de la minuta patrón del grupo (tiempos, componentes y frecuencias de carne roja, vísceras, pollo, pescado y leguminosa) y se eligen primero las variaciones para mayores y las recetas nuevas, sin repetir receta en el mismo tiempo en la semana y cuidando el máximo tolerable (UL) de cada día. Cubren en promedio entre 89 y 95 % de las calorías de la minuta patrón: son un **punto de partida**; los platos con textura de bebé llevan la nota «Revisar textura para la edad». Para regenerarlos después de cambiar recetas: `node scripts/proponer_ciclos.js --escribir` (reemplaza los ciclos de esos 13 grupos).
- **Recetas nuevas**: en *Recetas*, con los gramos de 9–11 meses puestos, el botón **Completar gramos con la minuta patrón** llena los demás grupos vacíos. *Grupos y metas → Ver porciones* muestra el anexo de cada grupo.
- **Los otros 27 grupos** (con bienestarina, 3 tiempos, DIMF, CRN): no están en el anexo; se planean escalando los gramos de un grupo con gramos propios × un factor (sugerido por calorías).
- Para darle gramos propios a uno de ellos: en el plan, **Guardar en la base**, o créelo en *Grupos y metas* (si la etiqueta está en el anexo, se calcula con la minuta patrón). Después ajuste los gramos en *Recetas*.

## Armar un plan
1. **+ Nuevo plan**: nombre, grupo de edad (a la derecha, sus metas), duración (máximo 42 días), tiempos de comida y punto de partida: *ciclo de referencia* de un grupo, *un plan guardado* o *en blanco*. Si el plan es más largo que el origen, el ciclo se repite.
2. **Calendario**: una semana a la vez; filas = tiempo de comida y componente, columnas = días.
   - **+** en una casilla: buscar y elegir receta (filtrada por el componente, con el efecto en las calorías del día).
   - **Clic en un plato**: ingredientes, gramos y procedimiento; cambiar, quitar, nota o **repetir en otros días**.
   - **Arrastrar** mueve; con **Ctrl** copia. **Copiar/Pegar** día o semana. **↶ ↷** (Ctrl+Z / Ctrl+Y). Todo se guarda solo.
3. **Panel derecho**: % de cubrimiento del día y del promedio del ciclo frente a la minuta patrón. Verde: calorías y macros 90–110 %, micros desde 90 % sin superar el UL. Ámbar: cerca. Rojo: fuera o sobre el UL. Las alertas llevan al día.
4. **Exportar formatos ICBF**: descarga un `.zip` con el Ciclo de menús (F2.G36.PP), la Formulación de minutas (una hoja por día, con fórmulas, F4.G6.PP) y la Guía de preparaciones (F5.G36.PP). Se generan en el navegador con el mismo programa en Python de antes (Pyodide). La primera vez descarga unos 15 MB y tarda 20–40 s.
5. **Guardar en la base** (opcional): deja el plan como ciclo de referencia del grupo (o crea el grupo, si era escalado).

## Publicar cambios para el equipo
1. Recargue la página y revise *Compartir y respaldos → Mis cambios*.
2. **Descargar base.json**.
3. En GitHub, carpeta `docs/data` → **Add file → Upload files**, suba el archivo con el nombre exacto `base.json` y pulse **Commit changes** (necesita permiso de escritura en el repositorio).
4. En 1–2 minutos queda publicado. Cada persona lo recibe al recargar; sus cambios ya incluidos desaparecen solos de «Mis cambios».

Para pasar cambios a una compañera **sin publicarlos**: *Descargar mis cambios* → ella usa *Importar archivo…*. Igual con los planes (botón *Descargar* en la lista o *Descargar todos los planes*).

## Límites de GitHub Pages en este flujo
- **No hay servidor ni base de datos compartida.** Cada navegador guarda sus propios planes y cambios; no se sincronizan solos. Compartir = descargar/importar archivos o publicar `base.json`.
- **Publicar requiere subir el archivo a GitHub** (cuenta con permiso de escritura). No se puede publicar desde la página misma sin guardar una clave en el navegador, cosa que no se hace por seguridad.
- **Si dos personas publican**, la última reemplaza a la anterior. La página avisa si hay una base más nueva antes de descargar; publique siempre desde una página recién recargada.
- **El sitio es público**: cualquiera con el enlace ve la página, la base de recetas y las plantillas (sin la firma escaneada). Los planes y cambios no publicados nunca salen del navegador. Con una cuenta gratuita de GitHub, Pages solo funciona con repositorios públicos.
- **No se puede recalcular con Excel** en el navegador: los archivos llevan fórmulas y Excel las calcula al abrirlos. Los logos de las plantillas no aparecen en los archivos generados (igual que con los scripts anteriores).
- **Exportar necesita internet** (descarga Python desde cdn.jsdelivr.net) y un navegador de escritorio con memoria suficiente.
- Los datos de `http://localhost:8765` (`iniciar.bat`) y los del sitio publicado son independientes.

## Para quien mantiene el repositorio
- `docs/` es el sitio: `index.html`, `estilos.css`, `js/` (app.js = planificador, catalogos.js = pestañas, almacen.js = datos en el navegador, exportador*.js = generador con Pyodide), `py/` (copia de los scripts), `plantillas/` (sin firma), `data/base.json`.
- Minuta patrón: `.venv\Scripts\python scripts\minuta_patron.py "<anexo.xlsx>" --escribir` guarda las porciones del anexo en `base.json`, y `node scripts\aplicar_minuta_patron.js --escribir` crea los grupos que falten (gramos, recetas de lácteos y ciclos) con la misma lógica de la página.
- Si cambia `scripts/maestro.py`, `scripts/generar_formatos.py` o las plantillas: `.venv\Scripts\python scripts\preparar_web.py` actualiza `docs/py` y `docs/plantillas` (quita la firma).
- `scripts\preparar_web.py --desde-maestro` rehace `base.json` desde un Excel maestro (**reemplaza la base publicada**).
- Los planes de la versión local anterior (`Planes\*.json`) se cargan con *Compartir y respaldos → Importar archivo…*.
