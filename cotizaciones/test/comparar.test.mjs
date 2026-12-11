// Pruebas de cotizaciones/comparar.js. Correr desde la raíz del repo: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const carpeta = join(dirname(fileURLToPath(import.meta.url)), '..');
const C = require(join(carpeta, 'comparar.js'));           // el mismo archivo que carga la página
const EJEMPLO = require(join(carpeta, 'ejemplo.js'));       // copia del ejemplo para abrir la página sin internet

const leerArchivo = letra => readFileSync(join(carpeta, `ejemplo-proveedor-${letra}.csv`), 'utf8');
const ejemplo = () => ['a', 'b', 'c'].map(l =>
  C.leerCotizacion(C.parsearCSV(leerArchivo(l)), { nombre: `Proveedor ${l.toUpperCase()}` }));
const fila = (res, inicio) => res.filas.find(f => f.descripcion.toLowerCase().startsWith(inicio));

// ------------------------------------------------------------------ números
test('números: formatos chilenos y de otros países', () => {
  assert.equal(C.parsearNumero('1.234,5'), 1234.5);
  assert.equal(C.parsearNumero('$ 12.990'), 12990);
  assert.equal(C.parsearNumero('12990'), 12990);
  assert.equal(C.parsearNumero('1,234.50'), 1234.5);
  assert.equal(C.parsearNumero('1.234.567'), 1234567);
  assert.equal(C.parsearNumero('1,234,567'), 1234567);
  assert.equal(C.parsearNumero('1.234.567,89'), 1234567.89);
  assert.equal(C.parsearNumero('US$ 1,250.00'), 1250);
  assert.equal(C.parsearNumero('UF 12,5'), 12.5);
  assert.equal(C.parsearNumero('$ 3.490'), 3490);
  assert.equal(C.parsearNumero('2,5'), 2.5);
  assert.equal(C.parsearNumero('-1.500'), -1500);
  assert.equal(C.parsearNumero('(1.500)'), -1500);
  assert.equal(C.parsearNumero(42), 42);
});

test('números: un solo signo con 3 dígitos depende del formato de la columna', () => {
  assert.equal(C.parsearNumero('12.990', 'cl'), 12990);
  assert.equal(C.parsearNumero('12,990', 'cl'), 12.99);
  assert.equal(C.parsearNumero('12,990', 'us'), 12990);
  assert.equal(C.parsearNumero('12.990', 'us'), 12.99);
  assert.equal(C.parsearNumero('0.00', 'us'), 0);
  assert.equal(C.esAmbiguo('12.990'), true);
  assert.equal(C.esAmbiguo('$ 1,234'), true);
  assert.equal(C.esAmbiguo('1.234,5'), false);
});

test('números: lo que no es número queda vacío (null), no en 0', () => {
  for (const v of ['', '   ', '-', 's/p', 'Sin stock', '12 cajas', '1.2.3', null, undefined]) {
    assert.equal(C.parsearNumero(v), null, `«${v}»`);
  }
});

test('formato de números de una columna', () => {
  assert.equal(C.detectarFormatoNumeros(['3,350.00', '249.00', '0.00']), 'us');
  assert.equal(C.detectarFormatoNumeros(['1.234,5', '990']), 'cl');
  assert.equal(C.detectarFormatoNumeros(['1.234.567']), 'cl');
  assert.equal(C.detectarFormatoNumeros(['$ 3.490', '$ 12.990']), null);   // no hay cómo saber
});

test('monedas', () => {
  assert.equal(C.detectarMoneda('US$ 10'), 'USD');
  assert.equal(C.detectarMoneda('Precio (USD)'), 'USD');
  assert.equal(C.detectarMoneda('UF 3,2'), 'UF');
  assert.equal(C.detectarMoneda('$ 1.000'), 'CLP');
  assert.equal(C.detectarMoneda('Total CLP'), 'CLP');
  assert.equal(C.detectarMoneda('1000'), null);
  assert.equal(C.detectarMoneda('Peso neto (kg)'), null);
});

// ------------------------------------------------------------------ texto y unidades
test('normalizar descripciones: minúsculas, sin tildes, sin signos, sin espacios dobles', () => {
  assert.equal(C.normalizarTexto('LÁPIZ  Pasta-azul!'), 'lapiz pasta azul');
  assert.equal(C.normalizarTexto('Tornillo 8x1 pulg. (caja 100)'), 'tornillo 8 x 1 pulg caja 100');
  assert.equal(C.normalizarTexto('SILICONA 280ML'), 'silicona 280 ml');
  assert.equal(C.normalizarTexto('Ñandú'), 'nandu');
  assert.equal(C.normalizarTexto(null), '');
});

test('unidades equivalentes y envases', () => {
  for (const u of ['UN', 'c/u', 'Unidad', 'unidades', 'u']) assert.equal(C.normalizarUnidad(u).clave, 'unidad', u);
  for (const u of ['caja x 12', 'Caja de 12', 'CJ 12', 'cajas de 12']) {
    assert.deepEqual(C.normalizarUnidad(u), { clave: 'caja de 12', factor: 12 }, u);
  }
  assert.equal(C.normalizarUnidad('CJ').clave, 'caja');
  assert.equal(C.normalizarUnidad('').clave, '');
});

// ------------------------------------------------------------------ columnas, encabezado, IVA
test('detecta columnas con nombres distintos', () => {
  const casos = [
    [['Código', 'Descripción', 'Cantidad', 'Unidad', 'Precio unit. neto', 'Total neto'], [0, 1, 2, 3, 4, 5]],
    [['Cod.', 'Descripcion', 'Cant', 'U/M', 'P. Unitario', 'Total Linea'], [0, 1, 2, 3, 4, 5]],
    [['Producto', 'Cant.', 'Formato', 'Precio c/IVA', 'Total c/IVA'], [-1, 0, 1, 2, 3, 4]],
    [['SKU', 'Detalle', 'Qty', 'UM', 'Valor unitario', 'Valor total'], [0, 1, 2, 3, 4, 5]]
  ];
  for (const [enc, [codigo, descripcion, cantidad, unidad, precio, total]] of casos) {
    assert.deepEqual(C.detectarColumnas(enc, []), { descripcion, codigo, cantidad, unidad, precio, total }, enc.join(' | '));
  }
});

test('un «Ítem» que solo numera las líneas no se toma como descripción', () => {
  const filas = [['Ítem', 'Glosa', 'Cant', 'Precio'], ['1', 'Resma carta', '2', '3490'], ['2', 'Lápiz', '5', '290']];
  const m = C.detectarColumnas(filas[0], filas.slice(1));
  assert.equal(m.descripcion, 1);
  const solo = [['Ítem', 'Cant', 'Precio'], ['1', '2', '3490']];
  assert.equal(C.detectarColumnas(solo[0], solo.slice(1)).descripcion, -1);
});

test('encuentra el encabezado aunque arriba haya títulos', () => {
  const filas = C.parsearCSV(leerArchivo('c'));
  assert.equal(C.detectarFilaEncabezado(filas), 3);
});

test('base de los precios: con IVA o neto', () => {
  assert.equal(C.detectarBase(['Precio c/IVA']), 'con IVA');
  assert.equal(C.detectarBase(['Precio IVA incluido']), 'con IVA');
  assert.equal(C.detectarBase(['Precio unit. neto']), 'neto');
  assert.equal(C.detectarBase(['Precio + IVA']), 'neto');
  assert.equal(C.detectarBase(['Los precios no incluyen IVA']), 'neto');
  assert.equal(C.detectarBase(['Precio']), null);
  assert.equal(C.detectarBase(['Precio', 'Precios incluyen IVA']), 'con IVA');
});

// ------------------------------------------------------------------ lectura de los ejemplos
test('lee los 3 ejemplos: columnas, formato, base y filas de totales', () => {
  const [a, b, c] = ejemplo();
  assert.equal(a.items.length, 8);
  assert.equal(b.items.length, 9);
  assert.equal(c.items.length, 10);
  assert.deepEqual(a.ignoradas.map(i => i.motivo), ['total', 'total', 'total']);   // Neto, IVA y Total
  assert.deepEqual(c.ignoradas.map(i => i.fila), [15]);                            // TOTAL c/IVA
  assert.equal(a.base, 'neto');
  assert.equal(b.base, null);
  assert.equal(c.base, 'con IVA');
  assert.equal(b.formatos.precio, 'us');
  assert.equal(a.formatos.precio, 'cl');
  assert.equal(a.formatoSupuesto.precio, true);
  assert.deepEqual(a.monedas, ['CLP']);
  assert.equal(a.items[0].precio, 3490);
  assert.equal(b.items[0].precio, 3350);
  assert.equal(b.items[0].total, 67000);
  assert.equal(c.items[0].precio, 3990);
  assert.equal(a.items[0].fila, 3);   // fila como la ve Excel
});

test('sin precio unitario, lo calcula con total ÷ cantidad y lo marca', () => {
  const cot = C.leerCotizacion([['Descripción', 'Cantidad', 'Precio', 'Total'], ['Lápiz', '10', '', '2.900']]);
  assert.equal(cot.items[0].precio, 290);
  assert.equal(cot.items[0].precioCalculado, true);
});

// ------------------------------------------------------------------ calce
test('parecido: medidas o tallas distintas no se juntan', () => {
  assert.equal(C.parecido('Cinta embalaje 48 mm', 'Cinta embalaje 24 mm'), 0);
  assert.equal(C.parecido('Guantes nitrilo talla M', 'Guantes nitrilo talla L'), 0);
  assert.ok(C.parecido('Corchetera de escritorio', 'Corchetera escritorio metálica') >= C.UMBRAL_PARECIDO);
});

test('calce de los ejemplos: por código, por descripción, por parecido y los que quedan solos', () => {
  const grupos = C.calzar(ejemplo());
  assert.equal(grupos.length, 10);
  const g = inicio => grupos.find(x => x.items.some(i => i && i.descripcion.toLowerCase().startsWith(inicio)));
  const lapiz = g('lápiz');
  assert.equal(lapiz.items[1].via, 'código');
  assert.equal(lapiz.items[2].via, 'descripción');         // «LÁPIZ PASTA AZUL» = «Lápiz pasta azul»
  assert.equal(g('corchetera').items[2].via, 'parecido');  // «Corchetera escritorio metálica»
  assert.equal(g('tornillo').items[2].via, 'descripción'); // solo cambian signos
  const silicona = g('silicona');
  assert.equal(silicona.items[0], null);
  assert.equal(silicona.items[2].via, 'descripción');      // «280ML» = «280 ml»
  const despacho = g('despacho');
  assert.deepEqual(despacho.items.map(Boolean), [false, false, true]);
});

test('cada ítem se usa una sola vez', () => {
  const grupos = C.calzar(ejemplo());
  const usados = grupos.flatMap(g => g.items.map((it, p) => it ? `${p}:${it.fila}` : null).filter(Boolean));
  assert.equal(new Set(usados).size, usados.length);
  assert.equal(usados.length, 8 + 9 + 10);
});

// ------------------------------------------------------------------ comparación
test('comparación del ejemplo, pasando a neto los precios con IVA', () => {
  const r = C.comparar(ejemplo());
  assert.equal(r.filas.length, 10);
  const resma = fila(r, 'resma');
  assert.deepEqual(resma.celdas.map(c => c.masBajo), [false, true, false]);
  assert.ok(Math.abs(resma.celdas[2].precioComparado - 3990 / 1.19) < 1e-9);
  assert.equal(resma.celdas[2].convertido, true);
  assert.ok(Math.abs(resma.celdas[0].diferencia - (3490 - 3350) / 3350) < 1e-9);

  const lapiz = fila(r, 'lápiz');
  assert.equal(lapiz.celdas[0].comparable, false);                 // caja de 12 contra unidad
  assert.deepEqual(lapiz.celdas.map(c => c.masBajo), [false, false, true]);
  const aviso = lapiz.alertas.find(a => a.tipo === 'unidad');
  assert.match(aviso.texto, /caja de 12/);
  assert.match(aviso.texto, /\$ 249 por unidad/);

  assert.ok(fila(r, 'cinta').alertas.some(a => a.tipo === 'cantidad'));
  const huincha = fila(r, 'huincha');
  assert.ok(huincha.alertas.some(a => a.tipo === 'precio' && /precio 0/.test(a.texto)));
  assert.equal(huincha.celdas[1].comparable, false);
  assert.ok(fila(r, 'silicona').alertas.some(a => a.tipo === 'falta' && /Proveedor A/.test(a.texto)));
  assert.ok(fila(r, 'despacho').alertas.some(a => a.tipo === 'solo'));
  assert.ok(r.avisos.some(a => a.tipo === 'base'));
});

test('el calce por parecido nunca es silencioso', () => {
  const r = C.comparar(ejemplo());
  for (const f of r.filas) {
    f.celdas.forEach((c, p) => {
      if (c && c.via === 'parecido') assert.ok(f.alertas.some(a => a.tipo === 'revisar' && a.proveedores.includes(p)));
    });
  }
  assert.ok(fila(r, 'corchetera').alertas.some(a => a.tipo === 'revisar'));
});

test('totales: solo con los ítems que cotizaron todos, con la misma cantidad', () => {
  const r = C.comparar(ejemplo());
  assert.equal(r.comunes, 7);   // fuera: huincha (precio 0), silicona (falta en A), despacho (solo C)
  assert.deepEqual(r.excluidas.map(f => f.descripcion.split(' ')[0].toLowerCase()), ['huincha', 'silicona', 'despacho']);
  assert.deepEqual(r.excluidas.map(f => f.motivoTotal), ['Proveedor B sin precio', 'no está en Proveedor A', 'solo lo cotizó Proveedor C']);
  // precio unitario × cantidad de referencia; el lápiz de A (caja de 12) va por unidad: 2.990 ÷ 12 × 60
  assert.ok(Math.abs(r.totales[0].total - (3490 * 20 + 2990 / 12 * 60 + 1890 * 15 + 990 * 24 + 6490 * 4 + 5990 * 10 + 4150 * 5)) < 1e-6);
  assert.ok(Math.abs(r.totales[1].total - (3350 * 20 + 249 * 60 + 1950 * 15 + 1050 * 24 + 5990 * 4 + 6290 * 10 + 3990 * 5)) < 1e-6);
  // C cotizó 12 rollos de cinta; se compara con 24, la cantidad más repetida
  assert.ok(Math.abs(r.totales[2].total - (3990 * 20 + 290 * 60 + 2190 * 15 + 1190 * 24 + 7490 * 4 + 7190 * 10 + 4790 * 5) / 1.19) < 1e-6);
  assert.equal(Math.round(r.totales[2].total), 239008);
  assert.deepEqual(r.totales.map(t => t.masBajo), [false, false, true]);
  assert.deepEqual(r.totales.map(t => t.diferencia === null ? null : Math.round(t.diferencia * 1000) / 10), [1.9, 1.8, 0]);
  // lo que suma cada cotización con sus propias cantidades queda aparte
  assert.equal(Math.round(r.totales[2].totalCotizado), 227008);
  assert.equal(r.totales[0].totalCotizado, 243470);
  assert.match(r.criterio, /misma cantidad para todos: la que más se repite/);
  assert.match(r.criterio, /«Cinta de embalaje transparente 48 mm» \(comparo con 24\)/);
});

test('cantidad distinta: dice quién cotizó cuánto y con qué cantidad compara', () => {
  const r = C.comparar(ejemplo());
  const cinta = fila(r, 'cinta');
  assert.equal(cinta.cantidadRef, 24);
  const a = cinta.alertas.find(x => x.tipo === 'cantidad');
  assert.equal(a.texto, 'Proveedor A cotizó 24, Proveedor B cotizó 24 y Proveedor C cotizó 12; comparo con 24 (la más repetida).');
  // el lápiz: 5 cajas de 12 = 60 unidades, igual que los otros: sin aviso de cantidad
  const lapiz = fila(r, 'lápiz');
  assert.equal(lapiz.cantidadRef, 60);
  assert.equal(lapiz.enUnidad, true);
  assert.ok(!lapiz.alertas.some(x => x.tipo === 'cantidad'));
});

const cot = (nombre, filas) => C.leerCotizacion([['Descripción', 'Cantidad', 'Unidad', 'Precio'], ...filas], { nombre });

test('cantidad de referencia: si hay empate, la mayor', () => {
  const r = C.comparar([cot('A', [['Lápiz', '10', 'un', '300']]), cot('B', [['Lápiz', '20', 'un', '290']])]);
  assert.equal(r.filas[0].cantidadRef, 20);
  assert.equal(r.totales[0].total, 300 * 20);
  assert.equal(r.totales[1].total, 290 * 20);
  assert.match(r.filas[0].alertas.find(x => x.tipo === 'cantidad').texto, /comparo con 20 \(la más repetida\)/);
});

test('comparar con la cantidad de un proveedor elegido', () => {
  const r = C.comparar(ejemplo(), { cantidadDe: 2 });
  assert.equal(fila(r, 'cinta').cantidadRef, 12);
  assert.match(fila(r, 'cinta').alertas.find(x => x.tipo === 'cantidad').texto, /comparo con 12 \(la de Proveedor C\)/);
  assert.equal(r.totales[0].total, 243470 - 990 * 12);
  assert.ok(Math.abs(r.totales[2].total - r.totales[2].totalCotizado) < 1e-6);   // C con sus propias cantidades
  assert.match(r.criterio, /la que cotizó Proveedor C/);
  // si el elegido no trae cantidad en un ítem, usa la más repetida y lo dice
  const s = C.comparar([cot('A', [['Lápiz', '', 'un', '300']]), cot('B', [['Lápiz', '20', 'un', '290']]), cot('C', [['Lápiz', '10', 'un', '280']])], { cantidadDe: 0 });
  assert.equal(s.filas[0].cantidadRef, 20);
  assert.match(s.filas[0].alertas.find(x => x.tipo === 'cantidad').texto, /A no trae cantidad en este ítem/);
});

test('unidades que no se pueden igualar quedan fuera del total y se dice por qué', () => {
  const r = C.comparar([cot('A', [['Cemento', '10', 'saco', '5990'], ['Lápiz', '5', 'un', '300']]),
    cot('B', [['Cemento', '250', 'kg', '260'], ['Lápiz', '5', 'un', '290']])]);
  assert.equal(r.comunes, 1);
  assert.match(r.excluidas[0].motivoTotal, /unidades que no puedo igualar: A por saco y B por kg/);
  assert.equal(r.totales[0].total, 1500);
});

test('sin cantidad en ninguna cotización: suma 1 y avisa', () => {
  const a = C.leerCotizacion([['Descripción', 'Precio'], ['Lápiz', '300']], { nombre: 'A' });
  const b = C.leerCotizacion([['Descripción', 'Precio'], ['Lápiz', '290']], { nombre: 'B' });
  const r = C.comparar([a, b]);
  assert.equal(r.filas[0].cantidadRef, null);
  assert.equal(r.totales[0].total, 300);
  assert.ok(r.avisosTotal.some(x => /no trae cantidad en ninguna cotización/.test(x)));
});

test('sin pasar a neto: no mezcla precios con IVA y netos', () => {
  const r = C.comparar(ejemplo(), { aNeto: false });
  const resma = fila(r, 'resma');
  assert.equal(resma.celdas[2].comparable, false);
  assert.equal(resma.celdas[2].precioComparado, 3990);
  assert.ok(resma.alertas.some(a => a.tipo === 'base'));
  assert.equal(r.totalComparable, false);
  assert.ok(r.totales.every(t => !t.masBajo));
});

test('monedas mezcladas: avisa y no compara', () => {
  const a = C.leerCotizacion([['Descripción', 'Precio'], ['Lápiz', '$ 290']], { nombre: 'A' });
  const b = C.leerCotizacion([['Descripción', 'Precio'], ['Lápiz', 'US$ 0,30']], { nombre: 'B' });
  const r = C.comparar([a, b]);
  assert.ok(r.filas[0].alertas.some(x => x.tipo === 'moneda'));
  assert.ok(r.filas[0].celdas.every(c => !c.masBajo));
  assert.ok(r.avisos.some(x => x.tipo === 'moneda'));
  assert.equal(r.totalComparable, false);
});

test('mismo código con descripciones muy distintas: pide revisar', () => {
  const a = C.leerCotizacion([['Código', 'Descripción', 'Precio'], ['X-1', 'Resma papel carta', '3490']], { nombre: 'A' });
  const b = C.leerCotizacion([['Código', 'Descripción', 'Precio'], ['X-1', 'Guantes de nitrilo', '3350']], { nombre: 'B' });
  const r = C.comparar([a, b]);
  assert.ok(r.filas[0].alertas.some(x => x.tipo === 'revisar' && /mismo código/.test(x.texto)));
});

test('total de la línea que no cuadra con cantidad × precio', () => {
  const a = C.leerCotizacion([['Descripción', 'Cantidad', 'Precio', 'Total'], ['Lápiz', '10', '290', '3.900']], { nombre: 'A' });
  const b = C.leerCotizacion([['Descripción', 'Cantidad', 'Precio', 'Total'], ['Lápiz', '10', '300', '3.000']], { nombre: 'B' });
  const r = C.comparar([a, b]);
  assert.ok(r.filas[0].alertas.some(x => x.tipo === 'cuadra' && x.proveedores[0] === 0));
  assert.ok(!r.filas[0].alertas.some(x => x.tipo === 'cuadra' && x.proveedores[0] === 1));
});

// ------------------------------------------------------------------ exportar
test('CSV de salida: punto y coma, coma decimal y una fila por ítem', () => {
  const r = C.comparar(ejemplo());
  const csv = C.aCSV(r);
  assert.equal(csv[0], '﻿');
  const lineas = csv.slice(1).trim().split('\r\n');
  assert.match(lineas[0], /^Ítem;Código;Cantidad para el total;Proveedor A · precio unitario;/);
  assert.ok(lineas.some(l => /^Cinta de embalaje transparente 48 mm;OF-04;24;/.test(l)));
  assert.equal(lineas.length >= 1 + r.filas.length + 2, true);
  assert.match(csv, /3352,94/);   // 3.990 ÷ 1,19 con coma decimal
});

// ------------------------------------------------------------------ el ejemplo incluido en la página
test('la copia del ejemplo (ejemplo.js) es igual a los 3 CSV', () => {
  const limpio = s => s.replace(/^﻿/, '').replace(/\r\n/g, '\n');
  for (const l of ['a', 'b', 'c']) assert.equal(limpio(EJEMPLO[l]), limpio(leerArchivo(l)), `ejemplo-proveedor-${l}.csv`);
});
