# El encargo, tal cual

Este es el pedido con el que se armó la versión de esta carpeta, copiado sin cambios.
Es largo y técnico a propósito: pide pruebas, reglas escritas y avisos en vez de cálculos en silencio.
Iba junto con unas reglas generales del repo (leer primero `cotizaciones/` como modelo, usar datos inventados con nombres genéricos,
escribir de tú, no tocar otras carpetas, revisar la página en el navegador a 1280 y 390 de ancho) que no se copian aquí.
Si solo quieres armarte tu propio revisor, usa el pedido corto de [PROMPT.md](PROMPT.md).

```
Herramienta 04: Revisor de presupuesto en Excel (`presupuesto/`)
Problema cotidiano: antes de mandar el presupuesto 2027 quieres encontrar los errores que se le pasan a cualquiera en un Excel: un total que no suma todas sus partes, una fórmula reemplazada por un número escrito a mano, una celda que apunta a la fila equivocada, un mes repetido, un supuesto que nadie usa.
- `presupuesto/index.html`: corre 100 % en el navegador, sin servidor, nada se envía a ninguna parte. Única librería externa permitida: SheetJS (misma forma y versión que `cotizaciones/index.html`), cargada al abrir un archivo o al apretar el ejemplo. No modifica el archivo.
- Entrada: un .xlsx o .xlsm. CSV no, porque no guarda fórmulas: dilo en la página. Botón «Probar con ejemplo» que carga `ejemplo-presupuesto-2027.xlsx` (inventado: presupuesto 2027 de una empresa de servicios chica, con hojas «Supuestos», «Ingresos», «Gastos» y «Resumen», 12 meses y total anual). El ejemplo trae entre 6 y 8 errores plantados y anotados en el README: un total anual cuya suma deja fuera un mes, un número fijo en una fila que en el resto tiene fórmula, una fórmula que apunta a otra fila que sus vecinas, una tasa escrita dentro de la fórmula en vez de tomarla de «Supuestos», un mes repetido en los encabezados, un error #¡DIV/0! o #¡REF!, un total de «Resumen» que no calza con el de «Gastos», un supuesto que ninguna fórmula usa. El ejemplo se genera con un script del repo y debe traer los valores calculados guardados, como un archivo guardado por Excel (si hay Excel en el computador, ábrelo y guárdalo con Excel).
- Revisiones, cada hallazgo con hoja!celda, qué es, por qué importa y cómo revisarlo:
  1. Fórmulas distintas a las de sus vecinas en la misma fila o columna (comparadas en forma relativa, como hace Excel).
  2. Números escritos a mano en medio de una fila o columna de fórmulas.
  3. Sumas cuyo rango deja fuera celdas con números contiguas, o que incluyen otro total (doble conteo).
  4. Errores: #¡REF!, #¡DIV/0!, #N/A, #¡VALOR!, #¿NOMBRE?
  5. Encabezados de meses con saltos o repetidos.
  6. Supuestos que ninguna fórmula usa, y números fijos dentro de fórmulas (*1,05).
  7. Filas con la misma etiqueta en dos hojas (por ejemplo «Total gastos») cuyo total no calza.
  8. Números guardados como texto («1.200» que no suma).
- Resultado: resumen arriba (cuántos hallazgos de cada tipo), lista de hallazgos ordenada por importancia, y una vista de cada hoja con las celdas marcadas. Exportar los hallazgos a CSV. Se imprime bien y se ve bien en celular.
- La lógica pura en `presupuesto/revisar.js`, sobre una estructura neutra de hojas y celdas (valor, fórmula, tipo), sin depender de SheetJS, para que las pruebas armen libros a mano. Pruebas en `presupuesto/test/revisar.test.mjs` (node:test). Deben pasar con `node --test` desde la raíz, junto con las que ya hay.
- `presupuesto/PROMPT.md`: el pedido corto que una persona que no programa pega en Claude, ChatGPT o Gemini para armarse su propio revisor, con la misma estructura que `cotizaciones/PROMPT.md`. Que enlace a la página de prompts «Presupuesto 2027: 5 revisiones con IA» (`../prompts/presupuesto-2027.html`) para lo que esta herramienta no revisa: supuestos, escenarios, qué cambia respecto de 2026.
- `presupuesto/README.md` con la estructura de `PLANTILLA-HERRAMIENTA.md`.
- Capturas con Chrome headless (1280 de ancho y 390×844) de `presupuesto/?demo=1`, en `..\preview-hazlo\` (fuera del repo). Míralas tú y corrige lo que se vea mal.
```
