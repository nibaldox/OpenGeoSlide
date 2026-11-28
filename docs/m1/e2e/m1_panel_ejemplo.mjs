// M1-1 W-A fase B · el ejemplo de demostración `rajo_estratificado` desde el selector de ejemplos (07_CONTRATOS_M1.md E18h §1, F8.13): está en
// «Archivo ▸ Ejemplos» como destacado («Rajo con juntas») y en la lista, en la categoría «Con juntas o anisotropía», con el rótulo de su id y
// el título del archivo; se abre como modelo (macizo Hoek-Brown con dos familias de juntas), se calcula con el motor de la 0.8 y da lo mismo
// que `ogs analyze examples/rajo_estratificado.ogs.json`; guardado, es el mismo modelo. No es un caso de verificación: no tiene comprobaciones,
// la vista «Casos de verificación» no lo lista y su aviso de apertura no habla de comprobaciones (E18j §3 y §4).
// Uso: ver m1_panel_lib.mjs.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { lib, REPO, HAS_ENGINE, startPanel, saveDoc, sameJson, panelErrors, finish } from './m1_panel_lib.mjs';
const { launchTap, tab, step, shot, openMenu } = lib;

const file = path.join(REPO, 'examples/rajo_estratificado.ogs.json');
const model = JSON.parse(readFileSync(file, 'utf8'));
const KEY = 'example:rajo_estratificado';
const LABEL = `${model.meta.id}: ${model.meta.title}`;
const SELECT = 'select[aria-label="Abrir un caso publicado como modelo"]';

const { browser, page } = await launchTap();
await startPanel(page);

// 1. En el selector: destacado y en su categoría
await openMenu(page, 'Archivo');
const option = await page.locator(`${SELECT} option[value="${KEY}"]`).evaluateAll((l) => l.map((o) => ({ text: o.textContent, group: o.closest('optgroup')?.label ?? null })));
step('el ejemplo está en la lista con la clave example:rajo_estratificado y el rótulo «id: título del archivo»', option.length === 1 && option[0].text === LABEL, { option, LABEL });
step('está en la categoría «Con juntas o anisotropía»', /^Con juntas o anisotropía \(\d+\)$/.test(option[0]?.group ?? ''), { group: option[0]?.group });
const groupIds = await page.locator(`${SELECT} optgroup[label^="Con juntas o anisotropía"] option`).evaluateAll((l) => l.map((o) => o.textContent.split(':')[0]));
step('comparte la categoría con los casos publicados con juntas, y va después de ellos', groupIds.length > 1 && groupIds[groupIds.length - 1] === 'rajo_estratificado', { groupIds });
const featured = await page.locator('button.ex-feat').evaluateAll((l) => l.map((b) => b.textContent.replace(/\s+/g, ' ').trim()));
const mine = featured.find((t) => t.includes('rajo_estratificado')) ?? '';
step('es el último de los ejemplos destacados, con el rótulo «Rajo con juntas»', featured.length > 1 && featured[featured.length - 1] === mine && mine.startsWith('Rajo con juntas') && mine.includes(model.meta.title), { mine, n: featured.length });
const filter = page.getByRole('searchbox', { name: 'Filtrar ejemplos por id o título' });
await filter.fill('rajo');
const count = (await page.locator('[data-testid="example-count"]').textContent()).trim();
const filtered = await page.locator(`${SELECT} option`).evaluateAll((l) => l.map((o) => o.value).filter((v) => v !== ''));
step('el filtro «rajo» lo deja solo en la lista', filtered.length === 1 && filtered[0] === KEY && /^1 de \d+ ejemplos$/.test(count), { filtered, count });
await shot(page, 'm1-panel-ejemplo-selector');

// 2. Abrirlo con el teclado: Intro en el filtro abre el único resultado
await filter.press('Enter');
const dlg = page.locator('[data-testid="confirm-dialog"]');
try { await dlg.waitFor({ state: 'visible', timeout: 1200 }); await dlg.getByRole('button', { name: 'Descartar cambios', exact: true }).click(); } catch {}
await page.waitForFunction((t) => (document.querySelector('.ea-status strong')?.textContent ?? '').includes(t), model.meta.title.slice(0, 20), { timeout: 15000 });
const status = (await page.locator('.ea-status strong').first().textContent()).trim();
step('se abre como modelo, con el título del archivo', status.includes(model.meta.title), { status });
// E18j §4: el aviso de apertura de una demostración no habla de comprobaciones publicadas (no tiene ninguna que descartar).
const notices = await page.locator('[data-testid="notices"] li').allInnerTexts();
const opened = notices.map((t) => t.replace(/\s+/g, ' ').trim()).find((t) => t.includes('abierto como modelo')) ?? '';
step('el aviso dice «Ejemplo rajo_estratificado abierto como modelo.», sin «se descartan sus comprobaciones publicadas»', opened.includes('Ejemplo rajo_estratificado abierto como modelo.') && !/comprobaciones/.test(opened), { opened, notices });

// 3. El panel muestra el macizo con sus dos familias
await tab(page, 'Materiales');
const card = await page.locator('fieldset.ep-card').first().evaluate((c) => ({ legend: c.querySelector('legend')?.textContent.trim(), model: c.querySelector('select')?.value, joints: c.querySelectorAll('[data-testid^="joint-summary-"]').length, states: [...c.querySelectorAll('[data-testid^="joint-summary-"]')].map((s) => s.getAttribute('data-state')), laws: [...c.querySelectorAll('[data-path$="/strength/model"]')].map((s) => s.value), pending: c.querySelectorAll('[data-testid="material-pending"]').length }));
const jointsFile = model.materials[0].joints;
step('el macizo es Hoek-Brown con las dos familias del archivo (Barton-Bandis y Mohr-Coulomb), sin borradores ni errores', card.model === 'hoek_brown' && card.joints === jointsFile.length && card.states.every((s) => s === 'ok') && JSON.stringify(card.laws) === JSON.stringify(jointsFile.map((j) => j.strength.model)) && card.pending === 0 && (await panelErrors(page)).length === 0, { card, errores: await panelErrors(page) });
const s1 = (await page.locator('[data-testid="joint-summary-0"]').textContent()).replace(/\s+/g, ' ').trim();
step('el resumen de la familia 1 dice el buzamiento y el sentido del archivo', s1.includes(`junta a ${String(jointsFile[0].dip).replace('.', ',')}° que buza hacia ${jointsFile[0].dip_direction === 'left' ? 'la izquierda' : 'la derecha'}`) && /Barton-Bandis/.test(s1), { s1 });

// 4. Guardar: el mismo modelo, en 0.8
const saved = await saveDoc(page, 'm1-ejemplo-1');
step('guardado sin tocar nada, es el modelo de examples/ en la versión 0.8', saved.doc.version === '0.8' && sameJson(saved.doc, model), { version: saved.doc.version });

// 5. Calcular: lo mismo que la CLI con el archivo de examples/
if (HAS_ENGINE) {
  const report = await lib.checkReport(page, 240000);
  const cli = lib.cli(file);
  const cmp = lib.compare(report, cli.results);
  step('la web calcula el ejemplo y la CLI acepta el archivo de examples/', cli.code === 0 && cmp.length === model.analysis.methods.length && cmp.length > 0, { error: report.error, cli: cli.out.slice(0, 300), n: cmp.length });
  for (const r of cmp) step(`${r.method}: FS web = FS de ogs analyze examples/rajo_estratificado.ogs.json (|Δ|rel ≤ 1e-9; ${r.status}; FS ${r.web})`, r.same && r.web !== null, r);
  const governed = (report.results?.[0]?.strength?.slices ?? []).filter((e) => e.law === 'joint' || e.joint !== undefined && e.joint !== null);
  const entries = report.results?.[0]?.strength?.slices ?? [];
  step('el informe trae la resistencia de cada base y hay bases gobernadas por una junta', entries.length > 0 && governed.length > 0, { bases: entries.length, gobernadas: governed.length, muestra: entries.slice(0, 2) });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  step('el lienzo dibuja el achurado de las juntas y marca bases gobernadas', (await page.locator('[data-layer="joints"]').count()) === 1 && (await page.locator('[data-governed-base]').count()) > 0, { capa: await page.locator('[data-layer="joints"]').count(), bases: await page.locator('[data-governed-base]').count() });
  await shot(page, 'm1-panel-ejemplo-resultado');
} else console.log('PENDIENTE (OGS_V08_ENGINE): calcular el ejemplo y compararlo con la CLI necesita el motor con la 0.8');

// 6. No es un caso de verificación: el archivo no tiene comprobaciones, y la vista «Casos de verificación» no lo lista (E18j §3). Sigue en
//    el selector de ejemplos del editor (paso 1).
step('el archivo de examples/ no tiene comprobaciones (es un modelo, no un caso)', !('checks' in model) && model.format === 'opengeoslide');
await lib.showView(page, 'Casos');
const caseOptions = await page.locator('.cases-view select').first().locator('option').evaluateAll((l) => l.map((o) => ({ value: o.value, id: o.textContent.split(':')[0] })));
const nIncluidos = Number(/Casos convertidos e incluidos: \*\*(\d+)\*\*/.exec(readFileSync(path.join(REPO, 'verification/cases/INDEX.md'), 'utf8'))?.[1]);
step('«Casos de verificación» lista solo los casos publicados (los del índice), sin la demostración', caseOptions.length === nIncluidos && !caseOptions.some((o) => o.value.startsWith('example:') || o.id === 'rajo_estratificado'), { n: caseOptions.length, indice: nIncluidos, demos: caseOptions.filter((o) => o.value.startsWith('example:')) });
await lib.showView(page, 'Lienzo');

await finish(browser, page);
