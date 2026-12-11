# Hazlo tú

La IA ya escribe el código; lo que falta es saber qué pedirle, cómo revisar lo que entrega y qué decidir con eso.
Aquí dejo herramientas chicas que puedes **usar** o **construir tú mismo** con una IA, pedidos listos para copiar y guías cortas, sin programar.

En la web: <https://grojasc.github.io/hazlo-tu/>

## Herramientas

Cada una trae la demo funcionando en el navegador, el prompt para pedirle a Claude, ChatGPT o Gemini que te arme la tuya, y el código abierto para copiarlo y cambiarlo.

| # | Herramienta | Úsala | Hazte la tuya |
|---|---|---|---|
| 01 | **Revisor de planillas**: marca lo que confundiría a una IA en tu Excel o CSV (fechas mezcladas, subtotales, códigos sin ceros o redondeados, RUT que no cuadran) y arma un resumen sin tus datos para pegarle a la IA. | [Abrir](https://grojasc.github.io/hazlo-tu/revisor/) | [Prompt](revisor/PROMPT.md) |
| 02 | **Comparador de cotizaciones**: pone 2 o 3 cotizaciones lado a lado aunque cada proveedor use columnas distintas; destaca el precio más bajo y avisa de IVA, unidades, cantidades e ítems que faltan. | [Abrir](https://grojasc.github.io/hazlo-tu/cotizaciones/) | [Prompt](cotizaciones/PROMPT.md) · [Cómo la armé](cotizaciones/README.md) |

## Prompts

Pedidos listos para copiar en la IA que usas en el trabajo, con los pasos para revisar lo que te entrega.

| Prompt | Léelo en la web | Texto fuente |
|---|---|---|
| **5 pedidos a la IA para cerrar el año**: el año en una tabla, lo que no se cerró, lo que se repitió, la versión para alguien de afuera y las prioridades de enero. | [Abrir](https://grojasc.github.io/hazlo-tu/prompts/cierre-de-anio.html) | [cierre-de-anio.md](prompts/cierre-de-anio.md) |
| **Presupuesto 2027: 5 revisiones con IA antes de mandarlo**: supuestos, coherencia entre hojas, fórmulas, escenarios y qué cambia respecto de 2026. | [Abrir](https://grojasc.github.io/hazlo-tu/prompts/presupuesto-2027.html) | [presupuesto-2027.md](prompts/presupuesto-2027.md) |

## Guías

| Guía | Léela en la web | Texto fuente |
|---|---|---|
| **Rápida o que cite**: por qué pedirle a la IA que diga de dónde sacó cada cosa, 3 pedidos para que cite la nota, el correo o la celda, y cómo revisar en minutos. | [Abrir](https://grojasc.github.io/hazlo-tu/guias/pidele-que-cite.html) | [pidele-que-cite.md](guias/pidele-que-cite.md) |

No subas datos que tu empresa no permite pasar por una IA.

## Pide una herramienta

Cuéntame qué tarea de tu semana quieres resolver: [abre una solicitud](https://github.com/grojasc/hazlo-tu/issues/new?template=pide-una-herramienta.md) o escríbeme en [LinkedIn](https://www.linkedin.com/in/gonzalo-rojas-chac%C3%B3n-70104a96/). El repo es público: no pegues datos reales de tu trabajo.

## Privacidad

Las herramientas corren en tu navegador. Tus archivos no se suben a ningún servidor ni se envían a una IA. Descargan solo la librería que lee archivos Excel ([SheetJS](https://sheetjs.com)), y solo cuando abres un .xlsx.

## Licencias

- **Código** (las páginas HTML, el JavaScript y los scripts): [MIT](LICENSE). Úsalo, cámbialo y compártelo.
- **Textos de los prompts y las guías** (las carpetas `prompts/` y `guias/`, y el `PROMPT.md` de cada herramienta): [CC BY 4.0](LICENSE-TEXTOS) ([resumen en español](https://creativecommons.org/licenses/by/4.0/deed.es)). Puedes copiarlos, adaptarlos y compartirlos, también en tu trabajo, siempre que digas de dónde vienen: «Gonzalo Rojas Chacón, Hazlo tú».

## Para quien mantiene el repo

- Las páginas `.html` de `prompts/` y `guias/` se generan desde su `.md`: edita el `.md` y corre `node scripts/md-a-html.mjs`.
- Pruebas (Node 22 o más nuevo), desde la raíz: `node --test`. Revisan la lógica del comparador y que cada página de prompts esté al día con su `.md`.
- Cada herramienta nueva lleva un README con la estructura de [PLANTILLA-HERRAMIENTA.md](PLANTILLA-HERRAMIENTA.md).
