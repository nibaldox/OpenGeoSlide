// Guion e2e de los casos de verificación de muros (MB-E28, P3-K): la vista «Casos de verificación» con el filtro
// «Taludes | Muros», en claro y oscuro, a 1440 y a 390.
//
// Comprueba, en cada tema y ancho:
//   - el filtro: «Taludes» es lo de hoy (métodos, «Medir», sección); «Muros» lista los diez casos (los cuatro de MB-E28 y los seis de la 0.3,
//     MB3-E9 E-7), sin esos controles;
//   - los diez casos calculan con todos sus checks «Cumple» y el número de filas esperado (13, 6, 14, 7, 12, 2, 2, 1, 1 y 4), con las
//     columnas Magnitud, Publicado, Calculado, Diferencia (%), Tolerancia (%), Estado y Fuente y «Magnitudes publicadas que no se comparan»;
//   - los ejemplos de la 0.3 (MB3-E9 E-7), que se cargan diferidos: el selector «Ejemplo publicado» de la página de muros y el de «Archivo» del editor
//     listan el grupo «Muro continuo anclado» con sus seis, sin pedir el texto ni el chunk de la 0.3 hasta elegir uno. En la página de muros, mientras
//     llega el texto el selector queda `aria-busy` con un `role="status"`; en el editor lo dice su región viva. Al llegar, el documento se abre (y se
//     pide el chunk 0.3) y queda elegido en «Ejemplo publicado»; si el texto no llega, un `role="alert"` (en el editor, el aviso de error) dice
//     «No se pudo cargar…» y el documento no cambia; en claro y oscuro, a 1440 y a 390, con axe y sin desborde horizontal;
//   - «Taludes» sigue igual: un caso de talud calcula y su tabla «Verificación» aparece;
//   - axe sin violaciones serias ni críticas, sin errores de consola ni de página, sin respuestas HTTP ≥ 400 y sin «_»
//     visible fuera de `code`, `pre` y `textarea`.
//
// Chrome headless con playwright-core (la carpeta OGS_Q lo tiene instalado, con axe-core).
// Uso: OGS_URL=http://127.0.0.1:5232/ OGS_Q=<carpeta con playwright-core> node docs/mb/e2e/casos_muro.mjs
// Variables: OGS_URL (por omisión http://127.0.0.1:5195/), OGS_Q (por omisión $TMPDIR/mb-e2e/Q), OGS_CHROME (Chrome; por
// omisión /usr/bin/google-chrome-stable), OGS_AXE (otro axe.min.js), OUT (por omisión $TMPDIR/casos-muro: capturas).
// Salida: una línea OK/FAIL por comprobación y un RESUMEN. Código 1 si hay algún FAIL.

import { createRequire } from 'node:module';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = process.env.TMPDIR ?? os.tmpdir();
const Q = process.env.OGS_Q ?? path.join(TMP, 'mb-e2e', 'Q');
const requireQ = createRequire(path.join(Q, 'x.js'));
const { chromium } = requireQ('playwright-core');
const AXE = process.env.OGS_AXE ?? requireQ.resolve('axe-core/axe.min.js');
const BASE = process.env.OGS_URL ?? 'http://127.0.0.1:5195/';
const OUT = process.env.OUT ?? path.join(TMP, 'casos-muro');
const CHROME = process.env.OGS_CHROME ?? '/usr/bin/google-chrome-stable';
const TEMAS = [
  { tema: 'light', tag: 'claro' },
  { tema: 'dark', tag: 'oscuro' },
];
const ANCHOS = [
  { w: 1440, h: 900 },
  { w: 390, h: 844 },
];
/** Los cuatro casos de MB-E28: filas de la tabla «Verificación» y de «Magnitudes publicadas que no se comparan». */
const CASOS = [
  { titulo: /FHWA ejemplo de diseño 1/, tipo: 'Muro berlinés anclado', fuente: /FHWA-IF-99-015/, filas: 13, excluidas: 3, nota: false, pagina: /[Pp]ágina no indicada en la fuente consultada/ },
  { titulo: /Kramer ejemplo 11\.1/, tipo: 'Empuje sísmico', fuente: /Kramer, S\. L\. \(1996\)/, filas: 6, excluidas: 1, nota: false, pagina: /[Pp]ágina no indicada en la fuente consultada/ },
  { titulo: /Das ejemplo 9\.1/, tipo: 'Tablestaca en voladizo', fuente: /copias de terceros/, filas: 14, excluidas: 3, nota: true, pagina: /página no indicada en la fuente consultada/ },
  { titulo: /Craig ejemplo 6\.4/, tipo: 'Muro en voladizo', fuente: /pp\. 189-190/, filas: 7, excluidas: 1, nota: false, pagina: /pp\. 189-190/ },
  // MB3-E9 E-7: los seis de la 0.3 (`oraculo_mb3.py`).
  { titulo: /FHWA ejemplo de diseño 1 en 0\.3/, tipo: 'Muro continuo anclado', fuente: /FHWA-IF-99-015/, filas: 12, excluidas: 3, nota: false, pagina: /pp\. A-5 a A-9/ },
  { titulo: /Das ejemplo 9\.5/, tipo: 'Muro continuo anclado', fuente: /ejemplo 9\.5/, filas: 2, excluidas: 0, nota: false, pagina: /pp\. 463-464/ },
  { titulo: /NYSDOT GDP-11/, tipo: 'Muro continuo anclado', fuente: /GDP-11/, filas: 2, excluidas: 1, nota: false, pagina: /pp\. F-3 a F-5/ },
  { titulo: /Das ejemplo 10\.3/, tipo: 'Muro continuo anclado', fuente: /ejemplo 10\.3/, filas: 1, excluidas: 0, nota: false, pagina: /pp\. 523-524/ },
  { titulo: /USS p\. 116/, tipo: 'Muro continuo anclado', fuente: /Steel Sheet Piling Design Manual/, filas: 1, excluidas: 0, nota: false, pagina: /pp\. 114-116/ },
  { titulo: /Caltrans ejemplo 10-2/, tipo: 'Muro continuo anclado', fuente: /Trenching and Shoring Manual/, filas: 6, excluidas: 0, nota: false, pagina: /pp\. 10-20 y 10-21/ },
];
/** Los seis ejemplos de la 0.3 del selector «Ejemplo publicado»: archivo y título del selector. */
const EJEMPLOS_03 = [
  { file: 'mb3e_fhwa_ejemplo_1', titulo: 'FHWA ej. 1' },
  { file: 'mb3e_das_ejemplo_9_5', titulo: 'Das ej. 9.5' },
  { file: 'mb3e_nysdot_gdp11', titulo: 'NYSDOT ap. F' },
  { file: 'mb3e_das_ejemplo_10_3', titulo: 'Das ej. 10.3' },
  { file: 'mb3e_uss_p116', titulo: 'USS p. 116' },
  { file: 'mb3e_caltrans_ejemplo_10_2', titulo: 'Caltrans 10-2' },
];
/** El `meta.title` de cada documento (la barra de estado de la página de muros dice «Ejemplo: <título>»), de los `.ogw.json` del crate. */
const CARPETA_DOCS = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../crates/ogs-wall/tests/data');
const TITULO_DOC = Object.fromEntries(EJEMPLOS_03.map((e) => [e.file, JSON.parse(readFileSync(path.join(CARPETA_DOCS, `${e.file}.ogw.json`), 'utf8')).meta.title]));
const MARCA_03 = Buffer.from('ogs-wall-anchored-0.3');
const MARCA_EJEMPLOS_03 = Buffer.from('mb3e-fhwa-ejemplo-1'); // solo está en el módulo de los textos de los ejemplos (`examples03.ts`)
/** Los títulos completos, de los JSON de `verification/wall/cases/` (en el orden del selector: A, B, C, D). */
const CARPETA_CASOS = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../verification/wall/cases');
const TITULOS = readdirSync(CARPETA_CASOS)
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => JSON.parse(readFileSync(path.join(CARPETA_CASOS, f), 'utf8')).title);
/** MB-E30.2: lo que el resumen de datos de cada caso dice con los rótulos del formulario del muro (`innerText`: los subíndices van seguidos). */
const RESUMEN = [
  ['Altura de la excavación H', 'Profundidad de la fila 1, z₁', 'Profundidad de la fila 2, z₂', 'Inclinación θ bajo la horizontal', 'Separación entre pilas s', 'Estrato 1: retenido, sobre el fondo', 'Sobrecarga uniforme qs'],
  ['Altura del muro H', 'Relleno: Peso unitario', 'Roce muro–relleno δ', 'Valores de kh (separados por «;»)', 'Coeficiente vertical kv'],
  ['Altura retenida H', 'Profundidad del nivel bajo el coronamiento', 'Peso unitario γ (sobre el nivel del agua)', 'Peso unitario saturado γsat', 'Factor de seguridad del pasivo FSp'],
  ['Altura del vástago hv', 'Espesor del vástago t', 'Espesor de la losa e', 'Puntera', 'Talón', 'Peso unitario del concreto γc', 'Sobrecarga uniforme q'],
  ['Altura del muro H: 10 m', 'Construcción: tablestaca', 'Estrato 1 «arena»', 'Agua: ninguna', 'Sobrecarga q: 11 kPa (KA)', 'Filas de anclaje: 2,5 m; 6,25 m', 'Inclinación θ: 15°', 'Separación horizontal s: 2,5 m'],
  ['Altura del muro H: 9,15 m', 'Agua: napa a 3,05 m; excavación a 3,05 m', 'Estrato 1 «arena»', 'Filas de anclaje: 1,53 m'],
  ['Altura del muro H: 6,7 m', 'Estrato 2', 'Agua: napa a 6,7 m; excavación a 6,7 m', 'Sobrecarga q: 16,75 kPa (KA)'],
  ['Altura del muro H: 5,5 m', 'cu = 30 kPa', 'Agua: ninguna', 'Estabilidad de fondo: Das-Chang, B = 3 m, L = 20 m, temporal'],
  ['Altura del muro H: 11,582 m', 'Agua: napa a 3,048 m; excavación a 3,048 m', 'Estabilidad de fondo: Bjerrum-Eide, B = 15,24 m, Nc = 6, temporal'],
  ['Altura del muro H: 9,144 m', 'Agua: ninguna', 'Estabilidad de fondo: Terzaghi, B = 4,572 m, Nc = 7,6, temporal'],
];
const COLUMNAS = ['Magnitud', 'Publicado', 'Calculado', 'Diferencia (%)', 'Tolerancia (%)', 'Estado', 'Fuente'];
mkdirSync(OUT, { recursive: true });

const resultados = [];
/** Una comprobación: una línea OK o FAIL con su detalle (recortado). */
function check(id, ok, detalle = {}) {
  resultados.push({ id, ok });
  const extra = ok ? '' : ` ${JSON.stringify(detalle).slice(0, 700)}`;
  console.log(`${ok ? 'OK' : 'FAIL'} ${id}${extra}`);
}

/** Los «_» en el texto visible de la página, sin el contenido de `<code>`, `<pre>` ni `<textarea>`. */
const underscoreText = (page) =>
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

/** Axe (configuración por omisión): violaciones serias o críticas del documento actual. */
async function axeSerio(page, etiqueta) {
  if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ path: AXE });
  const halladas = await page.evaluate(async () => {
    const r = await window.axe.run(document, { resultTypes: ['violations'] });
    return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id} (${v.impact}, ${v.nodes.length}): ${v.nodes[0]?.html.slice(0, 120)}`);
  });
  check(`${etiqueta}: axe sin violaciones serias ni críticas`, halladas.length === 0, { violaciones: halladas });
}

const captura = (page, nombre) => page.screenshot({ path: path.join(OUT, `${nombre}.png`) });

/** El texto de las celdas de cada fila del cuerpo de la tabla `selector`. */
const filasDe = (page, selector) =>
  page.evaluate(
    (sel) => [...document.querySelectorAll(`${sel} tbody tr`)].map((tr) => [...tr.children].map((c) => c.innerText.replace(/\s+/g, ' ').trim())),
    selector,
  );

async function recorrido(browser, { tema, tag }, vp) {
  const etiqueta = `${tag} ${vp.w}`;
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, colorScheme: tema });
  await ctx.addInitScript((t) => {
    try {
      localStorage.setItem('ogs.theme.v1', t);
      localStorage.setItem('ogs.onboarding.v1', 'seen');
    } catch {
      /* sin almacenamiento */
    }
  }, tema);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const errores = [];
  page.on('pageerror', (e) => errores.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errores.push(`console: ${m.text().slice(0, 200)}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400) errores.push(`http ${r.status()}: ${new URL(r.url()).pathname}`);
  });
  try {
    await page.goto(BASE);
    await page.waitForFunction(() => /ogs-core/.test(document.querySelector('[data-testid="engine-banner"]')?.textContent ?? ''), null, { timeout: 60000 });
    await page.getByRole('tab', { name: 'Casos de verificación', exact: true }).click();
    const radioTaludes = page.getByRole('radio', { name: 'Taludes', exact: true });
    const radioMuros = page.getByRole('radio', { name: 'Muros', exact: true });
    await radioTaludes.waitFor({ state: 'visible' });

    // ── Taludes: lo de hoy ──
    check(`${etiqueta}: el filtro «Taludes | Muros» está y por omisión es «Taludes»`, (await radioTaludes.isChecked()) && !(await radioMuros.isChecked()), {});
    check(`${etiqueta}: con «Taludes» siguen los métodos, «Medir» y la sección del talud`, (await page.getByText('Métodos', { exact: true }).isVisible()) && (await page.getByRole('button', { name: /^Medir/ }).count()) > 0 && (await page.getByRole('heading', { name: 'Sección', exact: true }).isVisible()), {});
    check(`${etiqueta}: con «Taludes» no se ven los casos de muro`, (await page.locator('[data-testid="wall-cases-view"]').count()) === 0, {});
    await page.getByRole('button', { name: 'Calcular caso', exact: true }).click();
    await page.waitForFunction(() => !/Calculando/.test(document.body.innerText) && document.querySelector('#checks-title'), null, { timeout: 180000 });
    const filasTalud = await filasDe(page, 'table.checks');
    check(`${etiqueta}: un caso de talud calcula como hoy (tabla «Verificación» con métodos y resultado)`, filasTalud.length >= 1 && filasTalud.every((f) => f.length === 7 && /^(Cumple|No cumple)/.test(f[6])), { filas: filasTalud.slice(0, 2) });
    await captura(page, `${etiqueta.replace(' ', '-')}-taludes`);

    // ── Muros ──
    await radioMuros.check();
    await page.waitForSelector('[data-testid="wall-cases-view"]');
    await page.waitForFunction(() => /Motor de muros listo/.test(document.querySelector('[data-testid="wall-cases-engine"]')?.textContent ?? ''), null, { timeout: 60000 });
    check(`${etiqueta}: «Muros» muestra los casos de muro sin los métodos, «Medir» ni la sección del talud`, (await radioMuros.isChecked()) && (await page.getByText('Métodos', { exact: true }).count()) === 0 && (await page.getByRole('button', { name: /^Medir/ }).count()) === 0 && (await page.getByRole('heading', { name: 'Sección', exact: true }).count()) === 0, {});
    const opciones = await page.locator('[data-testid="wall-case-select"] option').allTextContents();
    check(`${etiqueta}: el selector lista los diez casos de muro (cuatro de MB-E28 y seis de la 0.3)`, opciones.length === 10 && CASOS.every((c, i) => c.titulo.test(opciones[i] ?? '')), { opciones });
    check(`${etiqueta}: antes de calcular no hay tabla «Verificación» y sí «Magnitudes publicadas que no se comparan» (MB-E31.10, antes «no publicadas»)`, (await page.locator('[data-testid="wall-cases-table"]').count()) === 0 && (await page.getByRole('heading', { name: 'Magnitudes publicadas que no se comparan', exact: true }).isVisible()) && (await page.getByRole('heading', { name: 'Magnitudes no publicadas', exact: true }).count()) === 0, {});

    for (const [i, caso] of CASOS.entries()) {
      const id = `${etiqueta}: ${opciones[i]?.slice(0, 22)}`;
      await page.selectOption('[data-testid="wall-case-select"]', { index: i });
      check(`${id}: muestra el tipo («${caso.tipo}»), la fuente y el resumen de los datos`, (await page.locator('[data-testid="wall-case-type"]').innerText()) === caso.tipo && caso.fuente.test(await page.locator('[data-testid="wall-case-source"]').innerText()) && (await page.locator('.wc-list li').count()) >= 3, { tipo: await page.locator('[data-testid="wall-case-type"]').innerText() });
      const resumen = await page.locator('.wc-list').innerText();
      const faltan = RESUMEN[i].filter((r) => !resumen.includes(r));
      check(`${id}: el resumen de datos usa los rótulos del formulario del muro (MB-E30.2)`, faltan.length === 0 && !/Pantalla|Zapata|hormigón/i.test(resumen), { faltan, resumen: resumen.slice(0, 200) });
      const titulo = await page.evaluate(() => {
        const el = document.querySelector('[data-testid="wall-case-title"]');
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { texto: el.innerText.trim(), visible: r.width > 0 && r.height > 0, cortado: el.scrollWidth > el.clientWidth + 1, derecha: Math.round(r.right), ancho: window.innerWidth };
      });
      check(`${id}: el título completo del caso se ve junto al selector, sin cortarse (MB-E30.2)`, titulo !== null && titulo.texto === TITULOS[i] && titulo.visible && !titulo.cortado && titulo.derecha <= titulo.ancho, { titulo, esperado: TITULOS[i] });
      await page.getByRole('button', { name: 'Calcular caso', exact: true }).click();
      await page.waitForSelector('[data-testid="wall-cases-table"]');
      const cabecera = await page.locator('[data-testid="wall-cases-table"] thead th').allInnerTexts();
      const filas = await filasDe(page, '[data-testid="wall-cases-table"]');
      const estados = filas.map((f) => f[5]);
      check(`${id}: la tabla tiene las siete columnas`, JSON.stringify(cabecera) === JSON.stringify(COLUMNAS), { cabecera });
      check(`${id}: ${caso.filas} filas, todas «Cumple»`, filas.length === caso.filas && estados.every((e) => e === 'Cumple'), { filas: filas.length, estados: estados.filter((e) => e !== 'Cumple') });
      check(`${id}: el resumen dice «${caso.filas} de ${caso.filas} magnitudes cumplen»`, (await page.locator('[data-testid="wall-cases-summary"]').innerText()).trim() === `${caso.filas} de ${caso.filas} magnitudes cumplen.`, {});
      check(`${id}: cada fila trae publicado, calculado, diferencia, tolerancia y fuente`, filas.every((f) => f.length === 7 && f.slice(1, 5).every((c) => c !== '' && c !== '—') && f[6] !== ''), { filas: filas.filter((f) => f.slice(1, 5).some((c) => c === '' || c === '—')) });
      const noPub = await filasDe(page, '[data-testid="wall-cases-excluded"]');
      check(`${id}: «Magnitudes publicadas que no se comparan» lista ${caso.excluidas} con su motivo, debajo de la tabla`, noPub.length === caso.excluidas && noPub.every((f) => f.length === 3 && f[2].length > 10) && (await page.evaluate(() => document.querySelector('[data-testid="wall-cases-table"]').getBoundingClientRect().top < document.querySelector('[data-testid="wall-cases-excluded"]').getBoundingClientRect().top)), { noPub });
      // MB-E31.10: la nota de Das, y las fuentes con página o con «página no indicada en la fuente consultada».
      const nota = await page.locator('[data-testid="wall-cases-excluded-note"]').allInnerTexts();
      check(`${id}: ${caso.nota ? 'una nota dice que la ficha D y L4 no se comparan y que «Cumple» no valida el diseño de la ficha' : 'sin nota de magnitudes no comparadas'}`, caso.nota ? nota.length === 1 && /La ficha D y L4 no se comparan/.test(nota[0]) && /«Cumple» en este caso no valida el diseño de la ficha/.test(nota[0]) : nota.length === 0, { nota });
      const fuente = await page.locator('[data-testid="wall-case-source"]').innerText();
      check(`${id}: la fuente dice la página o «página no indicada en la fuente consultada»`, caso.pagina.test(fuente), { fuente });
      if (i === 2) check(`${id}: cada cifra de la columna Fuente dice que no está confirmada en el libro`, filas.every((f) => /no confirmada en el libro/.test(f[6])), { fuentes: filas.map((f) => f[6]).slice(0, 3) });
      if (i === 3) {
        const d7 = filas.find((f) => f[0].startsWith('FS al volcamiento'));
        check(`${id}: FS al volcamiento: publicado 2,58, calculado 2,5844, diferencia +0,17 %, tolerancia 1 %`, d7 !== undefined && d7[1] === '2,58' && d7[2] === '2,5844' && d7[3] === '+0,17' && d7[4] === '1', { d7 });
      }
      if (i === 0) {
        const a3 = filas.find((f) => f[0].startsWith('TH1'));
        check(`${id}: T_H1 con subíndice real: «TH1 (kN/m)», publicado 168, calculado 168,49`, a3 !== undefined && a3[0] === 'TH1 (kN/m)' && a3[1] === '168' && a3[2] === '168,49', { a3 });
        check(`${id}: el rótulo lleva <sub> y no «_»`, (await page.locator('[data-testid="wall-cases-table"] tbody th sub').count()) >= 8, {});
      }
      if (i === 4) {
        const e3 = filas.find((f) => f[0].startsWith('TH1'));
        check(`${id}: 0.3, T_H1 por áreas tributarias (loads.tributary.anchors[0]): «TH1 (kN/m)», publicado 168, calculado 168,49`, e3 !== undefined && e3[0] === 'TH1 (kN/m)' && e3[1] === '168' && e3[2] === '168,49', { e3 });
      }
      if (i === 5) {
        const f2 = filas.map((f) => [f[1], f[2]]);
        check(`${id}: 0.3, σ′1 = 16,27 y σ′2 = 35,97 kPa publicados, calculados 16,267 y 35,97 (mismo nivel de agua a ambos lados)`, JSON.stringify(f2) === JSON.stringify([['16,27', '16,267'], ['35,97', '35,97']]), { f2 });
      }
      if (i === 7) {
        check(`${id}: 0.3, FS de fondo publicado 2,86, calculado 2,8607 (el recálculo de E0-a)`, filas[0]?.[1] === '2,86' && filas[0]?.[2] === '2,8607', { fila: filas[0] });
      }
      if (i === 9) {
        const q = filas.find((f) => f[0].startsWith('Q (empuje)'));
        check(`${id}: Caltrans: Q = 26,0 kip/ft en kN/m con tolerancia de ±0,06 kip/ft (0,23 %, E8 D-4), «Cumple»`, q !== undefined && q[0] === 'Q (empuje) (kN/m)' && q[1] === '379,441' && q[2] === '378,71' && q[4] === '0,23' && q[5] === 'Cumple', { q });
        // MB3-E13 H-B2: q·b (3,15 kip/ft) y S (15,0 kip/ft) también se comparan: seis filas, todas «Cumple».
        const qb = filas.find((f) => f[0].startsWith('q·b'));
        const corte = filas.find((f) => f[0].startsWith('S (corte)'));
        check(`${id}: Caltrans: q·b = 3,15 kip/ft y S = 15,0 kip/ft en kN/m, «Cumple»`, qb !== undefined && qb[1] === '45,971' && qb[5] === 'Cumple' && corte !== undefined && corte[1] === '218,909' && corte[5] === 'Cumple', { qb, corte });
        check(`${id}: Caltrans: FS de fondo 1,54 publicado y 1,5376 calculado`, filas[0]?.[1] === '1,54' && filas[0]?.[2] === '1,5376', { fila: filas[0] });
      }
      const guionBajo = await underscoreText(page);
      check(`${id}: sin «_» visible fuera de code, pre y textarea`, guionBajo.length === 0, { guionBajo: guionBajo.slice(0, 5) });
      const desborda = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(`${id}: la página no se desborda a lo ancho`, desborda <= 1, { desborda });
      await axeSerio(page, id);
      if (i === 0 || i === 3) await captura(page, `${etiqueta.replace(' ', '-')}-muros-${i}`);
    }

    // ── Cambiar de caso borra el resultado; volver a «Taludes» deja la vista de siempre ──
    await page.selectOption('[data-testid="wall-case-select"]', { index: 1 });
    check(`${etiqueta}: al elegir otro caso se borra la tabla del anterior`, (await page.locator('[data-testid="wall-cases-table"]').count()) === 0, {});
    await radioTaludes.check();
    await page.getByText('Métodos', { exact: true }).waitFor({ state: 'visible' });
    check(`${etiqueta}: volver a «Taludes» deja la vista del talud (métodos y «Medir»)`, (await page.locator('[data-testid="wall-cases-view"]').count()) === 0 && (await page.getByRole('button', { name: /^Medir/ }).count()) > 0, {});
    await axeSerio(page, `${etiqueta}: de vuelta en «Taludes»`);
    check(`${etiqueta}: sin errores de consola, de página ni respuestas HTTP ≥ 400`, errores.length === 0, { errores: errores.slice(0, 4) });
  } catch (error) {
    check(`${etiqueta}: el recorrido termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 400) });
    await captura(page, `${etiqueta.replace(' ', '-')}-error`).catch(() => {});
  } finally {
    await ctx.close();
  }
}

/** Un contexto limpio (sin service worker: los chunks se piden a la red) con el tema, el ancho y la lista de errores del recorrido. */
async function contexto(browser, { tema }, vp) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, colorScheme: tema, serviceWorkers: 'block' });
  await ctx.addInitScript((t) => {
    try {
      localStorage.setItem('ogs.theme.v1', t);
      localStorage.setItem('ogs.onboarding.v1', 'seen');
    } catch {
      /* sin almacenamiento */
    }
  }, tema);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const errores = [];
  const respuestas = [];
  page.on('pageerror', (e) => errores.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    // Un chunk abortado a propósito (el camino de error) deja un «Failed to load resource» o un rechazo de `import()`: no es un fallo.
    if (m.type() === 'error' && !/Failed to load resource|dynamically imported module|net::ERR_FAILED/.test(m.text())) errores.push(`console: ${m.text().slice(0, 200)}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400) errores.push(`http ${r.status()}: ${new URL(r.url()).pathname}`);
    if (/\/assets\/[^?]*\.js(\?.*)?$/.test(new URL(r.url()).pathname)) {
      respuestas.push(
        r
          .body()
          .then((b) => ({ path: new URL(r.url()).pathname, ejemplos: b.includes(MARCA_EJEMPLOS_03), anchored: b.includes(MARCA_03) }))
          .catch(() => null),
      );
    }
  });
  return { ctx, page, errores, pedidos: async () => (await Promise.all(respuestas)).filter(Boolean) };
}

/** Un `route` que retiene (o aborta) las respuestas de scripts con el texto de los ejemplos 0.3, y las deja pasar al liberarse. */
async function retenerEjemplos03(page, { abortar = false } = {}) {
  let liberar = () => {};
  const compuerta = new Promise((r) => (liberar = r));
  await page.route(/\/assets\/[^?]*\.js(\?.*)?$/, async (route) => {
    const res = await route.fetch();
    const body = await res.body();
    if (!body.includes(MARCA_EJEMPLOS_03)) return route.fulfill({ response: res, body });
    if (abortar) return route.abort('failed');
    await compuerta;
    return route.fulfill({ response: res, body });
  });
  return liberar;
}

/** MB3-E9 E-7: los ejemplos de la 0.3 en el selector «Ejemplo publicado» de la página de muros y en el «Archivo» del editor (diferidos). */
async function recorridoEjemplos03(browser, t, vp) {
  const etiqueta = `${t.tag} ${vp.w} · ejemplos 0.3`;
  const muros = new URL('?herramienta=muros', BASE).toString();
  const ejemplo = EJEMPLOS_03[3]; // Das ej. 10.3: el de fondo
  // ── Página de muros: el grupo, la espera accesible, el documento y el chunk 0.3 ──
  {
    const { ctx, page, errores, pedidos } = await contexto(browser, t, vp);
    try {
      const liberar = await retenerEjemplos03(page);
      await page.goto(muros, { waitUntil: 'load' });
      await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
      await page.waitForFunction(() => /Motor ogs-wall \d/.test(document.body.innerText), null, { timeout: 60000 });
      await page.getByRole('button', { name: 'Archivo', exact: true }).click();
      const grupo = await page.locator('#wall-example optgroup[label="Muro continuo anclado"] option').evaluateAll((os) => os.map((o) => [o.value, o.textContent]));
      check(`${etiqueta}: el selector «Ejemplo publicado» lista el grupo «Muro continuo anclado» con los seis ejemplos`, JSON.stringify(grupo) === JSON.stringify(EJEMPLOS_03.map((e) => [e.file, e.titulo])), { grupo });
      const antes = await pedidos();
      check(`${etiqueta}: antes de elegir uno no se pide el texto de los ejemplos 0.3 ni el chunk de la 0.3`, !antes.some((r) => r.ejemplos || r.anchored), { antes: antes.filter((r) => r.ejemplos || r.anchored) });
      await page.selectOption('#wall-example', ejemplo.file);
      await page.waitForFunction(() => document.querySelector('#wall-example')?.getAttribute('aria-busy') === 'true', null, { timeout: 10000 });
      const espera = await page.evaluate(() => [...document.querySelectorAll('[role="status"]')].map((e) => e.textContent.trim()).filter((t) => /Cargando el ejemplo/.test(t)));
      check(`${etiqueta}: mientras llega el texto, el selector está aria-busy y un role="status" dice «Cargando el ejemplo…»`, espera.length === 1 && espera[0] === 'Cargando el ejemplo…', { espera });
      check(`${etiqueta}: mientras llega, el documento no cambia («Documento nuevo o editado» o el anterior) y no hay error`, (await page.locator('[role="alert"]', { hasText: 'No se pudo cargar' }).count()) === 0, {});
      liberar();
      await page.waitForFunction((f) => document.querySelector('#wall-example')?.value === f && !document.querySelector('#wall-example')?.hasAttribute('aria-busy'), ejemplo.file, { timeout: 60000 });
      await page.waitForFunction((t) => document.body.innerText.includes(`Ejemplo: ${t}`), TITULO_DOC[ejemplo.file], { timeout: 60000 });
      // El núcleo pinta «Ejemplo: …» antes de que llegue el chunk de la 0.3 (`import('./anchored/module')`): se espera la red quieta.
      await page.waitForLoadState('networkidle', { timeout: 60000 }).catch(() => {});
      const despues = await pedidos();
      check(`${etiqueta}: abrir el ejemplo pide su texto (una vez) y el chunk de la 0.3, y sale de «Cargando el ejemplo…»`, despues.filter((r) => r.ejemplos).length === 1 && despues.some((r) => r.anchored) && (await page.getByText('Cargando el ejemplo…').count()) === 0, { despues: despues.filter((r) => r.ejemplos || r.anchored) });
      const cuerpo = await page.evaluate(() => document.body.innerText);
      check(`${etiqueta}: el documento abierto es el ejemplo: la barra de estado dice «Ejemplo: <título>», sin «Tipo no admitido»`, !/Tipo no admitido/.test(cuerpo) && cuerpo.includes(`Ejemplo: ${TITULO_DOC[ejemplo.file]}`), {});
      await page.getByRole('button', { name: 'Calcular', exact: true }).click();
      await page.waitForFunction(() => /^Calculado/.test(document.querySelector('[data-testid="run-status"]')?.textContent ?? ''), null, { timeout: 60000 });
      check(`${etiqueta}: «Calcular» sobre el ejemplo da «Calculado…»`, true, {});
      const desborda = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(`${etiqueta}: la página de muros con el ejemplo 0.3 no desborda a lo ancho`, desborda <= 1, { desborda });
      await axeSerio(page, `${etiqueta}: página de muros con el ejemplo`);
      await captura(page, `${t.tag}-${vp.w}-ejemplo03`);
      check(`${etiqueta}: sin errores de consola, de página ni respuestas HTTP ≥ 400`, errores.length === 0, { errores: errores.slice(0, 4) });
    } catch (error) {
      check(`${etiqueta}: el recorrido de la página de muros termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 400) });
      await captura(page, `${t.tag}-${vp.w}-ejemplo03-error`).catch(() => {});
    } finally {
      await ctx.close();
    }
  }
  // ── Página de muros: si el texto no llega, un error legible y el documento no cambia ──
  {
    const { ctx, page, errores } = await contexto(browser, t, vp);
    try {
      await retenerEjemplos03(page, { abortar: true });
      await page.goto(muros, { waitUntil: 'load' });
      await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
      await page.waitForFunction(() => /Motor ogs-wall \d/.test(document.body.innerText), null, { timeout: 60000 });
      await page.getByRole('button', { name: 'Archivo', exact: true }).click();
      const valorAntes = await page.locator('#wall-example').inputValue();
      await page.selectOption('#wall-example', EJEMPLOS_03[0].file);
      const alerta = page.locator('[role="alert"]', { hasText: 'No se pudo cargar' });
      await alerta.waitFor({ state: 'visible', timeout: 30000 });
      const texto = (await alerta.innerText()).trim();
      check(`${etiqueta}: si el texto no llega, un role="alert" dice «No se pudo cargar «FHWA ej. 1». Revise la conexión.»`, texto === 'No se pudo cargar «FHWA ej. 1». Revise la conexión.', { texto });
      check(`${etiqueta}: tras el error el selector sale de aria-busy y el documento sigue siendo el mismo`, !(await page.locator('#wall-example').evaluate((e) => e.hasAttribute('aria-busy'))) && (await page.locator('#wall-example').inputValue()) === valorAntes && (await page.getByText('Cargando el ejemplo…').count()) === 0, { valorAntes });
      await axeSerio(page, `${etiqueta}: página de muros con el error`);
      check(`${etiqueta}: el camino de error no deja errores de página`, errores.every((e) => !e.startsWith('pageerror')), { errores: errores.slice(0, 4) });
    } catch (error) {
      check(`${etiqueta}: el camino de error de la página de muros termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 400) });
    } finally {
      await ctx.close();
    }
  }
  // ── Editor de taludes: el selector «Abrir un ejemplo de muro» del menú «Archivo» ──
  {
    const { ctx, page, errores, pedidos } = await contexto(browser, t, vp);
    try {
      const liberar = await retenerEjemplos03(page);
      await page.goto(BASE, { waitUntil: 'load' });
      await page.waitForFunction(() => /ogs-core/.test(document.querySelector('[data-testid="engine-banner"]')?.textContent ?? ''), null, { timeout: 60000 });
      await page.getByRole('button', { name: 'Archivo', exact: true }).click();
      const select = page.getByLabel('Abrir un ejemplo de muro', { exact: true });
      const grupo = await select.locator('optgroup[label="Muro continuo anclado"] option').evaluateAll((os) => os.map((o) => o.value));
      check(`${etiqueta}: el editor lista el grupo «Muro continuo anclado» con los seis ejemplos en «Abrir un ejemplo de muro»`, JSON.stringify(grupo) === JSON.stringify(EJEMPLOS_03.map((e) => e.file)), { grupo });
      const antes = await pedidos();
      check(`${etiqueta}: el editor no pide el texto de los ejemplos 0.3 ni el chunk de la 0.3 al abrirse`, !antes.some((r) => r.ejemplos || r.anchored), {});
      await select.selectOption(EJEMPLOS_03[4].file);
      await page.waitForFunction(() => /Cargando el ejemplo…/.test(document.querySelector('[data-testid="live-polite"]')?.textContent ?? ''), null, { timeout: 10000 });
      const viva = await page.locator('[data-testid="live-polite"]').innerText();
      check(`${etiqueta}: en el editor, mientras llega el texto la región viva dice «Cargando el ejemplo…»`, /Cargando el ejemplo…/.test(viva), { viva });
      liberar();
      await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
      await page.waitForFunction((t) => document.body.innerText.includes(`Ejemplo: ${t}`), TITULO_DOC[EJEMPLOS_03[4].file], { timeout: 60000 });
      await page.waitForLoadState('networkidle', { timeout: 60000 }).catch(() => {});
      const despues = await pedidos();
      check(`${etiqueta}: el ejemplo abierto desde el editor queda elegido en «Ejemplo publicado» de la página de muros`, (await page.locator('#wall-example').inputValue()) === EJEMPLOS_03[4].file, { valor: await page.locator('#wall-example').inputValue() });
      check(`${etiqueta}: elegir uno desde el editor abre la página de muros con el documento 0.3 (y pide el chunk de la 0.3)`, despues.some((r) => r.anchored) && despues.filter((r) => r.ejemplos).length === 1, { despues: despues.filter((r) => r.ejemplos || r.anchored) });
      check(`${etiqueta}: sin errores de consola, de página ni respuestas HTTP ≥ 400 (editor)`, errores.length === 0, { errores: errores.slice(0, 4) });
    } catch (error) {
      check(`${etiqueta}: el recorrido del editor termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 400) });
      await captura(page, `${t.tag}-${vp.w}-editor-ejemplo03-error`).catch(() => {});
    } finally {
      await ctx.close();
    }
  }
  // ── Editor: si el texto no llega, un aviso de error y el talud sigue ahí ──
  {
    const { ctx, page } = await contexto(browser, t, vp);
    try {
      await retenerEjemplos03(page, { abortar: true });
      await page.goto(BASE, { waitUntil: 'load' });
      await page.waitForFunction(() => /ogs-core/.test(document.querySelector('[data-testid="engine-banner"]')?.textContent ?? ''), null, { timeout: 60000 });
      await page.getByRole('button', { name: 'Archivo', exact: true }).click();
      await page.getByLabel('Abrir un ejemplo de muro', { exact: true }).selectOption(EJEMPLOS_03[1].file);
      await page.getByText('No se pudo cargar «Das ej. 9.5». Revise la conexión.').first().waitFor({ state: 'visible', timeout: 30000 });
      check(`${etiqueta}: en el editor, si el texto no llega, un aviso dice «No se pudo cargar «Das ej. 9.5». Revise la conexión.» y no se cambia de página`, (await page.locator('[data-testid="wall-app"]').count()) === 0, {});
    } catch (error) {
      check(`${etiqueta}: el camino de error del editor termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 400) });
    } finally {
      await ctx.close();
    }
  }
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
try {
  for (const t of TEMAS) {
    for (const vp of ANCHOS) {
      await recorrido(browser, t, vp);
      await recorridoEjemplos03(browser, t, vp);
    }
  }
} finally {
  await browser.close();
}
const fallos = resultados.filter((r) => !r.ok).length;
console.log(`RESUMEN ${resultados.length - fallos}/${resultados.length} OK, ${fallos} FAIL`);
process.exit(fallos > 0 ? 1 : 0);
