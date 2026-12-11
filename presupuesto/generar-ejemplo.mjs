// Hazlo tú · 04 · Genera ejemplo-presupuesto-2027.xlsx: el presupuesto 2027 de una empresa de servicios chica, inventado,
// con 8 errores puestos a propósito (la lista está en README.md, «Los errores del ejemplo»).
//
// Uso, desde la raíz del repo:  node presupuesto/generar-ejemplo.mjs
//
// 1. Escribe el .xlsx con las fórmulas (sin librerías).
// 2. Si hay Excel en el computador (Windows), lo abre con Excel sin mostrarlo, recalcula y guarda: así el archivo trae
//    los valores calculados, como cualquier planilla guardada en Excel. Cierra solo la ventana de Excel que abrió.
// 3. Borra del archivo la carpeta donde se guardó y el nombre de quien lo guardó.
// 4. Escribe ejemplo.js, una copia en base64 que usa la página si la abres sin servidor.
// Licencia MIT.
import { writeFileSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { escribirZip, leerZip, leerXlsx } from './xlsx-node.mjs';

const carpeta = dirname(fileURLToPath(import.meta.url));
const ARCHIVO = join(carpeta, 'ejemplo-presupuesto-2027.xlsx');
const sinExcel = process.argv.includes('--sin-excel');

// ------------------------------------------------------------------ los datos (inventados)
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const col = i => String.fromCharCode(66 + i);   // mes i (0 = enero) → columna B…M
const PROYECTOS = [2, 0, 3, 3, 4, 3, 2, 3, 4, 4, 3, 2];
const CAPACITACIONES = [0, 0, 1200000, 0, 900000, 0, 0, 1200000, 0, 900000, 0, 0];
const MARKETING = [250000, 150000, 600000, 250000, 250000, 250000, 150000, 250000, 600000, 250000, 250000, 200000];
const GENERALES = [520000, 480000, 510000, 500000, 530000, 560000, 580000, 560000, 530000, 510000, 500000, 540000];
const SUPUESTOS = [
  ['Clientes de mantención en enero', 40, 'pesos', 'clientes'],
  ['Crecimiento mensual de clientes', 0.02, 'pct', 'sobre el mes anterior'],
  ['Precio de la mantención mensual', 180000, 'pesos', '$ por cliente al mes'],
  ['Precio promedio por proyecto', 2400000, 'pesos', '$ por proyecto'],
  ['Comisión de venta', 0.05, 'pct', 'sobre el total de ingresos del mes'],
  ['Personas en el equipo', 6, 'pesos', 'desde enero'],
  ['Personas nuevas desde abril', 1, 'pesos', 'contrataciones'],
  ['Sueldo promedio mensual', 1300000, 'pesos', '$ por persona, costo empresa'],
  ['Arriendo de oficina', 950000, 'pesos', '$ al mes'],
  ['Reajuste en julio', 0.03, 'pct', 'precio de la mantención y arriendo'],
  ['Software y suscripciones', 420000, 'pesos', '$ al mes']
];   // van en Supuestos!A5:C15

// El total de gastos «bien calculado» (con los errores 3 y 4 incluidos, como lo calcula Excel), para escribir en Resumen
// un total de gastos de una versión anterior que no calza (error 7).
function totalGastosCalculado() {
  const clientes = [40];
  for (let i = 1; i < 12; i++) clientes.push(Math.round(clientes[i - 1] * 1.02));
  const mant = clientes.map((c, i) => i === 9 ? 8820000 : c * 180000 * (i >= 6 ? 1.03 : 1));
  const proy = PROYECTOS.map(p => p * 2400000);
  const ingresos = mant.map((m, i) => m + proy[i] + CAPACITACIONES[i]);
  let total = 0;
  for (let i = 0; i < 12; i++) {
    const arriendo = i < 6 ? 950000 : 950000 * 1.03;
    const comision = (i === 6 ? mant[i] : ingresos[i]) * 0.05;
    total += 6 * 1300000 + arriendo + comision + 420000 + MARKETING[i] + 380000 + GENERALES[i];
  }
  return total;
}

// ------------------------------------------------------------------ las hojas
// estilos (índices de cellXfs en styles.xml)
const E = { normal: 0, titulo: 1, nota: 2, enc: 3, encDer: 4, pesos: 5, pct: 6, etiqTot: 7, pesosTot: 8, pct1: 9 };

function nuevaHoja(nombre, anchos, congelar) { return { nombre, anchos, congelar, filas: new Map() }; }
function poner(h, ref, celda) {
  const m = /^([A-Z]+)(\d+)$/.exec(ref);
  const fila = Number(m[2]);
  if (!h.filas.has(fila)) h.filas.set(fila, new Map());
  h.filas.get(fila).set(m[1], celda);
}
const txt = (t, s = E.normal) => ({ t, s });
const num = (v, s = E.pesos) => ({ v, s });
const fx = (f, s = E.pesos) => ({ f, s });

function encabezadosMeses(h, meses) {
  poner(h, 'A4', txt('Concepto', E.enc));
  meses.forEach((m, i) => poner(h, `${col(i)}4`, txt(m, E.encDer)));
  poner(h, 'N4', txt('Total 2027', E.encDer));
}

const supuestos = nuevaHoja('Supuestos', [40, 14, 40], null);
poner(supuestos, 'A1', txt('Presupuesto 2027 · Supuestos', E.titulo));
poner(supuestos, 'A2', txt('Empresa de servicios de ejemplo: datos inventados. Pesos chilenos, sin IVA.', E.nota));
poner(supuestos, 'A4', txt('Supuesto', E.enc)); poner(supuestos, 'B4', txt('Valor', E.encDer)); poner(supuestos, 'C4', txt('Nota', E.enc));
SUPUESTOS.forEach(([etiqueta, valor, estilo, nota], i) => {
  const f = 5 + i;
  poner(supuestos, `A${f}`, txt(etiqueta));
  poner(supuestos, `B${f}`, num(valor, E[estilo]));
  poner(supuestos, `C${f}`, txt(nota, E.nota));
});

const ingresos = nuevaHoja('Ingresos', [44, ...Array(12).fill(12.5), 14], { col: 1, fila: 4 });
poner(ingresos, 'A1', txt('Presupuesto 2027 · Ingresos', E.titulo));
poner(ingresos, 'A2', txt('Pesos chilenos, sin IVA. Datos inventados.', E.nota));
encabezadosMeses(ingresos, MESES);
poner(ingresos, 'A5', txt('Clientes de mantención (cantidad)'));
poner(ingresos, 'A6', txt('Proyectos (cantidad)'));
poner(ingresos, 'A8', txt('Ingresos por mantención'));
poner(ingresos, 'A9', txt('Ingresos por proyectos'));
poner(ingresos, 'A10', txt('Capacitaciones'));
poner(ingresos, 'A11', txt('Total ingresos', E.etiqTot));
poner(ingresos, 'A13', txt('Variación de ingresos por proyectos vs. mes anterior'));
for (let i = 0; i < 12; i++) {
  const c = col(i), p = col(i - 1);
  poner(ingresos, `${c}5`, i === 0 ? fx('Supuestos!$B$5') : fx(`ROUND(${p}5*(1+Supuestos!$B$6),0)`));
  poner(ingresos, `${c}6`, num(PROYECTOS[i]));
  poner(ingresos, `${c}8`, i < 6 ? fx(`${c}5*Supuestos!$B$7`) : fx(`${c}5*Supuestos!$B$7*(1+Supuestos!$B$14)`));
  poner(ingresos, `${c}9`, fx(`${c}6*Supuestos!$B$8`));
  poner(ingresos, `${c}10`, num(CAPACITACIONES[i]));
  poner(ingresos, `${c}11`, fx(`SUM(${c}8:${c}10)`, E.pesosTot));
  if (i > 0) poner(ingresos, `${c}13`, fx(`${c}9/${p}9-1`, E.pct1));
}
poner(ingresos, 'K8', num(8820000));               // ERROR 2: octubre escrito a mano (es 49 × 180.000, sin el reajuste de julio)
poner(ingresos, 'N6', fx('SUM(B6:M6)'));
poner(ingresos, 'N8', fx('SUM(B8:M8)'));
poner(ingresos, 'N9', fx('SUM(B9:L9)'));            // ERROR 1: el total del año deja fuera diciembre (M9)
poner(ingresos, 'N10', fx('SUM(B10:M10)'));
poner(ingresos, 'N11', fx('SUM(B11:M11)', E.pesosTot));
// ERROR 6: D13 divide por C9, febrero sin proyectos → #DIV/0!

const gastos = nuevaHoja('Gastos', [40, ...Array(12).fill(12.5), 14], { col: 1, fila: 4 });
poner(gastos, 'A1', txt('Presupuesto 2027 · Gastos', E.titulo));
poner(gastos, 'A2', txt('Pesos chilenos, sin IVA. Datos inventados.', E.nota));
encabezadosMeses(gastos, MESES.map((m, i) => i === 6 ? 'Junio' : m));   // ERROR 5: julio dice «Junio» (H4)
[['A5', 'Sueldos'], ['A6', 'Arriendo de oficina'], ['A7', 'Comisiones de venta'], ['A8', 'Software y suscripciones'],
  ['A9', 'Marketing'], ['A10', 'Contador externo'], ['A11', 'Gastos generales (luz, internet, aseo)']].forEach(([r, t]) => poner(gastos, r, txt(t)));
poner(gastos, 'A12', txt('Total gastos', E.etiqTot));
for (let i = 0; i < 12; i++) {
  const c = col(i), p = col(i - 1);
  poner(gastos, `${c}5`, fx('Supuestos!$B$10*Supuestos!$B$12'));   // ERROR 8: nadie usa Supuestos!B11 (personas nuevas desde abril)
  poner(gastos, `${c}6`, i < 6 ? fx('Supuestos!$B$13') : i === 6 ? fx('G6*1.03') : fx(`${p}6`));   // ERROR 4: H6 con 1,03 escrito
  poner(gastos, `${c}7`, fx(i === 6 ? 'Ingresos!H8*Supuestos!$B$9' : `Ingresos!${c}11*Supuestos!$B$9`));   // ERROR 3: H7 toma la fila 8
  poner(gastos, `${c}8`, fx('Supuestos!$B$15'));
  poner(gastos, `${c}9`, num(MARKETING[i]));
  poner(gastos, `${c}10`, num(380000));
  poner(gastos, `${c}11`, num(GENERALES[i]));
  poner(gastos, `${c}12`, fx(`SUM(${c}5:${c}11)`, E.pesosTot));
}
for (let f = 5; f <= 11; f++) poner(gastos, `N${f}`, fx(`SUM(B${f}:M${f})`));
poner(gastos, 'N12', fx('SUM(B12:M12)', E.pesosTot));

const totalGastos = totalGastosCalculado();
const gastosVersionAnterior = Math.floor(totalGastos / 1e6) * 1e6 - 2e6;   // ERROR 7: escrito a mano, no calza con Gastos!N12
const resumen = nuevaHoja('Resumen', [30, 16, 18], null);
poner(resumen, 'A1', txt('Presupuesto 2027 · Resumen', E.titulo));
poner(resumen, 'A2', txt('Pesos chilenos, sin IVA. Datos inventados.', E.nota));
poner(resumen, 'A4', txt('Concepto', E.enc)); poner(resumen, 'B4', txt('Total 2027', E.encDer)); poner(resumen, 'C4', txt('% de los ingresos', E.encDer));
poner(resumen, 'A5', txt('Total ingresos')); poner(resumen, 'B5', fx('Ingresos!N11')); poner(resumen, 'C5', fx('B5/B$5', E.pct1));
poner(resumen, 'A6', txt('Total gastos')); poner(resumen, 'B6', num(gastosVersionAnterior)); poner(resumen, 'C6', fx('B6/B$5', E.pct1));
poner(resumen, 'A7', txt('Resultado', E.etiqTot)); poner(resumen, 'B7', fx('B5-B6', E.pesosTot)); poner(resumen, 'C7', fx('B7/B$5', E.pct1));

const HOJAS = [supuestos, ingresos, gastos, resumen];

// ------------------------------------------------------------------ el .xlsx
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const letrasACol = s => [...s].reduce((c, ch) => c * 26 + ch.charCodeAt(0) - 64, 0);
const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

function hojaXml(h, i) {
  const filas = [...h.filas.keys()].sort((a, b) => a - b).map(f => {
    const celdas = [...h.filas.get(f).entries()].sort((a, b) => letrasACol(a[0]) - letrasACol(b[0])).map(([c, x]) => {
      const r = `${c}${f}`;
      if (x.t !== undefined) return `<c r="${r}" s="${x.s}" t="inlineStr"><is><t>${esc(x.t)}</t></is></c>`;
      if (x.f !== undefined) return `<c r="${r}" s="${x.s}"><f>${esc(x.f)}</f></c>`;
      return `<c r="${r}" s="${x.s}"><v>${x.v}</v></c>`;
    }).join('');
    return `<row r="${f}">${celdas}</row>`;
  }).join('');
  const panel = h.congelar
    ? `<pane xSplit="${h.congelar.col}" ySplit="${h.congelar.fila}" topLeftCell="B5" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="B5" sqref="B5"/>`
    : '<selection activeCell="A1" sqref="A1"/>';
  const cols = h.anchos.map((w, j) => `<col min="${j + 1}" max="${j + 1}" width="${w}" customWidth="1"/>`).join('');
  return `${XML}<worksheet ${NS}><sheetViews><sheetView workbookViewId="0"${i === 0 ? ' tabSelected="1"' : ''}>${panel}</sheetView></sheetViews>`
    + `<sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${filas}</sheetData>`
    + '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>';
}

const ESTILOS = `${XML}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
  + '<numFmts count="1"><numFmt numFmtId="164" formatCode="0.0%"/></numFmts>'
  + '<fonts count="4"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font>'
  + '<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font>'
  + '<font><b/><sz val="14"/><name val="Calibri"/><family val="2"/></font>'
  + '<font><i/><sz val="10"/><color rgb="FF64748B"/><name val="Calibri"/><family val="2"/></font></fonts>'
  + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
  + '<fill><patternFill patternType="solid"><fgColor rgb="FFE6F4F1"/><bgColor indexed="64"/></patternFill></fill></fills>'
  + '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>'
  + '<border><left/><right/><top style="thin"><color rgb="FF94A3B8"/></top><bottom/><diagonal/></border></borders>'
  + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
  + '<cellXfs count="10">'
  + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
  + '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
  + '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
  + '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>'
  + '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="right"/></xf>'
  + '<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
  + '<xf numFmtId="9" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
  + '<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/>'
  + '<xf numFmtId="3" fontId="1" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"/>'
  + '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
  + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

const TITULO = 'Presupuesto 2027 (ejemplo inventado)';
const AUTOR = 'Hazlo tú';
const core = `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">`
  + `<dc:title>${TITULO}</dc:title><dc:creator>${AUTOR}</dc:creator><cp:lastModifiedBy>${AUTOR}</cp:lastModifiedBy>`
  + '<dcterms:created xsi:type="dcterms:W3CDTF">2026-12-11T12:00:00Z</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">2026-12-11T12:00:00Z</dcterms:modified></cp:coreProperties>';

function escribirXlsx() {
  const e = new Map();
  e.set('[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
    + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
    + HOJAS.map((h, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
    + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
    + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
    + '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>');
  e.set('_rels/.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
    + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
    + '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>');
  e.set('docProps/core.xml', core);
  e.set('docProps/app.xml', `${XML}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>${AUTOR}</Application></Properties>`);
  e.set('xl/workbook.xml', `${XML}<workbook ${NS}><bookViews><workbookView activeTab="0"/></bookViews><sheets>`
    + HOJAS.map((h, i) => `<sheet name="${esc(h.nombre)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')
    + '</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>');
  e.set('xl/_rels/workbook.xml.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
    + HOJAS.map((h, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
    + `<Relationship Id="rId${HOJAS.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  e.set('xl/styles.xml', ESTILOS);
  HOJAS.forEach((h, i) => e.set(`xl/worksheets/sheet${i + 1}.xml`, hojaXml(h, i)));
  return escribirZip(e);
}

// ------------------------------------------------------------------ guardar con Excel (si hay)
const GUARDAR_CON_EXCEL = String.raw`param([Parameter(Mandatory=$true)][string]$Ruta)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class VentanaExcel {
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
}
"@
$excel = $null; $libro = $null; [uint32]$idProceso = 0
try {
  $excel = New-Object -ComObject Excel.Application
  [void][VentanaExcel]::GetWindowThreadProcessId([IntPtr]$excel.Hwnd, [ref]$idProceso)
  $excel.Visible = $false
  $excel.DisplayAlerts = $false
  $excel.ScreenUpdating = $false
  $libro = $excel.Workbooks.Open($Ruta, 0, $false)
  $excel.CalculateFull()
  $libro.Save()
  $libro.Close($false)
  Write-Output "guardado"
} finally {
  if ($libro) { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($libro) }
  if ($excel) { $excel.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($excel) }
  $libro = $null; $excel = $null
  [GC]::Collect(); [GC]::WaitForPendingFinalizers()
  if ($idProceso -ne 0) {
    Start-Sleep -Seconds 2
    if (Get-Process -Id $idProceso -ErrorAction SilentlyContinue) { Stop-Process -Id $idProceso -Force; Write-Output "cerrado a la fuerza: $idProceso" }
    else { Write-Output "Excel cerrado: $idProceso" }
  }
}
`;

function guardarConExcel(ruta) {
  if (process.platform !== 'win32' || sinExcel) return false;
  const tmp = mkdtempSync(join(tmpdir(), 'hazlo-tu-'));
  try {
    const ps1 = join(tmp, 'guardar-con-excel.ps1');
    writeFileSync(ps1, '﻿' + GUARDAR_CON_EXCEL, 'utf8');
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', ps1, '-Ruta', ruta], { encoding: 'utf8', timeout: 180000 });
    process.stdout.write(r.stdout || '');
    if (r.status !== 0) { process.stderr.write(r.stderr || ''); return false; }
    return /guardado/.test(r.stdout || '');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Saca del archivo la carpeta donde se guardó, el autor y la empresa que pone Excel al guardar. */
function limpiarDatosPersonales(ruta) {
  const zip = leerZip(readFileSync(ruta));
  const cambiar = (nombre, fn) => { if (zip.has(nombre)) zip.set(nombre, Buffer.from(fn(zip.get(nombre).toString('utf8')), 'utf8')); };
  cambiar('xl/workbook.xml', s => s.replace(/<mc:AlternateContent\b[^>]*>(?:(?!<\/mc:AlternateContent>)[\s\S])*?x15ac:absPath[\s\S]*?<\/mc:AlternateContent>/g, ''));
  cambiar('docProps/core.xml', s => s
    .replace(/<dc:creator>[\s\S]*?<\/dc:creator>/, `<dc:creator>${AUTOR}</dc:creator>`)
    .replace(/<cp:lastModifiedBy>[\s\S]*?<\/cp:lastModifiedBy>/, `<cp:lastModifiedBy>${AUTOR}</cp:lastModifiedBy>`)
    .replace(/<cp:lastPrinted>[\s\S]*?<\/cp:lastPrinted>/, ''));
  cambiar('docProps/app.xml', s => s.replace(/<(Company|Manager|HyperlinkBase)>[\s\S]*?<\/\1>|<(Company|Manager|HyperlinkBase)\/>/g, ''));
  for (const n of [...zip.keys()]) if (/^customXml\/|^docProps\/custom\.xml$/.test(n)) zip.delete(n);
  writeFileSync(ruta, escribirZip(zip));
}

// ------------------------------------------------------------------ correr
writeFileSync(ARCHIVO, escribirXlsx());
const conExcel = guardarConExcel(ARCHIVO);
limpiarDatosPersonales(ARCHIVO);

const bytes = readFileSync(ARCHIVO);
writeFileSync(join(carpeta, 'ejemplo.js'),
  '/* Copia de ejemplo-presupuesto-2027.xlsx en base64 (datos de ejemplo, inventados).\n'
  + '   La página la usa si no puede leer el .xlsx (por ejemplo, si la abres desde tu computador sin servidor).\n'
  + '   La genera generar-ejemplo.mjs y la prueba test/revisar.test.mjs revisa que sea igual al archivo. */\n'
  + '(function (raiz, ejemplo) {\n'
  + "  if (typeof module === 'object' && module.exports) module.exports = ejemplo;\n"
  + '  else raiz.EJEMPLO_PRESUPUESTO = ejemplo;\n'
  + "})(typeof self !== 'undefined' ? self : this, '" + bytes.toString('base64') + "');\n");

const libro = leerXlsx(bytes);
const formulas = libro.hojas.flatMap(h => Object.entries(h.celdas).filter(([, c]) => c.f).map(([k, c]) => ({ hoja: h.nombre, k, c })));
const sinValor = formulas.filter(x => x.c.v === null);
const valor = (hoja, k) => libro.hojas.find(h => h.nombre === hoja).celdas[k]?.v;
console.log(conExcel ? 'Guardado con Excel: trae los valores calculados.' : 'OJO: no se guardó con Excel. Ábrelo y guárdalo con Excel para que traiga los valores calculados.');
console.log(`${ARCHIVO.split(/[\\/]/).pop()}: ${bytes.length} bytes, ${formulas.length} fórmulas, ${sinValor.length} sin valor guardado.`);
console.log('Cifras clave:', JSON.stringify({
  'Ingresos!N11 total ingresos': valor('Ingresos', 'N11'),
  'Ingresos!N9 (deja fuera dic.)': valor('Ingresos', 'N9'), 'Ingresos!M9 (diciembre)': valor('Ingresos', 'M9'),
  'Ingresos!K8 (escrito)': valor('Ingresos', 'K8'), 'Ingresos!D13': valor('Ingresos', 'D13'),
  'Gastos!N12 total gastos': valor('Gastos', 'N12'), 'Gastos!H6': valor('Gastos', 'H6'), 'Gastos!H7': valor('Gastos', 'H7'),
  'Resumen!B5': valor('Resumen', 'B5'), 'Resumen!B6 (escrito)': valor('Resumen', 'B6'), 'Resumen!B7': valor('Resumen', 'B7'),
  'total gastos calculado aquí': totalGastos
}, null, 1));
