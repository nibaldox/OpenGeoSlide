// Guion e2e de los datos del puente muro → talud (MB-E31.1, .7 y .8; modelo A fase 3, P3-R2). En el menú «Archivo» del muro,
// «Revisar la estabilidad global…» abre el diálogo con la tabla de mapeo; este guion comprueba, por la interfaz y con el
// motor real, lo que corrige la revisión RMA:
//   - el selector «k_h para la revisión» (S2, barrido de 0 a 0,70 con k_h,lím = 0,641): ofrece «Estático (k_h = 0)» y cada valor con
//     solución (de 0,05 a 0,60), no ofrece 0,65 ni 0,70 y la fila los nombra; por omisión elige el mayor con solución (0,60); al elegir
//     0,15 o el estático la fila lo dice y el talud creado da el FS del motor (Bishop 1,702 con 0,15 y 2,205 estático, ±1 %; con 0,60,
//     0,873);
//   - las pilas del berlinés (FHWA, ej. 1): la franja rígida va de la coronación al fondo, las pilas bajo el fondo no se cuentan y
//     la fila lo dice; el talud creado da Bishop 1,563, Spencer 1,575 y Morgenstern-Price 1,583 (±1 %; el berlinés conserva el dominio
//     anterior, MB-E32.7) en lugar de 2,027 / 2,047 / 2,054;
//   - el agua de la tablestaca (Das): el mismo nivel a ambos lados, y Bishop 2,995 (±1 %; con el dominio anterior a MB-E32.7 daba 3,186) en lugar de 2,162;
//   - MB-E31.9 (P3-RI): el talud creado desde FHWA, sin editar, y «Diseñar un muro desde este talud…»: la fila «Bloquea» con «Este talud se
//     creó desde un muro: abra el muro original en lugar de crear otro.» y «Crear el muro» deshabilitado;
//   - las filas «Bloquea» por los límites del documento: FHWA con H = 13 m trae un bulbo de 16,50 m sobre el máximo de 12 m. Si el ítem
//     del menú ya está deshabilitado por un muro no factible (P3-R1, «El muro no es factible…»), basta con comprobar ese motivo;
//   - la dirección del talud en el diálogo (MB-E31.10);
//   - MB-E32 (P3-S2): sismo solo vertical (kh = [0] con kv = ±0,08: «Solo vertical», nunca «Sin sismo», y el talud lleva kh = 0 y el kv
//     invertido), dominio con empotramiento (m8_sheet_d1_5 y das_std ya no bloquean por dominio corto: Bishop 4,424 y 4,383 bajo la
//     punta), tabla 6 de FHWA (m8_table6 crea el talud), muros no factibles (el ítem sigue deshabilitado) y HUD del voladizo con el
//     mismo mínimo que el chip (chip_A y chip_C: el deslizamiento sin pasivo);
//   - MB-E33 (P3-T1), puente talud → muro: la resistencia residual del talud (strength_state «residual»: el muro recibe φ′ = 10° y la fila
//     y el aviso dicen cuál era la de pico), la anisotropía y las juntas (filas «No se traslada» y aviso sin «No falta ningún dato»);
//   - sin desborde horizontal a 390 y a 1440, axe sin violaciones serias ni críticas con el diálogo abierto, ningún «_» visible
//     y sin errores de consola ni de página.
//
// Chrome headless con playwright-core (la carpeta OGS_Q lo tiene instalado, con axe-core).
// Uso: OGS_URL=http://127.0.0.1:5236/ OGS_Q=<carpeta con playwright-core y axe-core> node docs/mb/e2e/muro_talud_datos.mjs
// Variables: OGS_URL (por omisión http://127.0.0.1:5195/), OGS_Q (por omisión $TMPDIR/mb-e2e/Q), OGS_CHROME (Chrome; por
// omisión /usr/bin/google-chrome-stable), OUT (por omisión $TMPDIR/muro_talud_datos; escribe `muro_talud_datos.json` y las
// capturas), OGS_SOLO=e33 (solo los recorridos de MB-E33). Salida: una línea OK/FAIL por comprobación y un RESUMEN. Código 0 si no hay FAIL.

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
const OUT = process.env.OUT ?? path.join(TMP, 'muro_talud_datos');
const CHROME = process.env.OGS_CHROME ?? '/usr/bin/google-chrome-stable';
const EJEMPLOS = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../apps/web/src/wall/examples');
mkdirSync(OUT, { recursive: true });

const ITEM = 'Revisar la estabilidad global…';
const ITEM_TALUD = 'Diseñar un muro desde este talud…';
const DE_MURO = 'Este talud se creó desde un muro: abra el muro original en lugar de crear otro.';
const NO_FACTIBLE = 'El muro no es factible: corríjalo antes de revisar su estabilidad global';
/** FS de las pruebas con el WASM (`bridge/wallToSlope.engine.test.ts`), que el e2e repite por la interfaz (±1 %). */
const FS = {
  fhwa_ejemplo_1: [1.5633, 1.5752, 1.5834],
  das_tablestaca: [2.9952, null, null],
  s2_015: [1.7023, null, null],
  s2_estatico: [2.2047, null, null],
  s2_omision: [0.8725, null, null],
  // MB-E32.5: S2 con kh = [0] (`wallToSlope.engine.test.ts`).
  solo_vertical_kv_pos: [2.2447, null, null],
  solo_vertical_kv_neg: [2.1721, null, null],
  // MB-E32.7: dominio con empotramiento.
  m8_sheet_d1_5: [4.4244, 4.4414, 4.4396],
  das_std: [4.3827, 4.3998, 4.3977],
  // MB-E32.8: tabla 6 de FHWA.
  m8_table6: [1.5634, 1.584, 1.5902],
};
/** Los muros de la revisión RMC (`apps/web/src/bridge/fixtures`). */
const FIXTURES = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../apps/web/src/bridge/fixtures');
/** Los FS que el motor dio antes de MB-E31: no deben volver. */
const ANTES = { fhwa_ejemplo_1: 2.0272, das_tablestaca: 2.162, s2_omision: 0.774 };

const results = [];
let failed = 0;
function check(name, ok, data = {}) {
  if (!ok) failed += 1;
  results.push({ name, ok, ...data });
  console.log(ok ? 'OK  ' : 'FAIL', name, JSON.stringify(data));
}
const errors = [];

async function open(browser, { theme, w, h }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme });
  await ctx.addInitScript((t) => {
    try {
      localStorage.setItem('ogs.onboarding.v1', 'seen');
      localStorage.setItem('ogs.theme.v1', t);
    } catch {
      /* sin almacenamiento */
    }
  }, theme);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${BASE}?herramienta=muros`, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
  return { ctx, page };
}

async function axeSerious(page) {
  if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ content: readFileSync(AXE, 'utf8') });
  return page.evaluate(async () => {
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] });
    return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id} (${v.impact}, ${v.nodes.length})`);
  });
}
const guionesBajos = (page) =>
  page.evaluate(() => {
    const hits = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.nodeValue.includes('_')) continue;
      const el = n.parentElement;
      if (!el || el.closest('code, pre, textarea, script, style')) continue;
      if (getComputedStyle(el).visibility === 'hidden' || el.getClientRects().length === 0) continue;
      hits.push(n.nodeValue.trim().slice(0, 100));
    }
    return hits;
  });
const sinDesborde = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const dialogo = (page) => page.locator('[data-testid="bridge-dialog"]');
const crear = (page) => dialogo(page).getByRole('button', { name: 'Crear el talud', exact: true });
const archivo = (page) => page.getByRole('button', { name: 'Archivo', exact: true });
const item = (page) => page.getByRole('button', { name: ITEM, exact: true });
const filas = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="bridge-table"] tbody tr')].map((tr) => ({
      id: tr.getAttribute('data-row'),
      estado: tr.getAttribute('data-status'),
      texto: tr.innerText.replace(/\s+/g, ' ').trim(),
    })),
  );
const within = (value, expected, tol = 0.01) => Number.isFinite(value) && Math.abs(value - expected) / expected <= tol;

async function esperar(page) {
  await page.waitForFunction(
    () => {
      const state = document.querySelector('[data-testid="result-summary"]')?.dataset.state;
      return (state === 'current' || state === 'error' || state === 'empty') && document.querySelector('[data-testid="calc-progress"]') === null;
    },
    null,
    { timeout: 120000 },
  );
  return page.locator('[data-testid="result-summary"]').getAttribute('data-state');
}
async function calcular(page) {
  await page.getByRole('button', { name: 'Calcular', exact: true }).click();
  return esperar(page);
}
async function elegirEjemplo(page, file) {
  await archivo(page).click();
  await page.selectOption('#wall-example', file);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
}
async function abrirPuente(page) {
  await archivo(page).click();
  await item(page).click();
  await dialogo(page).waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForTimeout(250);
}
/** Muro con resultado al día y diálogo del puente abierto. */
async function preparar(page, file) {
  await elegirEjemplo(page, file);
  const estado = await calcular(page);
  if (estado !== 'current') throw new Error(`el muro ${file} no calculó: ${estado}`);
  await abrirPuente(page);
}
/** «Crear el talud», «Calcular» y las FS de la tabla de resultados (Bishop, Spencer, Morgenstern-Price). */
async function crearYCalcular(page) {
  await crear(page).click();
  await page.waitForSelector('[data-testid="editor-app"]', { timeout: 30000 });
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'Calcular', exact: true }).click();
  await esperar(page);
  await page.locator('#view-results').click();
  await page.waitForTimeout(350);
  return page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="results-panel"] table tbody tr')]
      .map((tr) => /(\d+,\d+)\s+Convergió/.exec(tr.innerText.replace(/\s+/g, ' ')))
      .filter((m) => m !== null)
      .slice(0, 3)
      .map((m) => Number(m[1].replace(',', '.'))),
  );
}

async function recorrido(browser, tema, vp) {
  const tag = `${tema === 'dark' ? 'oscuro' : 'claro'} ${vp.w}`;
  const shot = (page, n) => page.screenshot({ path: path.join(OUT, `${n}-${tema === 'dark' ? 'oscuro' : 'claro'}-${vp.w}.png`) });
  const completo = vp.w >= 1000; // los cálculos con el motor, solo a 1440: a 390 se mide el diálogo
  try {
    // OGS_SOLO=e33 corre solo los recorridos de MB-E33 (P3-T1); la puerta final es el guion completo.
    if (process.env.OGS_SOLO === 'e33') {
      await mbE33(browser, tema, vp, tag, completo, shot);
      return;
    }
    // 1. S2: el selector de k_h.
    let { ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h });
    await preparar(page, 'sintetico_s2_muro');
    const sel = page.locator('[data-testid="bridge-kh"]');
    const etiqueta = ((await page.locator('label[for="' + ((await sel.getAttribute('id')) ?? '') + '"]').textContent()) ?? '').replace(/\s+/g, ' ').trim();
    check(`${tag}: S2: hay un selector «kh para la revisión»`, (await sel.count()) === 1 && etiqueta === 'kh para la revisión', { etiqueta });
    const opciones = await sel.locator('option').allTextContents();
    const valores = await sel.locator('option').evaluateAll((os) => os.map((o) => o.value));
    // MB-E32.5: el barrido de S2 trae el caso kh = 0 con kv = 0,05: se ofrece también «Solo vertical» (kv ya con el signo del talud).
    const esperadas = ['Estático (kh = 0)', 'Solo vertical (kh = 0, kv = −0,050)', ...Array.from({ length: 12 }, (_, i) => `kh = ${(0.05 * (i + 1)).toFixed(3).replace('.', ',')}`)];
    check(`${tag}: S2: ofrece el estático, «Solo vertical» y de 0,050 a 0,600 (con solución); no ofrece 0,650 ni 0,700 (sin solución, k_h,lím = 0,641)`, JSON.stringify(opciones) === JSON.stringify(esperadas) && !opciones.some((o) => /0,650|0,700/.test(o)), { opciones });
    check(`${tag}: S2: por omisión elige el mayor con solución (0,60)`, (await sel.inputValue()) === '0.6', { valor: await sel.inputValue(), valores: valores.slice(-2) });
    let f = await filas(page);
    const kh = f.find((x) => x.id === 'kh');
    check(`${tag}: S2: la fila de kh dice cuál es el elegido, por qué (el conservador) y nombra los que no se ofrecen`, !!kh && /kh = 0,600/.test(kh.texto) && /el mayor con solución, que es el conservador/.test(kh.texto) && /no se ofrecen kh = 0,650, 0,700: sin solución en el muro \(kh,lím = 0,641\)/.test(kh.texto), { fila: kh?.texto });
    check(`${tag}: S2: kv sigue invertido (0,050 → −0,050)`, f.some((x) => x.id === 'kv' && /0,050/.test(x.texto) && /−0,050/.test(x.texto)), {});
    check(`${tag}: la página no desborda con el diálogo abierto`, await sinDesborde(page), {});
    check(`${tag}: ningún «_» visible con el diálogo abierto`, (await guionesBajos(page)).length === 0, { hits: await guionesBajos(page) });
    const violaciones = await axeSerious(page);
    check(`${tag}: axe sin violaciones serias ni críticas con el selector de kh`, violaciones.length === 0, { violaciones });
    await shot(page, 'kh-omision');
    await sel.selectOption('0.15');
    await page.waitForTimeout(100);
    f = await filas(page);
    const kh15 = f.find((x) => x.id === 'kh');
    check(`${tag}: S2: al elegir 0,150 la fila dice «kh = 0,150» y «el valor que eligió»`, !!kh15 && /kh = 0,150/.test(kh15.texto) && /el valor que eligió en el selector de kh/.test(kh15.texto), { fila: kh15?.texto });
    if (completo) {
      const fs = await crearYCalcular(page);
      check(`${tag}: S2 con kh = 0,15: Bishop da ${FS.s2_015[0]} (±1 %), no el 0,774 del barrido`, within(fs[0], FS.s2_015[0]), { fs });
      await ctx.close();
      ({ ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h }));
      await preparar(page, 'sintetico_s2_muro');
      await page.locator('[data-testid="bridge-kh"]').selectOption('0');
      await page.waitForTimeout(100);
      const est = (await filas(page)).find((x) => x.id === 'kh');
      check(`${tag}: S2: «Estático (kh = 0)» sin fila de kv, y la fila dice que es el caso estático que se eligió`, !!est && /Estático \(kh = 0\)/.test(est.texto) && /el caso estático que eligió en el selector de kh/.test(est.texto) && !/ningún valor del muro tiene solución/.test(est.texto) && !(await filas(page)).some((x) => x.id === 'kv'), { fila: est?.texto });
      const fe = await crearYCalcular(page);
      check(`${tag}: S2 estático: Bishop da ${FS.s2_estatico[0]} (±1 %)`, within(fe[0], FS.s2_estatico[0]), { fs: fe });
      await ctx.close();
      ({ ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h }));
      await preparar(page, 'sintetico_s2_muro');
      const fo = await crearYCalcular(page);
      check(`${tag}: S2 con la omisión (kh = 0,60): Bishop da ${FS.s2_omision[0]} (±1 %) y no el ${ANTES.s2_omision} de kh = 0,70`, within(fo[0], FS.s2_omision[0]) && !within(fo[0], ANTES.s2_omision, 0.02), { fs: fo });
    }
    await ctx.close();

    // 2. FHWA: las pilas del berlinés bajo el fondo.
    ({ ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h }));
    await preparar(page, 'fhwa_ejemplo_1');
    f = await filas(page);
    const body = f.find((x) => x.id === 'body');
    const piles = f.find((x) => x.id === 'piles');
    check(`${tag}: FHWA: la franja rígida va de y = 0,00 (el fondo) a la coronación`, !!body && /de y = 0,00 a y = 10,00 m/.test(body.texto), { fila: body?.texto });
    // MB-E33.6 (P3-T2) reescribe estos textos sin «conservador» ni «lado seguro»: aquí se pide lo que valía antes y vale después.
    check(`${tag}: FHWA: la fila «Pilas y entablado» dice «llega solo hasta el fondo; bajo él las pilas no se cuentan», no «se representan aparte»`, !!body && /llega solo hasta el fondo; bajo él las pilas no se cuentan/.test(body.texto) && !/se representan aparte/.test(body.texto), { fila: body?.texto });
    check(`${tag}: FHWA: la fila de las pilas dice que las pilas bajo el fondo no se cuentan y es «No se traslada»`, !!piles && piles.estado === 'skip' && /las pilas bajo el fondo no se cuentan/.test(piles.texto) && /No se traslada/.test(piles.texto), { fila: piles?.texto });
    const parrafo = ((await dialogo(page).locator('p').first().textContent()) ?? '').replace(/\s+/g, ' ');
    check(`${tag}: el diálogo dice la dirección del talud: «En el talud, el terreno retenido queda a la izquierda (x < 0).» (MB-E31.10)`, parrafo.includes('En el talud, el terreno retenido queda a la izquierda (x < 0).'), { parrafo: parrafo.slice(-160) });
    check(`${tag}: FHWA: sin cortes ni desborde con las filas nuevas`, await sinDesborde(page), {});
    await shot(page, 'pilas');
    if (completo) {
      const fs = await crearYCalcular(page);
      check(`${tag}: FHWA: Bishop, Spencer y Morgenstern-Price dan ${FS.fhwa_ejemplo_1.join(' / ')} (±1 %) y no ${ANTES.fhwa_ejemplo_1} (la franja continua)`, FS.fhwa_ejemplo_1.every((v, i) => within(fs[i], v)) && !within(fs[0], ANTES.fhwa_ejemplo_1, 0.02), { fs });
      // MB-E31.9: el talud creado desde FHWA, sin editar, no se convierte en otro muro (la prop `fromWall` del diálogo, con el origen vigente).
      await page.getByRole('button', { name: 'Archivo', exact: true }).click();
      await page.getByRole('button', { name: ITEM_TALUD, exact: true }).click();
      await dialogo(page).waitFor({ state: 'visible', timeout: 15000 });
      await page.waitForTimeout(250);
      const vuelta = await filas(page);
      const deMuro = vuelta.find((x) => x.id === 'from-wall');
      check(
        `${tag}: FHWA: el talud creado desde el muro, sin editar, más «${ITEM_TALUD}» da la fila «Bloquea» con «${DE_MURO}»`,
        !!deMuro && deMuro.estado === 'block' && deMuro.texto.includes(DE_MURO) && vuelta.length === 1 && (await dialogo(page).getByRole('button', { name: 'Crear el muro', exact: true }).isDisabled()),
        { filas: vuelta.length, fila: deMuro?.texto ?? null },
      );
      await shot(page, 'talud-desde-muro');
    }
    await ctx.close();

    // 3. Das: el agua de la tablestaca.
    ({ ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h }));
    await preparar(page, 'das_tablestaca');
    f = await filas(page);
    const agua = f.find((x) => x.id === 'water');
    check(`${tag}: Das: el agua va al mismo nivel a ambos lados, sin «delante baja hasta el terreno»`, !!agua && /a ambos lados del muro/.test(agua.texto) && /el mismo nivel a ambos lados/.test(agua.texto) && /agua embalsada/.test(agua.texto) && !/no quede agua libre|baja hasta y = 0/.test(agua.texto), { fila: agua?.texto });
    if (completo) {
      const fs = await crearYCalcular(page);
      check(`${tag}: Das: Bishop da ${FS.das_tablestaca[0]} (±1 %) y no ${ANTES.das_tablestaca} (agua que bajaba hasta el fondo)`, within(fs[0], FS.das_tablestaca[0]) && !within(fs[0], ANTES.das_tablestaca, 0.02), { fs });
    }
    await ctx.close();

    // 4. Un largo o un bulbo que pasa el límite del documento: FHWA con H = 13 m (bulbo de 16,50 m frente al máximo de 12 m).
    ({ ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h }));
    const doc = JSON.parse(readFileSync(path.join(EJEMPLOS, 'fhwa_ejemplo_1.ogw.json'), 'utf8'));
    doc.wall.height = 13;
    doc.meta.title = 'FHWA con H = 13 m';
    writeFileSync(path.join(OUT, 'fhwa_h13.ogw.json'), JSON.stringify(doc, null, 2));
    await page.locator('[data-testid="file-open"]').setInputFiles(path.join(OUT, 'fhwa_h13.ogw.json'));
    await page.waitForTimeout(600);
    check(`${tag}: FHWA H = 13 m calcula`, (await calcular(page)) === 'current', {});
    await archivo(page).click();
    const deshabilitado = await item(page).isDisabled();
    const title = await item(page).getAttribute('title');
    await page.keyboard.press('Escape');
    if (deshabilitado) {
      check(`${tag}: FHWA H = 13 m: el ítem está deshabilitado por el muro no factible (P3-R1) con el motivo del contrato`, title === NO_FACTIBLE, { title });
    } else {
      await abrirPuente(page);
      const g = await filas(page);
      const limite = g.find((x) => x.id === 'anchor-A2-limit');
      check(`${tag}: FHWA H = 13 m: el bulbo de A2 sobre el máximo del documento es una fila «Bloquea» con «Ir al campo»`, !!limite && limite.estado === 'block' && /Bulbo 16,50 m · máximo 12,00 m/.test(limite.texto) && /Ir al campo/.test(limite.texto), { fila: limite?.texto });
      check(`${tag}: FHWA H = 13 m: «Crear el talud» deshabilitado y el texto cuenta las filas que bloquean`, (await crear(page).isDisabled()) && /fila(s)? (bloquea|bloquean) el talud\./.test((await page.locator('[data-testid="bridge-blocked"]').textContent()) ?? ''), {});
      await shot(page, 'limite');
    }
    await ctx.close();

    // 5. MB-E32 (P3-S2): sismo solo vertical, dominio con empotramiento, tabla 6, muros no factibles y HUD del voladizo.
    await mbE32(browser, tema, vp, tag, completo, shot);

    // 6. MB-E33 (P3-T1): el puente talud → muro (resistencia residual, anisotropía y juntas).
    await mbE33(browser, tema, vp, tag, completo, shot);
  } catch (error) {
    check(`${tag}: el recorrido termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 400) });
  }
}

/** Abre un documento de muro por «Abrir» (el mismo `<input type=file>` del menú). */
async function abrirMuro(page, ruta) {
  await page.locator('[data-testid="file-open"]').setInputFiles(ruta);
  await page.waitForTimeout(600);
}
const chipDelMuro = (page) => page.evaluate(() => document.querySelector('[data-testid="run-status"]')?.textContent.trim() ?? null);
const numeroDe = (texto) => Number(String(texto ?? '').replace(/\u2212/g, '-').replace(',', '.'));

/** MB-E32 (P3-S2): puntos 5, 7, 8, 9 y 11 por la interfaz. */
async function mbE32(browser, tema, vp, tag, completo, shot) {
  const s2 = JSON.parse(readFileSync(path.join(EJEMPLOS, 'sintetico_s2_muro.ogw.json'), 'utf8'));

  // 5. Sismo solo vertical: kh = [0] con kv = ±0,08.
  for (const kv of [0.08, -0.08]) {
    const clave = kv > 0 ? 'solo_vertical_kv_pos' : 'solo_vertical_kv_neg';
    const talud = kv > 0 ? -0.08 : 0.08;
    const doc = structuredClone(s2);
    doc.seismic.kh = [0];
    doc.seismic.kv = kv;
    doc.meta.title = `S2 solo vertical, kv ${kv}`;
    writeFileSync(path.join(OUT, `${clave.replaceAll('_', '-')}.ogw.json`), JSON.stringify(doc, null, 2));
    let { ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h });
    await abrirMuro(page, path.join(OUT, `${clave.replaceAll('_', '-')}.ogw.json`));
    check(`${tag}: solo vertical (kv ${kv}): el muro calcula`, (await calcular(page)) === 'current', {});
    await abrirPuente(page);
    const sel = page.locator('[data-testid="bridge-kh"]');
    const opciones = await sel.locator('option').allTextContents();
    const esperadas = ['Estático (kh = 0)', `Solo vertical (kh = 0, kv = ${talud < 0 ? '\u2212' : ''}0,080)`];
    check(`${tag}: solo vertical (kv ${kv}): el selector ofrece «Estático» y «Solo vertical (kh = 0, kv = ${talud < 0 ? '−' : ''}0,080)», con ese por omisión`, JSON.stringify(opciones) === JSON.stringify(esperadas) && (await sel.inputValue()) === 'vertical', { opciones, valor: await sel.inputValue() });
    let f = await filas(page);
    const fkh = f.find((x) => x.id === 'kh');
    const textoDialogo = (await dialogo(page).innerText()).replace(/\s+/g, ' ');
    check(`${tag}: solo vertical (kv ${kv}): la fila de kh dice «Solo vertical», no «Sin sismo» ni «Talud estático»`, !!fkh && /Solo vertical \(kh = 0, kv = /.test(fkh.texto) && !/Sin sismo|Talud estático/.test(textoDialogo) && f.some((x) => x.id === 'kv' && x.estado === 'convert'), { fila: fkh?.texto, kv: f.find((x) => x.id === 'kv')?.texto });
    check(`${tag}: solo vertical (kv ${kv}): sin desborde ni «_» visibles con el diálogo abierto`, (await sinDesborde(page)) && (await guionesBajos(page)).length === 0, {});
    if (kv > 0) await shot(page, 'solo-vertical');
    await sel.selectOption('0');
    await page.waitForTimeout(100);
    f = await filas(page);
    const est = f.find((x) => x.id === 'kh');
    check(`${tag}: solo vertical (kv ${kv}): al elegir «Estático» la fila dice que no se aplica kv del muro`, !!est && /Estático \(kh = 0\)/.test(est.texto) && /no se aplica kv = [\u2212]?0,080 del muro/.test(est.texto) && !f.some((x) => x.id === 'kv'), { fila: est?.texto });
    await sel.selectOption('vertical');
    await page.waitForTimeout(100);
    if (completo) {
      const fs = await crearYCalcular(page);
      check(`${tag}: solo vertical (kv ${kv}): el talud da Bishop ${FS[clave][0]} (±1 %), distinto del estático 2,2047`, within(fs[0], FS[clave][0]) && !within(fs[0], FS.s2_estatico[0], 0.005), { fs });
      await page.locator('#ea-tab-seismic').click();
      await page.waitForTimeout(150);
      const campos = await page.evaluate(() => ({ kh: document.querySelector('[data-path="/analysis/seismic/kh"]')?.value ?? null, kv: document.querySelector('[data-path="/analysis/seismic/kv"]')?.value ?? null }));
      check(`${tag}: solo vertical (kv ${kv}): el talud creado tiene kh = 0 y kv = ${talud} (el signo del talud)`, numeroDe(campos.kh) === 0 && Math.abs(numeroDe(campos.kv) - talud) < 1e-9, campos);
    }
    await ctx.close();
  }

  // 7 y 8. Dominio con empotramiento y tabla 6 de FHWA.
  const casos = [
    { clave: 'm8_sheet_d1_5', ext: /x de −45,93 a 30,62 m/, nombre: 'tablestaca H = 6 m con FS_p = 1,5 y +30 % (D ≈ 9,3 m)' },
    { clave: 'das_std', ext: /x de −42,\d\d a 28,\d\d m/, nombre: 'tablestaca de Das con FS_p = 1,5 y +30 % (D ≈ 9,2 m)' },
  ];
  for (const c of casos) {
    const { ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h });
    await abrirMuro(page, path.join(FIXTURES, `rmc_${c.clave}.ogw.json`));
    check(`${tag}: ${c.clave}: el muro calcula`, (await calcular(page)) === 'current', {});
    await abrirPuente(page);
    const f = await filas(page);
    const ext = f.find((x) => x.id === 'extent');
    check(`${tag}: ${c.clave} (${c.nombre}): sin filas que bloqueen y la extensión incluye el empotramiento: 3(H + D) a la izquierda y 2(H + D) a la derecha`, f.every((x) => x.estado !== 'block') && !!ext && c.ext.test(ext.texto) && (await crear(page).isEnabled()), { extension: ext?.texto });
    if (completo) {
      const fs = await crearYCalcular(page);
      const revision = await page.evaluate(() => document.querySelector('[data-testid="wall-review"]')?.getAttribute('data-status') ?? null);
      check(`${tag}: ${c.clave}: Bishop da ${FS[c.clave][0]} (±1 %) bajo la punta, no el valor que cruzaba la tablestaca, y la revisión no bloquea`, within(fs[0], FS[c.clave][0]) && revision === 'under', { fs, revision });
      await shot(page, `dominio-${c.clave}`);
    }
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h });
    await abrirMuro(page, path.join(FIXTURES, 'rmc_m8_table6.ogw.json'));
    check(`${tag}: m8_table6: el muro calcula y es factible`, (await calcular(page)) === 'current' && /factible/.test((await chipDelMuro(page)) ?? '') && !/no factible/.test((await chipDelMuro(page)) ?? ''), { chip: await chipDelMuro(page) });
    await abrirPuente(page);
    const f = await filas(page);
    const a1 = f.find((x) => x.id === 'anchor-A1');
    check(`${tag}: m8_table6 (tabla 6 de FHWA): ninguna fila bloquea, el anclaje usa la transferencia del informe (145,0 / 2,0 kN/m) y «Crear el talud» se habilita`, f.every((x) => x.estado !== 'block') && !!a1 && /tabla 6 de FHWA/.test(a1.texto) && /145,0 \/ 2,0 kN\/m/.test(a1.texto) && (await crear(page).isEnabled()) && (await page.locator('[data-testid="bridge-blocked"]').count()) === 0, { fila: a1?.texto });
    if (completo) {
      const fs = await crearYCalcular(page);
      check(`${tag}: m8_table6: el talud creado da Bishop ${FS.m8_table6[0]} (±1 %)`, within(fs[0], FS.m8_table6[0]), { fs });
    }
    await ctx.close();
  }

  // 9. Muros no factibles: el ítem sigue deshabilitado por cada causa (el módulo puro, además, bloquea: pruebas unitarias).
  {
    const { ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h });
    for (const [clave, causa] of [['m8_cover_min', 'recubrimiento'], ['m8_no_profile', 'sin perfil'], ['m8_spacing_3b', 'separación < 3b'], ['m8_bond_max', 'bulbo > máximo']]) {
      await abrirMuro(page, path.join(FIXTURES, `rmc_${clave}.ogw.json`));
      const estado = await calcular(page);
      await archivo(page).click();
      const deshabilitado = await item(page).isDisabled();
      const title = await item(page).getAttribute('title');
      await page.keyboard.press('Escape');
      check(`${tag}: ${clave} (${causa}): calcula como no factible y «${ITEM}» queda deshabilitado con el motivo del contrato`, estado === 'current' && /no factible/.test((await chipDelMuro(page)) ?? '') && deshabilitado && title === NO_FACTIBLE, { estado, chip: await chipDelMuro(page), title });
    }
    await ctx.close();
  }

  // 11. HUD del voladizo: el mismo mínimo que el chip.
  for (const [clave, valor] of [['chip_A_no_passive_min', '1,293'], ['chip_C_uplift_or_low_rho', '2,801']]) {
    const { ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h });
    await abrirMuro(page, path.join(FIXTURES, `rmc_${clave}.ogw.json`));
    check(`${tag}: ${clave}: el muro calcula`, (await calcular(page)) === 'current', {});
    const chip = await chipDelMuro(page);
    const hud = ((await page.locator('[data-testid="result-summary"]').first().textContent()) ?? '').replace(/\s+/g, ' ').trim();
    check(`${tag}: ${clave}: el chip dice «FS mín. ${valor} · deslizamiento sin pasivo» y el HUD lleva la misma cifra con su modo`, chip === `Calculado · FS mín. ${valor} · deslizamiento sin pasivo` && (vp.w >= 1200 ? hud.includes(`FS al deslizamiento sin pasivo (mínimo)${valor}Caso: Rankine`) : hud.includes(`FS mín. ${valor} sin pasivo`)) && /FS al deslizamiento \(mínimo\)|FS desliz\./.test(hud), { chip, hud: hud.slice(0, 200) });
    await shot(page, `hud-${clave}`);
    await ctx.close();
  }
}

// ── MB-E33 (P3-T1): el puente talud → muro ────────────────────────────────────────────────────────────────

const ITEM_TALUD_MURO = 'Diseñar un muro desde este talud…';
/** Corte de 7 m en arena (la lente W: `residual.ogs.json`), con la búsqueda circular que el editor admite para calcular. */
function taludE33(titulo, material, analysis = {}) {
  return {
    format: 'opengeoslide',
    version: '0.8',
    meta: { id: 'w-estrato', title: titulo },
    units: 'SI',
    materials: [{ id: 'arena', name: 'Arena', model: 'mohr_coulomb', unit_weight: 18, cohesion: 0, friction_angle: 35, ...material }],
    regions: [
      { material: 'arena', polygon: [[0, -0.83], [0, 7], [22, 7], [22, 0], [44, 0], [44, -0.83]] },
      { material: 'arena', polygon: [[0, -11], [0, -0.83], [44, -0.83], [44, -11]] },
    ],
    analysis: { methods: ['bishop'], slices: 40, search: { type: 'circular_entry_exit', entry: [7, 14], exit: [23, 35], n_entry: 8, n_exit: 8, n_radius: 8, max_radius_factor: 3 }, ...analysis },
  };
}
const JUNTA_DEBIL = { dip: 30, dip_direction: 'right', a: 20, b: 30, strength: { model: 'mohr_coulomb', cohesion: 0, friction_angle: 10 } };

async function abrirTalud(browser, { theme, w, h }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme });
  await ctx.addInitScript((t) => {
    try {
      localStorage.setItem('ogs.onboarding.v1', 'seen');
      localStorage.setItem('ogs.theme.v1', t);
    } catch {
      /* sin almacenamiento */
    }
  }, theme);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid="editor-app"]', { timeout: 60000 });
  return { ctx, page };
}
async function abrirDocumentoTalud(page, nombre, documento) {
  await page.setInputFiles('[data-testid="file-open"]', { name: `${nombre}.ogs.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(documento)) });
  await page.waitForTimeout(500);
}
async function abrirPuenteTalud(page) {
  await archivo(page).click();
  await page.getByRole('button', { name: ITEM_TALUD_MURO, exact: true }).click();
  await dialogo(page).waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForTimeout(250);
}
const crearMuro = (page) => dialogo(page).getByRole('button', { name: 'Crear el muro', exact: true });
async function tipoDeMuro(page, nombre) {
  await dialogo(page).getByRole('radio', { name: nombre, exact: true }).check();
  await page.waitForTimeout(80);
  return filas(page);
}
/** Crea el muro y devuelve el aviso de arranque y el φ′ del paso «Suelo» (su resumen: «γ 18 kN/m³ · φ′ 10°»), o `null` sin resumen. */
async function crearMuroYLeer(page, conPhi = true) {
  await crearMuro(page).click();
  await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
  await page.waitForTimeout(300);
  const aviso = await page.evaluate(() => [...document.querySelectorAll('.banner[role="status"]')].map((e) => e.textContent.trim()).find((x) => /^Muro creado desde el talud/.test(x)) ?? null);
  const resumen = conPhi ? await page.evaluate(() => document.querySelector('#wa-tab-suelo')?.closest('.ua-step-row')?.querySelector('.ua-step-sub')?.textContent.trim() ?? null) : null;
  const phi = /φ′ ([\d,]+)°/.exec(resumen ?? '')?.[1] ?? null;
  return { aviso, phi: phi === null ? null : numeroDe(phi), resumen };
}

/** MB-E33.2 (R-W-02): resistencia residual, anisotropía y juntas del talud en el puente talud → muro. */
async function mbE33(browser, tema, vp, tag, completo, shot) {
  const SENTENCIA = 'se copió la resistencia residual (la del análisis del talud); la de pico es φ′ = 35,0°, c′ = 0,0 kPa: elija en el muro cuál corresponde al diseño';
  const TABLESTACA = 'Tablestaca en voladizo';
  const casos = {
    residual: taludE33('Suelo residual propio', { residual: { cohesion: 0, friction_angle: 10 } }, { strength_state: 'residual' }),
    pico: taludE33('Suelo con residual sin usar', { residual: { cohesion: 0, friction_angle: 10 } }),
    anisotropia: taludE33('Suelo anisótropo', { anisotropy: [[-90, 0.5], [90, 0.5]] }),
    juntas: taludE33('Suelo con junta débil', { joints: [JUNTA_DEBIL] }),
    control: taludE33('Suelo sin leyes', {}),
  };
  for (const [nombre, d] of Object.entries(casos)) writeFileSync(path.join(OUT, `e33-${nombre}.ogs.json`), JSON.stringify(d, null, 2));

  // Residual: el muro recibe 10°, la fila y el aviso dicen cuál era la de pico.
  let { ctx, page } = await abrirTalud(browser, { theme: tema, w: vp.w, h: vp.h });
  await abrirDocumentoTalud(page, 'residual', casos.residual);
  await abrirPuenteTalud(page);
  for (const tipo of ['Muro en voladizo', 'Muro berlinés anclado', TABLESTACA]) {
    const f = await tipoDeMuro(page, tipo);
    const phi = f.find((x) => x.id === 'retained-phi');
    check(`${tag}: residual (${tipo}): la fila de φ′ es «Se convierte», copia 10,0° y dice «${SENTENCIA}»`, !!phi && phi.estado === 'convert' && /10,0°/.test(phi.texto) && phi.texto.includes(SENTENCIA), { fila: phi?.texto });
  }
  const g = await tipoDeMuro(page, TABLESTACA);
  check(`${tag}: residual: ninguna fila bloquea y «Crear el muro» queda habilitado`, g.every((x) => x.estado !== 'block') && (await crearMuro(page).isEnabled()), { estados: g.map((x) => x.estado) });
  check(`${tag}: residual: sin desborde ni «_» visibles con el diálogo abierto`, (await sinDesborde(page)) && (await guionesBajos(page)).length === 0, { hits: await guionesBajos(page) });
  const violaciones = await axeSerious(page);
  check(`${tag}: residual: axe sin violaciones serias ni críticas con el diálogo abierto`, violaciones.length === 0, { violaciones });
  await shot(page, 'e33-residual');
  const creado = await crearMuroYLeer(page);
  check(`${tag}: residual: la tablestaca creada trae φ′ = 10° y no 35° (resumen del paso «Suelo»)`, creado.phi === 10, { resumen: creado.resumen });
  check(
    `${tag}: residual: el aviso nombra «la resistencia de pico (se copió la residual)» y no dice «No falta ningún dato»`,
    !!creado.aviso && creado.aviso.includes('No se trasladó: la resistencia de pico (se copió la residual).') && !/No falta ningún dato/.test(creado.aviso),
    { aviso: creado.aviso },
  );
  await shot(page, 'e33-residual-muro');
  await ctx.close();

  // Residual definida y no usada (estado de pico): se copia el pico y la fila nombra la residual.
  ({ ctx, page } = await abrirTalud(browser, { theme: tema, w: vp.w, h: vp.h }));
  await abrirDocumentoTalud(page, 'pico', casos.pico);
  await abrirPuenteTalud(page);
  const fp = await tipoDeMuro(page, TABLESTACA);
  const sin = fp.find((x) => x.id === 'retained-residual-unused');
  check(`${tag}: pico con residual definida: la fila nombra la residual como «No se traslada» y φ′ se copia con 35,0°`, !!sin && sin.estado === 'skip' && /φ′ = 10,0°, c′ = 0,0 kPa/.test(sin.texto) && fp.find((x) => x.id === 'retained-phi')?.estado === 'copy', { fila: sin?.texto });
  await ctx.close();

  // Anisotropía y juntas: filas «No se traslada» y aviso sin «No falta ningún dato».
  for (const [clave, etiqueta, fila, nombrado] of [['anisotropia', 'anisotropía', 'retained-anisotropy', 'anisotropía'], ['juntas', 'junta débil', 'retained-joints', 'juntas']]) {
    ({ ctx, page } = await abrirTalud(browser, { theme: tema, w: vp.w, h: vp.h }));
    await abrirDocumentoTalud(page, clave, casos[clave]);
    await abrirPuenteTalud(page);
    for (const tipo of ['Muro en voladizo', 'Muro berlinés anclado', TABLESTACA]) {
      const f = await tipoDeMuro(page, tipo);
      const r = f.find((x) => x.id === fila);
      check(`${tag}: ${etiqueta} (${tipo}): la fila dice «No se traslada» y no hay bloqueo`, !!r && r.estado === 'skip' && /No se traslada/.test(r.texto) && f.every((x) => x.estado !== 'block'), { fila: r?.texto });
    }
    await tipoDeMuro(page, TABLESTACA);
    const { aviso, phi, resumen } = await crearMuroYLeer(page);
    check(`${tag}: ${etiqueta}: el aviso dice «No se trasladó: ${nombrado}.» y no «No falta ningún dato»; copia φ′ = 35°`, !!aviso && aviso.includes(`No se trasladó: ${nombrado}.`) && !/No falta ningún dato/.test(aviso) && phi === 35, { aviso, resumen });
    if (clave === 'juntas') await shot(page, 'e33-juntas-muro');
    await ctx.close();
  }

  // Control: sin leyes, «No falta ningún dato» sigue diciéndose.
  ({ ctx, page } = await abrirTalud(browser, { theme: tema, w: vp.w, h: vp.h }));
  await abrirDocumentoTalud(page, 'control', casos.control);
  await abrirPuenteTalud(page);
  const fc = await tipoDeMuro(page, TABLESTACA);
  const { aviso } = await crearMuroYLeer(page, false);
  check(`${tag}: control sin leyes: ninguna fila nueva y el aviso conserva «No falta ningún dato»`, fc.every((x) => x.estado === 'copy' || x.id === 'search') && !fc.some((x) => /anisotropy|joints|residual|other/.test(x.id)) && !!aviso && /No falta ningún dato\./.test(aviso) && !/No se trasladó/.test(aviso), { aviso, estados: fc.map((x) => x.estado) });
  await ctx.close();
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
try {
  for (const [tema, vp] of [['dark', { w: 1440, h: 900 }], ['light', { w: 390, h: 844 }]]) await recorrido(browser, tema, vp);
} finally {
  await browser.close();
}
check('sin errores de consola ni de página', errors.length === 0, { errores: errors.slice(0, 5) });
writeFileSync(path.join(OUT, 'muro_talud_datos.json'), JSON.stringify(results, null, 2));
console.log(`RESUMEN ${results.length - failed}/${results.length} OK, ${failed} FAIL`);
process.exit(failed > 0 ? 1 : 0);
