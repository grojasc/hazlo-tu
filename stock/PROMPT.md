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

## Cómo la probé

El 11 de diciembre de 2026 pegué el pedido de arriba, tal cual, en Claude Code (la versión de terminal, 2.1.341) con el modelo que trae por defecto, Claude Opus 5.5. Lo corrí en una carpeta vacía y sin herramientas, para que contestara solo con texto, como en un chat. No lo probé en ChatGPT, en Gemini ni en la vista previa del chat (Artefactos o Canvas).

**Qué entregó.** Una sola respuesta, después de 22 minutos: un archivo HTML completo que no carga nada de internet y lee los .xlsx sin librerías externas. Avisó que no lo había abierto en un navegador y que había calculado a mano los números del ejemplo. Guardé el archivo sin cambiarle nada.

La primera vez que lo corrí, ese mismo día, la respuesta llegó en dos partes que había que unir a mano. No guardé la primera parte, así que lo corrí de nuevo.

**Qué pasó al usarla** (en Chrome, con clics y archivos simulados por un script):

- **Con su propio botón de ejemplo, funcionó.** Dio lo mismo que había calculado a mano: 5 «Pedir ya», 4 «Pedir pronto», 6 OK y 2 «Sin movimiento», las 9 cantidades del pedido y sus 7 avisos.
- **Con el inventario y las salidas de ejemplo de esta carpeta, también funcionó.** Reconoció las columnas, aunque el inventario trae un título sobre los encabezados. Avisó de todo lo sembrado:
  - el stock negativo;
  - el código que no está en el inventario;
  - las salidas en unidades de un producto que se lleva por caja de 12;
  - los 5 productos sin plazo (usó 7 días y lo dijo);
  - la semana con pico de los vasos.

  Para el código que no está, propuso dos productos que no se parecen: bolsas o lavaloza, para una cera. Aclaró que no lo asumía.
- **El resultado no es igual al de esta carpeta: 5 / 5 / 31 / 1 contra 5 / 7 / 29 / 1.** Recalculé las dos en Python y las cuentas de ambas están bien. La diferencia está en tres decisiones:
  - **Stock negativo.** Calcula con −4 y pide 40 bolsas. Esta carpeta lo toma como 0 y pide 36.
  - **Stock mínimo.** Esta carpeta pasa a «Pedir pronto» lo que está bajo el mínimo de tu planilla (el desodorante). La prueba en frío solo lo avisa.
  - **Unidades distintas.** No suma las 30 unidades de lápiz que salieron sueltas: te pide la equivalencia. Esta carpeta las convierte a 2,5 cajas y el lápiz pasa a «Pedir pronto». Aquí está mejor esta carpeta, porque lo que salió, salió.
- **Excel.** Leyó un .xlsx de inventario y uno de salidas, y dio lo mismo que con los CSV. No deja elegir la hoja: con un Excel de tres hojas, en las salidas tomó la del inventario y avisó que faltaban columnas.
- **«Descargar CSV»** generó el pedido por proveedor.
- **En el celular** la página no se sale de la pantalla. La tabla tiene 15 columnas, así que «Pedir» solo se ve deslizando hacia el lado.

No revisé cómo se imprime ni la probé con un archivo guardado desde Excel.
