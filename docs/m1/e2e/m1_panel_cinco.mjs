// M1-1 W-A · las cinco capacidades de M1 en un mismo modelo, por la interfaz (F8.11; brief W-A, punto 9): se abre un archivo con Barton-Bandis,
// la curva τ–σ′n, la moduladora, las juntas (una familia por ley) y la residual con el estado «residual»; el panel lo muestra sin borradores,
// se guarda y se vuelve a abrir sin pérdida, se calcula (con OGS_V08_ENGINE) y se convierte a imperial con el mismo FS.
// Uso: ver m1_panel_lib.mjs.
import { lib, HAS_ENGINE, startPanel, at, saveDoc, writeModel, fiveCapabilities, sameJson, panelErrors, danglingAria, calcAndCompare, reopenSame, recalcSame, finish } from './m1_panel_lib.mjs';
const { launchTap, tab, step, shot, openFile } = lib;

const model = fiveCapabilities();
const file = writeModel('m1-cinco-0', model);
const { browser, page } = await launchTap();
await startPanel(page);
await openFile(page, file);

// 1. El panel muestra cada capacidad, sin errores ni borradores
await tab(page, 'Materiales');
const cards = await page.$$eval('fieldset.ep-card', (l) => l.map((card) => ({ legend: card.querySelector('legend')?.textContent.trim(), model: card.querySelector('select')?.value, blocks: [...card.querySelectorAll('[data-testid$="-block"]')].map((b) => b.getAttribute('data-testid')), joints: card.querySelectorAll('[data-testid^="joint-summary-"]').length, charts: card.querySelectorAll('svg[role="img"]').length, pending: card.querySelectorAll('[data-testid="material-pending"]').length })));
const byId = Object.fromEntries(cards.map((c) => [c.legend.replace('Material ', ''), c]));
step('el archivo se abre con sus cinco materiales, cada uno con su modelo', JSON.stringify(cards.map((c) => c.model)) === JSON.stringify(['undrained', 'shear_normal', 'hoek_brown', 'barton_bandis', 'mohr_coulomb']), { cards });
step('cada material muestra solo los bloques que su modelo admite', JSON.stringify(byId.base.blocks) === JSON.stringify(['anisotropy-block']) && JSON.stringify(byId.falla.blocks) === JSON.stringify(['curve-block']) && JSON.stringify(byId.macizo.blocks) === JSON.stringify(['joints-block']) && byId.estrato.blocks.length === 0 && JSON.stringify(byId.cobertura.blocks) === JSON.stringify(['residual-block', 'anisotropy-block', 'joints-block']), Object.fromEntries(cards.map((c) => [c.legend, c.blocks])));
step('el macizo muestra sus tres familias de juntas y cada gráfico está dibujado', byId.macizo.joints === 3 && byId.base.charts === 1 && byId.falla.charts === 1 && byId.macizo.charts === 2 && byId.estrato.charts === 1 && byId.cobertura.charts === 1, Object.fromEntries(cards.map((c) => [c.legend, c.charts])));
step('al abrir no hay errores ni tarjetas con cambios sin aplicar', (await panelErrors(page)).length === 0 && cards.every((c) => c.pending === 0), { errores: await panelErrors(page) });
const summaries = await page.$$eval('[data-testid^="joint-summary-"]', (l) => l.map((e) => [e.getAttribute('data-state'), e.textContent.replace(/\s+/g, ' ').trim()]));
step('los resúmenes de las tres familias nombran su ley: Barton-Bandis, Mohr-Coulomb con residual y curva τ–σ′n', summaries.length === 3 && summaries.every((s) => s[0] === 'ok') && /Barton-Bandis/.test(summaries[0][1]) && /Mohr-Coulomb/.test(summaries[1][1]) && /residual/.test(summaries[1][1]) && /[Cc]urva τ–σ′n/.test(summaries[2][1]), { summaries });
await tab(page, 'Análisis');
step('el panel «Análisis» muestra «Residual», sin faltantes, y nombra los materiales que conservan su resistencia', (await page.getByRole('radio', { name: 'Residual', exact: true }).isChecked()) && (await page.locator('[data-testid="strength-state-missing"]').count()) === 0 && /En este modelo conservan su resistencia: «base» \(No drenado \(Su\)\), «falla» \(Curva τ–σ′n\), «macizo» \(Hoek-Brown\)\./.test(await page.locator('[data-testid="strength-state"]').textContent()), { texto: (await page.locator('[data-testid="strength-state"]').textContent()).replace(/\s+/g, ' ').slice(-200) });
step('ningún aria-describedby ni aria-labelledby apunta a un id que no existe', (await danglingAria(page)).length === 0, { ids: await danglingAria(page) });
await shot(page, 'm1-panel-cinco');

// 2. Guardar: el mismo modelo, en 0.8
const saved = await saveDoc(page, 'm1-cinco-1');
step('guardado sin tocar nada, el archivo trae el mismo modelo (todos los campos de la v0.8) en la versión 0.8', saved.doc.version === '0.8' && sameJson(saved.doc, model), { version: saved.doc.version });

// 3. Calcular y comparar con la CLI
const report = await calcAndCompare(page, 'Cinco capacidades', saved);
if (report) {
  const laws = [...new Set((report.results[0]?.strength?.slices ?? []).map((e) => e.law))].sort();
  // El círculo corta las cinco capas: la moduladora (cobertura y base), Barton-Bandis (estrato), las juntas del macizo y la curva (falla).
  step('el informe trae las cuatro leyes nuevas en la base: moduladora, Barton-Bandis, junta y curva τ–σ′n', ['anisotropy', 'barton_bandis', 'joint', 'shear_normal'].every((l) => laws.includes(l)), { laws });
  const cut = [...new Set(report.results[0].slices.map((s) => s.material))].sort();
  step('la superficie corta los cinco materiales', cut.length === 5, { cut });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  await shot(page, 'm1-panel-cinco-resultado');
}

// 4. Reabrir: sin pérdida
await reopenSame(page, 'Cinco capacidades', saved, 'm1-cinco-2');
await recalcSame(page, 'Cinco capacidades', report);

// 5. Una edición en una tarjeta no toca las demás capacidades
await tab(page, 'Materiales');
const jcs = at(page, '/materials/3/jcs');
await jcs.fill('60000');
await jcs.press('Enter');
const edited = (await saveDoc(page, 'm1-cinco-3')).doc;
const expected = fiveCapabilities();
expected.materials[3].jcs = 60000;
step('cambiar el JCS del estrato se guarda, y lo demás queda igual', sameJson(edited, expected), { jcs: edited.materials[3].jcs });
await page.keyboard.press('Control+z');
await page.waitForTimeout(200);

// 6. Imperial: mismo FS
await tab(page, 'Proyecto');
await at(page, '/units').selectOption('imperial');
await page.getByRole('button', { name: /Convertir los valores/ }).click();
await page.waitForTimeout(300);
const imp = await saveDoc(page, 'm1-cinco-4');
const k = 20.885434;
const near = (a, b) => Math.abs(a - b) <= 1e-5 * Math.max(1, Math.abs(b));
const mi = imp.doc.materials;
step('en imperial se convierten los nueve campos de esfuerzo de la v0.8 y no los ángulos ni los factores', imp.doc.units === 'imperial' && imp.doc.version === '0.8'
  && near(mi[3].jcs, 50000 * k) && near(mi[1].strength_curve[4][0], 1000 * k) && near(mi[1].strength_curve[4][1], 351.66 * k) && near(mi[4].residual.cohesion, 4 * k)
  && near(mi[2].joints[0].strength.jcs, 40000 * k) && near(mi[2].joints[1].strength.cohesion, 0) && near(mi[2].joints[1].strength.residual.cohesion, 0) && near(mi[2].joints[2].strength.strength_curve[2][0], 500 * k) && near(mi[2].joints[2].strength.strength_curve[2][1], 260 * k)
  && sameJson(mi[4].anisotropy, model.materials[4].anisotropy) && mi[3].phi_r === 28 && mi[3].jrc === 8 && mi[4].residual.friction_angle === 22 && mi[2].joints[0].dip === 30 && imp.doc.analysis.strength_state === 'residual', { estrato: mi[3], residual: mi[4].residual });
if (HAS_ENGINE && report) {
  const repI = await lib.checkReport(page);
  for (const r of repI.results ?? []) {
    const w0 = report.results.find((x) => x.method === r.method);
    const rel = Math.abs(r.fos - w0.fos) / Math.max(1, Math.abs(w0.fos));
    step(`Cinco capacidades: ${r.method}: FS imperial = FS SI (|Δ|rel ≤ 1e-9)`, rel <= 1e-9, { si: w0.fos, imp: r.fos, rel });
  }
  const cliI = lib.cli(imp.path);
  for (const r of lib.compare(repI, cliI.results)) step(`Cinco capacidades: ${r.method}: FS web imperial = FS CLI del mismo archivo (1e-9)`, r.same, r);
} else console.log('PENDIENTE (OGS_V08_ENGINE): Cinco capacidades: el FS en imperial igual al SI necesita el motor con la 0.8');

await finish(browser, page);
