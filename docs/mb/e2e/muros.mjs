// Guion e2e de la página de muros («Diseño de muros», ?herramienta=muros) en el armazón del editor (MB-P1E, modelo A,
// fase 1, ola 3). Chrome headless con playwright-core (la carpeta OGS_Q lo tiene instalado, sin dependencias del repo).
// Recorre los cuatro tipos en tema claro y en oscuro: cifras de los ejemplos publicados, CSV, guardar y volver a abrir,
// figuras a escala, MB-E16 (borradores, desactualizado, figuras robustas, rótulos de Broms, k_v), la integración UX de
// la fase 0 (MB-F0A: confirmación al reemplazar, borrador y recuperación, subtítulo por tipo, atajos, reglas de rótulos
// y flechas medidas en Chrome) y, por último, W01–W12 de PLAN_A.md más las comprobaciones complementarias del brief
// (W+: deshacer y rehacer, selección de caso, «Ir al campo», exportaciones bloqueadas, un solo «Calcular»). Al final,
// el modo sin conexión (se omite con OGS_MUROS_SIN_CONEXION=0). Lista completa por grupo: README.md.
//
// Uso (lo lanza run.sh, que construye la web y la sirve con vite preview):
//   OGS_URL=http://127.0.0.1:5195/ OUT=<carpeta> OGS_Q=<carpeta con playwright-core> node docs/mb/e2e/muros.mjs
// Variables: OGS_URL (por omisión http://127.0.0.1:5195/), OUT (por omisión $TMPDIR/mb-e2e), OGS_Q (por omisión
// $TMPDIR/mb-e2e/Q), OGS_CHROME (ejecutable de Chrome; por omisión /usr/bin/google-chrome-stable), OGS_AXE (ruta de
// axe.min.js; por omisión, el axe-core que hay en OGS_Q), OGS_MUROS_SIN_CONEXION (0 omite la parte sin conexión: la
// regresión del editor la corre así, porque su servidor no es el de run.sh).
// Salida: una línea OK/FAIL por comprobación y un RESUMEN; `resumen.json` y capturas de cada paso en OUT. Código 0 si todo pasa.

import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TMP = process.env.TMPDIR ?? os.tmpdir();
const Q = process.env.OGS_Q ?? path.join(TMP, 'mb-e2e', 'Q');
const requireQ = createRequire(path.join(Q, 'x.js'));
const { chromium } = requireQ('playwright-core');
const HERE = path.dirname(fileURLToPath(import.meta.url));
/** axe-core (aceptación de accesibilidad): la carpeta OGS_Q lo tiene; OGS_AXE apunta a otro axe.min.js. */
const AXE = process.env.OGS_AXE ?? requireQ.resolve('axe-core/axe.min.js');
/** Documentos de prueba del guion (copias de los del revisor, sin rutas absolutas). */
const NEGATIVE_DOC = path.join(HERE, 'negative-3-1.ogw.json');
const CONTACTO_DOC = path.join(HERE, 'contacto-no-aviso5.ogw.json');
const BROMS_NO_ACTIVE_DOC = path.join(HERE, 'broms-sin-activo.ogw.json');

const BASE = process.env.OGS_URL ?? 'http://127.0.0.1:5195/';
const OUT = process.env.OUT ?? path.join(TMP, 'mb-e2e');
const CHROME = process.env.OGS_CHROME ?? '/usr/bin/google-chrome-stable';
const WALL = new URL('?herramienta=muros', BASE).toString();
mkdirSync(OUT, { recursive: true });

/** Cabecera de la tabla de alternativas (`ogs_wall::csv::HEADER`, 30 columnas, en orden). */
const CSV_HEADER = [
  'spacing', 'inclination', 'feasible', 'reasons', 'piles', 'anchors', 'design_load_1', 'design_load_2',
  'vertical_load_1', 'vertical_load_2', 'unbonded_length_1', 'unbonded_length_2', 'bond_length_1', 'bond_length_2',
  'anchor_length_1', 'anchor_length_2', 'cover', 'strands_1', 'strands_2', 'pile_reaction', 'embedment_min',
  'embedment_min_without_active', 'embedment_adopted', 'embedment_fs', 'pile_moment', 'section_modulus_required',
  'profile', 'drilled_total', 'drilled_total_adopted', 'objective',
];

/**
 * Los cuatro tipos: ejemplo publicado, título del tipo (subtítulo «Diseño de muros · <título>» y «Muro ▸ <título>» del bloque «Nuevo»),
 * pasos con su nombre exacto (`wallSteps`, en orden) y vistas (`id`, nombre exacto de la pestaña).
 */
const KINDS = [
  {
    key: 'berlines', file: 'fhwa_ejemplo_1', title: 'Muro berlinés anclado',
    steps: ['Terreno', 'Muro y documento', 'Anclajes', 'Pilas', 'Optimización'],
    views: [['canvas', 'Lienzo'], ['results', 'Resultados'], ['alternatives', 'Alternativas'], ['report', 'Informe']],
  },
  {
    key: 'voladizo', file: 'craig_ejemplo_6_4', title: 'Muro en voladizo',
    steps: ['Geometría', 'Relleno y cimentación', 'Agua y sobrecarga', 'Interfaz y pasivo', 'Sismo', 'Teorías'],
    views: [['canvas', 'Lienzo'], ['results', 'Resultados'], ['report', 'Informe']],
  },
  {
    key: 'sismo', file: 'kramer_ejemplo_11_1', title: 'Empuje sísmico',
    steps: ['Muro y documento', 'Terreno', 'Interfaz', 'Sismo'],
    views: [['canvas', 'Lienzo'], ['results', 'Resultados'], ['report', 'Informe']],
  },
  {
    key: 'tablestaca', file: 'das_tablestaca', title: 'Tablestaca en voladizo',
    steps: ['Muro y documento', 'Suelo', 'Agua', 'Diseño'],
    views: [['canvas', 'Lienzo'], ['results', 'Resultados'], ['report', 'Informe']],
  },
];
const KIND_BY_FILE = Object.fromEntries(KINDS.map((k) => [k.file, k]));
const results = [];
let failed = 0;
let passed = 0;

/** Registra una comprobación y la escribe en la salida. */
function check(name, ok, data = {}) {
  if (ok) passed += 1;
  else failed += 1;
  results.push({ name, ok, ...data });
  console.log(ok ? 'OK  ' : 'FAIL', name, JSON.stringify(data));
}

let pending = 0;
/**
 * Comprobación que depende de otra tarea (el armazón del documento único, MB-E20: App monta el talud al cambiar de
 * documento). No falla aquí: se cuenta, se nombra y el coordinador la cierra al integrar.
 */
function pend(name, reason) {
  pending += 1;
  results.push({ name, pend: true, motivo: reason });
  console.log('PEND', name, JSON.stringify({ motivo: reason }));
}

/** Nombre de archivo seguro para una captura o una descarga. */
const safe = (s) => s.replace(/[^\p{L}\p{N}_-]+/gu, '-');

async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, `${safe(name)}.png`), fullPage: true });
}

const themeTag = (theme) => (theme === 'dark' ? 'oscuro' : 'claro');

/**
 * Un contexto de Chrome. `theme` fija el tema (localStorage `ogs.theme.v1` y `colorScheme`) en cada carga; `null` no toca
 * el almacenamiento del tema (W06: el tema por omisión y su persistencia). La guía de primera visita queda cerrada.
 */
async function openContext(browser, theme, width = 1280, height = 900) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    acceptDownloads: true,
    colorScheme: theme === 'dark' ? 'dark' : 'light',
  });
  await ctx.addInitScript((t) => {
    try {
      localStorage.setItem('ogs.onboarding.v1', 'seen');
      if (t !== null) localStorage.setItem('ogs.theme.v1', t);
    } catch {
      /* sin almacenamiento: el guion sigue con el tema por omisión */
    }
  }, theme);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !(m.location()?.url ?? '').endsWith('/favicon.ico')) errors.push(m.text());
  });
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`);
  });
  return { ctx, page, errors };
}

/** Abre la página de muros y espera a que el motor diga su versión (el armazón siempre está en el DOM). */
async function gotoWall(page) {
  await page.goto(WALL);
  await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
  await page.waitForFunction(() => /Motor ogs-wall/.test(document.querySelector('[data-testid="engine-status"]')?.textContent ?? ''), null, {
    timeout: 60000,
  });
}

/** Subtítulo de la cabecera («Diseño de muros · <tipo>»). */
const subtitle = (page) => page.locator('header .app-sub').first().textContent().then((t) => (t ?? '').replace(/\s+/g, ' ').trim());

/** Valor de un select o campo, por id (lee aunque el panel esté oculto). */
const valueById = (page, id) => page.locator(`#${id}`).inputValue();

/** Cierra cualquier menú desplegable (popover) abierto. */
async function closeMenus(page) {
  await page.evaluate(() => {
    for (const p of document.querySelectorAll('[popover]')) {
      if (p.matches(':popover-open')) p.hidePopover();
    }
  });
}

/** Abre un menú de la cabecera («Archivo» o «Exportar»). */
async function openMenu(page, name) {
  await page.locator('.ua-menus').getByRole('button', { name, exact: true }).click();
  await page.waitForTimeout(120);
}

/** Pulsa un elemento de un menú abierto (`exact`). */
const menuButton = (page, name) => page.locator('.ua-menus').getByRole('button', { name, exact: true });

/** Si una acción reemplaza un documento con cambios sin guardar, la página pide confirmación (U-01). Acepta por omisión. */
async function answerDiscard(page, answer = 'Descartar cambios', wait = 800) {
  const dialog = page.getByRole('alertdialog');
  const asked = await dialog.waitFor({ state: 'visible', timeout: wait }).then(
    () => true,
    () => false,
  );
  if (asked) await dialog.getByRole('button', { name: answer, exact: true }).click();
  return asked;
}

/** Título del diálogo de confirmación abierto, o `null` si no hay ninguno visible. */
async function dialogTitle(page) {
  const dialog = page.getByRole('alertdialog');
  if ((await dialog.count()) === 0) return null;
  if (!(await dialog.first().isVisible().catch(() => false))) return null;
  return (await dialog.locator('h2').first().textContent())?.trim() ?? null;
}

/** Cancela la confirmación abierta («Seguir editando») y espera a que se cierre. */
async function keepEditing(page) {
  // El diálogo de reemplazo dice «Seguir editando»; el de cambio de paso, «Seguir en este paso». Sin el botón correcto el
  // diálogo queda abierto y tapa las pestañas: por eso se espera a que desaparezca.
  const dialog = page.getByRole('alertdialog');
  await dialog.getByRole('button', { name: /^Seguir (editando|en este paso)$/ }).first().click().catch(() => {});
  await dialog.waitFor({ state: 'detached', timeout: 3000 }).catch(() => {});
}

/** Elige un ejemplo publicado en «Archivo» (con la confirmación si hay cambios sin guardar). */
async function pickExample(page, file) {
  await openMenu(page, 'Archivo');
  await page.selectOption('#wall-example', file);
  await answerDiscard(page);
  await closeMenus(page);
}

/** Abre un archivo en el campo oculto del armazón (con la confirmación si hay cambios sin guardar). */
async function pickFile(page, file) {
  await page.setInputFiles('[data-testid="file-open"]', file);
  await answerDiscard(page);
}

/** «Muro» del bloque «Nuevo» (MB-E22.1): despliega los cuatro tipos si están plegados (el estado se conserva al reabrir). */
async function openMuro(page) {
  const b = menuButton(page, 'Muro');
  if ((await b.getAttribute('aria-expanded')) !== 'true') await b.click();
}

/** «Archivo ▸ Nuevo ▸ Muro ▸ <tipo>» (con la confirmación si hay cambios sin guardar); espera a que el subtítulo cambie. */
async function newKind(page, title) {
  await openMenu(page, 'Archivo');
  await openMuro(page);
  await menuButton(page, title).click();
  await answerDiscard(page, 'Descartar cambios', 2500);
  await closeMenus(page);
  await page.waitForFunction((t) => (document.querySelector('header .app-sub')?.textContent ?? '').replace(/\s+/g, ' ').trim() === `Diseño de muros · ${t}`, title, { timeout: 4000 }).catch(() => {});
}

/** Espera al resultado del último «Calcular»: la HUD sale de «busy» con un resultado vigente (`current`) o un error. */
async function settle(page) {
  return page
    .waitForFunction(
      () => {
        const state = document.querySelector('[data-testid="result-summary"]')?.dataset.state;
        return (state === 'current' || state === 'error') && document.querySelector('[data-testid="calc-progress"]') === null;
      },
      null,
      { timeout: 60000 },
    )
    .then(() => true, () => false);
}

/** Pulsa «Calcular» (el del pie o el compacto) y espera. `true` si el resultado vale (HUD `current`). */
async function calcNow(page) {
  await page.getByRole('button', { name: 'Calcular', exact: true }).click();
  await settle(page);
  return (await page.locator('[data-testid="result-summary"]').getAttribute('data-state').catch(() => null)) === 'current';
}

/** Elige un ejemplo y pulsa «Calcular». `true` si el resultado vale. */
async function calculate(page, file) {
  await pickExample(page, file);
  return calcNow(page);
}

/** Pestaña de un paso de la barra «Modelo» (el id es `wa-tab-<paso>`). */
async function goStep(page, id) {
  await page.locator(`#wa-tab-${id}`).click();
  await page.waitForTimeout(120);
}

/** Pestaña de una vista (`wa-view-<id>`). Las vistas van montadas; esto solo muestra la elegida. */
async function goView(page, id) {
  await page.locator(`#wa-view-${id}`).click();
  await page.waitForTimeout(120);
}

/** Texto del chip de estado de la cabecera (`data-testid="run-status"`). */
const chipText = (page) => page.evaluate(() => document.querySelector('[data-testid="run-status"]')?.textContent.trim() ?? null);

/** Estado de los botones de exportar y calcular: `disabled` de cada uno y el `title` del informe. */
async function exportState(page) {
  return page.evaluate(() => {
    const menu = (name) => [...document.querySelectorAll('.ua-menus button')].find((b) => b.textContent.trim() === name);
    const foot = document.querySelector('.ua-report-btn');
    const calc = document.querySelector('.ua-check');
    const informeMenu = menu('Informe (JSON)');
    const csv = menu('Alternativas (CSV)');
    return {
      calcular: calc ? calc.disabled : null,
      guardar: menu('Guardar')?.disabled ?? null,
      informe: foot ? foot.disabled : null,
      informeTitle: foot?.title ?? '',
      informeMenu: informeMenu ? informeMenu.disabled : null,
      csv: csv ? csv.disabled : null,
      csvTitle: csv?.title ?? '',
    };
  });
}

/** Texto de los avisos con `role=alert` de la página (el borrador inválido los nombra). */
const draftAlert = (page) => page.locator('[role="alert"]').allTextContents().then((t) => t.join(' | '));

/** Descarga el informe (`{ document, report }`) desde el botón «Informe (JSON)» de la vista Informe (el pie lleva «Informe PDF», MB-E25). */
async function reportDownload(page) {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    page.locator('[data-testid="wall-report"] button', { hasText: 'Informe (JSON)' }).click(),
  ]);
  return download;
}

/** Fondo visible de la página: el primer ancestro del área principal con color de fondo (el `body` puede ser transparente). */
const FONDO_JS = `(() => { for (let n = document.querySelector('.ua-main') ?? document.body; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c; } return null; })()`;

/** Espera a que haya `n` figuras del lienzo dibujadas (tras volver de otra vista, el lienzo se vuelve a medir y a pintar). */
async function waitFigures(page, n = 1) {
  await page.waitForFunction((k) => document.querySelectorAll('[data-testid="wall-canvas"] svg[role="img"]').length >= k, n, { timeout: 8000 }).catch(() => {});
}

/** Figuras a escala del Lienzo: `svg[role=img]` dentro de la tarjeta del lienzo (`[data-testid="wall-canvas"]`). Comprueba
 * que haya `expected`, que cada una tenga `aria-label` no vacío y que su SVG no sea más ancho que su hueco (`.wall-fig-slot`).
 */
async function figures(page, tag, expected) {
  await goView(page, 'canvas');
  await waitFigures(page, expected);
  const list = await page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="wall-canvas"] svg[role="img"]')].map((svg) => {
      const slot = svg.closest('.wall-fig-slot') ?? svg.parentElement;
      return {
        label: svg.getAttribute('aria-label') ?? '',
        width: Math.round(svg.getBoundingClientRect().width * 10) / 10,
        container: Math.round((slot?.getBoundingClientRect().width ?? 0) * 10) / 10,
        // MB-E30.3: una figura que no se encoge bajo su escala legible desborda su hueco, que se desplaza como región enfocable con nombre.
        region: slot?.getAttribute('role') === 'region' && slot.tabIndex === 0 && (slot.getAttribute('aria-label') ?? '') !== '',
      };
    }),
  );
  check(`${tag}: ${expected} figura(s) con role=img y aria-label`, list.length === expected && list.every((f) => f.label.trim() !== ''), {
    figuras: list.map((f) => f.label.slice(0, 48)),
  });
  check(`${tag}: ninguna figura desborda su contenedor (salvo en una región desplazable y enfocable, MB-E30.3)`, list.every((f) => f.width <= f.container + 0.5 || f.region), {
    anchos: list.map((f) => `${f.width}/${f.container}${f.region ? ' (región)' : ''}`),
  });
  await shapesInside(page, tag);
  return list;
}

/**
 * Todo lo que pinta cada figura del lienzo (`line`, `path`, `polygon`, `polyline`, `rect`, `circle` y `text`, fuera de
 * `<defs>`) cae dentro de su `svg[role=img]`, con 0,5 px de tolerancia (MB-E16, cota de D_p).
 */
async function shapesInside(page, tag) {
  const r = await page.evaluate(() => {
    const svgs = [...document.querySelectorAll('[data-testid="wall-canvas"] svg[role="img"]')];
    const outside = [];
    let elements = 0;
    for (const svg of svgs) {
      const box = svg.getBoundingClientRect();
      for (const el of svg.querySelectorAll('line, path, polygon, polyline, rect, circle, text')) {
        if (el.closest('defs')) continue;
        const b = el.getBoundingClientRect();
        if (b.width === 0 && b.height === 0) continue;
        elements += 1;
        if (b.left < box.left - 0.5 || b.right > box.right + 0.5 || b.top < box.top - 0.5 || b.bottom > box.bottom + 0.5) {
          outside.push(`${el.tagName} «${(el.textContent ?? '').trim().slice(0, 24)}» ${Math.round(b.left - box.left)},${Math.round(b.top - box.top)} → ${Math.round(b.right - box.left)},${Math.round(b.bottom - box.top)}`);
        }
      }
    }
    return { figuras: svgs.length, elementos: elements, fuera: outside.length, ejemplos: outside.slice(0, 4) };
  });
  check(`${tag}: todos los hijos del SVG (líneas, flechas, rótulos…) dentro de su figura (${r.elementos} elementos)`, r.figuras > 0 && r.fuera === 0, r);
}

/** Valor (3.ª celda) de la fila de una tabla de Resultados cuya magnitud (2.ª celda) es `label`; `null` si no hay fila. */
async function valueOf(page, label, startsWith = false) {
  return page.evaluate(
    ({ label: wanted, startsWith: prefix }) => {
      for (const tr of document.querySelectorAll('#wa-view-results-panel table tbody tr')) {
        const magnitude = tr.querySelectorAll('td')[1]?.textContent.trim() ?? '';
        if (prefix ? magnitude.startsWith(wanted) : magnitude === wanted) return tr.querySelectorAll('td')[2]?.textContent.trim() ?? null;
      }
      return null;
    },
    { label, startsWith },
  );
}

/** Códigos del contrato (MB-n, MV-n, EM-n, TV-n) escritos como texto en los resultados (U-13). El `title` no cuenta. */
async function codeLeaks(page) {
  return page.evaluate(() => {
    const root = document.querySelector('#wa-view-results-panel') ?? document.body;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const hits = [];
    let node;
    while ((node = walker.nextNode())) {
      if (node.parentElement?.closest('.wall-source, script, style')) continue; // la columna «Fuente» cita el contrato
      for (const m of node.textContent.matchAll(/\b(?:MB|MV|EM|TV)-\d+[a-z]?\b/g)) hits.push(m[0]);
    }
    return hits;
  });
}

/** Abre la página de muros (`?herramienta=muros`) con su tema y su subtítulo («Diseño de muros · …»). MB-E20.1: ya no hay enlace «Muros» en el editor. */
async function openWall(page, theme, tag) {
  await gotoWall(page);
  const theme0 = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  check(`${tag}: la página de muros carga con el tema ${theme}`, theme0 === theme, { tema: theme0 });
  const sub = await subtitle(page);
  check(`${tag}: la página de muros abre con su subtítulo («Diseño de muros · …»)`, sub.startsWith('Diseño de muros · '), { subtitulo: sub });
}

/**
 * Borrador inválido (MB-E16 punto 8) y resultado desactualizado (punto 9), con Kramer: «-» en k_v bloquea Calcular, Guardar
 * y el informe; el aviso nombra el campo; el bloqueo sobrevive a cambiar de vista; al cambiar de paso con el borrador
 * pide confirmación; corregido el campo, el resultado viejo deja el informe deshabilitado («Hay cambios sin calcular»)
 * hasta recalcular. Después, lo mismo con el CSV del berlinés (MB-E16 punto 8 y 9: «Alternativas (CSV)»).
 */
async function draftBlocking(page, tag) {
  await pickExample(page, 'kramer_ejemplo_11_1');
  await calcNow(page);
  const clean = await exportState(page);
  check(`${tag}: con el documento válido, Calcular, Guardar e Informe (JSON) están habilitados`, clean.calcular === false && clean.guardar === false && clean.informe === false && clean.informeMenu === false, clean);

  await goStep(page, 'sismo');
  await page.fill('#wf-seismic-kv', '-');
  await page.waitForTimeout(300);
  const blocked = await exportState(page);
  check(`${tag}: un borrador inválido (k_v = «-») deshabilita Calcular, Guardar e Informe (JSON)`, blocked.calcular === true && blocked.guardar === true && blocked.informe === true && blocked.informeMenu === true, blocked);
  const alert = await draftAlert(page);
  check(`${tag}: el aviso dice qué campo corregir`, alert.includes('«Coeficiente vertical kᵥ»') && alert.includes('«-»'), { aviso: alert.slice(0, 90) });
  await page.locator('.ua-notices').first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, `${safe(tag)}-borrador-invalido.png`) });

  // Cambiar de paso con un borrador inválido pide confirmación; «Seguir editando» deja el paso y el campo como estaban.
  await page.locator('#wa-tab-muro').click();
  const asked = await page.getByRole('alertdialog').waitFor({ state: 'visible', timeout: 3000 }).then(() => true, () => false);
  const stepTitle = asked ? await dialogTitle(page) : null;
  await keepEditing(page);
  const stillSismo = (await page.locator('#wa-tab-sismo').getAttribute('aria-selected')) === 'true';
  const cerrado = !(await page.getByRole('alertdialog').isVisible().catch(() => false));
  check(`${tag}: cambiar de paso con un borrador inválido pide confirmación, y «Seguir en este paso» cierra el diálogo y se queda en el paso`, asked && stillSismo && cerrado, { titulo: stepTitle, pasoSismo: stillSismo, cerrado });

  // El bloqueo sobrevive a cambiar de vista (MB-E16 punto 8: «también al cambiar de pestaña»).
  await goView(page, 'report');
  const inReport = await exportState(page);
  const alertInReport = (await draftAlert(page)).includes('kᵥ');
  await goView(page, 'canvas');
  check(`${tag}: el bloqueo sigue al cambiar de vista`, inReport.calcular === true && inReport.informe === true && alertInReport, { enInforme: inReport });

  await page.fill('#wf-seismic-kv', '0,05');
  await page.waitForTimeout(300);
  const stale = { ...(await exportState(page)), chip: await chipText(page) };
  check(
    `${tag}: con el documento corregido, el resultado viejo deja Informe (JSON) deshabilitado y lo dice («Hay cambios sin calcular»)`,
    stale.calcular === false && stale.informe === true && stale.informeTitle.includes('Hay cambios sin calcular') && stale.chip === 'Resultados desactualizados',
    stale,
  );
  await calcNow(page);
  const fresh = await exportState(page);
  check(`${tag}: recalcular habilita Informe (JSON) (k_v = 0,05)`, fresh.informe === false && fresh.informeMenu === false, fresh);

  // Lo mismo con el CSV del berlinés (el único tipo que exporta «Alternativas (CSV)»).
  await pickExample(page, 'fhwa_ejemplo_1');
  await calcNow(page);
  await goStep(page, 'terreno');
  const v0 = await valueById(page, 'wf-ground-retained-unit-weight');
  await page.fill('#wf-ground-retained-unit-weight', '-');
  await page.waitForTimeout(300);
  const csvBlocked = await exportState(page);
  check(`${tag}: berlinés con un borrador inválido: Calcular, Guardar, Informe (JSON) y Alternativas (CSV) deshabilitados`, csvBlocked.calcular === true && csvBlocked.guardar === true && csvBlocked.informe === true && csvBlocked.informeMenu === true && csvBlocked.csv === true, csvBlocked);
  // Corregido a otro valor válido: el documento cambia respecto del calculado y el resultado queda desactualizado. (Volver al
  // mismo valor calculado no cambia el documento: el resultado sigue vigente, y así lo muestra el producto.)
  await page.fill('#wf-ground-retained-unit-weight', v0 === '19,5' ? '18' : '19,5');
  await page.waitForTimeout(300);
  const csvStale = await exportState(page);
  check(`${tag}: berlinés corregido sin calcular: Alternativas (CSV) deshabilitado y «Hay cambios sin calcular»`, csvStale.csv === true && csvStale.csvTitle.includes('Hay cambios sin calcular') && csvStale.calcular === false, csvStale);
  await calcNow(page);
  const csvFresh = await exportState(page);
  check(`${tag}: berlinés recalculado: Alternativas (CSV) habilitado`, csvFresh.csv === false, csvFresh);
}

/** «Informe (JSON)» descarga `{ document, report }` con el documento calculado (Kramer, k_v = 0,05). */
async function reportExport(page, tag) {
  await goView(page, 'report');
  const download = await reportDownload(page);
  const file = path.join(OUT, `${safe(tag)}-informe.json`);
  await download.saveAs(file);
  const data = JSON.parse(readFileSync(file, 'utf8'));
  check(
    `${tag}: «Informe (JSON)» descarga { document, report } con el documento calculado`,
    Object.keys(data).join(',') === 'document,report' && data.document?.seismic?.kv === 0.05 && data.report?.wall_type === 'earth_thrust',
    { nombre: download.suggestedFilename(), claves: Object.keys(data) },
  );
  await goView(page, 'canvas');
}

/** Broms (MB-E16 punto 11; U-13): con empuje activo, la fila de MB-19 y la de MB-20 de referencia; sin él, una sola fila de MB-20. */
async function bromsRows(page, tag) {
  const labelsNow = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('#wa-view-results-panel table tbody tr')]
        .map((tr) => tr.querySelectorAll('td')[1]?.textContent.trim() ?? '')
        .filter((t) => /Empotramiento/.test(t)),
    );
  await pickExample(page, 'fhwa_ejemplo_1');
  await calcNow(page);
  await goView(page, 'results');
  const withActive = await labelsNow();
  // U-13: el rótulo dice el método; el código va en title.
  const titles = await page.evaluate(() =>
    [...document.querySelectorAll('#wa-view-results-panel table tbody tr')]
      .map((tr) => tr.querySelectorAll('td')[1]?.querySelector('[title]'))
      .filter((el) => el && /Empotramiento/.test(el.textContent))
      .map((el) => el.getAttribute('title')),
  );
  check(
    `${tag}: Broms con empuje activo: «Empotramiento mínimo con empuje activo» y «… sin empuje activo (referencia)», con MB-19 y MB-20 en title`,
    withActive.some((l) => l === 'Empotramiento mínimo con empuje activo') && withActive.some((l) => l === 'Empotramiento mínimo sin empuje activo (referencia)') && titles.includes('MB-19') && titles.includes('MB-20'),
    { filas: withActive, titles },
  );

  await pickFile(page, BROMS_NO_ACTIVE_DOC);
  await page.getByText('Documento abierto:').waitFor({ timeout: 30000 });
  await calcNow(page);
  await goView(page, 'results');
  const withoutActive = await labelsNow();
  check(
    `${tag}: Broms sin empuje activo: «Empotramiento mínimo (Broms sin empuje activo)» y ninguna fila «con empuje activo»`,
    withoutActive.includes('Empotramiento mínimo (Broms sin empuje activo)') && !withoutActive.some((l) => l.includes('con empuje activo')),
    { filas: withoutActive },
  );
}

/**
 * Pendiente visual de MB-E16: en la figura del muro en voladizo, «relleno» y «terreno del frente» no cruzan una línea
 * horizontal o vertical del dibujo (flechas, cotas, bordes). Mide las cajas renderizadas, con 1 px de tolerancia.
 */
async function labelsClear(page, tag) {
  await page.waitForSelector('figure.fig-retaining svg', { timeout: 8000 }).catch(() => {});
  const r = await page.evaluate(() => {
    const svg = document.querySelector('figure.fig-retaining svg');
    if (!svg) return null;
    const box = (el) => el.getBoundingClientRect();
    const lines = [...svg.querySelectorAll('line, path, polyline')]
      .map((el) => ({ el, b: box(el) }))
      .filter(({ b }) => b.width > 0 || b.height > 0)
      .filter(({ b }) => b.width < 1.5 || b.height < 1.5); // solo las rectas horizontales y verticales
    const texts = [...svg.querySelectorAll('text')].filter((t) => ['relleno', 'terreno del frente'].includes(t.textContent.trim()));
    const cross = [];
    for (const t of texts) {
      const tb = box(t);
      const shrunk = { left: tb.left + 1, right: tb.right - 1, top: tb.top + 1, bottom: tb.bottom - 1 };
      for (const { b } of lines) {
        const hit = b.right > shrunk.left && b.left < shrunk.right && b.bottom > shrunk.top && b.top < shrunk.bottom;
        if (hit) cross.push(`${t.textContent.trim()} x ${Math.round(b.left)},${Math.round(b.top)}`);
      }
    }
    return { textos: texts.map((t) => t.textContent.trim()), cruces: cross };
  });
  check(`${tag}: «relleno» y «terreno del frente» no cruzan líneas del dibujo`, r !== null && r.textos.length >= 1 && r.cruces.length === 0, r ?? {});
}

/**
 * negative-3-1 (N < 0, MB-E16 punto 1 y punto 10): a 1440 × 900 la página calcula, no queda en blanco, y la figura del
 * muro (o su mensaje) está a la vista. El rótulo que no cabe va a la leyenda bajo la figura.
 */
async function negativeFigure(browser, theme, tag, file = NEGATIVE_DOC, name = 'negative-3-1') {
  const { ctx, page, errors } = await openContext(browser, theme, 1440);
  try {
    await gotoWall(page);
    await pickFile(page, file);
    await page.getByText('Documento abierto:').waitFor({ timeout: 30000 });
    await calcNow(page);
    await page.waitForTimeout(500);
    await goView(page, 'canvas');
    const state = await page.evaluate(() => ({
      caracteres: document.body.innerText.length,
      figura: document.querySelector('figure.fig-retaining svg[role="img"]')?.getAttribute('aria-label')?.slice(0, 40) ?? null,
      mensaje: document.querySelector('.fig-fallback')?.textContent.trim() ?? null,
      leyenda: [...document.querySelectorAll('.fig-legend-overflow')].map((li) => li.textContent.trim()),
    }));
    check(`${tag}: ${name} (N < 0) calcula y la página no queda en blanco`, state.caracteres > 500 && (state.figura !== null || state.mensaje !== null), {
      caracteres: state.caracteres,
    });
    const target = page.locator('figure.fig-retaining, .fig-fallback').first();
    await target.scrollIntoViewIfNeeded();
    const inView = await target.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.height > 0 && r.bottom > 0 && r.top < window.innerHeight;
    });
    check(`${tag}: a 1440 × 900, la figura de ${name} (o su mensaje) está a la vista`, inView, { figura: state.figura, mensaje: state.mensaje });
    check(`${tag}: ${name}, lo que queda en la leyenda es un rótulo sin sitio (en el lienzo compacto, la línea «Fuerzas del caso» lo dice una vez)`, state.leyenda.every((t) => t.includes('Rótulo sin sitio en el dibujo: ') || t.startsWith('Fuerzas del caso, valores en Resultados')), {
      leyenda: state.leyenda,
    });
    await shapesInside(page, `${tag}: ${name}`);
    if (name === 'negative-3-1' || name === 'contacto-no-aviso5') {
      // Pendiente visual de MB-E16: «relleno» y «terreno del frente» no cruzan la flecha de la sobrecarga ni las cotas.
      await labelsClear(page, `${tag}: ${name}`);
    }
    if (name === 'negative-3-1') {
      // Pendiente visual de MB-E16: con N ≤ 0 no hay flecha de N y la figura (o su leyenda) dice «sin contacto».
      const normal = await page.evaluate(() => ({
        flechas: document.querySelectorAll('figure.fig-retaining .fig-force-normal').length,
        texto: (document.querySelector('figure.fig-retaining svg')?.textContent ?? '') + ' ' + [...document.querySelectorAll('figure.fig-retaining li')].map((li) => li.textContent).join(' '),
      }));
      check(`${tag}: ${name}, N ≤ 0: sin flecha de N y la figura dice «sin contacto»`, normal.flechas === 0 && normal.texto.includes('sin contacto'), {
        flechas: normal.flechas,
        sinContacto: normal.texto.includes('sin contacto'),
      });
    }
    await target.screenshot({ path: path.join(OUT, `${safe(tag)}-fig-${name}.png`) }).catch(() => {});
  } catch (error) {
    check(`${tag}: ${name} termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    check(`${tag}: ${name}, sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
}

/**
 * La tabla de casos de S2 cabe sin desplazamiento horizontal a 1280 y 1440 px (MB-E16, revisión web, punto 2): su bloque
 * (`.wall-block`) no desborda y la página tampoco.
 */
async function casesFit(browser, theme, tag) {
  for (const width of [1280, 1440]) {
    const { ctx, page, errors } = await openContext(browser, theme, width);
    try {
      await gotoWall(page);
      const ok = await calculate(page, 'sintetico_s2_muro');
      await goView(page, 'results');
      const m = await page.evaluate(() => {
        const table = document.querySelector('table.wall-cases');
        const block = table?.closest('.wall-block');
        return block ? { bloque: [block.clientWidth, block.scrollWidth], pagina: [document.documentElement.clientWidth, document.documentElement.scrollWidth] } : null;
      });
      check(`${tag}: S2, la tabla de casos cabe sin desplazamiento horizontal a ${width} px`, ok && m !== null && m.bloque[1] <= m.bloque[0] + 1 && m.pagina[1] <= m.pagina[0] + 1, m ?? { calculo: ok });
    } catch (error) {
      check(`${tag}: S2 a ${width} px termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
    } finally {
      check(`${tag}: S2 a ${width} px, sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
      await ctx.close();
    }
  }
}

/**
 * Desplazamiento de la página a 390 px: por debajo de 768 px el armazón se apila y la página es más alta que la ventana;
 * la rueda la desplaza y `End` llega al final. (Por encima de 768 px no hay desplazamiento de página: W02.)
 */
async function stacked390(browser, theme) {
  const tag = `${themeTag(theme)} 390×844`;
  const { ctx, page, errors } = await openContext(browser, theme, 390, 844);
  try {
    await gotoWall(page);
    check(`${tag}: FHWA calcula (apilado)`, await calculate(page, 'fhwa_ejemplo_1'), {});
    const before = await page.evaluate(() => ({ sh: document.scrollingElement.scrollHeight, ch: document.scrollingElement.clientHeight }));
    check(`${tag}: apilado, la página es más alta que la ventana`, before.sh > before.ch, before);
    await page.mouse.move(195, 420);
    await page.mouse.wheel(0, 2000);
    await page.waitForTimeout(400);
    const afterWheel = await page.evaluate(() => window.scrollY);
    check(`${tag}: la rueda desplaza la página`, afterWheel > 0, { scrollY: afterWheel });
    await page.keyboard.press('End');
    await page.waitForTimeout(400);
    const end = await page.evaluate(() => ({ bottom: Math.round(window.scrollY + innerHeight), sh: document.scrollingElement.scrollHeight }));
    check(`${tag}: End llega al final de la página`, end.bottom >= end.sh - 2, end);
    await shot(page, `scroll-${safe(tag)}`);
  } catch (error) {
    check(`${tag}: el desplazamiento termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    check(`${tag}: desplazamiento apilado, sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
}

/** El editor (`/`) a escritorio conserva `overflow: hidden` en `html` (no cambia con la herramienta de muros). */
async function editorOverflow(browser) {
  const { ctx, page } = await openContext(browser, 'light', 1366, 768);
  try {
    await page.goto(BASE);
    await page.waitForSelector('[data-layer="regions"] polygon', { timeout: 60000 });
    const overflow = await page.evaluate(() => getComputedStyle(document.documentElement).overflow);
    check('editor 1366×768: html sigue con overflow hidden', overflow === 'hidden', { overflow });
  } catch (error) {
    check('editor 1366×768: carga para medir overflow', false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    await ctx.close();
  }
}

/**
 * Ensayos de la integración UX (MB-F0A: U-01, U-02, U-09, U-13, U-14, U-16, U-17, U-19 y los pendientes visuales de MB-E16).
 */

/** Confirmación al reemplazar (U-01): con cambios sin guardar, elegir otro ejemplo, cambiar de tipo o abrir un archivo pide
 * «Descartar los cambios sin guardar». «Seguir editando» deja todo igual (también el `<select>`); aceptar reemplaza. */
async function replaceConfirm(browser, theme, tag) {
  const DISCARD_TITLE = 'Descartar los cambios sin guardar';
  const { ctx, page, errors } = await openContext(browser, theme, 1440, 900);
  try {
    await gotoWall(page);
    await pickExample(page, 'kramer_ejemplo_11_1');
    check(`${tag}: sin cambios, elegir otro ejemplo no pregunta`, (await dialogTitle(page)) === null && (await valueById(page, 'wall-example')) === 'kramer_ejemplo_11_1', {
      ejemplo: await valueById(page, 'wall-example'),
    });

    await goStep(page, 'sismo');
    await page.fill('#wf-seismic-kv', '0,05');
    await page.waitForTimeout(200);
    await openMenu(page, 'Archivo');
    await page.selectOption('#wall-example', 'fhwa_ejemplo_1');
    await page.getByRole('alertdialog').waitFor({ state: 'visible', timeout: 3000 }).catch(() => {});
    const title = await dialogTitle(page);
    check(`${tag}: con cambios sin guardar, elegir otro ejemplo pide «${DISCARD_TITLE}»`, title === DISCARD_TITLE, { titulo: title });
    const message = (await page.getByRole('alertdialog').locator('p').first().textContent()) ?? '';
    check(`${tag}: el diálogo usa el texto propio de muros y dice cómo conservar los cambios (Ctrl+S)`, message.startsWith('El documento de muro tiene cambios que no se han guardado en un archivo.') && message.includes('Ctrl+S'), {
      mensaje: message.slice(0, 80),
    });
    await shot(page, `${tag}-confirmacion-cambiar-ejemplo`);
    await keepEditing(page);
    await closeMenus(page);
    const kept = { ejemplo: await valueById(page, 'wall-example'), kv: await valueById(page, 'wf-seismic-kv') };
    check(`${tag}: «Seguir editando» deja el ejemplo (select) y el campo como estaban`, kept.ejemplo === 'kramer_ejemplo_11_1' && kept.kv === '0,05', kept);

    // Cambiar de tipo con cambios (Archivo ▸ Nuevo): pide confirmación; «Seguir editando» deja el tipo.
    const subBefore = await subtitle(page);
    await openMenu(page, 'Archivo');
    await openMuro(page);
    await menuButton(page, 'Muro en voladizo').click();
    await page.getByRole('alertdialog').waitFor({ state: 'visible', timeout: 3000 }).catch(() => {});
    const kindTitle = await dialogTitle(page);
    await keepEditing(page);
    await closeMenus(page);
    const subAfter = await subtitle(page);
    check(`${tag}: nuevo tipo con cambios pide confirmación, y «Seguir editando» deja el tipo`, kindTitle === DISCARD_TITLE && subAfter === subBefore, { titulo: kindTitle, subtitulo: subAfter });

    // Sin `pickFile`: ese acepta el descarte. Aquí se elige el archivo a mano y se contesta «Seguir editando».
    await page.setInputFiles('[data-testid="file-open"]', BROMS_NO_ACTIVE_DOC);
    await page.getByRole('alertdialog').waitFor({ state: 'visible', timeout: 3000 }).catch(() => {});
    const openTitle = await dialogTitle(page);
    if (openTitle !== null) await axeSerious(page, `${tag}: confirmación al abrir un archivo`);
    await keepEditing(page);
    const kvAfterOpen = await valueById(page, 'wf-seismic-kv');
    check(`${tag}: abrir un archivo con cambios pide confirmación, y «Seguir editando» conserva el documento`, openTitle === DISCARD_TITLE && kvAfterOpen === '0,05', {
      titulo: openTitle,
      kv: kvAfterOpen,
    });

    await pickExample(page, 'fhwa_ejemplo_1');
    check(`${tag}: con el diálogo aceptado, el ejemplo se reemplaza`, (await valueById(page, 'wall-example')) === 'fhwa_ejemplo_1', {
      ejemplo: await valueById(page, 'wall-example'),
    });
  } catch (error) {
    check(`${tag}: la confirmación al reemplazar termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    check(`${tag}: confirmación al reemplazar, sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
}

/** Talud de ejemplo del repositorio (formato «opengeoslide»), para probar «Abrir» desde el muro. */
const SLOPE_DOC = path.join(HERE, '..', '..', '..', 'examples', 'acads1a.ogs.json');
const MUROS_SUB = 'Diseño de muros · Muro berlinés anclado';

/**
 * M · Cambio de documento desde el muro (MB-E20.2, MB-E22.2). Del muro se comprueba: un formato desconocido nombrado en el
 * aviso (sin cambiar el documento); «Talud vacío» y «Talud simple…» llegan al talud (con confirmación si hay cambios: «Seguir
 * editando» se queda en el muro, «Descartar cambios» cambia; «Talud vacío» con un modelo vacío, «Talud simple…» con su diálogo);
 * y abrir un `.ogs.json` vuelve al editor con ese talud.
 */
async function slopeSwitch(browser, theme, tag) {
  const { ctx, page, errors } = await openContext(browser, theme, 1440, 900);
  try {
    await gotoWall(page);
    await pickExample(page, 'fhwa_ejemplo_1');
    await page.setInputFiles('[data-testid="file-open"]', { name: 'extrano.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"otro-formato"}') });
    await page.waitForTimeout(400);
    const aviso = await page.locator('.ua-notices').innerText();
    check(`${tag}: M · formato desconocido: el aviso lo nombra y el documento no cambia`, aviso.includes('«otro-formato»') && (await subtitle(page)) === MUROS_SUB, { aviso: aviso.slice(0, 140) });

    // Con cambios, «Talud vacío» pide confirmación; «Seguir editando» se queda en el muro.
    const enTaludes = () => page.locator('header .app-sub').first().textContent().then((t) => (t ?? '').replace(/\s+/g, ' ').trim());
    await gotoWall(page);
    await pickExample(page, 'kramer_ejemplo_11_1');
    await goStep(page, 'sismo');
    await page.fill('#wf-seismic-kv', '0,05');
    await openMenu(page, 'Archivo');
    await menuButton(page, 'Talud vacío').click();
    const titulo = await dialogTitle(page);
    await keepEditing(page);
    await closeMenus(page);
    check(`${tag}: M · «Talud vacío» con cambios pide confirmación y «Seguir editando» se queda en el muro`, titulo === 'Descartar los cambios sin guardar' && (await page.locator('[data-testid="wall-app"]').count()) === 1, { titulo });
    await openMenu(page, 'Archivo');
    await menuButton(page, 'Talud vacío').click();
    await answerDiscard(page);
    await page.waitForSelector('[data-testid="wall-app"]', { state: 'detached', timeout: 8000 }).catch(() => {});
    await page.locator('[data-testid="canvas-empty"]').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
    const sub1 = await enTaludes();
    const lienzoVacio = (await page.locator('[data-testid="canvas-empty"]').count()) === 1;
    check(`${tag}: M · «Talud vacío» con «Descartar cambios» vuelve al talud con el modelo vacío`, sub1.startsWith('Estabilidad de taludes 2D') && lienzoVacio && (await page.locator('[data-testid="wall-app"]').count()) === 0, {
      subtitulo: sub1,
      lienzoVacio,
    });

    // «Talud simple…» desde el muro (sin cambios): el talud abre con el diálogo de talud simple.
    await gotoWall(page);
    await openMenu(page, 'Archivo');
    await menuButton(page, 'Talud simple…').click();
    await page.waitForSelector('[data-testid="wall-app"]', { state: 'detached', timeout: 8000 }).catch(() => {});
    await page.locator('dialog[open]').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
    const dialogos = await page.locator('dialog[open]').count();
    const sub2 = await enTaludes();
    check(`${tag}: M · «Talud simple…» desde el muro abre el talud con el diálogo de talud simple`, sub2.startsWith('Estabilidad de taludes 2D') && dialogos === 1, { subtitulo: sub2, dialogos });

    // Abrir un .ogs.json desde el muro (sin cambios) vuelve al editor con ese talud.
    await gotoWall(page);
    await pickFile(page, SLOPE_DOC);
    await page.waitForSelector('[data-testid="wall-app"]', { state: 'detached', timeout: 8000 }).catch(() => {});
    const sub3 = await enTaludes();
    check(`${tag}: M · abrir un .ogs.json desde el muro vuelve al editor (cabecera de taludes)`, sub3.startsWith('Estabilidad de taludes 2D'), { subtitulo: sub3 });
  } catch (error) {
    check(`${tag}: M · el cambio de documento termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    check(`${tag}: M · cambio de documento, sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
}

/**
 * Borrador y recuperación (U-02): con cambios, el autoguardado (1 s) sobrevive a recargar; al abrir, el aviso ofrece
 * «Recuperar el borrador» (el documento vuelve al formulario y cuenta como cambio sin guardar) o «Descartarlo».
 */
async function draftRecovery(browser, theme, tag) {
  const DISCARD_TITLE = 'Descartar los cambios sin guardar';
  const { ctx, page, errors } = await openContext(browser, theme, 1440, 900);
  try {
    await gotoWall(page);
    await pickExample(page, 'kramer_ejemplo_11_1');
    await goStep(page, 'sismo');
    await page.fill('#wf-seismic-kv', '0,05');
    await page.waitForTimeout(1600);
    const stored = await page.evaluate(() => localStorage.getItem('ogs.wall.draft.v1'));
    check(`${tag}: el autoguardado escribe el borrador en ogs.wall.draft.v1`, typeof stored === 'string' && stored.includes('0.05'), {
      bytes: stored?.length ?? 0,
    });

    await page.reload();
    await gotoWall(page);
    const recover = page.getByRole('button', { name: 'Recuperar el borrador', exact: true });
    const offered = await recover.isVisible({ timeout: 5000 }).catch(() => false);
    check(`${tag}: al recargar, el aviso ofrece «Recuperar el borrador»`, offered, {});
    if (offered) {
      await shot(page, `${tag}-recuperacion`);
      await axeSerious(page, `${tag}: aviso de recuperación`).catch(() => {});
      await recover.click();
      await goStep(page, 'sismo');
      const kv = await valueById(page, 'wf-seismic-kv');
      const ejemplo = await valueById(page, 'wall-example');
      check(`${tag}: «Recuperar el borrador» devuelve el valor editado (k_v = 0,05)`, kv === '0,05' && ejemplo === '', { kv, ejemplo });
      check(`${tag}: tras recuperar, el aviso desaparece`, !(await recover.isVisible().catch(() => false)), {});
      // Cuenta como cambio sin guardar: elegir otro ejemplo pide confirmación.
      await openMenu(page, 'Archivo');
      await page.selectOption('#wall-example', 'fhwa_ejemplo_1');
      await page.getByRole('alertdialog').waitFor({ state: 'visible', timeout: 3000 }).catch(() => {});
      check(`${tag}: lo recuperado es un cambio sin guardar (elegir otro ejemplo pregunta)`, (await dialogTitle(page)) === DISCARD_TITLE, {});
      await keepEditing(page);
      await closeMenus(page);
    }

    // Recargar otra vez: el borrador sigue ofreciéndose; «Descartarlo» lo quita y no vuelve.
    await page.reload();
    await gotoWall(page);
    const again = await page.getByRole('button', { name: 'Recuperar el borrador', exact: true }).isVisible({ timeout: 3000 }).catch(() => false);
    check(`${tag}: al recargar otra vez, el borrador se ofrece de nuevo`, again, {});
    if (again) {
      await page.getByRole('button', { name: 'Descartarlo', exact: true }).click();
      const gone = !(await page.getByRole('button', { name: 'Descartarlo', exact: true }).isVisible().catch(() => false));
      await page.reload();
      await gotoWall(page);
      const none = !(await page.getByRole('button', { name: 'Recuperar el borrador', exact: true }).isVisible({ timeout: 2000 }).catch(() => false));
      check(`${tag}: «Descartarlo» quita el aviso y el borrador no vuelve a ofrecerse`, gone && none, { gone, none });
    }
  } catch (error) {
    check(`${tag}: la recuperación del borrador termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    check(`${tag}: recuperación del borrador, sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
}

/**
 * Subtítulo por tipo (U-14), altura del botón primario (U-17: 40 px), atajos (U-19: Ctrl+Intro calcula, también con el foco
 * en un campo; Ctrl+S descarga; Ctrl+O abre el selector) y los `title` con el atajo.
 */
async function subtitleAndShortcuts(browser, theme, tag) {
  const { ctx, page, errors } = await openContext(browser, theme);
  try {
    await gotoWall(page);
    for (const k of KINDS) {
      await pickExample(page, k.file);
      const sub = await subtitle(page);
      check(`${tag}: subtítulo de ${k.file} = «Diseño de muros · ${k.title}»`, sub === `Diseño de muros · ${k.title}`, { subtitulo: sub });
    }
    const primary = await page.locator('.ua-check').evaluate((el) => ({ altura: Math.round(el.getBoundingClientRect().height), clase: el.className }));
    check(`${tag}: «Calcular» mide 40 px (botón primario del editor)`, primary.altura === 40 && /gs-btn-lg/.test(primary.clase), primary);

    // Ctrl+Intro sin foco en un campo.
    await pickExample(page, 'fhwa_ejemplo_1');
    await page.locator('h2').first().click();
    await page.keyboard.press('Control+Enter');
    const byKey = await page.waitForFunction(() => document.querySelector('[data-testid="run-status"]')?.textContent.trim() !== 'Listo para calcular', null, { timeout: 60000 }).then(() => true, () => false);
    check(`${tag}: Ctrl+Intro calcula (sin foco en un campo)`, byKey, {});

    // Ctrl+Intro con el foco en un campo: el resultado viejo (documento cambiado) deja de estar desactualizado.
    await calculate(page, 'kramer_ejemplo_11_1');
    await goStep(page, 'sismo');
    await page.fill('#wf-seismic-kv', '0,06');
    await page.waitForTimeout(200);
    const staleBefore = (await chipText(page)) === 'Resultados desactualizados';
    await page.locator('#wf-seismic-kv').focus();
    await page.keyboard.press('Control+Enter');
    await settle(page);
    await page.waitForTimeout(300);
    const staleAfter = (await chipText(page)) === 'Resultados desactualizados';
    check(`${tag}: Ctrl+Intro con el foco en un campo calcula`, staleBefore && !staleAfter, { antes: staleBefore, despues: staleAfter });

    await page.locator('h2').first().click();
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }).catch(() => null), page.keyboard.press('Control+s')]);
    check(`${tag}: Ctrl+S descarga el documento`, download !== null && download.suggestedFilename().endsWith('.ogw.json'), {
      nombre: download ? download.suggestedFilename() : null,
    });

    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null), page.keyboard.press('Control+o')]);
    check(`${tag}: Ctrl+O abre el selector de archivos`, chooser !== null, {});

    const titles = await page.evaluate(() => {
      const menu = (t) => [...document.querySelectorAll('.ua-menus button')].find((b) => b.textContent.trim() === t);
      return { calcular: document.querySelector('.ua-check')?.title ?? null, guardar: menu('Guardar')?.title ?? null, abrir: menu('Abrir')?.title ?? null };
    });
    check(`${tag}: los botones dicen su atajo en title (Ctrl+Intro, Ctrl+S, Ctrl+O)`, titles.calcular === 'Ctrl+Intro' && titles.guardar === 'Ctrl+S' && titles.abrir === 'Ctrl+O', titles);
  } catch (error) {
    check(`${tag}: subtítulo y atajos terminan sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    check(`${tag}: subtítulo y atajos, sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
}

/**
 * Rótulos móviles de la figura del muro, medidos en Chrome (MB-F0A, pendiente visual de MB-E16): cada rótulo queda a al
 * menos MIN_CLEARANCE_PX de cada línea del dibujo (incluidas las guías), salvo la flecha o cota de la que es rótulo; y
 * ninguna guía pasa por la caja de un texto. Distancias en unidades del SVG (a 1440 y a 390 por igual).
 */
const MIN_CLEARANCE_PX = 4;
/** px: la punta de flecha (marcador de 6 unidades escaladas por el trazo) se mide como un ensanche de la línea. */
const ARROW_HEAD_PX = 4;
/** MB-E29.2: holguras de la regla de rótulos del Lienzo (px del SVG) y cuánto se prolonga la cola de una flecha horizontal. */
const RULE_NEAR_PX = 4;
const RULE_TAIL_PX = 8;
const RULE_REACH_PX = 60;

async function labelClearance(page, checkFixedArrows = true) {
  return page.evaluate(
    ([minimum, ARROW_HEAD, withFixedArrows]) => {
      const svg = document.querySelector('figure.fig-retaining svg');
      if (!svg) return null;
      // Rótulo → clase de la flecha o cota de la que es rótulo (esa línea no cuenta contra él). El texto del SVG trae los
      // subíndices sin «_» (PAh, Pqh, Dp).
      const OWN = [
        [/^PAh|^PAv/, 'fig-force-active'],
        [/^Pqh|^Pqv|^q( = |$)/, 'fig-force-surcharge'],
        [/^PPh|^PPv/, 'fig-force-passive'],
        [/^N( = |$)|^sin contacto/, 'fig-force-normal'],
        [/^D_?p( = |$)|^recub/, 'fig-dim'],
      ];
      const FIXED = /^(H|B)( = .*)?$|^O$|^W\d$/; // los fijos no se miden contra las líneas (MB-F0A: no se mueven); H y B van a veces sin valor (hueco estrecho)
      const texts = [...svg.querySelectorAll('text')];
      const guides = [...svg.querySelectorAll('line.fig-guide-label')];
      const drawn = [...svg.querySelectorAll('line, path, polyline')].filter((el) => !el.closest('defs') && !el.classList.contains('fig-guide-label'));
      const samples = (el) => {
        if (el.tagName === 'line') {
          const x1 = +el.getAttribute('x1');
          const y1 = +el.getAttribute('y1');
          const x2 = +el.getAttribute('x2');
          const y2 = +el.getAttribute('y2');
          const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1)));
          return Array.from({ length: n + 1 }, (_, i) => [x1 + ((x2 - x1) * i) / n, y1 + ((y2 - y1) * i) / n]);
        }
        const length = el.getTotalLength();
        const n = Math.max(2, Math.ceil(length));
        return Array.from({ length: n + 1 }, (_, i) => {
          const p = el.getPointAtLength((length * i) / n);
          return [p.x, p.y];
        });
      };
      const segOf = (el) => (el.tagName === 'line' ? [+el.getAttribute('x1'), +el.getAttribute('y1'), +el.getAttribute('x2'), +el.getAttribute('y2')] : null);
      const halfStroke = (el) => (parseFloat(getComputedStyle(el).strokeWidth) || 1) / 2;
      const distToRect = (x, y, r) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.y0 - y, 0, y - r.y1));
      // ¿El segmento corta el rectángulo? (Liang–Barsky)
      const segHitsRect = ([x1, y1, x2, y2], r) => {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const p = [-dx, dx, -dy, dy];
        const q = [x1 - r.x0, r.x1 - x1, y1 - r.y0, r.y1 - y1];
        let t0 = 0;
        let t1 = 1;
        for (let i = 0; i < 4; i += 1) {
          if (p[i] === 0) {
            if (q[i] < 0) return false;
          } else {
            const t = q[i] / p[i];
            if (p[i] < 0) t0 = Math.max(t0, t);
            else t1 = Math.min(t1, t);
          }
        }
        return t0 <= t1;
      };
      const boxOf = (t) => {
        const bb = t.getBBox();
        return { x0: bb.x, y0: bb.y, x1: bb.x + bb.width, y1: bb.y + bb.height };
      };
      const out = [];
      const problems = [];
      for (const t of texts) {
        const text = t.textContent.trim();
        const id = t.getAttribute('data-label');
        const rect = boxOf(t);
        // 1) Guías: ninguna pasa por un texto (ni el propio ni otro), con la caja de glifos sin halo.
        for (const g of guides) {
          const seg = segOf(g);
          if (seg && segHitsRect(seg, rect)) problems.push({ texto: text, guia_de: g.getAttribute('data-label'), tipo: 'guía cruza texto' });
        }
        if (FIXED.test(text)) {
          if (!withFixedArrows) continue;
          // 2b) Rótulos fijos (H, B, O, W): frente a las flechas de fuerzas (cuerpo y punta), que no pueden tocarlos.
          // Un W_n va junto a su propia flecha de peso (la más cercana): esa no cuenta.
          const ownWeight = /^W\d$/.test(text)
            ? drawn
                .filter((el) => (el.getAttribute('class') ?? '') === 'fig-force-weight')
                .reduce((best, el) => {
                  const dist = Math.min(...samples(el).map(([x, y]) => distToRect(x, y, rect)));
                  return best === null || dist < best.dist ? { el, dist } : best;
                }, null)?.el ?? null
            : null;
          for (const el of drawn) {
            const cls = el.getAttribute('class') ?? '';
            if (!cls.startsWith('fig-force-') || el === ownWeight) continue;
            const w = halfStroke(el) + (el.getAttribute('marker-end') || el.getAttribute('marker-start') ? ARROW_HEAD : 0);
            for (const [x, y] of samples(el)) {
              const d = distToRect(x, y, rect) - w;
              if (d < minimum) problems.push({ texto: text, flecha: cls, libre: Math.round(d * 10) / 10 });
            }
          }
          continue;
        }
        // 2) Rótulos móviles: a ≥ minimum px de las líneas del dibujo, salvo su flecha; su propia guía tampoco cuenta.
        const own = OWN.find(([re]) => re.test(text))?.[1] ?? null;
        const ownGuide = guides.find((g) => g.getAttribute('data-label') === id) ?? null;
        let free = Infinity;
        let by = null;
        for (const el of [...drawn, ...guides.filter((g) => g !== ownGuide)]) {
          const cls = el.getAttribute('class') ?? el.tagName;
          if (own !== null && cls === own) continue;
          const w = halfStroke(el) + (el.getAttribute('marker-end') || el.getAttribute('marker-start') ? ARROW_HEAD : 0);
          for (const [x, y] of samples(el)) {
            const d = distToRect(x, y, rect) - w;
            if (d < free) {
              free = d;
              by = cls;
            }
          }
        }
        out.push({ texto: text, libre: free === Infinity ? null : Math.round(free * 10) / 10, contra: by });
      }
      return { labels: out, problems, minimum };
    },
    [MIN_CLEARANCE_PX, ARROW_HEAD_PX, checkFixedArrows],
  );
}

/**
 * Regla de rótulos de MB-E29.2 (la de MB-E26.6 del PDF, en la app), medida con `getBBox()` en las unidades del SVG y en las
 * figuras de los cuatro tipos (`svg[role=img]` del Lienzo): ningún rótulo pisa a otro; ninguno queda a menos de `near` de la
 * punta de una flecha, de una cota o del contorno de un diagrama que no sean suyos; todos quedan dentro del marco de la figura; y el rótulo de una cota queda a `tail` o
 * más de la línea de la cola de una flecha horizontal ajena (la cola, prolongada `REACH` hacia fuera).
 * Lo propio de un rótulo: lo que comparte su grupo (`g`), lo que toca eso, y en el voladizo (`data-label`) la flecha o la
 * cota de la que es rótulo (el peso W_n, la más cercana).
 */
async function labelRules(page, near = RULE_NEAR_PX, tail = RULE_TAIL_PX) {
  return page.evaluate(
    ([NEAR, TAIL, REACH]) => {
      const out = [];
      const clipDist = (box, p) => Math.hypot(Math.max(box.x0 - p[0], 0, p[0] - box.x1), Math.max(box.y0 - p[1], 0, p[1] - box.y1));
      const hits = ([x1, y1, x2, y2], r) => {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const p = [-dx, dx, -dy, dy];
        const q = [x1 - r.x0, r.x1 - x1, y1 - r.y0, r.y1 - y1];
        let t0 = 0;
        let t1 = 1;
        for (let i = 0; i < 4; i += 1) {
          if (p[i] === 0) {
            if (q[i] < 0) return false;
          } else {
            const t = q[i] / p[i];
            if (p[i] < 0) t0 = Math.max(t0, t);
            else t1 = Math.min(t1, t);
          }
        }
        return t0 <= t1;
      };
      const pointSeg = (p, [x1, y1, x2, y2]) => {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const l2 = dx * dx + dy * dy;
        const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - x1) * dx + (p[1] - y1) * dy) / l2));
        return Math.hypot(p[0] - (x1 + t * dx), p[1] - (y1 + t * dy));
      };
      const segBox = (seg, r) => {
        if (hits(seg, r)) return 0;
        const corners = [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]];
        return Math.min(clipDist(r, [seg[0], seg[1]]), clipDist(r, [seg[2], seg[3]]), ...corners.map((c) => pointSeg(c, seg)));
      };
      const segsOf = (el) => {
        if (el.tagName === 'line') return [[+el.getAttribute('x1'), +el.getAttribute('y1'), +el.getAttribute('x2'), +el.getAttribute('y2')]];
        let pts;
        if (el.tagName === 'path') {
          const len = el.getTotalLength();
          const n = Math.max(2, Math.ceil(len / 3));
          pts = Array.from({ length: n + 1 }, (_, i) => {
            const q = el.getPointAtLength((len * i) / n);
            return [q.x, q.y];
          });
        } else {
          pts = (el.getAttribute('points') ?? '').trim().split(/\s+/).map((s) => s.split(',').map(Number));
          if (el.tagName === 'polygon') pts.push(pts[0]);
        }
        return pts.slice(1).map((q, i) => [pts[i][0], pts[i][1], q[0], q[1]]);
      };
      for (const svg of document.querySelectorAll('[data-testid="wall-canvas"] svg[role="img"]')) {
        const fig = svg.closest('figure')?.className ?? 'fig';
        const texts = [...svg.querySelectorAll('text')].filter((t) => !t.closest('defs') && !t.hasAttribute('transform') && t.textContent.trim() !== '');
        const lines = [...svg.querySelectorAll('line, polyline, polygon, path')].filter((el) => !el.closest('defs') && !el.closest('marker'));
        const cls = (el) => el.getAttribute('class') ?? '';
        const arrows = lines.filter((el) => el.tagName === 'line' && /^fig-(force|load)/.test(cls(el)) && el.hasAttribute('marker-end'));
        const dims = lines.filter((el) => el.tagName === 'line' && cls(el) === 'fig-dim');
        const contours = lines.filter((el) => /^(polyline|polygon)$/.test(el.tagName) || /fig-series/.test(cls(el))).filter((el) => /fig-(total|soil-pressure|surcharge|series)/.test(cls(el)));
        const boxOf = (t) => {
          const b = t.getBBox();
          return { x0: b.x, y0: b.y, x1: b.x + b.width, y1: b.y + b.height };
        };
        const DIM_LABEL = /^(H|B|Dp|D|L\d|2H\d\/3|recub)( = |\/|$|\.)|^recubrimiento/;
        const touch = (a, b) => {
          const ends = (el) => (el.tagName === 'line' ? [[+el.getAttribute('x1'), +el.getAttribute('y1')], [+el.getAttribute('x2'), +el.getAttribute('y2')]] : []);
          return ends(a).some((p) => segsOf(b).some((s) => pointSeg(p, s) < 1));
        };
        const boxes = texts.map((t) => ({ t, text: t.textContent.replace(/\s+/g, ' ').trim(), box: boxOf(t) }));
        const vb = svg.viewBox.baseVal;
        boxes.forEach((a, i) => {
          if (a.box.x0 < -0.5 || a.box.y0 < -0.5 || a.box.x1 > vb.width + 0.5 || a.box.y1 > vb.height + 0.5) out.push({ fig, texto: a.text, regla: 'sale del marco de la figura', libre: Math.round(Math.min(a.box.x0, a.box.y0, vb.width - a.box.x1, vb.height - a.box.y1) * 10) / 10 });
          for (const b of boxes.slice(i + 1)) {
            if (a.box.x0 < b.box.x1 && b.box.x0 < a.box.x1 && a.box.y0 < b.box.y1 && b.box.y0 < a.box.y1) out.push({ fig, texto: a.text, regla: 'se pisa con', con: b.text });
          }
        });
        for (const { t, text, box } of boxes) {
          const id = t.getAttribute('data-label');
          const own = new Set();
          const group = t.parentElement?.tagName === 'g' ? t.parentElement : null;
          if (group) for (const el of lines) if (group.contains(el)) own.add(el);
          for (const el of dims) for (const o of [...own]) if (o !== el && touch(o, el)) own.add(el);
          if (id !== null) {
            const byClass = (re) => arrows.filter((el) => re.test(cls(el)));
            const nearest = (list) => list.reduce((best, el) => {
              const d = Math.min(...segsOf(el).map((s) => segBox(s, box)));
              return best === null || d < best.d ? { el, d } : best;
            }, null)?.el;
            if (/^(PAh|PAv)/.test(text)) byClass(/^fig-force-active$/).forEach((el) => own.add(el));
            else if (/^(Pqh|Pqv|q)( = |$)/.test(text)) byClass(/^fig-force-surcharge$/).forEach((el) => own.add(el));
            else if (/^(PPh|PPv)/.test(text)) byClass(/^fig-force-passive$/).forEach((el) => own.add(el));
            else if (/^(N( = |$)|sin contacto)/.test(text)) byClass(/^fig-force-normal$/).forEach((el) => own.add(el));
            else if (/^W\d$/.test(text)) own.add(nearest(byClass(/^fig-force-weight$/)));
            else if (DIM_LABEL.test(text)) own.add(nearest(dims));
          }
          const isDim = DIM_LABEL.test(text);
          for (const el of arrows) {
            if (own.has(el)) continue;
            const tip = [+el.getAttribute('x2'), +el.getAttribute('y2')];
            const d = clipDist(box, tip);
            if (d < NEAR) out.push({ fig, texto: text, regla: 'punta de flecha ajena', libre: Math.round(d * 10) / 10, flecha: cls(el) });
            if (!isDim) continue;
            const tl = [+el.getAttribute('x1'), +el.getAttribute('y1')];
            const dx = tl[0] - tip[0];
            const dy = tl[1] - tip[1];
            const len = Math.hypot(dx, dy);
            if (len < 1e-9 || Math.abs(dx) < Math.abs(dy)) continue;
            const far = [tl[0] + (dx / len) * REACH, tl[1] + (dy / len) * REACH];
            const r = segBox([tl[0], tl[1], far[0], far[1]], box);
            if (r < TAIL) out.push({ fig, texto: text, regla: 'cota en la línea de la cola de una flecha ajena', libre: Math.round(r * 10) / 10, flecha: cls(el) });
          }
          for (const [kind, list] of [['cota ajena', dims], ['contorno ajeno', contours]]) {
            for (const el of list) {
              if (own.has(el)) continue;
              const d = Math.min(...segsOf(el).map((s) => segBox(s, box)));
              if (d < NEAR) out.push({ fig, texto: text, regla: kind, libre: Math.round(d * 10) / 10, marca: cls(el) });
            }
          }
        }
      }
      return out;
    },
    [near, tail, RULE_REACH_PX],
  );
}

/**
 * Letra de las figuras del Lienzo (MB-E30.3): el tamaño renderizado de cada `<text>` es su `font-size` por la escala de su
 * `viewBox` (la del `getScreenCTM`, también girado). Devuelve los que quedan bajo `MIN_FIGURE_FONT_PX`, con la altura de su caja.
 */
const MIN_FIGURE_FONT_PX = 10;
const smallFigureText = (page) =>
  page.evaluate((min) => {
    const small = [];
    let total = 0;
    for (const svg of document.querySelectorAll('[data-testid="wall-canvas"] svg[role="img"]')) {
      for (const t of svg.querySelectorAll('text')) {
        const box = t.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) continue;
        const m = t.getScreenCTM();
        const px = parseFloat(getComputedStyle(t).fontSize) * Math.hypot(m.a, m.b);
        total += 1;
        if (px < min - 0.05 || box.height < min) small.push({ texto: t.textContent.trim().slice(0, 24), px: Math.round(px * 10) / 10, alto: Math.round(box.height * 10) / 10 });
      }
    }
    return { total, small };
  }, MIN_FIGURE_FONT_PX);

/**
 * Rótulos de las figuras del Lienzo, a 1440, 1280, 1024 o 390 px, en un tema: las cuatro del voladizo (negative-3-1,
 * contacto-no-aviso5, Craig 6.4, S2) con las medidas de MB-F0A y, en los cuatro tipos (más FHWA, Das y Kramer), la regla de
 * MB-E29.2 (`labelRules`).
 */
async function labelClearanceFigures(browser, theme, width) {
  const tag = `${themeTag(theme)} ${width}px`;
  const { ctx, page, errors } = await openContext(browser, theme, width, width === 390 ? 844 : 900);
  try {
    await gotoWall(page);
    for (const [name, load, nFig] of [
      ['negative-3-1', () => pickFile(page, NEGATIVE_DOC), 1],
      ['contacto-no-aviso5', () => pickFile(page, CONTACTO_DOC), 1],
      ['craig_ejemplo_6_4', () => pickExample(page, 'craig_ejemplo_6_4'), 1],
      ['sintetico_s2_muro', () => pickExample(page, 'sintetico_s2_muro'), 1],
      ['fhwa_ejemplo_1', () => pickExample(page, 'fhwa_ejemplo_1'), 2],
      ['das_tablestaca', () => pickExample(page, 'das_tablestaca'), 1],
      ['kramer_ejemplo_11_1', () => pickExample(page, 'kramer_ejemplo_11_1'), 1],
    ]) {
      await load();
      await calcNow(page);
      await goView(page, 'canvas');
      await waitFigures(page, nFig);
      await page.waitForSelector('[data-testid="wall-canvas"] svg[role="img"]', { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(300);
      if (process.env.OGS_FOTO) await shot(page, `holguras-${themeTag(theme)}-${width}-${name}`);
      if (width === 390) {
        const letra = await smallFigureText(page);
        check(`${tag}: ${name}: ningún texto de las figuras queda bajo ${MIN_FIGURE_FONT_PX} px renderizados (${letra.total} textos, MB-E30.3)`, letra.total > 0 && letra.small.length === 0, {
          bajo: letra.small.length,
          ejemplos: letra.small.slice(0, 4),
        });
      }
      if (/^(negative|contacto|craig|sintetico)/.test(name)) {
        // Rótulos fijos frente a flechas: se exige a 1024 px o más. A 390 px la figura va a 1:500 y los fijos (B, W) no se mueven.
        const measured = await labelClearance(page, width >= 1024);
        if (measured === null) {
          check(`${tag}: ${name}: hay figura del muro en voladizo`, false, {});
          continue;
        }
        const { labels, problems } = measured;
        const bad = labels.filter((l) => l.libre === null || l.libre < MIN_CLEARANCE_PX);
        check(`${tag}: ${name}: ${labels.length} rótulos móviles a ≥ ${MIN_CLEARANCE_PX} px de las líneas del dibujo`, labels.length > 0 && bad.length === 0, {
          peor: labels.reduce((m, l) => (l.libre !== null && (m === null || l.libre < m.libre) ? l : m), null),
          malos: bad.slice(0, 4),
        });
        const guideProblems = problems.filter((p) => p.tipo);
        const arrowProblems = problems.filter((p) => p.flecha);
        check(`${tag}: ${name}: ninguna guía pasa por un texto de la figura`, guideProblems.length === 0, { malos: guideProblems.slice(0, 4) });
        check(`${tag}: ${name}: ningún rótulo fijo (H, B, O, W) a menos de ${MIN_CLEARANCE_PX} px de una flecha de fuerzas`, arrowProblems.length === 0, {
          malos: arrowProblems.slice(0, 4),
        });
      }
      const rules = await labelRules(page);
      check(
        `${tag}: ${name}: rótulos sin pisarse, a ≥ ${RULE_NEAR_PX} px de puntas, cotas y contornos ajenos y las cotas a ≥ ${RULE_TAIL_PX} px de la cola de una flecha horizontal ajena (MB-E29.2)`,
        rules.length === 0,
        { malos: rules.slice(0, 12), total: rules.length },
      );
    }
  } catch (error) {
    check(`${tag}: rótulos de la figura medidos en Chrome, sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    check(`${tag}: rótulos de la figura, sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
}

/** Flechas de fuerzas del muro y su rótulo completo («P_Ah = 52,0 kN/m») dentro del dibujo (MB-F0A, reglas 1–3 y 6). */
const FORCE_LABEL_RE = {
  'fig-force-active': /^PAh = /,
  'fig-force-passive-h': /^PPh = /,
  'fig-force-passive-v': /^PPv = /,
  'fig-force-surcharge-h': /^Pqh = /,
  'fig-force-surcharge-v': /^q = /,
  'fig-force-normal': /^N = /,
};

async function forceArrowsInDrawing(browser, theme, width, load, name) {
  const tag = `${themeTag(theme)} ${width}px`;
  const { ctx, page, errors } = await openContext(browser, theme, width, 900);
  try {
    await gotoWall(page);
    await load(page);
    await calcNow(page);
    await goView(page, 'canvas');
    await page.waitForSelector('figure.fig-retaining svg', { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(300);
    const r = await page.evaluate((reList) => {
      const fig = document.querySelector('figure.fig-retaining');
      const svg = fig?.querySelector('svg');
      if (!svg) return null;
      const texts = [...svg.querySelectorAll('text')].map((t) => t.textContent.trim());
      const arrows = [...svg.querySelectorAll('line')].filter((l) => (l.getAttribute('class') ?? '').startsWith('fig-force-'));
      const kinds = arrows.map((l) => {
        const c = l.getAttribute('class');
        const horizontal = Math.abs(+l.getAttribute('y1') - +l.getAttribute('y2')) < 0.5;
        if (c === 'fig-force-active') return 'fig-force-active';
        if (c === 'fig-force-passive') return horizontal ? 'fig-force-passive-h' : 'fig-force-passive-v';
        if (c === 'fig-force-surcharge') return horizontal ? 'fig-force-surcharge-h' : 'fig-force-surcharge-v';
        if (c === 'fig-force-normal') return 'fig-force-normal';
        return null; // pesos (W1…W4): rótulos fijos
      });
      // Ninguna flecha de fuerzas cruza a otra (MB-F0A): pares de segmentos con cruce propio.
      const force = arrows.map((l) => [+l.getAttribute('x1'), +l.getAttribute('y1'), +l.getAttribute('x2'), +l.getAttribute('y2'), l.getAttribute('class')]);
      const orient = (ax, ay, bx, by, cx, cy) => Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
      const crossings = [];
      for (let i = 0; i < force.length; i += 1) {
        for (let j = i + 1; j < force.length; j += 1) {
          const [ax, ay, bx, by] = force[i];
          const [cx, cy, dx, dy] = force[j];
          const o1 = orient(ax, ay, bx, by, cx, cy);
          const o2 = orient(ax, ay, bx, by, dx, dy);
          const o3 = orient(cx, cy, dx, dy, ax, ay);
          const o4 = orient(cx, cy, dx, dy, bx, by);
          if (o1 * o2 < 0 && o3 * o4 < 0) crossings.push(`${force[i][4]} x ${force[j][4]}`);
        }
      }
      const missing = [];
      const counted = new Set();
      kinds.forEach((k) => {
        if (k === null || counted.has(k)) return;
        counted.add(k);
        const ok = texts.some((t) => reList[k] && new RegExp(reList[k]).test(t));
        if (!ok) missing.push(k);
      });
      // Líneas «Rótulo sin sitio» que repiten una fuerza que ya está en «Fuerzas del caso».
      const overflow = [...fig.querySelectorAll('li.fig-legend-overflow')].map((li) => li.textContent.trim());
      const forceOverflow = overflow.filter((t) => /kN\/m/.test(t));
      return { arrows: counted.size, missing, forceOverflow, overflow: overflow.length, crossings };
    }, Object.fromEntries(Object.entries(FORCE_LABEL_RE).map(([k, re]) => [k, re.source])));
    if (r === null) {
      check(`${tag}: ${name}: hay figura del muro en voladizo`, false, {});
    } else {
      check(`${tag}: ${name}: ${r.arrows} tipos de flecha de fuerzas, cada una con su rótulo completo dentro del dibujo`, r.missing.length === 0, {
        sin_rotulo: r.missing,
      });
      check(`${tag}: ${name}: ninguna fuerza repetida en «Rótulo sin sitio» (ya está en «Fuerzas del caso»)`, r.forceOverflow.length === 0, {
        repetidas: r.forceOverflow.slice(0, 3),
      });
      check(`${tag}: ${name}: ninguna flecha de fuerzas cruza a otra (pesos, N, empujes)`, r.crossings.length === 0, { cruces: r.crossings.slice(0, 4) });
    }
  } catch (error) {
    check(`${tag}: ${name}: flechas de fuerzas medidas en Chrome, sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    check(`${tag}: ${name}: flechas, sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
}

/** Inyecta en la página la biblioteca de medidas (A12, A14, A15 y A11 del contrato UA): `window.__q`. */
function installLib() {
  const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
  const vis = (el) => {
    if (!el.getClientRects().length) return false;
    const cs = getComputedStyle(el);
    return cs.visibility === 'visible' || cs.visibility === '';
  };
  const txt = (n, forced) => {
    if (n.nodeType === 3) return n.nodeValue;
    if (n.nodeType !== 1) return '';
    if (!forced) {
      if (n.getAttribute('aria-hidden') === 'true') return '';
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden') return '';
    }
    if (n instanceof SVGElement) {
      const t = n.querySelector(':scope > title');
      return t ? t.textContent : '';
    }
    if (n.tagName === 'IMG') return n.getAttribute('alt') ?? '';
    return [...n.childNodes].map((c) => txt(c, forced)).join(n.tagName === 'DIV' || n.tagName === 'P' ? ' ' : '');
  };
  const accName = (el) => {
    const lb = el.getAttribute('aria-labelledby');
    if (lb) {
      const s = norm(lb.split(/\s+/).map((id) => document.getElementById(id)).filter(Boolean).map((e) => txt(e, true)).join(' '));
      if (s) return s;
    }
    const al = el.getAttribute('aria-label');
    if (al && norm(al)) return norm(al);
    const t = norm(txt(el, false));
    if (t) return t;
    return norm(el.getAttribute('title') ?? '');
  };
  const desc = (el) => {
    const cls = typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/)[0]}` : '';
    return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${cls}[${(accName(el) || el.textContent || '').trim().slice(0, 28)}]`;
  };
  // Emojis y dingbats (A12): ⚠ ▾ ✓ ✕ ↵ ▶ ⏸ y similares.
  const EMOJI = /[\u2190-\u21FF\u2300-\u23FF\u25A0-\u25FF\u2600-\u27BF\u2B00-\u2BFF\uFE0F\u{1F000}-\u{1FAFF}]/u;
  const allVisible = (sel) => [...document.querySelectorAll(sel)].filter((e) => vis(e) && !e.closest('svg'));
  const TARGETS = 'button, a[href], [role=tab], [role=button], [role=menuitem], select, textarea, summary, input:not([type=hidden]):not([type=file])';
  window.__q = {
    vis,
    accName,
    desc,
    /** Botones visibles con nombre «Calcular» (A11: uno solo visible). */
    calcularVisibles() {
      return allVisible('button, [role=button]').filter((e) => accName(e) === 'Calcular').map(desc);
    },
    /** Emojis, botones sin nombre y objetivos menores que `min` px del estado actual de la página (A12, A14, A15). */
    sweep(min = 24) {
      const emoji = [];
      for (const el of allVisible('button, [role=tab], [role=button], [role=menuitem], summary, h1, h2, h3, h4, h5, h6, [role=heading]')) {
        const m = el.textContent.match(EMOJI);
        if (m) emoji.push(`${desc(el)} «${m[0]}» U+${m[0].codePointAt(0).toString(16).toUpperCase()}`);
      }
      const unnamed = allVisible('button, [role=button]').filter((e) => !accName(e)).map(desc);
      const small = [];
      for (const el of allVisible(TARGETS)) {
        if (el.matches('a[href]') && el.closest('p, li, dd') && el.parentElement && norm(el.parentElement.textContent) !== norm(el.textContent)) continue; // enlace en línea (WCAG 2.5.8)
        let r = el.getBoundingClientRect();
        if (r.width <= 1 && r.height <= 1) continue; // texto solo para lectores
        if (el.matches('input[type=checkbox], input[type=radio]')) {
          const lab = el.closest('label') ?? (el.id ? document.querySelector(`label[for="${el.id}"]`) : null);
          if (lab) {
            const lr = lab.getBoundingClientRect();
            if (lr.width * lr.height > r.width * r.height) r = lr;
          }
        }
        if (r.width + 0.5 < min || r.height + 0.5 < min) small.push(`${desc(el)} ${Math.round(r.width * 10) / 10}×${Math.round(r.height * 10) / 10}`);
      }
      return { emoji, unnamed, small };
    },
  };
}

/** Axe (wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa): violaciones serias o críticas del documento actual. */
async function axeViolations(page) {
  if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ path: AXE });
  return page.evaluate(async () => {
    const r = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
      resultTypes: ['violations'],
    });
    return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id} (${v.impact}, ${v.nodes.length})`);
  });
}

/** Axe (configuración por omisión de axe-core), para los estados de la fase 0 (MB-F0A). */
async function axeSerious(page, tag) {
  if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ path: AXE });
  const found = await page.evaluate(async () => {
    const r = await window.axe.run(document, { resultTypes: ['violations'] });
    return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id} (${v.impact}, ${v.nodes.length})`);
  });
  check(`${tag}: axe sin violaciones serias ni críticas`, found.length === 0, { violaciones: found });
}

/** U-09: cada región con desplazamiento es enfocable (`tabindex=0`, `role=region`, con nombre) si y solo si desborda. */
async function regionsHonest(page, tag) {
  const regions = await page.evaluate(() =>
    [...document.querySelectorAll('#wa-view-results-panel .wall-scroll, #wa-view-alternatives-panel .wall-scroll, #wa-view-report-panel .wall-scroll')].map((el) => ({
      desborda: el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1,
      enfocable: el.tabIndex === 0 && el.getAttribute('role') === 'region' && (el.getAttribute('aria-label') ?? '').trim() !== '',
      nombre: el.getAttribute('aria-label'),
    })),
  );
  const bad = regions.filter((r) => r.desborda !== r.enfocable);
  check(`${tag}: ${regions.length} regiones con desplazamiento; enfocables con nombre solo si desbordan (U-09)`, bad.length === 0, {
    desbordan: regions.filter((r) => r.desborda).length,
    malas: bad.slice(0, 3),
  });
}

/** Códigos del contrato (MB-n, MV-n, EM-n, TV-n) y `title`: ver `codeLeaks`. Cuenta los mismos casos del recorrido. */

/**
 * Tema claro u oscuro: el recorrido de cifras (ejemplos, CSV, guardar, figuras, MB-E16 y Broms), en el orden de la versión
 * anterior del guion.
 */
async function runTheme(browser, theme) {
  const tag = themeTag(theme);
  const started = Date.now();
  const { ctx, page, errors } = await openContext(browser, theme);
  try {
    // 1. Página de muros (MB-E20.1: se llega desde el editor con «Archivo ▸ Nuevo ▸ Muro»; el enlace «Muros» ya no existe).
    await openWall(page, theme, tag);
    await shot(page, `${tag}-01-muros`);

    // 2. FHWA (berlinés): T_H1 = 168,5; CSV; guardar y volver a abrir; figuras de la Parte 1.
    check(`${tag}: FHWA calcula`, await calculate(page, 'fhwa_ejemplo_1'), {});
    await goView(page, 'results');
    const th1 = await valueOf(page, 'Carga horizontal, zona 1');
    check(`${tag}: FHWA, T_H1 = 168,5`, th1 === '168,5', { valor: th1 });
    // U-13: ningún código del contrato como texto en los resultados (van en title).
    const leaks = await codeLeaks(page);
    check(`${tag}: FHWA, ningún código del contrato (MB-n, MV-n, EM-n, TV-n) como texto en los resultados`, leaks.length === 0, { codigos: leaks.slice(0, 5) });
    await shot(page, `${tag}-02-fhwa`);
    await figures(page, `${tag}: FHWA (berlinés, Parte 1)`, 2);

    // Alternativas (CSV): cabecera de 30 columnas y 46 líneas.
    await openMenu(page, 'Exportar');
    const [csvDownload] = await Promise.all([
      page.waitForEvent('download'),
      menuButton(page, 'Alternativas (CSV)').click(),
    ]);
    await closeMenus(page);
    const csvFile = path.join(OUT, `${tag}-fhwa-alternativas.csv`);
    await csvDownload.saveAs(csvFile);
    const csv = readFileSync(csvFile, 'utf8');
    const lines = csv.split('\r\n').filter((l) => l.length > 0);
    check(`${tag}: CSV con la cabecera de 30 columnas`, lines[0] === CSV_HEADER.join(','), { columnas: lines[0].split(',').length });
    // Cabecera + 45 registros = 46 líneas (las alternativas del optimizador de FHWA).
    check(`${tag}: CSV con 46 líneas (cabecera y 45 registros)`, lines.length === 46, { lineas: lines.length, registros: lines.length - 1 });

    // Guardar, volver a abrir y guardar otra vez: el JSON es igual.
    await openMenu(page, 'Archivo');
    const [saveDownload] = await Promise.all([page.waitForEvent('download'), menuButton(page, 'Guardar').click()]);
    await closeMenus(page);
    const savedFile = path.join(OUT, `${tag}-guardado.ogw.json`);
    await saveDownload.saveAs(savedFile);
    const saved = readFileSync(savedFile, 'utf8');
    await pickFile(page, savedFile);
    await page.getByText('Documento abierto:').waitFor({ timeout: 30000 });
    await openMenu(page, 'Archivo');
    const [againDownload] = await Promise.all([page.waitForEvent('download'), menuButton(page, 'Guardar').click()]);
    await closeMenus(page);
    const againFile = path.join(OUT, `${tag}-guardado-de-nuevo.ogw.json`);
    await againDownload.saveAs(againFile);
    const again = readFileSync(againFile, 'utf8');
    check(`${tag}: guardar, volver a abrir y guardar: el JSON es igual`, again === saved && JSON.stringify(JSON.parse(again)) === JSON.stringify(JSON.parse(saved)), {
      bytes: saved.length,
    });

    // 3. Craig (muro en voladizo): FS al deslizamiento 1,380 y al volcamiento 2,584 (tres decimales; caso por omisión).
    check(`${tag}: Craig calcula`, await calculate(page, 'craig_ejemplo_6_4'), {});
    await goView(page, 'results');
    const craig = await page.evaluate(() => {
      const table = document.querySelector('#wa-view-results-panel table.wall-cases');
      const def = table ? [...table.querySelectorAll('tbody tr')].find((r) => /\(por omisión\)/.test(r.textContent)) : null;
      const cells = def ? [...def.querySelectorAll('td')].map((td) => td.textContent.trim()) : [];
      return { caso: cells[0] ?? null, desl: cells[1] ?? null, volc: cells[3] ?? null };
    });
    check(`${tag}: Craig, FS al deslizamiento = 1,380 y al volcamiento = 2,584 (caso por omisión, tres decimales)`, craig.desl === '1,380' && craig.volc === '2,584' && craig.caso !== null, craig);
    await shot(page, `${tag}-03-craig`);
    await figures(page, `${tag}: Craig`, 1);

    // 4. S2 (muro en voladizo con sismo): elegir un caso en la tabla cambia el HUD y la figura.
    check(`${tag}: S2 calcula`, await calculate(page, 'sintetico_s2_muro'), {});
    await goView(page, 'results');
    const leaksS2 = await codeLeaks(page);
    check(`${tag}: S2, ningún código del contrato como texto en los resultados`, leaksS2.length === 0, { codigos: leaksS2.slice(0, 5) });
    // Pendiente visual de MB-E16: los símbolos con subíndice se ven como subíndice, no con guion bajo (P_Ah, M_R…).
    const forces = await page.evaluate(() => {
      const table = [...document.querySelectorAll('#wa-view-results-panel table')].find((t) => /Fuerzas y momentos de cada caso/.test(t.querySelector('caption')?.textContent ?? ''));
      return table ? { guion: /_/.test(table.textContent), subindices: table.querySelectorAll('sub').length } : null;
    });
    check(`${tag}: S2, la tabla de fuerzas por caso muestra P_Ah y M_R con subíndice (sin guion bajo)`, forces !== null && !forces.guion && forces.subindices > 0, forces ?? {});
    const cases = page.locator('table.wall-cases .wall-case-pick');
    const caseCount = await cases.count();
    check(`${tag}: S2, la tabla de casos ofrece los casos del informe (un botón por caso)`, caseCount >= 2, { casos: caseCount });
    const s2Figures = await figures(page, `${tag}: S2 (voladizo y sismo)`, 2);
    await goView(page, 'canvas');
    await labelsClear(page, `${tag}: S2 (voladizo)`);
    await goView(page, 'results');
    const hudBefore = await page.evaluate(() => document.querySelector('[data-testid="result-summary"]')?.textContent ?? '');
    await cases.nth(1).click();
    await page.waitForTimeout(300);
    const otherLabel = (await cases.nth(1).textContent())?.trim() ?? '';
    await goView(page, 'canvas');
    await page.waitForTimeout(250);
    await waitFigures(page, 2);
    const after = await page.evaluate(() => document.querySelector('[data-testid="wall-canvas"] svg[role="img"]')?.getAttribute('aria-label') ?? '');
    const hudAfter = await page.evaluate(() => document.querySelector('[data-testid="result-summary"]')?.textContent ?? '');
    check(`${tag}: S2, elegir otro caso en la tabla cambia la figura del muro y el HUD`, after.includes(`Caso ${otherLabel}`) && hudAfter !== hudBefore && !(s2Figures[0]?.label ?? '').includes(`Caso ${otherLabel}`), {
      caso: otherLabel,
    });
    await page.locator('[data-testid="wall-canvas"] svg[role="img"]').first().screenshot({ path: path.join(OUT, `${safe(tag)}-fig-voladizo.png`), timeout: 4000 }).catch(() => {});
    await page.locator('[data-testid="wall-canvas"] svg[role="img"]').nth(1).screenshot({ path: path.join(OUT, `${safe(tag)}-fig-sismo-voladizo.png`), timeout: 4000 }).catch(() => {});

    // S2 tiene tres casos. El encabezado dice «FS estáticos» y una nota dice que el barrido sísmico informa empujes.
    await goView(page, 'results');
    const marks = await page.evaluate(() => {
      const table = document.querySelector('table.wall-cases');
      const rows = table ? [...table.querySelectorAll('tbody tr')] : [];
      const count = (re) => rows.reduce((n, r) => n + [...r.querySelectorAll('.wall-tag')].filter((c) => re.test(c.textContent)).length, 0);
      return { desliz: count(/mín\. desliz\./), sinPasivo: count(/mín\. sin pasivo/), volc: count(/mín\. volc\./), columnasFS: table ? table.querySelectorAll('thead th').length - 1 : 0 };
    });
    check(`${tag}: S2, deslizamiento y volcamiento marcan su mínimo («mín. desliz.» y «mín. volc.»)`, marks.desliz === 1 && marks.volc === 1, marks);
    check(`${tag}: S2, cada columna de FS marca su mínimo («mín.» en las tres: deslizamiento, sin pasivo y volcamiento; MB-E16 punto 13)`, marks.desliz === 1 && marks.sinPasivo === 1 && marks.volc === 1, { ...marks, columnasFS: marks.columnasFS });
    const heading = await page.evaluate(() => [...document.querySelectorAll('h3')].some((h) => h.textContent.includes('FS estáticos')));
    const sismicNote = await page.evaluate(() => [...document.querySelectorAll('p')].some((p) => p.textContent.includes('informa empujes')));
    check(`${tag}: S2, el encabezado dice «FS estáticos» y una nota dice que el barrido sísmico informa empujes`, heading && sismicNote, { heading, sismicNote });
    await page
      .locator('section.wall-block')
      .filter({ has: page.locator('caption', { hasText: 'Casos del informe' }) })
      .first()
      .screenshot({ path: path.join(OUT, `${safe(tag)}-casos-minimos.png`) })
      .catch(() => {});

    // 5. Kramer (empuje sísmico): P_AE de la fila k_h = 0,15 = 72,34; nota de k_v (k_v = 0,075).
    check(`${tag}: Kramer calcula`, await calculate(page, 'kramer_ejemplo_11_1'), {});
    await goView(page, 'results');
    const pae = await page.evaluate(() => {
      const table = document.querySelector('table.wall-seismic');
      if (!table) return null;
      const col = [...table.querySelectorAll('thead th')].findIndex((th) => th.textContent.trim().startsWith('PAE'));
      const tr = [...table.querySelectorAll('tbody tr')].find((r) => r.querySelector('td')?.textContent.trim() === '0,150');
      return tr && col >= 0 ? tr.querySelectorAll('td')[col]?.textContent.trim() ?? null : null;
    });
    check(`${tag}: Kramer, P_AE de la fila 0,15 = 72,34`, pae === '72,34', { valor: pae });
    // El texto de la nota con sus subíndices como <sub> (textContent: «Con kv ≠ 0», «por eso en kh = 0»).
    const note = (await page.locator('.wall-note').first().textContent()) ?? '';
    check(`${tag}: Kramer, con k_v ≠ 0 hay nota bajo la tabla sísmica`, note.startsWith('Con kv ≠ 0') && note.includes('Kramer (1996)') && note.includes('por eso en kh = 0'), {
      nota: note.slice(0, 40),
    });
    await figures(page, `${tag}: Kramer (empuje sísmico)`, 1);
    await page.locator('[data-testid="wall-canvas"] svg[role="img"]').first().screenshot({ path: path.join(OUT, `${safe(tag)}-fig-sismo.png`), timeout: 4000 }).catch(() => {});

    // 6. Das (tablestaca en voladizo): ficha 5,40 y M_máx 209,6.
    check(`${tag}: Das calcula`, await calculate(page, 'das_tablestaca'), {});
    await goView(page, 'results');
    // La página muestra 5,403 y 209,58; el brief pide 5,40 (a dos decimales) y 209,6 (a uno): se compara redondeado así.
    const ficha = await valueOf(page, 'Ficha adoptada, D·(1 + incremento)', true);
    const mmax = await valueOf(page, 'Momento máximo por metro de muro');
    const round = (text, d) => (text === null ? null : Math.round(Number(text.replace(',', '.')) * 10 ** d) / 10 ** d);
    check(`${tag}: Das, ficha 5,40 y M_máx 209,6`, round(ficha, 2) === 5.4 && round(mmax, 1) === 209.6, { ficha, M_max: mmax });
    await figures(page, `${tag}: Das (tablestaca)`, 1);
    await shot(page, `${tag}-06-das`);
    await page.locator('[data-testid="wall-canvas"] svg[role="img"]').first().screenshot({ path: path.join(OUT, `${safe(tag)}-fig-tablestaca.png`), timeout: 4000 }).catch(() => {});

    // 7. Borrador inválido, resultado desactualizado y el informe JSON (Kramer; MB-E16 puntos 8, 9 y 14).
    await draftBlocking(page, tag);
    await pickExample(page, 'kramer_ejemplo_11_1');
    await calcNow(page);
    await goStep(page, 'sismo');
    await page.fill('#wf-seismic-kv', '0,05');
    await calcNow(page);
    await reportExport(page, tag);

    // 8. Broms: la fila de empotramiento según active_pressure (MB-E16 punto 11).
    await bromsRows(page, tag);
  } catch (error) {
    check(`${tag}: el recorrido termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
    await shot(page, `${tag}-error`).catch(() => {});
  } finally {
    check(`${tag}: sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
  // 9. negative-3-1 a 1440 × 900 (N < 0; MB-E16 puntos 1 y 10) y contacto-no-aviso5, en su propio contexto.
  await negativeFigure(browser, theme, tag);
  await negativeFigure(browser, theme, tag, CONTACTO_DOC, 'contacto-no-aviso5');
  await casesFit(browser, theme, tag);
  return { tema: theme, segundos: Math.round((Date.now() - started) / 100) / 10 };
}

/** W01: los cuatro tipos y todas sus vistas, sin errores de consola ni HTTP ≥ 400, en un tema. */
async function w01(browser, theme) {
  const tag = themeTag(theme);
  const { ctx, page, errors } = await openContext(browser, theme, 1440, 900);
  const visited = [];
  try {
    await gotoWall(page);
    for (const k of KINDS) {
      await pickExample(page, k.file);
      await calcNow(page);
      for (const [id] of k.views) {
        await goView(page, id);
        visited.push(`${k.key}/${id}`);
      }
    }
    await goView(page, 'canvas');
  } catch (error) {
    check(`W01 ${tag}: el recorrido termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    check(`W01 ${tag}: los cuatro tipos y sus ${visited.length} vistas sin errores de consola ni HTTP ≥ 400`, errors.length === 0, {
      vistas: visited.length,
      errores: errors.slice(0, 4),
    });
    await ctx.close();
  }
}

/** Despliega el HUD compacto (la píldora `wall-hud-pill`) si está plegado; con el HUD de cuerpo fijo no hace nada. */
async function expandHud(page) {
  const pill = page.locator('[data-testid="wall-hud-pill"][aria-expanded="false"]');
  if ((await pill.count()) > 0) {
    await pill.first().click();
    await page.waitForTimeout(150);
  }
}

/**
 * Dato clave del HUD, medido en el viewport: con HUD compacto (bajo 1200 px, o siempre en el berlinés) es la píldora que lo
 * resume (`data-testid="wall-hud-pill"`); si no, la primera cifra del cuerpo (`.wall-hud-value`). `ok`: dentro del viewport.
 */
async function hudKey(page) {
  return page.evaluate(() => {
    const pill = document.querySelector('[data-testid="wall-hud-pill"]');
    const target = pill ?? document.querySelector('[data-testid="result-summary"] .wall-hud-value');
    if (!target) return { ok: false, dato: null, compacto: pill !== null };
    const b = target.getBoundingClientRect();
    return {
      ok: b.height > 0 && b.top >= 0 && b.bottom <= innerHeight,
      compacto: pill !== null,
      top: Math.round(b.top),
      bottom: Math.round(b.bottom),
      ih: innerHeight,
      dato: target.textContent.replace(/\s+/g, ' ').trim().slice(0, 60),
    };
  });
}

/** W02: sin desplazamiento de página desde 768 px (en las vistas de los cuatro tipos) y el FS clave en el viewport a 1440 y 1280. */
async function w02(browser, theme) {
  const tag = themeTag(theme);
  for (const [w, h] of [[768, 1024], [1024, 768], [1280, 800], [1366, 768], [1440, 900]]) {
    const { ctx, page } = await openContext(browser, theme, w, h);
    const scrolls = [];
    const clave = [];
    try {
      await gotoWall(page);
      for (const k of KINDS) {
        await pickExample(page, k.file);
        await calcNow(page);
        for (const [id] of k.views) {
          await goView(page, id);
          const m = await page.evaluate(() => ({ sh: document.scrollingElement.scrollHeight, ch: document.scrollingElement.clientHeight }));
          if (m.sh > m.ch + 1) scrolls.push(`${k.key}/${id}: ${m.sh} > ${m.ch}`);
        }
        await goView(page, 'canvas');
        clave.push({
          tipo: k.key,
          ...(await hudKey(page)),
        });
      }
    } catch (error) {
      scrolls.push(`excepción: ${String(error?.message ?? error).slice(0, 120)}`);
    } finally {
      await ctx.close();
    }
    check(`W02 ${tag} ${w}×${h}: sin desplazamiento de página en las vistas de los cuatro tipos`, scrolls.length === 0, { desplazadas: scrolls.slice(0, 4) });
    if (w === 1280 || w === 1440) {
      check(`W02 ${tag} ${w}×${h}: el dato clave del HUD (la píldora si es compacto) en el viewport tras «Calcular», en los cuatro tipos`, clave.length === KINDS.length && clave.every((c) => c.ok), {
        datos: clave.map((c) => `${c.tipo}${c.compacto ? ' (compacto)' : ''}: ${c.dato ?? '—'} (${c.top ?? '—'}…${c.bottom ?? '—'} de ${c.ih ?? '—'})`),
      });
    }
  }
}

/** W03: `scrollWidth ≤ innerWidth` en 320, 390, 768, 1024, 1280 y 1440, en las vistas de los cuatro tipos (oscuro). */
async function w03(browser) {
  for (const w of [320, 390, 768, 1024, 1280, 1440]) {
    const { ctx, page } = await openContext(browser, 'dark', w, 900);
    const fails = [];
    try {
      await gotoWall(page);
      for (const k of KINDS) {
        await pickExample(page, k.file);
        await calcNow(page);
        for (const [id] of k.views) {
          await goView(page, id);
          const o = await page.evaluate(() => {
            const se = document.scrollingElement;
            const sw = Math.max(se.scrollWidth, document.body.scrollWidth);
            const wide = sw > innerWidth
              ? [...document.querySelectorAll('body *')]
                  .filter((e) => e.getClientRects().length > 0 && e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('svg'))
                  .slice(0, 3)
                  .map((e) => `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]} →${Math.round(e.getBoundingClientRect().right)}`)
              : [];
            return { sw, iw: innerWidth, wide };
          });
          if (o.sw > o.iw) fails.push(`${k.key}/${id}: ${o.sw} > ${o.iw} (${o.wide.join(', ')})`);
        }
      }
    } catch (error) {
      fails.push(`excepción: ${String(error?.message ?? error).slice(0, 120)}`);
    } finally {
      check(`W03 oscuro ${w} px: scrollWidth ≤ innerWidth en las vistas de los cuatro tipos`, fails.length === 0, { desbordan: fails.slice(0, 4) });
      await ctx.close();
    }
  }
}

/** W04 (fuentes como A04) y W05 (primario como A05), en un tema, con el ejemplo del voladizo calculado. */
async function w04w05(browser, theme) {
  const tag = themeTag(theme);
  const { ctx, page, errors } = await openContext(browser, theme, 1440, 900);
  try {
    await gotoWall(page);
    await calculate(page, 'craig_ejemplo_6_4');
    await expandHud(page); // si el HUD es compacto, las cifras están en el cuerpo plegado: se despliega antes de leerlas
    const f = await page.evaluate(async () => {
      await document.fonts.ready;
      const fams = [...document.fonts].filter((x) => x.status === 'loaded').map((x) => x.family.replace(/["']/g, ''));
      const first = (el) => (el ? getComputedStyle(el).fontFamily.split(',')[0].trim().replace(/^["']+|["']+$/g, '') : null);
      const hud = document.querySelector('[data-testid="result-summary"] .wall-hud-value');
      return { body: first(document.body), fams, hud: hud ? { f: first(hud), n: getComputedStyle(hud).fontVariantNumeric, t: hud.textContent.trim() } : null };
    });
    const fails = [];
    if (!/^Outfit/.test(f.body ?? '')) fails.push(`la familia del body es «${f.body}»`);
    if (!f.fams.includes('Outfit Variable')) fails.push('«Outfit Variable» no está cargada en document.fonts');
    if (!f.fams.includes('JetBrains Mono Variable')) fails.push('«JetBrains Mono Variable» no está cargada en document.fonts');
    if (!f.hud) fails.push('no hay dato de FS en el HUD');
    else {
      if (!/^JetBrains Mono/.test(f.hud.f ?? '')) fails.push(`el FS del HUD va en «${f.hud.f}»`);
      if (!/tabular-nums/.test(f.hud.n ?? '')) fails.push(`el FS del HUD no usa tabular-nums (${f.hud.n})`);
    }
    check(`W04 ${tag}: fuentes como A04 (Outfit en el cuerpo; Outfit y JetBrains Mono cargadas; FS del HUD en mono tabular)`, fails.length === 0, {
      fallos: fails,
      cuerpo: f.body,
      hud: f.hud,
    });

    // El color se lee en reposo: sin el puntero encima (el hover oscurece el fondo) y con sus transiciones terminadas
    // (la lectura a mitad de la transición dio rgb(43, 117, 192) frente a rgb(44, 119, 195), MB-E32.19).
    await page.mouse.move(0, 0);
    const btn = await page.locator('.ua-check').evaluate(async (b) => {
      await Promise.all(b.getAnimations().map((a) => a.finished.catch(() => undefined)));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const cs = getComputedStyle(b);
      return { bg: cs.backgroundColor, color: cs.color, disabled: b.disabled, hover: b.matches(':hover') };
    });
    const wantBg = theme === 'dark' ? 'rgb(44, 119, 195)' : 'rgb(47, 109, 168)';
    check(`W05 ${tag}: primario como A05 (fondo de «Calcular» ${wantBg}, texto blanco)`, btn.bg === wantBg && btn.color === 'rgb(255, 255, 255)', btn);
  } catch (error) {
    check(`W04-W05 ${tag}: medidas de fuentes y primario sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    check(`W04-W05 ${tag}: sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
}

/** W06: tema como A06. Sin preferencia guardada, el tema es oscuro (aunque el sistema esté en claro); el botón cambia y persiste. */
async function w06Theme(browser) {
  const { ctx, page, errors } = await openContext(browser, null, 1440, 900);
  try {
    await page.goto(BASE);
    await page.waitForSelector('[data-layer="regions"] polygon', { timeout: 60000 });
    await page.goto(WALL);
    await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
    const st = await page.evaluate(() => ({ theme: document.documentElement.getAttribute('data-theme'), stored: localStorage.getItem('ogs.theme.v1') }));
    const fails = [];
    if (st.stored !== null) fails.push(`localStorage tenía ogs.theme.v1=${st.stored}`);
    if (st.theme !== 'dark') fails.push(`data-theme=${st.theme} con el sistema en claro y sin preferencia (se esperaba dark)`);
    const bgBefore = await page.evaluate(FONDO_JS);
    const toggle = page.getByRole('button', { name: /^Cambiar a tema (claro|oscuro)$/ });
    if ((await toggle.count()) === 0) fails.push('no existe el botón «Cambiar a tema claro/oscuro»');
    else {
      const name0 = await toggle.first().getAttribute('aria-label');
      if (name0 !== 'Cambiar a tema claro') fails.push(`en oscuro el botón se llama «${name0}»`);
      await page.evaluate(() => {
        window.__noReload = 1;
      });
      await toggle.first().click();
      await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light', null, { timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(300);
      const after = await page.evaluate(() => ({ theme: document.documentElement.getAttribute('data-theme'), stored: localStorage.getItem('ogs.theme.v1'), noReload: window.__noReload === 1 }));
      after.bg = await page.evaluate(FONDO_JS);
      if (after.theme !== 'light') fails.push(`tras pulsar, data-theme=${after.theme}`);
      if (after.stored !== 'light') fails.push(`localStorage ogs.theme.v1=${after.stored} (se esperaba light)`);
      if (!after.noReload) fails.push('la página se recargó al cambiar de tema');
      if (after.bg === bgBefore) fails.push(`el fondo de la página no cambió (${bgBefore})`);
      await page.reload();
      await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
      const rl = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
      if (rl !== 'light') fails.push(`tras recargar, data-theme=${rl}`);
    }
    check('W06 sin preferencia: tema oscuro; el botón cambia a claro, sin recargar, y persiste al recargar', fails.length === 0, { fallos: fails, inicial: st });
  } catch (error) {
    check('W06 tema: el recorrido termina sin excepciones', false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    check('W06 tema: sin errores de página ni de consola', errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
}

/** W07 (cabecera como A07, con el tipo del documento) y W08 (pasos del tipo y resumen ≤ 40, A08), en los cuatro tipos y en «Archivo ▸ Nuevo». */
async function w07w08(browser) {
  const tag = 'claro 1440';
  const { ctx, page, errors } = await openContext(browser, 'light', 1440, 900);
  const readHeader = () =>
    page.evaluate(() => {
      const chip = document.querySelector('header .gs-chip[data-tone]');
      return {
        marca: !!document.querySelector('header .app-brand svg'),
        h1: [...document.querySelectorAll('header h1')].map((h) => h.textContent.trim()),
        sub: (document.querySelector('header .app-sub')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
        chip: chip ? { alto: Math.round(chip.getBoundingClientRect().height), title: chip.getAttribute('title') ?? '', role: chip.getAttribute('role') } : null,
      };
    });
  const readSteps = () =>
    page.evaluate(() => {
      const tl = document.querySelector('#ua-side [role="tablist"][aria-label="Pasos del documento"]');
      if (!tl) return null;
      const tabs = [...tl.querySelectorAll('[role="tab"]')];
      return {
        nombres: tabs.map((t) => t.textContent.replace(/\s+/g, ' ').trim()),
        resumenes: tabs.map((t) => (t.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean).map((id) => (document.getElementById(id)?.textContent ?? '').replace(/\s+/g, ' ').trim())),
      };
    });
  const checkSteps = (label, expected, s) => {
    const largos = [];
    const vacios = [];
    s.resumenes.forEach((d, i) => {
      const textos = d.filter((x) => x.length);
      if (textos.length === 0) vacios.push(s.nombres[i]);
      else if (textos.some((x) => x.length > 40)) largos.push(`${s.nombres[i]} (${textos.map((x) => x.length).join('/')})`);
    });
    const exacto = JSON.stringify(s.nombres) === JSON.stringify(expected);
    check(`W08 ${label}: ${expected.length} pasos con su nombre exacto; resumen de cada paso no vacío y ≤ 40 caracteres en aria-describedby`, exacto && vacios.length === 0 && largos.length === 0, {
      nombres: s.nombres,
      sinResumen: vacios,
      largos,
    });
  };
  try {
    await gotoWall(page);
    for (const k of KINDS) {
      await pickExample(page, k.file);
      const h = await readHeader();
      check(`W07 ${tag} ${k.key}: cabecera como A07 (marca, «OpenGeoSlide», chip ≤ 26 px con title) y subtítulo del tipo`, h.marca && h.h1.includes('OpenGeoSlide') && h.chip !== null && h.chip.alto <= 26 && h.chip.title.trim() !== '' && h.chip.role !== 'status' && h.sub === `Diseño de muros · ${k.title}`, h);
      checkSteps(`${tag} ${k.key}`, k.steps, await readSteps());
    }
    // «Archivo ▸ Nuevo» (cuatro tipos): cada plantilla trae su subtítulo y sus pasos.
    for (const k of KINDS) {
      await newKind(page, k.title);
      const h = await readHeader();
      check(`W07 ${tag}: «Archivo ▸ Nuevo ▸ Muro ▸ ${k.title}» pone el subtítulo del tipo`, h.sub === `Diseño de muros · ${k.title}`, { subtitulo: h.sub });
      checkSteps(`${tag}, nuevo ${k.key}`, k.steps, await readSteps());
    }
  } catch (error) {
    check(`W07-W08 ${tag}: el recorrido termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    check(`W07-W08 ${tag}: sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
}

/** W09: las vistas del tipo con su nombre exacto, y el lienzo conserva su nodo `svg` al ir y volver de cada vista. */
async function w09(browser) {
  const tag = 'claro 1440';
  const { ctx, page, errors } = await openContext(browser, 'light', 1440, 900);
  try {
    await gotoWall(page);
    for (const k of KINDS) {
      await pickExample(page, k.file);
      await calcNow(page);
      const names = await page.evaluate(() => {
        const tl = document.querySelector('[role="tablist"][aria-label="Vistas"]');
        return tl ? [...tl.querySelectorAll('[role="tab"]')].map((t) => ({ nombre: t.textContent.replace(/\s+/g, ' ').trim(), controla: t.getAttribute('aria-controls') })) : null;
      });
      const wantNames = k.views.map(([, label]) => label);
      const panels = await page.evaluate((ids) => ids.every((id) => id !== null && document.getElementById(id) !== null), names?.map((n) => n.controla) ?? []);
      const namesOk = names !== null && JSON.stringify(names.map((n) => n.nombre)) === JSON.stringify(wantNames);
      check(`W09 ${tag} ${k.key}: vistas ${wantNames.join(', ')}, con su panel`, namesOk && panels && names.length > 0, { nombres: names?.map((n) => n.nombre) ?? null, paneles: panels });

      await goView(page, 'canvas');
      await waitFigures(page, 1);
      await page.waitForFunction(() => document.querySelector('[data-testid="wall-canvas"] svg[role="img"]') !== null, null, { timeout: 8000 }).catch(() => {});
      await page.evaluate(() => {
        window.__svgLienzo = document.querySelector('[data-testid="wall-canvas"] svg[role="img"]');
      });
      const same = [];
      for (const [id] of k.views.filter(([v]) => v !== 'canvas')) {
        await goView(page, id);
        await goView(page, 'canvas');
        same.push(
          await page.evaluate(() => {
            const now = document.querySelector('[data-testid="wall-canvas"] svg[role="img"]');
            return now !== null && now === window.__svgLienzo && now.isConnected;
          }),
        );
      }
      check(`W09 ${tag} ${k.key}: la figura del lienzo conserva su nodo svg al ir y volver de cada vista`, same.length > 0 && same.every(Boolean), { vistas: same.length, iguales: same.filter(Boolean).length });
    }
  } catch (error) {
    check(`W09 ${tag}: el recorrido termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    check(`W09 ${tag}: sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
}

/** W10: el FS mínimo del HUD es el mínimo de la tabla de casos (voladizo y S2), con el caso que lo da. */
async function w10(browser) {
  const tag = 'claro 1440';
  for (const [file, label] of [
    ['craig_ejemplo_6_4', 'Craig (voladizo)'],
    ['sintetico_s2_muro', 'S2 (voladizo con sismo)'],
  ]) {
    const { ctx, page, errors } = await openContext(browser, 'light', 1440, 900);
    try {
      await gotoWall(page);
      await calculate(page, file);
      // El HUD está en el Lienzo: ahí se despliega la píldora compacta (si la hay) antes de leer sus cifras.
      await goView(page, 'canvas');
      await expandHud(page);
      await goView(page, 'results');
      const data = await page.evaluate(() => {
        const table = document.querySelector('table.wall-cases');
        const rows = table
          ? [...table.querySelectorAll('tbody tr')].map((tr) => {
              const tds = [...tr.querySelectorAll('td')];
              return { caso: tds[0]?.querySelector('.wall-case-pick')?.textContent.trim() ?? '', desl: tds[1]?.textContent.trim() ?? '', volc: tds[3]?.textContent.trim() ?? '', marcas: [...tr.querySelectorAll('.wall-tag')].map((c) => c.textContent.trim()) };
            })
          : [];
        const hud = [...document.querySelectorAll('[data-testid="result-summary"] .wall-hud-line')].map((l) => ({
          texto: l.textContent.replace(/\s+/g, ' ').trim(),
          valor: l.querySelector('.wall-hud-value')?.textContent.trim() ?? null,
        }));
        return { rows, hud };
      });
      const num = (s) => Number(String(s).replace(',', '.'));
      const minOf = (key) => data.rows.reduce((best, r) => (best === null || num(r[key]) < num(best[key]) ? r : best), null);
      const hudDesl = data.hud.find((l) => l.texto.startsWith('FS al deslizamiento (mínimo)'));
      const hudVolc = data.hud.find((l) => l.texto.startsWith('FS al volcamiento (mínimo)'));
      const mDesl = minOf('desl');
      const mVolc = minOf('volc');
      const okDesl = !!hudDesl && !!mDesl && hudDesl.valor === mDesl.desl && mDesl.caso !== '' && hudDesl.texto.includes(`Caso: ${mDesl.caso}`);
      const okVolc = !!hudVolc && !!mVolc && hudVolc.valor === mVolc.volc && mVolc.caso !== '' && hudVolc.texto.includes(`Caso: ${mVolc.caso}`);
      check(`W10 ${tag} ${label}: FS mínimo del HUD igual al mínimo de la tabla de casos (deslizamiento y volcamiento, con su caso)`, okDesl && okVolc, {
        hudDesl: hudDesl?.valor ?? null,
        minTablaDesl: mDesl?.desl ?? null,
        hudVolc: hudVolc?.valor ?? null,
        minTablaVolc: mVolc?.volc ?? null,
        casos: data.rows.map((r) => `${r.caso}: ${r.desl} | ${r.volc}`),
      });
    } catch (error) {
      check(`W10 ${tag} ${label}: sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
    } finally {
      check(`W10 ${tag} ${label}: sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
      await ctx.close();
    }
  }
}

/** W11: axe sin violaciones serias ni críticas en cada vista de cada tipo, en los dos temas, a 1440 y 390 px. U-09 en Resultados. */
async function w11(browser, theme, width) {
  const tag = `${themeTag(theme)} ${width}px`;
  const { ctx, page, errors } = await openContext(browser, theme, width, width === 390 ? 844 : 900);
  try {
    await gotoWall(page);
    for (const k of KINDS) {
      await pickExample(page, k.file);
      await calcNow(page);
      const bad = [];
      for (const [id, label] of k.views) {
        await goView(page, id);
        await page.waitForTimeout(150);
        for (const v of await axeViolations(page)) bad.push(`${label}: ${v}`);
        if (id === 'results') await regionsHonest(page, `${tag} ${k.key}`);
      }
      check(`W11 ${tag} ${k.title}: axe sin violaciones serias ni críticas en sus ${k.views.length} vistas`, bad.length === 0, { violaciones: bad.slice(0, 4) });
      if (k.key === 'sismo') {
        await goView(page, 'results');
        // U-09: el barrido sísmico, si desborda, es una región enfocable con nombre; si cabe, no lo es. A 390 px desborda.
        const seismic = await page.evaluate(() => {
          const table = document.querySelector('table.wall-seismic');
          const box = table?.parentElement;
          const region = document.querySelector('[role="region"][aria-label="Barrido sísmico por kₕ"]');
          return { desborda: box ? box.scrollWidth > box.clientWidth + 1 : false, enfocable: region !== null && region.tabIndex === 0 };
        });
        check(`${tag}: el barrido sísmico ${seismic.desborda ? 'desborda y es una región enfocable con nombre' : 'cabe y no es región'}`, seismic.desborda === seismic.enfocable, seismic);
        if (width === 390) check(`${tag}: a 390 px, el barrido sísmico desborda`, seismic.desborda, seismic);
      }
    }
  } catch (error) {
    check(`W11 ${tag}: el axe por vistas termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    check(`W11 ${tag}: axe por vistas, sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
}

/**
 * W12 (objetivos y nombres como A14 y A15): a 1440, todos los objetivos ≥ 24 px, todo botón visible con nombre y sin
 * emojis (A12) en pasos, vistas y menús de los cuatro tipos; a 390, cabecera y pie de acción ≥ 40 px de alto. W+: un solo
 * «Calcular» visible (A11), a 1440 y a 390.
 */
async function w12(browser, theme) {
  const tag = themeTag(theme);
  const acc = { emoji: [], unnamed: [], small: [] };
  {
    const { ctx, page, errors } = await openContext(browser, theme, 1440, 900);
    try {
      await gotoWall(page);
      await page.evaluate(installLib);
      const sweep = async (where) => {
        const s = await page.evaluate(() => window.__q.sweep(24));
        acc.emoji.push(...s.emoji.map((x) => `${where}: ${x}`));
        acc.unnamed.push(...s.unnamed.map((x) => `${where}: ${x}`));
        acc.small.push(...s.small.map((x) => `${where}: ${x}`));
      };
      for (const k of KINDS) {
        await pickExample(page, k.file);
        await calcNow(page);
        await goView(page, 'canvas');
        for (const step of k.steps) {
          await goStep(page, STEP_IDS[k.key][step]);
          await sweep(`${k.key}/paso ${step}`);
        }
        await goStep(page, STEP_IDS[k.key][k.steps[0]]);
        for (const [id, label] of k.views) {
          await goView(page, id);
          await sweep(`${k.key}/vista ${label}`);
        }
        await goView(page, 'canvas');
        for (const menu of ['Archivo', 'Exportar']) {
          await openMenu(page, menu);
          await sweep(`${k.key}/menú ${menu}`);
          await closeMenus(page);
        }
      }
    } catch (error) {
      acc.small.push(`excepción: ${String(error?.message ?? error).slice(0, 120)}`);
    } finally {
      check(`W12 ${tag} 1440: objetivos ≥ 24 px, botones con nombre y sin emojis en pasos, vistas y menús de los cuatro tipos (${acc.small.length} objetivos pequeños, ${acc.unnamed.length} sin nombre, ${acc.emoji.length} con emoji)`, acc.small.length === 0 && acc.unnamed.length === 0 && acc.emoji.length === 0, {
        pequeños: acc.small.slice(0, 6),
        sinNombre: acc.unnamed.slice(0, 4),
        emoji: acc.emoji.slice(0, 4),
      });
      check(`W12 ${tag} 1440: sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
      await ctx.close();
    }
  }
  {
    const { ctx, page, errors } = await openContext(browser, theme, 390, 844);
    try {
      await gotoWall(page);
      await page.evaluate(installLib);
      await calculate(page, 'craig_ejemplo_6_4');
      const h = await page.evaluate(() => {
        const vis = (el) => el.getClientRects().length > 0;
        const headerControls = [...document.querySelectorAll('header button, header a.gs-btn, header .dd-trigger, header summary')].filter(vis);
        const foot = [...document.querySelectorAll('.ua-actions button')].filter(vis);
        const small = [...headerControls, ...foot].filter((e) => e.getBoundingClientRect().height + 0.5 < 40).map((e) => `${(e.textContent.trim() || e.getAttribute('aria-label') || '').slice(0, 24)} ${Math.round(e.getBoundingClientRect().height)}`);
        return { cabecera: headerControls.length, pie: foot.length, pequeños: small };
      });
      check(`W12 ${tag} 390: cabecera (${h.cabecera}) y pie de acción (${h.pie}) ≥ 40 px de alto`, h.cabecera > 0 && h.pie > 0 && h.pequeños.length === 0, { pequeños: h.pequeños.slice(0, 4) });
      const one = await page.evaluate(() => window.__q.calcularVisibles());
      check(`W+ ${tag} 390: un solo control visible «Calcular» (A11)`, one.length === 1, { visibles: one });
    } catch (error) {
      check(`W12 ${tag} 390: sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
    } finally {
      check(`W12 ${tag} 390: sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
      await ctx.close();
    }
  }
  {
    const { ctx, page } = await openContext(browser, theme, 1440, 900);
    try {
      await gotoWall(page);
      await page.evaluate(installLib);
      await calculate(page, 'fhwa_ejemplo_1');
      const one = await page.evaluate(() => window.__q.calcularVisibles());
      check(`W+ ${tag} 1440: un solo control visible «Calcular» (A11)`, one.length === 1, { visibles: one });
    } catch (error) {
      check(`W+ ${tag} 1440: sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
    } finally {
      await ctx.close();
    }
  }
}

/** Identificadores de los pasos (`wa-tab-<id>`) por tipo: el orden del tipo y su nombre visible. */
const STEP_IDS = {
  berlines: { Terreno: 'terreno', 'Muro y documento': 'muro', Anclajes: 'anclajes', Pilas: 'pilas', Optimización: 'optimizacion' },
  voladizo: { Geometría: 'geometria', 'Relleno y cimentación': 'relleno', 'Agua y sobrecarga': 'agua', 'Interfaz y pasivo': 'interfaz', Sismo: 'sismo', Teorías: 'teorias' },
  sismo: { 'Muro y documento': 'muro', Terreno: 'terreno', Interfaz: 'interfaz', Sismo: 'sismo' },
  tablestaca: { 'Muro y documento': 'muro', Suelo: 'suelo', Agua: 'agua', 'Diseño': 'diseno' },
};

/**
 * W+ (brief): deshacer y rehacer (Ctrl+Z, Ctrl+Y, Ctrl+Mayús+Z); selección de caso (HUD y figura siguen la fila); «Ir al
 * campo» desde un error del motor enfoca el campo en su paso; exportaciones bloqueadas con cambios sin calcular.
 */
async function wPlus(browser) {
  const tag = 'claro 1440';
  // Deshacer y rehacer: devuelven el valor; la revisión sube (diseño del store), así que el resultado queda desactualizado.
  {
    const { ctx, page, errors } = await openContext(browser, 'light', 1440, 900);
    try {
      await gotoWall(page);
      await pickExample(page, 'fhwa_ejemplo_1');
      await calcNow(page);
      await goStep(page, 'terreno');
      const v0 = await valueById(page, 'wf-ground-retained-unit-weight');
      await page.fill('#wf-ground-retained-unit-weight', '19,5');
      await page.locator('h2').first().click();
      await page.waitForTimeout(150);
      const edited = { valor: await valueById(page, 'wf-ground-retained-unit-weight'), chip: await chipText(page) };
      await page.keyboard.press('Control+z');
      await page.waitForTimeout(200);
      const undone = { valor: await valueById(page, 'wf-ground-retained-unit-weight'), chip: await chipText(page) };
      await page.keyboard.press('Control+y');
      await page.waitForTimeout(200);
      const redone = { valor: await valueById(page, 'wf-ground-retained-unit-weight') };
      await page.keyboard.press('Control+z');
      await page.waitForTimeout(200);
      await page.keyboard.press('Control+Shift+z');
      await page.waitForTimeout(200);
      const redoneShift = { valor: await valueById(page, 'wf-ground-retained-unit-weight') };
      check(`W+ ${tag}: deshacer (Ctrl+Z) devuelve el valor y rehacer (Ctrl+Y, Ctrl+Mayús+Z) lo vuelve a poner; la revisión sube y el chip queda «Resultados desactualizados»`, edited.valor === '19,5' && undone.valor === v0 && redone.valor === '19,5' && redoneShift.valor === '19,5' && undone.chip === 'Resultados desactualizados', {
        original: v0,
        editado: edited,
        deshecho: undone,
        rehecho: redone,
        rehechoMayus: redoneShift,
      });
      // Exportaciones bloqueadas con cambios sin calcular (MB-E16 punto 9): el menú y el pie lo dicen.
      const blocked = await exportState(page);
      check(`W+ ${tag}: con cambios sin calcular, Informe (JSON) y Alternativas (CSV) están bloqueados y dicen «Hay cambios sin calcular»`, blocked.informe === true && blocked.csv === true && blocked.informeTitle.includes('Hay cambios sin calcular') && blocked.csvTitle.includes('Hay cambios sin calcular'), blocked);
    } catch (error) {
      check(`W+ ${tag}: deshacer y rehacer sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
    } finally {
      check(`W+ ${tag}: deshacer y rehacer, sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
      await ctx.close();
    }
  }
  // Selección de caso: la fila elegida cambia el HUD y la figura (S2).
  {
    const { ctx, page, errors } = await openContext(browser, 'light', 1440, 900);
    try {
      await gotoWall(page);
      await calculate(page, 'sintetico_s2_muro');
      await goView(page, 'results');
      const picks = page.locator('table.wall-cases .wall-case-pick');
      const names = await picks.allTextContents();
      await picks.nth(2).click();
      await page.waitForTimeout(250);
      await goView(page, 'canvas');
      const figAfter = await page.evaluate(() => document.querySelector('[data-testid="wall-canvas"] svg[role="img"]')?.getAttribute('aria-label') ?? '');
      const hudAfter = await page.evaluate(() => document.querySelector('[data-testid="result-summary"]')?.textContent.replace(/\s+/g, ' ') ?? '');
      const pressed = await page.evaluate(() => [...document.querySelectorAll('table.wall-cases .wall-case-pick')].map((b) => b.getAttribute('aria-pressed')));
      check(`W+ ${tag}: elegir un caso en la tabla cambia el HUD («Caso: ${names[2]?.trim()}») y la figura del lienzo`, figAfter.includes(`Caso ${names[2]?.trim()}`) && hudAfter.includes(`Caso: ${names[2]?.trim()}`) && pressed[2] === 'true', {
        caso: names[2]?.trim(),
        pulsado: pressed,
      });
    } catch (error) {
      check(`W+ ${tag}: selección de caso sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
    } finally {
      check(`W+ ${tag}: selección de caso, sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
      await ctx.close();
    }
  }
  // «Ir al campo» desde un error del motor: Das con FS_p = 20 (TV-6, K_P/FS_p ≤ K_A) enfoca el campo en su paso.
  {
    const { ctx, page, errors } = await openContext(browser, 'light', 1440, 900);
    try {
      await gotoWall(page);
      await calculate(page, 'das_tablestaca');
      await goStep(page, 'diseno');
      await page.fill('#wf-design-passive-factor-of-safety', '20');
      await page.waitForTimeout(200);
      await calcNow(page);
      const state = await chipText(page);
      const link = page.locator('button.wall-path-link').first();
      const hasLink = (await link.count()) > 0;
      // Otro paso activo antes del salto: el campo tiene que llevarnos de vuelta a su paso.
      await goStep(page, 'muro');
      if (hasLink) await link.click();
      await page.waitForTimeout(400);
      const jump = await page.evaluate(() => ({
        activo: document.activeElement?.id ?? null,
        paso: document.querySelector('#ua-side [role="tab"][aria-selected="true"]')?.id ?? null,
      }));
      check(`W+ ${tag}: «Ir al campo» desde un error del motor (design.passive_factor_of_safety) enfoca el campo en su paso`, state === 'Error de cálculo' && hasLink && jump.activo === 'wf-design-passive-factor-of-safety' && jump.paso === 'wa-tab-diseno', {
        chip: state,
        enlace: hasLink,
        ...jump,
      });
      await shot(page, `${tag}-ir-al-campo`);
      // MB3-E15 E15-2: corregido el dato sin volver a calcular, el error es de una versión anterior (chip, Lienzo y Resultados).
      await page.fill('#wf-design-passive-factor-of-safety', '1,5');
      await page.waitForTimeout(250);
      const stale = await page.locator('[data-testid="run-status"]').evaluate((e) => ({ text: e.textContent.trim(), tone: e.getAttribute('data-tone'), title: e.getAttribute('title') }));
      check(`W+ ${tag}: corregido el dato sin calcular, el chip dice «Resultados desactualizados» (warn) con el título del error de una versión anterior (MB3-E15 E15-2)`, stale.text === 'Resultados desactualizados' && stale.tone === 'warn' && stale.title === 'El error es de una versión anterior: pulse «Calcular»', stale);
      await goView(page, 'canvas');
      const staleCanvas = await page.locator('[data-testid="rs-error-stale"]').allInnerTexts();
      await goView(page, 'results');
      const staleResults = await page.locator('[data-testid="wall-error-stale"]').allInnerTexts();
      check(`W+ ${tag}: el Lienzo y los Resultados marcan el error como de una versión anterior (MB3-E15 E15-2)`, staleCanvas.length === 1 && staleResults.length === 1 && /versión anterior/.test(staleCanvas[0] + staleResults[0]), { lienzo: staleCanvas, resultados: staleResults });
      await calcNow(page);
      check(`W+ ${tag}: con el dato corregido, «Calcular» vuelve a un resultado vigente (sin notas de versión anterior)`, /^Calculado/.test(await chipText(page)) && (await page.locator('[data-testid="rs-error-stale"], [data-testid="wall-error-stale"]').count()) === 0, { chip: await chipText(page) });
    } catch (error) {
      check(`W+ ${tag}: «Ir al campo» sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
    } finally {
      check(`W+ ${tag}: «Ir al campo», sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
      await ctx.close();
    }
  }
}

/**
 * HUD compacto (P1-U2): bajo 1200 px, y siempre en el berlinés, `result-summary` es una línea con un botón
 * (`wall-hud-pill`, con `aria-expanded`) que despliega el cuerpo, que va oculto hasta entonces. A 1440 px el voladizo no
 * es compacto: sin botón y con el cuerpo a la vista.
 */
async function hudCompacto(browser) {
  const casos = [
    [1024, 'craig_ejemplo_6_4', 'voladizo a 1024 px', /FS desliz\. 1,380 · volc\. 2,584/],
    [1440, 'fhwa_ejemplo_1', 'berlinés a 1440 px', /Factible/],
    [390, 'das_tablestaca', 'tablestaca a 390 px', /ficha 5,40 m/],
  ];
  for (const [w, file, nombre, dato] of casos) {
    const { ctx, page, errors } = await openContext(browser, 'light', w, 900);
    try {
      await gotoWall(page);
      await calculate(page, file);
      await page.waitForTimeout(300);
      const antes = await page.evaluate(() => {
        const pill = document.querySelector('[data-testid="wall-hud-pill"]');
        const body = document.querySelector('[data-testid="result-summary"] .wall-hud-body');
        const texto = pill?.querySelector('.wall-hud-pill-text');
        const st = texto ? getComputedStyle(texto) : null;
        const lh = st ? parseFloat(st.lineHeight) || parseFloat(st.fontSize) * 1.2 : 0;
        return {
          pill: pill !== null,
          expandido: pill?.getAttribute('aria-expanded') ?? null,
          alto: pill ? Math.round(pill.getBoundingClientRect().height) : null,
          lineas: texto && lh ? Math.round(texto.getBoundingClientRect().height / lh) : null,
          dato: pill ? pill.textContent.replace(/\s+/g, ' ').trim() : null,
          cuerpoVisible: body ? getComputedStyle(body).display !== 'none' : null,
        };
      });
      const plegado = antes.pill && antes.expandido === 'false' && antes.cuerpoVisible === false && antes.lineas === 1 && antes.alto <= 56 && dato.test(antes.dato ?? '');
      check(`W+ HUD compacto, ${nombre}: el resumen es una línea con un botón que lo despliega (cuerpo oculto)`, plegado, antes);
      await page.locator('[data-testid="wall-hud-pill"]').click();
      await page.waitForTimeout(200);
      const desplegado = await page.evaluate(() => ({
        expandido: document.querySelector('[data-testid="wall-hud-pill"]')?.getAttribute('aria-expanded') ?? null,
        cuerpoVisible: getComputedStyle(document.querySelector('[data-testid="result-summary"] .wall-hud-body')).display !== 'none',
        valorVisible: [...document.querySelectorAll('[data-testid="result-summary"] .wall-hud-value')].some((v) => v.getClientRects().length > 0),
      }));
      check(`W+ HUD compacto, ${nombre}: el botón despliega el cuerpo con las cifras (aria-expanded=true)`, desplegado.expandido === 'true' && desplegado.cuerpoVisible && desplegado.valorVisible, desplegado);
    } catch (error) {
      check(`W+ HUD compacto, ${nombre}: sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
    } finally {
      check(`W+ HUD compacto, ${nombre}: sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
      await ctx.close();
    }
  }
  const { ctx, page, errors } = await openContext(browser, 'light', 1440, 900);
  try {
    await gotoWall(page);
    await calculate(page, 'craig_ejemplo_6_4');
    await page.waitForTimeout(300);
    const sinBoton = await page.evaluate(() => ({
      pill: document.querySelector('[data-testid="wall-hud-pill"]') !== null,
      cuerpoVisible: getComputedStyle(document.querySelector('[data-testid="result-summary"] .wall-hud-body')).display !== 'none',
      valorVisible: [...document.querySelectorAll('[data-testid="result-summary"] .wall-hud-value')].some((v) => v.getClientRects().length > 0),
    }));
    check('W+ HUD no compacto, voladizo a 1440 px: sin botón y con el cuerpo a la vista', !sinBoton.pill && sinBoton.cuerpoVisible && sinBoton.valorVisible, sinBoton);
  } catch (error) {
    check('W+ HUD no compacto, voladizo a 1440 px: sin excepciones', false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    check('W+ HUD no compacto, voladizo a 1440 px: sin errores de página ni de consola', errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
}

/** Modo sin conexión: tras una carga en línea con el service worker activo, la página abre sin red y calcula FHWA. */
// ── V · validación local antes de calcular (MB-E23) ────────────────────────────────────────────────────────────
// «Calcular» con datos obligatorios que faltan no llama al motor: el chip dice «Faltan N datos» (o «Falta 1 dato»), el
// Lienzo lista los rótulos (solo rótulos; la ruta JSON va en el title) y lleva al primer dato; un error de esquema del
// motor se traduce. Un documento nuevo nace con meta propia (id «muro-nuevo», título del tipo), desde el muro y desde el
// talud, y «Nuevo ▸ Muro ▸ mismo tipo» lo vacía. El grupo falla en la base (c393ff7).

/** Id del DOM de un campo (`fieldId` de `wall/formFields.tsx`). */
const fieldIdOf = (p) => `wf-${p.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
/** Texto del chip para N faltantes: «Falta 1 dato» o «Faltan N datos» (`missingText` de `wall/state/summaries.ts`). */
const chipFor = (n) => (n === 1 ? 'Falta 1 dato' : `Faltan ${n} datos`);
/** MB3-E15 E15-1: los datos que faltan que dice el aviso del documento nuevo («Complete los N datos…», «Complete el dato…» o «No falta ningún dato…»), o `null` si el aviso es otro. */
const noticeFaltan = async (page) => {
  const t = (await page.locator('.ua-notices').innerText().catch(() => '')).replace(/\s+/g, ' ');
  if (t.includes('No falta ningún dato: pulse «Calcular».')) return 0;
  if (/Documento nuevo de tipo «[^»]+»\. Complete el dato que falta/.test(t)) return 1;
  const m = /Documento nuevo de tipo «[^»]+»\. Complete los (\d+) datos que faltan/.exec(t);
  return m ? Number(m[1]) : null;
};
/** Faltantes que dicen los resúmenes de los pasos («Faltan N datos» o «Falta 1 dato»), sumados. */
const faltanOf = (texts) => texts.reduce((n, t) => n + (Number(/^Faltan (\d+) datos$/.exec(t)?.[1] ?? (t === 'Falta 1 dato' ? 1 : 0))), 0);
/** Resúmenes de todos los pasos (el `span.ua-step-sub` de cada uno, esté o no activo). */
const stepSubs = (page) => page.evaluate(() => [...document.querySelectorAll('.ua-step-sub')].map((n) => n.textContent.trim()));
/** Texto visible del armazón (sin paneles ocultos ni el JSON del editor). */
const visibleAppText = (page) => page.evaluate(() => document.querySelector('[data-testid="wall-app"]')?.innerText ?? '');
const ENGLISH_ERROR = /missing field|unknown field|invalid type|expected/;
/** Una ruta JSON del documento en el texto visible: `wall.`, `ground.`, `meta.`… (el aviso solo muestra rótulos). */
const ROUTE_TEXT = /\b(wall|ground|meta|interface|seismic|stability|anchors|pile|optimization|design)\.[a-z_]/;
/** Documento que muestra la página, leído del JSON de la vista «Informe» (el textarea existe aunque su panel esté oculto). */
const docJson = async (page) => JSON.parse(await page.locator('#wall-json-text').inputValue());
/** Texto visible del aviso de faltantes (o «» si no hay). */
const missingText = (page) => page.locator('[data-testid="wall-missing"]').innerText().catch(() => '');
/** Ítems del aviso: su rótulo (texto) y su ruta (`title`). */
const missingItems = (page) =>
  page.locator('[data-testid="wall-missing"] li').evaluateAll((els) => els.map((el) => ({ label: el.textContent.trim(), path: el.getAttribute('title') ?? '' })));

/** Un tipo nuevo desde el muro: chip con N de los pasos, aviso, Ctrl+Intro sin motor, identidad, axe y foco al primer dato. */
async function validationKind(browser, theme, k) {
  const tag = `${themeTag(theme)} ${k.key} 1440px`;
  const { ctx, page, errors } = await openContext(browser, theme, 1440, 900);
  try {
    await gotoWall(page);
    // Desde el ejemplo del FHWA (berlinés, con su identificador): el nuevo de cada tipo no lo hereda (MB-E23.3).
    await newKind(page, k.title);
    const subs = await stepSubs(page);
    const n = faltanOf(subs);
    const chip = await chipText(page);
    check(`V ${tag}: «Nuevo ▸ Muro ▸ tipo» dice «Faltan N datos» con el N de los pasos (sin «Listo para calcular»)`, n > 0 && chip === chipFor(n), { chip, pasos: subs, n });
    const doc = await docJson(page);
    check(`V ${tag}: el documento nuevo tiene id «muro-nuevo» y el título del tipo (no los del FHWA)`, doc.meta?.id === 'muro-nuevo' && doc.meta?.title === k.title, { meta: doc.meta });
    const notice = await page.locator('.ua-notices').innerText().catch(() => '');
    check(`V ${tag}: el aviso dice «Documento nuevo de tipo «${k.title}». Complete los N datos que faltan o abra un ejemplo desde «Archivo».»`, notice.includes(`Documento nuevo de tipo «${k.title}». Complete los ${n} datos que faltan o abra un ejemplo desde «Archivo».`), { aviso: notice.slice(0, 220) });
    await page.evaluate(() => {
      const el = document.querySelector('[data-testid="run-status"]');
      window.__chipSeen = [];
      new MutationObserver(() => window.__chipSeen.push(el.textContent.trim())).observe(el, { subtree: true, childList: true, characterData: true });
    });
    await page.keyboard.press('Control+Enter');
    await page.waitForTimeout(500);
    const seen = [...new Set(await page.evaluate(() => window.__chipSeen))];
    const after = await chipText(page);
    check(`V ${tag}: Ctrl+Intro no llama al motor (el chip no pasa por «Calculando…» ni por «Error de cálculo»)`, !seen.some((t) => /Calculando|Error de cálculo/.test(t)) && after === chip, { vistos: seen, despues: after });
    const box = page.locator('[data-testid="wall-missing"]');
    const heading = ((await box.locator('.wall-missing-title').textContent().catch(() => '')) ?? '').trim();
    const items = await missingItems(page);
    check(`V ${tag}: se ve el aviso «Faltan N datos para calcular:» con los N rótulos`, heading === `Faltan ${n} datos para calcular:` && items.length === n, { encabezado: heading, rotulos: items.length, n });
    const visibleBox = await missingText(page);
    check(`V ${tag}: en el aviso no hay rutas JSON visibles (solo rótulos; la ruta va en el title)`, !ROUTE_TEXT.test(visibleBox) && items.every((i) => i.path.length > 0 && !i.label.includes(i.path)), { muestra: visibleBox.match(ROUTE_TEXT)?.[0] ?? null, ejemplo: items[0] ?? null });
    // P2-Y: dentro de cada grupo del aviso (paso y subsección del formulario) los rótulos son únicos; «Peso unitario γ» del
    // relleno y el de la cimentación van bajo el título de su estrato, no juntos en una misma lista.
    const grupos = await page.locator('[data-testid="wall-missing"] .wall-missing-group').evaluateAll((els) =>
      els.map((g) => ({
        paso: g.querySelector('.wall-missing-step')?.textContent.trim() ?? '',
        secciones: [...g.querySelectorAll('.wall-missing-section')].map((sec) => ({
          titulo: sec.querySelector('.wall-missing-sub')?.textContent.trim() ?? null,
          rotulos: [...sec.querySelectorAll('li')].map((li) => li.textContent.trim()),
        })),
      })),
    );
    const repetidos = grupos.flatMap((g) => g.secciones.filter((sec) => new Set(sec.rotulos).size !== sec.rotulos.length).map((sec) => `${g.paso} · ${sec.titulo ?? '(sin subsección)'}`));
    const sinGrupo = grupos.reduce((n, g) => n + g.secciones.reduce((m, sec) => m + sec.rotulos.length, 0), 0);
    check(`V ${tag}: ningún rótulo se repite dentro de un mismo grupo del aviso (paso y subsección) y los grupos suman los N datos`, repetidos.length === 0 && sinGrupo === n, { repetidos, suma: sinGrupo, n });
    const estratos = { berlines: ['Estrato 1: retenido, sobre el fondo', 'Estrato 2: bajo el fondo de la excavación'], voladizo: ['Estrato 1: relleno, detrás del muro', 'Estrato 2: cimentación, bajo la base'] }[k.key];
    if (estratos) {
      const titulos = grupos.flatMap((g) => g.secciones.map((sec) => sec.titulo));
      check(`V ${tag}: el aviso titula los dos estratos con los nombres que muestra el formulario`, estratos.every((t) => titulos.includes(t)), { titulos });
      // El título del aviso es el que el formulario pinta sobre esos campos (paso «Terreno» o «Relleno y cimentación»).
      const [paso, ruta] = k.key === 'berlines' ? ['terreno', 'ground.below_subgrade.unit_weight'] : ['relleno', 'ground.foundation.unit_weight'];
      await goStep(page, paso);
      const enFormulario = await page.locator('.wall-subhead').allTextContents();
      check(`V ${tag}: esos títulos son los del formulario («${estratos[1]}»)`, estratos.every((t) => enFormulario.map((x) => x.trim()).includes(t)) && (await page.locator(`#${fieldIdOf(ruta)}`).count()) === 1, { formulario: enFormulario });
    }
    const calcEnabled = await page.evaluate(() => !document.querySelector('.ua-check')?.disabled);
    check(`V ${tag}: «Calcular» sigue habilitado con datos que faltan (como en el talud)`, calcEnabled === true, {});
    await shot(page, `V-${safe(tag)}-aviso`);
    const bad = await axeViolations(page);
    check(`V ${tag}: axe sin violaciones serias ni críticas con el aviso visible`, bad.length === 0, { violaciones: bad });
    await box.getByRole('button', { name: 'Ir al primer dato que falta', exact: true }).click();
    await page.waitForTimeout(250);
    const focus = await page.evaluate(() => document.activeElement?.id ?? '');
    check(`V ${tag}: «Ir al primer dato que falta» lleva el foco a su campo (${items[0]?.path})`, focus === fieldIdOf(items[0]?.path ?? ''), { foco: focus, esperado: fieldIdOf(items[0]?.path ?? '') });
  } catch (error) {
    check(`V ${tag}: recorrido sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    check(`V ${tag}: sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
}

/** «Ir al primer dato» con la barra plegada (1440) y a 390: el foco queda en el campo y es visible. */
async function validationFocus(browser, theme, width, collapse) {
  const tag = `${themeTag(theme)} ${width}px${collapse ? ' barra plegada' : ''}`;
  const { ctx, page, errors } = await openContext(browser, theme, width, width === 390 ? 844 : 900);
  try {
    await gotoWall(page);
    await newKind(page, 'Muro en voladizo');
    if (collapse) {
      await page.locator('button[aria-label="Contraer panel"]').click();
      await page.waitForTimeout(150);
    }
    await page.keyboard.press('Control+Enter');
    await page.waitForTimeout(300);
    const box = page.locator('[data-testid="wall-missing"]');
    const [first] = await missingItems(page);
    const firstPath = first?.path ?? '';
    await box.getByRole('button', { name: 'Ir al primer dato que falta', exact: true }).click();
    await page.waitForTimeout(300);
    const info = await page.evaluate((id) => {
      const el = document.getElementById(id);
      return { foco: document.activeElement?.id ?? '', visible: !!el && el.getClientRects().length > 0, lateral: !document.getElementById('ua-side')?.hidden };
    }, fieldIdOf(firstPath));
    check(`V ${tag}: «Ir al primer dato que falta» abre el paso, despliega la barra si está plegada y enfoca «${firstPath}» (visible)`, info.foco === fieldIdOf(firstPath) && info.visible && info.lateral, info);
    if (width === 390) {
      await shot(page, `V-${safe(tag)}-aviso`);
      const bad = await axeViolations(page);
      check(`V ${tag}: axe sin violaciones serias ni críticas con el aviso visible`, bad.length === 0, { violaciones: bad });
    }
  } catch (error) {
    check(`V ${tag}: recorrido sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    check(`V ${tag}: sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
}

/** Craig completo: «Listo para calcular», «Calcular» da 1,380; con un dato menos, el resultado anterior sigue. */
const CRAIG_FILL = [
  { step: 'geometria', fill: [['meta.id', 'craig-6-4'], ['meta.title', 'Craig, ejemplo 6.4 (a)'], ['wall.unit_weight', '23,5'], ['wall.stem.height', '5'], ['wall.stem.thickness', '0,3'], ['wall.base.thickness', '0,4'], ['wall.base.toe', '0,95'], ['wall.base.heel', '1,75']] },
  { step: 'relleno', fill: [['ground.backfill.unit_weight', '17'], ['ground.backfill.friction_angle', '36'], ['ground.backfill.cohesion', '0'], ['ground.foundation.unit_weight', '17'], ['ground.foundation.friction_angle', '36'], ['ground.foundation.cohesion', '0'], ['ground.front_cover', '0']] },
  { step: 'agua', fill: [['ground.surcharge', '10']] },
  { step: 'interfaz', fill: [['interface.wall_friction_ratio', '0,75'], ['interface.base_friction_ratio', '0,75']] },
  { step: 'teorias', check: ['stability.theories.rankine'] },
];

async function validationCraig(browser, theme) {
  const tag = `${themeTag(theme)} voladizo 1440px`;
  const { ctx, page, errors } = await openContext(browser, theme, 1440, 900);
  try {
    await gotoWall(page);
    await newKind(page, 'Muro en voladizo');
    const noticeN = [await noticeFaltan(page)];
    const chipN = [faltanOf([await chipText(page)])];
    for (const s of CRAIG_FILL) {
      await goStep(page, s.step);
      for (const [path, value] of s.fill ?? []) await page.fill(`#${fieldIdOf(path)}`, value);
      for (const id of s.check ?? []) await page.check(`#${fieldIdOf(id)}`);
      await page.waitForTimeout(150);
      noticeN.push(await noticeFaltan(page));
      chipN.push(faltanOf([await chipText(page)]));
    }
    await page.waitForTimeout(200);
    // MB3-E15 E15-1: el aviso del documento nuevo sigue al chip (16 → … → 0) y con 0 manda a «Calcular».
    check(`V ${tag}: el aviso del documento nuevo se mantiene al día con los datos que faltan y termina en «No falta ningún dato: pulse «Calcular».» (MB3-E15 E15-1)`, noticeN[0] === 16 && noticeN.at(-1) === 0 && JSON.stringify(noticeN) === JSON.stringify(chipN), { aviso: noticeN, chip: chipN });
    check(`V ${tag}: con la plantilla completa (datos del ejemplo de Craig) el chip dice «Listo para calcular»`, (await chipText(page)) === 'Listo para calcular', { chip: await chipText(page), pasos: await stepSubs(page) });
    const calc = await calcNow(page);
    const chip = await chipText(page);
    check(`V ${tag}: «Calcular» da el FS de Craig (1,380) y el chip dice de qué columna (MB-E31.10)`, calc && chip.includes('Calculado · FS mín. 1,380 · deslizamiento'), { chip, vigente: calc });
    check(`V ${tag}: sin aviso de faltantes tras calcular`, (await page.locator('[data-testid="wall-missing"]').count()) === 0, {});
    // Cambio sin calcular con un dato menos: el resultado anterior sigue; el aviso dice «Falta 1 dato para calcular:».
    await goStep(page, 'geometria');
    await page.fill('#wf-wall-unit-weight', '');
    await page.keyboard.press('Control+Enter');
    await page.waitForTimeout(300);
    await goView(page, 'canvas');
    const hud = await page.evaluate(() => ({ state: document.querySelector('[data-testid="result-summary"]')?.dataset.state ?? null, text: document.querySelector('[data-testid="result-summary"]')?.textContent.replace(/\s+/g, ' ') ?? '' }));
    const box = (await page.locator('[data-testid="wall-missing"] .wall-missing-title').textContent().catch(() => '')) ?? '';
    check(`V ${tag}: con un dato menos, «Calcular» no borra el resultado anterior y el aviso dice «Falta 1 dato para calcular:»`, hud.state === 'stale' && hud.text.includes('1,380') && box.trim() === 'Falta 1 dato para calcular:' && (await chipText(page)) === 'Resultados desactualizados', { hud, aviso: box, chip: await chipText(page) });
  } catch (error) {
    check(`V ${tag}: plantilla de Craig sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    check(`V ${tag}: plantilla de Craig, sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
}

/** «Nuevo ▸ Muro ▸ mismo tipo» (MB-E23.4): con el ejemplo de Craig calculado, el documento se vacía (sin diálogo si no hay cambios;
 * con cambios sin guardar, el diálogo de descarte). El documento nuevo tiene id «muro-nuevo» y título del tipo. */
async function validationSameKind(browser, theme) {
  const tag = `${themeTag(theme)} voladizo 1440px`;
  const { ctx, page, errors } = await openContext(browser, theme, 1440, 900);
  try {
    await gotoWall(page);
    await pickExample(page, 'craig_ejemplo_6_4');
    await calcNow(page);
    const before = await chipText(page);
    const askedClean = await newKindAsked(page, 'Muro en voladizo');
    const cleanDoc = await docJson(page);
    const clean = { chip: await chipText(page), backfillVacio: Object.keys(cleanDoc.ground?.backfill ?? {}).length === 0, meta: cleanDoc.meta, confirmo: askedClean };
    check(`V ${tag}: «Nuevo ▸ Muro ▸ mismo tipo» sin cambios no pide confirmación y vacía el documento (id «muro-nuevo», título del tipo)`, before === 'Calculado · FS mín. 1,380 · deslizamiento' && !askedClean && clean.backfillVacio && clean.meta?.id === 'muro-nuevo' && clean.meta?.title === 'Muro en voladizo' && clean.chip === chipFor(16), clean);
    // Con cambios sin guardar: pide confirmación; «Descartar cambios» vacía el documento.
    await goStep(page, 'geometria');
    await page.fill('#wf-wall-unit-weight', '24');
    await page.waitForTimeout(150);
    const askedDirty = await newKindAsked(page, 'Muro en voladizo');
    const dirtyDoc = await docJson(page);
    const dirty = { confirmo: askedDirty, unitWeight: dirtyDoc.wall?.unit_weight ?? null, chip: await chipText(page), notice: (await page.locator('.ua-notices').innerText()).includes('Complete los 16 datos que faltan') };
    check(`V ${tag}: con cambios sin guardar, «Nuevo ▸ Muro ▸ mismo tipo» pide confirmación y, al descartar, vacía el documento`, askedDirty && dirty.unitWeight === null && dirty.chip === chipFor(16) && dirty.notice, dirty);
    await shot(page, `V-${safe(tag)}-mismo-tipo`);
  } catch (error) {
    check(`V ${tag}: mismo tipo sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    check(`V ${tag}: mismo tipo, sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
}

/** «Nuevo ▸ Muro ▸ <tipo>» desde el talud (MB-E23.3, `initial.newKind`): el muro nuevo lleva id «muro-nuevo», su título y el aviso. */
async function validationFromSlope(browser, theme) {
  const tag = `${themeTag(theme)} desde el talud 1440px`;
  const { ctx, page, errors } = await openContext(browser, theme, 1440, 900);
  try {
    await page.goto(BASE);
    await page.waitForSelector('[data-testid="editor-app"]', { timeout: 60000 });
    await page.getByRole('button', { name: 'Archivo', exact: true }).click();
    await muroFromMenu(page);
    await tipoGroupOf(page).getByRole('button', { name: 'Empuje sísmico', exact: true }).click();
    await page.waitForSelector('[data-testid="wall-app"]', { timeout: 20000 });
    await page.waitForFunction(() => /Motor ogs-wall/.test(document.querySelector('[data-testid="engine-status"]')?.textContent ?? ''), null, { timeout: 60000 });
    const doc = await docJson(page);
    const notice = await page.locator('.ua-notices').innerText().catch(() => '');
    check(`V ${tag}: el muro nuevo desde el talud tiene id «muro-nuevo» y título «Empuje sísmico»`, doc.meta?.id === 'muro-nuevo' && doc.meta?.title === 'Empuje sísmico', { meta: doc.meta });
    // Los obligatorios cuentan aunque falte su bloque (la interfaz del empuje): 5 datos, como dice el chip.
    const chip = await chipText(page);
    check(`V ${tag}: el aviso del muro nuevo desde el talud es el mismo que desde el muro (con el N del chip)`, chip === 'Faltan 5 datos' && notice.includes('Documento nuevo de tipo «Empuje sísmico». Complete los 5 datos que faltan o abra un ejemplo desde «Archivo».'), { chip, aviso: notice.slice(0, 200) });
  } catch (error) {
    check(`V ${tag}: desde el talud sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    check(`V ${tag}: desde el talud, sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
}

/** Abre «Muro» del menú Archivo (el disclosure del talud y del muro tienen el mismo nombre). */
async function muroFromMenu(page) {
  const b = page.getByRole('button', { name: 'Muro', exact: true });
  if ((await b.getAttribute('aria-expanded')) !== 'true') await b.click();
}
/** El grupo «Tipo de muro» del menú abierto. */
const tipoGroupOf = (page) => page.getByRole('group', { name: 'Tipo de muro' });

/** Igual que `newKind`, pero devuelve si la página pidió confirmación (el diálogo de descarte). */
async function newKindAsked(page, title) {
  await openMenu(page, 'Archivo');
  await openMuro(page);
  await menuButton(page, title).click();
  const asked = await answerDiscard(page, 'Descartar cambios', 2500);
  await closeMenus(page);
  await page.waitForTimeout(200);
  return asked;
}

/** Un JSON con un campo desconocido: el error del motor se traduce en el Lienzo y en Resultados. */
async function validationUnknownField(browser, theme) {
  const tag = `${themeTag(theme)} voladizo 1440px`;
  const { ctx, page, errors } = await openContext(browser, theme, 1440, 900);
  try {
    await gotoWall(page);
    await pickExample(page, 'craig_ejemplo_6_4');
    await goView(page, 'report');
    const doc = JSON.parse(await page.locator('#wall-json-text').inputValue());
    doc.wall.foo = 1;
    await page.fill('#wall-json-text', JSON.stringify(doc, null, 2));
    await calcNow(page);
    await goView(page, 'canvas');
    const hudError = (await page.locator('[data-testid="rs-engine-error"]').textContent().catch(() => '')) ?? '';
    check(`V ${tag}: un campo desconocido muestra «campo desconocido «foo»» en el Lienzo`, hudError.includes('campo desconocido «foo»'), { texto: hudError.trim() });
    const shown = await visibleAppText(page);
    check(`V ${tag}: en el Lienzo no queda «missing field», «unknown field», «invalid type» ni «expected»`, !ENGLISH_ERROR.test(shown), { muestra: shown.match(ENGLISH_ERROR)?.[0] ?? null });
    await goView(page, 'results');
    const resError = (await page.locator('[data-testid="wall-error"]').textContent().catch(() => '')) ?? '';
    const resShown = await visibleAppText(page);
    check(`V ${tag}: en Resultados el error es el traducido, sin inglés`, resError.includes('campo desconocido «foo»') && !ENGLISH_ERROR.test(resShown), { texto: resError.trim() });
    await shot(page, `V-${safe(tag)}-desconocido`);
  } catch (error) {
    check(`V ${tag}: campo desconocido sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    check(`V ${tag}: campo desconocido, sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
}

async function wValidation(browser) {
  const started = Date.now();
  for (const theme of ['light', 'dark']) {
    for (const k of KINDS) await validationKind(browser, theme, k);
    await validationFocus(browser, theme, 1440, false);
    await validationFocus(browser, theme, 1440, true);
    await validationFocus(browser, theme, 390, false);
    await validationCraig(browser, theme);
    await validationSameKind(browser, theme);
    await validationFromSlope(browser, theme);
    await validationUnknownField(browser, theme);
  }
  return { segundos: Math.round((Date.now() - started) / 100) / 10 };
}

async function runOffline(browser) {
  const started = Date.now();
  const { ctx, page, errors } = await openContext(browser, 'light');
  try {
    await gotoWall(page);
    const controlled = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false;
      await navigator.serviceWorker.ready;
      return true;
    });
    check('sin conexión: el service worker está registrado', controlled, {});
    // La primera carga no la controla todavía: se recarga hasta que el service worker toma la página.
    await page.reload();
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 30000 }).catch(() => {});
    const active = await page.evaluate(() => navigator.serviceWorker.controller !== null);
    check('sin conexión: el service worker controla la página', active, {});
    await ctx.setOffline(true);
    await page.goto(WALL);
    await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
    const sub = await subtitle(page);
    check('sin conexión: /?herramienta=muros abre la herramienta', sub.startsWith('Diseño de muros · '), { subtitulo: sub });
    const calc = await calculate(page, 'fhwa_ejemplo_1');
    await goView(page, 'results');
    const th1 = calc ? await valueOf(page, 'Carga horizontal, zona 1') : null;
    check('sin conexión: calcula FHWA (T_H1 = 168,5)', calc && th1 === '168,5', { calculo: calc, valor: th1 });
    await shot(page, 'sin-conexion-fhwa');
  } catch (error) {
    check('sin conexión: el recorrido termina sin excepciones', false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    await ctx.setOffline(false).catch(() => {});
    check('sin conexión: sin errores de página ni de consola', errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
  return { segundos: Math.round((Date.now() - started) / 100) / 10 };
}

/**
 * Notación con guion bajo (MB-P2E, punto 2): ni el texto visible ni un nombre accesible de la página de muros muestran
 * «X_y» entre letras (los símbolos llevan subíndice real en HTML y subíndice Unicode o forma legible en texto plano).
 * Recorre los cuatro tipos, cada paso y cada vista, en los dos temas. Las excepciones van aquí, con su motivo.
 */
const NOTACION = /[A-Za-zΑ-ωΔ′]_[A-Za-z0-9áéíóú]/;
const NOTACION_EXCEPCIONES = [
  {
    // Rutas de campo del documento (`pile.embedment.length_step`, `design.passive_factor_of_safety`…): son nombres de
    // campo del .ogw.json, que el contrato fija y el punto 2 manda no cambiar; aparecen en avisos, errores y «Ir al campo».
    motivo: 'rutas de campo del .ogw.json',
    patron: /\b[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+/g,
  },
  {
    // El textarea «Documento .ogw.json» (vista Informe) muestra el documento: sus claves y valores no son notación.
    motivo: 'texto del documento .ogw.json (textarea de la vista Informe)',
    contenedor: 'textbox',
  },
];
/**
 * MB-P2E2 (punto 1): una letra seguida de un espacio y de un subíndice que sí tiene forma Unicode es un respaldo mal
 * elegido («k v» en vez de «kᵥ», «γ sat» en vez de «γₛₐₜ»). Los respaldos legítimos («D mín», «M máx», «L f1», «f y»)
 * no tienen subíndice Unicode y no casan.
 */
const SUBINDICE_SEPARADO = /(?<![\p{L}\p{N}])(?:k [vhi]|γ sat|FS p|δ a|D p|p [es]|k h,lím)(?![\p{L}\p{N}])/u;
/** Texto con las excepciones quitadas; `null` si no queda notación entre letras. */
function notacionEn(texto) {
  let limpio = texto;
  for (const { patron } of NOTACION_EXCEPCIONES) limpio = limpio.replace(patron, '');
  return NOTACION.test(limpio) ? limpio : null;
}

/**
 * Nombres accesibles visibles (CDP), sin lo que cuelga de un contenedor de NOTACION_EXCEPCIONES (`contenedor`).
 */
async function nombresAccesibles(cdp) {
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  const porId = new Map(nodes.map((n) => [n.nodeId, n]));
  const contenedores = new Set(NOTACION_EXCEPCIONES.filter((e) => e.contenedor).map((e) => e.contenedor));
  const excluido = (n) => {
    for (let p = n.parentId ? porId.get(n.parentId) : undefined; p; p = p.parentId ? porId.get(p.parentId) : undefined) {
      if (contenedores.has(p.role?.value)) return true;
    }
    return false;
  };
  return nodes
    .filter((n) => !n.ignored && typeof n.name?.value === 'string' && n.name.value.trim() !== '' && !excluido(n))
    .map((n) => n.name.value);
}

/** Hallazgos de notación en lo visible de la página (innerText) y en sus nombres accesibles, en el estado actual. */
async function notacionEnPagina(page, cdp, donde) {
  const hallazgos = [];
  const texto = await page.locator('[data-testid="wall-app"]').evaluate((el) => el.innerText);
  for (const linea of texto.split('\n')) {
    if (notacionEn(linea) !== null) hallazgos.push({ donde, tipo: 'texto', linea: linea.trim().slice(0, 160) });
    if (SUBINDICE_SEPARADO.test(linea)) hallazgos.push({ donde, tipo: 'texto', regla: 'separado', linea: linea.trim().slice(0, 160) });
  }
  for (const nombre of await nombresAccesibles(cdp)) {
    if (notacionEn(nombre) !== null) hallazgos.push({ donde, tipo: 'nombre', nombre: nombre.slice(0, 160) });
  }
  // «Letra + espacio + subíndice Unicode»: en los atributos de texto plano (aria-label, title) y en las opciones de menú, que son
  // los que pasan por plainSub. No en los nombres accesibles del árbol: el de un control con `<sub>` en su texto sale con un
  // espacio entre la base y el subíndice («k h») sin que la página lo tenga, y los subíndices HTML ya son reales.
  const planos = await page.locator('[data-testid="wall-app"]').evaluate((el) =>
    [...el.querySelectorAll('[aria-label],[title],option')].flatMap((n) => [n.getAttribute('aria-label'), n.getAttribute('title'), n.localName === 'option' ? n.textContent : null]).filter(Boolean),
  );
  for (const plano of planos) {
    if (SUBINDICE_SEPARADO.test(plano)) hallazgos.push({ donde, tipo: 'atributo', regla: 'separado', nombre: plano.slice(0, 160) });
  }
  return hallazgos;
}

async function notacion(browser) {
  const hallazgos = [];
  let estados = 0;
  for (const theme of ['light', 'dark']) {
    for (const kind of KINDS) {
      const tag = `${themeTag(theme)} ${kind.key}`;
      const { ctx, page, errors } = await openContext(browser, theme);
      try {
        await gotoWall(page);
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Accessibility.enable');
        await calculate(page, kind.file);
        for (const label of kind.steps) {
          await goStep(page, STEP_IDS[kind.key][label]);
          estados += 1;
          hallazgos.push(...(await notacionEnPagina(page, cdp, `${tag}, paso ${label}`)));
        }
        for (const [id, nombre] of kind.views) {
          await goView(page, id);
          estados += 1;
          hallazgos.push(...(await notacionEnPagina(page, cdp, `${tag}, vista ${nombre}`)));
        }
        if (kind.key === 'sismo') {
          // Un borrador inválido en k_v también dice el campo: el aviso de borrador no puede traer la notación.
          await goStep(page, STEP_IDS[kind.key].Sismo);
          await page.fill('#wf-seismic-kv', '-');
          await page.waitForTimeout(200);
          estados += 1;
          hallazgos.push(...(await notacionEnPagina(page, cdp, `${tag}, borrador inválido de k_v`)));
        }
      } catch (error) {
        check(`${tag}: notación, sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
      } finally {
        check(`${tag}: notación, sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
        await ctx.close();
      }
    }
  }
  // P2-Y: el documento nuevo con el aviso de faltantes a la vista, en los cuatro tipos: ni el aviso ni el formulario de cada
  // paso (con el aviso presente) tienen notación con guion bajo («γ_c»); los rótulos del aviso salen del formulario.
  let conAviso = 0;
  for (const theme of ['light', 'dark']) {
    for (const kind of KINDS) {
      const tag = `${themeTag(theme)} ${kind.key} documento nuevo con aviso`;
      const { ctx, page, errors } = await openContext(browser, theme);
      try {
        await gotoWall(page);
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Accessibility.enable');
        await newKind(page, kind.title);
        await page.keyboard.press('Control+Enter');
        await page.waitForSelector('[data-testid="wall-missing"]', { timeout: 4000 });
        const rotulos = await missingItems(page);
        check(`${tag}: el aviso está a la vista con sus rótulos (el estado que se recorre no es vacío)`, rotulos.length > 0, { rotulos: rotulos.length });
        estados += 1;
        conAviso += 1;
        hallazgos.push(...(await notacionEnPagina(page, cdp, `${tag}, Lienzo`)));
        for (const label of kind.steps) {
          await goStep(page, STEP_IDS[kind.key][label]);
          estados += 1;
          conAviso += 1;
          hallazgos.push(...(await notacionEnPagina(page, cdp, `${tag}, paso ${label}`)));
        }
        // Los símbolos del aviso son subíndices reales: «γ<sub>c</sub>», no «γ_c».
        const sub = await page.locator('[data-testid="wall-missing"] sub').count();
        if (kind.key === 'voladizo') check(`${tag}: en el aviso «γ_c» se ve con subíndice real (<sub>)`, sub > 0, { sub });
      } catch (error) {
        check(`${tag}: notación, sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
      } finally {
        check(`${tag}: notación, sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
        await ctx.close();
      }
    }
  }
  check('notación: el recorrido incluye el documento nuevo con aviso en los 4 tipos y los dos temas (estados con aviso: 8 + sus pasos)', conAviso >= 8 * 5, { conAviso });
  const separados = hallazgos.filter((h) => h.regla === 'separado');
  const guion = hallazgos.filter((h) => h.regla !== 'separado');
  const unicos = [...new Set(guion.map((h) => h.linea ?? h.nombre))];
  check(
    'notación: ningún texto visible ni nombre accesible de la página de muros tiene «X_y» entre letras (4 tipos, sus pasos y vistas, claro y oscuro)',
    guion.length === 0,
    { estados, hallazgos: guion.length, distintos: unicos.length, ejemplos: guion.slice(0, 8) },
  );
  check(
    'notación: ningún texto visible, aria-label, title u opción tiene una letra, un espacio y un subíndice con forma Unicode («k v», «γ sat»)',
    separados.length === 0,
    { estados, hallazgos: separados.length, distintos: [...new Set(separados.map((h) => h.linea ?? h.nombre))].length, ejemplos: separados.slice(0, 8) },
  );
}

/**
 * Alto del lienzo (MB-P2E, punto 4), con getBoundingClientRect:
 * - berlinés a 1440 × 900, oscuro: el hueco vertical entre el HUD compacto y el borde superior de las figuras, 24 px o menos;
 * - voladizo a 1024 × 768, claro y oscuro: el muro (del vástago a la base de la losa) ≥ 45 % del alto de la tarjeta.
 */
async function alturaLienzo(browser) {
  {
    const { ctx, page, errors } = await openContext(browser, 'dark', 1440, 900);
    try {
      await gotoWall(page);
      await calculate(page, 'fhwa_ejemplo_1');
      await page.waitForTimeout(300);
      const m = await page.evaluate(() => {
        const card = document.querySelector('[data-testid="wall-canvas"]');
        const hud = document.querySelector('[data-testid="result-summary"]').getBoundingClientRect();
        const figs = [...card.querySelectorAll('svg[role="img"]')].map((s) => s.getBoundingClientRect());
        const top = Math.min(...figs.map((r) => r.top));
        return { figuras: figs.length, hudInferior: Math.round(hud.bottom), figurasSuperior: Math.round(top), hueco: Math.round(top - hud.bottom) };
      });
      check(`altura: berlinés a 1440 × 900 (oscuro), hueco entre el HUD compacto y las figuras ≤ 24 px (medido: ${m.hueco} px)`, m.figuras === 2 && m.hueco <= 24, m);
    } catch (error) {
      check('altura: berlinés a 1440 × 900, sin excepciones', false, { error: String(error?.message ?? error).slice(0, 200) });
    } finally {
      check('altura: berlinés a 1440 × 900, sin errores de página ni de consola', errors.length === 0, { errores: errors.slice(0, 3) });
      await ctx.close();
    }
  }
  for (const theme of ['light', 'dark']) {
    const tag = `${themeTag(theme)} 1024×768`;
    const { ctx, page, errors } = await openContext(browser, theme, 1024, 768);
    try {
      await gotoWall(page);
      await calculate(page, 'craig_ejemplo_6_4');
      await page.waitForTimeout(300);
      const m = await page.evaluate(() => {
        const card = document.querySelector('[data-testid="wall-canvas"]').getBoundingClientRect();
        const concreto = [...document.querySelectorAll('[data-testid="wall-canvas"] svg[role="img"] rect.fig-concrete')].map((r) => r.getBoundingClientRect());
        const alto = Math.max(...concreto.map((r) => r.bottom)) - Math.min(...concreto.map((r) => r.top));
        return { tarjeta: Math.round(card.height), muro: Math.round(alto), proporcion: Math.round((alto / card.height) * 1000) / 1000 };
      });
      check(`altura: voladizo a 1024 × 768 (${tag}), el muro ocupa 45 % o más del alto de la tarjeta (medido: ${(m.proporcion * 100).toFixed(1)} %)`, m.proporcion >= 0.45, m);
    } catch (error) {
      check(`altura: voladizo a 1024 × 768 (${tag}), sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
    } finally {
      check(`altura: voladizo a 1024 × 768 (${tag}), sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
      await ctx.close();
    }
  }
}

/**
 * Alto útil del berlinés (MB-P2E2, punto 2), con getBoundingClientRect, a 1440 × 900, 1280 × 800 y 1920 × 1080 (FHWA, claro y
 * oscuro):
 * - el bloque de figuras (diagrama, sección, pies y leyenda) ocupa 75 % o más del alto útil de la tarjeta (de la base del
 *   HUD al borde inferior) y el hueco bajo el último elemento es de 120 px o menos (la serie normalizada manda);
 * - la tarjeta no se desplaza (ni el hueco de las figuras, ni la página);
 * - el diagrama de presiones y la sección usan la misma escala de profundidad, con z = 0 a la misma altura (±1,5 px en z = 0 y
 *   en z = H: el muro del diagrama contra la línea del terreno y la del fondo de la sección).
 */
// Criterio (decisión del coordinador del 30-nov): la serie de escalas normalizadas (`BERLIN_SCALES`) manda sobre el porcentaje de
// alto; con esa serie las figuras llenan 75 % o más del alto útil y dejan 120 px o menos bajo el último elemento (antes, con
// escalas intermedias como 1:85 o 1:225, 85 % y 48 px).
const BERLIN_ALTO = { fraccion: 0.75, huecoMax: 120, alineacionPx: 1.5 };
async function medirBerlines(page) {
  return page.evaluate(() => {
    const card = document.querySelector('[data-testid="wall-canvas"]');
    const c = card.getBoundingClientRect();
    const hud = document.querySelector('[data-testid="result-summary"]').getBoundingClientRect();
    const figuras = [...card.querySelectorAll('figure.fig')];
    const cajas = figuras.flatMap((f) => [f, ...f.querySelectorAll('*')]).map((el) => el.getBoundingClientRect()).filter((r) => r.height > 0);
    const top = Math.min(...figuras.map((f) => f.getBoundingClientRect().top));
    const bottom = Math.max(...cajas.map((r) => r.bottom));
    const util = c.bottom - hud.bottom;
    const y = (sel) => card.querySelector(sel)?.getBoundingClientRect();
    const muro = y('figure.fig-pressure line.fig-wall');
    const terreno = y('figure.fig-section line.fig-ground');
    const fondo = y('figure.fig-section line.fig-floor');
    const escala = card.querySelector('figure.fig-section .fig-scale')?.textContent?.trim() ?? null;
    const stage = card.querySelector('.wall-stage');
    return {
      figuras: figuras.length,
      escala,
      escenario: [stage.clientWidth, stage.clientHeight],
      tarjeta: Math.round(c.height),
      util: Math.round(util),
      bloque: Math.round(bottom - top),
      fraccion: Math.round(((bottom - top) / util) * 1000) / 1000,
      huecoSuperior: Math.round(top - hud.bottom),
      hueco: Math.round(c.bottom - bottom),
      desplaza: stage.scrollHeight > stage.clientHeight + 1 || document.documentElement.scrollHeight > document.documentElement.clientHeight,
      regiones: card.querySelectorAll('[role="region"]').length,
      z0: muro && terreno ? Math.round((muro.top - terreno.top) * 10) / 10 : null,
      zH: muro && fondo ? Math.round((muro.bottom - fondo.top) * 10) / 10 : null,
    };
  });
}

async function alturaBerlines(browser) {
  for (const [width, height] of [[1440, 900], [1280, 800], [1920, 1080]]) {
    for (const theme of ['light', 'dark']) {
      const tag = `${themeTag(theme)} ${width}×${height}`;
      const { ctx, page, errors } = await openContext(browser, theme, width, height);
      try {
        await gotoWall(page);
        await calculate(page, 'fhwa_ejemplo_1');
        await page.waitForTimeout(400);
        const m = await medirBerlines(page);
        await shot(page, `altura-berlines-${theme}-${width}`);
        check(
          `altura berlinés (${tag}): el bloque de figuras ocupa ${BERLIN_ALTO.fraccion * 100} % o más del alto útil (medido: ${(m.fraccion * 100).toFixed(1)} %, ${m.escala})`,
          m.figuras === 2 && m.fraccion >= BERLIN_ALTO.fraccion,
          m,
        );
        check(`altura berlinés (${tag}): hueco bajo el último elemento de ${BERLIN_ALTO.huecoMax} px o menos (medido: ${m.hueco} px)`, m.hueco <= BERLIN_ALTO.huecoMax, m);
        check(`altura berlinés (${tag}): la tarjeta no se desplaza`, !m.desplaza && m.regiones === 0, m);
        check(
          `altura berlinés (${tag}): profundidad alineada, z = 0 (${m.z0} px) y z = H (${m.zH} px) a ${BERLIN_ALTO.alineacionPx} px o menos entre el diagrama y la sección`,
          m.z0 !== null && m.zH !== null && Math.abs(m.z0) <= BERLIN_ALTO.alineacionPx && Math.abs(m.zH) <= BERLIN_ALTO.alineacionPx,
          m,
        );
      } catch (error) {
        check(`altura berlinés (${tag}): sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
      } finally {
        check(`altura berlinés (${tag}): sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
        await ctx.close();
      }
    }
  }
}

// ── P · informe PDF del muro (MB-E25) ──────────────────────────────────────────────────────────────────────────

/** Tope de peso de un informe PDF del muro (MB-E25.4). */
const PDF_MAX_BYTES = 1_500_000;

/** «Informe PDF» del pie (`.ua-report-btn`) y de la vista Informe: texto, `disabled` y `title`. */
async function pdfButtons(page) {
  return page.evaluate(() => {
    const read = (b) => (b ? { texto: b.textContent.trim(), disabled: b.disabled, title: b.title } : null);
    const view = [...document.querySelectorAll('[data-testid="wall-report"] button')].find((b) => /^(Informe PDF|Generando)/.test(b.textContent.trim()));
    return { foot: read(document.querySelector('.ua-report-btn')), view: read(view) };
  });
}

/** Un tipo, en un tema: botón sin resultado y con resultado desactualizado, descarga %PDF < 1,5 MB, y jsPDF solo al pulsar. */
async function informePdfKind(browser, theme, kind) {
  const tag = `P ${themeTag(theme)} ${kind.key}`;
  const { ctx, page, errors } = await openContext(browser, theme, 1440, 900);
  const asked = [];
  page.on('request', (r) => {
    if (/jspdf|\/fonts\/DejaVu/i.test(r.url())) asked.push(new URL(r.url()).pathname);
  });
  try {
    await gotoWall(page);
    await pickExample(page, kind.file);
    let b = await pdfButtons(page);
    check(
      `${tag}: sin resultado, «Informe PDF» está deshabilitado en el pie y en la vista Informe, y dice por qué`,
      b.foot?.texto === 'Informe PDF' && b.foot.disabled === true && b.foot.title.includes('Calcular') && b.view?.disabled === true && b.view.title.includes('Calcular'),
      b,
    );
    check(`${tag}: el chip dice «Listo para calcular»`, (await chipText(page)) === 'Listo para calcular', { chip: await chipText(page) });

    await calcNow(page);
    b = await pdfButtons(page);
    check(`${tag}: con el resultado al día, «Informe PDF» está habilitado en el pie y en la vista Informe`, b.foot?.disabled === false && b.view?.disabled === false, b);
    check(`${tag}: al abrir y calcular no se pide jsPDF ni las fuentes DejaVu`, asked.length === 0, { pedidos: asked });

    const meta = (await docJson(page)).meta ?? {};
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('.ua-report-btn').click()]);
    const file = path.join(OUT, `${safe(tag)}.pdf`);
    await download.saveAs(file);
    const bytes = readFileSync(file);
    const pages = (bytes.toString('latin1').match(/\/Type \/Page\b(?!s)/g) ?? []).length;
    check(
      `${tag}: la descarga existe, empieza por %PDF, pesa menos de 1,5 MB y se llama <meta.id>-informe.pdf`,
      bytes.subarray(0, 5).toString('latin1') === '%PDF-' && bytes.length > 20000 && bytes.length < PDF_MAX_BYTES && download.suggestedFilename() === `${meta.id}-informe.pdf` && pages >= 2,
      { nombre: download.suggestedFilename(), bytes: bytes.length, paginas: pages },
    );
    const lazy = { jspdf: asked.some((u) => /jspdf/i.test(u)), fuentes: asked.filter((u) => /DejaVu/.test(u)).length };
    check(`${tag}: al pulsar se piden jsPDF y las dos fuentes DejaVu`, lazy.jspdf && lazy.fuentes === 2, lazy);
    await page.waitForFunction(() => /Informe PDF generado/.test(document.body.innerText), null, { timeout: 5000 }).catch(() => {});
    check(`${tag}: la página avisa «Informe PDF generado»`, /Informe PDF generado: .+-informe\.pdf/.test(await page.evaluate(() => document.body.innerText)), {});

    // Desde la vista Informe también.
    await goView(page, 'report');
    const [download2] = await Promise.all([
      page.waitForEvent('download', { timeout: 60000 }),
      page.locator('[data-testid="wall-report"] button', { hasText: 'Informe PDF' }).click(),
    ]);
    const file2 = path.join(OUT, `${safe(tag)}-vista.pdf`);
    await download2.saveAs(file2);
    check(`${tag}: la vista Informe también descarga el PDF`, readFileSync(file2).subarray(0, 5).toString('latin1') === '%PDF-' && download2.suggestedFilename() === `${meta.id}-informe.pdf`, {
      nombre: download2.suggestedFilename(),
    });
    await shot(page, `${tag}-informe`);

    // Resultado desactualizado: se cambia el primer dato numérico del primer paso; el PDF queda bloqueado hasta recalcular.
    await goView(page, 'canvas');
    const field = page.locator('#wa-tabpanel input[inputmode="decimal"]').first();
    const before = await field.inputValue();
    const next = String(Number.parseFloat(before.replace(',', '.')) + 1).replace('.', ',');
    await field.fill(next);
    await page.waitForTimeout(400);
    b = await pdfButtons(page);
    const chip = await chipText(page);
    check(
      `${tag}: con el resultado desactualizado, «Informe PDF» está deshabilitado y lo dice («Hay cambios sin calcular»)`,
      chip === 'Resultados desactualizados' && b.foot?.disabled === true && b.foot.title.includes('Hay cambios sin calcular') && b.view?.disabled === true,
      { ...b, chip, campo: `${before} → ${next}` },
    );
    await calcNow(page);
    b = await pdfButtons(page);
    check(`${tag}: al recalcular, «Informe PDF» vuelve a estar habilitado`, b.foot?.disabled === false && b.view?.disabled === false, b);
    check(`${tag}: sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
  } catch (error) {
    check(`${tag}: sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 240) });
  } finally {
    await ctx.close();
  }
}

/** La vista Informe con el botón nuevo: axe sin violaciones serias y sin desbordar, a 1440 y a 390 (berlinés). */
async function informePdfView(browser, theme) {
  for (const width of [1440, 390]) {
    const tag = `P ${themeTag(theme)} informe ${width}`;
    const { ctx, page, errors } = await openContext(browser, theme, width, 900);
    try {
      await gotoWall(page);
      await calculate(page, 'fhwa_ejemplo_1');
      await goView(page, 'report');
      const b = await pdfButtons(page);
      check(`${tag}: la vista Informe tiene «Informe PDF» habilitado`, b.view?.disabled === false && b.view.texto === 'Informe PDF', b);
      const overflow = await page.evaluate(() => ({ ancho: document.documentElement.scrollWidth, ventana: window.innerWidth }));
      check(`${tag}: la página no desborda en horizontal`, overflow.ancho <= overflow.ventana, overflow);
      const found = await axeViolations(page);
      check(`${tag}: axe sin violaciones serias ni críticas en la vista Informe`, found.length === 0, { violaciones: found });
      await shot(page, `${tag}`);
      check(`${tag}: sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    } catch (error) {
      check(`${tag}: sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 240) });
    } finally {
      await ctx.close();
    }
  }
}

/** Grupo P: el informe PDF del muro en los cuatro tipos, en los dos temas. La carga diferida la mide `carga_diferida.mjs`. */
async function informePdf(browser) {
  const t0 = Date.now();
  for (const theme of ['light', 'dark']) {
    for (const kind of KINDS) await informePdfKind(browser, theme, kind);
    await informePdfView(browser, theme);
  }
  return { duracion: `${((Date.now() - t0) / 1000).toFixed(0)} s` };
}


/**
 * Los «_» en el texto visible de la página, sin el contenido de `<code>` (rutas de campo), `<pre>` ni `<textarea>` (el JSON del documento), ni el de
 * `span.wall-user-text`: la justificación que escribió el usuario va literal (MB3-E16 E16-3), con sus «_» si los tiene.
 */
const underscoreText = (page) =>
  page.evaluate(() => {
    const hits = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.nodeValue.includes('_')) continue;
      const el = n.parentElement;
      if (!el || el.closest('code, pre, textarea, script, style, .wall-user-text')) continue;
      if (getComputedStyle(el).visibility === 'hidden' || el.getClientRects().length === 0) continue;
      hits.push(n.nodeValue.trim().slice(0, 100));
    }
    return hits;
  });
/** Estado de cada paso de la barra «Modelo» (`data-status` de `#wa-tab-<paso>`), con su resumen. */
const stepStatuses = (page) =>
  page.evaluate(() => [...document.querySelectorAll('[id^="wa-tab-"]')].map((t) => ({ paso: t.id.slice(7), estado: t.getAttribute('data-status'), resumen: t.closest('.ua-step-row')?.querySelector('.ua-step-sub')?.textContent.trim() ?? '' })));

/** Ejemplos sintéticos de cada tipo, además del publicado (`wall/examples`). */
const EXTRA_EXAMPLES = { berlines: ['sintetico_s1'], voladizo: ['sintetico_s2_muro'], tablestaca: ['sintetico_s3_tablestaca'] };

/** Recorre todos los pasos y todas las vistas y junta los «_» visibles. */
async function underscoresEverywhere(page) {
  const out = [];
  const steps = await page.evaluate(() => [...document.querySelectorAll('[id^="wa-tab-"]')].map((t) => t.id));
  for (const id of steps) {
    await page.locator(`#${id}`).click();
    await page.waitForTimeout(100);
    for (const h of await underscoreText(page)) out.push(`${id}: ${h}`);
  }
  const views = await page.evaluate(() => [...document.querySelectorAll('[id^="wa-view-"]:not([id$="-panel"])')].map((t) => t.id));
  for (const id of views) {
    await page.locator(`#${id}`).click();
    await page.waitForTimeout(150);
    for (const h of await underscoreText(page)) out.push(`${id}: ${h}`);
  }
  return [...new Set(out)];
}

/**
 * MB3-E17 E17-3: las rutas de campo de la fuente de una hipótesis (`td.wall-source`) van en `<code>` aunque no lleven «_» (`ground.surcharge`, `stability.passive.depth`): lo que queda
 * de la celda sin `<code>` ni la justificación del usuario no trae ninguna con una clave raíz del formato.
 */
const rutasSueltas = (page) =>
  page.evaluate(() => {
    const raiz = /\b(?:meta|wall|ground|interface|stability|seismic|design|anchors|pile|optimization|structure|basal)(?:\.[a-z0-9_]+|\[\d*\])+/g;
    return [...document.querySelectorAll('td.wall-source')].flatMap((td) => {
      const c = td.cloneNode(true);
      c.querySelectorAll('code, span.wall-user-text').forEach((e) => e.remove());
      return c.textContent.match(raiz) ?? [];
    });
  });

/**
 * E · texto y estados (MB-E26). En los cuatro tipos y los dos temas, a 1440:
 *   - un documento nuevo (esqueleto) no deja ningún paso en rojo: el faltante usa el estado de faltante (punto 4);
 *   - ningún texto visible lleva «_» (fuera de `<code>`): documento nuevo con el aviso de faltantes, y ejemplo calculado con todas
 *     las vistas (punto 2);
 *   - los campos numéricos de k_h y k_v usan la misma familia tipográfica, y un k_v negativo se resume con «−» (punto 5).
 */
async function textoYEstados(browser, theme) {
  for (const k of KINDS) {
    const tag = `E ${themeTag(theme)} ${k.key} 1440px`;
    const { ctx, page, errors } = await openContext(browser, theme, 1440, 900);
    try {
      await gotoWall(page);
      await newKind(page, k.title);
      const estados = await stepStatuses(page);
      check(`${tag}: el documento nuevo no deja ningún paso en rojo (solo faltan datos)`, estados.length > 0 && estados.every((e) => e.estado !== 'error'), { estados });
      await page.keyboard.press('Control+Enter');
      await page.waitForTimeout(300);
      const nuevo = await underscoresEverywhere(page);
      check(`${tag}: documento nuevo con el aviso de faltantes: ningún «_» en el texto visible`, nuevo.length === 0, { guionesBajos: nuevo.slice(0, 5) });
      await pickExample(page, k.file);
      check(`${tag}: el ejemplo calcula`, await calcNow(page), {});
      const ejemplo = await underscoresEverywhere(page);
      check(`${tag}: ejemplo calculado, en todos los pasos y vistas: ningún «_» en el texto visible`, ejemplo.length === 0, { guionesBajos: ejemplo.slice(0, 5) });
      const sueltas = await rutasSueltas(page);
      check(`${tag}: ejemplo calculado, ninguna ruta de campo suelta en la fuente de las hipótesis (todas en <code>)`, sueltas.length === 0, { rutas: sueltas.slice(0, 5) });
      if (k.key === 'berlines') {
        // MB3-E16 E16-3: la justificación del usuario con «_» va literal en span.wall-user-text (sin <sub> ni <code>) y la barrida de «_» la excluye.
        const justificacion = 'ensayo_a_campo, 1_000 kPa y γ_w';
        await goView(page, 'report');
        const conJust = JSON.parse(await page.locator('#wall-json-text').inputValue());
        conJust.anchors.bond.justification = justificacion;
        await page.fill('#wall-json-text', JSON.stringify(conJust, null, 2));
        check(`${tag}: con la justificación del documento el berlinés calcula`, await calcNow(page), {});
        await goView(page, 'results');
        const literal = await page.locator('td.wall-source span.wall-user-text').evaluateAll((els) => els.map((e) => ({ texto: e.textContent, hijos: e.children.length, html: e.innerHTML })));
        check(`${tag}: la justificación va literal en span.wall-user-text (sin <sub> ni <code>)`, literal.length === 1 && literal[0].texto === justificacion && literal[0].hijos === 0, { literal });
        const celda = await page.locator('td.wall-source', { has: page.locator('span.wall-user-text') }).evaluate((e) => ({ texto: e.textContent, subs: e.querySelectorAll('sub').length }));
        check(`${tag}: la fuente entera dice «; justificación del documento: ${justificacion}» y no trae subíndices`, celda.texto.endsWith(`; justificación del documento: ${justificacion}`) && celda.subs === 0, celda);
        const conGuiones = await underscoresEverywhere(page);
        check(`${tag}: con la justificación con «_», la barrida de «_» visibles sigue vacía (excluye span.wall-user-text)`, conGuiones.length === 0, { guionesBajos: conGuiones.slice(0, 5) });
      }
      // Los sintéticos de ese tipo (con agua, sismo, anclajes de dos filas…): más avisos y más tablas con símbolos.
      for (const extra of EXTRA_EXAMPLES[k.key] ?? []) {
        check(`${tag}: «${extra}» calcula`, await calculate(page, extra), {});
        const mas = await underscoresEverywhere(page);
        check(`${tag}: «${extra}» calculado, en todos los pasos y vistas: ningún «_» en el texto visible`, mas.length === 0, { guionesBajos: mas.slice(0, 5) });
        const masSueltas = await rutasSueltas(page);
        check(`${tag}: «${extra}» calculado, ninguna ruta de campo suelta en la fuente de las hipótesis (todas en <code>)`, masSueltas.length === 0, { rutas: masSueltas.slice(0, 5) });
      }
      check(`${tag}: sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    } catch (error) {
      check(`${tag}: sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 240) });
    } finally {
      await ctx.close();
    }
  }
  // k_h y k_v del voladizo con sismo (S2) y del empuje sísmico: la misma familia; un k_v negativo, con «−» en el resumen del paso.
  for (const [key, file] of [['voladizo', 'sintetico_s2_muro'], ['sismo', 'kramer_ejemplo_11_1']]) {
    const tag = `E ${themeTag(theme)} ${key} k_h/k_v 1440px`;
    const { ctx, page } = await openContext(browser, theme, 1440, 900);
    try {
      await gotoWall(page);
      await pickExample(page, file);
      await goStep(page, 'sismo');
      const familia = (id) => page.locator(`#${id}`).evaluate((el) => getComputedStyle(el).fontFamily);
      // La lista de valores de k_h (kramer) o el «desde» de la grilla (S2): el campo numérico de k_h que haya.
      const kh = await familia((await page.locator('#wf-seismic-kh-list').count()) > 0 ? 'wf-seismic-kh-list' : 'wf-seismic-kh-from');
      const kv = await familia('wf-seismic-kv');
      check(`${tag}: el campo de k_h y el de k_v usan la misma familia tipográfica`, kh === kv && kh !== '', { kh, kv });
      await page.fill('#wf-seismic-kv', '-0,05');
      await page.locator('h2').first().click();
      await page.waitForTimeout(200);
      const resumen = (await stepStatuses(page)).find((e) => e.paso === 'sismo')?.resumen ?? '';
      check(`${tag}: con k_v = −0,05 el resumen del paso usa el signo menos tipográfico (U+2212)`, resumen.includes('\u22120,05') && !resumen.includes('-'), { resumen });
      check(`${tag}: el campo editable conserva el guion para poder escribir`, (await valueById(page, 'wf-seismic-kv')) === '-0,05', {});
    } catch (error) {
      check(`${tag}: sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 240) });
    } finally {
      await ctx.close();
    }
  }
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
const timing = [];
async function recorridoCompleto() {
  await editorOverflow(browser);
  await w06Theme(browser);
  for (const theme of ['light', 'dark']) {
    await stacked390(browser, theme);
    timing.push({ parte: themeTag(theme), ...(await runTheme(browser, theme)) });
  }
  // Integración UX (MB-F0A): confirmación, borrador, axe, rótulos y flechas de la figura, en los dos temas.
  for (const theme of ['light', 'dark']) {
    const tag = themeTag(theme);
    await replaceConfirm(browser, theme, tag);
    await slopeSwitch(browser, theme, tag);
    await draftRecovery(browser, theme, tag);
    for (const width of [1440, 390]) await w11(browser, theme, width);
    await labelClearanceFigures(browser, theme, 1440);
    await labelClearanceFigures(browser, theme, 1280);
    await labelClearanceFigures(browser, theme, 1024);
    await labelClearanceFigures(browser, theme, 390);
    for (const width of [1440, 1024]) {
      await forceArrowsInDrawing(browser, theme, width, (page) => pickFile(page, NEGATIVE_DOC), 'negative-3-1');
      await forceArrowsInDrawing(browser, theme, width, (page) => pickFile(page, CONTACTO_DOC), 'contacto-no-aviso5');
      await forceArrowsInDrawing(browser, theme, width, (page) => pickExample(page, 'craig_ejemplo_6_4'), 'craig_ejemplo_6_4');
      await forceArrowsInDrawing(browser, theme, width, (page) => pickExample(page, 'sintetico_s2_muro'), 'sintetico_s2_muro');
    }
    await w01(browser, theme);
    await w02(browser, theme);
    await w04w05(browser, theme);
    await w12(browser, theme);
  }
  await subtitleAndShortcuts(browser, 'light', 'claro');
  await w03(browser);
  await w07w08(browser);
  await w09(browser);
  await w10(browser);
  await hudCompacto(browser);
  await wPlus(browser);
  await notacion(browser);
  await alturaLienzo(browser);
  await alturaBerlines(browser);
  // V · validación local antes de calcular (MB-E23): chip, aviso, traducción de errores y Craig.
  timing.push({ parte: 'V · validación local', ...(await wValidation(browser)) });
  // P · informe PDF del muro (MB-E25): botón con y sin resultado, descarga %PDF y peso, en los cuatro tipos.
  timing.push({ parte: 'P · informe PDF', ...(await informePdf(browser)) });
  // E · texto y estados (MB-E26): ningún paso en rojo por faltantes, ningún «_» visible, k_h y k_v con la misma letra, «−» en los resúmenes.
  for (const theme of ['light', 'dark']) await textoYEstados(browser, theme);
  // T · tipo de muro no reconocido (MB3-E19-3): «Calcular» muestra el error del motor.
  await tipoNoReconocido(browser);
  // Sin conexión: la regresión del editor (run_regression.sh) la omite con OGS_MUROS_SIN_CONEXION=0, porque necesita el
  // servidor de run.sh (el service worker del build de ese servidor). Por omisión se corre.
  if (process.env.OGS_MUROS_SIN_CONEXION !== '0') timing.push({ parte: 'sin conexión', ...(await runOffline(browser)) });
}

/**
 * MB3-E19-3 (R1-04): un documento cuyo tipo de muro la web no reconoce (un `wall` que no es objeto o un `wall.type` desconocido) se abre («Tipo no admitido») y «Calcular» muestra el
 * error del motor en el panel de error (`wall-error`), con su ruta (`wall`, `wall.type`) y su texto; sin «Ir al campo» (no hay campo al que ir). El chip dice «Error de cálculo».
 */
async function tipoNoReconocido(browser) {
  const CASOS = [
    ['wall: 5', 5, /^wall: .*objeto JSON/],
    ['wall.type desconocido', { type: 'no_existe' }, /^wall\.type: tipo de muro no admitido: "no_existe"/],
  ];
  for (const [nombre, wall, esperado] of CASOS) {
    const tag = `T ${nombre}`;
    const { ctx, page, errors } = await openContext(browser, 'light', 1440, 900);
    try {
      await gotoWall(page);
      const doc = { format: 'opengeoslide-wall', version: '0.2', units: 'SI', meta: { id: 'tipo-no-reconocido' }, wall };
      await page.setInputFiles('[data-testid="file-open"]', { name: 'tipo.ogw.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(doc)) });
      await answerDiscard(page);
      await page.waitForFunction(() => /Tipo no admitido/.test(document.body.innerText), null, { timeout: 10000 });
      await page.getByRole('button', { name: 'Calcular', exact: true }).click();
      await page.waitForFunction(() => /Error de cálculo/.test(document.querySelector('[data-testid="run-status"]')?.textContent ?? ''), null, { timeout: 30000 });
      await page.waitForTimeout(300);
      const note = await page.locator('[data-testid="wall-error"]').first().innerText().catch(() => null);
      check(`${tag}: «Calcular» muestra el error del motor en el panel de error, con su ruta y su texto`, note !== null && esperado.test(note.replace(/\s+/g, ' ').trim()), { nota: note });
      check(`${tag}: el panel de error es una alerta y no trae «Ir al campo» (no hay campo al que ir)`, (await page.locator('[data-testid="wall-error"][role="alert"]').count()) >= 1 && (await page.locator('[data-testid="wall-error"] button, [data-testid="wall-error"] a').count()) === 0, { alertas: await page.locator('[data-testid="wall-error"]').count(), botones: await page.locator('[data-testid="wall-error"] button, [data-testid="wall-error"] a').count() });
      check(`${tag}: el chip dice «Error de cálculo»`, /Error de cálculo/.test(await page.locator('[data-testid="run-status"]').innerText()), {});
      check(`${tag}: sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    } catch (error) {
      check(`${tag}: sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 240) });
    } finally {
      await ctx.close();
    }
  }
}

try {
  // OGS_SOLO=altura | holguras | notacion | validacion | pdf | texto | tipo: solo esos grupos (para iterar); sin la variable, todo el guion.
  if (process.env.OGS_SOLO === 'altura') {
    await alturaLienzo(browser);
    await alturaBerlines(browser);
  } else if (process.env.OGS_SOLO === 'holguras') {
    for (const theme of ['light', 'dark']) for (const width of [1440, 1280, 1024, 390]) await labelClearanceFigures(browser, theme, width);
  } else if (process.env.OGS_SOLO === 'notacion') {
    await notacion(browser);
  } else if (process.env.OGS_SOLO === 'validacion') {
    await wValidation(browser);
  } else if (process.env.OGS_SOLO === 'pdf') {
    await informePdf(browser);
  } else if (process.env.OGS_SOLO === 'tipo') {
    await tipoNoReconocido(browser);
  } else if (process.env.OGS_SOLO === 'texto') {
    for (const theme of ['light', 'dark']) await textoYEstados(browser, theme);
  } else {
    await recorridoCompleto();
  }
} finally {
  await browser.close();
}

const summary = { base: BASE, ok: passed, fail: failed, pendientes: pending, tiempos: timing, pasos: results };
writeFileSync(path.join(OUT, 'resumen.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(`RESUMEN OK=${passed} FAIL=${failed} PEND=${pending} tiempos=${JSON.stringify(timing)}`);
process.exit(failed === 0 ? 0 : 1);
