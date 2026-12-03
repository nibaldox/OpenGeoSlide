// M2-WC · Recorrido de las correcciones de la revisión RM2 lente U (E19d) y de la presentación de E19c, en Chrome con el WASM del propio árbol:
// la CDF con conteo 0 (casos A y E del revisor: sin «0 %»), los rótulos de FS = 1 dentro del área con PoF 0 %, ~50 %, 99,3 % y 100 % (SVG con `getBBox` y PDF con
// `pdftotext -bbox`), el informe de Hoek-Brown con Spencer sin converger (caso D: se acepta), la tarjeta sin estadísticos (caso F), Taylor con «FS en los valores
// del modelo» y el aviso `taylor_not_at_mean`, `correlation_achieved`, el panel con la media y el CV de la distribución (uniforme y triangular asimétricas), las
// tablas desplegadas sin desborde, `search_per_sample` con un modelo inválido (sin aviso de costo) y durante la medición (Calcular deshabilitado y Cancelar),
// los ids con espacios de borde rechazados, las notas del PDF, claro y oscuro a 1440 y a 390 con axe (sin violaciones serias ni críticas) y sin errores de consola.
// M2-E5 · E19e (RM2-F): la triangular angosta (σ nominal no nula), la lognormal angosta (σ y límites visibles en tarjeta, aviso y PDF) y la lognormal de CV 0,5
// con Taylor (aviso `taylor_distribution_sensitive` en la tarjeta y el PDF).
//
// Uso (desde la raíz del repo, con `vite preview` de apps/web/dist en el puerto 5273):
//   TMPDIR=<scratch> OGS_REPO=$PWD OGS_URL=http://127.0.0.1:5273/ OGS_BIN=<ogs de este árbol> OGS_Q=<e2e-support> node docs/m2/e2e/m2_wc.mjs
// Necesita Chrome (/usr/bin/google-chrome-stable), playwright-core y axe-core en OGS_Q, `pdftotext` y `pdftoppm` (poppler). Variables: OUT (capturas, por omisión
// $TMPDIR/m2-wc-shots), M2_WC_SIN_MATRIZ=1 (omite la matriz de tema y ancho). Sale con código distinto de 0 si algo falla; la línea final es `RESUMEN OK=… FAIL=…`.

import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = process.env.TMPDIR ?? os.tmpdir();
process.env.TMPDIR = TMP;
const REPO = process.env.OGS_REPO ?? process.cwd();
const OUT = process.env.OUT ?? path.join(TMP, 'm2-wc-shots');
mkdirSync(OUT, { recursive: true });
const FX = path.join(REPO, 'docs/m2/e2e/fixtures');
const BIN = process.env.OGS_BIN ?? path.join(REPO, 'target/release/ogs');
const Q = process.env.OGS_Q ?? path.join(os.homedir(), '.hermes/profiles/open-geoslide/cache/e2e-support');
const AXE = readFileSync(path.join(Q, 'node_modules/axe-core/axe.min.js'), 'utf8');

const lib = await import(path.join(REPO, 'docs/fase3/iw/e2e/lib.mjs'));
const { launchTap, start, openFile, showView, step, summary, errors } = lib;

const fx = (name) => path.join(FX, `${name}.ogs.json`);
function cli(name) {
  const r = spawnSync(BIN, ['analyze', fx(name)], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`ogs analyze ${name}: ${r.stderr}${r.stdout}`);
  return JSON.parse(r.stdout);
}
const near = (a, b, tol) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol;
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const BAD_ZERO = /= 0 %|vale 0 %/; // lo que R-U-02 prohíbe con conteo 0

// ───────── utilidades de página ─────────
const card = (page, method) => page.locator(`[data-testid="prob-card"][data-method="${method}"]`);
async function dv(page, method, id) {
  const v = await card(page, method).locator(`[data-testid="${id}"]`).getAttribute('data-value');
  return v === null || v === '' ? null : Number(v);
}
/** Abre un modelo y calcula con el motor real; devuelve el informe del Worker. */
async function calc(page, name, { view = 'Resultados' } = {}) {
  await openFile(page, fx(name));
  const n0 = await page.evaluate(() => window.__reports.length + window.__errors.length);
  await page.getByRole('button', { name: 'Calcular', exact: true }).first().click();
  await page.waitForFunction((n) => window.__reports.length + window.__errors.length > n, n0, { timeout: 240000 });
  await page.waitForSelector('button:has-text("Calcular"):not([disabled])', { timeout: 60000 });
  await page.waitForTimeout(500);
  const report = await page.evaluate(() => (window.__reports.length ? JSON.parse(window.__reports[window.__reports.length - 1]) : null));
  if (view) await showView(page, view);
  return report;
}
async function axeRun(page, label) {
  await page.evaluate(AXE);
  await page.waitForTimeout(700);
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
/** PDF del informe actual (vista Informe) → texto (`pdftotext -layout`), palabras con caja (`-bbox`) y la ruta. */
async function pdfOf(page, name) {
  await showView(page, 'Informe');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.locator('#view-report-panel').getByRole('button', { name: /Generar PDF/ }).click()]);
  const p = path.join(OUT, `${name}.pdf`);
  await dl.saveAs(p);
  const text = norm(spawnSync('pdftotext', ['-layout', p, '-'], { encoding: 'utf8' }).stdout ?? '');
  // Sin `-layout` el texto sigue el orden del papel por bloques: un encabezado de tabla partido en dos líneas se lee entero.
  const flow = norm(spawnSync('pdftotext', [p, '-'], { encoding: 'utf8' }).stdout ?? '');
  const raw = spawnSync('pdftotext', ['-bbox', p, '-'], { encoding: 'utf8', maxBuffer: 1 << 26 }).stdout ?? '';
  const pages = [...raw.matchAll(/<page width="([\d.]+)" height="([\d.]+)">([\s\S]*?)<\/page>/g)].map((m) => ({
    w: Number(m[1]),
    words: [...m[3].matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)].map((w) => ({ x0: Number(w[1]), y0: Number(w[2]), x1: Number(w[3]), y1: Number(w[4]), t: w[5].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') })),
  }));
  return { text, flow, pages, path: p };
}
/** Las palabras de un rótulo que empieza en `start` y termina en `end` (inclusive), en el panel de la derecha o de la izquierda del gráfico. */
function labelWords(pages, startToken, endToken, { minX = 0, maxX = 1e9 } = {}) {
  for (const pg of pages) {
    const ws = pg.words;
    for (let i = 0; i < ws.length; i += 1) {
      if (ws[i].t !== startToken || ws[i].x0 < minX || ws[i].x0 > maxX) continue;
      const out = [ws[i]];
      for (let j = i + 1; j < ws.length && out.length < 12; j += 1) {
        if (Math.abs(ws[j].y0 - ws[i].y0) > 1) continue;
        out.push(ws[j]);
        if (ws[j].t === endToken) return { words: out, page: pg };
      }
    }
  }
  return null;
}
// Cajas de los gráficos del PDF en pt (jsPDF en mm: MARGIN 15, panel 86, hueco 8, margen izquierdo del eje 11 + 3, derecho 2; `probPdf.ts`).
const MM = 72 / 25.4;
const PANEL = { hist: { x0: 29 * MM, x1: 99 * MM }, cdf: { x0: 123 * MM, x1: 193 * MM } };

/** El texto de cada figura de la tarjeta cabe en su `viewBox` y el rótulo de FS = 1 dentro del área de trazado (E19d.3). */
async function svgGeometry(page) {
  return page.evaluate(() => {
    const out = [];
    for (const svg of document.querySelectorAll('[data-testid="prob-results"] svg[role="img"]')) {
      const vb = svg.viewBox.baseVal;
      const title = svg.querySelector('title')?.textContent ?? '';
      const texts = [...svg.querySelectorAll('text')];
      // `getBoundingClientRect` y no `getBBox`: el rótulo vertical del eje lleva `rotate(-90)` y `getBBox` no lo cuenta.
      const sr = svg.getBoundingClientRect();
      const k = sr.width / vb.width;
      const outside = texts.filter((t) => {
        const b = t.getBoundingClientRect();
        return b.left < sr.left - 0.5 || b.top < sr.top - 0.5 || b.right > sr.right + 0.5 || b.bottom > sr.bottom + 0.5;
      }).map((t) => `${t.textContent}@${Math.round((t.getBoundingClientRect().left - sr.left) / k)}+${Math.round(t.getBoundingClientRect().width / k)}`);
      const one = [...svg.querySelectorAll('[data-testid="pr-fs-one"] text, [data-testid="prob-cdf-label"]')].map((t) => {
        const b = t.getBBox();
        return { text: t.textContent, left: b.x, right: b.x + b.width, anchor: t.getAttribute('data-anchor') };
      });
      out.push({ title, vbw: vb.width, outside, one });
    }
    return out;
  });
}

// ═════════ 1. Conteo 0 (casos A y E del revisor) ═════════
{
  const { browser, page } = await launchTap({ theme: 'dark', viewport: { width: 1440, height: 900 } });
  await start(page);
  for (const name of ['rm2u_A', 'rm2u_E']) {
    const rep = await calc(page, name);
    const r = rep.probabilistic.reliability.results[0];
    const n = r.n_valid;
    const bound = r.pof.upper_bound;
    const cdf = page.locator('[data-testid="prob-cdf"]');
    const label = norm(await cdf.locator('[data-testid="prob-cdf-label"]').textContent());
    const bound100 = `${(bound * 100).toPrecision(3).replace(/\.?0+$/, '').replace('.', ',')}`;
    step(`[${name}] conteo 0 (${n} válidas): el rótulo de la CDF es «P(FS < 1) < 3/${n} = ${bound100} %»`, label === `P(FS < 1) < 3/${n} = ${bound100} %`, { label });
    const cap = norm(await cdf.locator('figcaption').textContent());
    step(`[${name}] el pie de la CDF dice «En las ${n} muestras ninguna tuvo FS < 1 (cota 3/${n} = ${bound100} %)»`, cap.includes(`En las ${n} muestras ninguna tuvo FS < 1 (cota 3/${n} = ${bound100} %)`), { cap });
    await cdf.locator('summary').click();
    const tableText = norm(await cdf.locator('table').innerText());
    step(`[${name}] la tabla equivalente de la CDF no tiene filas «0 %»`, !/(^| )0 %/.test(tableText.replace(/P\(FS ≤ x\)/, '')), { tableText: tableText.slice(0, 160) });
    const whole = norm(await page.locator('[data-testid="prob-results"]').innerText());
    step(`[${name}] ni en la tarjeta ni en sus figuras aparece «= 0 %» ni «vale 0 %» (búsqueda en el DOM)`, !BAD_ZERO.test(whole) && !BAD_ZERO.test(await page.locator('[data-testid="prob-results"]').evaluate((el) => el.innerHTML.replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<'))));
    const pdf = await pdfOf(page, `${name}_pdf`);
    step(`[${name}] el PDF no dice «= 0 %» ni «vale 0 %», y trae la cota en el rótulo y en el pie`, !BAD_ZERO.test(pdf.text) && pdf.text.includes(`P(FS < 1) < 3/${n} = ${bound100} %`) && pdf.text.includes(`En las ${n} muestras ninguna tuvo FS < 1`), { fragment: pdf.text.match(/P\(FS < 1\)[^.]{0,60}/)?.[0] });
    const lw = labelWords(pdf.pages, 'P(FS', '%', { minX: PANEL.cdf.x0 - 30 });
    step(`[${name}] PDF: el rótulo de la CDF queda dentro de la caja del gráfico`, lw !== null && lw.words[0].x0 >= PANEL.cdf.x0 - 0.8 && lw.words.at(-1).x1 <= PANEL.cdf.x1 + 0.8, { words: lw?.words.map((w) => `${w.t}:${w.x0.toFixed(0)}-${w.x1.toFixed(0)}`), caja: PANEL.cdf });
    await showView(page, 'Resultados');
    if (name === 'rm2u_A') await page.screenshot({ path: path.join(OUT, 'A_conteo0_oscuro_1440.png') });
  }
  await browser.close();
}

// ═════════ 2. Rótulos de FS = 1 con PoF 0 %, ~50 %, 99,3 % y 100 % (SVG y PDF) ═════════
{
  const casos = [
    { name: 'rm2u_A', pof: 'cota' },
    { name: 'rm2u_B50', pof: '52,7 %' },
    { name: 'rm2u_B', pof: '99,3 %' },
    { name: 'rm2u_B2', pof: '100 %' },
  ];
  const { browser, page } = await launchTap({ theme: 'light', viewport: { width: 1440, height: 900 } });
  await start(page);
  for (const { name, pof } of casos) {
    await calc(page, name);
    const geo = await svgGeometry(page);
    const cdfG = geo.find((g) => /acumulada/.test(g.title));
    const histG = geo.find((g) => /histograma/.test(g.title));
    const inside = (g, lo, hi) => g.one.every((o) => o.left >= lo - 0.5 && o.right <= hi + 0.5);
    step(`[${name}] SVG: el rótulo P(FS < 1) y «FS = 1» de la CDF caben dentro del área de trazado (52 a 506)`, cdfG !== undefined && inside(cdfG, 52, 506) && cdfG.one.length === 2, { one: cdfG?.one });
    step(`[${name}] SVG: el «FS = 1» del histograma cabe dentro del área de trazado`, histG !== undefined && inside(histG, 52, 506), { one: histG?.one });
    step(`[${name}] SVG: ningún texto de las cuatro figuras sale de su viewBox`, geo.length >= 3 && geo.every((g) => g.outside.length === 0), { fuera: geo.filter((g) => g.outside.length).map((g) => [g.title.slice(0, 40), g.outside]) });
    if (pof === '99,3 %' || pof === '100 %') {
      step(`[${name}] con PoF ${pof} el rótulo va a la izquierda de la recta (text-anchor: end)`, cdfG.one.every((o) => o.anchor === 'end'), { one: cdfG.one });
      const lab = norm(await page.locator('[data-testid="prob-cdf-label"]').first().textContent());
      step(`[${name}] el rótulo dice «P(FS < 1) = ${pof}» completo`, lab === `P(FS < 1) = ${pof}`, { lab });
    }
    if (pof === '52,7 %') {
      const lab = norm(await page.locator('[data-testid="prob-cdf-label"]').first().textContent());
      step(`[${name}] PoF ~50 %: «P(FS < 1) = ${pof}»`, lab === `P(FS < 1) = ${pof}`, { lab });
    }
    await page.screenshot({ path: path.join(OUT, `${name}_claro_1440.png`) });
    const pdf = await pdfOf(page, `${name}_pdf`);
    const lw = labelWords(pdf.pages, 'P(FS', '%', { minX: PANEL.cdf.x0 - 30 });
    const text = lw ? lw.words.map((w) => w.t).join(' ') : '';
    step(`[${name}] PDF: el rótulo de la CDF está completo y dentro de la caja del gráfico (${text})`, lw !== null && lw.words[0].x0 >= PANEL.cdf.x0 - 0.8 && lw.words.at(-1).x1 <= PANEL.cdf.x1 + 0.8 && lw.words.at(-1).x1 <= lw.page.w - 40, { words: lw?.words.map((w) => `${w.t}:${w.x0.toFixed(1)}-${w.x1.toFixed(1)}`), caja: PANEL.cdf });
    if (pof === '99,3 %' || pof === '100 %') step(`[${name}] PDF: el rótulo dice «P(FS < 1) = ${pof}», no «= 10»`, text === `P(FS < 1) = ${pof}`, { text });
    const fs1 = labelWords(pdf.pages, 'FS', '1', { minX: PANEL.cdf.x0 - 30 });
    // `FS = 1` es «FS», «=», «1»: se busca la tripleta dentro del panel de la derecha
    const ws = pdf.pages.flatMap((p) => p.words);
    const trip = ws.findIndex((w, i) => w.t === 'FS' && ws[i + 1]?.t === '=' && ws[i + 2]?.t === '1' && w.x0 >= PANEL.cdf.x0 - 30 && Math.abs(ws[i + 1].y0 - w.y0) < 1);
    step(`[${name}] PDF: «FS = 1» de la CDF dentro de la caja del gráfico`, trip >= 0 && ws[trip].x0 >= PANEL.cdf.x0 - 0.8 && ws[trip + 2].x1 <= PANEL.cdf.x1 + 0.8, { fs1: fs1?.words.length });
    const histTrip = ws.findIndex((w, i) => w.t === 'FS' && ws[i + 1]?.t === '=' && ws[i + 2]?.t === '1' && w.x0 >= PANEL.hist.x0 - 30 && w.x0 < PANEL.hist.x1 + 5 && Math.abs(ws[i + 1].y0 - w.y0) < 1);
    step(`[${name}] PDF: «FS = 1» del histograma dentro de la caja del gráfico`, histTrip >= 0 && ws[histTrip].x0 >= PANEL.hist.x0 - 0.8 && ws[histTrip + 2].x1 <= PANEL.hist.x1 + 0.8, { x: ws[histTrip]?.x0 });
    if (name === 'rm2u_B2') {
      spawnSync('pdftoppm', ['-r', '110', '-png', pdf.path, path.join(OUT, 'B2_pdf')], { encoding: 'utf8' });
    }
    await showView(page, 'Resultados');
  }
  await browser.close();
}

// ═════════ 3. Hoek-Brown con Spencer sin converger (caso D) y las tablas desplegadas ═════════
for (const width of [1440, 390]) {
  const { browser, page } = await launchTap({ theme: 'light', viewport: { width, height: width === 390 ? 844 : 900 } });
  await start(page);
  const rep = await calc(page, 'rm2u_D');
  const sp = rep.results.find((r) => r.method === 'spencer');
  step(`[D ${width}] el informe con Spencer sin converger se acepta: hay resultados y sección probabilística`, rep !== null && sp.status !== 'converged' && (await page.locator('[data-testid="prob-results"]').count()) === 1 && (await page.locator('[data-testid="result-summary"][data-state="current"]').count()) === 1, { status: sp?.status, strength: sp?.strength });
  step(`[D ${width}] tres tarjetas (Bishop, Spencer y Morgenstern-Price) y ningún error del motor`, (await page.locator('[data-testid="prob-card"]').count()) === 3 && (await page.evaluate(() => window.__errors.length)) === 0);
  const ids = await page.evaluate(() => [...document.querySelectorAll('[id]')].map((e) => e.id));
  const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
  step(`[D ${width}] sin ids repetidos en el documento (R-U-10: la trama del histograma)`, dup.length === 0 && !ids.includes('pr-hatch'), { dup });
  await page.evaluate(() => document.querySelectorAll('[data-testid="prob-results"] details').forEach((d) => (d.open = true)));
  await page.waitForTimeout(300);
  const m = await page.evaluate(() => {
    const panel = document.querySelector('#view-results-panel');
    const svgs = [...document.querySelectorAll('[data-testid="prob-results"] svg')].map((s) => s.getBoundingClientRect());
    return { sw: panel.scrollWidth, cw: panel.clientWidth, iw: window.innerWidth, docSw: document.documentElement.scrollWidth, svgOut: svgs.filter((r) => r.right > window.innerWidth + 1 || r.left < -1).length, n: svgs.length, tables: document.querySelectorAll('[data-testid="prob-results"] details[open] table').length };
  });
  step(`[D ${width}] con todas las tablas desplegadas (${m.tables}) ninguna figura sale de la ventana y no hay desborde horizontal (R-U-05)`, m.svgOut === 0 && m.sw <= m.cw + 1 && m.docSw <= m.iw && m.tables >= 8, m);
  await page.screenshot({ path: path.join(OUT, `D_tablas_claro_${width}.png`) });
  await axeRun(page, `D con tablas desplegadas ${width}`);
  if (width === 1440) {
    const pdf = await pdfOf(page, 'rm2u_D_pdf');
    step('[D] PDF: nota de método al final y tornado con «Rango evaluado»', pdf.text.includes('La PoF se calcula sobre la superficie fija. Con superficie fija, si el mecanismo crítico cambia con las variables la PoF puede estar subestimada (véase limitaciones.md). Φ(−β) supone FS normal o lognormal y puede diferir de la PoF por conteo.') && pdf.text.includes('Rango evaluado'), { tail: pdf.text.slice(-300) });
    step('[D] PDF: la tabla de variables dice «Valor del modelo» y «Media de la distribución»', /Valor\b/.test(pdf.flow) && /\bmodelo\b/.test(pdf.flow) && pdf.flow.includes('Media de la') && pdf.flow.includes('Desv. de la') && !/Media efectiva|Desviación efectiva/.test(pdf.flow), { flow: pdf.flow.match(/Distribución Valor.{0,120}/)?.[0] });
  }
  await browser.close();
}

// ═════════ 4. Sin válidas (caso F): la tarjeta muestra los conteos y las causas ═════════
{
  const { browser, page } = await launchTap({ theme: 'dark', viewport: { width: 1440, height: 900 } });
  await start(page);
  const rep = await calc(page, 'rm2u_F');
  const r = rep.probabilistic.reliability.results[0];
  const t = norm(await card(page, 'bishop').innerText());
  step('[F] sin válidas: la tarjeta muestra válidas = 0 y fallidas = 20 (como el motor)', r.n_valid === 0 && r.n_failed === 20 && (await dv(page, 'bishop', 'n-valid')) === 0 && (await dv(page, 'bishop', 'n-failed')) === 20, { r: [r.n_valid, r.n_failed] });
  step('[F] la causa de las fallidas es visible: «20 · No válida: peso unitario saturado … (invalid_unit_weight_sat)»', /20 · No válida: peso unitario saturado no positivo tras desplazarlo con γ \(invalid_unit_weight_sat\)/.test(t), { t: t.slice(0, 400) });
  step('[F] el aviso `prob_no_valid_samples` y el de «ver las causas» están junto a las causas', t.includes('Quedaron menos de 2 muestras válidas') && t.includes('ver las causas'));
  step('[F] sin estadísticos no hay β ni percentiles', !t.includes('β lognormal') && !t.includes('Percentil 5'));
  await axeRun(page, 'F oscuro 1440');
  await page.screenshot({ path: path.join(OUT, 'F_sin_validas_oscuro_1440.png') });
  const pdf = await pdfOf(page, 'rm2u_F_pdf');
  step('[F] el PDF dice 0 / 20 y la causa', /0 \/ 20/.test(pdf.text) && pdf.text.includes('invalid_unit_weight_sat'));
  await browser.close();
}

// ═════════ 5. Taylor con «FS en los valores del modelo» y taylor_not_at_mean; correlation_achieved ═════════
{
  const { browser, page } = await launchTap({ theme: 'light', viewport: { width: 1440, height: 900 } });
  await start(page);
  const rep = await calc(page, 'v101_taylor');
  const t0 = rep.probabilistic.reliability.results[0];
  const txt = norm(await card(page, 'bishop').innerText());
  step('[Taylor] la tarjeta rotula «FS en los valores del modelo» = fos.at_model_values y no dice «media» ni «F(μ)»', txt.includes('FS en los valores del modelo') && near(await dv(page, 'bishop', 'fos-at-model'), t0.fos.at_model_values, 1e-9) && t0.fos.mean === undefined && !/μ del FS|F\(μ\)|en la media/.test(txt), { txt: txt.slice(0, 300) });
  step('[Taylor] sin truncamiento ni asimetría no hay aviso `taylor_not_at_mean`', !t0.warnings.includes('taylor_not_at_mean') && (await page.locator('[data-testid="prob-not-at-mean"]').count()) === 0);
  step('[Taylor] la tabla de Taylor rotula «FS (valor + σ)» y «FS (valor − σ)»', txt.includes('FS (valor + σ)') && txt.includes('FS (valor − σ)'));

  const repT = await calc(page, 'v101_taylor_truncada');
  const tt = repT.probabilistic.reliability.results[0];
  const tx = norm(await card(page, 'bishop').innerText());
  step('[Taylor truncada] el aviso `taylor_not_at_mean` con el texto del contrato y la lista de variables', tt.warnings.includes('taylor_not_at_mean') && tx.includes('Taylor evalúa en los valores del modelo con las desviaciones nominales (Duncan 2000). En c, gamma, la distribución que se muestrea tiene otra media o desviación (truncamiento o distribución asimétrica): su β y su Φ(−β) pueden diferir mucho de los de Monte Carlo o LHS. Use Monte Carlo o LHS.'), { tx: tx.slice(0, 600) });
  const na = tt.taylor.not_at_mean;
  const list = page.locator('[data-testid="prob-not-at-mean"] li');
  const items = await list.evaluateAll((els) => els.map((e) => ({ v: e.getAttribute('data-variable'), m: Number(e.getAttribute('data-effective-mean')), s: Number(e.getAttribute('data-effective-sd')), t: e.textContent })));
  step('[Taylor truncada] la lista da la media y σ efectivas de cada variable = CLI (a 1e-9)', items.length === na.length && na.every((n, i) => items[i].v === n.variable && near(items[i].m, n.effective_mean, 1e-9) && near(items[i].s, n.effective_sd, 1e-9)) && items[0].t.includes('distribución con media 19,7317 kPa y σ 2,5491 kPa'), { items });
  step('[Taylor truncada] «FS en los valores del modelo» = CLI', near(await dv(page, 'bishop', 'fos-at-model'), tt.fos.at_model_values, 1e-9));
  await page.screenshot({ path: path.join(OUT, 'taylor_truncada_claro_1440.png') });
  const pdfT = await pdfOf(page, 'taylor_truncada_pdf');
  step('[Taylor truncada] PDF: «FS en los valores del modelo», el aviso con la lista y la tabla de variables con otra media', pdfT.text.includes('FS en los valores del modelo') && pdfT.text.includes('Taylor evalúa en los valores del modelo con las desviaciones nominales (Duncan 2000). En c, gamma,') && pdfT.text.includes('Variables de Taylor con otra media o desviación') && pdfT.text.includes('19,732 kPa') && !/en la media|μ = F\(μ\)/.test(pdfT.text), { n: pdfT.text.length });

  const repC = await calc(page, 'v101_corr_truncada');
  const ca = repC.probabilistic.reliability.correlation_achieved;
  const det = page.locator('[data-testid="prob-correlation-achieved"]');
  step('[correlation_achieved] el detalle existe y está plegado', (await det.count()) === 1 && !(await det.evaluate((e) => e.open)));
  await det.locator('summary').click();
  const pe = Number(await page.locator('[data-testid="ca-pearson-0-1"]').getAttribute('data-value'));
  const sp = Number(await page.locator('[data-testid="ca-spearman-0-1"]').getAttribute('data-value'));
  const ct = norm(await det.innerText());
  step('[correlation_achieved] ρ declarado −0,900, Pearson y Spearman logrados = CLI (a 1e-12) y la frase de E19c.4', near(pe, ca.pearson[0][1], 1e-12) && near(sp, ca.spearman[0][1], 1e-12) && ct.includes('c ~ phi') && ct.includes('-0,900') && ct.includes('-0,893') && ct.includes('ρ = −0,9 con c y φ truncadas da Pearson −0,84') && ct.includes('puntajes normales de la cópula gaussiana'), { pe, ct: ct.slice(0, 200) });
  await page.screenshot({ path: path.join(OUT, 'correlacion_lograda_claro_1440.png') });
  const pdfC = await pdfOf(page, 'corr_truncada_pdf');
  step('[correlation_achieved] PDF: la tabla por par y la frase', pdfC.text.includes('Correlación lograda por las muestras') && pdfC.text.includes('Pearson logrado') && pdfC.text.includes('-0,893') && pdfC.text.includes('ρ = −0,9 con c y φ truncadas da Pearson −0,84'));
  const repL = await calc(page, 'v101_lhs_store');
  step('[Wilson con LHS] la tarjeta dice que es una aproximación', (await page.locator('[data-testid="pof-wilson-lhs"]').count()) === 1 && repL.probabilistic.reliability.method === 'latin_hypercube');
  await browser.close();
}

// ═════════ 6. Panel: «Valor del modelo» y la media y el CV de la distribución (uniforme y triangular asimétricas) ═════════
{
  const { browser, page } = await launchTap({ theme: 'light', viewport: { width: 1440, height: 900 } });
  await start(page);
  await openFile(page, fx('m2wc_panel_asimetricas'));
  await page.getByRole('tab', { name: /^Análisis/ }).first().click();
  await page.waitForSelector('[data-testid^="prob-variable-"]');
  const stats = await page.locator('[data-testid^="prob-variable-"]').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-testid').replace('prob-variable-', ''), t: e.querySelector('[data-testid="prob-stats"]')?.textContent?.replace(/\s+/g, ' ').trim() })));
  const by = Object.fromEntries(stats.map((s) => [s.id, s.t]));
  step('[panel] napa uniforme [−1,5; 1]: valor del modelo 0 m, media −0,25 m, σ 0,7217 m (sin CV: no se divide por el valor del modelo)', by.napa === 'Valor del modelo: 0 m · Distribución que se muestrea: media -0,25 m, desviación 0,7217 m, CV 288,7 %', { napa: by.napa });
  step('[panel] kh triangular [0; 0,15] con moda 0,05: «(moda)», media 0,06667, σ 0,03118 y CV 46,77 % (no 62,36 %)', by.kh === 'Valor del modelo (moda): 0,05 · Distribución que se muestrea: media 0,06667, desviación 0,03118, CV 46,77 %', { kh: by.kh });
  step('[panel] D uniforme [0,5; 0,95] con valor 0,7: media 0,725', /Valor del modelo: 0,7 · Distribución que se muestrea: media 0,725, desviación 0,1299, CV 17,92 %/.test(by.D ?? ''), { D: by.D });
  step('[panel] GSI normal truncada [10; 60] con valor 32 y σ 6: la σ de la distribución es la efectiva (5,995; la media sigue en 32,00 a 4 cifras)', by.gsi === 'Valor del modelo: 32 · Distribución que se muestrea: media 32, desviación 5,995, CV 18,73 %', { gsi: by.gsi });
  const help = norm(await page.locator('[data-testid="prob-help"]').innerText().catch(() => ''));
  await page.locator('[data-testid="prob-help"] summary').click();
  const help2 = norm(await page.locator('[data-testid="prob-help"]').innerText());
  step('[panel] la ayuda no dice «análisis en la media» y explica el valor del modelo', !/análisis en la media|demás en la media/.test(help2 + help) && help2.includes('El análisis determinista se hace en los valores del modelo'));
  await page.screenshot({ path: path.join(OUT, 'panel_asimetricas_claro_1440.png') });
  await noOverflow(page, 'panel asimétricas 1440');
  await axeRun(page, 'panel Probabilidad con asimétricas, claro 1440');
  await browser.close();
}

// ═════════ 7. search_per_sample: modelo inválido, medición con Calcular deshabilitado y Cancelar ═════════
{
  const { browser, page } = await launchTap({ theme: 'light', viewport: { width: 1440, height: 900 } });
  await start(page);
  // 7.1 modelo inválido (E-17): ni medición ni aviso de costo
  await openFile(page, fx('m2wc_sps_invalido'));
  const r0 = await page.evaluate(() => window.__reports.length + window.__errors.length);
  await page.getByRole('button', { name: 'Calcular', exact: true }).first().click();
  await page.waitForTimeout(2000);
  const body = norm(await page.locator('body').innerText());
  step('[sps inválido] «Calcular» con `search_per_sample` sin búsqueda: sin aviso de costo ni medición, y el error local nombra el motivo', (await page.locator('[data-testid="confirm-dialog"]').count()) === 0 && (await page.evaluate(() => window.__reports.length + window.__errors.length)) === r0 && /requiere analysis\.search/.test(body) && !/repite la búsqueda completa/.test(body), { body: body.match(/No se puede calcular[^.]*\./)?.[0] });
  // 7.2 durante la medición: «Calcular» deshabilitado, «Cancelar cálculo» visible; cancelar detiene sin diálogo
  await openFile(page, fx('m2wc_sps_pesado'));
  const m0 = await page.evaluate(() => window.__reports.length + window.__errors.length);
  await page.getByRole('button', { name: 'Calcular', exact: true }).first().click();
  const cancel = page.getByRole('button', { name: 'Cancelar cálculo' }).first();
  await cancel.waitFor({ state: 'visible', timeout: 20000 });
  const calcBtn = await page.locator('button:has-text("Calculando")').first().isDisabled().catch(() => null);
  step('[sps medición] mientras se mide el costo «Calcular» pasa a «Calculando…» deshabilitado y aparece «Cancelar cálculo»', calcBtn === true && (await cancel.isVisible()), { calcBtn });
  step('[sps medición] la medición es una corrida determinista en curso (aún sin informe) y no hay diálogo', (await page.evaluate(() => window.__reports.length + window.__errors.length)) === m0 && (await page.locator('[data-testid="confirm-dialog"]').count()) === 0);
  await page.waitForTimeout(800);
  await cancel.click();
  await page.waitForSelector('button:has-text("Calcular"):not([disabled])', { timeout: 60000 });
  await page.waitForTimeout(600);
  const after = norm(await page.locator('body').innerText());
  step('[sps medición] «Cancelar cálculo» detiene la medición: «Cálculo cancelado.», sin diálogo de costo y sin resultado probabilístico', /Cálculo cancelado/.test(after) && (await page.locator('[data-testid="confirm-dialog"]').count()) === 0 && (await page.locator('[data-testid="prob-results"]').count()) === 0);
  await page.waitForFunction(() => /ogs-core/.test(document.querySelector('[data-testid="engine-banner"]')?.textContent ?? ''), null, { timeout: 60000 });
  step('[sps medición] tras cancelar el motor vuelve a estar listo', true);
  await browser.close();
}

// ═════════ 8. Ids con espacios de borde ═════════
{
  const r = spawnSync(BIN, ['analyze', fx('m2wc_id_blanco')], { encoding: 'utf8' });
  const cliMsg = (r.stderr ?? '').trim().replace(/^ogs: /, '');
  const { browser, page } = await launchTap({ theme: 'light', viewport: { width: 1440, height: 900 } });
  await start(page);
  await openFile(page, fx('m2wc_id_blanco'));
  const n0 = await page.evaluate(() => window.__reports.length + window.__errors.length);
  await page.getByRole('button', { name: 'Calcular', exact: true }).first().click();
  await page.waitForTimeout(1500);
  const body = norm(await page.locator('body').innerText());
  const want = 'el id de la variable 0 está vacío o tiene espacios al inicio o al final';
  step('[ids] un id «   » se rechaza con el texto del motor (CLI y web) y no se calcula', cliMsg === `InvalidModel: ${want}` && body.includes(want) && (await page.evaluate(() => window.__reports.length + window.__errors.length)) === n0, { cliMsg });
  await browser.close();
}

// ═════════ 9. Matriz: claro y oscuro, 1440 y 390 (Taylor truncada, correlación lograda, F, B2 y A) ═════════
if (process.env.M2_WC_SIN_MATRIZ !== '1') {
  for (const theme of ['light', 'dark']) {
    for (const width of [1440, 390]) {
      const label = `${theme} ${width}`;
      const { browser, page } = await launchTap({ theme, viewport: { width, height: width === 390 ? 844 : 900 } });
      await start(page);
      for (const name of ['v101_taylor_truncada', 'v101_corr_truncada', 'rm2u_F', 'rm2u_B2', 'rm2u_A']) {
        await calc(page, name);
        if (name === 'v101_corr_truncada') await page.locator('[data-testid="prob-correlation-achieved"] summary').click();
        await page.locator('[data-testid="prob-results"]').scrollIntoViewIfNeeded();
        await page.evaluate(() => document.querySelectorAll('[data-testid="prob-results"] details').forEach((d) => (d.open = true)));
        await noOverflow(page, `${name} ${label}`);
        const geo = await svgGeometry(page);
        step(`[${label}] ${name}: las figuras no sacan texto de su viewBox ni salen de la ventana`, geo.every((g) => g.outside.length === 0) && (await page.evaluate(() => [...document.querySelectorAll('[data-testid="prob-results"] svg')].every((s) => s.getBoundingClientRect().right <= window.innerWidth + 1))), { fuera: geo.filter((g) => g.outside.length).map((g) => g.outside) });
        const btn = await page.evaluate(() => [...document.querySelectorAll('[data-testid="prob-results"] button[aria-label]')].filter((b) => !(b.getAttribute('aria-label') ?? '').toLowerCase().includes((b.textContent ?? '').trim().toLowerCase())).length);
        step(`[${label}] ${name}: ningún botón con aria-label que no contenga su texto visible`, btn === 0);
        await page.screenshot({ path: path.join(OUT, `${name}_${theme}_${width}.png`) });
        await axeRun(page, `${name} ${label}`);
      }
      await browser.close();
    }
  }
}

// ═════════ 10. E19e (RM2-F): σ nominal estable, σ y límites visibles, aviso `taylor_distribution_sensitive` ═════════
{
  const { browser, page } = await launchTap({ theme: 'light', viewport: { width: 1440, height: 900 } });
  await start(page);
  const SENSITIVE = (pn, pl) => `Las PoF con β normal (${pn}) y con β lognormal (${pl}) difieren en más de 10 %: la forma supuesta de la distribución del FS domina el resultado. Taylor no la determina; use Monte Carlo o LHS.`;
  const rowOf = async () => norm(await page.locator('[data-testid="prob-variables"] tr[data-variable="su"]').innerText());

  // 10.1 triangular angosta [49,9999999; 50,0000001]: la σ nominal ya no se cancela (antes 0 y `prob_constant_fos`)
  {
    const name = 'm2we5_triangular_angosta';
    const cliR = cli(name).probabilistic.reliability.results[0];
    const rep = await calc(page, name);
    const t0 = rep.probabilistic.reliability.results[0];
    step('[triangular angosta] el motor da σ del FS > 0 (7,85e-10), β y sin `prob_constant_fos` (antes σ 0 y β nulos)', t0.fos.sd > 7.8e-10 && t0.fos.sd < 7.9e-10 && near(t0.fos.sd, cliR.fos.sd, 1e-15) && typeof t0.beta.normal === 'number' && !t0.warnings.includes('prob_constant_fos'), { sd: t0.fos.sd, beta: t0.beta, warnings: t0.warnings });
    step('[triangular angosta] σ nominal de la variable = 4,0824830e-8 (a 1e-9 relativo)', near(rep.probabilistic.variables[0].sd / 4.082482952346923e-8, 1, 1e-9), { sd: rep.probabilistic.variables[0].sd });
    const row = await rowOf();
    const txt = norm(await card(page, 'bishop').innerText());
    step('[triangular angosta] tarjeta: la tabla de variables muestra σ 4,08e-8 kPa (no «0,0000») y los dos límites distintos', row.includes('4,08e-8 kPa') && !/ 0,0000 kPa/.test(row) && row.includes('[49,9999999; 50,0000001]') && !row.includes('[50; 50]'), { row });
    step('[triangular angosta] tarjeta: σ del FS 7,85e-10 (no 0,0000), β normal presente y sin la nota de FS constante', txt.includes('7,85e-10') && !/σ = 0/.test(txt) && (await dv(page, 'bishop', 'beta-normal')) !== null, { txt: txt.slice(0, 300) });
    const pdf = await pdfOf(page, 'm2we5_triangular_pdf');
    step('[triangular angosta] PDF: σ 4,0825e-8 kPa y los límites [49,9999999; 50,0000001], nunca [50; 50]', pdf.flow.includes('4,0825e-8 kPa') && pdf.flow.includes('[49,9999999; 50,0000001]') && !pdf.flow.includes('[50; 50]'), { f: pdf.flow.match(/Triangular.{0,160}/)?.[0] });
    await showView(page, 'Resultados');
    await page.screenshot({ path: path.join(OUT, 'e19e_triangular_angosta_claro_1440.png') });
  }

  // 10.2 lognormal angosta truncada [49,99999; 50,00001]: σ efectiva 5,77e-6 y límites distintos en tarjeta, aviso y PDF
  {
    const name = 'm2we5_lognormal_angosta';
    const rep = await calc(page, name);
    const t0 = rep.probabilistic.reliability.results[0];
    const ev = rep.probabilistic.variables[0];
    step('[lognormal angosta] el motor: σ efectiva 5,7735e-6, límites 49,99999 y 50,00001 y el aviso `taylor_not_at_mean`', near(ev.effective_sd / 5.773502693728714e-6, 1, 1e-9) && ev.lower === 49.99999 && ev.upper === 50.00001 && t0.warnings.includes('taylor_not_at_mean'), { ev, w: t0.warnings });
    const row = await rowOf();
    step('[lognormal angosta] tarjeta: σ efectiva 5,77e-6 kPa (antes «0,0000») y límites [49,99999; 50,00001] trunca (antes [50; 50])', row.includes('5,77e-6 kPa') && !/ 0,0000 kPa/.test(row) && row.includes('[49,99999; 50,00001] trunca') && !row.includes('[50; 50]'), { row });
    const li = norm(await page.locator('[data-testid="prob-not-at-mean"] li').first().innerText());
    step('[lognormal angosta] el detalle del aviso dice «σ 5,774e-6 kPa» (antes «σ 0 kPa») y conserva los atributos sin redondeo', li.includes('σ 5,774e-6 kPa') && !/σ 0 kPa/.test(li) && near(Number(await page.locator('[data-testid="prob-not-at-mean"] li').first().getAttribute('data-effective-sd')), ev.effective_sd, 1e-20), { li });
    const pdf = await pdfOf(page, 'm2we5_lognormal_angosta_pdf');
    step('[lognormal angosta] PDF: σ de la distribución 5,7735e-6 kPa, los límites distintos y el aviso con su lista', pdf.flow.includes('5,7735e-6 kPa') && pdf.flow.includes('[49,99999;') && pdf.flow.includes('50,00001]') && !pdf.flow.includes('[50; 50]') && pdf.flow.includes('Variables de Taylor con otra media o desviación') && pdf.flow.includes('Taylor evalúa en los valores del modelo con las desviaciones nominales (Duncan 2000). En su,'), { f: pdf.flow.match(/Lognormal.{0,160}/)?.[0] });
    await showView(page, 'Resultados');
    await page.screenshot({ path: path.join(OUT, 'e19e_lognormal_angosta_claro_1440.png') });
  }

  // 10.3 lognormal CV 0,5 con Taylor: el aviso de hipótesis de distribución en la tarjeta y el PDF
  {
    const name = 'm2we5_lognormal_cv05';
    const rep = await calc(page, name);
    const t0 = rep.probabilistic.reliability.results[0];
    const cliR = cli(name).probabilistic.reliability.results[0];
    const text = SENSITIVE('53,1 %', '62,5 %');
    step('[CV 0,5] el motor avisa `taylor_distribution_sensitive` (Φ(−β_N) 0,5315 frente a 0,6248) y no `taylor_not_at_mean`', t0.warnings.includes('taylor_distribution_sensitive') && !t0.warnings.includes('taylor_not_at_mean') && JSON.stringify(t0.warnings) === JSON.stringify(cliR.warnings) && near(t0.beta.pof_normal, 0.5314916505824709, 1e-9) && near(t0.beta.pof_lognormal, 0.624841160280952, 1e-9), { w: t0.warnings, b: t0.beta });
    const txt = norm(await card(page, 'bishop').innerText());
    step('[CV 0,5] la tarjeta dice el texto del contrato con las dos PoF (53,1 % y 62,5 %) y no muestra el código', txt.includes(text) && !txt.includes('taylor_distribution_sensitive'), { txt: txt.slice(0, 500) });
    step('[CV 0,5] es un aviso (no una nota) en la tarjeta', /<strong>Aviso:<\/strong> Las PoF con β normal/.test(await card(page, 'bishop').innerHTML()));
    const pdf = await pdfOf(page, 'm2we5_cv05_pdf');
    step('[CV 0,5] el PDF trae el mismo aviso con las dos PoF', pdf.flow.includes(text), { f: pdf.flow.match(/Las PoF con.{0,220}/)?.[0] });
    await showView(page, 'Resultados');
    await page.screenshot({ path: path.join(OUT, 'e19e_cv05_claro_1440.png') });
    // V101 (lognormal c, φ, γ con Taylor) lo dispara también: el aviso no cambia ninguna cifra
    const repV = await calc(page, 'v101_taylor');
    const tv = repV.probabilistic.reliability.results[0];
    step('[V101 Taylor] dispara `taylor_distribution_sensitive` (PoF 0,465 % con β normal y 0,158 % con β lognormal) y conserva β (2,6005 y 2,9520)', tv.warnings.includes('taylor_distribution_sensitive') && near(tv.beta.lognormal, 2.9519966, 1e-6) && near(tv.beta.normal, 2.6005086, 1e-6), { w: tv.warnings, b: tv.beta });
    step('[V101 Taylor] la tarjeta dice «Las PoF con β normal (0,465 %) y con β lognormal (0,158 %)»', norm(await card(page, 'bishop').innerText()).includes('Las PoF con β normal (0,465 %) y con β lognormal (0,158 %) difieren en más de 10 %'));
  }
  await axeRun(page, 'E19e claro 1440');
  await noOverflow(page, 'E19e 1440');
  await browser.close();
  // oscuro y 390 (tabla de variables con la lognormal angosta)
  for (const [theme, width] of [['dark', 1440], ['light', 390], ['dark', 390]]) {
    const { browser: b2, page: p2 } = await launchTap({ theme, viewport: { width, height: width === 390 ? 844 : 900 } });
    await start(p2);
    await calc(p2, 'm2we5_lognormal_angosta');
    await p2.evaluate(() => document.querySelectorAll('[data-testid="prob-results"] details').forEach((d) => (d.open = true)));
    const row = norm(await p2.locator('[data-testid="prob-variables"] tr[data-variable="su"]').innerText());
    step(`[E19e ${theme} ${width}] la tabla de variables conserva σ 5,77e-6 y los límites distintos`, row.includes('5,77e-6 kPa') && row.includes('[49,99999; 50,00001] trunca'), { row });
    await noOverflow(p2, `E19e ${theme} ${width}`);
    await axeRun(p2, `E19e ${theme} ${width}`);
    await p2.screenshot({ path: path.join(OUT, `e19e_${theme}_${width}.png`) });
    await b2.close();
  }
}

writeFileSync(path.join(OUT, 'm2_wc.errors.json'), JSON.stringify(errors, null, 1));
const failed = summary();
process.exit(failed ? 1 : 0);
