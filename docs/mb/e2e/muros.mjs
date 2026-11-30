// Guion e2e de la página de muros («Diseño de muros», ?herramienta=muros), MB-WE. Chrome headless con playwright-core (la
// carpeta OGS_Q lo tiene instalado, sin dependencias del repo). Recorre los cuatro tipos en tema claro y en oscuro: abrir,
// calcular, CSV, guardar y volver a abrir, las cifras de cada tipo y las figuras a escala. Después, la integración UX
// (MB-F0A): confirmación al reemplazar, borrador y recuperación, axe por estados, subtítulo por tipo, botón primario,
// atajos de teclado y los pendientes visuales; y, al final, el modo sin conexión (se omite con OGS_MUROS_SIN_CONEXION=0).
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
const { chromium } = createRequire(path.join(Q, 'x.js'))('playwright-core');
const HERE = path.dirname(fileURLToPath(import.meta.url));
/** axe-core (aceptación de accesibilidad): la carpeta OGS_Q lo tiene; OGS_AXE apunta a otro axe.min.js. */
const AXE = process.env.OGS_AXE ?? createRequire(path.join(Q, 'x.js')).resolve('axe-core/axe.min.js');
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

/** Nombre de archivo seguro para una captura o una descarga. */
const safe = (s) => s.replace(/[^\p{L}\p{N}_-]+/gu, '-');

async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, `${safe(name)}.png`), fullPage: true });
}

/** Un contexto de Chrome con el tema fijado (localStorage y `data-theme`) y la guía de primera visita cerrada. */
async function openContext(browser, theme, width = 1280, height = 900) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    acceptDownloads: true,
    colorScheme: theme === 'dark' ? 'dark' : 'light',
  });
  await ctx.addInitScript((t) => {
    try {
      localStorage.setItem('ogs.onboarding.v1', 'seen');
      localStorage.setItem('ogs.theme.v1', t);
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

/** Valor (3.ª celda) de la fila de una tabla cuya magnitud (2.ª celda) es `label`; `null` si no hay fila. */
async function valueOf(page, label, startsWith = false) {
  return page.evaluate(
    ({ label: wanted, startsWith: prefix }) => {
      for (const tr of document.querySelectorAll('table tbody tr')) {
        const magnitude = tr.querySelectorAll('td')[1]?.textContent.trim() ?? '';
        if (prefix ? magnitude.startsWith(wanted) : magnitude === wanted) return tr.querySelectorAll('td')[2]?.textContent.trim() ?? null;
      }
      return null;
    },
    { label, startsWith },
  );
}

/**
 * Si el cambio de ejemplo o la apertura reemplazan un documento con cambios sin guardar, la página pide confirmación
 * (U-01). El guion la acepta («Descartar cambios») salvo que `answer` diga otra cosa, y devuelve si la hubo.
 */
async function answerDiscard(page, answer = 'Descartar cambios') {
  const dialog = page.getByRole('alertdialog');
  const asked = await dialog.waitFor({ state: 'visible', timeout: 800 }).then(
    () => true,
    () => false,
  );
  if (asked) await dialog.getByRole('button', { name: answer, exact: true }).click();
  return asked;
}

/** Elige un ejemplo (con la confirmación si hay cambios sin guardar). */
async function pickExample(page, file) {
  await page.selectOption('#wall-example', file);
  await answerDiscard(page);
}

/** Elige un archivo en el campo oculto (con la confirmación si hay cambios sin guardar). */
async function pickFile(page, file) {
  await page.setInputFiles('input[type="file"]', file);
  await answerDiscard(page);
}

/** Elige un ejemplo y pulsa «Calcular». `true` si el informe se muestra (`.wall-status`). */
async function calculate(page, file) {
  await pickExample(page, file);
  await page.getByRole('button', { name: 'Calcular', exact: true }).click();
  try {
    await page.waitForSelector('.wall-status', { timeout: 60000 });
    await page.waitForFunction(() => !document.querySelector('.gs-btn-primary')?.disabled, null, { timeout: 60000 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Figuras a escala de la página: `svg[role=img]` dentro de `section[data-figures]`. Comprueba que haya `expected`, que cada
 * una tenga `aria-label` no vacío y que su SVG (renderizado) no sea más ancho que su contenedor.
 */
async function figures(page, tag, expected) {
  const list = await page.evaluate(() =>
    [...document.querySelectorAll('section[data-figures]')].flatMap((sec) => {
      const container = sec.getBoundingClientRect().width;
      return [...sec.querySelectorAll('svg[role="img"]')].map((svg) => ({
        label: svg.getAttribute('aria-label') ?? '',
        width: Math.round(svg.getBoundingClientRect().width * 10) / 10,
        container: Math.round(container * 10) / 10,
      }));
    }),
  );
  check(`${tag}: ${expected} figura(s) con role=img y aria-label`, list.length === expected && list.every((f) => f.label.trim() !== ''), {
    figuras: list.map((f) => f.label.slice(0, 48)),
  });
  check(`${tag}: ninguna figura desborda su contenedor`, list.every((f) => f.width <= f.container + 0.5), {
    anchos: list.map((f) => `${f.width}/${f.container}`),
  });
  await shapesInside(page, tag);
  return list;
}

/**
 * Todo lo que pinta cada figura de la página (`line`, `path`, `polygon`, `polyline`, `rect`, `circle` y `text`, fuera de
 * `<defs>`) cae dentro de su `svg[role=img]`: se mide `getBoundingClientRect` de cada hijo contra el de su SVG, con 0,5 px
 * de tolerancia. Así una cota, una flecha o un rótulo que se sale del dibujo falla aunque no sea un texto (MB-E16, cota de D_p).
 */
async function shapesInside(page, tag) {
  const r = await page.evaluate(() => {
    const svgs = [...document.querySelectorAll('section[data-figures] svg[role="img"]')];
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

/** Abre la página de muros (desde el enlace «Muros» del editor) con el tema del contexto. */
async function openWallFromEditor(page, theme, tag) {
  await page.goto(BASE);
  await page.waitForSelector('[data-layer="regions"] polygon', { timeout: 60000 });
  await page.waitForFunction(() => /ogs-core/.test(document.querySelector('[data-testid="engine-banner"]')?.textContent ?? ''), null, {
    timeout: 60000,
  });
  const theme0 = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  check(`${tag}: el editor carga y el tema es ${theme}`, theme0 === theme, { tema: theme0 });
  const link = page.locator('a[href="?herramienta=muros"]');
  const text = (await link.textContent())?.trim() ?? '';
  check(`${tag}: el enlace «Muros» existe`, (await link.count()) === 1 && text === 'Muros', { texto: text });
  await link.click();
  await page.waitForURL(/herramienta=muros/);
  await page.waitForSelector('#wall-kind', { timeout: 60000 });
  await page.waitForFunction(() => /Motor ogs-wall/.test(document.body.innerText), null, { timeout: 60000 });
  const h1 = (await page.locator('h1').first().textContent())?.trim();
  check(`${tag}: la página de muros se abre desde el enlace`, h1 === 'Diseño de muros', { h1 });
}

/** `true` si el botón de ese texto exacto está deshabilitado; `null` si no existe. */
async function disabledOf(page, name) {
  return page.evaluate((wanted) => {
    const button = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === wanted);
    return button ? button.disabled : null;
  }, name);
}

/** Texto del primer aviso de la página con `role="alert"` que habla de un número (el borrador inválido), o ''. */
async function draftAlert(page) {
  return (await page.locator('.wall-issue[role="alert"]').allTextContents()).join(' | ');
}

/**
 * Borrador inválido (MB-E16 punto 8) y resultado desactualizado (punto 9), con Kramer: «-» en k_v bloquea Calcular,
 * Guardar y los dos exportar; el aviso nombra el campo; el bloqueo sobrevive al cambio de pestaña; corregido el campo,
 * el resultado viejo deja los exportar deshabilitados hasta recalcular.
 */
async function draftBlocking(page, tag) {
  await pickExample(page, 'kramer_ejemplo_11_1');
  await page.getByRole('button', { name: 'Calcular', exact: true }).click();
  await page.waitForSelector('.wall-status', { timeout: 60000 });
  const clean = {
    calcular: await disabledOf(page, 'Calcular'),
    guardar: await disabledOf(page, 'Guardar'),
    csv: await disabledOf(page, 'Exportar CSV'),
    informe: await disabledOf(page, 'Exportar informe (JSON)'),
  };
  check(`${tag}: con el documento válido, Calcular, Guardar y los dos exportar están habilitados`, !clean.calcular && !clean.guardar && clean.csv === false && clean.informe === false, clean);

  await page.fill('#wf-seismic-kv', '-');
  await page.waitForTimeout(300);
  const blocked = {
    calcular: await disabledOf(page, 'Calcular'),
    guardar: await disabledOf(page, 'Guardar'),
    csv: await disabledOf(page, 'Exportar CSV'),
    informe: await disabledOf(page, 'Exportar informe (JSON)'),
  };
  check(`${tag}: un borrador inválido (k_v = «-») deshabilita Calcular, Guardar y los dos exportar`, blocked.calcular === true && blocked.guardar === true && blocked.csv === true && blocked.informe === true, blocked);
  const alert = await draftAlert(page);
  check(`${tag}: el aviso dice qué campo corregir`, alert.includes('«Coeficiente vertical k_v»') && alert.includes('«-»'), { aviso: alert.slice(0, 90) });
  // Captura del viewport desde la barra de herramientas: el aviso queda debajo de los botones, a la vista.
  await page.locator('.wall-toolbar').first().evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await page.screenshot({ path: path.join(OUT, `${safe(tag)}-borrador-invalido.png`) });

  await page.getByRole('tab', { name: 'JSON' }).click();
  const inJson = await disabledOf(page, 'Calcular');
  await page.getByRole('tab', { name: 'Formulario' }).click();
  check(`${tag}: el bloqueo sigue al cambiar de pestaña`, inJson === true && (await disabledOf(page, 'Calcular')) === true && (await draftAlert(page)).includes('k_v'), { enJson: inJson });

  await page.fill('#wf-seismic-kv', '0,05');
  await page.waitForTimeout(300);
  const stale = {
    calcular: await disabledOf(page, 'Calcular'),
    csv: await disabledOf(page, 'Exportar CSV'),
    informe: await disabledOf(page, 'Exportar informe (JSON)'),
    recalcula: await page.getByText('Recalcula para exportar', { exact: true }).count(),
  };
  check(`${tag}: con el documento corregido, el resultado viejo deja los exportar deshabilitados («Recalcula para exportar»)`, stale.calcular === false && stale.csv === true && stale.informe === true && stale.recalcula === 1, stale);

  await page.getByRole('button', { name: 'Calcular', exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('.gs-btn-primary')?.disabled && document.querySelector('.wall-status') !== null, null, {
    timeout: 60000,
  });
  const fresh = { csv: await disabledOf(page, 'Exportar CSV'), informe: await disabledOf(page, 'Exportar informe (JSON)') };
  check(`${tag}: recalcular habilita los dos exportar (k_v = 0,05)`, fresh.csv === false && fresh.informe === false, fresh);
}

/** «Exportar informe (JSON)» descarga `{ document, report }` con el documento calculado (Kramer, k_v = 0,05). */
async function reportExport(page, tag) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Exportar informe (JSON)', exact: true }).click(),
  ]);
  const file = path.join(OUT, `${safe(tag)}-informe.json`);
  await download.saveAs(file);
  const data = JSON.parse(readFileSync(file, 'utf8'));
  check(
    `${tag}: «Exportar informe (JSON)» descarga { document, report } con el documento calculado`,
    Object.keys(data).join(',') === 'document,report' && data.document?.seismic?.kv === 0.05 && data.report?.wall_type === 'earth_thrust',
    { nombre: download.suggestedFilename(), claves: Object.keys(data) },
  );
}

/** Broms (MB-E16 punto 11; U-13): con empuje activo, la fila de MB-19 y la de MB-20 de referencia; sin él, una sola fila de MB-20. */
async function bromsRows(page, tag) {
  const labelsNow = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('table.wall-table tbody tr')].map((tr) => tr.querySelectorAll('td')[1]?.textContent.trim() ?? '').filter((t) => /Empotramiento/.test(t)),
    );
  await pickExample(page, 'fhwa_ejemplo_1');
  await page.getByRole('button', { name: 'Calcular', exact: true }).click();
  await page.waitForSelector('.wall-status', { timeout: 60000 });
  const withActive = await labelsNow();
  // U-13: el rótulo dice el método; el código va en title.
  const titles = await page.evaluate(() =>
    [...document.querySelectorAll('table.wall-table tbody tr')]
      .map((tr) => tr.querySelectorAll('td')[1]?.querySelector('[title]'))
      .filter((el) => el && /Empotramiento/.test(el.textContent))
      .map((el) => el.getAttribute('title')),
  );
  check(
    `${tag}: Broms con empuje activo: «Empotramiento mínimo con empuje activo» y «… sin empuje activo (referencia)», con MB-19 y MB-20 en title`,
    withActive.some((l) => l === 'Empotramiento mínimo con empuje activo') &&
      withActive.some((l) => l === 'Empotramiento mínimo sin empuje activo (referencia)') &&
      titles.includes('MB-19') &&
      titles.includes('MB-20'),
    { filas: withActive, titles },
  );

  await pickFile(page, BROMS_NO_ACTIVE_DOC);
  await page.getByText('Documento abierto:').waitFor({ timeout: 30000 });
  await page.getByRole('button', { name: 'Calcular', exact: true }).click();
  await page.waitForSelector('.wall-status', { timeout: 60000 });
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
    await page.goto(WALL);
    await page.waitForSelector('#wall-kind', { timeout: 60000 });
    await page.waitForFunction(() => /Motor ogs-wall/.test(document.body.innerText), null, { timeout: 60000 });
    await pickFile(page, file);
    await page.getByText('Documento abierto:').waitFor({ timeout: 30000 });
    await page.getByRole('button', { name: 'Calcular', exact: true }).click();
    await page.waitForSelector('.wall-status', { timeout: 60000 });
    await page.waitForTimeout(500);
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
    check(`${tag}: ${name}, lo que queda en la leyenda es un rótulo sin sitio en el dibujo`, state.leyenda.every((t) => t.startsWith('Rótulo sin sitio en el dibujo: ')), {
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
 * La tabla de casos de S2 cabe sin desplazamiento horizontal a 1280 y 1440 px (MB-E16, revisión web, punto 2): su bloque no
 * desborda y la página tampoco. A 320 px la tabla se desplaza (respaldo), y no se mide aquí.
 */
async function casesFit(browser, theme, tag) {
  for (const width of [1280, 1440]) {
    const { ctx, page, errors } = await openContext(browser, theme, width);
    try {
      await page.goto(WALL);
      await page.waitForSelector('#wall-kind', { timeout: 60000 });
      await page.waitForFunction(() => /Motor ogs-wall/.test(document.body.innerText), null, { timeout: 60000 });
      const ok = await calculate(page, 'sintetico_s2_muro');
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
 * Desplazamiento de la página de muros (MB-FS): con FHWA calculado, el documento es más alto que la ventana, la rueda y
 * `End` lo desplazan, y la última sección de resultados queda en el viewport. El editor (`/`) sigue con `overflow: hidden`.
 */
async function scrollPage(browser, theme, width, height) {
  const tag = `${theme === 'dark' ? 'oscuro' : 'claro'} ${width}×${height}`;
  const { ctx, page, errors } = await openContext(browser, theme, width, height);
  try {
    await page.goto(WALL);
    await page.waitForSelector('#wall-kind', { timeout: 60000 });
    check(`${tag}: FHWA calcula (desplazamiento)`, await calculate(page, 'fhwa_ejemplo_1'), {});
    const before = await page.evaluate(() => {
      const se = document.scrollingElement;
      return {
        scrollHeight: se.scrollHeight,
        clientHeight: se.clientHeight,
        htmlOverflow: getComputedStyle(document.documentElement).overflow,
        bodyOverflow: getComputedStyle(document.body).overflow,
      };
    });
    check(`${tag}: el documento es más alto que la ventana`, before.scrollHeight > before.clientHeight, before);
    await page.mouse.move(Math.round(width / 2), Math.round(height / 2));
    await page.mouse.wheel(0, 2000);
    await page.waitForTimeout(400);
    const afterWheel = await page.evaluate(() => window.scrollY);
    check(`${tag}: la rueda desplaza la página`, afterWheel > 0, { scrollY: afterWheel });
    await page.keyboard.press('End');
    await page.waitForTimeout(400);
    const end = await page.evaluate(() => {
      const sections = [...document.querySelectorAll('section.wall-block, section[data-figures]')];
      const last = sections.at(-1);
      if (!last) return null;
      const r = last.getBoundingClientRect();
      return { secciones: sections.length, top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight, scrollY: scrollY };
    });
    check(`${tag}: tras End, la última sección de resultados está en el viewport`, end !== null && end.top < end.vh && end.bottom > 0, end ?? {});
    await page.screenshot({ path: path.join(OUT, `${safe(`scroll-${tag}`)}.png`) });
    check(`${tag}: sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
  } catch (error) {
    check(`${tag}: el desplazamiento termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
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
 * Cada uno es una comprobación más del guion; con `b9c291a` fallan (no hay diálogo, ni borrador, ni subtítulo por tipo…).
 */

/** Título de la confirmación de «Descartar los cambios sin guardar» (el diálogo del editor). */
const DISCARD_TITLE = 'Descartar los cambios sin guardar';

/** Título del diálogo de confirmación abierto, o `null` si no hay ninguno visible. */
async function dialogTitle(page) {
  const dialog = page.getByRole('alertdialog');
  if ((await dialog.count()) === 0) return null;
  if (!(await dialog.first().isVisible().catch(() => false))) return null;
  return (await dialog.locator('h2').first().textContent())?.trim() ?? null;
}

/** Cancela la confirmación abierta («Seguir editando») y espera a que se cierre. */
async function keepEditing(page) {
  await page.getByRole('alertdialog').getByRole('button', { name: 'Seguir editando', exact: true }).click().catch(() => {});
  await page.getByRole('alertdialog').waitFor({ state: 'detached', timeout: 3000 }).catch(() => {});
}

/** Valor de un select o campo, por id. */
const valueById = (page, id) => page.locator(`#${id}`).inputValue();

/** Subtítulo de la cabecera («Muro en voladizo · ogs-wall»). */
const subtitle = (page) => page.locator('header .app-sub').first().textContent().then((t) => (t ?? '').trim());

/**
 * axe-core (el mismo que el de la aceptación del editor): sin violaciones «serious» ni «critical» en el estado actual.
 * `tag` nombra el estado en la comprobación.
 */
async function axeSerious(page, tag) {
  if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ path: AXE });
  const found = await page.evaluate(async () => {
    const r = await window.axe.run(document, { resultTypes: ['violations'] });
    return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id} (${v.impact}, ${v.nodes.length})`);
  });
  check(`${tag}: axe sin violaciones serias ni críticas`, found.length === 0, { violaciones: found });
}

/** Códigos del contrato (MB-n, MV-n, EM-n, TV-n) escritos como texto en los resultados (U-13). El `title` no cuenta. */
async function codeLeaks(page) {
  return page.evaluate(() => {
    const root = document.querySelector('.wall-result') ?? document.body;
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

/**
 * Confirmación al reemplazar (U-01): con cambios sin guardar, elegir otro ejemplo, cambiar de tipo o abrir un archivo pide
 * «Descartar los cambios sin guardar». «Seguir editando» deja todo igual (también el `<select>`); aceptar reemplaza.
 */
async function replaceConfirm(browser, theme, tag) {
  const { ctx, page, errors } = await openContext(browser, theme, 1440, 900);
  try {
    await page.goto(WALL);
    await page.waitForSelector('#wall-kind', { timeout: 60000 });
    await page.waitForFunction(() => /Motor ogs-wall/.test(document.body.innerText), null, { timeout: 60000 });
    await pickExample(page, 'kramer_ejemplo_11_1');
    check(`${tag}: sin cambios, elegir otro ejemplo no pregunta`, (await dialogTitle(page)) === null && (await valueById(page, 'wall-example')) === 'kramer_ejemplo_11_1', {
      ejemplo: await valueById(page, 'wall-example'),
    });

    await page.fill('#wf-seismic-kv', '0,05');
    await page.waitForTimeout(200);
    await page.selectOption('#wall-example', 'fhwa_ejemplo_1');
    await page.getByRole('alertdialog').waitFor({ state: 'visible', timeout: 3000 }).catch(() => {});
    const title = await dialogTitle(page);
    check(`${tag}: con cambios sin guardar, elegir otro ejemplo pide «${DISCARD_TITLE}»`, title === DISCARD_TITLE, { titulo: title });
    const message = (await page.getByRole('alertdialog').locator('p').first().textContent()) ?? '';
    check(`${tag}: el diálogo usa el texto propio de muros y dice cómo conservar los cambios (Ctrl+S)`, message.startsWith('El documento de muro tiene cambios que no se han guardado en un archivo.') && message.includes('Ctrl+S'), { mensaje: message.slice(0, 80) });
    await shot(page, `${tag}-confirmacion-cambiar-ejemplo`);
    await keepEditing(page);
    const kept = { ejemplo: await valueById(page, 'wall-example'), kv: await valueById(page, 'wf-seismic-kv') };
    check(`${tag}: «Seguir editando» deja el ejemplo (select) y el campo como estaban`, kept.ejemplo === 'kramer_ejemplo_11_1' && kept.kv === '0,05', kept);

    await page.selectOption('#wall-kind', 'cantilever_retaining').catch(() => {});
    await page.getByRole('alertdialog').waitFor({ state: 'visible', timeout: 3000 }).catch(() => {});
    const kindTitle = await dialogTitle(page);
    await keepEditing(page);
    const kind = await valueById(page, 'wall-kind');
    check(`${tag}: cambiar de tipo con cambios pide confirmación, y «Seguir editando» deja el tipo`, kindTitle === DISCARD_TITLE && kind === 'earth_thrust', {
      titulo: kindTitle,
      tipo: kind,
    });

    // Sin `pickFile`: ese acepta el descarte. Aquí se elige el archivo a mano y se contesta «Seguir editando».
    await page.setInputFiles('input[type="file"]', BROMS_NO_ACTIVE_DOC);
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

/**
 * Borrador y recuperación (U-02): con cambios, el autoguardado (1 s) sobrevive a recargar; al abrir, el aviso ofrece
 * «Recuperar el borrador» (el documento vuelve al formulario y cuenta como cambio sin guardar) o «Descartarlo».
 */
async function draftRecovery(browser, theme, tag) {
  const { ctx, page, errors } = await openContext(browser, theme, 1440, 900);
  try {
    await page.goto(WALL);
    await page.waitForSelector('#wall-kind', { timeout: 60000 });
    await page.waitForFunction(() => /Motor ogs-wall/.test(document.body.innerText), null, { timeout: 60000 });
    await pickExample(page, 'kramer_ejemplo_11_1');
    await page.fill('#wf-seismic-kv', '0,05');
    await page.waitForTimeout(1600);
    const stored = await page.evaluate(() => localStorage.getItem('ogs.wall.draft.v1'));
    check(`${tag}: el autoguardado escribe el borrador en ogs.wall.draft.v1`, typeof stored === 'string' && stored.includes('0.05'), {
      bytes: stored?.length ?? 0,
    });

    await page.reload();
    await page.waitForSelector('#wall-kind', { timeout: 60000 });
    const recover = page.getByRole('button', { name: 'Recuperar el borrador', exact: true });
    const offered = await recover.isVisible({ timeout: 5000 }).catch(() => false);
    check(`${tag}: al recargar, el aviso ofrece «Recuperar el borrador»`, offered, {});
    if (offered) {
      await shot(page, `${tag}-recuperacion`);
      await axeSerious(page, `${tag}: aviso de recuperación`).catch(() => {});
      await recover.click();
      const kv = await valueById(page, 'wf-seismic-kv');
      const ejemplo = await valueById(page, 'wall-example');
      check(`${tag}: «Recuperar el borrador» devuelve el valor editado (k_v = 0,05)`, kv === '0,05' && ejemplo === '', { kv, ejemplo });
      check(`${tag}: tras recuperar, el aviso desaparece`, !(await recover.isVisible().catch(() => false)), {});
      // Cuenta como cambio sin guardar: elegir otro ejemplo pide confirmación.
      await page.selectOption('#wall-example', 'fhwa_ejemplo_1');
      await page.getByRole('alertdialog').waitFor({ state: 'visible', timeout: 3000 }).catch(() => {});
      check(`${tag}: lo recuperado es un cambio sin guardar (elegir otro ejemplo pregunta)`, (await dialogTitle(page)) === DISCARD_TITLE, {});
      await keepEditing(page);
    }

    // Recargar otra vez: el borrador sigue ofreciéndose; «Descartarlo» lo quita y no vuelve.
    await page.reload();
    await page.waitForSelector('#wall-kind', { timeout: 60000 });
    const again = await page.getByRole('button', { name: 'Recuperar el borrador', exact: true }).isVisible({ timeout: 3000 }).catch(() => false);
    check(`${tag}: al recargar otra vez, el borrador se ofrece de nuevo`, again, {});
    if (again) {
      await page.getByRole('button', { name: 'Descartarlo', exact: true }).click();
      const gone = !(await page.getByRole('button', { name: 'Descartarlo', exact: true }).isVisible().catch(() => false));
      await page.reload();
      await page.waitForSelector('#wall-kind', { timeout: 60000 });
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
 * Subtítulo por tipo (U-14), altura del botón primario (U-17: 40 px, como «Comprobar» del editor), atajos (U-19: Ctrl+Intro
 * calcula, también con el foco en un campo; Ctrl+S descarga; Ctrl+O abre el selector) y los `title` con el atajo.
 */
async function subtitleAndShortcuts(browser, theme, tag) {
  const { ctx, page, errors } = await openContext(browser, theme);
  try {
    await page.goto(WALL);
    await page.waitForSelector('#wall-kind', { timeout: 60000 });
    await page.waitForFunction(() => /Motor ogs-wall/.test(document.body.innerText), null, { timeout: 60000 });
    for (const [file, text] of [
      ['fhwa_ejemplo_1', 'Muro berlinés anclado · ogs-wall'],
      ['craig_ejemplo_6_4', 'Muro en voladizo · ogs-wall'],
      ['kramer_ejemplo_11_1', 'Empuje sísmico · ogs-wall'],
      ['das_tablestaca', 'Tablestaca en voladizo · ogs-wall'],
    ]) {
      await pickExample(page, file);
      const sub = await subtitle(page);
      check(`${tag}: subtítulo de ${file} = «${text}»`, sub === text, { subtitulo: sub });
    }
    const primary = await page.getByRole('button', { name: 'Calcular', exact: true }).evaluate((el) => ({
      altura: Math.round(el.getBoundingClientRect().height),
      clase: el.className,
    }));
    check(`${tag}: «Calcular» mide 40 px (botón primario del editor)`, primary.altura === 40 && /gs-btn-lg/.test(primary.clase), primary);

    // Ctrl+Intro sin foco en un campo.
    await pickExample(page, 'fhwa_ejemplo_1');
    await page.locator('h2').first().click();
    await page.keyboard.press('Control+Enter');
    const byKey = await page.waitForSelector('.wall-status', { timeout: 60000 }).then(() => true, () => false);
    check(`${tag}: Ctrl+Intro calcula (sin foco en un campo)`, byKey, {});

    // Ctrl+Intro con el foco en un campo: el resultado viejo (documento cambiado) deja de estar desactualizado.
    await calculate(page, 'kramer_ejemplo_11_1');
    await page.fill('#wf-seismic-kv', '0,06');
    await page.waitForTimeout(200);
    const staleBefore = (await page.getByText('Documento cambiado: pulse «Calcular»').count()) > 0;
    await page.locator('#wf-seismic-kv').focus();
    await page.keyboard.press('Control+Enter');
    await page.waitForTimeout(1200);
    const staleAfter = (await page.getByText('Documento cambiado: pulse «Calcular»').count()) > 0;
    check(`${tag}: Ctrl+Intro con el foco en un campo calcula`, staleBefore && !staleAfter, { antes: staleBefore, despues: staleAfter });

    await page.locator('h2').first().click();
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }).catch(() => null), page.keyboard.press('Control+s')]);
    check(`${tag}: Ctrl+S descarga el documento`, download !== null && download.suggestedFilename().endsWith('.ogw.json'), {
      nombre: download ? download.suggestedFilename() : null,
    });

    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null), page.keyboard.press('Control+o')]);
    check(`${tag}: Ctrl+O abre el selector de archivos`, chooser !== null, {});

    const titles = await page.evaluate(() => {
      const byText = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === t);
      return { calcular: byText('Calcular')?.title ?? null, guardar: byText('Guardar')?.title ?? null, abrir: byText('Abrir…')?.title ?? null };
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
 * ninguna guía pasa por la caja de un texto. Caja del texto: `getBBox()`; línea: su geometría menos medio trazo.
 * Distancias en unidades del SVG (a 1440 y a 390 por igual; a 390 el SVG se reduce en pantalla).
 */
const MIN_CLEARANCE_PX = 4;
/** px: la punta de flecha (marcador de 6 unidades escaladas por el trazo) se mide como un ensanche de la línea. */
const ARROW_HEAD_PX = 4;

async function labelClearance(page, checkFixedArrows = true) {
  return page.evaluate(([minimum, ARROW_HEAD_PX, checkFixedArrows]) => {
    const svg = document.querySelector('figure.fig-retaining svg');
    if (!svg) return null;
    // Rótulo → clase de la flecha o cota de la que es rótulo (esa línea no cuenta contra él). El texto del SVG trae los
    // subíndices sin «_» (PAh, Pqh, Dp).
    const OWN = [
      [/^PAh|^PAv/, 'fig-force-active'],
      [/^Pqh|^Pqv|^q = /, 'fig-force-surcharge'],
      [/^PPh|^PPv/, 'fig-force-passive'],
      [/^N = |^sin contacto/, 'fig-force-normal'],
      [/^Dp = |^recubrimiento/, 'fig-dim'],
    ];
    const FIXED = /^(H = |B = |O$|W\d$)/; // los fijos no se miden contra las líneas (MB-F0A: no se mueven)
    const HALO = 0; // se mide la caja de getBBox() (sin halo), tal como pide MB-F0A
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
    const segOf = (el) => (el.tagName === 'line'
      ? [+el.getAttribute('x1'), +el.getAttribute('y1'), +el.getAttribute('x2'), +el.getAttribute('y2')]
      : null);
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
      const rect = { x0: boxOf(t).x0 - HALO, y0: boxOf(t).y0 - HALO, x1: boxOf(t).x1 + HALO, y1: boxOf(t).y1 + HALO };
      // 1) Guías: ninguna pasa por un texto (ni el propio ni otro), con la caja de glifos sin halo.
      for (const g of guides) {
        const seg = segOf(g);
        if (seg && segHitsRect(seg, boxOf(t))) problems.push({ texto: text, guia_de: g.getAttribute('data-label'), tipo: 'guía cruza texto' });
      }
      if (FIXED.test(text)) {
        if (!checkFixedArrows) continue;
        // 2b) Rótulos fijos (H, B, O, W): frente a las flechas de fuerzas (cuerpo y punta), que no pueden tocarlos.
        // Un W_n va junto a su propia flecha de peso (la más cercana): esa no cuenta.
        const ownWeight = /^W\d$/.test(text)
          ? drawn
              .filter((el) => (el.getAttribute('class') ?? '') === 'fig-force-weight')
              .reduce((best, el) => {
                const dist = Math.min(...samples(el).map(([x, y]) => distToRect(x, y, boxOf(t))));
                return best === null || dist < best.dist ? { el, dist } : best;
              }, null)?.el ?? null
          : null;
        for (const el of drawn) {
          const cls = el.getAttribute('class') ?? '';
          if (!cls.startsWith('fig-force-') || el === ownWeight) continue;
          const w = halfStroke(el) + (el.getAttribute('marker-end') || el.getAttribute('marker-start') ? ARROW_HEAD_PX : 0);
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
        const w = halfStroke(el) + (el.getAttribute('marker-end') || el.getAttribute('marker-start') ? ARROW_HEAD_PX : 0);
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
  }, [MIN_CLEARANCE_PX, ARROW_HEAD_PX, checkFixedArrows]);
}

/** Tres figuras del muro en voladizo (negative-3-1, contacto-no-aviso5, Craig 6.4) a 1440 o 390 px, en un tema. */
async function labelClearanceFigures(browser, theme, width) {
  const tag = `${theme === 'dark' ? 'oscuro' : 'claro'} ${width}px`;
  const { ctx, page, errors } = await openContext(browser, theme, width, width === 390 ? 844 : 900);
  try {
    await page.goto(WALL);
    await page.waitForSelector('#wall-kind', { timeout: 60000 });
    await page.waitForFunction(() => /Motor ogs-wall/.test(document.body.innerText), null, { timeout: 60000 });
    for (const [name, load] of [
      ['negative-3-1', () => pickFile(page, NEGATIVE_DOC)],
      ['contacto-no-aviso5', () => pickFile(page, CONTACTO_DOC)],
      ['craig_ejemplo_6_4', () => pickExample(page, 'craig_ejemplo_6_4')],
      ['sintetico_s2_muro', () => pickExample(page, 'sintetico_s2_muro')],
    ]) {
      await load();
      await page.getByRole('button', { name: 'Calcular', exact: true }).click();
      await page.waitForFunction(() => !/Calculando/.test(document.body.innerText) && document.querySelector('figure.fig-retaining') !== null, null, {
        timeout: 60000,
      });
      await page.waitForTimeout(300);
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
  const tag = `${theme === 'dark' ? 'oscuro' : 'claro'} ${width}px`;
  const { ctx, page, errors } = await openContext(browser, theme, width, 900);
  try {
    await page.goto(WALL);
    await page.waitForSelector('#wall-kind', { timeout: 60000 });
    await page.waitForFunction(() => /Motor ogs-wall/.test(document.body.innerText), null, { timeout: 60000 });
    await load(page);
    await page.getByRole('button', { name: 'Calcular', exact: true }).click();
    await page.waitForFunction(() => !/Calculando/.test(document.body.innerText) && document.querySelector('figure.fig-retaining') !== null, null, {
      timeout: 60000,
    });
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

/**
 * U-09 (MB-F0A): cada región con desplazamiento es enfocable (`tabindex=0`, `role=region`, con nombre) si y solo si desborda.
 * Una tabla que cabe no suma parada de tabulación.
 */
async function regionsHonest(page, tag) {
  const regions = await page.evaluate(() =>
    [...document.querySelectorAll('.wall-scroll')].map((el) => ({
      desborda: el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1,
      enfocable: el.tabIndex === 0 && el.getAttribute('role') === 'region' && (el.getAttribute('aria-label') ?? '').trim() !== '',
      nombre: el.getAttribute('aria-label'),
    })),
  );
  const bad = regions.filter((r) => r.desborda !== r.enfocable);
  check(`${tag}: ${regions.length} regiones con desplazamiento; enfocables con nombre solo si desbordan`, bad.length === 0, {
    desbordan: regions.filter((r) => r.desborda).length,
    malas: bad.slice(0, 3),
  });
}

/**
 * Axe en los estados de la herramienta (U-09 y el resto): berlinés, voladizo, sismo, tablestaca y la pestaña JSON. Sin
 * violaciones serias ni críticas en cada uno; el barrido sísmico es una región enfocable con nombre.
 */
async function axeStates(browser, theme, width) {
  const tag = `${theme === 'dark' ? 'oscuro' : 'claro'} ${width}px`;
  const { ctx, page, errors } = await openContext(browser, theme, width, width === 390 ? 844 : 900);
  try {
    await page.goto(WALL);
    await page.waitForSelector('#wall-kind', { timeout: 60000 });
    await page.waitForFunction(() => /Motor ogs-wall/.test(document.body.innerText), null, { timeout: 60000 });
    for (const [file, label] of [
      ['fhwa_ejemplo_1', 'berlinés'],
      ['craig_ejemplo_6_4', 'voladizo'],
      ['kramer_ejemplo_11_1', 'sismo'],
      ['das_tablestaca', 'tablestaca'],
    ]) {
      if (await calculate(page, file)) {
        await axeSerious(page, `${tag}: ${label} calculado`);
        await regionsHonest(page, `${tag}: ${label} calculado`);
      } else check(`${tag}: ${label} calcula para el axe`, false, {});
      if (file === 'kramer_ejemplo_11_1') {
        // U-09: el barrido sísmico, si desborda, es una región enfocable con nombre; si cabe, no lo es. A 390 px desborda.
        const seismic = await page.evaluate(() => {
          const table = document.querySelector('table.wall-seismic');
          const box = table?.parentElement;
          const region = document.querySelector('[role="region"][aria-label="Barrido sísmico por k_h"]');
          return {
            desborda: box ? box.scrollWidth > box.clientWidth + 1 : false,
            enfocable: region !== null && region.tabIndex === 0,
          };
        });
        check(`${tag}: el barrido sísmico ${seismic.desborda ? 'desborda y es una región enfocable con nombre' : 'cabe y no es región'}`, seismic.desborda === seismic.enfocable, seismic);
        if (width === 390) check(`${tag}: a 390 px, el barrido sísmico desborda`, seismic.desborda, seismic);
      }
    }
    await page.getByRole('tab', { name: 'JSON' }).click();
    await axeSerious(page, `${tag}: pestaña JSON`);
    await page.getByRole('tab', { name: 'Formulario' }).click();
  } catch (error) {
    check(`${tag}: el axe por estados termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
  } finally {
    check(`${tag}: axe por estados, sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
}

/** Tema claro u oscuro: el recorrido completo (cifras, CSV, guardar, figuras). */
async function runTheme(browser, theme) {
  const tag = theme === 'dark' ? 'oscuro' : 'claro';
  const started = Date.now();
  const { ctx, page, errors } = await openContext(browser, theme);
  try {
    // 1. Editor y enlace «Muros».
    await openWallFromEditor(page, theme, tag);
    await shot(page, `${tag}-01-muros`);

    // 2. FHWA (berlinés): T_H1 = 168,5; CSV; guardar y volver a abrir; figuras de la Parte 1.
    check(`${tag}: FHWA calcula`, await calculate(page, 'fhwa_ejemplo_1'), {});
    const th1 = await valueOf(page, 'Carga horizontal, zona 1');
    check(`${tag}: FHWA, T_H1 = 168,5`, th1 === '168,5', { valor: th1 });
    await shot(page, `${tag}-02-fhwa`);
    await figures(page, `${tag}: FHWA (berlinés, Parte 1)`, 2);
    // U-13: ningún código del contrato como texto en los resultados (van en title).
    const leaks = await codeLeaks(page);
    check(`${tag}: FHWA, ningún código del contrato (MB-n, MV-n, EM-n, TV-n) como texto en los resultados`, leaks.length === 0, { codigos: leaks.slice(0, 5) });

    const [csvDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Exportar CSV', exact: true }).click(),
    ]);
    const csvFile = path.join(OUT, `${tag}-fhwa-alternativas.csv`);
    await csvDownload.saveAs(csvFile);
    const csv = readFileSync(csvFile, 'utf8');
    const lines = csv.split('\r\n').filter((l) => l.length > 0);
    check(`${tag}: CSV con la cabecera de 30 columnas`, lines[0] === CSV_HEADER.join(','), { columnas: lines[0].split(',').length });
    // Cabecera + 45 registros = 46 líneas (las alternativas del optimizador de FHWA).
    check(`${tag}: CSV con 46 líneas (cabecera y 45 registros)`, lines.length === 46, { lineas: lines.length, registros: lines.length - 1 });

    const [saveDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Guardar', exact: true }).click(),
    ]);
    const savedFile = path.join(OUT, `${tag}-guardado.ogw.json`);
    await saveDownload.saveAs(savedFile);
    const saved = readFileSync(savedFile, 'utf8');
    await pickFile(page, savedFile);
    await page.getByText('Documento abierto:').waitFor({ timeout: 30000 });
    const [againDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Guardar', exact: true }).click(),
    ]);
    const againFile = path.join(OUT, `${tag}-guardado-de-nuevo.ogw.json`);
    await againDownload.saveAs(againFile);
    const again = readFileSync(againFile, 'utf8');
    check(`${tag}: guardar, volver a abrir y guardar: el JSON es igual`, again === saved && JSON.stringify(JSON.parse(again)) === JSON.stringify(JSON.parse(saved)), {
      bytes: saved.length,
    });

    // 3. Craig (muro en voladizo): FS al volcamiento 2,58 en la tabla de casos (el caso por omisión).
    check(`${tag}: Craig calcula`, await calculate(page, 'craig_ejemplo_6_4'), {});
    const fsVolc = await page.evaluate(() => {
      const table = [...document.querySelectorAll('table')].find((t) => t.querySelector('caption')?.textContent.startsWith('Casos del informe'));
      if (!table) return null;
      const heads = [...table.querySelectorAll('thead th')].map((th) => th.textContent.trim());
      const idx = heads.findIndex((h) => h.includes('(por omisión)'));
      const tr = [...table.querySelectorAll('tbody tr')].find((r) => (r.querySelector('td')?.textContent ?? '').includes('FS al volcamiento'));
      return { caso: heads[idx] ?? null, valor: tr ? tr.querySelectorAll('td')[idx]?.textContent.trim() ?? null : null };
    });
    // La celda puede llevar «mín.» (MB-E16 punto 13): el valor es el texto sin esa marca.
    const fsVolcValue = fsVolc?.valor?.replace(/ mín\.$/, '') ?? null;
    check(`${tag}: Craig, FS al volcamiento = 2,58 (caso por omisión)`, fsVolcValue === '2,58' && fsVolc?.caso !== null, fsVolc ?? {});
    await shot(page, `${tag}-03-craig`);
    await figures(page, `${tag}: Craig`, 1);

    // 4. S2 (muro en voladizo con sismo): el selector de caso cambia la figura del muro.
    check(`${tag}: S2 calcula`, await calculate(page, 'sintetico_s2_muro'), {});
    const leaksS2 = await codeLeaks(page);
    check(`${tag}: S2, ningún código del contrato como texto en los resultados`, leaksS2.length === 0, { codigos: leaksS2.slice(0, 5) });
    const s2Figures = await figures(page, `${tag}: S2 (voladizo y sismo)`, 2);
    await labelsClear(page, `${tag}: S2 (voladizo)`);
    // Pendiente visual de MB-E16: los símbolos con subíndice se ven como subíndice, no con guion bajo (M_W, P_Av…).
    const caseText = await page.evaluate(() => {
      const table = document.querySelector('table.wall-cases');
      return table ? { guion: /_/.test(table.textContent), subindices: table.querySelectorAll('sub').length } : null;
    });
    check(`${tag}: S2, la tabla de casos muestra M_W y P_Av con subíndice (sin guion bajo)`, caseText !== null && !caseText.guion && caseText.subindices > 0, caseText ?? {});
    const caseSelect = page.getByLabel('Caso de la figura');
    const options = await caseSelect.locator('option').evaluateAll((os) => os.map((o) => ({ value: o.value, label: o.textContent.trim() })));
    const current = await caseSelect.inputValue();
    const other = options.find((o) => o.value !== current);
    check(`${tag}: S2, el selector de caso ofrece los casos del informe`, options.length >= 2 && other !== undefined, { casos: options.map((o) => o.label) });
    if (other) {
      await caseSelect.selectOption(other.value);
      const after = await page.evaluate(() => document.querySelector('section[data-figures] svg[role="img"]')?.getAttribute('aria-label') ?? '');
      check(`${tag}: S2, el selector cambia la figura del muro`, after.includes(`Caso ${other.label}`) && !(s2Figures[0]?.label ?? '').includes(`Caso ${other.label}`), {
        caso: other.label,
      });
    }
    await page.locator('section[data-figures]').first().screenshot({ path: path.join(OUT, `${safe(tag)}-fig-voladizo.png`) });
    await page.locator('section[data-figures]').first().locator('svg[role="img"]').nth(1).screenshot({
      path: path.join(OUT, `${safe(tag)}-fig-sismo-voladizo.png`),
    });

    // S2 tiene tres casos: en cada FS, una celda «mín.» (MB-E16 punto 13); el encabezado dice «FS estáticos» y una nota
    // dice que el barrido sísmico informa empujes.
    const minimos = await page.evaluate(() => {
      const table = [...document.querySelectorAll('table')].find((t) => t.querySelector('caption')?.textContent.startsWith('Casos del informe'));
      if (!table) return null;
      return [...table.querySelectorAll('tbody tr')]
        .filter((r) => /FS/.test(r.querySelector('td')?.textContent ?? ''))
        .map((r) => [...r.querySelectorAll('td')].slice(2).filter((td) => td.textContent.includes('mín.')).length);
    });
    check(`${tag}: S2, cada FS marca un «mín.» (tres FS, una marca cada uno)`, Array.isArray(minimos) && minimos.length === 3 && minimos.every((n) => n === 1), {
      marcas: minimos,
    });
    const heading = await page.evaluate(() => [...document.querySelectorAll('h3')].some((h) => h.textContent.includes('FS estáticos')));
    const sismicNote = await page.evaluate(() => [...document.querySelectorAll('p')].some((p) => p.textContent.includes('informa empujes')));
    check(`${tag}: S2, el encabezado dice «FS estáticos» y una nota dice que el barrido sísmico informa empujes`, heading && sismicNote, {
      heading,
      sismicNote,
    });
    await page
      .locator('table')
      .filter({ has: page.locator('caption', { hasText: 'Casos del informe' }) })
      .first()
      .screenshot({ path: path.join(OUT, `${safe(tag)}-casos-minimos.png`) });

    // 5. Kramer (empuje sísmico): P_AE de la fila k_h = 0,15 = 72,34; nota de k_v (k_v = 0,075).
    check(`${tag}: Kramer calcula`, await calculate(page, 'kramer_ejemplo_11_1'), {});
    const pae = await page.evaluate(() => {
      const table = document.querySelector('table.wall-seismic');
      if (!table) return null;
      const col = [...table.querySelectorAll('thead th')].findIndex((th) => th.textContent.trim().startsWith('P_AE'));
      const tr = [...table.querySelectorAll('tbody tr')].find((r) => r.querySelector('td')?.textContent.trim() === '0,150');
      return tr && col >= 0 ? tr.querySelectorAll('td')[col]?.textContent.trim() ?? null : null;
    });
    check(`${tag}: Kramer, P_AE de la fila 0,15 = 72,34`, pae === '72,34', { valor: pae });
    // El texto de la nota con sus subíndices como <sub> (textContent: «Con kv ≠ 0», «por eso en kh = 0»).
    const note = (await page.locator('.wall-note').textContent()) ?? '';
    check(`${tag}: Kramer, con k_v ≠ 0 hay nota bajo la tabla sísmica`, note.startsWith('Con kv ≠ 0') && note.includes('Kramer (1996)') && note.includes('por eso en kh = 0'), {
      nota: note.slice(0, 40),
    });
    await figures(page, `${tag}: Kramer (empuje sísmico)`, 1);
    await page.locator('section[data-figures]').first().screenshot({ path: path.join(OUT, `${safe(tag)}-fig-sismo.png`) });

    // 6. Das (tablestaca en voladizo): ficha 5,40 y M_máx 209,6.
    check(`${tag}: Das calcula`, await calculate(page, 'das_tablestaca'), {});
    // La página muestra 5,403 y 209,58; el brief pide 5,40 (a dos decimales) y 209,6 (a uno): se compara redondeado así.
    const ficha = await valueOf(page, 'Ficha adoptada, D·(1 + incremento)', true);
    const mmax = await valueOf(page, 'Momento máximo por metro de muro');
    const round = (text, d) => (text === null ? null : Math.round(Number(text.replace(',', '.')) * 10 ** d) / 10 ** d);
    check(`${tag}: Das, ficha 5,40 y M_máx 209,6`, round(ficha, 2) === 5.4 && round(mmax, 1) === 209.6, { ficha, M_max: mmax });
    await figures(page, `${tag}: Das (tablestaca)`, 1);
    await shot(page, `${tag}-06-das`);
    await page.locator('section[data-figures]').first().screenshot({ path: path.join(OUT, `${safe(tag)}-fig-tablestaca.png`) });

    // 7. Borrador inválido, resultado desactualizado y el informe JSON (Kramer; MB-E16 puntos 8, 9 y 14).
    await draftBlocking(page, tag);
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
  // 9. negative-3-1 a 1440 × 900 (N < 0; MB-E16 puntos 1 y 10), en su propio contexto.
  await negativeFigure(browser, theme, tag);
  await negativeFigure(browser, theme, tag, CONTACTO_DOC, 'contacto-no-aviso5');
  await casesFit(browser, theme, tag);
  return { tema: theme, segundos: Math.round((Date.now() - started) / 100) / 10 };
}

/** Modo sin conexión: tras una carga en línea con el service worker activo, la página abre sin red y calcula FHWA. */
async function runOffline(browser) {
  const started = Date.now();
  const { ctx, page, errors } = await openContext(browser, 'light');
  try {
    await page.goto(WALL);
    await page.waitForSelector('#wall-kind', { timeout: 60000 });
    await page.waitForFunction(() => /Motor ogs-wall/.test(document.body.innerText), null, { timeout: 60000 });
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
    await page.waitForSelector('#wall-kind', { timeout: 60000 });
    const h1 = (await page.locator('h1').first().textContent())?.trim();
    check('sin conexión: /?herramienta=muros abre la herramienta', h1 === 'Diseño de muros', { h1 });
    const calc = await calculate(page, 'fhwa_ejemplo_1');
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

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
const timing = [];
try {
  await editorOverflow(browser);
  for (const theme of ['light', 'dark']) {
    for (const [w, h] of [[1366, 768], [1440, 900], [390, 844]]) await scrollPage(browser, theme, w, h);
  }
  timing.push({ parte: 'claro', ...(await runTheme(browser, 'light')) });
  timing.push({ parte: 'oscuro', ...(await runTheme(browser, 'dark')) });
  // Integración UX (MB-F0A): confirmación, borrador, axe por estados, en los dos temas; subtítulo, primario y atajos.
  for (const theme of ['light', 'dark']) {
    const tag = theme === 'dark' ? 'oscuro' : 'claro';
    await replaceConfirm(browser, theme, tag);
    await draftRecovery(browser, theme, tag);
    await axeStates(browser, theme, 1440);
    await axeStates(browser, theme, 390);
    await labelClearanceFigures(browser, theme, 1440);
    await labelClearanceFigures(browser, theme, 1024);
    await labelClearanceFigures(browser, theme, 390);
    for (const width of [1440, 1024]) {
      await forceArrowsInDrawing(browser, theme, width, (page) => pickFile(page, NEGATIVE_DOC), 'negative-3-1');
      await forceArrowsInDrawing(browser, theme, width, (page) => pickFile(page, CONTACTO_DOC), 'contacto-no-aviso5');
      await forceArrowsInDrawing(browser, theme, width, (page) => pickExample(page, 'craig_ejemplo_6_4'), 'craig_ejemplo_6_4');
      await forceArrowsInDrawing(browser, theme, width, (page) => pickExample(page, 'sintetico_s2_muro'), 'sintetico_s2_muro');
    }
  }
  await subtitleAndShortcuts(browser, 'light', 'claro');
  // Sin conexión: la regresión del editor (run_regression.sh) la omite con OGS_MUROS_SIN_CONEXION=0, porque necesita el
  // servidor de run.sh (el service worker del build de ese servidor). Por omisión se corre.
  if (process.env.OGS_MUROS_SIN_CONEXION !== '0') timing.push({ parte: 'sin conexión', ...(await runOffline(browser)) });
} finally {
  await browser.close();
}

const summary = { base: BASE, ok: passed, fail: failed, tiempos: timing, pasos: results };
writeFileSync(path.join(OUT, 'resumen.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(`RESUMEN OK=${passed} FAIL=${failed} tiempos=${JSON.stringify(timing)}`);
process.exit(failed === 0 ? 0 : 1);
