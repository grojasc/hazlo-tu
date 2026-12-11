# El encargo, tal cual

Este es el pedido con el que se armó la versión de esta carpeta, copiado sin cambios.
Es largo y técnico a propósito: pide pruebas, reglas escritas y avisos en vez de cálculos en silencio.
Iba junto con unas reglas generales del repo (leer primero `cotizaciones/` como modelo, usar datos inventados con nombres genéricos,
escribir de tú, no tocar otras carpetas, revisar la página en el navegador a 1280 y 390 de ancho) que no se copian aquí.
Si solo quieres armarte tu propio tablero, usa el pedido corto de [PROMPT.md](PROMPT.md).

```
Herramienta 03: Tablero de ventas desde un CSV (`ventas/`)
Problema cotidiano: exportas las ventas del sistema o de la planilla a CSV o Excel y quieres ver en un minuto cómo va el mes, sin armar tablas dinámicas.
- `ventas/index.html`: corre 100 % en el navegador, sin servidor, nada se envía a ninguna parte. Única librería externa permitida: SheetJS, cargada solo al abrir un .xlsx (copia la forma y versión que usa `cotizaciones/index.html`). Gráficos en SVG hecho a mano, sin librerías.
- Entrada: 1 archivo CSV o Excel, arrastrando o eligiendo. Botón «Probar con ejemplo» que carga `ejemplo-ventas.csv` (inventado: unos 14 meses de ventas de una distribuidora chica de artículos de oficina y aseo, entre 1.500 y 3.000 líneas, que termine en un mes en curso a medias). Trae a propósito: devoluciones en negativo, algunas filas duplicadas exactas, fechas en dos formatos (dd-mm-aaaa y aaaa-mm-dd), montos con y sin separador de miles, una fila de totales al final, vendedor vacío en algunas filas. `?demo=1` carga el ejemplo solo.
- Detección de columnas: fecha, monto de la línea (o cantidad × precio unitario si no hay monto), producto, y opcionales cliente, categoría y vendedor o sucursal. Si no detecta bien, el usuario corrige con listas desplegables.
- Resultado:
  - Tarjetas: ventas del período, n.º de líneas, ticket promedio, y la variación en % contra el período anterior y contra el mismo período del año anterior (si hay datos). Cada tarjeta dice qué fechas compara. Si el último mes está a medias, compáralo contra los mismos días del mes anterior y del año anterior, y dilo («mes en curso: del 1 al 11»).
  - Ventas por mes en barras, con el mes a medias marcado como tal.
  - Top 10 productos y top 10 clientes (si hay columna), con su % del total; ventas por categoría y por vendedor si hay columna.
  - Selector de período: último mes completo, mes en curso, últimos 3 meses, año actual, todo.
  - Avisos, nunca corregir en silencio: filas duplicadas exactas (mostrarlas y dejar elegir si se cuentan; por defecto, se cuentan una vez y se dice), montos negativos (se restan, y las devoluciones se muestran aparte), fechas que no se pudieron leer, fechas ambiguas (03-04-2026: ¿3 de abril o 4 de marzo?; regla chilena dd-mm salvo que la misma columna muestre lo contrario; documenta la regla), filas de totales o subtotales (no se suman), montos vacíos, meses sin datos en medio.
  - Exportar a CSV el resumen por mes y el top de productos. Se imprime bien y se ve bien en celular.
- Números chilenos y de otros formatos: «1.234,5», «$ 12.990», «12990», «1,234.50». Puedes copiar las reglas de `cotizaciones/comparar.js`, pero no lo importes: cada herramienta se tiene que poder copiar sola.
- La lógica pura en `ventas/ventas.js` (leer números y fechas, detectar columnas, limpiar, agrupar por mes, producto y cliente, comparar períodos, detectar duplicados y totales), usada por la página, con pruebas en `ventas/test/ventas.test.mjs` (node:test). Deben pasar con `node --test` desde la raíz, junto con las que ya hay.
- `ventas/PROMPT.md`: el pedido corto que una persona que no programa pega en Claude, ChatGPT o Gemini para armarse su propio tablero, con la misma estructura que `cotizaciones/PROMPT.md`.
- `ventas/README.md` con la estructura de `PLANTILLA-HERRAMIENTA.md`.
- Capturas con Chrome headless (1280 de ancho y 390×844) de `ventas/?demo=1`, en `..\preview-hazlo\` (fuera del repo). Míralas tú y corrige lo que se vea mal (cortes, desbordes, textos encimados).
```
