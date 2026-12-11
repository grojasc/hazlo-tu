# Hazte el tuyo: el prompt

Pega esto en Claude, ChatGPT o Gemini. Si tiene vista previa (Artefactos en Claude, Canvas en ChatGPT y en Gemini), puedes verla en el mismo chat. Si la vista previa no lee tus archivos, guarda la respuesta como `alerta-stock.html` y ábrela con tu navegador.

```
Crea una página web de un solo archivo HTML que me diga qué productos de mi bodega tengo que pedir, cuánto y cuándo.
- Que me deje arrastrar o elegir dos archivos (CSV o Excel .xlsx) y los lea en el mismo navegador, sin subirlos a ningún servidor: el inventario (código, producto, stock actual, unidad y, si vienen, stock mínimo, plazo de reposición en días y proveedor) y, opcional, las salidas o ventas de los últimos 90 días (fecha, código o producto, cantidad).
- Que reconozca sola las columnas aunque tengan otros nombres, y que me deje corregirlas con listas desplegables.
- Que calcule para cada producto: el consumo diario de los últimos 30 días y el de los últimos 90 (que use el mayor y me deje elegir), para cuántos días alcanza el stock (stock ÷ consumo diario), el punto de pedido (consumo diario × plazo + 7 días de seguridad × consumo diario) y cuánto pedir para cubrir 30 días (consumo diario × 30 − stock). Que los días de seguridad y los 30 días se puedan cambiar.
- Que muestre un semáforo ordenado por urgencia: «Pedir ya» (el stock no alcanza a durar lo que demora en llegar el pedido), «Pedir pronto» (bajo el punto de pedido), «OK» y «Sin movimiento» (sin salidas en 90 días), con la fecha en que se acaba cada producto.
- Que arme el pedido sugerido agrupado por proveedor y que lo pueda descargar en CSV.
- Que me avise, sin corregir nada en silencio, cuando: hay stock negativo, un código de las salidas no está en el inventario, la unidad de las salidas no es la del inventario (caja contra unidad), un producto no trae plazo de reposición (que use 7 días y lo diga) o el consumo está inflado porque una sola semana tuvo muchas más salidas que las otras.
- Que lea números y fechas a la chilena: 1.200 es mil doscientos, 2,5 es dos y medio y 09-12-2026 es el 9 de diciembre.
Incluye un botón para probarla con un inventario y 90 días de salidas de ejemplo, inventados, que tengan esos problemas.
```

Después, pídele cambios en el mismo chat. Algunos que sirven:

- «Agrega el precio de cada producto y dime cuánto cuesta el pedido de cada proveedor.»
- «Que el pedido se redondee a la caja que vende el proveedor: de 12 en 12 si vende cajas de 12.»
- «Que me deje marcar lo que ya pedí y todavía no llega, para que no salga de nuevo en el pedido.»
- «Hazlo como un Apps Script para Google Sheets que pinte el semáforo en mi hoja y me mande un correo con los "Pedir ya".»

[pendiente: prueba en frío]
