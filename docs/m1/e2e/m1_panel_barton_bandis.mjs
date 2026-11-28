// M1-1 W-A · Barton-Bandis desde la interfaz (F8.2, F8.11): se elige el modelo en el selector, se completan φr, JRC y JCS, se ven la ayuda,
// los rangos y el gráfico con su tabla; se guarda en 0.8, se calcula (con OGS_V08_ENGINE), se vuelve a abrir y se convierte a imperial.
// Uso: ver m1_panel_lib.mjs.
import { lib, HAS_ENGINE, startPanel, simpleSlope, at, setField, saveDoc, textOf, panelErrors, linkedError, danglingAria, calcAndCompare, reopenSame, recalcSame, finish } from './m1_panel_lib.mjs';
const { launchTap, tab, step, shot } = lib;

const { browser, page } = await launchTap();
await startPanel(page);
const id = await simpleSlope(page);
const M = `Material ${id}`;

// 1. El selector ofrece los seis modelos
const options = await page.getByLabel(`${M}: Modelo`).locator('option').evaluateAll((l) => l.map((o) => [o.value, o.textContent]));
step('el selector de modelo ofrece «Barton-Bandis» y «Curva τ–σ′n» junto a los de siempre', JSON.stringify(options.map((o) => o[0])) === JSON.stringify(['mohr_coulomb', 'undrained', 'hoek_brown', 'shansep', 'barton_bandis', 'shear_normal']) && options[4][1] === 'Barton-Bandis' && options[5][1] === 'Curva τ–σ′n', { options });
const before = (await saveDoc(page, 'm1-bb-0')).doc;
const phi = before.materials[0].friction_angle;

// 2. Elegir Barton-Bandis: borrador con φr = φ, y los campos con su unidad y su ayuda
await page.getByLabel(`${M}: Modelo`).selectOption('barton_bandis');
await page.waitForSelector('[data-path="/materials/0/jcs"]');
const phiR = await at(page, '/materials/0/phi_r').inputValue();
step('al elegir Barton-Bandis, φr parte del φ del material y el cambio queda como borrador (faltan JRC y JCS)', lib.num(phiR) === phi && (await page.locator('[data-testid="material-pending"]').count()) === 1 && (await at(page, '/materials/0/cohesion').count()) === 0, { phiR, phi });
const labels = {
  phi_r: await page.getByLabel(`${M}: Ángulo de fricción residual φr (°)`, { exact: true }).count(),
  jrc: await page.getByLabel(`${M}: Coeficiente de rugosidad JRC`, { exact: true }).count(),
  jcs: await page.getByLabel(`${M}: Resistencia de las paredes JCS (kPa)`, { exact: true }).count(),
};
step('cada campo tiene su etiqueta con la unidad: φr (°), JRC y JCS (kPa)', labels.phi_r === 1 && labels.jrc === 1 && labels.jcs === 1, labels);
const hint = await at(page, '/materials/0/jcs').evaluate((el) => (el.getAttribute('aria-describedby') ?? '').split(/\s+/).map((i) => document.getElementById(i)?.textContent ?? '').join(' '));
step('la ayuda de JCS, enlazada al campo, avisa de la unidad (kPa, no MPa)', /en kPa \(no en MPa\): 50 MPa son 50000 kPa/.test(hint), { hint });

// 3. Rangos: un JRC fuera de [0, 20] se marca, se explica y no se guarda; Esc lo descarta
await setField(page, '/materials/0/phi_r', '28');
await at(page, '/materials/0/jrc').fill('25');
const jrcError = await linkedError(page, '/materials/0/jrc');
step('JRC = 25: el campo queda inválido y enlaza su mensaje con el rango', jrcError !== null && /JRC: debe estar entre 0 y 20/.test(jrcError), { jrcError, errores: await panelErrors(page) });
await at(page, '/materials/0/jrc').fill('8');
await at(page, '/materials/0/jrc').press('Enter');
await at(page, '/materials/0/jcs').fill('0');
const jcsError = await linkedError(page, '/materials/0/jcs');
step('JCS = 0: inválido (debe ser mayor que 0)', jcsError !== null && /JCS/.test(jcsError), { jcsError });
step('mientras los valores no sirven, el gráfico se reemplaza por un aviso', (await page.locator('[data-testid="barton-bandis-chart"]').count()) === 0 && (await page.getByText('El gráfico de Barton-Bandis se dibuja cuando sus valores son válidos.').count()) === 1);
await setField(page, '/materials/0/jcs', '50000');
step('con los tres valores, el material entra al modelo y no queda borrador', (await page.locator('[data-testid="material-pending"]').count()) === 0 && (await panelErrors(page)).length === 0, { errores: await panelErrors(page) });

// 4. El gráfico: imagen con nombre y descripción, y la tabla de respaldo
const chart = await page.locator('[data-testid="barton-bandis-chart"]').evaluate((fig) => {
  const svg = fig.querySelector('svg');
  const ids = (svg.getAttribute('aria-labelledby') ?? '').split(/\s+/);
  return { role: svg.getAttribute('role'), name: ids.map((i) => document.getElementById(i)?.textContent ?? '').join(' · '), rows: fig.querySelectorAll('details table tbody tr').length, heads: [...fig.querySelectorAll('details table thead th')].map((th) => th.textContent), caption: fig.querySelector('figcaption')?.textContent ?? '' };
});
step('el gráfico es una imagen con nombre y descripción (φr, JRC, JCS, pico y residual)', chart.role === 'img' && chart.name.includes(`${M}: gráfico de la envolvente de Barton-Bandis`) && /φr = 28°, JRC = 8 y JCS = 50000 kPa/.test(chart.name) && /Línea de trazos: estado «Residual»/.test(chart.name), chart);
step('el gráfico tiene su tabla de respaldo con encabezados (σ′n, τ de pico, τ residual)', chart.rows === 6 && chart.heads.length === 3 && /σ′n \(kPa\)/.test(chart.heads[0]), chart);
await shot(page, 'm1-panel-bb');
step('ningún aria-describedby ni aria-labelledby apunta a un id que no existe', (await danglingAria(page)).length === 0, { ids: await danglingAria(page) });

// 5. Guardar en 0.8
const saved = await saveDoc(page, 'm1-bb-1');
const m = saved.doc.materials[0];
step('guardado en la versión 0.8 con el material Barton-Bandis y sin campos de Mohr-Coulomb', saved.doc.version === '0.8' && m.model === 'barton_bandis' && m.phi_r === 28 && m.jrc === 8 && m.jcs === 50000 && !('cohesion' in m) && !('friction_angle' in m), { version: saved.doc.version, m });

// 6. Calcular y comparar con la CLI
const report = await calcAndCompare(page, 'Barton-Bandis', saved);
if (report) step('el informe trae la resistencia de cada base con la ley Barton-Bandis', (report.results[0]?.strength?.slices ?? []).some((e) => e.law === 'barton_bandis'), { leyes: [...new Set((report.results[0]?.strength?.slices ?? []).map((e) => e.law))] });

// 7. Reabrir: el mismo archivo y los mismos valores en el panel
await reopenSame(page, 'Barton-Bandis', saved, 'm1-bb-2');
await tab(page, 'Materiales');
const shown = [await page.getByLabel(`${M}: Modelo`).inputValue(), await at(page, '/materials/0/phi_r').inputValue(), await at(page, '/materials/0/jrc').inputValue(), await at(page, '/materials/0/jcs').inputValue()];
step('reabierto, el panel muestra Barton-Bandis con φr 28, JRC 8 y JCS 50000', JSON.stringify(shown) === JSON.stringify(['barton_bandis', '28', '8', '50000']), { shown });
await recalcSame(page, 'Barton-Bandis', report);

// 8. Imperial: JCS se convierte (kPa → psf), φr y JRC no
await tab(page, 'Proyecto');
await at(page, '/units').selectOption('imperial');
await page.getByRole('button', { name: /Convertir los valores/ }).click();
await page.waitForTimeout(300);
const imp = await saveDoc(page, 'm1-bb-3');
const mi = imp.doc.materials[0];
step('en imperial JCS pasa a psf (× 20,885434) y φr y JRC no cambian', imp.doc.units === 'imperial' && imp.doc.version === '0.8' && Math.abs(mi.jcs / 50000 - 20.885434) < 1e-5 && mi.phi_r === 28 && mi.jrc === 8, { mi });
await tab(page, 'Materiales');
step('la etiqueta y la ayuda de JCS pasan a psf', (await page.getByLabel(`${M}: Resistencia de las paredes JCS (psf)`, { exact: true }).count()) === 1 && (await page.getByText(/en psf \(no en ksi\)/).count()) >= 1);
if (HAS_ENGINE && report) {
  const repI = await lib.checkReport(page);
  for (const r of repI.results ?? []) {
    const w0 = report.results.find((x) => x.method === r.method);
    const rel = Math.abs(r.fos - w0.fos) / Math.max(1, Math.abs(w0.fos));
    step(`Barton-Bandis: ${r.method}: FS imperial = FS SI (|Δ|rel ≤ 1e-9)`, rel <= 1e-9, { si: w0.fos, imp: r.fos, rel });
  }
} else console.log('PENDIENTE (OGS_V08_ENGINE): Barton-Bandis: el FS en imperial igual al SI necesita el motor con la 0.8');

await finish(browser, page);
