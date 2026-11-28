// M1-1 W-B · la descarga del PDF y del CSV de dovelas de un modelo con juntas y estado residual (F8.10, F8.11 W-B), con el MOTOR REAL con la 0.8
// (fase B): el CSV agrega `familia`, `fraccion_roca`, `sigma_n_<unidad>` y `factor` solo si el informe trae entradas nuevas, y el PDF trae la tabla de
// juntas, la residual y el estado de resistencia. Un modelo sin campos v0.8 descarga el CSV de siempre. Comprobaciones con `OK` / `FAIL`.
// Necesita OGS_V08_ENGINE=1, pdftotext (poppler) y, para rasterizar, pdftoppm.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { lib, HAS_ENGINE, jointModel, writeModel, startM1, governedOf } from './m1_lib.mjs';
const { launchTap, openFile, openMenu, step, summary, checkReport, SHOTS } = lib;

if (!HAS_ENGINE) {
  console.log('PENDIENTE (OGS_V08_ENGINE): este recorrido necesita el motor con la 0.8 (WASM y OGS_BIN de la fase B)');
  process.exit(0);
}
const LEGACY = 'metodo,estado,dovela,x_izq_m,x_der_m,y_base_izq_m,y_base_der_m,y_sup_m,ancho_m,alfa_rad,long_base_m,peso_kn_m,cohesion_kpa,tan_phi,presion_poros_kpa,material,unidades';
const joints = writeModel('m1-descargas-juntas', jointModel({ residual: true }));
const plain = writeModel('m1-descargas-sin-juntas', jointModel({ withJoints: false }));

const { browser, page } = await launchTap({ colorScheme: 'light', theme: 'light' });
await startM1(page, { engine: true });
const download = async (menuItem, button) => {
  const trigger = button ? page.getByRole('button', { name: button, exact: true }) : null;
  if (!trigger) await openMenu(page, 'Exportar');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), trigger ? trigger.click() : page.getByText(menuItem).click()]);
  const file = path.join(SHOTS, `m1-${(menuItem ?? button).replace(/\W+/g, '_')}-${Date.now()}`);
  await dl.saveAs(file);
  return { file, name: dl.suggestedFilename(), text: readFileSync(file) };
};

// 1. Modelo con juntas y residual.
await openFile(page, joints);
const report = await checkReport(page);
step('el motor devuelve el informe del modelo con juntas y residual', Array.isArray(report.results) && report.results.some((r) => r.status === 'converged'), { error: report.error });
const hasEntries = report.results.some((r) => (r.strength?.slices ?? []).some((s) => ['joint', 'barton_bandis', 'shear_normal', 'anisotropy'].includes(s.law)));
step('el informe trae entradas de F8.10 en `strength.slices`', hasEntries, { gobernadas: report.results.map((r) => governedOf(r).length) });

const csv = await download('Exportar dovelas (CSV)');
const lines = csv.text.toString('utf8').replace(/^\ufeff/, '').split('\r\n').filter(Boolean);
const header = lines[0];
step('CSV de dovelas: la cabecera trae `ley` y las columnas nuevas al final, en orden', header.startsWith(LEGACY) && header.endsWith(',ley,familia,fraccion_roca,sigma_n_kpa,factor'), { header });
const idx = Object.fromEntries(header.split(',').map((h, i) => [h, i]));
const rows = lines.slice(1).map((l) => l.split(','));
const governed = rows.filter((r) => r[idx.ley] === 'joint');
const expected = report.results.map((r) => governedOf(r).length);
step('CSV de dovelas: tantas filas `joint` como dovelas gobernadas de todos los métodos (con familia desde 1 y t < 1)', governed.length > 0 && governed.length === expected.reduce((a, b) => a + b, 0) && governed.every((r) => Number(r[idx.familia]) >= 1 && Number(r[idx.fraccion_roca]) < 1 && Number(r[idx.fraccion_roca]) >= 0), { filas: governed.length, esperadas: expected });
step('CSV de dovelas: todas las filas tienen el ancho de la cabecera', rows.every((r) => r.length === header.split(',').length));

const pdf = await download(null, 'Informe PDF');
const head = pdf.text.subarray(0, 5).toString('latin1');
step('PDF generado', head === '%PDF-', { bytes: pdf.text.length });
const txt = spawnSync('pdftotext', ['-layout', pdf.file, '-'], { encoding: 'utf8' }).stdout ?? '';
for (const [what, re] of [
  ['la tabla de juntas con su buzamiento y su sentido', /Juntas[\s\S]*Buzamiento[\s\S]*Izquierda/],
  ['las dos familias con sus ventanas A y B', /Familia[\s\S]*\b10\b[\s\S]*\b60\b/],
  ['la residual', /Resistencia residual/],
  ['el estado de resistencia «Residual» en el encabezado del análisis', /Estado de resistencia\s+Residual/],
  ['la nota de las dos convenciones de ángulo', /marco del modelo/],
  ...(report.results.some((r) => governedOf(r).length > 0) ? [['las dovelas con la base gobernada por una junta', /gobernada por una junta/]] : []),
]) step(`PDF: trae ${what}`, re.test(txt), { fragmento: txt.slice(0, 0) });
spawnSync('pdftoppm', ['-r', '70', '-png', pdf.file, path.join(SHOTS, 'm1-descargas-pdf')]);

// 2. Un modelo sin campos v0.8: el CSV de dovelas de siempre y un PDF sin las tablas nuevas.
await openFile(page, plain);
await checkReport(page);
const csv2 = await download('Exportar dovelas (CSV)');
const header2 = csv2.text.toString('utf8').replace(/^\ufeff/, '').split('\r\n')[0];
step('sin campos v0.8: el CSV de dovelas no trae columnas nuevas', !/familia|fraccion_roca|sigma_n|factor/.test(header2) && header2.startsWith(LEGACY), { header: header2 });
const pdf2 = await download(null, 'Informe PDF');
const txt2 = spawnSync('pdftotext', ['-layout', pdf2.file, '-'], { encoding: 'utf8' }).stdout ?? '';
step('sin campos v0.8: el PDF no trae juntas, residual ni estado de resistencia', !/Juntas|Resistencia residual|Estado de resistencia/.test(txt2));
step('sin errores del motor ni de consola', (await page.evaluate(() => window.__errors.length)) === 0);
await browser.close();
process.exit(summary() ? 1 : 0);
