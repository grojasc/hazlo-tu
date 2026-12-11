# Hazte el tuyo: el prompt

Pega esto en Claude, ChatGPT o Gemini. Si tiene vista previa (Artefactos en Claude, Canvas en ChatGPT y en Gemini), puedes verla en el mismo chat. Si la vista previa no lee tus archivos, guarda la respuesta como `ventas.html` y ábrela con tu navegador.

```
Crea una página web de un solo archivo HTML que me muestre cómo van mis ventas a partir de un archivo que exporto de mi sistema.
- Que me deje arrastrar o elegir el archivo (CSV o Excel .xlsx) y lo lea en el mismo navegador, sin subirlo a ningún servidor.
- Que reconozca sola las columnas de fecha, monto de la línea (o cantidad × precio unitario si no hay monto) y producto, y si vienen, cliente, categoría y vendedor o sucursal. Que me deje corregirlas con listas desplegables.
- Que entienda números escritos de distintas formas: 1.234,5 · $ 12.990 · 12990 · 1,234.50. Y fechas como 03-04-2026 o 2026-04-03: si una fecha se puede leer de dos formas, que use día-mes y me lo diga.
- Que muestre tarjetas con las ventas, el número de líneas y el ticket promedio del período, con la variación en % contra el período anterior y contra el mismo período del año anterior. Cada tarjeta tiene que decir qué fechas compara. Si el último mes va a medias, que lo compare contra los mismos días.
- Un gráfico de barras con las ventas por mes, marcando el mes a medias. El top 10 de productos y de clientes con su % del total, y las ventas por categoría y por vendedor.
- Un selector de período: último mes completo, mes en curso, últimos 3 meses, año actual y todo.
- Que me avise, sin corregir en silencio: filas repetidas exactas (y que me deje elegir si se cuentan), montos negativos (devoluciones: que las reste y las muestre aparte), fechas que no pudo leer, filas de totales o subtotales (que no las sume), montos vacíos y meses sin datos en medio.
- Que pueda descargar en CSV el resumen por mes y el top de productos.
Incluye un botón para probarla con un archivo de ejemplo inventado que tenga esos problemas.
```

Después, pídele cambios en el mismo chat. Algunos que sirven:

- «Agrega una tarjeta con el margen, usando la columna de costo.»
- «Muestra cada vendedor contra el mismo mes del año anterior.»
- «Haz una lista de los clientes que compraron el mes pasado y este mes todavía no.»

## Cómo la probé

El 11 de diciembre de 2026 pegué el pedido de arriba, tal cual, en Claude Code (la versión de terminal, 2.1.341) con el modelo que trae por defecto, Claude Opus 5.5. Lo corrí en una carpeta vacía y sin herramientas, para que contestara solo con texto, como en un chat. No lo probé en ChatGPT, en Gemini ni en la vista previa del chat (Artefactos o Canvas).

**Qué entregó.** Una sola respuesta, después de 23 minutos: un archivo HTML completo que no carga nada de internet y lee los .xlsx sin librerías externas. En la primera línea avisó que no lo había abierto en un navegador y que solo había revisado a mano los casos pedidos. Guardé el archivo sin cambiarle nada.

La primera vez que lo corrí, ese mismo día, la respuesta llegó en dos partes que había que unir a mano. No guardé la primera parte, así que lo corrí de nuevo.

**Qué pasó al usarla** (en Chrome, con clics y archivos simulados por un script):

- **Con su propio botón de ejemplo, funcionó.** Recalculé su archivo en Python y dio lo mismo: 769.140 del 1 al 18 de noviembre, +13,7 % contra octubre y +11,1 % contra noviembre de 2025.
- **Con las ventas de ejemplo de esta carpeta, dio las mismas cifras que esta carpeta:** 1.552.580 del 1 al 11 de diciembre, +6,2 % contra noviembre y −3,2 % contra diciembre de 2025, con el mismo top de productos y de clientes.
- **Avisó** de las filas repetidas, las devoluciones, las fechas que se podían leer de dos formas, los montos con punto de miles y el mes a medias.
- **Las filas repetidas las cuenta por defecto.** Lo dice y deja una casilla para no contarlas. Con este archivo, el total de todo el período sube 156.000 (74.953.480 contra 74.797.480). Son copias del mismo documento y producto, así que en este punto está mejor esta carpeta, que las cuenta una vez.
- **No reconoce las filas de totales, aunque el pedido lo pide.**
  - En los dos ejemplos no las sumó, pero solo porque no traen fecha: las avisó como «fecha que no se pudo leer».
  - Probé con un archivo chico: 3 ventas por 3.500, más un subtotal y un total con fecha. Dio 7.000 sin avisar y puso «Total» en el ranking de productos. Esta carpeta da 3.500 y avisa que ignoró 3 filas de totales.
  - La causa: la regla que debía reconocer «total» y «subtotal» solo reconoce la palabra «totales».
- **No avisa del vendedor vacío** (131 filas), que el pedido corto no pedía.
- **Ticket promedio y «últimos 3 meses».** No se calculan igual que aquí, pero los dos cálculos están bien con su propia definición:
  - El ticket allá es por línea y aquí por documento.
  - Los 3 meses allá van del 1 de octubre al 11 de diciembre; aquí son septiembre a noviembre.
- **Excel.** Lo leyó. Con una primera hoja de portada, tomó esa hoja y pidió la columna de fecha. Al elegir la hoja «Ventas» en su lista, dio lo mismo que el CSV.
- **Las tres descargas** funcionaron.
- **En el celular** la página no se sale de la pantalla; el gráfico se desliza dentro de su caja.

No revisé cómo se imprime ni la probé con un archivo guardado desde Excel.
