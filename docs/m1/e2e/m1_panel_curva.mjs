// M1-1 W-A · curva τ–σ′n desde la interfaz (F8.3, F8.11): del selector a la tabla [σ′n, τ] (editar, agregar y quitar filas, con el teclado),
// las reglas de F8.3 (estrictamente creciente, τ ≥ 0, finitos, de 2 a 100 filas), el gráfico con su tabla de respaldo; se guarda en 0.8,
// se calcula (con OGS_V08_ENGINE) y se vuelve a abrir.
// Uso: ver m1_panel_lib.mjs.
import { lib, startPanel, simpleSlope, at, saveDoc, panelErrors, linkedError, danglingAria, calcAndCompare, reopenSame, recalcSame, finish } from './m1_panel_lib.mjs';
const { launchTap, tab, step, shot } = lib;

const { browser, page } = await launchTap();
await startPanel(page);
const id = await simpleSlope(page);
const M = `Material ${id}`;
const before = (await saveDoc(page, 'm1-curva-0')).doc.materials[0];
const cell = (row, col) => at(page, `/materials/0/strength_curve/${row}/${col}`);
const addAfter = (row) => page.getByRole('button', { name: `${M}: Curva τ–σ′n, agregar una fila después de la fila ${row}`, exact: true });
const removeRow = (row) => page.getByRole('button', { name: `${M}: Curva τ–σ′n, quitar la fila ${row}`, exact: true });
const rowCount = () => page.locator('[data-testid="curve-block"] table.ep-pair-table tbody tr').count();
const curveOf = async (name) => (await saveDoc(page, name)).doc.materials[0].strength_curve;

// 1. Desde Mohr-Coulomb: la recta equivalente, sin borrador
await page.getByLabel(`${M}: Modelo`).selectOption('shear_normal');
await page.waitForSelector('[data-testid="curve-block"]');
const c0 = await curveOf('m1-curva-1');
const tau100 = before.cohesion + 100 * Math.tan((before.friction_angle * Math.PI) / 180);
step('al elegir «Curva τ–σ′n» desde Mohr-Coulomb, la tabla trae la recta equivalente (τ = c + σ′n·tan φ) y no queda borrador', c0.length === 2 && c0[0][0] === 0 && c0[0][1] === before.cohesion && Math.abs(c0[1][1] - (before.cohesion + c0[1][0] * Math.tan((before.friction_angle * Math.PI) / 180))) < 1e-9 && (await page.locator('[data-testid="material-pending"]').count()) === 0, { c0, tau100 });

// 2. La tabla: título, encabezados con unidad, nombre de cada celda
const table = await page.locator('[data-testid="curve-block"] table.ep-pair-table').evaluate((t) => ({ caption: t.querySelector('caption')?.textContent ?? '', cols: [...t.querySelectorAll('thead th[scope="col"]')].map((th) => th.textContent.trim()), rowHeads: t.querySelectorAll('tbody th[scope="row"]').length }));
step('la tabla tiene título, encabezados de columna con la unidad y encabezado de fila', table.caption.includes('Curva τ–σ′n') && table.cols.includes('σ′n (kPa)') && table.cols.includes('τ (kPa)') && table.rowHeads === 2, table);
step('cada celda tiene su nombre: material, tabla, fila y columna', (await cell(1, 0).getAttribute('aria-label')) === `${M}: Curva τ–σ′n, fila 2, σ′n` && (await cell(1, 1).getAttribute('aria-label')) === `${M}: Curva τ–σ′n, fila 2, τ`);

// 3. Editar y agregar filas con el teclado: una curva cóncava de cinco puntos
const type = async (row, col, v, key = 'Enter') => { const c = cell(row, col); await c.fill(v); await c.press(key); await page.waitForTimeout(60); };
await type(0, 1, '0');
await type(1, 0, '1000');
await type(1, 1, '351,66');
for (const [i, s, t] of [[1, '1', '1,4'], [2, '10', '8,8334'], [3, '100', '55,735']]) {
  await addAfter(i).focus();
  await page.keyboard.press('Enter'); // el botón se activa con el teclado
  await page.waitForTimeout(80);
  await type(i, 0, s, 'Tab'); // Tab confirma al salir del campo y pasa a la columna τ
  step(`fila ${i + 1}: Tab lleva de σ′n a τ en la misma fila`, (await page.evaluate(() => document.activeElement?.getAttribute('data-path'))) === `/materials/0/strength_curve/${i}/1`);
  await type(i, 1, t);
}
const c1 = await curveOf('m1-curva-2');
const WANT = [[0, 0], [1, 1.4], [10, 8.8334], [100, 55.735], [1000, 351.66]];
step('la curva de cinco puntos escrita en la tabla es la del modelo', JSON.stringify(c1) === JSON.stringify(WANT), { c1 });

// 4. Reglas de F8.3: σ′n estrictamente creciente, τ ≥ 0; con una fila pendiente no se agregan ni quitan filas
await cell(2, 0).fill('0,5');
const orderError = await linkedError(page, '/materials/0/strength_curve/2/0');
step('σ′n que no crece: la celda queda inválida y enlaza el error', orderError !== null && /σ′n debe ser estrictamente creciente/.test(orderError), { orderError, errores: await panelErrors(page) });
const blocked = await addAfter(1).evaluate((b) => ({ disabled: b.disabled, title: b.title, note: document.getElementById(b.getAttribute('aria-describedby') ?? '')?.textContent ?? null }));
step('con una fila pendiente, «Agregar» y «Quitar» quedan deshabilitados y dicen por qué (título y nota enlazada)', blocked.disabled && blocked.title.length > 10 && blocked.note !== null && (await removeRow(1).isDisabled()) && (await page.locator('[data-testid="rows-pending-note"]').count()) === 1, blocked);
step('la curva inválida no se dibuja: el gráfico se reemplaza por un aviso', (await page.locator('[data-testid="curve-chart"]').count()) === 0);
await cell(2, 0).press('Escape');
step('Esc descarta la fila pendiente y libera los botones', (await cell(2, 0).inputValue()) === '10' && !(await addAfter(1).isDisabled()) && (await page.locator('[data-testid="rows-pending-note"]').count()) === 0);
await cell(1, 1).fill('-1');
const tauError = await linkedError(page, '/materials/0/strength_curve/1/1');
step('τ negativa: inválida, con su mensaje', tauError !== null && /τ debe ser igual o mayor que 0/.test(tauError), { tauError });
await cell(1, 1).press('Escape');
await cell(1, 1).fill('abc');
const nanError = await linkedError(page, '/materials/0/strength_curve/1/1');
step('un texto que no es un número: inválido', nanError !== null, { nanError });
await cell(1, 1).press('Escape');

// 5. Quitar filas: hasta el mínimo de 2
await removeRow(3).click();
step('«Quitar» saca la fila del modelo', (await rowCount()) === 4);
await page.keyboard.press('Control+z');
await page.waitForTimeout(150);
step('Ctrl+Z la devuelve', (await rowCount()) === 5 && (await cell(2, 0).inputValue()) === '10');

// 6. El gráfico y su tabla de respaldo
const chart = await page.locator('[data-testid="curve-chart"]').evaluate((fig) => {
  const svg = fig.querySelector('svg');
  const ids = (svg.getAttribute('aria-labelledby') ?? '').split(/\s+/);
  return { role: svg.getAttribute('role'), name: ids.map((i) => document.getElementById(i)?.textContent ?? '').join(' · '), dots: svg.querySelectorAll('.ep-chart-dot').length, solid: svg.querySelectorAll('.ep-chart-line').length, dashed: svg.querySelectorAll('.ep-chart-ext').length, rows: fig.querySelectorAll('details table tbody tr').length, summary: fig.querySelector('details summary')?.textContent ?? '' };
});
step('el gráfico es una imagen con nombre y descripción, y no depende del color (línea, trazos y un marcador por punto)', chart.role === 'img' && chart.name.includes(`${M}: gráfico de la curva τ–σ′n`) && /Curva τ–σ′n de 5 puntos/.test(chart.name) && chart.dots === 5 && chart.solid === 1 && chart.dashed >= 1, chart);
step('la tabla de respaldo del gráfico lista los cinco puntos y la prolongación', chart.rows === 6 && /tabla/.test(chart.summary), chart);
await page.locator('[data-testid="curve-chart"] details summary').focus();
await page.keyboard.press('Enter');
step('la tabla de respaldo se abre con el teclado', await page.locator('[data-testid="curve-chart"] details').evaluate((d) => d.open));
await shot(page, 'm1-panel-curva');
step('ningún aria-describedby ni aria-labelledby apunta a un id que no existe', (await danglingAria(page)).length === 0, { ids: await danglingAria(page) });

// 7. Guardar, calcular y reabrir
const saved = await saveDoc(page, 'm1-curva-3');
const m = saved.doc.materials[0];
step('guardado en la versión 0.8 con model shear_normal y la curva, sin c ni φ', saved.doc.version === '0.8' && m.model === 'shear_normal' && JSON.stringify(m.strength_curve) === JSON.stringify(WANT) && !('cohesion' in m) && !('friction_angle' in m), { version: saved.doc.version, m });
const report = await calcAndCompare(page, 'Curva τ–σ′n', saved);
if (report) step('el informe trae la resistencia de cada base con la ley de la curva', (report.results[0]?.strength?.slices ?? []).some((e) => e.law === 'shear_normal'), { leyes: [...new Set((report.results[0]?.strength?.slices ?? []).map((e) => e.law))] });
await reopenSame(page, 'Curva τ–σ′n', saved, 'm1-curva-4');
await tab(page, 'Materiales');
const shown = [];
for (let i = 0; i < 5; i += 1) shown.push([lib.num(await cell(i, 0).inputValue()), lib.num(await cell(i, 1).inputValue())]);
step('reabierto, la tabla muestra los cinco puntos', (await page.getByLabel(`${M}: Modelo`).inputValue()) === 'shear_normal' && JSON.stringify(shown) === JSON.stringify(WANT), { shown });
await recalcSame(page, 'Curva τ–σ′n', report);

// 8. Imperial: las dos columnas se convierten
await tab(page, 'Proyecto');
await at(page, '/units').selectOption('imperial');
await page.getByRole('button', { name: /Convertir los valores/ }).click();
await page.waitForTimeout(300);
const imp = (await saveDoc(page, 'm1-curva-5')).doc;
const k = 20.885434;
step('en imperial las dos columnas de la curva pasan a psf', imp.units === 'imperial' && imp.materials[0].strength_curve.every((p, i) => Math.abs(p[0] - WANT[i][0] * k) <= 1e-5 * Math.max(1, WANT[i][0] * k) && Math.abs(p[1] - WANT[i][1] * k) <= 1e-5 * Math.max(1, WANT[i][1] * k)), { curve: imp.materials[0].strength_curve });
await tab(page, 'Materiales');
step('los encabezados de la tabla pasan a psf', (await page.locator('[data-testid="curve-block"] table.ep-pair-table thead').textContent()).includes('σ′n (psf)'));

await finish(browser, page);
