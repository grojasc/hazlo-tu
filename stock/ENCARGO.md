# El encargo, tal cual

Este es el pedido con el que se armó la versión de esta carpeta, copiado sin cambios.
Es largo y técnico a propósito: pide pruebas, reglas escritas y avisos en vez de cálculos en silencio.
Iba junto con unas reglas generales del repo (leer primero `cotizaciones/` como modelo, usar datos inventados con nombres genéricos,
escribir de tú, no tocar otras carpetas, revisar la página en el navegador a 1280 y 390 de ancho) que no se copian aquí.
Si solo quieres armarte tu propia alerta, usa el pedido corto de [PROMPT.md](PROMPT.md).

```
Herramienta 05: Alerta de stock (`stock/`)
Problema cotidiano: tienes el inventario en una planilla y te enteras de que se acabó un producto cuando alguien lo pide. Quieres saber hoy qué pedir, cuánto y cuándo.
- `stock/index.html`: corre 100 % en el navegador, sin servidor, nada se envía a ninguna parte. Única librería externa permitida: SheetJS, cargada solo al abrir un .xlsx (misma forma y versión que `cotizaciones/index.html`).
- Entrada: el inventario (código, producto, stock actual, unidad; opcionales: stock mínimo o punto de pedido, plazo de reposición en días, proveedor) y, opcional, las salidas o ventas recientes (fecha, código o producto, cantidad) para calcular el consumo. CSV o Excel, arrastrando o eligiendo. Botón «Probar con ejemplo» que carga `ejemplo-inventario.csv` y `ejemplo-salidas.csv` (inventados: unos 40 productos de una bodega de insumos de aseo y oficina y 90 días de salidas). Traen a propósito: un stock negativo, un producto sin salidas, un código que está en las salidas y no en el inventario, una unidad distinta (caja contra unidad), plazos de reposición vacíos en algunos, y un producto con un pico de salidas en una sola semana. `?demo=1` carga el ejemplo solo.
- Cálculo, explicado en la página con un ejemplo: consumo diario de los últimos 30 y de los últimos 90 días (muestra ambos; por defecto usa el mayor, para no quedarse corto, y deja elegir); días de cobertura = stock ÷ consumo diario; punto de pedido = consumo diario × plazo de reposición + días de seguridad × consumo diario (días de seguridad configurables, por defecto 7); cantidad sugerida = lo necesario para cubrir N días (por defecto 30) menos el stock.
- Resultado: semáforo por producto, ordenado por urgencia: «Pedir ya» (la cobertura no alcanza al plazo de reposición), «Pedir pronto» (bajo el punto de pedido), «OK» y «Sin movimiento» (sin salidas en 90 días). Fecha estimada en que se acaba. Pedido sugerido agrupado por proveedor. Avisos, nunca en silencio: stock negativo, códigos de las salidas que no están en el inventario, unidades distintas, productos sin plazo de reposición (usa un valor por defecto y lo dice), consumo inflado por un pico de una semana.
- Exportar el pedido sugerido a CSV. Se imprime bien y se ve bien en celular.
- Variante para Google Sheets: `stock/google-sheets/alerta-stock.gs` (Apps Script) que aplica la misma regla a una hoja, pinta el semáforo y manda un correo al dueño de la hoja con los «Pedir ya». La función de cálculo es la misma de `stock/stock.js` (copiada) y está probada en node; lo que usa SpreadsheetApp o MailApp no se puede probar aquí: dilo en el README, con los pasos para instalarlo.
- La lógica pura en `stock/stock.js`, con pruebas en `stock/test/stock.test.mjs` (node:test). Deben pasar con `node --test` desde la raíz, junto con las que ya hay.
- `stock/PROMPT.md`: el pedido corto que una persona que no programa pega en Claude, ChatGPT o Gemini para armarse su propia alerta, con la misma estructura que `cotizaciones/PROMPT.md`.
- `stock/README.md` con la estructura de `PLANTILLA-HERRAMIENTA.md`.
- Capturas con Chrome headless (1280 de ancho y 390×844) de `stock/?demo=1`, en `..\preview-hazlo\` (fuera del repo). Míralas tú y corrige lo que se vea mal.
```
