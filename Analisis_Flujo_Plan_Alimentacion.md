# Análisis del flujo de trabajo del plan de alimentación (ICBF, 6 a 11 meses)

> Documento elaborado a partir de la revisión de los 5 archivos de `Documentacion inicial/`. No se modificó ningún archivo original.

---

## 1. Resumen en una frase

**El Ciclo de Menús dice *qué* plato se sirve cada día; la Guía de Preparaciones dice *cómo* se hace ese plato y *cuántos gramos* lleva; el Documento de Formulación toma esos gramos, los cruza con la Tabla de Composición de Alimentos (TCAC) y calcula si el día cumple las Recomendaciones nutricionales del grupo de edad.**

```mermaid
flowchart LR
    TCAC[("Tabla de composición<br/>(TCAC: código → nutrientes por 100 g)")]
    REC[("Recomendaciones<br/>(RIEN, minuta patrón, UL por grupo de edad)")]
    CICLO["Ciclo de Menús<br/>28 días × tiempo de comida × componente<br/>= NOMBRE DE PREPARACIÓN"]
    GUIA["Guía de Preparaciones<br/>preparación → ingredientes + gramos por grupo + procedimiento"]
    DIA["Hojas 'Día N' (Formulación)<br/>preparación → código TCAC → peso bruto/neto → nutrientes → costo"]
    COB{"% de cubrimiento<br/>¿cumple 90–110 %?<br/>¿supera UL?"}
    INT["Lista de intercambios<br/>(sustituciones equivalentes)"]

    CICLO -- "nombre del plato" --> GUIA
    CICLO -- "Semana s, Día d → Día N = (s-1)·7+d" --> DIA
    GUIA -- "ingredientes y gramos" --> DIA
    TCAC -- "VLOOKUP(código)" --> DIA
    REC -- "VLOOKUP(grupo de edad U5)" --> COB
    DIA -- "totales del día" --> COB
    COB -- "no cumple: ajustar gramos o plato" --> GUIA
    COB -- "no cumple: cambiar plato" --> CICLO
    INT -. "alternativas" .-> CICLO
```

---

## 2. Ficha de cada archivo

### 2.1 `f2.g36.pp_formato_ciclo_de_menus_v1_0 6 a 8 meses.xlsx` → **Ciclo de Menús 6–8 meses**
- **Hoja:** `CICLO DE MENUS`.
- **Estructura:** 4 semanas × 7 días = **28 menús**. Cada semana es un bloque de columnas:
  - Semana 1: columnas **AE–AR** · Semana 2: **AT…** · Semana 3: **BI…** · Semana 4: **BX…**
  - (Los bloques A–N y P–AC corresponden a 0–2 y 3–5 meses con "Fórmula de iniciación": son residuos de la plantilla.)
- **Filas:** *tiempo de comida* (DESAYUNO, REFRIGERIO MAÑANA, ALMUERZO, REFRIGERIO TARDE, COMIDA/CENA) y debajo, el *componente* (LÁCTEO, PROTEÍNA, FRUTA, VERDURAS, CEREAL O DERIVADO, TUBÉRCULOS/RAÍCES/PLÁTANOS, CARNES, LEGUMINOSAS, AGUA).
- **Celdas:** sólo texto → **nombre de la preparación** (ej.: *"Huevo duro picado"*, *"Compota de mango"*).
- No tiene fórmulas.

### 2.2 `Ciclo_de_Menus_9_a_11_meses_ICBF_Armonizado_Final.xlsx` → **Ciclo de Menús 9–11 meses**
- Misma estructura (Semana 1 en A–N, Semana 2 en P…, Semana 3 en AE…, Semana 4 en AT…).
- **"Armonizado"**: conserva los mismos platos base del ciclo de 6–8 meses pero:
  - Cambia la **textura** (*"picado finamente"* → *"picado en trocitos"*, *purés* → *bastones*).
  - Agrega el componente **CEREAL O DERIVADO** en desayuno y refrigerios (arepa, pan, galletas).
- Ejemplo Día 1 – Desayuno: 6–8 m = *Huevo duro picado + Compota de mango*; 9–11 m = *Huevo duro en trocitos + Arepa de maíz blanco picada + Mango picado en cubitos*.

### 2.3 `_formato_guia_de_preparaciones_v1 6 A 11 MESES.xlsx` → **Guía de Preparaciones (recetario estandarizado)**
| Col | Contenido |
|---|---|
| A | **Nombre de la preparación** (igual al texto del Ciclo) — o, en filas de título, el *tipo* (PROTEÍNA DESAYUNO, CEREAL O DERIVADO DESAYUNO, FRUTA…) |
| B | **Ingrediente** con el *nombre* de la TCAC (ej.: *"Huevo de gallina, entero, crudo"*) |
| C | Peso bruto (g) para **6–8 meses** |
| D | Peso bruto (g) para **9–11 meses** |
| E | Total = `SUM(C:D)` |
| F | Procedimiento (paso a paso de preparación) |

- Un **0** en C o D significa que esa preparación no se usa en ese grupo (ej.: *Huevo duro en trocitos* = 0 g en 6–8 y 50 g en 9–11).
- Una preparación ocupa varias filas: una por ingrediente (ej.: *Huevos pericos* = huevo 50 g + tomate 10 g + cebolla junca 15 g + aceite 2 g).

### 2.4 `10. Documento formulación de minutas ICBF (2) 6 - 8 meses.xlsx` → **Motor de cálculo 6–8 meses**
| Hoja | Para qué sirve |
|---|---|
| `Tabla de composicion` | TCAC: ~1.678 alimentos. Col A = **código** (A001, J004, c051, 1998…), B = nombre, D = % parte comestible, F = kcal, H = proteína, I = lípidos, J = carbohidratos, N = calcio, O = hierro, P = sodio, S = zinc, AB = vitamina A, AG–AI = unidad/precio (vacías). Rango con nombre **`FORMATOICBF`** = A2:AI1688. |
| `Recomendaciones` | Por grupo de edad (col A): **RIEN** (B–M), **Aporte minuta patrón** (N–AB) y **UL / máximo permitido** (AC–AG). |
| `6-8 m Día 1` … `Día 28` | **Análisis nutricional de cada menú** (uno por día del ciclo). Ver detalle abajo. |
| `ANÁLISIS NUT Menor/Mayor 1 año` | Plantilla en blanco del mismo análisis. |
| `CICLO DE MENUS`, `GUÍA DE PREPARACIONES`, `LISTA DE INTERCAMBIOS` | Plantillas vacías (el contenido real está en los archivos independientes). |
| `INSTRUCCIONES…` | Instructivos oficiales de diligenciamiento. |

**Estructura de una hoja "Día N":**

| Col | Campo | Origen |
|---|---|---|
| A | Tiempo de comida | Digitado (DESAYUNO, REFRIGERIO AM, ALMUERZO, REFRIGERIO PM, CENA) |
| B | Nombre de la preparación | Digitado (= Ciclo de Menús) |
| C | **Código TCAC** | Digitado (llave hacia la Tabla de composición) |
| D | Ingrediente | `=VLOOKUP(C, FORMATOICBF, 2)` |
| E | **Peso bruto (g)** | Digitado (= Guía de Preparaciones) |
| F | Peso neto (g) | `=VLOOKUP(C, FORMATOICBF, 4) * E / 100` (aplica % parte comestible) |
| G–S | Calorías, proteína, grasa, carbohidratos, vit. A, calcio, hierro, zinc, sodio | `=VLOOKUP(C, FORMATOICBF, k) * F / 100` (k = 6, 8, 9, 10, 28, 14, 15, 19, 16) |
| U, V, W | Unidad de compra, costo, **costo unitario** | U y V digitados; `W = E * V / U` |
| Fila 44 | **Aporte total del día** | `SUM` de cada nutriente y del costo |
| Fila 45 | Aporte de la minuta patrón | `VLOOKUP($U$5, Recomnutrientes, …)` |
| Fila 46–47 | RIEN y **UL** (máximo) | `VLOOKUP($U$5, Recomendaciones…)` |
| Fila 48 | **% de cubrimiento** | `= Total / Minuta patrón` |
| **U5** | **Grupo de edad** | Llave hacia Recomendaciones (ej.: *"6 - 8 meses protección sin bienestarina"*) |

### 2.5 `10. Documento formulación de minutas ICBF (2) 9-11 meses.xlsx` → **Motor de cálculo 9–11 meses**
- Idéntico al anterior, con **U5 = "9 - 11 meses protección sin bienestarina"** y los gramos/platos del ciclo de 9–11 meses.
- Las hojas siguen llamándose `6-8 m Día N` (nombre heredado, pero el contenido es de 9–11).

---

## 3. Mapa de relaciones (columna ↔ columna, fila ↔ fila)

| # | Desde | Hacia | Llave | Ejemplo verificado |
|---|---|---|---|---|
| 1 | **Ciclo**: Semana *s*, columna "DÍA *d*" | **Formulación**: hoja `Día N` | N = (s − 1)·7 + d | Semana 1, Día 1 → hoja `Día 1` |
| 2 | **Ciclo**: fila *tiempo de comida* | **Día N** col A (bloque de filas) | Texto del tiempo | ALMUERZO → filas 17–29 del Día 1 (6–8 m) |
| 3 | **Ciclo**: celda (componente) = nombre del plato | **Día N** col B | Nombre de la preparación | *"Compota de mango"* |
| 4 | **Ciclo**: nombre del plato | **Guía** col A | Nombre de la preparación | *"Compota de mango"* en la Guía |
| 5 | **Guía** col B (ingrediente, filas bajo el plato) | **Día N** col D (filas bajo el plato) | Nombre TCAC ↔ código TCAC (col C) | *Mango común, crudo* ↔ `c051` |
| 6 | **Guía** col C (6–8) o D (9–11) | **Día N** col E (peso bruto) | Ingrediente + grupo | Compota de mango 80 g; Compota de durazno 48 g; Croissant (9–11) 6 g |
| 7 | **Día N** col C (código) | **Tabla de composición** col A | Código TCAC | `J004` = huevo; `1998` = fórmula de continuación |
| 8 | **Tabla de composición** col D (% comestible) | **Día N** col F (peso neto) | Código | — |
| 9 | **Tabla de composición** cols nutrientes | **Día N** cols G–S | Código | — |
| 10 | **Día N** celda U5 (grupo de edad) | **Recomendaciones** col A | Texto exacto del grupo | *"9 - 11 meses protección sin bienestarina"* |
| 11 | **Día N** fila 44 (totales) | **Día N** fila 48 (% cubrimiento) | Mismo nutriente | `G48 = G44 / G45` |
| 12 | **Lista de intercambios** (grupo → alimento → intercambio) | **Ciclo / Guía** | Grupo de alimento | Plantilla aún vacía |

### Cómo se lee en la práctica (Día 1, 6–8 meses, Almuerzo)
1. El **Ciclo** (Semana 1, Día 1, ALMUERZO) dice: *Acelga al vapor picada · Espagueti guisado · Puré de papa · Pechuga de pollo asada picada finamente*.
2. La **Guía** dice que *Espagueti guisado* lleva pasta + cebolla cabezona + tomate + ajo + aceite de girasol, con su procedimiento.
3. La hoja **Día 1** repite esos ingredientes con su **código TCAC** (A072 pasta, B027 cebolla, B103 tomate, B009 ajo, D004 aceite) y su **peso bruto** (16 / 7,5 / 15 / 0,1 / 2 g).
4. Con el código, Excel trae de la **TCAC** las calorías, proteína, etc. y las multiplica por el peso neto.
5. La fila 44 suma el día y la fila 48 lo compara con la **minuta patrón** del grupo (U5).

---

## 4. Campos clave para entender los archivos

| Campo | Por qué es clave |
|---|---|
| **Grupo de edad** (U5) | Define qué metas nutricionales se usan y qué columna de gramos de la Guía aplica. Debe coincidir *exactamente* con la col A de Recomendaciones. |
| **Semana / Día → N.º de menú** | Une el Ciclo con la hoja Día N. |
| **Tiempo de comida** | Agrupa las preparaciones (desayuno, refrigerios, almuerzo, cena). |
| **Componente** | Garantiza que cada tiempo cumpla la minuta patrón (lácteo, proteína, fruta, cereal…). |
| **Nombre de la preparación** | Llave *textual* entre los 3 tipos de archivo. Cualquier diferencia de escritura rompe la relación. |
| **Código TCAC** | Llave hacia la composición nutricional. |
| **Peso bruto** | El dato que más se ajusta; determina nutrientes y costo. |
| **% parte comestible** | Convierte peso bruto → peso neto. |
| **% de cubrimiento** | Resultado final: indica si el menú cumple. |

### Problemas detectados en los archivos actuales
1. **Duplicación manual**: el nombre del plato se escribe en 3 lugares (Ciclo, Guía, Día N) y los gramos en 2 (Guía y Día N), **sin fórmulas que los vinculen**. Cambiar un gramo en la Guía no cambia el análisis.
2. **Llaves distintas**: la Guía identifica ingredientes por *nombre*; las hojas Día, por *código*. No hay una llave común directa.
3. **Vínculos rotos**: el rango con nombre `Recomnutrientes` apunta a un libro externo (`[2]Recomendaciones`) y `TCA_2015` está en `#REF!`. Al abrir en otro equipo puede dar errores o valores viejos.
4. **Nombres inconsistentes**: hojas `6-8 m Día N` dentro del libro de 9–11 meses; errores de digitación (*"Arroz blannco"*, *"freijoa"*) que impedirían una búsqueda automática por nombre.
5. **Archivo inflado**: la hoja de la Guía tiene 16.381 columnas "usadas" (formato basura), lo que la hace pesada.
6. **Costos vacíos**: las columnas de precio de la TCAC (AG–AI) y la unidad/costo de compra de las hojas Día están sin diligenciar.

---

## 5. Guía paso a paso para elaborar los archivos (proceso de la nutricionista)

1. **Definir el contexto**: programa, unidad de servicio, grupo étnico, **grupo de edad** y número de tiempos de comida.
2. **Consultar las metas** en `Recomendaciones`: RIEN, aporte de la minuta patrón y UL para el grupo.
3. **Diseñar el Ciclo de Menús (28 días)**: por cada día y tiempo de comida, llenar cada *componente* con una preparación. Reglas prácticas: no repetir el mismo plato en la misma semana, alternar carnes (res, pollo, cerdo, pescado, vísceras), incluir leguminosas, variar colores de frutas y verduras, y respetar la textura según la edad.
4. **Estandarizar cada preparación en la Guía**: ingredientes (nombre TCAC), **peso bruto por grupo de edad** y procedimiento.
5. **Codificar**: buscar el **código TCAC** de cada ingrediente.
6. **Construir la hoja Día N**: copiar cada preparación del día con sus ingredientes, códigos y pesos brutos (las fórmulas calculan neto, nutrientes y totales).
7. **Revisar el % de cubrimiento**: meta habitual ≈ **90–110 %** de la minuta patrón para energía y macronutrientes, y **ningún micronutriente por encima del UL** (vitamina A, calcio, hierro, zinc, sodio).
8. **Ajustar**: si no cumple, cambiar gramos en la Guía (y en el Día N) o cambiar el plato en el Ciclo; volver al paso 7.
9. **Costear**: unidad y costo de compra → costo por día.
10. **Lista de intercambios**: registrar alimentos equivalentes por grupo para sustituciones.
11. **Repetir para el otro grupo de edad** (armonizando: mismo plato base, distinta textura y cantidad).
12. **Firmas y aprobación** (Nutricionista EAS / Nutricionista ICBF, fecha).

---

## 6. Cómo automatizar: un cambio → se actualiza todo

### 6.1 La idea central: **una sola fuente de verdad**
Hoy cada archivo es un *documento*. Para automatizar, los datos deben vivir **una sola vez** en tablas, y los formatos ICBF se **generan** a partir de ellas.

```mermaid
erDiagram
    ALIMENTOS ||--o{ RECETA_INGREDIENTE : "codigo_tcac"
    RECETAS ||--o{ RECETA_INGREDIENTE : "id_receta"
    RECETAS ||--o{ CICLO : "id_receta"
    GRUPOS_EDAD ||--o{ CICLO : "grupo"
    GRUPOS_EDAD ||--o{ RECETA_INGREDIENTE : "gramos por grupo"
    GRUPOS_EDAD ||--|| RECOMENDACIONES : "metas"

    ALIMENTOS { string codigo_tcac PK
                string nombre
                float pct_comestible
                float kcal_proteina_grasa_etc
                float precio_unidad }
    RECETAS { string id_receta PK
              string nombre_6_8
              string nombre_9_11
              string componente
              string procedimiento }
    RECETA_INGREDIENTE { string id_receta FK
                         string codigo_tcac FK
                         float gramos_6_8
                         float gramos_9_11 }
    CICLO { int semana
            int dia
            string tiempo_comida
            string componente
            string id_receta FK }
    RECOMENDACIONES { string grupo PK
                      float metas_y_UL }
```

Con este modelo:
- **Cambiar un plato** = cambiar un `id_receta` en la tabla `CICLO` → se actualizan el Ciclo de menús, la hoja Día N y la Guía.
- **Cambiar una cantidad** = cambiar un gramo en `RECETA_INGREDIENTE` → se actualizan la Guía y **todos** los días donde aparece ese plato.
- El **% de cubrimiento** se recalcula automáticamente y puede mostrarse en semáforo.

### 6.2 Opciones comparadas

| Opción | Ventajas | Desventajas | Cuándo usarla |
|---|---|---|---|
| **A. Solo Excel (fórmulas)** con libro maestro + `XLOOKUP`/`FILTER` (Excel 365) | Sin instalar nada; la nutricionista ya domina Excel | Replicar el diseño exacto de los formatos ICBF con fórmulas dinámicas es frágil; 28 hojas Día con fórmulas complejas | Si sólo hay 1 persona y pocos ciclos al año |
| **B. Excel maestro + script Python (recomendada)** | Los datos se editan en Excel (tablas simples); un clic/comando **genera** los 5 archivos con el formato oficial intacto; valida errores (códigos inexistentes, UL superado, platos repetidos) | Requiere Python instalado (o un .exe empaquetado) | **Ahora**: máxima ganancia con poco esfuerzo |
| **C. Google Sheets + Apps Script** | Colaborativo, en la nube | Rendimiento limitado con 1.700 alimentos × 28 días; exportar al formato ICBF exacto es más laborioso | Si trabajan varias personas a la vez y no hay quien mantenga Python |
| **D. Aplicación web** (Streamlit, o Next.js + base de datos) | Una sola pantalla: elegir plato, ver nutrientes y costo en vivo, historial, varios grupos/centros, exportar Excel/PDF | Mayor costo de desarrollo y mantenimiento | **Después**, si el volumen crece (varias nutricionistas, muchos grupos, muchos centros) |

### 6.3 Recomendación por fases

**Fase 1 – Libro maestro + generador (2–3 semanas de trabajo)**
1. Crear `Maestro_Plan_Alimentacion.xlsx` con hojas-tabla: `Alimentos` (TCAC + precios), `Recetas`, `Receta_Ingredientes` (código + gramos 6–8 + gramos 9–11), `Ciclo` (semana, día, tiempo, componente, id_receta), `Recomendaciones`.
2. **Migrar automáticamente** los datos actuales: leer los 56 Días N (ya tienen código + gramos) y la Guía (procedimientos) para poblar el maestro, detectando diferencias entre Guía y Día N.
3. Script `generar.py` que, desde el maestro, produce:
   - Ciclo de menús 6–8 y 9–11 (formato f2.g36),
   - Guía de preparaciones 6–11,
   - Documento de formulación con las 28 hojas Día N **con sus fórmulas** (siguen siendo auditables por el ICBF),
   - un **tablero de validación**: % de cubrimiento por día, promedio de los 28 días, alertas de UL, platos repetidos por semana y costo total.
4. Uso diario de la nutricionista: editar el maestro → ejecutar el generador → revisar el tablero → entregar.

**Fase 2 – Aplicación (opcional)**
- Misma estructura de datos (se migra el maestro a una base de datos).
- Funciones extra: búsqueda de alimentos de la TCAC, arrastrar platos al calendario de 28 días, sugerencias de sustitución con la lista de intercambios, escalado de cantidades por número de beneficiarios, historial de versiones y aprobación.

### 6.4 Respuesta directa: ¿aplicación o Excel?
**Empezar con Excel como fuente única + un generador automático (opción B).** Conserva la herramienta que la nutricionista conoce, mantiene los formatos oficiales del ICBF y elimina la doble digitación. Si después hace falta trabajo colaborativo o múltiples centros, el mismo modelo de datos se convierte en una aplicación sin rehacer el trabajo.

---

## 7. Fase 1 implementada: `Maestro_Plan_Alimentacion.xlsx` (versión 2, N grupos de edad)

El maestro se creó la primera vez con `python scripts/migrar_maestro.py`, que lee los originales sin modificarlos. Desde la versión 2 admite **cualquier número de grupos de edad, hasta 30**. Para el uso diario consulte [Guia_Uso_Maestro.md](Guia_Uso_Maestro.md).

| Hoja | Qué contiene | Qué se edita |
|---|---|---|
| `Resumen_Dias` | Grupo elegido en **B3** (lista): totales y % de cubrimiento de cada día (verde/rojo), más una tabla con el promedio diario de todos los grupos | Solo B3 |
| `Grupos` | Una fila por grupo: código, nombre, etiqueta de `Recomendaciones`, días del ciclo y activo | Todo (agregar grupos) |
| `Ciclo` | Una fila por grupo × día × tiempo × componente, con el **ID de receta** (lista) y sus nutrientes | Grupo, día, tiempo, orden, componente, ID y texto libre |
| `Recetas` | Catálogo único (191 recetas): nombre, componente, tipo, procedimiento, usos y calorías por grupo | Nombre, componente, tipo y procedimiento |
| `Receta_Ingredientes` | Código TCAC y una columna **"Peso bruto <grupo> (g)"** por grupo; % comestible y nutrientes por 100 g calculados | ID, orden, código y gramos |
| `Alimentos` | TCAC (1.675 alimentos) más unidad y costo de compra | Alimentos nuevos y precios |
| `Recomendaciones` | Minuta patrón, RIEN y UL por grupo | Solo con valores oficiales nuevos |
| `Referencia_Original` / `Diferencias` | Totales originales y hallazgos de la migración | Solo "Revisado" |

Las fórmulas ya están preparadas en miles de filas vacías y usan columnas completas: agregar un alimento, una receta, un ingrediente o un plato es **escribir en la siguiente fila amarilla vacía**.

**Validación realizada**
- 55 de 56 días dan **exactamente** el mismo total de calorías que los originales.
- El día restante (9–11 m, Día 14) difiere en 9 kcal por un **error del original**: la celda F47 tiene el peso neto del aceite digitado a mano (1 g en vez de 2 g). El maestro usa el valor correcto.
- Conversión v1 → v2: los totales calculados por Excel coinciden con los del cálculo en Python en los 56 días (0 diferencias, 0 errores).

**Hallazgos principales en `Diferencias`**
- 41 nombres distintos entre el Ciclo y las hojas Día (ej.: *Arroz blannco*, *Compota de duranzo*, *Huevos revueltos* vs *Huevo revuelto*).
- 15 preparaciones analizadas que no aparecen en el Ciclo y 2 platos del Ciclo sin análisis.
- 37 recetas con gramos distintos según el día (se crearon como "(variante N)" para no alterar los totales).
- 40 recetas con gramos distintos entre la Guía y las hojas Día.

## 8. Generador de formatos oficiales ICBF

**Flujo de trabajo de la nutricionista**
1. Editar el maestro y revisar `Resumen_Dias` (elegir el grupo en B3).
2. Cerrar Excel y ejecutar desde la carpeta del proyecto (todos los grupos activos, o solo uno con `-Grupo`):
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\actualizar_formatos.ps1
   ```
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\actualizar_formatos.ps1 -Grupo 9-11
   ```
3. Tomar los archivos de `Salida\`:

| Archivo generado | Contenido |
|---|---|
| `Ciclo de menus - <nombre del grupo>.xlsx` | Formato F2.G36.PP: una semana por bloque (4 semanas para 28 días, 5 para 35…); solo aparecen los tiempos y componentes que el grupo usa |
| `Formulacion de minutas - <nombre del grupo>.xlsx` | Formato F4.G6.PP: una hoja `Día N` por día del ciclo, **con sus fórmulas** (VLOOKUP a la TCAC, totales, minuta patrón, RIEN, UL y % de cubrimiento). La etiqueta del grupo va en U5 |
| `Guia de preparaciones - <códigos>.xlsx` | Formato F5.G36.PP: una ficha por receta usada, con **una columna de gramos por grupo** |

Las plantillas son los archivos de `Documentacion inicial\` (para todos los grupos se usan las de 9–11 meses, que traen todos los componentes) y no se modifican.

**Correcciones que hace el generador respecto a los originales**
- El nombre `Recomnutrientes` apunta a la hoja local `Recomendaciones` (antes apuntaba a un libro externo) y se eliminaron los nombres rotos (`TCA_2015`, etc.).
- Los alimentos nuevos del maestro y los grupos que falten en `Recomendaciones` se agregan solos al libro de formulación.
- La fila "UL=" trae el **UL real**. En el original mostraba por error el valor de la minuta patrón.
- El costo unitario usa `IFERROR` para no mostrar `#DIV/0!` cuando no hay precio.

**Validación (`scripts/validar_salida.py`)**
- Las hojas Día generadas dan los mismos 9 nutrientes que el maestro y no tienen errores de fórmula.
- Cada plato del ciclo aparece en el Ciclo de menús y cada receta usada aparece en la Guía.
- Prueba con grupos nuevos, hecha en una copia del maestro:
  - "1 a 3 años" creado desde 9–11 m con escalado (factor 1,43; 1.182 kcal/día de promedio);
  - "4 a 5 años" con 35 días de ciclo.
  - Ambos se generaron y validaron sin errores.

**Scripts**

| Script | Función |
|---|---|
| `scripts/maestro.py` | Biblioteca común: lee y escribe el maestro v2 |
| `scripts/crear_grupo.py` | Crea un grupo nuevo copiando el ciclo y los gramos de otro (con escalado opcional) |
| `scripts/reconstruir_maestro.py` | Vuelve a preparar fórmulas, listas y filas vacías del maestro (y convierte un maestro v1 a v2) |
| `scripts/generar_formatos.py` | Genera los formatos (`--grupo` para uno solo) |
| `scripts/recalcular_excel.ps1` | Recalcula un libro con Excel |
| `scripts/validar_salida.py` | Comprueba los formatos generados frente al maestro |
| `actualizar_formatos.ps1` | Recalcula, genera, recalcula y valida, en ese orden |
| `scripts/migrar_maestro.py` | Solo histórico: crea el maestro desde los originales. **Volver a ejecutarlo sobrescribe el maestro** (deja un respaldo) |

Todos los scripts que modifican el maestro dejan antes una copia en `respaldos\`.

## 9. Próximos pasos
1. Revisar con la nutricionista la hoja `Diferencias` y marcar lo revisado.
2. **Normalizar nombres** de preparaciones (corregir "Arroz blannco", "freijoa", etc.) directamente en `Recetas`.
3. Cargar unidades y costos de compra en `Alimentos` para obtener el costo por día.
4. Crear los grupos de edad que se necesiten (`crear_grupo.py`) y ajustar sus platos y gramos.
5. Pendiente: el formato ICBF de "ANÁLISIS NUT Mayor 1 año" (con distribución de macronutrientes, AMDR) no se genera. Por ahora, todos los grupos usan el diseño de hoja Día de menores de 1 año.
