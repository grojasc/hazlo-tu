# 03 · Tablero de ventas

## Qué resuelve

Exportas las ventas del sistema o de la planilla a CSV o Excel y quieres saber cómo va el mes: si se vende más o menos que el mes pasado y que hace un año, y qué productos y clientes pesan más. Armar las tablas dinámicas toma rato, y el archivo suele traer trampas: filas repetidas, devoluciones en negativo, una fila de totales al final, fechas escritas de dos formas.

Arrastras el archivo y la página arma el tablero: ventas, líneas y ticket promedio del período, contra el período anterior y contra el mismo del año anterior (cada tarjeta dice qué fechas compara), las ventas por mes, el top 10 de productos y de clientes, y el reparto por categoría y por vendedor. Lo raro del archivo lo avisa en vez de corregirlo en silencio.

## Úsala

<https://grojasc.github.io/hazlo-tu/ventas/>

- Botón «Probar con ejemplo»: carga `ejemplo-ventas.csv`, unos 14 meses inventados (del 1 de octubre de 2025 al 11 de diciembre de 2026) de una distribuidora chica de artículos de oficina y aseo: 2.608 líneas. Trae a propósito 6 filas repetidas exactas, 21 devoluciones con monto negativo, fechas en dos formatos (dd-mm-aaaa y aaaa-mm-dd), montos con y sin punto de miles, una fila «Total general» al final y filas sin vendedor. Termina en un mes a medias: del 1 al 11 de diciembre.
- Con `?demo=1` al final del enlace, el ejemplo se carga solo: <https://grojasc.github.io/hazlo-tu/ventas/?demo=1>
- Revisa «Columnas que tomé». Si alguna columna quedó mal, cámbiala en la lista. Ahí también eliges cómo leer los números y las fechas.
- Lee los avisos de «Lo que revisé del archivo». En las filas repetidas eliges si se cuentan una vez o todas; en el último mes, si está a medias o completo.
- Elige el período: mes en curso, último mes completo, últimos 3 meses, año actual o todo.
- «Descargar resumen por mes (CSV)» y «Descargar productos del período (CSV)» bajan los datos para abrirlos en Excel (separados por punto y coma, con coma decimal). «Imprimir» deja el tablero y los avisos, sin botones ni listas para elegir.
- El archivo de ejemplo lo arma [`generar-ejemplo.mjs`](generar-ejemplo.mjs), siempre igual (usa una semilla fija).

## Cómo la armé

**Esta versión** la armó Claude Code (Anthropic), con el modelo Claude Opus 5.5, el 11 de diciembre de 2026, a partir del encargo de [ENCARGO.md](ENCARGO.md). Pedía, entre otras cosas, que nada se corrigiera en silencio, que cada tarjeta dijera qué fechas compara y que hubiera pruebas.

- La lógica está aparte, en [`ventas.js`](ventas.js): leer números y fechas, detectar columnas, limpiar, agrupar por mes, producto y cliente, comparar períodos y detectar filas repetidas y de totales. La página ([`index.html`](index.html)) solo la muestra.
- [`test/ventas.test.mjs`](test/ventas.test.mjs) tiene 34 pruebas de esa lógica: formatos de número y de fecha, fechas ambiguas, columnas, totales, repetidas, devoluciones, montos vacíos, meses a medias y sin datos, períodos y los CSV de salida. Se corren con `node --test` desde la raíz del repo, con Node 22. Las cifras del ejemplo que revisan las pruebas se calcularon aparte, con un script en Python que suma el CSV sin usar `ventas.js`.
- Una prueba revisa que `generar-ejemplo.mjs` vuelva a armar el mismo CSV, y que `ejemplo.js` (la copia que usa la página si la abres desde tu computador, sin servidor) sea igual al CSV.
- La página se revisó en Chrome sin ventana (con Playwright y eventos simulados). En tamaño computador (1280): con `?demo=1`; eligiendo el CSV con el botón y arrastrándolo; con un Excel de prueba con la tabla en la segunda hoja, fechas guardadas como fecha y montos como números (los 15 meses dieron lo mismo que con el CSV); con cada período; contando o no las repetidas; marcando el último mes como completo; cambiando columnas, «Números», «Fechas» y «Encabezado en la fila»; bajando los dos CSV; en modo oscuro, en vista de impresión y abierta desde el computador, sin servidor. En tamaño celular (390): con `?demo=1`, eligiendo el CSV con el botón, cambiando una columna, el período y las repetidas, y bajando el resumen por mes. No hubo errores en la consola ni partes que se salieran de la pantalla.
- Al revisarla se corrigieron dos cosas. Cambiar «Encabezado en la fila» podía redibujar la página dos veces seguidas y dar un error. Y si elegías leer las fechas como mes-día, no avisaba de las fechas que solo se pueden leer como día-mes.

**El prompt corto** de [PROMPT.md](PROMPT.md) es otra cosa: es el pedido que pegarías tú en Claude, ChatGPT o Gemini para armarte el tuyo. Todavía no se prueba «en frío»; cuando se pruebe, lo que pase se anota ahí, tal cual.

## Cómo revisar que está bien

1. **Un mes a mano.** En Excel, filtra tu archivo por las fechas de un mes y suma la columna del monto, sin la fila de totales. Si hay filas repetidas en ese mes (están en el aviso «copia exacta»), réstalas. Tiene que dar lo mismo que ese mes en «Ver la tabla mes a mes».
2. **La cuenta de filas.** Bajo el nombre del archivo dice cuántas filas con datos leyó y dónde terminó cada una (sumadas, repetidas, de totales, con fecha ilegible, sin monto). Compárala con el número de filas de tu archivo, sin el encabezado.
3. **Las filas de los avisos.** Abre «Ver las … filas» en cada aviso y busca 2 o 3 en tu archivo por su número de fila. Confirma que de verdad son repetidas, devoluciones o totales, y que la fecha quedó bien leída.
4. **Las fechas que compara.** Cada tarjeta dice contra qué fechas compara y, entre paréntesis, cuánto suma ese período. Suma esas fechas en Excel y compara.

## Límites

- Lee un archivo a la vez, CSV o Excel. De cada Excel lee una hoja: la primera que tenga ventas, o la que elijas. No lee PDF.
- Las columnas se reconocen por el nombre del encabezado (la fecha, también por lo que trae). Si tu archivo usa nombres raros, elígelas a mano. Si trae neto y total con IVA, suma la que elijas: no separa el IVA.
- Una fecha como 03-04-2026 se lee día-mes, salvo que la misma columna muestre lo contrario. Si tu sistema anota mes-día y ninguna fecha pasa del día 12, la va a leer mal: cambia «Fechas».
- Un número como «12.990», sin otras pistas en la columna, se lee a la chilena: doce mil novecientos noventa.
- Repetidas: solo marca filas iguales en todas las columnas. Si tu archivo no trae n.º de documento, dos ventas iguales de verdad se ven como repetidas: por eso te deja elegir. Y no marca las que cambian en algo, aunque sea un espacio.
- Una fila se toma como de totales si alguna celda empieza con «Total» o «Subtotal» y no tiene fecha o producto. Un total que sí trae fecha y producto no lo reconoce.
- El mes a medias se decide por la última fecha del archivo: si el mes terminó en fin de semana o sin ventas los últimos días, lo va a tomar como a medias. Puedes marcarlo completo. Si el archivo parte en los primeros 7 días de un mes, ese mes se toma como completo.
- Productos y clientes se agrupan por el texto exacto: «Resma carta» y «RESMA CARTA» quedan separados.
- Sin columna de n.º de documento, el ticket promedio es por línea, no por boleta o factura.
- No convierte monedas y no calcula márgenes. En cada aviso muestra hasta 300 filas; el resto lo cuenta.

## Privacidad

Corre entera en tu navegador. Tu archivo no se sube a ningún servidor, no se guarda y no se envía a ninguna IA. Solo descarga la librería que lee Excel ([SheetJS](https://sheetjs.com) 0.20.3), y solo cuando abres un .xlsx. El ejemplo es un archivo de esta misma carpeta, con datos inventados.
