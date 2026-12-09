// Guion e2e del diálogo «Revisar la estabilidad global» del muro continuo anclado 0.3 (MB3-E-T3, MB3-E9 E-6): el puente al talud 0.10 con el motor de taludes en un
// worker PROPIO del diálogo.
//
// Recorrido (Chrome headless con playwright-core):
//   1. FHWA 0.3: «Calcular», «Archivo ▸ Revisar la estabilidad global…» abre el diálogo con sus opciones por omisión (empotramiento del documento, «calcular el requerido»
//      con FS 1,3, «dado» y «no drenada» deshabilitados); un worker nuevo al abrir. «Calcular el cortante requerido»: el progreso sale con role="status"
//      («evaluación N · fase 1/2 · F = … kN/m · FS = …») y termina en `ok` con el cortante, el FS ≥ 1,3, las evaluaciones por fase y el tiempo. MEDIDA: el tiempo
//      del cálculo y las evaluaciones por fase (línea `MEDIDA`); con más de 60 s el guion lo marca FAIL (hay que detenerse e informar antes de fijar los textos de espera).
//   2. Cancelar a mitad: «Cancelar» detiene el cálculo y deja el diálogo abierto («Cálculo cancelado.»); el análisis del muro (chip, HUD y Resultados) sigue igual; el
//      worker propio se terminó y se recreó (el diálogo es el único que crea workers en esta página); se puede calcular de nuevo. Cerrar con un cálculo en curso (Esc) lo
//      cancela y libera el worker: no queda ninguno vivo.
//      MB3-E13 H-B7: el foco no cae en <body> (pasa a «Cancelar» mientras corre, al resultado al terminar y a «Calcular» si se cancela).
//   3. Calcular de nuevo, «Abrir el talud»: el editor de taludes con `<slug>-estabilidad-global.ogs.json`, «Calcular» da el FS de los tres métodos ≥ 1,29 (el cortante
//      requerido da 1,3) y sin el bloque «Revisión del muro».
//   4. Un documento con una fila no factible: «Revisar la estabilidad global…» queda deshabilitado con su `title`.
//   5. Un caso `unreachable` (tres estratos con napa y el muro hasta el sello, FS objetivo 1,5; el FS se estanca bajo el objetivo): el FS máximo, las notas, sin «Abrir el talud».
//   6. El caso de 3 filas con napa (`wall/anchored/fixtures/tres_filas_napa_basal.ogw.json`): el cortante dado del documento («Preparar el talud» no usa el motor), la
//      resistencia no drenada habilitada y, MEDIDA, el cortante requerido (tiempo y evaluaciones por fase).
//   7. En claro y oscuro, a 1440 y a 390: el diálogo en reposo y con un resultado, sin desborde horizontal, sin «_» visibles fuera de `<code>`, con axe sin violaciones
//      serias ni críticas; sin errores de consola ni de página.
//
// Uso: OGS_URL=http://127.0.0.1:5213/ OGS_Q=<carpeta con playwright-core y axe-core> node docs/mb/e2e/puente03.mjs
// Variables: OGS_URL (por omisión http://127.0.0.1:5195/), OGS_Q (por omisión $TMPDIR/mb-e2e/Q), OGS_CHROME (por omisión /usr/bin/google-chrome-stable), OUT (por omisión
// $TMPDIR/puente03: escribe `puente03.json`, con las medidas, y las capturas), OGS_LIMITE_S (segundos del tope de la medida, 60 por omisión).
// Salida: una línea OK/FAIL por comprobación, las líneas MEDIDA y un RESUMEN. Código 0 si no hay FAIL.

import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = process.env.TMPDIR ?? os.tmpdir();
const Q = process.env.OGS_Q ?? path.join(TMP, 'mb-e2e', 'Q');
const requireQ = createRequire(path.join(Q, 'x.js'));
const { chromium } = requireQ('playwright-core');
const AXE = process.env.OGS_AXE ?? requireQ.resolve('axe-core/axe.min.js');
const BASE = process.env.OGS_URL ?? 'http://127.0.0.1:5195/';
const OUT = process.env.OUT ?? path.join(TMP, 'puente03');
const CHROME = process.env.OGS_CHROME ?? '/usr/bin/google-chrome-stable';
const LIMITE_S = Number(process.env.OGS_LIMITE_S ?? 60);
const WALL = new URL('?herramienta=muros', BASE).toString();
mkdirSync(OUT, { recursive: true });

const doc = (rel) => readFileSync(new URL(rel, import.meta.url));
const FHWA = doc('../../../crates/ogs-wall/tests/data/mb3a_fhwa_ejemplo_1.ogw.json');
const TRES = doc('../../../apps/web/src/wall/anchored/fixtures/tres_filas_napa_basal.ogw.json');
const NO_FACTIBLE = doc('./fixtures/puente03_no_factible.ogw.json');
const INALCANZABLE = doc('./fixtures/puente03_inalcanzable.ogw.json');
const NO_FACTIBLE_TITLE = 'El muro no es factible: corríjalo antes de revisar su estabilidad global';
const ITEM = /Revisar la estabilidad global/;

const results = [];
const medidas = {};
let failed = 0;
function check(name, ok, data = {}) {
  if (!ok) failed += 1;
  results.push({ name, ok, ...data });
  console.log(ok ? 'OK  ' : 'FAIL', name, JSON.stringify(data));
}

const errors = [];
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });

/**
 * Una página de muros en un contexto limpio. Cuenta los workers: en la página de muros solo el diálogo del puente crea uno (el motor de muros corre en el hilo
 * principal), así que `window.__workers` dice qué hizo el diálogo con el suyo.
 */
async function open({ theme = 'dark', w = 1440, h = 900 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addInitScript((t) => {
    try {
      localStorage.setItem('ogs.onboarding.v1', 'seen');
      localStorage.setItem('ogs.theme.v1', t);
    } catch {
      /* sin almacenamiento */
    }
    const Native = window.Worker;
    const log = { created: 0, terminated: 0, live: new Set() };
    window.__workers = log;
    window.Worker = class extends Native {
      constructor(...args) {
        super(...args);
        log.created += 1;
        log.live.add(this);
      }
      terminate() {
        if (log.live.delete(this)) log.terminated += 1;
        super.terminate();
      }
    };
  }, theme);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  await page.goto(WALL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
  await page.waitForFunction(() => /Motor ogs-wall \d/.test(document.body.innerText), null, { timeout: 60000 });
  return { ctx, page };
}

const workers = (page) => page.evaluate(() => ({ created: window.__workers.created, terminated: window.__workers.terminated, live: window.__workers.live.size }));
const chip = (page) => page.locator('[data-testid="run-status"]').textContent().then((t) => (t ?? '').trim());
/** El HUD del Lienzo, o `''` si no hay (T2 lo pinta con el informe; sin él, el chip y los Resultados bastan). */
const hud = async (page) => ((await page.locator('[data-testid="result-summary"]').count()) > 0 ? ((await page.locator('[data-testid="result-summary"]').first().textContent()) ?? '').replace(/\s+/g, ' ').trim() : '');
/** El texto del panel de la vista «Resultados» (ya activa). */
const resultados = (page) => page.locator('.ua-main .ua-view:not([hidden])').first().innerText().then((t) => t.replace(/\s+/g, ' ').trim());
const archivo = (page) => page.getByRole('button', { name: 'Archivo', exact: true }).click();
const T = (page, id) => page.locator(`[data-testid="${id}"]`);
const dialogo = (page) => page.locator('dialog[open]');
const sinDesborde = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const cabe = (page) =>
  page.evaluate(() => {
    const r = document.querySelector('dialog[open]')?.getBoundingClientRect();
    return r ? r.left >= 0 && r.right <= window.innerWidth + 1 && r.top >= 0 : false;
  });

/** Abre un documento por «Archivo ▸ Abrir», lo calcula y espera el chip «Calculado». */
async function abrirYCalcular(page, name, buffer) {
  await page.setInputFiles('[data-testid="file-open"]', { name, mimeType: 'application/json', buffer });
  await page.waitForFunction((n) => document.body.innerText.includes(`Documento abierto: ${n}`), name, { timeout: 60000 });
  await page.waitForFunction(() => document.querySelectorAll('#ua-side [id^="wa-tab-"]').length > 0 && !/Cargando el muro continuo anclado/.test(document.body.innerText), null, { timeout: 60000 });
  await page.getByRole('button', { name: 'Calcular', exact: true }).click();
  await page.waitForFunction(() => /^Calculado/.test(document.querySelector('[data-testid="run-status"]')?.textContent ?? ''), null, { timeout: 60000 });
}

/** «Archivo ▸ Revisar la estabilidad global…» y espera al diálogo del 0.3. */
async function abrirPuente(page) {
  await archivo(page);
  await page.getByRole('button', { name: ITEM }).click();
  await T(page, 'bridge-dialog-03').waitFor({ state: 'visible', timeout: 30000 });
  await page.waitForTimeout(150);
}

/** El estado del ítem del menú (con el menú abierto y vuelto a cerrar). */
async function estadoDelItem(page) {
  await archivo(page);
  const item = page.getByRole('button', { name: ITEM });
  const out = { deshabilitado: await item.isDisabled(), title: await item.getAttribute('title') };
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  return out;
}

/** A quién tiene el foco: su `data-testid` (o la etiqueta si no lo tiene; «BODY» es que se perdió). */
const foco = (page) => page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName ?? '');

const filas = (page) =>
  T(page, 'bridge03-result').evaluate((el) => Object.fromEntries([...el.querySelectorAll('dl > div')].map((d) => [d.querySelector('dt').textContent.trim(), d.querySelector('dd').textContent.trim()])));

/**
 * Pulsa «Calcular el cortante requerido» y espera al resultado: devuelve el tiempo de reloj de pared, las muestras del progreso y el resultado. `onProgress` (opcional)
 * se llama con cada texto nuevo del estado mientras corre.
 */
async function calcularRequerido(page, { limiteMs = 240000, onProgress } = {}) {
  const t0 = Date.now();
  await T(page, 'bridge03-calculate').click();
  const muestras = [];
  const focoDurante = [];
  let ultimo = '';
  while (Date.now() - t0 < limiteMs) {
    const texto = ((await T(page, 'bridge03-status').textContent()) ?? '').trim();
    if (texto !== ultimo) {
      ultimo = texto;
      muestras.push(texto);
      if (PROGRESO.test(texto)) focoDurante.push(await foco(page));
      await onProgress?.(texto);
    }
    if ((await T(page, 'bridge03-result').count()) > 0 || (await T(page, 'bridge03-error').count()) > 0) break;
    await page.waitForTimeout(100);
  }
  const segundos = (Date.now() - t0) / 1000;
  const terminado = (await T(page, 'bridge03-result').count()) > 0;
  const focoFinal = await foco(page);
  return { segundos, muestras, focoDurante, focoFinal, terminado, filas: terminado ? await filas(page) : null, estado: terminado ? await T(page, 'bridge03-result').getAttribute('data-kind') : null };
}

const PROGRESO = /^evaluación \d+ · fase [12]\/2 · F = \d+(,\d+)? kN\/m · FS = \d,\d\d$/;
const num = (s) => Number(String(s).replace(',', '.').replace(/[^\d.]/g, ''));

/** Los «_» en el texto visible del diálogo, sin `<code>`, `<pre>` ni `<textarea>`. */
const guionesBajos = (page) =>
  page.evaluate(() => {
    const hits = [];
    const walker = document.createTreeWalker(document.querySelector('dialog[open]'), NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.nodeValue.includes('_')) continue;
      const el = n.parentElement;
      if (!el || el.closest('code, pre, textarea') || el.getClientRects().length === 0) continue;
      hits.push(n.nodeValue.trim().slice(0, 100));
    }
    return hits;
  });

/** Axe (wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa): violaciones serias o críticas del documento actual. */
async function axeSerious(page) {
  if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ content: readFileSync(AXE, 'utf8') });
  return page.evaluate(async () => {
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] });
    return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id} (${v.impact}, ${v.nodes.length})`);
  });
}

try {
  // ── 1. FHWA 0.3: opciones por omisión, progreso y MEDIDA ───────────────────────────────────────────────────────────────
  {
    const { ctx, page } = await open();
    try {
      await abrirYCalcular(page, 'mb3a-fhwa-ejemplo-1.ogw.json', FHWA);
      const chipAntes = await chip(page);
      const hudAntes = await hud(page);
      await page.locator('#wa-view-results').click();
      const resultadosAntes = await resultados(page);
      await page.locator('#wa-view-canvas').click();
      check('FHWA 0.3: «Revisar la estabilidad global…» queda habilitado con las filas factibles', !(await estadoDelItem(page)).deshabilitado, {});
      check('antes de abrir el diálogo no hay ningún worker', (await workers(page)).created === 0, await workers(page));
      await abrirPuente(page);
      check('el diálogo se llama «Revisar la estabilidad global» y es el del 0.3 (no el del 0.9)', /Revisar la estabilidad global/.test(await dialogo(page).locator('h2').innerText()) && (await page.locator('[data-testid="bridge-dialog"]').count()) === 0, {});
      const w = await workers(page);
      check('al abrirse crea su propio worker (uno) y está vivo', w.created === 1 && w.live === 1, w);
      check('opciones por omisión: empotramiento 0 (el del documento), «calcular el requerido» con FS 1,3, drenada', (await T(page, 'bridge03-embedment').inputValue()) === '0' && (await T(page, 'bridge03-shear-required').isChecked()) && (await T(page, 'bridge03-fs-target').inputValue()) === '1,3' && (await T(page, 'bridge03-strength-drained').isChecked()), {});
      check('«dado» y «no drenada» deshabilitados con su razón (el documento no trae cortante dado ni resistencia no drenada)', (await T(page, 'bridge03-shear-given').isDisabled()) && (await T(page, 'bridge03-strength-undrained').isDisabled()) && /no trae la capacidad de corte/.test(await dialogo(page).innerText()) && /Ningún estrato tiene resistencia no drenada/.test(await dialogo(page).innerText()), {});
      const status = T(page, 'bridge03-status');
      check('el progreso va en un elemento con role="status"', (await status.getAttribute('role')) === 'status', {});

      const r = await calcularRequerido(page);
      const fs = num(r.filas?.['FS con ese cortante']);
      check('el cálculo termina en `ok` con el cortante y el FS ≥ 1,3', r.terminado && r.estado === 'ok' && fs >= 1.3 && fs < 1.4 && /kN\/m$/.test(r.filas['Cortante requerido']), { segundos: r.segundos, filas: r.filas });
      // MB3-E13 H-B7: el foco no cae en <body> durante el cálculo (pasa a «Cancelar») y, al terminar, va al resultado.
      check('H-B7: durante el cálculo el foco está en «Cancelar» (nunca en <body>)', r.focoDurante.length >= 3 && r.focoDurante.every((f) => f === 'bridge03-cancel'), { focos: r.focoDurante });
      check('H-B7: al terminar, el foco va al resultado', r.focoFinal === 'bridge03-result', { foco: r.focoFinal });
      const progreso = r.muestras.filter((m) => PROGRESO.test(m));
      const numeros = progreso.map((m) => Number(/^evaluación (\d+)/.exec(m)[1]));
      // el aviso llega al terminar cada evaluación: el de la fase 2 (una sola corrida de los tres métodos) se ve solo un instante antes del resultado
      check('el progreso dice «evaluación N · fase 1/2 · F = … kN/m · FS = …», una vez por evaluación, en orden creciente', progreso.length >= 3 && progreso.every((m) => /fase [12]\/2/.test(m)) && numeros.every((n, i) => i === 0 || n > numeros[i - 1]), { muestras: r.muestras.slice(0, 4), n: progreso.length });
      check('el resultado cuenta las evaluaciones de las dos fases (una sola de los tres métodos en la fase 2)', /^\d+ \(fase 1: \d+ · fase 2: [1-9]\d*\)$/.test(r.filas['Evaluaciones']) && numeros.at(-1) >= 9, { evaluaciones: r.filas['Evaluaciones'], ultima: numeros.at(-1) });
      check('terminado: «Cálculo terminado.», las notas del puente y «Abrir el talud»', (await status.innerText()).trim() === 'Cálculo terminado.' && (await T(page, 'bridge03-notes').innerText()).includes('no es una capacidad dada del muro') && (await T(page, 'bridge03-open').isVisible()), {});
      const evals = r.filas['Evaluaciones'];
      const motor = num(r.filas['Tiempo']);
      medidas.fhwa = { segundos_pared: Number(r.segundos.toFixed(1)), segundos_motor: motor, evaluaciones: evals, cortante: r.filas['Cortante requerido'], fs: r.filas['FS con ese cortante'] };
      console.log(`MEDIDA FHWA 0.3: ${r.segundos.toFixed(1)} s de reloj (el puente cuenta ${motor} s) · evaluaciones ${evals} · cortante ${r.filas['Cortante requerido']} · FS ${r.filas['FS con ese cortante']}`);
      check(`MEDIDA FHWA 0.3: el cortante requerido tarda ≤ ${LIMITE_S} s`, r.segundos <= LIMITE_S, medidas.fhwa);
      await page.screenshot({ path: path.join(OUT, 'resultado-fhwa-oscuro-1440.png') });

      // ── 2. Cancelar a mitad ────────────────────────────────────────────────────────────────────────────────────────────
      // (calcular de nuevo con el diálogo abierto, cancelar tras la segunda evaluación)
      const antes = await workers(page);
      await T(page, 'bridge03-calculate').click();
      await page.waitForFunction(() => /^evaluación [2-9]/.test(document.querySelector('[data-testid="bridge03-status"]')?.textContent ?? ''), null, { timeout: 120000 });
      check('mientras corre: «Calcular» deshabilitado, el campo de empotramiento también, y «Cancelar» detiene el cálculo (su title lo dice)', (await T(page, 'bridge03-calculate').isDisabled()) && (await T(page, 'bridge03-embedment').isDisabled()) && /Detiene el cálculo/.test((await T(page, 'bridge03-cancel').getAttribute('title')) ?? ''), {});
      await T(page, 'bridge03-cancel').click();
      await page.waitForFunction(() => document.querySelector('[data-testid="bridge03-status"]')?.textContent === 'Cálculo cancelado.', null, { timeout: 60000 });
      const despues = await workers(page);
      check('H-B7: tras cancelar, el foco vuelve a «Calcular»', (await foco(page)) === 'bridge03-calculate', { foco: await foco(page) });
      check('«Cancelar» a mitad: el diálogo sigue abierto, dice «Cálculo cancelado.» y se puede calcular de nuevo', (await dialogo(page).count()) === 1 && (await T(page, 'bridge03-calculate').isEnabled()), {});
      check('«Cancelar» terminó el worker propio y creó otro (uno vivo)', despues.terminated === antes.terminated + 1 && despues.created === antes.created + 1 && despues.live === 1, { antes, despues });
      await T(page, 'bridge03-cancel').click(); // en reposo, «Cancelar» cierra
      await page.waitForFunction(() => document.querySelector('dialog[open]') === null, null, { timeout: 10000 });
      const cerrado = await workers(page);
      check('cerrar el diálogo libera el worker: ninguno vivo', cerrado.live === 0, cerrado);
      await page.locator('#wa-view-results').click();
      check('el editor conserva su análisis: el mismo chip y el mismo HUD, y los Resultados siguen igual', (await chip(page)) === chipAntes && (await hud(page)) === hudAntes && resultadosAntes.length > 0 && (await resultados(page)) === resultadosAntes, { chip: await chip(page), caracteres: resultadosAntes.length });
      await page.locator('#wa-view-canvas').click();

      // cerrar con un cálculo en curso (Esc) lo cancela y libera el worker
      await abrirPuente(page);
      await T(page, 'bridge03-calculate').click();
      await page.waitForFunction(() => /^evaluación/.test(document.querySelector('[data-testid="bridge03-status"]')?.textContent ?? ''), null, { timeout: 120000 });
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => document.querySelector('dialog[open]') === null, null, { timeout: 10000 });
      await page.waitForTimeout(300);
      const trasEsc = await workers(page);
      check('cerrar con un cálculo en curso (Esc) lo cancela y libera el worker: ninguno vivo, y el análisis del muro sigue', trasEsc.live === 0 && (await chip(page)) === chipAntes, trasEsc);

      // ── 3. Calcular de nuevo, abrir el talud y Calcular en el editor de taludes ─────────────────────────────────────────
      await abrirPuente(page);
      const r2 = await calcularRequerido(page);
      check('calcular de nuevo da el mismo cortante requerido', r2.terminado && r2.filas['Cortante requerido'] === r.filas['Cortante requerido'], { antes: r.filas['Cortante requerido'], ahora: r2.filas?.['Cortante requerido'] });
      await T(page, 'bridge03-open').click();
      await page.waitForSelector('[data-testid="editor-app"]', { timeout: 60000 });
      const nombre = await page.evaluate(() => document.body.innerText.includes('mb3a-fhwa-ejemplo-1-estabilidad-global.ogs.json'));
      check('«Abrir el talud» abre el editor de taludes con el archivo mb3a-fhwa-ejemplo-1-estabilidad-global.ogs.json', nombre, { url: page.url() });
      await page.getByRole('button', { name: 'Calcular', exact: true }).click();
      await page.waitForFunction(
        () => {
          const s = document.querySelector('[data-testid="result-summary"]')?.dataset.state;
          return (s === 'current' || s === 'error') && document.querySelector('[data-testid="calc-progress"]') === null;
        },
        null,
        { timeout: 180000 },
      );
      const estado = await page.locator('[data-testid="result-summary"]').getAttribute('data-state');
      const fsTabla = await page.evaluate(() =>
        [...document.querySelectorAll('[data-testid="results-panel"] table tbody tr')]
          .map((tr) => [...tr.children].map((c) => c.textContent.trim()))
          .filter((cells) => cells.includes('Convergió'))
          .map((cells) => Number(cells.find((c) => /^\d+,\d+$/.test(c)).replace(',', '.'))),
      );
      check('«Calcular» en el editor de taludes: resultado vigente y el FS de los tres métodos ≥ 1,29 (el cortante requerido da 1,3)', estado === 'current' && fsTabla.length === 3 && Math.min(...fsTabla) >= 1.29, { estado, fsTabla });
      check('el talud abierto no lleva el bloque «Revisión del muro» (no hay origen)', (await page.locator('[data-testid="wall-review"]').count()) === 0, {});
    } finally {
      await ctx.close();
    }
  }

  // ── 4. Una fila no factible: el ítem queda deshabilitado con su title ───────────────────────────────────────────────────
  {
    const { ctx, page } = await open();
    try {
      await abrirYCalcular(page, 'puente03-no-factible.ogw.json', NO_FACTIBLE);
      const item = await estadoDelItem(page);
      check('una fila no factible: «Revisar la estabilidad global…» deshabilitado con su title', item.deshabilitado && item.title === NO_FACTIBLE_TITLE, item);
    } finally {
      await ctx.close();
    }
  }

  // ── 5. unreachable ────────────────────────────────────────────────────────────────────────────────────────────────────────
  {
    const { ctx, page } = await open();
    try {
      await abrirYCalcular(page, 'puente03-inalcanzable.ogw.json', INALCANZABLE);
      await abrirPuente(page);
      await T(page, 'bridge03-fs-target').fill('1,5');
      const r = await calcularRequerido(page, { limiteMs: 480000 });
      medidas.inalcanzable = { segundos_pared: Number(r.segundos.toFixed(1)), evaluaciones: r.filas?.['Evaluaciones'], fs_max: r.filas?.['FS máximo'] };
      console.log(`MEDIDA unreachable (3 estratos con napa, FS objetivo 1,5): ${r.segundos.toFixed(1)} s · evaluaciones ${r.filas?.['Evaluaciones']} · FS máximo ${r.filas?.['FS máximo']}`);
      check('unreachable: el resultado dice «FS máximo» por debajo del objetivo, con la nota «Ningún cortante basta»', r.terminado && r.estado === 'unreachable' && num(r.filas['FS máximo']) < 1.5 && /Ningún cortante basta/.test(await T(page, 'bridge03-notes').innerText()), { filas: r.filas });
      check('unreachable: no ofrece «Abrir el talud» y el estado dice «Ningún cortante basta.»', (await T(page, 'bridge03-open').count()) === 0 && (await T(page, 'bridge03-status').innerText()).trim() === 'Ningún cortante basta.', {});
      check('unreachable: no queda ningún worker vivo tras cerrar', await (async () => {
        await T(page, 'bridge03-cancel').click();
        await page.waitForFunction(() => document.querySelector('dialog[open]') === null);
        return (await workers(page)).live === 0;
      })(), await workers(page));
    } finally {
      await ctx.close();
    }
  }

  // ── 6. 3 filas con napa: cortante dado, resistencia no drenada y MEDIDA del requerido ───────────────────────────────────
  {
    const { ctx, page } = await open();
    try {
      await abrirYCalcular(page, 'tres-filas-napa-basal.ogw.json', TRES);
      await abrirPuente(page);
      check('3 filas: el empotramiento del documento (3), el cortante dado (150 kN/m) elegido y «no drenada» disponible', (await T(page, 'bridge03-embedment').inputValue()) === '3' && (await T(page, 'bridge03-shear-given').isChecked()) && /150 kN\/m/.test(await dialogo(page).innerText()) && (await T(page, 'bridge03-strength-undrained').isEnabled()), {});
      const w0 = await workers(page);
      await T(page, 'bridge03-calculate').click();
      await T(page, 'bridge03-result').waitFor({ state: 'visible', timeout: 30000 });
      check('con el cortante dado («Preparar el talud») no se usa el motor y el resultado trae «Cortante dado»', (await filas(page))['Cortante dado'] === '150 kN/m' && (await workers(page)).terminated === w0.terminated && (await T(page, 'bridge03-open').isVisible()), await filas(page));
      // no drenada
      await T(page, 'bridge03-strength-undrained').check();
      check('cambiar una opción retira el resultado (el talud que se abre es el que se ve)', (await T(page, 'bridge03-result').count()) === 0 && (await T(page, 'bridge03-open').count()) === 0, {});
      await T(page, 'bridge03-shear-required').check();
      await T(page, 'bridge03-strength-drained').check();
      const r = await calcularRequerido(page, { limiteMs: 480000 });
      const fs = num(r.filas?.['FS con ese cortante']);
      medidas.tres_filas = { segundos_pared: Number(r.segundos.toFixed(1)), segundos_motor: num(r.filas?.['Tiempo']), evaluaciones: r.filas?.['Evaluaciones'], cortante: r.filas?.['Cortante requerido'], fs: r.filas?.['FS con ese cortante'], estado: r.estado };
      console.log(`MEDIDA 3 filas con napa (empotramiento 3 m, drenada): ${r.segundos.toFixed(1)} s de reloj (el puente cuenta ${medidas.tres_filas.segundos_motor} s) · evaluaciones ${r.filas?.['Evaluaciones']} · cortante ${r.filas?.['Cortante requerido']} · FS ${r.filas?.['FS con ese cortante']} · ${r.estado}`);
      check('3 filas: el cortante requerido termina en `ok` (o `already_met`) con el FS ≥ 1,3', r.terminado && ['ok', 'already_met'].includes(r.estado) && fs >= 1.3, medidas.tres_filas);
      check(`MEDIDA 3 filas con napa: el cortante requerido tarda ≤ ${LIMITE_S} s`, r.segundos <= LIMITE_S, medidas.tres_filas);
      await page.screenshot({ path: path.join(OUT, 'resultado-tres-filas-oscuro-1440.png') });
    } finally {
      await ctx.close();
    }
  }

  // ── 7. Temas y anchos: el diálogo en reposo y con un resultado ─────────────────────────────────────────────────────────
  for (const theme of ['dark', 'light']) {
    for (const w of [1440, 390]) {
      const tag = `${theme === 'dark' ? 'oscuro' : 'claro'} ${w}`;
      const { ctx, page } = await open({ theme, w, h: w === 390 ? 844 : 900 });
      try {
        await abrirYCalcular(page, 'tres-filas-napa-basal.ogw.json', TRES);
        await abrirPuente(page);
        const shot = (n) => page.screenshot({ path: path.join(OUT, `${n}-${theme === 'dark' ? 'oscuro' : 'claro'}-${w}.png`) });
        await shot('dialogo');
        check(`${tag}: el diálogo en reposo cabe en la ventana y la página no se desborda`, (await cabe(page)) && (await sinDesborde(page)), {});
        check(`${tag}: axe sin violaciones serias ni críticas con el diálogo en reposo`, (await axeSerious(page)).length === 0, { violaciones: await axeSerious(page) });
        await T(page, 'bridge03-calculate').click();
        await T(page, 'bridge03-result').waitFor({ state: 'visible', timeout: 30000 });
        await page.waitForTimeout(100);
        await shot('resultado');
        check(`${tag}: con un resultado, el diálogo cabe, la página no se desborda y no hay «_» visibles`, (await cabe(page)) && (await sinDesborde(page)) && (await guionesBajos(page)).length === 0, { guiones: await guionesBajos(page) });
        check(`${tag}: axe sin violaciones serias ni críticas con el resultado`, (await axeSerious(page)).length === 0, { violaciones: await axeSerious(page) });
        // un campo inválido: el error asociado
        await T(page, 'bridge03-embedment').fill('abc');
        await T(page, 'bridge03-calculate').click();
        const descr = await T(page, 'bridge03-embedment').getAttribute('aria-describedby');
        const ids = (descr ?? '').split(' ').filter(Boolean);
        const asociado = await page.evaluate((list) => list.map((i) => document.getElementById(i)?.textContent ?? ''), ids);
        check(`${tag}: el error del empotramiento está asociado con aria-describedby y aria-invalid`, asociado.some((t) => /mayor o igual que 0 m/.test(t)) && (await T(page, 'bridge03-embedment').getAttribute('aria-invalid')) === 'true', { asociado });
        check(`${tag}: axe sin violaciones con el error del campo`, (await axeSerious(page)).length === 0, { violaciones: await axeSerious(page) });
        // foco: el diálogo atrapa el foco y Esc lo cierra devolviéndolo al menú
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => document.querySelector('dialog[open]') === null, null, { timeout: 10000 });
        check(`${tag}: Esc cierra el diálogo y no queda ningún worker vivo`, (await workers(page)).live === 0, await workers(page));
      } finally {
        await ctx.close();
      }
    }
  }

  check('sin errores de consola ni de página en todo el recorrido', errors.length === 0, { errores: errors.slice(0, 3) });
} catch (error) {
  check('el recorrido termina sin excepciones', false, { error: String(error?.stack ?? error).slice(0, 600) });
} finally {
  await browser.close();
}
writeFileSync(path.join(OUT, 'puente03.json'), JSON.stringify({ medidas, results }, null, 2));
console.log(`RESUMEN OK=${results.filter((r) => r.ok).length} FAIL=${failed}`);
process.exit(failed === 0 ? 0 : 1);
