// Guion e2e del puente talud → muro (MB-E24, modelo A fase 3, P3-T). En el menú «Archivo» del talud, «Diseñar un muro desde
// este talud…» abre un diálogo con el tipo de muro y la tabla de mapeo (se copia, se convierte, no se traslada, bloquea).
// Comprueba, en claro y oscuro, a 1440 y a 390 de ancho:
//   - el ítem del menú y el diálogo con ACADS 1(a), que tiene c′ = 3 y bloquea (columnas, tipo por omisión, filas, texto de
//     bloqueo, «Crear el muro» deshabilitado) y lo que cambia con cada tipo;
//   - axe sin violaciones serias ni críticas con el diálogo abierto;
//   - «Ir al campo» cierra el diálogo y deja el foco en c′ del material;
//   - con c′ = 0 y un sismo (k_h = 0,15; k_v = 0,05) se desbloquea; «Seguir editando» conserva el talud y «Descartar cambios»
//     crea el muro, que tiene los valores mapeados en sus campos (`wf-<ruta>`), el título nuevo, el aviso de origen, el chip
//     «Faltan N datos» y k_v invertido (−0,05);
//   - el aviso del muro nuevo dice «…se invirtió el signo de k<sub>v</sub> (en el muro, positivo hacia arriba)…» con subíndice real
//     (MB-E26.1); ningún paso del muro nuevo queda en rojo por datos que faltan (MB-E26.4); ningún texto visible lleva «_» fuera de
//     `<code>` (MB-E26.2); k_h y k_v usan la misma familia tipográfica y el resumen de un k_v negativo usa «−» (MB-E26.5);
//   - MB-E31.9: con agua, con la región rígida de un muro, con un segundo estrato bajo el fondo y con sismo y carga parcial: el
//     texto del agua, el bloqueo del talud creado desde un muro, el del suelo bajo el fondo y lo que el aviso del muro nombra;
//   - MB-E32.6 (P3-S2): el suelo sale de la intersección exacta de las regiones con el retenido y el bajo el fondo: una capa de 0,20 m
//     bajo el fondo, una veta de 0,35 m entre los puntos del muestreo anterior, arcilla bajo una tablestaca y capas laterales en el
//     retenido bloquean con los nombres de los materiales; dos regiones del mismo material no bloquean;
//   - sin errores de consola ni de página.
//
// Chrome headless con playwright-core (la carpeta OGS_Q lo tiene instalado, con axe-core).
// Uso: OGS_URL=http://127.0.0.1:5228/ OGS_Q=<carpeta con playwright-core y axe-core> node docs/mb/e2e/puente.mjs
// Variables: OGS_URL (por omisión http://127.0.0.1:5195/), OGS_Q (por omisión $TMPDIR/mb-e2e/Q), OGS_CHROME (Chrome; por
// omisión /usr/bin/google-chrome-stable), OUT (por omisión $TMPDIR/puente; escribe `puente.json` y las capturas).
// Salida: una línea OK/FAIL por comprobación y un RESUMEN. Código 0 si no hay FAIL.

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
const OUT = process.env.OUT ?? path.join(TMP, 'puente');
const CHROME = process.env.OGS_CHROME ?? '/usr/bin/google-chrome-stable';
mkdirSync(OUT, { recursive: true });

const TEMAS = ['dark', 'light'];
const ANCHOS = [
  { w: 1440, h: 900 },
  { w: 390, h: 844 },
];
const TIPOS = {
  cantilever_retaining: 'Muro en voladizo',
  soldier_pile_lagging: 'Muro berlinés anclado',
  cantilever_sheet_pile: 'Tablestaca en voladizo',
  earth_thrust: 'Empuje sísmico',
};
/** Filas que bloquean con ACADS 1(a) (c′ = 3) en cada tipo: el suelo retenido y, en el berlinés, también el de bajo el fondo. */
const BLOQUEOS_ACADS = { 'Muro en voladizo': 1, 'Muro berlinés anclado': 2, 'Tablestaca en voladizo': 1, 'Empuje sísmico': 1 };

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
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid="editor-app"]', { timeout: 60000 });
  return { ctx, page };
}

/** Axe (wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa): violaciones serias o críticas del documento actual. */
async function axeSerious(page) {
  if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ content: readFileSync(AXE, 'utf8') });
  return page.evaluate(async () => {
    const r = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
      resultTypes: ['violations'],
    });
    return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id} (${v.impact}, ${v.nodes.length})`);
  });
}

const ITEM = 'Diseñar un muro desde este talud…';
async function abrirPuente(page) {
  await page.getByRole('button', { name: 'Archivo', exact: true }).click();
  await page.getByRole('button', { name: ITEM, exact: true }).click();
  await page.locator('[data-testid="bridge-dialog"]').waitFor({ state: 'visible' });
  await page.waitForTimeout(200);
}

const dialogo = (page) => page.locator('[data-testid="bridge-dialog"]');
const filas = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="bridge-table"] tbody tr')].map((tr) => ({
      id: tr.getAttribute('data-row'),
      estado: tr.getAttribute('data-status'),
      texto: tr.innerText.replace(/\s+/g, ' ').trim(),
    })),
  );
const crear = (page) => dialogo(page).getByRole('button', { name: 'Crear el muro', exact: true });
const focoActual = (page) =>
  page.evaluate(() => {
    const a = document.activeElement;
    return a ? { tag: a.tagName, path: a.getAttribute('data-path'), dentroDeDialogo: !!a.closest('dialog') } : null;
  });
const valueById = (page, id) => page.evaluate((i) => document.getElementById(i)?.value ?? null, id);
const chipText = (page) => page.evaluate(() => document.querySelector('[data-testid="run-status"]')?.textContent.trim() ?? null);
const sinDesborde = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

/** Los «_» en el texto visible de la página, sin el contenido de `<code>` (rutas de campo), `<pre>` ni `<textarea>` (el JSON del documento). */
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
/** Estado (`data-status`) y resumen de cada paso de la barra «Modelo» del muro. */
const estadosDePasos = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[id^="wa-tab-"]')].map((t) => ({ paso: t.id.slice(7), estado: t.getAttribute('data-status'), resumen: t.closest('.ua-step-row')?.querySelector('.ua-step-sub')?.textContent.trim() ?? '' })),
  );
/** Recorre los pasos y las vistas del muro y junta los «_» visibles. */
async function guionesBajosEnTodo(page) {
  const out = [];
  for (const sel of ['[id^="wa-tab-"]', '[id^="wa-view-"]:not([id$="-panel"])']) {
    const ids = await page.evaluate((q) => [...document.querySelectorAll(q)].map((t) => t.id), sel);
    for (const id of ids) {
      await page.locator(`#${id}`).click();
      await page.waitForTimeout(120);
      for (const h of await guionesBajos(page)) out.push(`${id}: ${h}`);
    }
  }
  return [...new Set(out)];
}

async function recorrido(browser, tema, vp) {
  const tag = `${tema === 'dark' ? 'oscuro' : 'claro'} ${vp.w}`;
  const { ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h });
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${n}-${tema === 'dark' ? 'oscuro' : 'claro'}-${vp.w}.png`) });
  try {
    // 1. El ítem del menú y el diálogo con ACADS 1(a).
    await page.getByRole('button', { name: 'Archivo', exact: true }).click();
    const item = page.getByRole('button', { name: ITEM, exact: true });
    const itemOk = (await item.count()) === 1;
    const orden = await page.evaluate(() => {
      const menu = document.querySelector('.dd-menu:popover-open');
      const textos = menu ? [...menu.querySelectorAll('button')].map((b) => b.textContent.trim()) : [];
      return { textos, iNuevoMuro: textos.indexOf('Muro'), iPuente: textos.findIndex((t) => t.startsWith('Diseñar un muro')), iAbrir: textos.indexOf('Abrir') };
    });
    check(`${tag}: Archivo tiene «${ITEM}» después del bloque «Nuevo» y antes de «Abrir»`, itemOk && orden.iPuente > orden.iNuevoMuro && orden.iPuente < orden.iAbrir, orden);
    await item.click();
    await dialogo(page).waitFor({ state: 'visible' });
    await page.waitForTimeout(250);

    const titulo = await page.locator('dialog[open] h2').first().textContent();
    check(`${tag}: el diálogo se titula «Diseñar un muro desde este talud»`, titulo?.trim() === 'Diseñar un muro desde este talud', { titulo });

    const radios = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="bridge-dialog"] fieldset input[type="radio"]')].map((r) => ({ texto: r.closest('label')?.textContent.trim(), marcado: r.checked })),
    );
    check(
      `${tag}: los cuatro tipos con sus títulos y «Muro en voladizo» por omisión`,
      radios.map((r) => r.texto).join('|') === Object.values(TIPOS).join('|') && radios.filter((r) => r.marcado).map((r) => r.texto).join() === 'Muro en voladizo',
      { radios },
    );
    const columnas = await page.evaluate(() => [...document.querySelectorAll('[data-testid="bridge-table"] thead th')].map((t) => t.textContent.trim()));
    check(`${tag}: la tabla tiene las columnas Dato, En el talud, En el muro y Estado`, columnas.join('|') === 'Dato|En el talud|En el muro|Estado', { columnas });

    const f = await filas(page);
    const c = f.find((x) => x.id === 'retained-c');
    check(`${tag}: c′ = 3,0 kPa bloquea, con el motivo y «Ir al campo»`, !!c && c.estado === 'block' && /Bloquea/.test(c.texto) && /c′ = 0/.test(c.texto) && /Ir al campo/.test(c.texto), { fila: c?.texto });
    const estados = f.map((x) => x.estado);
    check(
      `${tag}: las filas tienen los estados que corresponden (se copia, no se traslada, bloquea; «se convierte» llega con k_v, MB-E31.9: la H del voladizo ya no se convierte)`,
      ['copy', 'skip', 'block'].every((e) => estados.includes(e)),
      { estados },
    );
    const h = f.find((x) => x.id === 'height');
    check(`${tag}: H = 10,00 m (35,00 − 25,00) y en el voladizo «No se traslada»: no hay campo de altura total (MB-E31.9)`, !!h && /10,00 m/.test(h.texto) && h.estado === 'skip' && /No se traslada: el voladizo no tiene un campo de altura total; escriba la altura del vástago y el espesor de la base \(H = 10,00 m/.test(h.texto), { fila: h?.texto });
    check(`${tag}: la búsqueda del talud «No se traslada»`, f.some((x) => x.id === 'search' && x.estado === 'skip'), {});
    check(`${tag}: «Crear el muro» deshabilitado y el texto dice cuántas filas bloquean`, (await crear(page).isDisabled()) && ((await page.locator('[data-testid="bridge-blocked"]').textContent()) ?? '').trim() === '1 fila bloquea el muro.', {
      texto: await page.locator('[data-testid="bridge-blocked"]').textContent(),
    });
    check(`${tag}: la página no desborda con el diálogo abierto`, await sinDesborde(page), {});
    await shot('puente-bloqueado');

    // El estado de cada fila cambia con el tipo.
    const porTipo = {};
    for (const [kind, nombre] of Object.entries(TIPOS)) {
      await dialogo(page).getByRole('radio', { name: nombre, exact: true }).check();
      await page.waitForTimeout(80);
      const fs = await filas(page);
      porTipo[nombre] = { bloquean: fs.filter((x) => x.estado === 'block').length, filas: fs.length, texto: ((await page.locator('[data-testid="bridge-blocked"]').textContent()) ?? '').trim(), kind };
    }
    check(
      `${tag}: con cada tipo cambia la tabla y el recuento de filas que bloquean (ACADS: ${JSON.stringify(BLOQUEOS_ACADS)})`,
      Object.entries(BLOQUEOS_ACADS).every(([n, b]) => porTipo[n].bloquean === b) && porTipo['Muro berlinés anclado'].texto === '2 filas bloquean el muro.',
      { porTipo },
    );
    await dialogo(page).getByRole('radio', { name: 'Muro en voladizo', exact: true }).check();

    // axe con el diálogo abierto.
    const violaciones = await axeSerious(page);
    check(`${tag}: axe sin violaciones serias ni críticas con el diálogo abierto`, violaciones.length === 0, { violaciones });

    // 2. Cancelar cierra y deja el talud.
    await dialogo(page).getByRole('button', { name: 'Cancelar', exact: true }).click();
    await page.waitForTimeout(150);
    check(`${tag}: «Cancelar» cierra el diálogo y el talud sigue abierto`, (await dialogo(page).count()) === 0 && (await page.locator('[data-testid="editor-app"]').count()) === 1, {});

    // 3. «Ir al campo»: cierra el diálogo y deja el foco en c′.
    await abrirPuente(page);
    await dialogo(page).getByRole('button', { name: /Ir al campo/ }).first().click();
    await page.waitForFunction(() => document.activeElement?.getAttribute('data-path') === '/materials/0/cohesion', null, { timeout: 8000 }).catch(() => {});
    const foco = await focoActual(page);
    check(`${tag}: «Ir al campo» cierra el diálogo y deja el foco en c′ del material`, (await dialogo(page).count()) === 0 && foco?.path === '/materials/0/cohesion' && !foco.dentroDeDialogo, { foco });
    await shot('ir-al-campo');

    // 4. Con c′ = 0 y sismo, el puente se desbloquea.
    const cohesion = page.locator('[data-path="/materials/0/cohesion"]');
    await cohesion.fill('0');
    await cohesion.press('Tab');
    await page.locator('#ea-tab-seismic').click();
    await page.locator('[data-path="/analysis/seismic/kh"]').fill('0,15');
    await page.locator('[data-path="/analysis/seismic/kv"]').fill('0,05');
    await page.locator('[data-path="/analysis/seismic/kv"]').press('Tab');
    await abrirPuente(page);
    const f2 = await filas(page);
    const kv = f2.find((x) => x.id === 'kv');
    check(
      `${tag}: con c′ = 0 no bloquea nada, «Crear el muro» se habilita y no hay texto de bloqueo`,
      f2.every((x) => x.estado !== 'block') && (await crear(page).isEnabled()) && (await page.locator('[data-testid="bridge-blocked"]').count()) === 0,
      { estados: f2.map((x) => x.estado) },
    );
    check(
      `${tag}: k_v se convierte y la fila lo dice con flechas: «talud: ↓ positivo hacia abajo → muro: ↑ positivo hacia arriba»`,
      !!kv && kv.estado === 'convert' && kv.texto.includes('talud: ↓ positivo hacia abajo → muro: ↑ positivo hacia arriba') && /0,050/.test(kv.texto) && /−0,050/.test(kv.texto),
      { fila: kv?.texto },
    );
    check(`${tag}: k_h se copia`, f2.some((x) => x.id === 'kh' && x.estado === 'copy' && /0,150/.test(x.texto)), {});
    await shot('puente-desbloqueado');
    const violaciones2 = await axeSerious(page);
    check(`${tag}: axe sin violaciones serias ni críticas con el diálogo desbloqueado`, violaciones2.length === 0, { violaciones: violaciones2 });

    // 5. Crear: con cambios sin guardar pide la confirmación (MB-E20); «Seguir editando» conserva el talud.
    await crear(page).click();
    const confirmar = page.getByRole('alertdialog');
    await confirmar.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    const pidio = (await confirmar.count()) === 1;
    if (pidio) await confirmar.getByRole('button', { name: 'Seguir editando', exact: true }).click();
    await page.waitForTimeout(250);
    check(`${tag}: con cambios sin guardar pide confirmar; «Seguir editando» conserva el talud y el diálogo`, pidio && (await page.locator('[data-testid="editor-app"]').count()) === 1 && (await dialogo(page).count()) === 1, { pidio });

    // 6. «Descartar cambios»: el muro nuevo, con los datos mapeados.
    await crear(page).click();
    await confirmar.waitFor({ state: 'visible', timeout: 5000 });
    await confirmar.getByRole('button', { name: 'Descartar cambios', exact: true }).click();
    await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
    await page.waitForTimeout(300);
    check(`${tag}: el talud se cierra y se abre el muro en voladizo`, (await page.locator('[data-testid="editor-app"]').count()) === 0 && /Muro en voladizo/.test((await page.locator('p.app-sub').textContent()) ?? ''), {
      subtitulo: await page.locator('p.app-sub').textContent(),
    });

    const avisoDom = await page.evaluate(() => {
      const hit = [...document.querySelectorAll('.banner[role="status"]')].find((e) => /^Muro creado desde el talud/.test(e.textContent.trim()));
      return hit ? { texto: hit.textContent.trim(), html: hit.innerHTML, subs: [...hit.querySelectorAll('sub')].map((x) => x.textContent) } : null;
    });
    const aviso = avisoDom?.texto ?? null;
    const m = /^Muro creado desde el talud «(ACADS 1\(a\)[^»]*)»: se copiaron (\d+) datos y se invirtió el signo de kv \(en el muro, positivo hacia arriba\)\. No se trasladó: la altura total \(H = 10,00 m: escriba la altura del vástago y el espesor de la base\)\. Complete los (\d+) datos que faltan\.$/.exec(aviso ?? '');
    check(`${tag}: el aviso nombra el talud, los datos copiados (7), la inversión del signo de kv, la altura que no se trasladó y los que faltan`, !!m && m[2] === '7', { aviso });
    check(
      `${tag}: el aviso pinta k con v en subíndice real: sin «k_v» ni «k v» en el DOM`,
      !!avisoDom && avisoDom.html.includes('k<sub>v</sub>') && avisoDom.subs.join() === 'v' && !/k_v|k v/.test(avisoDom.texto) && !avisoDom.html.includes('_'),
      { html: avisoDom?.html.slice(0, 200) },
    );
    const chip = await chipText(page);
    check(`${tag}: el chip dice «Faltan N datos» con los mismos N que el aviso`, !!m && chip === `Faltan ${m[3]} datos`, { chip, aviso: m?.[3] });

    // MB-E26.4: a los pasos solo les faltan datos; ninguno queda en rojo («error») sin un valor inválido (el muro nuevo no tiene ninguno).
    const pasos = await estadosDePasos(page);
    check(`${tag}: ningún paso del muro nuevo queda en rojo: solo faltan datos`, pasos.length === 6 && pasos.every((p) => p.estado !== 'error'), { pasos });
    check(`${tag}: «Interfaz y pasivo» con «Faltan 2 datos» usa el estado de faltante`, pasos.find((p) => p.paso === 'interfaz')?.estado === 'empty' && pasos.find((p) => p.paso === 'interfaz')?.resumen === 'Faltan 2 datos', { pasos });

    const estado = await page.evaluate(() => document.querySelector('[data-testid="file-status"]')?.textContent ?? '');
    check(`${tag}: el título del muro es «Muro desde «<título del talud>»» y el documento está sin guardar`, !!m && estado.includes(`Muro desde «${m[1]}»`) && /sin guardar/.test(estado), { estado });

    await page.locator('#wa-tab-relleno').click();
    await page.waitForTimeout(150);
    const relleno = {
      gamma: await valueById(page, 'wf-ground-backfill-unit-weight'),
      phi: await valueById(page, 'wf-ground-backfill-friction-angle'),
      c: await valueById(page, 'wf-ground-backfill-cohesion'),
      gamma2: await valueById(page, 'wf-ground-foundation-unit-weight'),
      phi2: await valueById(page, 'wf-ground-foundation-friction-angle'),
      c2: await valueById(page, 'wf-ground-foundation-cohesion'),
    };
    check(
      `${tag}: el relleno y la cimentación traen γ = 20, φ′ = 19,6 y c′ = 0 del talud`,
      relleno.gamma === '20' && relleno.phi === '19,6' && relleno.c === '0' && relleno.gamma2 === '20' && relleno.phi2 === '19,6' && relleno.c2 === '0',
      relleno,
    );
    await page.locator('#wa-tab-geometria').click();
    await page.waitForTimeout(150);
    const geometria = { altura: await valueById(page, 'wf-wall-stem-height'), base: await valueById(page, 'wf-wall-base-thickness') };
    check(`${tag}: el reparto entre vástago y base queda por completar (vacío)`, geometria.altura === '' && geometria.base === '', geometria);
    await page.locator('#wa-tab-sismo').click();
    await page.waitForTimeout(150);
    const sismo = { kv: await valueById(page, 'wf-seismic-kv'), kh: await valueById(page, 'wf-seismic-kh-list') };
    check(`${tag}: k_v invertido: 0,05 del talud es −0,05 en el muro, y k_h = 0,15`, sismo.kv === '-0,05' && sismo.kh === '0,15', sismo);
    const familias = await page.evaluate(() => ['wf-seismic-kh-list', 'wf-seismic-kv'].map((i) => (document.getElementById(i) ? getComputedStyle(document.getElementById(i)).fontFamily : null)));
    check(`${tag}: el campo de k_h y el de k_v usan la misma familia tipográfica`, !!familias[0] && familias[0] === familias[1], { familias });
    const resumenSismo = (await estadosDePasos(page)).find((p) => p.paso === 'sismo')?.resumen ?? '';
    check(`${tag}: el resumen del paso Sismo escribe el k_v negativo con el signo menos tipográfico (U+2212)`, resumenSismo.includes('\u22120,05') && !resumenSismo.includes('-'), { resumenSismo });
    // MB-E26.2: ningún «_» en el texto visible del muro creado, en ningún paso ni vista.
    const subrayados = await guionesBajosEnTodo(page);
    check(`${tag}: ningún texto visible del muro creado lleva «_» (fuera de <code>)`, subrayados.length === 0, { subrayados: subrayados.slice(0, 5) });
    await page.locator('#wa-tab-sismo').click();
    await page.locator('#wa-view-canvas').click();
    await page.waitForTimeout(150);
    check(`${tag}: la página del muro no desborda`, await sinDesborde(page), {});
    await shot('muro-creado');
  } catch (error) {
    check(`${tag}: el recorrido termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 400) });
    await page.screenshot({ path: path.join(OUT, `error-${tema}-${vp.w}.png`) }).catch(() => {});
  } finally {
    await ctx.close();
  }
}

/** MB-E31.9: documentos del talud que el puente bloquea o que pierden datos, armados desde ACADS 1(a) con c′ = 0. */
function documentosDelTalud() {
  const acads = JSON.parse(readFileSync(path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../apps/web/src/examples/acads1a.json'), 'utf8')).model;
  const base = () => {
    const d = JSON.parse(JSON.stringify(acads));
    d.version = '0.3';
    d.meta = { id: 'puente-datos', title: 'Talud de prueba' };
    d.materials[0].cohesion = 0;
    return d;
  };
  const agua = base();
  agua.water = { unit_weight: 9.81, piezometric_line: [[20, 30], [70, 30]] };
  const estratos = base();
  estratos.materials.push({ id: 'arcilla', name: 'Arcilla', model: 'mohr_coulomb', unit_weight: 19, cohesion: 10, friction_angle: 20 });
  estratos.regions = [
    { material: 'soil', polygon: [[20, 23], [20, 25], [30, 25], [50, 35], [70, 35], [70, 23]] },
    { material: 'arcilla', polygon: [[20, 10], [20, 23], [70, 23], [70, 10]] },
  ];
  const rigido = base();
  rigido.materials.push({ id: 'muro-rigido', name: 'Muro (región rígida)', model: 'mohr_coulomb', unit_weight: 24, cohesion: 5000, friction_angle: 45 });
  rigido.regions = [
    { material: 'soil', polygon: [[20, 22], [20, 25], [30, 25], [50, 35], [70, 35], [70, 22]] },
    { material: 'muro-rigido', polygon: [[20, 20], [20, 22], [70, 22], [70, 20]] },
  ];
  const perdidas = base();
  perdidas.analysis.seismic = { kh: 0.15, kv: 0.05 };
  perdidas.loads = [{ type: 'udl', id: 'q1', x1: 55, x2: 60, q: 15 }];
  return { agua, estratos, rigido, perdidas };
}

async function abrirDocumento(page, nombre, documento) {
  await page.setInputFiles('[data-testid="file-open"]', { name: `${nombre}.ogs.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(documento)) });
  await page.waitForTimeout(500);
}

/** MB-E31.9: el agua, el material rígido, el suelo bajo el fondo y lo que no se traslada, por la interfaz (1440, oscuro). */
async function datosDelTalud(browser) {
  const docs = documentosDelTalud();
  const tag = 'oscuro 1440';
  const { ctx, page } = await open(browser, { theme: 'dark', w: 1440, h: 900 });
  try {
    await abrirDocumento(page, 'agua', docs.agua);
    await abrirPuente(page);
    const porTipo = async (nombre) => {
      await dialogo(page).getByRole('radio', { name: nombre, exact: true }).check();
      await page.waitForTimeout(80);
      return filas(page);
    };
    for (const nombre of ['Muro en voladizo', 'Muro berlinés anclado', 'Empuje sísmico']) {
      const a = (await porTipo(nombre)).find((x) => x.id === 'water');
      check(`${tag}: ${nombre} con agua bloquea y el texto ya no aconseja quitarla: «si el agua es real, use la tablestaca…» (MB-E31.9)`, !!a && a.estado === 'block' && /si el agua es real, use la tablestaca, que sí la admite, y revise aparte lo que esta no traslada/.test(a.texto) && !/quite el agua|quitar el agua/i.test(a.texto), { fila: a?.texto });
    }
    const t = (await porTipo('Tablestaca en voladizo')).find((x) => x.id === 'water');
    check(`${tag}: la tablestaca con agua la traslada («Se convierte»)`, !!t && t.estado === 'convert', { fila: t?.texto });
    await dialogo(page).getByRole('button', { name: 'Cancelar', exact: true }).click();

    await abrirDocumento(page, 'rigido', docs.rigido);
    await abrirPuente(page);
    for (const nombre of ['Muro en voladizo', 'Muro berlinés anclado', 'Tablestaca en voladizo', 'Empuje sísmico']) {
      const fs = await porTipo(nombre);
      const r = fs.find((x) => x.id === 'from-wall');
      check(`${tag}: ${nombre}: un talud con la región «Muro (región rígida)» bloquea con «abra el muro original en lugar de crear otro»`, !!r && r.estado === 'block' && /Este talud se creó desde un muro: abra el muro original en lugar de crear otro\./.test(r.texto) && fs.length === 1 && (await crear(page).isDisabled()), { fila: r?.texto, filas: fs.length });
    }
    await shot(page, 'rigido');
    await dialogo(page).getByRole('button', { name: 'Cancelar', exact: true }).click();

    await abrirDocumento(page, 'estratos', docs.estratos);
    await abrirPuente(page);
    for (const nombre of ['Muro berlinés anclado', 'Muro en voladizo']) {
      const e = (await porTipo(nombre)).find((x) => x.id === 'below-strata');
      check(`${tag}: ${nombre}: un segundo estrato a 2 m bajo el fondo bloquea: «el muro admite un solo estrato bajo el fondo»`, !!e && e.estado === 'block' && /el muro admite un solo estrato bajo el fondo/.test(e.texto) && /Ir al campo/.test(e.texto), { fila: e?.texto });
    }
    await dialogo(page).getByRole('button', { name: 'Cancelar', exact: true }).click();

    await abrirDocumento(page, 'perdidas', docs.perdidas);
    await abrirPuente(page);
    await dialogo(page).getByRole('radio', { name: 'Muro berlinés anclado', exact: true }).check();
    await crear(page).click();
    await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
    await page.waitForTimeout(300);
    const aviso = await page.evaluate(() => [...document.querySelectorAll('.banner[role="status"]')].map((e) => e.textContent.trim()).find((x) => /^Muro creado desde el talud/.test(x)) ?? null);
    check(`${tag}: el aviso del berlinés creado nombra lo no trasladado: «No se trasladaron: carga parcial y sismo.»`, !!aviso && /No se trasladaron: carga parcial y sismo\. /.test(aviso) && /No se trasladaron: carga parcial y sismo\. (Complete|No falta)/.test(aviso), { aviso });
    check(`${tag}: el aviso no dice «No falta ningún dato» sin nombrar lo que se perdió`, !!aviso && (!/No falta ningún dato/.test(aviso) || /No se trasladaron/.test(aviso)), { aviso });
    await shot(page, 'perdidas');
  } catch (error) {
    check(`${tag}: los datos del talud terminan sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 400) });
    await page.screenshot({ path: path.join(OUT, 'error-datos-talud.png') }).catch(() => {});
  } finally {
    await ctx.close();
  }
}

const shot = (page, n) => page.screenshot({ path: path.join(OUT, `datos-${n}.png`) });

/** MB-E32.6: documentos con estratos delgados, laterales y repetidos, armados desde ACADS 1(a) con c′ = 0 (H = 10 m, retenido a la derecha). */
function documentosExactos() {
  const acads = JSON.parse(readFileSync(path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../apps/web/src/examples/acads1a.json'), 'utf8')).model;
  const base = () => {
    const d = JSON.parse(JSON.stringify(acads));
    d.version = '0.3';
    d.meta = { id: 'puente-exacto', title: 'Talud de prueba' };
    d.materials[0].cohesion = 0;
    d.materials.push({ id: 'debil', name: 'Estrato débil', model: 'mohr_coulomb', unit_weight: 18, cohesion: 0, friction_angle: 10 });
    d.materials.push({ id: 'blanda', name: 'Arcilla blanda', model: 'mohr_coulomb', unit_weight: 17, cohesion: 0, friction_angle: 18 });
    return d;
  };
  /** Suelo hasta `y` bajo el fondo (y = 25 es el fondo), con una capa `[y1, y0]` de otro material, y el resto del mismo suelo. */
  const capa = (y0, y1, material) => {
    const d = base();
    d.regions = [
      { material: 'soil', polygon: [[20, y0], [20, 25], [30, 25], [50, 35], [70, 35], [70, y0]] },
      { material, polygon: [[20, y1], [20, y0], [70, y0], [70, y1]] },
      { material: 'soil', polygon: [[20, 10], [20, y1], [70, y1], [70, 10]] },
    ];
    return d;
  };
  const fina = capa(24.3, 24.1, 'debil'); // 0,20 m, de 0,70 a 0,90 m bajo el fondo
  const veta = capa(23.95, 23.6, 'debil'); // 0,35 m, de 1,05 a 1,40 m: entre los puntos del muestreo cada 0,5 m
  const arcilla = base(); // arena retenida y arcilla blanda bajo el fondo (una tablestaca tiene un solo suelo)
  arcilla.regions = [
    { material: 'soil', polygon: [[20, 25], [30, 25], [50, 35], [70, 35], [70, 25]] },
    { material: 'blanda', polygon: [[20, 10], [20, 25], [70, 25], [70, 10]] },
  ];
  const repetido = base(); // el mismo material en dos regiones bajo el fondo
  repetido.regions = [
    { material: 'soil', polygon: [[20, 25], [30, 25], [50, 35], [70, 35], [70, 25]] },
    { material: 'soil', polygon: [[20, 10], [20, 25], [45, 25], [45, 10]] },
    { material: 'soil', polygon: [[45, 10], [45, 25], [70, 25], [70, 10]] },
  ];
  const lateral = base(); // un material distinto en el retenido, a 6 m de la coronación (dentro de 2H = 20 m)
  lateral.regions = [
    { material: 'soil', polygon: [[20, 25], [30, 25], [50, 35], [56, 35], [56, 25]] },
    { material: 'debil', polygon: [[56, 25], [56, 35], [70, 35], [70, 25]] },
    { material: 'soil', polygon: [[20, 10], [20, 25], [70, 25], [70, 10]] },
  ];
  return { fina, veta, arcilla, repetido, lateral };
}

/** MB-E32.6 por la interfaz (1440, oscuro): bloquea lo que el muestreo no veía y no bloquea lo que era el mismo material. */
async function suelosExactos(browser) {
  const docs = documentosExactos();
  const tag = 'oscuro 1440';
  const { ctx, page } = await open(browser, { theme: 'dark', w: 1440, h: 900 });
  try {
    const porTipo = async (nombre) => {
      await dialogo(page).getByRole('radio', { name: nombre, exact: true }).check();
      await page.waitForTimeout(80);
      return filas(page);
    };
    const TIPOS_SUELO = ['Muro berlinés anclado', 'Muro en voladizo', 'Tablestaca en voladizo'];
    for (const [clave, texto] of [['fina', 'una capa de 0,20 m entre 0,70 y 0,90 m bajo el fondo'], ['veta', 'una veta de 0,35 m entre 1,05 y 1,40 m bajo el fondo']]) {
      await abrirDocumento(page, clave, docs[clave]);
      await abrirPuente(page);
      for (const nombre of TIPOS_SUELO) {
        const e = (await porTipo(nombre)).find((x) => x.id === 'below-strata');
        check(`${tag}: ${nombre}: ${texto} bloquea con los nombres de los materiales y «Ir al campo» (MB-E32.6; MB-E33.3: la zona de la tablestaca llega a 2H)`, !!e && e.estado === 'block' && new RegExp(`2 materiales .*hasta ${nombre === 'Tablestaca en voladizo' ? '20,00' : '10,00'} m bajo el fondo`).test(e.texto) && /«Estrato débil»/.test(e.texto) && /Ir al campo/.test(e.texto), { fila: e?.texto });
      }
      if (clave === 'fina') await shot(page, 'capa-fina');
      await dialogo(page).getByRole('button', { name: 'Cancelar', exact: true }).click();
    }

    await abrirDocumento(page, 'arcilla', docs.arcilla);
    await abrirPuente(page);
    const t = (await porTipo('Tablestaca en voladizo')).find((x) => x.id === 'below-strata');
    check(`${tag}: la tablestaca en arena con arcilla blanda bajo el fondo bloquea: «la tablestaca admite un solo suelo, el mismo a los dos lados»`, !!t && t.estado === 'block' && /la tablestaca admite un solo suelo, el mismo a los dos lados/.test(t.texto) && /«Arcilla blanda»/.test(t.texto), { fila: t?.texto });
    for (const nombre of ['Muro berlinés anclado', 'Muro en voladizo']) {
      const fs = await porTipo(nombre);
      check(`${tag}: ${nombre}: la misma arcilla bajo el fondo no bloquea (dos suelos distintos caben)`, fs.every((x) => x.estado !== 'block'), { bloquean: fs.filter((x) => x.estado === 'block').map((x) => x.id) });
    }
    await shot(page, 'arcilla-tablestaca');
    await dialogo(page).getByRole('button', { name: 'Cancelar', exact: true }).click();

    await abrirDocumento(page, 'repetido', docs.repetido);
    await abrirPuente(page);
    for (const nombre of TIPOS_SUELO) {
      const fs = await porTipo(nombre);
      check(`${tag}: ${nombre}: dos regiones del mismo material no bloquean y «Crear el muro» queda habilitado (MB-E32.6)`, fs.every((x) => x.estado !== 'block') && (await crear(page).isEnabled()), { bloquean: fs.filter((x) => x.estado === 'block').map((x) => x.id) });
    }
    await dialogo(page).getByRole('button', { name: 'Cancelar', exact: true }).click();

    await abrirDocumento(page, 'lateral', docs.lateral);
    await abrirPuente(page);
    for (const nombre of TIPOS_SUELO) {
      const e = (await porTipo(nombre)).find((x) => x.id === 'retained-strata');
      check(`${tag}: ${nombre}: un material distinto a 6 m de la coronación (dentro de 2H) bloquea el retenido: «el muro admite un solo estrato retenido»`, !!e && e.estado === 'block' && /2 materiales hasta 20,00 m detrás de la cara/.test(e.texto) && /el muro admite un solo estrato retenido/.test(e.texto), { fila: e?.texto });
    }
    await dialogo(page).getByRole('button', { name: 'Cancelar', exact: true }).click();
  } catch (error) {
    check(`${tag}: los suelos exactos terminan sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 400) });
    await page.screenshot({ path: path.join(OUT, 'error-suelos-exactos.png') }).catch(() => {});
  } finally {
    await ctx.close();
  }
}

/** Ayuda: el párrafo del puente. */
async function ayuda(browser) {
  const { ctx, page } = await open(browser, { theme: 'light', w: 1440, h: 900 });
  try {
    await page.getByRole('button', { name: 'Ayuda', exact: true }).click();
    const texto = await page.locator('dialog[open]').innerText();
    // MB-E27.6: el párrafo pinta k con v en subíndice real (`k<sub>v</sub>`): el texto visible dice «kv», sin «_».
    const subs = await page.locator('dialog[open] h4:has-text("Diseñar un muro desde un talud") + p sub').allTextContents();
    check('Ayuda: «Diseño de muros» explica el puente (qué copia, qué bloquea y el sentido de k_v, con v en subíndice real)', /Diseñar un muro desde este talud/.test(texto) && /kv del muro = −kv del talud/.test(texto) && !/k_v/.test(texto) && subs.includes('v') && /se bloquea/.test(texto), { subs });
  } catch (error) {
    check('Ayuda: el recorrido termina sin excepciones', false, { error: String(error?.message ?? error).slice(0, 300) });
  } finally {
    await ctx.close();
  }
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
try {
  for (const tema of TEMAS) for (const vp of ANCHOS) await recorrido(browser, tema, vp);
  await datosDelTalud(browser);
  await suelosExactos(browser);
  await ayuda(browser);
} finally {
  await browser.close();
}
check('sin errores de consola ni de página', errors.length === 0, { errores: errors.slice(0, 5) });
writeFileSync(path.join(OUT, 'puente.json'), JSON.stringify(results, null, 2));
console.log(`RESUMEN ${results.length - failed}/${results.length} OK, ${failed} FAIL`);
process.exit(failed > 0 ? 1 : 0);
