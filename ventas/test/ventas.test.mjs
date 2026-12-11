// Pruebas de ventas/ventas.js. Correr desde la raíz del repo: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const carpeta = join(dirname(fileURLToPath(import.meta.url)), '..');
const V = require(join(carpeta, 'ventas.js'));                 // el mismo archivo que carga la página
const EJEMPLO = require(join(carpeta, 'ejemplo.js'));           // copia del ejemplo para abrir la página sin internet
const { generar } = await import(pathToFileURL(join(carpeta, 'generar-ejemplo.mjs')).href);

const textoEjemplo = () => readFileSync(join(carpeta, 'ejemplo-ventas.csv'), 'utf8');
const leerEjemplo = () => V.leerVentas(V.parsearCSV(textoEjemplo()));
const ENC = ['Fecha', 'Producto', 'Cliente', 'Vendedor', 'Monto'];
/** Un archivo chico: filas [fecha, producto, cliente, vendedor, monto]. */
const archivo = (filas, enc = ENC) => V.leerVentas([enc, ...filas]);
const cerca = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg || ''} ${a} ≠ ${b}`);

// ------------------------------------------------------------------ números
test('números: formatos chilenos y de otros países', () => {
  assert.equal(V.parsearNumero('1.234,5'), 1234.5);
  assert.equal(V.parsearNumero('$ 12.990'), 12990);
  assert.equal(V.parsearNumero('12990'), 12990);
  assert.equal(V.parsearNumero('1,234.50'), 1234.5);
  assert.equal(V.parsearNumero('1.234.567'), 1234567);
  assert.equal(V.parsearNumero('-12.990'), -12990);
  assert.equal(V.parsearNumero('−8.250'), -8250);          // signo menos tipográfico
  assert.equal(V.parsearNumero('(1.500)'), -1500);
  assert.equal(V.parsearNumero(45900), 45900);
  assert.equal(V.parsearNumero('12,990', 'us'), 12990);
  assert.equal(V.parsearNumero('12.990', 'us'), 12.99);
  for (const v of ['', '-', 'N/A', 'sin monto', '1.2.3', null, undefined]) assert.equal(V.parsearNumero(v), null, `«${v}»`);
});

test('formato de números de una columna', () => {
  assert.equal(V.detectarFormatoNumeros(['1.245.000', '45.900', '45900']), 'cl');
  assert.equal(V.detectarFormatoNumeros(['3,350.00', '249.00']), 'us');
  assert.equal(V.detectarFormatoNumeros(['45.900', '12.990']), null);        // no hay cómo saber
  const d = archivo([['01-03-2026', 'Resma', 'A', 'V1', '45.900'], ['02-03-2026', 'Lápiz', 'A', 'V1', '12.990']]);
  assert.equal(d.formatos.monto, 'cl');
  assert.equal(d.formatoSupuesto.monto, '45.900');                            // lo dice en un aviso
  assert.equal(d.lineas[0].monto, 45900);
  assert.ok(V.analizar(d).avisos.some(a => a.tipo === 'numeros' && /«45\.900» = 45900/.test(a.texto)));
});

// ------------------------------------------------------------------ fechas
test('fechas: formatos que se leen', () => {
  const f = (v, o) => (V.parsearFecha(v, o) || {}).fecha || null;
  assert.equal(f('25-04-2026'), '2026-04-25');
  assert.equal(f('25/04/2026'), '2026-04-25');
  assert.equal(f('25.04.26'), '2026-04-25');
  assert.equal(f('2026-04-25'), '2026-04-25');
  assert.equal(f('2026/4/5'), '2026-04-05');
  assert.equal(f('20260425'), '2026-04-25');
  assert.equal(f('2026-04-25 10:22:05'), '2026-04-25');
  assert.equal(f('2026-04-25T10:22:00Z'), '2026-04-25');
  assert.equal(f('25-04-2026 18:40'), '2026-04-25');
  assert.equal(f('4-mar-2026'), '2026-03-04');
  assert.equal(f('4 de marzo de 2026'), '2026-03-04');
  assert.equal(f('Mar 4, 2026'), '2026-03-04');
  assert.equal(f(46000), '2025-12-09');                        // número de fecha de Excel
  assert.equal(f(46000.75), '2025-12-09');                     // con hora
  assert.equal(f(45658), '2025-01-01');
});

test('fechas: lo que no es fecha queda sin leer (null)', () => {
  for (const v of ['31-02-2026', '2026-13-01', '29-02-2025', '13-13-2026', 'pendiente', '', '   ', 'Total general', '45.900', null, undefined, 12]) {
    assert.equal(V.parsearFecha(v), null, `«${v}»`);
  }
  assert.equal(V.parsearFecha('29-02-2028').fecha, '2028-02-29');   // bisiesto
});

test('fechas ambiguas: 03-04-2026 se lee día-mes (regla chilena) salvo que se pida mes-día', () => {
  const a = V.parsearFecha('03-04-2026');
  assert.deepEqual([a.fecha, a.ambigua], ['2026-04-03', true]);
  assert.equal(V.parsearFecha('03-04-2026', 'mdy').fecha, '2026-03-04');
  assert.equal(V.parsearFecha('25-04-2026').ambigua, false);
  assert.equal(V.parsearFecha('04-25-2026').fecha, '2026-04-25');   // solo se puede leer mes-día
  assert.equal(V.parsearFecha('03-03-2026').ambigua, false);        // se lee igual de las dos formas
  assert.equal(V.parsearFecha('2026-03-04').ambigua, false);        // aaaa-mm-dd nunca es ambigua
});

test('orden de las fechas de una columna', () => {
  assert.equal(V.detectarOrdenFechas(['03-04-2026', '05-06-2026']).orden, 'dmy');            // nada dice lo contrario
  assert.equal(V.detectarOrdenFechas(['03-04-2026', '25-04-2026']).orden, 'dmy');
  const us = V.detectarOrdenFechas(['03-04-2026', '04-25-2026', '2026-04-01']);
  assert.deepEqual([us.orden, us.mdy, us.dmy, us.ambiguas], ['mdy', 1, 0, 1]);
  assert.equal(V.detectarOrdenFechas(['25-04-2026', '04-25-2026']).orden, 'dmy');            // mezcladas: la chilena, y se avisa
  const d = archivo([['03-04-2026', 'Resma', 'A', 'V1', '1000'], ['04-25-2026', 'Lápiz', 'A', 'V1', '500']]);
  assert.equal(d.fechas.orden, 'mdy');
  assert.equal(d.lineas[0].fecha, '2026-03-04');
  const aviso = V.analizar(d).avisos.find(a => a.tipo === 'fechasAmbiguas');
  assert.match(aviso.texto, /Las leí como mes-día porque la columna trae fechas como «04-25-2026»/);
  const elegido = V.leerVentas([ENC, ['03-04-2026', 'Resma', 'A', 'V1', '1000'], ['04-25-2026', 'Lápiz', 'A', 'V1', '500']], { ordenFechas: 'dmy' });
  assert.equal(elegido.lineas[0].fecha, '2026-04-03');
  assert.equal(elegido.lineas[1].fecha, '2026-04-25');                                       // la única lectura posible
  assert.match(V.analizar(elegido).avisos.find(a => a.tipo === 'fechasAmbiguas').texto,
    /Las leí como día-mes, como elegiste\. Ojo: 1 fecha de la columna solo se puede leer como mes-día \(como «04-25-2026»\)/);
  const alReves = V.leerVentas([ENC, ['03-04-2026', 'Resma', 'A', 'V1', '1000'], ['25-04-2026', 'Lápiz', 'A', 'V1', '500']], { ordenFechas: 'mdy' });
  assert.equal(alReves.lineas[0].fecha, '2026-03-04');                                       // mes-día, como se eligió
  assert.match(V.analizar(alReves).avisos.find(a => a.tipo === 'fechasAmbiguas').texto,
    /Las leí como mes-día, como elegiste\. Ojo: 1 fecha de la columna solo se puede leer como día-mes \(como «25-04-2026»\)/);
});

// ------------------------------------------------------------------ columnas
test('detecta columnas con nombres distintos', () => {
  const casos = [
    [['Fecha', 'N° documento', 'Cliente', 'Producto', 'Categoría', 'Cantidad', 'Precio unitario', 'Total', 'Vendedor'],
      { fecha: 0, documento: 1, cliente: 2, producto: 3, categoria: 4, cantidad: 5, precio: 6, monto: 7, vendedor: 8 }],
    [['Fecha emisión', 'Folio', 'Razón social', 'Descripción', 'Familia', 'Cant.', 'P. Unitario', 'Monto neto', 'Sucursal'],
      { fecha: 0, documento: 1, cliente: 2, producto: 3, categoria: 4, cantidad: 5, precio: 6, monto: 7, vendedor: 8 }],
    [['Date', 'Invoice', 'Customer', 'Product', 'Category', 'Qty', 'Unit price', 'Amount', 'Seller'],
      { fecha: 0, documento: 1, cliente: 2, producto: 3, categoria: 4, cantidad: 5, precio: 6, monto: 7, vendedor: 8 }],
    [['Día', 'Artículo', 'Venta neta', 'Local'], { fecha: 0, producto: 1, monto: 2, vendedor: 3 }]
  ];
  for (const [enc, esperado] of casos) {
    const m = V.detectarColumnas(enc, []);
    for (const c of V.CAMPOS) assert.equal(m[c], c in esperado ? esperado[c] : -1, `${enc.join(' | ')} → ${c}`);
  }
});

test('columnas: casos que confunden', () => {
  // con código y descripción, el producto es la descripción
  assert.equal(V.detectarColumnas(['Código producto', 'Descripción', 'Fecha', 'Total'], []).producto, 1);
  // «Monto IVA» y «Costo» no son el monto de la venta
  const m = V.detectarColumnas(['Fecha', 'Producto', 'Costo', 'Monto IVA', 'Total c/IVA'], []);
  assert.equal(m.monto, 4);
  // «Fecha documento» es la fecha, no el n.º de documento; «Tipo documento» tampoco
  const m2 = V.detectarColumnas(['Tipo documento', 'Fecha documento', 'Producto', 'Total'], []);
  assert.deepEqual([m2.fecha, m2.documento], [1, -1]);
  // «Cantidad total» es cantidad, no monto
  assert.equal(V.detectarColumnas(['Fecha', 'Producto', 'Cantidad total', 'Valor total'], []).cantidad, 2);
  // un «Ítem» que solo numera las líneas no es el producto
  const filas = [['Ítem', 'Glosa', 'Fecha', 'Monto'], ['1', 'Resma carta', '01-03-2026', '3990']];
  assert.equal(V.detectarColumnas(filas[0], filas.slice(1)).producto, 1);
  // sin encabezado de fecha: la columna donde casi todo se lee como fecha
  const sin = [['Emitida', 'Producto', 'Total'], ['01-03-2026', 'A', '10'], ['02-03-2026', 'B', '20'], ['2026-03-03', 'C', '30']];
  assert.equal(V.detectarColumnas(sin[0], sin.slice(1)).fecha, 0);
});

test('encuentra el encabezado aunque arriba haya un título', () => {
  const d = leerEjemplo();
  assert.equal(d.filaEncabezado, 1);
  assert.deepEqual(d.mapeo, { fecha: 0, documento: 1, cliente: 2, producto: 3, categoria: 4, cantidad: 5, precio: 6, monto: 7, vendedor: 8 });
});

// ------------------------------------------------------------------ limpieza
test('sin columna de monto: cantidad × precio unitario, y lo dice', () => {
  const d = V.leerVentas([['Fecha', 'Producto', 'Cantidad', 'Precio'], ['01-03-2026', 'Resma', '3', '3.990'], ['02-03-2026', 'Lápiz', '2', '']]);
  assert.equal(d.usaCantidadPorPrecio, true);
  assert.equal(d.lineas[0].monto, 11970);
  assert.equal(d.sinMonto.length, 1);
  const r = V.analizar(d);
  assert.ok(r.avisos.some(a => a.tipo === 'columnas' && /cantidad × precio/.test(a.texto)));
  assert.ok(r.avisos.some(a => a.tipo === 'sinMonto' && a.nivel === 'alta'));
});

test('montos vacíos: se calculan con cantidad × precio si se puede; si no, no se suman. Siempre se avisa', () => {
  const d = V.leerVentas([['Fecha', 'Producto', 'Cantidad', 'Precio unitario', 'Total'],
    ['01-03-2026', 'Resma', '3', '3.990', ''], ['02-03-2026', 'Lápiz', '', '', ''], ['03-03-2026', 'Tijera', '1', '1.490', 'N/A'], ['04-03-2026', 'Cinta', '1', '990', '990']]);
  assert.deepEqual(d.lineas.map(l => [l.monto, l.calculado]), [[11970, true], [990, false]]);
  assert.deepEqual(d.sinMonto.map(x => [x.fila, x.texto]), [[3, '(vacío)'], [4, 'N/A']]);
  const r = V.analizar(d);
  assert.match(r.avisos.find(a => a.tipo === 'calculados').texto, /1 fila tenía el monto vacío: lo calculé/);
  assert.match(r.avisos.find(a => a.tipo === 'sinMonto').texto, /2 filas no tienen un monto que pueda leer: no las sumé/);
});

test('filas de totales y subtotales no se suman; un cliente que se llama «Total…» sí', () => {
  const d = archivo([
    ['01-03-2026', 'Resma', 'Cliente 001', 'V1', '1000'],
    ['', 'Subtotal marzo', '', '', '1000'],
    ['02-03-2026', 'Lápiz', 'Total Oficinas', 'V1', '500'],
    ['31-03-2026', 'TOTAL DÍA', '', '', '1500'],
    ['Total general', '', '', '', '1.500']
  ]);
  assert.deepEqual(d.totales.map(x => x.fila), [3, 5, 6]);
  assert.deepEqual(d.lineas.map(l => l.monto), [1000, 500]);
  const r = V.analizar(d);
  assert.equal(r.actual.ventas, 1500);
  assert.match(r.avisos.find(a => a.tipo === 'totales').texto, /Ignoré 3 filas de totales o subtotales/);
});

test('filas repetidas exactas: se muestran; por defecto se cuentan una vez, o todas si se elige', () => {
  const d = archivo([
    ['01-03-2026', 'Resma', 'Cliente 001', 'V1', '3.990'],
    ['01-03-2026', 'Resma', 'Cliente 001', 'V1', '3.990'],
    ['01-03-2026', 'Resma', 'Cliente 001', 'V1', '3.990'],
    ['01-03-2026', 'Resma', 'Cliente 001', 'V1', '3990'],      // no es exacta: el monto está escrito distinto
    ['02-03-2026', 'Lápiz', 'Cliente 002', 'V1', '500']
  ]);
  assert.deepEqual(d.duplicados.map(x => [x.filas, x.veces]), [[[2, 3, 4], 3]]);
  const una = V.analizar(d);
  assert.equal(una.actual.ventas, 3990 * 2 + 500);
  assert.equal(una.conteo.repetidasQuitadas, 2);
  const av = una.avisos.find(a => a.tipo === 'repetidas');
  assert.match(av.texto, /2 filas son copia exacta de otra.*Cuento cada una una sola vez: no sumé \$ 7\.980 repetidos/);
  assert.match(av.filas[0].texto, /repetida 2 veces, en las filas 3 y 4/);
  const todas = V.analizar(d, { repetidas: 'todas' });
  assert.equal(todas.actual.ventas, 3990 * 4 + 500);
  assert.match(todas.avisos.find(a => a.tipo === 'repetidas').texto, /Las estoy contando todas las veces/);
});

test('montos negativos: se restan, las devoluciones van aparte y no cuentan como líneas ni para el ticket', () => {
  const d = V.leerVentas([['Fecha', 'Documento', 'Producto', 'Total'],
    ['02-03-2026', 'F-1', 'Resma', '10.000'], ['02-03-2026', 'F-1', 'Lápiz', '2.000'], ['05-03-2026', 'F-2', 'Resma', '6.000'],
    ['09-03-2026', 'NC-1', 'Resma', '-4.000']]);
  const r = V.analizar(d, { periodo: 'todo' });
  assert.deepEqual([r.actual.ventas, r.actual.brutas, r.actual.devoluciones], [14000, 18000, -4000]);
  assert.deepEqual([r.actual.lineas, r.actual.lineasDevolucion, r.actual.documentos], [3, 1, 2]);
  assert.equal(r.actual.ticket, 9000);                         // 18.000 ÷ 2 documentos
  assert.equal(r.productos.top[0].ventas, 12000);              // la resma, menos su devolución
  assert.match(r.avisos.find(a => a.tipo === 'devoluciones').texto, /1 línea tiene monto negativo .* por −\$ 4\.000/);
});

test('ticket promedio: por documento si hay columna; si no, por línea', () => {
  const sinDoc = archivo([['02-03-2026', 'Resma', 'A', 'V1', '10.000'], ['02-03-2026', 'Lápiz', 'A', 'V1', '2.000']]);
  const r = V.analizar(sinDoc);
  assert.equal(r.conDocumento, false);
  assert.equal(r.actual.ticket, 6000);
  assert.equal(r.actual.documentos, null);
});

test('fechas que no se pueden leer: no se suman y se avisa con su monto', () => {
  const d = archivo([['01-03-2026', 'Resma', 'A', 'V1', '1000'], ['pendiente', 'Lápiz', 'A', 'V1', '500'], ['', 'Tijera', 'A', 'V1', '300']]);
  assert.deepEqual(d.fechaMala.map(x => [x.fila, x.texto]), [[3, 'pendiente'], [4, '(vacía)']]);
  const a = V.analizar(d).avisos.find(x => x.tipo === 'fechaMala');
  assert.equal(a.nivel, 'alta');
  assert.match(a.texto, /2 filas tienen fechas que no pude leer: no las sumé \(traen \$ 800\)/);
});

test('cada fila termina en un solo lugar: sumada, repetida quitada, total, fecha ilegible o sin monto', () => {
  for (const d of [leerEjemplo(), archivo([['01-03-2026', 'Resma', 'A', 'V1', '1000'], ['01-03-2026', 'Resma', 'A', 'V1', '1000'],
    ['x', 'Lápiz', 'A', 'V1', '500'], ['02-03-2026', 'Tijera', 'A', 'V1', ''], ['Total', '', '', '', '1500'], ['', '', '', '', '']])]) {
    for (const repetidas of ['una', 'todas']) {
      const c = V.analizar(d, { repetidas }).conteo;
      assert.equal(c.filas, c.usadas + c.repetidasQuitadas + c.totales + c.fechaMala + c.sinMonto, JSON.stringify(c));
    }
  }
});

test('vacíos en vendedor o cliente: se juntan en «Sin vendedor» y se avisa', () => {
  const d = archivo([['01-03-2026', 'Resma', 'A', '', '1000'], ['02-03-2026', 'Lápiz', 'A', 'V1', '500']]);
  const r = V.analizar(d);
  assert.deepEqual(r.vendedores.top.map(v => [v.nombre, v.vacio]), [['Sin vendedor', true], ['V1', false]]);
  assert.match(r.avisos.find(a => a.tipo === 'vacios').texto, /1 fila no tiene vendedor o sucursal: la sumo en «Sin vendedor»/);
});

// ------------------------------------------------------------------ períodos
const mensual = meses => archivo(meses.map(([f, monto]) => [f, 'Resma', 'A', 'V1', String(monto)]));

test('mes a medias: se compara con los mismos días del mes anterior y del año anterior', () => {
  const d = mensual([['05-12-2025', 100], ['20-12-2025', 900], ['05-11-2026', 200], ['25-11-2026', 800], ['30-11-2026', 50], ['03-12-2026', 300], ['11-12-2026', 60]]);
  const r = V.analizar(d);
  assert.equal(r.parcial, true);
  assert.equal(r.periodo, 'mesEnCurso');
  assert.equal(r.rango.etiqueta, '1 al 11 de diciembre de 2026');
  assert.equal(r.actual.ventas, 360);
  const [ant, anio] = r.comparaciones;
  assert.deepEqual([ant.desde, ant.hasta, ant.metricas.ventas], ['2026-11-01', '2026-11-11', 200]);
  assert.deepEqual([anio.desde, anio.hasta, anio.metricas.ventas], ['2025-12-01', '2025-12-11', 100]);
  cerca(ant.variacion.ventas, 0.8);
  cerca(anio.variacion.ventas, 2.6);
  const m = r.meses.find(x => x.mes === '2026-12');
  assert.deepEqual([m.parcial, m.hastaDia], [true, 11]);
  assert.match(r.avisos.find(a => a.tipo === 'ultimoMes').texto, /llega hasta el día 11: lo tomo como mes en curso/);
});

test('mes a medias: si el mes anterior es más corto, compara hasta su último día', () => {
  const d = mensual([['10-02-2026', 100], ['28-02-2026', 50], ['05-03-2026', 300], ['30-03-2026', 70]]);
  const r = V.analizar(d);
  assert.equal(r.rango.etiqueta, '1 al 30 de marzo de 2026');
  assert.deepEqual([r.comparaciones[0].desde, r.comparaciones[0].hasta], ['2026-02-01', '2026-02-28']);
  assert.equal(r.comparaciones[0].etiqueta, 'febrero de 2026');
  const b = V.calcularPeriodos('2027-01-01', '2028-03-30', true);
  assert.equal(b.mesEnCurso.anterior.hasta, '2028-02-29');                // bisiesto
});

test('el último mes se puede marcar como completo', () => {
  const d = mensual([['05-11-2026', 200], ['28-11-2026', 800], ['03-12-2026', 300], ['11-12-2026', 60]]);
  const r = V.analizar(d, { ultimoMes: 'completo', periodo: 'mesEnCurso' });
  assert.equal(r.parcial, false);
  assert.equal(r.periodo, 'mesCompleto');                                  // ya no hay mes en curso
  assert.equal(r.rango.etiqueta, 'diciembre de 2026');
  assert.equal(r.opcionesPeriodo.find(o => o.clave === 'mesEnCurso').disponible, false);
  assert.match(r.avisos.find(a => a.tipo === 'ultimoMes').texto, /Tomo diciembre de 2026 como mes completo/);
  // si el último dato es el último día del mes, el mes está completo y no hay aviso
  const c = V.analizar(mensual([['05-11-2026', 200], ['30-11-2026', 800]]));
  assert.equal(c.parcial, false);
  assert.ok(!c.avisos.some(a => a.tipo === 'ultimoMes'));
});

test('períodos: último mes completo, últimos 3 meses, año actual y todo', () => {
  const p = V.calcularPeriodos('2025-10-01', '2026-12-11', true);
  assert.deepEqual([p.mesCompleto.desde, p.mesCompleto.hasta], ['2026-11-01', '2026-11-30']);
  assert.deepEqual([p.mesCompleto.anterior.desde, p.mesCompleto.anioAnterior.desde], ['2026-10-01', '2025-11-01']);
  assert.deepEqual([p.tresMeses.desde, p.tresMeses.hasta], ['2026-09-01', '2026-11-30']);        // solo meses completos
  assert.deepEqual([p.tresMeses.anterior.desde, p.tresMeses.anterior.hasta], ['2026-06-01', '2026-08-31']);
  assert.deepEqual([p.tresMeses.anioAnterior.desde, p.tresMeses.anioAnterior.hasta], ['2025-09-01', '2025-11-30']);
  assert.deepEqual([p.anio.desde, p.anio.hasta, p.anio.anterior], ['2026-01-01', '2026-12-11', null]);
  assert.deepEqual([p.anio.anioAnterior.desde, p.anio.anioAnterior.hasta], ['2025-01-01', '2025-12-11']);
  assert.deepEqual([p.todo.desde, p.todo.hasta, p.todo.anterior, p.todo.anioAnterior], ['2025-10-01', '2026-12-11', null, null]);
  const enero = V.calcularPeriodos('2025-01-01', '2026-01-15', true);
  assert.deepEqual([enero.mesCompleto.desde, enero.mesCompleto.anterior.desde], ['2025-12-01', '2025-11-01']);   // cruza el año
});

test('solo compara si el archivo trae el período completo; si no, dice por qué', () => {
  const r = V.analizar(leerEjemplo(), { periodo: 'tresMeses' });
  const [ant, anio] = r.comparaciones;
  assert.equal(ant.disponible, true);
  assert.deepEqual([anio.disponible, anio.motivo, anio.variacion], [false, 'tu archivo parte el 01-10-2025', null]);
  const t = V.analizar(leerEjemplo(), { periodo: 'todo' });
  assert.deepEqual(t.comparaciones, []);
  // si el archivo parte después del día 7, ese primer mes no se usa para comparar
  const d = mensual([['15-11-2025', 100], ['20-11-2025', 900], ['10-11-2026', 200], ['25-11-2026', 800], ['03-12-2026', 300], ['11-12-2026', 60]]);
  const m = V.analizar(d, { periodo: 'mesCompleto' });
  assert.equal(m.comparaciones[1].disponible, false);
  assert.ok(m.avisos.some(a => a.tipo === 'primerMes' && /parte el 15-11-2025/.test(a.texto)));
});

test('meses sin datos en medio: se avisa y no se compara contra ellos', () => {
  const d = mensual([['10-06-2026', 100], ['10-07-2026', 100], ['10-09-2026', 300], ['30-09-2026', 1]]);
  const r = V.analizar(d, { periodo: 'mesCompleto' });
  assert.equal(r.rango.etiqueta, 'septiembre de 2026');
  assert.deepEqual(r.meses.map(m => m.sinDatos), [false, false, true, false]);
  assert.match(r.avisos.find(a => a.tipo === 'mesesSinDatos').texto, /No hay ninguna venta en agosto de 2026/);
  assert.deepEqual([r.comparaciones[0].disponible, r.comparaciones[0].motivo], [false, 'no hay ventas en agosto de 2026']);
});

test('top 10 con su % del total y el resto', () => {
  const filas = [];
  for (let i = 1; i <= 12; i++) filas.push(['10-03-2026', `Producto ${String(i).padStart(2, '0')}`, `Cliente ${i % 3}`, 'V1', String(i * 100)]);
  const r = V.analizar(archivo(filas));
  const total = 100 * 12 * 13 / 2;
  assert.equal(r.actual.ventas, total);
  assert.deepEqual(r.productos.top.map(p => p.nombre).slice(0, 3), ['Producto 12', 'Producto 11', 'Producto 10']);
  assert.equal(r.productos.top.length, 10);
  cerca(r.productos.top[0].pct, 1200 / total);
  assert.deepEqual([r.productos.resto.n, r.productos.resto.ventas], [2, 300]);
  assert.equal(r.clientes.filas.length, 3);
  assert.equal(r.categorias, null);                    // sin columna de categoría
});

// ------------------------------------------------------------------ textos
test('etiquetas de fechas y formatos', () => {
  assert.equal(V.etiquetaRango('2026-11-01', '2026-11-30'), 'noviembre de 2026');
  assert.equal(V.etiquetaRango('2026-12-01', '2026-12-11'), '1 al 11 de diciembre de 2026');
  assert.equal(V.etiquetaRango('2026-09-01', '2026-11-30'), 'septiembre a noviembre de 2026');
  assert.equal(V.etiquetaRango('2025-10-01', '2026-12-31'), 'octubre de 2025 a diciembre de 2026');
  assert.equal(V.etiquetaRango('2026-01-01', '2026-12-11'), '1 de enero al 11 de diciembre de 2026');
  assert.equal(V.etiquetaCorta('2026-12-01', '2026-12-11'), '1 al 11 dic 2026');
  assert.equal(V.formatoMonto(1552580), '$ 1.552.580');
  assert.equal(V.formatoMonto(-8250), '−$ 8.250');
  assert.equal(V.formatoPorcentaje(0.0619), '+6,2 %');
  assert.equal(V.formatoPorcentaje(-0.0318), '−3,2 %');
  assert.equal(V.formatoPorcentaje(0.0001), '0,0 %');
  assert.equal(V.formatoPorcentaje(0.147, false), '14,7 %');
});

// ------------------------------------------------------------------ el ejemplo
// Las cifras de estas pruebas se calcularon aparte, con un script en Python que suma el CSV sin usar ventas.js.
test('ejemplo: cómo se lee el archivo', () => {
  const d = leerEjemplo();
  assert.equal(d.filasConDatos, 2609);              // 2.608 líneas + la fila «Total general»
  assert.equal(d.lineas.length, 2608);
  assert.equal(d.duplicados.length, 6);
  assert.deepEqual(d.totales.map(t => t.texto), ['Total general · 74.953.480']);
  assert.deepEqual([d.fechaMala.length, d.sinMonto.length, d.calculados.length], [0, 0, 0]);
  assert.equal(d.formatos.monto, 'cl');
  assert.equal(d.fechas.orden, 'dmy');
  assert.equal(d.fechas.ambiguas.length, 710);      // 03-04-2026 y parecidas (cuenta también las filas repetidas)
  assert.equal(d.lineas.filter(l => l.monto < 0).length, 21);
});

test('ejemplo: mes en curso (1 al 11 de diciembre de 2026) y sus comparaciones', () => {
  const r = V.analizar(leerEjemplo());
  assert.equal(r.periodo, 'mesEnCurso');
  assert.deepEqual([r.primera, r.ultima], ['2025-10-01', '2026-12-11']);
  assert.deepEqual([r.actual.ventas, r.actual.lineas, r.actual.documentos, r.actual.devoluciones], [1552580, 67, 26, 0]);
  assert.equal(Math.round(r.actual.ticket), 59715);
  const [ant, anio] = r.comparaciones;
  assert.deepEqual([ant.etiqueta, ant.metricas.ventas, ant.metricas.lineas], ['1 al 11 de noviembre de 2026', 1462090, 46]);
  assert.deepEqual([anio.etiqueta, anio.metricas.ventas, anio.metricas.lineas], ['1 al 11 de diciembre de 2025', 1603520, 58]);
  assert.equal(V.formatoPorcentaje(ant.variacion.ventas), '+6,2 %');
  assert.equal(V.formatoPorcentaje(anio.variacion.ventas), '−3,2 %');
  assert.equal(V.formatoPorcentaje(ant.variacion.ticket), '−18,3 %');
  assert.deepEqual(r.conteo, { filas: 2609, usadas: 2602, repetidasQuitadas: 6, totales: 1, fechaMala: 0, sinMonto: 0 });
});

test('ejemplo: los otros períodos', () => {
  const nov = V.analizar(leerEjemplo(), { periodo: 'mesCompleto' });
  assert.deepEqual([nov.actual.ventas, nov.actual.devoluciones, nov.actual.lineas], [5239150, -8250, 161]);
  assert.deepEqual(nov.comparaciones.map(c => c.metricas.ventas), [5109430, 4838130]);
  assert.deepEqual(nov.comparaciones.map(c => V.formatoPorcentaje(c.variacion.ventas)), ['+2,5 %', '+8,3 %']);
  assert.deepEqual([nov.productos.top[0].nombre, nov.productos.top[0].ventas], ['Resma carta 75 g', 1900700]);
  const tres = V.analizar(leerEjemplo(), { periodo: 'tresMeses' });
  assert.deepEqual([tres.actual.ventas, tres.comparaciones[0].metricas.ventas], [15557520, 18479050]);
  const anio = V.analizar(leerEjemplo(), { periodo: 'anio' });
  assert.equal(anio.actual.ventas, 60948510);
  assert.equal(anio.comparaciones.length, 1);
  assert.equal(anio.comparaciones[0].disponible, false);
  const todo = V.analizar(leerEjemplo(), { periodo: 'todo' });
  assert.deepEqual([todo.actual.ventas, todo.actual.devoluciones, todo.actual.lineasDevolucion], [74797480, -170680, 21]);
  const todas = V.analizar(leerEjemplo(), { periodo: 'todo', repetidas: 'todas' });
  assert.equal(todas.actual.ventas - todo.actual.ventas, 156000);       // lo que suman las 6 filas repetidas
});

test('ejemplo: mes a mes', () => {
  const r = V.analizar(leerEjemplo());
  const esperado = {
    '2025-10': 4933310, '2025-11': 4838130, '2025-12': 4077530, '2026-01': 2912690, '2026-02': 3348350, '2026-03': 9040340,
    '2026-04': 4717370, '2026-05': 5340610, '2026-06': 5039710, '2026-07': 6836350, '2026-08': 6602990, '2026-09': 5208940,
    '2026-10': 5109430, '2026-11': 5239150, '2026-12': 1552580
  };
  assert.deepEqual(Object.fromEntries(r.meses.map(m => [m.mes, m.ventas])), esperado);
  assert.deepEqual(r.meses.filter(m => m.parcial).map(m => m.mes), ['2026-12']);
  assert.ok(r.meses.every(m => !m.sinDatos));
});

test('ejemplo: tops del mes en curso', () => {
  const r = V.analizar(leerEjemplo());
  assert.deepEqual(r.productos.top.slice(0, 3).map(p => [p.nombre, p.ventas]),
    [['Resma carta 75 g', 228250], ['Papel higiénico doble hoja (pack 4)', 167940], ['Toalla de papel (pack 2 rollos)', 157990]]);
  assert.equal(V.formatoPorcentaje(r.productos.top[0].pct, false), '14,7 %');
  assert.deepEqual([r.productos.filas.length, r.productos.resto.n], [30, 20]);
  assert.deepEqual([r.clientes.top[0].nombre, r.clientes.top[0].ventas], ['Cliente 007', 418520]);
  assert.deepEqual(r.categorias.top.map(c => c.nombre), ['Aseo', 'Papelería', 'Escritorio', 'Cafetería']);
  assert.deepEqual(r.vendedores.top.map(v => [v.nombre, v.ventas]),
    [['Vendedor 4', 459810], ['Vendedor 3', 427390], ['Vendedor 1', 259160], ['Vendedor 2', 252420], ['Sin vendedor', 153800]]);
});

test('ejemplo: los avisos que tiene que mostrar', () => {
  const r = V.analizar(leerEjemplo());
  const tipos = r.avisos.map(a => a.tipo);
  for (const t of ['repetidas', 'totales', 'fechasAmbiguas', 'ultimoMes', 'devoluciones', 'vacios']) assert.ok(tipos.includes(t), t);
  for (const t of ['fechaMala', 'sinMonto', 'mesesSinDatos', 'columnas', 'numeros']) assert.ok(!tipos.includes(t), t);
  assert.match(r.avisos.find(a => a.tipo === 'fechasAmbiguas').texto, /la misma columna lo confirma: trae fechas como «13-10-2025»/);
});

// ------------------------------------------------------------------ exportar
test('CSV del resumen por mes y de los productos: punto y coma, coma decimal, una fila por mes o producto', () => {
  const r = V.analizar(leerEjemplo());
  const meses = V.csvMeses(r);
  assert.equal(meses[0], '﻿');
  const lm = meses.slice(1).trim().split('\r\n');
  assert.equal(lm[0], 'Mes;Nombre;Ventas netas;Ventas sin devoluciones;Devoluciones;Líneas de venta;Líneas de devolución;Documentos de venta;Ticket promedio;Nota');
  assert.equal(lm[1], '2025-10;octubre de 2025;4933310;4961240;-27930;167;2;72;68906,11;');
  assert.equal(lm[15], '2026-12;diciembre de 2026;1552580;1552580;0;67;0;26;59714,62;mes en curso: del 1 al 11');
  assert.match(meses, /Filas repetidas exactas: contadas una vez\./);
  const prod = V.csvProductos(r).slice(1).trim().split('\r\n');
  assert.equal(prod[0], 'Puesto;Producto;Ventas netas;% del total;% acumulado;Líneas de venta;Cantidad;Devoluciones');
  assert.equal(prod[1], '1;Resma carta 75 g;228250;14,7;14,7;3;55;0');
  assert.equal(prod.filter(l => /^\d+;/.test(l)).length, 30);
  assert.match(prod[prod.length - 2], /^Período: 1 al 11 de diciembre de 2026 \(mes en curso\)\.$/);
});

// ------------------------------------------------------------------ el archivo de ejemplo
test('la copia del ejemplo (ejemplo.js) es igual al CSV, y el generador lo vuelve a armar igual', () => {
  const limpio = s => s.replace(/^﻿/, '').replace(/\r\n/g, '\n');
  assert.equal(limpio(EJEMPLO), limpio(textoEjemplo()));
  assert.equal(generar(), limpio(textoEjemplo()));
});
