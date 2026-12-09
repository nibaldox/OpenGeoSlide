// Guion e2e de la costura de la 0.3 (MB3-E-SEAM): lo que `WallApp` hace con el módulo diferido del muro continuo anclado (`wall/anchored/module.ts`)
// y que el berlinés y la 0.2 siguen igual. No prueba el editor, los resultados ni el diálogo de T1, T2 y T3 (tienen los suyos): prueba la costura, con lo que
// sea que haya detrás de ella (los stubs de la costura o las piezas ya escritas), así que sus textos no se fijan aquí.
//
// Recorrido (Chrome headless con playwright-core, como `carga_diferida.mjs`):
//   1. un 0.3 abierto con «Archivo ▸ Abrir»: sin «Tipo no admitido», con «Cargando el muro continuo anclado…» (role=status) mientras llega el módulo, y después con los
//      seis pasos de E9 E-3 y su formulario; el Lienzo y los Resultados montados; cabecera «Muro continuo anclado»;
//   2. «Calcular»: el chip dice «Calculado…»; «Informe PDF» (pie y vista Informe) deshabilitado con el `title` de E9 E-2; el CSV «Cargas por anclaje (CSV)» baja
//      `<meta.id>-cargas.csv` con las cargas de los anclajes (encabezado de `ogs wall --csv`);
//   3. «Archivo ▸ Revisar la estabilidad global…» abre el diálogo del 0.3 (chunk propio) y «Cancelar» lo cierra;
//   4. «Archivo ▸ Nuevo ▸ Muro ▸ Muro continuo anclado» desde el muro y desde el talud: documento `muro-nuevo` con el esqueleto del módulo y su aviso;
//   5. el berlinés y los tipos de la 0.2 abren, calculan y muestran sus pasos como siempre, también después de haber abierto un 0.3.
//
// Uso: OGS_URL=http://127.0.0.1:5213/ OGS_Q=<carpeta con playwright-core> node docs/mb/e2e/costura03.mjs
// Variables: OGS_URL (por omisión http://127.0.0.1:5195/), OGS_Q (por omisión $TMPDIR/mb-e2e/Q), OGS_CHROME (por omisión /usr/bin/google-chrome-stable).
// Salida: una línea OK/FAIL por comprobación y un RESUMEN. Código 0 si todo pasa.

import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = process.env.TMPDIR ?? os.tmpdir();
const Q = process.env.OGS_Q ?? path.join(TMP, 'mb-e2e', 'Q');
const { chromium } = createRequire(path.join(Q, 'x.js'))('playwright-core');
const BASE = process.env.OGS_URL ?? 'http://127.0.0.1:5195/';
const CHROME = process.env.OGS_CHROME ?? '/usr/bin/google-chrome-stable';
const WALL = new URL('?herramienta=muros', BASE).toString();
const DOC03 = readFileSync(new URL('../../../crates/ogs-wall/tests/data/mb3a_fhwa_ejemplo_1.ogw.json', import.meta.url));
const PDF_TITLE = 'El informe PDF del muro continuo anclado aún no está disponible';
const STEPS03 = ['Muro', 'Suelo', 'Agua y sobrecarga', 'Anclajes', 'Sección', 'Fondo'];

let passed = 0;
let failed = 0;
function check(name, ok, data = {}) {
  if (ok) passed += 1;
  else failed += 1;
  console.log(ok ? 'OK  ' : 'FAIL', name, JSON.stringify(data));
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
const errors = [];

/** Una página nueva en un contexto limpio, sin guía de primera visita. */
async function open(url) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('ogs.onboarding.v1', 'seen');
    } catch {
      /* sin almacenamiento */
    }
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
  await page.waitForFunction(() => /Motor ogs-wall \d/.test(document.body.innerText), null, { timeout: 60000 });
  return { ctx, page };
}

const chip = (page) => page.locator('[data-testid="run-status"]').textContent().then((t) => (t ?? '').trim());
const stepLabels = (page) => page.evaluate(() => [...document.querySelectorAll('#ua-side [id^="wa-tab-"] .ua-step-title')].map((t) => t.textContent.trim()));
const stepCount = (page) => page.evaluate(() => document.querySelectorAll('#ua-side [id^="wa-tab-"]').length);
const loaded = (page) => page.waitForFunction(() => !/Cargando el muro continuo anclado/.test(document.body.innerText) && document.querySelectorAll('#ua-side [id^="wa-tab-"]').length > 0, null, { timeout: 60000 });
const calculate = async (page) => {
  await page.getByRole('button', { name: 'Calcular', exact: true }).click();
  await page.waitForFunction(() => /^Calculado/.test(document.querySelector('[data-testid="run-status"]')?.textContent ?? ''), null, { timeout: 60000 });
};
const openFile = (page, name, buffer) => page.setInputFiles('[data-testid="file-open"]', { name, mimeType: 'application/json', buffer });
const archivo = (page) => page.getByRole('button', { name: 'Archivo', exact: true }).click();

try {
  // 1. Un 0.3 abierto: el estado de carga accesible y después los seis pasos.
  {
    const { ctx, page } = await open(WALL);
    try {
      // El módulo se retiene un instante para ver el estado de carga (la ruta de su chunk: cualquier script con la marca del módulo).
      let release = () => {};
      const gate = new Promise((r) => (release = r));
      await page.route(/\/assets\/[^?]*\.js(\?.*)?$/, async (route) => {
        const res = await route.fetch();
        const body = await res.body();
        if (body.includes(Buffer.from('ogs-wall-anchored-0.3'))) await gate;
        return route.fulfill({ response: res, body });
      });
      await openFile(page, 'mb3a-fhwa-ejemplo-1.ogw.json', DOC03);
      await page.waitForFunction(() => /Documento abierto/.test(document.body.innerText), null, { timeout: 60000 });
      const wait = await page.evaluate(() => {
        const s = [...document.querySelectorAll('#ua-side [role="status"]')].find((e) => /Cargando el muro continuo anclado/.test(e.textContent ?? ''));
        return s ? s.textContent.trim() : null;
      });
      check('0.3: mientras llega el módulo, el panel Modelo dice «Cargando el muro continuo anclado…» con role=status', wait !== null, { wait });
      check('0.3: ni «Tipo no admitido» ni pasos de otro tipo mientras tanto', (await page.evaluate(() => !/Tipo no admitido/.test(document.body.innerText))) && (await stepCount(page)) === 0, {});
      release();
      await loaded(page);
      const labels = await stepLabels(page);
      check('0.3: los seis pasos de E9 E-3, en orden (Muro · Suelo · Agua y sobrecarga · Anclajes · Sección · Fondo)', JSON.stringify(labels) === JSON.stringify(STEPS03), { labels });
      const subtitle = await page.evaluate(() => document.querySelector('header')?.innerText ?? document.body.innerText);
      check('0.3: la cabecera dice «Diseño de muros · Muro continuo anclado»', /Muro continuo anclado/.test(subtitle), {});
      check('0.3: las tres vistas (Lienzo, Resultados, Informe), sin «Alternativas»', (await page.locator('[role="tab"][id^="wa-view-"]').count()) === 3 && (await page.locator('#wa-view-alternatives').count()) === 0, {});
      check('0.3: el formulario del paso activo se pinta dentro del panel Modelo', (await page.locator('#ua-side [role="tabpanel"]').first().innerText()).trim().length > 0, {});
      // 2. Calcular, el chip, el PDF y el CSV.
      await calculate(page);
      const calculado = await chip(page);
      check('0.3: «Calcular» da el chip «Calculado…» (con el texto del módulo)', /^Calculado/.test(calculado), { chip: calculado });
      const pie = page.locator('.ua-report-btn');
      check('0.3: «Informe PDF» del pie está deshabilitado y su title es el de E9 E-2', (await pie.isDisabled()) && (await pie.getAttribute('title')) === PDF_TITLE, { title: await pie.getAttribute('title') });
      await page.locator('#wa-view-report').click();
      const pdf = page.locator('.wall-report-pdf');
      check('0.3: «Informe PDF» de la vista Informe también, con el mismo title', (await pdf.isDisabled()) && (await pdf.getAttribute('title')) === PDF_TITLE, { title: await pdf.getAttribute('title') });
      const csvButton = page.getByRole('button', { name: 'Cargas por anclaje (CSV)' }).first();
      check('0.3: el botón del CSV se llama «Cargas por anclaje (CSV)» y no hay «Alternativas (CSV)»', (await csvButton.isEnabled()) && (await page.getByRole('button', { name: 'Alternativas (CSV)' }).count()) === 0, {});
      const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), csvButton.click()]);
      const csv = readFileSync(await download.path(), 'utf8');
      check('0.3: el CSV baja como <meta.id>-cargas.csv, con la tabla de las cargas de los anclajes', download.suggestedFilename() === 'mb3a-fhwa-ejemplo-1-cargas.csv' && /^row,/.test(csv) && csv.trim().split('\n').length >= 3, {
        archivo: download.suggestedFilename(),
        encabezado: csv.split('\n')[0],
        lineas: csv.trim().split('\n').length,
      });
      // 3. El diálogo de «Revisar la estabilidad global…».
      await archivo(page);
      const global = page.getByRole('button', { name: /Revisar la estabilidad global/ });
      check('0.3: «Revisar la estabilidad global…» queda habilitado con las filas factibles', await global.isEnabled(), { title: await global.getAttribute('title') });
      await global.click();
      await page.waitForSelector('dialog[open]', { timeout: 60000 });
      check('0.3: se abre el diálogo del 0.3 (no el del 0.9: ese bloquea con ANCHORED_WALL_BLOCKED)', (await page.locator('dialog[open] [data-testid="bridge-dialog"]').count()) === 0 && /estabilidad global/i.test(await page.locator('dialog[open]').innerText()), {});
      await page.locator('dialog[open]').getByRole('button', { name: 'Cancelar' }).click();
      await page.waitForFunction(() => document.querySelector('dialog[open]') === null, null, { timeout: 10000 });
      check('0.3: «Cancelar» cierra el diálogo y deja el documento donde estaba', (await chip(page)).startsWith('Calculado'), { chip: await chip(page) });
      // Un resultado desactualizado deshabilita la revisión y vuelve el aviso de la página.
      // 5. Después de un 0.3, el berlinés y la 0.2 siguen igual.
      await archivo(page);
      await page.selectOption('#wall-example', 'fhwa_ejemplo_1');
      await page.waitForFunction(() => document.querySelectorAll('#ua-side [id^="wa-tab-"]').length === 5, null, { timeout: 30000 });
      await calculate(page);
      check('berlinés tras un 0.3: cinco pasos y «Calculado · factible»', (await stepCount(page)) === 5 && /^Calculado · factible/.test(await chip(page)), { chip: await chip(page) });
      await page.locator('#wa-view-report').click();
      const pdfBerlines = await page.locator('.ua-report-btn').isEnabled();
      const csvBerlines = await page.getByRole('button', { name: 'Alternativas (CSV)' }).count();
      check('berlinés tras un 0.3: «Informe PDF» habilitado y el botón del CSV es «Alternativas (CSV)», no el de las cargas', pdfBerlines && csvBerlines > 0 && (await page.getByRole('button', { name: 'Cargas por anclaje (CSV)' }).count()) === 0, { pdfBerlines, csvBerlines });
      await archivo(page);
      await page.selectOption('#wall-example', 'kramer_ejemplo_11_1');
      await page.waitForFunction(() => document.querySelectorAll('#ua-side [id^="wa-tab-"]').length === 4, null, { timeout: 30000 });
      await calculate(page);
      check('0.2 tras un 0.3 (empuje sísmico): cuatro pasos y «Calculado»', (await stepCount(page)) === 4 && /^Calculado/.test(await chip(page)), { chip: await chip(page) });
      // 4a. «Nuevo ▸ Muro ▸ Muro continuo anclado» desde el muro.
      await archivo(page);
      await page.getByRole('button', { name: 'Muro', exact: true }).click();
      await page.getByRole('group', { name: 'Tipo de muro' }).getByRole('button', { name: 'Muro continuo anclado' }).click();
      await loaded(page);
      await page.waitForFunction(() => /Documento nuevo de tipo «Muro continuo anclado»/.test(document.body.innerText), null, { timeout: 30000 });
      const nuevo = await page.evaluate(() => document.querySelector('#wall-json-text')?.value ?? '');
      // MB3-E15 E15-1: el aviso del documento nuevo dice los mismos datos que faltan que el chip.
      const faltan = Number(/^Faltan (\d+) datos$/.exec(await chip(page))?.[1] ?? NaN);
      check('«Nuevo ▸ Muro ▸ Muro continuo anclado» (desde el muro): el aviso dice los mismos datos que faltan que el chip (MB3-E15 E15-1)', faltan > 0 && (await page.locator('.ua-notices').innerText()).includes(`Complete los ${faltan} datos que faltan`), { chip: await chip(page) });
      check('«Nuevo ▸ Muro ▸ Muro continuo anclado» (desde el muro): documento muro-nuevo 0.3, sus seis pasos y el aviso del documento nuevo', /"id": "muro-nuevo"/.test(nuevo) && /"type": "anchored_wall"/.test(nuevo) && (await stepCount(page)) === 6, {
        chip: await chip(page),
      });
    } finally {
      await ctx.close();
    }
  }

  // 4b. Desde el talud (el editor): «Archivo ▸ Nuevo ▸ Muro ▸ Muro continuo anclado» abre la página de muros con el 0.3 y su esqueleto.
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
    await ctx.addInitScript(() => {
      try {
        localStorage.setItem('ogs.onboarding.v1', 'seen');
      } catch {
        /* sin almacenamiento */
      }
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.goto(BASE, { waitUntil: 'load' });
      await page.getByRole('button', { name: 'Archivo', exact: true }).waitFor({ timeout: 60000 });
      await archivo(page);
      await page.getByRole('button', { name: 'Muro', exact: true }).click();
      await page.getByRole('group', { name: 'Tipo de muro' }).getByRole('button', { name: 'Muro continuo anclado' }).click();
      await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
      await loaded(page);
      await page.waitForFunction(() => /Documento nuevo de tipo «Muro continuo anclado»/.test(document.body.innerText), null, { timeout: 30000 });
      check('«Nuevo ▸ Muro ▸ Muro continuo anclado» (desde el talud): la página de muros con los seis pasos y el aviso del documento nuevo', (await stepCount(page)) === 6 && /herramienta=muros/.test(page.url()), { url: page.url() });
    } finally {
      await ctx.close();
    }
  }

  check('sin errores de página ni de consola en todo el recorrido', errors.length === 0, { errores: errors.slice(0, 3) });
} catch (error) {
  check('el recorrido termina sin excepciones', false, { error: String(error?.message ?? error).slice(0, 400) });
} finally {
  await browser.close();
}
console.log(`RESUMEN OK=${passed} FAIL=${failed}`);
process.exit(failed === 0 ? 0 : 1);
