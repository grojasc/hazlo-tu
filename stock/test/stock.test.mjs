// Pruebas de stock/stock.js y de su copia en stock/google-sheets/alerta-stock.gs. Correr desde la raíz del repo: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const carpeta = join(dirname(fileURLToPath(import.meta.url)), '..');
const S = require(join(carpeta, 'stock.js'));               // el mismo archivo que carga la página
const EJEMPLO = require(join(carpeta, 'ejemplo.js'));       // copia del ejemplo para abrir la página sin internet

const leerArchivo = n => readFileSync(join(carpeta, n), 'utf8');
const inventarioEjemplo = () => S.leerTabla(S.parsearCSV(leerArchivo('ejemplo-inventario.csv')), 'inventario');
const salidasEjemplo = () => S.leerTabla(S.parsearCSV(leerArchivo('ejemplo-salidas.csv')), 'salidas');
const calculoEjemplo = opciones => S.calcular(inventarioEjemplo(), salidasEjemplo(), opciones);
const producto = (res, codigo) => res.productos.find(p => p.codigo === codigo);
const D = (a, m, d) => S.diaDe(a, m, d);
const CORTE = D(2026, 12, 9);
const cerca = (a, b) => Math.abs(a - b) < 1e-9;

// tablas chicas para casos puntuales
const inventario = filas => S.leerTabla([['Código', 'Producto', 'Unidad', 'Stock', 'Mínimo', 'Plazo (días)', 'Proveedor'], ...filas], 'inventario');
const salidas = filas => S.leerTabla([['Fecha', 'Código', 'Producto', 'Cantidad', 'Unidad'], ...filas], 'salidas');
const fecha = dia => S.fechaCorta(dia);

// ------------------------------------------------------------------ números, fechas y textos
test('números: formatos chilenos y de otros países', () => {
  assert.equal(S.parsearNumero('1.200'), 1200);
  assert.equal(S.parsearNumero('1.234,5'), 1234.5);
  assert.equal(S.parsearNumero('1,234.50'), 1234.5);
  assert.equal(S.parsearNumero('2,5'), 2.5);
  assert.equal(S.parsearNumero('-4'), -4);
  assert.equal(S.parsearNumero('(15)'), -15);
  assert.equal(S.parsearNumero(42), 42);
  for (const v of ['', '-', 'sin stock', null, undefined]) assert.equal(S.parsearNumero(v), null, `«${v}»`);
});

test('fechas: formatos de Chile, ISO, con nombre de mes, de Excel y objetos Date', () => {
  const dia = D(2026, 12, 9);
  for (const v of ['09-12-2026', '9/12/2026', '9.12.26', '2026-12-09', '2026-12-09T15:30:00', '9 dic 2026', '9-dic-2026', '9 de diciembre de 2026', '09-12-2026 14:35', 46365, '46365']) {
    assert.equal(S.parsearFecha(v), dia, `«${v}»`);
  }
  assert.equal(S.parsearFecha(new Date(2026, 11, 9, 23, 59)), dia);   // lo que entrega Google Sheets
  assert.equal(S.parsearFecha('12/09/2026', 'mdy'), dia);
  for (const v of ['31-02-2026', '2026', 'ayer', '', null, 12]) assert.equal(S.parsearFecha(v), null, `«${v}»`);
});

test('formato de fechas de una columna: día/mes salvo que los datos digan otra cosa', () => {
  assert.deepEqual(S.detectarFormatoFecha(['13-11-2026', '02-12-2026']), { formato: 'dmy', supuesto: false });
  assert.deepEqual(S.detectarFormatoFecha(['11/13/2026', '12/02/2026']), { formato: 'mdy', supuesto: false });
  assert.deepEqual(S.detectarFormatoFecha(['02-12-2026', '03-11-2026']), { formato: 'dmy', supuesto: true });
});

test('textos: números y fechas a la chilena, sin depender del navegador', () => {
  assert.equal(S.formatoNumero(1234.5), '1.234,5');
  assert.equal(S.formatoNumero(2 / 3), '0,67');
  assert.equal(S.formatoNumero(-4), '-4');
  assert.equal(S.formatoNumero(1000000, 0), '1.000.000');
  assert.equal(S.formatoNumero(null), '—');
  assert.equal(S.fechaTexto(CORTE), '9 dic 2026');
  assert.equal(S.fechaCorta(CORTE), '09-12-2026');
  assert.equal(S.fechaISO(CORTE), '2026-12-09');
  assert.equal(S.rangoTexto(D(2026, 11, 19), D(2026, 11, 25)), '19 y el 25 nov 2026');
  assert.equal(S.rangoTexto(D(2026, 11, 28), D(2026, 12, 4)), '28 nov y el 4 dic 2026');
});

// ------------------------------------------------------------------ unidades
test('unidades: equivalentes, envases y conversiones', () => {
  for (const u of ['UN', 'c/u', 'Unidad', 'unidades', 'u']) assert.equal(S.normalizarUnidad(u).clave, 'unidad', u);
  assert.deepEqual(S.normalizarUnidad('Caja x 12'), { clave: 'caja de 12', base: 'caja', factor: 12 });
  assert.deepEqual(S.convertirUnidad(6, 'unidad', 'caja de 12'), { cantidad: 0.5, como: 'convertida', factor: 1 / 12 });
  assert.deepEqual(S.convertirUnidad(2, 'caja de 12', 'unidad'), { cantidad: 24, como: 'convertida', factor: 12 });
  assert.equal(S.convertirUnidad(3, 'caja', 'caja de 12').como, 'igual');     // «caja» sola es la misma caja
  assert.equal(S.convertirUnidad(3, '', 'caja de 12').como, 'igual');         // la salida no dice: la del inventario
  assert.deepEqual(S.convertirUnidad(3, 'kg', 'caja'), { cantidad: null, como: 'distinta', factor: null });
});

// ------------------------------------------------------------------ columnas y tipo de archivo
test('detecta columnas del inventario con nombres distintos', () => {
  const casos = [
    [['Código', 'Producto', 'Unidad', 'Stock actual', 'Stock mínimo', 'Plazo reposición (días)', 'Proveedor'], [0, 1, 3, 2, 4, 5, 6]],
    [['SKU', 'Descripción', 'UM', 'Existencias', 'Punto de pedido', 'Lead time', 'Proveedor'], [0, 1, 3, 2, 4, 5, 6]],
    [['Cod.', 'Artículo', 'Cantidad', 'Formato', 'Días de entrega'], [0, 1, 2, 3, -1, 4, -1]]
  ];
  for (const [enc, [codigo, prod, stock, unidad, minimo, plazo, proveedor]] of casos) {
    assert.deepEqual(S.detectarColumnas(enc, [], 'inventario'), { codigo, producto: prod, stock, unidad, minimo, plazo, proveedor }, enc.join(' | '));
  }
});

test('detecta columnas de las salidas y si un archivo es inventario o salidas', () => {
  assert.deepEqual(S.detectarColumnas(['Fecha venta', 'SKU', 'Detalle', 'Unidades vendidas', 'U/M'], [], 'salidas'),
    { fecha: 0, codigo: 1, producto: 2, cantidad: 3, unidad: 4 });
  assert.equal(S.detectarTipo(S.parsearCSV(leerArchivo('ejemplo-inventario.csv')), 'ejemplo-inventario.csv'), 'inventario');
  assert.equal(S.detectarTipo(S.parsearCSV(leerArchivo('ejemplo-salidas.csv')), 'ejemplo-salidas.csv'), 'salidas');
  // sin pistas en las columnas, decide el nombre del archivo
  const raro = [['Código', 'Producto', 'Cantidad']];
  assert.equal(S.detectarTipo(raro, 'ventas-noviembre.csv'), 'salidas');
  assert.equal(S.detectarTipo(raro, 'inventario.csv'), 'inventario');
});

// ------------------------------------------------------------------ el ejemplo
test('lee los ejemplos: encabezado bajo el título, stock negativo, plazos vacíos y fechas', () => {
  const inv = inventarioEjemplo(), sal = salidasEjemplo();
  assert.equal(inv.filaEncabezado, 1);                  // la fila 1 es un título
  assert.equal(inv.items.length, 42);
  assert.deepEqual(inv.faltan, []);
  assert.equal(inv.items[0].fila, 3);                    // fila como la ve Excel
  assert.equal(inv.items.find(i => i.codigo === 'AS-008').stock, -4);
  assert.equal(inv.items.filter(i => i.plazo === null).length, 5);
  assert.equal(sal.items.length, 1141);
  assert.deepEqual(sal.ignoradas, []);
  assert.equal(sal.formatoFecha, 'dmy');
  assert.equal(Math.min(...sal.items.map(s => s.fecha)), D(2026, 9, 11));
  assert.equal(Math.max(...sal.items.map(s => s.fecha)), CORTE);
});

test('el ejemplo trae a propósito cada caso que hay que avisar', () => {
  const inv = inventarioEjemplo(), sal = salidasEjemplo();
  const codigos = new Set(inv.items.map(i => i.codigo));
  assert.ok(inv.items.some(i => i.stock < 0), 'stock negativo');
  assert.ok(inv.items.some(i => !sal.items.some(s => s.codigo === i.codigo)), 'producto sin salidas');
  assert.ok(sal.items.some(s => !codigos.has(s.codigo)), 'código de las salidas que no está en el inventario');
  assert.ok(sal.items.some(s => s.codigo === 'OF-003' && s.unidad === 'unidad') && inv.items.find(i => i.codigo === 'OF-003').unidad === 'caja de 12', 'caja contra unidad');
  assert.ok(inv.items.filter(i => i.plazo === null).length >= 3, 'plazos vacíos');
  const vasos = sal.items.filter(s => s.codigo === 'DE-001');
  const semana = vasos.filter(s => s.fecha >= D(2026, 11, 19) && s.fecha <= D(2026, 11, 25)).reduce((a, s) => a + s.cantidad, 0);
  assert.ok(semana >= 0.4 * vasos.reduce((a, s) => a + s.cantidad, 0), 'pico de una semana');
});

test('resultado del ejemplo: semáforo, orden por urgencia y fecha de cálculo', () => {
  const r = calculoEjemplo();
  assert.equal(r.corte, CORTE);                          // la última fecha de las salidas
  assert.equal(r.diasPeriodo, 90);
  assert.deepEqual(r.resumen, { ya: 5, pronto: 7, ok: 29, sinmov: 1, sindatos: 0 });
  assert.deepEqual(r.productos.filter(p => p.estado === 'ya').map(p => p.codigo), ['AS-008', 'AS-020', 'OF-009', 'AS-004', 'OF-001']);
  assert.deepEqual(r.productos.filter(p => p.estado === 'pronto').map(p => p.codigo).sort(),
    ['AS-002', 'AS-011', 'AS-017', 'DE-001', 'OF-003', 'OF-014', 'OF-018']);
  assert.equal(producto(r, 'AS-015').estado, 'sinmov');
  const orden = r.productos.map(p => ({ ya: 0, pronto: 1, ok: 2, sinmov: 3, sindatos: 4 })[p.estado]);
  assert.deepEqual(orden, [...orden].sort((a, b) => a - b));
});

test('las fórmulas, con la resma (a mano: 180 en 90 días y 75 en 30)', () => {
  const p = producto(calculoEjemplo(), 'OF-001');
  assert.equal(p.salidas90, 180);
  assert.equal(p.salidas30, 75);
  assert.ok(cerca(p.consumo90, 2));
  assert.ok(cerca(p.consumo30, 2.5));
  assert.equal(p.ventana, 30);                            // el mayor, para no quedarse corto
  assert.ok(cerca(p.cobertura, 6 / 2.5));                 // 2,4 días
  assert.ok(cerca(p.puntoPedido, 2.5 * 3 + 7 * 2.5));     // 25
  assert.equal(p.sugerido, 2.5 * 30 - 6);                 // 69
  assert.equal(p.estado, 'ya');                           // 2,4 días no alcanzan a los 3 de plazo
  assert.equal(p.seAcaba, D(2026, 12, 11));
});

test('elegir el consumo de 30 o de 90 días cambia el cálculo', () => {
  const de90 = producto(calculoEjemplo({ consumo: '90' }), 'OF-001');
  assert.ok(cerca(de90.consumo, 2));
  assert.equal(de90.sugerido, 54);                        // 2 × 30 − 6
  const toalla = producto(calculoEjemplo({ consumo: '30' }), 'AS-002');   // 2 al día en 30 días; 3 en 90
  assert.ok(cerca(toalla.consumo, 2));
  assert.equal(toalla.estado, 'ok');                      // 33 > 2 × (5 + 7)
  assert.equal(producto(calculoEjemplo(), 'AS-002').estado, 'pronto');
});

test('días de seguridad y días a cubrir', () => {
  const r = calculoEjemplo({ diasSeguridad: 0, diasCubrir: 60 });
  const toalla = producto(r, 'AS-002');
  assert.ok(cerca(toalla.puntoPedido, 15));
  assert.equal(toalla.estado, 'ok');
  assert.equal(producto(r, 'OF-001').sugerido, 2.5 * 60 - 6);
  // si los días a cubrir no alcanzan ni al stock, sugiere 0 y lo dice
  const corto = producto(calculoEjemplo({ diasCubrir: 5 }), 'AS-002');
  assert.equal(corto.sugerido, 0);
  assert.ok(corto.avisos.some(a => a.tipo === 'cubrir'));
});

test('ventanas: los últimos 30 días van del corte−29 al corte; los 90, del corte−89 al corte', () => {
  const inv = inventario([['X-1', 'Producto X', 'unidad', '100', '', '5', 'Proveedor 1']]);
  const r = S.calcular(inv, salidas([
    [fecha(CORTE), 'X-1', '', '1', ''], [fecha(CORTE - 29), 'X-1', '', '10', ''], [fecha(CORTE - 30), 'X-1', '', '100', ''],
    [fecha(CORTE - 89), 'X-1', '', '1000', ''], [fecha(CORTE - 90), 'X-1', '', '10000', '']
  ]));
  const p = r.productos[0];
  assert.equal(p.salidas30, 11);
  assert.equal(p.salidas90, 1111);
  assert.ok(r.avisos.some(a => a.tipo === 'antiguas'));
});

test('stock negativo: se calcula como 0, nunca da NaN ni infinito, y se avisa', () => {
  const r = calculoEjemplo();
  const bolsa = producto(r, 'AS-008');
  assert.equal(bolsa.stockCalculo, 0);
  assert.equal(bolsa.cobertura, 0);
  assert.equal(bolsa.estado, 'ya');
  assert.equal(bolsa.sugerido, 36);                       // 1,2 × 30 − 0
  assert.equal(bolsa.seAcaba, CORTE);
  assert.ok(r.avisos.some(a => a.tipo === 'negativo' && /Bolsa de basura 80 x 110 cm/.test(a.texto)));
  for (const p of r.productos) {
    for (const k of ['cobertura', 'puntoPedido', 'sugerido', 'consumo', 'consumo30', 'consumo90', 'seAcaba']) {
      assert.ok(p[k] === null || Number.isFinite(p[k]), `${p.codigo}.${k} = ${p[k]}`);
    }
    if (p.sugerido !== null) assert.ok(p.sugerido >= 0);
  }
});

test('sin plazo de reposición: usa el de por defecto y lo dice', () => {
  const r = calculoEjemplo();
  const cinta = producto(r, 'OF-009');
  assert.equal(cinta.plazo, 7);
  assert.equal(cinta.plazoSupuesto, true);
  assert.equal(cinta.estado, 'ya');                       // 6 días de cobertura < 7 de plazo supuesto
  assert.ok(cinta.avisos.some(a => a.tipo === 'plazo'));
  assert.match(r.avisos.find(a => a.tipo === 'plazo').texto, /^5 productos no traen plazo de reposición: uso 7 días/);
  assert.equal(producto(calculoEjemplo({ plazoDefecto: 5 }), 'OF-009').estado, 'pronto');
});

test('el mínimo de la planilla también avisa, aunque el consumo diga que alcanza', () => {
  const p = producto(calculoEjemplo(), 'AS-017');         // 9 en stock, mínimo 12, punto de pedido 7
  assert.ok(p.stock > p.puntoPedido);
  assert.equal(p.estado, 'pronto');
  assert.equal(p.sugerido, 6);
  assert.ok(p.avisos.some(a => a.tipo === 'minimo'));
});

test('sin las salidas: compara con el mínimo y no inventa consumo', () => {
  const r = S.calcular(inventarioEjemplo(), null, { hoy: D(2026, 12, 11) });
  assert.equal(r.haySalidas, false);
  assert.equal(r.corte, D(2026, 12, 11));
  assert.equal(r.resumen.sinmov, 0);
  assert.equal(producto(r, 'AS-017').estado, 'pronto');   // 9 ≤ 12
  assert.equal(producto(r, 'AS-001').estado, 'ok');       // 150 > 40
  assert.equal(producto(r, 'OF-002').estado, 'ok');
  assert.equal(producto(r, 'AS-004').estado, 'sindatos'); // sin mínimo y sin salidas
  assert.equal(producto(r, 'AS-017').sugerido, null);
  assert.ok(r.avisos.some(a => a.tipo === 'sinSalidas'));
  // sin salidas el plazo no se usa: no hay aviso de plazo, pero el producto sigue marcado como plazo supuesto
  assert.ok(!r.avisos.some(a => a.tipo === 'plazo'));
  assert.equal(producto(r, 'OF-009').plazoSupuesto, true);
  assert.equal(producto(r, 'OF-009').plazo, 7);
});

test('pico de una semana: avisa en los vasos, no en un producto parejo ni en uno con una sola salida', () => {
  const r = calculoEjemplo();
  const vasos = producto(r, 'DE-001');
  assert.equal(vasos.pico.desde, D(2026, 11, 19));
  assert.equal(vasos.pico.hasta, D(2026, 11, 25));
  assert.equal(vasos.pico.cantidad, 60);
  assert.ok(cerca(vasos.pico.porcentaje, 0.5));
  assert.ok(cerca(vasos.pico.consumoSinPico, 20 / 23));   // lo de 30 días sin esa semana
  assert.equal(vasos.pico.estadoSinPico, 'ok');
  assert.equal(vasos.estado, 'pronto');                   // no cambia el estado en silencio: avisa
  assert.ok(r.avisos.some(a => a.tipo === 'pico' && /Vaso de papel 6 oz/.test(a.texto)));
  assert.equal(r.productos.filter(p => p.pico).length, 1);
  assert.equal(producto(r, 'AS-001').pico, null);         // parejo
  assert.equal(producto(r, 'OF-017').salidas90, 1);       // una sola salida en 90 días
  assert.equal(producto(r, 'OF-017').pico, null);
});

test('un pico fuera de la ventana que se usa no infla el consumo y no se avisa', () => {
  const inv = inventario([['X-1', 'Producto X', 'unidad', '50', '', '5', '']]);
  const filas = [];
  for (let s = 0; s < 13; s++) filas.push([fecha(CORTE - 7 * s), 'X-1', '', '2', '']);
  filas.push([fecha(CORTE - 60), 'X-1', '', '100', '']);
  const de90 = S.calcular(inv, salidas(filas), { consumo: '90' }).productos[0];
  assert.ok(de90.pico && de90.pico.afecta);
  const de30 = S.calcular(inv, salidas(filas), { consumo: '30' }).productos[0];
  assert.ok(de30.pico && !de30.pico.afecta);
  assert.ok(!de30.avisos.some(a => a.tipo === 'pico'));
});

test('unidades distintas: convierte la caja de 12 y avisa; si no se puede, no las suma y avisa', () => {
  const r = calculoEjemplo();
  const lapiz = producto(r, 'OF-003');
  assert.equal(lapiz.salidas30, 6 + 5 * 6 / 12);         // 6 cajas + 30 lápices = 8,5 cajas
  assert.equal(lapiz.salidas90, 16 + 2.5);
  assert.equal(lapiz.convertidas.length, 5);
  assert.ok(r.avisos.some(a => a.tipo === 'unidad' && /Lápiz pasta azul/.test(a.texto)));
  const s = S.calcular(inventario([['X-1', 'Detergente', 'caja', '10', '', '5', '']]),
    salidas([[fecha(CORTE), 'X-1', '', '3', 'caja'], [fecha(CORTE), 'X-1', '', '2', 'litro']]));
  assert.equal(s.productos[0].salidas90, 3);
  assert.equal(s.productos[0].fueraPorUnidad.length, 1);
  assert.match(s.avisos.find(a => a.tipo === 'unidad').texto, /1 salida por litro, que no cuento/);
});

test('códigos de las salidas que no están en el inventario: no se cuentan y se avisa', () => {
  const r = calculoEjemplo();
  assert.deepEqual(r.huerfanos.map(h => [h.codigo, h.filas, h.cantidad]), [['AS-099', 4, 6]]);
  assert.match(r.avisos.find(a => a.tipo === 'huerfanos').texto, /AS-099 «Cera líquida para pisos 5 L» \(4 salidas, 6 en total\)/);
  // otro código, mismo nombre: se junta por el nombre y se dice
  const s = S.calcular(inventario([['X-1', 'Resma carta', 'resma', '10', '', '3', '']]),
    salidas([[fecha(CORTE), 'X-9', 'RESMA CARTA', '4', 'resma']]));
  assert.equal(s.productos[0].salidas90, 4);
  assert.ok(s.avisos.some(a => a.tipo === 'nombre' && /X-9/.test(a.texto)));
});

test('salidas que cubren menos de 90 días: divide por los días que hay y lo dice', () => {
  const inv = inventario([['X-1', 'Producto X', 'unidad', '100', '', '5', '']]);
  const r = S.calcular(inv, salidas([[fecha(CORTE - 44), 'X-1', '', '45', ''], [fecha(CORTE), 'X-1', '', '45', '']]));
  assert.equal(r.diasPeriodo, 45);
  assert.equal(r.productos[0].consumo90, 2);              // 90 ÷ 45, no 90 ÷ 90
  assert.equal(r.productos[0].consumo30, 1.5);
  assert.match(r.avisos.find(a => a.tipo === 'periodo').texto, /cubren 45 días/);
});

test('fecha de cálculo elegida, salidas posteriores, filas ilegibles y códigos repetidos', () => {
  const r = calculoEjemplo({ corte: D(2026, 11, 30) });
  assert.equal(r.corte, D(2026, 11, 30));
  assert.ok(r.avisos.some(a => a.tipo === 'futuras'));
  assert.ok(producto(r, 'OF-001').salidas90 < 180);
  const inv = inventario([['X-1', 'Producto X', 'unidad', '10', '', '5', ''], ['X-1', 'Producto X', 'unidad', '4', '', '5', '']]);
  const s = S.calcular(inv, salidas([['ayer', 'X-1', '', '3', ''], [fecha(CORTE), 'X-1', '', 'tres', ''], [fecha(CORTE), 'X-1', '', '2', '']]));
  assert.equal(s.productos.length, 1);
  assert.equal(s.productos[0].stock, 10);
  assert.ok(s.avisos.some(a => a.tipo === 'duplicado'));
  assert.match(s.avisos.find(a => a.tipo === 'ignoradas').texto, /^2 filas de las salidas/);
});

// ------------------------------------------------------------------ pedido sugerido
test('pedido sugerido agrupado por proveedor', () => {
  const r = calculoEjemplo();
  assert.deepEqual(r.pedido.map(g => g.nombre), ['Proveedor 1', 'Proveedor 2', 'Proveedor 3', 'Sin proveedor en la planilla']);
  const cantidades = Object.fromEntries(r.pedido.flatMap(g => g.items.map(p => [p.codigo, p.sugerido])));
  assert.deepEqual(cantidades, {
    'OF-009': 12, 'OF-001': 69, 'OF-018': 5, 'OF-003': 6,
    'AS-020': 22, 'AS-004': 8, 'AS-011': 2, 'AS-002': 57, 'AS-017': 6,
    'AS-008': 36, 'DE-001': 55, 'OF-014': 1
  });
});

test('CSV del pedido: punto y coma, coma decimal, una fila por producto', () => {
  const csv = S.pedidoCSV(calculoEjemplo());
  assert.equal(csv[0], '﻿');
  const lineas = csv.slice(1).trim().split('\r\n');
  assert.equal(lineas[0], 'Proveedor;Código;Producto;Cantidad a pedir;Unidad;Estado;Stock actual;Consumo diario;Días de cobertura;Plazo (días);Se acaba');
  assert.ok(lineas.includes('Proveedor 1;OF-001;Resma papel carta 75 g;69;resma;Pedir ya;6;2,5;2;3;11-12-2026'));
  assert.ok(lineas.includes('Proveedor 3;AS-008;Bolsa de basura 80 x 110 cm;36;paquete de 10;Pedir ya;-4;1,2;0;4;09-12-2026'));
  assert.equal(lineas.filter(l => /;Pedir (ya|pronto);/.test(l)).length, 12);
});

// ------------------------------------------------------------------ el ejemplo incluido en la página
test('la copia del ejemplo (ejemplo.js) es igual a los 2 CSV', () => {
  const limpio = s => s.replace(/^﻿/, '').replace(/\r\n/g, '\n');
  assert.equal(limpio(EJEMPLO.inventario), limpio(leerArchivo('ejemplo-inventario.csv')));
  assert.equal(limpio(EJEMPLO.salidas), limpio(leerArchivo('ejemplo-salidas.csv')));
});

// ------------------------------------------------------------------ la variante para Google Sheets
const bloque = codigo => {
  const m = codigo.match(/\n([ \t]*)\/\/ ==== INICIO DEL CÁLCULO[^\n]*\n([\s\S]*?)\n[ \t]*\/\/ ==== FIN DEL CÁLCULO ====/);
  assert.ok(m, 'no encontré las marcas INICIO / FIN DEL CÁLCULO');
  const sangria = m[1].length;
  return m[2].split('\n').map(l => l.slice(Math.min(sangria, l.length - l.trimStart().length))).join('\n');
};
const gs = () => readFileSync(join(carpeta, 'google-sheets', 'alerta-stock.gs'), 'utf8');

test('Google Sheets: la función de cálculo es la misma de stock.js, copiada tal cual', () => {
  assert.equal(bloque(gs()), bloque(leerArchivo('stock.js')));
  assert.doesNotMatch(bloque(leerArchivo('stock.js')), /new Date\(\)|Date\.now|\bwindow\b|\bdocument\b|\bmodule\b/);
});

test('Google Sheets: el .gs carga sin Google y calcula lo mismo que la página', () => {
  const ctx = vm.createContext({ console });
  vm.runInContext(gs(), ctx, { filename: 'alerta-stock.gs' });   // no llama a SpreadsheetApp ni MailApp al cargar
  for (const f of ['onOpen', 'revisarStock', 'revisarYAvisar', 'activarRevisionDiaria', 'desactivarRevisionDiaria']) {
    assert.equal(typeof ctx[f], 'function', f);
  }
  const json = x => JSON.parse(JSON.stringify(x));
  const filasInv = S.parsearCSV(leerArchivo('ejemplo-inventario.csv'));
  const filasSal = S.parsearCSV(leerArchivo('ejemplo-salidas.csv'));
  const enSheets = ctx.calcular(ctx.leerTabla(filasInv, 'inventario'), ctx.leerTabla(filasSal, 'salidas'), { consumo: 'mayor' });
  assert.deepEqual(json(enSheets), json(calculoEjemplo({ consumo: 'mayor' })));
  // Google Sheets entrega las fechas como objetos Date: el resultado no cambia
  const conFechas = filasSal.map((f, i) => i === 0 ? f : [new Date(...f[0].split('-').reverse().map((x, j) => j === 1 ? +x - 1 : +x)), ...f.slice(1)]);
  const conDate = ctx.calcular(ctx.leerTabla(filasInv, 'inventario'), ctx.leerTabla(conFechas, 'salidas'), {});
  assert.deepEqual(json(conDate.resumen), { ya: 5, pronto: 7, ok: 29, sinmov: 1, sindatos: 0 });
  assert.equal(conDate.corte, CORTE);
});
