# Guía de uso del Excel maestro (`Maestro_Plan_Alimentacion.xlsx`, versión 2)

## 1. La idea en una imagen

El maestro tiene **tres capas**. Usted escribe en las dos primeras y la tercera se calcula sola.

```mermaid
flowchart LR
    subgraph CAT["1. Catálogos (se llenan una vez, crecen poco)"]
        GR["Grupos<br/>(grupos de edad)"]
        AL["Alimentos<br/>(TCAC: nutrientes por 100 g)"]
        RE["Recetas<br/>(nombre, componente, procedimiento)"]
        RI["Receta_Ingredientes<br/>(qué lleva cada receta y cuántos gramos por grupo)"]
        RC["Recomendaciones<br/>(metas por grupo de edad)"]
    end
    subgraph PLAN["2. Planificación (lo que más se edita)"]
        CI["Ciclo<br/>(qué receta va en cada día y tiempo de comida, por grupo)"]
    end
    subgraph RES["3. Resultados (no se editan)"]
        RD["Resumen_Dias<br/>(% de cubrimiento del grupo elegido)"]
        SAL["Salida\\ (formatos ICBF)"]
    end
    GR --> RI
    GR --> CI
    AL --> RI --> RE --> CI --> RD
    RC --> RD
    CI --> SAL
```

**Regla de oro de los colores**

| Cómo se ve la celda | Qué es | ¿Se edita? |
|---|---|---|
| Fondo **amarillo**, texto **azul** | Dato que usted decide | **Sí** |
| Texto **negro** sin relleno | Fórmula | **No** (se recalcula sola) |
| Texto **verde** | Dato traído de otra hoja | **No** (se cambia en la hoja de origen) |

**Agregar filas es fácil.** Todas las hojas traen miles de filas vacías con las fórmulas ya puestas. Para agregar un alimento, una receta, un ingrediente o un plato, **escriba en la siguiente fila amarilla vacía**. No hace falta insertar ni copiar filas.
> No inserte ni elimine columnas. Para quitar una fila de datos, borre el contenido de sus celdas amarillas (Supr).

---

## 2. Hoja por hoja: qué tocar y qué no

### `Resumen_Dias` — el tablero (primera hoja)
| Celda o zona | ¿Editar? | Para qué sirve |
|---|---|---|
| **B3 Grupo** | **Sí (lista)** | Elija el grupo de edad que quiere revisar |
| E3 etiqueta / N3 días | No | Se traen de `Grupos` |
| Filas 6–7 | No | Minuta patrón (meta) y UL (máximo) del grupo |
| Tabla de días | No | Totales por día, % de cubrimiento (verde = dentro de la meta, rojo = fuera) y diferencia contra el total original |
| "Promedio diario de todos los grupos" | No | Calorías promedio por día de cada grupo, para comparar |

### `Grupos` — los grupos de edad
| Columna | ¿Editar? | Para qué sirve |
|---|---|---|
| A Código | Sí, al crear un grupo | Código corto y único (`6-8`, `9-11`, `1-3a`…). **No lo cambie después**: el Ciclo y los gramos lo usan |
| B Nombre | Sí | Aparece en los títulos y en el nombre de los archivos de `Salida\` |
| C Etiqueta | Sí (lista) | Debe ser **exactamente** un texto de la columna A de `Recomendaciones`. Define las metas |
| D Días del ciclo | Sí | 28 normalmente; 35 = 5 semanas, etc. |
| E Activo | Sí | "no" = el generador lo omite (salvo que lo pida con `-Grupo`) |
| F–H Comprobaciones | No | F debe decir **OK**: si dice "FALTA columna", falta la columna de gramos del grupo en `Receta_Ingredientes`. G y H cuentan las filas del ciclo y los ingredientes con gramos |

### `Ciclo` — el plan de menús (la hoja que más usará)
Una fila = un plato, en un día y un tiempo de comida, para un grupo de edad.

| Columna | ¿Editar? | Para qué sirve |
|---|---|---|
| **A Grupo** | Sí (lista) | Código de `Grupos`. Define qué columna de gramos se usa |
| B Semana / C Día semana | No | Se calculan a partir de D |
| **D Menú N° (Día)** | Sí | **Llave principal**: día 1 a 28 (o los días del grupo). Une el ciclo con la hoja "Día N" |
| E Tiempo de comida | Sí (lista) | DESAYUNO, REFRIGERIO AM, ALMUERZO, REFRIGERIO PM, CENA, REFRIGERIO NOCTURNO |
| F Orden | Sí | Orden del plato dentro del tiempo de comida |
| G Componente | Sí (lista) | Fila del Ciclo de menús en que se escribe el plato (LÁCTEO, PROTEINA, CEREAL O DERIVADO, FRUTA, VERDURAS…). Acepta otros textos |
| **H ID receta** | **Sí (lista)** | **Aquí se cambia el plato.** Debe existir en `Recetas` |
| I Preparación | No | Nombre de la receta (o el texto libre) |
| J Texto libre | Sí | Para platos sin receta ni nutrientes: "En la crema", "Agua…". Se usa solo si H está vacío |
| K Nota | Sí | Comentario libre (la migración y `crear_grupo` dejan aquí el origen de la fila) |
| L–U Nutrientes y costo | No | Fórmulas: gramos del grupo de la fila × composición del alimento |

### `Recetas` — catálogo de preparaciones (equivale a la Guía de preparaciones)
| Columna | ¿Editar? | Para qué sirve |
|---|---|---|
| A ID receta | Solo al crear una receta | Identificador único (R001…). **Nunca cambie el ID de una receta existente** |
| B Preparación | Sí | Nombre que aparecerá en el Ciclo, la Guía y las hojas Día |
| C Componente | Sí (lista) | Se usa para ordenar la Guía |
| D Tipo | Sí | Título de la sección en la Guía (ej. "PROTEÍNA DESAYUNO") |
| E Procedimiento | Sí | Texto del procedimiento en la Guía |
| F Usos en el ciclo | No | Cuántas filas del ciclo (todos los grupos) usan la receta |
| G… Calorías por grupo | No | Aporte de la receta con los gramos de cada grupo |

### `Receta_Ingredientes` — qué lleva cada receta y cuánto
| Columna | ¿Editar? | Para qué sirve |
|---|---|---|
| A ID receta | Sí | A qué receta pertenece el ingrediente |
| B Preparación | No | Nombre de la receta (comprobación visual) |
| C Orden | Sí | Orden del ingrediente en la Guía y en la hoja Día |
| D Código TCAC | Sí | Debe existir en `Alimentos`. Si E muestra **¿CÓDIGO?**, el código está mal |
| E Ingrediente, F % comestible, G–O nutrientes por 100 g, P costo/g | No | Se traen de `Alimentos` |
| **Q en adelante: "Peso bruto <grupo> (g)"** | **Sí** | **Aquí se cambian las cantidades**, una columna por grupo. 0 o vacío = el ingrediente no se usa en ese grupo |
| Encabezados amarillos vacíos de la fila 1 (después de la última columna de grupo) | Solo al crear un grupo a mano | Escriba ahí `Peso bruto <código> (g)` |

### `Alimentos` — Tabla de composición (TCAC)
| Columna | ¿Editar? | Para qué sirve |
|---|---|---|
| A Código | Solo en alimentos nuevos | Único. No cambie códigos existentes |
| B–L Nombre, % comestible y nutrientes por 100 g | Solo para corregir o agregar | Vienen de la TCAC oficial: un cambio afecta **todas** las recetas que usan ese alimento |
| M Unidad de compra / N Costo | **Sí** | Para calcular costos (hoy están vacías) |

### Hojas que no se tocan (o casi)
| Hoja | Qué se puede hacer |
|---|---|
| `Recomendaciones` | Solo actualizarla si el ICBF publica nuevos valores o agregar un grupo que no exista. **No cambie los textos de la columna A** |
| `Referencia_Original` | Nada (totales de los archivos originales) |
| `Diferencias` | Solo la columna "Revisado" |
| `LEEME` | Nada |

---

## 3. Cómo hacer las tareas más comunes

### Cambiar un plato del ciclo
`Ciclo` → fila del grupo, día y tiempo → columna **H**: elija otro ID. Revise `Resumen_Dias` con ese grupo en B3.

### Cambiar una cantidad
`Receta_Ingredientes` → filas de la receta → columna **"Peso bruto <grupo> (g)"**. El cambio se aplica a **todos los días** que usan esa receta en ese grupo.
> Para cambiar la cantidad solo en un día, cree una receta nueva (variante) y úsela en ese día.

### Agregar un alimento nuevo
1. `Alimentos` → siguiente fila vacía.
2. Escriba un **código nuevo y único** (ej. `X001`), el nombre, el % de parte comestible y los nutrientes por 100 g.
3. Ya puede usar ese código en `Receta_Ingredientes`. Al generar los formatos, el alimento se agrega solo a la Tabla de composición del libro de formulación.

### Agregar una receta nueva
1. `Recetas` → siguiente fila vacía → ID nuevo (ej. `R200`), nombre, componente, tipo y procedimiento.
2. `Receta_Ingredientes` → una fila **por ingrediente** (en las filas vacías del final) con ese ID, el orden, el código TCAC y los gramos de cada grupo que la use.
3. `Ciclo` → ponga el nuevo ID en el día y tiempo que desee.
4. Revise `Resumen_Dias` y genere los formatos.

### Agregar un plato a un día (sin quitar otro)
`Ciclo` → siguiente fila vacía → grupo, día, tiempo, orden, componente e ID. No importa que quede al final: el generador ordena por día, tiempo y orden.

### Plato sin nutrientes (agua, "En la crema")
`Ciclo` → deje H vacío y escriba el texto en J.

---

## 4. Grupos de edad

**Todo el ciclo depende del grupo de edad.** El grupo determina:
- las metas: minuta patrón, RIEN y UL, en `Recomendaciones`. La hoja ya trae todos los grupos del ICBF (1–3 años, 4–5 años, gestantes, etc.);
- las cantidades: una columna de gramos por grupo;
- la textura y los platos: por ejemplo, "picado finamente" en 6–8 m frente a "en trocitos" en 9–11 m;
- los componentes y tiempos de comida.

### Crear un grupo nuevo (recomendado: con el script)
Cierre el maestro en Excel y ejecute, desde la carpeta del proyecto:
```powershell
python scripts\crear_grupo.py --desde 9-11 --nuevo 1-3a --nombre "1 a 3 años" --etiqueta "1 a 3 años 11 meses protección sin bienestarina" --escalar
```
- Copia el ciclo del grupo de origen y crea la columna de gramos del nuevo grupo.
- Con `--escalar`, los gramos se multiplican por la relación de calorías entre las dos minutas patrón. De 9–11 m a 1–3 años el factor es 1,43. También puede usar `--factor 1.2`, o no escalar.
- Otras opciones:
  - `--dias 35` para un ciclo de otra duración;
  - `--sin-ciclo` para empezar el ciclo desde cero.
- Antes de escribir deja una copia del maestro en `respaldos\`.

Después:
1. Abra el maestro, elija el grupo nuevo en `Resumen_Dias!B3` y ajuste **platos** (`Ciclo`, filas de ese grupo) y **gramos** (su columna en `Receta_Ingredientes`) hasta que los días queden en verde.
2. Genere sus formatos: `actualizar_formatos.ps1 -Grupo 1-3a`.

> El escalado es solo un punto de partida. A partir de 1 año cambian la minuta patrón y algunos componentes (por ejemplo, la fórmula de continuación se reemplaza por leche). La decisión nutricional sigue siendo de la nutricionista.

### Crear un grupo a mano
1. `Grupos` → siguiente fila: código, nombre, etiqueta (lista), días y "sí".
2. `Receta_Ingredientes` → fila 1, primer encabezado amarillo vacío después de la última columna "Peso bruto…": escriba `Peso bruto <código> (g)` (ej. `Peso bruto 1-3a (g)`). En `Grupos`, la columna F debe pasar a **OK**.
3. Llene los gramos de ese grupo y agregue sus filas en `Ciclo`.
4. (Opcional) `python scripts\reconstruir_maestro.py` agrega la columna "Calorías <grupo>" en `Recetas` y vuelve a preparar las listas.

### Desactivar un grupo
`Grupos` → columna E = "no". Sus datos se conservan; el generador lo omite.

---

## 5. Generar los formatos ICBF

Cierre Excel y ejecute desde la carpeta del proyecto:
```powershell
powershell -ExecutionPolicy Bypass -File .\actualizar_formatos.ps1
```
Para generar solo un grupo (o varios separados por coma):
```powershell
powershell -ExecutionPolicy Bypass -File .\actualizar_formatos.ps1 -Grupo 1-3a
```
El script recalcula el maestro, genera los archivos en `Salida\`, los recalcula y valida que los totales de cada hoja Día coincidan con el maestro. Debe terminar en **`RESULTADO: OK`**. Los avisos en amarillo señalan, por ejemplo, un día sin platos o una receta sin gramos para el grupo.

| Archivo en `Salida\` | Uno por… |
|---|---|
| `Ciclo de menus - <nombre>.xlsx` | grupo |
| `Formulacion de minutas - <nombre>.xlsx` | grupo |
| `Guia de preparaciones - <códigos>.xlsx` | ejecución (una columna de gramos por grupo) |

## 6. Si algo se desordena
- **Fórmulas borradas, listas que no aparecen o filas insertadas a mano**: cierre Excel y ejecute `python scripts\reconstruir_maestro.py`. Rehace el libro con sus datos y deja un respaldo.
- **Volver a una versión anterior**: copie el archivo deseado de `respaldos\` sobre `Maestro_Plan_Alimentacion.xlsx`.
- **No ejecute `scripts\migrar_maestro.py`**: vuelve a crear el maestro desde los archivos originales y se perderían sus cambios (aunque deja un respaldo).

## 7. Limitaciones conocidas
- Máximo 30 grupos y 42 días por ciclo.
- Todas las hojas Día usan el diseño de análisis de **menores de 1 año**. El formato ICBF "ANÁLISIS NUT Mayor 1 año", con distribución de macronutrientes (AMDR), todavía no se genera.
- El Ciclo de menús y la formulación toman como plantilla los archivos de 9–11 meses.
- Si el ciclo de un grupo es más largo que 4 semanas, la firma escaneada de la plantilla solo aparece en las 4 primeras semanas.
