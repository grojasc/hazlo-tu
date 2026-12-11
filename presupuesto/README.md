# 04 · Revisor de presupuesto

## Qué resuelve

Antes de mandar el presupuesto 2027 quieres saber si el Excel está bien armado. Los errores que se le pasan a cualquiera no se ven a simple vista: un total anual que no suma diciembre, un número escrito encima de una fórmula, una celda que apunta a la fila de al lado, un mes repetido, un supuesto que ninguna fórmula usa.

Subes el archivo y la página revisa cada fórmula con 8 revisiones. Te muestra un resumen, la lista de lo que encontró (de más a menos importante, con la hoja y la celda, por qué importa y cómo revisarlo) y tus hojas con esas celdas marcadas.

## Úsala

<https://grojasc.github.io/hazlo-tu/presupuesto/>

- Botón «Probar con ejemplo»: carga `ejemplo-presupuesto-2027.xlsx`, el presupuesto inventado de una empresa de servicios chica, con las hojas «Supuestos», «Ingresos», «Gastos» y «Resumen», 12 meses y total anual. Trae 8 errores puestos a propósito: están en la tabla de abajo.
- Con `?demo=1` al final del enlace, el ejemplo se carga solo: <https://grojasc.github.io/hazlo-tu/presupuesto/?demo=1>
- Aprieta la celda de un hallazgo (por ejemplo, `Gastos!H7`) para verla marcada en su hoja. «Ver fórmulas» muestra las fórmulas en vez de los resultados.
- Si tu hoja de supuestos no se llama «Supuestos», «Parámetros», «Premisas» o parecido, elígela en «Hoja de supuestos».
- «Descargar CSV» baja la lista para abrirla en Excel (separada por punto y coma). «Imprimir» deja el resumen, la lista y todas las hojas.

### Los errores del ejemplo

| # | Celda | Qué tiene | Cómo sería sin el error | Revisión |
|---|---|---|---|---|
| 1 | `Ingresos!N9` | El total anual de «Ingresos por proyectos» es `=SUMA(B9:L9)`: deja fuera diciembre (M9, 4.800.000). Dice 74.400.000. | `=SUMA(B9:M9)`: 79.200.000 | 3 · Sumas |
| 2 | `Ingresos!K8` | Octubre de «Ingresos por mantención» está escrito a mano: 8.820.000. | La fórmula de sus vecinas, `=K5*Supuestos!$B$7*(1+Supuestos!$B$14)`: 9.084.600 | 2 · Números a mano |
| 3 | `Gastos!H7` | La comisión de julio es `=Ingresos!H8*Supuestos!$B$9`: toma solo la mantención (fila 8). Da 426.420. | `=Ingresos!H11*Supuestos!$B$9`, el total de ingresos, como el resto de la fila: 666.420 | 1 · Fórmulas distintas |
| 4 | `Gastos!H6` | El arriendo de julio es `=G6*1,03`: el reajuste está escrito dentro de la fórmula. | `=G6*(1+Supuestos!$B$14)`. Hoy da lo mismo (978.500), pero si cambias el reajuste en «Supuestos», esta celda no se mueve. | 6 · Números fijos |
| 5 | `Gastos!H4` | El encabezado dice «Junio», igual que G4. | «Julio» | 5 · Meses |
| 6 | `Ingresos!D13` | #¡DIV/0!: la variación de marzo divide por febrero (C9), que está en 0. | Que quede en blanco cuando el mes anterior es 0, por ejemplo con `SI.ERROR` | 4 · Errores |
| 7 | `Resumen!B6` | «Total gastos» está escrito a mano: 131.000.000. En «Gastos» (N12) dice 133.450.340. Por eso el resultado (B7) dice 51.986.800. | `=Gastos!N12`: el resultado baja a 49.536.460 | 7 · Totales entre hojas |
| 8 | `Supuestos!B11` | «Personas nuevas desde abril» (1): ninguna fórmula lo usa. Los sueldos cuentan 6 personas todo el año. | Usarlo en los sueldos desde abril, o borrarlo | 6 · Supuestos sin uso |

La herramienta encuentra los 8 en ese archivo, y nada más. El ejemplo no tiene números guardados como texto (revisión 8): esa revisión se prueba aparte, en las pruebas.

Como `Gastos!H4` dice «Junio» (error 5), la página llama «Junio» a toda la columna H de «Gastos»: por ejemplo, en el hallazgo de `Gastos!H7`.

## Cómo la armé

**Esta versión** la armó Claude Code (Anthropic), con el modelo Claude Opus 5.5, el 11 de diciembre de 2026, a partir del encargo de [ENCARGO.md](ENCARGO.md).

- La lógica está aparte, en [`revisar.js`](revisar.js): leer las fórmulas, compararlas con sus vecinas en forma relativa (como lo hace Excel), las 8 revisiones y el texto de cada hallazgo. Trabaja sobre una estructura simple de hojas y celdas (valor, fórmula, tipo), sin la librería que lee Excel. La página ([`index.html`](index.html)) lee el archivo con SheetJS, se lo pasa y muestra el resultado.
- [`test/revisar.test.mjs`](test/revisar.test.mjs) tiene 38 pruebas. Arman libros a mano para cada revisión, con casos que deben marcarse y casos que no (el primer mes escrito a mano, la columna de totales, `1 + tasa`, `÷ 12`, `REDONDEAR(…; 0)`, sumas por trimestre). Y prueban el ejemplo completo: que trae los resultados guardados, que no lleva datos de quien lo guardó y que da exactamente los 8 errores de la tabla. Se corren con `node --test` desde la raíz del repo, con Node 22. Para abrir el .xlsx en las pruebas está [`xlsx-node.mjs`](xlsx-node.mjs), que no usa librerías.
- El ejemplo lo arma [`generar-ejemplo.mjs`](generar-ejemplo.mjs) (`node presupuesto/generar-ejemplo.mjs`). Escribe el .xlsx, lo abre y lo guarda con Excel en Windows para que traiga los resultados calculados, como un archivo de verdad, cambia el autor por «Hazlo tú» y borra la ruta de la carpeta donde se guardó. También deja una copia en [`ejemplo.js`](ejemplo.js), para que el botón funcione si abres la página como archivo, sin servidor.
- La página se revisó en Chromium sin ventana (el navegador que trae Playwright), con clics y archivos simulados por un script:
  - a 1280 de ancho: con `?demo=1` y con el botón «Probar con ejemplo»; subiendo archivos con el botón (el mismo ejemplo; un segundo libro inventado y guardado con Excel, con otras hojas, meses como fechas, un número guardado como texto, un #¡REF! y un subtotal contado dos veces; ese libro como .xlsm; el mismo libro sin resultados guardados, y un CSV); arrastrando uno y dos archivos; cambiando cada opción de las listas, los 8 cuadros del resumen, la hoja de supuestos (incluida «ninguna»), cada pestaña y «Ver fórmulas»; saltando de cada hallazgo a su celda y de una celda marcada a su hallazgo; descargando el CSV e imprimiendo en PDF; y en modo oscuro;
  - a 390 × 844: con `?demo=1`, las listas, un cuadro del resumen, la hoja de supuestos, cada pestaña, «Ver fórmulas», un salto a la celda, el segundo libro y el CSV. Nada queda más ancho que la pantalla, salvo la tabla de la hoja, que se desliza;
  - abierta como archivo, sin servidor: el ejemplo carga igual.

  La consola quedó sin errores. El libro sin resultados guardados destapó dos fallas, ya corregidas: la página se saltaba esas fórmulas y el lector de las pruebas las leía como 0.

**El prompt corto** de [PROMPT.md](PROMPT.md) es otra cosa: es el pedido que pegarías tú en Claude, ChatGPT o Gemini para armarte el tuyo. Todavía no se prueba «en frío»: cuando se pruebe, lo que pase se anota ahí, tal cual.

## Cómo revisar que está bien

1. **Tres hallazgos en tu Excel.** Abre tu archivo, ve a la hoja y la celda de 3 hallazgos y mira la fórmula en la barra de fórmulas. Lo que dice el hallazgo («deja fuera M9», «usa H8 donde iría H11») tiene que verse ahí.
2. **Una suma a mano.** En el ejemplo, suma `Ingresos!N8 + N9 + N10`: da 178.186.800. «Total ingresos» (N11) dice 182.986.800, porque suma mes a mes. La diferencia, 4.800.000, es diciembre de proyectos (M9): lo que deja fuera N9.
3. **Un supuesto sin uso.** En Excel, selecciona la celda y usa Fórmulas > Rastrear dependientes. Si Excel no encuentra fórmulas que la usen, el hallazgo está bien.
4. **Lo que no marcó.** Mira en «Tus hojas» una fila que sepas que está bien: no debería tener marcas. Si sabes de un error que no aparece, revisa «Qué reviso y cómo» en la página y los límites de abajo: puede ser algo que no reviso.

## Límites

- Lee .xlsx y .xlsm. No lee .xls antiguos, .ods ni archivos con contraseña. Un CSV no sirve, porque no guarda las fórmulas. De Google Sheets, descárgalo como .xlsx.
- No recalcula: usa los resultados que Excel guardó en el archivo. Si lo guardó un programa que no calcula, avisa y revisa lo que puede sin resultados: no compara totales entre hojas y solo ve los #¡REF! escritos en la fórmula.
- Busca patrones, no entiende tu negocio. Puede marcar algo que está bien a propósito (una celda con otra fórmula, un número fijo que es una constante). Y se le puede pasar un error que no rompe ningún patrón: una fórmula mal desde la primera celda y copiada igual a toda la fila, o un supuesto con un valor equivocado.
- «Fórmulas distintas» compara cada fórmula con sus vecinas de la misma fila. En una columna solo marca las que tienen la misma forma que las de arriba y abajo, porque en una columna cada fila suele ser otra partida.
- El primer mes escrito a mano no se marca si los meses siguientes lo usan: es el punto de partida de la fila.
- La hoja de supuestos la adivina por el nombre (Supuestos, Parámetros, Premisas, Hipótesis, Inputs, Variables…). Si no la encuentra, no busca supuestos sin uso hasta que la elijas. Un supuesto que solo se usa desde otro archivo, desde una macro, con `INDIRECTO` o `DESREF` o con una referencia a una tabla de Excel (`Tabla1[Monto]`) aparece como sin uso.
- Números fijos dentro de fórmulas: no marca 0, 1, 12, 100 ni 1.000, ni enteros sueltos dentro de una función (`REDONDEAR(…; 0)`). Otro número sin supuesto parecido lo marca con importancia media o baja.
- Totales entre hojas: compara filas con la misma etiqueta (sin mayúsculas ni tildes) y solo el número de la columna que dice «Total». No compara la hoja de supuestos. «Total gastos» y «Gastos totales» no los junta.
- Meses: reconoce «Enero», «ene», «ene-27», «Sept. 2027», «03/2027» y fechas. No revisa trimestres ni semanas.
- Números guardados como texto: solo los que están al lado de otros números. No marca años ni columnas de códigos, RUT o ID.
- No sigue `INDIRECTO` ni `DESREF`. No revisa macros, tablas dinámicas, gráficos, validaciones, formato condicional ni vínculos a otros archivos.
- Muestra las fórmulas con los nombres de Excel en español (`SUMA`, `REDONDEAR`, `SI.ERROR`, punto y coma). Las funciones menos comunes pueden aparecer con su nombre en inglés.
- En «Tus hojas» muestra hasta 400 filas y 40 columnas por hoja. Los hallazgos de más allá están igual en la lista. No la probé con libros de miles de filas: puede tardar.
- No revisa si los supuestos son razonables, los escenarios ni qué cambia respecto de 2026. Para eso están los pedidos de [Presupuesto 2027: 5 revisiones con IA](../prompts/presupuesto-2027.html).

## Privacidad

Corre entera en tu navegador. Tu archivo no se sube a ningún servidor, no se guarda, no se envía a ninguna IA y no se modifica. Solo descarga la librería que lee Excel ([SheetJS](https://sheetjs.com) 0.20.3), y solo cuando abres un archivo o aprietas «Probar con ejemplo». El ejemplo es un archivo de esta misma carpeta, con datos inventados.
