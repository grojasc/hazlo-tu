# 05 · Alerta de stock

## Qué resuelve

Tienes el inventario en una planilla y te enteras de que algo se acabó cuando alguien lo pide. Revisar producto por producto cuánto queda, cuánto se gasta y cuánto demora el proveedor no se hace todas las semanas.

Cargas el inventario y, si las tienes, las salidas o ventas de los últimos meses. La página calcula cuánto se consume al día, para cuántos días te alcanza cada producto y cuándo se acaba. Te dice qué pedir ya, qué pedir pronto y cuánto, y arma el pedido por proveedor. Lo que no cuadra (stock negativo, códigos que no están en el inventario, unidades distintas, plazos vacíos, una semana con un pico de salidas) lo avisa en vez de esconderlo.

## Úsala

<https://grojasc.github.io/hazlo-tu/stock/>

- Botón «Probar con ejemplo»: carga `ejemplo-inventario.csv` (42 productos de una bodega de insumos de aseo y oficina) y `ejemplo-salidas.csv` (1.141 salidas del 11 de septiembre al 9 de diciembre de 2026). Son datos inventados. Traen a propósito un stock negativo (bolsas de basura 80 x 110 cm), un producto sin salidas (escobillón de exterior), un código que está en las salidas y no en el inventario (AS-099), lápices que el inventario cuenta por caja de 12 y que en algunas salidas se anotaron por unidad, 5 productos sin plazo de reposición y un pico de 60 paquetes de vasos de papel en una sola semana.
- Con `?demo=1` al final del enlace, el ejemplo se carga solo: <https://grojasc.github.io/hazlo-tu/stock/?demo=1>
- Puedes cargar solo el inventario. Con las salidas calcula el consumo; sin ellas, solo compara el stock con el mínimo de tu planilla. Un Excel con una hoja de inventario y otra de salidas sirve tal cual.
- Revisa «Columnas que tomé» en cada archivo. Si algo quedó mal, cámbialo en la lista; en «Este archivo es» puedes decir cuál es el inventario y cuál las salidas.
- En «Ajustes» eliges el consumo (el mayor entre 30 y 90 días, o uno de los dos), los días de seguridad, los días que cubre el pedido, el plazo para los productos que no lo traen y la fecha con que se calcula.
- En el celular, la tabla parte mostrando solo lo que hay que pedir. En «Mostrar» eliges ver todo.
- «Descargar pedido (CSV)» baja el pedido sugerido para abrirlo en Excel (separado por punto y coma, con coma decimal). «Imprimir» deja el resultado y el pedido.

### En Google Sheets

[`google-sheets/alerta-stock.gs`](google-sheets/alerta-stock.gs) aplica la misma regla dentro de tu planilla de Google, pinta el semáforo y te manda un correo con lo que hay que pedir ya.

1. Tu planilla necesita una hoja «Inventario» (código o producto, stock actual y, si los tienes, unidad, stock mínimo, plazo de reposición en días y proveedor) y, opcional, una hoja «Salidas» (fecha, código o producto, cantidad y, si la tienes, unidad). Si se llaman distinto, cambia los nombres en `CONFIG`, al comienzo del archivo.
2. En la planilla: Extensiones > Apps Script. Borra lo que haya en `Código.gs`, pega el archivo completo y guarda.
3. Vuelve a la planilla y recárgala. Aparece el menú «Alerta de stock».
4. «Revisar ahora». La primera vez Google te pide permiso para ver y editar la planilla, mandar correos como tú y correr en segundo plano. Escribe la hoja «Alerta de stock» (avisos, la tabla ordenada por urgencia y el pedido por proveedor) y pinta del color del semáforo la celda de stock de cada producto en el inventario.
5. «Revisar y mandarme el correo» hace lo mismo y, si hay productos para «Pedir ya», manda un correo al dueño de la planilla. Si la planilla está en una unidad compartida (no tiene dueño), te lo manda a ti. También puedes poner otro correo en `CONFIG.correo`. Si no hay nada para pedir ya, no manda correo.
6. «Revisar todos los días» lo repite cada día cerca de las 8 (`CONFIG.horaDiaria`). «Dejar de revisar todos los días» lo apaga.

Los ajustes (consumo, días de seguridad, días a cubrir y plazo si la planilla no lo dice) van en `CONFIG`. Algunos avisos nombran los campos de la página, como «Plazo si la planilla no lo dice»: en Google Sheets son los de `CONFIG`. La fecha de cálculo es la última de tus salidas.

**Qué está probado y qué no.** La función de cálculo es la misma de [`stock.js`](stock.js), copiada tal cual entre las marcas «INICIO DEL CÁLCULO» y «FIN DEL CÁLCULO». Una prueba revisa que el texto sea idéntico. Otra corre el `.gs` en Node y revisa que dé el mismo resultado que la página con el ejemplo, también con las fechas como objetos de fecha, que es como las entrega Google Sheets. Lo que usa SpreadsheetApp, MailApp, ScriptApp y Utilities (leer las hojas, escribir el resultado, pintar, mandar el correo y la revisión diaria) **no se probó en una planilla real**. Solo se corrió una vez fuera del repo, con objetos de mentira en lugar de los de Google, para ver que no se cayera. Pruébalo primero con una copia de tu planilla.

## Cómo la armé

**Esta versión** la armó Claude Code (Anthropic), con el modelo Claude Opus 5.5, el 11 de diciembre de 2026, a partir del encargo de [ENCARGO.md](ENCARGO.md). Pedía, entre otras cosas, que el cálculo se explicara en la página con un ejemplo, que los avisos nunca quedaran en silencio, que hubiera pruebas y una variante para Google Sheets con la misma función de cálculo.

- La lógica está aparte, en [`stock.js`](stock.js): leer CSV, números y fechas, reconocer columnas y unidades, calcular el consumo, el semáforo y el pedido, y armar los avisos. La página ([`index.html`](index.html)) solo la muestra.
- [`test/stock.test.mjs`](test/stock.test.mjs) tiene 29 pruebas: formatos de número y de fecha, columnas, unidades, los bordes de las ventanas de 30 y 90 días, las fórmulas con la resma del ejemplo, el semáforo, cada aviso, el pedido por proveedor, el CSV, que la copia del ejemplo sea igual a los CSV y que el `.gs` calcule lo mismo que la página. Se corren con `node --test` desde la raíz del repo, con Node 22.
- Los datos de ejemplo salieron de un script que reparte las salidas de cada producto en los días hábiles con totales fijos, para que las cifras se puedan revisar a mano. Por ejemplo, la resma: 180 en 90 días y 75 en los últimos 30. Ese script no está en el repo.
- La página se revisó en Chrome (sin ventana, con Playwright).
  - A 1280 de ancho: con `?demo=1` y cargando los dos CSV por el selector de archivos. Se cambiaron el consumo (30, 90 y el mayor), los días de seguridad, los días a cubrir, el plazo por defecto, la fecha de cálculo, el filtro de la tabla, una columna en la lista y el tipo de archivo. También se quitaron las salidas para ver el modo con solo inventario y se arrastró un Excel con una hoja de inventario y otra de salidas con fechas de Excel. Además se descargó el CSV y se miró en modo oscuro, en vista de impresión y abriendo el archivo sin servidor.
  - A 390: con `?demo=1` y cargando los CSV por el selector. Se cambiaron el consumo y el filtro, se quitaron las salidas y se probó un inventario sin nada que pedir y la vista de impresión.
  - No hubo errores en la consola ni la página se salió de la pantalla hacia el lado.
  - Con lo que se vio en las capturas se corrigieron cosas:
    - «Columnas que tomé» se cerraba solo al cambiar una columna.
    - Las tarjetas del pedido apretaban los nombres.
    - En el celular, la lista de 42 productos era muy larga. Ahora parte mostrando lo que hay que pedir, si hay algo, y al imprimir salen todos.
    - Sin salidas, aparecían un «Pedir ya» y un «Sin movimiento» en 0 que no se pueden saber.

**El prompt corto** de [PROMPT.md](PROMPT.md) es otra cosa: es el pedido que pegarías tú en Claude, ChatGPT o Gemini para armarte la tuya. Lo que pasó al probarlo «en frío» está anotado ahí, tal cual.

## Cómo revisar que está bien

1. **El consumo de un producto, a mano.** Abre las salidas en Excel y filtra un producto. Suma lo que salió desde 29 días antes de la fecha de cálculo hasta ese día, y desde 89 días antes. Divide por 30 y por 90. El mayor (o el que elegiste) debe ser el «Consumo al día» de la tabla, y stock ÷ consumo debe dar «Alcanza para». Con la resma del ejemplo: 75 ÷ 30 = 2,5 y 6 ÷ 2,5 = 2,4 días.
2. **Lo que dice que pidas.** En un producto en «Pedir ya» o «Pedir pronto», calcula consumo × días a cubrir − stock y redondea hacia arriba. Tiene que dar lo de la columna «Pedir». Con la resma: 2,5 × 30 − 6 = 69.
3. **Los avisos contra tus archivos.** Busca en las salidas el código que dice que no está en el inventario, y en el inventario el stock negativo y los productos sin plazo. Si un producto dice «Plazo supuesto», pregúntale al proveedor cuánto demora y anótalo en tu planilla.
4. **El pico.** Si aparece el aviso, filtra ese producto en las salidas, suma la semana que indica y compárala con lo que salió en los 90 días. Si fue algo puntual (un evento, una compra única), cambia «Consumo diario» o mira cuánto sería sin esa semana antes de pedir.

## Límites

- Lee CSV y Excel: un inventario y unas salidas (o un Excel con las dos hojas). No lee PDF ni se conecta a tu sistema de inventario.
- El consumo es un promedio simple de días corridos, no de días hábiles. No ve temporadas, tendencias ni productos nuevos: con pocas semanas de historia, el consumo es poco confiable.
- Los días de seguridad son un margen fijo; no se calculan con cuánto varía el consumo.
- La cantidad sugerida cubre los días que elijas contados desde la fecha de cálculo. No descuenta pedidos que ya hiciste y no han llegado, no redondea a la caja del proveedor y no considera mínimos de compra, precios ni presupuesto. Redondea hacia arriba al entero.
- La fecha de cálculo es la última de tus salidas, no hoy. Si tu stock es de otro día, cámbiala en «Calcular al».
- Unidades: solo pasa de una a otra cuando el envase dice cuántas trae («caja de 12» contra unidad). «Caja» sola y «caja de 12» las toma como lo mismo. Lo que no puede pasar (caja contra kilo) no lo cuenta y lo avisa.
- Si un código se repite en el inventario, usa la primera fila. Si son bodegas distintas, súmalas antes.
- El stock negativo lo calcula como 0 y lo avisa: no pide de más para tapar el error de la planilla.
- Si tu planilla trae stock mínimo, un producto bajo ese mínimo pasa a «Pedir pronto» aunque todavía esté sobre el punto de pedido.
- El pico se avisa, no se corrige: decides tú. La regla es una semana con el 40 % o más de lo que salió en 90 días y 3 veces o más el promedio de las otras semanas, en un producto que salió en al menos 3 semanas.
- Sin las salidas no sabe cuánto se consume: solo compara con el stock mínimo de tu planilla, y sin mínimo marca el producto como «Sin datos».
- Lee los números a la chilena (1.200 es mil doscientos) y las fechas día-mes-año, salvo que el archivo muestre que van de otra forma. Puedes cambiarlo en «Números» y «Fechas».

## Privacidad

Corre entera en tu navegador. Tus archivos no se suben a ningún servidor, no se guardan y no se envían a ninguna IA. Solo descarga la librería que lee Excel ([SheetJS](https://sheetjs.com) 0.20.3), y solo cuando abres un .xlsx. Los ejemplos son archivos de esta misma carpeta, con datos inventados.

La versión para Google Sheets corre dentro de tu planilla, con tu cuenta de Google: lee tus hojas, escribe la hoja «Alerta de stock» y manda el correo desde tu cuenta. No envía tus datos a ningún otro lado.
