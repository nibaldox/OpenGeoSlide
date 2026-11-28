// M1-1 W-A · moduladora «Anisotropía por inclinación de la base» desde la interfaz (F8.4, F8.7, E18a §3, F8.11): la casilla, la tabla [α, f]
// con su gráfico, la ayuda del signo de α, la nota de SLOPE/W, las reglas (α en [−90, 90] creciente, f ≥ 0) y la exclusión con las juntas;
// se guarda en 0.8, se calcula (con OGS_V08_ENGINE), se vuelve a abrir, se pasa a «No drenado» y se desactiva.
// Uso: ver m1_panel_lib.mjs.
import { lib, HAS_ENGINE, startPanel, simpleSlope, at, saveDoc, textOf, linkedError, danglingAria, calcAndCompare, reopenSame, recalcSame, finish } from './m1_panel_lib.mjs';
const { launchTap, tab, step, shot } = lib;

const { browser, page } = await launchTap();
await startPanel(page);
const id = await simpleSlope(page);
const M = `Material ${id}`;
const NAME = 'Anisotropía por inclinación de la base';
const box = () => page.getByLabel(`${M}: Modular la resistencia según la inclinación de la base`, { exact: true });
const cell = (row, col) => at(page, `/materials/0/anisotropy/${row}/${col}`);
const addAfter = (row) => page.getByRole('button', { name: `${M}: ${NAME}, agregar una fila después de la fila ${row}`, exact: true });
const type = async (row, col, v) => { const c = cell(row, col); await c.fill(v); await c.press('Enter'); await page.waitForTimeout(60); };

// Sin moduladora: el FS de referencia (solo con el motor)
const base = HAS_ENGINE ? await lib.checkReport(page) : null;

// 1. La casilla y su ayuda
step('el bloque «Anisotropía por inclinación de la base» está en Mohr-Coulomb, con la casilla sin marcar', (await page.locator('[data-testid="anisotropy-block"] > .ep-block-title').textContent()) === NAME && !(await box().isChecked()));
const help = await box().evaluate((el) => (el.getAttribute('aria-describedby') ?? '').split(/\s+/).map((i) => document.getElementById(i)?.textContent ?? '').join(' '));
step('la ayuda enlazada a la casilla explica el signo de α (positiva en el escarpe, negativa hacia el pie) y qué multiplica f', /α es positiva donde la base baja en el sentido del deslizamiento \(el escarpe\) y negativa donde sube, hacia el pie/.test(help) && /f multiplica la cohesión c y el ángulo de fricción φ en grados \(no tan φ\)/.test(help), { help });
await box().focus();
await page.keyboard.press('Space'); // la casilla se marca con el teclado
await page.waitForSelector('[data-path="/materials/0/anisotropy/0/0"]');
const a0 = (await saveDoc(page, 'm1-mod-0')).doc;
step('al marcarla, la moduladora entra con f = 1 en todo el rango (no cambia la resistencia) y el archivo pasa a la 0.8', JSON.stringify(a0.materials[0].anisotropy) === JSON.stringify([[-90, 1], [90, 1]]) && a0.version === '0.8', { anisotropy: a0.materials[0].anisotropy, version: a0.version });
step('la nota de SLOPE/W aparece con la tabla (E18a §3)', /Si trae la función de SLOPE\/W, revise el signo de α/.test((await textOf(page, 'anisotropy-slopew-note')) ?? ''), { nota: await textOf(page, 'anisotropy-slopew-note') });

// 2. La tabla: se arma la función de seis puntos
const WANT = [[-90, 1], [10, 1], [25, 0.6], [45, 0.6], [60, 1], [90, 1]];
for (let i = 1; i <= 4; i += 1) {
  await addAfter(i).click();
  await page.waitForTimeout(80);
  await type(i, 0, String(WANT[i][0]));
  await type(i, 1, String(WANT[i][1]).replace('.', ','));
}
const a1 = (await saveDoc(page, 'm1-mod-1')).doc.materials[0].anisotropy;
step('la función de seis puntos escrita en la tabla es la del modelo', JSON.stringify(a1) === JSON.stringify(WANT), { a1 });
const table = await page.locator('[data-testid="anisotropy-block"] table.ep-pair-table').evaluate((t) => ({ caption: t.querySelector('caption')?.textContent ?? '', cols: [...t.querySelectorAll('thead th[scope="col"]')].map((th) => th.textContent.trim()), rowHeads: t.querySelectorAll('tbody th[scope="row"]').length }));
step('la tabla tiene título, encabezados «α (°)» y «Factor f» y encabezado de fila', table.caption.includes(NAME) && table.cols.includes('α (°)') && table.cols.includes('Factor f') && table.rowHeads === 6, table);

// 3. Reglas de F8.4
await cell(5, 0).fill('95');
const rangeError = await linkedError(page, '/materials/0/anisotropy/5/0');
step('α = 95: inválida (α debe estar entre −90° y 90°)', rangeError !== null && /α debe estar entre −90° y 90°/.test(rangeError), { rangeError });
await cell(5, 0).press('Escape');
await cell(2, 0).fill('5');
const orderError = await linkedError(page, '/materials/0/anisotropy/2/0');
step('α que no crece: inválida, y no se pueden agregar filas mientras tanto', orderError !== null && /α debe ser estrictamente creciente/.test(orderError) && (await addAfter(1).isDisabled()), { orderError });
await cell(2, 0).press('Escape');
await cell(2, 1).fill('-0,1');
const fError = await linkedError(page, '/materials/0/anisotropy/2/1');
step('f negativo: inválido', fError !== null && /f debe ser igual o mayor que 0/.test(fError), { fError });
await cell(2, 1).press('Escape');
const last = await addAfter(6).evaluate((b) => ({ disabled: b.disabled, title: b.title }));
step('después de α = 90 no cabe otra fila: «Agregar» deshabilitado con su motivo', last.disabled && last.title.length > 5, last);
const kept = (await saveDoc(page, 'm1-mod-2')).doc.materials[0].anisotropy;
step('ningún valor inválido llegó al modelo', JSON.stringify(kept) === JSON.stringify(WANT), { kept });

// 4. El gráfico
const chart = await page.locator('[data-testid="anisotropy-chart"]').evaluate((fig) => {
  const svg = fig.querySelector('svg');
  const ids = (svg.getAttribute('aria-labelledby') ?? '').split(/\s+/);
  return { role: svg.getAttribute('role'), name: ids.map((i) => document.getElementById(i)?.textContent ?? '').join(' · '), dots: svg.querySelectorAll('.ep-chart-dot').length, rows: fig.querySelectorAll('details table tbody tr').length };
});
step('el gráfico f(α) es una imagen con nombre, describe el signo de α y tiene su tabla de respaldo', chart.role === 'img' && chart.name.includes(`${M}: gráfico del factor de anisotropía f(α)`) && /con f entre 0,6 y 1/.test(chart.name) && /α es positiva donde la base baja en el sentido del deslizamiento/.test(chart.name) && chart.dots === 6 && chart.rows >= 6, chart);
await shot(page, 'm1-panel-moduladora');

// 5. F8.7: con la moduladora no se agregan juntas
const add = page.getByRole('button', { name: `${M}: agregar una familia de juntas`, exact: true });
const blocked = await add.evaluate((b) => ({ disabled: b.disabled, title: b.title, note: document.getElementById(b.getAttribute('aria-describedby') ?? '')?.textContent ?? null }));
step('con la moduladora, «Agregar una familia de juntas» queda deshabilitado y dice por qué (título y nota enlazada)', blocked.disabled && /juntas/.test(blocked.title) && blocked.note !== null && blocked.note.replace(/\.$/, '') === blocked.title, blocked);
step('ningún aria-describedby ni aria-labelledby apunta a un id que no existe', (await danglingAria(page)).length === 0, { ids: await danglingAria(page) });

// 6. Guardar, calcular y reabrir
const saved = await saveDoc(page, 'm1-mod-3');
step('guardado en la versión 0.8 con la moduladora en el material Mohr-Coulomb', saved.doc.version === '0.8' && saved.doc.materials[0].model === 'mohr_coulomb' && JSON.stringify(saved.doc.materials[0].anisotropy) === JSON.stringify(WANT));
const report = await calcAndCompare(page, 'Moduladora', saved);
if (report && base) {
  const entries = (report.results[0]?.strength?.slices ?? []).filter((e) => e.law === 'anisotropy');
  step('el informe trae el factor f de cada base, entre 0,6 y 1', entries.length > 0 && entries.every((e) => e.factor >= 0.6 - 1e-12 && e.factor <= 1 + 1e-12) && entries.some((e) => e.factor < 1), { n: entries.length, f: [...new Set(entries.map((e) => Number(e.factor.toFixed(3))))].slice(0, 8) });
  for (const r of report.results) {
    const r0 = base.results.find((x) => x.method === r.method);
    step(`Moduladora: ${r.method}: con f < 1 en parte de la base, el FS baja respecto del modelo sin moduladora`, r.fos < r0.fos, { sin: r0.fos, con: r.fos });
  }
}
await reopenSame(page, 'Moduladora', saved, 'm1-mod-4');
await tab(page, 'Materiales');
const shown = [];
for (let i = 0; i < 6; i += 1) shown.push([lib.num(await cell(i, 0).inputValue().then((v) => v.replace('−', '-'))), lib.num(await cell(i, 1).inputValue())]);
step('reabierto, la casilla está marcada y la tabla muestra los seis puntos', (await box().isChecked()) && JSON.stringify(shown) === JSON.stringify(WANT), { shown });
await recalcSame(page, 'Moduladora', report);

// 7. Imperial: α y f no tienen unidad
await tab(page, 'Proyecto');
await at(page, '/units').selectOption('imperial');
await page.getByRole('button', { name: /Convertir los valores/ }).click();
await page.waitForTimeout(300);
const imp = (await saveDoc(page, 'm1-mod-5')).doc;
step('en imperial la moduladora no cambia (α en grados y f sin unidad)', imp.units === 'imperial' && JSON.stringify(imp.materials[0].anisotropy) === JSON.stringify(WANT), { anisotropy: imp.materials[0].anisotropy });
await at(page, '/units').selectOption('SI');
await page.getByRole('button', { name: /Convertir los valores/ }).click();
await page.waitForTimeout(300);

// 8. «No drenado» la conserva y explica su efecto; Hoek-Brown no la ofrece
await tab(page, 'Materiales');
await page.getByLabel(`${M}: Modelo`).selectOption('undrained');
await page.waitForSelector('[data-path="/materials/0/undrained_strength"]');
const und = (await saveDoc(page, 'm1-mod-6')).doc.materials[0];
const helpU = await box().evaluate((el) => (el.getAttribute('aria-describedby') ?? '').split(/\s+/).map((i) => document.getElementById(i)?.textContent ?? '').join(' '));
step('al pasar a «No drenado (Su)» la moduladora se conserva y la ayuda dice que f multiplica Su', und.model === 'undrained' && JSON.stringify(und.anisotropy) === JSON.stringify(WANT) && /f multiplica Su después de aplicar el límite de Su/.test(helpU), { und, helpU });
await page.getByLabel(`${M}: Modelo`).selectOption('hoek_brown');
await page.waitForSelector('[data-path="/materials/0/gsi"]');
step('Hoek-Brown no ofrece la moduladora (F8.4)', (await page.locator('[data-testid="anisotropy-block"]').count()) === 0);
await at(page, '/materials/0/gsi').press('Escape');
await page.waitForTimeout(100);

// 9. Desmarcar: el campo sale del modelo y la versión baja
step('Esc descarta el cambio de modelo: vuelve «No drenado (Su)» con su moduladora', (await page.getByLabel(`${M}: Modelo`).inputValue()) === 'undrained' && (await box().isChecked()));
await box().uncheck();
const off = (await saveDoc(page, 'm1-mod-7')).doc;
step('al desmarcar la casilla, la moduladora sale del modelo y el archivo vuelve a una versión anterior a la 0.8', !('anisotropy' in off.materials[0]) && off.version !== '0.8' && (await page.locator('[data-testid="anisotropy-chart"]').count()) === 0, { version: off.version, m: off.materials[0] });

await finish(browser, page);
