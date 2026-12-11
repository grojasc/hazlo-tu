// Pruebas de presupuesto/revisar.js. Correr desde la raíz del repo: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { leerXlsx, leerZip } from '../xlsx-node.mjs';

const require = createRequire(import.meta.url);
const carpeta = join(dirname(fileURLToPath(import.meta.url)), '..');
const R = require(join(carpeta, 'revisar.js'));                    // el mismo archivo que carga la página
const EJEMPLO_B64 = require(join(carpeta, 'ejemplo.js'));           // copia del ejemplo para abrir la página sin servidor

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const col = i => R.colALetras(i + 1);                                // mes i → B…M
const tipos = res => res.hallazgos.map(h => `${h.tipo} ${h.ubicacion}`);
const de = (res, tipo) => res.hallazgos.filter(h => h.tipo === tipo);

/** Una fila de 12 meses: f(c, p, i) devuelve la celda del mes i (c = su columna, p = la anterior). */
const fila = (etiqueta, f) => [etiqueta, ...MESES.map((_, i) => f(col(i), col(i - 1), i))];

/** Un presupuesto chico y sin errores: ninguna revisión debería marcar nada. */
function libroLimpio() {
  return {
    hojas: [
      { nombre: 'Supuestos', filas: [
        ['Supuesto', 'Valor'],
        ['Ventas de enero', 1000],
        ['Crecimiento mensual', { v: 0.02, z: '0%' }],
        ['Costo sobre ventas', { v: 0.4, z: '0%' }],
        ['Arriendo anual', 2400],
        ['Año', 2027]
      ] },
      { nombre: 'Ventas', filas: [
        ['Presupuesto', 2027],
        ['Concepto', ...MESES.map((m, i) => ({ t: 'd', v: `2027-${String(i + 1).padStart(2, '0')}-01` })), 'Total'],
        // enero escrito a mano y el resto con fórmula: la semilla de la serie no es un error
        fila('Ventas', (c, p, i) => i === 0 ? { f: 'Supuestos!$B$2', v: 1000 } : { f: `ROUND(${p}3*(1+Supuestos!$B$3),0)`, v: 1000 }).concat([{ f: 'SUM(B3:M3)', v: 12000 }]),
        fila('Costo', c => ({ f: `${c}3*Supuestos!$B$4`, v: 400 })).concat([{ f: 'SUM(B4:M4)', v: 4800 }]),
        fila('Arriendo', () => ({ f: 'Supuestos!$B$5/12', v: 200 })).concat([{ f: 'SUM(B5:M5)', v: 2400 }]),
        fila('Otros', () => 50).concat([{ f: 'SUM(B6:M6)', v: 600 }]),
        fila('Total costos', c => ({ f: `SUM(${c}4:${c}6)`, v: 650 })).concat([{ f: 'SUM(B7:M7)', v: 7800 }]),
        fila('Margen', c => ({ f: `${c}3-${c}7`, v: 350 })).concat([{ f: 'SUM(B8:M8)', v: 4200 }]),
        fila('Margen %', c => ({ f: `${c}8/${c}3*100`, v: 35 }))
      ] },
      { nombre: 'Resumen', filas: [
        ['Concepto', 'Total 2027'],
        ['Total costos', { f: 'Ventas!N7', v: 7800 }],
        ['Margen', { f: 'Ventas!N8', v: 4200 }]
      ] }
    ],
    nombres: [{ nombre: 'Anio', ref: 'Supuestos!$B$6' }]
  };
}
// el año se usa por su nombre definido
libroLimpio.conAnio = () => { const l = libroLimpio(); l.hojas[1].filas[0][1] = { f: 'Anio', v: 2027 }; return l; };

// ------------------------------------------------------------------ fórmulas
test('fórmulas: la misma fórmula copiada tiene la misma firma, como en R1C1', () => {
  const firma = (f, dir, hoja = 'X') => { const p = R.leerDir(dir); return R.firma(R.tokenizar(f), p.fila, p.col, hoja); };
  assert.equal(firma('SUM(B5:M5)', 'N5'), firma('SUM(B6:M6)', 'N6'));
  assert.equal(firma('C5*Supuestos!$B$7', 'C8'), firma('D5*Supuestos!$B$7', 'D8'));
  assert.notEqual(firma('Ingresos!G11*$B$9', 'G7'), firma('Ingresos!H8*$B$9', 'H7'));
  assert.equal(firma('X!B5+1', 'C5', 'X'), firma('B5+1', 'C5', 'X'));          // la misma hoja, nombrada o no
  assert.equal(firma('$B$4*2', 'C5'), firma('$B$4*2', 'Z99'));                  // absoluta: igual en cualquier celda
});

test('fórmulas: hojas con comillas, funciones con números en el nombre y textos con comas', () => {
  const t = R.tokenizar("SUM('Hoja con espacios'!B3:B9)+LOG10(A1)-\"a,b\"&Tasa+Supuestos!Precio+5%");
  const refs = t.filter(x => x.tipo === 'ref');
  assert.equal(refs.length, 2);
  assert.equal(refs[0].hoja, 'Hoja con espacios');
  assert.deepEqual(t.filter(x => x.tipo === 'fn').map(x => x.nombre), ['SUM', 'LOG10']);
  assert.deepEqual(t.filter(x => x.tipo === 'nombre').map(x => x.texto), ['Tasa', 'Precio']);
  assert.equal(t.find(x => x.tipo === 'str').texto, '"a,b"');
  const n = t.find(x => x.tipo === 'num');
  assert.equal(n.valor, 5);
  assert.equal(n.pct, true);
  assert.equal(R.tokenizar('Ingresos!#REF!*2')[0].tipo, 'err');
  assert.equal(R.tokenizar('A:A')[0].clase, 'columnas');
  assert.equal(R.tokenizar('$3:$5')[0].clase, 'filas');
});

test('fórmulas: se muestran como en Excel en español', () => {
  assert.equal(R.enEspanol('SUM(B5:M5)'), '=SUMA(B5:M5)');
  assert.equal(R.enEspanol('ROUND(B5*(1+Supuestos!$B$6),0)'), '=REDONDEAR(B5*(1+Supuestos!$B$6);0)');
  assert.equal(R.enEspanol('IF(A1>0,"a, b",1.5)'), '=SI(A1>0;"a, b";1,5)');
  assert.equal(R.enEspanol('IFERROR(A1/B1,FALSE)'), '=SI.ERROR(A1/B1;FALSO)');
  assert.equal(R.enEspanol('Hoja1!#REF!'), '=Hoja1!#¡REF!');
  assert.equal(R.enEspanol('_xlfn.XLOOKUP(A1,B:B,C:C)'), '=BUSCARX(A1;B:B;C:C)');
});

test('fórmulas: copiar una fórmula corre las referencias relativas y deja las absolutas', () => {
  assert.equal(R.trasladarFormula('Ingresos!B11*Supuestos!$B$9', 0, 6), 'Ingresos!H11*Supuestos!$B$9');
  assert.equal(R.trasladarFormula('SUM(B5:M5)', 3, 0), 'SUM(B8:M8)');
  assert.equal(R.trasladarFormula('B$4+$A5', 2, 2), 'D$4+$A7');
  assert.equal(R.trasladarFormula('A1*2', 0, -1), '#REF!*2');
});

// ------------------------------------------------------------------ números, meses y direcciones
test('números escritos como texto', () => {
  assert.equal(R.numeroEnTexto('1.200'), 1200);
  assert.equal(R.numeroEnTexto('$ 1.200.000'), 1200000);
  assert.equal(R.numeroEnTexto('12,5'), 12.5);
  assert.equal(R.numeroEnTexto('1,200.50'), 1200.5);
  assert.equal(R.numeroEnTexto('5 %'), 0.05);
  assert.equal(R.numeroEnTexto('-350'), -350);
  for (const v of ['007', 'abc', '12 cajas', '', '1.2.3', 'Total']) assert.equal(R.numeroEnTexto(v), null, `«${v}»`);
});

test('formato de números a la chilena', () => {
  assert.equal(R.formatoNumero(1234567), '1.234.567');
  assert.equal(R.formatoNumero(-1500.5, '#,##0'), '-1.501');
  assert.equal(R.formatoNumero(0.035, '0.0%'), '3,5 %');
  assert.equal(R.formatoNumero(0.02, '0%'), '2 %');
  assert.equal(R.formatoNumero(1.05), '1,05');
  assert.equal(R.formatoPorcentaje(0.03), '3 %');
});

test('encabezados de mes en varias formas', () => {
  const mes = v => R.leerMes(typeof v === 'string' ? { t: 's', v } : v);
  assert.deepEqual(mes('Enero'), { mes: 1, anio: null });
  assert.deepEqual(mes('ene-27'), { mes: 1, anio: 2027 });
  assert.deepEqual(mes('Sept. 2027'), { mes: 9, anio: 2027 });
  assert.deepEqual(mes('Dec'), { mes: 12, anio: null });
  assert.deepEqual(mes('03/2027'), { mes: 3, anio: 2027 });
  assert.deepEqual(mes({ t: 'd', v: '2027-07-01' }), { mes: 7, anio: 2027 });
  assert.equal(mes('Reajuste en julio'), null);
  assert.equal(mes('Total 2027'), null);
  assert.equal(R.esFormatoFecha('mmm-yy'), true);
  assert.equal(R.esFormatoFecha('#,##0'), false);
  assert.equal(R.esFormatoFecha('0%'), false);
});

test('direcciones de celda', () => {
  assert.equal(R.dir(4, 1), 'B5');
  assert.deepEqual(R.leerDir('$N$12'), { fila: 11, col: 13 });
  assert.equal(R.colALetras(26), 'AA');
  assert.equal(R.letrasACol('XFD'), 16383);
  assert.equal(R.ubicacion('Hoja 1', 'A1'), "'Hoja 1'!A1");
  assert.equal(R.ubicacion('Gastos', 'H7'), 'Gastos!H7');
});

// ------------------------------------------------------------------ sin falsos positivos
test('un presupuesto sin errores no tiene hallazgos', () => {
  const res = R.revisar(libroLimpio.conAnio());
  assert.deepEqual(tipos(res), []);
  assert.equal(res.hojaSupuestos, 'Supuestos');
  assert.equal(res.resumen.total, 0);
  assert.equal(res.sinValores, false);
});

test('no marca la esquina de totales, la semilla de enero, una fila escrita a mano ni constantes comunes', () => {
  // la fila «Otros» está escrita a mano entre filas con fórmula, N7 es el total de totales, B3 es la semilla,
  // y hay 1 + tasa, ÷ 12, × 100 y REDONDEAR(…; 0): nada de eso es un error
  const res = R.revisar(libroLimpio.conAnio());
  assert.equal(de(res, 'fijo').length, 0);
  assert.equal(de(res, 'distinta').length, 0);
  assert.equal(de(res, 'literal').length, 0);
});

test('un año escrito como número encima de una suma no cuenta como celda que queda fuera', () => {
  const res = R.revisar({ hojas: [{ nombre: 'H', filas: [['Concepto', 2026, 2027], ['A', 10, 20], ['B', 5, 6], ['Total', { f: 'SUM(B2:B3)', v: 15 }, { f: 'SUM(C2:C3)', v: 26 }]] }] });
  assert.deepEqual(tipos(res), []);
});

// ------------------------------------------------------------------ 1. fórmulas distintas
test('1. una fórmula que apunta a otra fila que sus vecinas', () => {
  const l = libroLimpio.conAnio();
  l.hojas[1].filas[3][7] = { f: 'H2*Supuestos!$B$4', v: 0 };   // H4 (julio) multiplica la fila 2 en vez de la 3
  const res = R.revisar(l);
  const [h] = de(res, 'distinta');
  assert.equal(h.ubicacion, 'Ventas!H4');
  assert.equal(h.nivel, 'alta');
  assert.match(h.que, /Usa H2 donde, siguiendo a sus vecinas, iría H3/);
  assert.equal(h.sugerencia, '=H3*Supuestos!$B$4');
  assert.deepEqual(h.relacionadas.map(r => r.celda), ['G4', 'I4']);
});

test('1. una fórmula de otra forma entre vecinas iguales es de importancia media; hacia abajo no se marca', () => {
  const l = libroLimpio.conAnio();
  l.hojas[1].filas[4][5] = { f: '(Supuestos!$B$5+Supuestos!$B$2)/12', v: 283 };   // F5 en una fila de «Supuestos!$B$5/12»
  let res = R.revisar(l);
  assert.deepEqual(de(res, 'distinta').map(h => [h.ubicacion, h.nivel]), [['Ventas!F5', 'media']]);
  // filas distintas apiladas (cada una su partida) no son «fórmulas distintas»
  res = R.revisar({ hojas: [{ nombre: 'H', filas: [['A', 1], ['B', { f: 'B1+C1', v: 1 }], ['C', { f: 'B1-B2+C1', v: 0 }], ['D', { f: 'B3+C3', v: 0 }]] }] });
  assert.deepEqual(tipos(res), []);
});

test('1. al final de una serie: diciembre con la misma fórmula pero corrida', () => {
  const l = libroLimpio.conAnio();
  l.hojas[1].filas[3][12] = { f: 'L3*Supuestos!$B$4', v: 0 };   // M4 toma noviembre (L3)
  const res = R.revisar(l);
  assert.deepEqual(de(res, 'distinta').map(h => h.ubicacion), ['Ventas!M4']);
});

// ------------------------------------------------------------------ 2. números escritos a mano
test('2. un número escrito a mano en una fila de fórmulas', () => {
  const l = libroLimpio.conAnio();
  l.hojas[1].filas[3][9] = 380;    // J4
  const res = R.revisar(l);
  const [h] = de(res, 'fijo');
  assert.equal(h.ubicacion, 'Ventas!J4');
  assert.match(h.que, /380 escrito a mano/);
  assert.equal(h.sugerencia, '=J3*Supuestos!$B$4');
});

test('2. una columna entera pegada como valores es un solo hallazgo; un número al final de la serie también se marca', () => {
  const l = libroLimpio.conAnio();
  for (const f of [3, 4, 6, 7]) l.hojas[1].filas[f][5] = 99;   // F4, F5, F7, F8 (F6 ya era un dato escrito)
  l.hojas[1].filas[2][12] = 1100;                               // M3: diciembre escrito
  const res = R.revisar(l);
  assert.deepEqual(de(res, 'fijo').map(h => h.ubicacion).sort(), ['Ventas!F4:F5', 'Ventas!F7:F8', 'Ventas!M3']);
});

// ------------------------------------------------------------------ 3. sumas
test('3. una suma que deja fuera el último mes, con la fórmula corregida', () => {
  const l = libroLimpio.conAnio();
  l.hojas[1].filas[3][13] = { f: 'SUM(B4:L4)', v: 4400 };
  const res = R.revisar(l);
  assert.deepEqual(tipos(res), ['suma Ventas!N4']);   // no se repite como «fórmula distinta»
  const [h] = res.hallazgos;
  assert.match(h.que, /deja fuera M4 \(Diciembre 2027\)/);
  assert.equal(h.sugerencia, '=SUMA(B4:M4)');
});

test('3. una suma hacia abajo que deja fuera una fila; un trimestre que deja fuera otro trimestre está bien', () => {
  let res = R.revisar({ hojas: [{ nombre: 'H', filas: [['Concepto', 'Monto'], ['A', 10], ['B', 20], ['C', 30], ['Total', { f: 'SUM(B2:B3)', v: 30 }]] }] });
  assert.deepEqual(tipos(res), ['suma H!B5']);
  assert.match(res.hallazgos[0].que, /deja fuera B4 \(C\)/);
  res = R.revisar({ hojas: [{ nombre: 'H', filas: [
    ['Concepto', 'Ene', 'Feb', 'Mar', 'T1', 'Abr', 'May', 'Jun', 'T2'],
    ['Ventas', 1, 2, 3, { f: 'SUM(B2:D2)', v: 6 }, 4, 5, 6, { f: 'SUM(F2:H2)', v: 15 }]
  ] }] });
  assert.deepEqual(tipos(res), []);
});

test('3. una suma que incluye otro total cuenta dos veces', () => {
  const res = R.revisar({ hojas: [{ nombre: 'Gastos', filas: [
    ['Concepto', 'Monto'], ['Sueldos', 100], ['Bonos', 20], ['Subtotal personal', { f: 'SUM(B2:B3)', v: 120 }],
    ['Arriendo', 50], ['Total gastos', { f: 'SUM(B2:B5)', v: 290 }]
  ] }] });
  const [h] = de(res, 'suma');
  assert.equal(h.ubicacion, 'Gastos!B6');
  assert.equal(h.etiqueta, 'Suma que cuenta dos veces');
  assert.match(h.que, /B4 \(Subtotal personal\)/);
});

// ------------------------------------------------------------------ 4. errores
test('4. errores: el nombre en español, la causa del #¡DIV/0! y los que solo arrastran el error', () => {
  const res = R.revisar({ hojas: [{ nombre: 'H', filas: [
    ['Concepto', 'Ene', 'Feb', 'Mar'],
    ['Ventas', 10, 0, 12],
    ['Clientes', 2, 0, 3],
    ['Ticket', { f: 'B2/B3', v: 5 }, { f: 'C2/C3', t: 'e', v: '#DIV/0!' }, { f: 'D2/D3', v: 4 }],
    ['Ticket más clientes', { f: 'B4+B3', v: 7 }, { f: 'C4+C3', t: 'e', v: '#DIV/0!' }, { f: 'D4+D3', v: 7 }],
    ['Otro', { f: 'Hoja2!#REF!+B2', t: 'e', v: '#REF!' }]
  ] }] });
  const errores = de(res, 'error');
  assert.deepEqual(errores.map(h => [h.ubicacion, h.nivel]), [['H!C4', 'alta'], ['H!B6', 'alta'], ['H!C5', 'media']]);
  assert.match(errores[0].que, /#¡DIV\/0!: divide por C3 \(Clientes · Feb\), que está en 0/);
  assert.match(errores[1].que, /#¡REF!/);
  assert.match(errores[2].que, /usa C4, que tiene un error/);
  assert.equal(errores[2].etiqueta, 'Error arrastrado');
});

test('4. un error escrito como texto en Español también se reconoce', () => {
  assert.equal(R.errorCanonico('#¡DIV/0!'), '#DIV/0!');
  assert.equal(R.errorCanonico('#N/A'), '#N/A');
  assert.equal(R.errorCanonico('hola'), null);
  assert.equal(R.errorEnEspanol('#VALUE!'), '#¡VALOR!');
});

// ------------------------------------------------------------------ 5. meses
test('5. un mes repetido y el que falta', () => {
  const res = R.revisar({ hojas: [{ nombre: 'H', filas: [['Concepto', 'Enero', 'Febrero', 'Marzo', 'Marzo', 'Mayo', 'Junio']] }] });
  const [h] = de(res, 'meses');
  assert.equal(h.ubicacion, 'H!E1');
  assert.match(h.que, /«Marzo» aparece dos veces: D1 y E1, y no está «Abril»/);
  assert.equal(de(res, 'meses').length, 1);   // no se cuenta también como «salto» después
});

test('5. un mes que falta, meses hacia abajo y dos años seguidos sin año en el encabezado', () => {
  let res = R.revisar({ hojas: [{ nombre: 'H', filas: [['', 'ene-27', 'feb-27', 'mar-27', 'may-27', 'jun-27']] }] });
  assert.match(de(res, 'meses')[0].que, /después de «mar-27» \(D1\) viene «may-27» \(E1\): falta «Abril 2027»/);
  res = R.revisar({ hojas: [{ nombre: 'H', filas: [['Mes'], ['Ene'], ['Feb'], ['Feb'], ['Abr']] }] });
  assert.deepEqual(de(res, 'meses').map(h => h.ubicacion), ['H!A4']);
  res = R.revisar({ hojas: [{ nombre: 'H', filas: [['', ...MESES, ...MESES]] }] });
  assert.deepEqual(tipos(res), []);
  res = R.revisar({ hojas: [{ nombre: 'H', filas: [['', 'nov-26', 'dic-26', 'ene-27', 'feb-27']] }] });
  assert.deepEqual(tipos(res), []);
});

test('5. una columna de datos con meses desordenados no es un encabezado', () => {
  const res = R.revisar({ hojas: [{ nombre: 'H', filas: [['Mes de pago'], ['Marzo'], ['Enero'], ['Marzo'], ['Julio'], ['Enero']] }] });
  assert.deepEqual(tipos(res), []);
});

// ------------------------------------------------------------------ 6. supuestos y números fijos
test('6. un supuesto sin uso; los que se usan por rango, por nombre o desde otra hoja no se marcan', () => {
  const res = R.revisar({
    hojas: [
      { nombre: 'Parámetros', filas: [['Tasa', 0.05], ['Plazo', 12], ['Sin uso', 7], ['Tabla', 1], ['', 2], ['Con nombre', 99]] },
      { nombre: 'Hoja de cálculo', filas: [[
        { f: "'Parámetros'!B1*100", v: 5 }, { f: 'Parámetros!B2', v: 12 },
        { f: 'VLOOKUP(1,Parámetros!A4:B5,2,FALSE)', v: 1 }, { f: 'Cantidad*2', v: 198 }
      ]] }
    ],
    nombres: [{ nombre: 'Cantidad', ref: 'Parámetros!$B$6' }]
  });
  assert.equal(res.hojaSupuestos, 'Parámetros');
  assert.deepEqual(de(res, 'sinuso').map(h => h.ubicacion), ['Parámetros!B3']);
  assert.match(de(res, 'sinuso')[0].que, /«Sin uso»: 7/);
});

test('6. la hoja de supuestos se puede elegir o apagar', () => {
  const libro = { hojas: [{ nombre: 'Datos', filas: [['Tasa', 0.05], ['Otra', 3]] }, { nombre: 'Calc', filas: [[{ f: 'Datos!B1*2', v: 0.1 }]] }] };
  assert.equal(R.revisar(libro).hojaSupuestos, null);
  assert.deepEqual(de(R.revisar(libro, { hojaSupuestos: 'Datos' }), 'sinuso').map(h => h.ubicacion), ['Datos!B2']);
  assert.equal(R.detectarHojaSupuestos({ hojas: [{ nombre: 'Hoja1' }, { nombre: 'Premisas 2027' }] }), 'Premisas 2027');
  const l = libroLimpio.conAnio();
  l.hojas[0].filas.push(['Nuevo', 5]);
  assert.equal(de(R.revisar(l), 'sinuso').length, 1);
  assert.equal(de(R.revisar(l, { hojaSupuestos: '' }), 'sinuso').length, 0);
});

test('6. una tasa escrita dentro de la fórmula, con la celda del supuesto que debería usar', () => {
  const l = libroLimpio.conAnio();
  for (let i = 1; i < 12; i++) l.hojas[1].filas[2][i + 1] = { f: `ROUND(${col(i - 1)}3*1.02,0)`, v: 1000 };   // C3:M3
  l.hojas[1].filas[4][8] = { f: 'Supuestos!$B$5/12*1.1', v: 220 };                                           // I5: 1,1 sin supuesto
  l.hojas[1].filas[5][2] = { f: 'B6*7', v: 350 };                                                              // C6: un entero cualquiera
  const res = R.revisar(l);
  const lit = de(res, 'literal');
  assert.deepEqual(lit.map(h => [h.ubicacion, h.nivel]), [['Ventas!C3:M3', 'alta'], ['Ventas!I5', 'media'], ['Ventas!C6', 'baja']]);
  assert.match(lit[0].que, /1,02.*Es 1 más el 2 % de Supuestos!B3 \(«Crecimiento mensual»\)/);
  assert.equal(lit[0].sugerencia, '=REDONDEAR(B3*(1+Supuestos!$B$3);0)');
  // 1,02 está en toda la fila: no es «fórmula distinta», y Supuestos!B3 queda sin uso (lo dice aparte)
  assert.equal(de(res, 'distinta').length, 0);
  assert.deepEqual(de(res, 'sinuso').map(h => h.ubicacion), ['Supuestos!B3']);
});

test('6. no marca números que son parte de la cuenta', () => {
  const res = R.revisar({ hojas: [{ nombre: 'H', filas: [[1, { f: 'A1*(1+B9)', v: 1 }, { f: 'A1/12', v: 0 }, { f: 'ROUND(A1,2)', v: 1 }, { f: 'A1*100', v: 100 }, { f: 'IF(A1>0,A1,0)', v: 1 }, { f: 'A1*-1', v: -1 }, { f: 'DATE(2027,1,1)', v: 46388 }, { f: 'INDEX(A1:A9,3)', v: 1 }]] }] });
  assert.deepEqual(de(res, 'literal'), []);
});

// ------------------------------------------------------------------ 7. totales entre hojas
test('7. un total que no calza entre hojas se marca en la celda escrita a mano', () => {
  const l = libroLimpio.conAnio();
  l.hojas[2].filas[1][1] = 7500;   // Resumen!B2 escrito a mano, Ventas!N7 dice 7.800
  const res = R.revisar(l);
  const [h] = de(res, 'calce');
  assert.equal(h.ubicacion, 'Resumen!B2');
  assert.match(h.que, /«Total costos» dice 7\.500 en Resumen!B2 y 7\.800 en Ventas!N7: hay 300 de diferencia\. Resumen!B2 es un número escrito a mano/);
  assert.equal(h.sugerencia, '=Ventas!N7');
  assert.deepEqual(h.relacionadas, [{ hoja: 'Ventas', celda: 'N7' }]);
});

test('7. la hoja de supuestos no se compara, y sin columna de total tampoco', () => {
  const res = R.revisar({ hojas: [
    { nombre: 'Supuestos', filas: [['Arriendo', 'Valor'], ['Arriendo', 950]] },
    { nombre: 'Gastos', filas: [['Concepto', 'Enero', 'Total'], ['Arriendo', { f: 'Supuestos!B2', v: 950 }, { f: 'SUM(B2:B2)', v: 950 }]] },
    { nombre: 'Mensual', filas: [['Concepto', 'Enero', 'Febrero'], ['Arriendo', 1, 2]] }
  ] });
  assert.equal(de(res, 'calce').length, 0);
});

// ------------------------------------------------------------------ 8. números como texto
test('8. un número guardado como texto: si está dentro de una suma, importa más', () => {
  const res = R.revisar({ hojas: [{ nombre: 'H', filas: [
    ['Concepto', 'Monto', 'Código'], ['A', 1000, '007'], ['B', '1.200', '2027'], ['C', 300, 'X'], ['Total', { f: 'SUM(B2:B4)', v: 1300 }]
  ] }] });
  const [h] = de(res, 'texto');
  assert.equal(de(res, 'texto').length, 1);
  assert.equal(h.ubicacion, 'H!B3');
  assert.equal(h.nivel, 'alta');
  assert.match(h.que, /«1\.200» guardado como texto.*La suma de B5 no lo cuenta/);
});

// ------------------------------------------------------------------ resultado, orden y exportar
test('orden por importancia, resumen por revisión y marcas por celda', () => {
  const l = libroLimpio.conAnio();
  l.hojas[1].filas[3][13] = { f: 'SUM(B4:L4)', v: 4400 };     // 3 · alta
  l.hojas[1].filas[1][4] = 'Febrero';                          // 5 · media (E2 repite febrero)
  l.hojas[0].filas.push(['Nuevo', 5]);                         // 6 · media
  const res = R.revisar(l);
  assert.deepEqual(res.hallazgos.map(h => [h.n, h.tipo, h.nivel]), [[1, 'suma', 'alta'], [2, 'meses', 'media'], [3, 'sinuso', 'media']]);
  assert.deepEqual(res.resumen.porRevision.map(r => r.cantidad), [0, 0, 1, 0, 1, 1, 0, 0]);
  assert.deepEqual(res.resumen.porNivel, { alta: 1, media: 2, baja: 0 });
  const m = R.marcas(res);
  assert.deepEqual(m.Ventas.N4, { n: [1], rel: [], nivel: 'alta', principal: true });
  assert.deepEqual(m.Ventas.M4, { n: [], rel: [1], nivel: 'alta', principal: false });
});

test('CSV: punto y coma, BOM, comillas y fórmulas que Excel no ejecuta', () => {
  const l = libroLimpio.conAnio();
  l.hojas[1].filas[3][13] = { f: 'SUM(B4:L4)', v: 4400 };
  const csv = R.aCSV(R.revisar(l));
  assert.ok(csv.startsWith('\uFEFFN.º;Importancia;Revisión;Qué es;Hoja;Celda;'));
  const lineas = csv.trim().split('\r\n');
  assert.equal(lineas.length, 2);
  assert.match(lineas[1], /^1;Alta;3\. Sumas que dejan fuera celdas o cuentan dos veces;Suma que deja fuera una celda;Ventas;N4;/);
  assert.match(lineas[1], /;'=SUMA\(B4:L4\)$/);
});

test('sin valores guardados, un #REF! dentro de la fórmula se marca igual; los números se escriben a la chilena', () => {
  const res = R.revisar({ hojas: [
    { nombre: 'Supuestos', filas: [['Costo unitario', 7000], ['Tasa', { v: 0.27, z: '0%' }]] },
    { nombre: 'Plan', filas: [
      ['', 'Ene', 'Feb', 'Mar'],
      ['Unidades', 10, 12, 14],
      ['Costo', '=B2*Supuestos!$B$1', '=C2*7000', '=D2*Supuestos!$B$1'],
      ['Impuesto', '=B3*Supuestos!$B$2', '=Supuestos!#REF!*2', '=D3*Supuestos!$B$2']
    ] }
  ] });
  assert.equal(res.sinValores, true);
  assert.deepEqual(tipos(res), ['literal Plan!C3', 'error Plan!C4']);
  assert.match(res.hallazgos[0].que, /el número 7\.000 escrito dentro de la fórmula: =C2\*7000\. Es el mismo valor de Supuestos!B1/);
  assert.match(res.hallazgos[1].que, /tiene #¡REF! dentro de la fórmula \(=Supuestos!#¡REF!\*2\)/);
});

test('avisa si las fórmulas no traen el valor calculado, y no se cae con libros raros', () => {
  const res = R.revisar({ hojas: [{ nombre: 'H', filas: [['A', '=B1*2', '=C1+'], [null, '=SUM(', '="sin cerrar']] }] });
  assert.equal(res.sinValores, true);
  assert.deepEqual(R.revisar({ hojas: [] }).hallazgos, []);
  assert.deepEqual(R.revisar({}).hallazgos, []);
  for (const f of ['', '(((', ')))', '#', "'Hoja", 'A1:', ':B2', '{1,2;3,4}*A1', 'SUM(A1:A3 B2:C2)', '[1]Hoja!A1*2']) {
    assert.doesNotThrow(() => R.revisar({ hojas: [{ nombre: 'H', celdas: { A1: { f, v: 1 }, B1: { f, v: 1 }, C1: { f, v: 1 } } }] }), f);
  }
});

// ------------------------------------------------------------------ el ejemplo
const ARCHIVO = join(carpeta, 'ejemplo-presupuesto-2027.xlsx');
// los 8 errores puestos a propósito (README.md, «Los errores del ejemplo»)
const PLANTADOS = [
  ['suma', 'Ingresos!N9'], ['calce', 'Resumen!B6'], ['distinta', 'Gastos!H7'], ['fijo', 'Ingresos!K8'],
  ['literal', 'Gastos!H6'], ['error', 'Ingresos!D13'], ['meses', 'Gastos!H4'], ['sinuso', 'Supuestos!B11']
];

test('el ejemplo trae los valores calculados guardados, como un archivo guardado por Excel', () => {
  const libro = leerXlsx(readFileSync(ARCHIVO));
  assert.deepEqual(libro.hojas.map(h => h.nombre), ['Supuestos', 'Ingresos', 'Gastos', 'Resumen']);
  const formulas = libro.hojas.flatMap(h => Object.values(h.celdas).filter(c => c.f));
  assert.ok(formulas.length > 100);
  assert.deepEqual(formulas.filter(c => c.v === null), []);
  assert.equal(libro.hojas[1].celdas.D13.t, 'e');
  assert.equal(libro.hojas[1].celdas.D13.v, '#DIV/0!');
  // no lleva datos de quien lo guardó
  const zip = leerZip(readFileSync(ARCHIVO));
  for (const [nombre, contenido] of zip) {
    const s = contenido.toString('utf8');
    assert.doesNotMatch(s, /absPath|C:\\|\/Users\/|<Company>|<Manager>/, nombre);
  }
  const core = zip.get('docProps/core.xml').toString('utf8');
  assert.match(core, /<dc:creator>Hazlo tú<\/dc:creator>/);
  assert.match(core, /<cp:lastModifiedBy>Hazlo tú<\/cp:lastModifiedBy>/);
});

test('el ejemplo: encuentra los 8 errores plantados y nada más', () => {
  const res = R.revisar(leerXlsx(readFileSync(ARCHIVO)));
  assert.deepEqual(res.hallazgos.map(h => [h.tipo, h.ubicacion]).sort(), [...PLANTADOS].sort());
  assert.deepEqual(res.resumen.porRevision.map(r => r.cantidad), [1, 1, 1, 1, 1, 2, 1, 0]);
  assert.deepEqual(res.resumen.porNivel, { alta: 6, media: 2, baja: 0 });
  assert.equal(res.sinValores, false);
  const por = ubic => res.hallazgos.find(h => h.ubicacion === ubic);
  assert.match(por('Ingresos!N9').que, /deja fuera M9 \(Diciembre\), que está justo al lado y tiene 4\.800\.000/);
  assert.match(por('Resumen!B6').que, /dice 131\.000\.000 en Resumen!B6 y 133\.450\.340 en Gastos!N12: hay 2\.450\.340 de diferencia/);
  assert.equal(por('Gastos!H7').sugerencia, '=Ingresos!H11*Supuestos!$B$9');
  assert.match(por('Ingresos!K8').que, /8\.820\.000 escrito a mano/);
  assert.equal(por('Gastos!H6').sugerencia, '=G6*(1+Supuestos!$B$14)');
  assert.match(por('Ingresos!D13').que, /divide por C9 .*que está en 0/);
  assert.match(por('Gastos!H4').que, /«Junio» aparece dos veces: G4 y H4, y no está «Julio»/);
  assert.match(por('Supuestos!B11').que, /«Personas nuevas desde abril»: 1/);
});

test('ejemplo.js es una copia exacta del .xlsx', () => {
  assert.ok(Buffer.from(EJEMPLO_B64, 'base64').equals(readFileSync(ARCHIVO)));
});
