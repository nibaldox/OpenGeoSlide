// M1-1 W-A · axe (serious y critical = 0) en el panel con cada capacidad de M1 abierta, en claro y oscuro, con la plantilla de `iw_h_axe.mjs`:
// «Materiales» con Barton-Bandis, la curva τ–σ′n, la moduladora, la residual y las juntas (las tres leyes), también con errores y filas
// pendientes a la vista y con las tablas de respaldo de los gráficos abiertas; «Análisis» con el estado de resistencia (con y sin el error de
// la residual que falta) y el formulario de material nuevo con la curva y con juntas. Además, el orden del teclado dentro de una tabla.
// No calcula: corre igual con y sin el motor nuevo. Necesita axe-core en $TMPDIR/x8-ux/node_modules.
// Uso: ver m1_panel_lib.mjs.
import { lib, startPanel, at, writeModel, fiveCapabilities, danglingAria } from './m1_panel_lib.mjs';
const { launchTap, openFile, tab, step, summary, shot, axe } = lib;

const file = writeModel('m1-axe-cinco', fiveCapabilities());
for (const scheme of ['light', 'dark']) {
  const tag = scheme === 'light' ? 'claro' : 'oscuro';
  const { browser, page } = await launchTap({ colorScheme: scheme, theme: scheme });
  await startPanel(page);
  await openFile(page, file);
  const vw = async (name, fn) => {
    await fn();
    await page.waitForTimeout(250);
    await shot(page, `m1-panel-axe-${scheme}-${name}`);
    await axe(page, `${name} (${tag})`);
    const dangling = await danglingAria(page);
    step(`${name} (${tag}): cada aria-describedby y aria-labelledby apunta a un id que existe`, dangling.length === 0, { dangling });
  };

  // «Materiales» con las cinco capacidades
  await vw('materiales-cinco-capacidades', async () => { await tab(page, 'Materiales'); });
  const unnamed = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('#root input:not([type="hidden"]), #root select, #root textarea, #root button')) {
      if (el.closest('[hidden], [aria-hidden="true"]') || el.getClientRects().length === 0) continue;
      const labelled = (el.labels && el.labels.length > 0) || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || (el.tagName === 'BUTTON' && el.textContent.trim() !== '');
      if (!labelled) out.push(`${el.tagName.toLowerCase()}[data-path="${el.getAttribute('data-path') ?? ''}"]`);
    }
    return out;
  });
  step(`${tag}: cada control visible del panel tiene nombre (etiqueta o aria-label)`, unnamed.length === 0, { unnamed });
  // WCAG 2.5.3 (la regla `label-content-name-mismatch` de axe solo mira lo que está en pantalla): en todo el panel, el nombre de un botón contiene su texto visible.
  const mismatch = await page.$$eval('#ea-tabpanel button[aria-label]', (l) => l.filter((b) => { const t = b.textContent.replace(/\s+/g, ' ').trim().toLowerCase(); return t !== '' && !b.getAttribute('aria-label').replace(/\s+/g, ' ').toLowerCase().includes(t); }).map((b) => `${b.getAttribute('aria-label')} ≠ ${b.textContent.trim()}`));
  step(`${tag}: el nombre accesible de cada botón del panel contiene su texto visible`, mismatch.length === 0, { mismatch });
  const tables = await page.$$eval('table.ep-pair-table', (l) => l.map((t) => ({ caption: (t.querySelector('caption')?.textContent ?? '').trim(), cols: t.querySelectorAll('thead th[scope="col"]').length, rows: t.querySelectorAll('tbody tr').length, rowHeads: t.querySelectorAll('tbody th[scope="row"]').length })));
  step(`${tag}: las cuatro tablas editables (dos curvas y dos moduladoras) tienen título, encabezados de columna y un encabezado por fila`, tables.length === 4 && tables.every((t) => t.caption !== '' && t.cols >= 3 && t.rowHeads === t.rows), { tables });
  const charts = await page.$$eval('figure.ep-chart svg', (l) => l.map((svg) => ({ role: svg.getAttribute('role'), named: (svg.getAttribute('aria-labelledby') ?? '').split(/\s+/).every((i) => (document.getElementById(i)?.textContent ?? '') !== ''), table: Boolean(svg.closest('figure').querySelector('details table')) })));
  step(`${tag}: los seis gráficos son imágenes con nombre y descripción, cada uno con su tabla de respaldo`, charts.length === 6 && charts.every((c) => c.role === 'img' && c.named && c.table), { n: charts.length });

  // Las tablas de respaldo de los gráficos, abiertas
  await vw('materiales-tablas-de-respaldo-abiertas', async () => { await page.$$eval('figure.ep-chart details', (l) => l.forEach((d) => { d.open = true; })); });
  await page.$$eval('figure.ep-chart details', (l) => l.forEach((d) => { d.open = false; }));

  // El teclado dentro de una tabla: σ′n → τ → «Agregar» → «Quitar» → fila siguiente
  await at(page, '/materials/1/strength_curve/0/0').focus();
  const order = [];
  for (let i = 0; i < 4; i += 1) {
    await page.keyboard.press('Tab');
    order.push(await page.evaluate(() => document.activeElement?.getAttribute('data-path') ?? document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName));
  }
  step(`${tag}: Tab recorre la fila en orden (τ, «Agregar», «Quitar») y sigue en la fila siguiente`, order[0] === '/materials/1/strength_curve/0/1' && /agregar una fila después de la fila 1$/.test(order[1]) && /quitar la fila 1$/.test(order[2]) && order[3] === '/materials/1/strength_curve/1/0', { order });
  const ring = await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return { outline: s.outlineStyle, width: s.outlineWidth, shadow: s.boxShadow }; });
  step(`${tag}: el campo con el foco se distingue (contorno o sombra de foco)`, (ring.outline !== 'none' && ring.width !== '0px') || ring.shadow !== 'none', ring);

  // Con errores y filas pendientes a la vista
  await vw('materiales-con-errores', async () => {
    await at(page, '/materials/1/strength_curve/2/0').fill('0,5'); // σ′n que no crece: fila pendiente
    await at(page, '/materials/3/jrc').fill('25'); // JRC fuera de [0, 20]
    await at(page, '/materials/2/joints/0/dip').fill('95'); // buzamiento fuera de [0, 90]
    await at(page, '/materials/4/residual/cohesion').fill('99'); // mayor que la de pico
    await at(page, '/materials/4/anisotropy/5/0').fill('95'); // α fuera de [−90, 90]
  });
  const invalid = await page.$$eval('[aria-invalid="true"]', (l) => l.map((el) => ({ path: el.getAttribute('data-path'), described: (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean).some((i) => { const n = document.getElementById(i); return n && (n.classList.contains('ep-error') || n.getAttribute('role') === 'alert' || n.querySelector('.ep-error, li')); }) })));
  step(`${tag}: cada campo inválido lo declara (aria-invalid) y enlaza su mensaje`, invalid.length >= 5 && invalid.every((f) => f.described), { invalid });
  for (const p of ['/materials/1/strength_curve/2/0', '/materials/3/jrc', '/materials/2/joints/0/dip', '/materials/4/residual/cohesion', '/materials/4/anisotropy/5/0']) await at(page, p).press('Escape');
  step(`${tag}: Esc en cada campo descarta su borrador`, (await page.locator('[aria-invalid="true"]').count()) === 0 && (await page.locator('[data-testid="material-pending"]').count()) === 0);

  // Una familia nueva sin completar («Buza hacia» sin elegir) y la casilla de la moduladora deshabilitada con su motivo
  await vw('materiales-familia-nueva-pendiente', async () => {
    await page.getByRole('button', { name: 'Material macizo: agregar una familia de juntas', exact: true }).click();
    await page.waitForSelector('[data-path="/materials/2/joints/3/dip"]');
  });
  await at(page, '/materials/2/joints/3/dip').press('Escape');

  // Material nuevo con la curva y con juntas
  await vw('material-nuevo-con-juntas', async () => {
    const open = page.getByRole('button', { name: /Nuevo material|Agregar material/ }).first();
    if ((await page.getByLabel('Nuevo material: Modelo', { exact: true }).count()) === 0) await open.click();
    await page.getByLabel('Nuevo material: Modelo', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Nuevo material: agregar una familia de juntas', exact: true }).click();
  });
  await vw('material-nuevo-con-la-curva', async () => { await page.getByLabel('Nuevo material: Modelo', { exact: true }).selectOption('shear_normal'); });
  await vw('material-nuevo-barton-bandis', async () => { await page.getByLabel('Nuevo material: Modelo', { exact: true }).selectOption('barton_bandis'); });
  // Se cierra el formulario de material nuevo: con un borrador abierto, cambiar de pestaña pide confirmar.
  await page.locator('#ea-tabpanel').getByRole('button', { name: /^Cancelar/ }).first().click();
  await page.waitForTimeout(150);

  // «Análisis»: el estado de resistencia, sin faltantes y con el error de la residual que falta
  await vw('analisis-estado-residual', async () => { await tab(page, 'Análisis'); });
  await vw('analisis-residual-con-faltante', async () => {
    await tab(page, 'Materiales');
    await page.getByLabel('Material cobertura: Definir la resistencia residual', { exact: true }).uncheck();
    await tab(page, 'Análisis');
    await page.waitForSelector('[data-testid="strength-state-missing"][role="alert"]');
  });
  await vw('analisis-pico-con-aviso', async () => { await page.getByRole('radio', { name: 'Pico', exact: true }).check(); });

  step(`sin errores de consola (${tag})`, lib.errors.length === 0, { errores: lib.errors.slice(0, 5) });
  await browser.close();
}
process.exit(summary() ? 1 : 0);
