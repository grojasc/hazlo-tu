// Revisa que las páginas .html de prompts/ y guias/ estén al día con su .md y que cada pedido se copie tal cual.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { entradas, pagina, convertirMarkdown } from './md-a-html.mjs';

const desescapar = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

for (const e of entradas()) {
  const nombre = e.md.split(/[\\/]/).slice(-2).join('/');
  test(`${nombre}: la página .html está al día con el .md`, () => {
    assert.ok(existsSync(e.html), 'falta el .html: corre node scripts/md-a-html.mjs');
    assert.equal(readFileSync(e.html, 'utf8'), pagina(readFileSync(e.md, 'utf8'), e.tipo));
  });
  test(`${nombre}: cada pedido del .md está igual en la página, con su botón Copiar`, () => {
    const md = readFileSync(e.md, 'utf8');
    const html = readFileSync(e.html, 'utf8');
    const { bloques } = convertirMarkdown(md);
    const enPagina = [...html.matchAll(/<pre>([\s\S]*?)<\/pre>/g)].map(m => desescapar(m[1]));
    const enMd = [...md.replace(/\r\n/g, '\n').matchAll(/^```\w*\n([\s\S]*?)\n```$/gm)].map(m => m[1]);
    assert.ok(enMd.length > 0);
    assert.deepEqual(bloques, enMd);
    assert.deepEqual(enPagina, enMd);
    assert.equal((html.match(/class="copiar"/g) || []).length, enMd.length);
  });
  test(`${nombre}: los enlaces internos apuntan a páginas que existen`, () => {
    const html = readFileSync(e.html, 'utf8');
    const internos = [...html.matchAll(/href="([^"#:]+)"/g)].map(m => m[1]).filter(h => !h.startsWith('data'));
    for (const h of internos) {
      const destino = join(dirname(e.html), h.endsWith('/') ? h + 'index.html' : h);
      assert.ok(existsSync(destino), `${h} no existe`);
    }
    if (/## In English/.test(readFileSync(e.md, 'utf8'))) assert.match(html, /<section lang="en">/);
  });
}
