# El encargo, tal cual

Este es el pedido con el que se armó la versión de esta carpeta (`index.html`, `comparar.js` y sus pruebas), copiado sin cambios.
Es largo y técnico a propósito: pide pruebas, reglas escritas y avisos en vez de cálculos en silencio.
Si solo quieres armarte tu propio comparador, usa el pedido corto de [PROMPT.md](PROMPT.md).

```
Tarea B · Herramienta 02: Comparador de cotizaciones (`cotizaciones/`)
Problema cotidiano: te llegan 3 cotizaciones en Excel o CSV con columnas distintas y quieres verlas lado a lado.
- `cotizaciones/index.html`: corre 100 % en el navegador, sin servidor, nada se envía a ninguna parte. Única librería externa permitida: SheetJS, cargada solo al abrir un .xlsx (copia la forma y versión que usa `revisor/index.html`).
- Entrada: 2 o 3 archivos (CSV o Excel) arrastrando o eligiendo; botón «Probar con ejemplo» que carga `ejemplo-proveedor-a.csv`, `-b.csv`, `-c.csv` (ítems de ferretería/oficina, con diferencias realistas: un ítem que falta en uno, una unidad distinta «caja de 12» vs «unidad», un precio con IVA y otro neto marcados en el encabezado, formatos de número distintos). `?demo=1` carga el ejemplo solo.
- Detección de columnas: descripción/ítem, código (opcional), cantidad, unidad, precio unitario, total. Si no detecta bien, el usuario corrige con listas desplegables.
- Calce de ítems: por código si existe; si no, por descripción normalizada (minúsculas, sin tildes ni signos ni espacios dobles). Si usas calce aproximado, márcalo «revisar», nunca en silencio. Los que no calzan se muestran como «solo en A», etc.
- Resultado: tabla por ítem con precio unitario por proveedor, el más bajo destacado, diferencia % contra el más bajo; total por proveedor SOLO sobre ítems que cotizaron todos (y explícalo); alertas: unidad distinta, cantidad distinta, ítem faltante, precio vacío o 0, base distinta (IVA incluido vs neto, si el encabezado lo dice), monedas mezcladas ($/CLP, US$, UF). Exportar a CSV. Se imprime bien y se ve bien en celular.
- Números chilenos y de otros formatos: «1.234,5», «$ 12.990», «12990», «1,234.50». Documenta las reglas.
- La lógica pura en `cotizaciones/comparar.js` (parsear números, detectar columnas, normalizar, calzar, comparar), usada por la página, con pruebas en `cotizaciones/test/comparar.test.mjs` (node:test; node v22 está instalado). Deben pasar: `node --test`.
- `cotizaciones/PROMPT.md`: el pedido que una persona que no programa pega en Claude, ChatGPT o Gemini para que le arme su propio comparador. PRUÉBALO EN FRÍO: en una carpeta temporal vacía fuera del repo, corre el CLI `claude -p "<el prompt>"` (está instalado; sin contexto del proyecto), guarda lo que produzca y revisa con Chrome headless si carga los 3 CSV de ejemplo y muestra la comparación. Registra el resultado tal cual pasó (funcionó / falló en qué). Si no puedes correr la prueba, no digas que se probó.
- `cotizaciones/README.md` con esta estructura (úsala también como plantilla en `PLANTILLA-HERRAMIENTA.md` en la raíz): Qué resuelve · Úsala (enlace grojasc.github.io/hazlo-tu/cotizaciones/) · Cómo la armé (qué IA, el pedido exacto) · Cómo revisar que está bien (3–4 chequeos concretos que cualquiera puede hacer) · Límites · Privacidad.
- Capturas con Chrome headless (`--headless=new --screenshot --window-size=1280,1600` y 390×844) de la portada nueva y de `cotizaciones/?demo=1`, y una página de prompt. Guárdalas en `..\preview-hazlo\` (fuera del repo). Míralas tú mismo y corrige lo que se vea mal (cortes, desbordes, textos encimados).
```

Después hubo un segundo pedido, al ver el resultado: el total sumaba cantidades distintas (un proveedor cotizó 12 rollos de cinta y los otros 24), y eso hacía ver más caros a los otros dos sin serlo. Se pidió que el total compare a todos con la misma cantidad por ítem (por defecto, la más repetida; si hay empate, la mayor), con un selector para elegir la cantidad de un proveedor y un aviso en cada fila donde la cantidad cotizada sea distinta.
