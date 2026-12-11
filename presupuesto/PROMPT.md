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

## Cómo la probé

El 11 de diciembre de 2026 pegué el pedido de arriba, tal cual, en Claude Code (la versión de terminal, 2.1.341) con el modelo que trae por defecto, Claude Opus 5.5. Lo corrí en una carpeta vacía y sin herramientas, para que contestara solo con texto, como en un chat. No lo probé en ChatGPT, en Gemini ni en la vista previa del chat (Artefactos o Canvas).

**Qué entregó.** Después de 36 minutos, el código en 5 partes:
- La primera respuesta se cortó a mitad del archivo y siguió en un segundo mensaje, con la instrucción de borrar la última línea cortada y pegar las otras 4 partes en orden.
- Las uní así, sin cambiarles nada más, y el archivo quedó completo. No carga nada de internet.
- Contestó en inglés, aunque el pedido iba en español. La página sí quedó en español.
- Avisó que nunca la había abierto en un navegador.

Lo corrí dos veces ese día. Esta es la segunda: la primera la detuve antes de que terminara, por un problema de mi script al guardar la respuesta.

**Qué pasó al usarla** (en Chrome, con clics y archivos simulados por un script):

- **Con su propio botón de ejemplo, funcionó.** Mostró lo que prometió: 9 hallazgos para sus 8 errores puestos a propósito, cada uno en la celda que dijo.
- **Con el presupuesto de ejemplo de esta carpeta, encontró 7 de los 8 errores:**
  - el total que deja fuera diciembre;
  - el número escrito encima de una fórmula;
  - la comisión que apunta a otra fila;
  - el 1,03 escrito dentro de una fórmula;
  - «Junio» repetido;
  - el #¡DIV/0!;
  - el supuesto que nadie usa.
- **No vio que el «Total gastos» de la hoja Resumen (131.000.000) no calza con el de la hoja Gastos (133.450.340).** Esa fila del Resumen trae dos números, el total y el porcentaje, y su revisión solo compara las filas que traen uno.
- **Marcó como error 3 fórmulas que están bien, con prioridad alta y arriba de la lista.** Desde julio, el precio de la mantención lleva un reajuste que está en los supuestos. La página propuso volver a la fórmula de junio: si le haces caso, el ingreso por mantención de julio baja de 8.528.400 a 8.280.000, y lo mismo pasa en agosto y septiembre. Además decía que el resto de la fila sigue la fórmula antigua, y no es así.
- **Esta carpeta, con el mismo archivo, marca los 8 errores y nada más.**
- **Con un CSV**, avisó que no sirve porque no guarda fórmulas.
- **No modificó el archivo**: tiene el mismo hash antes y después. **«Descargar hallazgos»** generó el CSV.
- **En el celular** la página no se sale de la pantalla; la hoja se desliza por dentro.

No revisé cómo se imprime ni la probé con un archivo guardado desde Excel.
