// M1-1 W-A fase B · Diagnósticos lleva el foco a los campos de la v0.8 (07_CONTRATOS_M1.md E18h §2): se abre un modelo con un error en cada
// capacidad (Barton-Bandis, curva τ–σ′n, moduladora, residual, y las juntas con sus tres leyes), «Comprobar» los lista con el mensaje del
// motor, y cada incidencia es un botón que abre «Materiales» y deja el foco en el control de ese dato (su `data-path`), también con el teclado.
// No calcula: el modelo tiene errores. Corre igual con y sin el motor nuevo.
// Uso: ver m1_panel_lib.mjs.
import { lib, startPanel, writeModel, fiveCapabilities, panelErrors, finish } from './m1_panel_lib.mjs';
const { launchTap, openFile, step, shot } = lib;

// El modelo de las cinco capacidades con un error por regla. Cada fila: la ruta de la incidencia (el puntero JSON del dato culpable), el
// `data-path` del control que debe recibir el foco y un trozo del mensaje del motor.
const model = fiveCapabilities();
const [base, falla, macizo, estrato, cobertura] = model.materials;
estrato.jrc = 25;
falla.strength_curve[2] = [0.5, 8.8334];
cobertura.anisotropy[5] = [95, 1];
cobertura.residual = { cohesion: 99, friction_angle: 22 };
base.anisotropy = [[0, 1]];
macizo.joints[0].strength.jcs = 0;
macizo.joints[1].dip = 95;
macizo.joints[2].strength.strength_curve[1] = [50, -1];
macizo.joints.push({ dip: 5, dip_direction: 'right', a: 0, b: 5, strength: { model: 'mohr_coulomb', cohesion: 1, friction_angle: 20 } });
const EXPECTED = [
  { path: '/materials/0/anisotropy', focus: '/materials/0/anisotropy', text: "la anisotropy del material 'base' debe tener de 2 a 50 pares, no 1", what: 'moduladora con una sola fila: la casilla' },
  { path: '/materials/1/strength_curve/2', focus: '/materials/1/strength_curve/2/0', text: "la strength_curve del material 'falla' debe tener σ′n estrictamente creciente", what: 'curva: la celda σ′n de la fila culpable' },
  { path: '/materials/2/joints/0/strength/jcs', focus: '/materials/2/joints/0/strength/jcs', text: "el JCS de la junta 1 del material 'macizo' debe ser finito y > 0", what: 'junta Barton-Bandis: su JCS' },
  { path: '/materials/2/joints/1/dip', focus: '/materials/2/joints/1/dip', text: "el dip de la junta 2 del material 'macizo' debe ser finito y estar en [0, 90]", what: 'junta: su buzamiento' },
  { path: '/materials/2/joints/2/strength/strength_curve/1', focus: '/materials/2/joints/2/strength/strength_curve/1/0', text: "la strength_curve de la junta 3 del material 'macizo' debe tener τ ≥ 0", what: 'junta de curva: la fila culpable de su tabla' },
  { path: '/materials/2/joints/3/strength/residual', focus: '/materials/2/joints/3/strength/residual', text: 'materials[2].joints[3].strength.residual es obligatorio con analysis.strength_state "residual"', what: 'junta Mohr-Coulomb sin residual: su casilla' },
  { path: '/materials/3/jrc', focus: '/materials/3/jrc', text: "el JRC del material 'estrato' debe estar en [0, 20]", what: 'Barton-Bandis: su JRC' },
  { path: '/materials/4/anisotropy/5', focus: '/materials/4/anisotropy/5/0', text: "la anisotropy del material 'cobertura' debe tener α en [-90, 90]", what: 'moduladora: la celda α de la fila culpable' },
  { path: '/materials/4/residual/cohesion', focus: '/materials/4/residual/cohesion', text: 'cobertura', what: 'residual: su cohesión' },
];

const file = writeModel('m1-diagnosticos', model);
const { browser, page } = await launchTap();
await startPanel(page);
await openFile(page, file);
step('el archivo con errores de rango se abre (la forma es válida): los errores los da la validación', (await page.locator('.ea-status strong').first().textContent()).includes('Las cinco capacidades de M1'));

// 1. «Comprobar» no calcula y Diagnósticos lista las incidencias con el mensaje del motor
await page.getByRole('button', { name: 'Comprobar', exact: true }).first().click();
await page.waitForTimeout(800);
await page.locator('#view-results').click(); // Diagnósticos vive en la vista «Resultados»
await page.waitForSelector('.ep-issue', { timeout: 20000 });
const readIssues = () => page.$$eval('li.ep-issue-item', (l) => l.map((li, i) => {
  const detail = li.querySelector('details p')?.textContent ?? '';
  return { i, button: li.querySelector('button.ep-issue') !== null, text: (li.querySelector('.ep-issue span:last-child')?.textContent ?? '').replace(/\s+/g, ' ').trim(), path: detail.split(' · ').find((p) => p.startsWith('/')) ?? null, badge: li.querySelector('.ep-badge')?.textContent ?? '' };
}));
const issues = await readIssues();
const errors = issues.filter((x) => x.badge === 'Error');
step('«Comprobar» no calcula: dice cuántos errores hay y remite a Diagnósticos', /No se puede calcular/.test((await page.locator('[data-testid="live-alert"]').textContent()) ?? '') && errors.length >= EXPECTED.length, { errores: errors.length, alerta: (await page.locator('[data-testid="live-alert"]').textContent())?.slice(0, 160) });
for (const e of EXPECTED) {
  const found = errors.find((x) => x.path === e.path);
  step(`Diagnósticos lista ${e.path} con el mensaje del motor, como botón`, found !== undefined && found.button && found.text.includes(e.text), { found: found ?? null, rutas: errors.map((x) => x.path) });
}
const extra = errors.filter((x) => !EXPECTED.some((e) => e.path === x.path));
step('no hay errores fuera de los que el modelo trae a propósito', extra.length === 0, { extra });
await shot(page, 'm1-panel-diagnosticos-lista');

// 2. Cada incidencia lleva el foco a su control en «Materiales»
const active = () => page.evaluate(() => { const el = document.activeElement; const r = el?.getBoundingClientRect(); return { path: el?.getAttribute('data-path') ?? null, tag: el?.tagName ?? null, type: el?.getAttribute('type'), label: el?.getAttribute('aria-label') ?? (el?.id ? document.querySelector(`label[for="${el.id}"]`)?.textContent.replace(/\s+/g, ' ').trim() : null) ?? null, visible: Boolean(r && r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight), tab: document.querySelector('[role="tab"][aria-selected="true"][id^="ea-tab-"]')?.textContent.trim().split(/\s{2,}|\n/)[0] ?? null }; });
for (const [n, e] of EXPECTED.entries()) {
  const k = (await readIssues()).find((x) => x.path === e.path && x.button)?.i;
  if (k === undefined) { step(`${e.path}: la incidencia es un botón`, false); continue; }
  const button = page.locator('li.ep-issue-item').nth(k).locator('button.ep-issue');
  // Con el ratón y, una de cada dos, con el teclado (foco en el botón e Intro).
  if (n % 2 === 0) await button.click();
  else { await button.focus(); await page.keyboard.press('Enter'); }
  await page.waitForTimeout(350);
  const a = await active();
  step(`${e.path} → foco en ${e.focus} (${e.what}), en la pestaña «Materiales» y a la vista`, a.path === e.focus && /^Materiales/.test(a.tab ?? '') && a.visible, a);
}
await shot(page, 'm1-panel-diagnosticos-foco');

// 3. Desde el campo se corrige: al arreglar el JRC, su incidencia desaparece al volver a comprobar
const jrcIssue = (await readIssues()).find((x) => x.path === '/materials/3/jrc').i;
await page.locator('li.ep-issue-item').nth(jrcIssue).locator('button.ep-issue').click();
await page.waitForTimeout(300);
await page.keyboard.press('Control+a');
await page.keyboard.type('8');
await page.keyboard.press('Enter');
await page.waitForTimeout(200);
step('con el foco en el JRC, escribir 8 e Intro lo corrige en el modelo (sin tocar el ratón)', (await page.locator('[data-path="/materials/3/jrc"]').inputValue()) === '8' && !(await panelErrors(page)).some((t) => /JRC/.test(t)), { errores: (await panelErrors(page)).filter((t) => /JRC/.test(t)) });
await page.getByRole('button', { name: 'Comprobar', exact: true }).first().click();
await page.waitForTimeout(800);
const after = (await readIssues()).filter((x) => x.badge === 'Error').map((x) => x.path);
step('al comprobar de nuevo, la incidencia del JRC ya no está y las demás siguen', !after.includes('/materials/3/jrc') && after.length === EXPECTED.length - 1, { after });

await finish(browser, page);
