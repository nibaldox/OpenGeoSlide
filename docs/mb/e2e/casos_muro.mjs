// Guion e2e de los casos de verificación de muros (MB-E28, P3-K): la vista «Casos de verificación» con el filtro
// «Taludes | Muros», en claro y oscuro, a 1440 y a 390.
//
// Comprueba, en cada tema y ancho:
//   - el filtro: «Taludes» es lo de hoy (métodos, «Medir», sección); «Muros» lista los cuatro casos, sin esos controles;
//   - los cuatro casos calculan con todos sus checks «Cumple» y el número de filas esperado (13, 6, 14 y 7), con las
//     columnas Magnitud, Publicado, Calculado, Diferencia (%), Tolerancia (%), Estado y Fuente y «Magnitudes publicadas que no se comparan»;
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
];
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
    check(`${etiqueta}: el selector lista los cuatro casos de muro`, opciones.length === 4 && CASOS.every((c, i) => c.titulo.test(opciones[i] ?? '')), { opciones });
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

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
try {
  for (const t of TEMAS) {
    for (const vp of ANCHOS) await recorrido(browser, t, vp);
  }
} finally {
  await browser.close();
}
const fallos = resultados.filter((r) => !r.ok).length;
console.log(`RESUMEN ${resultados.length - fallos}/${resultados.length} OK, ${fallos} FAIL`);
process.exit(fallos > 0 ? 1 : 0);
