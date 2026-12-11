# Hazte el tuyo: el prompt

Pega esto en Claude, ChatGPT o Gemini. Si tiene vista previa (Artefactos en Claude, Canvas en ChatGPT y en Gemini), puedes verla en el mismo chat. Si la vista previa no lee tus archivos, guarda la respuesta como `revisor.html` y ábrela con tu navegador.

```
Crea una página web de un solo archivo HTML que revise mi presupuesto en Excel (.xlsx) y me muestre los errores típicos antes de mandarlo.
- Que me deje arrastrar o elegir el archivo y lo lea en el mismo navegador, sin subirlo a ningún servidor. Que no modifique mi archivo.
- Que lea las fórmulas de cada celda, no solo los resultados. Si subo un CSV, que me diga que no sirve porque no guarda fórmulas.
- Que revise estas 8 cosas:
  1. Fórmulas distintas a las de sus vecinas, comparadas como lo hace Excel: =B5*2 en C5 y =C5*2 en D5 son la misma fórmula copiada.
  2. Números escritos a mano en medio de una fila de fórmulas.
  3. Sumas que dejan fuera una celda con números justo al lado, o que incluyen otro total y lo cuentan dos veces.
  4. Errores: #¡REF!, #¡DIV/0!, #N/A, #¡VALOR!, #¿NOMBRE?
  5. Encabezados de meses repetidos o que se saltan un mes.
  6. Valores de la hoja de supuestos que ninguna fórmula usa, y números escritos dentro de fórmulas (como *1,05).
  7. Filas con el mismo nombre en dos hojas (por ejemplo, «Total gastos» en «Gastos» y en «Resumen») cuyo total no calza.
  8. Números guardados como texto («1.200» que no suma).
- Para cada hallazgo: la hoja y la celda, qué es, por qué importa y cómo revisarlo. Que los ordene de más a menos importante y que arriba diga cuántos hay de cada tipo.
- Que muestre cada hoja como tabla, con las celdas con problemas marcadas.
- Que pueda descargar los hallazgos en CSV.
Incluye un botón para probarla con un presupuesto 2027 de ejemplo, inventado, con 12 meses, las hojas «Supuestos», «Ingresos», «Gastos» y «Resumen», y un error de cada tipo puesto a propósito.
```

Después, pídele cambios en el mismo chat. Algunos que sirven:

- «Que no marque el primer mes cuando está escrito a mano y los meses siguientes lo usan.»
- «Mi hoja de supuestos se llama "Parámetros": que me deje elegirla.»
- «Muestra las fórmulas como en Excel en español: SUMA en vez de SUM, y con punto y coma.»

Este revisor mira cómo está armado el Excel, no si los números tienen sentido. Para revisar los supuestos, los escenarios y qué cambia respecto de 2026, usa los pedidos de [Presupuesto 2027: 5 revisiones con IA](../prompts/presupuesto-2027.html).

[pendiente: prueba en frío]
