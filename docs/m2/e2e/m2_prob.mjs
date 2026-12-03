// M2-WB · Recorrido de los resultados probabilísticos de la v0.9 (F9.8) en Chrome con el WASM del propio árbol: la tarjeta por método contra las cifras
// del CLI (`ogs analyze`, β a ±1e-6), el histograma y la CDF, la sensibilidad y el tornado con su tabla accesible, el PDF (`pdftotext`), los CSV, el caso de
// PoF 0, Taylor, la minería con fallidas, `search_per_sample` (tope de 200, aviso de costo y Cancelar), la identidad sin el bloque, el tema claro y oscuro, a
// 1440 y a 390, con axe (sin violaciones serias ni críticas), sin desborde horizontal y sin errores de consola.
//
// Uso (desde la raíz del repo, con `vite preview` de apps/web/dist en el puerto 5253):
//   TMPDIR=<scratch> OGS_REPO=$PWD OGS_URL=http://127.0.0.1:5253/ OGS_BIN=<ogs de este árbol> OGS_Q=<e2e-support> node docs/m2/e2e/m2_prob.mjs
// Necesita Chrome (/usr/bin/google-chrome-stable), playwright-core y axe-core en OGS_Q (por omisión la carpeta durable `e2e-support` del perfil) y `pdftotext`
// (poppler). Variables: OUT (capturas, por omisión $TMPDIR/m2-prob-shots), M2_PROB_SIN_MATRIZ=1 (omite la matriz de tema y ancho, para una pasada rápida).
// Los modelos de prueba están en docs/m2/e2e/fixtures/ (V101 con el bloque de la sonda s07 de C1 y variantes; el rajo Hoek-Brown de la sonda s11).
// Sale con código distinto de 0 si algo falla. La línea final es `RESUMEN OK=… FAIL=… errores_consola=…`.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = process.env.TMPDIR ?? os.tmpdir();
process.env.TMPDIR = TMP;
const REPO = process.env.OGS_REPO ?? process.cwd();
const OUT = process.env.OUT ?? path.join(TMP, 'm2-prob-shots');
mkdirSync(OUT, { recursive: true });
const FX = path.join(REPO, 'docs/m2/e2e/fixtures');
const BIN = process.env.OGS_BIN ?? path.join(REPO, 'target/release/ogs');
const Q = process.env.OGS_Q ?? path.join(os.homedir(), '.hermes/profiles/open-geoslide/cache/e2e-support');
const AXE = readFileSync(path.join(Q, 'node_modules/axe-core/axe.min.js'), 'utf8');

const lib = await import(path.join(REPO, 'docs/fase3/iw/e2e/lib.mjs'));
const { launchTap, start, openFile, openMenu, showView, step, summary, errors } = lib;

const fx = (name) => path.join(FX, `${name}.ogs.json`);
/** Informe del CLI de este árbol: la referencia de las cifras. */
function cli(name) {
  const r = spawnSync(BIN, ['analyze', fx(name)], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`ogs analyze ${name}: ${r.stderr}${r.stdout}`);
  return JSON.parse(r.stdout);
}
const near = (a, b, tol) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol;
const es = (n, d = 3) => n.toFixed(d).replace('.', ',');
const norm = (s) => s.replace(/\s+/g, ' ').trim();

// ───────── utilidades de página ─────────
const card = (page, method) => page.locator(`[data-testid="prob-card"][data-method="${method}"]`);
async function dv(page, method, id) {
  const v = await card(page, method).locator(`[data-testid="${id}"]`).getAttribute('data-value');
  return v === null || v === '' ? null : Number(v);
}

/** Abre un modelo y calcula con el motor real; devuelve el informe del Worker (JSON sin redondeos). */
async function calc(page, name, { view = 'Resultados' } = {}) {
  await openFile(page, fx(name));
  const n0 = await page.evaluate(() => window.__reports.length);
  await page.getByRole('button', { name: 'Calcular', exact: true }).first().click();
  await page.waitForFunction((n) => window.__reports.length > n, n0, { timeout: 240000 });
  await page.waitForSelector('button:has-text("Calcular"):not([disabled])', { timeout: 60000 });
  await page.waitForSelector('[data-testid="result-summary"][data-state="current"]', { state: 'attached', timeout: 60000 });
  await page.waitForTimeout(500);
  const report = await page.evaluate(() => JSON.parse(window.__reports[window.__reports.length - 1]));
  if (view) await showView(page, view);
  return report;
}

async function axeRun(page, label) {
  await page.evaluate(AXE);
  await page.waitForTimeout(700); // los botones tienen transición de color
  const res = await page.evaluate(async () => {
    const r = await window.axe.run(document, { resultTypes: ['violations'] });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, target: v.nodes.slice(0, 3).map((n) => n.target.join(' ')) }));
  });
  const bad = res.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  step(`axe ${label}: 0 serias o críticas (total ${res.length})`, bad.length === 0, { bad, todas: res.map((v) => `${v.id}:${v.impact}`) });
}

async function noOverflow(page, label) {
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  step(`sin desborde horizontal ${label}`, m.sw <= m.iw, m);
}

// ═════════ 1. Recorrido principal: V101 Monte Carlo, oscuro, 1440 ═════════
const cliMc = cli('v101_mc');
const rel = cliMc.probabilistic.reliability.results[0];
const sens = cliMc.probabilistic.sensitivity.results[0];
{
  const { browser, page } = await launchTap({ theme: 'dark', viewport: { width: 1440, height: 900 } });
  await start(page);
  const engineText = await page.locator('[data-testid="engine-banner"]').textContent();
  step('el motor es el WASM real (ogs-core), no el simulado', /ogs-core/.test(engineText), { engineText });

  const report = await calc(page, 'v101_mc');
  step('el informe del WASM trae `probabilistic` con el método y las muestras pedidas', report.probabilistic?.reliability?.method === 'monte_carlo' && report.probabilistic.reliability.samples === 2000, { eng: report.engine });
  const wr = report.probabilistic.reliability.results[0];
  step('WASM y CLI: mismos conteos (válidas, fallidas, F < 1) y β a 1e-6', wr.n_valid === rel.n_valid && wr.n_failed === rel.n_failed && wr.pof.count === rel.pof.count && near(wr.beta.normal, rel.beta.normal, 1e-6) && near(wr.beta.lognormal, rel.beta.lognormal, 1e-6), { wasm: wr.beta, cli: rel.beta });

  // — tarjeta —
  const c = card(page, 'bishop');
  step('la vista Resultados trae la sección y una tarjeta de Bishop', (await page.locator('[data-testid="prob-results"]').count()) === 1 && (await c.count()) === 1);
  const text = norm(await c.innerText());
  step('PoF por conteo con su IC 95 % de Wilson', text.includes(`${rel.pof.count} de ${rel.n_valid} muestras con FS < 1: PoF = 0,25 %`) && text.includes('IC 95 % de Wilson: 0,107 % a 0,584 %'), { text: text.slice(0, 260) });
  step('rótulos «PoF (β lognormal)» y «PoF (β normal)» con β normal y lognormal', ['PoF (β lognormal)', 'PoF (β normal)', 'β lognormal', 'β normal'].every((t) => text.includes(t)));
  const bn = await dv(page, 'bishop', 'beta-normal');
  const bl = await dv(page, 'bishop', 'beta-lognormal');
  step('β normal y lognormal de la tarjeta = CLI (±1e-6)', near(bn, rel.beta.normal, 1e-6) && near(bl, rel.beta.lognormal, 1e-6), { bn, bl, cli: rel.beta });
  step('Φ(−β) de la tarjeta = CLI (±1e-9)', near(await dv(page, 'bishop', 'pof-normal'), rel.beta.pof_normal, 1e-9) && near(await dv(page, 'bishop', 'pof-lognormal'), rel.beta.pof_lognormal, 1e-9));
  step('μ, σ y percentiles 5, 50, 95 = CLI (±1e-6)',
    near(await dv(page, 'bishop', 'fos-mean'), rel.fos.mean, 1e-6) && near(await dv(page, 'bishop', 'fos-sd'), rel.fos.sd, 1e-6) && near(await dv(page, 'bishop', 'fos-p5'), rel.fos.p5, 1e-6) &&
      near(await dv(page, 'bishop', 'fos-p50'), rel.fos.p50, 1e-6) && near(await dv(page, 'bishop', 'fos-p95'), rel.fos.p95, 1e-6));
  step('muestras válidas y fallidas', (await dv(page, 'bishop', 'n-valid')) === rel.n_valid && (await dv(page, 'bishop', 'n-failed')) === rel.n_failed);
  step('el aviso `pof_few_failures` (5 eventos) sale en español', text.includes('Menos de 10 muestras con FS < 1') && !text.includes('pof_few_failures'), { text: text.slice(-260) });
  const cfg = norm(await page.locator('[data-testid="prob-config"]').innerText());
  step('configuración: método, modo, N y semilla', /Monte Carlo/.test(cfg) && /Superficie fija/.test(cfg) && /2000 muestras/.test(cfg) && /semilla 0/.test(cfg), { cfg });
  const vars = norm(await page.locator('[data-testid="prob-variables"]').innerText());
  step('tabla de variables: distribución, valores nominales y efectivos, fuente y correlación', ['Lognormal', 'X48 §6.1, caso A', 'Media de la distribución', 'Desviación de la distribución', 'cohesión c′'].every((t) => vars.includes(t)) && (await page.locator('[data-testid="prob-correlations"]').innerText()).includes('c ~ phi = -0,50'), { vars: vars.slice(0, 200) });

  // — histograma y CDF —
  const hist = page.locator('[data-testid="prob-histogram"]');
  const bars = await hist.locator('[data-count]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-count'))));
  step('histograma: 30 clases y sus conteos son los del CLI', bars.length === 30 && JSON.stringify(bars) === JSON.stringify(rel.histogram.counts), { n: bars.length });
  const histTitle = await hist.locator('svg').getAttribute('role');
  step('histograma: role="img" con título y descripción', histTitle === 'img' && (await hist.locator('svg title').count()) === 1 && (await hist.locator('svg desc').count()) === 1);
  const oneH = await hist.locator('[data-testid="pr-fs-one"] line').first().evaluate((l) => ({ x: Number(l.getAttribute('x1')), dash: getComputedStyle(l).strokeDasharray }));
  const xs = await hist.locator('rect.pr-bar').evaluateAll((els) => els.map((e) => Number(e.getAttribute('x'))));
  step('histograma: la línea FS = 1 existe, es punteada y cae dentro del área de las barras', oneH.dash !== 'none' && oneH.x > Math.min(...xs) && oneH.x < Math.max(...xs) + 20, { oneH });
  const below = await hist.locator('[data-below="true"]').count();
  step('histograma: las clases bajo FS = 1 están marcadas (con trama)', below >= 1 && (await hist.locator('rect.pr-bar-hatch').count()) === below, { below });
  const cdf = page.locator('[data-testid="prob-cdf"]');
  const atOne = Number(await cdf.locator('[data-testid="prob-cdf-at-one"]').getAttribute('data-p'));
  step('CDF: curva, línea FS = 1 y P(FS < 1) = PoF del CLI', (await cdf.locator('path.pr-cdf').count()) === 1 && (await cdf.locator('[data-testid="pr-fs-one"]').count()) === 1 && near(atOne, rel.pof.value, 1e-12), { atOne, pof: rel.pof.value });
  await hist.locator('summary').click();
  await cdf.locator('summary').click();
  const hrows = await hist.locator('table tbody tr').count();
  const crows = await cdf.locator('table tbody tr').count();
  step('tablas equivalentes del histograma (30 filas) y de la CDF (≥ 20 filas) se despliegan', hrows === 30 && crows >= 20, { hrows, crows });
  const hsum = (await hist.locator('table tbody tr td:last-child').allInnerTexts()).reduce((a, t) => a + Number(t), 0);
  step('la suma de la tabla del histograma = muestras válidas', hsum === rel.n_valid, { hsum });

  // — sensibilidad y tornado —
  const sg = page.locator('[data-testid="prob-sensitivity"]');
  const panels = await sg.locator('[data-panel]').evaluateAll((els) => els.map((e) => e.getAttribute('data-panel')));
  step('sensibilidad: un panel por variable', JSON.stringify(panels.sort()) === JSON.stringify(sens.variables.map((v) => v.variable).sort()), { panels });
  const torn = page.locator('[data-testid="prob-tornado"]');
  const order = await torn.locator('[data-variable]').evaluateAll((els) => els.map((e) => [e.getAttribute('data-variable'), Number(e.getAttribute('data-swing'))]));
  const cliOrder = [...sens.variables].sort((a, b) => b.swing - a.swing).map((v) => v.variable);
  step('tornado ordenado por oscilación (swing) como el CLI', JSON.stringify(order.map((o) => o[0])) === JSON.stringify(cliOrder) && order.every((o, i) => near(o[1], sens.variables.find((v) => v.variable === o[0]).swing, 1e-6)), { order });
  await sg.locator('summary').click();
  await torn.locator('summary').click();
  step('tablas equivalentes de sensibilidad (33 filas) y tornado (3 filas)', (await sg.locator('table tbody tr').count()) === 33 && (await torn.locator('table tbody tr').count()) === 3);
  step('cuatro figuras con role="img" y nombre accesible', (await page.locator('[data-testid="prob-results"] svg[role="img"]').count()) === 4 && (await page.locator('[data-testid="prob-results"] svg[role="img"] title').evaluateAll((els) => els.map((e) => e.textContent))).every((t) => t.length > 10));

  // — colores con los tokens del tema —
  const dark = await page.evaluate(() => {
    const bar = getComputedStyle(document.querySelector('[data-testid="prob-histogram"] rect.pr-bar:not(.pr-bar-below)'));
    const one = getComputedStyle(document.querySelector('[data-testid="prob-histogram"] .pr-one'));
    const probe = document.createElement('span');
    probe.style.color = 'var(--canvas-surface)';
    document.body.append(probe);
    const surface = getComputedStyle(probe).color;
    probe.remove();
    return { bar: bar.fill, one: one.stroke, surface };
  });
  step('la línea FS = 1 usa el token --canvas-surface del tema oscuro', dark.one === dark.surface, dark);
  await page.screenshot({ path: path.join(OUT, 'resultados_oscuro_1440.png') });

  // — el resultado se alcanza con la rueda —
  const wheel = await page.evaluate(async () => {
    const html = document.documentElement;
    const panel = document.querySelector('#view-results-panel'); // el panel de la vista es el que se desplaza (overflow: auto)
    panel.scrollTop = 0;
    return { htmlFixed: html.scrollHeight === html.clientHeight, canScroll: panel.scrollHeight > panel.clientHeight };
  });
  const box = await page.locator('#view-results-panel').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(300);
  const top = await page.evaluate(() => document.querySelector('#view-results-panel').scrollTop);
  step('la página no se desplaza y la rueda mueve el panel de resultados', wheel.htmlFixed && wheel.canScroll && top > 0, { ...wheel, top });
  await noOverflow(page, 'Resultados 1440 oscuro');
  await axeRun(page, 'Resultados con el bloque, oscuro 1440');

  // — Informe: lista de contenido y PDF —
  await showView(page, 'Informe');
  const items = await page.locator('.ua-report-list li').allInnerTexts();
  const iResults = items.findIndex((t) => /Factor de seguridad por método/.test(t));
  step('la vista Informe lista «Análisis probabilístico» después de los resultados', /Análisis probabilístico/.test(items[iResults + 1] ?? ''), { items });
  const [pdfDl] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), page.locator('#view-report-panel').getByRole('button', { name: /Generar PDF/ }).click()]);
  const pdfPath = path.join(OUT, 'v101_mc.pdf');
  await pdfDl.saveAs(pdfPath);
  const pdf = spawnSync('pdftotext', ['-layout', pdfPath, '-'], { encoding: 'utf8' });
  const ptxt = norm(pdf.stdout ?? '');
  step('PDF: sección «Análisis probabilístico» con la configuración y las variables', ['Análisis probabilístico', 'Método de confiabilidad', 'Monte Carlo', 'Muestras (N)', '2000', 'Semilla', 'Variables aleatorias', 'Lognormal', 'caso A', 'Correlaciones'].every((t) => ptxt.includes(t)), { pdfStatus: pdf.status });
  step('PDF: cifras de la tabla por método = CLI', ptxt.includes(es(rel.beta.normal, 3)) && ptxt.includes(es(rel.beta.lognormal, 3)) && ptxt.includes(es(rel.fos.mean, 3)) && ptxt.includes(es(rel.fos.sd, 4)) && /5 de 2000/.test(ptxt) && ptxt.includes('0,107 %') && ptxt.includes('0,584 %'), { esperado: [es(rel.beta.normal), es(rel.beta.lognormal), es(rel.fos.mean)] });
  step('PDF: los dos gráficos (histograma y CDF con FS = 1) y la sensibilidad', ptxt.includes('histograma y distribución acumulada del FS') && ptxt.includes('FS = 1') && ptxt.includes('P(FS < 1) = 0,25 %') && ptxt.includes('Sensibilidad (tornado): Bishop simplificado'));
  const raster = spawnSync('pdftoppm', ['-r', '60', '-png', pdfPath, path.join(OUT, 'v101_mc_pdf')], { encoding: 'utf8' });
  step('PDF: se rasteriza sin error (páginas legibles por pdftoppm)', raster.status === 0, { err: raster.stderr?.slice(0, 120) });

  // — CSV —
  await showView(page, 'Lienzo');
  await openMenu(page, 'Exportar');
  const names = await page.locator('button.dd-trigger[aria-expanded="true"] + [popover] button, [popover]:popover-open button').allInnerTexts();
  step('Exportar ofrece la sensibilidad y, sin store_samples, no las muestras', names.some((n) => /Exportar sensibilidad \(CSV\)/.test(n)) && !names.some((n) => /Exportar muestras/.test(n)), { names });
  const [csvDl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar sensibilidad (CSV)' }).click()]);
  const csvPath = path.join(OUT, 'v101_mc-sensibilidad.csv');
  await csvDl.saveAs(csvPath);
  const csv = readFileSync(csvPath, 'utf8').replace(/^\uFEFF/, ''); // los CSV de la web llevan BOM (Excel)
  const lines = csv.split('\r\n').filter(Boolean);
  const header = lines[0].split(',');
  step('CSV de sensibilidad: CRLF, cabecera y 33 filas (3 variables × 11 puntos)', csv.includes('\r\n') && header.join() === 'metodo,variable,punto,valor,fs,causa,fs_extremo_bajo,fs_extremo_alto,oscilacion,unidades' && lines.length === 34, { header, n: lines.length });
  const rowsCsv = lines.slice(1).map((l) => l.split(','));
  const exact = sens.variables.every((v) => v.values.every((val, i) => rowsCsv.some((r) => r[1] === v.variable && Number(r[2]) === i + 1 && near(Number(r[3]), val, 1e-12) && near(Number(r[4]), v.fos[i], 1e-9))));
  step('CSV de sensibilidad: valores y FS = CLI', exact);
  // Los CSV existentes no cambian con el bloque: el de resultados de V101 con el bloque es el de V101 sin él.
  await openMenu(page, 'Exportar');
  const [resDl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar resultados (CSV)' }).click()]);
  await resDl.saveAs(path.join(OUT, 'con_bloque-resultados.csv'));
  const conBloque = readFileSync(path.join(OUT, 'con_bloque-resultados.csv'), 'utf8');
  await browser.close();

  // Identidad: el mismo modelo sin el bloque.
  const w2 = await launchTap({ theme: 'dark', viewport: { width: 1440, height: 900 } });
  await start(w2.page);
  const rep0 = await calc(w2.page, 'v101_sin_bloque', { view: 'Resultados' });
  step('sin el bloque no hay `probabilistic` en la salida ni sección probabilística en Resultados', rep0.probabilistic === undefined && (await w2.page.locator('[data-testid="prob-results"]').count()) === 0);
  await w2.page.getByRole('tab', { name: 'Informe' }).click().catch(() => {});
  await showView(w2.page, 'Informe');
  const items0 = await w2.page.locator('.ua-report-list li').allInnerTexts();
  step('sin el bloque la vista Informe no lista la sección', !items0.some((t) => /Análisis probabilístico/.test(t)), { items0 });
  const [pdf0] = await Promise.all([w2.page.waitForEvent('download', { timeout: 90000 }), w2.page.locator('#view-report-panel').getByRole('button', { name: /Generar PDF/ }).click()]);
  await pdf0.saveAs(path.join(OUT, 'v101_sin_bloque.pdf'));
  const t0 = spawnSync('pdftotext', ['-layout', path.join(OUT, 'v101_sin_bloque.pdf'), '-'], { encoding: 'utf8' }).stdout;
  step('el PDF sin el bloque no menciona el análisis probabilístico', !/probabil/i.test(t0));
  await showView(w2.page, 'Lienzo');
  await openMenu(w2.page, 'Exportar');
  const names0 = await w2.page.locator('[popover]:popover-open button').allInnerTexts();
  step('sin el bloque Exportar no ofrece sensibilidad ni muestras', !names0.some((n) => /sensibilidad|muestras/i.test(n)), { names0 });
  const [res0] = await Promise.all([w2.page.waitForEvent('download'), w2.page.getByRole('button', { name: 'Exportar resultados (CSV)' }).click()]);
  await res0.saveAs(path.join(OUT, 'sin_bloque-resultados.csv'));
  const sinBloque = readFileSync(path.join(OUT, 'sin_bloque-resultados.csv'), 'utf8');
  step('el CSV de resultados es el mismo con y sin el bloque (columnas y filas de siempre)', conBloque.split('\r\n')[0] === sinBloque.split('\r\n')[0] && conBloque.split('\r\n').length === sinBloque.split('\r\n').length, { a: conBloque.split('\r\n')[0], b: sinBloque.split('\r\n')[0] });
  await w2.browser.close();
}

// ═════════ 2. LHS con muestras guardadas: CDF exacta y CSV de muestras ═════════
{
  const cliL = cli('v101_lhs_store');
  const sm = cliL.probabilistic.reliability.results[0].samples;
  const { browser, page } = await launchTap({ theme: 'dark', viewport: { width: 1440, height: 900 } });
  await start(page);
  await calc(page, 'v101_lhs_store');
  const c = card(page, 'bishop');
  const text = norm(await c.innerText());
  const l0 = cliL.probabilistic.reliability.results[0];
  step('LHS: conteo 0 con N = 200 → «0 de 200 muestras con FS < 1: PoF < 3/200 = 1,5 %»', text.includes('0 de 200 muestras con FS < 1: PoF < 3/200 = 1,5 %'), { text: text.slice(0, 220) });
  step('LHS: β = CLI', near(await dv(page, 'bishop', 'beta-normal'), l0.beta.normal, 1e-6) && near(await dv(page, 'bishop', 'beta-lognormal'), l0.beta.lognormal, 1e-6));
  await openMenu(page, 'Exportar');
  const names = await page.locator('[popover]:popover-open button').allInnerTexts();
  step('con store_samples, Exportar ofrece «Exportar muestras (CSV)»', names.some((n) => /Exportar muestras \(CSV\)/.test(n)), { names });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar muestras (CSV)' }).click()]);
  const p = path.join(OUT, 'v101_lhs_store-muestras.csv');
  await dl.saveAs(p);
  const lines = readFileSync(p, 'utf8').replace(/^\uFEFF/, '').split('\r\n').filter(Boolean);
  const header = lines[0].split(',');
  step('CSV de muestras: cabecera (muestra, variables, FS, estado y causa por método) y 200 filas', header.join() === 'muestra,c,phi,gamma,fs_bishop,estado_bishop,causa_bishop,unidades' && lines.length === 201, { header, n: lines.length });
  const first = lines[1].split(',');
  const last = lines[200].split(',');
  step('CSV de muestras: la primera y la última fila son las del CLI', near(Number(first[1]), sm.values[0][0], 1e-12) && near(Number(first[4]), sm.fos[0], 1e-12) && near(Number(last[3]), sm.values[199][2], 1e-12) && near(Number(last[4]), sm.fos[199], 1e-12));
  step('CDF con las muestras guardadas: la curva exacta (200 puntos)', (await page.locator('[data-testid="prob-cdf"] path.pr-cdf').getAttribute('d')).split('L').length === 200);
  await showView(page, 'Resultados');
  await browser.close();
}

// ═════════ 3. PoF 0 ═════════
{
  const cliZ = cli('v101_pof0');
  const z = cliZ.probabilistic.reliability.results[0];
  const { browser, page } = await launchTap({ theme: 'dark', viewport: { width: 1440, height: 900 } });
  await start(page);
  await calc(page, 'v101_pof0');
  const text = norm(await card(page, 'bishop').innerText());
  step('PoF 0: «0 de 1000 muestras con FS < 1: PoF < 3/1000 = 0,3 %» y nunca «PoF = 0 %»', text.includes('0 de 1000 muestras con FS < 1: PoF < 3/1000 = 0,3 %') && !/PoF = 0 %/.test(text) && !/PoF por conteo \(FS < 1\) 0 %/.test(text), { text: text.slice(0, 200) });
  step('PoF 0: la nota `pof_zero_count` en español (regla de tres)', text.includes('Ninguna muestra válida dio FS < 1') && text.includes('regla de tres') && !text.includes('pof_zero_count'));
  step('PoF 0: β = CLI y Φ(−β) con exponente (no «0 %»)', near(await dv(page, 'bishop', 'beta-normal'), z.beta.normal, 1e-6) && /e-\d+ %/.test(text), { beta: z.beta.normal });
  await showView(page, 'Informe');
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), page.locator('#view-report-panel').getByRole('button', { name: /Generar PDF/ }).click()]);
  await d.saveAs(path.join(OUT, 'v101_pof0.pdf'));
  const t = norm(spawnSync('pdftotext', ['-layout', path.join(OUT, 'v101_pof0.pdf'), '-'], { encoding: 'utf8' }).stdout);
  // La celda se parte en dos líneas del papel («0 de 1000: < 0,3» / «%»): se buscan sus partes.
  step('PDF con PoF 0: «0 de 1000: < 0,3 %» y sin «PoF = 0 %»', /0 de 1000:/.test(t) && /< 0,3/.test(t) && !/PoF = 0 %/.test(t));
  await browser.close();
}

// ═════════ 4. Taylor ═════════
{
  const t = cli('v101_taylor').probabilistic.reliability.results[0];
  const { browser, page } = await launchTap({ theme: 'dark', viewport: { width: 1440, height: 900 } });
  await start(page);
  await calc(page, 'v101_taylor');
  const text = norm(await card(page, 'bishop').innerText());
  step('Taylor: sin PoF por conteo, solo β y Φ(−β)', text.includes('No se calcula con Taylor') && !/muestras con FS < 1: PoF/.test(text));
  step('Taylor: β normal y lognormal = CLI', near(await dv(page, 'bishop', 'beta-normal'), t.beta.normal, 1e-6) && near(await dv(page, 'bishop', 'beta-lognormal'), t.beta.lognormal, 1e-6));
  step('Taylor: tabla de términos y sin histograma ni CDF', (await page.locator('[data-testid="prob-taylor"] tbody tr').count()) === 3 && (await page.locator('[data-testid="prob-histogram"]').count()) === 0 && (await page.locator('[data-testid="prob-cdf"]').count()) === 0);
  step('Taylor: la sensibilidad y el tornado sí están', (await page.locator('[data-testid="prob-tornado"]').count()) === 1);
  await browser.close();
}

// ═════════ 5. Minería: Hoek-Brown, napa y kh; Spencer con muestras fallidas ═════════
{
  const cliR = cli('rajo_hb');
  const sp = cliR.probabilistic.reliability.results.find((r) => r.method === 'spencer');
  const { browser, page } = await launchTap({ theme: 'dark', viewport: { width: 1440, height: 900 } });
  await start(page);
  await calc(page, 'rajo_hb');
  step('minería: una tarjeta por método (Bishop y Spencer)', (await page.locator('[data-testid="prob-card"]').count()) === 2);
  const t = norm(await card(page, 'spencer').innerText());
  step('Spencer: 92 válidas y 208 fallidas = CLI, con la causa en español y su código', (await dv(page, 'spencer', 'n-valid')) === sp.n_valid && (await dv(page, 'spencer', 'n-failed')) === sp.n_failed && t.includes('208 · No convergió') && t.includes('no_lambda_root'), { t: t.slice(-300) });
  step('Spencer: aviso `probabilistic_failed_samples` y nota `pof_zero_count` en español', t.includes('Más del 1 % de las muestras fallaron') && t.includes('Ninguna muestra válida dio FS < 1'));
  // E19b: cotas de la PoF con fallidas, lo que ven los otros métodos y el aviso con las cotas (cifras del CLI de este árbol, que ya las emite).
  const bnd = await card(page, 'spencer').locator('[data-testid="pof-bounds"]');
  step('E19b: las cotas de la PoF de Spencer junto a la PoF = CLI (low, high a 1e-12)', (await bnd.count()) === 1 && sp.pof.bounds !== undefined && near(Number(await bnd.getAttribute('data-low')), sp.pof.bounds.low, 1e-12) && near(Number(await bnd.getAttribute('data-high')), sp.pof.bounds.high, 1e-12), { cli: sp.pof.bounds });
  const seen = sp.failures_seen_by?.[0];
  const seenText = norm(await card(page, 'spencer').locator('[data-testid="prob-seen-by"]').innerText().catch(() => ''));
  step('E19b: «De las N fallidas, M convergen con Bishop simplificado y K dan FS < 1» = CLI', seen !== undefined && seenText.includes(`De las ${sp.n_failed} fallidas, ${seen.n_converged} convergen con Bishop simplificado y ${seen.n_below_one} dan FS < 1`), { seenText, cli: seen });
  step('E19b: el aviso `pof_failed_sensitive` en español, con las cotas, como aviso (no nota)', sp.warnings.includes('pof_failed_sensitive') && /Las muestras que no convergieron podrían cambiar la PoF: entre 0 % y 69,3 %\. Revise las fallidas o use otro método\./.test(t) && (await card(page, 'spencer').locator('ul.warnings li[data-code="pof_failed_sensitive"]').count()) === 1, { warnings: sp.warnings });
  step('E19b: Bishop (sin fallidas) no muestra cotas ni líneas de otros métodos', (await card(page, 'bishop').locator('[data-testid="pof-bounds"], [data-testid="prob-seen-by"]').count()) === 0);
  step('Spencer: β = CLI (±1e-6)', near(await dv(page, 'spencer', 'beta-normal'), sp.beta.normal, 1e-6) && near(await dv(page, 'spencer', 'beta-lognormal'), sp.beta.lognormal, 1e-6));
  const vars = norm(await page.locator('[data-testid="prob-variables"]').innerText());
  step('variables de minería: napa, kh, GSI y la correlación', ['Piezométrica', 'Sismo: kh', 'GSI', 'Triangular', 'Uniforme'].every((s) => vars.includes(s)) && (await page.locator('[data-testid="prob-correlations"]').innerText()).includes('gsi ~ mi = 0,40'));
  step('kh truncado/triangular: media efectiva ≠ nominal en la tabla (kh 0,0100 → 0,0133)', /Sismo: kh\s+Triangular\s+0,0100\s+0,0062\s+0,0133/.test(vars.replace(/ /g, ' ')) || vars.includes('0,0133'), { vars: vars.slice(-300) });
  const sg = (await page.locator('[data-testid="prob-sensitivity-card"]').count()) === 2;
  step('sensibilidad por método (2 tarjetas); en Spencer los extremos sin FS se declaran', sg && (await page.locator('[data-testid="prob-sensitivity-card"][data-method="spencer"]').innerText()).includes('sin FS en un extremo'));
  await showView(page, 'Informe');
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.locator('#view-report-panel').getByRole('button', { name: /Generar PDF/ }).click()]);
  await d.saveAs(path.join(OUT, 'rajo_hb.pdf'));
  const pt = norm(spawnSync('pdftotext', ['-layout', path.join(OUT, 'rajo_hb.pdf'), '-'], { encoding: 'utf8' }).stdout);
  step('PDF de minería: cotas de la PoF, fallidas por causa y vistas por otros métodos, avisos de Spencer y los gráficos de los dos métodos', pt.includes('Cotas de la PoF') && pt.includes('Las muestras fallidas vistas con los otros métodos') && pt.includes('126 dan') && pt.includes('Muestras fallidas por causa') && pt.includes('Más del 1 % de las muestras fallaron') && (pt.match(/histograma y distribución acumulada del FS/g) ?? []).length === 2, { n: (pt.match(/histograma y distribución/g) ?? []).length });
  await showView(page, 'Lienzo');
  await openMenu(page, 'Exportar');
  const [sd] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar sensibilidad (CSV)' }).click()]);
  await sd.saveAs(path.join(OUT, 'rajo_hb-sensibilidad.csv'));
  const sl = readFileSync(path.join(OUT, 'rajo_hb-sensibilidad.csv'), 'utf8').replace(/^\uFEFF/, '').split('\r\n').filter(Boolean);
  step('CSV de sensibilidad de minería: 2 métodos × 7 variables × 5 puntos = 70 filas; fs vacío con su causa donde no converge', sl.length === 71 && sl.some((l) => /^spencer,gamma,1,[^,]*,,no_lambda_root|^spencer,gamma,1,[^,]*,,[^,]+,/.test(l)), { n: sl.length, ej: sl.find((l) => l.startsWith('spencer,gamma,1,')) });
  await browser.close();
}

// ═════════ 6. search_per_sample: tope de 200, aviso de costo y Cancelar ═════════
{
  const { browser, page } = await launchTap({ theme: 'dark', viewport: { width: 1440, height: 900 } });
  await start(page);
  // 6.1 sobre el tope: aviso con el tope y ninguna petición al motor
  await openFile(page, fx('v101_search300'));
  const n0 = await page.evaluate(() => window.__reports.length + window.__errors.length);
  await page.getByRole('button', { name: 'Calcular', exact: true }).first().click();
  await page.waitForTimeout(1500);
  const n1 = await page.evaluate(() => window.__reports.length + window.__errors.length);
  const body = norm(await page.locator('body').innerText());
  step('N = 300 con «Búsqueda en cada muestra»: aviso del tope de 200 y no se llama al motor', /máximo 200 muestras/.test(body) && n1 === n0 && (await page.locator('[data-testid="confirm-dialog"]').count()) === 0, { n0, n1 });
  // 6.2 N = 30: aviso de costo con la estimación; «Cancelar» del aviso no calcula; «Calcular» sí
  await openFile(page, fx('v101_search30'));
  const r0 = await page.evaluate(() => window.__reports.length);
  await page.getByRole('button', { name: 'Calcular', exact: true }).first().click();
  const dlg = page.locator('[data-testid="confirm-dialog"]');
  await dlg.waitFor({ state: 'visible', timeout: 60000 });
  const msg = norm(await dlg.innerText());
  step('N = 30: el aviso de costo da la estimación (una búsqueda determinista × N)', /Cada una de las 30 muestras repite la búsqueda completa/.test(msg) && /el cálculo tardará (unos|menos)/.test(msg) && /Cancelar cálculo/.test(msg), { msg: msg.slice(0, 300) });
  const reportsDuring = await page.evaluate(() => window.__reports.map((r) => JSON.parse(r).probabilistic !== undefined));
  step('la estimación mide una búsqueda determinista (informe sin bloque), no la corrida probabilística', reportsDuring.length === r0 + 1 && reportsDuring[reportsDuring.length - 1] === false, { reportsDuring });
  await dlg.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await page.waitForTimeout(500);
  step('«Cancelar» en el aviso no calcula', (await page.evaluate(() => window.__reports.length)) === r0 + 1 && (await page.locator('[data-testid="prob-results"]').count()) === 0);
  await page.getByRole('button', { name: 'Calcular', exact: true }).first().click();
  await dlg.waitFor({ state: 'visible', timeout: 60000 });
  await dlg.getByRole('button', { name: 'Calcular', exact: true }).click();
  await page.waitForFunction((n) => window.__reports.length > n && JSON.parse(window.__reports[window.__reports.length - 1]).probabilistic !== undefined, r0 + 1, { timeout: 240000 });
  await page.waitForSelector('button:has-text("Calcular"):not([disabled])', { timeout: 60000 });
  await showView(page, 'Resultados');
  const cliS = cli('v101_search30').probabilistic.reliability.results[0];
  step('N = 30 con búsqueda en cada muestra: la tarjeta = CLI (β a 1e-6, 30 válidas)', near(await dv(page, 'bishop', 'beta-normal'), cliS.beta.normal, 1e-6) && (await dv(page, 'bishop', 'n-valid')) === 30, { cli: cliS.beta.normal });
  step('modo declarado en la configuración', /Búsqueda en cada muestra/.test(await page.locator('[data-testid="prob-config"]').innerText()));
  // 6.3 N = 200: calcular y cancelar a mitad
  await openFile(page, fx('v101_search200'));
  await page.getByRole('button', { name: 'Calcular', exact: true }).first().click();
  await dlg.waitFor({ state: 'visible', timeout: 60000 });
  await dlg.getByRole('button', { name: 'Calcular', exact: true }).click();
  const cancel = page.getByRole('button', { name: 'Cancelar cálculo' }).first();
  await cancel.waitFor({ state: 'visible', timeout: 30000 });
  step('durante el cálculo hay «Cancelar cálculo»', await cancel.isVisible());
  await page.waitForTimeout(1500);
  await cancel.click();
  await page.waitForSelector('button:has-text("Calcular"):not([disabled])', { timeout: 60000 });
  await page.waitForTimeout(600);
  const after = norm(await page.locator('body').innerText());
  step('Cancelar cálculo detiene la corrida: «Cálculo cancelado.», sin resultado nuevo y el motor se reinicia', /Cálculo cancelado/.test(after) && (await page.locator('[data-testid="prob-results"]').count()) === 0, { cancelado: /Cálculo cancelado/.test(after) });
  await page.waitForFunction(() => /ogs-core/.test(document.querySelector('[data-testid="engine-banner"]')?.textContent ?? ''), null, { timeout: 60000 });
  step('tras cancelar el motor vuelve a estar listo', true);
  await browser.close();
}

// ═════════ 7. Matriz: claro y oscuro, 1440 y 390 (tarjeta, figuras, axe, sin desborde) ═════════
if (process.env.M2_PROB_SIN_MATRIZ !== '1') {
  for (const theme of ['light', 'dark']) {
    for (const width of [1440, 390]) {
      const label = `${theme} ${width}`;
      const { browser, page } = await launchTap({ theme, viewport: { width, height: width === 390 ? 844 : 900 } });
      await start(page);
      await calc(page, 'v101_mc');
      await page.locator('[data-testid="prob-results"]').scrollIntoViewIfNeeded();
      step(`[${label}] la tarjeta y las cuatro figuras se ven`, (await page.locator('[data-testid="prob-card"]').isVisible()) && (await page.locator('[data-testid="prob-results"] svg[role="img"]:visible').count()) === 4);
      const tok = await page.evaluate(() => {
        const probe = document.createElement('span');
        probe.style.color = 'var(--canvas-surface)';
        document.body.append(probe);
        const surface = getComputedStyle(probe).color;
        probe.remove();
        return { one: getComputedStyle(document.querySelector('.pr-one')).stroke, surface, scheme: document.documentElement.getAttribute('data-theme') };
      });
      step(`[${label}] la línea FS = 1 toma el token del tema (${tok.scheme})`, tok.one === tok.surface, tok);
      await noOverflow(page, label);
      const wide = await page.evaluate(() => [...document.querySelectorAll('[data-testid="prob-results"] svg')].every((s) => s.getBoundingClientRect().right <= window.innerWidth + 1));
      step(`[${label}] ninguna figura sale del ancho de la ventana`, wide);
      await page.screenshot({ path: path.join(OUT, `resultados_${theme}_${width}.png`) });
      await axeRun(page, `Resultados con el bloque ${label}`);
      await showView(page, 'Informe');
      await noOverflow(page, `Informe ${label}`);
      await axeRun(page, `Informe con el bloque ${label}`);
      await page.screenshot({ path: path.join(OUT, `informe_${theme}_${width}.png`) });
      await browser.close();
    }
  }
}

writeFileSync(path.join(OUT, 'm2_prob.errors.json'), JSON.stringify(errors, null, 1));
const failed = summary();
process.exit(failed ? 1 : 0);
