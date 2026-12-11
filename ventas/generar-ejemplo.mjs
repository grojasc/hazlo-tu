// Hazlo tú · 03 · Arma el archivo de ejemplo del tablero de ventas. Los datos son INVENTADOS.
// Usa una semilla fija: cada vez que lo corres sale exactamente el mismo archivo.
// Uso, desde la raíz del repo: node ventas/generar-ejemplo.mjs  → escribe ventas/ejemplo-ventas.csv y ventas/ejemplo.js
// Licencia MIT.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DESDE = Date.UTC(2025, 9, 1);    // 1 de octubre de 2025
const HASTA = Date.UTC(2026, 11, 11);  // 11 de diciembre de 2026: el último mes queda a medias
const DIA = 864e5;
const SIN_VENTAS = new Set(['2025-12-08', '2025-12-25', '2026-01-01', '2026-05-01', '2026-09-18', '2026-09-19', '2026-12-08']);
const PEDIDOS_GRANDES = new Set(['2026-03-04', '2026-08-12', '2026-11-18']);   // una línea de más de un millón
const TEMPORADA = [0, 0.75, 0.8, 1.3, 1.05, 1, 0.95, 1, 1, 0.9, 1, 1.05, 1.1];   // por mes, 1 = normal

// [descripción, categoría, precio, cantidad mínima, cantidad máxima, qué tan seguido se vende]
const PRODUCTOS = [
  ['Resma carta 75 g', 'Papelería', 3990, 2, 40, 10],
  ['Resma oficio 75 g', 'Papelería', 4490, 1, 20, 5],
  ['Cuaderno universitario 100 hojas', 'Papelería', 1590, 5, 60, 5],
  ['Block de notas adhesivas 76 x 76 mm', 'Papelería', 890, 5, 50, 5],
  ['Sobre americano blanco (caja 100)', 'Papelería', 5990, 1, 5, 2],
  ['Carpeta con fijador metálico', 'Papelería', 390, 10, 100, 3],
  ['Archivador palanca oficio', 'Papelería', 1890, 2, 30, 5],
  ['Etiquetas autoadhesivas (100 hojas)', 'Papelería', 8990, 1, 4, 2],
  ['Lápiz pasta azul (caja 50)', 'Escritorio', 6490, 1, 6, 6],
  ['Lápiz grafito con goma (caja 12)', 'Escritorio', 2290, 1, 10, 4],
  ['Destacador amarillo', 'Escritorio', 490, 5, 40, 4],
  ['Corchetera de escritorio', 'Escritorio', 6490, 1, 4, 2],
  ['Corchetes 26/6 (caja 5.000)', 'Escritorio', 1290, 2, 20, 4],
  ['Cinta adhesiva transparente 18 mm', 'Escritorio', 490, 5, 50, 4],
  ['Cinta de embalaje transparente 48 mm', 'Escritorio', 990, 6, 60, 5],
  ['Tijera de oficina 21 cm', 'Escritorio', 1490, 1, 10, 2],
  ['Calculadora de escritorio 12 dígitos', 'Escritorio', 7990, 1, 3, 1],
  ['Plumón de pizarra (set 4)', 'Escritorio', 3490, 1, 10, 3],
  ['Papel higiénico doble hoja (pack 4)', 'Aseo', 2990, 3, 40, 9],
  ['Toalla de papel (pack 2 rollos)', 'Aseo', 2490, 3, 40, 7],
  ['Cloro tradicional 1 L', 'Aseo', 1090, 6, 48, 6],
  ['Detergente líquido 3 L', 'Aseo', 7990, 1, 12, 4],
  ['Lavalozas 750 ml', 'Aseo', 1690, 3, 24, 5],
  ['Bolsas de basura 80 x 110 cm (10 u)', 'Aseo', 1990, 5, 50, 6],
  ['Guantes de nitrilo talla M (caja 100)', 'Aseo', 5990, 1, 10, 4],
  ['Desinfectante en aerosol 360 ml', 'Aseo', 3490, 2, 24, 4],
  ['Jabón líquido para manos 5 L', 'Aseo', 8990, 1, 6, 3],
  ['Paño multiuso (pack 5)', 'Aseo', 1590, 2, 20, 3],
  ['Alcohol gel 1 L', 'Aseo', 3990, 2, 20, 4],
  ['Limpiavidrios 500 ml', 'Aseo', 1790, 2, 12, 3],
  ['Escobillón de interior', 'Aseo', 3990, 1, 4, 1],
  ['Café molido 1 kg', 'Cafetería', 12990, 1, 6, 4],
  ['Azúcar 1 kg', 'Cafetería', 1290, 2, 20, 4],
  ['Té negro (caja 100 bolsitas)', 'Cafetería', 3290, 1, 10, 3],
  ['Vasos de papel 8 oz (50 u)', 'Cafetería', 2490, 2, 20, 4],
  ['Endulzante en sobres (caja 400)', 'Cafetería', 4990, 1, 6, 2],
  ['Revolvedores de madera (1.000 u)', 'Cafetería', 3990, 1, 4, 1]
];

function mulberry32(semilla) {
  let a = semilla;
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const dos = n => String(n).padStart(2, '0');
const isoDe = ms => { const f = new Date(ms); return `${f.getUTCFullYear()}-${dos(f.getUTCMonth() + 1)}-${dos(f.getUTCDate())}`; };
const conMiles = n => (n < 0 ? '-' : '') + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Devuelve el texto del CSV (separado por punto y coma, sin BOM, con saltos de línea \n). */
export function generar(semilla = 20261289) {
  const azar = mulberry32(semilla);
  const entre = (a, b) => a + Math.floor(azar() * (b - a + 1));
  const elegir = (items, peso) => {
    const total = items.reduce((s, x) => s + peso(x), 0);
    let r = azar() * total;
    for (const x of items) { r -= peso(x); if (r < 0) return x; }
    return items[items.length - 1];
  };
  const poisson = l => { const L = Math.exp(-l); let k = 0, p = 1; do { k++; p *= azar(); } while (p > L); return k - 1; };

  // 70 clientes; unos pocos compran mucho. Cada cliente tiene su vendedor.
  const clientes = Array.from({ length: 70 }, (_, i) => ({
    nombre: `Cliente ${String(i + 1).padStart(3, '0')}`, peso: 1 / Math.pow(i + 1, 0.8), vendedor: `Vendedor ${entre(1, 4)}`
  }));

  const filas = [];                 // filas del CSV, en orden de fecha
  const notasPorDia = new Map();    // notas de crédito (devoluciones) que caen en un día
  let factura = 20001, nota = 301, mesIndice = 0, mesAnterior = '';

  for (let ms = DESDE; ms <= HASTA; ms += DIA) {
    const fecha = isoDe(ms);
    const [a, m, d] = fecha.split('-').map(Number);
    if (fecha.slice(0, 7) !== mesAnterior) { if (mesAnterior) mesIndice++; mesAnterior = fecha.slice(0, 7); }
    const dow = new Date(ms).getUTCDay();
    const fechaTexto = iso => iso ? fecha : `${dos(d)}-${dos(m)}-${a}`;
    const delDia = [];
    if (dow !== 0 && !SIN_VENTAS.has(fecha)) {
      let n = poisson((dow === 6 ? 0.7 : 3.3) * TEMPORADA[m] * (1 + 0.005 * mesIndice));
      if (ms === DESDE || ms === HASTA) n = Math.max(n, 2);
      for (let k = 0; k < n; k++) {
        const cliente = elegir(clientes, c => c.peso);
        const doc = {
          numero: `F-${factura++}`, cliente: cliente.nombre,
          vendedor: azar() < 0.04 ? '' : cliente.vendedor,
          iso: azar() < 0.25, miles: azar() < 0.65, lineas: []
        };
        const nLineas = elegir([1, 2, 3, 4, 5, 6], x => [30, 28, 20, 12, 6, 4][x - 1]);
        const disponibles = PRODUCTOS.slice();
        for (let j = 0; j < nLineas; j++) {
          const p = elegir(disponibles, x => x[5]);
          disponibles.splice(disponibles.indexOf(p), 1);
          const cantidad = p[3] + Math.floor((p[4] - p[3] + 1) * Math.pow(azar(), 1.8));
          const precio = fecha >= '2026-03-01' ? Math.round(p[2] * 1.04 / 10) * 10 : p[2];
          doc.lineas.push({ p, cantidad, precio });
        }
        if (k === 0 && PEDIDOS_GRANDES.has(fecha)) {
          const resma = doc.lineas.find(x => x.p[0] === 'Resma carta 75 g');
          if (resma) resma.cantidad = 300; else doc.lineas.unshift({ p: PRODUCTOS[0], cantidad: 300, precio: fecha >= '2026-03-01' ? 4150 : 3990 });
          doc.miles = true;
        }
        delDia.push(doc);
        // algunas ventas tienen una devolución (nota de crédito) unos días después
        if (azar() < 0.02) {
          let cuando = ms + entre(2, 9) * DIA;
          while (new Date(cuando).getUTCDay() === 0 || SIN_VENTAS.has(isoDe(cuando))) cuando += DIA;
          const linea = doc.lineas[entre(0, doc.lineas.length - 1)];
          const devuelve = entre(1, Math.min(linea.cantidad, 5));
          if (cuando <= HASTA) {
            const lista = notasPorDia.get(isoDe(cuando)) || [];
            lista.push({ cliente: doc.cliente, vendedor: doc.vendedor, iso: doc.iso, miles: doc.miles, linea, devuelve });
            notasPorDia.set(isoDe(cuando), lista);
          }
        }
      }
    }
    for (const doc of delDia) {
      for (const { p, cantidad, precio } of doc.lineas) {
        const num = x => doc.miles ? conMiles(x) : String(x);
        filas.push({ factura: true, celdas: [fechaTexto(doc.iso), doc.numero, doc.cliente, p[0], p[1], String(cantidad), num(precio), num(cantidad * precio), doc.vendedor] });
      }
    }
    for (const nc of notasPorDia.get(fecha) || []) {
      const num = x => nc.miles ? conMiles(x) : String(x);
      const { p, precio } = nc.linea;
      filas.push({ factura: false, celdas: [fechaTexto(nc.iso), `NC-${nota++}`, nc.cliente, p[0], p[1], String(-nc.devuelve), num(precio), num(-nc.devuelve * precio), nc.vendedor] });
    }
  }

  // 6 filas copiadas dos veces, como pasa a veces al exportar
  const elegidas = new Set();
  while (elegidas.size < 6) {
    const i = entre(50, filas.length - 50);
    if (filas[i].factura && ![...elegidas].some(j => Math.abs(j - i) < 30)) elegidas.add(i);
  }
  [...elegidas].sort((x, y) => y - x).forEach(i => filas.splice(i + 1, 0, { factura: true, celdas: filas[i].celdas.slice() }));

  const suma = filas.reduce((s, f) => s + Number(f.celdas[7].replace(/\./g, '')), 0);
  const salida = [
    ['Ventas por línea · distribuidora de ejemplo (datos inventados)', '', '', '', '', '', '', '', ''],
    ['Fecha', 'N° documento', 'Cliente', 'Producto', 'Categoría', 'Cantidad', 'Precio unitario', 'Total', 'Vendedor'],
    ...filas.map(f => f.celdas),
    ['Total general', '', '', '', '', '', '', conMiles(suma), '']
  ];
  return salida.map(f => f.join(';')).join('\n') + '\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const carpeta = dirname(fileURLToPath(import.meta.url));
  const csv = generar();
  writeFileSync(join(carpeta, 'ejemplo-ventas.csv'), '﻿' + csv.replace(/\n/g, '\r\n'));
  writeFileSync(join(carpeta, 'ejemplo.js'),
    '/* Copia de ejemplo-ventas.csv (datos de ejemplo, inventados), generada por generar-ejemplo.mjs.\n' +
    '   La página la carga solo si no puede leer el CSV (por ejemplo, si la abres desde tu computador sin servidor).\n' +
    '   La prueba test/ventas.test.mjs revisa que sea igual al archivo. */\n' +
    '(function (raiz, texto) {\n' +
    "  if (typeof module === 'object' && module.exports) module.exports = texto;\n" +
    '  else raiz.EJEMPLO_VENTAS = texto;\n' +
    "})(typeof self !== 'undefined' ? self : this, " + JSON.stringify(csv) + ');\n');
  console.log(`Listo: ${csv.split('\n').length - 1} filas (con título, encabezado y total).`);
}
