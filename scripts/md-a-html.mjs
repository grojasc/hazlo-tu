// Convierte los .md de prompts/ y guias/ en páginas .html con el estilo del sitio y un botón «Copiar» por pedido.
// El sitio es estático (sin Jekyll): GitHub Pages no convierte los .md. El .md es la fuente; el .html se regenera.
// Uso, desde la raíz del repo: node scripts/md-a-html.mjs
// Entiende lo que usan estas páginas: títulos #, ##, ###, párrafos, listas (- y 1.), bloques ```, ---, **negrita**, `código` y [enlaces](url).
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
export const CARPETAS = { prompts: 'Prompts', guias: 'Guía' };

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function enLinea(t) {
  const codigos = [];
  let s = esc(t).replace(/`([^`]+)`/g, (_, c) => `\u0000${codigos.push(c) - 1}\u0000`);
  s = s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, txt, url) => {
    const destino = /^https?:/.test(url) ? url : url.replace(/\.md(#|$)/, '.html$1');
    const externo = /^https?:/.test(url) ? ' target="_blank" rel="noopener"' : '';
    return `<a href="${destino}"${externo}>${txt}</a>`;
  });
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codigos[+i]}</code>`);
}

/** Devuelve { titulo, descripcion, cuerpo (html), bloques (texto de cada ``` tal cual) }. */
export function convertirMarkdown(md) {
  const lineas = md.replace(/\r\n/g, '\n').split('\n');
  const html = [], bloques = [];
  let titulo = '', descripcion = '', i = 0, enIngles = false, ultimoH2 = '';
  const cerrarIngles = () => { if (enIngles) { html.push('</section>'); enIngles = false; } };
  while (i < lineas.length) {
    const l = lineas[i];
    if (!l.trim()) { i++; continue; }
    let m;
    if ((m = l.match(/^```(\w*)\s*$/))) {
      const contenido = [];
      i++;
      while (i < lineas.length && !/^```\s*$/.test(lineas[i])) contenido.push(lineas[i++]);
      i++;
      const texto = contenido.join('\n');
      bloques.push(texto);
      html.push(`<div class="pedido"><div class="bar"><span>Listo para copiar</span><button class="copiar" type="button">Copiar</button></div><pre>${esc(texto)}</pre></div>`);
      continue;
    }
    if ((m = l.match(/^(#{1,3})\s+(.*)$/))) {
      const n = m[1].length, t = m[2].trim();
      if (n === 1) { titulo = t; html.push(`<h1>${enLinea(t)}</h1>`); }
      else if (n === 2) {
        cerrarIngles();
        ultimoH2 = t;
        if (/^In English/i.test(t)) { html.push('<section lang="en">'); enIngles = true; }
        html.push(`<h2>${enLinea(t)}</h2>`);
      } else html.push(`<h3>${enLinea(t)}</h3>`);
      i++; continue;
    }
    if (/^---+\s*$/.test(l)) { cerrarIngles(); html.push('<hr>'); i++; continue; }
    if ((m = l.match(/^(\s*)(-|\d+\.)\s+/))) {
      const ordenada = /\d/.test(m[2]);
      const items = [];
      while (i < lineas.length && lineas[i].trim()) {
        const it = lineas[i].match(/^(\s*)(-|\d+\.)\s+(.*)$/);
        if (it) items.push(it[3]);
        else items[items.length - 1] += ' ' + lineas[i].trim();   // línea de continuación
        i++;
      }
      const tag = ordenada ? 'ol' : 'ul';
      html.push(`<${tag}>${items.map(x => `<li>${enLinea(x)}</li>`).join('')}</${tag}>`);
      continue;
    }
    const parrafo = [];
    while (i < lineas.length && lineas[i].trim() && !/^(```|#{1,3}\s|---+\s*$|\s*(-|\d+\.)\s+)/.test(lineas[i])) parrafo.push(lineas[i++].trim());
    const t = parrafo.join(' ');
    if (/^\[←[^\]]*\]\([^)]*\)$/.test(t)) { /* «← Inicio»: en la página va arriba, en el encabezado */ }
    else {
      if (!descripcion && /^Qué resuelve/i.test(ultimoH2)) descripcion = t.replace(/[*`[\]]/g, '').replace(/\(([^)]*)\)/g, '');
      html.push(`<p>${enLinea(t)}</p>`);
    }
  }
  cerrarIngles();
  return { titulo, descripcion, cuerpo: html.join('\n'), bloques };
}

export function pagina(md, tipo) {
  const { titulo, descripcion, cuerpo } = convertirMarkdown(md);
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)} · Hazlo tú</title>
<meta name="description" content="${esc(descripcion)}">
<link rel="icon" href="data:,">
<!-- Generada desde el .md del mismo nombre con scripts/md-a-html.mjs. Para cambiar el texto, edita el .md y vuelve a generarla. -->
<style>
:root{--bg:#F4F7F7;--card:#FFFFFF;--ink:#0F172A;--mut:#475569;--line:#E2E8F0;--teal:#0D9488;--teal2:#0F766E;--tealbg:#F0FDFA;--code:#0A1418;--codeink:#E2E8F0}
@media (prefers-color-scheme: dark){:root{--bg:#0A1418;--card:#111D22;--ink:#F1F5F9;--mut:#94A3B8;--line:#1F2F36;--tealbg:#0D2A2A;--teal2:#5EEAD4;--code:#050B0D}}
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--bg);color:var(--ink);font:17px/1.6 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
.wrap{max-width:760px;margin:0 auto;padding:28px 16px 56px}
.kicker{display:inline-block;font-size:12px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:var(--teal2)}
.kicker a{color:inherit;text-decoration:none}
h1{font-size:clamp(30px,6vw,44px);line-height:1.1;letter-spacing:-.03em;margin-top:8px}
h2{font-size:23px;letter-spacing:-.01em;margin-top:36px;line-height:1.3}
h3{font-size:18px;margin-top:24px;line-height:1.35}
p{margin-top:12px}
ul,ol{margin:12px 0 0 22px}
li{margin-top:6px}
a{color:var(--teal2);font-weight:700}
b{font-weight:800}
code{font:15px ui-monospace,Consolas,monospace;background:var(--card);border:1px solid var(--line);border-radius:6px;padding:1px 5px}
hr{border:0;border-top:1px solid var(--line);margin:40px 0 0}
section[lang=en]{margin-top:0}
section[lang=en] h2{color:var(--mut);font-size:19px}
section[lang=en] p,section[lang=en] li{color:var(--mut);font-size:16px}
.pedido{background:var(--code);color:var(--codeink);border-radius:14px;padding:12px 14px 14px;margin-top:12px}
.pedido .bar{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:8px}
.pedido .bar span{font-size:11px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#5EEAD4}
.pedido pre{white-space:pre-wrap;overflow-wrap:anywhere;font:16px/1.55 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--codeink)}
button.copiar{font:inherit;font-size:14px;font-weight:800;border:0;border-radius:8px;padding:7px 14px;cursor:pointer;background:#5EEAD4;color:#0A1418;flex:none}
button.copiar:focus-visible{outline:3px solid #2563EB;outline-offset:2px}
footer{margin-top:44px;padding-top:18px;border-top:1px solid var(--line);font-size:14px;color:var(--mut)}
@media print{.pedido{background:#fff;color:#000;border:1px solid #999}.pedido pre{color:#000}button.copiar{display:none}}
</style>
</head>
<body>
<main class="wrap">
<span class="kicker"><a href="../">← Hazlo tú</a> · ${esc(tipo)}</span>
${cuerpo}
<footer>Texto con licencia <a href="https://creativecommons.org/licenses/by/4.0/deed.es" target="_blank" rel="noopener">CC BY 4.0</a>: puedes copiarlo, adaptarlo y compartirlo, también en tu trabajo, diciendo de dónde viene. · <a href="https://github.com/grojasc/hazlo-tu" target="_blank" rel="noopener">github.com/grojasc/hazlo-tu</a></footer>
</main>
<script>
document.querySelectorAll('.pedido').forEach(function (caja) {
  var boton = caja.querySelector('button.copiar');
  var texto = caja.querySelector('pre').textContent;
  boton.addEventListener('click', function () {
    var listo = function () { boton.textContent = 'Copiado ✓'; setTimeout(function () { boton.textContent = 'Copiar'; }, 1800); };
    if (navigator.clipboard && window.isSecureContext) { navigator.clipboard.writeText(texto).then(listo, respaldo); }
    else respaldo();
    function respaldo() {
      var area = document.createElement('textarea');
      area.value = texto; area.setAttribute('readonly', ''); area.style.position = 'absolute'; area.style.left = '-9999px';
      document.body.appendChild(area); area.select(); document.execCommand('copy'); document.body.removeChild(area); listo();
    }
  });
});
</script>
</body>
</html>
`;
}

/** Lista de { md, html, tipo } con las rutas de cada entrada. */
export function entradas() {
  return Object.entries(CARPETAS).flatMap(([carpeta, tipo]) =>
    readdirSync(join(RAIZ, carpeta)).filter(f => f.endsWith('.md')).sort().map(f => ({
      md: join(RAIZ, carpeta, f), html: join(RAIZ, carpeta, f.replace(/\.md$/, '.html')), tipo
    })));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const e of entradas()) {
    writeFileSync(e.html, pagina(readFileSync(e.md, 'utf8'), e.tipo));
    console.log('generada', e.html.slice(RAIZ.length + 1));
  }
}
