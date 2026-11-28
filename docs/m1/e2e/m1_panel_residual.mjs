// M1-1 W-A · resistencia residual y «Estado de resistencia: Pico / Residual» desde la interfaz (F8.6, F8.11): el grupo de opciones del panel
// «Análisis» con la nota de qué materiales conservan su resistencia, la validación de que toda capa Mohr-Coulomb tenga residual (con el
// mensaje del motor), la residual del material en «Materiales»; se guarda en 0.8, se calcula con «Pico» y con «Residual» (con
// OGS_V08_ENGINE), se vuelve a abrir y se vuelve a «Pico».
// Uso: ver m1_panel_lib.mjs.
import { lib, HAS_ENGINE, startPanel, simpleSlope, at, setField, saveDoc, textOf, linkedError, danglingAria, calcAndCompare, reopenSame, recalcSame, finish } from './m1_panel_lib.mjs';
const { launchTap, tab, step, shot } = lib;

const { browser, page } = await launchTap();
await startPanel(page);
const id = await simpleSlope(page);
const M = `Material ${id}`;
const radio = (name) => page.getByRole('radio', { name, exact: true });
const peak0 = (await saveDoc(page, 'm1-res-0')).doc;
const c = peak0.materials[0].cohesion;
const phi = peak0.materials[0].friction_angle;
const basePeak = HAS_ENGINE ? await lib.checkReport(page) : null;

// 1. El grupo «Estado de resistencia» del panel «Análisis»
await tab(page, 'Análisis');
const group = await page.locator('[data-testid="strength-state"]').evaluate((f) => {
  const radios = [...f.querySelectorAll('input[type="radio"]')];
  const note = (radios[0].getAttribute('aria-describedby') ?? '').split(/\s+/).map((i) => document.getElementById(i)?.textContent ?? '').join(' ');
  return { tag: f.tagName, legend: f.querySelector('legend')?.textContent, options: radios.map((r) => [r.value, r.checked, r.closest('label')?.textContent.trim()]), names: new Set(radios.map((r) => r.name)).size, note };
});
step('«Estado de resistencia» es un grupo con leyenda y dos opciones, «Pico» marcada por defecto', group.tag === 'FIELDSET' && group.legend === 'Estado de resistencia' && JSON.stringify(group.options) === JSON.stringify([['peak', true, 'Pico'], ['residual', false, 'Residual']]) && group.names === 1, group);
step('la nota de F8.6, enlazada a las opciones, dice qué materiales conservan su resistencia', /Los materiales «No drenado \(Su\)», Hoek-Brown, SHANSEP y «Curva τ–σ′n» conservan su resistencia\./.test(group.note), { note: group.note });
const hint = { text: await textOf(page, 'strength-state-missing'), role: await page.locator('[data-testid="strength-state-missing"]').getAttribute('role') };
step('con «Pico», avisa (sin tono de error) de qué faltaría para «Residual»', hint.role === null && hint.text === `Para calcular con «Residual» falta la resistencia residual del material «${id}». Defínala en el panel «Materiales».`, hint);

// 2. «Residual» sin la residual del material: error con el mensaje del motor, y no se calcula
await radio('Pico').focus();
await page.keyboard.press('ArrowDown'); // las opciones se recorren con las flechas
await page.waitForTimeout(100);
const alert = { checked: await radio('Residual').isChecked(), text: await textOf(page, 'strength-state-missing'), role: await page.locator('[data-testid="strength-state-missing"]').getAttribute('role'), linked: await radio('Residual').evaluate((el) => (el.getAttribute('aria-describedby') ?? '').split(/\s+/).some((i) => document.getElementById(i)?.getAttribute('data-testid') === 'strength-state-missing') ) };
step('con el teclado se elige «Residual»; como falta la residual del material, el aviso pasa a error (role="alert") enlazado a las opciones', alert.checked && alert.role === 'alert' && alert.linked && alert.text === `Estado de resistencia: con «Residual» falta la resistencia residual del material «${id}». Defínala en el panel «Materiales» o vuelva a «Pico».`, alert);
await page.getByRole('button', { name: 'Comprobar', exact: true }).first().click();
await page.waitForTimeout(800);
const live = await textOf(page, 'live-alert');
const issues = await page.$$eval('.ep-issue-item', (l) => l.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
step('«Comprobar» no calcula y dice por qué con el mensaje del motor', /No se puede calcular: materials\[0\]\.residual es obligatorio con analysis\.strength_state "residual"/.test(live ?? '') && issues.some((t) => t.includes('materials[0].residual es obligatorio con analysis.strength_state "residual"') && t.includes('/materials/0/residual')), { live, issues });

// E18h §2: la incidencia es un botón de Diagnósticos que abre «Materiales» y deja el foco en la casilla de la residual de ese material.
await lib.showView(page, 'Resultados');
await page.locator('li.ep-issue-item button.ep-issue').first().click();
await page.waitForTimeout(350);
const focused = await page.evaluate(() => ({ path: document.activeElement?.getAttribute('data-path') ?? null, type: document.activeElement?.getAttribute('type'), tab: document.querySelector('#ea-tab-materials')?.getAttribute('aria-selected') }));
step('la incidencia de Diagnósticos lleva el foco a la casilla «Definir la resistencia residual» del material, en «Materiales»', focused.path === '/materials/0/residual' && focused.type === 'checkbox' && focused.tab === 'true', focused);
await lib.showView(page, 'Lienzo');

// 3. La residual del material, en «Materiales»
await tab(page, 'Materiales');
const box = page.getByLabel(`${M}: Definir la resistencia residual`, { exact: true });
const help = await box.evaluate((el) => (el.getAttribute('aria-describedby') ?? '').split(/\s+/).map((i) => document.getElementById(i)?.textContent ?? '').join(' '));
step('la casilla de la residual enlaza su ayuda: cuándo se usa y que no puede superar la de pico', !(await box.isChecked()) && /Se usa solo con el estado de resistencia «Residual» del panel «Análisis»/.test(help) && /no pueden ser mayores que los de pico/.test(help), { help });
await box.check();
await page.waitForSelector('[data-path="/materials/0/residual/cohesion"]');
step('al marcarla pide los dos valores, sin inventarlos: los campos están vacíos y la tarjeta queda pendiente', (await at(page, '/materials/0/residual/cohesion').inputValue()) === '' && (await at(page, '/materials/0/residual/friction_angle').inputValue()) === '' && (await page.locator('[data-testid="material-pending"]').count()) === 1);
step('los campos tienen su etiqueta con la unidad', (await page.getByLabel(`${M}: Cohesión residual c_r (kPa)`, { exact: true }).count()) === 1 && (await page.getByLabel(`${M}: Ángulo de fricción residual φ_r (°)`, { exact: true }).count()) === 1);
await at(page, '/materials/0/residual/cohesion').fill(String(c + 5));
const cError = await linkedError(page, '/materials/0/residual/cohesion');
step('una cohesión residual mayor que la de pico: inválida, con su mensaje', cError !== null && /Cohesión residual c_r: debe ser igual o mayor que 0 y no mayor que la cohesión de pico/.test(cError), { cError });
const cr = Math.max(0, c - 6);
const phir = phi - 8;
await setField(page, '/materials/0/residual/cohesion', cr);
await setField(page, '/materials/0/residual/friction_angle', phir);
step('con los dos valores, la residual entra al modelo y no queda borrador', (await page.locator('[data-testid="material-pending"]').count()) === 0);
await shot(page, 'm1-panel-residual-material');

// 4. De vuelta en «Análisis»: ya no falta nada
await tab(page, 'Análisis');
step('con la residual definida, «Residual» sigue elegido y ya no hay aviso', (await radio('Residual').isChecked()) && (await page.locator('[data-testid="strength-state-missing"]').count()) === 0);
await shot(page, 'm1-panel-residual-analisis');
step('ningún aria-describedby ni aria-labelledby apunta a un id que no existe', (await danglingAria(page)).length === 0, { ids: await danglingAria(page) });

// 5. Guardar, calcular y reabrir
const saved = await saveDoc(page, 'm1-res-1');
step('guardado en la versión 0.8 con la residual del material y el estado «residual»', saved.doc.version === '0.8' && saved.doc.analysis.strength_state === 'residual' && JSON.stringify(saved.doc.materials[0].residual) === JSON.stringify({ cohesion: cr, friction_angle: phir }) && saved.doc.materials[0].cohesion === c && saved.doc.materials[0].friction_angle === phi, { analysis: saved.doc.analysis.strength_state, m: saved.doc.materials[0] });
const report = await calcAndCompare(page, 'Residual', saved);
if (report && basePeak) {
  for (const r of report.results) {
    const r0 = basePeak.results.find((x) => x.method === r.method);
    step(`Residual: ${r.method}: con la resistencia residual el FS es menor que con la de pico`, r.fos < r0.fos, { pico: r0.fos, residual: r.fos });
  }
}
await reopenSame(page, 'Residual', saved, 'm1-res-2');
await tab(page, 'Análisis');
step('reabierto, el panel «Análisis» muestra «Residual»', await radio('Residual').isChecked());
await tab(page, 'Materiales');
step('reabierto, el material muestra su residual', (await box.isChecked()) && lib.num(await at(page, '/materials/0/residual/cohesion').inputValue()) === cr && lib.num(await at(page, '/materials/0/residual/friction_angle').inputValue()) === phir);
await recalcSame(page, 'Residual', report);

// 6. Volver a «Pico»: el campo sale del archivo y la residual se guarda sin usarse
await tab(page, 'Análisis');
await radio('Pico').check();
const back = await saveDoc(page, 'm1-res-3');
step('al volver a «Pico», analysis.strength_state sale del archivo y la residual del material se conserva', !('strength_state' in back.doc.analysis) && JSON.stringify(back.doc.materials[0].residual) === JSON.stringify({ cohesion: cr, friction_angle: phir }) && back.doc.version === '0.8', { analysis: Object.keys(back.doc.analysis), version: back.doc.version });
if (HAS_ENGINE && basePeak) {
  const again = await lib.checkReport(page);
  step('con «Pico», la residual definida no cambia el FS (se guarda sin usarse)', (again.results ?? []).every((r) => r.fos === basePeak.results.find((x) => x.method === r.method)?.fos), { a: basePeak.results.map((r) => r.fos), b: (again.results ?? []).map((r) => r.fos), error: again.error });
} else console.log('PENDIENTE (OGS_V08_ENGINE): Residual: con «Pico» el FS es el del modelo sin residual');

// 7. Imperial: la cohesión residual se convierte; el ángulo no
await tab(page, 'Proyecto');
await at(page, '/units').selectOption('imperial');
await page.getByRole('button', { name: /Convertir los valores/ }).click();
await page.waitForTimeout(300);
const imp = (await saveDoc(page, 'm1-res-4')).doc.materials[0];
step('en imperial la cohesión residual pasa a psf y el ángulo residual no cambia', Math.abs(imp.residual.cohesion - cr * 20.885434) <= 1e-5 * Math.max(1, cr * 20.885434) && imp.residual.friction_angle === phir, { residual: imp.residual });
await at(page, '/units').selectOption('SI');
await page.getByRole('button', { name: /Convertir los valores/ }).click();
await page.waitForTimeout(300);

// 8. Quitar la residual: el archivo vuelve a su versión anterior
await tab(page, 'Materiales');
await box.uncheck();
const off = await saveDoc(page, 'm1-res-5');
step('al desmarcar la residual, sale del modelo y el archivo vuelve a la versión de antes de la 0.8', !('residual' in off.doc.materials[0]) && off.doc.version === peak0.version, { version: off.doc.version, antes: peak0.version });

await finish(browser, page);
