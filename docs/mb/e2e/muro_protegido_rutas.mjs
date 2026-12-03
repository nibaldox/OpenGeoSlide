// Guion e2e de las rutas de la protección del muro (MB-E33.11, modelo A fase 3, P3-W; hallazgos R-Q-01 a R-Q-03 y la cobertura que pidió la revisión RMG,
// lente Q). Complementa a `muro_protegido.mjs`: ahí están las rutas del revisor de la lente P; aquí, las que la lente Q dejó sin ejecutar. En cada ruta el
// material del muro sigue protegido (una sola tarjeta de solo lectura, sin copias) y el bloqueo de una superficie que cruza el muro sigue en el chip, el
// HUD, la tabla, el Informe y, en dos recorridos, el PDF y el CSV, contrastado con `ogs analyze` sobre el archivo guardado (hay bases en el material del
// muro si y solo si el chip bloquea; las cifras crudas del motor van en la línea de cada comprobación y no son un FS válido de estabilidad global):
//   T. un talud recién creado (origen vivo) desde un muro en voladizo (Craig), un berlinés (FHWA) y una tablestaca (Das), cada uno con una búsqueda que
//      cruza el muro, «Convertir los valores» a imperial, «Dividir región» sobre el muro y la vuelta a SI (desde MB-E35 el talud del puente trae el rol del muro);
//      T2. lo mismo con el guardado del mismo talud sin el rol (el fixture heredado: un archivo anterior a MB-E35, criterio por propiedades o identidad);
//   D. DXF: «Agregar» una capa de suelo a un modelo con muro (bloquea) y «Reemplazar» las regiones (el muro sale del modelo, su material sigue en la lista,
//      protegido), y deshacer devuelve el muro; D2: «Reemplazar» con una superficie que sigue calculando (FS válido en las seis salidas, sin bloqueo),
//      deshacer y rehacer;
//   V. mover un vértice de la región del muro;
//   E. eliminar la región del muro y deshacer y rehacer (con el diálogo de unidades sobre el material sin región: MB-E33.11.b);
//   N. el rechazo de «Nuevo material» con c′ = 5000 y φ′ = 45° seguido de deshacer y rehacer (el rechazado no entra y la edición anterior sí se deshace);
//   B. recuperar un borrador con el muro (recarga de la página) desde un talud con origen vivo; B2. lo mismo con un modelo sin rol (heredado);
//   A. el anuncio al reasignar con dos materiales protegidos (MB-E33.11.a, R-Q-01: nombra la región que conserva «Bloque protegido 2»);
//   (MB-E33.11.e.7, R-R-07: cada brecha que nombró la revisión RMH tiene una comprobación que falla ante la regresión; ver `esperado` en
//   `coherenteConElMotor` y `comprobarSinBloqueo`; sin `OGS_BIN` el guion falla.)
//   U. los tres casos del diálogo de unidades de MB-E33.11.b y d (R-Q-02 y R-Q-03; el muro del puente también), con axe en el diálogo, en los cuatro recorridos (claro y oscuro, 1440 y 390):
//      sistema conocido, sistema sin convención («kPa») y material del muro sin región; y que lo que dice el texto funciona.
//
// Chrome headless con playwright-core (la carpeta OGS_Q lo tiene instalado, con axe-core).
// Uso: OGS_URL=http://127.0.0.1:5282/ OGS_Q=<carpeta con playwright-core y axe-core> node docs/mb/e2e/muro_protegido_rutas.mjs
// Variables: OGS_SOLO (recorridos tema-ancho que se corren, p. ej. `dark-1440,light-390`; por omisión los cuatro: las rutas T, D, V, E, N, B y A solo se
// corren en `dark-1440` y `light-390`, que son los que bajan el PDF y el CSV; la U en los cuatro), OGS_RUTAS (una expresión regular sobre el rótulo de la
// ruta), OGS_URL (por omisión http://127.0.0.1:5195/), OGS_Q (por omisión $TMPDIR/mb-e2e/Q), OGS_BIN (la CLI `ogs`, por omisión target/release/ogs del
// repositorio; sin ella se omite la comprobación contra el motor), OGS_CHROME, OUT (por omisión $TMPDIR/muro_protegido_rutas; escribe
// `muro_protegido_rutas.json` y las capturas). Salida: una línea OK/FAIL por comprobación y un RESUMEN. Código 0 si no hay FAIL.

import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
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
const OUT = process.env.OUT ?? path.join(TMP, 'muro_protegido_rutas');
const CHROME = process.env.OGS_CHROME ?? '/usr/bin/google-chrome-stable';
const OGS_BIN = process.env.OGS_BIN ?? fileURLToPath(new URL('../../../target/release/ogs', import.meta.url));
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const DXF = fileURLToPath(new URL('../../../apps/web/src/io/dxf/fixtures/terraplen.dxf', import.meta.url));
const DXF_CORTE = path.join(FIXTURES, 'corte-dxf.dxf');
mkdirSync(OUT, { recursive: true });

const TEMAS = ['dark', 'light'];
const ANCHOS = [
  { w: 1440, h: 900 },
  { w: 390, h: 844 },
];
/** Recorridos donde se baja el PDF y el CSV (cada uno tarda lo suyo) y se corren las rutas largas. */
const PDF_EN = new Set(['dark-1440', 'light-390']);
const SOLO = process.env.OGS_SOLO ? new Set(process.env.OGS_SOLO.split(',')) : null;

// MB-E33.11.b: los tres textos de «Solo cambiar la etiqueta» deshabilitada (dicen qué hacer) y el que ya no debe aparecer.
const T_CONVERTIR = 'Cambiaría la resistencia del muro del puente sin convertirla: use «Convertir los valores».';
const T_PRIMERO_SI = 'Cambie primero la etiqueta a «SI» (el muro ya cuenta en SI) y después use «Convertir los valores».';
const T_SIN_REGION = (nombre) => `El material «${nombre}» del muro sigue en la lista aunque ninguna región lo usa: quítelo en Materiales para cambiar solo la etiqueta, o use «Convertir los valores».`;
const T_ANTERIOR = 'El modelo tiene el muro del puente';
const CRUZA = /cruza (el muro|la región rígida del muro)/;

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

const RESERVADO =
  'c′ = 5000 kPa con φ′ = 45° (o el id «muro-rigido» con el nombre «Muro (región rígida)») está reservado al muro que crea el puente; use otro valor.';
const DOS_PARTES = 'Las dos partes conservan el material del muro.';
const REASIGNADA = (nombre) => `La región del muro quedó con «${nombre}»: el muro ya no está en el modelo y el FS es el de ese material.`;
/** 5000 kPa en psf, con el factor de `state/units.ts` (las dos definiciones exactas del pie y de la libra-fuerza). */
const FACTOR_PSF = 1000 / 4.4482216152605 / (1 / 0.3048) ** 2;
/** El criterio del muro rígido (`bridge/rigidMaterial.ts`) sobre un material de un archivo guardado. */
const esMuro = (m, units, materiales = [m]) => {
  // MB-E35.3: con rol en algún material, el muro es solo el material con `role: "rigid_wall"`; sin rol, el criterio heredado (propiedades, o id con nombre).
  if (materiales.some((x) => x.role !== undefined && x.role !== null)) return m.role === 'rigid_wall';
  const c = /^\s*imp/i.test(units ?? '') ? m.cohesion / FACTOR_PSF : m.cohesion;
  return (typeof m.cohesion === 'number' && Math.abs(c - 5000) <= 5000e-9 && m.friction_angle === 45) || (m.id === 'muro-rigido' && m.name === NOMBRE_MURO);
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


/** El bloqueo en todo lo que muestra el FS: chip, HUD, anuncio vivo, tabla, bloque, Informe y, si se pide, PDF y CSV. */
/** ¿`texto` contiene `b` (un texto o una expresión regular)? */
const contiene = (texto, b) => (b instanceof RegExp ? b.test(texto) : texto.includes(b));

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
    (await estadoDelBloque(page)) === 'blocked' && contiene(texto, bloquea) && (vigencia === false ? true : vigencia ? texto.includes(vigencia) : !texto.includes(CAMBIO)),
    { texto: texto.slice(0, 200) },
  );
  const informe = await seccionDelInforme(page);
  check(
    `${tag}: ${rotulo}: la vista Informe lleva «Revisión del muro» con el bloqueo y «FS no válido» junto a cada método`,
    informe !== null && informe.bloquea === 'true' && contiene(informe.texto, bloquea) && informe.metodos.length === metodos && informe.metodos.every((t) => /: FS no válido$/.test(t)),
    informe ?? {},
  );
  if (pdf !== null) {
    const t = await textoDelPdf(page, pdf);
    check(`${tag}: ${rotulo}: el PDF lleva «Revisión del muro» con el bloqueo y «FS no válido» por método`, t.includes('Revisión del muro') && contiene(t, bloquea) && (t.match(/FS no válido/g) ?? []).length >= metodos && /Estado Bloquea/.test(t), { noValidos: (t.match(/FS no válido/g) ?? []).length });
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


const num = (t) => Number(String(t).replace(/\s/g, '').replace('−', '-').replace(',', '.'));
const redondeo1 = (v) => Math.round(v * 10) / 10;

/** «Proyecto → Unidades → <a>»: abre el diálogo de unidades (sin elegir). */
async function abrirDialogoDeUnidades(page, a) {
  await page.locator('#mode-edit').click();
  await page.locator('#ea-tab-project').click();
  await page.locator('[data-path="/units"]').selectOption(a);
  await page.locator('[data-testid="units-dialog"]').waitFor({ state: 'visible', timeout: 10000 });
}
/** Cambia el sistema de unidades convirtiendo los valores (la opción recomendada del diálogo). */
async function convertirUnidades(page, a) {
  await abrirDialogoDeUnidades(page, a);
  await page.locator('[data-units-choice="convert"]').click();
  await page.waitForTimeout(450);
}

/** Las tarjetas del panel Materiales: leyenda, si son protegidas y la cohesión que muestran. */
async function tarjetasDeMateriales(page) {
  await verMateriales(page);
  return page.evaluate(() =>
    [...document.querySelectorAll('#ea-tabpanel fieldset.ep-card')].map((f) => ({
      legend: f.querySelector('legend')?.textContent.trim() ?? '',
      protegida: f.getAttribute('data-protected') === 'true',
      cohesion: f.querySelector('input[data-path$="/cohesion"]')?.value ?? null,
      editable: [...f.querySelectorAll('input')].some((i) => !i.readOnly && !i.disabled),
    })),
  );
}
/** Los materiales de cada región (`Material por región`), en el orden de las regiones. */
async function materialesDeRegiones(page) {
  await verMateriales(page);
  return page.evaluate(() => [...document.querySelectorAll('select[data-path^="/regions/"][data-path$="/material"]')].map((sel) => sel.value));
}

/** El lector del cursor del teclado: «Cursor: x 15,4 m, y 3,2 m.» en la región viva; se da por leído cuando dos lecturas seguidas coinciden. */
async function lectorDelCursor(page) {
  const leer = async () => {
    const t = ((await page.textContent('[data-testid="live-polite"]')) ?? '').replace('−', '-');
    const m = /Cursor: x (-?[\d.,]+) \S+, y (-?[\d.,]+)/.exec(t);
    return m ? [num(m[1]), num(m[2])] : null;
  };
  for (let i = 0; i < 60; i += 1) {
    const a = await leer();
    if (a !== null) {
      await page.waitForTimeout(90);
      const b = await leer();
      if (b !== null && a[0] === b[0] && a[1] === b[1]) return a;
    } else {
      await page.waitForTimeout(50);
    }
  }
  return null;
}
/** Lleva el cursor de «Dividir región» a (tx, ty) con las flechas (0,1 por paso; Mayús ×10; Ctrl ×100). */
async function moverCursor(page, tx, ty) {
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(120);
  let cur = await lectorDelCursor(page);
  for (let intento = 0; intento < 3 && cur !== null; intento += 1) {
    for (const [eje, destino, mas, menos] of [[0, tx, 'ArrowRight', 'ArrowLeft'], [1, ty, 'ArrowUp', 'ArrowDown']]) {
      let n = Math.round((destino - cur[eje]) * 10);
      const tecla = n >= 0 ? mas : menos;
      n = Math.abs(n);
      for (const [mod, paso] of [['Control', 100], ['Shift', 10], [null, 1]]) {
        for (let k = Math.floor(n / paso); k > 0; k -= 1) {
          if (mod) await page.keyboard.down(mod);
          await page.keyboard.press(tecla);
          if (mod) await page.keyboard.up(mod);
        }
        n %= paso;
      }
    }
    await page.waitForTimeout(150);
    cur = await lectorDelCursor(page);
    if (cur !== null && Math.abs(cur[0] - tx) < 0.05 && Math.abs(cur[1] - ty) < 0.05) return cur;
  }
  return cur;
}
/**
 * «Dividir región» sobre la región del muro (la primera con `muro-rigido`): la elige en el panel Geometría («Seleccionar en el lienzo»), pulsa
 * «Dividir región…» y traza con el teclado, a media altura, de su arista izquierda a la derecha (el cursor se ajusta a la arista). Devuelve el anuncio.
 */
async function dividirRegionDelMuro(page, ocurrencia = 0) {
  await page.locator('#mode-edit').click();
  await page.locator('#ea-tab-geometry').click();
  await page.waitForTimeout(300);
  const indice = await page.evaluate((n) => [...document.querySelectorAll('select[data-path^="/regions/"][data-path$="/material"]')].flatMap((sel, i) => (sel.value === 'muro-rigido' ? [i] : []))[n] ?? -1, ocurrencia);
  if (indice < 0) throw new Error('el modelo no tiene la región del muro');
  await page.getByRole('button', { name: 'Seleccionar en el lienzo' }).nth(indice).click();
  await page.waitForTimeout(350);
  const celdas = await page.evaluate((i) => [...document.querySelectorAll(`[data-path^="/regions/${i}/polygon/"]`)].map((e) => [e.getAttribute('data-path'), e.value]), indice);
  const xs = celdas.filter(([r]) => r.endsWith('/x')).map(([, v]) => num(v));
  const ys = celdas.filter(([r]) => r.endsWith('/y')).map(([, v]) => num(v));
  const [x0, x1, y] = [redondeo1(Math.min(...xs)), redondeo1(Math.max(...xs)), redondeo1((Math.min(...ys) + Math.max(...ys)) / 2)];
  const FINAL = /dividida en dos|No se puede|no atraviesa|necesita/;
  let anuncio = '';
  for (let intento = 0; intento < 3 && !/dividida en dos/.test(anuncio); intento += 1) {
    // Un intento: «Dividir región…», el primer punto en la arista izquierda y el segundo en la derecha. Si el anuncio no cierra la división, se cancela y se repite.
    await page.getByRole('button', { name: /Dividir región…/ }).click();
    await page.waitForSelector('[data-testid="split-hint"]');
    await moverCursor(page, x0, y);
    await page.keyboard.press(' ');
    await page.waitForFunction(() => /Punto 1 colocado/.test(document.querySelector('[data-testid="live-polite"]')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => {});
    await moverCursor(page, x1, y);
    await page.keyboard.press(' ');
    anuncio = '';
    for (let i = 0; i < 30 && !FINAL.test(anuncio); i += 1) {
      await page.waitForTimeout(150);
      anuncio = ((await page.textContent('[data-testid="live-polite"]')) ?? '').replace(/\s+/g, ' ').trim();
    }
    if (!/dividida en dos/.test(anuncio)) {
      console.log(`INFO dividir región: intento ${intento + 1} sin división (${anuncio.slice(0, 110)}); se cancela y se repite`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
    }
  }
  return { anuncio, indice, x0, x1, y };
}
/** El índice de la región del muro (`muro-rigido`) cuyo centro está más arriba (`alto`) o más abajo en la figura. */
async function mitadDelMuro(page, alto) {
  await page.locator('#mode-edit').click();
  await page.waitForTimeout(250);
  return page.evaluate((arriba) => {
    const sels = [...document.querySelectorAll('select[data-path^="/regions/"][data-path$="/material"]')];
    const partes = sels.flatMap((sel, i) => {
      if (sel.value !== 'muro-rigido') return [];
      const poly = document.querySelector(`[data-layer="regions"] polygon[data-region="${i}"]`);
      const r = poly?.getBoundingClientRect();
      return r ? [{ i, cy: r.top + r.height / 2 }] : [];
    });
    partes.sort((a, b) => a.cy - b.cy);
    return partes.length === 0 ? null : (arriba ? partes[0] : partes[partes.length - 1]).i;
  }, alto);
}
/** Asigna la región `i` al material `id` en «Material por región» y devuelve el anuncio vivo. */
async function asignarRegion(page, i, id) {
  await verMateriales(page);
  await page.selectOption(`select[data-path="/regions/${i}/material"]`, id);
  return anuncioVivo(page);
}

/**
 * El FS que muestra la aplicación contra el motor: guarda el modelo (Archivo ▸ Guardar), corre `ogs analyze` sobre el archivo y comprueba que el chip
 * bloquea si y solo si alguna dovela del resultado del motor tiene su base en un material que cumple el criterio del muro (en el archivo guardado).
 * Es la invariante del contrato: ningún FS con una base en el material del muro se muestra como válido, con o sin origen.
 */
/**
 * Contrasta lo que muestra la aplicación con `ogs analyze` sobre el archivo guardado. Sin la CLI el guion FALLA (MB-E33.11.e.7: no se salta el contraste).
 * `esperado` (`true`: el motor tiene bases en el material del muro y el chip bloquea; `false`: ninguna base y no bloquea) evita que una regresión que
 * mueva a la vez el chip y el modelo pase inadvertida; con bloqueo, el valor crudo de cada método de la tabla es el del motor, y sin bloqueo el FS
 * mínimo del HUD es el menor FS del motor.
 */
async function coherenteConElMotor(page, tag, rotulo, nombre, esperado = undefined) {
  const chip = await chipDeCabecera(page);
  const ruta = await guardarModelo(page, `${nombre}.ogs.json`);
  if (!existsSync(OGS_BIN)) {
    check(`${tag}: ${rotulo}: la CLI del motor existe para el contraste (${OGS_BIN}; fije OGS_BIN)`, false, {});
    return null;
  }
  const doc = JSON.parse(readFileSync(ruta, 'utf8'));
  const motor = JSON.parse(execFileSync(OGS_BIN, ['analyze', ruta], { encoding: 'utf8', timeout: 120000, maxBuffer: 64 * 1024 * 1024 }));
  const rigidos = new Set(doc.materials.flatMap((m, i) => (esMuro(m, doc.units, doc.materials) ? [i] : [])));
  const bases = motor.results.map((r) => (r.slices ?? []).filter((x) => rigidos.has(x.material)).length);
  const enMuro = bases.some((n) => n > 0);
  const bloquea = chip.texto === CHIP_BLOQUEADO;
  const fs = motor.results.map((r) => r.fos);
  check(`${tag}: ${rotulo}: el motor da ${enMuro ? 'bases en el material del muro y el chip bloquea' : 'ninguna base en el material del muro y el chip no bloquea'}`, bloquea === enMuro && (esperado === undefined || enMuro === esperado), { chip: chip.texto, basesPorMetodo: bases, fs, esperado: esperado ?? null });
  const coma3 = (v) => (typeof v === 'number' ? v.toFixed(3).replace('.', ',') : null);
  if (bloquea) {
    const filas = await tablaDeResultados(page);
    const crudos = filas.map((f) => /Valor crudo \(solo diagnóstico\): (\d+,\d{3})/.exec(f.fs)?.[1] ?? null);
    check(`${tag}: ${rotulo}: el valor crudo de cada método es el del motor (${crudos.join(' / ')})`, crudos.length === fs.length && crudos.every((c, i) => c !== null && Math.abs(Number(c.replace(',', '.')) - fs[i]) <= 0.0015), { crudos, fs });
  } else if (!enMuro) {
    const hud = await hudDelLienzo(page);
    const menor = Math.min(...fs.filter((v) => typeof v === 'number'));
    check(`${tag}: ${rotulo}: el FS mínimo del HUD (${hud?.fsMin}) es el menor del motor (${coma3(menor)})`, hud?.fsMin === coma3(menor), { hud: hud?.fsMin, fs });
  }
  return { enMuro, bases };
}

/** Una ruta del grupo P en su propio contexto: una excepción es un FAIL de esa ruta y no corta las demás. */
async function rutaP(browser, tema, vp, rotulo, fn) {
  if (process.env.OGS_RUTAS && !new RegExp(process.env.OGS_RUTAS).test(rotulo)) return;
  const tag = `${tema === 'dark' ? 'oscuro' : 'claro'} ${vp.w}: ${rotulo}`;
  const { ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h });
  try {
    await fn(page, tag);
  } catch (e) {
    check(`${tag}: la ruta termina sin excepción`, false, { error: String(e?.message ?? e).split('\n')[0] });
    await captura(page, `excepcion-p-${rotulo.replace(/[^a-z0-9]+/gi, '-').slice(0, 30)}-${tema}-${vp.w}`).catch(() => {});
  } finally {
    await ctx.close();
  }
}

/** La tarjeta del muro sigue protegida (de solo lectura, con el texto) y es la única con `data-protected`. */
async function exigirTarjetaProtegida(page, tag, rotulo, leyenda) {
  const tarjetas = await tarjetasDeMateriales(page);
  const protegidas = tarjetas.filter((t) => t.protegida);
  check(`${tag}: ${rotulo}: la tarjeta del muro sigue protegida (${leyenda}) y sin copias: ${tarjetas.length} materiales`, protegidas.length === 1 && protegidas[0].legend === leyenda && !protegidas[0].editable, { tarjetas });
  return tarjetas;
}


const copia = (x) => JSON.parse(JSON.stringify(x));
const MODELO_P1 = {
  format: 'opengeoslide',
  version: '0.4',
  meta: { id: 'muro-propio-p1', title: 'Corte propio P1 con muro de 6,5 m' },
  units: 'SI',
  materials: [
    { id: 'relleno-arena', name: 'Relleno arenoso', model: 'mohr_coulomb', unit_weight: 18.5, cohesion: 2, friction_angle: 31 },
    { id: 'base-limosa', name: 'Base limo-arcillosa', model: 'mohr_coulomb', unit_weight: 20, cohesion: 12, friction_angle: 26 },
    { id: 'muro-rigido', name: NOMBRE_MURO, model: 'mohr_coulomb', unit_weight: 24, cohesion: 5000, friction_angle: 45 },
  ],
  regions: [
    { material: 'base-limosa', polygon: [[0, -10], [36, -10], [36, 0], [0, 0]] },
    { material: 'relleno-arena', polygon: [[0, 0], [15.4, 0], [15.4, 6.5], [0, 6.5]] },
    { material: 'muro-rigido', polygon: [[15.4, 0], [16, 0], [16, 6.5], [15.4, 6.5]] },
  ],
  slope: { direction: 'left_to_right' },
  analysis: { methods: ['spencer', 'morgenstern_price'], slices: 40, surface: { type: 'polyline', points: [[7.5, 6.5], [12.5, 2.8], [15.7, 1.2], [16, 0.9]] } },
};
const MODELO_P2 = copia(MODELO_P1);
MODELO_P2.meta = { id: 'muro-propio-p2', title: 'Corte propio P2 (muro por criterio a: propiedades exactas)' };
MODELO_P2.materials[2] = { id: 'pantalla-hormigon', name: 'Pantalla de hormigón', model: 'mohr_coulomb', unit_weight: 24, cohesion: 5000, friction_angle: 45 };
MODELO_P2.regions[2].material = 'pantalla-hormigon';
/** Un muro por propiedades (c′ = 5000, φ′ = 45°; solo el criterio (a), así que la etiqueta de unidades sola le quitaría la protección) de 0,8 m contra la capa de suelo que importa el DXF `terraplen.dxf` (la capa SUELO_1: x de 20 a 70, y de 20 a 35 m): sin ella no hay talud, con ella la polilínea cruza el muro. */
const MODELO_DXF = {
  format: 'opengeoslide',
  version: '0.4',
  meta: { id: 'muro-dxf', title: 'Muro para el DXF' },
  units: 'SI',
  materials: [
    { id: 'base-limosa', name: 'Base limo-arcillosa', model: 'mohr_coulomb', unit_weight: 20, cohesion: 12, friction_angle: 26 },
    { id: 'pantalla-hormigon', name: 'Pantalla de hormigón', model: 'mohr_coulomb', unit_weight: 24, cohesion: 5000, friction_angle: 45 },
  ],
  regions: [
    { material: 'base-limosa', polygon: [[20, 10], [100, 10], [100, 20], [20, 20]] },
    { material: 'pantalla-hormigon', polygon: [[70, 20], [70.8, 20], [70.8, 35], [70, 35]] },
  ],
  slope: { direction: 'left_to_right' },
  analysis: { methods: ['spencer'], slices: 40, surface: { type: 'polyline', points: [[60, 35.125], [65, 30], [70.4, 22], [70.8, 21]] } },
};
const DOS_MUROS = JSON.parse(readFileSync(path.join(FIXTURES, 'dos-muros.ogs.json'), 'utf8'));
const DXF_MURO = JSON.parse(readFileSync(path.join(FIXTURES, 'dxf-muro.ogs.json'), 'utf8'));
const UNIDADES_OTRAS = JSON.parse(readFileSync(path.join(FIXTURES, 'unidades-otras.ogs.json'), 'utf8'));

// ───────────────────────── Ayudas propias ─────────────────────────

const coma = (v) => String(v).replace('.', ',');
/** La búsqueda circular de entrada y salida con las ventanas de `c` (`entry`, `exit` y `mrf`): la que cruza el muro de ese talud. */
async function cruzar(page, c) {
  await page.locator('#mode-edit').click();
  await page.locator('#ea-tab-search').click();
  await poner(page, '/analysis/search/entry/lo', coma(c.entry[0]));
  await poner(page, '/analysis/search/entry/hi', coma(c.entry[1]));
  await poner(page, '/analysis/search/exit/lo', coma(c.exit[0]));
  await poner(page, '/analysis/search/exit/hi', coma(c.exit[1]));
  await poner(page, '/analysis/search/max_radius_factor', coma(c.mrf));
}
/** Los tres tipos de muro de la Parte 1 y la ventana de búsqueda que cruza su muro (medida con `ogs analyze` sobre el talud que crea el puente). */
const TIPOS = [
  { clave: 'voladizo', nombre: 'en voladizo (Craig)', file: 'craig_ejemplo_6_4', ocurrencia: 1 /* el vástago: la zapata de 0,4 m no admite el trazo */, cruce: { entry: [-5, -1], exit: [0.1, 3], mrf: 1.5 } },
  { clave: 'berlines', nombre: 'berlinés anclado (FHWA)', file: 'fhwa_ejemplo_1', cruce: { entry: [-8, -2], exit: [0.1, 3], mrf: 1.5 } },
  { clave: 'tablestaca', nombre: 'tablestaca en voladizo (Das)', file: 'das_tablestaca', cruce: { entry: [-8, -2], exit: [0.1, 3], mrf: 1.5 } },
];
const textoVisible = async (page) => (await page.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ');
/** Ir a Geometría y elegir la región del muro (la primera con el material dado): devuelve su índice. */
async function irALaRegionDelMuro(page, materialId = 'muro-rigido') {
  await page.locator('#mode-edit').click();
  await page.locator('#ea-tab-geometry').click();
  await page.waitForTimeout(300);
  const indice = await page.evaluate((id) => [...document.querySelectorAll('select[data-path^="/regions/"][data-path$="/material"]')].findIndex((sel) => sel.value === id), materialId);
  if (indice < 0) throw new Error('el modelo no tiene la región del muro');
  await page.getByRole('button', { name: 'Seleccionar en el lienzo' }).nth(indice).click();
  await page.waitForTimeout(350);
  return indice;
}
/** «Eliminar región N» con su confirmación. */
async function eliminarRegion(page, indice) {
  await page.locator('#mode-edit').click();
  await page.locator('#ea-tab-geometry').click();
  await page.getByRole('button', { name: `Eliminar región ${indice + 1}`, exact: true }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Eliminar región', exact: true }).click();
  await page.waitForTimeout(400);
}
/** «Quitar el material <id>» en Materiales (con la confirmación, si la pide). */
async function quitarMaterial(page, id) {
  await verMateriales(page);
  await page.getByRole('button', { name: `Quitar el material ${id}`, exact: true }).click();
  await page.waitForTimeout(300);
  const confirmar = page.locator('dialog[open]').getByRole('button', { name: /^Quitar/ });
  if (await confirmar.count()) await confirmar.first().click();
  await page.waitForTimeout(400);
}
/** Importa `terraplen.dxf` con el destino dado («agregar» o «reemplazar»), ignorando las capas indicadas. */
async function importarDxf(page, { destino, ignorar = [], dxf = DXF }) {
  await archivo(page).click();
  await page.setInputFiles('[data-testid="file-dxf"]', dxf);
  await page.locator('dialog[open]').waitFor({ timeout: 15000 });
  for (const capa of ignorar) await page.selectOption(`dialog[open] select[aria-label="Material de la capa ${capa}"]`, '');
  await page.locator('dialog[open] label', { hasText: destino === 'agregar' ? /Agregar a las/ : /Reemplazar las regiones/ }).click();
  await page.getByRole('button', { name: 'Importar', exact: true }).click();
  await page.locator('dialog[open]').waitFor({ state: 'detached', timeout: 15000 });
  await page.waitForTimeout(500);
}
/** El estado del diálogo de unidades abierto: cada opción (habilitada, descripción, recomendada), el foco y si se ve. */
const leerDialogoDeUnidades = (page) =>
  page.evaluate(() => {
    const dlg = document.querySelector('[data-testid="units-dialog"]');
    const descripcion = (b) => (b?.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent.trim() ?? '').join(' ').trim();
    const opcion = (c) => {
      const b = dlg.querySelector(`[data-units-choice="${c}"]`);
      return b === null ? null : { deshabilitada: b.disabled, descripcion: descripcion(b), recomendada: b.textContent.includes('(recomendado)') };
    };
    return { convert: opcion('convert'), label: opcion('label'), cancel: opcion('cancel'), foco: document.activeElement?.getAttribute('data-units-choice') ?? null, visible: dlg.getClientRects().length > 0, texto: dlg.textContent.replace(/\s+/g, ' ').trim() };
  });
/** Axe, «_» y captura del diálogo de unidades abierto. */
async function revisarDialogo(page, tag, rotulo, captura_) {
  check(`${tag}: ${rotulo}: axe sin violaciones serias ni críticas en el diálogo de unidades`, (await axeSerious(page)).length === 0, { violaciones: await axeSerious(page) });
  check(`${tag}: ${rotulo}: ningún texto visible con «_» en el diálogo`, (await guionesBajos(page)).length === 0, { hits: (await guionesBajos(page)).slice(0, 4) });
  await captura(page, captura_);
}
const SIN_PDF = { pdf: null, csv: null };
const conSalidas = (conPdf, nombre) => (conPdf ? { pdf: nombre, csv: nombre } : SIN_PDF);

// ───────────────────────── T. los tres tipos de muro con origen vivo ─────────────────────────

/**
 * Un talud recién creado desde el muro: búsqueda que cruza → imperial → dividir región del muro → vuelta a SI. El talud del puente trae el rol (MB-E35.4): el muro es el material con
 * `role: "rigid_wall"`. Con `heredado` es el mismo talud guardado SIN el rol (el fixture heredado: un archivo anterior a MB-E35, que reconoce el muro por sus propiedades o su identidad):
 * se reabre sin origen y sigue la misma ruta, con los textos del bloqueo sin origen.
 */
async function rutaTalud(page, tag, t, clave, conPdf, heredado = false) {
  const sufijo = heredado ? '-heredado' : '';
  check(`${tag}: el muro ${t.nombre} calcula`, (await taludDesdeMuro(page, t.file)) === 'current', {});
  await cruzar(page, t.cruce);
  check(`${tag}: con la búsqueda que cruza el muro calcula`, (await calcular(page)) === 'current', {});
  await comprobarBloqueo(page, tag, 'origen vivo, la búsqueda cruza el muro', { bloquea: BLOQUEA_CON_ORIGEN, metodos: 3, ...conSalidas(conPdf && !heredado, `t-${t.clave}-origen-${clave}`) });
  await coherenteConElMotor(page, tag, 'origen vivo', `t-${t.clave}-origen-${clave}${sufijo}`);
  if (heredado) {
    const guardado = await guardarModelo(page, `t-${t.clave}-guardado-${clave}.ogs.json`);
    const doc = JSON.parse(readFileSync(guardado, 'utf8'));
    check(`${tag}: el guardado del puente trae el rol en un solo material (el rígido) y la versión 0.9`, doc.version === '0.9' && doc.materials.filter((m) => m.role === 'rigid_wall').length === 1, { version: doc.version });
    for (const m of doc.materials) delete m.role;
    doc.version = doc.reinforcements?.length ? '0.4' : '0.3';
    const rutaHeredada = path.join(OUT, `t-${t.clave}-sin-rol-${clave}.ogs.json`);
    writeFileSync(rutaHeredada, `${JSON.stringify(doc, null, 2)}\n`);
    await abrirArchivo(page, rutaHeredada);
    check(`${tag}: el guardado sin rol calcula`, (await calcular(page)) === 'current', {});
    await comprobarBloqueo(page, tag, 'sin rol (heredado), reabierto', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 3, ...conSalidas(conPdf, `t-${t.clave}-heredado-${clave}`) });
    await coherenteConElMotor(page, tag, 'sin rol (heredado), reabierto', `t-${t.clave}-heredado-${clave}`);
  }
  const antes = (await materialesDeRegiones(page)).length;
  await convertirUnidades(page, 'imperial');
  await exigirTarjetaProtegida(page, tag, 'tras convertir a imperial', 'Material muro-rigido');
  const corte = await dividirRegionDelMuro(page, t.ocurrencia ?? 0);
  check(`${tag}: «Dividir región» sobre el muro: el anuncio dice que las dos partes conservan el material del muro`, corte.anuncio.includes('dividida en dos') && corte.anuncio.includes(DOS_PARTES), { anuncio: corte.anuncio });
  const regiones = await materialesDeRegiones(page);
  check(`${tag}: la región se dividió (${antes} → ${regiones.length}) y las dos mitades usan el material del muro`, regiones.length === antes + 1, { regiones });
  const tarjetas = await exigirTarjetaProtegida(page, tag, 'tras dividir', 'Material muro-rigido');
  check(`${tag}: sin material «estrato-N» ni copias (${tarjetas.length} materiales)`, !tarjetas.some((x) => /estrato-/.test(x.legend)) && tarjetas.length === 3, { tarjetas });
  check(`${tag}: calcula en imperial con el muro dividido`, (await calcular(page)) === 'current', {});
  await comprobarBloqueo(page, tag, 'imperial y dividido', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: false, metodos: 3, ...conSalidas(conPdf, `t-${t.clave}-dividido-${clave}${sufijo}`) });
  await coherenteConElMotor(page, tag, 'imperial y dividido', `t-${t.clave}-dividido-${clave}${sufijo}`);
  await convertirUnidades(page, 'SI');
  await exigirTarjetaProtegida(page, tag, 'de vuelta en SI', 'Material muro-rigido');
  check(`${tag}: de vuelta en SI calcula`, (await calcular(page)) === 'current', {});
  await comprobarBloqueo(page, tag, 'de vuelta en SI', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: false, metodos: 3, ...conSalidas(conPdf, `t-${t.clave}-vuelta-${clave}${sufijo}`) });
  await coherenteConElMotor(page, tag, 'de vuelta en SI', `t-${t.clave}-vuelta-${clave}${sufijo}`, true);
  await page.locator('#mode-edit').click();
  await page.waitForTimeout(250);
  await captura(page, `t-${t.clave}-${clave}${sufijo}`);
}

// ───────────────────────── D. DXF ─────────────────────────

/** «Agregar» una capa de suelo a un modelo con muro (bloquea), «Reemplazar» las regiones (el muro sale, su material sigue protegido) y deshacer. */
async function rutaDxf(page, tag, clave, conPdf) {
  await abrirModelo(page, 'muro-dxf.ogs.json', MODELO_DXF);
  await exigirTarjetaProtegida(page, tag, 'antes de importar', 'Material pantalla-hormigon');
  await importarDxf(page, { destino: 'agregar', ignorar: ['arcilla', 'TERRENO'] });
  const regiones = await materialesDeRegiones(page);
  check(`${tag}: DXF «Agregar»: entra la capa SUELO_1 y el muro sigue en el modelo (${regiones.join(', ')})`, regiones.length === 3 && regiones.includes('pantalla-hormigon'), { regiones });
  const tarjetas = await exigirTarjetaProtegida(page, tag, 'tras «Agregar»', 'Material pantalla-hormigon');
  check(`${tag}: DXF «Agregar»: ${tarjetas.length} materiales y ninguna copia del muro`, tarjetas.length === 3, { tarjetas });
  check(`${tag}: DXF «Agregar» calcula`, (await calcular(page)) === 'current', {});
  await comprobarBloqueo(page, tag, 'DXF «Agregar»', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 1, ...conSalidas(conPdf, `d-agregar-${clave}`) });
  await coherenteConElMotor(page, tag, 'DXF «Agregar»', `d-agregar-${clave}`);
  await captura(page, `d-agregar-${clave}`);
  // «Reemplazar» con el mismo DXF: el muro sale del modelo, su material sigue en la lista y protegido, y la etiqueta de unidades lo dice.
  await importarDxf(page, { destino: 'reemplazar' });
  const despues = await materialesDeRegiones(page);
  check(`${tag}: DXF «Reemplazar»: las regiones son las del archivo y ninguna usa el muro (${despues.length})`, despues.length === 3 && !despues.includes('pantalla-hormigon'), { despues });
  const t2 = await exigirTarjetaProtegida(page, tag, 'tras «Reemplazar» (sin región)', 'Material pantalla-hormigon');
  check(`${tag}: DXF «Reemplazar»: el material del muro sigue en la lista, una sola vez`, t2.filter((x) => x.legend === 'Material pantalla-hormigon').length === 1, { t2 });
  await abrirDialogoDeUnidades(page, 'imperial');
  const d = await leerDialogoDeUnidades(page);
  check(`${tag}: DXF «Reemplazar»: la etiqueta de unidades dice que el material del muro sigue en la lista (y nunca «El modelo tiene el muro del puente»)`, d.label?.deshabilitada === true && d.label.descripcion === T_SIN_REGION('Pantalla de hormigón') && !d.texto.includes(T_ANTERIOR), d);
  await page.locator('[data-units-choice="cancel"]').click();
  await historial(page, 'Deshacer');
  await page.waitForTimeout(400);
  check(`${tag}: deshacer el «Reemplazar» devuelve la región del muro`, (await materialesDeRegiones(page)).includes('pantalla-hormigon'), {});
  check(`${tag}: con el muro devuelto calcula`, (await calcular(page)) === 'current', {});
  await comprobarBloqueo(page, tag, 'DXF tras deshacer el «Reemplazar»', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 1, ...conSalidas(conPdf, `d-deshacer-${clave}`) });
  await coherenteConElMotor(page, tag, 'DXF tras deshacer el «Reemplazar»', `d-deshacer-${clave}`, true);
}

/** DXF «Reemplazar» con una superficie que sigue calculando: el muro sale del modelo y el FS es válido en las seis salidas; deshacer lo devuelve y bloquea. */
async function rutaDxfReemplazo(page, tag, clave, conPdf) {
  await abrirModelo(page, 'dxf-muro.ogs.json', DXF_MURO);
  check(`${tag}: el modelo con muro calcula`, (await calcular(page)) === 'current', {});
  await comprobarBloqueo(page, tag, 'antes de reemplazar', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 2, ...conSalidas(conPdf, `dr-antes-${clave}`) });
  await coherenteConElMotor(page, tag, 'antes de reemplazar', `dr-antes-${clave}`, true);
  await importarDxf(page, { destino: 'reemplazar', dxf: DXF_CORTE });
  const regiones = await materialesDeRegiones(page);
  check(`${tag}: «Reemplazar»: las regiones son las del DXF y ninguna usa el muro (${regiones.length})`, regiones.length === 2 && !regiones.includes('pantalla-dxf-r'), { regiones });
  await exigirTarjetaProtegida(page, tag, 'tras «Reemplazar»', 'Material pantalla-dxf-r');
  check(`${tag}: «Reemplazar»: con la superficie del modelo calcula`, (await calcular(page)) === 'current', {});
  await comprobarSinBloqueo(page, tag, 'DXF «Reemplazar»');
  await coherenteConElMotor(page, tag, 'DXF «Reemplazar»', `dr-reemplazo-${clave}`, false);
  if (conPdf) {
    const t = await textoDelPdf(page, `dr-reemplazo-${clave}`);
    check(`${tag}: DXF «Reemplazar»: el PDF no dice «Bloquea» ni «FS no válido»`, !/Estado Bloquea/.test(t) && !/FS no válido/.test(t), {});
    const c = await textoDelCsv(page, `dr-reemplazo-${clave}`);
    const filas = c.trim().split(/\r?\n/);
    const col = filas[0].split(',').indexOf('fs_valido_global');
    check(`${tag}: DXF «Reemplazar»: el CSV no marca ningún FS como no válido por el muro`, filas.slice(1).every((f) => col < 0 || !/cruza el muro/.test(f.split(',')[col] ?? '')), { columna: col });
  }
  await historial(page, 'Deshacer');
  await page.waitForTimeout(450);
  check(`${tag}: deshacer devuelve la región del muro`, (await materialesDeRegiones(page)).includes('pantalla-dxf-r'), {});
  check(`${tag}: con el muro devuelto calcula`, (await calcular(page)) === 'current', {});
  await comprobarBloqueo(page, tag, 'tras deshacer el «Reemplazar»', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 2, ...conSalidas(conPdf, `dr-deshacer-${clave}`) });
  await coherenteConElMotor(page, tag, 'tras deshacer el «Reemplazar»', `dr-deshacer-${clave}`, true);
  await historial(page, 'Rehacer');
  await page.waitForTimeout(450);
  check(`${tag}: rehacer quita otra vez la región del muro`, !(await materialesDeRegiones(page)).includes('pantalla-dxf-r'), {});
  check(`${tag}: rehecho, calcula`, (await calcular(page)) === 'current', {});
  await comprobarSinBloqueo(page, tag, 'DXF tras rehacer el «Reemplazar»');
  await coherenteConElMotor(page, tag, 'DXF tras rehacer el «Reemplazar»', `dr-rehecho-${clave}`, false);
}

// ───────────────────────── V. mover un vértice ─────────────────────────

async function rutaVertice(page, tag, clave, conPdf) {
  await abrirModelo(page, 'muro-propio-p1.ogs.json', MODELO_P1);
  check(`${tag}: calcula`, (await calcular(page)) === 'current', {});
  await comprobarBloqueo(page, tag, 'antes de mover el vértice', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 2 });
  const i = await irALaRegionDelMuro(page);
  const campo = `[data-path="/regions/${i}/polygon/2/y"]`;
  const antes = await page.locator(campo).inputValue();
  await poner(page, `/regions/${i}/polygon/2/y`, '7');
  await page.waitForTimeout(300);
  check(`${tag}: el vértice 3 de la región del muro pasó de y = ${antes} a ${await page.locator(campo).inputValue()} (el muro sube 0,5 m)`, (await page.locator(campo).inputValue()) === '7', {});
  await exigirTarjetaProtegida(page, tag, 'tras mover el vértice', 'Material muro-rigido');
  check(`${tag}: calcula con el vértice movido`, (await calcular(page)) === 'current', {});
  await comprobarBloqueo(page, tag, 'vértice movido', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 2, ...conSalidas(conPdf, `v-movido-${clave}`) });
  await coherenteConElMotor(page, tag, 'vértice movido', `v-movido-${clave}`);
  await historial(page, 'Deshacer');
  await page.waitForTimeout(300);
  await irALaRegionDelMuro(page);
  check(`${tag}: deshacer devuelve el vértice a y = ${antes}`, (await page.locator(campo).inputValue()) === antes, { ahora: await page.locator(campo).inputValue() });
  check(`${tag}: tras deshacer calcula`, (await calcular(page)) === 'current', {});
  await comprobarBloqueo(page, tag, 'vértice deshecho', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 2 });
  await coherenteConElMotor(page, tag, 'vértice deshecho', `v-deshecho-${clave}`, true);
  await historial(page, 'Rehacer');
  await page.waitForTimeout(300);
  await irALaRegionDelMuro(page);
  check(`${tag}: rehacer lo mueve otra vez a y = 7`, (await page.locator(campo).inputValue()) === '7', {});
  check(`${tag}: rehecho, calcula`, (await calcular(page)) === 'current', {});
  await comprobarBloqueo(page, tag, 'vértice rehecho', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 2 });
  await coherenteConElMotor(page, tag, 'vértice rehecho', `v-rehecho-${clave}`, true);
}

// ───────────────────────── E. eliminar la región del muro ─────────────────────────

/** Con el muro por propiedades (P2): eliminar su región (el muro sale del modelo; su material sigue protegido), seguir lo que dice el texto de unidades y deshacer. */
async function rutaEliminar(page, tag, clave, conPdf) {
  await abrirModelo(page, 'muro-propio-p2.ogs.json', MODELO_P2);
  check(`${tag}: calcula`, (await calcular(page)) === 'current', {});
  await comprobarBloqueo(page, tag, 'antes de eliminar la región', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 2, ...conSalidas(conPdf, `e-antes-${clave}`) });
  const i = (await materialesDeRegiones(page)).indexOf('pantalla-hormigon');
  await eliminarRegion(page, i);
  const regiones = await materialesDeRegiones(page);
  check(`${tag}: la región del muro se eliminó (${regiones.join(', ')})`, regiones.length === 2 && !regiones.includes('pantalla-hormigon'), { regiones });
  await exigirTarjetaProtegida(page, tag, 'sin región', 'Material pantalla-hormigon');
  check(`${tag}: sin la región calcula`, (await calcular(page)) === 'current', {});
  await comprobarSinBloqueo(page, tag, 'región eliminada');
  await coherenteConElMotor(page, tag, 'región eliminada', `e-eliminada-${clave}`, false);
  await abrirDialogoDeUnidades(page, 'imperial');
  const d = await leerDialogoDeUnidades(page);
  check(`${tag}: el diálogo de unidades dice que el material sigue en la lista y no el texto anterior`, d.label?.deshabilitada === true && d.label.descripcion === T_SIN_REGION('Pantalla de hormigón') && !d.texto.includes(T_ANTERIOR), d);
  await page.locator('[data-units-choice="cancel"]').click();
  await quitarMaterial(page, 'pantalla-hormigon');
  await abrirDialogoDeUnidades(page, 'imperial');
  const libre = await leerDialogoDeUnidades(page);
  check(`${tag}: quitado el material, como dice el texto, «Solo cambiar la etiqueta» se ofrece`, libre.label?.deshabilitada === false, libre);
  await page.locator('[data-units-choice="cancel"]').click();
  // Deshacer el quitado y la eliminación: el muro vuelve y bloquea.
  await historial(page, 'Deshacer');
  await historial(page, 'Deshacer');
  await page.waitForTimeout(400);
  check(`${tag}: deshacer dos veces devuelve el material y la región del muro`, (await materialesDeRegiones(page)).includes('pantalla-hormigon'), { regiones: await materialesDeRegiones(page) });
  await exigirTarjetaProtegida(page, tag, 'tras deshacer', 'Material pantalla-hormigon');
  check(`${tag}: con el muro devuelto calcula`, (await calcular(page)) === 'current', {});
  await comprobarBloqueo(page, tag, 'tras deshacer la eliminación', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 2, ...conSalidas(conPdf, `e-deshecha-${clave}`) });
  await coherenteConElMotor(page, tag, 'tras deshacer', `e-deshecha-${clave}`, true);
  await historial(page, 'Rehacer');
  await historial(page, 'Rehacer');
  await page.waitForTimeout(400);
  check(`${tag}: rehacer dos veces quita otra vez la región y el material (${(await materialesDeRegiones(page)).join(', ')})`, !(await materialesDeRegiones(page)).includes('pantalla-hormigon'), {});
  check(`${tag}: rehecho, calcula`, (await calcular(page)) === 'current', {});
  await comprobarSinBloqueo(page, tag, 'eliminación rehecha');
  await coherenteConElMotor(page, tag, 'eliminación rehecha', `e-rehecha-${clave}`, false);
}

// ───────────────────────── N. «Nuevo material» con 5000/45, deshacer y rehacer ─────────────────────────

async function rutaNuevoMaterialDeshacer(page, tag, clave, conPdf) {
  await abrirModelo(page, 'muro-propio-p1.ogs.json', MODELO_P1);
  check(`${tag}: calcula`, (await calcular(page)) === 'current', {});
  await verMateriales(page);
  await poner(page, '/materials/0/unit_weight', '19');
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'Nuevo material…', exact: true }).click();
  await page.getByLabel(/^Nuevo material: Cohesión c/).fill('5000');
  await page.getByLabel(/^Nuevo material: Ángulo de fricción φ/).fill('45');
  await page.getByRole('button', { name: 'Agregar material', exact: true }).click();
  await page.waitForTimeout(300);
  check(`${tag}: «Nuevo material» con 5000/45 se rechaza con el texto del contrato`, (await page.locator('[data-testid="material-reserved"]').textContent().catch(() => null))?.trim() === RESERVADO, {});
  await page.locator('fieldset.ep-new').getByRole('button', { name: 'Cancelar', exact: true }).click();
  await page.waitForTimeout(250);
  const tras = await tarjetasDeMateriales(page);
  check(`${tag}: el rechazado no entró (${tras.length} materiales) y el muro sigue protegido`, tras.length === 3 && tras.filter((x) => x.protegida).length === 1, { tras });
  await historial(page, 'Deshacer');
  await page.waitForTimeout(300);
  await verMateriales(page);
  check(`${tag}: tras deshacer calcula`, (await calcular(page)) === 'current', {});
  await comprobarBloqueo(page, tag, 'tras deshacer (rechazo de «Nuevo material»)', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 2 });
  await verMateriales(page);
  check(`${tag}: deshacer deshace la edición anterior (γ = 18,5) y no el rechazo`, (await page.locator('input[data-path="/materials/0/unit_weight"]').inputValue()) === '18,5', { gamma: await page.locator('input[data-path="/materials/0/unit_weight"]').inputValue() });
  await historial(page, 'Rehacer');
  await page.waitForTimeout(300);
  await verMateriales(page);
  check(`${tag}: rehacer la devuelve (γ = 19)`, (await page.locator('input[data-path="/materials/0/unit_weight"]').inputValue()) === '19', {});
  const fin = await exigirTarjetaProtegida(page, tag, 'tras deshacer y rehacer', 'Material muro-rigido');
  check(`${tag}: tras deshacer y rehacer siguen 3 materiales, sin ninguna copia del muro`, fin.length === 3, { fin });
  check(`${tag}: calcula tras deshacer y rehacer`, (await calcular(page)) === 'current', {});
  await comprobarBloqueo(page, tag, 'tras el rechazo, deshacer y rehacer', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 2, ...conSalidas(conPdf, `n-rehecho-${clave}`) });
  await coherenteConElMotor(page, tag, 'tras el rechazo, deshacer y rehacer', `n-rehecho-${clave}`);
  const doc = JSON.parse(readFileSync(path.join(OUT, `n-rehecho-${clave}.ogs.json`), 'utf8'));
  check(`${tag}: el archivo guardado tiene un solo material con el criterio del muro (${doc.materials.filter((m) => esMuro(m, doc.units, doc.materials)).length}) y ${doc.materials.length} en total`, doc.materials.filter((m) => esMuro(m, doc.units, doc.materials)).length === 1 && doc.materials.length === 3, { materiales: doc.materials.map((m) => m.id) });
}

// ───────────────────────── B. recuperar un borrador ─────────────────────────

async function rutaBorrador(page, tag, clave, conPdf) {
  check(`${tag}: el muro FHWA calcula`, (await taludDesdeMuro(page, 'fhwa_ejemplo_1')) === 'current', {});
  await cruzar(page, TIPOS[1].cruce);
  check(`${tag}: con la búsqueda que cruza el muro calcula`, (await calcular(page)) === 'current', {});
  await comprobarBloqueo(page, tag, 'antes de recargar', { bloquea: BLOQUEA_CON_ORIGEN, metodos: 3 });
  await page.waitForTimeout(2500); // el autoguardado escribe 1 s después de la última edición
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-testid="editor-app"]', { timeout: 60000 });
  const recuperar = page.getByRole('button', { name: 'Recuperar', exact: true });
  await recuperar.waitFor({ state: 'visible', timeout: 10000 });
  await recuperar.click();
  await page.waitForTimeout(600);
  const descartar = page.getByRole('button', { name: 'Descartar cambios', exact: true });
  if (await descartar.count()) await descartar.first().click();
  await page.waitForTimeout(500);
  await exigirTarjetaProtegida(page, tag, 'borrador recuperado', 'Material muro-rigido');
  check(`${tag}: recuperado, calcula`, (await calcular(page)) === 'current', {});
  await comprobarBloqueo(page, tag, 'borrador recuperado', { bloquea: BLOQUEA_CON_ORIGEN, metodos: 3, ...conSalidas(conPdf, `b-recuperado-${clave}`) });
  await coherenteConElMotor(page, tag, 'borrador recuperado', `b-recuperado-${clave}`, true);
}

/** El borrador de un modelo SIN rol con el muro (un archivo anterior a MB-E35, criterio heredado): se edita, se recarga la página y se recupera; el muro sigue protegido y bloqueando. */
async function rutaBorradorHeredado(page, tag, clave, conPdf) {
  await abrirModelo(page, 'muro-propio-p1.ogs.json', MODELO_P1);
  check(`${tag}: el modelo con muro calcula`, (await calcular(page)) === 'current', {});
  await verMateriales(page);
  await poner(page, '/materials/0/unit_weight', '19');
  await page.waitForTimeout(2500); // el autoguardado escribe 1 s después de la última edición
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-testid="editor-app"]', { timeout: 60000 });
  const recuperar = page.getByRole('button', { name: 'Recuperar', exact: true });
  await recuperar.waitFor({ state: 'visible', timeout: 10000 });
  await recuperar.click();
  await page.waitForTimeout(600);
  const descartar = page.getByRole('button', { name: 'Descartar cambios', exact: true });
  if (await descartar.count()) await descartar.first().click();
  await page.waitForTimeout(500);
  await exigirTarjetaProtegida(page, tag, 'borrador recuperado (sin rol)', 'Material muro-rigido');
  check(`${tag}: recuperado, calcula`, (await calcular(page)) === 'current', {});
  await comprobarBloqueo(page, tag, 'borrador recuperado (sin rol)', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 2, ...conSalidas(conPdf, `bh-recuperado-${clave}`) });
  await coherenteConElMotor(page, tag, 'borrador recuperado (sin rol)', `bh-recuperado-${clave}`, true);
}

// ───────────────────────── A. el anuncio con dos materiales protegidos (MB-E33.11.a) ─────────────────────────

async function rutaAnuncio(page, tag) {
  await abrirModelo(page, 'dos-muros.ogs.json', DOS_MUROS);
  const regiones = await materialesDeRegiones(page);
  check(`${tag}: el modelo del revisor tiene dos muros de ids distintos (${regiones.join(', ')})`, regiones.includes('hormigon-q') && regiones.includes('segundo-q'), { regiones });
  const primero = await asignarRegion(page, regiones.indexOf('hormigon-q'), 'relleno-q');
  check(`${tag}: reasignar el primer muro anuncia dónde sigue el otro («Bloque protegido 2») y no dice que ya no está`, primero.includes('La región 3 quedó con «Arena Q»: el muro sigue en el modelo en la región 4 («Bloque protegido 2»).') && !primero.includes('ya no está'), { anuncio: primero });
  check(`${tag}: el anuncio también es un aviso visible`, (await page.getByText('el muro sigue en el modelo en la región 4 («Bloque protegido 2»)').count()) >= 1, {});
  const segundo = await asignarRegion(page, regiones.indexOf('segundo-q'), 'relleno-q');
  check(`${tag}: reasignar el segundo sí dice que el muro ya no está`, segundo.includes('La región del muro quedó con «Arena Q»: el muro ya no está en el modelo y el FS es el de ese material.'), { anuncio: segundo });
  await historial(page, 'Deshacer');
  await historial(page, 'Deshacer');
  await page.waitForTimeout(300);
  check(`${tag}: deshacer dos veces devuelve los dos muros`, (await materialesDeRegiones(page)).filter((m) => m === 'hormigon-q' || m === 'segundo-q').length === 2, {});
}

// ───────────────────────── U. el diálogo de unidades: los tres casos de MB-E33.11.b ─────────────────────────

async function rutaUnidadesConocido(page, tag, clave) {
  await abrirModelo(page, 'dos-muros.ogs.json', DOS_MUROS);
  await abrirDialogoDeUnidades(page, 'imperial');
  const d = await leerDialogoDeUnidades(page);
  check(`${tag}: sistema conocido con el muro en una región: «Solo cambiar la etiqueta» deshabilitada con «${T_CONVERTIR}»`, d.label?.deshabilitada === true && d.label.descripcion === T_CONVERTIR, d);
  check(`${tag}: el resto del diálogo sigue: «Convertir los valores» recomendada, habilitada y con el foco; «Cancelar» habilitada`, d.convert?.deshabilitada === false && d.convert.recomendada && d.cancel?.deshabilitada === false && d.foco === 'convert' && d.visible, d);
  check(`${tag}: no aparece el texto anterior («${T_ANTERIOR}…»)`, !d.texto.includes(T_ANTERIOR), {});
  await revisarDialogo(page, tag, 'sistema conocido', `u-conocido-${clave}`);
  await page.locator('[data-units-choice="cancel"]').click();
  await page.waitForTimeout(250);
  check(`${tag}: «Cancelar» deja las unidades en SI`, (await page.locator('[data-path="/units"]').inputValue()) === 'SI', {});
  // MB-E33.11.d: el muro del puente (id y nombre) tampoco admite la etiqueta sola: cambiaría su resistencia.
  await abrirModelo(page, 'muro-propio-p1.ogs.json', MODELO_P1);
  await abrirDialogoDeUnidades(page, 'imperial');
  const puente = await leerDialogoDeUnidades(page);
  check(`${tag}: el muro del puente (id y nombre reservados) también deshabilita la etiqueta con «${T_CONVERTIR}»`, puente.label?.deshabilitada === true && puente.label.descripcion === T_CONVERTIR, puente);
  await captura(page, `u-puente-${clave}`);
  await page.locator('[data-units-choice="cancel"]').click();
  // Lo que dice el texto: «Convertir los valores» sí lo hace, y el muro sigue protegido.
  await abrirModelo(page, 'dos-muros.ogs.json', DOS_MUROS);
  await convertirUnidades(page, 'imperial');
  const tarjetas = await tarjetasDeMateriales(page);
  check(`${tag}: «Convertir los valores» a imperial deja a los dos muros protegidos`, tarjetas.filter((x) => x.protegida).length === 2, { tarjetas });
}

async function rutaUnidadesDesconocido(page, tag, clave) {
  await abrirModelo(page, 'unidades-otras.ogs.json', UNIDADES_OTRAS);
  const antes = (await tarjetasDeMateriales(page)).find((x) => x.protegida);
  await abrirDialogoDeUnidades(page, 'imperial');
  const imp = await leerDialogoDeUnidades(page);
  check(`${tag}: sistema sin convención («kPa») a imperial: «Solo cambiar la etiqueta» deshabilitada con «${T_PRIMERO_SI}»`, imp.label?.deshabilitada === true && imp.label.descripcion === T_PRIMERO_SI, imp);
  check(`${tag}: sin convención no hay «Convertir los valores» y el foco va a «Cancelar»`, imp.convert === null && imp.foco === 'cancel' && imp.visible, imp);
  check(`${tag}: no aparece el texto anterior ni «convertir» como salida imposible sin decir primero «SI»`, !imp.texto.includes(T_ANTERIOR), {});
  await revisarDialogo(page, tag, 'sistema sin convención, a imperial', `u-desconocido-imperial-${clave}`);
  await page.locator('[data-units-choice="cancel"]').click();
  await page.waitForTimeout(250);
  await abrirDialogoDeUnidades(page, 'SI');
  const si = await leerDialogoDeUnidades(page);
  check(`${tag}: sin convención a «SI»: «Solo cambiar la etiqueta» se ofrece (el muro ya cuenta en SI), con el foco`, si.label?.deshabilitada === false && si.foco === 'label' && si.visible, si);
  await revisarDialogo(page, tag, 'sistema sin convención, a SI', `u-desconocido-si-${clave}`);
  await page.locator('[data-units-choice="label"]').click();
  await page.waitForTimeout(400);
  check(`${tag}: la etiqueta pasó a SI`, (await page.locator('[data-path="/units"]').inputValue()) === 'SI', {});
  const despues = (await tarjetasDeMateriales(page)).find((x) => x.protegida);
  check(`${tag}: el muro no cambió (c′ ${antes?.cohesion} → ${despues?.cohesion}) y sigue protegido`, antes !== undefined && despues !== undefined && antes.cohesion === despues.cohesion && despues.legend === antes.legend, { antes, despues });
  // Y de ahí sí se puede convertir, como dice el texto.
  await abrirDialogoDeUnidades(page, 'imperial');
  const conocido = await leerDialogoDeUnidades(page);
  check(`${tag}: ya en SI, el diálogo ofrece «Convertir los valores» y la etiqueta sola dice convertir`, conocido.convert?.deshabilitada === false && conocido.label?.deshabilitada === true && conocido.label.descripcion === T_CONVERTIR, conocido);
  await page.locator('[data-units-choice="convert"]').click();
  await page.waitForTimeout(450);
  const imperial = (await tarjetasDeMateriales(page)).find((x) => x.protegida);
  check(`${tag}: convertido a imperial el muro sigue protegido (c′ ≈ 104 427 psf)`, imperial !== undefined && Math.abs(num(imperial.cohesion) - 104427.17) < 0.5, { imperial });
}

async function rutaUnidadesSinRegion(page, tag, clave) {
  await abrirModelo(page, 'muro-propio-p2.ogs.json', MODELO_P2);
  const i = (await materialesDeRegiones(page)).indexOf('pantalla-hormigon');
  await eliminarRegion(page, i);
  await abrirDialogoDeUnidades(page, 'imperial');
  const d = await leerDialogoDeUnidades(page);
  check(`${tag}: el material del muro sin región: «Solo cambiar la etiqueta» deshabilitada con «${T_SIN_REGION('Pantalla de hormigón')}»`, d.label?.deshabilitada === true && d.label.descripcion === T_SIN_REGION('Pantalla de hormigón'), d);
  check(`${tag}: nunca dice «${T_ANTERIOR}» y «Convertir los valores» sigue recomendada y con el foco`, !d.texto.includes(T_ANTERIOR) && d.convert?.recomendada === true && d.foco === 'convert', d);
  await revisarDialogo(page, tag, 'material del muro sin región', `u-sin-region-${clave}`);
  await page.locator('[data-units-choice="cancel"]').click();
  await quitarMaterial(page, 'pantalla-hormigon');
  await abrirDialogoDeUnidades(page, 'imperial');
  check(`${tag}: quitado el material en Materiales, la etiqueta sola se ofrece`, (await leerDialogoDeUnidades(page)).label?.deshabilitada === false, {});
  await page.locator('[data-units-choice="label"]').click();
  await page.waitForTimeout(400);
  check(`${tag}: y cambia la etiqueta a imperial sin convertir`, (await page.locator('[data-path="/units"]').inputValue()) === 'imperial', {});
  // Sin muro, todo habilitado como antes: el modelo del revisor sin muro (un suelo cualquiera).
  await abrirModelo(page, 'sin-muro.ogs.json', { ...MODELO_P1, materials: MODELO_P1.materials.slice(0, 2), regions: MODELO_P1.regions.slice(0, 2) });
  await abrirDialogoDeUnidades(page, 'imperial');
  const libre = await leerDialogoDeUnidades(page);
  check(`${tag}: sin muro todo queda habilitado como antes`, libre.label?.deshabilitada === false && libre.convert?.deshabilitada === false && libre.cancel?.deshabilitada === false && libre.foco === 'convert', libre);
  await page.locator('[data-units-choice="cancel"]').click();
}

// ───────────────────────── recorrido ─────────────────────────

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
try {
  for (const tema of TEMAS) {
    for (const vp of ANCHOS) {
      const clave = `${tema}-${vp.w}`;
      if (SOLO !== null && !SOLO.has(clave)) continue;
      const conPdf = PDF_EN.has(clave);
      if (conPdf) {
        for (const t of TIPOS) await rutaP(browser, tema, vp, `T · talud con origen vivo desde un muro ${t.nombre}`, (page, tag) => rutaTalud(page, tag, t, clave, conPdf));
        // MB-E35: la contraparte heredada de cada talud del puente: el mismo guardado sin el rol (un archivo anterior al rol).
        for (const t of TIPOS) await rutaP(browser, tema, vp, `T2 · el mismo talud del muro ${t.nombre} guardado sin rol (heredado)`, (page, tag) => rutaTalud(page, tag, t, clave, conPdf, true));
        await rutaP(browser, tema, vp, 'D · DXF «Agregar» y «Reemplazar»', (page, tag) => rutaDxf(page, tag, clave, conPdf));
        await rutaP(browser, tema, vp, 'D2 · DXF «Reemplazar» con FS válido', (page, tag) => rutaDxfReemplazo(page, tag, clave, conPdf));
        await rutaP(browser, tema, vp, 'V · mover un vértice de la región del muro', (page, tag) => rutaVertice(page, tag, clave, conPdf));
        await rutaP(browser, tema, vp, 'E · eliminar la región del muro y deshacer', (page, tag) => rutaEliminar(page, tag, clave, conPdf));
        await rutaP(browser, tema, vp, 'N · «Nuevo material» 5000/45, deshacer y rehacer', (page, tag) => rutaNuevoMaterialDeshacer(page, tag, clave, conPdf));
        await rutaP(browser, tema, vp, 'B · recuperar un borrador con el muro', (page, tag) => rutaBorrador(page, tag, clave, conPdf));
        await rutaP(browser, tema, vp, 'B2 · recuperar un borrador con el muro, sin rol (heredado)', (page, tag) => rutaBorradorHeredado(page, tag, clave, conPdf));
        await rutaP(browser, tema, vp, 'A · anuncio con dos materiales protegidos', (page, tag) => rutaAnuncio(page, tag));
      }
      await rutaP(browser, tema, vp, 'U1 · unidades: sistema conocido', (page, tag) => rutaUnidadesConocido(page, tag, clave));
      await rutaP(browser, tema, vp, 'U2 · unidades: sistema sin convención', (page, tag) => rutaUnidadesDesconocido(page, tag, clave));
      await rutaP(browser, tema, vp, 'U3 · unidades: material del muro sin región', (page, tag) => rutaUnidadesSinRegion(page, tag, clave));
    }
  }
} finally {
  await browser.close();
}

check('sin errores de consola ni de página', errors.length === 0, { errores: [...new Set(errors)].slice(0, 8) });
writeFileSync(path.join(OUT, 'muro_protegido_rutas.json'), JSON.stringify({ results, failed }, null, 2));
console.log(`RESUMEN OK=${results.length - failed} FAIL=${failed}`);
process.exit(failed === 0 ? 0 : 1);
