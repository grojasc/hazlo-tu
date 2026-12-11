/* Hazlo tú · 02 · Comparador de cotizaciones: la lógica, sin pantalla.
   La usa index.html en el navegador (window.Comparar) y test/comparar.test.mjs en Node.
   No hace peticiones de red ni guarda nada. Licencia MIT. */
(function (raiz, fabrica) {
  'use strict';
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.Comparar = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const IVA_CHILE = 0.19;          // tasa general del IVA en Chile
  const UMBRAL_PARECIDO = 0.6;     // desde aquí, dos descripciones «se parecen» (y se marcan para revisar)
  const CAMPOS = ['descripcion', 'codigo', 'cantidad', 'unidad', 'precio', 'total'];
  const NOMBRE_CAMPO = {
    descripcion: 'Descripción', codigo: 'Código', cantidad: 'Cantidad',
    unidad: 'Unidad', precio: 'Precio unitario', total: 'Total'
  };

  // ------------------------------------------------------------------ texto
  const vacio = v => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
  const texto = v => vacio(v) ? '' : String(v).trim();
  const sinTildes = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');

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

  // ------------------------------------------------------------------ números y monedas
  /** Moneda que se lee en un texto: US$/USD → USD, UF, € → EUR, $ o CLP → CLP. Sin símbolo → null. */
  function detectarMoneda(s) {
    if (vacio(s) || typeof s !== 'string') return null;
    const t = s.toUpperCase();
    if (/US\s?\$|U\$S|\bUSD\b|D[OÓ]LAR/.test(t)) return 'USD';
    if (/\bUF\b/.test(t)) return 'UF';
    if (/€|\bEUR\b|EURO/.test(t)) return 'EUR';
    if (/\$|\bCLP\b/.test(t)) return 'CLP';
    return null;
  }

  function limpiarNumero(s) {
    return String(s).replace(/ /g, ' ')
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

  // ------------------------------------------------------------------ unidades
  const UNIDADES = {
    u: 'unidad', un: 'unidad', und: 'unidad', unid: 'unidad', uni: 'unidad', unidad: 'unidad', unidades: 'unidad',
    'c u': 'unidad', cu: 'unidad', pza: 'unidad', pieza: 'unidad', piezas: 'unidad', ea: 'unidad', each: 'unidad',
    caja: 'caja', cajas: 'caja', cj: 'caja', cja: 'caja', cjs: 'caja',
    rollo: 'rollo', rollos: 'rollo', rl: 'rollo', resma: 'resma', resmas: 'resma',
    kg: 'kg', kilo: 'kg', kilos: 'kg', kgs: 'kg', m: 'metro', mt: 'metro', mts: 'metro', metro: 'metro', metros: 'metro',
    l: 'litro', lt: 'litro', lts: 'litro', litro: 'litro', litros: 'litro', par: 'par', pares: 'par',
    paquete: 'paquete', paq: 'paquete', pqte: 'paquete', bolsa: 'bolsa', bolsas: 'bolsa',
    servicio: 'servicio', serv: 'servicio', gl: 'global', global: 'global'
  };
  const RE_ENVASE = /^(caja|cajas|cj|cja|cjs|pack|paquete|paq|pqte|bolsa|bolsas|display|blister)( de| x| con)? (\d+)( [a-z]+)?$/;

  /** «UN», «c/u» y «unidad» son lo mismo; «caja x 12» y «caja de 12» también. factor: unidades por envase, si se sabe. */
  function normalizarUnidad(s) {
    const t = normalizarTexto(s);
    if (!t) return { clave: '', factor: null };
    const m = t.match(RE_ENVASE);
    if (m) return { clave: `${UNIDADES[m[1]] || m[1]} de ${+m[3]}`, factor: +m[3] };
    const clave = UNIDADES[t] || t;
    return { clave, factor: clave === 'unidad' ? 1 : null };
  }

  // ------------------------------------------------------------------ columnas
  /** Qué campo parece ser un encabezado, con un puntaje (más alto = más seguro). */
  function puntajeEncabezado(h) {
    const t = normalizarTexto(h);
    const p = {};
    if (!t) return p;
    const pal = t.split(' ');
    const tiene = (...ws) => ws.some(w => pal.includes(w));
    if (tiene('total', 'subtotal', 'monto', 'importe') && !tiene('cantidad', 'cant')) p.total = 3;
    else if (tiene('precio', 'valor', 'costo', 'tarifa', 'price', 'p', 'pu')) {
      p.precio = tiene('unitario', 'unit', 'unidad', 'u', 'cu', 'c') || t === 'p u' ? 4 : 2;
    }
    if (tiene('cantidad', 'cant', 'cantidades', 'qty', 'quantity', 'cnt') || t === 'unidades' || t === 'q') p.cantidad = 3;
    if (!p.precio && !p.cantidad && (t === 'unidad' || t === 'u m' || t === 'um' || t === 'unid' || t === 'uom' || t === 'unit' ||
        tiene('formato', 'presentacion', 'embalaje', 'medida', 'envase'))) p.unidad = 3;
    if (tiene('codigo', 'cod', 'sku', 'ref', 'referencia', 'code') || t === 'id' || t === 'n parte' || t === 'part number') p.codigo = 3;
    if (tiene('descripcion', 'detalle', 'producto', 'productos', 'glosa', 'articulo', 'nombre', 'material', 'description', 'servicio')) p.descripcion = 3;
    else if (tiene('item', 'items')) p.descripcion = 1;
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
    const candidatos = [];
    encabezados.forEach((h, j) => {
      const p = puntajeEncabezado(h);
      Object.entries(p).forEach(([campo, puntos]) => candidatos.push({ campo, j, puntos }));
    });
    candidatos.sort((a, b) => b.puntos - a.puntos || a.j - b.j);
    const mapeo = {}; CAMPOS.forEach(c => { mapeo[c] = -1; });
    const usadas = new Set();
    const conLetras = j => {
      const vals = (filasDeDatos || []).map(f => f && f[j]).filter(v => !vacio(v));
      return !vals.length || vals.filter(v => /[a-záéíóúñ]/i.test(String(v))).length >= vals.length * 0.5;
    };
    for (const { campo, j } of candidatos) {
      if (mapeo[campo] >= 0 || usadas.has(j)) continue;
      if (campo === 'descripcion' && !conLetras(j)) continue;   // un «Ítem» que solo numera las líneas no es la descripción
      mapeo[campo] = j; usadas.add(j);
    }
    return mapeo;
  }

  // ------------------------------------------------------------------ IVA
  /** 'con IVA', 'neto' o null, según lo que digan los textos (encabezados, títulos). */
  function detectarBase(textos) {
    for (const bloque of textos) {
      const t = sinTildes(String(bloque || '').toLowerCase()).replace(/no\s+incluyen?\s+(el\s+)?iva/g, ' sin iva ');
      const conIva = /c\s*\/\s*iva|con\s+iva|iva\s+incl|incluyen?\s+(el\s+)?iva|iva\s+incluido|\bbruto\b/.test(t);
      const neto = /\bnetos?\b|sin\s+iva|s\s*\/\s*iva|\+\s*iva|mas\s+iva|\bexento\b/.test(t);
      if (conIva && !neto) return 'con IVA';
      if (neto && !conIva) return 'neto';
    }
    return null;
  }

  // ------------------------------------------------------------------ una cotización
  const RE_FILA_TOTAL = /^(sub ?total(es)?|total(es)?|total .*|neto|valor neto|monto neto|iva( .*)?|impuestos?( .*)?|descuentos?( .*)?|dcto( .*)?)$/;

  /**
   * Lee las filas de una cotización.
   * opciones: { nombre, filaEncabezado, mapeo: {campo: índice}, formato: 'auto'|'cl'|'us', base: 'auto'|'neto'|'con IVA'|'' }
   */
  function leerCotizacion(filasOriginales, opciones = {}) {
    const filas = (filasOriginales || []).map(f => Array.isArray(f) ? f : []);
    const filaEncabezado = Number.isInteger(opciones.filaEncabezado) && opciones.filaEncabezado >= 0 && opciones.filaEncabezado < filas.length
      ? opciones.filaEncabezado : detectarFilaEncabezado(filas);
    const datos = filas.slice(filaEncabezado + 1);
    const ancho = Math.max(0, ...filas.slice(filaEncabezado).map(f => f.length));
    const encabezados = Array.from({ length: ancho }, (_, j) => texto((filas[filaEncabezado] || [])[j]));
    const mapeo = Object.assign(detectarColumnas(encabezados, datos), opciones.mapeo || {});
    const col = (fila, campo) => mapeo[campo] >= 0 ? fila[mapeo[campo]] : null;
    const valoresDe = campo => mapeo[campo] >= 0 ? datos.map(f => f[mapeo[campo]]) : [];

    // formato de números: por columna; si la columna no da pistas, el del archivo; si tampoco, el chileno
    const delArchivo = detectarFormatoNumeros([...valoresDe('cantidad'), ...valoresDe('precio'), ...valoresDe('total')]);
    const formatos = {}, formatoSupuesto = {};
    for (const campo of ['cantidad', 'precio', 'total']) {
      if (opciones.formato === 'cl' || opciones.formato === 'us') { formatos[campo] = opciones.formato; continue; }
      const f = detectarFormatoNumeros(valoresDe(campo)) || delArchivo;
      formatos[campo] = f || 'cl';
      formatoSupuesto[campo] = !f && valoresDe(campo).some(esAmbiguo);
    }

    // base (IVA) y moneda
    const titulos = filas.slice(0, filaEncabezado).map(f => f.map(texto).join(' '));
    const baseDetectada = detectarBase([encabezados[mapeo.precio], encabezados[mapeo.total], encabezados.join(' | '), titulos.join(' | ')]);
    const base = opciones.base === 'neto' || opciones.base === 'con IVA' ? opciones.base
      : opciones.base === '' ? null : baseDetectada;
    const monedaEncabezado = detectarMoneda(encabezados[mapeo.precio]) || detectarMoneda(encabezados[mapeo.total]);

    const items = [], ignoradas = [];
    datos.forEach((fila, k) => {
      const nFila = filaEncabezado + 2 + k;            // número de fila como lo ve Excel
      if (fila.every(vacio)) return;
      const descripcion = texto(col(fila, 'descripcion'));
      const esTotal = descripcion ? RE_FILA_TOTAL.test(normalizarTexto(descripcion))
        : fila.some(v => !vacio(v) && RE_FILA_TOTAL.test(normalizarTexto(v)));
      if (esTotal) { ignoradas.push({ fila: nFila, motivo: 'total', texto: descripcion || fila.map(texto).filter(Boolean).join(' ') }); return; }
      if (!descripcion) { ignoradas.push({ fila: nFila, motivo: 'sin descripción', texto: fila.map(texto).filter(Boolean).join(' ') }); return; }
      const cantTexto = col(fila, 'cantidad');
      let cantidad = parsearNumero(cantTexto, formatos.cantidad);
      if (cantidad === null && typeof cantTexto === 'string') {
        const m = cantTexto.trim().match(/^[\d.,]+/);           // «12 cajas» → 12
        if (m) cantidad = parsearNumero(m[0], formatos.cantidad);
      }
      const precioTexto = col(fila, 'precio'), totalTexto = col(fila, 'total');
      const item = {
        fila: nFila,
        descripcion,
        codigo: texto(col(fila, 'codigo')),
        cantidad,
        unidad: texto(col(fila, 'unidad')),
        precio: parsearNumero(precioTexto, formatos.precio),
        total: parsearNumero(totalTexto, formatos.total),
        precioTexto: texto(precioTexto),
        precioCalculado: false,
        moneda: detectarMoneda(precioTexto) || detectarMoneda(totalTexto) || monedaEncabezado
      };
      if (item.precio === null && item.total !== null && item.cantidad) {
        item.precio = item.total / item.cantidad; item.precioCalculado = true;   // sin precio unitario: total ÷ cantidad
      }
      items.push(item);
    });

    const monedas = [...new Set(items.map(i => i.moneda).filter(Boolean))];
    return {
      nombre: opciones.nombre || '',
      filaEncabezado, encabezados, mapeo, formatos, formatoSupuesto,
      base, baseDetectada, monedas, items, ignoradas
    };
  }

  // ------------------------------------------------------------------ calce de ítems
  const PALABRAS_VACIAS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'para', 'con', 'y', 'en', 'a', 'al', 'por', 'x', 'un', 'una']);
  const fichas = d => normalizarTexto(d).split(' ').filter(t => t && !PALABRAS_VACIAS.has(t));

  /** Parecido entre dos descripciones, de 0 a 1 (palabras en común). Medidas y tallas distintas (48 mm vs 24 mm, M vs L) dan 0. */
  function parecido(a, b) {
    const A = new Set(fichas(a)), B = new Set(fichas(b));
    if (!A.size || !B.size) return 0;
    const medidas = S => [...S].filter(t => /^\d+$/.test(t) || t.length === 1);
    const mA = medidas(A), mB = medidas(B);
    if (mA.length && mB.length && !mA.every(t => B.has(t)) && !mB.every(t => A.has(t))) return 0;
    let comunes = 0; A.forEach(t => { if (B.has(t)) comunes++; });
    return 2 * comunes / (A.size + B.size);
  }

  const claveCodigo = c => vacio(c) ? '' : String(c).trim().toUpperCase().replace(/\s+/g, '');

  /**
   * Junta los ítems de varias cotizaciones. Orden:
   * 1) mismo código; 2) misma descripción normalizada; 3) descripción parecida (≥ 60 %), marcada para revisar.
   * Lo que no calza queda solo («solo en A»). Cada ítem se usa una vez.
   */
  function calzar(cotizaciones, opciones = {}) {
    const umbral = opciones.umbral ?? UMBRAL_PARECIDO;
    const n = cotizaciones.length;
    const grupos = [];
    const poner = (g, p, item, via, puntaje) => { g.items[p] = Object.assign({}, item, { via, parecido: puntaje }); };
    cotizaciones.forEach((cot, p) => {
      const items = cot.items || [];
      const sinCalce = [];
      items.forEach(item => {
        const cc = claveCodigo(item.codigo);
        const g = cc && grupos.find(g => !g.items[p] && g.items.some(x => x && claveCodigo(x.codigo) === cc));
        if (g) poner(g, p, item, 'código', 1); else sinCalce.push(item);
      });
      const sinCalce2 = [];
      sinCalce.forEach(item => {
        const nd = normalizarTexto(item.descripcion);
        const g = nd && grupos.find(g => !g.items[p] && g.items.some(x => x && normalizarTexto(x.descripcion) === nd));
        if (g) poner(g, p, item, 'descripción', 1); else sinCalce2.push(item);
      });
      const pares = [];
      sinCalce2.forEach((item, k) => grupos.forEach((g, gi) => {
        if (g.items[p]) return;
        const s = Math.max(...g.items.filter(Boolean).map(x => parecido(x.descripcion, item.descripcion)));
        if (s >= umbral) pares.push({ k, gi, s });
      }));
      pares.sort((a, b) => b.s - a.s || a.gi - b.gi || a.k - b.k);
      const usados = new Set();
      pares.forEach(({ k, gi, s }) => {
        if (usados.has(k) || grupos[gi].items[p]) return;
        poner(grupos[gi], p, sinCalce2[k], 'parecido', s); usados.add(k);
      });
      sinCalce2.forEach((item, k) => {
        if (usados.has(k)) return;
        const g = { items: new Array(n).fill(null) };
        poner(g, p, item, p === 0 ? 'primero' : 'nuevo', 1);
        grupos.push(g);
      });
    });
    return grupos;
  }

  // ------------------------------------------------------------------ comparación
  const ETIQUETA_ALERTA = {
    falta: 'Falta', solo: 'Solo en uno', revisar: 'Revisar', precio: 'Precio', moneda: 'Moneda distinta',
    unidad: 'Unidad distinta', base: 'IVA', cantidad: 'Cantidad distinta', cuadra: 'No cuadra'
  };
  const lista = xs => xs.length <= 1 ? (xs[0] || '') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`;

  function formatoMonto(n, moneda) {
    if (n === null || n === undefined || !Number.isFinite(n)) return '—';
    const dec = moneda === 'UF' || moneda === 'USD' || moneda === 'EUR' ? 2 : Math.abs(n) < 100 ? 1 : 0;
    const s = n.toLocaleString('es-CL', { minimumFractionDigits: 0, maximumFractionDigits: dec });
    const pre = { USD: 'US$ ', UF: 'UF ', EUR: '€ ', CLP: '$ ' }[moneda] || '$ ';
    return pre + s;
  }
  const formatoCantidad = n => n === null || n === undefined ? '—' : n.toLocaleString('es-CL', { maximumFractionDigits: 3 });
  const formatoPorcentaje = x => `+${(x * 100).toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;

  /**
   * Compara las cotizaciones (ya leídas con leerCotizacion y con .nombre).
   * opciones: { aNeto: true (pasa a neto los precios con IVA: ÷ 1,19), iva: 0.19, umbral,
   *             cantidadDe: null (la cantidad más repetida de cada ítem; empate: la mayor) o el n.º del proveedor (0, 1, 2) }
   */
  function comparar(cotizaciones, opciones = {}) {
    const aNeto = opciones.aNeto !== false;
    const cantidadDe = Number.isInteger(opciones.cantidadDe) && opciones.cantidadDe >= 0 && opciones.cantidadDe < cotizaciones.length
      ? opciones.cantidadDe : null;
    const iva = opciones.iva ?? IVA_CHILE;
    const factorIva = 1 + iva;
    const nombres = cotizaciones.map((c, i) => c.nombre || `Proveedor ${String.fromCharCode(65 + i)}`);
    const bases = cotizaciones.map(c => c.base || null);
    const hayConIva = bases.includes('con IVA');
    const basesMezcladas = hayConIva && bases.some(b => b !== 'con IVA');
    const convertir = p => aNeto && basesMezcladas && bases[p] === 'con IVA';
    const grupos = calzar(cotizaciones, opciones);
    const fmt = (n, p) => formatoMonto(n, (cotizaciones[p].monedas || [])[0]);

    const filas = grupos.map(g => {
      const celdas = g.items.map((it, p) => {
        if (!it) return null;
        const f = convertir(p) ? 1 / factorIva : 1;
        const precio = it.precio === null ? null : it.precio * f;
        const totalLinea = it.total !== null ? it.total * f
          : precio !== null && it.cantidad !== null ? precio * it.cantidad : null;
        const u = normalizarUnidad(it.unidad);
        return Object.assign({}, it, {
          precioComparado: precio, precioOriginal: it.precio, totalLinea,
          totalCalculado: it.total === null && totalLinea !== null,
          convertido: f !== 1, unidadClave: u.clave, factorEnvase: u.factor,
          valido: precio !== null && precio > 0,
          base: bases[p], comparable: false, masBajo: false, diferencia: null
        });
      });
      const presentes = celdas.map((c, p) => c ? p : -1).filter(p => p >= 0);
      const alertas = [];
      const alerta = (tipo, nivel, txt, proveedores) => alertas.push({ tipo, nivel, texto: txt, proveedores: proveedores || [] });

      // faltantes
      const faltan = celdas.map((c, p) => c ? -1 : p).filter(p => p >= 0);
      if (presentes.length === 1 && cotizaciones.length > 1) alerta('solo', 'media', `Solo lo cotizó ${nombres[presentes[0]]}.`, presentes);
      else if (faltan.length) alerta('falta', 'alta', `No está en la cotización de ${lista(faltan.map(p => nombres[p]))}.`, faltan);

      // calce por parecido o con descripciones muy distintas
      celdas.forEach((c, p) => {
        if (!c) return;
        if (c.via === 'parecido') {
          alerta('revisar', 'alta', `lo de ${nombres[p]} («${c.descripcion}») lo junté porque se parece (${Math.round(c.parecido * 100)} %), no porque sea igual. Confirma que es el mismo producto.`, [p]);
        } else if (c.via === 'código') {
          const otros = presentes.filter(q => q !== p && celdas[q].via !== 'parecido');
          const max = Math.max(...otros.map(q => parecido(celdas[q].descripcion, c.descripcion)), 0);
          const igual = otros.some(q => normalizarTexto(celdas[q].descripcion) === normalizarTexto(c.descripcion));
          if (otros.length && !igual && max < 0.34) {
            alerta('revisar', 'alta', `mismo código (${c.codigo}), pero ${nombres[p]} lo describe distinto: «${c.descripcion}». Confirma que es el mismo producto.`, [p]);
          }
        }
      });

      // precio vacío, 0 o negativo
      celdas.forEach((c, p) => {
        if (!c || c.valido) return;
        const t = c.precioComparado === null ? 'sin precio' : c.precioComparado === 0 ? 'precio 0' : 'precio negativo';
        alerta('precio', 'alta', `${nombres[p]}: ${t}. No entra en la comparación.`, [p]);
      });

      const validos = presentes.filter(p => celdas[p].valido);
      let comparables = validos.slice();

      // monedas
      const monedas = [...new Set(validos.map(p => celdas[p].moneda).filter(Boolean))];
      if (monedas.length > 1) {
        alerta('moneda', 'alta', `${validos.map(p => `${nombres[p]} en ${celdas[p].moneda || 'sin indicar'}`).join(', ')}. No las comparo: no convierto monedas.`, validos);
        comparables = [];
      }

      // base: si no se pasó a neto, no se mezclan precios con IVA y netos
      if (basesMezcladas && !aNeto) {
        const conIva = comparables.filter(p => bases[p] === 'con IVA');
        if (conIva.length && conIva.length < comparables.length) {
          comparables = comparables.filter(p => bases[p] !== 'con IVA');
          alerta('base', 'alta', `${lista(conIva.map(p => nombres[p]))} trae IVA incluido y los demás no: lo dejo fuera de esta fila. Activa «Comparar en neto» para incluirlo.`, conIva);
        }
      }

      // unidades: se compara entre quienes usan la unidad más repetida
      const conUnidad = validos.filter(p => celdas[p].unidadClave);
      const unidadDistinta = new Set(conUnidad.map(p => celdas[p].unidadClave)).size > 1;
      if (unidadDistinta) {
        const porUnidad = new Map();
        comparables.filter(p => celdas[p].unidadClave).forEach(p => porUnidad.set(celdas[p].unidadClave, (porUnidad.get(celdas[p].unidadClave) || []).concat(p)));
        const orden = [...porUnidad.entries()].sort((a, b) => b[1].length - a[1].length);
        const empate = orden.length > 1 && orden[0][1].length === orden[1][1].length;
        const principal = orden.length && !empate ? orden[0][0] : null;
        const fuera = conUnidad.filter(p => celdas[p].unidadClave !== principal);
        comparables = comparables.filter(p => !fuera.includes(p));
        let t = `${conUnidad.map(p => `${nombres[p]} cotiza por ${celdas[p].unidad}`).join(', ')}.`;
        if (principal === 'unidad') {
          fuera.filter(p => celdas[p].factorEnvase > 1).forEach(p => {
            const envase = celdas[p].unidadClave.split(' de ')[0];
            t += ` Si son ${celdas[p].factorEnvase} por ${envase}, ${nombres[p]} sale a ${fmt(celdas[p].precioComparado / celdas[p].factorEnvase, p)} por unidad.`;
          });
        }
        t += comparables.length < 2 ? ' No comparo el precio de esta fila.' : ` Comparo solo ${lista(comparables.map(p => nombres[p]))}.`;
        alerta('unidad', 'alta', t, fuera);
      }

      // unidad común para el total: la misma en todos, o envases «caja de 12» que se pasan a unidad
      const clavesFila = new Set(presentes.map(p => celdas[p].unidadClave).filter(Boolean));
      let factores = null;
      if (clavesFila.size <= 1) factores = celdas.map(c => c ? 1 : null);
      else if (presentes.every(p => celdas[p].factorEnvase >= 1)) factores = celdas.map(c => c ? c.factorEnvase : null);
      const enUnidad = factores && clavesFila.size > 1;   // se pasó todo a precio por unidad

      // cantidad con que se compara: la de un proveedor elegido, o la más repetida (empate: la mayor)
      let cantidadRef = null, origenCantidad = null;
      const cants = factores ? presentes.filter(p => celdas[p].cantidad !== null)
        .map(p => ({ p, q: Math.round(celdas[p].cantidad * factores[p] * 1e6) / 1e6 })) : [];
      if (cants.length) {
        const elegida = Number.isInteger(cantidadDe) ? cants.find(x => x.p === cantidadDe) : null;
        if (elegida) { cantidadRef = elegida.q; origenCantidad = 'proveedor'; }
        else {
          const veces = new Map();
          cants.forEach(x => veces.set(x.q, (veces.get(x.q) || 0) + 1));
          cantidadRef = [...veces.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
          origenCantidad = Number.isInteger(cantidadDe) ? 'sinCantidadElegida' : 'repetida';
        }
      }
      const unidadRef = enUnidad ? 'unidad' : (presentes.map(p => celdas[p].unidad).find(Boolean) || '');
      celdas.forEach((c, p) => { if (c) c.factorTotal = factores ? factores[p] : null; });

      // cantidades distintas: se dice quién cotizó cuánto y con qué cantidad se compara
      if (new Set(cants.map(x => x.q)).size > 1) {
        const quien = cants.map(x => {
          const c = celdas[x.p];
          const conv = factores[x.p] !== 1 ? `${formatoCantidad(c.cantidad)} ${c.unidad} (${formatoCantidad(x.q)} unidades)` : formatoCantidad(x.q);
          return `${nombres[x.p]} cotizó ${conv}`;
        });
        const de = origenCantidad === 'proveedor' ? `la de ${nombres[cantidadDe]}` : 'la más repetida';
        const nota = origenCantidad === 'sinCantidadElegida' ? ` (${nombres[cantidadDe]} no trae cantidad en este ítem)` : '';
        alerta('cantidad', 'media', `${lista(quien)}; comparo con ${formatoCantidad(cantidadRef)}${enUnidad ? ' unidades' : ''} (${de})${nota}.`, cants.map(x => x.p));
      }

      // cantidad × precio vs total de la línea
      celdas.forEach((c, p) => {
        if (!c || c.precioCalculado || c.total === null || c.precio === null || c.cantidad === null) return;
        const esperado = c.precio * c.cantidad;
        if (Math.abs(esperado - c.total) > Math.max(1, Math.abs(c.total) * 0.01)) {
          alerta('cuadra', 'baja', `${nombres[p]}: cantidad × precio da ${formatoMonto(esperado, c.moneda)}, pero su total dice ${formatoMonto(c.total, c.moneda)}.`, [p]);
        }
      });

      // el más bajo y la diferencia contra él
      let minimo = null;
      if (comparables.length >= 2) {
        minimo = Math.min(...comparables.map(p => celdas[p].precioComparado));
        comparables.forEach(p => {
          const c = celdas[p];
          c.comparable = true;
          c.diferencia = (c.precioComparado - minimo) / minimo;
          c.masBajo = Math.abs(c.precioComparado - minimo) < 1e-9;
        });
      }

      const presentesCeldas = celdas.filter(Boolean);
      const legible = presentesCeldas.find(c => /[a-záéíóúñ]/.test(c.descripcion)) || presentesCeldas[0];
      return {
        descripcion: legible.descripcion,
        codigo: (celdas.find(c => c && c.codigo) || {}).codigo || '',
        celdas, alertas, minimo,
        comparados: comparables.length,
        unidadesIgualables: !!factores, enUnidad, unidadRef, cantidadRef, origenCantidad
      };
    });

    // totales: solo ítems que cotizaron todos, con precio y en unidades que se pueden igualar.
    // Cada proveedor = su precio unitario (en la base elegida) × la MISMA cantidad por ítem.
    const comunes = filas.filter(f => f.celdas.every(c => c && c.valido) && f.unidadesIgualables);
    const excluidas = filas.filter(f => !comunes.includes(f));
    excluidas.forEach(f => {
      const presentes = f.celdas.map((c, p) => c ? p : -1).filter(p => p >= 0);
      if (presentes.length === 1 && nombres.length > 1) f.motivoTotal = `solo lo cotizó ${nombres[presentes[0]]}`;
      else {
        const m = f.celdas.map((c, p) => !c ? `no está en ${nombres[p]}` : !c.valido ? `${nombres[p]} sin precio` : null).filter(Boolean);
        f.motivoTotal = m.length ? lista(m)
          : `unidades que no puedo igualar: ${lista(presentes.map(p => `${nombres[p]} por ${f.celdas[p].unidad}`))}`;
      }
    });
    const monedasTotales = [...new Set(comunes.flatMap(f => f.celdas.map(c => c.moneda)).filter(Boolean))];
    const totales = nombres.map((nombre, p) => {
      const sinTotal = comunes.filter(f => f.celdas[p].totalLinea === null);
      return {
        nombre,
        total: comunes.reduce((s, f) => s + f.celdas[p].precioComparado / f.celdas[p].factorTotal * (f.cantidadRef ?? 1), 0),
        totalCotizado: sinTotal.length ? null : comunes.reduce((s, f) => s + f.celdas[p].totalLinea, 0),
        convertido: convertir(p),
        base: bases[p],
        masBajo: false, diferencia: null
      };
    });
    const avisosTotal = [];
    const sinCantidad = comunes.filter(f => f.cantidadRef === null);
    if (sinCantidad.length) avisosTotal.push(`${sinCantidad.length === 1 ? 'Un ítem no trae' : `${sinCantidad.length} ítems no traen`} cantidad en ninguna cotización (${lista(sinCantidad.map(f => `«${f.descripcion}»`))}): ${sinCantidad.length === 1 ? 'lo sumé' : 'los sumé'} como 1.`);
    let totalComparable = comunes.length > 0 && monedasTotales.length <= 1;
    if (monedasTotales.length > 1) avisosTotal.push('Hay monedas distintas: no comparo los totales.');
    if (basesMezcladas && !aNeto) { totalComparable = false; avisosTotal.push('Unos totales traen IVA y otros no: no los comparo. Activa «Comparar en neto».'); }
    if (totalComparable && nombres.length > 1) {
      const min = Math.min(...totales.map(t => t.total));
      totales.forEach(t => { t.masBajo = Math.abs(t.total - min) < 1e-6; t.diferencia = min > 0 ? (t.total - min) / min : null; });
    }

    // el criterio del total, en palabras simples
    let criterio = '';
    if (comunes.length) {
      const precio = aNeto && basesMezcladas ? 'su precio unitario neto' : 'su precio unitario';
      const cant = cantidadDe !== null ? `la que cotizó ${nombres[cantidadDe]}` : 'la que más se repite entre las cotizaciones (si hay empate, la mayor)';
      criterio = `Para comparar la misma compra, en cada ítem multiplico ${precio} por la misma cantidad para todos: ${cant}.`;
      const distintas = comunes.filter(f => f.alertas.some(a => a.tipo === 'cantidad'));
      if (distintas.length) criterio += ` Las cantidades no coincidían en ${lista(distintas.map(f => `«${f.descripcion}» (comparo con ${formatoCantidad(f.cantidadRef)}${f.enUnidad ? ' unidades' : ''})`))}.`;
      const envases = comunes.filter(f => f.enUnidad);
      if (envases.length) criterio += ` En ${lista(envases.map(f => `«${f.descripcion}»`))} paso las cajas o paquetes a precio por unidad (precio ÷ unidades por caja).`;
      if (totales.some(t => t.totalCotizado !== null && Math.abs(t.totalCotizado - t.total) > 0.5)) criterio += ' Si un proveedor cotizó otras cantidades, bajo su total va lo que suma su cotización tal como viene.';
    }

    // avisos generales (por archivo)
    const avisos = [];
    if (basesMezcladas) {
      const conIva = nombres.filter((_, p) => bases[p] === 'con IVA');
      const netos = nombres.filter((_, p) => bases[p] === 'neto');
      const sinDecir = nombres.filter((_, p) => !bases[p]);
      let t = `Base distinta: ${lista(conIva)} trae${conIva.length > 1 ? 'n' : ''} precios con IVA incluido`;
      t += netos.length ? `; ${lista(netos)}, netos.` : '.';
      if (sinDecir.length) t += ` ${lista(sinDecir)} no dice${sinDecir.length > 1 ? 'n' : ''} si sus precios son netos o con IVA: pregúntale${sinDecir.length > 1 ? 's' : ''}; aquí los tomo como netos.`;
      t += aNeto ? ` Para comparar, pasé a neto los precios con IVA (÷ ${String(factorIva).replace('.', ',')}). Cada precio convertido lo dice.`
        : ' Así como vienen no se pueden comparar: en cada fila dejo fuera los precios con IVA.';
      avisos.push({ tipo: 'base', nivel: 'alta', texto: t });
    }
    const monedasArchivos = [...new Set(cotizaciones.flatMap(c => c.monedas || []))];
    if (monedasArchivos.length > 1) {
      avisos.push({ tipo: 'moneda', nivel: 'alta', texto: `Monedas mezcladas: ${cotizaciones.map((c, p) => `${nombres[p]} en ${(c.monedas || []).join(' y ') || 'sin indicar'}`).join(', ')}. No convierto monedas: compara solo lo que está en la misma.` });
    }
    cotizaciones.forEach((c, p) => {
      const faltan = ['descripcion', 'precio'].filter(k => !(c.mapeo && c.mapeo[k] >= 0));
      if (faltan.length) avisos.push({ tipo: 'columnas', nivel: 'alta', texto: `En ${nombres[p]} no encontré la columna de ${lista(faltan.map(k => NOMBRE_CAMPO[k].toLowerCase()))}: elígela en la lista.` });
    });

    return { nombres, filas, comunes: comunes.length, excluidas, totales, totalComparable, avisosTotal, avisos, aNeto, basesMezcladas, iva, cantidadDe, criterio };
  }

  // ------------------------------------------------------------------ exportar
  const numeroCSV = n => n === null || n === undefined || !Number.isFinite(n) ? '' : String(Math.round(n * 100) / 100).replace('.', ',');
  const celdaCSV = v => { const s = v === null || v === undefined ? '' : String(v); return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

  /** CSV con punto y coma y coma decimal (como lo abre Excel en español). */
  function aCSV(res) {
    const enc = ['Ítem', 'Código', 'Cantidad para el total'];
    res.nombres.forEach(n => enc.push(`${n} · precio unitario`, `${n} · unidad`, `${n} · cantidad`, `${n} · total línea`, `${n} · % sobre el más bajo`));
    enc.push('Más bajo', 'Calce', 'Alertas');
    const lineas = [enc];
    res.filas.forEach(f => {
      const r = [f.descripcion, f.codigo, res.excluidas.includes(f) ? '' : `${numeroCSV(f.cantidadRef ?? 1)}${f.enUnidad ? ' unidades' : ''}`];
      f.celdas.forEach(c => {
        if (!c) { r.push('', '', '', '', ''); return; }
        r.push(numeroCSV(c.precioComparado), c.unidad, numeroCSV(c.cantidad), numeroCSV(c.totalLinea),
          c.comparable ? numeroCSV(c.diferencia * 100) : '');
      });
      r.push(f.celdas.map((c, p) => c && c.masBajo ? res.nombres[p] : null).filter(Boolean).join(' y '));
      r.push(f.celdas.some(c => c && c.via === 'parecido') ? 'revisar (por parecido)' : 'exacto');
      r.push(f.alertas.map(a => `${ETIQUETA_ALERTA[a.tipo] || 'Ojo'}: ${a.texto}`).join(' | '));
      lineas.push(r);
    });
    lineas.push([]);
    const t = [`Total de los ${res.comunes} ítems que cotizaron todos, con la misma cantidad`, '', ''];
    res.totales.forEach(x => t.push('', '', '', numeroCSV(x.total), ''));
    lineas.push(t);
    if (res.basesMezcladas && res.aNeto) lineas.push([`Precios con IVA pasados a neto (÷ ${String(1 + res.iva).replace('.', ',')}).`]);
    if (res.criterio) lineas.push([res.criterio]);
    res.avisosTotal.forEach(a => lineas.push([a]));
    return '﻿' + lineas.map(r => r.map(celdaCSV).join(';')).join('\r\n') + '\r\n';
  }

  return {
    IVA_CHILE, UMBRAL_PARECIDO, CAMPOS, NOMBRE_CAMPO, ETIQUETA_ALERTA,
    normalizarTexto, parsearCSV, detectarMoneda, parsearNumero, esAmbiguo, detectarFormatoNumeros,
    normalizarUnidad, puntajeEncabezado, detectarFilaEncabezado, detectarColumnas, detectarBase,
    leerCotizacion, parecido, calzar, comparar, aCSV,
    formatoMonto, formatoCantidad, formatoPorcentaje
  };
});
