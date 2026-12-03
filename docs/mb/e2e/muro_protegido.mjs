// Guion e2e del material del muro protegido (MB-E33.9, modelo A fase 3, P3-U; hallazgo R-E-01 de la revisión RME). En el editor de taludes el
// material que cumple el criterio del muro rígido (`bridge/rigidMaterial.ts`) no se cambia: el panel Materiales lo muestra solo para leer
// y la acción `material/upsert` lo rechaza. Comprueba, en claro y oscuro, a 1440 y a 390 de ancho:
//   A. el modelo del revisor (corte propio de H = 8 m, muro de 0,8 m, superficie poligonal fija, sin origen):
//      - bloquea de entrada (chip, HUD, tabla, Informe y, en dos recorridos, PDF y CSV);
//      - el panel Materiales muestra la tarjeta del muro con campos `readOnly` y `aria-readonly` (no `disabled`: el foco y el orden de
//        tabulación los alcanzan), el texto del contrato visible y enlazado con `aria-describedby`;
//      - la secuencia de R-E-01 (cambiar el nombre y después φ′ de 45° a 42°) ya no cambia nada: el modelo es el mismo, no queda un
//        resultado desactualizado y, al recalcular, el bloqueo sigue en todo lo que muestra el FS;
//      - lo que sigue permitido: asignar la región a otro material quita el muro del modelo (el FS es válido y no hay bloqueo), deshacer lo
//        devuelve (y bloquea), rehacer lo quita otra vez; guardar y reabrir conservan el bloqueo y la tarjeta de solo lectura;
//      - un suelo propio con el id reservado que no cumple el criterio sigue editable;
//      - axe sin violaciones serias ni críticas en el panel y ningún texto visible con «_».
//   B. un talud recién creado desde FHWA (origen vivo): el panel no deja cambiar nombre ni φ′, el origen sigue vivo (el bloque no dice «El
//      talud cambió»), el bloqueo con una búsqueda que cruza el muro sigue en chip, HUD, tabla, Informe, PDF y CSV; reasignar la región a un suelo
//      quita el muro (sin bloqueo), deshacer lo devuelve y guardar/reabrir lo conservan.
//
// Chrome headless con playwright-core (la carpeta OGS_Q lo tiene instalado, con axe-core).
// Uso: OGS_URL=http://127.0.0.1:5271/ OGS_Q=<carpeta con playwright-core y axe-core> node docs/mb/e2e/muro_protegido.mjs
// Variables: OGS_SOLO (recorridos tema-ancho que se corren, p. ej. `dark-1440,light-390`; por omisión los cuatro), OGS_URL (por omisión
// http://127.0.0.1:5195/), OGS_Q (por omisión $TMPDIR/mb-e2e/Q), OGS_CHROME, OUT (por omisión $TMPDIR/muro_protegido; escribe
// `muro_protegido.json` y las capturas). Salida: una línea OK/FAIL por comprobación y un RESUMEN. Código 0 si no hay FAIL.

import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = process.env.TMPDIR ?? os.tmpdir();
const Q = process.env.OGS_Q ?? path.join(TMP, 'mb-e2e', 'Q');
const requireQ = createRequire(path.join(Q, 'x.js'));
const { chromium } = requireQ('playwright-core');
const AXE = process.env.OGS_AXE ?? requireQ.resolve('axe-core/axe.min.js');
const BASE = process.env.OGS_URL ?? 'http://127.0.0.1:5195/';
const OUT = process.env.OUT ?? path.join(TMP, 'muro_protegido');
const CHROME = process.env.OGS_CHROME ?? '/usr/bin/google-chrome-stable';
mkdirSync(OUT, { recursive: true });

const TEMAS = ['dark', 'light'];
const ANCHOS = [
  { w: 1440, h: 900 },
  { w: 390, h: 844 },
];
/** Recorridos donde se baja el PDF y el CSV (cada uno tarda lo suyo). */
const PDF_EN = new Set(['dark-1440', 'light-390']);
const SOLO = process.env.OGS_SOLO ? new Set(process.env.OGS_SOLO.split(',')) : null;

const PROTEGIDO =
  'Este material representa el muro (región rígida del puente). Para cambiar el muro, edítelo en el diseño de muros y vuelva a crear el talud.';
const NOMBRE_MURO = 'Muro (región rígida)';
const CHIP_BLOQUEADO = 'Bloqueado: la superficie cruza el muro';
const HUD_BLOQUEADO = 'FS no válido para la estabilidad global';
const FS_NO_VALIDO_TABLA = 'FS no válido (cruza el muro)';
const BLOQUEA_SIN_ORIGEN = 'La superficie cruza la región rígida del muro: el FS no es válido para la estabilidad global.';
const BLOQUEA_CON_ORIGEN = 'La superficie crítica cruza el muro: este FS no es el de estabilidad global.';
const SIN_ORIGEN = 'Este talud no conserva el origen del muro (por ejemplo, se abrió desde un archivo): solo se revisa si la superficie cruza la región rígida.';
const CAMBIO = 'El talud cambió: la revisión del muro ya no aplica.';

/** El modelo del revisor (`muro-propio-e.py`, RME lente E): suelo γ 19, c′ 5, φ′ 30°; muro γ 23, c′ 5000, φ′ 45°; H = 8 m, 0,8 m de espesor; polilínea fija. */
const MODELO_REVISOR = {
  format: 'opengeoslide',
  version: '0.4',
  meta: { id: 'rigido-e', title: 'Corte propio con muro de 8 m' },
  units: 'SI',
  materials: [
    { id: 'relleno', name: 'Relleno E', model: 'mohr_coulomb', unit_weight: 19, cohesion: 5, friction_angle: 30 },
    { id: 'muro-rigido', name: NOMBRE_MURO, model: 'mohr_coulomb', unit_weight: 23, cohesion: 5000, friction_angle: 45 },
  ],
  regions: [
    { material: 'relleno', polygon: [[0, -12], [45, -12], [45, 0], [0, 0]] },
    { material: 'relleno', polygon: [[0, 0], [19.2, 0], [19.2, 8], [0, 8]] },
    { material: 'muro-rigido', polygon: [[19.2, 0], [20, 0], [20, 8], [19.2, 8]] },
  ],
  slope: { direction: 'left_to_right' },
  analysis: { methods: ['spencer', 'morgenstern_price'], slices: 40, surface: { type: 'polyline', points: [[10, 8], [16, 3], [19.6, 0.4], [20, 0]] } },
};
/** El mismo corte con un suelo propio que usa el id reservado sin ser el muro (nombre y propiedades de suelo): sigue editable. */
const MODELO_SUELO_RESERVADO = {
  ...MODELO_REVISOR,
  meta: { id: 'suelo-reservado', title: 'Suelo con el id reservado' },
  materials: [MODELO_REVISOR.materials[0], { id: 'muro-rigido', name: 'Arena natural', model: 'mohr_coulomb', unit_weight: 19, cohesion: 5, friction_angle: 35 }],
};

const results = [];
let failed = 0;
function check(name, ok, data = {}) {
  if (!ok) failed += 1;
  results.push({ name, ok, ...data });
  console.log(ok ? 'OK  ' : 'FAIL', name, JSON.stringify(data));
}
const errors = [];

async function open(browser, { theme, w, h }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, acceptDownloads: true });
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
async function elegirEjemplo(page, file) {
  await archivo(page).click();
  await page.selectOption('#wall-example', file);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
}
async function abrirMuro(page) {
  await page.goto(`${BASE}?herramienta=muros`, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
}
/** FHWA calculado → «Revisar la estabilidad global…» → «Crear el talud»: el talud con origen vivo. */
async function taludDesdeMuro(page, file) {
  await abrirMuro(page);
  await elegirEjemplo(page, file);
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
/** Abre un modelo del editor desde un buffer (nombre sin «_»). */
async function abrirModelo(page, nombre, modelo) {
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid="editor-app"]', { timeout: 60000 });
  await page.setInputFiles('[data-testid="file-open"]', { name: nombre, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(modelo)) });
  await page.waitForTimeout(700);
}
async function guardarModelo(page, nombre) {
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
/** «Deshacer» o «Rehacer»: el botón de la cabecera y, en pantallas estrechas, el ítem del menú «Editar». */
async function historial(page, nombre) {
  const directo = page.getByRole('button', { name: nombre }).first();
  if (await directo.isVisible().catch(() => false)) {
    await directo.click();
    return;
  }
  await page.getByRole('button', { name: 'Editar', exact: true }).click();
  await page.locator('.dd-menu:popover-open').getByRole('button', { name: new RegExp(`^${nombre}`) }).first().click();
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
const anuncioVivo = async (page) => {
  await page.waitForTimeout(450); // el anuncio se escribe 150 ms después del cálculo (useAnnouncer)
  return page.evaluate(() => (document.querySelector('[data-testid="live-polite"]')?.textContent ?? '').replace(/\s+/g, ' ').trim());
};
const tablaDeResultados = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="results-panel"] table[data-results-table] tbody tr')].map((tr) => ({
      metodo: tr.querySelector('td')?.textContent.trim() ?? '',
      invalido: tr.querySelector('td[data-fs-invalid]') !== null,
      fs: tr.children[1]?.innerText.replace(/\s+/g, ' ').trim() ?? '',
    })),
  );
const textoDelBloque = (page) => page.evaluate(() => (document.querySelector('[data-testid="wall-review"]')?.textContent ?? '').replace(/\s+/g, ' ').trim());
const estadoDelBloque = (page) => page.evaluate(() => document.querySelector('[data-testid="wall-review"]')?.getAttribute('data-status') ?? null);
async function seccionDelInforme(page) {
  await page.locator('#view-report').click();
  await page.waitForTimeout(300);
  return page.evaluate(() => {
    const s = document.querySelector('[data-testid="report-wall-review"]');
    if (!s) return null;
    return {
      bloquea: s.getAttribute('data-blocked'),
      metodos: [...s.querySelectorAll('[data-testid="report-wall-review-methods"] li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim()),
      texto: s.textContent.replace(/\s+/g, ' ').trim(),
    };
  });
}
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

/** El panel Materiales: la tarjeta protegida (`fieldset[data-protected]`) con sus campos, el texto y el orden de tabulación. */
async function tarjetaProtegida(page) {
  return page.evaluate((texto) => {
    const card = document.querySelector('fieldset[data-protected="true"]');
    if (!card) return null;
    const inputs = [...card.querySelectorAll('input')];
    const note = card.querySelector('[data-testid="material-protected"]');
    const visible = !!note && note.getClientRects().length > 0;
    return {
      legend: card.querySelector('legend')?.textContent.trim() ?? null,
      campos: inputs.map((i) => ({ path: i.getAttribute('data-path'), valor: i.value, readOnly: i.readOnly, ariaReadonly: i.getAttribute('aria-readonly'), disabled: i.disabled, describedBy: (i.getAttribute('aria-describedby') ?? '').split(' ').includes(note?.id ?? '∅') })),
      selects: card.querySelectorAll('select').length,
      checkboxes: card.querySelectorAll('input[type=checkbox]').length,
      textoVisible: visible && note.textContent.trim() === texto,
      pendiente: card.querySelector('[data-testid="material-pending"]') !== null,
    };
  }, PROTEGIDO);
}
const campoDe = (card, key) => card?.campos.find((c) => c.path?.endsWith(`/${key}`));
/** Rutas de los campos en el orden de tabulación de la tarjeta: se enfoca el primero y se avanza con Tab. */
async function ordenDeTabulacion(page, n) {
  const primero = page.locator('fieldset[data-protected="true"] input').first();
  await primero.focus();
  const rutas = [];
  for (let i = 0; i < n; i += 1) {
    rutas.push(await page.evaluate(() => document.activeElement?.getAttribute('data-path') ?? document.activeElement?.tagName ?? null));
    await page.keyboard.press('Tab');
  }
  return rutas;
}

/** El panel Materiales con el muro: solo lectura, texto enlazado, sin cambios al intentar escribir, axe, sin «_» (y captura). */
async function comprobarPanel(page, tag, captura) {
  await verMateriales(page);
  const card = await tarjetaProtegida(page);
  check(`${tag}: panel: la tarjeta del muro existe y su leyenda es «Material muro-rigido»`, card !== null && card.legend === 'Material muro-rigido', { legend: card?.legend });
  const nombre = campoDe(card, 'name');
  const phi = campoDe(card, 'friction_angle');
  const coh = campoDe(card, 'cohesion');
  check(`${tag}: panel: nombre, γ, c′ y φ′ se ven con los valores del muro (c′ = 5000 y φ′ = 45°)`, nombre?.valor === NOMBRE_MURO && campoDe(card, 'unit_weight')?.valor !== '' && coh?.valor === '5000' && phi?.valor === '45', { nombre: nombre?.valor, c: coh?.valor, phi: phi?.valor });
  check(
    `${tag}: panel: todos los campos son readOnly con aria-readonly y ninguno disabled; sin selectores ni casillas`,
    card !== null && card.campos.length >= 5 && card.campos.every((c) => c.readOnly && c.ariaReadonly === 'true' && !c.disabled) && card.selects === 0 && card.checkboxes === 0 && !card.pendiente,
    { campos: card?.campos.length },
  );
  check(`${tag}: panel: el texto del contrato está visible y todos los campos lo referencian con aria-describedby`, card?.textoVisible === true && card.campos.every((c) => c.describedBy), { visible: card?.textoVisible });
  const orden = await ordenDeTabulacion(page, 6);
  const rutas = card?.campos.map((c) => c.path) ?? [];
  check(`${tag}: panel: el teclado alcanza los campos de solo lectura en orden (no están fuera de la tabulación)`, rutas.slice(0, 5).every((r) => orden.includes(r)) && orden.indexOf(rutas[0]) === 0, { orden });
  // Escribir en el campo de solo lectura no cambia nada (ni el modelo ni el valor).
  for (const [key, texto] of [['name', 'Bloque concreto'], ['friction_angle', '42']]) {
    const campo = page.locator(`fieldset[data-protected="true"] input[data-path$="/${key}"]`);
    await campo.click();
    await page.keyboard.press('Control+a');
    await page.keyboard.type(texto);
    await page.keyboard.press('Tab');
  }
  await page.waitForTimeout(300);
  const despues = await tarjetaProtegida(page);
  check(`${tag}: panel: escribir otro nombre y φ′ = 42° en los campos no cambia los valores`, campoDe(despues, 'name')?.valor === NOMBRE_MURO && campoDe(despues, 'friction_angle')?.valor === '45', { nombre: campoDe(despues, 'name')?.valor, phi: campoDe(despues, 'friction_angle')?.valor });
  const violaciones = await axeSerious(page);
  check(`${tag}: panel: axe sin violaciones serias ni críticas`, violaciones.length === 0, { violaciones });
  check(`${tag}: panel: ningún texto visible con «_» fuera de code, pre y textarea`, (await guionesBajos(page)).length === 0, { hits: (await guionesBajos(page)).slice(0, 4) });
  await page.locator('fieldset[data-protected="true"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, `${captura}.png`) });
}

/** El bloqueo en todo lo que muestra el FS: chip, HUD, anuncio vivo, tabla, bloque, Informe y, si se pide, PDF y CSV. */
async function comprobarBloqueo(page, tag, rotulo, { bloquea, vigencia = null, pdf = null, csv = null, metodos }) {
  const chip = await chipDeCabecera(page);
  check(`${tag}: ${rotulo}: el chip dice «${CHIP_BLOQUEADO}», en rojo y sin cifra de FS`, chip.texto === CHIP_BLOQUEADO && chip.tono === 'nok' && !/\d,\d{3}/.test(chip.texto), chip);
  const hud = await hudDelLienzo(page);
  check(
    `${tag}: ${rotulo}: el HUD dice «${HUD_BLOQUEADO}» y cada método «FS no válido»`,
    hud?.bloqueado === 'true' && hud.fsMin === HUD_BLOQUEADO && hud.metodos.length === metodos && hud.metodos.every((t) => t === 'FS no válido') && !/\d,\d{3}/.test(hud.texto),
    hud ?? {},
  );
  const anuncio = await anuncioVivo(page);
  check(`${tag}: ${rotulo}: el anuncio vivo nombra el bloqueo y no da los FS`, anuncio.startsWith('Cálculo completado: Bloqueado: la superficie cruza el muro.') && !/\d,\d{3}/.test(anuncio), { anuncio });
  await verResultados(page);
  const filas = await tablaDeResultados(page);
  check(
    `${tag}: ${rotulo}: la tabla marca «${FS_NO_VALIDO_TABLA}» en cada método y el valor crudo va rotulado como diagnóstico`,
    filas.length === metodos && filas.every((f) => f.invalido && f.fs.includes(FS_NO_VALIDO_TABLA) && /Valor crudo \(solo diagnóstico\): \d+,\d{3}/.test(f.fs)),
    { filas },
  );
  const texto = await textoDelBloque(page);
  check(
    `${tag}: ${rotulo}: el bloque «Revisión del muro» bloquea con su texto${vigencia ? ' y agrega la vigencia' : ' y no dice «El talud cambió»'}`,
    (await estadoDelBloque(page)) === 'blocked' && texto.includes(bloquea) && (vigencia ? texto.includes(vigencia) : !texto.includes(CAMBIO)),
    { texto: texto.slice(0, 200) },
  );
  const informe = await seccionDelInforme(page);
  check(
    `${tag}: ${rotulo}: la vista Informe lleva «Revisión del muro» con el bloqueo y «FS no válido» junto a cada método`,
    informe !== null && informe.bloquea === 'true' && informe.texto.includes(bloquea) && informe.metodos.length === metodos && informe.metodos.every((t) => /: FS no válido$/.test(t)),
    informe ?? {},
  );
  if (pdf !== null) {
    const t = await textoDelPdf(page, pdf);
    check(`${tag}: ${rotulo}: el PDF lleva «Revisión del muro» con el bloqueo y «FS no válido» por método`, t.includes('Revisión del muro') && t.includes(bloquea) && (t.match(/FS no válido/g) ?? []).length >= metodos && /Estado Bloquea/.test(t), { noValidos: (t.match(/FS no válido/g) ?? []).length });
  }
  if (csv !== null) {
    const t = await textoDelCsv(page, csv);
    const filasCsv = t.trim().split(/\r?\n/);
    const col = filasCsv[0].split(',').indexOf('fs_valido_global');
    check(`${tag}: ${rotulo}: el CSV de resultados trae «fs_valido_global» y ninguna fila lo da como válido`, col >= 0 && filasCsv.slice(1).every((f) => /^(no|false|0)/i.test(f.split(',')[col] ?? '')), { columna: col, ejemplo: filasCsv[1]?.slice(0, 120) });
  }
}

/** Sin bloqueo: el chip da un FS y el HUD no marca bloqueo (el muro ya no está en el modelo). */
async function comprobarSinBloqueo(page, tag, rotulo) {
  const chip = await chipDeCabecera(page);
  const hud = await hudDelLienzo(page);
  check(`${tag}: ${rotulo}: sin el muro en el modelo el HUD da un FS y ni el chip ni el HUD bloquean (FS ${hud?.fsMin})`, /^\d+,\d{3}$/.test(hud?.fsMin ?? '') && !/Bloqueado/.test(chip.texto ?? '') && hud?.bloqueado !== 'true', { chip: chip.texto, hud: hud?.fsMin });
  await verResultados(page);
  check(`${tag}: ${rotulo}: sin el muro no hay bloque «Revisión del muro» que bloquee`, (await estadoDelBloque(page)) !== 'blocked', { estado: await estadoDelBloque(page) });
}

/** Asigna la región del muro a otro material en «Material por región» (paso Materiales). Devuelve el id elegido o `null`. */
async function reasignarRegionDelMuro(page) {
  await verMateriales(page);
  const destino = await page.evaluate(() => {
    const sel = [...document.querySelectorAll('select[data-path^="/regions/"][data-path$="/material"]')].find((s) => s.value === 'muro-rigido');
    if (!sel) return null;
    const otro = [...sel.options].find((o) => o.value !== 'muro-rigido' && !/no existe/.test(o.textContent));
    return otro ? { ruta: sel.getAttribute('data-path'), valor: otro.value } : null;
  });
  if (destino === null) return null;
  await page.selectOption(`select[data-path="${destino.ruta}"]`, destino.valor);
  await page.waitForTimeout(300);
  return destino.valor;
}
const regionesDelMuro = (page) => page.evaluate(() => [...document.querySelectorAll('select[data-path^="/regions/"][data-path$="/material"]')].filter((s) => s.value === 'muro-rigido').length);
const captura = (page, nombre) => page.screenshot({ path: path.join(OUT, `${nombre}.png`) });

async function recorridoA(browser, tema, vp) {
  const clave = `${tema}-${vp.w}`;
  const tag = `${tema === 'dark' ? 'oscuro' : 'claro'} ${vp.w}: modelo del revisor`;
  const conPdf = PDF_EN.has(clave);
  const { ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h });
  try {
    await abrirModelo(page, 'muro-propio.ogs.json', MODELO_REVISOR);
    check(`${tag}: calcula`, (await calcular(page)) === 'current', {});
    await comprobarBloqueo(page, tag, 'inicial', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 2, pdf: conPdf ? `a-inicial-${clave}` : null, csv: conPdf ? `a-inicial-${clave}` : null });
    // Secuencia de R-E-01: el panel no deja cambiar ni el nombre ni φ′.
    await comprobarPanel(page, tag, `a-panel-${clave}`);
    check(`${tag}: tras intentar cambiar nombre y φ′ el resultado sigue vigente (el modelo no cambió)`, (await chipDeCabecera(page)).texto === CHIP_BLOQUEADO, await chipDeCabecera(page));
    check(`${tag}: al recalcular, el bloqueo sigue`, (await calcular(page)) === 'current' && (await chipDeCabecera(page)).texto === CHIP_BLOQUEADO, await chipDeCabecera(page));
    await comprobarBloqueo(page, tag, 'tras la secuencia de R-E-01', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 2, pdf: conPdf ? `a-secuencia-${clave}` : null, csv: conPdf ? `a-secuencia-${clave}` : null });

    // Guardar y reabrir conservan el bloqueo y la tarjeta de solo lectura.
    const guardado = await guardarModelo(page, `a-guardado-${clave}.ogs.json`);
    const doc = JSON.parse(readFileSync(guardado, 'utf8'));
    const m = doc.materials.find((x) => x.id === 'muro-rigido');
    check(`${tag}: el archivo guardado conserva el nombre, c′ = 5000 y φ′ = 45`, m?.name === NOMBRE_MURO && m.cohesion === 5000 && m.friction_angle === 45, { m });
    await abrirArchivo(page, guardado);
    check(`${tag}: reabierto, calcula y bloquea`, (await calcular(page)) === 'current' && (await chipDeCabecera(page)).texto === CHIP_BLOQUEADO, await chipDeCabecera(page));
    await verMateriales(page);
    const reabierta = await tarjetaProtegida(page);
    check(`${tag}: reabierto, la tarjeta del muro sigue de solo lectura con el texto`, reabierta !== null && reabierta.textoVisible && reabierta.campos.every((c) => c.readOnly), {});

    // Lo que sigue permitido: asignar la región a otro material quita el muro del modelo; deshacer lo devuelve; rehacer lo quita.
    const destino = await reasignarRegionDelMuro(page);
    check(`${tag}: «Material por región» deja asignar la región del muro a otro material (${destino})`, destino === 'relleno' && (await regionesDelMuro(page)) === 0, { destino });
    check(`${tag}: sin el muro calcula`, (await calcular(page)) === 'current', {});
    await comprobarSinBloqueo(page, tag, 'región reasignada');
    await captura(page, `a-sin-muro-${clave}`);
    await historial(page, 'Deshacer');
    await page.waitForTimeout(300);
    check(`${tag}: deshacer devuelve la región al muro`, (await regionesDelMuro(page)) === 1, { regiones: await regionesDelMuro(page) });
    check(`${tag}: con el muro devuelto calcula y bloquea`, (await calcular(page)) === 'current' && (await chipDeCabecera(page)).texto === CHIP_BLOQUEADO, await chipDeCabecera(page));
    await historial(page, 'Rehacer');
    await page.waitForTimeout(300);
    check(`${tag}: rehacer quita otra vez el muro del modelo`, (await regionesDelMuro(page)) === 0, {});
    check(`${tag}: con el muro quitado calcula y no bloquea`, (await calcular(page)) === 'current' && !/Bloqueado/.test((await chipDeCabecera(page)).texto ?? ''), await chipDeCabecera(page));
  } catch (e) {
    check(`${tag}: el recorrido termina sin excepción`, false, { error: String(e?.message ?? e).split('\n')[0] });
    await captura(page, `excepcion-a-${clave}`).catch(() => {});
  } finally {
    await ctx.close();
  }
}

/** Un suelo propio con el id reservado que no cumple el criterio sigue editable (nota del punto 1). */
async function recorridoSuelo(browser, tema, vp) {
  const clave = `${tema}-${vp.w}`;
  const tag = `${tema === 'dark' ? 'oscuro' : 'claro'} ${vp.w}: suelo con el id reservado`;
  const { ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h });
  try {
    await abrirModelo(page, 'suelo-reservado.ogs.json', MODELO_SUELO_RESERVADO);
    await verMateriales(page);
    check(`${tag}: no hay tarjeta protegida`, (await tarjetaProtegida(page)) === null, {});
    const campo = page.locator('input[data-path="/materials/1/name"]');
    check(`${tag}: el nombre es editable`, !(await campo.evaluate((e) => e.readOnly || e.disabled)), {});
    await poner(page, '/materials/1/friction_angle', '33');
    await poner(page, '/materials/1/name', 'Arena fina');
    await page.waitForTimeout(300);
    check(`${tag}: el cambio de φ′ y de nombre se aplica`, (await page.locator('input[data-path="/materials/1/friction_angle"]').inputValue()) === '33' && (await campo.inputValue()) === 'Arena fina', {});
    check(`${tag}: calcula sin bloqueo`, (await calcular(page)) === 'current' && !/Bloqueado/.test((await chipDeCabecera(page)).texto ?? ''), await chipDeCabecera(page));
    await captura(page, `suelo-reservado-${clave}`);
  } catch (e) {
    check(`${tag}: el recorrido termina sin excepción`, false, { error: String(e?.message ?? e).split('\n')[0] });
  } finally {
    await ctx.close();
  }
}

async function recorridoB(browser, tema, vp) {
  const clave = `${tema}-${vp.w}`;
  const tag = `${tema === 'dark' ? 'oscuro' : 'claro'} ${vp.w}: talud desde FHWA`;
  const conPdf = PDF_EN.has(clave);
  const { ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h });
  try {
    check(`${tag}: el muro FHWA calcula`, (await taludDesdeMuro(page, 'fhwa_ejemplo_1')) === 'current', {});
    check(`${tag}: el talud nuevo calcula con el bloque «Revisión del muro» (origen vivo)`, (await calcular(page)) === 'current', {});
    await verResultados(page);
    check(`${tag}: el bloque no dice «El talud cambió» antes de tocar nada`, !(await textoDelBloque(page)).includes(CAMBIO) && (await estadoDelBloque(page)) !== 'changed', { estado: await estadoDelBloque(page) });
    await comprobarPanel(page, tag, `b-panel-${clave}`);
    await verResultados(page);
    check(`${tag}: tras intentar cambiar nombre y φ′ el origen sigue vivo (el bloque no dice «El talud cambió»)`, (await estadoDelBloque(page)) !== 'changed' && !(await textoDelBloque(page)).includes(CAMBIO), { estado: await estadoDelBloque(page) });
    await cruzarElMuro(page);
    check(`${tag}: con la búsqueda que cruza el muro calcula`, (await calcular(page)) === 'current', {});
    await comprobarBloqueo(page, tag, 'búsqueda que cruza el muro', { bloquea: BLOQUEA_CON_ORIGEN, metodos: 3, pdf: conPdf ? `b-cruce-${clave}` : null, csv: conPdf ? `b-cruce-${clave}` : null });
    await captura(page, `b-bloqueo-${clave}`);

    // Guardar y reabrir (sin origen): el bloqueo sigue y la tarjeta es de solo lectura.
    const guardado = await guardarModelo(page, `b-guardado-${clave}.ogs.json`);
    await abrirArchivo(page, guardado);
    check(`${tag}: reabierto, calcula y bloquea`, (await calcular(page)) === 'current' && (await chipDeCabecera(page)).texto === CHIP_BLOQUEADO, await chipDeCabecera(page));
    await verMateriales(page);
    const reabierta = await tarjetaProtegida(page);
    check(`${tag}: reabierto, la tarjeta del muro sigue de solo lectura con el texto`, reabierta !== null && reabierta.textoVisible && reabierta.campos.every((c) => c.readOnly), {});

    // Reasignar la región a un suelo quita el muro del modelo; deshacer lo devuelve.
    const destino = await reasignarRegionDelMuro(page);
    check(`${tag}: «Material por región» deja asignar la región del muro a un suelo (${destino})`, destino !== null && (await regionesDelMuro(page)) === 0, { destino });
    check(`${tag}: sin el muro calcula`, (await calcular(page)) === 'current', {});
    await comprobarSinBloqueo(page, tag, 'región reasignada');
    await historial(page, 'Deshacer');
    await page.waitForTimeout(300);
    check(`${tag}: deshacer devuelve el muro y, al calcular, bloquea`, (await regionesDelMuro(page)) === 1 && (await calcular(page)) === 'current' && (await chipDeCabecera(page)).texto === CHIP_BLOQUEADO, await chipDeCabecera(page));
  } catch (e) {
    check(`${tag}: el recorrido termina sin excepción`, false, { error: String(e?.message ?? e).split('\n')[0] });
    await captura(page, `excepcion-b-${clave}`).catch(() => {});
  } finally {
    await ctx.close();
  }
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
try {
  for (const tema of TEMAS) {
    for (const vp of ANCHOS) {
      if (SOLO !== null && !SOLO.has(`${tema}-${vp.w}`)) continue;
      await recorridoA(browser, tema, vp);
      await recorridoSuelo(browser, tema, vp);
      await recorridoB(browser, tema, vp);
    }
  }
} finally {
  await browser.close();
}

check('sin errores de consola ni de página', errors.length === 0, { errores: [...new Set(errors)].slice(0, 8) });
writeFileSync(path.join(OUT, 'muro_protegido.json'), JSON.stringify({ results, failed }, null, 2));
console.log(`RESUMEN OK=${results.length - failed} FAIL=${failed}`);
process.exit(failed === 0 ? 0 : 1);
