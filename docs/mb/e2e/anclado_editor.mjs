// Guion e2e del editor del muro continuo anclado, formato 0.3 (MB3-E-T1; MB3-E9 E-2, E-3 y E-4). Prueba lo que escribe T1 (`wall/anchored/editor/`), con lo que
// sea que haya detrás (los resultados de T2 y el diálogo de T3 tienen sus propios guiones): el recorrido de un usuario que arma un documento desde cero.
//
// Recorrido (Chrome headless con playwright-core, como `costura03.mjs`):
//   1. «Archivo ▸ Nuevo ▸ Muro ▸ Muro continuo anclado»: el esqueleto pide los datos (los seis pasos con «Faltan N datos», sin valores técnicos inventados).
//   2. Completar, paso a paso, los datos de `wall/anchored/fixtures/tres_filas_napa_basal.ogw.json`: los campos condicionales aparecen y desaparecen según el
//      documento (separación de perfiles solo con pilotes secantes, largo del empotramiento solo con «dado», c_u por estrato solo con fondo, columnas de adherencia
//      solo con by_stratum…), con agregar, mover y quitar estrato y fila (también con un borrador abierto); y comparar el documento resultante con el fixture, sin
//      contar el orden de las claves (la única diferencia admitida es `cohesion: 0`, que el formulario fija y no escribe).
//   3. «Calcular»: el chip dice «Calculado…» con el documento armado.
//   4. Abrir FHWA 0.3 y editar una fila: el resultado queda desactualizado y se vuelve a calcular.
//   5. «Ir al campo» de tres incidencias del paso: cada botón enfoca el campo de su ruta.
//   5b. (MB3-E13 U-05, U-06, U-07, U-10) «Ir al campo» desde Resultados: `wall.beam` lleva al paso Anclajes (no a Muro), `anchors.rows[i]` enfoca la fila, y un campo oculto por su
//      condición enfoca el control que gobierna la condición; la cohesión fija comunica su error.
//   5c. (MB3-E14 C1-5) «Ir al campo» a su destino exacto: `basal` enfoca el selector del método (no «Quitar»), `structure.catalog` oculto el primer control de Sección,
//      `ultimate_transfer` con la tabla 6 (común y de fila) el selector del modo, y las rutas raíz (`meta`, `wall`, `ground`, `anchors`) el encabezado del paso (`tabindex=-1`).
//   6. Axe sin violaciones serias, los temas claro y oscuro, y los anchos de 1440 y 390 sin desborde horizontal, en los seis pasos.
//
// Uso: OGS_URL=http://127.0.0.1:5211/ OGS_Q=<carpeta con playwright-core y axe-core> node docs/mb/e2e/anclado_editor.mjs
// Variables: OGS_URL (por omisión http://127.0.0.1:5195/), OGS_Q (por omisión $TMPDIR/mb-e2e/Q), OGS_CHROME (por omisión /usr/bin/google-chrome-stable),
// OGS_AXE (otro axe.min.js), OUT (por omisión $TMPDIR/anclado-editor: las capturas).
// Salida: una línea OK/FAIL por comprobación y un RESUMEN. Código 0 si todo pasa.

import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = process.env.TMPDIR ?? os.tmpdir();
const Q = process.env.OGS_Q ?? path.join(TMP, 'mb-e2e', 'Q');
const requireQ = createRequire(path.join(Q, 'x.js'));
const { chromium } = requireQ('playwright-core');
const AXE = process.env.OGS_AXE ?? requireQ.resolve('axe-core/axe.min.js');
const BASE = process.env.OGS_URL ?? 'http://127.0.0.1:5195/';
const CHROME = process.env.OGS_CHROME ?? '/usr/bin/google-chrome-stable';
const OUT = process.env.OUT ?? path.join(TMP, 'anclado-editor');
const WALL = new URL('?herramienta=muros', BASE).toString();
const FIXTURE = readFileSync(new URL('../../../apps/web/src/wall/anchored/fixtures/tres_filas_napa_basal.ogw.json', import.meta.url));
const FHWA = readFileSync(new URL('../../../crates/ogs-wall/tests/data/mb3a_fhwa_ejemplo_1.ogw.json', import.meta.url));
mkdirSync(OUT, { recursive: true });

let passed = 0;
let failed = 0;
function check(name, ok, data = {}) {
  if (ok) passed += 1;
  else failed += 1;
  console.log(ok ? 'OK  ' : 'FAIL', name, JSON.stringify(data));
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
const errors = [];

/** Una página nueva en un contexto limpio, sin guía de primera visita; `theme` fija el tema (localStorage y `colorScheme`). */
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
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !(m.location()?.url ?? '').endsWith('/favicon.ico') && errors.push(m.text()));
  await page.goto(WALL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
  await page.waitForFunction(() => /Motor ogs-wall \d/.test(document.body.innerText), null, { timeout: 60000 });
  return { ctx, page };
}

// ── Auxiliares ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** El id del control de una ruta (`fieldId` de `formFields.tsx`). */
const fid = (p) => `wf-${p.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
const $ = (page, p) => page.locator(`#${fid(p)}`);
const has = async (page, p) => (await $(page, p).count()) > 0;
/** Escribe un número (con coma decimal, como un usuario) o un texto. */
const type = (page, p, value) => $(page, p).fill(String(value).replace('.', ','));
const pick = (page, p, value) => $(page, p).selectOption(value);
const step = async (page, id) => {
  await page.locator(`#wa-tab-${id}`).click();
  await page.waitForFunction((i) => document.querySelector(`#wa-tab-${i}`)?.getAttribute('aria-selected') === 'true', id, { timeout: 5000 });
};
const loaded = (page) =>
  page.waitForFunction(() => !/Cargando el muro continuo anclado/.test(document.body.innerText) && document.querySelectorAll('#ua-side [id^="wa-tab-"]').length > 0, null, { timeout: 60000 });
const chip = (page) => page.locator('[data-testid="run-status"]').textContent().then((t) => (t ?? '').trim());
/** El resumen y el estado de un paso, como los pinta la lista de pasos (`.ua-step-sub` y `data-status` de la insignia). */
const stepInfo = (page, id) =>
  page.evaluate((i) => {
    const row = document.querySelector(`#wa-tab-${i}`)?.closest('.ua-step-row');
    return { summary: row?.querySelector('.ua-step-sub')?.textContent?.trim() ?? '', status: row?.querySelector('.ua-badge')?.getAttribute('data-status') ?? '', hidden: row?.querySelector('.visually-hidden')?.textContent?.trim() ?? '' };
  }, id);
const allSteps = async (page) => Promise.all(['muro', 'suelo', 'agua', 'anclajes', 'seccion', 'fondo'].map((id) => stepInfo(page, id)));
/** El documento del editor de texto (el JSON se actualiza un instante después de cada edición). */
const docJson = async (page) => {
  await page.waitForTimeout(250);
  return page.evaluate(() => JSON.parse(document.querySelector('#wall-json-text')?.value ?? 'null'));
};
const calculateButton = (page) => page.getByRole('button', { name: 'Calcular', exact: true });
const calculate = async (page) => {
  await calculateButton(page).click();
  await page.waitForFunction(() => /^Calculado/.test(document.querySelector('[data-testid="run-status"]')?.textContent ?? ''), null, { timeout: 60000 });
};
const openFile = (page, name, buffer) => page.setInputFiles('[data-testid="file-open"]', { name, mimeType: 'application/json', buffer });
const item = (page, name) => page.getByRole('group', { name, exact: true });
const click = (page, label) => page.getByRole('button', { name: label, exact: true }).click();

/** Un valor sin el orden de las claves. */
const canon = (x) => (Array.isArray(x) ? x.map(canon) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k])])) : x);
/** El fixture sin `cohesion: 0` (el formulario lo fija y no lo escribe). */
function withoutCohesion(doc) {
  const copy = JSON.parse(JSON.stringify(doc));
  for (const s of copy.ground.strata) if (s.cohesion === 0) delete s.cohesion;
  return copy;
}
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

/** Las diferencias entre dos documentos, por ruta (para el informe de un FAIL). */
function diff(a, b, at = '', out = []) {
  if (out.length > 12) return out;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], at ? `${at}.${k}` : k, out);
  } else if (JSON.stringify(a) !== JSON.stringify(b)) out.push(`${at}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
  return out;
}

async function axeViolations(page) {
  if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ path: AXE });
  return page.evaluate(async () => {
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] });
    return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id} (${v.impact}, ${v.nodes.length}): ${v.nodes[0]?.target?.join(' ')}`);
  });
}

const want = JSON.parse(FIXTURE.toString('utf8'));

try {
  // ── 1 a 3. Un documento nuevo, completado paso a paso, comparado con el fixture y calculado ────────────────────────────────────────
  {
    const { ctx, page } = await open();
    try {
      await page.getByRole('button', { name: 'Archivo', exact: true }).click();
      await page.getByRole('button', { name: 'Muro', exact: true }).click();
      await page.getByRole('group', { name: 'Tipo de muro' }).getByRole('button', { name: 'Muro continuo anclado' }).click();
      await loaded(page);
      await page.waitForFunction(() => /Documento nuevo de tipo «Muro continuo anclado»/.test(document.body.innerText), null, { timeout: 30000 });
      const skeleton = await docJson(page);
      check('1. el esqueleto: documento 0.3 con un estrato, una fila, el empotramiento «none» y sin construcción ni altura', skeleton?.version === '0.3' && skeleton.ground.strata.length === 1 && skeleton.anchors.rows.length === 1 && skeleton.wall.embedment?.method === 'none' && skeleton.wall.construction === undefined && skeleton.wall.height === undefined, {
        wall: skeleton?.wall,
      });
      const labels = (await allSteps(page)).map((x) => x.summary);
      check('1. los pasos obligatorios dicen «Faltan N datos» y los opcionales «Sin …»', labels[0] === 'Faltan 2 datos' && labels[1] === 'Faltan 2 datos' && labels[3] === 'Faltan 10 datos' && labels[4] === 'Sin sección' && labels[5] === 'Sin revisión de fondo', { labels });

      // Muro: los condicionales.
      check('2. Muro: sin construcción elegida no hay separación de perfiles ni largo del empotramiento', !(await has(page, 'wall.profile_spacing')) && !(await has(page, 'wall.embedment.depth')), {});
      await type(page, 'meta.id', want.meta.id);
      await type(page, 'meta.title', want.meta.title);
      await pick(page, 'wall.construction', 'diaphragm');
      check('2. Muro: con muro pantalla no hay separación de perfiles', !(await has(page, 'wall.profile_spacing')), {});
      await pick(page, 'wall.construction', 'secant_pile');
      check('2. Muro: con pilotes secantes aparece la separación de perfiles', await has(page, 'wall.profile_spacing'), {});
      await type(page, 'wall.height', want.wall.height);
      await type(page, 'wall.profile_spacing', want.wall.profile_spacing);
      await pick(page, 'wall.embedment.method', 'given');
      await type(page, 'wall.embedment.depth', want.wall.embedment.depth);
      await type(page, 'wall.shear_capacity', want.wall.shear_capacity);
      check('2. Muro: la capacidad de corte dice que solo la usa el puente al talud', /Solo la usa el puente al talud/.test(await page.locator('#ua-side [role="tabpanel"]').innerText()), {});

      // Suelo: agregar, mover y quitar estratos (con un borrador abierto).
      await step(page, 'suelo');
      check('2. Suelo: c′ = 0 va fijo, con su pista', (await $(page, 'ground.strata[0].cohesion').getAttribute('readonly')) !== null && /Fija en 0/.test(await page.locator('#ua-side [role="tabpanel"]').innerText()), {});
      check('2. Suelo: con un solo estrato no se puede quitar, ni subir ni bajar', await page.getByRole('button', { name: 'Quitar el estrato 1' }).isDisabled(), {});
      await type(page, 'ground.strata[0].name', 'arena');
      await type(page, 'ground.strata[0].unit_weight', 19);
      await type(page, 'ground.strata[0].unit_weight_sat', 21);
      await type(page, 'ground.strata[0].friction_angle', 34);
      await click(page, 'Agregar un estrato');
      check('2. Suelo: «Agregar un estrato» pone un estrato vacío y deja el foco en su título', (await page.locator('.wall-item03').count()) === 2 && (await page.evaluate(() => document.activeElement?.tagName)) === 'H4', {});
      await type(page, 'ground.strata[1].name', 'relleno');
      await type(page, 'ground.strata[1].top_depth', 4);
      await type(page, 'ground.strata[1].unit_weight', 18);
      await type(page, 'ground.strata[1].unit_weight_sat', 20);
      await type(page, 'ground.strata[1].friction_angle', 30);
      await click(page, 'Subir el estrato 2');
      const moved = (await docJson(page)).ground.strata;
      check('2. Suelo: «Subir el estrato 2» intercambia el suelo y deja cada profundidad en su lugar', moved[0].name === 'relleno' && moved[0].top_depth === 0 && moved[1].name === 'arena' && moved[1].top_depth === 4, { nombres: moved.map((s) => [s.name, s.top_depth]) });
      check('2. Suelo: tras mover, los campos siguen a su estrato', (await $(page, 'ground.strata[0].unit_weight').inputValue()) === '18' && (await $(page, 'ground.strata[1].unit_weight').inputValue()) === '19', {});
      // Un borrador abierto en un estrato sigue a su estrato al reordenar y se va con él al quitarlo.
      await click(page, 'Agregar un estrato');
      await type(page, 'ground.strata[2].unit_weight', 'abc');
      await page.waitForTimeout(250);
      check('2. Suelo: un borrador inválido bloquea «Calcular»', await calculateButton(page).isDisabled(), {});
      await click(page, 'Subir el estrato 3');
      check('2. Suelo: el borrador sigue al estrato que se movió (su campo conserva el texto) y «Calcular» sigue bloqueado', (await $(page, 'ground.strata[1].unit_weight').inputValue()) === 'abc' && (await calculateButton(page).isDisabled()), {});
      await click(page, 'Bajar el estrato 2');
      await click(page, 'Quitar el estrato 3');
      check('2. Suelo: quitar el estrato con el borrador abierto desbloquea «Calcular» y deja dos estratos', (await page.locator('.wall-item03').count()) === 2 && !(await calculateButton(page).isDisabled()), {});
      const afterRemove = (await docJson(page)).ground.strata;
      check('2. Suelo: los dos estratos quedan como antes (relleno sobre arena)', afterRemove.length === 2 && afterRemove[0].name === 'relleno' && afterRemove[1].name === 'arena', { nombres: afterRemove.map((s) => s.name) });
      check('2. Suelo: sin by_stratum ni fondo no hay q_u por estrato ni c_u', !(await has(page, 'ground.strata[1].bond_ultimate_transfer')) && !(await has(page, 'ground.strata[1].undrained_strength')), {});

      // Agua y sobrecarga.
      await step(page, 'agua');
      check('2. Agua: sin napa no hay z_w', !(await has(page, 'ground.water.table_depth')), {});
      await pick(page, 'ground.water', 'level');
      check('2. Agua: con napa, z_e dice que vale H por omisión', /por omisión z\s*e\s*=\s*H/.test(await page.locator('#ua-side [role="tabpanel"]').innerText()), {});
      await type(page, 'ground.water.table_depth', 5);
      await type(page, 'ground.water.excavation_depth', 8);
      await type(page, 'ground.water.unit_weight', 9.81);
      await pick(page, 'ground.surcharge', 'uniform');
      await type(page, 'ground.surcharge.pressure', 10);
      await pick(page, 'ground.surcharge.coefficient', 'ka');

      // Anclajes: lo común, el elemento, el bulbo (con by_stratum de ida y vuelta) y las filas.
      await step(page, 'anclajes');
      await type(page, 'anchors.inclination', 15);
      await type(page, 'anchors.spacing', 2.5);
      await type(page, 'anchors.min_cover', 4.5);
      await pick(page, 'anchors.plane_phi', 'toe');
      await pick(page, 'anchors.plane_phi', 'min');
      check('2. Anclajes: el torón pide su SMTS y la barra no', !(await has(page, 'anchors.tendon.strand_smts')), {});
      await pick(page, 'anchors.tendon.type', 'bar');
      await pick(page, 'anchors.tendon.type', 'strand');
      await type(page, 'anchors.tendon.strand_smts', 260.7);
      await $(page, 'anchors.bond.by_stratum').check();
      check('2. Anclajes: con by_stratum no hay q_u común', !(await has(page, 'anchors.bond.ultimate_transfer-mode')) && !(await has(page, 'anchors.bond.ultimate_transfer')), {});
      await step(page, 'suelo');
      check('2. Suelo: con by_stratum salen las columnas de adherencia por estrato', (await has(page, 'ground.strata[1].bond_ultimate_transfer')) && (await has(page, 'ground.strata[1].bond_allowed')), {});
      await type(page, 'ground.strata[1].bond_ultimate_transfer', 120);
      await $(page, 'ground.strata[1].bond_allowed').uncheck();
      await $(page, 'ground.strata[1].bond_allowed').check();
      await step(page, 'anclajes');
      await $(page, 'anchors.bond.by_stratum').uncheck();
      check('2. Anclajes: sin by_stratum vuelve el q_u común', await has(page, 'anchors.bond.ultimate_transfer'), {});
      await type(page, 'anchors.bond.ultimate_transfer', 100);
      await type(page, 'anchors.bond.factor_of_safety', 2);
      await type(page, 'anchors.bond.min_length', 4.5);
      await type(page, 'anchors.bond.max_length', 12);
      await type(page, 'anchors.bond.length_step', 0.5);
      await type(page, 'anchors.unbonded.min_length', 4.5);
      await pick(page, 'anchors.unbonded.margin', 'number');
      await pick(page, 'anchors.unbonded.margin-mode', 'auto');
      // Filas: tres, con los ajustes propios de la 2 puestos primero en la 3 y movidos.
      check('2. Anclajes: con una sola fila no se puede quitar', await page.getByRole('button', { name: 'Quitar la fila 1' }).isDisabled(), {});
      await type(page, 'anchors.rows[0].depth', 2);
      await click(page, 'Agregar una fila');
      await type(page, 'anchors.rows[1].depth', 5);
      await click(page, 'Agregar una fila');
      await type(page, 'anchors.rows[2].depth', 8);
      check('2. Anclajes: cada campo opcional de la fila dice «Usar el común» (con su valor) o «Propio»', (await item(page, 'Fila 3').getByText('Usar el común (15°)').count()) > 0 && (await item(page, 'Fila 3').getByText('Usar el común (2,5 m)').count()) > 0, {});
      await item(page, 'Fila 3').getByRole('group', { name: 'Inclinación θ' }).getByLabel('Propio').check();
      check('2. Anclajes: «Propio» empieza con el valor común (15)', (await $(page, 'anchors.rows[2].inclination').inputValue()) === '15', {});
      await type(page, 'anchors.rows[2].inclination', 20);
      await item(page, 'Fila 3').getByRole('group', { name: 'Separación s' }).getByLabel('Propio').check();
      await type(page, 'anchors.rows[2].spacing', 2);
      await click(page, 'Subir la fila 3');
      const rows = (await docJson(page)).anchors.rows;
      check('2. Anclajes: «Subir la fila 3» lleva sus ajustes propios a la fila 2 y las profundidades se quedan (2, 5, 8)', rows.map((r) => r.depth).join() === '2,5,8' && rows[1].inclination === 20 && rows[1].spacing === 2 && rows[2].inclination === undefined, { rows });
      const kind = (p) => $(page, p).evaluate((e) => (e.getAttribute('type') ?? e.tagName.toLowerCase())).catch(() => null);
      check('2. Anclajes: el campo propio de la fila sigue a su fila (la fila que usa el común lleva «Usar el común» con el id del campo)', (await kind('anchors.rows[1].inclination')) === 'text' && (await kind('anchors.rows[2].inclination')) === 'radio', { fila2: await kind('anchors.rows[1].inclination'), fila3: await kind('anchors.rows[2].inclination') });
      await click(page, 'Agregar una fila');
      await click(page, 'Quitar la fila 4');
      check('2. Anclajes: agregar y quitar una fila deja tres', (await page.locator('.wall-item03').count()) === 3, {});

      // Sección y fondo, opcionales.
      await step(page, 'seccion');
      await click(page, 'Agregar la sección');
      await type(page, 'structure.steel_yield', 345);
      await type(page, 'structure.allowable_ratio', 0.55);
      await pick(page, 'structure.catalog', 'custom');
      check('2. Sección: el catálogo propio es una lista de perfiles', (await page.locator('.wall-item03').count()) === 1, {});
      await pick(page, 'structure.catalog', 'builtin');
      await step(page, 'fondo');
      await click(page, 'Agregar la revisión de fondo');
      await pick(page, 'basal.method', 'terzaghi');
      check('2. Fondo: con Terzaghi sale Nc y no L', (await has(page, 'basal.nc')) && !(await has(page, 'basal.length')), {});
      await pick(page, 'basal.method', 'das_chang');
      check('2. Fondo: con Das y Chang sale L y no Nc', (await has(page, 'basal.length')) && !(await has(page, 'basal.nc')), {});
      await type(page, 'basal.width', 12);
      await type(page, 'basal.length', 30);
      await pick(page, 'basal.condition', 'temporary');
      check('2. Fondo: dice qué estratos le faltan de c_u', /Falta la resistencia no drenada c\s*u en el estrato 2/.test((await page.locator('#ua-side [role="tabpanel"]').innerText()).replace(/\s+/g, ' ')), {});
      await step(page, 'suelo');
      await type(page, 'ground.strata[0].undrained_strength', 40);
      await type(page, 'ground.strata[1].undrained_strength', 40);

      // El documento resultante contra el fixture.
      const got = await docJson(page);
      const expected = withoutCohesion(want);
      check('3. el documento armado paso a paso es el fixture (sin contar el orden de las claves)', same(got, expected), { diferencias: diff(canon(got), canon(expected)) });
      const states = await allSteps(page);
      check(
        '3. los seis pasos quedan hechos, con sus resúmenes',
        states.map((x) => x.summary).join('|') === 'Pilotes secantes · H 10 m|2 estratos · φ′ 30–34°|Napa a 5 m · q 10 kPa|3 filas · θ 15–20°|fy 345 MPa · r 0,55|Das y Chang · temporal' && states.every((x) => x.status === 'done'),
        { states },
      );
      await calculate(page);
      check('3. «Calcular» con el documento armado: chip «Calculado…»', /^Calculado/.test(await chip(page)), { chip: await chip(page) });
    } finally {
      await ctx.close();
    }
  }

  // ── 4. FHWA 0.3: abrir, editar una fila, recalcular ──────────────────────────────────────────────────────────────────────────────────
  {
    const { ctx, page } = await open();
    try {
      await openFile(page, 'mb3a-fhwa-ejemplo-1.ogw.json', FHWA);
      await page.waitForFunction(() => /Documento abierto/.test(document.body.innerText), null, { timeout: 60000 });
      await loaded(page);
      await calculate(page);
      const before = await docJson(page);
      await step(page, 'anclajes');
      const depth0 = await $(page, 'anchors.rows[0].depth').inputValue();
      check('4. FHWA 0.3: la fila 1 muestra su profundidad', depth0 === String(before.anchors.rows[0].depth).replace('.', ','), { depth0 });
      await type(page, 'anchors.rows[0].depth', 2.2);
      const after = await docJson(page);
      check('4. FHWA 0.3: editar la fila cambia solo su profundidad en el documento', after.anchors.rows[0].depth === 2.2 && same({ ...after, anchors: { ...after.anchors, rows: [] } }, { ...before, anchors: { ...before.anchors, rows: [] } }) && after.anchors.rows[1].depth === before.anchors.rows[1].depth, { antes: before.anchors.rows, despues: after.anchors.rows });
      check('4. FHWA 0.3: el resultado queda desactualizado', !/^Calculado/.test(await chip(page)) || /desactualizado/i.test(await page.locator('body').innerText()), { chip: await chip(page) });
      await calculate(page);
      check('4. FHWA 0.3: «Calcular» da el chip «Calculado…» con la fila editada', /^Calculado/.test(await chip(page)), { chip: await chip(page) });
    } finally {
      await ctx.close();
    }
  }

  // ── 5. «Ir al campo» de tres incidencias ───────────────────────────────────────────────────────────────────────────────────────────
  {
    const { ctx, page } = await open();
    try {
      await openFile(page, 'mb3a-fhwa-ejemplo-1.ogw.json', FHWA);
      await loaded(page);
      await step(page, 'anclajes');
      const FIELDS = [
        ['anchors.min_cover', '-1'],
        ['anchors.spacing', '0'],
        ['anchors.bond.factor_of_safety', '0'],
      ];
      for (const [p, v] of FIELDS) await type(page, p, v);
      await page.waitForSelector('.wall-error [role="button"], .wall-error button', { timeout: 5000 });
      const buttons = await page.locator('.wall-error button.wall-path-link').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
      check('5. Anclajes: tres incidencias, cada una con su botón «Ir al campo <ruta>»', FIELDS.every(([p]) => buttons.includes(`Ir al campo ${p}`)), { botones: buttons });
      const anchorsState = await stepInfo(page, 'anclajes');
      check('5. el paso Anclajes queda en estado «error» (la lista de pasos lo dice)', anchorsState.status === 'error', anchorsState);
      for (const [p] of [...FIELDS].reverse()) {
        await page.getByRole('button', { name: `Ir al campo ${p}`, exact: true }).click();
        const active = await page.evaluate(() => document.activeElement?.id ?? '');
        check(`5. «Ir al campo ${p}» enfoca su campo`, active === fid(p), { enfocado: active });
      }
      // Los errores asociados al campo (aria-describedby) y el campo marcado.
      const described = await page.evaluate((id) => {
        const el = document.getElementById(id);
        const target = el?.getAttribute('aria-describedby');
        return { invalid: el?.getAttribute('aria-invalid'), described: target, exists: target ? document.getElementById(target) !== null : false };
      }, fid('anchors.min_cover'));
      check('5. el campo con incidencia lleva aria-invalid y su error asociado con aria-describedby', described.invalid === 'true' && described.exists, described);
      // MB3-E15 E15-3: sin un resultado vigente, las incidencias locales ponen el chip en «N incidencias» (nok) con las primeras rutas en el título.
      const chipInfo = () => page.locator('[data-testid="run-status"]').evaluate((e) => ({ text: (e.textContent ?? '').trim(), tone: e.getAttribute('data-tone'), title: e.getAttribute('title') ?? '' }));
      const withIssues = await chipInfo();
      const nIssues = Number(/^(\d+) incidencias$/.exec(withIssues.text)?.[1] ?? 0);
      check('5. con las incidencias el chip dice «N incidencias» (nok), con las primeras rutas en el título (MB3-E15 E15-3)', nIssues >= 3 && withIssues.tone === 'nok' && /^Incidencias: anchors\./.test(withIssues.title) && (nIssues === 3 || / y \d+ más$/.test(withIssues.title)), withIssues);
      // Con un dato corregido, la incidencia se va.
      await type(page, 'anchors.min_cover', 4.5);
      const lessIssues = await chipInfo();
      check('5. corregir un valor baja el contador del chip en una incidencia', lessIssues.text === (nIssues - 1 === 1 ? '1 incidencia' : `${nIssues - 1} incidencias`), { antes: withIssues.text, despues: lessIssues.text });
      check('5. corregir el valor quita su incidencia', (await page.locator('.wall-error button.wall-path-link[aria-label="Ir al campo anchors.min_cover"]').count()) === 0, {});
    } finally {
      await ctx.close();
    }
  }

  // ── 5b. «Ir al campo» desde los resultados y a un campo oculto (U-05, U-06, U-07, U-10) ──────────────────────────────────────────────────
  {
    const { ctx, page } = await open();
    try {
      const FILA = readFileSync(new URL('../../../apps/web/src/wall/anchored/results/fixtures/fila_no_factible.ogw.json', import.meta.url));
      const LEVANTA = readFileSync(new URL('../../../apps/web/src/wall/anchored/results/fixtures/levantamiento.ogw.json', import.meta.url));
      const view = async (id) => {
        await page.locator(`#wa-view-${id}`).click();
        await page.waitForSelector(`#wa-view-${id}-panel`, { state: 'visible', timeout: 10000 });
      };
      const activeStep = () => page.evaluate(() => document.querySelector('#ua-side [id^="wa-tab-"][aria-selected="true"]')?.id ?? '');
      const focusOf = () => page.evaluate(() => ({ id: document.activeElement?.id ?? '', tag: document.activeElement?.tagName ?? '', insidePanel: !!document.activeElement?.closest('#ua-side [role="tabpanel"]') }));

      // Una fila no factible: el aviso lleva anchors.rows[i] y «Ir al campo» enfoca la fila (el elemento de la lista).
      await openFile(page, 'fila.ogw.json', FILA);
      await loaded(page);
      await calculate(page);
      await view('results');
      await page.waitForSelector('[data-testid="wall-results"] .wall-warnings', { timeout: 10000 });
      const rowButtons = await page.locator('[data-testid="wall-results"] .wall-warnings button.wall-path-link').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
      const rowLink = rowButtons.find((l) => /^Ir al campo anchors\.rows\[\d+\]$/.test(l ?? ''));
      check('5b. Resultados: el aviso de una fila no factible trae «Ir al campo anchors.rows[i]»', rowLink !== undefined, { botones: rowButtons });
      if (rowLink) {
        const rowPath = rowLink.replace('Ir al campo ', '');
        await page.getByRole('button', { name: rowLink, exact: true }).first().click();
        await page.waitForTimeout(200);
        const f = await focusOf();
        check(`5b. «Ir al campo ${rowPath}» abre Anclajes y enfoca la fila (no el primer campo del paso)`, (await activeStep()) === 'wa-tab-anclajes' && f.id === fid(rowPath) && f.tag === 'LI', { paso: await activeStep(), foco: f });
      }

      // La viga continua: wall.beam se corrige en Anclajes, no en Muro.
      await openFile(page, 'levanta.ogw.json', LEVANTA);
      await loaded(page);
      await calculate(page);
      await view('results');
      await page.waitForSelector('[data-testid="wall-results"] .wall-warnings', { timeout: 10000 });
      const beamBtn = page.locator('[data-testid="wall-results"] .wall-warnings button.wall-path-link[aria-label="Ir al campo wall.beam"]').first();
      check('5b. Resultados: el aviso de levantamiento trae «Ir al campo wall.beam»', (await beamBtn.count()) > 0, {});
      if ((await beamBtn.count()) > 0) {
        await step(page, 'muro');
        await beamBtn.click();
        await page.waitForTimeout(200);
        const f = await focusOf();
        check('5b. «Ir al campo wall.beam» lleva al paso Anclajes y enfoca un campo de él (no meta.id del paso Muro)', (await activeStep()) === 'wa-tab-anclajes' && f.insidePanel && f.id !== fid('meta.id'), { paso: await activeStep(), foco: f });
      }

      // Un campo oculto por su condición: muro pantalla con separación de perfiles (un JSON a mano): el formulario la oculta y la validación local la señala.
      const withSpacing = JSON.parse(FHWA.toString());
      withSpacing.wall.construction = 'diaphragm';
      withSpacing.wall.profile_spacing = 3;
      delete withSpacing.structure;
      await openFile(page, 'pantalla.ogw.json', Buffer.from(JSON.stringify(withSpacing)));
      await loaded(page);
      await step(page, 'muro');
      const hiddenLink = page.locator('.wall-error button.wall-path-link[aria-label="Ir al campo wall.profile_spacing"]');
      await hiddenLink.waitFor({ timeout: 10000 });
      check('5b. Muro: el campo de separación de perfiles está oculto con muro pantalla, y su incidencia trae «Ir al campo»', !(await page.locator('input#' + fid('wall.profile_spacing')).count()), {});
      await step(page, 'anclajes');
      await step(page, 'muro');
      await hiddenLink.click();
      await page.waitForTimeout(200);
      check('5b. «Ir al campo wall.profile_spacing» (oculto) enfoca la construcción, que gobierna la condición', (await focusOf()).id === fid('wall.construction'), await focusOf());
      // Y desde los resultados: Calcular con el documento rechazado por el motor deja su error con enlace.
      await calculateButton(page).click();
      await page.waitForTimeout(1500);
      const errLink = page.locator('[data-testid="wall-canvas"] [data-testid="rs-engine-error"] button.wall-path-link, [data-testid="wall-results"] [data-testid="wall-error"] button.wall-path-link').first();
      if ((await errLink.count()) > 0) {
        await step(page, 'anclajes');
        await errLink.click();
        await page.waitForTimeout(200);
        const f = await focusOf();
        check('5b. Lienzo: «Ir al campo» del error del motor sobre el campo oculto enfoca la construcción', (await activeStep()) === 'wa-tab-muro' && f.id === fid('wall.construction'), { paso: await activeStep(), foco: f });
      }

      // El selector de empotramiento lleva el id de su ruta y «Ir al campo wall.embedment» (aviso del motor) lo enfoca.
      await openFile(page, 'fhwa.ogw.json', FHWA);
      await loaded(page);
      await step(page, 'muro');
      check('5b. Muro: el selector del método de empotramiento lleva el id de su ruta (wall.embedment.method)', (await $(page, 'wall.embedment.method').evaluate((e) => e.tagName)) === 'SELECT', {});
      await calculate(page);
      await view('results');
      await page.getByRole('button', { name: 'Ir al campo wall.embedment', exact: true }).first().click();
      await page.waitForTimeout(200);
      check('5b. «Ir al campo wall.embedment» enfoca el selector del método de empotramiento', (await focusOf()).id === fid('wall.embedment.method'), await focusOf());

      // U-10: la cohesión fija con un valor distinto de 0 lleva su error en aria-describedby y aria-invalid.
      const cohesive = JSON.parse(JSON.stringify(withSpacing));
      delete cohesive.wall.profile_spacing;
      cohesive.ground.strata[0].cohesion = 5;
      await openFile(page, 'cohesion.ogw.json', Buffer.from(JSON.stringify(cohesive)));
      await loaded(page);
      await step(page, 'suelo');
      const coh = await page.evaluate((id) => {
        const el = document.getElementById(id);
        const ids = (el?.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean);
        return { invalid: el?.getAttribute('aria-invalid'), ids, exist: ids.map((i) => document.getElementById(i) !== null), errorText: ids.some((i) => /-error-\d+$/.test(i)) };
      }, fid('ground.strata[0].cohesion'));
      check('5b. la cohesión fija con un valor ≠ 0: aria-invalid, y aria-describedby con la pista y el error (todos existen)', coh.invalid === 'true' && coh.errorText && coh.exist.length >= 2 && coh.exist.every(Boolean), coh);
    } finally {
      await ctx.close();
    }
  }

  // ── 5c. «Ir al campo» a su destino exacto (MB3-E14 C1-5): `basal`, `structure.catalog` oculto, `ultimate_transfer` con la tabla 6 y las rutas raíz ───────────────
  {
    const { ctx, page } = await open();
    try {
      const activeStep = () => page.evaluate(() => document.querySelector('#ua-side [id^="wa-tab-"][aria-selected="true"]')?.id ?? '');
      const focusOf = () => page.evaluate(() => ({ id: document.activeElement?.id ?? '', tag: document.activeElement?.tagName ?? '', tabindex: document.activeElement?.getAttribute('tabindex') ?? '', text: (document.activeElement?.textContent ?? '').trim().slice(0, 30) }));

      // `basal`: los avisos de fondo del informe llevan al selector del método, no a «Quitar la revisión de fondo».
      await openFile(page, 'tres-filas.ogw.json', FIXTURE);
      await loaded(page);
      await calculate(page);
      await page.locator('#wa-view-results').click();
      await page.waitForSelector('[data-testid="wall-results"] .wall-warnings', { timeout: 10000 });
      const basalLink = page.locator('[data-testid="wall-results"] .wall-warnings button.wall-path-link[aria-label="Ir al campo basal"]').first();
      check('5c. Resultados: los avisos de fondo traen «Ir al campo basal»', (await basalLink.count()) > 0, {});
      await step(page, 'muro');
      await basalLink.click();
      await page.waitForTimeout(250);
      const basal = await focusOf();
      check('5c. «Ir al campo basal» abre Fondo y enfoca el selector del método (no «Quitar la revisión de fondo»)', (await activeStep()) === 'wa-tab-fondo' && basal.id === fid('basal.method') && basal.tag === 'SELECT', { paso: await activeStep(), foco: basal });

      // Un error del motor en cada ruta: se abre el documento con la mutación, se calcula y se pulsa el primer «Ir al campo <ruta>» del Lienzo o de los Resultados.
      const base = JSON.parse(FHWA.toString());
      const CASES = [
        ['meta', (d) => (d.meta.bogus = 1), 'wa-tab-muro', fid('meta'), 'H3'],
        ['wall', (d) => (d.wall.bogus = 1), 'wa-tab-muro', fid('wall'), 'H3'],
        ['ground', (d) => (d.ground.bogus = 1), 'wa-tab-suelo', fid('ground'), 'H3'],
        ['anchors', (d) => (d.anchors.bogus = 1), 'wa-tab-anclajes', fid('anchors'), 'H3'],
        ['anchors.bond.ultimate_transfer', (d) => (d.anchors.bond.ultimate_transfer = { table: 'fhwa_table_6', soil: 'sand', density: 'zzz' }), 'wa-tab-anclajes', fid('anchors.bond.ultimate_transfer'), 'SELECT'],
        ['anchors.rows[0].bond.ultimate_transfer', (d) => (d.anchors.rows[0].bond = { ultimate_transfer: { table: 'fhwa_table_6', soil: 'sand', density: 'zzz' } }), 'wa-tab-anclajes', fid('anchors.rows[0].bond.ultimate_transfer'), 'SELECT'],
        ['structure.catalog', (d) => { d.wall.construction = 'diaphragm'; d.structure = { steel_yield: 355, allowable_ratio: 0.6, catalog: 'builtin_w_shapes' }; }, 'wa-tab-seccion', fid('structure.steel_yield'), 'INPUT'],
      ];
      for (const [route, change, tab, id, tag] of CASES) {
        const d = JSON.parse(JSON.stringify(base));
        change(d);
        await openFile(page, `error-${route.replace(/[^a-z0-9]+/gi, '-')}.ogw.json`, Buffer.from(JSON.stringify(d)));
        await loaded(page);
        await step(page, 'fondo');
        await calculateButton(page).click();
        const link = page.getByRole('button', { name: `Ir al campo ${route}`, exact: true }).first();
        if (!(await link.waitFor({ timeout: 6000 }).then(() => true, () => false))) {
          check(`5c. «Ir al campo ${route}» está a la vista`, false, {});
          continue;
        }
        await link.click();
        await page.waitForTimeout(250);
        const f = await focusOf();
        const rootHeading = tag === 'H3';
        // MB3-E16 E16-6: el encabezado destino muestra su contorno con el foco que llega tras un clic (`:focus`, no solo `:focus-visible`).
        if (rootHeading) {
          const outline = await page.evaluate(() => {
            const cs = getComputedStyle(document.activeElement);
            return { style: cs.outlineStyle, width: cs.outlineWidth };
          });
          check(`5c. «Ir al campo ${route}»: el encabezado enfocado muestra su contorno de 2 px tras el clic (E16-6)`, outline.style !== 'none' && parseFloat(outline.width) >= 2, outline);
        }
        check(`5c. «Ir al campo ${route}» ${rootHeading ? 'enfoca el encabezado del paso (tabindex -1)' : 'enfoca el control exacto'}`, (await activeStep()) === tab && f.id === id && f.tag === tag && (!rootHeading || f.tabindex === '-1'), { paso: await activeStep(), esperado: { tab, id, tag }, foco: f });
      }
    } finally {
      await ctx.close();
    }
  }

  // ── 6. Axe, los dos temas y los dos anchos, en los seis pasos ───────────────────────────────────────────────────────────────────────
  for (const theme of ['light', 'dark']) {
    for (const width of [1440, 390]) {
      const tag = `${theme === 'dark' ? 'oscuro' : 'claro'} ${width} px`;
      const { ctx, page } = await open(theme, width, width === 390 ? 844 : 900);
      try {
        await openFile(page, 'tres-filas-napa-basal.ogw.json', FIXTURE);
        await page.waitForFunction(() => /Documento abierto/.test(document.body.innerText), null, { timeout: 60000 });
        await loaded(page);
        const bad = [];
        const wide = [];
        for (const id of ['muro', 'suelo', 'agua', 'anclajes', 'seccion', 'fondo']) {
          await step(page, id);
          await page.waitForTimeout(120);
          if (id === 'anclajes') {
            // Con el detalle de la fila 2 abierto, todos sus campos propios a la vista.
            await item(page, 'Fila 2').locator('summary').first().click().catch(() => {});
          }
          for (const v of await axeViolations(page)) bad.push(`${id}: ${v}`);
          const overflow = await page.evaluate(() => {
            const se = document.scrollingElement;
            const iw = window.innerWidth;
            const offenders = [...document.querySelectorAll('#ua-side *')].filter((e) => e.getClientRects().length > 0 && e.getBoundingClientRect().right > iw + 1 && !e.closest('svg')).slice(0, 3).map((e) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}`);
            return { sw: Math.max(se.scrollWidth, document.body.scrollWidth), iw, offenders };
          });
          if (overflow.sw > overflow.iw || overflow.offenders.length > 0) wide.push(`${id}: ${JSON.stringify(overflow)}`);
          if (id === 'anclajes' || id === 'suelo') await page.screenshot({ path: path.join(OUT, `editor-${id}-${theme}-${width}.png`), fullPage: true });
        }
        check(`6. ${tag}: axe sin violaciones serias ni críticas en los seis pasos`, bad.length === 0, { violaciones: bad.slice(0, 4) });
        check(`6. ${tag}: sin desborde horizontal en los seis pasos`, wide.length === 0, { desbordan: wide.slice(0, 3) });
      } catch (error) {
        check(`6. ${tag}: el recorrido termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 300) });
      } finally {
        await ctx.close();
      }
    }
  }

  check('sin errores de página ni de consola en todo el recorrido', errors.length === 0, { errores: errors.slice(0, 3) });
} catch (error) {
  check('el recorrido termina sin excepciones', false, { error: String(error?.message ?? error).slice(0, 400) });
} finally {
  await browser.close();
}
console.log(`RESUMEN OK=${passed} FAIL=${failed}`);
process.exit(failed === 0 ? 0 : 1);
