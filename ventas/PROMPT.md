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

[pendiente: prueba en frío]
