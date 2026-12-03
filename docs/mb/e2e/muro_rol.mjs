// Guion e2e del rol explícito del muro (MB-E35, puntos 3 a 7: el formato, el aviso, el predicado en dos modos, el editor sin forma de crear ni quitar el rol y el puente que lo
// escribe). Comprueba en Chrome, a 390 de ancho en oscuro y a 1440 en claro:
//   P. el documento del puente (talud desde FHWA): el archivo guardado trae `role: "rigid_wall"` en el material rígido (después de `name`), un solo material con rol y la versión 0.9,
//      y el motor (`ogs analyze`) lo acepta; la tarjeta del material con rol es de solo lectura y dice que es el muro rígido y que lo crea el diseño de muros (no hay ningún control
//      del rol); axe sin violaciones serias ni críticas en el panel.
//   A. el aviso `rigid_wall_crossed`: con una búsqueda que cruza el muro, la tabla de resultados, Diagnósticos, el informe PDF y el CSV lo muestran por método con el nombre y el «n de m»
//      que sale de `slices[]` del motor (`ogs analyze` sobre el archivo guardado); el bloqueo del FS (chip, HUD, tabla) sigue como siempre.
//   S. un suelo propio de c′ = 5000 kPa y φ′ = 45° en un documento del puente: «Nuevo material» lo acepta, asignado al suelo retenido calcula sin bloqueo (ni chip, ni HUD, ni tabla,
//      ni nota del muro) y su FS es el del motor; el mismo archivo SIN rol (un archivo anterior al rol) conserva el bloqueo, y en él «Nuevo material» con 5000/45 se rechaza con el
//      texto de MB-E33.10.d.
//   R. abrir un archivo con `role` en la 0.8, o con otro valor, da el rechazo exacto del motor (el mismo texto que `ogs analyze`) y el documento no cambia.
//   E. el editor (con el gancho `window.__ogsStore`, ver OGS_URL_HOOK): el reductor rechaza, con «El rol de muro rígido solo lo crea el diseño de muros.», quitar el rol, crear un
//      material con rol (panel, paleta o pegado), agregárselo a otro material, duplicar el material con rol y reemplazar el documento sin el rol (importación «Reemplazar»); el rechazo
//      no toca el documento ni el historial y se ve como mensaje; cambiar las cifras del muro se rechaza con el texto de su tarjeta; «Nuevo material» con 5000/45 entra.
//   I. MB-E37.1: un círculo que pasa por el aire sobre el muro (sin una base de suelo en él) no bloquea el FS en ninguna de las seis salidas (chip, HUD, tabla, Informe, PDF y CSV), con rol y sin él
//      (criterio heredado), y su FS es el del motor; el mismo documento con el círculo que corta el muro sí bloquea en las seis.
//   Q. MB-E37.2: crear uno o dos suelos de 5000/45 en un documento del puente, reasignar la región del muro y pulsar «Quitar» sobre el muro sin uso: el rechazo nombra el muro y el suelo
//      (singular y plural, sin «_»); el diálogo de unidades sigue mandando a quitarlo; cambiado el suelo, el muro se quita.
//   C. MB-E37.3: «Ir al campo» de la nota `rigid_wall_crossed` en Diagnósticos enfoca el nombre del material con rol que la nota nombra (el del puente, y con dos materiales con rol el primero que
//      la superficie cruza), no el primer material de la lista.
//   X. axe a 390 en oscuro y a 1440 en claro, sin violaciones serias ni críticas, en el panel Materiales, los resultados y el informe, y ni errores de página ni de consola.
//
// Chrome headless con playwright-core (la carpeta OGS_Q lo tiene instalado, con axe-core); el PDF se lee con `pdftotext`.
// Uso: OGS_URL=http://127.0.0.1:5290/ OGS_URL_HOOK=http://127.0.0.1:5291/ OGS_Q=<carpeta con playwright-core y axe-core> OGS_BIN=<ogs> node docs/mb/e2e/muro_rol.mjs
// Variables: OGS_URL (por omisión http://127.0.0.1:5195/), OGS_URL_HOOK (el servidor de una copia con el gancho `window.__ogsStore`, el de `docs/fase3/w1f/e2e/build_hook.sh`;
// sin él el grupo E falla, no se omite), OGS_Q (por omisión $TMPDIR/mb-e2e/Q), OGS_BIN (la CLI `ogs`, por omisión target/release/ogs del repositorio; sin ella el guion falla en vez de
// saltarse el contraste con el motor), OGS_SOLO (recorridos tema-ancho, p. ej. `dark-390`), OGS_GRUPOS (los grupos que se corren: `p,a,s,r,e,i,q,c`; por omisión todos), OGS_CHROME, OUT (por omisión
// $TMPDIR/muro_rol). Salida: una línea OK/FAIL por comprobación y un RESUMEN. Código 0 si no hay FAIL.

import { createRequire } from 'node:module';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TMP = process.env.TMPDIR ?? os.tmpdir();
const Q = process.env.OGS_Q ?? path.join(TMP, 'mb-e2e', 'Q');
const requireQ = createRequire(path.join(Q, 'x.js'));
const { chromium } = requireQ('playwright-core');
const AXE = process.env.OGS_AXE ?? requireQ.resolve('axe-core/axe.min.js');
const BASE = process.env.OGS_URL ?? 'http://127.0.0.1:5195/';
const HOOK = process.env.OGS_URL_HOOK ?? null;
const OUT = process.env.OUT ?? path.join(TMP, 'muro_rol');
const CHROME = process.env.OGS_CHROME ?? '/usr/bin/google-chrome-stable';
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const OGS_BIN = process.env.OGS_BIN ?? fileURLToPath(new URL('../../../target/release/ogs', import.meta.url));
const GRUPOS = new Set((process.env.OGS_GRUPOS ?? 'p,a,s,r,e,i,q,c').split(','));
const SOLO = process.env.OGS_SOLO ? new Set(process.env.OGS_SOLO.split(',')) : null;
mkdirSync(OUT, { recursive: true });

const RECORRIDOS = [
  { tema: 'dark', w: 390, h: 844 },
  { tema: 'light', w: 1440, h: 900 },
];

// Los textos del contrato (MB-E35.1 a .3) y los de la protección heredada (MB-E33.9 y .10.d).
const TARJETA_ROL = 'Este material es el muro rígido: lo crea el diseño de muros y no se edita aquí. Para cambiar el muro, edítelo en el diseño de muros y vuelva a crear el talud.';
const RECHAZO_ROL = 'El rol de muro rígido solo lo crea el diseño de muros.';
const TARJETA_HEREDADA = 'Este material representa el muro (región rígida del puente). Para cambiar el muro, edítelo en el diseño de muros y vuelva a crear el talud.';
const RESERVADO =
  'c′ = 5000 kPa con φ′ = 45° (o el id «muro-rigido» con el nombre «Muro (región rígida)») está reservado al muro que crea el puente; use otro valor.';
// MB-E37.2: el rechazo de quitar el último material con rol cuando un suelo pasaría a leerse como el muro.
const COLA_QUITAR = '(c′ = 5000 kPa con φ′ = 45°, o el id y el nombre reservados)';
const QUITAR_UNO = (muro, suelo) => `Sin «${muro}» el modelo ya no tendría un material con rol, y «${suelo}» ${COLA_QUITAR} se leería como el muro: cambie antes ese material.`;
const QUITAR_VARIOS = (muro, a, b) => `Sin «${muro}» el modelo ya no tendría un material con rol, y «${a}» y «${b}» ${COLA_QUITAR} se leerían como el muro: cambie antes esos materiales.`;
const AVISO = (nombre, n, m) =>
  `La superficie pasa por el muro rígido «${nombre}» (${n} de ${m} bases): el FS de este método no vale para la estabilidad global; revise el modelo en el diseño de muros.`;
const CHIP_BLOQUEADO = 'Bloqueado: la superficie cruza el muro';
const HUD_BLOQUEADO = 'FS no válido para la estabilidad global';
const FS_NO_VALIDO_TABLA = 'FS no válido (cruza el muro)';

const results = [];
let failed = 0;
function check(name, ok, data = {}) {
  if (!ok) failed += 1;
  results.push({ name, ok, ...data });
  console.log(ok ? 'OK  ' : 'FAIL', name, JSON.stringify(data));
}
const errors = [];

if (!existsSync(OGS_BIN)) {
  check(`el motor de contraste existe (${OGS_BIN}): sin él no hay contraste con el motor`, false, {});
}

async function open(browser, { tema, w, h }, base = BASE) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: tema, acceptDownloads: true });
  await ctx.addInitScript((t) => {
    try {
      localStorage.setItem('ogs.onboarding.v1', 'seen');
      localStorage.setItem('ogs.theme.v1', t);
    } catch {
      /* sin almacenamiento */
    }
  }, tema);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  page.base = base;
  return { ctx, page };
}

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

/** Los «_» en el texto visible de la página, sin el contenido de `<code>`, `<pre>` ni `<textarea>`. */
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

const archivo = (page) => page.getByRole('button', { name: 'Archivo', exact: true });
const dialogo = (page) => page.locator('[data-testid="bridge-dialog"]');
const colapsar = (t) => t.replace(/\s+/g, ' ').trim();

async function esperar(page) {
  await page.waitForFunction(
    () => {
      const state = document.querySelector('[data-testid="result-summary"]')?.dataset.state;
      return (state === 'current' || state === 'error' || state === 'empty') && document.querySelector('[data-testid="calc-progress"]') === null;
    },
    null,
    { timeout: 90000 },
  );
  return page.locator('[data-testid="result-summary"]').getAttribute('data-state');
}
async function calcular(page) {
  await page.getByRole('button', { name: 'Calcular', exact: true }).click();
  return esperar(page);
}
async function abrirMuro(page) {
  await page.goto(`${page.base}?herramienta=muros`, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
}
/** FHWA calculado → «Revisar la estabilidad global…» → «Crear el talud»: el talud del puente (con origen vivo). */
async function taludDesdeMuro(page, file) {
  await abrirMuro(page);
  await archivo(page).click();
  await page.selectOption('#wall-example', file);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  const estado = await calcular(page);
  await archivo(page).click();
  await page.getByRole('button', { name: 'Revisar la estabilidad global…', exact: true }).click();
  await dialogo(page).waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForTimeout(250);
  await dialogo(page).getByRole('button', { name: 'Crear el talud', exact: true }).click();
  await page.waitForSelector('[data-testid="editor-app"]', { timeout: 30000 });
  await page.waitForTimeout(400);
  return estado;
}
async function abrirEditor(page) {
  await page.goto(page.base, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid="editor-app"]', { timeout: 60000 });
}
async function guardar(page, nombre) {
  await archivo(page).click();
  const [descarga] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: 'Guardar', exact: true }).click()]);
  const ruta = path.join(OUT, nombre);
  await descarga.saveAs(ruta);
  return ruta;
}
async function abrirArchivo(page, ruta) {
  await page.setInputFiles('[data-testid="file-open"]', ruta);
  await page.waitForTimeout(1000);
  const descartar = page.getByRole('button', { name: 'Descartar cambios', exact: true });
  if (await descartar.isVisible().catch(() => false)) await descartar.click();
  await page.waitForTimeout(500);
}
async function verMateriales(page) {
  await page.locator('#mode-edit').click();
  await page.locator('#ea-tab-materials').click();
  await page.waitForTimeout(300);
}
async function verResultados(page) {
  await page.locator('#view-results').click();
  await page.waitForTimeout(350);
}
async function poner(page, ruta, valor) {
  const campo = page.locator(`[data-path="${ruta}"]`);
  await campo.fill(valor);
  await campo.press('Tab');
}
/** Una búsqueda que cruza el muro (como en `muro_protegido.mjs`). */
async function cruzarElMuro(page) {
  await page.locator('#mode-edit').click();
  await page.locator('#ea-tab-search').click();
  await poner(page, '/analysis/search/entry/lo', '-8');
  await poner(page, '/analysis/search/entry/hi', '-2');
  await poner(page, '/analysis/search/exit/lo', '0,1');
  await poner(page, '/analysis/search/exit/hi', '3');
  await poner(page, '/analysis/search/max_radius_factor', '1,5');
}

const chipDeCabecera = (page) =>
  page.evaluate(() => {
    const c = document.querySelector('[data-testid="run-status"]');
    return { texto: c?.textContent.trim() ?? null, tono: c?.getAttribute('data-tone') ?? null };
  });
const hudDelLienzo = (page) =>
  page.evaluate(() => {
    const h = document.querySelector('[data-testid="result-summary"]');
    if (!h) return null;
    const metodos = [...h.querySelectorAll('[data-testid^="fs-"]')].filter((e) => !['fs-min', 'fs-min-method'].includes(e.getAttribute('data-testid')));
    return {
      bloqueado: h.getAttribute('data-wall-blocked'),
      estado: h.getAttribute('data-state'),
      fsMin: h.querySelector('[data-testid="fs-min"]')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
      metodos: metodos.map((e) => e.textContent.replace(/\s+/g, ' ').trim()),
      texto: h.textContent.replace(/\s+/g, ' ').trim(),
    };
  });
const tablaDeResultados = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="results-panel"] table[data-results-table] tbody tr')].map((tr) => ({
      metodo: tr.querySelector('td')?.textContent.trim() ?? '',
      invalido: tr.querySelector('td[data-fs-invalid]') !== null,
      fs: tr.children[1]?.innerText.replace(/\s+/g, ' ').trim() ?? '',
    })),
  );
/** Las notas del análisis de la tabla de resultados (`ul.notes`) y el texto de Diagnósticos, ya sin espacios repetidos. */
const notasDeLaTabla = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid="results-panel"] ul.notes li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim()));
const textoDeDiagnosticos = (page) => page.evaluate(() => (document.querySelector('[data-testid="diagnostics-status"]')?.closest('section')?.textContent ?? '').replace(/\s+/g, ' ').trim());

async function textoDelPdf(page, nombre) {
  await page.locator('#view-report').click();
  await page.waitForTimeout(300);
  const [descarga] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('#view-report-panel').getByRole('button', { name: /Generar PDF/ }).click()]);
  const archivoPdf = path.join(OUT, `${nombre}.pdf`);
  await descarga.saveAs(archivoPdf);
  return execFileSync('pdftotext', ['-enc', 'UTF-8', archivoPdf, '-'], { encoding: 'utf8' }).replace(/\s+/g, ' ');
}
async function textoDelCsv(page, nombre) {
  await page.locator('#view-report').click();
  await page.waitForTimeout(300);
  const [descarga] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.locator('#view-report-panel').getByRole('button', { name: 'Exportar CSV de resultados', exact: true }).click()]);
  const ruta = path.join(OUT, `${nombre}.csv`);
  await descarga.saveAs(ruta);
  return readFileSync(ruta, 'utf8');
}

/** El motor (`ogs analyze`) sobre un archivo: el informe, o el texto del error. */
function motor(ruta) {
  const r = spawnSync(OGS_BIN, ['analyze', ruta], { encoding: 'utf8', maxBuffer: 1 << 28 });
  return r.status === 0 ? { ok: true, informe: JSON.parse(r.stdout) } : { ok: false, error: `${r.stderr}${r.stdout}`.trim() };
}
/**
 * El cruce del muro de un método, medido en el informe del motor (MB-E35.7.a): una base es de suelo si no es de aire (peso, cohesión y tan φ no son todos cero), y del muro si su
 * `material` es el índice de un material con rol; n = bases de suelo en materiales con rol, m = bases de suelo del método, y el nombre es el del primer material de la lista con rol
 * que la superficie cruza. `null` si no hay cruce.
 */
function cruceDelMotor(materiales, resultado) {
  const rol = materiales.map((m) => m.role === 'rigid_wall');
  const suelo = resultado.slices.filter((s) => !(s.weight === 0 && s.cohesion === 0 && s.tan_phi === 0));
  const enMuro = suelo.filter((s) => rol[s.material]);
  if (enMuro.length === 0) return null;
  const primero = Math.min(...enMuro.map((s) => s.material));
  return { nombre: materiales[primero].name, n: enMuro.length, m: suelo.length };
}
const fsEsperado = (fs) => fs.toFixed(3).replace('.', ',');
const leer = (ruta) => JSON.parse(readFileSync(ruta, 'utf8'));
const NOMBRES_METODO = { bishop: 'Bishop', spencer: 'Spencer', morgenstern_price: 'Morgenstern-Price' };

/** La tarjeta del material con rol: `fieldset[data-protected]` con sus campos, el texto y el control del rol (que no debe existir). */
const tarjetaProtegida = (page) =>
  page.evaluate(() => {
    const card = document.querySelector('fieldset[data-protected="true"]');
    if (!card) return null;
    const inputs = [...card.querySelectorAll('input')];
    const note = card.querySelector('[data-testid="material-protected"]');
    return {
      legend: card.querySelector('legend')?.textContent.trim() ?? null,
      texto: note?.textContent.trim() ?? null,
      textoVisible: !!note && note.getClientRects().length > 0,
      campos: inputs.map((i) => ({ path: i.getAttribute('data-path'), readOnly: i.readOnly, ariaReadonly: i.getAttribute('aria-readonly'), disabled: i.disabled, describedBy: (i.getAttribute('aria-describedby') ?? '').split(' ').includes(note?.id ?? '∅') })),
      selects: card.querySelectorAll('select').length,
      checkboxes: card.querySelectorAll('input[type=checkbox]').length,
      controlDelRol: card.querySelectorAll('[data-path$="/role"], [name="role"], [aria-label*="Rol" i]').length,
    };
  });
const tarjetasDeMateriales = (page) =>
  page.evaluate(() => [...document.querySelectorAll('fieldset.ep-card')].map((c) => ({ id: c.querySelector('legend')?.textContent.replace(/^Material /, '').trim(), protegida: c.getAttribute('data-protected') === 'true' })));
const captura = (page, nombre) => page.screenshot({ path: path.join(OUT, `${nombre}.png`) });

/** En Resultados, pulsa «Ir al campo» de la primera nota del muro rígido de Diagnósticos y devuelve el campo enfocado (`data-path`) y la leyenda de su tarjeta. */
async function irAlCampoDelAviso(page) {
  await verResultados(page);
  const nota = page.locator('.ep-issue-item button.ep-issue', { hasText: 'pasa por el muro rígido' }).first();
  await nota.waitFor({ state: 'visible', timeout: 15000 });
  await nota.click();
  await page.waitForTimeout(700);
  return page.evaluate(() => {
    const el = document.activeElement;
    return { ruta: el?.getAttribute('data-path') ?? null, leyenda: el?.closest('fieldset')?.querySelector('legend')?.textContent.trim() ?? null };
  });
}

// ───────────────────────── P. el documento del puente ─────────────────────────

/** Deja `puente.ogs.json` (el guardado del talud desde FHWA) y devuelve el documento leído. */
async function grupoPuente(page, tag, clave) {
  check(`${tag}: el talud desde FHWA calcula`, (await taludDesdeMuro(page, 'fhwa_ejemplo_1')) === 'current', {});
  const ruta = await guardar(page, `puente-${clave}.ogs.json`);
  const doc = leer(ruta);
  const rol = doc.materials.filter((m) => m.role !== undefined);
  check(`${tag}: el documento del puente guarda la versión 0.9`, doc.version === '0.9', { version: doc.version });
  check(
    `${tag}: un solo material lleva \`role: "rigid_wall"\`, el rígido del puente (muro-rigido), y la clave va después de name`,
    rol.length === 1 && rol[0].id === 'muro-rigido' && rol[0].role === 'rigid_wall' && Object.keys(rol[0]).slice(0, 3).join() === 'id,name,role',
    { rol: rol.map((m) => [m.id, m.role]), claves: Object.keys(rol[0] ?? {}).slice(0, 4) },
  );
  const m = motor(ruta);
  check(`${tag}: el motor (ogs analyze) acepta el archivo guardado`, m.ok === true, { error: m.error });
  await verMateriales(page);
  const card = await tarjetaProtegida(page);
  check(`${tag}: panel: la tarjeta del muro dice que es el muro rígido y que lo crea el diseño de muros (texto visible, sin «_»)`, card?.texto === TARJETA_ROL && card.textoVisible === true && !card.texto.includes('_'), { texto: card?.texto, visible: card?.textoVisible });
  check(
    `${tag}: panel: la tarjeta es de solo lectura (readOnly, aria-readonly, enlazada con aria-describedby) y no tiene ningún control del rol`,
    card !== null && card.legend === 'Material muro-rigido' && card.campos.length >= 5 && card.campos.every((c) => c.readOnly && c.ariaReadonly === 'true' && !c.disabled && c.describedBy) && card.selects === 0 && card.checkboxes === 0 && card.controlDelRol === 0,
    { campos: card?.campos.length, controlDelRol: card?.controlDelRol },
  );
  await page.locator('fieldset[data-protected="true"] input[data-path$="/friction_angle"]').click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('42');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(300);
  const despues = await tarjetaProtegida(page);
  check(`${tag}: panel: escribir φ′ = 42° en el campo del muro no cambia el valor`, despues?.campos.find((c) => c.path?.endsWith('/friction_angle')) && (await page.locator('fieldset[data-protected="true"] input[data-path$="/friction_angle"]').inputValue()) === '45', {});
  check(`${tag}: panel: axe sin violaciones serias ni críticas (X)`, (await axeSerious(page)).length === 0, { violaciones: await axeSerious(page) });
  check(`${tag}: panel: ningún texto visible con «_» fuera de code, pre y textarea`, (await guionesBajos(page)).length === 0, { hits: (await guionesBajos(page)).slice(0, 3) });
  await captura(page, `p-panel-${clave}`);
  return { ruta, doc };
}

// ───────────────────────── A. el aviso con el n de m del motor ─────────────────────────

async function grupoAviso(page, tag, clave) {
  await cruzarElMuro(page);
  check(`${tag}: con la búsqueda que cruza el muro calcula`, (await calcular(page)) === 'current', {});
  const chip = await chipDeCabecera(page);
  const hud = await hudDelLienzo(page);
  check(`${tag}: el bloqueo sigue como siempre: el chip dice «${CHIP_BLOQUEADO}» y el HUD «${HUD_BLOQUEADO}»`, chip.texto === CHIP_BLOQUEADO && chip.tono === 'nok' && hud?.bloqueado === 'true' && hud.fsMin === HUD_BLOQUEADO, { chip, hud: hud?.fsMin });
  const ruta = await guardar(page, `aviso-${clave}.ogs.json`);
  const doc = leer(ruta);
  const m = motor(ruta);
  check(`${tag}: el motor calcula el archivo guardado`, m.ok === true, { error: m.error });
  if (!m.ok) return;
  const resultados = m.informe.results;
  const cruces = resultados.map((r) => ({ metodo: r.method, codigo: r.warnings.includes('rigid_wall_crossed'), cruce: cruceDelMotor(doc.materials, r) }));
  check(`${tag}: el motor trae rigid_wall_crossed en cada método que cruza el muro, y solo en esos (${cruces.map((c) => `${c.metodo}: ${c.cruce ? `${c.cruce.n} de ${c.cruce.m}` : 'sin cruce'}`).join('; ')})`, cruces.length >= 2 && cruces.every((c) => c.codigo === (c.cruce !== null)) && cruces.some((c) => c.cruce !== null), { cruces });
  const esperados = cruces.filter((c) => c.cruce !== null).map((c) => AVISO(c.cruce.nombre, c.cruce.n, c.cruce.m));
  await verResultados(page);
  const filas = await tablaDeResultados(page);
  check(`${tag}: la tabla marca «${FS_NO_VALIDO_TABLA}» en cada método`, filas.length === resultados.length && filas.every((f) => f.invalido && f.fs.includes(FS_NO_VALIDO_TABLA)), { filas });
  const notas = await notasDeLaTabla(page);
  check(
    `${tag}: la tabla de resultados lista el aviso como nota de cada método, con el nombre y el «n de m» del motor`,
    esperados.every((t) => notas.some((n) => n.endsWith(t))) && notas.filter((n) => n.includes('pasa por el muro rígido')).length === esperados.length,
    { esperados: esperados.length, notas: notas.filter((n) => n.includes('pasa por el muro')) },
  );
  const diag = await textoDeDiagnosticos(page);
  check(`${tag}: Diagnósticos lo lista también, con el texto completo`, esperados.every((t) => diag.includes(t)), { diag: diag.slice(0, 160) });
  const pdf = await textoDelPdf(page, `aviso-${clave}`);
  check(`${tag}: el informe PDF lo lista en «Avisos y notas», con el nombre y el «n de m»`, pdf.includes('Avisos y notas') && esperados.every((t) => pdf.includes(t)), { esperados: esperados.length });
  const csv = await textoDelCsv(page, `aviso-${clave}`);
  const filasCsv = csv.trim().split(/\r?\n/);
  const col = filasCsv[0].split(',').indexOf('avisos');
  const conCodigo = filasCsv.slice(1).filter((f) => (f.split(',')[col] ?? '').includes('rigid_wall_crossed')).length;
  check(`${tag}: el CSV de resultados lleva el código en la columna avisos de cada método que cruza el muro`, col >= 0 && conCodigo === esperados.length, { col, conCodigo, esperados: esperados.length });
  check(`${tag}: resultados: axe sin violaciones serias ni críticas (X)`, (await axeSerious(page)).length === 0, { violaciones: await axeSerious(page) });
  await captura(page, `a-resultados-${clave}`);
  await page.locator('#view-report').click();
  await page.waitForTimeout(300);
  check(`${tag}: informe: axe sin violaciones serias ni críticas (X)`, (await axeSerious(page)).length === 0, { violaciones: await axeSerious(page) });
  // MB-E37.3: «Ir al campo» de la nota del muro lleva al nombre del material con rol del puente (no al primer material de la lista).
  const iMuro = doc.materials.findIndex((x) => x.role === 'rigid_wall');
  const destino = await irAlCampoDelAviso(page);
  check(`${tag}: «Ir al campo» de la nota del muro enfoca el nombre del material con rol (/materials/${iMuro}/name), no el primer material`, iMuro > 0 && destino.ruta === `/materials/${iMuro}/name` && destino.leyenda === 'Material muro-rigido', { destino, iMuro });
}

// ───────────────────────── S. un suelo propio de 5000/45 en un documento del puente ─────────────────────────

/** Agrega «Roca propia» con c′ = 5000 y φ′ = 45 con «Nuevo material…» y devuelve el texto del rechazo (o `null` si entró). */
async function nuevoMaterial5000(page, nombre = 'Roca propia') {
  await verMateriales(page);
  await page.getByRole('button', { name: 'Nuevo material…', exact: true }).click();
  await page.getByLabel(/^Nuevo material: Nombre/).fill(nombre);
  await page.getByLabel(/^Nuevo material: Cohesión c/).fill('5000');
  await page.getByLabel(/^Nuevo material: Ángulo de fricción φ/).fill('45');
  await page.getByRole('button', { name: 'Agregar material', exact: true }).click();
  await page.waitForTimeout(350);
  const rechazo = await page.locator('[data-testid="material-reserved"]').textContent().catch(() => null);
  return rechazo === null ? null : rechazo.trim();
}
/** Asigna a «Roca propia» las regiones del suelo retenido (el panel «Material por región»). Devuelve cuántas. */
async function suelosRetenidosAPropia(page, idPropio) {
  await verMateriales(page);
  const rutas = await page.evaluate(() => [...document.querySelectorAll('select[data-path^="/regions/"][data-path$="/material"]')].filter((s) => s.value === 'suelo-retenido').map((s) => s.getAttribute('data-path')));
  for (const ruta of rutas) {
    await page.selectOption(`select[data-path="${ruta}"]`, idPropio);
    await page.waitForTimeout(200);
  }
  return rutas.length;
}

async function grupoSueloPropio(page, tag, clave) {
  check(`${tag}: el talud desde FHWA calcula`, (await taludDesdeMuro(page, 'fhwa_ejemplo_1')) === 'current', {});
  const rechazo = await nuevoMaterial5000(page);
  const tarjetas = await tarjetasDeMateriales(page);
  check(`${tag}: «Nuevo material» con c′ = 5000 y φ′ = 45° se acepta en un documento con rol (sin el rechazo de MB-E33.10.d)`, rechazo === null && tarjetas.length === 4, { rechazo, tarjetas: tarjetas.length });
  const propio = tarjetas.find((t) => !t.protegida && !['suelo-retenido', 'suelo-bajo-fondo'].includes(t.id));
  check(`${tag}: la tarjeta del suelo propio es editable (no protegida) y el muro con rol sigue siendo la única protegida`, propio !== undefined && tarjetas.filter((t) => t.protegida).length === 1, { tarjetas });
  const n = await suelosRetenidosAPropia(page, propio?.id ?? '');
  check(`${tag}: el suelo retenido pasa al suelo propio (${n} región${n === 1 ? '' : 'es'})`, n >= 1, { n });
  check(`${tag}: calcula`, (await calcular(page)) === 'current', {});
  const chip = await chipDeCabecera(page);
  const hud = await hudDelLienzo(page);
  check(`${tag}: sin bloqueo: el chip no dice «Bloqueado», el HUD da un FS y no marca bloqueo (FS ${hud?.fsMin})`, !/Bloqueado/.test(chip.texto ?? '') && /^\d+,\d{3}$/.test(hud?.fsMin ?? '') && hud?.bloqueado !== 'true', { chip: chip.texto, hud: hud?.fsMin });
  await verResultados(page);
  const filas = await tablaDeResultados(page);
  check(`${tag}: la tabla muestra el FS de cada método y ninguno «no válido»`, filas.length >= 2 && filas.every((f) => !f.invalido && /^\d+,\d{3}/.test(f.fs)), { filas });
  check(`${tag}: no hay nota del muro rígido (ninguna superficie pasa por el material con rol)`, !(await notasDeLaTabla(page)).some((t) => t.includes('pasa por el muro rígido')), {});
  const ruta = await guardar(page, `propio-${clave}.ogs.json`);
  const m = motor(ruta);
  const doc = leer(ruta);
  const iPropio = doc.materials.findIndex((x) => x.id === propio?.id);
  check(`${tag}: el FS de la tabla es el del motor (ogs analyze): ${m.ok ? m.informe.results.map((r) => `${r.method} ${fsEsperado(r.fos)}`).join(', ') : m.error}`, m.ok && m.informe.results.length === filas.length && m.informe.results.every((r, i) => filas[i].fs.startsWith(fsEsperado(r.fos))), { filas: filas.map((f) => f.fs.slice(0, 12)) });
  check(
    `${tag}: la superficie pasa por el suelo propio de 5000/45 (hay bases en él) y el motor no avisa del muro: el rol, no las cifras, decide`,
    m.ok && iPropio >= 0 && m.informe.results.every((r) => r.slices.some((s) => s.material === iPropio) && !r.warnings.includes('rigid_wall_crossed')),
    { iPropio },
  );
  await captura(page, `s-propio-${clave}`);

  // La contraparte: el mismo archivo sin rol (un archivo anterior al rol): el criterio heredado lo bloquea.
  const heredado = JSON.parse(JSON.stringify(doc));
  for (const mat of heredado.materials) delete mat.role;
  heredado.version = '0.4';
  const rutaHeredada = path.join(OUT, `propio-heredado-${clave}.ogs.json`);
  writeFileSync(rutaHeredada, `${JSON.stringify(heredado, null, 2)}\n`);
  await abrirArchivo(page, rutaHeredada);
  check(`${tag}: el archivo sin rol calcula`, (await calcular(page)) === 'current', {});
  const chipH = await chipDeCabecera(page);
  const hudH = await hudDelLienzo(page);
  check(`${tag}: el archivo sin rol conserva el bloqueo: chip «${CHIP_BLOQUEADO}» y HUD «${HUD_BLOQUEADO}» (el suelo de 5000/45 es el muro por el criterio heredado)`, chipH.texto === CHIP_BLOQUEADO && hudH?.bloqueado === 'true' && hudH.fsMin === HUD_BLOQUEADO, { chip: chipH.texto, hud: hudH?.fsMin });
  await verResultados(page);
  const filasH = await tablaDeResultados(page);
  check(`${tag}: el archivo sin rol: la tabla marca «${FS_NO_VALIDO_TABLA}» en cada método`, filasH.length >= 2 && filasH.every((f) => f.invalido && f.fs.includes(FS_NO_VALIDO_TABLA)), { filasH });
  await verMateriales(page);
  const cardH = await tarjetaProtegida(page);
  check(`${tag}: el archivo sin rol: la tarjeta protegida es la de MB-E33.9 («representa el muro»), no la del rol`, cardH?.texto === TARJETA_HEREDADA, { texto: cardH?.texto });
  const rechazoH = await nuevoMaterial5000(page);
  check(`${tag}: el archivo sin rol: «Nuevo material» con 5000/45 se rechaza con el texto de MB-E33.10.d`, rechazoH === RESERVADO, { rechazoH });
}

// ───────────────────────── R. abrir un archivo con un rol inválido ─────────────────────────

async function grupoAbrirInvalidos(page, tag, clave, puente) {
  await abrirEditor(page);
  const idx = puente.doc.materials.findIndex((m) => m.role !== undefined);
  const casos = [
    ['role con la versión 0.8', { ...puente.doc, version: '0.8' }, `materials[${idx}].role requiere version "0.9"`],
    ['role con otro valor en la 0.9', { ...puente.doc, materials: puente.doc.materials.map((m, i) => (i === idx ? { ...m, role: 'muro_de_gravedad' } : m)) }, `materials[${idx}].role debe ser "rigid_wall"`],
    ['role con un valor que no es texto en la 0.9', { ...puente.doc, materials: puente.doc.materials.map((m, i) => (i === idx ? { ...m, role: 5 } : m)) }, `materials[${idx}].role debe ser "rigid_wall"`],
  ];
  const titulo = (page) => page.title();
  for (const [i, [rotulo, doc, texto]] of casos.entries()) {
    const ruta = path.join(OUT, `invalido-${i}-${clave}.ogs.json`);
    writeFileSync(ruta, JSON.stringify(doc));
    const antes = await page.locator('[data-testid="editor-app"]').count();
    await page.setInputFiles('[data-testid="file-open"]', ruta);
    await page.waitForTimeout(900);
    const visible = colapsar(await page.locator('body').innerText());
    const motorR = motor(ruta);
    check(`${tag}: abrir un archivo con ${rotulo} da el rechazo exacto del motor «${texto}»`, visible.includes(texto) && motorR.ok === false && motorR.error.includes(texto), { motor: motorR.error?.slice(0, 120) });
    check(`${tag}: el documento no cambia al rechazar (sigue el editor, sin el archivo inválido)`, antes === 1 && (await page.locator('[data-testid="editor-app"]').count()) === 1 && !(await titulo(page)).includes('invalido'), {});
    await page.keyboard.press('Escape');
  }
  // `role: null` es un material sin rol: el archivo se abre (en cualquier versión) y el motor lo acepta.
  const nulo = { ...puente.doc, version: '0.8', materials: puente.doc.materials.map((m, i) => (i === idx ? { ...m, role: null } : m)) };
  const rutaNulo = path.join(OUT, `role-null-${clave}.ogs.json`);
  writeFileSync(rutaNulo, JSON.stringify(nulo));
  await abrirArchivo(page, rutaNulo);
  check(`${tag}: \`role: null\` cuenta como ausente: el archivo se abre y el motor lo acepta`, motor(rutaNulo).ok === true && (await calcular(page)) !== null, {});
}

// ───────────────────────── E. el reductor, con el gancho del almacén ─────────────────────────

async function grupoEditor(browser, rec, clave, tag, puente) {
  if (HOOK === null) {
    check(`${tag}: hay un servidor con el gancho window.__ogsStore (OGS_URL_HOOK)`, false, { ayuda: 'bash docs/fase3/w1f/e2e/build_hook.sh y vite preview --outDir <la copia> --port <puerto>' });
    return;
  }
  const { ctx, page } = await open(browser, rec, HOOK);
  try {
    await abrirEditor(page);
    check(`${tag}: el gancho está`, await page.evaluate(() => typeof window.__ogsStore?.dispatch === 'function'), {});
    await page.evaluate((doc) => window.__ogsStore.dispatch({ type: 'doc/load', doc, fileName: 'puente.ogs.json' }), puente.doc);
    await page.waitForTimeout(400);
    const estado = () =>
      page.evaluate(() => {
        const s = window.__ogsStore.getState();
        return { doc: JSON.stringify(s.doc), pasado: s.history.past.length, revision: s.revision, rechazo: s.refusal ?? null };
      });
    const muro = puente.doc.materials.find((m) => m.role !== undefined);
    const { role: _rol, ...sinRol } = muro;
    const suelo = puente.doc.materials.find((m) => m.role === undefined);
    const casos = [
      ['quitar el rol (el material sin la clave)', { type: 'material/upsert', material: sinRol }],
      ['quitar el rol con `role: null`', { type: 'material/upsert', material: { ...muro, role: null } }],
      ['crear un material con rol (panel, paleta o pegado)', { type: 'material/upsert', material: { ...suelo, id: 'otro-muro', name: 'Otro muro', role: 'rigid_wall' } }],
      ['agregarle el rol a otro material', { type: 'material/upsert', material: { ...suelo, role: 'rigid_wall' } }],
      ['duplicar el material con rol (otro id y otro nombre)', { type: 'material/upsert', material: { ...muro, id: 'muro-copia', name: 'Muro (copia)' } }],
      ['reemplazar el documento sin el rol (importación «Reemplazar»)', { type: 'doc/replace', doc: { ...puente.doc, materials: puente.doc.materials.map((m) => (m.role !== undefined ? sinRol : m)) }, fileName: null }],
    ];
    for (const [rotulo, cmd] of casos) {
      const antes = await estado();
      await page.evaluate((c) => window.__ogsStore.dispatch(c), cmd);
      await page.waitForTimeout(150);
      const despues = await estado();
      check(
        `${tag}: el reductor rechaza ${rotulo} con «${RECHAZO_ROL}» y no toca el documento ni el historial`,
        despues.rechazo?.text === RECHAZO_ROL && despues.doc === antes.doc && despues.pasado === antes.pasado && despues.revision === antes.revision,
        { rechazo: despues.rechazo?.text },
      );
    }
    await page.waitForTimeout(250);
    check(`${tag}: el rechazo se ve como mensaje`, (await page.locator('[data-testid="notices"]').innerText().catch(() => '')).includes(RECHAZO_ROL), {});
    const antes = await estado();
    await page.evaluate((m) => window.__ogsStore.dispatch({ type: 'material/upsert', material: m }), { ...muro, friction_angle: 41 });
    const tras = await estado();
    check(`${tag}: cambiar las cifras del muro se rechaza con el texto de su tarjeta`, tras.rechazo?.text === TARJETA_ROL && tras.doc === antes.doc, { rechazo: tras.rechazo?.text });
    const propio = { id: 'propio', name: 'Roca 5000/45', model: 'mohr_coulomb', unit_weight: 25, cohesion: 5000, friction_angle: 45 };
    const n = tras.rechazo?.n ?? 0;
    await page.evaluate((m) => window.__ogsStore.dispatch({ type: 'material/upsert', material: m }), propio);
    const dentro = await estado();
    check(`${tag}: «Nuevo material» con 5000/45 entra en un documento con rol (sin rechazo nuevo)`, (dentro.rechazo?.n ?? 0) === n && JSON.parse(dentro.doc).materials.some((m) => m.id === 'propio'), {});
    // Un archivo anterior al rol, por el mismo reductor, rechaza el 5000/45 como siempre y rechaza crear el rol.
    const heredado = JSON.parse(JSON.stringify(puente.doc));
    for (const m of heredado.materials) delete m.role;
    heredado.version = '0.4';
    await page.evaluate((doc) => window.__ogsStore.dispatch({ type: 'doc/load', doc, fileName: 'heredado.ogs.json' }), heredado);
    await page.waitForTimeout(250);
    const h0 = await estado();
    await page.evaluate((m) => window.__ogsStore.dispatch({ type: 'material/upsert', material: m }), propio);
    const h1 = await estado();
    check(`${tag}: sin rol, el 5000/45 se rechaza con el texto de MB-E33.10.d`, h1.rechazo?.text === RESERVADO && h1.doc === h0.doc, { rechazo: h1.rechazo?.text });
    await page.evaluate((m) => window.__ogsStore.dispatch({ type: 'material/upsert', material: m }), { ...suelo, id: 'nuevo-muro', name: 'Nuevo muro', role: 'rigid_wall' });
    const h2 = await estado();
    check(`${tag}: sin rol, crear un material con rol también se rechaza`, h2.rechazo?.text === RECHAZO_ROL && h2.doc === h0.doc, { rechazo: h2.rechazo?.text });
  } finally {
    await ctx.close();
  }
}

// ───────────────────────── I. dovelas aéreas sobre el muro (MB-E37.1) ─────────────────────────

/** Las seis salidas de un cálculo ya hecho: cada una dice si marca el bloqueo del FS. Deja la vista en Informe. */
async function seisSalidas(page, nombre) {
  const chip = await chipDeCabecera(page);
  const hud = await hudDelLienzo(page);
  await verResultados(page);
  const filas = await tablaDeResultados(page);
  await page.locator('#view-report').click();
  await page.waitForTimeout(300);
  const informe = await page.evaluate(() => document.querySelector('[data-testid="report-wall-review"]')?.getAttribute('data-blocked') === 'true');
  const pdf = await textoDelPdf(page, nombre);
  const csv = await textoDelCsv(page, nombre);
  return {
    chip: (chip.texto ?? '').includes('Bloqueado'),
    hud: hud?.bloqueado === 'true' || hud?.fsMin === HUD_BLOQUEADO,
    tabla: filas.some((f) => f.invalido),
    informe,
    pdf: pdf.includes('cruza la región rígida') || pdf.includes('FS no válido'),
    csv: csv.includes('no: cruza el muro') || csv.split(/\r?\n/)[0].includes('fs_valido_global'),
    filas,
    fsMin: hud?.fsMin ?? null,
  };
}
const SALIDAS = ['chip', 'hud', 'tabla', 'informe', 'pdf', 'csv'];

async function grupoAire(page, tag, clave) {
  const base = leer(path.join(FIXTURES, 'rol-aire-sobre-muro.ogs.json'));
  const heredado = JSON.parse(JSON.stringify(base));
  for (const m of heredado.materials) delete m.role;
  heredado.version = '0.8';
  // El mismo modelo con el círculo que corta el muro (bases de suelo en él): c′ = 5000, γ = 24, y = −3 a 0 en x = 2 a 6.
  const corta = (doc) => ({ ...doc, analysis: { ...doc.analysis, surface: { type: 'circle', xc: 4, yc: 8, r: 11 } } });
  const casos = [
    ['con rol', base, 'rol'],
    ['sin rol (criterio heredado)', heredado, 'heredado'],
  ];
  for (const [modo, doc, id] of casos) {
    for (const [forma, modelo, bloquea] of [
      ['círculo por el aire sobre el muro', doc, false],
      ['círculo que corta el muro', corta(doc), true],
    ]) {
      const etiqueta = `${tag}: ${modo}, ${forma}`;
      const ruta = path.join(OUT, `aire-${clave}-${id}-${bloquea ? 'corta' : 'aire'}.ogs.json`);
      writeFileSync(ruta, `${JSON.stringify(modelo, null, 2)}\n`);
      const m = motor(ruta);
      check(`${etiqueta}: el motor calcula el archivo`, m.ok === true, { error: m.error });
      if (!m.ok) continue;
      // El motor mide lo que el modelo hace: sin base de suelo en el muro, o con ella (los inertes toman el material de la región de abajo).
      const cruces = m.informe.results.map((r) => cruceDelMotor(modelo.materials, r));
      const inertasEnMuro = m.informe.results.every((r) => r.slices.some((s) => s.weight === 0 && s.cohesion === 0 && s.tan_phi === 0 && s.material === 2));
      check(
        `${etiqueta}: la medida del motor: ${bloquea ? 'hay bases de suelo en el muro' : 'ninguna base de suelo en el muro, pero sí dovelas aéreas con su material'}`,
        bloquea ? m.informe.results.every((r) => r.slices.some((s) => s.material === 2 && s.weight > 0)) : cruces.every((c) => c === null) && inertasEnMuro,
        { cruces },
      );
      await abrirEditor(page);
      await abrirArchivo(page, ruta);
      check(`${etiqueta}: calcula`, (await calcular(page)) === 'current', {});
      const sal = await seisSalidas(page, `aire-${clave}-${id}-${bloquea ? 'corta' : 'aire'}`);
      for (const salida of SALIDAS) check(`${etiqueta}: ${salida === 'hud' ? 'HUD' : salida === 'pdf' ? 'PDF' : salida === 'csv' ? 'CSV' : salida[0].toUpperCase() + salida.slice(1)} ${bloquea ? 'marca el bloqueo' : 'no marca el bloqueo'}`, sal[salida] === bloquea, { [salida]: sal[salida] });
      if (!bloquea) {
        check(
          `${etiqueta}: el FS de la tabla es el del motor (${m.informe.results.map((r) => `${r.method} ${fsEsperado(r.fos)}`).join(', ')}) y el HUD da un FS`,
          sal.filas.length === m.informe.results.length && m.informe.results.every((r, i) => sal.filas[i].fs.startsWith(fsEsperado(r.fos))) && /^\d+,\d{3}$/.test(sal.fsMin ?? ''),
          { filas: sal.filas.map((f) => f.fs.slice(0, 12)), hud: sal.fsMin },
        );
        check(`${etiqueta}: el motor no avisa del muro (rigid_wall_crossed): la web y el motor coinciden`, m.informe.results.every((r) => !r.warnings.includes('rigid_wall_crossed')), {});
      } else if (id === 'rol') {
        check(`${etiqueta}: el motor sí avisa del muro (rigid_wall_crossed) en cada método`, m.informe.results.every((r) => r.warnings.includes('rigid_wall_crossed')), {});
      }
    }
  }
}

// ───────────────────────── Q. quitar el último material con rol (MB-E37.2) ─────────────────────────

/** Lo que dicen los avisos de la aplicación (`[data-testid="notices"]`), sin espacios repetidos. */
const avisosVisibles = (page) => page.locator('[data-testid="notices"]').innerText().then(colapsar).catch(() => '');
const descartarAvisos = (page) => page.evaluate(() => document.querySelectorAll('.ua-notices button').forEach((b) => b.click()));

async function grupoQuitarRol(page, tag, clave) {
  check(`${tag}: el talud desde FHWA calcula`, (await taludDesdeMuro(page, 'fhwa_ejemplo_1')) === 'current', {});
  check(`${tag}: «Nuevo material» con 5000/45 («Roca propia») se acepta`, (await nuevoMaterial5000(page, 'Roca propia')) === null, {});
  const idDe = async (nombre) => page.evaluate((n) => [...document.querySelectorAll('fieldset.ep-card')].map((c) => ({ id: c.querySelector('legend')?.textContent.replace(/^Material /, '').trim(), nombre: c.querySelector('[data-path$="/name"]')?.value ?? '' })).find((t) => t.nombre === n)?.id ?? null, nombre);
  const idRoca = await idDe('Roca propia');
  // El muro sin uso: su región pasa al suelo retenido.
  await verMateriales(page);
  const rutas = await page.evaluate(() => [...document.querySelectorAll('select[data-path^="/regions/"][data-path$="/material"]')].filter((s) => s.value === 'muro-rigido').map((s) => s.getAttribute('data-path')));
  for (const ruta of rutas) {
    await page.selectOption(`select[data-path="${ruta}"]`, 'suelo-retenido');
    await page.waitForTimeout(200);
  }
  check(`${tag}: la región del muro pasa al suelo retenido (${rutas.length} región${rutas.length === 1 ? '' : 'es'})`, rutas.length >= 1, { rutas });
  const quitar = (id) => page.getByRole('button', { name: `Quitar el material ${id}`, exact: true });
  const tarjetas = () => tarjetasDeMateriales(page);

  // El diálogo de unidades sigue mandando a quitar el muro sin uso: el rechazo de quitarlo explica qué hacer, así que el texto puede quedarse.
  await page.locator('#ea-tab-project').click();
  await page.waitForTimeout(200);
  await page.locator('[data-path="/units"]').selectOption('imperial');
  await page.locator('[data-testid="units-dialog"]').waitFor({ state: 'visible', timeout: 10000 });
  const dlg = colapsar(await page.locator('[data-testid="units-dialog"]').innerText());
  check(`${tag}: el diálogo de unidades manda a quitar el muro sin uso para cambiar solo la etiqueta (la opción está deshabilitada)`, dlg.includes('quítelo en Materiales para cambiar solo la etiqueta') && (await page.locator('[data-units-choice="label"]').isDisabled()), { dlg: dlg.slice(0, 200) });
  await page.locator('[data-testid="units-dialog"]').getByRole('button', { name: 'Cancelar', exact: true }).click();
  await page.waitForTimeout(200);

  // Un solo suelo de 5000/45: el texto en singular.
  await verMateriales(page);
  await descartarAvisos(page);
  check(`${tag}: «Quitar» sobre el muro sin uso está habilitado`, !(await quitar('muro-rigido').isDisabled()), {});
  await quitar('muro-rigido').click();
  await page.waitForTimeout(400);
  let avisos = await avisosVisibles(page);
  check(`${tag}: con un suelo de 5000/45 el rechazo nombra el muro y el suelo: «${QUITAR_UNO(RIGID_NOMBRE, 'Roca propia')}»`, avisos.includes(QUITAR_UNO(RIGID_NOMBRE, 'Roca propia')), { avisos: avisos.slice(0, 260) });
  check(`${tag}: ya no es el texto genérico de «reservado al muro que crea el puente», ni lleva «_»`, !avisos.includes('está reservado al muro') && !avisos.includes('_'), {});
  check(`${tag}: el muro sigue en la lista (el rechazo no toca el documento)`, (await tarjetas()).some((t) => t.id === 'muro-rigido' && t.protegida), {});
  check(`${tag}: el aviso: axe sin violaciones serias ni críticas (X)`, (await axeSerious(page)).length === 0, { violaciones: await axeSerious(page) });
  check(`${tag}: el aviso: ningún texto visible con «_» fuera de code, pre y textarea`, (await guionesBajos(page)).length === 0, { hits: (await guionesBajos(page)).slice(0, 3) });
  await captura(page, `q-rechazo-${clave}`);

  // Dos suelos: el plural.
  await descartarAvisos(page);
  check(`${tag}: «Nuevo material» con 5000/45 («Basalto propio») se acepta`, (await nuevoMaterial5000(page, 'Basalto propio')) === null, {});
  const idBasalto = await idDe('Basalto propio');
  await descartarAvisos(page);
  await quitar('muro-rigido').click();
  await page.waitForTimeout(400);
  avisos = await avisosVisibles(page);
  check(`${tag}: con dos suelos de 5000/45 el rechazo va en plural: «${QUITAR_VARIOS(RIGID_NOMBRE, 'Roca propia', 'Basalto propio')}»`, avisos.includes(QUITAR_VARIOS(RIGID_NOMBRE, 'Roca propia', 'Basalto propio')) && !avisos.includes('_'), { avisos: avisos.slice(0, 300) });
  check(`${tag}: el muro sigue en la lista`, (await tarjetas()).some((t) => t.id === 'muro-rigido' && t.protegida), {});

  // «Cambie antes ese material»: quitar los suelos (sin uso) y después el muro funciona.
  await descartarAvisos(page);
  await quitar(idBasalto ?? '').click();
  await page.waitForTimeout(250);
  await quitar(idRoca ?? '').click();
  await page.waitForTimeout(250);
  check(`${tag}: quitados los dos suelos de 5000/45 (sin uso) se aceptan`, !(await tarjetas()).some((t) => t.id === idRoca || t.id === idBasalto), { idRoca, idBasalto });
  await quitar('muro-rigido').click();
  await page.waitForTimeout(400);
  const final = await tarjetas();
  check(`${tag}: sin ese suelo, quitar el muro sin uso funciona (el muro sale del modelo)`, !final.some((t) => t.id === 'muro-rigido') && (await avisosVisibles(page)).includes('Sin «') === false, { final: final.map((t) => t.id) });
  const ruta = await guardar(page, `quitar-rol-${clave}.ogs.json`);
  const doc = leer(ruta);
  check(`${tag}: el documento guardado ya no tiene ningún material con rol y el motor lo acepta`, doc.materials.every((x) => x.role === undefined) && motor(ruta).ok === true, { ids: doc.materials.map((x) => x.id) });
}
const RIGID_NOMBRE = 'Muro (región rígida)';

// ───────────────────────── C. «Ir al campo» del aviso del muro (MB-E37.3) ─────────────────────────

async function grupoIrAlCampo(page, tag, clave) {
  const casos = [
    ['dos materiales con rol, la superficie cruza solo el segundo', 'rol-dos-muros-segundo.ogs.json', 2, 'Muro Beta'],
    ['dos materiales con rol, la superficie cruza los dos: el primero de la lista', 'rol-dos-muros-ambos.ogs.json', 1, 'Muro Alfa'],
  ];
  for (const [rotulo, archivoFixture, indice, nombre] of casos) {
    await abrirEditor(page);
    await abrirArchivo(page, path.join(FIXTURES, archivoFixture));
    check(`${tag}: ${rotulo}: calcula`, (await calcular(page)) === 'current', {});
    await verResultados(page);
    const texto = await textoDeDiagnosticos(page);
    check(`${tag}: ${rotulo}: la nota nombra «${nombre}»`, texto.includes(`pasa por el muro rígido «${nombre}»`), { texto: texto.slice(0, 200) });
    const destino = await irAlCampoDelAviso(page);
    check(`${tag}: ${rotulo}: «Ir al campo» enfoca el nombre del material ${indice} («${nombre}», /materials/${indice}/name), no el primero de la lista`, destino.ruta === `/materials/${indice}/name` && destino.leyenda !== null && destino.leyenda !== 'Material suelo', { destino });
  }
}

// ───────────────────────── Recorridos ─────────────────────────

async function recorrido(browser, rec) {
  const clave = `${rec.tema}-${rec.w}`;
  if (SOLO && !SOLO.has(clave)) return;
  const tag = `${rec.tema === 'dark' ? 'oscuro' : 'claro'} ${rec.w}`;
  const { ctx, page } = await open(browser, rec);
  let puente = null;
  try {
    if (GRUPOS.has('p') || GRUPOS.has('a') || GRUPOS.has('r') || GRUPOS.has('e')) puente = await grupoPuente(page, `${tag}: puente`, clave);
    if (GRUPOS.has('a')) await grupoAviso(page, `${tag}: aviso`, clave);
  } finally {
    await ctx.close();
  }
  if (GRUPOS.has('s')) {
    const c = await open(browser, rec);
    try {
      await grupoSueloPropio(c.page, `${tag}: suelo propio`, clave);
    } finally {
      await c.ctx.close();
    }
  }
  if (GRUPOS.has('r') && puente) {
    const c = await open(browser, rec);
    try {
      await grupoAbrirInvalidos(c.page, `${tag}: abrir`, clave, puente);
    } finally {
      await c.ctx.close();
    }
  }
  if (GRUPOS.has('e') && puente) await grupoEditor(browser, rec, clave, `${tag}: editor`, puente);
  for (const [grupo, etiqueta, funcion] of [
    ['i', 'aire sobre el muro', grupoAire],
    ['q', 'quitar el último rol', grupoQuitarRol],
    ['c', 'ir al campo', grupoIrAlCampo],
  ]) {
    if (!GRUPOS.has(grupo)) continue;
    const c = await open(browser, rec);
    try {
      await funcion(c.page, `${tag}: ${etiqueta}`, clave);
    } finally {
      await c.ctx.close();
    }
  }
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
const inicio = Date.now();
try {
  for (const rec of RECORRIDOS) await recorrido(browser, rec);
} catch (e) {
  check(`el guion terminó sin excepción: ${String(e?.message ?? e).split('\n')[0]}`, false, { pila: String(e?.stack ?? '').split('\n').slice(0, 4) });
} finally {
  await browser.close();
}
check('sin errores de página ni de consola', errors.length === 0, { errores: errors.slice(0, 4) });
console.log(`RESUMEN ${results.filter((r) => r.ok).length} OK, ${failed} FAIL, ${Math.round((Date.now() - inicio) / 1000)} s`);
writeFileSync(path.join(OUT, 'muro_rol.json'), JSON.stringify({ resultados: results }, null, 2));
process.exit(failed === 0 ? 0 : 1);
