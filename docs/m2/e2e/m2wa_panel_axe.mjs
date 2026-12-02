// Recorrido del panel «Probabilidad» (M2-WA, v0.9) en Chrome: abre el paso Análisis, activa el bloque, agrega variables, correlación, confiabilidad y
// sensibilidad, comprueba el desplazamiento horizontal, los objetivos de clic y la consola, y corre axe (claro y oscuro, a 1440 y a 390). Después guarda el
// archivo, comprueba su contenido (versión 0.9, bloque y orden) y lo vuelve a abrir; y abre un archivo 0.8 con el bloque para ver el error del motor.
//
// Uso:  OGS_URL=http://127.0.0.1:5252/ OGS_Q=<carpeta con playwright-core y axe-core> OUT=<capturas> node docs/m2/e2e/m2wa_panel_axe.mjs
// Sirve el build con `python3 -m http.server 5252 --bind 127.0.0.1 -d apps/web/dist` (el service worker se bloquea en el script).
import { createRequire } from 'node:module';
import fs from 'node:fs';
const Q = process.env.OGS_Q ?? `${process.env.HOME}/.hermes/profiles/open-geoslide/cache/e2e-support`;
const require = createRequire(`${Q}/`);
const { chromium } = require('playwright-core');
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const URL = process.env.OGS_URL ?? 'http://127.0.0.1:5252/';
const OUT = process.env.OUT ?? `${process.env.TMPDIR ?? '.'}/m2wa-e2e/out`;
fs.mkdirSync(OUT, { recursive: true });

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); if (!c) fails++; };

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox'] });

async function run(theme, width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: theme, serviceWorkers: 'block', locale: 'es-CL' });
  await ctx.addInitScript((t) => { localStorage.setItem('ogs.theme.v1', t); localStorage.setItem('ogs.onboarding.v1', 'seen'); }, theme);
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`); });
  await page.goto(URL);
  await page.waitForSelector('[data-testid="engine-banner"]', { timeout: 30000 });
  await page.waitForFunction(() => /ogs-core|simulado|mock/i.test(document.querySelector('[data-testid="engine-banner"]')?.textContent ?? ''), null, { timeout: 30000 }).catch(() => {});
  const tag = `${theme}-${width}`;
  // paso «Análisis»
  const tab = page.getByRole('tab', { name: /^Análisis/ });
  await tab.first().click();
  await page.waitForSelector('h2:text-is("Probabilidad")');
  const panel = page.locator('section.pp-panel');
  await panel.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/${tag}-0-sin-bloque.png` });
  // activar
  await page.getByLabel('Incluir análisis probabilístico').check();
  await page.waitForSelector('[data-testid^="prob-variable-"]');
  ok((await page.locator('[data-testid^="prob-variable-"]').count()) === 1, `${tag}: una variable al activar`);
  // agregar una segunda variable y una correlación
  await page.getByRole('button', { name: 'Agregar variable', exact: true }).click();
  await page.getByRole('button', { name: 'Agregar correlación', exact: true }).click();
  await page.getByLabel('Calcular la sensibilidad del FS a cada variable').check();
  // editar sd con coma y confirmar
  const sd = page.getByLabel(/Variable c_.*: Desviación estándar/);
  await sd.fill('2,5');
  await sd.press('Enter');
  ok((await sd.inputValue()) === '2,5', `${tag}: la desviación se conserva con coma decimal`);
  // un error del motor junto al campo
  await sd.fill('0');
  await sd.press('Enter');
  await page.waitForSelector('text=sd debe ser finita y > 0, no 0');
  await page.screenshot({ path: `${OUT}/${tag}-1-error-motor.png` });
  await sd.fill('2,5');
  await sd.press('Enter');
  // desplazamiento horizontal
  const sw = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  ok(sw[0] <= sw[1], `${tag}: sin desplazamiento horizontal (${sw[0]} <= ${sw[1]})`);
  // abrir la ayuda
  await page.getByText('Ayuda: cómo se usa').click();
  await panel.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/${tag}-2-panel.png` });
  // axe en el panel (con la ayuda abierta y el bloque completo)
  await page.evaluate(axeSource);
  const res = await page.evaluate(async () => {
    const r = await window.axe.run(document.querySelector('section.pp-panel'), { resultTypes: ['violations'] });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, help: v.help, targets: v.nodes.slice(0, 3).map((n) => n.target.join(' ')) }));
  });
  const bad = res.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  ok(bad.length === 0, `${tag}: axe sin violaciones serias en el panel ${JSON.stringify(res)}`);
  // axe en toda la página
  const full = await page.evaluate(async () => {
    const r = await window.axe.run(document, { resultTypes: ['violations'] });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, targets: v.nodes.slice(0, 2).map((n) => n.target.join(' ')) }));
  });
  ok(full.filter((v) => v.impact === 'serious' || v.impact === 'critical').length === 0, `${tag}: axe sin violaciones serias en la página ${JSON.stringify(full)}`);
  // objetivos de clic ≥ 24
  const small = await page.evaluate(() => [...document.querySelectorAll('section.pp-panel button, section.pp-panel input:not([type=checkbox]), section.pp-panel select, section.pp-panel summary')].filter((e) => e.getClientRects().length > 0).map((e) => { const r = e.getBoundingClientRect(); return { tag: e.tagName, h: Math.round(r.height), w: Math.round(r.width), t: (e.getAttribute('aria-label') ?? e.textContent ?? '').slice(0, 30) }; }).filter((x) => x.h < 24 || x.w < 24));
  ok(small.length === 0, `${tag}: objetivos de clic ≥ 24 px ${JSON.stringify(small)}`);
  ok(errors.length === 0, `${tag}: consola sin errores ${JSON.stringify(errors.slice(0, 3))}`);
  await ctx.close();
}


/** Guardar el modelo configurado, leer el archivo, volver a abrirlo y ver el panel; y la apertura de un archivo 0.8 con el bloque. */
async function roundTrip() {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addInitScript(() => localStorage.setItem('ogs.onboarding.v1', 'seen'));
  const page = await ctx.newPage();
  await page.goto(URL);
  await page.waitForSelector('[data-testid="engine-banner"]');
  await page.getByRole('tab', { name: /^Análisis/ }).first().click();
  await page.getByLabel('Incluir análisis probabilístico').check();
  await page.getByRole('button', { name: 'Agregar variable', exact: true }).click();
  await page.getByRole('button', { name: 'Agregar correlación', exact: true }).click();
  await page.getByLabel('Calcular la sensibilidad del FS a cada variable').check();
  const sd = page.getByLabel(/Variable c_.*: Desviación estándar/);
  await sd.fill('0,45');
  await sd.press('Enter');
  await page.getByLabel(/Variable c_.*: Fuente/).fill('ensayos CD, informe X');
  await page.getByLabel(/Variable c_.*: Fuente/).press('Enter');
  await page.getByRole('button', { name: 'Archivo', exact: true }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Guardar', exact: true }).click()]);
  const saved = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
  const p = saved.analysis?.probabilistic;
  ok(saved.version === '0.9', `guardar: version 0.9 (${saved.version})`);
  ok(Array.isArray(p?.variables) && p.variables.length === 2, 'guardar: dos variables');
  ok(p?.variables?.[0]?.sd === 0.45 && p.variables[0].source === 'ensayos CD, informe X', 'guardar: sd 0,45 y la fuente');
  ok(JSON.stringify(Object.keys(p ?? {})) === JSON.stringify(['variables', 'correlations', 'reliability', 'sensitivity']), `guardar: orden de claves ${JSON.stringify(Object.keys(p ?? {}))}`);
  ok(Object.keys(saved.analysis).at(-1) === 'probabilistic', 'guardar: probabilistic va al final de analysis');
  ok(p?.reliability?.samples === 1000 && p.reliability.seed === 0 && p.sensitivity?.points === 11, 'guardar: 1000 muestras, semilla 0 y 11 puntos');
  const file = `${OUT}/guardado.ogs.json`;
  fs.writeFileSync(file, JSON.stringify(saved));
  // abrir el archivo guardado en una página nueva
  const page2 = await ctx.newPage();
  await page2.goto(URL);
  await page2.waitForSelector('[data-testid="engine-banner"]');
  await page2.locator('[data-testid="file-open"]').setInputFiles(file);
  await page2.getByRole('tab', { name: /^Análisis/ }).first().click();
  await page2.waitForSelector('[data-testid^="prob-variable-"]');
  ok((await page2.locator('[data-testid^="prob-variable-"]').count()) === 2, 'abrir: dos variables en el panel');
  ok((await page2.getByLabel(/Variable c_.*: Desviación estándar/).inputValue()) === '0,45', 'abrir: la desviación vuelve igual');
  ok((await page2.getByLabel(/Variable c_.*: Fuente/).inputValue()) === 'ensayos CD, informe X', 'abrir: la fuente vuelve igual');
  ok((await page2.getByLabel('Calcular la sensibilidad del FS a cada variable').isChecked()), 'abrir: la sensibilidad sigue activa');
  // un archivo 0.8 con el bloque: el error es el del motor
  const old = { ...saved, version: '0.8' };
  const oldFile = `${OUT}/version-0.8.ogs.json`;
  fs.writeFileSync(oldFile, JSON.stringify(old));
  const page3 = await ctx.newPage();
  await page3.goto(URL);
  await page3.waitForSelector('[data-testid="engine-banner"]');
  await page3.locator('[data-testid="file-open"]').setInputFiles(oldFile);
  await page3.waitForSelector('text=analysis.probabilistic requiere version "0.9"');
  ok(true, 'abrir 0.8 con el bloque: «analysis.probabilistic requiere version "0.9"»');
  await ctx.close();
}

await roundTrip();
for (const theme of ['dark', 'light']) for (const [w, h] of [[1440, 900], [390, 844]]) await run(theme, w, h);
await browser.close();
console.log(fails === 0 ? 'TODO OK' : `FALLAS: ${fails}`);
process.exit(fails === 0 ? 0 : 1);
