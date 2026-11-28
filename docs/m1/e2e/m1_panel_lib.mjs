// M1-1 W-A · utilidades de los recorridos del panel de materiales y de análisis de la v0.8 (puerto 5190 por defecto; 5191 para un segundo servidor).
// Reutiliza `lib.mjs` de I-W (docs/fase3/iw/e2e). No es un recorrido: `run_regression.sh` lo excluye por el nombre (`*_lib.mjs`).
//
// Uso de cada recorrido (desde la raíz del repo, con `vite preview` de apps/web/dist en 5190):
//   TMPDIR=<scratch> OGS_REPO=$PWD OGS_URL=http://127.0.0.1:5190/ node docs/m1/e2e/m1_panel_<nombre>.mjs
// y, con el motor de la 0.8 (fase B de M1-1: el WASM recompilado y la CLI del mismo commit):
//   OGS_V08_ENGINE=1 OGS_BIN=<ogs con la 0.8> TMPDIR=… OGS_REPO=$PWD OGS_URL=… node docs/m1/e2e/m1_panel_<nombre>.mjs
// Necesitan Chrome (/usr/bin/google-chrome-stable), playwright-core y axe-core (en $TMPDIR/x8-ux/node_modules, como iw_h_axe.mjs; los
// guiones resuelven `playwright-core` por el enlace docs/node_modules, que no se versiona).
//
// Sin `OGS_V08_ENGINE` un recorrido define la capacidad desde la interfaz, la guarda y la vuelve a abrir, y deja escrito
// `PENDIENTE (OGS_V08_ENGINE)` donde iría el cálculo: el motor simulado y el de la v0.6.0 no conocen la 0.8.
process.env.OGS_URL ??= 'http://127.0.0.1:5190/';
process.env.TMPDIR ??= process.env.TEMP ?? '/tmp';

export const lib = await import('../../fase3/iw/e2e/lib.mjs');
import { writeFileSync } from 'node:fs';
import path from 'node:path';

export const REPO = process.env.OGS_REPO ?? process.cwd();
export const T = process.env.TMPDIR;
/** Hay motor con la 0.8 (fase B): `OGS_V08_ENGINE` definido, y `OGS_BIN` y el WASM lo conocen. */
export const HAS_ENGINE = process.env.OGS_V08_ENGINE !== undefined;

const { step } = lib;

/** Abre la aplicación. Con el motor espera el banner de `ogs-core` (WASM real); sin él, solo el lienzo. */
export async function startPanel(page) {
  if (HAS_ENGINE) return lib.start(page);
  await page.goto(lib.URL_);
  await page.waitForSelector('[data-layer="regions"]', { timeout: 30000 });
  await page.waitForTimeout(400);
}

/** «Archivo ▸ Talud simple…» con los valores del diálogo: un material Mohr-Coulomb y la búsqueda automática. Devuelve el id del material. */
export async function simpleSlope(page) {
  await lib.newSlope(page);
  await lib.tab(page, 'Materiales');
  const ids = await page.$$eval('fieldset.ep-card legend', (l) => l.map((x) => x.textContent.replace('Material ', '').trim()));
  return ids[0];
}

/** El control de un puntero JSON (`data-path`). */
export const at = (page, p) => page.locator(`[data-path="${p}"]`);

/** Escribe en el campo de un puntero JSON y confirma con Intro (como un usuario). */
export async function setField(page, p, value) {
  const f = at(page, p);
  await f.fill(String(value));
  await f.press('Enter');
  await page.waitForTimeout(60);
}

/** Guarda con Archivo ▸ Guardar y devuelve `{ path, text, doc }`. */
export async function saveDoc(page, name) {
  const s = await lib.saveText(page, `${name}.ogs.json`);
  await page.waitForTimeout(500); // el menú se cierra tras la descarga
  return { ...s, doc: JSON.parse(s.text) };
}

export function writeModel(name, model) {
  const file = path.join(T, `${name}.ogs.json`);
  writeFileSync(file, JSON.stringify(model, null, 2));
  return file;
}

/**
 * Un modelo con las cinco capacidades de M1 (el de `apps/web/src/editor/panels/roundtrip.v08.test.ts`): talud de 10 m (2:1) en cinco capas
 * horizontales y un círculo fijo profundo que corta las cinco (sale 7 m delante del pie, a 4 m bajo él). `base`: no drenado con moduladora;
 * `falla`: curva τ–σ′n; `macizo`: Hoek-Brown con tres familias de juntas, una por ley; `estrato`: Barton-Bandis; `cobertura`: Mohr-Coulomb
 * con moduladora y residual. Estado «residual». Con el motor de 894d022: Spencer 1,7153 y Morgenstern-Price 1,6984 («pico»: 2,0349 y 2,0232).
 */
export function fiveCapabilities() {
  return {
    format: 'opengeoslide',
    version: '0.8',
    meta: { id: 'm1-cinco', title: 'Las cinco capacidades de M1' },
    units: 'SI',
    materials: [
      { id: 'base', name: 'Arcilla de base', model: 'undrained', unit_weight: 19, undrained_strength: 80, anisotropy: [[-90, 1], [0, 0.9], [90, 1]] },
      { id: 'falla', name: 'Zona de falla', model: 'shear_normal', unit_weight: 20, ru: 0.1, strength_curve: [[0, 0], [1, 1.4], [10, 8.8334], [100, 55.735], [1000, 351.66]] },
      {
        id: 'macizo', name: 'Macizo', model: 'hoek_brown', unit_weight: 26, ucs: 20000, gsi: 45, mi: 10, disturbance: 0.7,
        joints: [
          { dip: 30, dip_direction: 'left', a: 10, b: 25, strength: { model: 'barton_bandis', phi_r: 26, jrc: 6, jcs: 40000 } },
          { dip: 70, dip_direction: 'right', a: 5, b: 5, strength: { model: 'mohr_coulomb', cohesion: 0, friction_angle: 30, residual: { cohesion: 0, friction_angle: 24 } } },
          { dip: 12, dip_direction: 'left', a: 0, b: 8, strength: { model: 'shear_normal', strength_curve: [[0, 0], [50, 30], [500, 260]] } },
        ],
      },
      { id: 'estrato', name: 'Estratificación', model: 'barton_bandis', unit_weight: 25, phi_r: 28, jrc: 8, jcs: 50000 },
      { id: 'cobertura', name: 'Cobertura', model: 'mohr_coulomb', unit_weight: 20, cohesion: 12, friction_angle: 30, anisotropy: [[-90, 1], [10, 1], [25, 0.6], [45, 0.6], [60, 1], [90, 1]], residual: { cohesion: 4, friction_angle: 22 } },
    ],
    regions: [
      { material: 'base', polygon: [[20, 20], [70, 20], [70, 22], [20, 22]] },
      { material: 'falla', polygon: [[20, 22], [70, 22], [70, 25], [30, 25], [20, 25]] },
      { material: 'macizo', polygon: [[30, 25], [70, 25], [70, 28], [36, 28]] },
      { material: 'estrato', polygon: [[36, 28], [70, 28], [70, 31], [42, 31]] },
      { material: 'cobertura', polygon: [[42, 31], [70, 31], [70, 35], [50, 35]] },
    ],
    slope: { direction: 'right_to_left' },
    analysis: { methods: ['spencer', 'morgenstern_price'], slices: 40, surface: { type: 'circle', xc: 38, yc: 52, r: 31 }, strength_state: 'residual' },
  };
}

/** Los dos valores son el mismo JSON sin mirar el orden de las claves ni las claves en `null` (el formato las lee como ausentes). */
export function sameJson(a, b) {
  const norm = (v) => {
    if (Array.isArray(v)) return v.map(norm);
    if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).filter((k) => v[k] !== null).sort().map((k) => [k, norm(v[k])]));
    return v;
  };
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}

/** Texto visible (sin espacios repetidos) de un `data-testid`, o `null` si no está. */
export async function textOf(page, testId) {
  const n = page.locator(`[data-testid="${testId}"]`).first();
  if ((await n.count()) === 0) return null;
  return (await n.textContent()).replace(/\s+/g, ' ').trim();
}

/** Los mensajes de error visibles en el panel (`.ep-error`). */
export const panelErrors = (page) => page.$$eval('.ep-error', (l) => l.map((x) => x.textContent.replace(/\s+/g, ' ').trim()).filter((t) => t !== ''));

/**
 * El control declara su error y lo enlaza: `aria-invalid="true"` y un `aria-describedby` que apunta a un elemento con el texto del error.
 * Devuelve el texto enlazado (o `null`).
 */
export async function linkedError(page, p) {
  return at(page, p).evaluate((el) => {
    if (el.getAttribute('aria-invalid') !== 'true') return null;
    const ids = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
    const texts = ids.map((id) => document.getElementById(id)).filter((n) => n && (n.classList.contains('ep-error') || n.getAttribute('role') === 'alert' || n.querySelector('.ep-error, li'))).map((n) => n.textContent.replace(/\s+/g, ' ').trim());
    return texts.length ? texts.join(' | ') : null;
  });
}

/** Cada id de `aria-describedby` y `aria-labelledby` de la página existe (lo que axe no mira para `aria-describedby`). */
export async function danglingAria(page) {
  return page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('[aria-describedby], [aria-labelledby]')) {
      for (const attr of ['aria-describedby', 'aria-labelledby']) {
        for (const id of (el.getAttribute(attr) ?? '').split(/\s+/).filter(Boolean)) if (!document.getElementById(id)) out.push(`${attr}=${id} en <${el.tagName.toLowerCase()}>`);
      }
    }
    return out;
  });
}

/**
 * Calcula con «Comprobar» y compara cada método con `ogs analyze` del archivo guardado (1e-9). Devuelve el informe de la web, o `null` sin
 * el motor de la 0.8 (deja escrito `PENDIENTE`).
 */
export async function calcAndCompare(page, tag, saved) {
  if (!HAS_ENGINE) {
    console.log(`PENDIENTE (OGS_V08_ENGINE): ${tag}: calcular y comparar con la CLI necesita el motor con la 0.8`);
    return null;
  }
  const report = await lib.checkReport(page);
  const cli = lib.cli(saved.path);
  const cmp = lib.compare(report, cli.results);
  step(`${tag}: la web calculó los métodos pedidos y la CLI aceptó el archivo guardado`, cli.code === 0 && cmp.length === saved.doc.analysis.methods.length && cmp.length > 0, { error: report.error, cli: cli.out.slice(0, 300), n: cmp.length });
  for (const r of cmp) step(`${tag}: ${r.method}: FS web = FS CLI (|Δ|rel ≤ 1e-9; ${r.status})`, r.same && r.web !== null, r);
  return report;
}

/** Vuelve a abrir el archivo guardado, lo guarda otra vez y comprueba que es el mismo texto (ida y vuelta sin pérdida). */
export async function reopenSame(page, tag, saved, name) {
  await lib.openFile(page, saved.path);
  const again = await saveDoc(page, name);
  step(`${tag}: abrir el archivo guardado y guardarlo de nuevo da el mismo archivo (byte a byte)`, again.text === saved.text, { n1: saved.text.length, n2: again.text.length });
  return again;
}

/** Con el motor: tras reabrir, el FS es el mismo, bit a bit. */
export async function recalcSame(page, tag, report) {
  if (!HAS_ENGINE || report === null) return;
  const again = await lib.checkReport(page);
  const same = (again.results ?? []).length === report.results.length && again.results.every((r, i) => r.method === report.results[i].method && r.fos === report.results[i].fos && r.status === report.results[i].status);
  step(`${tag}: reabrir y recalcular da exactamente los mismos FS`, same, { a: report.results.map((r) => r.fos), b: (again.results ?? []).map((r) => r.fos), error: again.error });
}

/** Cierra el recorrido: sin errores de consola ni del motor, resumen y código de salida. */
export async function finish(browser, page) {
  const engineErrors = await page.evaluate(() => window.__errors ?? []);
  step('sin errores de consola ni del motor', lib.errors.length === 0 && engineErrors.length === 0, { consola: lib.errors.slice(0, 5), motor: engineErrors.slice(0, 3) });
  await browser.close();
  process.exit(lib.summary() ? 1 : 0);
}
