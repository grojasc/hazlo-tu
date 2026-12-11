/* Hazlo tú · 04 · Revisor de presupuesto: la lógica, sin pantalla.
   La usa index.html en el navegador (window.Revisar) y test/revisar.test.mjs en Node.
   Trabaja sobre una estructura neutra de hojas y celdas, sin depender de SheetJS:
     { hojas: [{ nombre: 'Gastos', celdas: { B5: { t: 'n', v: 1200, f: 'SUM(B2:B4)', z: '#,##0' } } }],
       nombres: [{ nombre: 'Tasa', ref: 'Supuestos!$B$6', hoja: null }] }
   t: 'n' número, 's' texto, 'b' verdadero/falso, 'e' error (v = '#DIV/0!'), 'd' fecha (v = 'AAAA-MM-DD'), 'z' sin valor.
   f: la fórmula como la guarda Excel en el archivo (en inglés, con coma entre argumentos y punto decimal), sin el «=».
   v: el último valor que calculó Excel. z: el formato de número.
   Para las pruebas también acepta filas escritas a mano: { nombre, filas: [['Concepto', 'Enero'], ['Ventas', 10, '=B2*2']] }.
   No hace peticiones de red, no guarda nada y no modifica el archivo. Licencia MIT. */
(function (raiz, fabrica) {
  'use strict';
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.Revisar = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ------------------------------------------------------------------ las 8 revisiones
  const REVISIONES = [
    { n: 1, nombre: 'Fórmulas distintas a sus vecinas' },
    { n: 2, nombre: 'Números escritos a mano entre fórmulas' },
    { n: 3, nombre: 'Sumas que dejan fuera celdas o cuentan dos veces' },
    { n: 4, nombre: 'Errores (#¡REF!, #¡DIV/0!, #N/A…)' },
    { n: 5, nombre: 'Meses repetidos o saltados' },
    { n: 6, nombre: 'Supuestos sin uso y números fijos en fórmulas' },
    { n: 7, nombre: 'Totales que no calzan entre hojas' },
    { n: 8, nombre: 'Números guardados como texto' }
  ];
  const REVISION_DE = { distinta: 1, fijo: 2, suma: 3, error: 4, meses: 5, sinuso: 6, literal: 6, calce: 7, texto: 8 };
  // dentro de un mismo nivel, primero lo que cambia un total sin que se vea
  const ORDEN_TIPO = ['suma', 'calce', 'distinta', 'fijo', 'literal', 'error', 'texto', 'meses', 'sinuso'];
  const ORDEN_NIVEL = { alta: 0, media: 1, baja: 2 };
  const NOMBRE_NIVEL = { alta: 'Alta', media: 'Media', baja: 'Baja' };
  // números que casi siempre son parte de la cuenta y no un supuesto escondido: 1 + tasa, ÷ 12 meses, × 100
  const CONSTANTES_COMUNES = new Set([0, 1, 12, 100, 1000]);

  // ------------------------------------------------------------------ texto y números
  const vacio = v => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
  const sinTildes = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');
  /** Minúsculas, sin tildes ni signos (deja el %), sin espacios dobles. */
  const normalizar = s => vacio(s) ? '' : sinTildes(String(s).toLowerCase()).replace(/[^a-z0-9%]+/g, ' ').trim();
  const mayuscula = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;

  /** 1234567.5 → «1.234.567,5» (punto de miles y coma decimal, como en Chile). */
  function miles(n, decimales = 0) {
    const s = Math.abs(n).toFixed(decimales);
    const [entero, dec] = s.split('.');
    const negativo = n < 0 && Number(s) !== 0;
    return (negativo ? '-' : '') + entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (dec ? ',' + dec : '');
  }

  /** Un número como se vería en la celda, con su formato (si es %, en porcentaje). */
  function formatoNumero(v, z) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return vacio(v) ? '' : String(v);
    const fmt = z && z !== 'General' ? String(z).split(';')[0].replace(/"[^"]*"/g, '') : '';
    const dec = (/\.([0#]+)/.exec(fmt) || [])[1];
    if (/%/.test(fmt)) return miles(v * 100, dec ? dec.length : 0) + ' %';
    if (/[0#]/.test(fmt)) return miles(v, dec ? dec.length : 0);
    if (Number.isInteger(v)) return miles(v, 0);
    const s = miles(v, Math.abs(v) >= 1 ? 2 : 4).replace(/,?0+$/, '');
    return s === '' || s === '-' ? '0' : s;
  }

  /** 0.03 → «3 %»; 0.025 → «2,5 %». */
  function formatoPorcentaje(v) {
    const p = Math.round(v * 100 * 100) / 100;
    return miles(p, Number.isInteger(p) ? 0 : (Number.isInteger(p * 10) ? 1 : 2)) + ' %';
  }

  /** Lee un número escrito como texto: «1.200», «$ 1.200», «12,5», «5 %», «1,200.50». Si no es un número, null. */
  function numeroEnTexto(s) {
    if (typeof s !== 'string') return null;
    let t = s.replace(/ /g, ' ').trim();
    if (!t || t.length > 22) return null;
    let pct = false;
    if (/%$/.test(t)) { pct = true; t = t.slice(0, -1).trim(); }
    t = t.replace(/^([-+]?)\s*\$\s*/, '$1').replace(/\s+/g, '');
    if (/^[-+]?0\d/.test(t)) return null;   // 007, 0123: parece un código, no un número
    let v = null;
    if (/^[-+]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) v = Number(t.replace(/\./g, '').replace(',', '.'));
    else if (/^[-+]?\d+(,\d+)?$/.test(t)) v = Number(t.replace(',', '.'));
    else if (/^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) v = Number(t.replace(/,/g, ''));
    else if (/^[-+]?\d+\.\d+$/.test(t)) v = Number(t);
    if (v === null || !Number.isFinite(v)) return null;
    return pct ? v / 100 : v;
  }

  // ------------------------------------------------------------------ direcciones de celda
  function colALetras(c) {
    let s = '';
    for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
  }
  function letrasACol(s) {
    let c = 0;
    for (const ch of String(s).toUpperCase()) c = c * 26 + (ch.charCodeAt(0) - 64);
    return c - 1;
  }
  /** (4, 1) → «B5». Filas y columnas parten en 0. */
  const dir = (fila, col) => colALetras(col) + (fila + 1);
  /** «B5» o «$B$5» → { fila: 4, col: 1 }. */
  function leerDir(a) {
    const m = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(String(a).trim());
    return m ? { fila: Number(m[2]) - 1, col: letrasACol(m[1]) } : null;
  }
  /** El nombre de la hoja como lo escribe Excel en una fórmula: con comillas si tiene espacios o signos. */
  function hojaEnFormula(nombre) {
    const n = String(nombre);
    return /^[A-Za-z_À-￿][\w.À-￿]*$/.test(n) && !/^[A-Za-z]{1,3}\d+$/.test(n) ? n : `'${n.replace(/'/g, "''")}'`;
  }
  const ubicacion = (hoja, celda) => `${hojaEnFormula(hoja)}!${celda}`;

  /** Celdas → «C6:M6» si van seguidas en una fila o columna; si no, «C6, E6, H9». */
  function textoRango(celdas) {
    if (!celdas.length) return '';
    if (celdas.length === 1) return dir(celdas[0].fila, celdas[0].col);
    const ord = [...celdas].sort((a, b) => a.fila - b.fila || a.col - b.col);
    const mismaFila = ord.every((c, i) => c.fila === ord[0].fila && c.col === ord[0].col + i);
    const mismaCol = ord.every((c, i) => c.col === ord[0].col && c.fila === ord[0].fila + i);
    if (mismaFila || mismaCol) return `${dir(ord[0].fila, ord[0].col)}:${dir(ord[ord.length - 1].fila, ord[ord.length - 1].col)}`;
    const lista = ord.slice(0, 6).map(c => dir(c.fila, c.col)).join(', ');
    return ord.length > 6 ? `${lista} y ${ord.length - 6} más` : lista;
  }

  // ------------------------------------------------------------------ errores de Excel
  const ERRORES = {
    '#NULL!': '#¡NULO!', '#DIV/0!': '#¡DIV/0!', '#VALUE!': '#¡VALOR!', '#REF!': '#¡REF!', '#NAME?': '#¿NOMBRE?',
    '#NUM!': '#¡NUM!', '#N/A': '#N/A', '#GETTING_DATA': '#OBTENIENDO_DATOS', '#SPILL!': '#¡DESBORDAMIENTO!', '#CALC!': '#¡CALC!'
  };
  /** «#DIV/0!» o «#¡DIV/0!» → «#DIV/0!». Si no es un error de Excel, null. */
  function errorCanonico(v) {
    if (typeof v !== 'string') return null;
    const s = v.trim().toUpperCase();
    if (ERRORES[s]) return s;
    for (const [en, es] of Object.entries(ERRORES)) if (es.toUpperCase() === s) return en;
    return null;
  }
  const errorEnEspanol = e => ERRORES[e] || e;

  // ------------------------------------------------------------------ fechas y meses
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const NUMERO_MES = {
    ene: 1, enero: 1, jan: 1, january: 1, feb: 2, febrero: 2, february: 2, mar: 3, marzo: 3, march: 3,
    abr: 4, abril: 4, apr: 4, april: 4, may: 5, mayo: 5, jun: 6, junio: 6, june: 6, jul: 7, julio: 7, july: 7,
    ago: 8, agosto: 8, aug: 8, august: 8, sep: 9, sept: 9, set: 9, septiembre: 9, setiembre: 9, september: 9,
    oct: 10, octubre: 10, october: 10, nov: 11, noviembre: 11, november: 11, dic: 12, diciembre: 12, dec: 12, december: 12
  };
  /** ¿El formato de número es de fecha (dd-mm-aaaa, mmm-yy…)? */
  function esFormatoFecha(z) {
    if (vacio(z) || /^general$/i.test(z)) return false;
    const s = String(z).split(';')[0].replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '');
    return /[dmy]/i.test(s) && !/[0#?]/.test(s);
  }
  /** Número de serie de Excel → { anio, mes, dia }. */
  function serialAFecha(n) {
    const d = new Date(Math.round((n - 25569) * 86400000));
    return { anio: d.getUTCFullYear(), mes: d.getUTCMonth() + 1, dia: d.getUTCDate() };
  }
  const dos = n => String(n).padStart(2, '0');
  const fechaISO = f => `${f.anio}-${dos(f.mes)}-${dos(f.dia)}`;

  /** Si la celda es un encabezado de mes («Enero», «ene-27», «01/2027» o una fecha), { mes, anio }. Si no, null. */
  function leerMes(c) {
    if (!c) return null;
    if (c.t === 'd') {
      const m = /^(\d{4})-(\d{2})/.exec(String(c.v));
      return m ? { mes: Number(m[2]), anio: Number(m[1]) } : null;
    }
    if (c.t !== 's' || vacio(c.v)) return null;
    const s = sinTildes(String(c.v).toLowerCase()).trim().replace(/\s+/g, ' ');
    const anio4 = a => a.length === 2 ? 2000 + Number(a) : Number(a);
    let m = /^([a-z]+)\.?(?:[\s\-/.']+(\d{2}|\d{4}))?$/.exec(s);
    if (m && NUMERO_MES[m[1]]) return { mes: NUMERO_MES[m[1]], anio: m[2] ? anio4(m[2]) : null };
    m = /^(\d{1,2})[/-](\d{4})$/.exec(s);
    if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) return { mes: Number(m[1]), anio: Number(m[2]) };
    m = /^(\d{4})[/-](\d{1,2})$/.exec(s);
    if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) return { mes: Number(m[2]), anio: Number(m[1]) };
    return null;
  }
  const nombreMes = (mes, anio) => mayuscula(MESES[mes - 1]) + (anio ? ' ' + anio : '');

  // ------------------------------------------------------------------ fórmulas: piezas
  const RE_ERROR = /^#(?:NULL!|DIV\/0!|VALUE!|REF!|NAME\?|NUM!|N\/A|GETTING_DATA|SPILL!|CALC!|FIELD!|BLOCKED!|CONNECT!|BUSY!|UNKNOWN!|EXTERNAL!|PYTHON!)/i;
  const RE_HOJA_CITADA = /^'((?:[^']|'')+)'!/;
  const RE_HOJA = /^((?:\[[^\]]*\])?[A-Za-z_À-￿][\w.À-￿]*(?::[A-Za-z_À-￿][\w.À-￿]*)?)!/;
  const RE_COLUMNAS = /^(\$?)([A-Za-z]{1,3}):(\$?)([A-Za-z]{1,3})(?![\w(.!])/;
  const RE_FILAS = /^(\$?)(\d+):(\$?)(\d+)(?![\w(.!])/;
  const RE_CELDA = /^(\$?)([A-Za-z]{1,3})(\$?)(\d+)(?![\w(.!])/;
  const RE_NUMERO = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/;
  const RE_FUNCION = /^((?:_xlfn\.|_xlws\.)?[A-Za-z_][\w.]*)\(/;
  const RE_NOMBRE = /^[A-Za-z_\\À-￿][\w.À-￿]*(?:\[[^\]]*\])*/;
  const MAX_COL = 16383, MAX_FILA = 1048575;

  function leerReferencia(r) {
    let m;
    if ((m = RE_COLUMNAS.exec(r))) {
      const a = letrasACol(m[2]), b = letrasACol(m[4]);
      if (a > MAX_COL || b > MAX_COL) return null;
      return { largo: m[0].length, clase: 'columnas', a: { fila: null, col: a, af: false, ac: !!m[1] }, b: { fila: null, col: b, af: false, ac: !!m[3] } };
    }
    if ((m = RE_FILAS.exec(r))) {
      return { largo: m[0].length, clase: 'filas', a: { fila: Number(m[2]) - 1, col: null, af: !!m[1], ac: false }, b: { fila: Number(m[4]) - 1, col: null, af: !!m[3], ac: false } };
    }
    if ((m = RE_CELDA.exec(r))) {
      const parte = x => ({ fila: Number(x[4]) - 1, col: letrasACol(x[2]), af: !!x[3], ac: !!x[1] });
      const a = parte(m);
      if (a.col > MAX_COL || a.fila > MAX_FILA || a.fila < 0) return null;
      const largo = m[0].length;
      const m2 = r[largo] === ':' ? RE_CELDA.exec(r.slice(largo + 1)) : null;
      if (m2) return { largo: largo + 1 + m2[0].length, clase: 'rango', a, b: parte(m2) };
      return { largo, clase: 'celda', a, b: null };
    }
    return null;
  }

  /** Separa una fórmula en piezas: referencias, números, textos, funciones, nombres y signos. */
  function tokenizar(formula) {
    const s = String(formula || '').replace(/^\s*=/, '');
    const tokens = [];
    let i = 0, m;
    while (i < s.length) {
      const resto = s.slice(i);
      if ((m = /^\s+/.exec(resto))) { tokens.push({ tipo: 'esp', texto: m[0] }); i += m[0].length; continue; }
      if (resto[0] === '"') {
        m = /^"(?:[^"]|"")*"?/.exec(resto);
        tokens.push({ tipo: 'str', texto: m[0] }); i += m[0].length; continue;
      }
      if ((m = RE_ERROR.exec(resto))) { tokens.push({ tipo: 'err', texto: m[0].toUpperCase() }); i += m[0].length; continue; }
      let hoja = null, hojaTexto = '';
      if ((m = RE_HOJA_CITADA.exec(resto))) { hoja = m[1].replace(/''/g, "'"); hojaTexto = m[0]; }
      else if ((m = RE_HOJA.exec(resto))) { hoja = m[1]; hojaTexto = m[0]; }
      const r = resto.slice(hojaTexto.length);
      const ref = leerReferencia(r);
      if (ref) {
        const { largo, ...datos } = ref;
        tokens.push({ tipo: 'ref', hoja, hojaTexto, ...datos });
        i += hojaTexto.length + largo; continue;
      }
      if (hoja !== null) {
        if ((m = RE_ERROR.exec(r))) { tokens.push({ tipo: 'err', texto: m[0].toUpperCase(), hoja, hojaTexto }); i += hojaTexto.length + m[0].length; continue; }
        if ((m = RE_NOMBRE.exec(r))) { tokens.push({ tipo: 'nombre', texto: m[0], hoja, hojaTexto }); i += hojaTexto.length + m[0].length; continue; }
      }
      if ((m = RE_NUMERO.exec(resto))) {
        const pct = resto[m[0].length] === '%';
        tokens.push({ tipo: 'num', texto: m[0], valor: Number(m[0]), pct });
        i += m[0].length + (pct ? 1 : 0); continue;
      }
      if ((m = RE_FUNCION.exec(resto))) {
        tokens.push({ tipo: 'fn', texto: m[1], nombre: m[1].replace(/^_xl(?:fn|ws)\./i, '').toUpperCase() });
        tokens.push({ tipo: 'op', texto: '(' });
        i += m[0].length; continue;
      }
      if ((m = /^(TRUE|FALSE)(?![\w(.])/i.exec(resto))) { tokens.push({ tipo: 'bool', texto: m[0].toUpperCase() }); i += m[0].length; continue; }
      if ((m = RE_NOMBRE.exec(resto)) && m[0]) { tokens.push({ tipo: 'nombre', texto: m[0], hoja: null, hojaTexto: '' }); i += m[0].length; continue; }
      if ((m = /^(<>|<=|>=)/.exec(resto))) { tokens.push({ tipo: 'op', texto: m[0] }); i += 2; continue; }
      tokens.push({ tipo: 'op', texto: resto[0] }); i += 1;
    }
    return tokens;
  }

  function refATexto(t) {
    if (t.invalida) return (t.hojaTexto || '') + '#REF!';
    const p = x => (x.col === null ? '' : (x.ac ? '$' : '') + colALetras(x.col)) + (x.fila === null ? '' : (x.af ? '$' : '') + (x.fila + 1));
    return (t.hojaTexto || '') + p(t.a) + (t.b ? ':' + p(t.b) : '');
  }
  function tokensATexto(tokens) {
    return tokens.map(t => {
      if (t.tipo === 'ref') return refATexto(t);
      if (t.tipo === 'num') return t.texto + (t.pct ? '%' : '');
      if (t.tipo === 'err' || t.tipo === 'nombre') return (t.hojaTexto || '') + t.texto;
      return t.texto;
    }).join('');
  }

  /** La fórmula copiada df filas más abajo y dc columnas a la derecha, como lo hace Excel al copiar y pegar. */
  function trasladarFormula(formula, df, dc) {
    return tokensATexto(tokenizar(formula).map(t => {
      if (t.tipo !== 'ref') return t;
      const mover = x => {
        const y = { ...x };
        if (y.fila !== null && !y.af) y.fila += df;
        if (y.col !== null && !y.ac) y.col += dc;
        return y;
      };
      const a = mover(t.a), b = t.b ? mover(t.b) : null;
      const fuera = [a, b].filter(Boolean).some(x => (x.fila !== null && (x.fila < 0 || x.fila > MAX_FILA)) || (x.col !== null && (x.col < 0 || x.col > MAX_COL)));
      return { ...t, a, b, invalida: fuera };
    }));
  }

  // Nombres de funciones como los muestra Excel en español
  const FUNCIONES_ES = {
    SUM: 'SUMA', ROUND: 'REDONDEAR', ROUNDUP: 'REDONDEAR.MAS', ROUNDDOWN: 'REDONDEAR.MENOS', IF: 'SI', IFERROR: 'SI.ERROR',
    IFS: 'SI.CONJUNTO', AND: 'Y', OR: 'O', NOT: 'NO', VLOOKUP: 'BUSCARV', HLOOKUP: 'BUSCARH', XLOOKUP: 'BUSCARX',
    LOOKUP: 'BUSCAR', INDEX: 'INDICE', MATCH: 'COINCIDIR', AVERAGE: 'PROMEDIO', AVERAGEIF: 'PROMEDIO.SI', COUNT: 'CONTAR',
    COUNTA: 'CONTARA', COUNTIF: 'CONTAR.SI', COUNTIFS: 'CONTAR.SI.CONJUNTO', SUMIF: 'SUMAR.SI', SUMIFS: 'SUMAR.SI.CONJUNTO',
    SUMPRODUCT: 'SUMAPRODUCTO', SUBTOTAL: 'SUBTOTALES', EDATE: 'FECHA.MES', EOMONTH: 'FIN.MES', DATE: 'FECHA', YEAR: 'AÑO',
    MONTH: 'MES', DAY: 'DIA', TODAY: 'HOY', TEXT: 'TEXTO', OFFSET: 'DESREF', INDIRECT: 'INDIRECTO', ISERROR: 'ESERROR',
    ISBLANK: 'ESBLANCO', CONCATENATE: 'CONCATENAR', LEFT: 'IZQUIERDA', RIGHT: 'DERECHA', MID: 'EXTRAE', LEN: 'LARGO',
    PMT: 'PAGO', NPV: 'VNA', IRR: 'TIR', POWER: 'POTENCIA', SQRT: 'RAIZ', MOD: 'RESIDUO', INT: 'ENTERO', NA: 'NOD'
  };

  /** La fórmula como la ve Excel en español: «=SUMA(B5:M5)», «=REDONDEAR(B5*1,02;0)». */
  function enEspanol(formula) {
    if (vacio(formula)) return '';
    let llaves = 0;
    return '=' + tokenizar(formula).map(t => {
      switch (t.tipo) {
        case 'fn': return FUNCIONES_ES[t.nombre] || t.texto.replace(/^_xl(?:fn|ws)\./i, '');
        case 'num': return t.texto.replace('.', ',') + (t.pct ? '%' : '');
        case 'bool': return t.texto === 'TRUE' ? 'VERDADERO' : 'FALSO';
        case 'err': return (t.hojaTexto || '') + errorEnEspanol(t.texto);
        case 'ref': return refATexto(t);
        case 'nombre': return (t.hojaTexto || '') + t.texto;
        case 'op':
          if (t.texto === '{') llaves++;
          if (t.texto === '}') llaves--;
          return t.texto === ',' && !llaves ? ';' : t.texto;
        default: return t.texto;
      }
    }).join('');
  }

  const normalizarHoja = s => String(s).trim().toLowerCase();

  /** La fórmula «en relativo» (como R1C1 en Excel): dos celdas con la misma firma son la misma fórmula copiada. */
  function firma(tokens, fila, col, hojaHost) {
    const host = normalizarHoja(hojaHost || '');
    return tokens.filter(t => t.tipo !== 'esp').map(t => {
      switch (t.tipo) {
        case 'ref': {
          const h = t.hoja !== null && t.hoja !== undefined && normalizarHoja(t.hoja) !== host ? normalizarHoja(t.hoja) + '!' : '';
          const p = x => (x.fila === null ? '' : x.af ? 'R' + x.fila : 'R[' + (x.fila - fila) + ']')
            + (x.col === null ? '' : x.ac ? 'C' + x.col : 'C[' + (x.col - col) + ']');
          return h + p(t.a) + (t.b ? ':' + p(t.b) : '');
        }
        case 'num': return '#' + (t.pct ? t.valor / 100 : t.valor);
        case 'fn': return t.nombre;
        case 'nombre': return (t.hoja ? normalizarHoja(t.hoja) + '!' : '') + t.texto.toUpperCase();
        case 'bool': case 'err': return t.texto.toUpperCase();
        default: return t.texto;
      }
    }).join(' ');
  }

  /** La forma de la fórmula: las mismas funciones, signos y números, con las referencias borradas. */
  function forma(tokens, hojaHost) {
    const host = normalizarHoja(hojaHost || '');
    return tokens.filter(t => t.tipo !== 'esp').map(t => {
      if (t.tipo !== 'ref') return firma([t], 0, 0, hojaHost);
      const h = t.hoja !== null && t.hoja !== undefined && normalizarHoja(t.hoja) !== host ? '@' + normalizarHoja(t.hoja) : '';
      let k = 'REF';
      if (t.b) k = t.clase !== 'rango' ? 'RANGO' : t.a.fila === t.b.fila ? 'RANGO_H' : t.a.col === t.b.col ? 'RANGO_V' : 'RANGO';
      return k + h;
    }).join(' ');
  }

  // ------------------------------------------------------------------ el libro
  function celdaNeutra(x) {
    if (x === null || x === undefined) return null;
    if (typeof x === 'number') return { t: 'n', v: x, f: null, z: null };
    if (typeof x === 'boolean') return { t: 'b', v: x, f: null, z: null };
    if (x instanceof Date) return { t: 'd', v: fechaISO({ anio: x.getFullYear(), mes: x.getMonth() + 1, dia: x.getDate() }), f: null, z: null };
    if (typeof x === 'string') {
      if (/^=./.test(x)) return { t: 'z', v: null, f: x.slice(1), z: null };
      if (/^#/.test(x.trim()) && errorCanonico(x)) return { t: 'e', v: errorCanonico(x), f: null, z: null };
      return { t: 's', v: x, f: null, z: null };
    }
    if (typeof x === 'object') {
      const f = vacio(x.f) ? null : String(x.f).replace(/^\s*=/, '');
      let v = x.v === undefined ? null : x.v, t = x.t;
      if (v instanceof Date) { v = fechaISO({ anio: v.getFullYear(), mes: v.getMonth() + 1, dia: v.getDate() }); t = 'd'; }
      if (!t || t === 'str') {
        if (v === null) t = 'z';
        else if (typeof v === 'number') t = 'n';
        else if (typeof v === 'boolean') t = 'b';
        else if (typeof v === 'string' && /^#/.test(v.trim()) && errorCanonico(v)) t = 'e';
        else t = 's';
      }
      if (t === 'e') v = errorCanonico(String(v)) || '#N/A';
      if (t === 'n' && typeof v !== 'number') {
        const n = v === null || v === '' ? NaN : Number(v);   // Number(null) sería 0: una fórmula sin valor guardado no vale 0
        v = Number.isFinite(n) ? n : null;
        if (v === null) t = 'z';
      }
      return { t, v, f, z: x.z || null };
    }
    return null;
  }

  function prepararLibro(entrada) {
    const hojas = ((entrada && entrada.hojas) || []).map((h, indice) => {
      const mapa = new Map();
      const hoja = { nombre: String(h.nombre), indice, mapa };
      const poner = (fila, col, x) => {
        const c = celdaNeutra(x);
        if (!c) return;
        if (!c.f && (c.t === 'z' || (c.t === 's' && vacio(c.v)))) return;   // vacía
        Object.assign(c, { fila, col, dir: dir(fila, col), hoja: hoja.nombre, h: hoja });
        mapa.set(fila * 16384 + col, c);
      };
      if (h.celdas) for (const [k, x] of Object.entries(h.celdas)) { const p = leerDir(k); if (p) poner(p.fila, p.col, x); }
      if (h.filas) {
        const o = leerDir(h.desde || 'A1');
        h.filas.forEach((fila, i) => (fila || []).forEach((x, j) => poner(o.fila + i, o.col + j, x)));
      }
      hoja.celdas = [...mapa.values()].sort((a, b) => a.fila - b.fila || a.col - b.col);
      hoja.formulas = hoja.celdas.filter(c => c.f);
      hoja.get = (fila, col) => fila < 0 || col < 0 ? null : mapa.get(fila * 16384 + col) || null;
      return hoja;
    });
    return { hojas, nombres: (entrada && entrada.nombres) || [] };
  }

  const esFormula = c => !!(c && c.f);
  const esNumeroEscrito = c => !!(c && !c.f && c.t === 'n' && typeof c.v === 'number');
  const tieneNumero = c => !!(c && c.t === 'n' && typeof c.v === 'number');
  const esTextoCelda = c => !!(c && c.t === 's' && !vacio(c.v));
  const tokensDe = c => c._tokens || (c._tokens = tokenizar(c.f));
  const firmaDe = c => c._firma !== undefined ? c._firma : (c._firma = firma(tokensDe(c), c.fila, c.col, c.hoja));
  const formaDe = c => c._forma !== undefined ? c._forma : (c._forma = forma(tokensDe(c), c.hoja));
  const sinEspacios = tokens => tokens.filter(t => t.tipo !== 'esp');

  /** El texto más cercano a la izquierda en la misma fila (la etiqueta de la fila). */
  function etiquetaFila(h, fila, col) {
    for (let c = col - 1; c >= 0; c--) { const x = h.get(fila, c); if (esTextoCelda(x)) return String(x.v).trim(); }
    return '';
  }
  /** El texto (o fecha) más cercano hacia arriba en la misma columna (el encabezado de la columna). */
  function encabezado(h, fila, col) {
    for (let f = fila - 1; f >= Math.max(0, fila - 80); f--) {
      const x = h.get(f, col);
      if (esTextoCelda(x)) return String(x.v).trim();
      if (x && x.t === 'd') { const m = leerMes(x); return m ? nombreMes(m.mes, m.anio) : String(x.v); }
    }
    return '';
  }
  /** «Comisiones de venta · Julio»: la fila y el mes o total de la columna, para ubicarse. */
  function contexto(h, c) {
    const partes = [];
    const et = etiquetaFila(h, c.fila, c.col);
    if (et) partes.push(et);
    const enc = encabezado(h, c.fila, c.col);
    if (enc && (leerMes({ t: 's', v: enc }) || /total/i.test(enc) || /^\d{4}$/.test(enc))) partes.push(enc);
    return partes.join(' · ');
  }
  const conContexto = (h, c) => { const k = contexto(h, c); return `${ubicacion(h.nombre, c.dir)}${k ? ` (${k})` : ''}`; };
  const valorTexto = c => c.t === 'n' ? formatoNumero(c.v, c.z) : c.t === 'e' ? errorEnEspanol(c.v) : String(c.v ?? '');

  // ------------------------------------------------------------------ contexto de la revisión
  const RE_HOJA_SUPUESTOS = /supuesto|parametro|premisa|hipotesis|input|driver|variables|bases/;

  /** La primera hoja que por el nombre parece de supuestos («Supuestos», «Parámetros», «Premisas»…). */
  function detectarHojaSupuestos(entrada) {
    const hojas = (entrada && entrada.hojas) || [];
    const h = hojas.find(x => RE_HOJA_SUPUESTOS.test(normalizar(x.nombre)));
    return h ? String(h.nombre) : null;
  }

  function prepararContexto(libro, opciones) {
    const ctx = { libro, hojas: libro.hojas, cacheRects: new Map() };
    const porNombre = new Map(libro.hojas.map(h => [normalizarHoja(h.nombre), h]));
    ctx.hoja = nombre => porNombre.get(normalizarHoja(nombre)) || null;

    // nombres definidos (Excel: Fórmulas > Administrador de nombres)
    ctx.nombres = new Map();
    for (const n of libro.nombres) {
      if (!n || vacio(n.nombre) || /^_xlnm\./i.test(n.nombre)) continue;
      const ambito = n.hoja ? normalizarHoja(n.hoja) : '';
      ctx.nombres.set(`${ambito}|${String(n.nombre).toUpperCase()}`, String(n.ref || '').replace(/^=/, ''));
    }

    let sup;
    if (opciones && Object.prototype.hasOwnProperty.call(opciones, 'hojaSupuestos')) sup = opciones.hojaSupuestos ? ctx.hoja(opciones.hojaSupuestos) : null;
    else { const n = detectarHojaSupuestos(libro); sup = n ? ctx.hoja(n) : null; }
    ctx.supuestos = sup;
    ctx.usaIndirecto = libro.hojas.some(h => h.formulas.some(c => /\b(INDIRECT|OFFSET)\s*\(/i.test(c.f)));
    return ctx;
  }

  /** Los rectángulos de celdas que nombra una pieza de fórmula (referencia o nombre definido). */
  function rectsDeToken(ctx, t, hojaHost, profundidad = 0) {
    if (t.tipo === 'ref') {
      const nombreHoja = t.hoja === null || t.hoja === undefined ? hojaHost : t.hoja;
      if (/^\[/.test(nombreHoja) || /:/.test(nombreHoja)) return [];   // otro libro o varias hojas a la vez
      const h = ctx.hoja(nombreHoja);
      if (!h || t.invalida) return [];
      const b = t.b || t.a;
      const f1 = t.a.fila === null ? 0 : Math.min(t.a.fila, b.fila), f2 = t.a.fila === null ? Infinity : Math.max(t.a.fila, b.fila);
      const c1 = t.a.col === null ? 0 : Math.min(t.a.col, b.col), c2 = t.a.col === null ? Infinity : Math.max(t.a.col, b.col);
      return [{ h, f1, f2, c1, c2 }];
    }
    if (t.tipo === 'nombre' && profundidad < 3) {
      const nombre = t.texto.toUpperCase();
      const ambito = normalizarHoja(t.hoja || hojaHost);
      const ref = ctx.nombres.get(`${ambito}|${nombre}`) ?? ctx.nombres.get(`|${nombre}`);
      if (ref === undefined) return [];
      return tokenizar(ref).flatMap(u => rectsDeToken(ctx, u, t.hoja || hojaHost, profundidad + 1));
    }
    return [];
  }
  function rectsDeCelda(ctx, c) {
    if (!c.f) return [];
    if (!c._rects) c._rects = tokensDe(c).flatMap(t => rectsDeToken(ctx, t, c.hoja));
    return c._rects;
  }
  const dentro = (c, r) => c.h === r.h && c.fila >= r.f1 && c.fila <= r.f2 && c.col >= r.c1 && c.col <= r.c2;
  const textoRect = r => {
    const a = dir(r.f1, r.c1), b = dir(r.f2, r.c2);
    return a === b ? a : `${a}:${b}`;
  };

  /** Las sumas de una fórmula: por cada SUM(…), las referencias que van directo como argumento. */
  function sumasDe(tokens) {
    const out = [];
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (t.tipo !== 'fn' || t.nombre !== 'SUM') continue;
      let prof = 0;
      const refs = [];
      for (let j = i + 1; j < tokens.length; j++) {
        const u = tokens[j];
        if (u.tipo === 'op' && u.texto === '(') { prof++; continue; }
        if (u.tipo === 'op' && u.texto === ')') { prof--; if (prof === 0) break; continue; }
        if (prof === 1 && u.tipo === 'ref') refs.push(u);
      }
      out.push(refs);
    }
    return out;
  }

  /** Todas las sumas del libro: { celda, rects } (se usa para saber si un número como texto queda fuera de un total). */
  function sumasDelLibro(ctx) {
    if (ctx._sumas) return ctx._sumas;
    ctx._sumas = [];
    for (const h of ctx.hojas) for (const c of h.formulas) {
      for (const refs of sumasDe(tokensDe(c))) {
        const rects = refs.flatMap(t => rectsDeToken(ctx, t, c.hoja));
        if (rects.length) ctx._sumas.push({ celda: c, rects });
      }
    }
    return ctx._sumas;
  }

  // ------------------------------------------------------------------ líneas de meses (encabezados)
  /** Filas (o columnas) con 3 o más encabezados de mes que van, en su mayoría, en orden. */
  function lineasDeMeses(h) {
    if (h._meses) return h._meses;
    const lineas = [];
    const buscar = (eje, claveLinea, posicion) => {
      const grupos = new Map();
      for (const c of h.celdas) {
        const m = leerMes(c);
        if (!m) continue;
        const k = claveLinea(c);
        if (!grupos.has(k)) grupos.set(k, []);
        grupos.get(k).push({ c, ...m });
      }
      for (const lista of grupos.values()) {
        lista.sort((a, b) => posicion(a.c) - posicion(b.c));
        // tramos sin huecos grandes (se admite una columna entre medio, por ejemplo «T1»)
        let tramo = [];
        const cerrar = () => {
          if (tramo.length >= 3) {
            // un encabezado avanza de a un mes (o repite o salta uno, que es justo lo que se busca);
            // una columna de datos con meses («mes de pago») salta para cualquier lado
            const cerca = (a, b) => (b.mes - a.mes + 12) % 12 <= 2;
            const pasos = tramo.slice(1).filter((x, i) => cerca(tramo[i], x)).length;
            if (pasos >= (tramo.length - 1) / 2) lineas.push({ eje, celdas: tramo });
          }
          tramo = [];
        };
        for (const x of lista) {
          if (tramo.length && posicion(x.c) - posicion(tramo[tramo.length - 1].c) > 2) cerrar();
          tramo.push(x);
        }
        cerrar();
      }
    };
    buscar('fila', c => c.fila, c => c.col);
    buscar('columna', c => c.col, c => c.fila);
    h._meses = lineas;
    return lineas;
  }
  /** En qué sentido corren los meses en la hoja: a lo ancho ('fila', lo común) o hacia abajo ('columna'). */
  function ejeTiempo(h) {
    const l = lineasDeMeses(h);
    if (l.some(x => x.eje === 'fila')) return 'fila';
    if (l.some(x => x.eje === 'columna')) return 'columna';
    return 'fila';
  }

  // ------------------------------------------------------------------ 1. fórmulas distintas a sus vecinas
  const EJES = [{ df: 0, dc: 1, nombre: 'fila' }, { df: 1, dc: 0, nombre: 'columna' }];
  const RE_TOTAL = /\btotal|\bsubtotal|promedio|acumulad|\bvar\b|variacion|%/;

  function revisarDistintas(ctx) {
    const out = [];
    for (const h of ctx.hojas) {
      for (const x of h.formulas) {
        const fx = firmaDe(x);
        for (const e of EJES) {
          const prev = h.get(x.fila - e.df, x.col - e.dc), next = h.get(x.fila + e.df, x.col + e.dc);
          const prev2 = h.get(x.fila - 2 * e.df, x.col - 2 * e.dc);
          let modelo = null, vecinas = null, nivel = null;
          if (esFormula(prev) && esFormula(next) && firmaDe(prev) === firmaDe(next) && fx !== firmaDe(prev)) {
            // entre dos vecinas iguales
            const igual = formaDe(x) === formaDe(prev);
            if (!igual && e.nombre === 'columna') continue;   // hacia abajo, cada fila suele ser una partida distinta
            modelo = prev; vecinas = [prev, next]; nivel = igual ? 'alta' : 'media';
          } else if (esFormula(prev) && esFormula(prev2) && firmaDe(prev) === firmaDe(prev2) && fx !== firmaDe(prev)
            && formaDe(x) === formaDe(prev) && !(esFormula(next) && firmaDe(next) === fx)
            && !RE_TOTAL.test(normalizar(e.nombre === 'fila' ? encabezado(h, x.fila, x.col) : etiquetaFila(h, x.fila, x.col)))) {
            // al final de una serie: la misma fórmula, pero apuntando a otra parte
            modelo = prev; vecinas = [prev2, prev]; nivel = 'alta';
          }
          if (modelo) {
            out.push({ tipo: 'distinta', h, celdas: [x], nivel, clave: fx, datos: { modelo, vecinas, igual: nivel === 'alta' } });
            break;
          }
        }
      }
    }
    return out;
  }

  // ------------------------------------------------------------------ 2. números escritos a mano entre fórmulas
  function revisarFijos(ctx) {
    const out = [];
    for (const h of ctx.hojas) {
      const tiempo = ejeTiempo(h);
      for (const x of h.celdas) {
        if (!esNumeroEscrito(x)) continue;
        for (const e of EJES) {
          const prev = h.get(x.fila - e.df, x.col - e.dc), next = h.get(x.fila + e.df, x.col + e.dc);
          const prev2 = h.get(x.fila - 2 * e.df, x.col - 2 * e.dc);
          const enTiempo = e.nombre === tiempo;
          let modelo = null, vecinas = null;
          if (esFormula(prev) && esFormula(next) && firmaDe(prev) === firmaDe(next)) {
            if (!enTiempo) {
              // fuera del sentido de los meses: una fila entera escrita a mano entre filas con fórmula es normal (son datos)
              const lados = e.nombre === 'columna' ? [h.get(x.fila, x.col - 1), h.get(x.fila, x.col + 1)] : [h.get(x.fila - 1, x.col), h.get(x.fila + 1, x.col)];
              if (lados.some(esNumeroEscrito)) continue;
            }
            modelo = prev; vecinas = [prev, next];
          } else if (enTiempo && esFormula(prev) && esFormula(prev2) && firmaDe(prev) === firmaDe(prev2)) {
            modelo = prev; vecinas = [prev2, prev];   // la serie de fórmulas termina en un número escrito
          }
          if (modelo) { out.push({ tipo: 'fijo', h, celdas: [x], nivel: 'alta', clave: 'fijo', datos: { modelo, vecinas } }); break; }
        }
      }
    }
    return out;
  }

  // ------------------------------------------------------------------ 3. sumas que dejan fuera celdas o cuentan dos veces
  function revisarSumas(ctx) {
    const out = [];
    for (const h of ctx.hojas) {
      for (const x of h.formulas) {
        const tokens = tokensDe(x);
        let listo = false;
        for (const refs of sumasDe(tokens)) {
          if (listo) break;
          const conRect = refs.map(t => ({ t, rects: rectsDeToken(ctx, t, x.hoja) })).filter(r => r.rects.length);
          const todos = conRect.flatMap(r => r.rects);
          const incluida = c => todos.some(r => dentro(c, r));
          // a) deja fuera la celda de al lado
          for (const { t, rects } of conRect) {
            const r = rects[0];
            if (!Number.isFinite(r.f2) || !Number.isFinite(r.c2)) continue;
            const horizontal = r.f1 === r.f2 && r.c2 > r.c1, vertical = r.c1 === r.c2 && r.f2 > r.f1;
            if (!horizontal && !vertical) continue;
            const candidatas = horizontal ? [r.h.get(r.f1, r.c1 - 1), r.h.get(r.f1, r.c2 + 1)] : [r.h.get(r.f1 - 1, r.c1), r.h.get(r.f2 + 1, r.c1)];
            for (const y of candidatas) {
              if (!y || y === x || incluida(y)) continue;
              const numerica = tieneNumero(y) || (y.f && y.t === 'z');
              if (!numerica || y.t === 'd' || esFormatoFecha(y.z)) continue;
              if (y.f && sumasDe(tokensDe(y)).length) continue;                       // es otro total: está bien que quede fuera
              const marca = horizontal ? encabezado(r.h, y.fila, y.col) : etiquetaFila(r.h, y.fila, y.col);
              if (RE_TOTAL.test(normalizar(marca))) continue;
              if (vertical && !y.f && Number.isInteger(y.v) && y.v >= 1900 && y.v <= 2100) continue;   // un año de encabezado
              const tiempo = ejeTiempo(r.h);
              if ((horizontal && tiempo === 'fila') || (vertical && tiempo === 'columna')) {
                // una suma de meses: lo que queda fuera también tiene que ser un mes
                const marcaDe = (f, k) => horizontal ? encabezado(r.h, f, k) : etiquetaFila(r.h, f, k);
                const meses = [];
                for (let f = r.f1; f <= r.f2; f++) for (let k = r.c1; k <= r.c2; k++) meses.push(leerMes({ t: 's', v: marcaDe(f, k) }));
                if (meses.filter(Boolean).length > meses.length / 2 && !leerMes({ t: 's', v: marca })) continue;
              } else {
                // una suma de partidas: la celda de al lado tiene que ser del mismo tipo que la del borde de la suma
                // (las dos escritas, o las dos con la misma forma de fórmula) y no ser un dato que usan las de adentro
                // (por ejemplo, la fila de ventas justo encima de los costos que se calculan con ella)
                const borde = horizontal ? r.h.get(r.f1, y.col < r.c1 ? r.c1 : r.c2) : r.h.get(y.fila < r.f1 ? r.f1 : r.f2, r.c1);
                const clase = z => !z ? '' : z.f ? 'f:' + formaDe(z) : 'n';
                if (clase(borde) !== clase(y)) continue;
                let usada = false;
                for (let f = r.f1; f <= r.f2 && !usada; f++) for (let k = r.c1; k <= r.c2 && !usada; k++) {
                  const z = r.h.get(f, k);
                  if (z && z.f && rectsDeCelda(ctx, z).some(rr => dentro(y, rr))) usada = true;
                }
                if (usada) continue;
              }
              out.push({ tipo: 'suma', h, celdas: [x], nivel: 'alta', clave: 'fuera', datos: { modo: 'fuera', token: t, rect: r, y, marca } });
              listo = true; break;
            }
            if (listo) break;
          }
          if (listo) break;
          // b) adentro hay otro total: se cuenta dos veces
          for (const r of todos) {
            const area = (r.f2 - r.f1 + 1) * (r.c2 - r.c1 + 1);
            if (!Number.isFinite(area) || area > 20000) continue;
            const horizontal = r.f1 === r.f2;
            const adentro = [];
            for (let f = r.f1; f <= r.f2; f++) for (let k = r.c1; k <= r.c2; k++) { const z = r.h.get(f, k); if (z) adentro.push(z); }
            for (const z of adentro) {
              if (z === x || !(tieneNumero(z) || z.f)) continue;
              let motivo = null;
              if (z.f) {
                const internas = sumasDe(tokensDe(z)).flatMap(refsZ => refsZ.flatMap(u => rectsDeToken(ctx, u, z.hoja)));
                if (internas.length && internas.every(ri => todos.some(ro => ro.h === ri.h && ri.f1 >= ro.f1 && ri.f2 <= ro.f2 && ri.c1 >= ro.c1 && ri.c2 <= ro.c2))) motivo = 'suma';
              }
              const marca = horizontal ? encabezado(r.h, z.fila, z.col) : etiquetaFila(r.h, z.fila, z.col);
              if (!motivo && /^(sub ?)?total\b/.test(normalizar(marca))) motivo = 'etiqueta';
              if (motivo) {
                out.push({ tipo: 'suma', h, celdas: [x], nivel: 'alta', clave: 'doble', datos: { modo: 'doble', rect: r, z, marca } });
                listo = true; break;
              }
            }
            if (listo) break;
          }
        }
      }
    }
    return out;
  }

  /** La fórmula con la suma estirada hasta incluir la celda y. */
  function sumaCorregida(x, token, y) {
    const tokens = tokensDe(x).map(t => {
      if (t !== token) return t;
      const a = { ...t.a }, b = { ...(t.b || t.a) };
      const extremos = [a, b];
      if (y.col < Math.min(a.col, b.col)) extremos.find(p => p.col === Math.min(a.col, b.col)).col = y.col;
      else if (y.col > Math.max(a.col, b.col)) extremos.find(p => p.col === Math.max(a.col, b.col)).col = y.col;
      else if (y.fila < Math.min(a.fila, b.fila)) extremos.find(p => p.fila === Math.min(a.fila, b.fila)).fila = y.fila;
      else if (y.fila > Math.max(a.fila, b.fila)) extremos.find(p => p.fila === Math.max(a.fila, b.fila)).fila = y.fila;
      return { ...t, a, b, clase: 'rango' };
    });
    return tokensATexto(tokens);
  }

  // ------------------------------------------------------------------ 4. errores
  function revisarErrores(ctx) {
    const out = [];
    const errores = ctx.hojas.flatMap(h => h.celdas.filter(c => c.t === 'e'));
    // sin el valor guardado no se ve el error, pero un #REF! escrito en la fórmula se ve igual
    for (const h of ctx.hojas) for (const c of h.celdas) {
      if (c.f && c.t !== 'e' && vacio(c.v) && tokensDe(c).some(t => t.tipo === 'err' && /#REF!/i.test(t.texto))) {
        out.push({ tipo: 'error', h: c.h, celdas: [c], nivel: 'alta', clave: 'raiz', datos: { raiz: true, enFormula: '#REF!' } });
      }
    }
    if (!errores.length) return out;
    const origen = c => {
      if (!c.f) return null;
      for (const r of rectsDeCelda(ctx, c)) for (const e of errores) if (e !== c && dentro(e, r)) return e;
      return null;
    };
    const arrastres = new Map();
    for (const c of errores) {
      const o = origen(c);
      if (!o) { out.push({ tipo: 'error', h: c.h, celdas: [c], nivel: 'alta', clave: 'raiz', datos: { raiz: true } }); continue; }
      let raiz = o;
      const vistos = new Set([c]);
      for (;;) { vistos.add(raiz); const s = origen(raiz); if (!s || vistos.has(s)) break; raiz = s; }
      const k = `${c.h.indice}|${raiz.hoja}|${raiz.dir}`;
      if (!arrastres.has(k)) arrastres.set(k, { h: c.h, raiz, celdas: [] });
      arrastres.get(k).celdas.push(c);
    }
    for (const g of arrastres.values()) out.push({ tipo: 'error', h: g.h, celdas: g.celdas, nivel: 'media', clave: 'arrastre', datos: { raiz: false, origen: g.raiz } });
    return out;
  }

  /** En un #¡DIV/0!, la celda por la que se divide (si está vacía o en 0). */
  function divisorEnCero(ctx, x) {
    if (!x.f) return null;
    const t = sinEspacios(tokensDe(x));
    for (let i = 0; i < t.length - 1; i++) {
      if (t[i].tipo !== 'op' || t[i].texto !== '/' || t[i + 1].tipo !== 'ref' || t[i + 1].b) continue;
      const r = rectsDeToken(ctx, t[i + 1], x.hoja)[0];
      if (!r) continue;
      const d = r.h.get(r.f1, r.c1);
      if (!d || d.v === null || d.v === 0 || (d.t === 's' && vacio(d.v))) return { h: r.h, celda: d, fila: r.f1, col: r.c1 };
    }
    return null;
  }

  // ------------------------------------------------------------------ 5. meses repetidos o saltados
  function revisarMeses(ctx) {
    const out = [];
    for (const h of ctx.hojas) {
      for (const linea of lineasDeMeses(h)) {
        const conAnio = linea.celdas.every(x => x.anio);
        const clave = x => conAnio ? x.anio * 12 + (x.mes - 1) : x.mes;
        let vistos = new Map(), prev = null;
        for (const x of linea.celdas) {
          const k = clave(x);
          if (!prev) { prev = { k, x }; vistos.set(k, x); continue; }
          const esperado = conAnio ? prev.k + 1 : (prev.k % 12) + 1;
          if (k === esperado) {
            if (!conAnio && k === 1) vistos = new Map();   // empieza otro año
            vistos.set(k, x); prev = { k, x }; continue;
          }
          if (vistos.has(k)) {
            const mesEsperado = conAnio ? { mes: (esperado % 12) + 1, anio: Math.floor(esperado / 12) } : { mes: esperado, anio: null };
            const esta = linea.celdas.some(y => clave(y) === esperado);
            out.push({ tipo: 'meses', h, celdas: [x.c], nivel: 'media', clave: 'repetido', datos: { modo: 'repetido', linea, x, primero: vistos.get(k), esperado: mesEsperado, falta: !esta } });
            prev = { k: esperado, x };   // se asume que esta celda debía ser el mes que seguía
            continue;
          }
          const atras = conAnio ? k < prev.k : false;
          const faltan = [];
          if (!atras) {
            let m = esperado;
            for (let n = 0; n < 12 && m !== k; n++) {
              faltan.push(conAnio ? { mes: (m % 12) + 1, anio: Math.floor(m / 12) } : { mes: m, anio: null });
              m = conAnio ? m + 1 : (m % 12) + 1;
            }
          }
          out.push({ tipo: 'meses', h, celdas: [x.c], nivel: 'media', clave: 'salto', datos: { modo: atras || faltan.length >= 11 ? 'orden' : 'salto', linea, x, anterior: prev.x, faltan } });
          vistos.set(k, x); prev = { k, x };
        }
      }
    }
    return out;
  }

  // ------------------------------------------------------------------ 6. supuestos sin uso y números fijos en fórmulas
  function celdasDeSupuestos(ctx) {
    if (!ctx.supuestos) return [];
    if (!ctx._supuestos) {
      ctx._supuestos = ctx.supuestos.celdas.filter(esNumeroEscrito).map(c => ({ c, etiqueta: etiquetaFila(ctx.supuestos, c.fila, c.col) }));
    }
    return ctx._supuestos;
  }

  function revisarSinUso(ctx) {
    const out = [];
    const supuestos = celdasDeSupuestos(ctx);
    if (!supuestos.length) return out;
    const rects = ctx.hojas.flatMap(h => h.formulas.flatMap(c => rectsDeCelda(ctx, c))).filter(r => r.h === ctx.supuestos);
    for (const s of supuestos) {
      if (rects.some(r => dentro(s.c, r))) continue;
      out.push({ tipo: 'sinuso', h: ctx.supuestos, celdas: [s.c], nivel: 'media', clave: s.c.dir, datos: { etiqueta: s.etiqueta } });
    }
    return out;
  }

  /** Los números escritos dentro de una fórmula, con lo que tienen al lado. */
  function literalesDe(tokens) {
    const t = sinEspacios(tokens);
    const out = [];
    let llaves = 0;
    for (let i = 0; i < t.length; i++) {
      const x = t[i];
      if (x.tipo === 'op' && x.texto === '{') llaves++;
      if (x.tipo === 'op' && x.texto === '}') llaves--;
      if (x.tipo !== 'num' || llaves > 0) continue;
      let antes = t[i - 1];
      const unario = antes && antes.tipo === 'op' && (antes.texto === '-' || antes.texto === '+')
        && (!t[i - 2] || (t[i - 2].tipo === 'op' && t[i - 2].texto !== ')'));
      if (unario) antes = t[i - 2];
      const despues = t[i + 1];
      const comoArgumento = (!antes || (antes.tipo === 'op' && (antes.texto === '(' || antes.texto === ',')))
        && (!despues || (despues.tipo === 'op' && (despues.texto === ',' || despues.texto === ')')));
      const valor = x.pct ? x.valor / 100 : x.valor;
      out.push({ token: x, valor, comoArgumento, entero: Number.isInteger(valor) && !x.pct });
    }
    return out;
  }
  // el número tal como está en la fórmula, escrito a la chilena: 7000 → 7.000, 1.05 → 1,05
  const textoLiteral = tok => {
    const m = /^(\d+)(?:\.(\d+))?%?$/.exec(tok.texto);
    const t = m ? miles(m[1]) + (m[2] ? ',' + m[2] : '') : tok.texto.replace('.', ',').replace('%', '');
    return t + (tok.pct ? ' %' : '');
  };

  function revisarLiterales(ctx) {
    const out = [];
    const supuestos = celdasDeSupuestos(ctx);
    const parecido = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a));
    for (const h of ctx.hojas) {
      for (const x of h.formulas) {
        for (const lit of literalesDe(tokensDe(x))) {
          if (lit.entero && (lit.comoArgumento || CONSTANTES_COMUNES.has(Math.abs(lit.valor)))) continue;
          let calce = null;
          for (const s of supuestos) {
            const v = s.c.v;
            if (v === 0 || v === 1) continue;
            if (parecido(lit.valor, v)) { calce = { s, como: 'igual' }; break; }
            if (Math.abs(v) < 1 && parecido(lit.valor, 1 + v)) { calce = { s, como: 'mas' }; break; }
            if (Math.abs(v) < 1 && parecido(lit.valor, 1 - v)) { calce = { s, como: 'menos' }; break; }
          }
          const nivel = calce ? 'alta' : lit.entero ? 'baja' : 'media';
          out.push({ tipo: 'literal', h, celdas: [x], nivel, clave: `${lit.valor}|${calce ? calce.s.c.dir : ''}`, datos: { lit, calce } });
          break;   // un hallazgo por celda: el primer número que llama la atención
        }
      }
    }
    return out;
  }

  /** La fórmula con el número fijo cambiado por la celda del supuesto. */
  function formulaConSupuesto(x, lit, calce) {
    const ref = `${hojaEnFormula(calce.s.c.hoja)}!$${colALetras(calce.s.c.col)}$${calce.s.c.fila + 1}`;
    const texto = calce.como === 'igual' ? ref : calce.como === 'mas' ? `(1+${ref})` : `(1-${ref})`;
    return tokensATexto(tokensDe(x).map(t => t === lit.token ? { tipo: 'otro', texto } : t));
  }

  // ------------------------------------------------------------------ 7. totales que no calzan entre hojas
  function revisarCalces(ctx) {
    const out = [];
    const porEtiqueta = new Map();
    for (const h of ctx.hojas) {
      if (h === ctx.supuestos) continue;
      const vistas = new Set();
      const filas = new Map();
      for (const c of h.celdas) { if (!filas.has(c.fila)) filas.set(c.fila, []); filas.get(c.fila).push(c); }
      for (const celdas of filas.values()) {
        const numericas = celdas.filter(tieneNumero);
        if (!numericas.length) continue;
        let total = numericas.filter(c => /\btotal\b/.test(normalizar(encabezado(h, c.fila, c.col)))).pop() || null;
        const etiqueta = etiquetaFila(h, numericas[0].fila, (total || numericas[0]).col);
        const k = normalizar(etiqueta);
        if (!k || k.length < 3 || /^[\d ]+$/.test(k) || vistas.has(k)) continue;
        if (!total && /\btotal\b/.test(k) && numericas.length === 1) total = numericas[0];
        if (!total) continue;
        vistas.add(k);
        if (!porEtiqueta.has(k)) porEtiqueta.set(k, []);
        porEtiqueta.get(k).push({ h, c: total, etiqueta });
      }
    }
    const pareceResumen = h => /resumen|consolidado|total|dashboard|summary|informe/.test(normalizar(h.nombre));
    for (const lista of porEtiqueta.values()) {
      if (lista.length < 2) continue;
      const base = lista[0];
      for (const otra of lista.slice(1)) {
        if (otra.h === base.h) continue;
        const dif = Math.abs(otra.c.v - base.c.v);
        if (dif <= Math.max(0.5, 1e-9 * Math.abs(base.c.v))) continue;
        // se marca la celda escrita a mano, o la de la hoja de resumen, o la de la hoja que va después
        let [a, b] = [otra, base];
        if (esNumeroEscrito(base.c) && !esNumeroEscrito(otra.c)) [a, b] = [base, otra];
        else if (esNumeroEscrito(base.c) === esNumeroEscrito(otra.c) && pareceResumen(base.h) && !pareceResumen(otra.h)) [a, b] = [base, otra];
        out.push({ tipo: 'calce', h: a.h, celdas: [a.c], nivel: 'alta', clave: a.c.dir, datos: { a, b, dif } });
      }
    }
    return out;
  }

  // ------------------------------------------------------------------ 8. números guardados como texto
  function revisarTexto(ctx) {
    const out = [];
    const sumas = sumasDelLibro(ctx);
    for (const h of ctx.hojas) {
      const filasDeMeses = new Set(lineasDeMeses(h).filter(l => l.eje === 'fila').map(l => l.celdas[0].c.fila));
      for (const x of h.celdas) {
        if (x.f || x.t !== 's') continue;
        const v = numeroEnTexto(x.v);
        if (v === null) continue;
        if (Number.isInteger(v) && v >= 1900 && v <= 2100 && !/[.,$%]/.test(x.v)) continue;   // un año
        if (filasDeMeses.has(x.fila)) continue;
        if (/c[oó]d|rut|tel[eé]f|\bid\b|n[°º]|folio|cuenta/i.test(encabezado(h, x.fila, x.col))) continue;
        const vecinas = [h.get(x.fila, x.col - 1), h.get(x.fila, x.col + 1), h.get(x.fila - 1, x.col), h.get(x.fila + 1, x.col)];
        if (!vecinas.some(y => tieneNumero(y) || (y && y.t === 's' && numeroEnTexto(y.v) !== null))) continue;
        const suma = sumas.find(s => s.rects.some(r => dentro(x, r)));
        out.push({ tipo: 'texto', h, celdas: [x], nivel: suma ? 'alta' : 'media', clave: suma ? `${suma.celda.hoja}!${suma.celda.dir}` : '', datos: { valor: v, suma: suma ? suma.celda : null } });
      }
    }
    return out;
  }

  // ------------------------------------------------------------------ depurar, agrupar y redactar
  function depurar(crudos) {
    const clave = (h, c) => `${h.indice}|${c.dir}`;
    // una celda, un motivo: si la suma deja fuera una celda, si da error o si tiene un número fijo que sus vecinas no tienen,
    // no se repite como «fórmula distinta». Si apunta a otra fila que sus vecinas, eso sí se dice aparte.
    const fuertes = new Set(), literales = new Set();
    for (const x of crudos) {
      if (x.tipo === 'suma' || x.tipo === 'error') x.celdas.forEach(c => fuertes.add(clave(x.h, c)));
      if (x.tipo === 'literal') x.celdas.forEach(c => literales.add(clave(x.h, c)));
    }
    const errores = new Set(crudos.filter(x => x.tipo === 'error').flatMap(x => x.celdas.map(c => clave(x.h, c))));
    const lista = crudos.filter(x => !(x.tipo === 'distinta'
      && (fuertes.has(clave(x.h, x.celdas[0])) || (!x.datos.igual && literales.has(clave(x.h, x.celdas[0])))))
      // en una celda con error, un número cualquiera en la fórmula (importancia baja) es ruido: primero el error
      && !(x.tipo === 'literal' && x.nivel === 'baja' && errores.has(clave(x.h, x.celdas[0]))));
    // celdas seguidas con el mismo problema (por ejemplo, una columna entera pegada como valores) van en un solo hallazgo
    const agrupables = new Set(['fijo', 'literal', 'texto', 'distinta']);
    const grupos = [], resto = [];
    const ordenados = [...lista].sort((a, b) => a.h.indice - b.h.indice || a.celdas[0].fila - b.celdas[0].fila || a.celdas[0].col - b.celdas[0].col);
    for (const x of ordenados) {
      if (!agrupables.has(x.tipo) || x.celdas.length !== 1) { resto.push(x); continue; }
      const c = x.celdas[0];
      const g = grupos.find(g => {
        if (g.tipo !== x.tipo || g.h !== x.h || g.clave !== x.clave || g.nivel !== x.nivel) return false;
        const u = g.celdas[g.celdas.length - 1], p = g.celdas[0];
        const enFila = g.celdas.every(y => y.fila === c.fila) && u.col === c.col - 1;
        const enCol = g.celdas.every(y => y.col === c.col) && u.fila === c.fila - 1;
        return (enFila && (g.celdas.length === 1 || p.fila === c.fila)) || enCol;
      });
      if (g) g.celdas.push(c); else grupos.push({ ...x, celdas: [c] });
    }
    return [...grupos, ...resto];
  }

  const PORQUE_ERROR = 'El error pasa a toda fórmula que use esta celda, y en un informe se ve descuidado.';
  const ERROR_QUE = {
    '#DIV/0!': 'divide por cero o por una celda vacía',
    '#REF!': 'la fórmula apunta a una celda que ya no existe (se borró una fila, una columna o una hoja)',
    '#N/A': 'una búsqueda (BUSCARV, COINCIDIR…) no encontró lo que buscaba',
    '#VALUE!': 'la fórmula está operando con texto como si fuera un número',
    '#NAME?': 'hay una función o un nombre que Excel no reconoce',
    '#NUM!': 'un cálculo dio un número imposible',
    '#NULL!': 'la fórmula cruza dos rangos que no se tocan'
  };
  const ERROR_COMO = {
    '#DIV/0!': 'Revisa si es normal que el divisor esté en 0 (un mes sin ventas, por ejemplo). Si lo es, usa =SI.ERROR(…; "") para que la celda quede en blanco. Si no, corrige el divisor.',
    '#REF!': 'Busca en una versión anterior del archivo a qué celda apuntaba la fórmula y vuelve a escribir esa referencia.',
    '#N/A': 'Revisa que lo que se busca esté escrito igual en las dos partes: espacios, mayúsculas y números guardados como texto.',
    '#VALUE!': 'Mira las celdas que usa la fórmula y busca la que tiene texto (a veces es un espacio o un número guardado como texto).',
    '#NAME?': 'Revisa que la función esté bien escrita y exista en tu versión de Excel, y que los nombres definidos existan.',
    '#NUM!': 'Revisa los números que usa la fórmula: un negativo donde no corresponde o un resultado demasiado grande.',
    '#NULL!': 'Revisa los separadores de la fórmula: probablemente falta un punto y coma o dos puntos entre dos rangos.'
  };

  function redactar(x, ctx) {
    const h = x.h, c = x.celdas[0];
    const loc = ubicacion(h.nombre, textoRango(x.celdas));
    const varias = x.celdas.length > 1;
    const es = f => enEspanol(f);
    const r = {
      tipo: x.tipo, revision: REVISION_DE[x.tipo], nivel: x.nivel, hoja: h.nombre,
      celdas: x.celdas.map(y => y.dir), rango: textoRango(x.celdas), ubicacion: loc,
      fila: c.fila, col: c.col, relacionadas: [], formula: c.f ? es(c.f) : ''
    };
    const rel = (hh, y) => r.relacionadas.push({ hoja: hh.nombre, celda: y.dir });
    const d = x.datos;

    switch (x.tipo) {
      case 'distinta': {
        const sugerida = trasladarFormula(d.modelo.f, c.fila - d.modelo.fila, c.col - d.modelo.col);
        d.vecinas.forEach(v => rel(h, v));
        const vecinas = d.vecinas.map(v => v.dir).join(' y ');
        let cambio = '';
        if (d.igual) {
          const a = sinEspacios(tokensDe(c)), b = sinEspacios(tokenizar(sugerida));
          for (let i = 0; i < Math.min(a.length, b.length); i++) {
            if (a[i].tipo === 'ref' && b[i].tipo === 'ref' && refATexto(a[i]) !== refATexto(b[i])) { cambio = ` Usa ${refATexto(a[i])} donde, siguiendo a sus vecinas, iría ${refATexto(b[i])}.`; break; }
          }
        }
        r.etiqueta = d.igual ? 'Fórmula que apunta a otra celda' : 'Fórmula distinta a sus vecinas';
        r.que = varias
          ? `${loc} tienen una fórmula distinta a la de sus vecinas (${vecinas}). ${dir(c.fila, c.col)} tiene ${es(c.f)}; la vecina ${d.modelo.dir} tiene ${es(d.modelo.f)}.${cambio}`
          : `${conContexto(h, c)} tiene ${es(c.f)}. Sus vecinas (${vecinas}) siguen otro patrón: ${d.modelo.dir} tiene ${es(d.modelo.f)}.${cambio}`;
        r.porque = d.igual
          ? 'Si una celda apunta a otra fila o columna que sus vecinas, ese mes calcula otra cosa, y mirando el total no se nota.'
          : 'Cuando una fila sigue un patrón y una celda no, puede ser un ajuste a propósito o un error al copiar.';
        r.como = `Haz clic en la celda y compara su fórmula con la de al lado. Si debería ser igual, cópiala desde la vecina: quedaría ${es(sugerida)}. Si es a propósito, anótalo al lado.`;
        r.sugerencia = es(sugerida);
        break;
      }
      case 'fijo': {
        const sugerida = trasladarFormula(d.modelo.f, c.fila - d.modelo.fila, c.col - d.modelo.col);
        d.vecinas.forEach(v => rel(h, v));
        r.etiqueta = 'Número escrito a mano';
        r.formula = '';
        r.que = varias
          ? `${loc} tienen números escritos a mano (${x.celdas.map(y => formatoNumero(y.v, y.z)).slice(0, 4).join(', ')}${x.celdas.length > 4 ? '…' : ''}) donde sus vecinas tienen fórmulas.`
          : `${conContexto(h, c)} tiene el número ${formatoNumero(c.v, c.z)} escrito a mano. Sus vecinas (${d.vecinas.map(v => v.dir).join(' y ')}) son fórmulas: ${d.modelo.dir} tiene ${es(d.modelo.f)}.`;
        r.porque = 'Si cambias un supuesto, esta celda no se mueve y el total queda con un número viejo.';
        r.como = `Pregunta de dónde salió el número. Si no hay razón para dejarlo fijo, copia la fórmula de la vecina: en ${dir(c.fila, c.col)} quedaría ${es(sugerida)}.`;
        r.sugerencia = es(sugerida);
        break;
      }
      case 'suma': {
        if (d.modo === 'fuera') {
          const correg = sumaCorregida(c, d.token, d.y);
          rel(d.rect.h, d.y);
          const yLoc = d.rect.h === h ? d.y.dir : ubicacion(d.rect.h.nombre, d.y.dir);
          r.etiqueta = 'Suma que deja fuera una celda';
          r.que = `${conContexto(h, c)} suma ${textoRect(d.rect)} y deja fuera ${yLoc}${d.marca ? ` (${d.marca})` : ''}, que está justo al lado y tiene ${valorTexto(d.y) || 'una fórmula'}.`;
          r.porque = 'El total queda corto y el error pasa a todo lo que usa ese total, sin que nada avise.';
          r.como = `Revisa hasta dónde llega la suma. Si debe incluir esa celda, quedaría ${es(correg)}.`;
          r.sugerencia = es(correg);
        } else {
          rel(d.rect.h, d.z);
          const zLoc = d.rect.h === h ? d.z.dir : ubicacion(d.rect.h.nombre, d.z.dir);
          r.etiqueta = 'Suma que cuenta dos veces';
          r.que = `${conContexto(h, c)} suma ${textoRect(d.rect)}, y adentro está ${zLoc}${d.marca ? ` (${d.marca})` : ''}, que ya es un total de parte de esas celdas.`;
          r.porque = 'Lo que está en ese total se suma dos veces y el resultado queda inflado.';
          r.como = 'Suma solo las filas de detalle o solo los totales parciales, no las dos cosas.';
        }
        break;
      }
      case 'error': {
        const e = d.enFormula || c.v;
        if (d.raiz) {
          const div = e === '#DIV/0!' ? divisorEnCero(ctx, c) : null;
          let detalle = ERROR_QUE[e] || 'la fórmula da un error';
          if (div) {
            const dLoc = div.h === h ? dir(div.fila, div.col) : ubicacion(div.h.nombre, dir(div.fila, div.col));
            const k = contexto(div.h, { fila: div.fila, col: div.col });
            detalle = `divide por ${dLoc}${k ? ` (${k})` : ''}, que ${div.celda && div.celda.v === 0 ? 'está en 0' : 'está vacía'}`;
            if (div.celda) rel(div.h, div.celda);
          }
          if (!c.f) detalle = 'el error está escrito en la celda, no viene de una fórmula';
          r.etiqueta = `Error ${errorEnEspanol(e)}`;
          r.que = d.enFormula
            ? `${conContexto(h, c)} tiene ${errorEnEspanol(e)} dentro de la fórmula (${es(c.f)}): apunta a una celda que ya no existe.`
            : `${conContexto(h, c)} muestra ${errorEnEspanol(e)}: ${detalle}.`;
          r.porque = PORQUE_ERROR;
          r.como = ERROR_COMO[e] || 'Revisa la fórmula paso a paso (en Excel: Fórmulas > Evaluar fórmula).';
        } else {
          const o = d.origen;
          const oLoc = o.h === h ? o.dir : ubicacion(o.hoja, o.dir);
          rel(o.h, o);
          r.nivel = 'media';
          r.etiqueta = 'Error arrastrado';
          r.que = `${varias ? `${loc} muestran` : `${conContexto(h, c)} muestra`} ${errorEnEspanol(e)} porque ${varias ? 'usan' : 'usa'} ${oLoc}, que tiene un error.`;
          r.porque = 'Un solo error se copia a todas las celdas que lo usan, y a veces llega hasta el total.';
          r.como = `Corrige primero ${oLoc}: estas se arreglan solas.`;
        }
        break;
      }
      case 'meses': {
        const nombre = y => String(y.c.v && y.c.t === 's' ? y.c.v : nombreMes(y.mes, y.anio)).trim();
        const linea = d.linea.eje === 'fila' ? 'la fila de meses' : 'la columna de meses';
        if (d.modo === 'repetido') {
          rel(h, d.primero.c);
          const esp = nombreMes(d.esperado.mes, d.esperado.anio);
          r.etiqueta = 'Mes repetido';
          r.que = `En ${hojaEnFormula(h.nombre)}, «${nombre(d.x)}» aparece dos veces: ${d.primero.c.dir} y ${c.dir}${d.falta ? `, y no está «${esp}»` : ''}.`;
          r.porque = 'Con un mes mal nombrado, los números de un mes se leen como de otro, y una búsqueda por mes trae la cifra equivocada.';
          r.como = `Revisa ${linea} de principio a fin. Por el orden, ${c.dir} debería decir «${esp}».`;
        } else {
          rel(h, d.anterior.c);
          const faltan = d.faltan.map(m => `«${nombreMes(m.mes, m.anio)}»`);
          r.etiqueta = d.modo === 'orden' ? 'Mes fuera de orden' : 'Mes que falta';
          r.que = d.modo === 'orden'
            ? `En ${hojaEnFormula(h.nombre)}, después de «${nombre(d.anterior)}» (${d.anterior.c.dir}) viene «${nombre(d.x)}» (${c.dir}): los meses no van en orden.`
            : `En ${hojaEnFormula(h.nombre)}, después de «${nombre(d.anterior)}» (${d.anterior.c.dir}) viene «${nombre(d.x)}» (${c.dir}): falta ${faltan.length > 1 ? faltan.slice(0, -1).join(', ') + ' y ' + faltan[faltan.length - 1] : faltan[0]}.`;
          r.porque = 'Si falta un mes o están desordenados, el total del año no es de 12 meses seguidos y las comparaciones mes a mes se corren.';
          r.como = `Revisa ${linea}: puede faltar una columna o estar mal escrito un encabezado.`;
        }
        break;
      }
      case 'sinuso': {
        r.etiqueta = 'Supuesto sin uso';
        r.que = `${loc}${d.etiqueta ? ` («${d.etiqueta}»: ${formatoNumero(c.v, c.z)})` : ` (${formatoNumero(c.v, c.z)})`} no lo usa ninguna fórmula del libro.`;
        r.porque = 'O sobra, o hay fórmulas que deberían usarlo y no lo hacen: si lo cambias, el presupuesto no se mueve.';
        r.como = 'Piensa dónde debería influir y revisa esas fórmulas (en Excel: selecciona la celda y usa Fórmulas > Rastrear dependientes). Si es solo informativo, anótalo al lado.'
          + (ctx.usaIndirecto ? ' Ojo: tu archivo usa INDIRECTO o DESREF, y esas fórmulas pueden usarlo sin que yo lo vea.' : '');
        break;
      }
      case 'literal': {
        const { lit, calce } = d;
        const n = textoLiteral(lit.token);
        r.etiqueta = 'Número fijo en la fórmula';
        let que = varias
          ? `${loc} tienen el número ${n} escrito dentro de la fórmula (${dir(c.fila, c.col)}: ${es(c.f)}).`
          : `${conContexto(h, c)} tiene el número ${n} escrito dentro de la fórmula: ${es(c.f)}.`;
        if (calce) {
          const s = calce.s;
          rel(s.c.h, s.c);
          const sLoc = ubicacion(s.c.hoja, s.c.dir);
          const val = /%/.test(s.c.z || '') || Math.abs(s.c.v) < 1 ? formatoPorcentaje(s.c.v) : formatoNumero(s.c.v, s.c.z);
          que += calce.como === 'igual'
            ? ` Es el mismo valor de ${sLoc}${s.etiqueta ? ` («${s.etiqueta}»)` : ''}.`
            : ` Es 1 ${calce.como === 'mas' ? 'más' : 'menos'} el ${val} de ${sLoc}${s.etiqueta ? ` («${s.etiqueta}»)` : ''}.`;
          r.porque = `Si cambias ${sLoc}, esta fórmula sigue con ${n}: el presupuesto queda con dos valores distintos para lo mismo.`;
          const nueva = formulaConSupuesto(c, lit, calce);
          r.como = `Cambia ${n} por la celda del supuesto: quedaría ${es(nueva)}.`;
          r.sugerencia = es(nueva);
        } else {
          r.porque = 'Un número escondido en una fórmula es un supuesto que nadie ve. Si cambia, hay que buscarlo celda por celda.';
          r.como = lit.entero
            ? 'Si es una constante de verdad (7 días, 24 horas), déjalo. Si es un supuesto, llévalo a la hoja de supuestos y usa esa celda.'
            : 'Si es una tasa o un supuesto, llévalo a la hoja de supuestos y usa esa celda en la fórmula.';
        }
        r.que = que;
        break;
      }
      case 'calce': {
        const { a, b, dif } = d;
        rel(b.h, b.c);
        const aLoc = ubicacion(a.h.nombre, a.c.dir), bLoc = ubicacion(b.h.nombre, b.c.dir);
        const escrito = esNumeroEscrito(a.c);
        r.etiqueta = 'Total que no calza';
        r.que = `«${a.etiqueta}» dice ${formatoNumero(a.c.v, a.c.z)} en ${aLoc} y ${formatoNumero(b.c.v, b.c.z)} en ${bLoc}: hay ${miles(dif, Number.isInteger(dif) ? 0 : 2)} de diferencia.`
          + (escrito ? ` ${aLoc} es un número escrito a mano, no una fórmula.` : a.c.f ? ` ${aLoc} tiene ${es(a.c.f)}.` : '');
        r.porque = 'Quien lea solo una de las hojas ve otra cifra. Uno de los dos totales está mal, o miden cosas distintas con el mismo nombre.';
        r.como = escrito
          ? `Haz que ${aLoc} tome el valor de la otra hoja: =${bLoc}. Si la diferencia es a propósito, cambia el nombre de la fila.`
          : `Revisa qué suma cada uno. Si deben ser iguales, que uno tome el valor del otro (=${bLoc}).`;
        r.sugerencia = escrito ? `=${bLoc}` : '';
        break;
      }
      case 'texto': {
        r.etiqueta = 'Número guardado como texto';
        if (d.suma) rel(d.suma.h, d.suma);
        const sLoc = d.suma ? (d.suma.h === h ? d.suma.dir : ubicacion(d.suma.hoja, d.suma.dir)) : '';
        r.que = varias
          ? `${loc} tienen números guardados como texto (por ejemplo, «${String(c.v).trim()}»).${d.suma ? ` La suma de ${sLoc} no los cuenta.` : ''}`
          : `${conContexto(h, c)} tiene «${String(c.v).trim()}» guardado como texto, no como número.${d.suma ? ` La suma de ${sLoc} no lo cuenta.` : ''}`;
        r.porque = 'Las sumas de Excel se saltan el texto: el total queda corto y no avisa.';
        r.como = 'En Excel se ve con un triangulito verde en la esquina. Selecciona la celda y elige «Convertir en número», o vuelve a escribir el número.';
        break;
      }
    }
    r.nombreNivel = NOMBRE_NIVEL[r.nivel];
    return r;
  }

  // ------------------------------------------------------------------ revisar el libro
  /**
   * Revisa un libro (estructura neutra) y devuelve los hallazgos ordenados por importancia.
   * opciones.hojaSupuestos: el nombre de la hoja de supuestos; '' para ninguna; si no viene, se adivina por el nombre.
   */
  function revisar(entrada, opciones = {}) {
    const libro = prepararLibro(entrada);
    const ctx = prepararContexto(libro, opciones);
    const crudos = [
      ...revisarDistintas(ctx), ...revisarFijos(ctx), ...revisarSumas(ctx), ...revisarErrores(ctx), ...revisarMeses(ctx),
      ...revisarSinUso(ctx), ...revisarLiterales(ctx), ...revisarCalces(ctx), ...revisarTexto(ctx)
    ];
    const hallazgos = depurar(crudos).map(x => redactar(x, ctx));
    const indiceHoja = new Map(libro.hojas.map(h => [h.nombre, h.indice]));
    hallazgos.sort((a, b) => ORDEN_NIVEL[a.nivel] - ORDEN_NIVEL[b.nivel]
      || ORDEN_TIPO.indexOf(a.tipo) - ORDEN_TIPO.indexOf(b.tipo)
      || indiceHoja.get(a.hoja) - indiceHoja.get(b.hoja) || a.fila - b.fila || a.col - b.col);
    hallazgos.forEach((x, i) => { x.n = i + 1; });

    const formulas = libro.hojas.reduce((s, h) => s + h.formulas.length, 0);
    const sinValor = libro.hojas.reduce((s, h) => s + h.formulas.filter(c => c.v === null || c.v === undefined).length, 0);
    const porNivel = { alta: 0, media: 0, baja: 0 };
    hallazgos.forEach(x => { porNivel[x.nivel]++; });
    return {
      hallazgos,
      resumen: {
        total: hallazgos.length,
        porNivel,
        porRevision: REVISIONES.map(rv => ({ ...rv, cantidad: hallazgos.filter(x => x.revision === rv.n).length }))
      },
      hojas: libro.hojas.map(h => ({ nombre: h.nombre, celdas: h.celdas.length, formulas: h.formulas.length })),
      hojaSupuestos: ctx.supuestos ? ctx.supuestos.nombre : null,
      formulas,
      sinValores: formulas > 0 && sinValor / formulas > 0.5,
      usaIndirecto: ctx.usaIndirecto
    };
  }

  /**
   * Por hoja y celda, los hallazgos que la marcan:
   * { Gastos: { H7: { n: [3], rel: [], nivel: 'alta', principal: true } } }
   * n: hallazgos de esa celda; rel: hallazgos que solo la nombran (la vecina, el otro total).
   */
  function marcas(res) {
    const out = {};
    const poner = (hoja, celda, x, principal) => {
      out[hoja] = out[hoja] || {};
      const m = out[hoja][celda] || (out[hoja][celda] = { n: [], rel: [], nivel: null, principal: false });
      const lista = principal ? m.n : m.rel;
      if (!lista.includes(x.n)) lista.push(x.n);
      if (principal) {
        if (!m.principal || ORDEN_NIVEL[x.nivel] < ORDEN_NIVEL[m.nivel]) m.nivel = x.nivel;
        m.principal = true;
      } else if (!m.principal && (!m.nivel || ORDEN_NIVEL[x.nivel] < ORDEN_NIVEL[m.nivel])) m.nivel = x.nivel;
    };
    for (const x of res.hallazgos) {
      x.celdas.forEach(c => poner(x.hoja, c, x, true));
      x.relacionadas.forEach(r => poner(r.hoja, r.celda, x, false));
    }
    return out;
  }

  // ------------------------------------------------------------------ exportar
  const celdaCSV = v => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@]/.test(s)) s = "'" + s;   // que Excel no lo tome como fórmula al abrir el CSV
    return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  /** Los hallazgos en CSV con punto y coma (como lo abre Excel en español). */
  function aCSV(res) {
    const lineas = [['N.º', 'Importancia', 'Revisión', 'Qué es', 'Hoja', 'Celda', 'Qué encontré', 'Por qué importa', 'Cómo revisarlo', 'Fórmula']];
    for (const x of res.hallazgos) {
      lineas.push([x.n, x.nombreNivel, `${x.revision}. ${REVISIONES[x.revision - 1].nombre}`, x.etiqueta, x.hoja, x.rango, x.que, x.porque, x.como, x.formula]);
    }
    return '﻿' + lineas.map(r => r.map(celdaCSV).join(';')).join('\r\n') + '\r\n';
  }

  return {
    REVISIONES, NOMBRE_NIVEL, CONSTANTES_COMUNES,
    revisar, marcas, aCSV, detectarHojaSupuestos,
    tokenizar, trasladarFormula, enEspanol, firma, forma,
    colALetras, letrasACol, dir, leerDir, hojaEnFormula, ubicacion, textoRango,
    errorCanonico, errorEnEspanol, leerMes, esFormatoFecha, serialAFecha, fechaISO, nombreMes,
    numeroEnTexto, formatoNumero, formatoPorcentaje, miles, normalizar
  };
});
