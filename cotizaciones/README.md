# 02 · Comparador de cotizaciones

## Qué resuelve

Te llegan 3 cotizaciones en Excel o CSV y cada proveedor usa sus columnas: uno dice «P. Unitario», otro «Precio c/IVA»; uno cotiza por caja de 12 y otro por unidad; a uno le falta un ítem. Ponerlas lado a lado a mano toma rato y es fácil equivocarse.

Arrastras los archivos y la página junta los mismos ítems, destaca el precio unitario más bajo, dice cuánto más caro es cada uno y suma el total de cada proveedor solo con lo que cotizaron todos, con la misma cantidad para todos. Lo que no se puede comparar directo (IVA, unidades, cantidades, monedas, ítems que faltan o sin precio) lo avisa en la misma fila.

## Úsala

<https://grojasc.github.io/hazlo-tu/cotizaciones/>

- Botón «Probar con ejemplo»: carga 3 cotizaciones inventadas de artículos de oficina y ferretería (`ejemplo-proveedor-a.csv`, `-b.csv` y `-c.csv`). Traen a propósito columnas con nombres distintos, un precio con IVA y otros netos, una caja de 12 contra unidades, un ítem que falta, un precio en 0, una cantidad distinta, un ítem que solo calza por parecido y tres formatos de número.
- Con `?demo=1` al final del enlace, el ejemplo se carga solo: <https://grojasc.github.io/hazlo-tu/cotizaciones/?demo=1>
- Revisa «Columnas que tomé» en cada cotización. Si alguna columna quedó mal, cámbiala en la lista.
- «Descargar CSV» baja la comparación para abrirla en Excel (separada por punto y coma, con coma decimal). «Imprimir» deja solo el resultado.

## Cómo la armé

**Esta versión** la armó Claude Code (Anthropic), con el modelo Claude Opus 5.5, el 11 de diciembre de 2026, a partir de un encargo técnico largo. El encargo está tal cual en [ENCARGO.md](ENCARGO.md). Pedía, entre otras cosas, que el calce por parecido se marcara para revisar y nunca quedara en silencio, que las reglas de los números estuvieran escritas y que hubiera pruebas.

- La lógica está aparte, en [`comparar.js`](comparar.js): leer números, detectar columnas, normalizar descripciones, calzar ítems y comparar. La página ([`index.html`](index.html)) solo la muestra.
- [`test/comparar.test.mjs`](test/comparar.test.mjs) tiene 30 pruebas de esa lógica: formatos de número, columnas, IVA, monedas, calce y totales con la misma cantidad. Se corren con `node --test` desde la raíz del repo, con Node 22.
- La página se revisó en Chrome (sin ventana, con eventos simulados), en tamaño computador y celular: con los 3 CSV de ejemplo, elegidos y arrastrados; cambiando columnas en las listas; apagando «Comparar en neto»; cambiando «Comparar con la cantidad de», y con un Excel de prueba cuya tabla estaba en la segunda hoja.

**El prompt corto** de [PROMPT.md](PROMPT.md) es otra cosa: es el pedido que pegarías tú en Claude, ChatGPT o Gemini para armarte el tuyo. Lo que pasó al probarlo «en frío» está anotado ahí, tal cual.

## Cómo revisar que está bien

1. **Tres precios contra el original.** Abre el archivo de un proveedor y busca 3 ítems en la tabla. El precio debe ser el mismo; si se pasó a neto, debe ser el original ÷ 1,19. Si no calza, revisa «Columnas que tomé» y «Números».
2. **Las columnas.** En cada cotización, confirma que «Precio unitario» no tomó la columna del total y que la fila de encabezado es la correcta.
3. **Las filas marcadas.** Revisa en los archivos cada fila marcada «Revisar», «Falta» o «Solo en uno». Confirma que de verdad es el mismo producto o que de verdad ese proveedor no lo cotizó.
4. **Un total a mano.** Elige un proveedor. En Excel, multiplica su precio unitario de cada ítem que entra en «Total por proveedor» (el neto, si se pasó a neto) por la cantidad con que se compara: la que cotizaron todos o, si no coincide, la que dice el aviso «Cantidad distinta» («comparo con…»). Suma. Tiene que dar lo mismo que su total.

## Límites

- Lee CSV y Excel, no PDF ni fotos de cotizaciones. Compara hasta 3 a la vez y de cada Excel lee una hoja: la primera que tenga ítems, o la que elijas.
- Las columnas se reconocen por el nombre del encabezado. Si tu archivo usa nombres raros, elígelas a mano.
- El calce por parecido puede juntar dos productos distintos, o dejar sin juntar dos iguales con nombres muy diferentes («lápiz» y «bolígrafo»). Por eso lo marca para revisar.
- Un número como «12.990», sin otras pistas en la columna, se lee a la chilena: doce mil novecientos noventa. Las reglas están en la página, en «Cómo leo los números».
- No convierte monedas: no usa tipo de cambio ni valor de la UF.
- Pasa a neto con el IVA de Chile (19 %) solo si un encabezado dice que el precio trae IVA. No sabe si un ítem está exento.
- El total compara la misma compra para todos: en cada ítem usa la cantidad que más se repite entre las cotizaciones (si hay empate, la mayor) o la del proveedor que elijas. Por eso puede no coincidir con el total que trae cada cotización; ese va aparte, bajo el total. Si las unidades no se pueden igualar (por ejemplo, saco contra kilo), el ítem queda fuera del total. Solo pasa a precio por unidad los envases que dicen cuántas unidades traen («caja de 12»).
- Compara precios. No considera descuentos, despacho, plazos de entrega, validez de la oferta ni condiciones de pago.

## Privacidad

Corre entera en tu navegador. Tus archivos no se suben a ningún servidor, no se guardan y no se envían a ninguna IA. Solo descarga la librería que lee Excel ([SheetJS](https://sheetjs.com) 0.20.3), y solo cuando abres un .xlsx. Los ejemplos son archivos de esta misma carpeta, con datos inventados.
