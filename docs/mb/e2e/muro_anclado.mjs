// Guion e2e final del muro continuo anclado, formato 0.3 (MB3-E9 E-10, paso 5): el recorrido de un usuario de punta a punta, en Chrome headless contra `vite preview` de un build.
// No repite lo que prueban los guiones de las pistas (`anclado_editor`, `anclado_resultados`, `puente03`, `casos_muro`, `costura03`): los encadena como un solo uso.
//
// Recorrido (tema claro y 1440 px, salvo donde se indica):
//   1. Abrir la app (el berlinés, sin pedir el chunk de la 0.3), «Archivo ▸ Nuevo ▸ Muro ▸ Muro continuo anclado»: el chunk se pide recién ahí y mientras llega el panel dice
//      «Cargando el muro continuo anclado…» con role=status.
//   2. Escribir FHWA ej. 1 desde cero (`wall/examples/mb3e_fhwa_ejemplo_1.ogw.json`, sin cargar el archivo) en los seis pasos, con teclado y clics: el contador de faltantes baja
//      hasta 0, «Calcular» se habilita y el documento es el del ejemplo (sin `meta.notes`, que el formulario no tiene).
//   3. Un error a propósito (una fila más profunda que el muro): la incidencia trae el texto literal del motor (el de `ogs wall`), «Ir al campo» enfoca el campo y al corregirlo se va.
//   4. «Calcular», «Archivo ▸ Guardar» y Resultados contra `ogs wall` sobre el archivo guardado: p_e, T_H, T de diseño, L_f, L_b, la reacción, los momentos, los avisos; el HUD sin
//      FS global y el chip distinto de `ok`.
//   5. Lienzo: cada vista con su captura (Lienzo, HUD desplegado, perfil, presiones, Resultados, Informe).
//   6. «Cargas por anclaje (CSV)» contra `ogs wall --csv` (sin CRLF y con 1 ULP de tolerancia: U-12).
//   7. Guardar y reabrir con «Archivo ▸ Abrir» en una página nueva: el mismo JSON y los mismos resultados.
//   8. Un ejemplo diferido del selector (USS p. 116: napa y fondo): su texto se pide al elegirlo, hay Resultados y el bloque de fondo trae su FS.
//   9. Puente: «Revisar la estabilidad global…» con FHWA, «Calcular el cortante requerido» (130,47 kN/m y FS 1,30 en menos de OGS_LIMITE_S) y «Abrir el talud», que se calcula en el
//      editor de taludes (FS de los tres métodos ≥ 1,29, la tolerancia de `puente03.mjs`).
//  10. Casos: con el filtro «Muros», los seis casos de la 0.3 calculan en verde.
//  11. Axe en cada pantalla principal (serias y críticas), sin desborde horizontal, sin errores de consola, de página ni HTTP ≥ 400.
//  12. Capturas `NN-descripcion-{claro|oscuro}-{1440|390}.png` en OUT: unas 14 en claro a 1440 y 4 en oscuro a 390 (editor, Resultados, Lienzo y diálogo).
//
// Uso: OGS_URL=http://127.0.0.1:5261/ OGS_Q=<carpeta con playwright-core y axe-core> OGS_OGS=<ruta del CLI ogs> OUT=<carpeta de capturas> node docs/mb/e2e/muro_anclado.mjs
// Variables: OGS_URL (por omisión http://127.0.0.1:5195/), OGS_Q (por omisión $TMPDIR/mb-e2e/Q), OGS_OGS (CLI `ogs`, por omisión el del PATH), OGS_CHROME (por omisión
// /usr/bin/google-chrome-stable), OGS_AXE (otro axe.min.js), OUT (por omisión $TMPDIR/muro-anclado: capturas, archivos guardados y `capturas.json`), OGS_LIMITE_S (tope del
// cortante requerido, 60 s por omisión).
// Salida: una línea OK/FAIL por comprobación y `RESUMEN OK=… FAIL=…`. Código 0 si todo pasa.

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const T0 = Date.now();
const TMP = process.env.TMPDIR ?? os.tmpdir();
const Q = process.env.OGS_Q ?? path.join(TMP, 'mb-e2e', 'Q');
const requireQ = createRequire(path.join(Q, 'x.js'));
const { chromium } = requireQ('playwright-core');
const AXE = process.env.OGS_AXE ?? requireQ.resolve('axe-core/axe.min.js');
const BASE = process.env.OGS_URL ?? 'http://127.0.0.1:5195/';
const CHROME = process.env.OGS_CHROME ?? '/usr/bin/google-chrome-stable';
const OGS = process.env.OGS_OGS ?? 'ogs';
const OUT = process.env.OUT ?? path.join(TMP, 'muro-anclado');
const LIMITE_S = Number(process.env.OGS_LIMITE_S ?? 60);
const WALL = new URL('?herramienta=muros', BASE).toString();
const WORK = path.join(OUT, 'work');
mkdirSync(WORK, { recursive: true });
for (const f of readdirSync(OUT)) if (/\.png$/.test(f)) rmSync(path.join(OUT, f)); // sin capturas de una corrida anterior

const FHWA_URL = new URL('../../../apps/web/src/wall/examples/mb3e_fhwa_ejemplo_1.ogw.json', import.meta.url);
const EXAMPLE = JSON.parse(readFileSync(FHWA_URL, 'utf8'));
/** Los marcadores de los chunks diferidos: el de la 0.3 (`wall/anchored/`) y el de los textos de los ejemplos 0.3 (`examples03.ts`). */
const MARK_03 = Buffer.from('ogs-wall-anchored-0.3');
const MARK_EXAMPLES = Buffer.from('mb3e-fhwa-ejemplo-1');
const ITEM_BRIDGE = /Revisar la estabilidad global/;
/** Los seis casos de la 0.3 de «Muros» (lugar en el selector, filas de la tabla «Verificación»), como `casos_muro.mjs`. */
const CASES_03 = [
  { i: 4, titulo: /FHWA ejemplo de diseño 1 en 0\.3/, filas: 12 },
  { i: 5, titulo: /Das ejemplo 9\.5/, filas: 2 },
  { i: 6, titulo: /NYSDOT GDP-11/, filas: 2 },
  { i: 7, titulo: /Das ejemplo 10\.3/, filas: 1 },
  { i: 8, titulo: /USS p\. 116/, filas: 1 },
  { i: 9, titulo: /Caltrans ejemplo 10-2/, filas: 6 },
];

let passed = 0;
let failed = 0;
function check(name, ok, data = {}) {
  if (ok) passed += 1;
  else failed += 1;
  console.log(ok ? 'OK  ' : 'FAIL', name, JSON.stringify(data));
}

// ── El motor (CLI) ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const cliReport = (file) => JSON.parse(execFileSync(OGS, ['wall', file], { encoding: 'utf8', maxBuffer: 1 << 26 }));
const cliCsv = (file) => execFileSync(OGS, ['wall', file, '--csv'], { encoding: 'utf8', maxBuffer: 1 << 26 });
/** El mensaje con que el CLI rechaza un documento (`ogs: InvalidDocument: <ruta>: <texto>`). */
function cliError(file) {
  try {
    execFileSync(OGS, ['wall', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return null;
  } catch (e) {
    return String(e.stderr ?? '').replace(/^ogs: InvalidDocument: /, '').trim();
  }
}
/** Un número como lo escribe la página: coma decimal, signo menos tipográfico, sin «−0». */
const dec = (v, d) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : Number(v.toFixed(d)) === 0 ? (0).toFixed(d).replace('.', ',') : v.toFixed(d).replace('-', '\u2212').replace('.', ','));

/** Un valor sin el orden de las claves. */
const canon = (x) => (Array.isArray(x) ? x.map(canon) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k])])) : x);
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
function diff(a, b, at = '', out = []) {
  if (out.length > 12) return out;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], at ? `${at}.${k}` : k, out);
  } else if (JSON.stringify(a) !== JSON.stringify(b)) out.push(`${at}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
  return out;
}
/** El ejemplo como lo escribe el formulario: sin `meta.notes` (no tiene campo), sin `cohesion: 0` (va fija y no se escribe) y con el empotramiento «none» que el esqueleto trae. */
function exampleAsForm() {
  const d = JSON.parse(JSON.stringify(EXAMPLE));
  delete d.meta.notes;
  for (const s of d.ground.strata) if (s.cohesion === 0) delete s.cohesion;
  d.wall.embedment = { method: 'none' };
  return d;
}

/** Distancia en ULP entre dos doubles (para el CSV: U-12). */
function ulps(a, b) {
  const buf = new DataView(new ArrayBuffer(8));
  const key = (x) => {
    buf.setFloat64(0, x);
    const n = buf.getBigInt64(0);
    return n < 0n ? -(n & 0x7fffffffffffffffn) : n;
  };
  const d = key(a) - key(b);
  return Number(d < 0n ? -d : d);
}
/** El CSV de la página contra el del CLI: sin CRLF, mismas líneas y celdas; las numéricas, a 1 ULP. */
function compareCsv(got, want) {
  const norm = (s) => s.replace(/\r\n/g, '\n').trim().split('\n').map((l) => l.split(','));
  const a = norm(got);
  const b = norm(want);
  const out = { lineas: [a.length, b.length], distintas: [], unUlp: 0 };
  if (a.length !== b.length) return out;
  a.forEach((row, r) =>
    row.forEach((cell, c) => {
      const other = b[r]?.[c];
      if (cell === other) return;
      const x = Number(cell);
      const y = Number(other);
      if (cell !== '' && other !== '' && Number.isFinite(x) && Number.isFinite(y) && ulps(x, y) <= 1) out.unUlp += 1;
      else out.distintas.push(`${r}:${c} ${cell} ≠ ${other}`);
    }),
  );
  return out;
}

// ── Navegador ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
const errors = [];
const shots = [];
let shotNo = 0;

/** Una página en un contexto limpio, sin guía de primera visita ni service worker (los chunks se piden a la red). `requests` guarda cada JS de `assets/` con sus marcadores. */
async function open(theme = 'light', width = 1440, height = 900) {
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', colorScheme: theme, acceptDownloads: true });
  await ctx.addInitScript((t) => {
    try {
      localStorage.setItem('ogs.onboarding.v1', 'seen');
      localStorage.setItem('ogs.theme.v1', t);
    } catch {
      /* sin almacenamiento */
    }
  }, theme);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const requests = [];
  const pending = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !(m.location()?.url ?? '').endsWith('/favicon.ico') && errors.push(`console: ${m.text().slice(0, 200)}`));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`http ${r.status()}: ${new URL(r.url()).pathname}`);
    if (/\/assets\/[^?]*\.js(\?.*)?$/.test(new URL(r.url()).pathname)) {
      pending.push(
        r
          .body()
          .then((b) => requests.push({ path: new URL(r.url()).pathname, anchored: b.includes(MARK_03), examples: b.includes(MARK_EXAMPLES) }))
          .catch(() => null),
      );
    }
  });
  await page.goto(WALL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
  await page.waitForFunction(() => /Motor ogs-wall \d/.test(document.body.innerText), null, { timeout: 60000 });
  /** Con la red quieta, los JS pedidos hasta ahora (con sus marcadores). */
  const settled = async () => {
    await page.waitForLoadState('networkidle', { timeout: 60000 }).catch(() => {});
    await Promise.all(pending);
    return requests.slice();
  };
  return { ctx, page, settled };
}

/** Una captura numerada: `NN-descripcion-{claro|oscuro}-{ancho}.png`, de la ventana o de un elemento. */
async function shot(page, desc, { theme = 'light', width = 1440, target = null, full = false, scrollTo = null } = {}) {
  shotNo += 1;
  const file = path.join(OUT, `${String(shotNo).padStart(2, '0')}-${desc}-${theme === 'dark' ? 'oscuro' : 'claro'}-${width}.png`);
  if (scrollTo) await page.locator(scrollTo).first().evaluate((e) => e.scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(150);
  if (target) await target.screenshot({ path: file });
  else await page.screenshot({ path: file, fullPage: full });
  shots.push(file);
  return file;
}

// ── Auxiliares de la página ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** El id del control de una ruta (`fieldId` de `formFields.tsx`). */
const fid = (p) => `wf-${p.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
const $ = (page, p) => page.locator(`#${fid(p)}`);
/** Escribe como un usuario: un número con coma decimal, o un texto. Con `keys`, tecla por tecla. */
async function type(page, p, value, { keys = false } = {}) {
  const text = typeof value === 'number' ? String(value).replace('.', ',') : String(value);
  const el = $(page, p);
  if (!keys) return el.fill(text);
  await el.fill('');
  await el.pressSequentially(text, { delay: 8 });
}
const pick = (page, p, value) => $(page, p).selectOption(value);
const step = async (page, id) => {
  await page.locator(`#wa-tab-${id}`).click();
  await page.waitForFunction((i) => document.querySelector(`#wa-tab-${i}`)?.getAttribute('aria-selected') === 'true', id, { timeout: 5000 });
};
const view = async (page, id) => {
  await page.locator(`#wa-view-${id}`).click();
  await page.waitForSelector(`#wa-view-${id}-panel`, { state: 'visible', timeout: 10000 });
  await page.waitForTimeout(250);
};
const loaded = (page) => page.waitForFunction(() => !/Cargando el muro continuo anclado/.test(document.body.innerText) && document.querySelectorAll('#ua-side [id^="wa-tab-"]').length > 0, null, { timeout: 60000 });
const chipOf = (page) => page.locator('[data-testid="run-status"]').evaluate((e) => ({ text: (e.textContent ?? '').trim(), tone: e.getAttribute('data-tone') }));
/** El aviso de estado de arriba (`.ua-notices`, MB3-E15 E15-1): el texto de los avisos visibles. */
const noticeOf = (page) => page.locator('.ua-notices').innerText().then((t) => t.replace(/\s+/g, ' ').trim());
/** Los datos que faltan que dice el aviso del documento nuevo: «Complete los N datos…» → N; «Complete el dato…» → 1; «No falta ningún dato…» → 0; otro texto → null. */
async function noticeMissing(page) {
  const t = await noticeOf(page);
  if (/No falta ningún dato: pulse «Calcular»\./.test(t)) return 0;
  if (/Documento nuevo de tipo «Muro continuo anclado»\. Complete el dato que falta/.test(t)) return 1;
  const m = /Documento nuevo de tipo «Muro continuo anclado»\. Complete los (\d+) datos que faltan o abra un ejemplo desde «Archivo»\./.exec(t);
  return m ? Number(m[1]) : null;
}
/**
 * Pintura real del chip de estado (MB3-E16 E16-1): color del texto, fondo efectivo (los fondos con alfa se componen sobre los de sus ancestros hasta uno opaco),
 * borde y la razón de contraste WCAG entre texto y fondo. Con `theme` fuerza `data-theme` del <html> (y lo restituye) para medir claro y oscuro en una página.
 */
const chipPaint = (page, theme = null) =>
  page.locator('[data-testid="run-status"]').evaluate((chip, t) => {
    const root = document.documentElement;
    const prev = root.getAttribute('data-theme');
    if (t) root.setAttribute('data-theme', t);
    const parse = (c) => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m) return [0, 0, 0, 0];
      const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      return [r, g, b, a];
    };
    const over = (top, bottom) => {
      const a = top[3] + bottom[3] * (1 - top[3]);
      if (a === 0) return [0, 0, 0, 0];
      return [0, 1, 2].map((i) => (top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / a).concat(a);
    };
    let bg = parse(getComputedStyle(chip).backgroundColor);
    for (let el = chip.parentElement; el && bg[3] < 1; el = el.parentElement) bg = over(bg, parse(getComputedStyle(el).backgroundColor));
    if (bg[3] < 1) bg = over(bg, [255, 255, 255, 1]);
    const fg = parse(getComputedStyle(chip).color);
    const lum = ([r, g, b]) => [r, g, b].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((acc, v, i) => acc + v * [0.2126, 0.7152, 0.0722][i], 0);
    const fgc = over(fg, bg);
    const ratio = (Math.max(lum(fgc), lum(bg)) + 0.05) / (Math.min(lum(fgc), lum(bg)) + 0.05);
    const out = { tone: chip.getAttribute('data-tone'), color: fgc.slice(0, 3).map(Math.round).join(','), fondo: bg.slice(0, 3).map(Math.round).join(','), borde: getComputedStyle(chip).borderTopColor, ratio: Math.round(ratio * 100) / 100 };
    if (t) (prev === null ? root.removeAttribute('data-theme') : root.setAttribute('data-theme', prev));
    return out;
  }, theme);
const calcButton = (page) => page.getByRole('button', { name: 'Calcular', exact: true });
const calculate = async (page) => {
  await calcButton(page).click();
  await page.waitForFunction(() => /^Calculado/.test(document.querySelector('[data-testid="run-status"]')?.textContent ?? ''), null, { timeout: 60000 });
};
/** Lo que falta: del chip («Faltan N datos», «Falta 1 dato» o 0 con «Listo para calcular»). */
async function missing(page) {
  const t = (await chipOf(page)).text;
  const m = /^Faltan (\d+) datos/.exec(t);
  if (m) return Number(m[1]);
  if (/^Falta 1 dato/.test(t)) return 1;
  return /^Listo para calcular/.test(t) ? 0 : null;
}
const stepSummary = (page, id) => page.evaluate((i) => document.querySelector(`#wa-tab-${i}`)?.closest('.ua-step-row')?.querySelector('.ua-step-sub')?.textContent?.trim() ?? '', id);
const docJson = async (page) => {
  await page.waitForTimeout(250);
  return page.evaluate(() => JSON.parse(document.querySelector('#wall-json-text')?.value ?? 'null'));
};
const sidePanel = (page) => page.locator('#ua-side [role="tabpanel"]');
const archivo = (page) => page.getByRole('button', { name: 'Archivo', exact: true }).click();
/** «Archivo ▸ Guardar»: el archivo que baja, guardado en `WORK`. */
async function save(page, name) {
  await archivo(page);
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: 'Guardar', exact: true }).click()]);
  const file = path.join(WORK, name);
  await download.saveAs(file);
  return { file, suggested: download.suggestedFilename() };
}
/** «Archivo ▸ Abrir» con el selector de archivos del navegador. */
async function openFile(page, file) {
  await archivo(page);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 10000 }), page.getByRole('button', { name: 'Abrir', exact: true }).click()]);
  await chooser.setFiles(file);
  await page.waitForFunction(() => /Documento abierto/.test(document.body.innerText), null, { timeout: 60000 });
  await loaded(page);
}
async function newAnchored(page) {
  await archivo(page);
  await page.getByRole('button', { name: 'Muro', exact: true }).click();
  await page.getByRole('group', { name: 'Tipo de muro' }).getByRole('button', { name: 'Muro continuo anclado' }).click();
}
/** Las filas de una tabla de Resultados: el texto de cada celda (`th` y `td`). */
const tableRows = (page, id) =>
  page.evaluate(
    (tid) => [...document.querySelectorAll(`[data-testid="wa03-table-${tid}"] tbody tr`)].map((tr) => [...tr.children].map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim())),
    id,
  );
const rowOf = (rows, label) => rows.find((r) => r[0].startsWith(label));

async function axeSerious(page) {
  if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ content: readFileSync(AXE, 'utf8') });
  return page.evaluate(async () => {
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] });
    return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id} (${v.impact}, ${v.nodes.length}): ${v.nodes[0]?.target?.join(' ')}`);
  });
}
/** Axe y el desborde horizontal de la pantalla actual. */
async function screenOk(page, label, tag = '1440') {
  const bad = await axeSerious(page);
  check(`${label}: axe sin violaciones serias ni críticas`, bad.length === 0, { violaciones: bad.slice(0, 4) });
  const o = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  check(`${label}: sin desborde horizontal a ${tag} px`, o.scroll <= o.client + 1, o);
}

// ── Bloque del puente (como `puente03.mjs`) ────────────────────────────────────────────────────────────────────────────────────────────────
const TID = (page, id) => page.locator(`[data-testid="${id}"]`);
const PROGRESO = /^evaluación \d+ · fase [12]\/2 · F = \d+(,\d+)? kN\/m · FS = \d,\d\d$/;
const num = (s) => Number(String(s).replace(',', '.').replace(/[^\d.]/g, ''));
async function openBridge(page) {
  await archivo(page);
  await page.getByRole('button', { name: ITEM_BRIDGE }).click();
  await TID(page, 'bridge-dialog-03').waitFor({ state: 'visible', timeout: 30000 });
  await page.waitForTimeout(150);
}
/** «Calcular el cortante requerido»: espera el resultado y devuelve su tabla, el tiempo de reloj y las muestras del progreso. */
async function requiredShear(page, limitMs = 240000) {
  const t0 = Date.now();
  await TID(page, 'bridge03-calculate').click();
  const samples = [];
  let last = '';
  while (Date.now() - t0 < limitMs) {
    const text = ((await TID(page, 'bridge03-status').textContent()) ?? '').trim();
    if (text !== last) {
      last = text;
      samples.push(text);
    }
    if ((await TID(page, 'bridge03-result').count()) > 0 || (await TID(page, 'bridge03-error').count()) > 0) break;
    await page.waitForTimeout(100);
  }
  const done = (await TID(page, 'bridge03-result').count()) > 0;
  const rows = done ? await TID(page, 'bridge03-result').evaluate((el) => Object.fromEntries([...el.querySelectorAll('dl > div')].map((d) => [d.querySelector('dt').textContent.trim(), d.querySelector('dd').textContent.trim()]))) : null;
  return { seconds: (Date.now() - t0) / 1000, samples, done, rows, kind: done ? await TID(page, 'bridge03-result').getAttribute('data-kind') : null };
}

// ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
const state = {};
try {
  // ── 0. MB3-E17 E17-5: el chunk de la 0.3 falla (`route.abort('failed')`): el chip deja de decir «Cargando» ──────────────────────────────────────────────────
  {
    const { ctx, page, settled } = await open('light', 1440, 900);
    try {
      await settled();
      await page.route(/\/assets\/[^?]*\.js(\?.*)?$/, async (route) => {
        const res = await route.fetch();
        const body = await res.body();
        if (body.includes(MARK_03)) return route.abort('failed');
        return route.fulfill({ response: res, body });
      });
      const errorsBefore = errors.length;
      await newAnchored(page);
      await page.waitForFunction(() => /No se pudo cargar el muro anclado/.test(document.querySelector('[data-testid=\"run-status\"]')?.textContent ?? ''), null, { timeout: 20000 });
      await page.waitForTimeout(500);
      const failedChip = await chipOf(page);
      const failedTitle = await page.locator('[data-testid=\"run-status\"]').getAttribute('title');
      check('0. con el chunk de la 0.3 caído el chip dice «No se pudo cargar el muro anclado» (nok), con su título, y ya no «Cargando»', failedChip.text === 'No se pudo cargar el muro anclado' && failedChip.tone === 'nok' && failedTitle === 'Recargue la página para volver a intentarlo', { chip: failedChip, title: failedTitle });
      check('0. con el chunk caído «Calcular» queda deshabilitado', await calcButton(page).isDisabled(), {});
      // MB3-E18-3: el panel «Modelo» deja de decir «Cargando el muro continuo anclado…» y dice lo mismo que el chip (role=status).
      const panelTexts = await page.evaluate(() => [...document.querySelectorAll('#ua-side [role="status"]')].map((e) => e.textContent.trim()));
      check('0. con el chunk caído el panel «Modelo» dice «No se pudo cargar el muro anclado» (role=status) y ya no «Cargando el muro continuo anclado…»', panelTexts.includes('No se pudo cargar el muro anclado') && !panelTexts.some((t) => /Cargando/.test(t)), { panelTexts });
      check('0. con el chunk caído el panel «Modelo» no trae los pasos ni el formulario', (await page.locator('#ua-side [id^="wa-tab-"]').count()) === 0, {});
      const failedNotice = await noticeOf(page);
      check('0. con el chunk caído el aviso «No se pudo cargar el muro continuo anclado: …» se conserva', /No se pudo cargar el muro continuo anclado: /.test(failedNotice), { aviso: failedNotice.slice(0, 160) });
      const paint = await chipPaint(page);
      check('0. el chip de fallo se pinta como nok (distinto del neutral) con contraste ≥ 4,5:1', paint.tone === 'nok' && paint.ratio >= 4.5, paint);
      await shot(page, 'carga-fallida');
      // MB3-E19-1 (R2-H5): el reintento. Tras el fallo se abre un berlinés y se vuelve a un documento 0.3 con el chunk ya sano pero lento (3 s): mientras carga, el chip y el panel
      // dicen «Cargando…» y nunca arrastran el «No se pudo cargar» del intento anterior; llegado el módulo, aparecen los pasos.
      await page.unroute(/\/assets\/[^?]*\.js(\?.*)?$/);
      await page.setInputFiles('[data-testid="file-open"]', fileURLToPath(new URL('../../../apps/web/src/wall/examples/fhwa_ejemplo_1.ogw.json', import.meta.url)));
      // el documento nuevo y fallido cuenta como con cambios: se descartan
      await page.getByRole('button', { name: 'Descartar cambios', exact: true }).click({ timeout: 5000 }).catch(() => {});
      await page.waitForFunction(() => !/No se pudo cargar el muro anclado/.test(document.querySelector('[data-testid="run-status"]')?.textContent ?? ''), null, { timeout: 20000 });
      await page.waitForFunction(() => /Documento abierto: fhwa_ejemplo_1/.test(document.body.innerText), null, { timeout: 20000 });
      await page.route(/\/assets\/[^?]*\.js(\?.*)?$/, async (route) => {
        const res = await route.fetch();
        const body = await res.body();
        if (body.includes(MARK_03)) await new Promise((r) => setTimeout(r, 3000));
        return route.fulfill({ response: res, body });
      });
      const vistos = [];
      const paneles = new Set();
      await page.setInputFiles('[data-testid="file-open"]', fileURLToPath(FHWA_URL));
      for (const t0 = Date.now(); Date.now() - t0 < 15000; ) {
        // si la confirmación de cambios sin guardar aparece (carrera con la apertura anterior), se descarta sin esperar
        if ((await page.getByRole('button', { name: 'Descartar cambios', exact: true }).count()) > 0) await page.getByRole('button', { name: 'Descartar cambios', exact: true }).click({ timeout: 1000 }).catch(() => {});
        const t = (await chipOf(page)).text;
        if (vistos[vistos.length - 1] !== t) vistos.push(t);
        for (const t2 of await page.evaluate(() => [...document.querySelectorAll('#ua-side [role="status"]')].map((e) => e.textContent.trim()))) paneles.add(t2);
        if ((await page.locator('#ua-side [id^="wa-tab-"]').count()) > 0) break;
        await page.waitForTimeout(100);
      }
      check('0. reintento: mientras el chunk vuelve a cargar, el chip dice «Cargando el muro anclado…» y no arrastra «No se pudo cargar»', vistos.includes('Cargando el muro anclado…') && !vistos.includes('No se pudo cargar el muro anclado'), { vistos });
      check('0. reintento: mientras el chunk vuelve a cargar, el panel «Modelo» dice «Cargando el muro continuo anclado…» y no el fallo', paneles.has('Cargando el muro continuo anclado…') && ![...paneles].some((t) => /No se pudo cargar/.test(t)), { paneles: [...paneles] });
      check('0. reintento: llegado el módulo aparecen los pasos y el chip no es el fallo', (await page.locator('#ua-side [id^="wa-tab-"]').count()) > 0 && !/No se pudo cargar|Cargando/.test((await chipOf(page)).text), { chip: (await chipOf(page)).text });
      await page.unroute(/\/assets\/[^?]*\.js(\?.*)?$/);
      // Lo único que la consola dice de la petición abortada a propósito es «Failed to load resource: net::ERR_FAILED»: se saca de `errors` (el chequeo 11 vigila el resto del recorrido), y nada más.
      const induced = errors.splice(errorsBefore);
      check('0. de la petición abortada solo queda «Failed to load resource: net::ERR_FAILED» en la consola (sin errores de página)', induced.length >= 1 && induced.every((e) => e === 'console: Failed to load resource: net::ERR_FAILED'), { induced });
    } finally {
      await ctx.close();
    }
  }

  // ── 1 a 6. Una página, de «Nuevo» a los resultados ───────────────────────────────────────────────────────────────────────────────────
  {
    const { ctx, page, settled } = await open('light', 1440, 900);
    try {
      // 1. Abrir: el berlinés por omisión, sin el chunk de la 0.3; «Nuevo» lo pide y el panel dice que carga.
      const first = await settled();
      check('1. la app abre el berlinés y no pide el chunk de la 0.3 ni el texto de los ejemplos 0.3', !first.some((r) => r.anchored || r.examples), { pedidos: first.length });
      let release = () => {};
      const gate = new Promise((r) => (release = r));
      await page.route(/\/assets\/[^?]*\.js(\?.*)?$/, async (route) => {
        const res = await route.fetch();
        const body = await res.body();
        if (body.includes(MARK_03)) await gate;
        return route.fulfill({ response: res, body });
      });
      await newAnchored(page);
      await page.waitForFunction(() => [...document.querySelectorAll('#ua-side [role="status"]')].some((e) => /Cargando el muro continuo anclado/.test(e.textContent ?? '')), null, { timeout: 10000 });
      const wait = await page.evaluate(() => [...document.querySelectorAll('#ua-side [role="status"]')].map((e) => e.textContent.trim()).find((t) => /Cargando el muro continuo anclado/.test(t)));
      check('1. mientras llega el chunk, el panel «Modelo» dice «Cargando el muro continuo anclado…» con role=status', wait === 'Cargando el muro continuo anclado…', { wait });
      // MB3-E16 E16-2: con el chunk retenido, el chip dice que carga (accent, con su título) y «Calcular» está deshabilitado; nunca «Listo para calcular» ni «Faltan N datos».
      const vistos = new Set();
      for (let i = 0; i < 8; i += 1) {
        vistos.add((await chipOf(page)).text);
        await page.waitForTimeout(100);
      }
      const loadingChip = await chipOf(page);
      const loadingTitle = await page.locator('[data-testid="run-status"]').getAttribute('title');
      check('1. con el chunk retenido el chip dice «Cargando el muro anclado…» (accent), con su título, y nunca «Listo para calcular» ni «Faltan N datos»', loadingChip.text === 'Cargando el muro anclado…' && loadingChip.tone === 'accent' && loadingTitle === 'Se está cargando el editor del muro continuo anclado' && [...vistos].every((t) => t === 'Cargando el muro anclado…'), { chip: loadingChip, title: loadingTitle, vistos: [...vistos] });
      check('1. con el chunk retenido «Calcular» está deshabilitado', await calcButton(page).isDisabled(), {});
      release();
      await loaded(page);
      check('1. llegado el módulo el chip deja de decir «Cargando» y «Calcular» se habilita', !/Cargando/.test((await chipOf(page)).text) && (await calcButton(page).isEnabled()), { chip: (await chipOf(page)).text });
      const afterNew = await settled();
      check('1. el chunk de la 0.3 se pidió al elegir «Muro continuo anclado» (una vez) y no el texto de los ejemplos', afterNew.filter((r) => r.anchored).length === 1 && !afterNew.some((r) => r.examples), { pedidos: afterNew.filter((r) => r.anchored || r.examples) });
      await page.unroute(/\/assets\/[^?]*\.js(\?.*)?$/);
      const stepNames = await page.evaluate(() => [...document.querySelectorAll('#ua-side [id^="wa-tab-"] .ua-step-title')].map((t) => t.textContent.trim()));
      check('1. los seis pasos: Muro · Suelo · Agua y sobrecarga · Anclajes · Sección · Fondo', JSON.stringify(stepNames) === JSON.stringify(['Muro', 'Suelo', 'Agua y sobrecarga', 'Anclajes', 'Sección', 'Fondo']), { stepNames });
      const counts = [await missing(page)];
      const notices = [await noticeMissing(page)];
      await calcButton(page).click();
      await page.waitForTimeout(400);
      check('1. el documento nuevo dice «Faltan 14 datos» y «Calcular» no calcula: avisa de lo que falta', counts[0] === 14 && (await chipOf(page)).text === 'Faltan 14 datos' && /Faltan 14 datos/.test(await page.locator('[data-testid="wall-canvas"], main').first().innerText()), { chip: (await chipOf(page)).text });

      // 2. FHWA ej. 1 desde cero, paso a paso.
      await type(page, 'meta.id', EXAMPLE.meta.id, { keys: true });
      await type(page, 'meta.title', EXAMPLE.meta.title, { keys: true });
      await pick(page, 'wall.construction', EXAMPLE.wall.construction);
      await type(page, 'wall.height', EXAMPLE.wall.height, { keys: true });
      counts.push(await missing(page));
      notices.push(await noticeMissing(page));
      await shot(page, 'editor-muro');
      check('2. Muro: el contador baja de 14 a 12 y el paso lo dice «Tablestaca · H 10 m»', counts[1] === 12 && /^Tablestaca · H 10 m/.test(await stepSummary(page, 'muro')), { cuenta: counts[1], resumen: await stepSummary(page, 'muro') });

      await step(page, 'suelo');
      const s0 = EXAMPLE.ground.strata[0];
      await type(page, 'ground.strata[0].name', s0.name, { keys: true });
      await type(page, 'ground.strata[0].unit_weight', s0.unit_weight);
      await type(page, 'ground.strata[0].friction_angle', s0.friction_angle);
      counts.push(await missing(page));
      notices.push(await noticeMissing(page));
      await shot(page, 'editor-suelo');
      check('2. Suelo: el contador baja a 10', counts[2] === 10, { cuenta: counts[2] });

      await step(page, 'agua');
      await pick(page, 'ground.surcharge', 'uniform');
      await type(page, 'ground.surcharge.pressure', EXAMPLE.ground.surcharge.pressure);
      await pick(page, 'ground.surcharge.coefficient', EXAMPLE.ground.surcharge.coefficient);
      counts.push(await missing(page));
      notices.push(await noticeMissing(page));
      await shot(page, 'editor-agua-y-sobrecarga');
      check('2. Agua y sobrecarga: sin napa y con q = 11 kPa (K_A); el contador sigue en 10', counts[3] === 10 && /q 11 kPa/.test(await stepSummary(page, 'agua')), { cuenta: counts[3], resumen: await stepSummary(page, 'agua') });

      await step(page, 'anclajes');
      const A = EXAMPLE.anchors;
      await type(page, 'anchors.inclination', A.inclination);
      await type(page, 'anchors.spacing', A.spacing);
      await type(page, 'anchors.min_cover', A.min_cover);
      await pick(page, 'anchors.tendon.type', A.tendon.type);
      await type(page, 'anchors.tendon.strand_smts', A.tendon.strand_smts);
      await type(page, 'anchors.bond.ultimate_transfer', A.bond.ultimate_transfer);
      await type(page, 'anchors.bond.factor_of_safety', A.bond.factor_of_safety);
      await type(page, 'anchors.bond.min_length', A.bond.min_length);
      await type(page, 'anchors.bond.max_length', A.bond.max_length);
      await type(page, 'anchors.bond.length_step', A.bond.length_step);
      await type(page, 'anchors.unbonded.min_length', A.unbonded.min_length);
      await pick(page, 'anchors.unbonded.margin', 'number');
      await pick(page, 'anchors.unbonded.margin-mode', A.unbonded.margin);
      await type(page, 'anchors.rows[0].depth', A.rows[0].depth);
      await page.getByRole('button', { name: 'Agregar una fila', exact: true }).click();
      await type(page, 'anchors.rows[1].depth', A.rows[1].depth);
      counts.push(await missing(page));
      notices.push(await noticeMissing(page));
      await shot(page, 'editor-anclajes');
      check('2. Anclajes: el contador baja a 0 y el paso dice «2 filas · θ 15°»', counts[4] === 0 && /^2 filas · θ 15°/.test(await stepSummary(page, 'anclajes')), { cuenta: counts[4], resumen: await stepSummary(page, 'anclajes') });

      await step(page, 'seccion');
      await shot(page, 'editor-seccion-opcional');
      await step(page, 'fondo');
      await shot(page, 'editor-fondo-opcional');
      check('2. Sección y Fondo son opcionales: «Sin sección» y «Sin revisión de fondo»', (await stepSummary(page, 'seccion')) === 'Sin sección' && (await stepSummary(page, 'fondo')) === 'Sin revisión de fondo', {});
      state.counts = counts;
      check('2. el aviso del documento nuevo sigue al contador (14, 12, 10, 10, 0) y con 0 dice «No falta ningún dato: pulse «Calcular».» (MB3-E15 E15-1)', JSON.stringify(notices) === JSON.stringify(counts), { aviso: notices, contador: counts, texto: (await noticeOf(page)).slice(0, 120) });
      check('2. el contador de faltantes bajó de 14 a 0 (14, 12, 10, 10, 0) y «Calcular» se habilita', JSON.stringify(counts) === JSON.stringify([14, 12, 10, 10, 0]) && (await calcButton(page).isEnabled()) && (await chipOf(page)).text === 'Listo para calcular', { counts, chip: (await chipOf(page)).text });
      // MB3-E16 E16-1: la pintura del chip neutro («Listo para calcular»), en claro y oscuro, para compararla con la del chip `nok` en el punto 3.
      const neutralPaint = { light: await chipPaint(page), dark: await chipPaint(page, 'dark') };
      const typed = await docJson(page);
      const wanted = exampleAsForm();
      check('2. el documento tecleado es el de FHWA ej. 1 (sin las notas, que el formulario no tiene)', same(typed, wanted), { diferencias: diff(canon(typed), canon(wanted)) });
      for (const id of ['muro', 'suelo', 'agua', 'anclajes']) {
        const sub = await stepSummary(page, id);
        if (/Falt/.test(sub)) check(`2. el paso ${id} ya no dice que falten datos`, false, { sub });
      }

      // 3. Un error a propósito: la fila 2 más profunda que el muro.
      await step(page, 'anclajes');
      await type(page, 'anchors.rows[1].depth', 12);
      const bad = JSON.parse(JSON.stringify(typed));
      bad.anchors.rows[1].depth = 12;
      const badFile = path.join(WORK, 'fhwa-fila-profunda.ogw.json');
      writeFileSync(badFile, JSON.stringify(bad));
      const engineMessage = cliError(badFile);
      await page.waitForSelector('.wall-error button.wall-path-link', { timeout: 5000 });
      const incidence = await page.evaluate(() => [...document.querySelectorAll('.wall-error')].map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim()).join(' | '));
      check('3. la incidencia trae el texto literal del motor («anchors.rows[1].depth: debe ser menor que wall.height»)', engineMessage === 'anchors.rows[1].depth: debe ser menor que wall.height' && incidence.includes(engineMessage.replace('anchors.rows[1].depth: ', '')), { motor: engineMessage, pagina: incidence.slice(0, 300) });
      const link = page.getByRole('button', { name: 'Ir al campo anchors.rows[1].depth', exact: true });
      check('3. la incidencia ofrece «Ir al campo anchors.rows[1].depth» y el paso queda en error', (await link.count()) > 0 && (await page.evaluate(() => document.querySelector('#wa-tab-anclajes')?.closest('.ua-step-row')?.querySelector('.ua-badge')?.getAttribute('data-status'))) === 'error', {});
      check('3. con la incidencia, «Calcular» no corre: el chip no dice «Calculado»', !/^Calculado/.test((await chipOf(page)).text), { chip: (await chipOf(page)).text });
      await step(page, 'muro');
      await step(page, 'anclajes');
      await link.click();
      await page.waitForTimeout(150);
      const focus = await page.evaluate(() => document.activeElement?.id ?? '');
      check('3. «Ir al campo» enfoca la profundidad de la fila 2', focus === fid('anchors.rows[1].depth'), { foco: focus });
      await shot(page, 'error-ir-al-campo');
      await screenOk(page, '3. Anclajes con la incidencia');
      const banner = await noticeOf(page);
      check('3. con el documento completo el aviso de arriba ya no dice «Complete los N datos que faltan» (dice «No falta ningún dato: pulse «Calcular».») (MB3-E15 E15-1)', !/Complete (los \d+ datos|el dato) que falta/.test(banner) && banner.includes('No falta ningún dato: pulse «Calcular».'), { aviso: banner.slice(0, 110) });
      const chipBefore = await chipOf(page);
      const chipTitle = await page.locator('[data-testid="run-status"]').getAttribute('title');
      check('3. con una incidencia de validación local el chip dice «1 incidencia» (nok), con la ruta en el título (MB3-E15 E15-3, MB3-E16 E16-1)', chipBefore.text === '1 incidencia' && chipBefore.tone === 'nok' && (chipTitle ?? '').includes('anchors.rows[1].depth'), { chip: chipBefore, title: chipTitle });
      // MB3-E16 E16-1: el tono `nok` se ve distinto del neutro y se lee (≥ 4,5:1) en claro y en oscuro.
      for (const [nombre, tema] of [['claro', null], ['oscuro', 'dark']]) {
        const nok = await chipPaint(page, tema);
        const neutro = neutralPaint[tema ?? 'light'];
        check(`3. [${nombre}] el chip «1 incidencia» (nok) se distingue de «Listo para calcular» (neutral) en color, fondo o borde`, nok.tone === 'nok' && neutro.tone === 'neutral' && (nok.color !== neutro.color || nok.fondo !== neutro.fondo || nok.borde !== neutro.borde), { nok, neutro });
        check(`3. [${nombre}] el contraste del chip nok es ≥ 4,5:1 (${nok.ratio}:1)`, nok.ratio >= 4.5, nok);
      }
      // El motor rechaza el documento: su texto literal en el Lienzo, con «Ir al campo» que vuelve al campo desde otro paso.
      await calcButton(page).click();
      await page.waitForFunction(() => document.querySelector('[data-testid="run-status"]')?.textContent?.trim() === 'Error de cálculo', null, { timeout: 30000 });
      const engineText = await page.locator('[data-testid="rs-engine-error"]').innerText();
      check('3. «Calcular» con el error: el chip dice «Error de cálculo» y el Lienzo trae el texto literal del motor', engineText.replace(/\s+/g, ' ').trim() === engineMessage, { motor: engineMessage, pagina: engineText.slice(0, 200) });
      await step(page, 'muro');
      await page.locator('[data-testid="rs-engine-error"] button.wall-path-link').click();
      await page.waitForTimeout(200);
      check('3. «Ir al campo» del error del motor vuelve al paso Anclajes y enfoca el campo', (await page.evaluate(() => document.activeElement?.id ?? '')) === fid('anchors.rows[1].depth') && (await page.locator('#wa-tab-anclajes').getAttribute('aria-selected')) === 'true', { foco: await page.evaluate(() => document.activeElement?.id ?? '') });
      await type(page, 'anchors.rows[1].depth', EXAMPLE.anchors.rows[1].depth);
      await page.waitForTimeout(250);
      check('3. al corregirlo la incidencia desaparece del paso', (await page.locator('.wall-error button.wall-path-link').count()) === 0 && (await page.evaluate(() => document.querySelector('#wa-tab-anclajes')?.closest('.ua-step-row')?.querySelector('.ua-badge')?.getAttribute('data-status'))) !== 'error', {});
      const staleChip = await chipOf(page);
      const staleTitle = await page.locator('[data-testid="run-status"]').getAttribute('title');
      check('3. corregido el dato, el chip dice «Resultados desactualizados» (warn), con el título del error de una versión anterior (MB3-E15 E15-2)', staleChip.text === 'Resultados desactualizados' && staleChip.tone === 'warn' && staleTitle === 'El error es de una versión anterior: pulse «Calcular»', { chip: staleChip, title: staleTitle });
      const staleEngine = await page.locator('[data-testid="rs-engine-error"]').count();
      const staleNote = (await page.locator('[data-testid="rs-error-stale"]').allInnerTexts()).join(' ');
      check('3. el Lienzo marca el error del motor como de una versión anterior (MB3-E15 E15-2)', staleEngine === 1 && /versión anterior/.test(staleNote), { errorDelMotor: staleEngine, nota: staleNote });
      await view(page, 'results');
      const staleResults = (await page.locator('[data-testid="wall-error-stale"]').allInnerTexts()).join(' ');
      check('3. los Resultados marcan el error como de una versión anterior (MB3-E15 E15-2)', (await page.locator('[data-testid="wall-error"]').count()) === 1 && /versión anterior/.test(staleResults), { nota: staleResults });
      await view(page, 'canvas');
      check('3. el documento corregido vuelve a ser el de FHWA ej. 1', same(await docJson(page), wanted), {});
      for (const id of ['muro', 'suelo', 'agua', 'anclajes', 'seccion', 'fondo']) {
        await step(page, id);
        if (id === 'anclajes' || id === 'muro') await screenOk(page, `2. editor, paso ${id}`);
        else {
          const v = await axeSerious(page);
          check(`2. editor, paso ${id}: axe sin violaciones serias ni críticas`, v.length === 0, { v: v.slice(0, 3) });
        }
      }

      // 4. Calcular, guardar y Resultados contra el CLI.
      await calculate(page);
      const saved = await save(page, 'fhwa-tecleado.ogw.json');
      check('4. «Archivo ▸ Guardar» baja <id>.ogw.json y es el documento del editor', saved.suggested === `${EXAMPLE.meta.id}.ogw.json` && same(JSON.parse(readFileSync(saved.file, 'utf8')), wanted), { archivo: saved.suggested });
      state.saved = saved.file;
      const R = cliReport(saved.file);
      const chip = await chipOf(page);
      check('4. el chip dice «Calculado…» y su tono no es `ok` (no hay FS global)', /^Calculado/.test(chip.text) && chip.tone !== 'ok' && !/FS\s*=?\s*\d/.test(chip.text), chip);
      await view(page, 'results');
      await shot(page, 'resultados');
      const fmt = (v, d) => dec(v, d);
      const pv = await tableRows(page, 'pressure-values');
      const loadsT = await tableRows(page, 'loads');
      const rowsT = await tableRows(page, 'rows');
      const sup = await tableRows(page, 'beam-supports');
      const mom = await tableRows(page, 'beam-moments');
      check(`4. p_e = ${fmt(R.pressure.pe, 1)} kPa y p_s = ${fmt(R.pressure.ps, 1)} kPa`, rowOf(pv, 'Presión máxima de la tierra')?.[1] === fmt(R.pressure.pe, 1) && rowOf(pv, 'Presión de la sobrecarga')?.[1] === fmt(R.pressure.ps, 1), { pv: pv.slice(5, 7) });
      check(
        `4. T_H por fila (${R.loads.tributary.anchors.map((v) => fmt(v, 1)).join(' y ')} kN/m) y el contraste de rótula`,
        R.loads.tributary.anchors.every((v, i) => loadsT[i]?.[2] === fmt(v, 1) && loadsT[i]?.[3] === fmt(R.loads.hinge.anchors[i], 1)) && rowOf(loadsT, 'Sello')?.[2] === fmt(R.loads.tributary.seal, 1),
        { loadsT },
      );
      check(`4. T de diseño por fila (${R.rows.map((r) => fmt(r.design_load, 1)).join(' y ')} kN)`, R.rows.every((r, i) => rowsT[i]?.[4] === fmt(r.design_load, 1)), { filas: rowsT.map((r) => r[4]) });
      check(`4. L_f por fila (${R.rows.map((r) => fmt(r.unbonded_length, 2)).join(' y ')} m)`, R.rows.every((r, i) => rowsT[i]?.[7] === fmt(r.unbonded_length, 2)), { filas: rowsT.map((r) => r[7]) });
      check(`4. L_b por fila (${R.rows.map((r) => fmt(r.bond_length, 2)).join(' y ')} m) y el largo total`, R.rows.every((r, i) => rowsT[i]?.[11] === fmt(r.bond_length, 2) && rowsT[i]?.[12] === fmt(r.anchor_length, 2)), { filas: rowsT.map((r) => [r[11], r[12]]) });
      check(`4. las filas son factibles (${R.rows.map((r) => r.feasible).join(', ')}) y la tabla lo dice «Factible»`, R.rows.every((r, i) => r.feasible && rowsT[i]?.[15] === 'Factible'), { estados: rowsT.map((r) => r[15]) });
      check(`4. las reacciones de la viga (${R.wall.beam.reactions.map((v) => fmt(v, 1)).join('; ')} kN/m)`, R.wall.beam.reactions.every((v, i) => sup[i]?.[2] === fmt(v, 1)), { sup });
      check(
        `4. los momentos: máximo ${fmt(R.wall.beam.m_max, 1)}, del voladizo ${fmt(R.wall.moments.m1_cantilever, 1)}, pl²/10 ${fmt(R.wall.moments.pl2_10_envelope, 1)} y de diseño ${fmt(R.wall.m_design, 1)} kN·m/m`,
        rowOf(mom, 'Momento máximo de la viga')?.[1] === fmt(R.wall.beam.m_max, 1) &&
          rowOf(mom, 'Momento del voladizo')?.[1] === fmt(R.wall.moments.m1_cantilever, 1) &&
          rowOf(mom, 'Envolvente pl²/10')?.[1] === fmt(R.wall.moments.pl2_10_envelope, 1) &&
          rowOf(mom, 'Momento de diseño')?.[1] === fmt(R.wall.m_design, 1) &&
          rowOf(mom, 'Suma de reacciones')?.[1] === fmt(R.wall.beam.sum_reactions, 1),
        { mom: mom.slice(0, 7) },
      );
      const warningsText = await page.locator('[data-testid="wall-results"] .wall-warnings li').allTextContents();
      check(`4. los ${R.warnings.length} avisos del motor llevan su mensaje literal`, warningsText.length === R.warnings.length && R.warnings.every((w, i) => (warningsText[i] ?? '').includes(w.message)), { avisos: warningsText.length });
      await screenOk(page, '4. Resultados');

      // 5. Lienzo: cada vista con su captura.
      await view(page, 'canvas');
      await page.waitForSelector('[data-testid="wall-canvas"] svg[role="img"]', { timeout: 10000 });
      const hudPill = page.locator('[data-testid="wall-hud-pill"]');
      const hudText = await hudPill.evaluate((e) => (e.querySelector('.wall-hud-pill-text')?.textContent ?? '').replace(/\s+/g, ' ').trim());
      const hudWanted = `2 filas · T máx = ${fmt(Math.max(...R.loads.tributary.anchors), 1)} kN/m · M diseño = ${fmt(R.wall.m_design, 1)} kN·m/m`;
      check(`5. el HUD dice «${hudWanted}» y no inventa un FS global`, hudText === hudWanted && !/FS/.test(hudText), { hud: hudText });
      await shot(page, 'lienzo');
      const figures = page.locator('[data-testid="wall-canvas"] svg[role="img"]');
      const names = await figures.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''));
      check('5. el Lienzo tiene dos figuras con role=img y nombre accesible (el perfil y las presiones)', names.length === 2 && names.every((n) => n.length > 5), { nombres: names });
      await shot(page, 'lienzo-perfil', { target: page.locator('[data-testid="wall-fig-slot"]').nth(0) });
      await shot(page, 'lienzo-presiones', { target: page.locator('[data-testid="wall-fig-slot"]').nth(1) });
      await hudPill.click();
      const hudBody = await page.locator('[data-testid="result-summary"]').innerText();
      check('5. el HUD desplegado no tiene «FS» ni «FS mín.» (no hay fondo ni FS global)', !/\bFS\b/.test(hudBody) && /Ver tabla de resultados/.test(hudBody), { hud: hudBody.slice(0, 200) });
      await shot(page, 'lienzo-hud-desplegado');
      await screenOk(page, '5. Lienzo con el HUD desplegado');
      await hudPill.click();

      // 6. Informe y CSV.
      await view(page, 'report');
      await shot(page, 'informe');
      const [csvDownload] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByRole('button', { name: 'Cargas por anclaje (CSV)' }).first().click()]);
      const csvFile = path.join(WORK, 'cargas-pagina.csv');
      await csvDownload.saveAs(csvFile);
      const cmp = compareCsv(readFileSync(csvFile, 'utf8'), cliCsv(saved.file));
      check(`6. «Cargas por anclaje (CSV)» baja ${EXAMPLE.meta.id}-cargas.csv y es el de \`ogs wall --csv\` (sin CRLF y con 1 ULP: U-12)`, csvDownload.suggestedFilename() === `${EXAMPLE.meta.id}-cargas.csv` && cmp.distintas.length === 0 && cmp.lineas[0] === cmp.lineas[1] && cmp.lineas[0] >= 4, { ...cmp, distintas: cmp.distintas.slice(0, 4) });
      const pdf = page.locator('.wall-report-pdf');
      check('6. «Informe PDF» sigue deshabilitado con su title (fuera de alcance de la 0.3)', (await pdf.isDisabled()) && /aún no está disponible/.test((await pdf.getAttribute('title')) ?? ''), {});
      await screenOk(page, '6. Informe');
      state.resultsText = await (async () => {
        await view(page, 'results');
        return page.locator('[data-testid="wall-results"]').innerText();
      })();
      state.hud = hudText;
    } finally {
      await ctx.close();
    }
  }

  // ── 7 y 8. Reabrir el archivo guardado en una página nueva; un ejemplo diferido ──────────────────────────────────────────────────────
  {
    const { ctx, page, settled } = await open('light', 1440, 900);
    try {
      const first = await settled();
      await openFile(page, state.saved);
      const afterOpen = await settled();
      check('7. «Archivo ▸ Abrir» con el archivo guardado pide el chunk de la 0.3 y abre el documento', !first.some((r) => r.anchored) && afterOpen.some((r) => r.anchored) && /Documento abierto/.test(await page.evaluate(() => document.body.innerText)), {});
      check('7. el chip dice «Listo para calcular» (el documento está completo)', (await chipOf(page)).text === 'Listo para calcular', { chip: (await chipOf(page)).text });
      check('7. el documento reabierto es el mismo JSON', same(await docJson(page), JSON.parse(readFileSync(state.saved, 'utf8'))), {});
      await calculate(page);
      await view(page, 'results');
      const again = await page.locator('[data-testid="wall-results"]').innerText();
      check('7. los resultados son los mismos que antes de guardar', again === state.resultsText, { largo: [again.length, state.resultsText.length] });
      await view(page, 'canvas');
      const hud = await page.locator('[data-testid="wall-hud-pill"] .wall-hud-pill-text').evaluate((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim());
      check('7. el HUD es el mismo', hud === state.hud, { hud });
      const second = await save(page, 'fhwa-reabierto.ogw.json');
      check('7. guardar de nuevo da el mismo archivo, byte por byte', readFileSync(second.file, 'utf8') === readFileSync(state.saved, 'utf8'), { archivo: second.suggested });

      // 8. Un ejemplo diferido: USS p. 116 (napa y fondo).
      check('8. el texto de los ejemplos 0.3 no se pidió antes de elegir uno', !(await settled()).some((r) => r.examples), {});
      await archivo(page);
      await page.selectOption('#wall-example', 'mb3e_uss_p116');
      await page.waitForFunction(() => /Ejemplo: USS p\. 116/.test(document.body.innerText), null, { timeout: 60000 });
      await loaded(page);
      const afterExample = await settled();
      check('8. elegir el ejemplo pide su texto una vez y abre el documento «USS p. 116»', afterExample.filter((r) => r.examples).length === 1 && (await page.locator('#wall-example').inputValue()) === 'mb3e_uss_p116', { pedidos: afterExample.filter((r) => r.examples).length });
      await calculate(page);
      await view(page, 'results');
      const basalT = await tableRows(page, 'basal-summary');
      const fsText = rowOf(basalT, 'FS de fondo')?.[1] ?? '';
      const ussReport = cliReport(fileURLToPath(new URL('../../../apps/web/src/wall/examples/mb3e_uss_p116.ogw.json', import.meta.url)));
      check(`8. Resultados trae el bloque «Estabilidad de fondo» con su FS (${dec(ussReport.basal.fs, 2)}, el del CLI) y su mínimo (${dec(ussReport.basal.fs_min, 1)})`, fsText === dec(ussReport.basal.fs, 2) && rowOf(basalT, 'FS mínimo')?.[1] === dec(ussReport.basal.fs_min, 1), { fs: fsText, filas: basalT.slice(0, 5) });
      await shot(page, 'ejemplo-diferido-resultados');
      await view(page, 'canvas');
      const hudUss = await page.locator('[data-testid="wall-hud-pill"] .wall-hud-pill-text').evaluate((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim());
      check('8. el HUD del ejemplo dice «FS fondo = …» con su mínimo', /FS fondo = \d,\d\d \(mín\. \d,\d\)/.test(hudUss), { hud: hudUss });
      await screenOk(page, '8. ejemplo diferido, Lienzo');

      // 9. Puente: FHWA (el archivo guardado), cortante requerido, abrir el talud y calcularlo.
      await openFile(page, state.saved);
      await calculate(page);
      await openBridge(page);
      check('9. el diálogo es el de la 0.3 («Revisar la estabilidad global») y ofrece «calcular el requerido» con FS 1,3', (await TID(page, 'bridge03-shear-required').isChecked()) && (await TID(page, 'bridge03-fs-target').inputValue()) === '1,3', {});
      const r = await requiredShear(page);
      const fs = num(r.rows?.['FS con ese cortante']);
      check('9. «Calcular el cortante requerido»: 130,47 kN/m y FS 1,30', r.done && r.kind === 'ok' && r.rows['Cortante requerido'] === '130,47 kN/m' && fs === 1.3, { segundos: r.seconds, filas: r.rows });
      check(`9. el cortante requerido tarda menos de ${LIMITE_S} s (${r.seconds.toFixed(1)} s de reloj)`, r.seconds < LIMITE_S, { segundos: r.seconds, evaluaciones: r.rows?.['Evaluaciones'] });
      check('9. el progreso salió con «evaluación N · fase 1/2 · F = … kN/m · FS = …»', r.samples.filter((m) => PROGRESO.test(m)).length >= 3, { muestras: r.samples.slice(0, 3) });
      await shot(page, 'puente-cortante-requerido');
      const dlg = await page.evaluate(() => {
        const rect = document.querySelector('dialog[open]')?.getBoundingClientRect();
        return { cabe: rect ? rect.left >= 0 && rect.right <= window.innerWidth + 1 && rect.top >= 0 : false, scroll: document.documentElement.scrollWidth <= window.innerWidth + 1 };
      });
      check('9. el diálogo con el resultado cabe en la ventana', dlg.cabe && dlg.scroll, dlg);
      await screenOk(page, '9. diálogo con el resultado');
      await TID(page, 'bridge03-open').click();
      await page.waitForSelector('[data-testid="editor-app"]', { timeout: 60000 });
      check(`9. «Abrir el talud» abre el editor de taludes con ${EXAMPLE.meta.id}-estabilidad-global.ogs.json`, await page.evaluate((n) => document.body.innerText.includes(n), `${EXAMPLE.meta.id}-estabilidad-global.ogs.json`), {});
      await calcButton(page).click();
      await page.waitForFunction(() => {
        const s = document.querySelector('[data-testid="result-summary"]')?.dataset.state;
        return (s === 'current' || s === 'error') && document.querySelector('[data-testid="calc-progress"]') === null;
      }, null, { timeout: 180000 });
      const talud = await page.evaluate(() => ({
        estado: document.querySelector('[data-testid="result-summary"]')?.dataset.state,
        fs: [...document.querySelectorAll('[data-testid="results-panel"] table tbody tr')]
          .map((tr) => [...tr.children].map((c) => c.textContent.trim()))
          .filter((cells) => cells.includes('Convergió'))
          .map((cells) => Number(cells.find((c) => /^\d+,\d+$/.test(c)).replace(',', '.'))),
        bloque: document.querySelectorAll('[data-testid="wall-review"]').length,
      }));
      check('9. el talud abierto se calcula con el motor de taludes: los tres métodos con FS ≥ 1,29 (el cortante requerido da 1,3), sin «Revisión del muro»', talud.estado === 'current' && talud.fs.length === 3 && Math.min(...talud.fs) >= 1.29 && talud.bloque === 0, talud);
      await shot(page, 'talud-abierto-calculado');
      await screenOk(page, '9. talud abierto');

      // 10. Casos: el filtro «Muros» y los seis casos de la 0.3.
      await page.getByRole('tab', { name: 'Casos de verificación', exact: true }).click();
      await page.getByRole('radio', { name: 'Muros', exact: true }).check();
      await page.waitForSelector('[data-testid="wall-cases-view"]');
      await page.waitForFunction(() => /Motor de muros listo/.test(document.querySelector('[data-testid="wall-cases-engine"]')?.textContent ?? ''), null, { timeout: 60000 });
      const options = await page.locator('[data-testid="wall-case-select"] option').allTextContents();
      check('10. con «Muros» el selector lista los casos, y los seis de la 0.3 están', CASES_03.every((c) => c.titulo.test(options[c.i] ?? '')), { opciones: options.length });
      for (const c of CASES_03) {
        await page.selectOption('[data-testid="wall-case-select"]', { index: c.i });
        await page.getByRole('button', { name: 'Calcular caso', exact: true }).click();
        await page.waitForSelector('[data-testid="wall-cases-table"]');
        const estados = await page.evaluate(() => [...document.querySelectorAll('[data-testid="wall-cases-table"] tbody tr')].map((tr) => tr.children[5]?.textContent?.trim()));
        check(`10. caso «${options[c.i]?.slice(0, 40)}»: ${c.filas} magnitudes, todas «Cumple»`, estados.length === c.filas && estados.every((e) => e === 'Cumple'), { estados });
        if (c.i === 4) await shot(page, 'casos-muros');
      }
      await screenOk(page, '10. Casos de verificación');
    } finally {
      await ctx.close();
    }
  }

  // ── Oscuro a 390 px: el editor, los Resultados, el Lienzo y el diálogo ───────────────────────────────────────────────────────────────
  {
    const { ctx, page } = await open('dark', 390, 844);
    const o = { theme: 'dark', width: 390 };
    try {
      await openFile(page, state.saved);
      await step(page, 'anclajes');
      await shot(page, 'editor-anclajes', { ...o, scrollTo: '#ua-side [role="tabpanel"]' });
      await screenOk(page, '12. oscuro 390: editor', '390');
      await calculate(page);
      await view(page, 'results');
      await shot(page, 'resultados', { ...o, scrollTo: '[data-testid="wall-results"]' });
      await screenOk(page, '12. oscuro 390: Resultados', '390');
      await view(page, 'canvas');
      await shot(page, 'lienzo', { ...o, scrollTo: '[data-testid="wall-canvas"]' });
      const small = await page.evaluate(() => {
        let total = 0;
        const bajo = [];
        for (const svg of document.querySelectorAll('[data-testid="wall-canvas"] svg[role="img"]'))
          for (const t of svg.querySelectorAll('text')) {
            if (t.getBoundingClientRect().width === 0) continue;
            const m = t.getScreenCTM();
            const px = parseFloat(getComputedStyle(t).fontSize) * Math.hypot(m.a, m.b);
            total += 1;
            if (px < 9.95) bajo.push(t.textContent.trim().slice(0, 20));
          }
        return { total, bajo };
      });
      check('12. oscuro 390: ningún texto de las figuras queda bajo 10 px renderizados', small.total > 0 && small.bajo.length === 0, small);
      await screenOk(page, '12. oscuro 390: Lienzo', '390');
      await openBridge(page);
      const r = await requiredShear(page);
      check('12. oscuro 390: el diálogo calcula 130,47 kN/m', r.done && r.rows['Cortante requerido'] === '130,47 kN/m', { filas: r.rows });
      await shot(page, 'puente-cortante-requerido', o);
      await screenOk(page, '12. oscuro 390: diálogo', '390');
    } finally {
      await ctx.close();
    }
  }

  check('11. sin errores de consola, de página ni respuestas HTTP ≥ 400 en todo el recorrido', errors.length === 0, { errores: errors.slice(0, 4) });
} catch (error) {
  check('el recorrido termina sin excepciones', false, { error: String(error?.stack ?? error).slice(0, 700) });
} finally {
  await browser.close();
}
writeFileSync(path.join(OUT, 'capturas.json'), JSON.stringify(shots, null, 2));
console.log(`CAPTURAS ${shots.length}\n${shots.join('\n')}`);
const secs = ((Date.now() - T0) / 1000).toFixed(1);
console.log(`RESUMEN OK=${passed} FAIL=${failed} (${secs} s)`);
process.exit(failed === 0 ? 0 : 1);
