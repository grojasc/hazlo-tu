/* Hazlo tú · 03 · Tablero de ventas: la lógica, sin pantalla.
   La usa index.html en el navegador (window.Ventas) y test/ventas.test.mjs en Node.
   No hace peticiones de red ni guarda nada. Licencia MIT.
   Las fechas se manejan como texto «aaaa-mm-dd» (nunca con la hora local del computador). */
(function (raiz, fabrica) {
  'use strict';
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.Ventas = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CAMPOS = ['fecha', 'monto', 'cantidad', 'precio', 'producto', 'cliente', 'categoria', 'vendedor', 'documento'];
  const NOMBRE_CAMPO = {
    fecha: 'Fecha', monto: 'Monto de la línea', cantidad: 'Cantidad', precio: 'Precio unitario', producto: 'Producto',
    cliente: 'Cliente', categoria: 'Categoría', vendedor: 'Vendedor o sucursal', documento: 'N.º de documento'
  };
  const SIN_DATO = { producto: 'Sin producto', cliente: 'Sin cliente', categoria: 'Sin categoría', vendedor: 'Sin vendedor' };
  const DIAS_PRIMER_MES = 7;     // si el archivo parte después del día 7, ese primer mes se toma como incompleto
  const TOP = 10;
  const PERIODOS = ['mesEnCurso', 'mesCompleto', 'tresMeses', 'anio', 'todo'];
  const NOMBRE_PERIODO = {
    mesEnCurso: 'Mes en curso', mesCompleto: 'Último mes completo', tresMeses: 'Últimos 3 meses', anio: 'Año actual', todo: 'Todo'
  };
  const ANIO_MIN = 1950, ANIO_MAX = 2100;

  // ------------------------------------------------------------------ texto
  const vacio = v => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
  const texto = v => vacio(v) ? '' : String(v).trim().replace(/\s+/g, ' ');
  const sinTildes = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');
  const lista = xs => xs.length <= 1 ? (xs[0] || '') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`;
  const plural = (n, uno, varios) => `${formatoNumero(n)} ${n === 1 ? uno : varios}`;

  /** Minúsculas, sin tildes, sin signos, números separados de letras («48mm» → «48 mm») y sin espacios dobles. */
  function normalizarTexto(s) {
    if (vacio(s)) return '';
    return sinTildes(String(s).toLowerCase())
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/(\d)([a-z])/g, '$1 $2')
      .replace(/([a-z])(\d)/g, '$1 $2')
      .replace(/\s+/g, ' ')
      .trim();
  }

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

  // ------------------------------------------------------------------ números (mismas reglas que el comparador de cotizaciones)
  function limpiarNumero(s) {
    return String(s).replace(/ /g, ' ').replace(/−/g, '-')
      .replace(/US\s?\$|U\$S|USD|CLP|EUR|€|\$|\bUF\b|c\/u/gi, '')
      .replace(/\s+/g, '');
  }

  /**
   * Convierte un texto en número. Reglas:
   * 1. Se quitan $, US$, CLP, UF, €, «c/u» y espacios.
   * 2. Si hay punto y coma, el que va al final separa decimales: 1.234,5 → 1234,5 · 1,234.50 → 1234,5.
   * 3. Si el mismo signo se repite (1.234.567 o 1,234,567), separa miles.
   * 4. Un solo signo seguido de 3 dígitos (12.990 o 12,990) es ambiguo: se resuelve con el formato
   *    de la columna ('cl': el punto separa miles; 'us': la coma separa miles). Si no, es decimal.
   * 5. Sin signos: entero (12990). Paréntesis o guion adelante: negativo.
   */
  function parsearNumero(v, formato) {
    if (v === null || v === undefined || typeof v === 'boolean') return null;
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    let s = limpiarNumero(v);
    if (!s) return null;
    let negativo = false;
    if (/^\(.*\)$/.test(s)) { negativo = true; s = s.slice(1, -1); }
    if (s[0] === '-') { negativo = !negativo; s = s.slice(1); }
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
    if (!Number.isFinite(n)) return null;
    return negativo ? -n : n;
  }

  /** «12.990» o «1,234»: un solo signo y 3 dígitos después. Sin más pistas, no se sabe si es mil o decimal. */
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

  // ------------------------------------------------------------------ fechas
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const MES_TEXTO = {
    ene: 1, enero: 1, jan: 1, january: 1, feb: 2, febrero: 2, february: 2, mar: 3, marzo: 3, march: 3,
    abr: 4, abril: 4, apr: 4, april: 4, may: 5, mayo: 5, jun: 6, junio: 6, june: 6, jul: 7, julio: 7, july: 7,
    ago: 8, agosto: 8, aug: 8, august: 8, sep: 9, sept: 9, set: 9, septiembre: 9, setiembre: 9, september: 9,
    oct: 10, octubre: 10, october: 10, nov: 11, noviembre: 11, november: 11, dic: 12, diciembre: 12, dec: 12, december: 12
  };
  const bisiesto = a => (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;
  const diasDelMes = (a, m) => [31, bisiesto(a) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  const dos = n => String(n).padStart(2, '0');
  const iso = (a, m, d) => `${a}-${dos(m)}-${dos(d)}`;
  const partes = f => f.split('-').map(Number);
  const anioCompleto = t => t.length === 2 ? (+t < 70 ? 2000 + +t : 1900 + +t) : +t;

  function armarFecha(a, m, d, forma, ambigua, evidencia) {
    if (!(a >= ANIO_MIN && a <= ANIO_MAX && m >= 1 && m <= 12 && d >= 1 && d <= diasDelMes(a, m))) return null;
    return { fecha: iso(a, m, d), forma, ambigua: !!ambigua, evidencia: evidencia || null };
  }

  /**
   * Lee una fecha y devuelve { fecha: 'aaaa-mm-dd', forma, ambigua, evidencia } o null.
   * - aaaa-mm-dd (o con / o .): nunca es ambigua.
   * - dd-mm-aaaa (o dd/mm/aa): si el primer número pasa de 12, es día-mes; si el segundo pasa de 12, mes-día.
   *   Si los dos son 12 o menos y distintos (03-04-2026), es ambigua y se lee según `orden` ('dmy' por defecto, la regla chilena).
   * - 4-mar-2026, 4 de marzo de 2026, Mar 4, 2026, 20260304 y números de fecha de Excel (días desde el 30-12-1899).
   * - La hora, si viene, se ignora.
   */
  function parsearFecha(v, orden) {
    if (v === null || v === undefined || typeof v === 'boolean') return null;
    if (v instanceof Date) return isNaN(v) ? null : armarFecha(v.getFullYear(), v.getMonth() + 1, v.getDate(), 'excel');
    if (typeof v === 'number') {
      if (!Number.isFinite(v) || v < 1) return null;
      const f = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5);
      return armarFecha(f.getUTCFullYear(), f.getUTCMonth() + 1, f.getUTCDate(), 'excel');
    }
    let s = sinTildes(String(v).trim().toLowerCase());
    if (!s) return null;
    s = s.replace(/(t|\s+)\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?\s*(z|[ap]\.?\s?m\.?|[+-]\d{2}:?\d{2})?$/, '').trim();
    s = s.replace(/\s+de(l)?\s+/g, ' ');
    let m;
    if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/))) return armarFecha(+m[1], +m[2], +m[3], 'iso');
    if ((m = s.match(/^((?:19|20)\d{2})(\d{2})(\d{2})$/))) return armarFecha(+m[1], +m[2], +m[3], 'iso');
    if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/))) {
      const a = +m[1], b = +m[2], anio = anioCompleto(m[3]);
      if (a > 12 && b > 12) return null;
      if (a > 12) return armarFecha(anio, b, a, 'dmy', false, 'dmy');
      if (b > 12) return armarFecha(anio, a, b, 'mdy', false, 'mdy');
      const ambigua = a !== b;
      return orden === 'mdy' ? armarFecha(anio, a, b, 'mdy', ambigua) : armarFecha(anio, b, a, 'dmy', ambigua);
    }
    if ((m = s.match(/^(\d{1,2})[-/. ]+([a-z]+)\.?[-/. ]+(\d{2}|\d{4})$/))) {
      return MES_TEXTO[m[2]] ? armarFecha(anioCompleto(m[3]), MES_TEXTO[m[2]], +m[1], 'texto') : null;
    }
    if ((m = s.match(/^([a-z]+)\.?[-/. ]+(\d{1,2}),?[-/. ]+(\d{4})$/))) {
      return MES_TEXTO[m[1]] ? armarFecha(+m[3], MES_TEXTO[m[1]], +m[2], 'texto') : null;
    }
    return null;
  }

  /**
   * Decide cómo leer las fechas ambiguas de una columna. Regla chilena: día-mes, salvo que la columna
   * traiga fechas que solo se leen como mes-día (04-25-2026) y ninguna que solo se lea como día-mes (25-04-2026).
   */
  function detectarOrdenFechas(valores) {
    let dmy = 0, mdy = 0, ambiguas = 0;
    const ejemplos = {};
    for (const v of valores) {
      if (typeof v !== 'string') continue;
      const r = parsearFecha(v, 'dmy');
      if (!r) continue;
      if (r.ambigua) { ambiguas++; ejemplos.ambigua = ejemplos.ambigua || texto(v); }
      if (r.evidencia === 'dmy') { dmy++; ejemplos.dmy = ejemplos.dmy || texto(v); }
      if (r.evidencia === 'mdy') { mdy++; ejemplos.mdy = ejemplos.mdy || texto(v); }
    }
    return { orden: mdy > 0 && dmy === 0 ? 'mdy' : 'dmy', dmy, mdy, ambiguas, ejemplos };
  }

  // ------------------------------------------------------------------ columnas
  /** Qué campo parece ser un encabezado, con un puntaje (más alto = más seguro). */
  function puntajeEncabezado(h) {
    const t = normalizarTexto(h);
    const p = {};
    if (!t) return p;
    const pal = t.split(' ');
    const tiene = (...ws) => ws.some(w => pal.includes(w));
    const esCodigo = tiene('codigo', 'cod', 'sku', 'code', 'id', 'rut');
    if (tiene('fecha', 'fec', 'date', 'dia', 'emision')) p.fecha = 4;
    const unitario = tiene('unitario', 'unit', 'u', 'pu') || t === 'p u';
    if (tiene('cantidad', 'cant', 'cantidades', 'qty', 'quantity', 'unidades', 'uds') || t === 'q') p.cantidad = 3;
    else if ((tiene('precio', 'price', 'valor', 'tarifa', 'pu', 'p') && unitario) || t === 'unitario') p.precio = 4;
    else if (tiene('precio', 'price', 'tarifa') && !tiene('total')) p.precio = 3;
    else if (!/^((monto|total|valor) )?(iva|impuestos?)( |$)/.test(t) &&
        !tiene('descuento', 'dcto', 'costo', 'costos', 'cost', 'margen', 'comision', 'utilidad')) {
      if (tiene('monto', 'importe', 'amount')) p.monto = 4;
      else if (tiene('total', 'subtotal', 'venta', 'ventas', 'neto', 'valor', 'sales', 'revenue', 'facturado', 'bruto')) p.monto = 3;
    }
    if (tiene('categoria', 'categorias', 'familia', 'rubro', 'grupo', 'category', 'segmento') ||
        (tiene('linea', 'tipo') && tiene('producto', 'productos', 'negocio'))) p.categoria = 3;
    if (tiene('cliente', 'clientes', 'customer', 'comprador', 'razon')) p.cliente = esCodigo || tiene('tipo') ? 1 : 3;
    if (tiene('vendedor', 'vendedora', 'ejecutivo', 'ejecutiva', 'sucursal', 'local', 'tienda', 'seller', 'salesperson', 'branch', 'store', 'canal', 'responsable')) {
      p.vendedor = esCodigo ? 1 : 3;
    }
    if (tiene('documento', 'doc', 'folio', 'factura', 'boleta', 'invoice', 'comprobante', 'pedido', 'orden') && !tiene('tipo', 'fecha')) {
      p.documento = tiene('folio', 'n', 'nro', 'numero', 'no', 'num') ? 4 : 3;
    }
    if (!p.categoria && !p.cliente && !p.vendedor && !p.documento) {
      if (tiene('producto', 'productos', 'descripcion', 'articulo', 'glosa', 'detalle', 'item', 'items', 'material', 'description', 'product')) {
        p.producto = esCodigo ? 1 : tiene('item', 'items') ? 2 : 3;
      } else if (tiene('sku', 'codigo', 'cod', 'code')) p.producto = 1;
    }
    return p;
  }

  /** La primera fila (de las 30 primeras) que tiene al menos 3 encabezados conocidos; si no, la que más tiene (mínimo 2). */
  function detectarFilaEncabezado(filas) {
    let mejor = -1, max = 0;
    for (let i = 0; i < Math.min(filas.length, 30); i++) {
      const campos = new Set();
      (filas[i] || []).forEach(c => Object.keys(puntajeEncabezado(c)).forEach(k => campos.add(k)));
      if (campos.size >= 3) return i;
      if (campos.size > max) { max = campos.size; mejor = i; }
    }
    if (max >= 2) return mejor;
    const primera = filas.findIndex(f => (f || []).filter(v => !vacio(v)).length >= 2);
    return primera < 0 ? 0 : primera;
  }

  /** Asigna cada campo a una columna (índice, o -1 si no está). Una columna no se usa para dos campos. */
  function detectarColumnas(encabezados, filasDeDatos) {
    const muestra = (filasDeDatos || []).slice(0, 300);
    const valores = j => muestra.map(f => f && f[j]).filter(v => !vacio(v));
    const proporcion = (j, prueba) => { const vs = valores(j); return vs.length ? vs.filter(prueba).length / vs.length : 1; };
    const sirve = (campo, j) => {
      if (campo === 'fecha') return proporcion(j, v => parsearFecha(v, 'dmy') !== null) >= 0.5;
      if (campo === 'monto' || campo === 'precio' || campo === 'cantidad') return proporcion(j, v => parsearNumero(v) !== null) >= 0.5;
      if (campo === 'producto') return proporcion(j, v => /[a-záéíóúñ]/i.test(String(v))) >= 0.5;   // un «Ítem» que solo numera no sirve
      return true;
    };
    const candidatos = [];
    encabezados.forEach((h, j) => Object.entries(puntajeEncabezado(h)).forEach(([campo, puntos]) => candidatos.push({ campo, j, puntos })));
    candidatos.sort((a, b) => b.puntos - a.puntos || a.j - b.j);
    const mapeo = {}; CAMPOS.forEach(c => { mapeo[c] = -1; });
    const usadas = new Set();
    for (const { campo, j } of candidatos) {
      if (mapeo[campo] >= 0 || usadas.has(j) || !sirve(campo, j)) continue;
      mapeo[campo] = j; usadas.add(j);
    }
    // sin encabezado de fecha: la columna (de texto) donde casi todo se lee como fecha
    if (mapeo.fecha < 0) {
      let mejor = -1, max = 0;
      encabezados.forEach((_, j) => {
        if (usadas.has(j)) return;
        const vs = valores(j).filter(v => typeof v === 'string');
        if (vs.length < 3) return;
        const p = vs.filter(v => parsearFecha(v, 'dmy')).length / vs.length;
        if (p >= 0.8 && p > max) { max = p; mejor = j; }
      });
      if (mejor >= 0) mapeo.fecha = mejor;
    }
    return mapeo;
  }

  // ------------------------------------------------------------------ leer el archivo
  const RE_TOTAL = /^(sub ?total(es)?|total(es)?|gran total|suma total)( |$)/;
  const claveFila = fila => {
    const c = fila.map(texto);
    while (c.length && c[c.length - 1] === '') c.pop();
    return c.join('␟');
  };

  /**
   * Lee las filas de un archivo de ventas. Cada fila con datos termina en UNO de estos lugares:
   * lineas (se suman), totales (filas de total o subtotal), fechaMala (sin fecha o ilegible) o sinMonto.
   * opciones: { filaEncabezado, mapeo: {campo: índice}, formato: 'auto'|'cl'|'us', ordenFechas: 'auto'|'dmy'|'mdy' }
   */
  function leerVentas(filasOriginales, opciones = {}) {
    const filas = (filasOriginales || []).map(f => Array.isArray(f) ? f : []);
    const filaEncabezado = Number.isInteger(opciones.filaEncabezado) && opciones.filaEncabezado >= 0 && opciones.filaEncabezado < filas.length
      ? opciones.filaEncabezado : detectarFilaEncabezado(filas);
    const datos = filas.slice(filaEncabezado + 1);
    let ancho = 0;
    for (let i = filaEncabezado; i < filas.length; i++) ancho = Math.max(ancho, filas[i].length);
    const encabezados = Array.from({ length: ancho }, (_, j) => texto((filas[filaEncabezado] || [])[j]));
    const mapeo = Object.assign(detectarColumnas(encabezados, datos), opciones.mapeo || {});
    const col = (fila, campo) => mapeo[campo] >= 0 ? fila[mapeo[campo]] : null;
    const valoresDe = campo => mapeo[campo] >= 0 ? datos.map(f => f[mapeo[campo]]) : [];

    // números: el formato de cada columna; si la columna no da pistas, el del archivo; si tampoco, el chileno
    const delArchivo = detectarFormatoNumeros([...valoresDe('monto'), ...valoresDe('precio'), ...valoresDe('cantidad')]);
    const formatos = {}, formatoSupuesto = {};
    for (const campo of ['monto', 'precio', 'cantidad']) {
      if (opciones.formato === 'cl' || opciones.formato === 'us') { formatos[campo] = opciones.formato; formatoSupuesto[campo] = false; continue; }
      const f = detectarFormatoNumeros(valoresDe(campo)) || delArchivo;
      formatos[campo] = f || 'cl';
      formatoSupuesto[campo] = !f && valoresDe(campo).some(esAmbiguo) ? valoresDe(campo).find(esAmbiguo).trim() : false;
    }

    // fechas
    const deteccion = detectarOrdenFechas(valoresDe('fecha'));
    const elegido = opciones.ordenFechas === 'dmy' || opciones.ordenFechas === 'mdy' ? opciones.ordenFechas : 'auto';
    const orden = elegido === 'auto' ? deteccion.orden : elegido;

    const usaCantidadPorPrecio = mapeo.monto < 0;
    const faltan = [];
    if (mapeo.fecha < 0) faltan.push('fecha');
    if (usaCantidadPorPrecio && (mapeo.cantidad < 0 || mapeo.precio < 0)) faltan.push('monto');

    const numeroCantidad = v => {
      let n = parsearNumero(v, formatos.cantidad);
      if (n === null && typeof v === 'string') { const m = v.trim().match(/^-?[\d.,]+/); if (m) n = parsearNumero(m[0], formatos.cantidad); }
      return n;
    };

    const lineas = [], totales = [], fechaMala = [], sinMonto = [], calculados = [], ambiguas = [];
    let filasConDatos = 0;
    if (!faltan.length) {
      datos.forEach((fila, k) => {
        if (fila.every(vacio)) return;
        filasConDatos++;
        const nFila = filaEncabezado + 2 + k;            // número de fila como lo ve Excel
        const celdas = fila.map(texto);
        const resumen = celdas.filter(Boolean).join(' · ');
        const celdaFecha = col(fila, 'fecha');
        const f = parsearFecha(celdaFecha, orden);
        const producto = texto(col(fila, 'producto'));
        const montoTexto = col(fila, 'monto');
        // 1) fila de total o subtotal: alguna celda dice «Total…» o «Subtotal…» y además no tiene fecha, o no tiene
        //    producto, o es el producto el que dice «Total…» y la fila no trae cliente ni documento
        const esTotal = c => !!c && RE_TOTAL.test(normalizarTexto(c));
        if (celdas.some(esTotal) && (!f || (mapeo.producto >= 0 && !producto) ||
            (esTotal(producto) && !texto(col(fila, 'cliente')) && !texto(col(fila, 'documento'))))) {
          totales.push({ fila: nFila, texto: resumen, monto: parsearNumero(montoTexto, formatos.monto) });
          return;
        }
        // 2) fecha
        if (!f) { fechaMala.push({ fila: nFila, texto: texto(celdaFecha) || '(vacía)', resumen, monto: parsearNumero(montoTexto, formatos.monto) }); return; }
        if (f.ambigua) ambiguas.push({ fila: nFila, texto: texto(celdaFecha), fecha: f.fecha });
        // 3) monto: la columna; si está vacía, cantidad × precio (y se avisa); sin columna de monto, siempre cantidad × precio
        const cantidad = mapeo.cantidad >= 0 ? numeroCantidad(col(fila, 'cantidad')) : null;
        const precio = mapeo.precio >= 0 ? parsearNumero(col(fila, 'precio'), formatos.precio) : null;
        let monto = null, calculado = false;
        if (!usaCantidadPorPrecio) {
          monto = parsearNumero(montoTexto, formatos.monto);
          if (monto === null && vacio(montoTexto) && cantidad !== null && precio !== null) { monto = cantidad * precio; calculado = true; }
        } else if (cantidad !== null && precio !== null) monto = cantidad * precio;
        if (monto === null) {
          sinMonto.push({ fila: nFila, texto: usaCantidadPorPrecio ? 'sin cantidad o precio' : (texto(montoTexto) || '(vacío)'), resumen });
          return;
        }
        if (calculado) calculados.push({ fila: nFila, monto, resumen });
        lineas.push({
          fila: nFila, fecha: f.fecha, mes: f.fecha.slice(0, 7), monto, cantidad, producto,
          cliente: texto(col(fila, 'cliente')), categoria: texto(col(fila, 'categoria')),
          vendedor: texto(col(fila, 'vendedor')), documento: texto(col(fila, 'documento')),
          calculado, repetida: 0, clave: claveFila(fila), resumen
        });
      });
    } else {
      datos.forEach(fila => { if (!fila.every(vacio)) filasConDatos++; });
    }

    // filas repetidas exactas: iguales en todas las columnas
    const grupos = new Map();
    lineas.forEach((l, i) => { const g = grupos.get(l.clave); if (g) g.push(i); else grupos.set(l.clave, [i]); });
    const duplicados = [];
    for (const idx of grupos.values()) {
      if (idx.length < 2) continue;
      idx.forEach((i, n) => { lineas[i].repetida = n; });
      duplicados.push({ filas: idx.map(i => lineas[i].fila), veces: idx.length, linea: lineas[idx[0]] });
    }

    return {
      filaEncabezado, encabezados, mapeo, formatos, formatoSupuesto, usaCantidadPorPrecio, faltan,
      fechas: { orden, elegido, deteccion, ambiguas },
      lineas, totales, fechaMala, sinMonto, calculados, duplicados, filasConDatos
    };
  }

  // ------------------------------------------------------------------ fechas y períodos
  const sumarMeses = (a, m, k) => { const t = a * 12 + (m - 1) + k; return { a: Math.floor(t / 12), m: (t % 12 + 12) % 12 + 1 }; };
  const inicioMes = ({ a, m }) => iso(a, m, 1);
  const finMes = ({ a, m }) => iso(a, m, diasDelMes(a, m));
  const mismoDia = ({ a, m }, d) => iso(a, m, Math.min(d, diasDelMes(a, m)));   // el 31 en un mes de 30 días es el 30
  function listaMeses(desde, hasta) {               // 'aaaa-mm' a 'aaaa-mm', ambos incluidos
    const out = [];
    let [a, m] = partes(desde);
    const [a2, m2] = partes(hasta);
    while (a < a2 || (a === a2 && m <= m2)) { out.push(`${a}-${dos(m)}`); ({ a, m } = sumarMeses(a, m, 1)); }
    return out;
  }

  /** Los rangos de cada período, con sus comparaciones. `parcial`: el último mes va a medias. */
  function calcularPeriodos(primera, ultima, parcial) {
    const [ua, um, ud] = partes(ultima);
    const actual = { a: ua, m: um };
    const c = parcial ? sumarMeses(ua, um, -1) : actual;     // el último mes completo
    const p = {};
    if (parcial) {
      p.mesEnCurso = {
        desde: inicioMes(actual), hasta: ultima,
        anterior: { desde: inicioMes(sumarMeses(ua, um, -1)), hasta: mismoDia(sumarMeses(ua, um, -1), ud) },
        anioAnterior: { desde: inicioMes({ a: ua - 1, m: um }), hasta: mismoDia({ a: ua - 1, m: um }, ud) }
      };
    }
    p.mesCompleto = {
      desde: inicioMes(c), hasta: finMes(c),
      anterior: { desde: inicioMes(sumarMeses(c.a, c.m, -1)), hasta: finMes(sumarMeses(c.a, c.m, -1)) },
      anioAnterior: { desde: inicioMes({ a: c.a - 1, m: c.m }), hasta: finMes({ a: c.a - 1, m: c.m }) }
    };
    p.tresMeses = {
      desde: inicioMes(sumarMeses(c.a, c.m, -2)), hasta: finMes(c),
      anterior: { desde: inicioMes(sumarMeses(c.a, c.m, -5)), hasta: finMes(sumarMeses(c.a, c.m, -3)) },
      anioAnterior: { desde: inicioMes(sumarMeses(c.a, c.m, -14)), hasta: finMes(sumarMeses(c.a, c.m, -12)) }
    };
    p.anio = {
      desde: iso(ua, 1, 1), hasta: parcial ? ultima : finMes(actual),
      anterior: null,                                        // en el año, el período anterior es el año anterior
      anioAnterior: { desde: iso(ua - 1, 1, 1), hasta: parcial ? mismoDia({ a: ua - 1, m: um }, ud) : finMes({ a: ua - 1, m: um }) }
    };
    p.todo = { desde: primera, hasta: ultima, anterior: null, anioAnterior: null };
    return p;
  }

  // ------------------------------------------------------------------ cálculo
  const variacion = (actual, base) => actual === null || base === null || base === 0 ? null : (actual - base) / Math.abs(base);

  /** Ventas = suma de todo (las devoluciones restan). Líneas y ticket promedio, sin devoluciones. */
  function metricas(lineas, conDocumento) {
    let ventas = 0, brutas = 0, devoluciones = 0, lineasDevolucion = 0, nLineas = 0, sinDoc = 0;
    const docs = new Set();
    for (const l of lineas) {
      ventas += l.monto;
      if (l.monto < 0) { devoluciones += l.monto; lineasDevolucion++; continue; }
      brutas += l.monto; nLineas++;
      if (conDocumento) { if (l.documento) docs.add(l.documento); else sinDoc++; }
    }
    const nVentas = conDocumento ? docs.size + sinDoc : nLineas;
    return {
      ventas, brutas, devoluciones, lineasDevolucion, lineas: nLineas,
      documentos: conDocumento ? nVentas : null, ticket: nVentas ? brutas / nVentas : null
    };
  }

  /** Agrupa por un campo y ordena de mayor a menor. Los vacíos van juntos en «Sin vendedor», etc. */
  function ranking(lineas, campo, total, conCantidad) {
    const m = new Map();
    for (const l of lineas) {
      const k = l[campo] || '';
      let g = m.get(k);
      if (!g) { g = { nombre: k || SIN_DATO[campo], vacio: !k, ventas: 0, lineas: 0, devoluciones: 0, cantidad: conCantidad ? 0 : null }; m.set(k, g); }
      g.ventas += l.monto;
      if (l.monto < 0) g.devoluciones += l.monto; else g.lineas++;
      if (conCantidad && l.cantidad !== null) g.cantidad += l.cantidad;
    }
    const filas = [...m.values()].sort((a, b) => b.ventas - a.ventas || a.nombre.localeCompare(b.nombre, 'es'));
    filas.forEach(g => { g.pct = total > 0 ? g.ventas / total : null; });
    const resto = filas.slice(TOP);
    const ventasResto = resto.reduce((s, g) => s + g.ventas, 0);
    return { filas, top: filas.slice(0, TOP), resto: { n: resto.length, ventas: ventasResto, pct: total > 0 ? ventasResto / total : null } };
  }

  /**
   * Arma el tablero. opciones: { periodo: 'mesEnCurso'|'mesCompleto'|'tresMeses'|'anio'|'todo',
   *   repetidas: 'una' (por defecto: cada fila repetida exacta se cuenta una vez) | 'todas',
   *   ultimoMes: 'auto' (a medias si el último dato no es el último día del mes) | 'completo' | 'parcial' }
   */
  function analizar(datos, opciones = {}) {
    const contarTodas = opciones.repetidas === 'todas';
    const lineas = datos.lineas.filter(l => contarTodas || !l.repetida);
    const quitadas = datos.lineas.length - lineas.length;
    const mapeo = datos.mapeo;
    const conDocumento = mapeo.documento >= 0;
    const conCantidad = mapeo.cantidad >= 0;
    const decimales = lineas.some(l => Math.abs(l.monto - Math.round(l.monto)) > 1e-9) ? 2 : 0;
    const conteo = {
      filas: datos.filasConDatos, usadas: lineas.length, repetidasQuitadas: quitadas,
      totales: datos.totales.length, fechaMala: datos.fechaMala.length, sinMonto: datos.sinMonto.length
    };
    const res = { conteo, conDocumento, conCantidad, decimales, repetidas: contarTodas ? 'todas' : 'una', vacio: !lineas.length, avisos: [] };
    const aviso = (tipo, nivel, txt, filas, extra) => res.avisos.push(Object.assign({ tipo, nivel, texto: txt, filas: filas || [] }, extra || {}));
    const fm = n => formatoMonto(n, decimales);

    // columnas que faltan
    if (datos.faltan.includes('fecha')) aviso('columnas', 'alta', 'No encontré la columna de la fecha. Elígela en «Columnas que tomé».');
    if (datos.faltan.includes('monto')) aviso('columnas', 'alta', 'No encontré el monto de la línea, ni cantidad y precio unitario para calcularlo. Elige las columnas en «Columnas que tomé».');
    if (!datos.faltan.length && mapeo.producto < 0) aviso('columnas', 'media', 'No encontré la columna del producto: elígela en «Columnas que tomé» para ver el top de productos.');
    if (!datos.faltan.length && datos.usaCantidadPorPrecio) aviso('columnas', 'baja', 'No hay columna de monto: calculo cada línea como cantidad × precio unitario.');

    if (!lineas.length) {
      if (!datos.faltan.length) aviso('vacio', 'alta', 'No encontré ninguna línea con fecha y monto que pueda sumar. Revisa «Columnas que tomé» y «Encabezado en la fila».');
      agregarAvisosDeLectura(datos, res, aviso, fm);
      ordenarAvisos(res);
      return res;
    }

    let primera = lineas[0].fecha, ultima = primera;
    for (const l of lineas) { if (l.fecha < primera) primera = l.fecha; if (l.fecha > ultima) ultima = l.fecha; }
    const [pa, pm, pd] = partes(primera);
    const [ua, um, ud] = partes(ultima);
    const parcialAuto = ud < diasDelMes(ua, um);
    const parcial = opciones.ultimoMes === 'completo' ? false : opciones.ultimoMes === 'parcial' ? true : parcialAuto;
    const inicioCubierto = pd <= DIAS_PRIMER_MES ? iso(pa, pm, 1) : primera;
    Object.assign(res, { primera, ultima, parcial, parcialAuto, hastaDia: ud, ultimoMes: opciones.ultimoMes === 'completo' || opciones.ultimoMes === 'parcial' ? opciones.ultimoMes : 'auto' });

    // mes a mes
    const porMes = new Map();
    lineas.forEach(l => { const g = porMes.get(l.mes); if (g) g.push(l); else porMes.set(l.mes, [l]); });
    res.meses = listaMeses(primera.slice(0, 7), ultima.slice(0, 7)).map(mes => {
      const ls = porMes.get(mes) || [];
      return Object.assign({ mes }, metricas(ls, conDocumento), {
        sinDatos: !ls.length,
        parcial: mes === ultima.slice(0, 7) && parcial, hastaDia: mes === ultima.slice(0, 7) && parcial ? ud : null,
        desdeDia: mes === primera.slice(0, 7) && pd > DIAS_PRIMER_MES ? pd : null
      });
    });
    const sinDatos = res.meses.filter(m => m.sinDatos).map(m => m.mes);

    // ¿el archivo cubre un rango completo?
    const cobertura = r => {
      if (r.desde < inicioCubierto) return { disponible: false, motivo: `tu archivo parte el ${fechaCorta(primera)}` };
      if (r.desde > ultima) return { disponible: false, motivo: `tu archivo llega hasta el ${fechaCorta(ultima)}` };
      const vacios = listaMeses(r.desde.slice(0, 7), r.hasta.slice(0, 7)).filter(m => sinDatos.includes(m));
      if (vacios.length) return { disponible: false, motivo: `no hay ventas en ${lista(vacios.map(nombreMes))}` };
      return { disponible: true, nota: r.desde < primera ? `tu archivo parte el ${fechaCorta(primera)}` : '' };
    };
    const rangos = calcularPeriodos(primera, ultima, parcial);
    res.opcionesPeriodo = PERIODOS.map(clave => {
      const r = rangos[clave];
      if (!r) return { clave, nombre: NOMBRE_PERIODO[clave], disponible: false, motivo: 'el último mes está completo' };
      const disponible = r.hasta >= primera && r.desde <= ultima;
      return { clave, nombre: NOMBRE_PERIODO[clave], desde: r.desde, hasta: r.hasta, disponible, motivo: disponible ? '' : 'sin datos', corta: etiquetaCorta(r.desde, r.hasta) };
    });
    const ok = clave => res.opcionesPeriodo.some(o => o.clave === clave && o.disponible);
    let periodo = opciones.periodo;
    if (!ok(periodo)) periodo = parcial && ok('mesEnCurso') ? 'mesEnCurso' : ok('mesCompleto') ? 'mesCompleto' : 'todo';
    res.periodo = periodo;

    const r = rangos[periodo];
    const enRango = x => lineas.filter(l => l.fecha >= x.desde && l.fecha <= x.hasta);
    const actuales = enRango(r);
    const actual = metricas(actuales, conDocumento);
    const propia = cobertura(r);
    res.rango = {
      desde: r.desde, hasta: r.hasta, etiqueta: etiquetaRango(r.desde, r.hasta), nombre: NOMBRE_PERIODO[periodo],
      nota: periodo === 'todo' ? '' : !propia.disponible ? `Ojo: ${propia.motivo}, así que este período está incompleto.` : propia.nota ? `Ojo: ${propia.nota}.` : ''
    };
    res.actual = actual;
    const comparar = (tipo, x) => {
      if (!x) return null;
      const c = cobertura(x);
      const base = c.disponible ? metricas(enRango(x), conDocumento) : null;
      return Object.assign({ tipo, desde: x.desde, hasta: x.hasta, etiqueta: etiquetaRango(x.desde, x.hasta), metricas: base, nota: '', motivo: '' }, c, {
        variacion: base ? { ventas: variacion(actual.ventas, base.ventas), lineas: variacion(actual.lineas, base.lineas), ticket: variacion(actual.ticket, base.ticket) } : null
      });
    };
    res.comparaciones = [comparar('anterior', r.anterior), comparar('anioAnterior', r.anioAnterior)].filter(Boolean);

    // tops y repartos del período
    res.productos = mapeo.producto >= 0 ? ranking(actuales, 'producto', actual.ventas, conCantidad) : null;
    res.clientes = mapeo.cliente >= 0 ? ranking(actuales, 'cliente', actual.ventas, conCantidad) : null;
    res.categorias = mapeo.categoria >= 0 ? ranking(actuales, 'categoria', actual.ventas, conCantidad) : null;
    res.vendedores = mapeo.vendedor >= 0 ? ranking(actuales, 'vendedor', actual.ventas, conCantidad) : null;

    // ---- avisos
    agregarAvisosDeLectura(datos, res, aviso, fm);
    if (parcialAuto) {
      aviso('ultimoMes', 'media', parcial
        ? `El último mes, ${nombreMes(ultima.slice(0, 7))}, llega hasta el día ${ud}: lo tomo como mes en curso y lo comparo con los mismos días (del 1 al ${ud}) del mes anterior y del año anterior.`
        : `Tomo ${nombreMes(ultima.slice(0, 7))} como mes completo, aunque el último dato es del ${fechaCorta(ultima)}.`, [], { hastaDia: ud });
    }
    if (pd > DIAS_PRIMER_MES) aviso('primerMes', 'media', `Tu archivo parte el ${fechaCorta(primera)}, así que ${nombreMes(primera.slice(0, 7))} está incompleto: no lo uso para comparar.`);
    if (sinDatos.length) {
      aviso('mesesSinDatos', 'alta', `No hay ninguna venta en ${lista(sinDatos.map(nombreMes))}. Si debería haber, puede faltar parte del archivo. No comparo contra períodos que ${sinDatos.length === 1 ? 'incluyan ese mes' : 'incluyan esos meses'}.`);
    }
    const negativas = lineas.filter(l => l.monto < 0);
    if (negativas.length) {
      aviso('devoluciones', 'baja', `${plural(negativas.length, 'línea tiene', 'líneas tienen')} monto negativo (devoluciones o notas de crédito), por ${fm(negativas.reduce((s, l) => s + l.monto, 0))} en todo el archivo. Las resto de las ventas y las muestro aparte.`,
        negativas.map(l => ({ fila: l.fila, texto: l.resumen })));
    }
    const vacios = ['producto', 'cliente', 'categoria', 'vendedor'].filter(c => mapeo[c] >= 0).map(c => ({ c, n: lineas.filter(l => !l[c]).length })).filter(x => x.n);
    vacios.forEach(({ c, n }) => {
      aviso('vacios', 'baja', `${plural(n, 'fila no tiene', 'filas no tienen')} ${NOMBRE_CAMPO[c].toLowerCase()}: ${n === 1 ? 'la sumo' : 'las sumo'} en «${SIN_DATO[c]}».`,
        lineas.filter(l => !l[c]).map(l => ({ fila: l.fila, texto: l.resumen })));
    });
    ordenarAvisos(res);
    return res;
  }

  /** Avisos que dependen solo de cómo se leyó el archivo (no del período). */
  function agregarAvisosDeLectura(datos, res, aviso, fm) {
    const contarTodas = res.repetidas === 'todas';
    if (datos.fechaMala.length) {
      const suma = datos.fechaMala.reduce((s, x) => s + (x.monto || 0), 0);
      aviso('fechaMala', 'alta', `${plural(datos.fechaMala.length, 'fila tiene una fecha que no pude leer', 'filas tienen fechas que no pude leer')}: no ${datos.fechaMala.length === 1 ? 'la sumé' : 'las sumé'}${suma ? ` (${datos.fechaMala.length === 1 ? 'trae' : 'traen'} ${fm(suma)})` : ''}.`,
        datos.fechaMala.map(x => ({ fila: x.fila, texto: `fecha «${x.texto}» · ${x.resumen}` })));
    }
    if (datos.sinMonto.length) {
      aviso('sinMonto', 'alta', `${plural(datos.sinMonto.length, 'fila no tiene un monto que pueda leer', 'filas no tienen un monto que pueda leer')}: no ${datos.sinMonto.length === 1 ? 'la sumé' : 'las sumé'}.`,
        datos.sinMonto.map(x => ({ fila: x.fila, texto: `monto «${x.texto}» · ${x.resumen}` })));
    }
    if (datos.calculados.length) {
      aviso('calculados', 'media', `${plural(datos.calculados.length, 'fila tenía', 'filas tenían')} el monto vacío: ${datos.calculados.length === 1 ? 'lo calculé' : 'los calculé'} con cantidad × precio unitario.`,
        datos.calculados.map(x => ({ fila: x.fila, texto: `${fm(x.monto)} · ${x.resumen}` })));
    }
    if (datos.duplicados.length) {
      const extra = datos.duplicados.reduce((s, d) => s + d.linea.monto * (d.veces - 1), 0);
      const n = datos.duplicados.reduce((s, d) => s + d.veces - 1, 0);
      const t = contarTodas
        ? `${plural(n, 'fila es copia exacta', 'filas son copia exacta')} de otra (iguales en todas las columnas). Las estoy contando todas las veces: suman ${fm(extra)} más que si contara cada una una vez.`
        : `${plural(n, 'fila es copia exacta', 'filas son copia exacta')} de otra (iguales en todas las columnas). Cuento cada una una sola vez: no sumé ${fm(extra)} repetidos. Puede ser la misma venta copiada dos veces o dos ventas iguales de verdad: tú decides.`;
      aviso('repetidas', 'media', t, datos.duplicados.map(d => ({ fila: d.filas[0], texto: `${d.veces === 2 ? 'repetida en la fila' : `repetida ${d.veces - 1} veces, en las filas`} ${lista(d.filas.slice(1).map(String))} · ${d.linea.resumen}` })));
    }
    if (datos.totales.length) {
      aviso('totales', 'media', `Ignoré ${plural(datos.totales.length, 'fila de total o subtotal', 'filas de totales o subtotales')}: no se suman, para no contar dos veces.`,
        datos.totales.map(x => ({ fila: x.fila, texto: x.texto })));
    }
    const amb = datos.fechas.ambiguas;
    if (amb.length) {
      const d = datos.fechas.deteccion, e = amb[0];
      const leida = partes(e.fecha);
      let t = `${plural(amb.length, 'fecha se puede leer', 'fechas se pueden leer')} de dos formas: «${e.texto}» puede ser el ${leida[2]} de ${MESES[leida[1] - 1]} o el ${leida[1]} de ${MESES[leida[2] - 1]}. `;
      if (datos.fechas.orden === 'dmy') {
        t += datos.fechas.elegido === 'dmy' ? 'Las leí como día-mes, como elegiste.'
          : d.dmy ? `Las leí como día-mes, la regla en Chile, y la misma columna lo confirma: trae fechas como «${d.ejemplos.dmy}», que solo se leen así.`
            : 'Las leí como día-mes, la regla en Chile: nada en la columna dice lo contrario.';
      } else {
        t += datos.fechas.elegido === 'mdy' ? 'Las leí como mes-día, como elegiste.'
          : `Las leí como mes-día porque la columna trae fechas como «${d.ejemplos.mdy}», que solo se leen así.`;
      }
      if (d.dmy && d.mdy) t += ` Ojo: la columna mezcla fechas que solo calzan como día-mes («${d.ejemplos.dmy}») y otras que solo calzan como mes-día («${d.ejemplos.mdy}»). Revisa el archivo.`;
      else if (datos.fechas.orden === 'mdy' && d.dmy) t += ` Ojo: ${plural(d.dmy, 'fecha de la columna solo se puede leer', 'fechas de la columna solo se pueden leer')} como día-mes (como «${d.ejemplos.dmy}»): revisa si el archivo de verdad es mes-día.`;
      else if (datos.fechas.orden === 'dmy' && d.mdy) t += ` Ojo: ${plural(d.mdy, 'fecha de la columna solo se puede leer', 'fechas de la columna solo se pueden leer')} como mes-día (como «${d.ejemplos.mdy}»): revisa si el archivo de verdad es día-mes.`;
      t += ' Si no corresponde, cambia «Fechas» en «Columnas que tomé».';
      aviso('fechasAmbiguas', 'media', t, amb.map(x => ({ fila: x.fila, texto: `«${x.texto}» → ${fechaLarga(x.fecha)}` })));
    } else if (datos.fechas.deteccion.dmy && datos.fechas.deteccion.mdy) {
      const d = datos.fechas.deteccion;
      aviso('fechasAmbiguas', 'media', `La columna de fecha mezcla fechas que solo calzan como día-mes («${d.ejemplos.dmy}») y otras que solo calzan como mes-día («${d.ejemplos.mdy}»). Revisa el archivo.`);
    }
    const campoMonto = datos.usaCantidadPorPrecio ? 'precio' : 'monto';
    const ej = datos.formatoSupuesto[campoMonto];
    if (ej) {
      aviso('numeros', 'baja', `Números como «${ej}» se pueden leer de dos formas. Los leí a la chilena, con punto de miles: «${ej}» = ${String(parsearNumero(ej, 'cl'))}. Si no corresponde, cambia «Números» en «Columnas que tomé».`);
    }
  }

  function ordenarAvisos(res) {
    const peso = { alta: 0, media: 1, baja: 2 };
    res.avisos.sort((a, b) => peso[a.nivel] - peso[b.nivel]);
  }

  // ------------------------------------------------------------------ textos y formatos
  const nombreMes = mes => { const [a, m] = partes(mes); return `${MESES[m - 1]} de ${a}`; };
  const mesCorto = mes => MESES_CORTOS[partes(mes)[1] - 1];
  const fechaCorta = f => { const [a, m, d] = partes(f); return `${dos(d)}-${dos(m)}-${a}`; };
  const fechaLarga = f => { const [a, m, d] = partes(f); return `${d} de ${MESES[m - 1]} de ${a}`; };

  /** «noviembre de 2026», «1 al 11 de diciembre de 2026», «septiembre a noviembre de 2026»… */
  function etiquetaRango(desde, hasta) {
    const [a1, m1, d1] = partes(desde), [a2, m2, d2] = partes(hasta);
    if (d1 === 1 && d2 === diasDelMes(a2, m2)) {
      if (a1 === a2 && m1 === m2) return `${MESES[m1 - 1]} de ${a1}`;
      if (a1 === a2) return `${MESES[m1 - 1]} a ${MESES[m2 - 1]} de ${a2}`;
      return `${MESES[m1 - 1]} de ${a1} a ${MESES[m2 - 1]} de ${a2}`;
    }
    if (a1 === a2 && m1 === m2) return d1 === d2 ? fechaLarga(desde) : `${d1} al ${d2} de ${MESES[m1 - 1]} de ${a1}`;
    if (a1 === a2) return `${d1} de ${MESES[m1 - 1]} al ${d2} de ${MESES[m2 - 1]} de ${a2}`;
    return `${fechaLarga(desde)} al ${fechaLarga(hasta)}`;
  }

  /** Lo mismo, corto: «nov 2026», «1 al 11 dic 2026», «sep a nov 2026»… */
  function etiquetaCorta(desde, hasta) {
    const [a1, m1, d1] = partes(desde), [a2, m2, d2] = partes(hasta);
    const c = m => MESES_CORTOS[m - 1];
    if (d1 === 1 && d2 === diasDelMes(a2, m2)) {
      if (a1 === a2 && m1 === m2) return `${c(m1)} ${a1}`;
      if (a1 === a2) return `${c(m1)} a ${c(m2)} ${a2}`;
      return `${c(m1)} ${a1} a ${c(m2)} ${a2}`;
    }
    if (a1 === a2 && m1 === m2) return `${d1} al ${d2} ${c(m1)} ${a1}`;
    if (a1 === a2) return `${d1} ${c(m1)} al ${d2} ${c(m2)} ${a2}`;
    return `${d1} ${c(m1)} ${a1} al ${d2} ${c(m2)} ${a2}`;
  }

  function formatoNumero(n, dec = 0) {
    if (n === null || n === undefined || !Number.isFinite(n)) return '—';
    return n.toLocaleString('es-CL', { minimumFractionDigits: 0, maximumFractionDigits: dec });
  }
  /** «$ 1.234.567», con signo menos adelante si es negativo: «−$ 8.250». */
  function formatoMonto(n, dec = 0) {
    if (n === null || n === undefined || !Number.isFinite(n)) return '—';
    const s = formatoNumero(Math.abs(n), dec);
    return (n < 0 && s.replace(/[0.,]/g, '') !== '' ? '−' : '') + '$ ' + s;
  }
  /** «+6,2 %», «−3,2 %» o «0,0 %». */
  function formatoPorcentaje(x, conSigno = true) {
    if (x === null || x === undefined || !Number.isFinite(x)) return '—';
    const s = Math.abs(x * 100).toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    if (s === '0,0') return '0,0 %';
    return `${x < 0 ? '−' : conSigno ? '+' : ''}${s} %`;
  }

  // ------------------------------------------------------------------ exportar
  const numeroCSV = n => n === null || n === undefined || !Number.isFinite(n) ? '' : String(Math.round(n * 100) / 100).replace('.', ',');
  const celdaCSV = v => { const s = v === null || v === undefined ? '' : String(v); return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const unirCSV = lineas => '﻿' + lineas.map(r => r.map(celdaCSV).join(';')).join('\r\n') + '\r\n';
  const notaRepetidas = res => `Filas repetidas exactas: ${res.repetidas === 'todas' ? 'contadas todas las veces' : 'contadas una vez'}.`;
  const notaTicket = res => `Ticket promedio: ventas sin devoluciones ÷ ${res.conDocumento ? 'documentos' : 'líneas de venta'}.`;
  function notaMes(m) {
    if (m.sinDatos) return 'sin datos';
    if (m.parcial) return `mes en curso: del 1 al ${m.hastaDia}`;
    if (m.desdeDia) return `desde el día ${m.desdeDia}`;
    return '';
  }

  /** Resumen por mes: CSV con punto y coma y coma decimal (como lo abre Excel en español). */
  function csvMeses(res) {
    const enc = ['Mes', 'Nombre', 'Ventas netas', 'Ventas sin devoluciones', 'Devoluciones', 'Líneas de venta', 'Líneas de devolución'];
    if (res.conDocumento) enc.push('Documentos de venta');
    enc.push('Ticket promedio', 'Nota');
    const lineas = [enc];
    (res.meses || []).forEach(m => {
      const r = [m.mes, nombreMes(m.mes), numeroCSV(m.ventas), numeroCSV(m.brutas), numeroCSV(m.devoluciones), m.lineas, m.lineasDevolucion];
      if (res.conDocumento) r.push(m.documentos);
      r.push(numeroCSV(m.ticket), notaMes(m));
      lineas.push(r);
    });
    lineas.push([], [notaRepetidas(res)], [notaTicket(res)]);
    return unirCSV(lineas);
  }

  /** Todos los productos del período elegido, de más a menos vendido. */
  function csvProductos(res) {
    const enc = ['Puesto', 'Producto', 'Ventas netas', '% del total', '% acumulado', 'Líneas de venta'];
    if (res.conCantidad) enc.push('Cantidad');
    enc.push('Devoluciones');
    const lineas = [enc];
    let acumulado = 0;
    const total = res.actual ? res.actual.ventas : 0;
    ((res.productos && res.productos.filas) || []).forEach((p, i) => {
      acumulado += p.ventas;
      const r = [i + 1, p.nombre, numeroCSV(p.ventas), p.pct === null ? '' : numeroCSV(p.pct * 100), total > 0 ? numeroCSV(acumulado / total * 100) : '', p.lineas];
      if (res.conCantidad) r.push(numeroCSV(p.cantidad));
      r.push(numeroCSV(p.devoluciones));
      lineas.push(r);
    });
    lineas.push([], [`Período: ${res.rango ? res.rango.etiqueta : ''} (${res.rango ? res.rango.nombre.toLowerCase() : ''}).`], [notaRepetidas(res)]);
    return unirCSV(lineas);
  }

  return {
    CAMPOS, NOMBRE_CAMPO, SIN_DATO, PERIODOS, NOMBRE_PERIODO, DIAS_PRIMER_MES, TOP, MESES, MESES_CORTOS,
    normalizarTexto, parsearCSV, parsearNumero, esAmbiguo, detectarFormatoNumeros,
    parsearFecha, detectarOrdenFechas, diasDelMes,
    puntajeEncabezado, detectarFilaEncabezado, detectarColumnas, leerVentas,
    calcularPeriodos, metricas, ranking, analizar, variacion,
    nombreMes, mesCorto, fechaCorta, fechaLarga, etiquetaRango, etiquetaCorta,
    formatoNumero, formatoMonto, formatoPorcentaje, csvMeses, csvProductos
  };
});
