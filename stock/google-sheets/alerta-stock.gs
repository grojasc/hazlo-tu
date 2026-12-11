/**
 * Hazlo tú · 05 · Alerta de stock para Google Sheets (Apps Script). Licencia MIT.
 * https://github.com/grojasc/hazlo-tu/tree/main/stock
 *
 * Qué hace: lee las hojas «Inventario» y «Salidas» de esta planilla, aplica la misma regla que la página
 * (stock/index.html), escribe el resultado en la hoja «Alerta de stock», pinta el semáforo en la columna de stock
 * del inventario y, si se lo pides, te manda un correo con los productos para «Pedir ya».
 *
 * Cómo instalarlo (los pasos con más detalle están en stock/README.md):
 * 1. En tu planilla: Extensiones > Apps Script. Borra lo que haya en Código.gs, pega este archivo completo y guarda.
 * 2. Revisa CONFIG (abajo): el nombre de tus hojas y los días. Vuelve a la planilla y recárgala.
 * 3. Aparece el menú «Alerta de stock». La primera vez Google te pide permiso para leer la planilla y mandar correos.
 *
 * Lo que toca la planilla y el correo (SpreadsheetApp, MailApp, ScriptApp) no se probó desde el repo: solo se revisó
 * que el archivo cargue y que el cálculo dé lo mismo que la página (stock/test/stock.test.mjs).
 */

const CONFIG = {
  hojaInventario: 'Inventario',     // código, producto, stock actual, unidad; opcionales: mínimo, plazo (días), proveedor
  hojaSalidas: 'Salidas',           // fecha, código o producto, cantidad; opcional: unidad. Si no existe, compara con el mínimo
  hojaResultado: 'Alerta de stock', // la crea si no existe y la reescribe cada vez
  consumo: 'mayor',                 // 'mayor' (el mayor entre 30 y 90 días), '30' o '90'
  diasSeguridad: 7,
  diasCubrir: 30,                   // el pedido sugerido cubre estos días
  plazoDefecto: 7,                  // plazo de reposición (días) si la planilla no lo dice
  pintarInventario: true,           // pinta la celda de stock de cada producto con el color del semáforo
  correo: '',                       // a quién mandar el aviso; vacío = al dueño de la planilla
  horaDiaria: 8                     // hora de la revisión diaria (si la activas)
};

// ==== INICIO DEL CÁLCULO (copiado tal cual en google-sheets/alerta-stock.gs) ====

const DIAS_SEGURIDAD = 7;      // días de seguridad, por defecto
const DIAS_A_CUBRIR = 30;      // el pedido sugerido cubre estos días, por defecto
const PLAZO_POR_DEFECTO = 7;   // plazo de reposición (días) si la planilla no lo dice
const UMBRAL_PICO = 0.4;       // pico: una semana con el 40 % o más de lo que salió en 90 días...
const VECES_PICO = 3;          // ...y 3 veces o más el promedio de las otras semanas...
const SEMANAS_PICO = 3;        // ...en un producto que salió en 3 semanas distintas o más

const CAMPOS = {
  inventario: ['codigo', 'producto', 'stock', 'unidad', 'minimo', 'plazo', 'proveedor'],
  salidas: ['fecha', 'codigo', 'producto', 'cantidad', 'unidad']
};
const NOMBRE_CAMPO = {
  codigo: 'Código', producto: 'Producto', stock: 'Stock actual', unidad: 'Unidad',
  minimo: 'Stock mínimo o punto de pedido', plazo: 'Plazo de reposición (días)', proveedor: 'Proveedor',
  fecha: 'Fecha', cantidad: 'Cantidad'
};
const ESTADOS = { ya: 'Pedir ya', pronto: 'Pedir pronto', ok: 'OK', sinmov: 'Sin movimiento', sindatos: 'Sin datos' };
const ORDEN_ESTADO = { ya: 0, pronto: 1, ok: 2, sinmov: 3, sindatos: 4 };
/** Etiqueta de cada aviso de un producto (va antes del texto: «Pico de una semana: entre el …»). */
const ETIQUETA_AVISO = {
  negativo: 'Stock negativo', duplicado: 'Repetido', unidad: 'Unidad distinta', nombre: 'Otro código', sinstock: 'Sin stock',
  minimo: 'Mínimo', consumo: 'Consumo', cubrir: 'Días a cubrir', pico: 'Pico de una semana', plazo: 'Plazo supuesto'
};

// ------------------------------------------------------------------ texto
const vacio = v => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
const esFecha = v => Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime());
const texto = v => vacio(v) ? '' : esFecha(v) ? fechaCorta(diaDesdeFecha(v)) : String(v).trim();
const sinTildes = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');
const plural = (n, uno, varios) => `${formatoNumero(n)} ${n === 1 ? uno : varios}`;
const lista = xs => xs.length <= 1 ? (xs[0] || '') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`;
const listaCorta = (xs, max) => xs.length <= max ? lista(xs) : `${xs.slice(0, max).join(', ')} y ${xs.length - max} más`;

/** Minúsculas, sin tildes, sin signos, números separados de letras («280ml» → «280 ml») y sin espacios dobles. */
function normalizarTexto(s) {
  if (vacio(s)) return '';
  return sinTildes(String(s).toLowerCase())
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/(\d)([a-z])/g, '$1 $2')
    .replace(/([a-z])(\d)/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}
const claveCodigo = c => vacio(c) ? '' : String(c).trim().toUpperCase().replace(/\s+/g, '');

// ------------------------------------------------------------------ CSV
/** Lee un CSV y devuelve filas (arreglos de celdas). Detecta el separador: ; , tabulación o |. */
function parsearCSV(contenido) {
  const t = String(contenido).replace(/^﻿/, '');
  const muestra = t.split(/\r?\n/).filter(l => l.trim()).slice(0, 20);
  const cuenta = (linea, d) => { let n = 0, q = false; for (const c of linea) { if (c === '"') q = !q; else if (c === d && !q) n++; } return n; };
  let sep = ';', max = 0;
  for (const d of [';', ',', '\t', '|']) {
    const n = muestra.reduce((s, l) => s + cuenta(l, d), 0);
    if (n > max) { max = n; sep = d; }
  }
  const filas = []; let fila = [], campo = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') { if (t[i + 1] === '"') { campo += '"'; i++; } else q = false; }
      else campo += c;
    } else if (c === '"' && campo === '') q = true;
    else if (c === sep) { fila.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      fila.push(campo); filas.push(fila); fila = []; campo = '';
    } else campo += c;
  }
  if (campo !== '' || fila.length) { fila.push(campo); filas.push(fila); }
  return filas;
}

// ------------------------------------------------------------------ números
function limpiarNumero(s) {
  return String(s).replace(/ /g, ' ')
    .replace(/US\s?\$|U\$S|USD|CLP|EUR|€|\$|\bUF\b|c\/u/gi, '')
    .replace(/\s+/g, '');
}

/**
 * Convierte un texto en número (las mismas reglas del comparador de cotizaciones):
 * 1. Se quitan $, CLP, UF, «c/u» y espacios.
 * 2. Si hay punto y coma, el que va al final separa decimales: 1.234,5 → 1234,5 · 1,234.50 → 1234,5.
 * 3. Si el mismo signo se repite (1.234.567 o 1,234,567), separa miles.
 * 4. Un solo signo seguido de 3 dígitos (1.200 o 1,200) es ambiguo: se resuelve con el formato de la
 *    columna ('cl': el punto separa miles; 'us': la coma separa miles). Si no, es decimal.
 * 5. Sin signos: entero. Paréntesis o guion adelante: negativo.
 */
function parsearNumero(v, formato) {
  if (v === null || v === undefined || typeof v === 'boolean' || esFecha(v)) return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  let s = limpiarNumero(v);
  if (!s) return null;
  let negativo = false;
  if (/^\(.*\)$/.test(s)) { negativo = true; s = s.slice(1, -1); }
  if (s[0] === '-' || s[0] === '−') { negativo = !negativo; s = s.slice(1); }
  else if (s[0] === '+') s = s.slice(1);
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null;
  const puntos = (s.match(/\./g) || []).length;
  const comas = (s.match(/,/g) || []).length;
  let n;
  if (puntos && comas) {
    const dec = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',';
    if ((dec === '.' ? puntos : comas) > 1) return null;
    n = Number(s.split(dec === '.' ? ',' : '.').join('').replace(dec, '.'));
  } else if (puntos || comas) {
    const sep = puntos ? '.' : ',';
    const partes = s.split(sep);
    const gruposDeMil = partes[0].length >= 1 && partes[0].length <= 3 && partes.slice(1).every(p => p.length === 3);
    if (partes.length > 2) {
      if (!gruposDeMil) return null;
      n = Number(partes.join(''));
    } else {
      const sepDeMil = formato === 'us' ? ',' : '.';
      n = gruposDeMil && sep === sepDeMil ? Number(partes.join('')) : Number(partes[0] + '.' + partes[1]);
    }
  } else n = Number(s);
  if (!isFinite(n)) return null;
  return negativo ? -n : n;
}

/** Un número al comienzo de un texto: «5 días» → 5, «12 cajas» → 12. */
function numeroAlComienzo(v, formato) {
  const n = parsearNumero(v, formato);
  if (n !== null || typeof v !== 'string') return n;
  const m = v.trim().match(/^[-+]?[\d.,]+/);
  return m ? parsearNumero(m[0], formato) : null;
}

/** «1.200» o «1,200»: un solo signo y 3 dígitos después. Sin más pistas, no se sabe si es mil o decimal. */
function esAmbiguo(v) {
  if (typeof v !== 'string') return false;
  return /^[-+(]?\d{1,3}[.,]\d{3}\)?$/.test(limpiarNumero(v));
}

/** Mira varios valores y decide el formato: 'cl' (1.234,5), 'us' (1,234.5) o null si no hay cómo saber. */
function detectarFormatoNumeros(valores) {
  let cl = 0, us = 0;
  for (const v of valores) {
    if (typeof v !== 'string') continue;
    const s = limpiarNumero(v).replace(/^[-+(]+|\)$/g, '');
    if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) continue;
    const p = s.lastIndexOf('.'), c = s.lastIndexOf(',');
    if (p >= 0 && c >= 0) { if (p > c) us++; else cl++; continue; }
    if ((s.match(/\./g) || []).length > 1) { cl++; continue; }
    if ((s.match(/,/g) || []).length > 1) { us++; continue; }
    if (/,(\d{1,2}|\d{4,})$/.test(s)) cl++;
    else if (/\.(\d{1,2}|\d{4,})$/.test(s)) us++;
  }
  if (cl === us) return null;
  return cl > us ? 'cl' : 'us';
}

/** 1234.5 → «1.234,5». Sin Intl, para que dé lo mismo en el navegador, en Node y en Google Sheets. */
function formatoNumero(n, decimales) {
  if (n === null || n === undefined || !isFinite(n)) return '—';
  const dec = decimales === undefined ? 2 : decimales;
  const partes = (Math.round(Math.abs(n) * Math.pow(10, dec)) / Math.pow(10, dec)).toFixed(dec).split('.');
  const entero = partes[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const fraccion = (partes[1] || '').replace(/0+$/, '');
  const signo = n < 0 && (entero !== '0' || fraccion) ? '-' : '';
  return signo + entero + (fraccion ? ',' + fraccion : '');
}
/** Redondea hacia arriba sin que 10,000000001 pase a 11. */
const haciaArriba = x => Math.ceil(Math.round(x * 1e6) / 1e6);

// ------------------------------------------------------------------ fechas (como número de día, sin horas ni zona horaria)
const MS_DIA = 86400000;
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MESES_TEXTO = { ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12 };
/** Día (número de días desde el 1-1-1970) de una fecha del calendario. */
const diaDe = (a, m, d) => Math.round(Date.UTC(a, m - 1, d) / MS_DIA);
const diaDesdeFecha = f => diaDe(f.getFullYear(), f.getMonth() + 1, f.getDate());
function partesDia(dia) { const f = new Date(dia * MS_DIA); return { a: f.getUTCFullYear(), m: f.getUTCMonth() + 1, d: f.getUTCDate() }; }
const dos = n => (n < 10 ? '0' : '') + n;
/** 9 dic 2026 */
function fechaTexto(dia) { if (dia === null || dia === undefined) return '—'; const p = partesDia(dia); return `${p.d} ${MESES[p.m - 1]} ${p.a}`; }
/** 09-12-2026 */
function fechaCorta(dia) { if (dia === null || dia === undefined) return ''; const p = partesDia(dia); return `${dos(p.d)}-${dos(p.m)}-${p.a}`; }
/** «19 y el 25 nov 2026», «28 nov y el 4 dic 2026» (para decir «entre el …») */
function rangoTexto(desde, hasta) {
  const a = partesDia(desde), b = partesDia(hasta);
  if (a.a !== b.a) return `${fechaTexto(desde)} y el ${fechaTexto(hasta)}`;
  if (a.m !== b.m) return `${a.d} ${MESES[a.m - 1]} y el ${fechaTexto(hasta)}`;
  return `${a.d} y el ${fechaTexto(hasta)}`;
}
/** 2026-12-09 (para un campo de fecha del navegador) */
function fechaISO(dia) { if (dia === null || dia === undefined) return ''; const p = partesDia(dia); return `${p.a}-${dos(p.m)}-${dos(p.d)}`; }
function fechaValida(a, m, d) {
  if (!(a >= 1900 && a <= 2200 && m >= 1 && m <= 12 && d >= 1)) return false;
  return d <= new Date(Date.UTC(a, m, 0)).getUTCDate();
}

/**
 * Lee una fecha y devuelve el día (número entero), o null.
 * Acepta: 09-12-2026, 9/12/26, 2026-12-09, 9 dic 2026, 9-dic-2026, una fecha de Excel (número de serie)
 * y un objeto Date. formato: 'dmy' (día/mes, el de Chile) o 'mdy' (mes/día). Lo que venga después (la hora) se ignora.
 */
function parsearFecha(v, formato) {
  if (vacio(v)) return null;
  if (esFecha(v)) return diaDesdeFecha(v);
  if (typeof v === 'number') return v >= 20000 && v <= 80000 ? Math.floor(v) - 25569 : null;   // serie de Excel: días desde 30-12-1899
  const s = String(v).trim().toLowerCase();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?![\d])/);
  if (m) return fechaValida(+m[1], +m[2], +m[3]) ? diaDe(+m[1], +m[2], +m[3]) : null;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?![\d])/);
  if (m) {
    const a = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    const [d, mes] = formato === 'mdy' ? [+m[2], +m[1]] : [+m[1], +m[2]];
    return fechaValida(a, mes, d) ? diaDe(a, mes, d) : null;
  }
  m = sinTildes(s).match(/^(\d{1,2})(?:[-/. ]+de)?[-/. ]+([a-z]{3})[a-z]*\.?(?:[-/. ]+de)?[-/. ]+(\d{2}|\d{4})(?![\d])/);
  if (m && MESES_TEXTO[m[2]]) {
    const a = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return fechaValida(a, MESES_TEXTO[m[2]], +m[1]) ? diaDe(a, MESES_TEXTO[m[2]], +m[1]) : null;
  }
  if (/^\d+([.,]\d+)?$/.test(s)) return parsearFecha(Number(s.replace(',', '.')), formato);
  return null;
}

/** Decide si las fechas de una columna van día/mes ('dmy') o mes/día ('mdy'). supuesto: no había cómo saber. */
function detectarFormatoFecha(valores) {
  let dmy = 0, mdy = 0, ambiguas = 0;
  for (const v of valores) {
    if (typeof v !== 'string') continue;
    const m = v.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})/);
    if (!m) continue;
    if (+m[1] > 12 && +m[2] <= 12) dmy++;
    else if (+m[2] > 12 && +m[1] <= 12) mdy++;
    else if (+m[1] !== +m[2]) ambiguas++;
  }
  if (mdy > dmy) return { formato: 'mdy', supuesto: false };
  return { formato: 'dmy', supuesto: dmy === 0 && ambiguas > 0 };
}

// ------------------------------------------------------------------ unidades
const UNIDADES = {
  u: 'unidad', un: 'unidad', und: 'unidad', unid: 'unidad', uni: 'unidad', unidad: 'unidad', unidades: 'unidad',
  'c u': 'unidad', cu: 'unidad', pza: 'unidad', pieza: 'unidad', piezas: 'unidad', ea: 'unidad', each: 'unidad',
  caja: 'caja', cajas: 'caja', cj: 'caja', cja: 'caja', cjs: 'caja',
  paquete: 'paquete', paquetes: 'paquete', paq: 'paquete', pqte: 'paquete', pack: 'paquete',
  bolsa: 'bolsa', bolsas: 'bolsa', rollo: 'rollo', rollos: 'rollo', rl: 'rollo', resma: 'resma', resmas: 'resma',
  bidon: 'bidón', bidones: 'bidón', kg: 'kg', kilo: 'kg', kilos: 'kg', kgs: 'kg',
  l: 'litro', lt: 'litro', lts: 'litro', litro: 'litro', litros: 'litro', m: 'metro', mt: 'metro', mts: 'metro', metro: 'metro', metros: 'metro',
  par: 'par', pares: 'par'
};
const RE_ENVASE = /^(caja|cajas|cj|cja|cjs|pack|paquete|paquetes|paq|pqte|bolsa|bolsas|display|blister|manga)( de| x| con)? (\d+)( [a-z]+)?$/;

/** «UN», «c/u» y «unidad» son lo mismo; «caja x 12» y «caja de 12» también. factor: unidades por envase, si se sabe. */
function normalizarUnidad(s) {
  const t = normalizarTexto(s);
  if (!t) return { clave: '', base: '', factor: null };
  const m = t.match(RE_ENVASE);
  if (m) { const base = UNIDADES[m[1]] || m[1]; return { clave: `${base} de ${+m[3]}`, base, factor: +m[3] }; }
  const clave = UNIDADES[t] || t;
  return { clave, base: clave, factor: clave === 'unidad' ? 1 : null };
}

/**
 * Pasa una cantidad de la unidad de la salida a la del inventario.
 * como: 'igual' (misma unidad, o una no dice), 'convertida' (por ejemplo, unidades a cajas de 12) o 'distinta' (no se puede).
 */
function convertirUnidad(cantidad, unidadSalida, unidadInventario) {
  const s = normalizarUnidad(unidadSalida), i = normalizarUnidad(unidadInventario);
  if (!s.clave || !i.clave || s.clave === i.clave) return { cantidad, como: 'igual', factor: 1 };
  if (s.base === i.base && (!s.factor || !i.factor)) return { cantidad, como: 'igual', factor: 1 };   // «caja» y «caja de 12»
  if (s.factor && i.factor) return { cantidad: cantidad * s.factor / i.factor, como: 'convertida', factor: s.factor / i.factor };
  return { cantidad: null, como: 'distinta', factor: null };
}

// ------------------------------------------------------------------ columnas
/** Qué campos parece ser un encabezado, con un puntaje (más alto = más seguro). tipo: 'inventario' o 'salidas'. */
function puntajeEncabezado(h, tipo) {
  const t = normalizarTexto(h);
  const p = {};
  if (!t) return p;
  const pal = t.split(' ');
  const tiene = (...ws) => ws.some(w => pal.includes(w));
  const esMinimo = tiene('minimo', 'minima', 'min', 'reorden', 'critico') || /punto( de)? (pedido|reorden|reposicion)/.test(t) ||
    (tiene('seguridad') && tiene('stock'));
  if (tiene('fecha', 'date', 'fec') || t === 'dia') p.fecha = 3;
  if (tiene('proveedor', 'proveedores', 'vendor', 'supplier', 'distribuidor')) p.proveedor = 3;
  if (tiene('codigo', 'cod', 'sku', 'ref', 'referencia', 'code') || t === 'id') p.codigo = 3;
  if (tiene('producto', 'productos', 'descripcion', 'detalle', 'glosa', 'articulo', 'nombre', 'material', 'insumo', 'description')) p.producto = 3;
  else if (tiene('item', 'items')) p.producto = 1;
  if (esMinimo) p.minimo = 4;
  else if (tiene('plazo', 'lead', 'reposicion', 'demora', 'entrega')) p.plazo = 3;
  else if (tiene('stock', 'existencia', 'existencias', 'saldo', 'disponible', 'inventario', 'fisico')) p.stock = 3;
  if (!esMinimo && !p.plazo && tiene('cantidad', 'cant', 'cantidades', 'qty', 'quantity', 'unidades')) {
    p.cantidad = 3;
    if (!p.stock) p.stock = 2;
  }
  if (!p.fecha && !p.cantidad && tiene('salida', 'salidas', 'despacho', 'despachado', 'despachados', 'despachada', 'despachadas',
    'vendido', 'vendidos', 'vendida', 'vendidas', 'venta', 'ventas', 'consumo', 'retiro', 'retirado', 'retirados')) p.cantidad = 2;
  if (!p.cantidad && !p.stock && !p.minimo && !p.plazo &&
      (tiene('unidad', 'um', 'uom', 'unit', 'formato', 'presentacion', 'envase', 'medida') || t === 'u m' || t === 'unid' || t === 'u')) p.unidad = 3;
  const r = {};
  CAMPOS[tipo].forEach(c => { if (p[c]) r[c] = p[c]; });
  return r;
}

/** La primera fila (de las 30 primeras) con al menos 3 encabezados conocidos; si no, la que más tiene (mínimo 2). */
function detectarFilaEncabezado(filas, tipo) {
  let mejor = -1, max = 0;
  for (let i = 0; i < Math.min(filas.length, 30); i++) {
    const campos = new Set();
    (filas[i] || []).forEach(c => Object.keys(puntajeEncabezado(c, tipo)).forEach(k => campos.add(k)));
    if (campos.size >= 3) return i;
    if (campos.size > max) { max = campos.size; mejor = i; }
  }
  if (max >= 2) return mejor;
  const primera = filas.findIndex(f => (f || []).filter(v => !vacio(v)).length >= 2);
  return primera < 0 ? 0 : primera;
}

/** Asigna cada campo a una columna (índice, o -1 si no está). Una columna no se usa para dos campos. */
function detectarColumnas(encabezados, filasDeDatos, tipo) {
  const candidatos = [];
  encabezados.forEach((h, j) => {
    Object.entries(puntajeEncabezado(h, tipo)).forEach(([campo, puntos]) => candidatos.push({ campo, j, puntos }));
  });
  candidatos.sort((a, b) => b.puntos - a.puntos || a.j - b.j);
  const mapeo = {}; CAMPOS[tipo].forEach(c => { mapeo[c] = -1; });
  const usadas = new Set();
  const conLetras = j => {
    const vals = (filasDeDatos || []).slice(0, 200).map(f => f && f[j]).filter(v => !vacio(v));
    return !vals.length || vals.filter(v => /[a-záéíóúñ]/i.test(String(v))).length >= vals.length * 0.5;
  };
  for (const { campo, j } of candidatos) {
    if (mapeo[campo] >= 0 || usadas.has(j)) continue;
    if (campo === 'producto' && !conLetras(j)) continue;   // un «Ítem» que solo numera las líneas no es el producto
    mapeo[campo] = j; usadas.add(j);
  }
  return mapeo;
}

/** ¿Es el inventario o las salidas? Primero por las columnas; si no queda claro, por el nombre del archivo. */
function detectarTipo(filas, nombreArchivo) {
  const columnas = tipo => {
    const f = detectarFilaEncabezado(filas, tipo);
    const enc = (filas[f] || []).map(texto);
    return { mapeo: detectarColumnas(enc, filas.slice(f + 1, f + 50), tipo), enc };
  };
  const s = columnas('salidas'), i = columnas('inventario');
  const stockExplicito = i.enc.some(h => puntajeEncabezado(h, 'inventario').stock === 3 || puntajeEncabezado(h, 'inventario').minimo);
  const pareceSalidas = s.mapeo.fecha >= 0 && s.mapeo.cantidad >= 0;
  if (pareceSalidas && !stockExplicito) return 'salidas';
  if (!pareceSalidas && stockExplicito) return 'inventario';
  const n = normalizarTexto(nombreArchivo || '');
  if (/\b(salidas?|ventas?|movimientos?|consumos?|despachos?|retiros?)\b/.test(n)) return 'salidas';   // ojo: «inventario» contiene «venta»
  if (/\b(inventarios?|stock|existencias?|bodega)\b/.test(n)) return 'inventario';
  return pareceSalidas ? 'salidas' : 'inventario';
}

// ------------------------------------------------------------------ leer una tabla
const RE_FILA_TOTAL = /^(sub ?total(es)?|total(es)?|total .*)$/;

/**
 * Lee las filas del inventario o de las salidas.
 * opciones: { filaEncabezado, mapeo: {campo: índice}, formato: 'auto'|'cl'|'us', formatoFecha: 'auto'|'dmy'|'mdy' }
 */
function leerTabla(filasOriginales, tipo, opciones) {
  opciones = opciones || {};
  const filas = (filasOriginales || []).map(f => Array.isArray(f) ? f : []);
  const filaEncabezado = Number.isInteger(opciones.filaEncabezado) && opciones.filaEncabezado >= 0 && opciones.filaEncabezado < filas.length
    ? opciones.filaEncabezado : detectarFilaEncabezado(filas, tipo);
  const datos = filas.slice(filaEncabezado + 1);
  const ancho = filas.slice(filaEncabezado).reduce((m, f) => Math.max(m, f.length), 0);
  const encabezados = Array.from({ length: ancho }, (_, j) => texto((filas[filaEncabezado] || [])[j]));
  const mapeo = Object.assign(detectarColumnas(encabezados, datos, tipo), opciones.mapeo || {});
  const col = (fila, campo) => mapeo[campo] >= 0 ? fila[mapeo[campo]] : null;
  const valoresDe = campo => mapeo[campo] >= 0 ? datos.map(f => f[mapeo[campo]]) : [];

  // formato de números por columna; si la columna no da pistas, el del archivo; si tampoco, el chileno
  const numericos = tipo === 'salidas' ? ['cantidad'] : ['stock', 'minimo', 'plazo'];
  const delArchivo = detectarFormatoNumeros([].concat(...numericos.map(valoresDe)));
  const formatos = {}, formatoSupuesto = {};
  numericos.forEach(campo => {
    if (opciones.formato === 'cl' || opciones.formato === 'us') { formatos[campo] = opciones.formato; return; }
    const f = detectarFormatoNumeros(valoresDe(campo)) || delArchivo;
    formatos[campo] = f || 'cl';
    formatoSupuesto[campo] = !f && valoresDe(campo).some(esAmbiguo);
  });
  let formatoFecha = null, fechaSupuesta = false;
  if (tipo === 'salidas') {
    if (opciones.formatoFecha === 'dmy' || opciones.formatoFecha === 'mdy') formatoFecha = opciones.formatoFecha;
    else { const d = detectarFormatoFecha(valoresDe('fecha')); formatoFecha = d.formato; fechaSupuesta = d.supuesto; }
  }

  const items = [], ignoradas = [];
  datos.forEach((fila, k) => {
    const nFila = filaEncabezado + 2 + k;            // número de fila como lo ve Excel
    if (fila.every(vacio)) return;
    const codigo = texto(col(fila, 'codigo')), producto = texto(col(fila, 'producto'));
    const todo = fila.map(texto).filter(Boolean).join(' ');
    const esTotal = (producto || codigo) ? RE_FILA_TOTAL.test(normalizarTexto(producto || codigo))
      : fila.some(v => !vacio(v) && RE_FILA_TOTAL.test(normalizarTexto(v)));
    if (esTotal) { ignoradas.push({ fila: nFila, motivo: 'total', texto: todo }); return; }
    if (!codigo && !producto) { ignoradas.push({ fila: nFila, motivo: 'sin producto', texto: todo }); return; }
    const unidad = texto(col(fila, 'unidad'));
    if (tipo === 'inventario') {
      items.push({
        fila: nFila, codigo, producto, unidad,
        proveedor: texto(col(fila, 'proveedor')),
        stock: numeroAlComienzo(col(fila, 'stock'), formatos.stock),
        stockTexto: texto(col(fila, 'stock')),
        minimo: numeroAlComienzo(col(fila, 'minimo'), formatos.minimo),
        plazo: numeroAlComienzo(col(fila, 'plazo'), formatos.plazo),
        plazoTexto: texto(col(fila, 'plazo'))
      });
      return;
    }
    const fecha = parsearFecha(col(fila, 'fecha'), formatoFecha);
    const cantidad = numeroAlComienzo(col(fila, 'cantidad'), formatos.cantidad);
    if (fecha === null) { ignoradas.push({ fila: nFila, motivo: 'fecha', texto: todo }); return; }
    if (cantidad === null) { ignoradas.push({ fila: nFila, motivo: 'cantidad', texto: todo }); return; }
    items.push({ fila: nFila, fecha, codigo, producto, cantidad, unidad });
  });

  const obligatorios = tipo === 'salidas' ? ['fecha', 'cantidad'] : ['stock'];
  const faltan = obligatorios.filter(c => !(mapeo[c] >= 0));
  if (!(mapeo.codigo >= 0) && !(mapeo.producto >= 0)) faltan.push('producto');
  return { tipo, filaEncabezado, encabezados, mapeo, formatos, formatoSupuesto, formatoFecha, fechaSupuesta, items, ignoradas, faltan };
}

// ------------------------------------------------------------------ el cálculo
const numeroO = (v, porDefecto, minimo) => {
  const n = typeof v === 'number' ? v : parsearNumero(v);
  return n === null || !isFinite(n) || n < minimo ? porDefecto : n;
};

/**
 * Calcula el semáforo de cada producto, el pedido sugerido y los avisos.
 * inventario: lo que devuelve leerTabla(…, 'inventario'). salidas: leerTabla(…, 'salidas') o null.
 * opciones: {
 *   consumo: 'mayor' (el mayor entre 30 y 90 días, por defecto) | '30' | '90',
 *   diasSeguridad: 7, diasCubrir: 30, plazoDefecto: 7,
 *   corte: día con que se calcula (por defecto, la última fecha de las salidas),
 *   hoy: día de hoy (se usa como corte solo si no hay salidas)
 * }
 * Reglas (con c = consumo diario):
 *   consumo de 30 días = lo que salió del día corte-29 al corte, ÷ 30 · de 90 días = del corte-89 al corte, ÷ 90
 *   (si las salidas cubren menos días, se divide por los días que cubren, y se avisa)
 *   cobertura = stock ÷ c · punto de pedido = c × plazo + días de seguridad × c · sugerido = c × días a cubrir − stock
 *   Pedir ya: cobertura < plazo · Pedir pronto: stock ≤ punto de pedido (o ≤ el mínimo de la planilla) · OK: lo demás
 *   Sin movimiento: no salió en los últimos 90 días. Stock negativo: se calcula como 0.
 */
function calcular(inventario, salidas, opciones) {
  opciones = opciones || {};
  const seg = numeroO(opciones.diasSeguridad, DIAS_SEGURIDAD, 0);
  const cubrir = numeroO(opciones.diasCubrir, DIAS_A_CUBRIR, 1);
  const plazoDef = numeroO(opciones.plazoDefecto, PLAZO_POR_DEFECTO, 0);
  const modo = ['30', '90', 'mayor'].indexOf(String(opciones.consumo)) >= 0 ? String(opciones.consumo) : 'mayor';
  const avisos = [];
  const aviso = (tipo, nivel, txt) => avisos.push({ tipo, nivel, texto: txt });

  // productos del inventario (un código repetido: uso la primera fila)
  const productos = [], porCodigo = new Map(), porNombre = new Map(), duplicados = [];
  ((inventario && inventario.items) || []).forEach(it => {
    const cc = claveCodigo(it.codigo), nn = normalizarTexto(it.producto);
    const clave = cc || 'n:' + nn;
    const previo = cc ? porCodigo.get(cc) : (nn ? porNombre.get(nn) : null);
    if (previo && (cc || !previo.codigo)) { duplicados.push({ fila: it.fila, de: previo, clave }); return; }
    const p = {
      fila: it.fila, codigo: it.codigo, producto: it.producto || it.codigo, unidad: it.unidad, proveedor: it.proveedor,
      stock: it.stock, minimo: it.minimo,
      plazo: it.plazo !== null && it.plazo >= 0 ? it.plazo : plazoDef,
      plazoSupuesto: !(it.plazo !== null && it.plazo >= 0),
      movs: [], convertidas: [], fueraPorUnidad: [], otrosCodigos: [], avisos: [], duplicadas: []
    };
    if (cc) porCodigo.set(cc, p);
    if (nn && !porNombre.has(nn)) porNombre.set(nn, p);
    productos.push(p);
  });
  duplicados.forEach(d => d.de.duplicadas.push(d.fila));

  // salidas: fecha de corte, período y a qué producto va cada una
  const movs = (salidas && salidas.items) || [];
  const haySalidas = movs.length > 0;
  const ultima = haySalidas ? movs.reduce((m, x) => Math.max(m, x.fecha), -Infinity) : null;
  const corte = Number.isInteger(opciones.corte) ? opciones.corte
    : ultima !== null ? ultima : Number.isInteger(opciones.hoy) ? opciones.hoy : null;
  const usadas = haySalidas ? movs.filter(m => m.fecha <= corte) : [];
  const futuras = haySalidas ? movs.filter(m => m.fecha > corte) : [];
  const primera = usadas.length ? usadas.reduce((m, x) => Math.min(m, x.fecha), Infinity) : null;
  const diasPeriodo = primera === null ? 0 : Math.min(90, corte - primera + 1);
  const dias30 = Math.min(30, diasPeriodo), dias90 = diasPeriodo;
  const inicio30 = corte - dias30 + 1, inicio90 = corte - dias90 + 1;
  const antiguas = usadas.filter(m => m.fecha < corte - 89);
  const huerfanos = new Map();
  usadas.forEach(m => {
    if (m.fecha < inicio90) return;
    const cc = claveCodigo(m.codigo), nn = normalizarTexto(m.producto);
    let p = cc ? porCodigo.get(cc) : null;
    if (!p && nn) p = porNombre.get(nn) || null;
    if (!p) {
      const k = cc || 'n:' + nn;
      const h = huerfanos.get(k) || { codigo: m.codigo, producto: m.producto, filas: 0, cantidad: 0, unidad: m.unidad };
      h.filas++; h.cantidad += m.cantidad; huerfanos.set(k, h);
      return;
    }
    if (cc && p.codigo && claveCodigo(p.codigo) !== cc && p.otrosCodigos.indexOf(m.codigo) < 0) p.otrosCodigos.push(m.codigo);
    const conv = convertirUnidad(m.cantidad, m.unidad, p.unidad);
    if (conv.como === 'distinta') { p.fueraPorUnidad.push(m); return; }
    if (conv.como === 'convertida') p.convertidas.push({ unidad: m.unidad, factor: conv.factor });
    p.movs.push({ dia: m.fecha, cantidad: conv.cantidad });
  });

  // cada producto
  const suma = (xs, desde, hasta) => xs.reduce((s, m) => s + (m.dia >= desde && m.dia <= hasta ? m.cantidad : 0), 0);
  productos.forEach(p => {
    const nota = (tipo, txt) => p.avisos.push({ tipo, texto: txt });
    p.stockCalculo = p.stock === null ? null : Math.max(0, p.stock);
    p.salidas30 = suma(p.movs, inicio30, corte);
    p.salidas90 = suma(p.movs, inicio90, corte);
    p.consumo30 = dias30 ? p.salidas30 / dias30 : 0;
    p.consumo90 = dias90 ? p.salidas90 / dias90 : 0;
    p.ventana = modo === '30' ? 30 : modo === '90' ? 90 : (p.consumo30 > p.consumo90 ? 30 : 90);
    p.consumo = haySalidas ? Math.max(0, p.ventana === 30 ? p.consumo30 : p.consumo90) : null;
    p.cobertura = null; p.puntoPedido = null; p.sugerido = null; p.seAcaba = null; p.pico = null;
    p.bajoMinimo = p.minimo !== null && p.stock !== null && p.stock <= p.minimo;

    if (p.stock !== null && p.stock < 0) nota('negativo', `está en ${formatoNumero(p.stock)}. Lo calculo como 0: revisa el conteo.`);
    if (p.duplicadas.length) nota('duplicado', `el código se repite en ${p.duplicadas.length === 1 ? 'la fila' : 'las filas'} ${lista(p.duplicadas.map(String))} del inventario: uso solo esta fila (la ${p.fila}).`);
    if (p.convertidas.length) {
      const f = p.convertidas[0].factor;
      nota('unidad', `${plural(p.convertidas.length, 'salida venía', 'salidas venían')} por ${p.convertidas[0].unidad}: las pasé a ${p.unidad} (${f < 1 ? '÷ ' + formatoNumero(1 / f) : '× ' + formatoNumero(f)}).`);
    }
    if (p.fueraPorUnidad.length) nota('unidad', `${plural(p.fueraPorUnidad.length, 'salida viene', 'salidas vienen')} por ${p.fueraPorUnidad[0].unidad} y el inventario va por ${p.unidad}: no sé cuántas ${p.unidad} son, así que no las cuento.`);
    if (p.otrosCodigos.length) nota('nombre', `hay salidas con otro código (${lista(p.otrosCodigos)}) y el mismo nombre: las junté por el nombre.`);

    if (p.stock === null) {
      p.estado = 'sindatos';
      nota('sinstock', 'la planilla no trae el stock de este producto: no lo calculo.');
    } else if (!haySalidas) {
      if (p.minimo !== null) { p.estado = p.bajoMinimo ? 'pronto' : 'ok'; if (p.bajoMinimo) nota('minimo', `bajo tu mínimo (${formatoNumero(p.minimo)}).`); }
      else p.estado = 'sindatos';
    } else if (p.salidas90 <= 0) {
      p.estado = 'sinmov';
      if (p.bajoMinimo) nota('minimo', `está bajo tu mínimo (${formatoNumero(p.minimo)}), pero no ha salido en ${dias90} días: revisa si lo sigues necesitando.`);
    } else if (p.consumo <= 0) {
      p.estado = p.bajoMinimo ? 'pronto' : 'ok';
      nota('consumo', `sin salidas en los últimos ${p.ventana === 30 ? dias30 : dias90} días.`);
      if (p.bajoMinimo) nota('minimo', `bajo tu mínimo (${formatoNumero(p.minimo)}).`);
    } else {
      const c = p.consumo;
      p.cobertura = p.stockCalculo / c;
      p.puntoPedido = c * p.plazo + seg * c;
      if (p.cobertura < p.plazo) p.estado = 'ya';
      else if (p.stockCalculo <= p.puntoPedido) p.estado = 'pronto';
      else if (p.bajoMinimo) p.estado = 'pronto';
      else p.estado = 'ok';
      if (p.bajoMinimo && p.estado === 'pronto' && p.stockCalculo > p.puntoPedido) nota('minimo', `bajo tu mínimo (${formatoNumero(p.minimo)}), aunque el consumo diría que alcanza.`);
      p.seAcaba = corte === null ? null : p.stockCalculo <= 0 ? corte : corte + Math.floor(p.cobertura + 1e-9);
      if (p.estado === 'ya' || p.estado === 'pronto') {
        p.sugerido = Math.max(0, haciaArriba(c * cubrir - p.stockCalculo));
        if (p.sugerido === 0) nota('cubrir', `con ${formatoNumero(cubrir)} días a cubrir no hace falta pedir más de lo que tienes: sube «Pedir para cubrir».`);
      }
    }

    // pico: una sola semana se lleva buena parte de lo que salió (semanas de 7 días contadas hacia atrás desde el corte)
    if (haySalidas && p.salidas90 > 0 && dias90 >= 14) {
      const nBloques = Math.ceil(dias90 / 7);
      const bloques = Array.from({ length: nBloques }, () => 0);
      p.movs.forEach(m => { if (m.dia >= inicio90 && m.dia <= corte) bloques[Math.floor((corte - m.dia) / 7)] += m.cantidad; });
      const max = Math.max.apply(null, bloques), iMax = bloques.indexOf(max);
      const semanas = bloques.filter(x => x > 0).length;
      const otras = (p.salidas90 - max) / (nBloques - 1);
      if (semanas >= SEMANAS_PICO && max >= UMBRAL_PICO * p.salidas90 && max >= VECES_PICO * otras) {
        const hasta = corte - 7 * iMax, desde = Math.max(hasta - 6, inicio90);
        const inicioV = p.ventana === 30 ? inicio30 : inicio90, diasV = p.ventana === 30 ? dias30 : dias90;
        const desdeV = Math.max(desde, inicioV), diasDentro = hasta - desdeV + 1;
        const dentro = diasDentro > 0 ? suma(p.movs, desdeV, hasta) : 0;
        p.pico = { desde, hasta, cantidad: max, porcentaje: max / p.salidas90, afecta: dentro > 0 && diasV > diasDentro, consumoSinPico: null, coberturaSinPico: null, estadoSinPico: null };
        if (p.pico.afecta) {
          const c2 = Math.max(0, ((p.ventana === 30 ? p.salidas30 : p.salidas90) - dentro) / (diasV - diasDentro));
          p.pico.consumoSinPico = c2;
          if (c2 > 0 && p.stockCalculo !== null) {
            p.pico.coberturaSinPico = p.stockCalculo / c2;
            p.pico.estadoSinPico = p.pico.coberturaSinPico < p.plazo ? 'ya'
              : p.stockCalculo <= c2 * (p.plazo + seg) || p.bajoMinimo ? 'pronto' : 'ok';
          }
          const sin = c2 > 0
            ? `sin esa semana sería ${formatoNumero(c2)} al día (en vez de ${formatoNumero(p.consumo)})${p.pico.coberturaSinPico !== null ? ` y te alcanzaría para ${formatoNumero(Math.floor(p.pico.coberturaSinPico + 1e-9), 0)} días (${ESTADOS[p.pico.estadoSinPico]})` : ''}`
            : 'sin esa semana no habría salidas';
          nota('pico', `entre el ${rangoTexto(desde, hasta)} salió ${formatoNumero(max)} (${formatoNumero(Math.round(p.pico.porcentaje * 100), 0)} % de lo de ${dias90} días). Si fue algo puntual, el consumo está inflado: ${sin}.`);
        }
      }
    }
    if (p.plazoSupuesto && haySalidas && p.estado !== 'sinmov' && p.estado !== 'sindatos') nota('plazo', `la planilla no trae el plazo de reposición: uso ${formatoNumero(plazoDef)} días.`);
    p.margen = p.cobertura === null ? null : p.cobertura - p.plazo;
  });

  // orden por urgencia: estado; dentro de cada uno, lo que tiene menos días de margen sobre el plazo
  productos.sort((a, b) => ORDEN_ESTADO[a.estado] - ORDEN_ESTADO[b.estado] ||
    (a.margen === null ? Infinity : a.margen) - (b.margen === null ? Infinity : b.margen) ||
    a.producto.localeCompare(b.producto, 'es'));
  const resumen = { ya: 0, pronto: 0, ok: 0, sinmov: 0, sindatos: 0 };
  productos.forEach(p => { resumen[p.estado]++; });

  // pedido sugerido, por proveedor
  const grupos = new Map();
  productos.filter(p => p.estado === 'ya' || p.estado === 'pronto').forEach(p => {
    const k = p.proveedor || '';
    if (!grupos.has(k)) grupos.set(k, { proveedor: p.proveedor || '', nombre: p.proveedor || 'Sin proveedor en la planilla', items: [] });
    grupos.get(k).items.push(p);
  });
  const pedido = [...grupos.values()].sort((a, b) => (a.proveedor ? 0 : 1) - (b.proveedor ? 0 : 1) || a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));

  // avisos generales: nunca en silencio
  const nombres = ps => ps.map(p => `«${p.producto}»`);
  if (inventario && inventario.faltan && inventario.faltan.length) aviso('columnas', 'alta', `En el inventario no encontré la columna de ${lista(inventario.faltan.map(k => NOMBRE_CAMPO[k].toLowerCase()))}: elígela en la lista.`);
  if (salidas && salidas.faltan && salidas.faltan.length) aviso('columnas', 'alta', `En las salidas no encontré la columna de ${lista(salidas.faltan.map(k => NOMBRE_CAMPO[k].toLowerCase()))}: elígela en la lista.`);
  if (!salidas) aviso('sinSalidas', 'media', 'No cargaste las salidas (o ventas): sin ellas no sé cuánto se consume. Por ahora solo comparo el stock con el mínimo de tu planilla.');
  else if (!haySalidas) aviso('sinSalidas', 'alta', 'En las salidas no encontré filas con fecha y cantidad que pueda leer. Revisa las columnas: por ahora solo comparo el stock con el mínimo de tu planilla.');
  const negativos = productos.filter(p => p.stock !== null && p.stock < 0);
  if (negativos.length) aviso('negativo', 'alta', `Stock negativo en ${plural(negativos.length, 'producto', 'productos')}: ${lista(negativos.map(p => `«${p.producto}» (${formatoNumero(p.stock)})`))}. Suele ser una salida anotada antes que la entrada. Lo calculo como 0: revisa el conteo.`);
  const sinStock = productos.filter(p => p.stock === null);
  if (sinStock.length) aviso('sinstock', 'alta', `${plural(sinStock.length, 'producto no trae', 'productos no traen')} stock en la planilla: ${listaCorta(nombres(sinStock), 6)}. No los calculo.`);
  if (duplicados.length) aviso('duplicado', 'alta', `${plural(duplicados.length, 'fila del inventario repite', 'filas del inventario repiten')} un código o producto que ya estaba (${lista(duplicados.map(d => `fila ${d.fila}: ${d.de.codigo || d.de.producto}`))}). Uso solo la primera fila de cada uno; si son bodegas distintas, súmalas antes.`);
  const hs = [...huerfanos.values()];
  if (hs.length) aviso('huerfanos', 'alta', `${hs.length === 1 ? 'Un código de las salidas no está' : `${hs.length} códigos de las salidas no están`} en el inventario: ${lista(hs.map(h => `${h.codigo || 'sin código'}${h.producto ? ` «${h.producto}»` : ''} (${plural(h.filas, 'salida', 'salidas')}, ${formatoNumero(h.cantidad)} en total)`))}. No ${hs.length === 1 ? 'lo cuento' : 'los cuento'}: si ${hs.length === 1 ? 'es un producto que guardas, agrégalo' : 'son productos que guardas, agrégalos'} al inventario.`);
  const conUnidad = productos.filter(p => p.convertidas.length || p.fueraPorUnidad.length);
  if (conUnidad.length) aviso('unidad', 'alta', `Unidades distintas entre el inventario y las salidas: ${lista(conUnidad.map(p => `«${p.producto}» (inventario por ${p.unidad}; ${p.convertidas.length ? `${plural(p.convertidas.length, 'salida', 'salidas')} por ${p.convertidas[0].unidad}, que pasé a ${p.unidad}` : ''}${p.convertidas.length && p.fueraPorUnidad.length ? '; ' : ''}${p.fueraPorUnidad.length ? `${plural(p.fueraPorUnidad.length, 'salida', 'salidas')} por ${p.fueraPorUnidad[0].unidad}, que no cuento` : ''})`))}.`);
  const otros = productos.filter(p => p.otrosCodigos.length);
  if (otros.length) aviso('nombre', 'media', `Salidas con un código que no está en el inventario, pero con el mismo nombre de un producto: ${lista(otros.map(p => `«${p.producto}» (${lista(p.otrosCodigos)})`))}. Las junté por el nombre.`);
  const sinPlazo = productos.filter(p => p.plazoSupuesto);
  if (sinPlazo.length && haySalidas) aviso('plazo', 'media', `${plural(sinPlazo.length, 'producto no trae', 'productos no traen')} plazo de reposición: uso ${formatoNumero(plazoDef)} días (lo puedes cambiar en «Plazo si la planilla no lo dice»). ${listaCorta(nombres(sinPlazo), 8)}.`);
  const conPico = productos.filter(p => p.pico && p.pico.afecta);
  if (conPico.length) aviso('pico', 'alta', `Consumo inflado por un pico de una semana en ${plural(conPico.length, 'producto', 'productos')}: ${lista(conPico.map(p => `«${p.producto}» (${formatoNumero(Math.round(p.pico.porcentaje * 100), 0)} % de lo de ${dias90} días salió entre el ${rangoTexto(p.pico.desde, p.pico.hasta)})`))}. Si fue algo puntual, puede salir «Pedir» sin que haga falta: mira el detalle en la tabla.`);
  if (haySalidas && diasPeriodo < 90 && usadas.length) aviso('periodo', 'media', `Tus salidas cubren ${plural(diasPeriodo, 'día', 'días')} (del ${fechaTexto(primera)} al ${fechaTexto(corte)}), no 90. El consumo «de 90 días» lo calculo con esos ${plural(diasPeriodo, 'día', 'días')}${diasPeriodo < 30 ? ', y el de 30 también' : ''}.`);
  const ignoradas = salidas && salidas.ignoradas ? salidas.ignoradas.filter(x => x.motivo !== 'total') : [];
  if (ignoradas.length) aviso('ignoradas', 'media', `${plural(ignoradas.length, 'fila de las salidas no tiene', 'filas de las salidas no tienen')} fecha o cantidad que pueda leer (${listaCorta(ignoradas.map(x => 'fila ' + x.fila), 6)}): no las cuento.`);
  if (futuras.length) aviso('futuras', 'media', `${plural(futuras.length, 'salida es posterior', 'salidas son posteriores')} al ${fechaTexto(corte)}, la fecha con que calculo: no las cuento.`);
  if (antiguas.length) aviso('antiguas', 'baja', `${plural(antiguas.length, 'salida es anterior', 'salidas son anteriores')} al ${fechaTexto(corte - 89)}: no las uso, miro solo los últimos 90 días.`);
  if (salidas && salidas.fechaSupuesta) aviso('fechas', 'media', 'Las fechas de las salidas se pueden leer como día/mes o como mes/día. Las leí como día/mes, a la chilena. Si no corresponde, cambia «Fechas».');
  const negativas = movs.filter(m => m.cantidad < 0);
  if (negativas.length) aviso('devoluciones', 'baja', `${plural(negativas.length, 'salida tiene', 'salidas tienen')} cantidad negativa (¿devoluciones?): las resté del consumo.`);

  const criterio = haySalidas
    ? `Calculo al ${fechaTexto(corte)}${opciones.corte === undefined || opciones.corte === null ? ' (la última fecha de tus salidas)' : ''}. Consumo diario: ${modo === 'mayor' ? 'el mayor entre los últimos 30 y 90 días' : `los últimos ${modo} días`}. ${formatoNumero(seg)} días de seguridad. Pedido para cubrir ${formatoNumero(cubrir)} días.`
    : 'Sin salidas: comparo el stock con el mínimo de tu planilla.';

  return {
    corte, ultimaSalida: ultima, primera, diasPeriodo, dias30, dias90, haySalidas,
    opciones: { consumo: modo, diasSeguridad: seg, diasCubrir: cubrir, plazoDefecto: plazoDef },
    productos, resumen, pedido, avisos, huerfanos: hs, criterio
  };
}

// ------------------------------------------------------------------ exportar el pedido
const numeroCSV = n => n === null || n === undefined || !isFinite(n) ? '' : String(Math.round(n * 100) / 100).replace('.', ',');
const celdaCSV = v => { const s = v === null || v === undefined ? '' : String(v); return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** El pedido sugerido en CSV, con punto y coma y coma decimal (como lo abre Excel en español). */
function pedidoCSV(res) {
  const lineas = [['Proveedor', 'Código', 'Producto', 'Cantidad a pedir', 'Unidad', 'Estado', 'Stock actual', 'Consumo diario', 'Días de cobertura', 'Plazo (días)', 'Se acaba']];
  res.pedido.forEach(g => g.items.forEach(p => lineas.push([
    g.nombre, p.codigo, p.producto, p.sugerido === null ? '' : p.sugerido, p.unidad, ESTADOS[p.estado],
    numeroCSV(p.stock), numeroCSV(p.consumo), p.cobertura === null ? '' : Math.floor(p.cobertura + 1e-9), numeroCSV(p.plazo),
    p.seAcaba === null ? '' : fechaCorta(p.seAcaba)
  ])));
  lineas.push([]);
  lineas.push([res.criterio]);
  lineas.push(['Cantidad a pedir = consumo diario × días a cubrir − stock (redondeado hacia arriba). Es una sugerencia: revísala antes de enviarla.']);
  return '﻿' + lineas.map(r => r.map(celdaCSV).join(';')).join('\r\n') + '\r\n';
}

// ==== FIN DEL CÁLCULO ====

// ==== Lo que usa Google (no se puede probar fuera de Google Sheets) ====

const COLORES_ESTADO = {
  ya: ['#FEE2E2', '#991B1B'], pronto: ['#FEF3C7', '#92400E'], ok: ['#D1FAE5', '#065F46'],
  sinmov: ['#F1F5F9', '#475569'], sindatos: ['#F1F5F9', '#475569']
};

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Alerta de stock')
    .addItem('Revisar ahora', 'revisarStock')
    .addItem('Revisar y mandarme el correo', 'revisarYAvisar')
    .addSeparator()
    .addItem('Revisar todos los días', 'activarRevisionDiaria')
    .addItem('Dejar de revisar todos los días', 'desactivarRevisionDiaria')
    .addToUi();
}

function revisarStock() {
  const res = revisar_(false);
  avisar_(`${res.resumen.ya} para pedir ya y ${res.resumen.pronto} para pedir pronto. Mira la hoja «${CONFIG.hojaResultado}».`);
  return res;
}

/** La que corre la revisión diaria: calcula y, si hay algo para «Pedir ya», manda el correo. */
function revisarYAvisar() {
  const res = revisar_(true);
  avisar_(res.resumen.ya ? `Te mandé el correo con ${res.resumen.ya} para pedir ya.` : 'No hay nada para pedir ya: no mandé correo.');
  return res;
}

function revisar_(conCorreo) {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  const zona = libro.getSpreadsheetTimeZone();
  const hInv = libro.getSheetByName(CONFIG.hojaInventario);
  if (!hInv) throw new Error(`No encontré la hoja «${CONFIG.hojaInventario}». Cámbiale el nombre o ajusta CONFIG.hojaInventario.`);
  const hSal = libro.getSheetByName(CONFIG.hojaSalidas);
  // las fechas de la hoja se pasan a texto con la zona horaria de la planilla, para que no se corran un día
  const valores = hoja => hoja.getDataRange().getValues().map(fila => fila.map(v =>
    Object.prototype.toString.call(v) === '[object Date]' ? Utilities.formatDate(v, zona, 'yyyy-MM-dd') : v));
  const inventario = leerTabla(valores(hInv), 'inventario');
  const salidas = hSal ? leerTabla(valores(hSal), 'salidas') : null;
  const res = calcular(inventario, salidas, {
    consumo: CONFIG.consumo, diasSeguridad: CONFIG.diasSeguridad, diasCubrir: CONFIG.diasCubrir,
    plazoDefecto: CONFIG.plazoDefecto, hoy: parsearFecha(Utilities.formatDate(new Date(), zona, 'yyyy-MM-dd'))
  });
  escribirResultado_(libro, res);
  if (CONFIG.pintarInventario && inventario.mapeo.stock >= 0) pintarInventario_(hInv, inventario, res);
  if (conCorreo) enviarCorreo_(libro, res);
  return res;
}

function escribirResultado_(libro, res) {
  const hoja = libro.getSheetByName(CONFIG.hojaResultado) || libro.insertSheet(CONFIG.hojaResultado);
  hoja.clear();
  const ancho = 13;
  const fila = xs => xs.concat(Array(ancho - xs.length).fill(''));
  const filas = [fila(['Alerta de stock · ' + res.criterio])];
  res.avisos.forEach(a => filas.push(fila(['Aviso: ' + a.texto])));
  filas.push(fila([]));
  const inicioTabla = filas.length + 1;
  filas.push(['Estado', 'Código', 'Producto', 'Proveedor', 'Stock', 'Unidad', 'Consumo diario', 'Días de cobertura',
    'Plazo (días)', 'Punto de pedido', 'Se acaba', 'Pedir', 'Avisos']);
  res.productos.forEach(p => filas.push([
    ESTADOS[p.estado], p.codigo, p.producto, p.proveedor, p.stock === null ? '' : p.stock, p.unidad,
    p.consumo === null ? '' : Math.round(p.consumo * 100) / 100,
    p.cobertura === null ? '' : Math.floor(p.cobertura + 1e-9), p.plazo,
    p.puntoPedido === null ? '' : Math.round(p.puntoPedido * 10) / 10,
    p.seAcaba === null ? '' : fechaCorta(p.seAcaba), p.sugerido === null ? '' : p.sugerido,
    p.avisos.map(a => `${ETIQUETA_AVISO[a.tipo] || 'Ojo'}: ${a.texto}`).join(' ')
  ]));
  filas.push(fila([]));
  const inicioPedido = filas.length + 1;
  filas.push(fila(['Pedido sugerido', 'Código', 'Producto', 'Cantidad', 'Unidad', 'Estado']));
  res.pedido.forEach(g => g.items.forEach(p => filas.push(fila([g.nombre, p.codigo, p.producto, p.sugerido === null ? '' : p.sugerido, p.unidad, ESTADOS[p.estado]]))));
  hoja.getRange(1, 1, filas.length, ancho).setValues(filas);
  hoja.getRange(1, 1).setFontWeight('bold');
  hoja.getRange(inicioTabla, 1, 1, ancho).setFontWeight('bold');
  hoja.getRange(inicioPedido, 1, 1, 6).setFontWeight('bold');
  if (res.productos.length) {
    const colores = res.productos.map(p => [COLORES_ESTADO[p.estado][0]]);
    const letras = res.productos.map(p => [COLORES_ESTADO[p.estado][1]]);
    hoja.getRange(inicioTabla + 1, 1, res.productos.length, 1).setBackgrounds(colores).setFontColors(letras).setFontWeight('bold');
  }
  hoja.setFrozenRows(0);
}

function pintarInventario_(hoja, inventario, res) {
  const desde = inventario.filaEncabezado + 2, hasta = hoja.getLastRow();
  if (hasta < desde) return;
  const porFila = {};
  res.productos.forEach(p => { porFila[p.fila] = p.estado; });
  const colores = [];
  for (let f = desde; f <= hasta; f++) colores.push([porFila[f] ? COLORES_ESTADO[porFila[f]][0] : null]);
  hoja.getRange(desde, inventario.mapeo.stock + 1, colores.length, 1).setBackgrounds(colores);
}

function enviarCorreo_(libro, res) {
  const ya = res.productos.filter(p => p.estado === 'ya');
  if (!ya.length) return false;
  const para = CONFIG.correo || correoDelDueno_(libro);
  if (!para) throw new Error('No sé a qué correo mandar el aviso: escribe uno en CONFIG.correo.');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const linea = p => `${p.producto}${p.codigo ? ` (${p.codigo})` : ''}: stock ${formatoNumero(p.stock)} ${p.unidad}, ` +
    `${p.stockCalculo <= 0 ? 'ya no queda' : `alcanza para ${formatoNumero(Math.floor(p.cobertura + 1e-9), 0)} días`} y el plazo es de ${formatoNumero(p.plazo)} días. ` +
    `Pedir ${p.sugerido} ${p.unidad}${p.proveedor ? ` a ${p.proveedor}` : ''}.`;
  const asunto = `Alerta de stock: ${ya.length === 1 ? '1 producto' : `${ya.length} productos`} para pedir ya`;
  const pie = `Detalle y pedido sugerido en la hoja «${CONFIG.hojaResultado}»: ${libro.getUrl()}`;
  MailApp.sendEmail({
    to: para,
    subject: asunto,
    body: [res.criterio, '', ...ya.map(p => '• ' + linea(p)), '', pie].join('\n'),
    htmlBody: `<p>${esc(res.criterio)}</p><ul>${ya.map(p => `<li>${esc(linea(p))}</li>`).join('')}</ul><p>${esc(pie)}</p>`
  });
  return true;
}

function correoDelDueno_(libro) {
  try { const dueno = libro.getOwner(); if (dueno && dueno.getEmail()) return dueno.getEmail(); } catch (e) { /* unidad compartida: no tiene dueño */ }
  try { return Session.getEffectiveUser().getEmail(); } catch (e) { return ''; }
}

function activarRevisionDiaria() {
  desactivarRevisionDiaria();
  ScriptApp.newTrigger('revisarYAvisar').timeBased().everyDays(1).atHour(CONFIG.horaDiaria).create();
  avisar_(`Listo: revisaré el stock todos los días cerca de las ${CONFIG.horaDiaria}:00 y te mandaré un correo si hay algo para pedir ya.`);
}

function desactivarRevisionDiaria() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'revisarYAvisar')
    .forEach(t => ScriptApp.deleteTrigger(t));
}

function avisar_(mensaje) {
  try { SpreadsheetApp.getActiveSpreadsheet().toast(mensaje, 'Alerta de stock', 8); } catch (e) { /* sin pantalla (revisión diaria) */ }
}
