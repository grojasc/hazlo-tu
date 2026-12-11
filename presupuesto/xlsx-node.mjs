// Hazlo tú · 04 · Lector y escritor mínimos de .xlsx para Node 22, sin dependencias.
// Los usan generar-ejemplo.mjs (para escribir el ejemplo) y test/revisar.test.mjs (para leerlo como lo lee la página).
// La página no los usa: en el navegador el Excel se lee con SheetJS. Licencia MIT.
import { inflateRawSync, deflateRawSync, crc32 } from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const R = require('./revisar.js');

// ------------------------------------------------------------------ zip
/** Las entradas de un .zip (un .xlsx es un .zip): Map nombre → Buffer. */
export function leerZip(buf) {
  let fin = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { fin = i; break; }
  }
  if (fin < 0) throw new Error('No es un .xlsx válido (no encontré el índice del zip).');
  const total = buf.readUInt16LE(fin + 10);
  let p = buf.readUInt32LE(fin + 16);
  const entradas = new Map();
  for (let k = 0; k < total; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('El índice del zip está dañado.');
    const metodo = buf.readUInt16LE(p + 10), comprimido = buf.readUInt32LE(p + 20);
    const largoNombre = buf.readUInt16LE(p + 28), largoExtra = buf.readUInt16LE(p + 30), largoComentario = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const nombre = buf.toString('utf8', p + 46, p + 46 + largoNombre);
    const inicio = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const datos = buf.subarray(inicio, inicio + comprimido);
    entradas.set(nombre, metodo === 8 ? inflateRawSync(datos) : Buffer.from(datos));
    p += 46 + largoNombre + largoExtra + largoComentario;
  }
  return entradas;
}

/** Un .zip con las entradas dadas (Map nombre → Buffer o texto), comprimidas y con fecha fija. */
export function escribirZip(entradas) {
  const locales = [], indice = [];
  const hora = (12 << 11), dia = ((2026 - 1980) << 9) | (12 << 5) | 11;   // 11-dic-2026 12:00
  let offset = 0;
  for (const [nombre, contenido] of entradas) {
    const datos = Buffer.isBuffer(contenido) ? contenido : Buffer.from(contenido, 'utf8');
    const comp = deflateRawSync(datos, { level: 9 });
    const crc = crc32(datos) >>> 0;
    const n = Buffer.from(nombre, 'utf8');
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(0x0800, 6); l.writeUInt16LE(8, 8);
    l.writeUInt16LE(hora, 10); l.writeUInt16LE(dia, 12); l.writeUInt32LE(crc, 14);
    l.writeUInt32LE(comp.length, 18); l.writeUInt32LE(datos.length, 22); l.writeUInt16LE(n.length, 26); l.writeUInt16LE(0, 28);
    locales.push(l, n, comp);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10);
    c.writeUInt16LE(hora, 12); c.writeUInt16LE(dia, 14); c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(datos.length, 24); c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(offset, 42);
    indice.push(c, n);
    offset += 30 + n.length + comp.length;
  }
  const largoIndice = indice.reduce((s, b) => s + b.length, 0);
  const f = Buffer.alloc(22);
  f.writeUInt32LE(0x06054b50, 0); f.writeUInt16LE(entradas.size, 8); f.writeUInt16LE(entradas.size, 10);
  f.writeUInt32LE(largoIndice, 12); f.writeUInt32LE(offset, 16);
  return Buffer.concat([...locales, ...indice, f]);
}

// ------------------------------------------------------------------ xlsx → estructura neutra de revisar.js
const atributo = (texto, nombre) => {
  const m = new RegExp(`(?:^|\\s)${nombre.replace(':', '\\:')}="([^"]*)"`).exec(texto);
  return m ? m[1] : null;
};
export const desescapar = s => String(s)
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const textos = xml => [...xml.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(m => desescapar(m[1])).join('');

const FORMATOS_INTERNOS = {
  0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00',
  14: 'm/d/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 20: 'h:mm', 22: 'm/d/yyyy h:mm', 49: '@'
};

function leerFormatos(xml) {
  const propios = {};
  for (const m of xml.matchAll(/<numFmt\b([^>]*)\/?>/g)) propios[atributo(m[1], 'numFmtId')] = desescapar(atributo(m[1], 'formatCode') || '');
  const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml);
  if (!xfs) return [];
  return [...xfs[1].matchAll(/<xf\b([^>]*?)\/?>/g)].map(m => {
    const id = atributo(m[1], 'numFmtId') || '0';
    return propios[id] ?? FORMATOS_INTERNOS[id] ?? null;
  });
}

function leerHoja(xml, compartidos, formatos) {
  const celdas = {}, maestras = {};
  for (const m of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const a = m[1], cuerpo = m[2] || '';
    const r = atributo(a, 'r'), t = atributo(a, 't') || 'n', s = Number(atributo(a, 's') || 0);
    const fm = /<f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/.exec(cuerpo);
    const vm = /<v>([\s\S]*?)<\/v>/.exec(cuerpo);
    let f = null;
    if (fm) {
      f = fm[2] !== undefined && fm[2] !== '' ? desescapar(fm[2]) : null;
      if (atributo(fm[1], 't') === 'shared') {
        // fórmula compartida: Excel la guarda una vez y las demás celdas la copian corrida
        const si = atributo(fm[1], 'si');
        if (f) maestras[si] = { f, dir: r };
        else if (maestras[si]) {
          const o = R.leerDir(maestras[si].dir), p = R.leerDir(r);
          f = R.trasladarFormula(maestras[si].f, p.fila - o.fila, p.col - o.col);
        }
      }
    }
    let v = vm ? desescapar(vm[1]) : null, tipo;
    if (t === 's') { v = compartidos[Number(v)]; tipo = 's'; }
    else if (t === 'str') tipo = 's';
    else if (t === 'inlineStr') { v = textos(cuerpo); tipo = 's'; }
    else if (t === 'b') { v = v === '1'; tipo = 'b'; }
    else if (t === 'e') tipo = 'e';
    else { v = v === null || v === '' ? null : Number(v); tipo = v === null ? 'z' : 'n'; }   // <v></v>: fórmula sin valor guardado
    const z = formatos[s] || null;
    if (tipo === 'n' && z && R.esFormatoFecha(z)) { tipo = 'd'; v = R.fechaISO(R.serialAFecha(v)); }
    if (f === null && (tipo === 'z' || (tipo === 's' && (v === null || v === '')))) continue;
    celdas[r] = { t: tipo, v, f, z };
  }
  return celdas;
}

/** Lee un .xlsx (Buffer) y lo deja en la estructura neutra que revisa revisar.js, como lo hace la página con SheetJS. */
export function leerXlsx(buf) {
  const zip = leerZip(buf);
  const texto = n => zip.has(n) ? zip.get(n).toString('utf8') : '';
  const libro = texto('xl/workbook.xml');
  const destinos = {};
  for (const m of texto('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
    const objetivo = atributo(m[1], 'Target');
    destinos[atributo(m[1], 'Id')] = objetivo.startsWith('/') ? objetivo.slice(1) : 'xl/' + objetivo;
  }
  const hojas = [...libro.matchAll(/<sheet\b([^>]*?)\/?>/g)].map(m => ({ nombre: desescapar(atributo(m[1], 'name')), ruta: destinos[atributo(m[1], 'r:id')] }));
  const compartidos = [...texto('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => textos(m[1]));
  const formatos = leerFormatos(texto('xl/styles.xml'));
  const nombres = [...libro.matchAll(/<definedName\b([^>]*)>([\s\S]*?)<\/definedName>/g)].map(m => {
    const local = atributo(m[1], 'localSheetId');
    return { nombre: desescapar(atributo(m[1], 'name')), ref: desescapar(m[2]), hoja: local !== null ? hojas[Number(local)].nombre : null };
  });
  return { hojas: hojas.map(h => ({ nombre: h.nombre, celdas: leerHoja(texto(h.ruta), compartidos, formatos) })), nombres };
}
