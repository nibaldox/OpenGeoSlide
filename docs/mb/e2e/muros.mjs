// Guion e2e de la página de muros («Diseño de muros», ?herramienta=muros), MB-WE. Chrome headless con playwright-core (la
// carpeta OGS_Q lo tiene instalado, sin dependencias del repo). Recorre los cuatro tipos en tema claro y en oscuro: abrir,
// calcular, CSV, guardar y volver a abrir, las cifras de cada tipo y las figuras a escala; y, después, el modo sin conexión.
//
// Uso (lo lanza run.sh, que construye la web y la sirve con vite preview):
//   OGS_URL=http://127.0.0.1:5195/ OUT=<carpeta> OGS_Q=<carpeta con playwright-core> node docs/mb/e2e/muros.mjs
// Variables: OGS_URL (por omisión http://127.0.0.1:5195/), OUT (por omisión $TMPDIR/mb-e2e), OGS_Q (por omisión
// $TMPDIR/mb-e2e/Q), OGS_CHROME (ejecutable de Chrome; por omisión /usr/bin/google-chrome-stable).
// Salida: una línea OK/FAIL por comprobación y un RESUMEN; `resumen.json` y capturas de cada paso en OUT. Código 0 si todo pasa.

import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = process.env.TMPDIR ?? os.tmpdir();
const Q = process.env.OGS_Q ?? path.join(TMP, 'mb-e2e', 'Q');
const { chromium } = createRequire(path.join(Q, 'x.js'))('playwright-core');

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
async function openContext(browser, theme) {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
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

/** Elige un ejemplo y pulsa «Calcular». `true` si el informe se muestra (`.wall-status`). */
async function calculate(page, file) {
  await page.selectOption('#wall-example', file);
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
  return list;
}

/**
 * Textos de la figura `index` (SVG `svg[role=img]` de la página, en orden) dentro de su viewport: ningún rótulo del gráfico
 * queda cortado por el borde del SVG (medido con getBoundingClientRect, con 0,5 px de tolerancia).
 */
async function textsInside(page, tag, index) {
  const r = await page.evaluate((i) => {
    const svg = [...document.querySelectorAll('section[data-figures] svg[role="img"]')][i];
    if (!svg) return null;
    const box = svg.getBoundingClientRect();
    const texts = [...svg.querySelectorAll('text')].map((t) => t.getBoundingClientRect());
    const out = texts.filter((t) => t.left < box.left - 0.5 || t.right > box.right + 0.5 || t.top < box.top - 0.5 || t.bottom > box.bottom + 0.5);
    return { textos: texts.length, fuera: out.length };
  }, index);
  check(`${tag}: textos del gráfico dentro de su SVG`, r !== null && r.textos > 0 && r.fuera === 0, r ?? {});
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
    await page.setInputFiles('input[type="file"]', savedFile);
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
    check(`${tag}: Craig, FS al volcamiento = 2,58 (caso por omisión)`, fsVolc?.valor === '2,58', fsVolc ?? {});
    await shot(page, `${tag}-03-craig`);
    await figures(page, `${tag}: Craig`, 1);

    // 4. S2 (muro en voladizo con sismo): el selector de caso cambia la figura del muro.
    check(`${tag}: S2 calcula`, await calculate(page, 'sintetico_s2_muro'), {});
    const s2Figures = await figures(page, `${tag}: S2 (voladizo y sismo)`, 2);
    await textsInside(page, `${tag}: S2, gráfico sísmico`, 1);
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
    await textsInside(page, `${tag}: Kramer, gráfico sísmico`, 0);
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
  } catch (error) {
    check(`${tag}: el recorrido termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 200) });
    await shot(page, `${tag}-error`).catch(() => {});
  } finally {
    check(`${tag}: sin errores de página ni de consola`, errors.length === 0, { errores: errors.slice(0, 3) });
    await ctx.close();
  }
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
  timing.push({ parte: 'claro', ...(await runTheme(browser, 'light')) });
  timing.push({ parte: 'oscuro', ...(await runTheme(browser, 'dark')) });
  timing.push({ parte: 'sin conexión', ...(await runOffline(browser)) });
} finally {
  await browser.close();
}

const summary = { base: BASE, ok: passed, fail: failed, tiempos: timing, pasos: results };
writeFileSync(path.join(OUT, 'resumen.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(`RESUMEN OK=${passed} FAIL=${failed} tiempos=${JSON.stringify(timing)}`);
process.exit(failed === 0 ? 0 : 1);
