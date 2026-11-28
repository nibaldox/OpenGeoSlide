// M1-1 W-A · juntas desde la interfaz (F8.5, F8.7, F8.11): hasta 4 familias, cada una con buzamiento, «Buza hacia», A, B y su ley (Mohr-Coulomb
// con residual opcional, Barton-Bandis o curva τ–σ′n); el resumen de cada familia que se lee al entrar en su grupo; la exclusión con la
// moduladora; se guarda en 0.8, se calcula (con OGS_V08_ENGINE), se vuelve a abrir, se pasa a Hoek-Brown conservando las juntas y a imperial.
// Uso: ver m1_panel_lib.mjs.
import { lib, HAS_ENGINE, startPanel, simpleSlope, at, setField, saveDoc, textOf, linkedError, danglingAria, calcAndCompare, reopenSame, recalcSame, finish } from './m1_panel_lib.mjs';
const { launchTap, tab, step, shot } = lib;

const { browser, page } = await launchTap();
await startPanel(page);
const id = await simpleSlope(page);
const M = `Material ${id}`;
const J = (k, suffix) => `/materials/0/joints/${k}/${suffix}`;
const addFamily = () => page.getByRole('button', { name: `${M}: agregar una familia de juntas`, exact: true });
const summaryOf = async (k) => ({ text: await textOf(page, `joint-summary-${k}`), state: await page.locator(`[data-testid="joint-summary-${k}"]`).getAttribute('data-state') });
const jointsOf = async (name) => (await saveDoc(page, name)).doc.materials[0].joints;

// El talud y el sentido del deslizamiento: la familia 1 buza hacia donde baja el talud (aflora en la cara).
const d0 = (await saveDoc(page, 'm1-juntas-0')).doc;
const pts = d0.regions.flatMap((r) => r.polygon);
const top = Math.max(...pts.map((p) => p[1]));
const xTop = pts.filter((p) => p[1] === top).map((p) => p[0]);
const xAll = pts.map((p) => p[0]);
const crestRight = (Math.min(...xTop) + Math.max(...xTop)) / 2 > (Math.min(...xAll) + Math.max(...xAll)) / 2;
const downhill = crestRight ? 'left' : 'right';
const uphill = crestRight ? 'right' : 'left';
const base = HAS_ENGINE ? await lib.checkReport(page) : null;

// 1. El bloque y una familia nueva: borrador hasta estar completa
step('el bloque «Juntas» está en Mohr-Coulomb, con su ayuda (marco del modelo) y sin familias', (await page.locator('[data-testid="joints-block"] > .ep-block-title').textContent()) === 'Juntas' && /El buzamiento y su sentido se dan en la sección tal como se dibuja \(el marco del modelo\)/.test(await page.locator('[data-testid="joints-block"]').textContent()) && (await page.locator('[data-testid^="joint-summary-"]').count()) === 0);
await addFamily().focus();
await page.keyboard.press('Enter');
await page.waitForSelector(`[data-path="${J(0, 'dip')}"]`);
const s0 = await summaryOf(0);
step('la familia nueva es un borrador: su resumen dice qué falta', s0.state === 'pending' && /Familia 1: faltan datos o hay un valor fuera de rango/.test(s0.text), s0);
const dir = await at(page, J(0, 'dip_direction')).evaluate((el) => ({ value: el.value, invalid: el.getAttribute('aria-invalid'), first: el.options[0].textContent, label: document.querySelector(`label[for="${el.id}"]`)?.textContent ?? '' }));
step('«Buza hacia» no trae un sentido por defecto: hay que elegirlo, y lo dice', dir.value === '' && dir.invalid === 'true' && /Elija el sentido/.test(dir.first) && dir.label.replace(/\s+/g, ' ').trim() === `${M}, familia 1: Buza hacia`, dir);
// Mientras la familia está incompleta no entra al modelo: la tarjeta queda con cambios sin aplicar y «Guardar» no está disponible.
await lib.openMenu(page, 'Archivo');
const guardar = await page.getByRole('button', { name: 'Guardar', exact: true }).evaluate((b) => ({ disabled: b.disabled || b.getAttribute('aria-disabled') === 'true', title: b.title }));
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
step('la familia incompleta no entra al modelo: la tarjeta queda pendiente y «Guardar» no está disponible', (await page.locator('[data-testid="material-pending"]').count()) === 1 && guardar.disabled, guardar);

// 2. Familia 1, Mohr-Coulomb: buzamiento, sentido, ventana y resistencia
await setField(page, J(0, 'dip'), '30');
await at(page, J(0, 'dip_direction')).selectOption(downhill);
await setField(page, J(0, 'a'), '10');
await setField(page, J(0, 'b'), '25');
await setField(page, J(0, 'strength/cohesion'), '2');
await setField(page, J(0, 'strength/friction_angle'), '20');
const F1 = { dip: 30, dip_direction: downhill, a: 10, b: 25, strength: { model: 'mohr_coulomb', cohesion: 2, friction_angle: 20 } };
const j1 = await jointsOf('m1-juntas-2');
step('con sus datos completos la familia 1 entra al modelo', JSON.stringify(j1) === JSON.stringify([F1]), { j1 });
const s1 = await summaryOf(0);
const side = downhill === 'left' ? 'la izquierda' : 'la derecha';
step('el resumen de la familia 1 es una frase completa: buzamiento, sentido, ventana y ley', s1.state === 'ok' && s1.text.startsWith(`Familia 1: junta a 30° que buza hacia ${side}. Rige la junta si el ángulo entre la base de la dovela y la junta es de hasta 10°; entre 10° y 25° la resistencia pasa linealmente de la junta a la roca; desde 25° rige la roca. Ley de la junta:`), s1);
const group = await page.locator('[data-testid="joint-0"]').evaluate((f) => ({ tag: f.tagName, name: document.getElementById(f.getAttribute('aria-labelledby') ?? '')?.textContent.replace(/\s+/g, ' ').trim() ?? null, legends: f.querySelectorAll('legend').length, describedby: f.getAttribute('aria-describedby'), summaryId: f.querySelector('[data-testid="joint-summary-0"]')?.id }));
step('la familia es un grupo con nombre («Familia 1 de 1 de juntas»), descrito por su resumen (se lee al entrar)', group.tag === 'FIELDSET' && group.name === 'Familia 1 de 1 de juntas' && group.describedby === group.summaryId && Boolean(group.summaryId), group);
// Los recorridos de las fases anteriores enumeran los materiales con `fieldset.ep-card legend`: la tarjeta conserva una sola leyenda.
const legends = await page.$$eval('fieldset.ep-card', (l) => l.map((card) => [...card.querySelectorAll('legend')].map((x) => x.textContent.trim())));
step('la tarjeta del material conserva una sola leyenda (la suya), con juntas, residual y moduladora a la vista', legends.every((x) => x.length === 1 && x[0].startsWith('Material ')), { legends });

// 3. Familia 2, Barton-Bandis (escalón: A = B)
await addFamily().click();
await page.waitForSelector(`[data-path="${J(1, 'dip')}"]`);
await setField(page, J(1, 'dip'), '70');
await at(page, J(1, 'dip_direction')).selectOption(uphill);
await setField(page, J(1, 'a'), '5');
await setField(page, J(1, 'b'), '5');
await at(page, J(1, 'strength/model')).selectOption('barton_bandis');
await page.waitForSelector(`[data-path="${J(1, 'strength/jcs')}"]`);
step('al elegir la ley Barton-Bandis, la familia muestra φr, JRC y JCS y ya no c ni φ', (await at(page, J(1, 'strength/cohesion')).count()) === 0 && (await page.getByLabel(`${M}, familia 2: Resistencia de las paredes JCS (kPa)`, { exact: true }).count()) === 1);
await setField(page, J(1, 'strength/phi_r'), '26');
await setField(page, J(1, 'strength/jrc'), '6');
await setField(page, J(1, 'strength/jcs'), '40000');
const F2 = { dip: 70, dip_direction: uphill, a: 5, b: 5, strength: { model: 'barton_bandis', phi_r: 26, jrc: 6, jcs: 40000 } };
const s2 = await summaryOf(1);
step('el resumen de la familia 2 dice que es un escalón y nombra la ley', s2.state === 'ok' && /escalón, sin transición/.test(s2.text) && /Barton-Bandis/.test(s2.text), s2);
step('la familia Barton-Bandis tiene su gráfico con nombre propio', (await page.locator('[data-testid="joint-1"] svg[role="img"] title').textContent()) === `${M}, familia 2: gráfico de la envolvente de Barton-Bandis`);

// 4. Familia 3, curva τ–σ′n
await addFamily().click();
await page.waitForSelector(`[data-path="${J(2, 'dip')}"]`);
await setField(page, J(2, 'dip'), '12');
await at(page, J(2, 'dip_direction')).selectOption(downhill);
await setField(page, J(2, 'a'), '0');
await setField(page, J(2, 'b'), '8');
await at(page, J(2, 'strength/model')).selectOption('shear_normal');
await page.waitForSelector(`[data-path="${J(2, 'strength/strength_curve/1/0')}"]`);
step('al elegir la ley «Curva τ–σ′n», la familia muestra su tabla con una fila por llenar', (await at(page, J(2, 'strength/strength_curve/1/0')).inputValue()) === '' && (await at(page, J(2, 'strength/strength_curve/0/0')).getAttribute('aria-label')) === `${M}, familia 3: Curva τ–σ′n, fila 1, σ′n`);
await at(page, J(2, 'strength/strength_curve/1/0')).fill('500');
await at(page, J(2, 'strength/strength_curve/1/1')).fill('260');
await at(page, J(2, 'strength/strength_curve/1/1')).press('Enter');
await page.waitForTimeout(80);
await page.getByRole('button', { name: `${M}, familia 3: Curva τ–σ′n, agregar una fila después de la fila 1`, exact: true }).click();
await page.waitForTimeout(80);
await setField(page, J(2, 'strength/strength_curve/1/0'), '50');
await setField(page, J(2, 'strength/strength_curve/1/1'), '30');
const F3 = { dip: 12, dip_direction: downhill, a: 0, b: 8, strength: { model: 'shear_normal', strength_curve: [[0, 0], [50, 30], [500, 260]] } };

// 5. Familia 4, Mohr-Coulomb con residual
await addFamily().click();
await page.waitForSelector(`[data-path="${J(3, 'dip')}"]`);
await setField(page, J(3, 'dip'), '0');
await at(page, J(3, 'dip_direction')).selectOption(uphill);
await setField(page, J(3, 'a'), '0');
await setField(page, J(3, 'b'), '90');
await setField(page, J(3, 'strength/cohesion'), '3');
await setField(page, J(3, 'strength/friction_angle'), '24');
await page.getByLabel(`${M}, familia 4: Definir la resistencia residual de la junta`, { exact: true }).check();
await page.waitForSelector(`[data-path="${J(3, 'strength/residual/cohesion')}"]`);
await setField(page, J(3, 'strength/residual/cohesion'), '1');
await at(page, J(3, 'strength/residual/friction_angle')).fill('30');
const resError = await linkedError(page, J(3, 'strength/residual/friction_angle'));
step('la residual de una junta no puede superar su pico: el error nombra la familia', resError !== null && /Familia 4, ángulo de fricción residual/.test(resError) && /no mayor que el ángulo de fricción de pico/.test(resError), { resError });
await setField(page, J(3, 'strength/residual/friction_angle'), '18');
const F4 = { dip: 0, dip_direction: uphill, a: 0, b: 90, strength: { model: 'mohr_coulomb', cohesion: 3, friction_angle: 24, residual: { cohesion: 1, friction_angle: 18 } } };
const j4 = await jointsOf('m1-juntas-3');
step('las cuatro familias, con las tres leyes, están en el modelo', JSON.stringify(j4) === JSON.stringify([F1, F2, F3, F4]), { j4 });

// 6. Límite de 4 y exclusión con la moduladora (F8.7)
const full = await addFamily().evaluate((b) => ({ disabled: b.disabled, title: b.title, note: document.getElementById(b.getAttribute('aria-describedby') ?? '')?.textContent ?? null }));
step('con 4 familias, «Agregar una familia de juntas» queda deshabilitado y dice por qué', full.disabled && full.title === 'Un material admite hasta 4 familias de juntas' && full.note === 'Un material admite hasta 4 familias de juntas.', full);
const box = page.getByLabel(`${M}: Modular la resistencia según la inclinación de la base`, { exact: true });
const blockedNote = await textOf(page, 'anisotropy-blocked');
const boxDesc = await box.evaluate((el) => (el.getAttribute('aria-describedby') ?? '').split(/\s+/).map((i) => document.getElementById(i)?.getAttribute('data-testid')).filter(Boolean));
step('con juntas, la casilla de la moduladora queda deshabilitada y enlaza el motivo (F8.7)', (await box.isDisabled()) && /no admite juntas y anisotropía por inclinación de la base a la vez/.test(blockedNote ?? '') && boxDesc.includes('anisotropy-blocked'), { blockedNote, boxDesc });

// 7. Rangos: el error nombra la familia y no llega al modelo
await at(page, J(1, 'dip')).fill('95');
const dipError = await linkedError(page, J(1, 'dip'));
step('buzamiento 95 en la familia 2: inválido, y el resumen de esa familia (no el de las demás) pasa a pendiente', dipError !== null && /Familia 2, buzamiento: debe estar entre 0 y 90/.test(dipError) && (await summaryOf(1)).state === 'pending' && (await summaryOf(0)).state === 'ok', { dipError });
await at(page, J(1, 'dip')).press('Escape');
await at(page, J(0, 'b')).fill('5');
const windowError = await linkedError(page, J(0, 'b'));
step('B menor que A en la familia 1: inválido', windowError !== null && /Familia 1/.test(windowError), { windowError });
await at(page, J(0, 'b')).press('Escape');
await shot(page, 'm1-panel-juntas');
step('ningún aria-describedby ni aria-labelledby apunta a un id que no existe', (await danglingAria(page)).length === 0, { ids: await danglingAria(page) });

// 8. Quitar una familia
await page.getByRole('button', { name: `${M}: quitar la familia 4 de juntas`, exact: true }).click();
await page.waitForTimeout(100);
step('«Quitar la familia 4» la saca y vuelve a habilitar «Agregar»', (await page.locator('[data-testid^="joint-summary-"]').count()) === 3 && !(await addFamily().isDisabled()) && (await page.locator('[data-testid="joint-2"] > .ep-block-title').textContent()).replace(/\s+/g, ' ').trim() === 'Familia 3 de 3 de juntas');

// 9. Guardar, calcular y reabrir
const saved = await saveDoc(page, 'm1-juntas-4');
step('guardado en la versión 0.8 con las tres familias en el material Mohr-Coulomb', saved.doc.version === '0.8' && saved.doc.materials[0].model === 'mohr_coulomb' && JSON.stringify(saved.doc.materials[0].joints) === JSON.stringify([F1, F2, F3]), { version: saved.doc.version });
const report = await calcAndCompare(page, 'Juntas', saved);
if (report) {
  // El lienzo con el resultado: el achurado de las tres familias y las bases gobernadas sobre la superficie crítica.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  step('el lienzo dibuja el achurado de las juntas y marca las bases gobernadas del resultado', (await page.locator('[data-layer="joints"]').count()) === 1 && (await page.locator('[data-governed-base]').count()) > 0, { bases: await page.locator('[data-governed-base]').count() });
  await shot(page, 'm1-panel-juntas-resultado');
}
if (report && base) {
  const governed = (report.results[0]?.strength?.slices ?? []).filter((e) => e.law === 'joint');
  step('el informe marca las bases que gobierna una junta, con su familia y su fracción de roca t < 1', governed.length > 0 && governed.every((e) => Number.isInteger(e.joint) && e.joint >= 0 && e.joint < 3 && e.rock_fraction >= 0 && e.rock_fraction < 1), { n: governed.length, familias: [...new Set(governed.map((e) => e.joint))] });
  for (const r of report.results) {
    const r0 = base.results.find((x) => x.method === r.method);
    step(`Juntas: ${r.method}: con juntas más débiles que la roca, el FS no sube y la crítica cambia o baja`, r.fos <= r0.fos, { sin: r0.fos, con: r.fos });
  }
}
await reopenSame(page, 'Juntas', saved, 'm1-juntas-5');
await tab(page, 'Materiales');
const shown = { n: await page.locator('[data-testid^="joint-summary-"]').count(), dip: await at(page, J(0, 'dip')).inputValue(), dir: await at(page, J(0, 'dip_direction')).inputValue(), law2: await at(page, J(1, 'strength/model')).inputValue(), jcs: await at(page, J(1, 'strength/jcs')).inputValue(), curve: await at(page, J(2, 'strength/strength_curve/2/1')).inputValue(), states: [(await summaryOf(0)).state, (await summaryOf(1)).state, (await summaryOf(2)).state] };
step('reabierto, el panel muestra las tres familias con sus valores y sus resúmenes', shown.n === 3 && shown.dip === '30' && shown.dir === downhill && shown.law2 === 'barton_bandis' && shown.jcs === '40000' && shown.curve === '260' && shown.states.every((s) => s === 'ok'), shown);
await recalcSame(page, 'Juntas', report);

// 10. Hoek-Brown conserva las juntas
await page.getByLabel(`${M}: Modelo`).selectOption('hoek_brown');
await page.waitForSelector('[data-path="/materials/0/gsi"]');
step('al pasar a Hoek-Brown, las juntas siguen en el formulario (el modelo las admite)', (await page.locator('[data-testid^="joint-summary-"]').count()) === 3 && (await page.locator('[data-testid="anisotropy-block"]').count()) === 0);
await setField(page, '/materials/0/ucs', '20000');
await setField(page, '/materials/0/gsi', '45');
await setField(page, '/materials/0/mi', '10');
await setField(page, '/materials/0/disturbance', '0,7');
const hb = await saveDoc(page, 'm1-juntas-6');
step('Hoek-Brown con las tres familias se guarda en 0.8, sin c ni φ', hb.doc.materials[0].model === 'hoek_brown' && JSON.stringify(hb.doc.materials[0].joints) === JSON.stringify([F1, F2, F3]) && !('cohesion' in hb.doc.materials[0]) && hb.doc.version === '0.8', { m: hb.doc.materials[0] });
const reportHb = await calcAndCompare(page, 'Juntas sobre Hoek-Brown', hb);
if (reportHb) step('con la roca Hoek-Brown, una base gobernada por una junta lleva solo la entrada de la junta', (reportHb.results[0]?.strength?.slices ?? []).some((e) => e.law === 'joint'), { leyes: [...new Set((reportHb.results[0]?.strength?.slices ?? []).map((e) => e.law))] });

// 11. Imperial: las cohesiones, el JCS y la curva de las juntas se convierten; los ángulos no
await tab(page, 'Proyecto');
await at(page, '/units').selectOption('imperial');
await page.getByRole('button', { name: /Convertir los valores/ }).click();
await page.waitForTimeout(300);
const imp = (await saveDoc(page, 'm1-juntas-7')).doc.materials[0].joints;
const k = 20.885434;
const near = (a, b) => Math.abs(a - b) <= 1e-5 * Math.max(1, Math.abs(b));
step('en imperial: cohesión de la junta, JCS y las dos columnas de la curva a psf; buzamiento, A, B, φ, φr y JRC igual', near(imp[0].strength.cohesion, 2 * k) && imp[0].strength.friction_angle === 20 && imp[0].dip === 30 && imp[0].a === 10 && imp[0].b === 25 && near(imp[1].strength.jcs, 40000 * k) && imp[1].strength.phi_r === 26 && imp[1].strength.jrc === 6 && near(imp[2].strength.strength_curve[2][0], 500 * k) && near(imp[2].strength.strength_curve[2][1], 260 * k), { imp });

await finish(browser, page);
