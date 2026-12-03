// Guion e2e de la carga diferida (MB-E17 punto 1, U-10, el banco diferido, y MB-E20 punto 4): `/?herramienta=muros` no descarga
// el módulo del editor ni el del banco, `/` sigue cargando el editor con su respaldo accesible («Cargando el editor…») y su
// motor («ogs-core»), y con un talud activo no se descarga el código ni el WASM de muros. El JS de la ruta de muros no crece
// más de un 10 % frente a la fase 1 (MB-E20 punto 4): `MURO_JS_FASE1` son los bytes de esa ruta medidos en 8c0cb95 con este guion.
// Chrome headless con playwright-core (la carpeta OGS_Q lo tiene instalado, sin dependencias del repo).
//
// Uso: OGS_URL=http://127.0.0.1:5213/ OGS_Q=<carpeta con playwright-core> node docs/mb/e2e/carga_diferida.mjs
// Variables: OGS_URL (por omisión http://127.0.0.1:5195/), OGS_Q (por omisión $TMPDIR/mb-e2e/Q), OGS_CHROME (por omisión
// /usr/bin/google-chrome-stable), OUT (por omisión $TMPDIR/carga-diferida: escribe `carga_diferida.json`).
// Salida: una línea OK/FAIL por comprobación, líneas INFO con cada petición de cada ruta (bytes crudos y en gzip) y un
// RESUMEN. Código 0 si todo pasa.
//
// El módulo del editor se reconoce por un texto que solo usa él (el título de la sección «Sismo» de SeismicPanel.tsx),
// no por el hash del archivo: cualquier respuesta de script que contenga ese texto es el módulo del editor. El de muros, por
// el texto de su motor («Motor ogs-wall»), y su WASM por el nombre `ogs_wall_wasm`.

import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const TMP = process.env.TMPDIR ?? os.tmpdir();
const Q = process.env.OGS_Q ?? path.join(TMP, 'mb-e2e', 'Q');
const { chromium } = createRequire(path.join(Q, 'x.js'))('playwright-core');
const BASE = process.env.OGS_URL ?? 'http://127.0.0.1:5195/';
const OUT = process.env.OUT ?? path.join(TMP, 'carga-diferida');
const CHROME = process.env.OGS_CHROME ?? '/usr/bin/google-chrome-stable';
const WALL = new URL('?herramienta=muros', BASE).toString();
const EDITOR_TEXT = 'Sismo (pseudoestático)';
const EDITOR_MARK = Buffer.from(EDITOR_TEXT, 'utf8');
// El código de muros (WallApp) se reconoce por su texto de motor; su WASM, por el nombre del archivo.
const WALL_TEXT = 'Motor ogs-wall';
const WALL_MARK = Buffer.from(WALL_TEXT, 'utf8');
const WALL_WASM = 'ogs_wall_wasm';
// Bytes crudos de la ruta de muros en la fase 1 (8c0cb95, mb-integracion): JS que pide la página sin contar el WASM.
const MURO_JS_FASE1 = 471489;
// Tope por ola (MB-E29.1): bytes crudos de la ruta de muros al cerrar la ola anterior, medidos con este guion, y lo que la ola
// en curso puede sumar. El pulido (MB-E30) sumó 302 B; las correcciones de la revisión RMA (MB-E31) sumaron 657 B (499 609 →
// 500 266 B). Las correcciones de la revisión de confirmación RMC (MB-E32) sumaron 377 B (500 266 → 500 643 B, mb-integracion
// 1c754fca, medida con este guion). La base de las correcciones de la revisión de confirmación RMD (MB-E33) es 500 643 B y esa ola
// suma como mucho 1 kB.
const MURO_JS_BASE_OLA = 500643;
const MURO_OLA_MAX_CRECIMIENTO = 1024;
// El módulo del PDF del muro se reconoce por la advertencia de su informe, que solo aparece en él.
const WALL_PDF_TEXT = 'Este informe resume un cálculo de diseño preliminar';
const WALL_PDF_MARK = Buffer.from(WALL_PDF_TEXT, 'utf8');
// El módulo de los casos de muro (MB-E28) se reconoce por el título de su sección, que solo aparece en él.
const WALL_CASES_TEXT = 'Magnitudes publicadas que no se comparan';
const WALL_CASES_MARK = Buffer.from(WALL_CASES_TEXT, 'utf8');
// El banco (`/?bench=1`) se reconoce por su texto de fin de medición, que solo aparece en su módulo.
const BENCH_TEXT = 'Benchmark terminado.';
const BENCH_MARK = Buffer.from(BENCH_TEXT, 'utf8');
mkdirSync(OUT, { recursive: true });

const results = [];
let passed = 0;
let failed = 0;

/** Registra una comprobación y la escribe en la salida. */
function check(name, ok, data = {}) {
  if (ok) passed += 1;
  else failed += 1;
  results.push({ name, ok, ...data });
  console.log(ok ? 'OK  ' : 'FAIL', name, JSON.stringify(data));
}

/**
 * Abre una página en un contexto limpio (sin service worker ni caché) y registra cada respuesta: ruta, bytes crudos,
 * bytes en gzip (nivel 9) y si el cuerpo contiene el módulo del editor. `hold` (opcional) retiene la respuesta del
 * módulo del editor hasta que se libere, para ver el respaldo.
 */
async function visit(browser, { label, url, hold = false }) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('ogs.onboarding.v1', 'seen');
    } catch {
      /* sin almacenamiento: la guía de primera visita puede aparecer */
    }
  });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  const records = [];
  const pending = [];
  page.on('response', (r) => {
    pending.push(
      (async () => {
        const body = await r.body().catch(() => null);
        if (body === null) return;
        records.push({
          path: new URL(r.url()).pathname,
          type: r.request().resourceType(),
          status: r.status(),
          bytes: body.length,
          gzip: gzipSync(body, { level: 9 }).length,
          editor: body.includes(EDITOR_MARK),
          banco: body.includes(BENCH_MARK),
          muro: body.includes(WALL_MARK),
          pdfMuro: body.includes(WALL_PDF_MARK),
          casosMuro: body.includes(WALL_CASES_MARK),
        });
      })(),
    );
  });

  // La compuerta se crea antes de la ruta: si el respaldo ya se ve cuando la ruta llega a su espera, no se pierde la señal.
  let openGate = () => {};
  const gate = new Promise((resolve) => {
    openGate = resolve;
  });
  let held = false;
  if (hold) {
    await page.route(/\/assets\/[^?]*\.js(\?.*)?$/, async (route) => {
      const res = await route.fetch();
      const body = await res.body();
      if (!body.includes(EDITOR_MARK)) return route.fulfill({ response: res, body });
      held = true;
      await gate;
      return route.fulfill({ response: res, body });
    });
  } else {
    openGate();
  }

  let fallback = null;
  let fallbackInfo = null;
  try {
    // `commit`, no `domcontentloaded`: los módulos diferidos retenidos bloquean ese evento.
    await page.goto(url, { waitUntil: 'commit' });
    if (hold) {
      fallback = await page
        .waitForFunction(
          () => {
            const s = document.querySelector('[role="status"]');
            return s && /Cargando el editor/.test(s.textContent ?? '') ? s.textContent.trim() : null;
          },
          null,
          { timeout: 20000 },
        )
        .then(async (h) => {
          fallbackInfo = await h.jsonValue();
          return true;
        })
        .catch(() => false);
      openGate();
    }
    await page.waitForLoadState('load', { timeout: 60000 });
    await page.waitForLoadState('networkidle', { timeout: 60000 }).catch(() => {});
    return { page, ctx, records, pending, pageErrors, held, fallback, fallbackInfo, label };
  } catch (error) {
    openGate();
    throw error;
  }
}

/** Tabla de peticiones de una ruta: una línea INFO por respuesta y una de totales. */
function report(label, records) {
  const rows = records.map((r) => ({ ...r }));
  for (const r of rows)
    console.log('INFO', label, r.path, r.type, `bytes=${r.bytes}`, `gzip=${r.gzip}`, r.editor ? 'EDITOR' : '', r.banco ? 'BANCO' : '', r.muro ? 'MURO' : '');
  const scripts = rows.filter((r) => r.type === 'script' || r.type === 'fetch' || r.path.endsWith('.js') || r.path.endsWith('.wasm'));
  const total = rows.reduce((acc, r) => ({ bytes: acc.bytes + r.bytes, gzip: acc.gzip + r.gzip }), { bytes: 0, gzip: 0 });
  const js = rows.filter((r) => r.path.endsWith('.js')).reduce((acc, r) => acc + r.bytes, 0);
  console.log('INFO', label, `peticiones=${rows.length}`, `bytes=${total.bytes}`, `gzip=${total.gzip}`, `archivos_js_y_wasm=${scripts.length}`, `js=${js}`);
  return {
    peticiones: rows.length,
    ...total,
    js,
    editor: rows.filter((r) => r.editor).map((r) => r.path),
    banco: rows.filter((r) => r.banco).map((r) => r.path),
    muro: rows.filter((r) => r.muro).map((r) => r.path),
    wasmMuros: rows.filter((r) => r.path.includes(WALL_WASM)).map((r) => r.path),
    pdfMuro: rows.filter((r) => r.pdfMuro).map((r) => r.path),
    casosMuro: rows.filter((r) => r.casosMuro).map((r) => r.path),
    jspdf: rows.filter((r) => /jspdf/i.test(r.path)).map((r) => r.path),
    fuentes: rows.filter((r) => /\/fonts\/DejaVu/.test(r.path)).map((r) => r.path),
  };
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
const summary = { base: BASE, rutas: {} };
try {
  // 1. /?herramienta=muros: sin el módulo del editor, y la página calcula FHWA.
  const w = await visit(browser, { label: 'muros', url: WALL });
  try {
    // El armazón de muros (MB-E19): el chip de estado de la cabecera dice «Calculado» tras calcular. La tabla con T_H1 = 168,5
    // es de la vista «Resultados» (P1-U2): su comprobación vuelve con esa vista.
    await w.page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
    await w.page.waitForFunction(() => /Motor ogs-wall/.test(document.body.innerText), null, { timeout: 60000 });
    // Los ejemplos publicados están en el menú «Archivo» (como en el editor): se abre y se elige.
    await w.page.getByRole('button', { name: 'Archivo', exact: true }).click();
    await w.page.selectOption('#wall-example', 'fhwa_ejemplo_1');
    await w.page.getByRole('button', { name: 'Calcular', exact: true }).click();
    await w.page.waitForFunction(() => /^Calculado/.test(document.querySelector('[data-testid="run-status"]')?.textContent ?? ''), null, { timeout: 60000 });
    await w.page.waitForFunction(() => !document.querySelector('.gs-btn-primary')?.disabled, null, { timeout: 60000 });
    const chip = ((await w.page.locator('[data-testid="run-status"]').textContent()) ?? '').trim();
    check('muros: la página calcula FHWA (chip «Calculado»)', /^Calculado/.test(chip), { chip });
    // Las hojas globales de App.css llegan a la página de muros (MB-F0C): sin ellas, la clase .small de App.css no
    // cambia el tamaño de letra. Se mide con un elemento de sonda para no depender del estado de la página.
    const css = await w.page.evaluate(() => {
      const probe = document.createElement('p');
      probe.className = 'small';
      probe.textContent = 'sonda';
      document.body.appendChild(probe);
      const size = getComputedStyle(probe).fontSize;
      probe.remove();
      return size;
    });
    check('muros: App.css llega a la página (.small con 0,85 rem = 13.6 px)', css === '13.6px', { fontSize: css });
    // `.visually-hidden` (App.css y wall.css la definen): oculta el texto para los lectores de pantalla sin ocupar lugar.
    const hidden = await w.page.evaluate(() => {
      const probe = document.createElement('span');
      probe.className = 'visually-hidden';
      probe.textContent = 'solo lectores de pantalla';
      document.body.appendChild(probe);
      const s = getComputedStyle(probe);
      const out = { position: s.position, width: s.width, height: s.height, clip: s.clipPath, margin: s.margin };
      probe.remove();
      return out;
    });
    check(
      'muros: .visually-hidden oculta el texto (position absolute, 1 px)',
      hidden.position === 'absolute' && hidden.width === '1px' && hidden.height === '1px',
      hidden,
    );
    await Promise.all(w.pending);

    const wallRoute = report('muros', w.records);
    summary.rutas.muros = wallRoute;
    check('muros: ninguna petición (ni al calcular) es el módulo del editor', wallRoute.editor.length === 0, { editor: wallRoute.editor });
    check('muros: ninguna petición es el chunk del banco («Benchmark terminado.»)', wallRoute.banco.length === 0, {
      banco: wallRoute.banco,
    });
    check('muros: sin errores de página', w.pageErrors.length === 0, { errores: w.pageErrors.slice(0, 3) });
    // MB-E20 punto 4: la ruta de muros trae su código y su WASM, y su JS no crece más de un 10 % frente a la fase 1.
    check('muros: pide el código de muros y su WASM (ogs_wall_wasm)', wallRoute.muro.length >= 1 && wallRoute.wasmMuros.length >= 1, {
      muro: wallRoute.muro,
      wasm: wallRoute.wasmMuros,
    });
    check('muros: su JS crece como mucho un 10 % frente a la fase 1 (MB-E20 punto 4)', wallRoute.js <= MURO_JS_FASE1 * 1.1, {
      js: wallRoute.js,
      fase1: MURO_JS_FASE1,
      tope: Math.floor(MURO_JS_FASE1 * 1.1),
    });
    // MB-E25 punto 2: al abrir la ruta no se pide el módulo del PDF del muro, ni jsPDF, ni las fuentes; y el JS no crece más de 2 kB.
    check('muros: al abrir (y calcular) no se pide el módulo del PDF del muro, ni jsPDF, ni las fuentes DejaVu', wallRoute.pdfMuro.length === 0 && wallRoute.jspdf.length === 0 && wallRoute.fuentes.length === 0, {
      pdfMuro: wallRoute.pdfMuro,
      jspdf: wallRoute.jspdf,
      fuentes: wallRoute.fuentes,
    });
    check('muros: las correcciones de la revisión RMD suman como mucho 1 kB al JS de la ruta (MB-E33)', wallRoute.js <= MURO_JS_BASE_OLA + MURO_OLA_MAX_CRECIMIENTO, {
      js: wallRoute.js,
      base: MURO_JS_BASE_OLA,
      crece: wallRoute.js - MURO_JS_BASE_OLA,
      tope: MURO_JS_BASE_OLA + MURO_OLA_MAX_CRECIMIENTO,
    });
    // Al pulsar «Informe PDF» sí se piden: el módulo, jsPDF y las dos fuentes; la descarga es un PDF.
    const antes = w.records.length;
    const [descarga] = await Promise.all([w.page.waitForEvent('download', { timeout: 60000 }), w.page.locator('.ua-report-btn').click()]);
    const ruta = await descarga.path();
    const bytesPdf = ruta ? readFileSync(ruta) : Buffer.alloc(0);
    await w.page.waitForLoadState('networkidle', { timeout: 60000 }).catch(() => {});
    await Promise.all(w.pending);
    const nuevos = w.records.slice(antes);
    const alPulsar = report('muros-pdf', nuevos);
    check('muros: al pulsar «Informe PDF» se piden el módulo del PDF, jsPDF y las fuentes DejaVu', alPulsar.pdfMuro.length >= 1 && alPulsar.jspdf.length >= 1 && alPulsar.fuentes.length >= 2, {
      pdfMuro: alPulsar.pdfMuro,
      jspdf: alPulsar.jspdf,
      fuentes: alPulsar.fuentes,
    });
    check('muros: la descarga es <meta.id>-informe.pdf, empieza por %PDF y pesa menos de 1,5 MB', /-informe\.pdf$/.test(descarga.suggestedFilename()) && bytesPdf.subarray(0, 4).toString('latin1') === '%PDF' && bytesPdf.length < 1_500_000, {
      archivo: descarga.suggestedFilename(),
      bytes: bytesPdf.length,
    });
    check('muros: sin errores de página tras generar el PDF', w.pageErrors.length === 0, { errores: w.pageErrors.slice(0, 3) });
  } finally {
    await w.ctx.close();
  }

  // 2. /: el editor carga su módulo, muestra su respaldo accesible mientras tanto y arranca con su motor.
  const e = await visit(browser, { label: 'editor', url: BASE, hold: true });
  try {
    await Promise.all(e.pending);
    const editorRoute = report('editor', e.records);
    summary.rutas.editor = editorRoute;
    check('editor: pide su módulo (el que contiene «Sismo»)', editorRoute.editor.length >= 1, { editor: editorRoute.editor });
    check('editor: mientras carga, el respaldo accesible «Cargando el editor…» es role=status', e.fallback === true, {
      held: e.held,
      texto: e.fallbackInfo,
    });
    await e.page.waitForFunction(() => /ogs-core/.test(document.querySelector('[data-testid="engine-banner"]')?.textContent ?? ''), null, {
      timeout: 60000,
    });
    const banner = (await e.page.locator('[data-testid="engine-banner"]').textContent())?.trim() ?? '';
    check('editor: el motor del editor es ogs-core', /ogs-core/.test(banner), { banner });
    check('editor: tampoco pide el chunk del banco', editorRoute.banco.length === 0, { banco: editorRoute.banco });
    // MB-E20 punto 4: con un talud activo no se descarga el código ni el WASM de muros.
    check('editor: no pide el código de muros («Motor ogs-wall»)', editorRoute.muro.length === 0, { muro: editorRoute.muro });
    check('editor: no pide el WASM de muros (ogs_wall_wasm)', editorRoute.wasmMuros.length === 0, { wasm: editorRoute.wasmMuros });
    check('editor: sin errores de página', e.pageErrors.length === 0, { errores: e.pageErrors.slice(0, 3) });

    // MB-E28: los casos de muro. Abrir «Casos de verificación» con «Taludes» no pide el módulo de los casos de muro, el código de
    // muros ni su WASM. Elegir «Muros» pide el módulo de los casos y el WASM (import() al elegir), y no la página de muros.
    const antesCasos = e.records.length;
    await e.page.getByRole('tab', { name: 'Casos de verificación', exact: true }).click();
    await e.page.getByRole('radio', { name: 'Taludes', exact: true }).waitFor({ state: 'visible', timeout: 60000 });
    await e.page.waitForLoadState('networkidle', { timeout: 60000 }).catch(() => {});
    await Promise.all(e.pending);
    const casosTaludes = report('editor-casos-taludes', e.records.slice(antesCasos));
    check('casos con «Taludes»: no se pide el módulo de los casos de muro, el código de muros ni su WASM', casosTaludes.casosMuro.length === 0 && casosTaludes.muro.length === 0 && casosTaludes.wasmMuros.length === 0, {
      casosMuro: casosTaludes.casosMuro,
      muro: casosTaludes.muro,
      wasm: casosTaludes.wasmMuros,
    });
    const antesMuros = e.records.length;
    await e.page.getByRole('radio', { name: 'Muros', exact: true }).check();
    await e.page.waitForFunction(() => /Motor de muros listo/.test(document.querySelector('[data-testid="wall-cases-engine"]')?.textContent ?? ''), null, { timeout: 60000 });
    await e.page.waitForLoadState('networkidle', { timeout: 60000 }).catch(() => {});
    await Promise.all(e.pending);
    const casosMuros = report('editor-casos-muros', e.records.slice(antesMuros));
    check('casos con «Muros»: al elegirlo se pide el módulo de los casos y el WASM de muros (ogs_wall_wasm)', casosMuros.casosMuro.length >= 1 && casosMuros.wasmMuros.length >= 1, {
      casosMuro: casosMuros.casosMuro,
      wasm: casosMuros.wasmMuros,
    });
    check('casos con «Muros»: no se pide la página de muros (WallApp, «Motor ogs-wall») ni el módulo del PDF del muro', casosMuros.muro.length === 0 && casosMuros.pdfMuro.length === 0, {
      muro: casosMuros.muro,
      pdfMuro: casosMuros.pdfMuro,
    });
    check('casos con «Muros»: sin errores de página', e.pageErrors.length === 0, { errores: e.pageErrors.slice(0, 3) });
  } finally {
    await e.ctx.close();
  }
} catch (error) {
  check('el recorrido termina sin excepciones', false, { error: String(error?.message ?? error).slice(0, 300) });
} finally {
  await browser.close();
}

summary.ok = passed;
summary.fail = failed;
summary.pasos = results;
mkdirSync(OUT, { recursive: true });
writeFileSync(path.join(OUT, 'carga_diferida.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(`RESUMEN OK=${passed} FAIL=${failed}`);
process.exit(failed === 0 ? 0 : 1);
