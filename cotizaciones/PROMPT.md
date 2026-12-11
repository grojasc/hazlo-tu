# Hazte el tuyo: el prompt

Pega esto en Claude, ChatGPT o Gemini. Si tiene vista previa (Artefactos en Claude, Canvas en ChatGPT y en Gemini), puedes verla en el mismo chat. Si la vista previa no lee tus archivos, guarda la respuesta como `comparador.html` y ábrela con tu navegador.

```
Crea una página web de un solo archivo HTML que compare cotizaciones de 2 o 3 proveedores, lado a lado.
- Que me deje arrastrar o elegir los archivos (CSV o Excel .xlsx) y los lea en el mismo navegador, sin subirlos a ningún servidor.
- Cada proveedor usa nombres de columna distintos: que reconozca sola la descripción, el código (si viene), la cantidad, la unidad, el precio unitario y el total, y que me deje corregirlo con listas desplegables.
- Que entienda números escritos de distintas formas: 1.234,5 · $ 12.990 · 12990 · 1,234.50.
- Que junte el mismo producto entre proveedores: por código si lo hay; si no, por la descripción sin mayúsculas, tildes ni signos. Si junta dos productos solo porque se parecen, que me lo marque para revisarlo.
- Que muestre una tabla con el precio unitario de cada proveedor, destaque el más bajo y diga cuánto más caro es cada uno, en porcentaje.
- Que sume el total de cada proveedor solo con los productos que cotizaron todos, y que explique por qué.
- Que me avise cuando: falta un producto en una cotización, la unidad es distinta (caja de 12 contra unidad), la cantidad es distinta, el precio está vacío o en 0, unos precios traen IVA y otros son netos, o hay monedas mezcladas ($, US$, UF).
- Que pueda descargar el resultado en CSV.
Incluye un botón para probarla con 3 cotizaciones de ejemplo inventadas que tengan esos problemas.
```

Después, pídele cambios en el mismo chat. Algunos que sirven:

- «Agrega una columna con el plazo de entrega de cada proveedor.»
- «Que el despacho se muestre aparte y no se mezcle con los productos.»
- «Que me deje marcar qué proveedor elijo en cada ítem y sume mi compra final.»

## Cómo la probé

El 11 de diciembre de 2026 pegué el pedido de arriba, tal cual, en Claude Code (la versión de terminal, 2.1.341) con el modelo que trae por defecto, Claude Opus 5.5. Lo corrí en una carpeta vacía y sin herramientas, para que contestara solo con texto, como en un chat. No lo probé en ChatGPT, en Gemini ni en la vista previa del chat (Artefactos o Canvas).

**Qué entregó.** Una sola respuesta, después de 24 minutos: un archivo HTML completo que no carga nada de internet (lee los .xlsx sin librerías externas). Al final avisó que no lo había probado en un navegador. Guardé el archivo sin tocarle nada.

**Qué pasó al usarlo** (en Chrome, con clics y archivos simulados por un script):

- **Con las 3 cotizaciones de ejemplo de esta carpeta, funcionó.** Leyó 8, 9 y 10 productos, reconoció las columnas y vio que A es neto, que B no lo dice y que C trae IVA. Juntó los productos por código y por descripción, y marcó para revisar la corchetera (81 % de parecido) y la silicona (79 %). Avisó del precio en 0, de la caja de 12 (comparó por unidad), de la cantidad distinta en la cinta y de los productos que faltan.
- **El total le dio distinto que a esta versión.** Con los 7 productos comunes, C sale el más bajo en las dos, pero en la de la prueba C suma $ 239.008 y los otros quedan +1,9 % y +1,8 %; en esta, C suma $ 227.008 y los otros quedan +7,3 % y +7,1 %. La diferencia está en la cinta: C cotizó 12 rollos y los otros 24. La de la prueba usa para todos la cantidad que más se repite; esta usa la cantidad de cada cotización y avisa. Las dos explican su criterio en pantalla. Dos criterios razonables, dos totales distintos: lee cómo calcula antes de usar el total.
- **Con su propio botón de ejemplo, funcionó** y mostró los mismos totales que había calculado a mano en su respuesta. En ese ejemplo juntó «Cinta embalaje café 48mm» con la cinta «transparente» porque se parecen (72 %). La marcó para revisar, pero esa fila sumaba en el total: al apretar «Separar», el total pasó de 4 productos comunes a 3.
- **Arrastrando un CSV y un Excel** con la tabla en la segunda hoja: leyó los dos, tomó la hoja correcta y juntó por código.
- **«Descargar CSV»** generó el archivo.

No revisé cómo se ve en el celular ni cómo se imprime.
