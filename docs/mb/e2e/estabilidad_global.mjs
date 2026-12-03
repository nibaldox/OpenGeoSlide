// Guion e2e del puente muro → talud (MB-E27, modelo A fase 3, P3-G). En el menú «Archivo» del muro, «Revisar la estabilidad
// global…» abre un diálogo con la tabla de mapeo (se copia, se convierte, no se traslada, bloquea); «Crear el talud» cierra
// el muro y abre un talud con el muro como región rígida y los anclajes como refuerzos; tras «Calcular», el bloque «Revisión
// del muro» de Resultados dice si la superficie crítica cruza el muro. Comprueba, en claro y oscuro, a 1440 y a 390 de ancho:
//   - el ítem del menú va después del bloque «Nuevo» y antes de «Abrir»; sin resultado, o con cambios sin calcular, está
//     deshabilitado y su `title` dice por qué; en el empuje sísmico, deshabilitado con el motivo del contrato;
//   - el diálogo y el módulo del mapeo se piden con `import()` al pulsar el ítem, no con la ruta de muros;
//   - con FHWA (berlinés) y con Craig (voladizo): el diálogo (título, columnas, estados, botones, sin bloqueos, sin
//     desborde ni celdas cortadas, axe), «Cancelar» y Esc cierran y dejan el muro, «Crear el talud» abre el editor con el aviso del contrato y el
//     título «Estabilidad global de «…»», «Calcular» da el FS de Bishop, Spencer y Morgenstern-Price dentro de ±1 % de las
//     pruebas con el WASM (`bridge/globalStability.engine.test.ts`) y el bloque «Revisión del muro» dice que la crítica pasa
//     bajo el pie, sin «Bloquea»;
//   - con una búsqueda que obliga a cruzar el muro, el bloque dice «Bloquea» en rojo con el texto del contrato (MB-E31.2): el chip
//     dice «Bloqueado: la superficie cruza el muro» sin FS, el HUD «FS no válido para la estabilidad global», el anuncio vivo nombra
//     el bloqueo, y la vista Informe y el PDF llevan la sección «Revisión del muro» con «FS no válido» junto a cada método; si se
//     cambian las regiones, el bloque dice «El talud cambió…» y al deshacer NO revive (MB-E31.3);
//   - el bloque trae el FS exigible, la nota de la búsqueda circular y la línea de validación honesta (MB-E31.5, .6, .11); con FHWA,
//     la línea con el FS del motor frente a 2,5; el botón «Buscar también superficies no circulares» activa la búsqueda no circular,
//     recalcula e informa el mínimo de las dos (con la cifra medida de GEO5 cap. 8: no validado);
//   - en dos de los seis recorridos (flujos de estado): con una edición sin calcular el bloque dice «Resultados desactualizados» y
//     no muestra la distancia; con el material rígido protegido (MB-E33.9: de solo lectura, escribir c′ no lo cambia ni descarta el origen) y con k_h editado, «El talud cambió» (también tras recalcular); el borrador recuperado
//     trae el origen (y un origen descartado sigue descartado); abrir otro documento descarta el origen; con el muro no factible el
//     ítem del menú se deshabilita;
//   - MB-E32 (revisión de confirmación RMC), en los flujos de estado:
//       · el cruce sin origen (E): tras cambiar solo k_h, tras guardar y reabrir el `.ogs.json` y con un borrador recuperado sin origen, el
//         chip, el HUD, el anuncio vivo, la tabla de Resultados («FS no válido (cruza el muro)» con el valor crudo rotulado), el bloque, la
//         vista Informe y el PDF bloquean, con la vigencia («El talud cambió…» o la ausencia del origen) agregada; sin cruce no hay bloque;
//       · el origen descartado por k_h (A): con la búsqueda que cruza el muro la crítica cruza y, con el origen descartado, el bloqueo sigue (el material rígido ya no se edita: lo cubre `muro_protegido.mjs`);
//       · la frase de los avisos del motor y la línea fija sobre la discretización con FHWA y 20, 30, 40, 50, 60 y 80 dovelas (A);
//       · el mínimo circular conserva a Bishop al buscar también no circulares: FHWA 1,563 (A) y Craig 1,526 (G);
//       · FHWA con H = 9,8 m y con H = 6 m dice «Modelo modificado…» y no compara con 2,5 (F); el canónico compara (recorrido);
//       · GEO5 cap. 8 no circular cita Spencer 1,457 y Morgenstern-Price 1,342; el texto de las pilas no dice «el FS es conservador».
//   - MB-E33 (revisión de confirmación RMD, P3-T2), en los flujos de estado:
//       · vigencia de la comparación publicada (H, MB-E33.4): el FHWA canónico compara con 2,5; cambiar solo el título sigue comparando; φ′ del
//         suelo retenido de 33° a 25° dice «Modelo modificado…» en el bloque, el Informe y el PDF, y al volver a 33° la comparación vuelve;
//       · mínimo circular tras editar (J, MB-E33.5): FHWA con H = 9,7 m, la búsqueda adicional y luego 20 dovelas: el texto dice «FS mínimo de
//         esta corrida», nombra el método del circular y que Bishop no se calculó (bloque, Informe y PDF); con las dovelas de origen, que son el
//         mismo modelo que el del botón, el circular conserva a Bishop;
//       · textos del puente (I, MB-E33.6): sin «conservador» ni «lado seguro» en el diálogo, el bloque y el PDF (pdftotext) del berlinés; la fila
//         «Extensión del modelo» con 3H y 2H (FHWA, bp_deep2, S2, Craig) o 3(H + D) y 2(H + D) (tablestaca m8_sheet_d1_5); «en el talud» en la opción
//         «Solo vertical» del selector de k_h;
//       · HUD compacto del voladizo (K, MB-E33.7): con el mínimo del chip en otro caso que el deslizamiento con pasivo (Rankine sin pasivo; volcamiento
//         de Rankine frente a Coulomb con pasivo), el rótulo del HUD compacto y la figura por omisión son los de Rankine.
//   - con cambios sin guardar, «Crear el talud» pide confirmar (MB-E20): «Seguir editando» conserva el muro y el diálogo y
//     «Descartar cambios» abre el talud;
//   - la Ayuda trae el párrafo del puente, con k y v en subíndice real;
//   - elegir un ejemplo después de abrir un archivo borra el aviso «Documento abierto: <archivo>.»;
//   - un talud que no viene de un muro no lleva el bloque «Revisión del muro»;
//   - axe sin violaciones serias ni críticas, sin errores de consola ni de página y ningún texto visible con «_» fuera de
//     `code`, `pre` y `textarea`.
//
// Chrome headless con playwright-core (la carpeta OGS_Q lo tiene instalado, con axe-core).
// Uso: OGS_URL=http://127.0.0.1:5231/ OGS_Q=<carpeta con playwright-core y axe-core> node docs/mb/e2e/estabilidad_global.mjs
// Variables: OGS_SOLO (recorridos tema-ancho que se corren, p. ej. `dark-1440,light-390`; por omisión los seis), OGS_URL (por omisión http://127.0.0.1:5195/), OGS_Q (por omisión $TMPDIR/mb-e2e/Q), OGS_CHROME (Chrome; por
// omisión /usr/bin/google-chrome-stable), OUT (por omisión $TMPDIR/estabilidad_global; escribe `estabilidad_global.json` y las
// capturas). Salida: una línea OK/FAIL por comprobación y un RESUMEN. Código 0 si no hay FAIL.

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
const OUT = process.env.OUT ?? path.join(TMP, 'estabilidad_global');
/** Un `.ogw.json` del repositorio, para «Abrir» (el aviso del archivo abierto lleva el nombre que se le da, no este). */
const EJEMPLO_ABIERTO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../apps/web/src/wall/examples/craig_ejemplo_6_4.ogw.json');
const EJEMPLO_FHWA = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../apps/web/src/wall/examples/fhwa_ejemplo_1.ogw.json');
/** MB-E33: muros de la revisión RMD (lente C) y el berlinés profundo de la lente C: archivos del repositorio, para «Abrir». */
const AQUI = path.dirname(new URL(import.meta.url).pathname);
const BP_DEEP2 = path.join(AQUI, 'bp_deep2.ogw.json');
const M8_SHEET = path.resolve(AQUI, '../../../apps/web/src/bridge/fixtures/rmc_m8_sheet_d1_5.ogw.json');
const NOPASS = path.resolve(AQUI, '../../../apps/web/src/wall/views/fixtures/rmd_nopass_rankine_vs_slide_coulomb.ogw.json');
const OVERT = path.resolve(AQUI, '../../../apps/web/src/wall/views/fixtures/rmd_overt_rankine_vs_slide_coulomb.ogw.json');
/** MB-E33.6: ningún texto del puente dice «conservador» ni «lado seguro» de las pilas del berlinés. */
const PROHIBIDO = /conservador|lado seguro/i;
const CHROME = process.env.OGS_CHROME ?? '/usr/bin/google-chrome-stable';
mkdirSync(OUT, { recursive: true });

const TEMAS = ['dark', 'light'];
/** Combinaciones (tema-ancho) donde se baja el PDF del talud bloqueado y se corren los flujos de estado (cada una tarda lo suyo). */
const PDF_EN = new Set(['dark-1440', 'light-390']);
const FLUJOS_EN = new Set(['dark-1440', 'light-390']);
/** `OGS_SOLO=dark-1440,light-390` corre solo esos recorridos (para iterar); sin la variable, los seis. */
const SOLO = process.env.OGS_SOLO ? new Set(process.env.OGS_SOLO.split(',')) : null;
const ANCHOS = [
  { w: 1440, h: 900 },
  { w: 1024, h: 768 },
  { w: 390, h: 844 },
];

const ITEM = 'Revisar la estabilidad global…';
const TITULO = 'Revisar la estabilidad global';
const SIN_RESULTADO = 'Pulse «Calcular» antes de revisar la estabilidad global.';
const SIN_CALCULAR = 'Hay cambios sin calcular: pulse «Calcular» antes de revisar la estabilidad global.';
const EMPUJE = 'El empuje sísmico no define un muro: no hay estabilidad global que revisar';
const BLOQUEA = 'La superficie crítica cruza el muro: este FS no es el de estabilidad global.';
const CAMBIO = 'El talud cambió: la revisión del muro ya no aplica.';
const NO_ES_DISENO = 'Esta revisión no reemplaza el diseño estructural del muro ni la capacidad de soporte.';
const VALIDACION =
  'El motor de taludes está verificado en los casos de verificación de taludes. La representación del muro como región rígida no tiene un caso publicado que la valide para este tipo de muro. GEO5, cap. 8 (muro de gravedad) reproduce el FS publicado a ±2 % sobre su superficie, que no cruza el muro.';
const FS_EXIGIBLE =
  'El FS mínimo exigible lo fija la norma o el criterio del proyecto; esta revisión no lo compara. No revisa la capacidad de soporte, las etapas constructivas ni la condición no drenada.';
const NOTA_CIRCULAR = 'La búsqueda es circular. Con superficies no circulares el FS puede ser menor (GEO5, manual de ingeniería, cap. 8: 1,58 poligonal frente a 1,82 circular).';
const BOTON_NO_CIRCULAR = 'Buscar también superficies no circulares';
const CHIP_BLOQUEADO = 'Bloqueado: la superficie cruza el muro';
const HUD_BLOQUEADO = 'FS no válido para la estabilidad global';
const DESACTUALIZADO = 'Resultados desactualizados: pulse «Calcular»';
const NO_FACTIBLE = 'El muro no es factible: corríjalo antes de revisar su estabilidad global';
/** Lo que el motor da sobre el modelo de GEO5 cap. 8 con la búsqueda no circular (`bridge/globalStability.engine.test.ts`): −7,8 % frente a 1,58, no validado. */
/** Estados del bloque sin bloqueo: la crítica pasa bajo el pie, o (berlinés con pilas bajo el fondo, MB-E31.7) corta el tramo empotrado de las pilas. */
const SIN_BLOQUEO = ['under', 'embedded'];
const EMPOTRADO = /^La superficie crítica corta el tramo empotrado de las pilas \(a (\d+,\d{2}) m bajo el fondo; la punta está a (\d+,\d{2}) m\)\. Las pilas bajo el fondo no se modelan \(no se cuenta su resistencia\): esto no valida el FS ni reemplaza revisar el empotramiento y los mecanismos bajo el fondo\./;
const AVISOS_DEL_MOTOR = 'El motor marcó esta búsqueda con avisos (ver Diagnósticos): tome el FS como indicio de un mecanismo a revisar, no como el FS de diseño.';
/** MB-E32.1: el bloqueo con el origen descartado o sin origen, y la ausencia del origen. */
const BLOQUEA_SIN_ORIGEN = 'La superficie cruza la región rígida del muro: el FS no es válido para la estabilidad global.';
const SIN_ORIGEN = 'Este talud no conserva el origen del muro (por ejemplo, se abrió desde un archivo): solo se revisa si la superficie cruza la región rígida.';
/** MB-E32.3: la línea fija de todo mínimo no circular. */
const LINEA_FIJA = 'Búsqueda no circular: el FS es sensible a la discretización; repita con otro número de dovelas antes de usarlo.';
/** MB-E32.4: la línea de un ejemplo publicado cuando el muro de origen no es el del catálogo. */
const MODIFICADO = 'Modelo modificado: no se compara con el ejemplo publicado.';
/** MB-E32.1 (R-2-06): la celda del FS de la tabla de Resultados de un método que cruza el muro. */
const FS_NO_VALIDO_TABLA = 'FS no válido (cruza el muro)';
const GEO5_NO_CIRCULAR =
  'Superficies no circulares: GEO5, cap. 8 publica 1,58 (poligonal, Spencer); el motor da 1,457 con Spencer (−7,8 %) y 1,342 con Morgenstern-Price (−15,1 %) sobre su modelo: no validado.';

/** FS de las pruebas con el WASM (`bridge/globalStability.engine.test.ts`), que el e2e repite por la interfaz (±1 %). */
const CASOS = {
  // `fs`: Bishop, Spencer y M-P con círculos; `fsNoCircular`: el mínimo de la búsqueda del botón (M-P 1,0970; Spencer da 1,1096 con avisos del motor).
  fhwa_ejemplo_1: { nombre: 'FHWA, berlinés', fs: [1.5633, 1.5752, 1.5834], fsNoCircular: 1.097, anclajes: 2 },
  craig_ejemplo_6_4: { nombre: 'Craig, voladizo', fs: [1.5259, 1.5278, 1.5339], anclajes: 0 },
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
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme });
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
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  return { ctx, page, requests };
}

/** Abre el muro (`?herramienta=muros`) y espera al armazón. */
async function abrirMuro(page) {
  await page.goto(`${BASE}?herramienta=muros`, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
}

/** Axe (wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa): violaciones serias o críticas del documento actual. */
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

const valueById = (page, id) => page.evaluate((i) => document.getElementById(i)?.value ?? null, id);
const sinDesborde = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const dialogo = (page) => page.locator('[data-testid="bridge-dialog"]');
const crear = (page) => dialogo(page).getByRole('button', { name: 'Crear el talud', exact: true });
const archivo = (page) => page.getByRole('button', { name: 'Archivo', exact: true });
const item = (page) => page.getByRole('button', { name: ITEM, exact: true });
const filas = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="bridge-table"] tbody tr')].map((tr) => ({
      id: tr.getAttribute('data-row'),
      estado: tr.getAttribute('data-status'),
      texto: tr.innerText.replace(/\s+/g, ' ').trim(),
    })),
  );

/** Espera al resultado del último «Calcular»: la HUD sale de «busy» con un resultado vigente (`current`) o un error. */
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

/** Pulsa «Calcular» (el del pie o el compacto) y espera. Devuelve el estado de la HUD. */
async function calcular(page) {
  await page.getByRole('button', { name: 'Calcular', exact: true }).click();
  return esperar(page);
}

/** Elige un ejemplo publicado en «Archivo» y cierra el menú. */
async function elegirEjemplo(page, file) {
  await archivo(page).click();
  await page.selectOption('#wall-example', file);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
}

/** Abre el diálogo del puente desde «Archivo» y espera a que se pinte (el módulo llega con `import()`). */
async function abrirPuente(page) {
  await archivo(page).click();
  await item(page).click();
  await dialogo(page).waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForTimeout(250);
}

/** El ítem del menú: `disabled` y `title`, con el menú abierto y cerrado de nuevo. */
async function estadoDelItem(page) {
  await archivo(page).click();
  const out = { deshabilitado: await item(page).isDisabled(), title: await item(page).getAttribute('title') };
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  return out;
}

/** Las tres FS de la tabla de resultados del talud (Bishop, Spencer, Morgenstern-Price). */
const fsDeResultados = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="results-panel"] table tbody tr')]
      .map((tr) => /(\d+,\d+)\s+Convergió/.exec(tr.innerText.replace(/\s+/g, ' ')))
      .filter((m) => m !== null)
      .slice(0, 3)
      .map((m) => Number(m[1].replace(',', '.'))),
  );

/** Geometría del bloque «Revisión del muro» (MB-E30.1): su borde derecho dentro del viewport y cada línea sin texto cortado. */
const geometriaDelBloque = (page) =>
  page.evaluate(() => {
    const bloque = document.querySelector('[data-testid="wall-review"]');
    if (!bloque) return null;
    const r = bloque.getBoundingClientRect();
    const lineas = [...bloque.querySelectorAll('.br-review-line')];
    return {
      izquierda: Math.round(r.left),
      derecha: Math.round(r.right),
      ancho: window.innerWidth,
      lineas: lineas.length,
      cortadas: lineas.filter((l) => l.scrollWidth > l.clientWidth + 1 || l.getBoundingClientRect().right > window.innerWidth + 1).map((l) => `${l.scrollWidth}>${l.clientWidth}: ${l.textContent.slice(0, 40)}`),
    };
  });
const bloqueCabe = (g) => g !== null && g.izquierda >= 0 && g.derecha <= g.ancho && g.lineas >= 3 && g.cortadas.length === 0;

const textoDelBloque = (page) => page.evaluate(() => (document.querySelector('[data-testid="wall-review"]')?.textContent ?? '').replace(/\s+/g, ' ').trim());
const estadoDelBloque = (page) => page.evaluate(() => document.querySelector('[data-testid="wall-review"]')?.getAttribute('data-status') ?? null);

/** «Deshacer» del editor: el botón de la cabecera de la vista y, en pantallas estrechas, el ítem del menú «Editar». */
async function deshacer(page) {
  const directo = page.getByRole('button', { name: 'Deshacer' }).first();
  if (await directo.isVisible().catch(() => false)) {
    await directo.click();
    return;
  }
  await page.getByRole('button', { name: 'Editar', exact: true }).click();
  await page.locator('.dd-menu:popover-open').getByRole('button', { name: /^Deshacer/ }).first().click();
}

/** Muestra la vista Resultados del talud. */
async function verResultados(page) {
  await page.locator('#view-results').click();
  await page.waitForTimeout(350);
}

/** Escribe un valor en un campo del editor por su `data-path` y lo confirma con Tab. */
async function poner(page, ruta, valor) {
  const campo = page.locator(`[data-path="${ruta}"]`);
  await campo.fill(valor);
  await campo.press('Tab');
}

/** Búsqueda que obliga a la crítica a cruzar el muro (entrada de −8 a −2, salida de 0,1 a 3, factor de radio 1,5). */
async function cruzarElMuro(page) {
  await page.locator('#mode-edit').click();
  await page.locator('#ea-tab-search').click();
  await poner(page, '/analysis/search/entry/lo', '-8');
  await poner(page, '/analysis/search/entry/hi', '-2');
  await poner(page, '/analysis/search/exit/lo', '0,1');
  await poner(page, '/analysis/search/exit/hi', '3');
  await poner(page, '/analysis/search/max_radius_factor', '1,5');
}

/** El chip de la cabecera: texto, tono y `title`. */
const chipDeCabecera = (page) =>
  page.evaluate(() => {
    const c = document.querySelector('[data-testid="run-status"]');
    return { texto: c?.textContent.trim() ?? null, tono: c?.getAttribute('data-tone') ?? null, title: c?.getAttribute('title') ?? null };
  });

/** El HUD del Lienzo: la bandera de bloqueo, la cifra mínima y el FS de cada método (el nodo existe aunque la vista esté oculta). */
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

/** La región viva del anuncio de cálculo. */
const anuncioVivo = async (page) => {
  await page.waitForTimeout(450); // el anuncio se escribe 150 ms después del cálculo (useAnnouncer)
  return page.evaluate(() => (document.querySelector('[data-testid="live-polite"]')?.textContent ?? '').replace(/\s+/g, ' ').trim());
};

/** La sección «Revisión del muro» de la vista Informe. */
async function seccionDelInforme(page) {
  await page.locator('#view-report').click();
  await page.waitForTimeout(300);
  return page.evaluate(() => {
    const s = document.querySelector('[data-testid="report-wall-review"]');
    if (!s) return null;
    return {
      bloquea: s.getAttribute('data-blocked'),
      estado: s.querySelector('[data-testid="report-wall-review-state"]')?.textContent.trim() ?? null,
      metodos: [...s.querySelectorAll('[data-testid="report-wall-review-methods"] li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim()),
      texto: s.textContent.replace(/\s+/g, ' ').trim(),
      contenido: [...document.querySelectorAll('.ua-report-list li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim()),
    };
  });
}

/** Descarga el PDF desde la vista Informe y devuelve su texto (pdftotext). */
async function textoDelPdf(page, nombre) {
  await page.locator('#view-report').click();
  await page.waitForTimeout(300);
  const [descarga] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('#view-report-panel').getByRole('button', { name: /Generar PDF/ }).click()]);
  const archivoPdf = path.join(OUT, `${nombre}.pdf`);
  await descarga.saveAs(archivoPdf);
  return execFileSync('pdftotext', ['-enc', 'UTF-8', archivoPdf, '-'], { encoding: 'utf8' }).replace(/\s+/g, ' ');
}

/** La tabla de Resultados: por método, si su celda de FS trae el rótulo de «FS no válido» y lo que dice. */
const tablaDeResultados = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="results-panel"] table[data-results-table] tbody tr')].map((tr) => ({
      metodo: tr.querySelector('td')?.textContent.trim() ?? '',
      invalido: tr.querySelector('td[data-fs-invalid]') !== null,
      fs: tr.children[1]?.innerText.replace(/\s+/g, ' ').trim() ?? '', // la columna «FS» es la segunda
    })),
  );

/** Archivo ▸ Guardar del talud: baja el `.ogs.json` y devuelve su ruta. */
async function guardarModelo(page, nombre) {
  await archivo(page).click();
  const [descarga] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: 'Guardar', exact: true }).click()]);
  const ruta = path.join(OUT, nombre);
  await descarga.saveAs(ruta);
  return ruta;
}

/** Abre un archivo en el editor del talud (con el diálogo de descarte, si lo pide). */
async function abrirArchivo(page, ruta) {
  await page.setInputFiles('[data-testid="file-open"]', ruta);
  await page.waitForTimeout(1000);
  const descartar = page.getByRole('button', { name: 'Descartar cambios', exact: true });
  if (await descartar.isVisible().catch(() => false)) await descartar.click();
  await page.waitForTimeout(500);
}

/**
 * El bloqueo del muro en todo lo que muestra el FS, con el origen descartado o sin origen (MB-E32.1): chip, HUD, anuncio vivo, tabla de
 * Resultados, bloque, vista Informe y, si se pide, PDF. `vigencia` es el texto que se agrega al bloqueo («El talud cambió…» o la ausencia del origen).
 */
async function comprobarBloqueo(page, tag, rotulo, { vigencia, pdf = null, metodos = 3, captura = null }) {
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
  if (captura !== null) await page.screenshot({ path: path.join(OUT, `${captura}-resultados.png`) });
  check(
    `${tag}: ${rotulo}: la tabla de Resultados marca «${FS_NO_VALIDO_TABLA}» en cada método y deja el valor crudo solo como diagnóstico rotulado`,
    filas.length === metodos && filas.every((f) => f.invalido && f.fs.includes(FS_NO_VALIDO_TABLA) && /Valor crudo \(solo diagnóstico\): \d,\d{3}/.test(f.fs) && !/^\d,\d{3}$/.test(f.fs)),
    { filas },
  );
  const texto = await textoDelBloque(page);
  check(
    `${tag}: ${rotulo}: el bloque «Revisión del muro» aparece, bloquea con «${BLOQUEA_SIN_ORIGEN}» y agrega la vigencia`,
    (await estadoDelBloque(page)) === 'blocked' && texto.includes('Bloquea') && texto.includes(BLOQUEA_SIN_ORIGEN) && texto.includes(vigencia) && !texto.includes('pasa bajo el pie'),
    { texto: texto.slice(0, 220) },
  );
  const informe = await seccionDelInforme(page);
  check(
    `${tag}: ${rotulo}: la vista Informe lleva «Revisión del muro» con «Bloquea», el bloqueo, la vigencia y «FS no válido» junto a cada método`,
    informe !== null && informe.bloquea === 'true' && informe.estado === 'Bloquea' && informe.texto.includes(BLOQUEA_SIN_ORIGEN) && informe.texto.includes(vigencia) && informe.metodos.length === metodos && informe.metodos.every((t) => /: FS no válido$/.test(t)),
    informe ?? {},
  );
  if (pdf !== null) {
    const texto = await textoDelPdf(page, pdf);
    check(
      `${tag}: ${rotulo}: el PDF lleva «Revisión del muro» con «Bloquea», el bloqueo, la vigencia y «FS no válido» por método`,
      texto.includes('Revisión del muro') && texto.includes(BLOQUEA_SIN_ORIGEN) && texto.includes(vigencia) && (texto.match(/FS no válido/g) ?? []).length >= 4 && /Estado Bloquea/.test(texto),
      { noValidos: (texto.match(/FS no válido/g) ?? []).length },
    );
  }
}

/** Muro → «Revisar la estabilidad global…» → «Crear el talud», con el muro ya calculado. Devuelve el estado del cálculo del muro. */
async function taludDesdeMuro(page, file) {
  await abrirMuro(page);
  await elegirEjemplo(page, file);
  const estado = await calcular(page);
  await abrirPuente(page);
  await crear(page).click();
  await page.waitForSelector('[data-testid="editor-app"]', { timeout: 30000 });
  await page.waitForTimeout(400);
  return estado;
}

/**
 * Intenta cambiar c′ del material «Muro (región rígida)» en el paso Materiales del talud (MB-E33.9: el material está protegido, el campo es de
 * solo lectura y el valor no cambia). Devuelve la ruta del campo, si es de solo lectura y el valor que queda, o `null` si no encontró el material.
 */
async function editarMaterialRigido(page, cohesion) {
  await page.locator('#mode-edit').click();
  await page.locator('#ea-tab-materials').click();
  await page.waitForTimeout(250);
  const ruta = await page.evaluate(() => {
    const nombre = [...document.querySelectorAll('[data-path^="/materials/"][data-path$="/name"]')].find((c) => /Muro \(región rígida\)/.test(c.value));
    return nombre ? nombre.getAttribute('data-path').replace(/name$/, 'cohesion') : null;
  });
  if (ruta === null) return null;
  const campo = page.locator(`[data-path="${ruta}"]`);
  const soloLectura = await campo.evaluate((e) => e.readOnly && e.getAttribute('aria-readonly') === 'true' && !e.disabled);
  await campo.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type(cohesion);
  await page.keyboard.press('Tab');
  await page.waitForTimeout(250);
  return { ruta, soloLectura, valor: await campo.inputValue() };
}

/** Recarga la página y recupera el borrador del editor (con el diálogo de descarte, si lo pide). */
async function recuperarBorrador(page) {
  await page.waitForTimeout(2500); // el autoguardado escribe 1 s después de la última edición
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-testid="editor-app"]', { timeout: 60000 });
  const recuperar = page.getByRole('button', { name: 'Recuperar', exact: true });
  await recuperar.waitFor({ state: 'visible', timeout: 10000 });
  await recuperar.click();
  await page.waitForTimeout(500);
  const descartar = page.getByRole('button', { name: 'Descartar cambios', exact: true });
  if (await descartar.count()) await descartar.first().click();
  await page.waitForTimeout(500);
}

async function recorrido(browser, tema, vp) {
  const tag = `${tema === 'dark' ? 'oscuro' : 'claro'} ${vp.w}`;
  const { ctx, page, requests } = await open(browser, { theme: tema, w: vp.w, h: vp.h });
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${n}-${tema === 'dark' ? 'oscuro' : 'claro'}-${vp.w}.png`) });
  const peticionesDelDialogo = () => requests.filter((u) => /WallToSlopeDialog/.test(u)).length;
  try {
    // 1. El ítem: lugar en el menú, sin resultado y en el empuje sísmico.
    await abrirMuro(page);
    check(`${tag}: al abrir el muro no se pidió el diálogo del puente (carga con import() al pulsar)`, peticionesDelDialogo() === 0, { peticiones: peticionesDelDialogo() });
    await archivo(page).click();
    const orden = await page.evaluate(() => {
      const menu = document.querySelector('.dd-menu:popover-open');
      const textos = menu ? [...menu.querySelectorAll('button')].map((b) => b.textContent.trim()) : [];
      return { iNuevoMuro: textos.indexOf('Muro'), iItem: textos.findIndex((t) => t.startsWith('Revisar la estabilidad global')), iAbrir: textos.indexOf('Abrir') };
    });
    check(`${tag}: Archivo tiene «${ITEM}» después del bloque «Nuevo» y antes de «Abrir»`, orden.iItem > orden.iNuevoMuro && orden.iNuevoMuro >= 0 && orden.iItem < orden.iAbrir, orden);
    const sin = { deshabilitado: await item(page).isDisabled(), title: await item(page).getAttribute('title') };
    await page.keyboard.press('Escape');
    check(`${tag}: sin resultado el ítem está deshabilitado y su title dice por qué`, sin.deshabilitado && sin.title === SIN_RESULTADO, sin);

    await elegirEjemplo(page, 'kramer_ejemplo_11_1');
    check(`${tag}: el empuje sísmico calcula`, (await calcular(page)) === 'current', {});
    const emp = await estadoDelItem(page);
    check(`${tag}: en el empuje sísmico el ítem está deshabilitado, aun con resultado, con el motivo del contrato`, emp.deshabilitado && emp.title === EMPUJE, emp);

    // 2. FHWA (berlinés) y Craig (voladizo): diálogo, talud, FS y bloque «Revisión del muro».
    for (const [file, caso] of Object.entries(CASOS)) {
      const nombre = caso.nombre;
      await abrirMuro(page);
      await elegirEjemplo(page, file);
      const sinCalcular = await estadoDelItem(page);
      check(`${tag}: ${nombre}: antes de «Calcular» el ítem sigue deshabilitado`, sinCalcular.deshabilitado && sinCalcular.title === SIN_RESULTADO, sinCalcular);
      check(`${tag}: ${nombre}: calcula`, (await calcular(page)) === 'current', {});
      const con = await estadoDelItem(page);
      check(`${tag}: ${nombre}: con el resultado al día el ítem se habilita y no lleva title`, !con.deshabilitado && con.title === null, con);

      await abrirPuente(page);
      check(`${tag}: ${nombre}: el diálogo y su módulo se pidieron al pulsar el ítem`, peticionesDelDialogo() >= 1, { peticiones: peticionesDelDialogo() });
      const titulo = await page.locator('dialog[open] h2').first().textContent();
      check(`${tag}: ${nombre}: el diálogo se titula «${TITULO}»`, titulo?.trim() === TITULO, { titulo });
      const parrafo = ((await dialogo(page).locator('p').first().textContent()) ?? '').replace(/\s+/g, ' ').trim();
      check(`${tag}: ${nombre}: el párrafo explica la representación (región rígida y refuerzos)`, /región rígida/.test(parrafo) && /refuerzos/.test(parrafo) && /sin cambiar el muro/.test(parrafo), { parrafo: parrafo.slice(0, 160) });
      const columnas = await page.evaluate(() => [...document.querySelectorAll('[data-testid="bridge-table"] thead th')].map((t) => t.textContent.trim()));
      check(`${tag}: ${nombre}: la tabla tiene las columnas Dato, En el muro, En el talud y Estado`, columnas.join('|') === 'Dato|En el muro|En el talud|Estado', { columnas });
      const f = await filas(page);
      const estados = f.map((x) => x.estado);
      check(`${tag}: ${nombre}: hay filas «Se copia», «Se convierte» y «No se traslada» y ninguna «Bloquea»`, ['copy', 'convert', 'skip'].every((e) => estados.includes(e)) && !estados.includes('block'), { estados });
      check(`${tag}: ${nombre}: cada fila «Se convierte» escribe su regla y cada «No se traslada», su motivo`, f.filter((x) => x.estado === 'convert' || x.estado === 'skip').every((x) => /Se convierte|No se traslada/.test(x.texto) && x.texto.length > 60), {
        filas: f.length,
      });
      check(`${tag}: ${nombre}: la búsqueda y la extensión del modelo se convierten`, f.some((x) => x.id === 'search' && x.estado === 'convert') && f.some((x) => x.id === 'extent' && x.estado === 'convert'), {});
      // MB-E33.6: la fila «Extensión del modelo» dice 3H y 2H (ni el berlinés ni el voladizo amplían el dominio con D) y el diálogo no dice «conservador» ni «lado seguro».
      const extension = f.find((x) => x.id === 'extent');
      check(`${tag}: ${nombre}: la fila «Extensión del modelo» dice 3H y 2H, sin (H + D) (MB-E33.6)`, /hasta el mayor de 3H,/.test(extension?.texto ?? '') && /hasta el mayor de 2H y 10 m/.test(extension?.texto ?? '') && !/\(H \+ D\)/.test(extension?.texto ?? ''), { fila: extension?.texto.slice(0, 260) ?? null });
      check(`${tag}: ${nombre}: el diálogo no dice «conservador» ni «lado seguro» (MB-E33.6)`, !PROHIBIDO.test(((await dialogo(page).innerText()) ?? '').replace(/\s+/g, ' ')), {});
      if (file === 'fhwa_ejemplo_1') {
        const anclajes = f.filter((x) => /^Anclaje A\d/.test(x.texto));
        check(`${tag}: ${nombre}: una fila por anclaje con la carga de diseño y el arrancamiento del bulbo`, anclajes.length === caso.anclajes && anclajes.every((x) => x.estado === 'convert' && /Carga de diseño/.test(x.texto) && /bulbo resiste/.test(x.texto)), {
          anclajes: anclajes.map((x) => x.texto.slice(0, 80)),
        });
      }
      check(`${tag}: ${nombre}: «Crear el talud» habilitado y sin texto de bloqueo`, (await crear(page).isEnabled()) && (await page.locator('[data-testid="bridge-blocked"]').count()) === 0, {});
      check(`${tag}: ${nombre}: la página no desborda con el diálogo abierto`, await sinDesborde(page), {});
      const cortes = await page.evaluate(() => {
        const envoltura = document.querySelector('.br-table-wrap');
        const celdas = [...document.querySelectorAll('[data-testid="bridge-table"] td')].filter((td) => td.scrollWidth > td.clientWidth + 1);
        return { envolturaCorta: envoltura ? envoltura.scrollWidth > envoltura.clientWidth + 1 : false, celdas: celdas.map((td) => td.innerText.slice(0, 50)) };
      });
      check(`${tag}: ${nombre}: ninguna celda de la tabla queda cortada ni hay que desplazarla`, !cortes.envolturaCorta && cortes.celdas.length === 0, cortes);
      const v1 = await axeSerious(page);
      check(`${tag}: ${nombre}: axe sin violaciones serias ni críticas con el diálogo abierto`, v1.length === 0, { violaciones: v1 });
      check(`${tag}: ${nombre}: ningún «_» visible con el diálogo abierto`, (await guionesBajos(page)).length === 0, { hits: await guionesBajos(page) });
      await shot(`dialogo-${file}`);

      await dialogo(page).getByRole('button', { name: 'Cancelar', exact: true }).click();
      await page.waitForTimeout(150);
      check(`${tag}: ${nombre}: «Cancelar» cierra el diálogo y el muro sigue abierto`, (await dialogo(page).count()) === 0 && (await page.locator('[data-testid="wall-app"]').count()) === 1, {});
      await abrirPuente(page);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      check(`${tag}: ${nombre}: Esc cierra el diálogo y el muro sigue abierto`, (await dialogo(page).count()) === 0 && (await page.locator('[data-testid="wall-app"]').count()) === 1, {});

      // Crear: sin cambios sin guardar no pide confirmar.
      await abrirPuente(page);
      await crear(page).click();
      await page.waitForSelector('[data-testid="editor-app"]', { timeout: 30000 });
      await page.waitForTimeout(400);
      check(`${tag}: ${nombre}: «Crear el talud» cierra el muro y abre el editor de taludes`, (await page.locator('[data-testid="wall-app"]').count()) === 0, {});
      const etiqueta = ((await page.locator('[data-testid="doc-label"]').textContent()) ?? '').trim();
      check(`${tag}: ${nombre}: el talud se titula «Estabilidad global de «…»»`, /^Estabilidad global de «.+»/.test(etiqueta), { etiqueta });
      const aviso = await page.evaluate(() => (document.querySelector('[data-testid="notice-bar"]')?.textContent ?? '').trim().replace(/Cerrar$/, '').trim() || null);
      check(
        `${tag}: ${nombre}: el aviso dice de qué muro sale y que el muro es una región rígida y los anclajes, refuerzos`,
        !!aviso && /^Talud creado desde el muro «.+» para revisar su estabilidad global: el muro es una región rígida y los anclajes, refuerzos\. Pulse «Calcular»\.$/.test(aviso),
        { aviso },
      );
      check(`${tag}: ${nombre}: antes de «Calcular» el bloque «Revisión del muro» no dice nada (no hay resultado que revisar)`, (await estadoDelBloque(page)) === null, {});

      const estado = await calcular(page);
      check(`${tag}: ${nombre}: el talud calcula`, estado === 'current', { estado });
      await verResultados(page);
      const fs = await fsDeResultados(page);
      check(
        `${tag}: ${nombre}: FS de Bishop, Spencer y Morgenstern-Price dentro de ±1 % de las pruebas con el WASM (${caso.fs.join('; ')})`,
        fs.length === 3 && fs.every((v, i) => Math.abs(v - caso.fs[i]) / caso.fs[i] <= 0.01),
        { fs },
      );
      const texto = await textoDelBloque(page);
      const d = /pasa bajo el pie del muro \(a (\d+,\d{2}) m\)\./.exec(texto);
      const emp = EMPOTRADO.exec(texto.replace(/^Revisión del muro/, ''));
      const estadoB = await estadoDelBloque(page);
      // El berlinés con pilas bajo el fondo (P3-R2) trae el pie en la punta de la pila: la crítica puede cortar el tramo empotrado en lugar de pasar bajo el pie.
      check(
        `${tag}: ${nombre}: el bloque «Revisión del muro» dice a qué distancia pasa bajo el pie (o dónde corta el tramo empotrado) y no bloquea`,
        SIN_BLOQUEO.includes(estadoB) && (estadoB === 'under' ? !!d : !!emp && !d && Number(emp[1].replace(',', '.')) < Number(emp[2].replace(',', '.'))) && !/Bloquea/.test(texto),
        { estado: estadoB, texto: texto.slice(0, 160) },
      );
      if (file === 'craig_ejemplo_6_4') check(`${tag}: ${nombre}: la crítica pasa bajo la losa (más de 0,5 m)`, !!d && Number(d[1].replace(',', '.')) > 0.5, { distancia: d?.[1] });
      check(`${tag}: ${nombre}: el bloque trae el texto de «no reemplaza el diseño», el FS exigible, la nota de la búsqueda circular y la línea de validación honesta`, texto.includes(NO_ES_DISENO) && texto.includes(FS_EXIGIBLE) && texto.includes(NOTA_CIRCULAR) && texto.includes(VALIDACION), {});
      check(`${tag}: ${nombre}: la línea de validación ya no dice «validada»`, !/Representación validada/.test(texto), {});
      check(`${tag}: ${nombre}: el bloque ofrece «${BOTON_NO_CIRCULAR}»`, (await page.getByRole('button', { name: BOTON_NO_CIRCULAR, exact: true }).count()) === 1, {});
      const lineaFhwa = /FHWA-IF-99-015, ej\. 1: el motor da (\d,\d{3}) frente a 2,5 publicado \((−\d+,\d) %\), sin validar: la fuente no da método ni superficie\./.exec(texto);
      if (file === 'fhwa_ejemplo_1') {
        const x = lineaFhwa ? Number(lineaFhwa[1].replace(',', '.')) : NaN;
        const y = lineaFhwa ? Number(lineaFhwa[2].replace('−', '-').replace(',', '.')) : NaN;
        check(
          `${tag}: ${nombre}: la línea de FHWA trae el FS del motor y su diferencia con 2,5, calculados (${caso.fs[0]} y ${(((caso.fs[0] - 2.5) / 2.5) * 100).toFixed(1)} %)`,
          Math.abs(x - caso.fs[0]) / caso.fs[0] <= 0.01 && Math.abs(y - ((x - 2.5) / 2.5) * 100) <= 0.06,
          { x, y, linea: lineaFhwa?.[0] ?? null },
        );
        const chipU = await chipDeCabecera(page);
        const fsChip = /^Calculado · FS mín\. (\d,\d{3})/.exec(chipU.texto ?? '');
        check(
          `${tag}: ${nombre}: sin bloqueo el chip da el FS mínimo (${Math.min(...caso.fs)} ±1 %), no «Bloqueado»`,
          !!fsChip && Math.abs(Number(fsChip[1].replace(',', '.')) - Math.min(...caso.fs)) / Math.min(...caso.fs) <= 0.01 && chipU.texto !== CHIP_BLOQUEADO,
          chipU,
        );
      } else {
        check(`${tag}: ${nombre}: sin la línea de FHWA (no es ese ejemplo)`, lineaFhwa === null && !texto.includes('2,5 publicado'), {});
      }
      check(`${tag}: ${nombre}: sin anclajes que no intervengan`, !texto.includes('Los anclajes no intervienen'), {});
      const v2 = await axeSerious(page);
      check(`${tag}: ${nombre}: axe sin violaciones serias ni críticas en Resultados`, v2.length === 0, { violaciones: v2 });
      check(`${tag}: ${nombre}: ningún «_» visible en Resultados`, (await guionesBajos(page)).length === 0, { hits: await guionesBajos(page) });
      check(`${tag}: ${nombre}: la página no desborda en Resultados`, await sinDesborde(page), {});
      const g = await geometriaDelBloque(page);
      check(`${tag}: ${nombre}: el bloque «Revisión del muro» cabe en el viewport y parte sus líneas, sin texto cortado (MB-E30.1)`, bloqueCabe(g), g ?? {});
      await shot(`resultados-${file}`);
      // MB-E33.6: el bloque (y, en dos recorridos, el PDF) trae el texto de las pilas de MB-E32.12 una vez y no dice «conservador» ni «lado seguro».
      if (file === 'fhwa_ejemplo_1') {
        const PILAS_CIERRE = 'Las pilas bajo el fondo no se modelan (no se cuenta su resistencia): esto no valida el FS ni reemplaza revisar el empotramiento y los mecanismos bajo el fondo.';
        check(`${tag}: ${nombre}: el bloque trae el texto de las pilas una sola vez y sin «conservador» ni «lado seguro» (MB-E33.6)`, texto.split(PILAS_CIERRE).length === 2 && !PROHIBIDO.test(texto), { veces: texto.split(PILAS_CIERRE).length - 1 });
        if (PDF_EN.has(`${tema}-${vp.w}`)) {
          const pdf = await textoDelPdf(page, `sin-bloqueo-${tema}-${vp.w}`);
          const revision = pdf.slice(pdf.indexOf('Revisión del muro'), pdf.indexOf('Datos del modelo'));
          check(`${tag}: ${nombre}: el PDF trae el texto de las pilas una sola vez y sin «conservador» ni «lado seguro» (pdftotext, MB-E33.6)`, revision.length > 100 && revision.split(PILAS_CIERRE).length === 2 && !PROHIBIDO.test(revision), { veces: revision.split(PILAS_CIERRE).length - 1, largo: revision.length });
          await verResultados(page);
        }
      }

      // 3. Con FHWA: bloqueo, «El talud cambió» y deshacer.
      if (file === 'fhwa_ejemplo_1') {
        await cruzarElMuro(page);
        check(`${tag}: ${nombre}: con una búsqueda que obliga a cruzar el muro, calcula`, (await calcular(page)) === 'current', {});
        // MB-E31.2: el chip, el HUD y el anuncio vivo dicen el bloqueo, sin el FS inflado (se leen antes de cambiar de vista).
        const chipB = await chipDeCabecera(page);
        check(`${tag}: ${nombre}: el chip dice «${CHIP_BLOQUEADO}», en rojo y sin cifra de FS`, chipB.texto === CHIP_BLOQUEADO && chipB.tono === 'nok' && !/\d,\d{3}/.test(chipB.texto), chipB);
        const hudB = await hudDelLienzo(page);
        check(
          `${tag}: ${nombre}: el HUD dice «${HUD_BLOQUEADO}» en lugar de la cifra y cada método «FS no válido»`,
          hudB?.bloqueado === 'true' && hudB.fsMin === HUD_BLOQUEADO && hudB.metodos.length === 3 && hudB.metodos.every((t) => t === 'FS no válido') && !/\d,\d{3}/.test(hudB.texto),
          hudB ?? {},
        );
        const anuncio = await anuncioVivo(page);
        check(`${tag}: ${nombre}: el anuncio vivo (aria-live) nombra el bloqueo y no da los FS`, anuncio.startsWith('Cálculo completado: Bloqueado: la superficie cruza el muro.') && anuncio.includes(HUD_BLOQUEADO) && !/\d,\d{3}/.test(anuncio), { anuncio });
        const informeB = await seccionDelInforme(page);
        check(
          `${tag}: ${nombre}: la vista Informe lleva la sección «Revisión del muro» con «Bloquea», el texto del bloque y «FS no válido» junto a cada método`,
          informeB !== null && informeB.bloquea === 'true' && informeB.estado === 'Bloquea' && informeB.texto.includes(BLOQUEA) && informeB.metodos.length === 3 && informeB.metodos.every((t) => /: FS no válido$/.test(t)) && informeB.contenido[1] === 'Revisión del muro',
          informeB ?? {},
        );
        check(`${tag}: ${nombre}: ningún «_» visible en la vista Informe`, (await guionesBajos(page)).length === 0, { hits: await guionesBajos(page) });
        if (PDF_EN.has(`${tema}-${vp.w}`)) {
          const pdf = await textoDelPdf(page, `bloquea-${tema}-${vp.w}`);
          const posRev = pdf.indexOf('Revisión del muro');
          const posDatos = pdf.indexOf('Datos del modelo');
          const posRes = pdf.indexOf('Factor de seguridad por método');
          check(
            `${tag}: ${nombre}: el PDF lleva «Revisión del muro» con «Bloquea», el texto del bloque y «FS no válido» por método, antes de los datos y de los resultados`,
            posRev >= 0 && posRev < posDatos && posDatos < posRes && pdf.includes(BLOQUEA) && (pdf.match(/FS no válido/g) ?? []).length >= 4 && /Estado Bloquea/.test(pdf),
            { posRev, posDatos, posRes, noValidos: (pdf.match(/FS no válido/g) ?? []).length },
          );
        }
        await verResultados(page);
        const bloqueado = await textoDelBloque(page);
        check(`${tag}: ${nombre}: el bloque se marca como bloqueado`, (await estadoDelBloque(page)) === 'blocked', { estado: await estadoDelBloque(page) });
        check(`${tag}: ${nombre}: el texto es «${BLOQUEA}»`, bloqueado.includes('Bloquea') && bloqueado.includes(BLOQUEA), { texto: bloqueado.slice(0, 140) });
        const color = await page.evaluate(() => {
          const el = document.querySelector('[data-testid="wall-review-status"]');
          if (!el) return null;
          const chip = el.querySelector('.gs-chip');
          return { texto: getComputedStyle(el).color, cuerpo: getComputedStyle(document.body).color, chip: chip?.getAttribute('data-tone') ?? null };
        });
        check(`${tag}: ${nombre}: «Bloquea» va en rojo (chip de error y texto de otro color que el del cuerpo)`, color?.chip === 'nok' && color.texto !== color.cuerpo, { color });
        check(`${tag}: ${nombre}: el FS de la tabla de abajo se infla con la superficie que cruza el muro (Bishop > 3)`, ((await fsDeResultados(page))[0] ?? 0) > 3, { fs: await fsDeResultados(page) });
        const v3 = await axeSerious(page);
        check(`${tag}: ${nombre}: axe sin violaciones serias ni críticas con el bloque «Bloquea»`, v3.length === 0, { violaciones: v3 });
        const gb = await geometriaDelBloque(page);
        check(`${tag}: ${nombre}: el bloque «Bloquea» también cabe en el viewport y parte sus líneas (MB-E30.1)`, bloqueCabe(gb), gb ?? {});
        await shot('bloquea');

        // Cambiar las regiones: «El talud cambió…».
        await page.locator('#mode-edit').click();
        await page.locator('#ea-tab-geometry').click();
        await page.getByRole('button', { name: 'Eliminar región' }).last().click();
        await page.getByRole('alertdialog').getByRole('button', { name: 'Eliminar región', exact: true }).click();
        await page.waitForTimeout(250);
        await verResultados(page);
        const cambio = await textoDelBloque(page);
        check(`${tag}: ${nombre}: al eliminar una región, el bloque dice «${CAMBIO}»`, (await estadoDelBloque(page)) === 'changed' && cambio.includes(CAMBIO) && !cambio.includes('Bloquea'), { texto: cambio.slice(0, 120) });
        await shot('cambio');
        await deshacer(page);
        await page.waitForTimeout(250);
        const deshecho = await textoDelBloque(page);
        check(`${tag}: ${nombre}: al deshacer, el bloque NO revive: sigue diciendo «${CAMBIO}» (MB-E31.3)`, deshecho.includes(CAMBIO) && !deshecho.includes('Bloquea') && (await estadoDelBloque(page)) === 'changed', { texto: deshecho.slice(0, 120) });
      }
    }

    // 4. Con cambios sin guardar, «Crear el talud» pide confirmar (MB-E20); con los cambios sin calcular, el ítem se deshabilita.
    await abrirMuro(page);
    await elegirEjemplo(page, 'craig_ejemplo_6_4');
    check(`${tag}: Craig calcula antes de editar`, (await calcular(page)) === 'current', {});
    await page.locator('#wa-tab-relleno').click();
    await page.waitForTimeout(150);
    const gamma = page.locator('#wf-ground-backfill-unit-weight');
    const original = await gamma.inputValue();
    await gamma.fill(original === '19' ? '18' : '19');
    await gamma.press('Tab');
    await page.waitForTimeout(200);
    const viejo = await estadoDelItem(page);
    check(`${tag}: con un cambio sin calcular el ítem se deshabilita y su title lo dice`, viejo.deshabilitado && viejo.title === SIN_CALCULAR, viejo);
    check(`${tag}: con el cambio, «Calcular» devuelve un resultado al día`, (await calcular(page)) === 'current', {});
    await abrirPuente(page);
    await crear(page).click();
    const confirmar = page.getByRole('alertdialog');
    await confirmar.waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
    const pidio = (await confirmar.count()) === 1;
    if (pidio) await confirmar.getByRole('button', { name: 'Seguir editando', exact: true }).click();
    await page.waitForTimeout(250);
    check(`${tag}: con cambios sin guardar pide confirmar; «Seguir editando» conserva el muro y el diálogo`, pidio && (await page.locator('[data-testid="wall-app"]').count()) === 1 && (await dialogo(page).count()) === 1, { pidio });
    await crear(page).click();
    await confirmar.waitFor({ state: 'visible', timeout: 8000 });
    await confirmar.getByRole('button', { name: 'Descartar cambios', exact: true }).click();
    await page.waitForSelector('[data-testid="editor-app"]', { timeout: 30000 });
    check(`${tag}: «Descartar cambios» cierra el muro y abre el talud`, (await page.locator('[data-testid="wall-app"]').count()) === 0 && /^Estabilidad global de «/.test(((await page.locator('[data-testid="doc-label"]').textContent()) ?? '').trim()), {});

    // 5. La Ayuda trae el párrafo del puente con subíndices reales.
    await abrirMuro(page);
    await page.getByRole('button', { name: 'Ayuda', exact: true }).first().click();
    await page.getByRole('dialog').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
    const ayuda = await page.evaluate(() => {
      const h = [...document.querySelectorAll('dialog[open] h4')].find((e) => e.textContent.trim() === 'Revisar la estabilidad global de un muro');
      const p = h?.nextElementSibling ?? null;
      const kv = [...document.querySelectorAll('dialog[open] h4')].find((e) => /^Sentido de k/.test(e.textContent.trim()));
      const propios = [h, p, kv, kv?.nextElementSibling ?? null, [...document.querySelectorAll('dialog[open] h4')].find((e) => e.textContent.trim() === 'Diseñar un muro desde un talud')?.nextElementSibling ?? null];
      return {
        titulo: h?.textContent.trim() ?? null,
        parrafo: p?.textContent.trim().slice(0, 140) ?? null,
        subs: p ? [...p.querySelectorAll('sub')].map((s) => s.textContent) : [],
        subsTitulo: kv ? [...kv.querySelectorAll('sub')].map((s) => s.textContent) : [],
        // «_» visibles en lo que este puente escribe en la Ayuda (el resto de la Ayuda es de otras tareas).
        guiones: propios.filter((e) => e && e.textContent.includes('_')).map((e) => e.textContent.slice(0, 80)),
      };
    });
    check(`${tag}: la Ayuda trae «Revisar la estabilidad global de un muro» con k_h y k_v en subíndice real`, ayuda.titulo !== null && /^Archivo ▸ «Revisar la estabilidad global…»/.test(ayuda.parrafo ?? '') && ayuda.subs.includes('v') && ayuda.subs.includes('h'), ayuda);
    check(`${tag}: el título «Sentido de k_v» de la Ayuda lleva v en subíndice real`, ayuda.subsTitulo.join() === 'v', ayuda);
    check(`${tag}: ningún «_» visible en los párrafos de la Ayuda que tocan los dos puentes y k_v`, ayuda.guiones.length === 0, { guiones: ayuda.guiones });
    const v4 = await axeSerious(page);
    check(`${tag}: axe sin violaciones serias ni críticas con la Ayuda abierta`, v4.length === 0, { violaciones: v4 });
    await page.keyboard.press('Escape');

    // 6. Elegir un ejemplo después de abrir un archivo borra el aviso «Documento abierto: <archivo>.».
    await abrirMuro(page);
    const archivoDePrueba = 'muro-de-prueba.ogw.json';
    await page.setInputFiles('[data-testid="file-open"]', { name: archivoDePrueba, mimeType: 'application/json', buffer: readFileSync(EJEMPLO_ABIERTO) });
    const avisos = () => page.evaluate(() => [...document.querySelectorAll('.ua-notices .banner')].map((e) => e.textContent.trim().replace(/Cerrar$/, '').trim()));
    await page.waitForFunction(() => /Documento abierto/.test(document.querySelector('.ua-notices')?.textContent ?? ''), null, { timeout: 8000 }).catch(() => {});
    const alAbrir = await avisos();
    check(`${tag}: al abrir un archivo el aviso dice «Documento abierto: ${archivoDePrueba}.»`, alAbrir.includes(`Documento abierto: ${archivoDePrueba}.`), { avisos: alAbrir });
    await elegirEjemplo(page, 'fhwa_ejemplo_1');
    const alElegir = await avisos();
    check(`${tag}: al elegir un ejemplo el aviso ya no nombra el archivo abierto`, (await valueById(page, 'wall-example')) === 'fhwa_ejemplo_1' && !alElegir.some((t) => t.includes(archivoDePrueba) || /^Documento abierto/.test(t)), { avisos: alElegir });

    // 7. Un talud que no viene de un muro no lleva el bloque (una vez, en claro y a 1440).
    if (tema === 'light' && vp.w === 1440) {
      await page.goto(BASE, { waitUntil: 'load' });
      await page.waitForSelector('[data-testid="editor-app"]', { timeout: 60000 });
      check(`${tag}: el talud del arranque calcula`, (await calcular(page)) === 'current', {});
      await verResultados(page);
      check(`${tag}: un talud que no viene de un muro no lleva el bloque «Revisión del muro»`, (await page.locator('[data-testid="wall-review"]').count()) === 0, {});
    }
  } catch (e) {
    check(`${tag}: el recorrido termina sin excepción`, false, { error: String(e?.message ?? e).split('\n')[0] });
    await shot('excepcion').catch(() => {});
  } finally {
    await ctx.close();
  }
}

/**
 * Flujos de estado (MB-E31.2, .3, .5 y .8): vigencia, descarte del origen, borrador, otro documento, el botón no circular y el muro no
 * factible. Un contexto limpio por flujo; corren en dos de los seis recorridos (`FLUJOS_EN`).
 */
async function flujosDeEstado(browser, tema, vp) {
  const nombreTema = tema === 'dark' ? 'oscuro' : 'claro';
  const tag = `${nombreTema} ${vp.w} (estado)`;
  const clave = `${nombreTema}-${vp.w}`;

  // A. FHWA: vigencia, el botón no circular y el material rígido protegido.
  {
    const caso = CASOS.fhwa_ejemplo_1;
    const { ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h });
    const shot = (n) => page.screenshot({ path: path.join(OUT, `${n}-${clave}.png`) });
    try {
      check(`${tag}: FHWA: el muro calcula y «Crear el talud» abre el editor`, (await taludDesdeMuro(page, 'fhwa_ejemplo_1')) === 'current', {});
      check(`${tag}: FHWA: el talud calcula`, (await calcular(page)) === 'current', {});
      await verResultados(page);
      check(`${tag}: FHWA: el bloque dice dónde pasa la superficie`, SIN_BLOQUEO.includes(await estadoDelBloque(page)), { estado: await estadoDelBloque(page) });

      // Vigencia: una edición que no descarta (el número de dovelas) deja el resultado desactualizado.
      await page.locator('#mode-edit').click();
      await page.locator('#ea-tab-analysis').click();
      const dovelas = await page.locator('[data-path="/analysis/slices"]').inputValue();
      await poner(page, '/analysis/slices', '40');
      await verResultados(page);
      const viejo = await textoDelBloque(page);
      check(
        `${tag}: FHWA: con una edición sin calcular el bloque dice «${DESACTUALIZADO}» y no muestra la distancia ni la validación`,
        (await estadoDelBloque(page)) === 'stale' && viejo === `Revisión del muro${DESACTUALIZADO}` && !viejo.includes('pasa bajo el pie') && !viejo.includes('verificado'),
        { estado: await estadoDelBloque(page), texto: viejo.slice(0, 140) },
      );
      const chipV = await chipDeCabecera(page);
      check(`${tag}: FHWA: el chip también dice «Resultados desactualizados»`, chipV.texto === 'Resultados desactualizados', chipV);
      await shot('vigencia');
      check(`${tag}: FHWA: al recalcular el bloque vuelve a medir`, (await calcular(page)) === 'current' && SIN_BLOQUEO.includes(await estadoDelBloque(page)), { estado: await estadoDelBloque(page) });

      // Se vuelve al número de dovelas de origen: con 40 dovelas Spencer ya no trae avisos del motor (1,1046, solo notas) y la frase no aplicaría.
      await page.locator('#mode-edit').click();
      await page.locator('#ea-tab-analysis').click();
      await poner(page, '/analysis/slices', dovelas === '' ? '50' : dovelas);
      check(`${tag}: FHWA: con las dovelas de origen recalcula`, (await calcular(page)) === 'current', { dovelas });

      // El botón no circular.
      await verResultados(page);
      await page.getByRole('button', { name: BOTON_NO_CIRCULAR, exact: true }).click();
      check(`${tag}: FHWA: «${BOTON_NO_CIRCULAR}» recalcula`, (await esperar(page)) === 'current', {});
      await verResultados(page);
      const nc = await textoDelBloque(page);
      const minimo = /FS mínimo de las dos búsquedas: (\d,\d{3}) \((Spencer|Morgenstern-Price), superficie no circular\)\./.exec(nc);
      const fsNc = minimo ? Number(minimo[1].replace(',', '.')) : NaN;
      // MB-E32.2: el botón quita Bishop del modelo, pero el mínimo circular es el del resultado vigente de antes (Bishop 1,5633), con su método.
      const circ = /Circular (\d,\d{3}) \(Bishop simplificado\)/.exec(nc);
      const fsCirc = circ ? Number(circ[1].replace(',', '.')) : NaN;
      check(
        `${tag}: FHWA: el bloque informa el mínimo de las dos búsquedas con el método y el tipo de superficie: el no circular, menor que el circular, y el circular conserva a Bishop (${caso.fs[0]} ±1 %)`,
        fsNc < fsCirc && Math.abs(fsCirc - caso.fs[0]) / caso.fs[0] <= 0.01,
        { minimo: minimo?.[0] ?? null, circular: circ?.[0] ?? null },
      );
      check(
        `${tag}: FHWA: el mínimo no circular es el de Morgenstern-Price (${caso.fsNoCircular} ±1 %, medido con el WASM)`,
        minimo?.[2] === 'Morgenstern-Price' && Math.abs(fsNc - caso.fsNoCircular) / caso.fsNoCircular <= 0.01,
        { minimo: minimo?.[0] ?? null },
      );
      // MB-E31.5: la frase va si cualquier método de la búsqueda que dio el mínimo trae avisos: Spencer los trae (rama de tracción) y Morgenstern-Price da el mínimo.
      check(`${tag}: FHWA: Spencer trae avisos del motor aunque el mínimo sea de Morgenstern-Price: el bloque termina la línea de la búsqueda con «El motor marcó esta búsqueda con avisos…»`, nc.includes(AVISOS_DEL_MOTOR) && !nc.includes('El motor marcó este resultado'), { texto: nc.slice(-300) });
      check(`${tag}: FHWA: todo mínimo no circular lleva la línea fija sobre la discretización (MB-E32.3)`, nc.includes(LINEA_FIJA), { texto: nc.slice(-420) });
      check(`${tag}: FHWA: con la no circular activa ya no dice que la búsqueda es circular, trae la cifra medida de GEO5 («no validado») y no repite el botón`, !nc.includes(NOTA_CIRCULAR) && nc.includes(GEO5_NO_CIRCULAR) && (await page.getByRole('button', { name: BOTON_NO_CIRCULAR, exact: true }).count()) === 0, {});
      const fhwaNc = /el motor da (\d,\d{3}) frente a 2,5 publicado \((−\d+,\d) %\)/.exec(nc);
      check(
        `${tag}: FHWA: la línea de FHWA usa el FS mínimo de las dos búsquedas, con su diferencia con 2,5 calculada`,
        !!fhwaNc && fhwaNc[1] === minimo?.[1] && Math.abs(Number(fhwaNc[2].replace('−', '-').replace(',', '.')) - ((fsNc - 2.5) / 2.5) * 100) <= 0.06,
        { texto: nc.slice(-260) },
      );
      const metodos = (await fsDeResultados(page)).length;
      check(`${tag}: FHWA: la tabla da Spencer y Morgenstern-Price (Bishop no se admite con superficies no circulares)`, metodos === 2, { metodos });
      check(`${tag}: FHWA: la superficie no circular no cruza el muro (el bloque sigue sin bloquear)`, SIN_BLOQUEO.includes(await estadoDelBloque(page)), { estado: await estadoDelBloque(page) });
      await shot('no-circular');

      // MB-E32.3: la frase de los avisos del motor no oscila con el número de dovelas: con 20, 30, 40, 50, 60 y 80 el motor marca la búsqueda con
      // `negative_lambda` y `multiple_admissible_roots` (nota o aviso) y el bloque dice la frase; la línea fija sale siempre con un mínimo no circular.
      for (const n of [20, 30, 40, 50, 60, 80]) {
        await page.locator('#mode-edit').click();
        await page.locator('#ea-tab-analysis').click();
        await poner(page, '/analysis/slices', String(n));
        const estadoN = await calcular(page);
        await verResultados(page);
        const textoN = await textoDelBloque(page);
        // MB-E33.5: con las dovelas de origen el modelo es el mismo que el del botón y el resultado circular de antes vale (Bishop, «de las dos búsquedas»);\n        // con otras dovelas el modelo cambió: el texto nombra los métodos de la corrida y dice que Bishop no se calculó.
        const deOrigen = String(n) === (dovelas === '' ? '50' : dovelas);
        const cabecera = deOrigen ? 'de las dos búsquedas' : 'de esta corrida';
        const minN = new RegExp(`FS mínimo ${cabecera}: (\\d,\\d{3}) \\((Spencer|Morgenstern-Price), superficie (no circular|circular)\\)`).exec(textoN);
        const circularN = deOrigen ? /Circular \d,\d{3} \(Bishop simplificado\)/.test(textoN) : /Circular \d,\d{3} \((Spencer|Morgenstern-Price); Bishop no se calculó en esta corrida\)/.test(textoN) && !textoN.includes('de las dos búsquedas');
        check(
          `${tag}: FHWA con ${n} dovelas: calcula, el mínimo es no circular, el bloque trae la frase de los avisos del motor y la línea fija, y el circular ${deOrigen ? 'conserva a Bishop (modelo igual al del botón)' : 'nombra su método y dice que Bishop no se calculó (MB-E33.5)'}`,
          estadoN === 'current' && minN?.[3] === 'no circular' && circularN && textoN.includes(AVISOS_DEL_MOTOR) && textoN.includes(LINEA_FIJA) && SIN_BLOQUEO.includes(await estadoDelBloque(page)),
          { minimo: minN?.[0] ?? null, circular: circularN, frase: textoN.includes(AVISOS_DEL_MOTOR), linea: textoN.includes(LINEA_FIJA) },
        );
      }
      await page.locator('#mode-edit').click();
      await page.locator('#ea-tab-analysis').click();
      await poner(page, '/analysis/slices', dovelas === '' ? '50' : dovelas);
      await calcular(page);

      // MB-E33.9: el material rígido no se edita en el editor de taludes (c′ de solo lectura: escribir en el campo no cambia el modelo ni el origen).
      const intento = await editarMaterialRigido(page, '0');
      check(`${tag}: FHWA: el material «Muro (región rígida)» está en el paso Materiales, de solo lectura, y escribir c′ = 0 no cambia el valor`, intento !== null && intento.soloLectura && intento.valor === '5000', { intento });
      await verResultados(page);
      const sinCambio = await textoDelBloque(page);
      check(`${tag}: FHWA: tras intentar cambiar c′ del material rígido el resultado sigue vigente y el origen vivo (el bloque no dice «${CAMBIO}»)`, SIN_BLOQUEO.includes(await estadoDelBloque(page)) && !sinCambio.includes(CAMBIO), { estado: await estadoDelBloque(page), texto: sinCambio.slice(0, 120) });
      // El origen se descarta con una edición que sí es posible (k_h), y entonces «El talud cambió» se agrega al bloqueo si la crítica cruza el muro.
      await cruzarElMuro(page);
      await page.locator('#ea-tab-seismic').click();
      await poner(page, '/analysis/seismic/kh', '0,01');
      await verResultados(page);
      check(`${tag}: FHWA: con una edición sin recalcular el bloque dice «${CAMBIO}», sin distancia ni validación`, (await estadoDelBloque(page)) === 'changed' && (await textoDelBloque(page)) === `Revisión del muro${CAMBIO}`, { texto: (await textoDelBloque(page)).slice(0, 120) });
      check(`${tag}: FHWA: al recalcular con la búsqueda que cruza el muro calcula`, (await calcular(page)) === 'current', {});
      const tras = await textoDelBloque(page);
      const cruza = (await estadoDelBloque(page)) === 'blocked';
      check(`${tag}: FHWA: con el origen descartado el bloque sigue «${CAMBIO}» y, como la crítica cruza el muro, además bloquea (no supone un FS inflado)`, cruza && tras.includes(CAMBIO) && tras.includes(BLOQUEA_SIN_ORIGEN), { cruza, texto: tras.slice(0, 200) });
      if (cruza) await comprobarBloqueo(page, tag, 'k_h cambiado con la búsqueda que cruza el muro', { vigencia: CAMBIO, metodos: 2, captura: `rigido-editado-${clave}` }); // con la búsqueda no circular activa, Spencer y M-P
      await shot('rigido-protegido');
    } catch (e) {
      check(`${tag}: el flujo A termina sin excepción`, false, { error: String(e?.message ?? e).split('\n')[0] });
      await shot('excepcion-a').catch(() => {});
    } finally {
      await ctx.close();
    }
  }

  // B. Borrador: el origen vuelve con «Recuperar el borrador»; un origen descartado sigue descartado.
  {
    const { ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h });
    const shot = (n) => page.screenshot({ path: path.join(OUT, `${n}-${clave}.png`) });
    try {
      await taludDesdeMuro(page, 'fhwa_ejemplo_1');
      await cruzarElMuro(page);
      check(`${tag}: borrador: con la búsqueda que cruza el muro, calcula y bloquea`, (await calcular(page)) === 'current' && (await chipDeCabecera(page)).texto === CHIP_BLOQUEADO, {});
      await recuperarBorrador(page);
      check(`${tag}: borrador: tras recargar y «Recuperar», el rótulo sigue siendo el del talud del muro`, /^Estabilidad global de «/.test(((await page.locator('[data-testid="doc-label"]').first().textContent()) ?? '').trim()), {});
      check(`${tag}: borrador: el talud recuperado calcula`, (await calcular(page)) === 'current', {});
      await verResultados(page);
      check(`${tag}: borrador: el origen volvió con el borrador: el bloque existe y bloquea, y el chip lo dice`, (await estadoDelBloque(page)) === 'blocked' && (await chipDeCabecera(page)).texto === CHIP_BLOQUEADO, { estado: await estadoDelBloque(page) });
      await shot('borrador-recuperado');

      // Un origen descartado (se elimina una región y se deshace) sigue descartado al recuperarlo.
      await page.locator('#mode-edit').click();
      await page.locator('#ea-tab-geometry').click();
      await page.getByRole('button', { name: 'Eliminar región' }).last().click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Eliminar región', exact: true }).click();
      await page.waitForTimeout(250);
      await verResultados(page);
      check(`${tag}: borrador: al eliminar una región el bloque dice «${CAMBIO}»`, (await estadoDelBloque(page)) === 'changed', {});
      await deshacer(page);
      await page.waitForTimeout(250);
      await recuperarBorrador(page);
      check(`${tag}: borrador: el talud recuperado calcula`, (await calcular(page)) === 'current', {});
      await verResultados(page);
      const descartado = await textoDelBloque(page);
      // La búsqueda cruza el muro: con el origen descartado el bloqueo sigue y «El talud cambió…» se agrega (MB-E32.1).
      check(
        `${tag}: borrador: el origen descartado sigue descartado al recuperar el borrador («${CAMBIO}») y, como la búsqueda cruza el muro, el bloqueo sigue`,
        (await estadoDelBloque(page)) === 'blocked' && descartado.includes(CAMBIO) && descartado.includes(BLOQUEA_SIN_ORIGEN),
        { texto: descartado.slice(0, 160) },
      );
    } catch (e) {
      check(`${tag}: el flujo B termina sin excepción`, false, { error: String(e?.message ?? e).split('\n')[0] });
      await shot('excepcion-b').catch(() => {});
    } finally {
      await ctx.close();
    }
  }

  // C. Otro documento: abrir un caso publicado en la misma sesión descarta el origen.
  {
    const { ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h });
    const shot = (n) => page.screenshot({ path: path.join(OUT, `${n}-${clave}.png`) });
    try {
      await taludDesdeMuro(page, 'craig_ejemplo_6_4');
      check(`${tag}: otro documento: el talud del muro calcula y trae el bloque`, (await calcular(page)) === 'current' && (await page.locator('[data-testid="wall-review"]').count()) === 1, {});
      await archivo(page).click();
      const valor = await page.evaluate(() => [...document.querySelectorAll('select[aria-label="Abrir un caso publicado como modelo"] option')].find((o) => /\/V010\.json$/.test(o.value))?.value ?? null);
      check(`${tag}: otro documento: el caso V010 está en el selector de casos`, valor !== null, { valor });
      await page.selectOption('select[aria-label="Abrir un caso publicado como modelo"]', valor);
      const confirmar = page.getByRole('alertdialog');
      await confirmar.waitFor({ state: 'visible', timeout: 4000 }).catch(() => {});
      if ((await confirmar.count()) > 0) await confirmar.getByRole('button', { name: 'Descartar cambios', exact: true }).click();
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
      check(`${tag}: otro documento: V010 calcula`, (await calcular(page)) === 'current', {});
      await verResultados(page);
      const hay = await page.locator('[data-testid="wall-review"]').count();
      check(`${tag}: otro documento: Resultados de V010 no lleva el bloque «Revisión del muro» (ni «El talud cambió»)`, hay === 0 && !(await page.locator('main').innerText()).includes(CAMBIO), { bloques: hay });
      const informe = await seccionDelInforme(page);
      check(`${tag}: otro documento: la vista Informe de V010 no lleva la sección «Revisión del muro»`, informe === null, {});
      await shot('otro-documento');
    } catch (e) {
      check(`${tag}: el flujo C termina sin excepción`, false, { error: String(e?.message ?? e).split('\n')[0] });
      await shot('excepcion-c').catch(() => {});
    } finally {
      await ctx.close();
    }
  }

  // E. El cruce sin origen (MB-E32.1, R-2-01, R-2-05, R-2-06): k_h cambiado tras el cruce, archivo guardado y reabierto, borrador recuperado sin origen.
  {
    const { ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h });
    const shot = (n) => page.screenshot({ path: path.join(OUT, `${n}-${clave}.png`) });
    try {
      await taludDesdeMuro(page, 'fhwa_ejemplo_1');
      const sinCruzar = await guardarModelo(page, `sin-cruce-${clave}.ogs.json`); // el talud tal como lo arma el puente, con su búsqueda, que no cruza el muro
      await cruzarElMuro(page);
      check(`${tag}: sin origen: con la búsqueda que cruza el muro calcula y, con el origen vigente, bloquea`, (await calcular(page)) === 'current' && (await chipDeCabecera(page)).texto === CHIP_BLOQUEADO, {});

      // 1. Cambiar solo k_h después del cruce: el origen se descarta y el cruce sigue bloqueando.
      await page.locator('#mode-edit').click();
      await page.locator('#ea-tab-seismic').click();
      await poner(page, '/analysis/seismic/kh', '0,01');
      await verResultados(page);
      check(`${tag}: sin origen: tras cambiar solo k_h y sin recalcular, el bloque dice «${CAMBIO}»`, (await estadoDelBloque(page)) === 'changed' && (await textoDelBloque(page)).includes(CAMBIO), { estado: await estadoDelBloque(page) });
      check(`${tag}: sin origen: tras cambiar k_h y recalcular, el talud calcula`, (await calcular(page)) === 'current', {});
      await comprobarBloqueo(page, tag, 'k_h cambiado después del cruce', { vigencia: CAMBIO, pdf: PDF_EN.has(`${tema}-${vp.w}`) ? `kh-cambiado-${clave}` : null, captura: `kh-cambiado-${clave}` });
      await shot('kh-cambiado');
      const guardado = await guardarModelo(page, `cruce-kh-${clave}.ogs.json`);

      // 2. Guardar y reabrir el `.ogs.json`: no hay origen (el formato no lo guarda) y el cruce bloquea igual.
      await abrirArchivo(page, guardado);
      check(`${tag}: sin origen: el archivo reabierto calcula`, (await calcular(page)) === 'current', {});
      await comprobarBloqueo(page, tag, 'archivo guardado y reabierto', { vigencia: SIN_ORIGEN, pdf: PDF_EN.has(`${tema}-${vp.w}`) ? `reabierto-${clave}` : null, captura: `archivo-reabierto-${clave}` });
      await shot('archivo-reabierto');

      // 3. Un borrador recuperado sin origen: se edita algo del archivo reabierto (el autoguardado escribe un borrador sin origen), se recarga y se recupera.
      await page.locator('#mode-edit').click();
      await page.locator('#ea-tab-analysis').click();
      const dovelasE = await page.locator('[data-path="/analysis/slices"]').inputValue();
      await poner(page, '/analysis/slices', dovelasE === '51' ? '52' : '51');
      await recuperarBorrador(page);
      check(`${tag}: sin origen: el borrador recuperado calcula`, (await calcular(page)) === 'current', {});
      await comprobarBloqueo(page, tag, 'borrador recuperado sin origen', { vigencia: SIN_ORIGEN, captura: `borrador-sin-origen-${clave}` });
      await shot('borrador-sin-origen');

      // 4. Un talud abierto desde un archivo y sin cruce no lleva el bloque (no es un talud del muro a revisar).
      await abrirArchivo(page, sinCruzar);
      check(`${tag}: sin origen: con la búsqueda del puente (no cruza el muro) el talud calcula`, (await calcular(page)) === 'current', {});
      await verResultados(page);
      const sinCruce = { bloque: await page.locator('[data-testid="wall-review"]').count(), chip: (await chipDeCabecera(page)).texto, tabla: await tablaDeResultados(page) };
      check(
        `${tag}: sin origen: sin base en el muro no hay bloque ni «FS no válido»: es un talud como cualquiera`,
        sinCruce.bloque === 0 && sinCruce.chip !== CHIP_BLOQUEADO && sinCruce.tabla.every((f) => !f.invalido),
        sinCruce,
      );
    } catch (e) {
      check(`${tag}: el flujo E termina sin excepción`, false, { error: String(e?.message ?? e).split('\n')[0] });
      await shot('excepcion-e').catch(() => {});
    } finally {
      await ctx.close();
    }
  }

  // F. Comparaciones publicadas por identidad (MB-E32.4): FHWA con H = 9,8 m y con H = 6 m (mismo título) dice «Modelo modificado…» y no compara con 2,5.
  {
    const { ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h });
    const shot = (n) => page.screenshot({ path: path.join(OUT, `${n}-${clave}.png`) });
    try {
      const fhwa = JSON.parse(readFileSync(EJEMPLO_FHWA, 'utf8'));
      const h6 = path.join(OUT, `fhwa-h6-${clave}.ogw.json`);
      writeFileSync(h6, JSON.stringify({ ...fhwa, wall: { ...fhwa.wall, height: 6 }, anchors: { ...fhwa.anchors, rows: [{ depth: 1.5 }, { depth: 3.8 }] } }, null, 2));
      for (const variante of ['H = 9,8 m', 'H = 6 m']) {
        await abrirMuro(page);
        if (variante === 'H = 9,8 m') {
          await elegirEjemplo(page, 'fhwa_ejemplo_1');
          await page.locator('#wa-tab-muro').click();
          await page.waitForTimeout(150);
          await page.locator('#wf-wall-height').fill('9,8');
          await page.locator('#wf-wall-height').press('Tab');
          await page.waitForTimeout(200);
        } else {
          await page.setInputFiles('[data-testid="file-open"]', h6);
          await page.waitForFunction(() => /Documento abierto/.test(document.querySelector('.ua-notices')?.textContent ?? ''), null, { timeout: 8000 }).catch(() => {});
        }
        check(`${tag}: identidad: FHWA con ${variante}: el muro calcula`, (await calcular(page)) === 'current', {});
        await abrirPuente(page);
        await crear(page).click();
        const confirmar = page.getByRole('alertdialog'); // el muro editado tiene cambios sin guardar
        await confirmar.waitFor({ state: 'visible', timeout: 4000 }).catch(() => {});
        if ((await confirmar.count()) > 0) await confirmar.getByRole('button', { name: 'Descartar cambios', exact: true }).click();
        await page.waitForSelector('[data-testid="editor-app"]', { timeout: 30000 });
        await page.waitForTimeout(400);
        check(`${tag}: identidad: FHWA con ${variante}: el talud conserva el título de FHWA`, /FHWA-IF-99-015/.test(((await page.locator('[data-testid="doc-label"]').textContent()) ?? '').trim()), {});
        check(`${tag}: identidad: FHWA con ${variante}: el talud calcula`, (await calcular(page)) === 'current', {});
        await verResultados(page);
        const t = await textoDelBloque(page);
        check(
          `${tag}: identidad: FHWA con ${variante}: la línea dice «${MODIFICADO}» y no compara con 2,5 publicado`,
          t.includes(MODIFICADO) && !t.includes('2,5 publicado') && !/FHWA-IF-99-015, ej\. 1/.test(t),
          { texto: t.slice(-260) },
        );
        if (variante === 'H = 9,8 m') {
          await shot('modelo-modificado');
          if (PDF_EN.has(`${tema}-${vp.w}`)) {
            const pdf = await textoDelPdf(page, `modificado-${clave}`);
            check(`${tag}: identidad: FHWA con ${variante}: el PDF dice «${MODIFICADO}» y no compara con 2,5`, pdf.includes(MODIFICADO) && !pdf.includes('2,5 publicado'), { pdf: pdf.includes(MODIFICADO) });
          }
        }
      }
    } catch (e) {
      check(`${tag}: el flujo F termina sin excepción`, false, { error: String(e?.message ?? e).split('\n')[0] });
      await shot('excepcion-f').catch(() => {});
    } finally {
      await ctx.close();
    }
  }

  // G. El circular conserva a Bishop con otro muro (MB-E32.2): Craig 6.4, Bishop 1,526.
  {
    const { ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h });
    const shot = (n) => page.screenshot({ path: path.join(OUT, `${n}-${clave}.png`) });
    try {
      await taludDesdeMuro(page, 'craig_ejemplo_6_4');
      check(`${tag}: Craig: el talud calcula`, (await calcular(page)) === 'current', {});
      await verResultados(page);
      await page.getByRole('button', { name: BOTON_NO_CIRCULAR, exact: true }).click();
      check(`${tag}: Craig: «${BOTON_NO_CIRCULAR}» recalcula`, (await esperar(page)) === 'current', {});
      await verResultados(page);
      const t = await textoDelBloque(page);
      const circ = /Circular (\d,\d{3}) \(Bishop simplificado\)/.exec(t);
      const min = /FS mínimo de las dos búsquedas: (\d,\d{3}) \(([^,]+), superficie (no circular|circular)\)/.exec(t);
      const fsC = circ ? Number(circ[1].replace(',', '.')) : NaN;
      check(`${tag}: Craig: el mínimo circular conserva a Bishop (${CASOS.craig_ejemplo_6_4.fs[0]} ±1 %), con su método`, Math.abs(fsC - CASOS.craig_ejemplo_6_4.fs[0]) / CASOS.craig_ejemplo_6_4.fs[0] <= 0.01, { circular: circ?.[0] ?? null, minimo: min?.[0] ?? null });
      check(`${tag}: Craig: la línea fija sale si y solo si el mínimo es no circular`, t.includes(LINEA_FIJA) === (min?.[3] === 'no circular'), { minimo: min?.[0] ?? null, linea: t.includes(LINEA_FIJA) });
      await shot('craig-no-circular');
    } catch (e) {
      check(`${tag}: el flujo G termina sin excepción`, false, { error: String(e?.message ?? e).split('\n')[0] });
      await shot('excepcion-g').catch(() => {});
    } finally {
      await ctx.close();
    }
  }

  // H. Vigencia de la comparación publicada (MB-E33.4, R-W-03): el canónico compara; cambiar solo el título sigue comparando; φ′ del suelo retenido de
  // 33° a 25° (el origen sigue vigente) dice «Modelo modificado…» en el bloque, el Informe y el PDF; al volver a 33° compara otra vez.
  {
    const { ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h });
    const shot = (n) => page.screenshot({ path: path.join(OUT, `${n}-${clave}.png`) });
    const compara = (t) => /FHWA-IF-99-015, ej\. 1: el motor da \d,\d{3} frente a 2,5 publicado/.test(t) && !t.includes(MODIFICADO);
    try {
      await taludDesdeMuro(page, 'fhwa_ejemplo_1');
      check(`${tag}: vigencia: el talud del FHWA canónico calcula`, (await calcular(page)) === 'current', {});
      await verResultados(page);
      const t0 = await textoDelBloque(page);
      check(`${tag}: vigencia: el canónico compara con 2,5 publicado`, compara(t0), { texto: t0.slice(-260) });

      // Solo el título (con la marca de FHWA): sigue comparando.
      await page.locator('#mode-edit').click();
      await page.locator('#ea-tab-project').click();
      await poner(page, '/meta/title', 'Estabilidad global de «FHWA-IF-99-015, copia de trabajo»');
      check(`${tag}: vigencia: con otro título el talud calcula`, (await calcular(page)) === 'current', {});
      await verResultados(page);
      const t1 = await textoDelBloque(page);
      check(`${tag}: vigencia: cambiar solo el título sigue comparando con 2,5 publicado`, compara(t1) && (await estadoDelBloque(page)) !== 'changed', { estado: await estadoDelBloque(page), texto: t1.slice(-200) });

      // φ′ del suelo retenido: 33° → 25°.
      await page.locator('#mode-edit').click();
      await page.locator('#ea-tab-materials').click();
      const phi = await page.locator('[data-path="/materials/0/friction_angle"]').inputValue();
      await poner(page, '/materials/0/friction_angle', '25');
      check(`${tag}: vigencia: con φ′ del suelo retenido en 25° (era ${phi}) el talud calcula`, (await calcular(page)) === 'current', { phi });
      await verResultados(page);
      const t2 = await textoDelBloque(page);
      check(
        `${tag}: vigencia: con φ′ del retenido en 25° el bloque dice «${MODIFICADO}», sin la cifra publicada ni el porcentaje, y la revisión del muro sigue vigente`,
        t2.includes(MODIFICADO) && !t2.includes('2,5 publicado') && !/ej\. 1: el motor da/.test(t2) && (await estadoDelBloque(page)) !== 'changed' && !t2.includes(CAMBIO),
        { estado: await estadoDelBloque(page), texto: t2.slice(-240) },
      );
      const informe = await seccionDelInforme(page);
      check(`${tag}: vigencia: la vista Informe dice «${MODIFICADO}» y no compara con 2,5`, informe !== null && informe.texto.includes(MODIFICADO) && !informe.texto.includes('2,5 publicado'), { texto: informe?.texto.slice(-200) ?? null });
      if (PDF_EN.has(`${tema}-${vp.w}`)) {
        const pdf = await textoDelPdf(page, `vigencia-modificado-${clave}`);
        check(`${tag}: vigencia: el PDF dice «${MODIFICADO}» y no compara con 2,5 publicado`, pdf.includes(MODIFICADO) && !pdf.includes('2,5 publicado'), { modificado: pdf.includes(MODIFICADO) });
      }
      await verResultados(page);
      await shot('vigencia-modificado');

      // Vuelve a 33°: las entradas son otra vez las del puente y la comparación vuelve.
      await page.locator('#mode-edit').click();
      await page.locator('#ea-tab-materials').click();
      await poner(page, '/materials/0/friction_angle', phi);
      check(`${tag}: vigencia: con φ′ otra vez en ${phi}° el talud calcula`, (await calcular(page)) === 'current', {});
      await verResultados(page);
      const t3 = await textoDelBloque(page);
      check(`${tag}: vigencia: con las entradas del puente otra vez, la comparación vuelve`, compara(t3), { texto: t3.slice(-200) });
    } catch (e) {
      check(`${tag}: el flujo H termina sin excepción`, false, { error: String(e?.message ?? e).split('\n')[0] });
      await shot('excepcion-h').catch(() => {});
    } finally {
      await ctx.close();
    }
  }

  // J. Mínimo circular tras editar (MB-E33.5, R-W-05): FHWA con H = 9,7 m, la búsqueda adicional y luego 20 dovelas: sin el resultado circular de antes,
  // el texto nombra los métodos de la corrida vigente y no dice «el mínimo de las dos búsquedas».
  {
    const { ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h });
    const shot = (n) => page.screenshot({ path: path.join(OUT, `${n}-${clave}.png`) });
    try {
      await abrirMuro(page);
      await elegirEjemplo(page, 'fhwa_ejemplo_1');
      await page.locator('#wa-tab-muro').click();
      await page.waitForTimeout(150);
      await page.locator('#wf-wall-height').fill('9,7');
      await page.locator('#wf-wall-height').press('Tab');
      await page.waitForTimeout(200);
      check(`${tag}: mínimo circular: FHWA con H = 9,7 m: el muro calcula`, (await calcular(page)) === 'current', {});
      await abrirPuente(page);
      await crear(page).click();
      const confirmar = page.getByRole('alertdialog');
      await confirmar.waitFor({ state: 'visible', timeout: 4000 }).catch(() => {});
      if ((await confirmar.count()) > 0) await confirmar.getByRole('button', { name: 'Descartar cambios', exact: true }).click();
      await page.waitForSelector('[data-testid="editor-app"]', { timeout: 30000 });
      await page.waitForTimeout(400);
      check(`${tag}: mínimo circular: el talud calcula`, (await calcular(page)) === 'current', {});
      await verResultados(page);
      await page.getByRole('button', { name: BOTON_NO_CIRCULAR, exact: true }).click();
      check(`${tag}: mínimo circular: «${BOTON_NO_CIRCULAR}» recalcula`, (await esperar(page)) === 'current', {});
      await verResultados(page);
      const nc = await textoDelBloque(page);
      const circ = /Circular (\d,\d{3}) \(Bishop simplificado\)/.exec(nc);
      check(`${tag}: mínimo circular: justo después del botón el texto conserva a Bishop y dice «de las dos búsquedas»`, !!circ && nc.includes('FS mínimo de las dos búsquedas') && !nc.includes('Bishop no se calculó'), { circular: circ?.[0] ?? null });
      const fsBishop = circ ? Number(circ[1].replace(',', '.')) : NaN;

      await page.locator('#mode-edit').click();
      await page.locator('#ea-tab-analysis').click();
      await poner(page, '/analysis/slices', '20');
      check(`${tag}: mínimo circular: con 20 dovelas recalcula`, (await calcular(page)) === 'current', {});
      await verResultados(page);
      const t20 = await textoDelBloque(page);
      const sem = /Circular (\d,\d{3}) \((Spencer|Morgenstern-Price); Bishop no se calculó en esta corrida\)/.exec(t20);
      check(
        `${tag}: mínimo circular: con 20 dovelas el texto dice «FS mínimo de esta corrida», nombra el método del circular y que Bishop no se calculó, y no dice «de las dos búsquedas»`,
        t20.includes('FS mínimo de esta corrida') && !!sem && !t20.includes('de las dos búsquedas') && !t20.includes('Bishop simplificado'),
        { texto: t20.slice(-420) },
      );
      const informe = await seccionDelInforme(page);
      check(`${tag}: mínimo circular: la vista Informe dice lo mismo (el método y «Bishop no se calculó en esta corrida»)`, informe !== null && informe.texto.includes('Bishop no se calculó en esta corrida') && !informe.texto.includes('de las dos búsquedas'), { texto: informe?.texto.slice(-300) ?? null });
      if (PDF_EN.has(`${tema}-${vp.w}`)) {
        const pdf = await textoDelPdf(page, `minimo-circular-${clave}`);
        check(`${tag}: mínimo circular: el PDF dice «Bishop no se calculó en esta corrida» y no «de las dos búsquedas»`, pdf.includes('Bishop no se calculó en esta corrida') && !pdf.includes('de las dos búsquedas'), {});
      }
      await verResultados(page);
      await shot('minimo-circular-20');
      check(`${tag}: mínimo circular: el circular de Bishop de antes (${fsBishop}) no se atribuye a esta corrida`, Number.isFinite(fsBishop) && !t20.includes(`Circular ${circ?.[1]} (`), { bishop: fsBishop });
    } catch (e) {
      check(`${tag}: el flujo J termina sin excepción`, false, { error: String(e?.message ?? e).split('\n')[0] });
      await shot('excepcion-j').catch(() => {});
    } finally {
      await ctx.close();
    }
  }

  // I. Textos del puente muro → talud (MB-E33.6): sin «conservador» ni «lado seguro» en las pilas del berlinés (diálogo), la fila «Extensión del modelo» con
  // 3H/2H (FHWA, bp_deep2, S2) o 3(H + D)/2(H + D) (tablestaca m8_sheet_d1_5), y «Solo vertical» con «en el talud» en el selector de k_h (S2).
  {
    const { ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h });
    const shot = (n) => page.screenshot({ path: path.join(OUT, `${n}-${clave}.png`) });
    const PILAS = 'Las pilas bajo el fondo no se modelan (no se cuenta su resistencia): esto no valida el FS ni reemplaza revisar el empotramiento y los mecanismos bajo el fondo.';
    const casos = [
      { nombre: 'FHWA', ejemplo: 'fhwa_ejemplo_1', pilas: true, ext: 'H' },
      { nombre: 'bp_deep2', archivo: BP_DEEP2, pilas: true, ext: 'H' },
      { nombre: 'S2', ejemplo: 'sintetico_s2_muro', pilas: false, ext: 'H' },
      { nombre: 'm8_sheet_d1_5', archivo: M8_SHEET, pilas: false, ext: 'HD' },
    ];
    try {
      for (const c of casos) {
        await abrirMuro(page);
        if (c.ejemplo) await elegirEjemplo(page, c.ejemplo);
        else {
          await page.setInputFiles('[data-testid="file-open"]', c.archivo);
          await page.waitForFunction(() => /Documento abierto/.test(document.querySelector('.ua-notices')?.textContent ?? ''), null, { timeout: 8000 }).catch(() => {});
        }
        check(`${tag}: textos: ${c.nombre}: el muro calcula`, (await calcular(page)) === 'current', {});
        await abrirPuente(page);
        const f = await filas(page);
        const todo = ((await dialogo(page).innerText()) ?? '').replace(/\s+/g, ' ');
        const ext = f.find((x) => x.id === 'extent');
        const extOk = c.ext === 'H' ? /hasta el mayor de 3H,/.test(ext?.texto ?? '') && /hasta el mayor de 2H y 10 m/.test(ext?.texto ?? '') && !/\(H \+ D\)/.test(ext?.texto ?? '') : /hasta el mayor de 3\(H \+ D\),/.test(ext?.texto ?? '') && /hasta el mayor de 2\(H \+ D\) y 10 m/.test(ext?.texto ?? '') && /D es el empotramiento bajo el fondo/.test(ext?.texto ?? '');
        check(`${tag}: textos: ${c.nombre}: la fila «Extensión del modelo» dice ${c.ext === 'H' ? '3H y 2H' : '3(H + D) y 2(H + D)'}`, extOk, { fila: ext?.texto.slice(0, 280) ?? null });
        if (c.pilas) {
          const piles = f.find((x) => x.id === 'piles');
          const body = f.find((x) => x.id === 'body');
          check(`${tag}: textos: ${c.nombre}: el diálogo no dice «conservador» ni «lado seguro» y las filas de las pilas traen el texto de MB-E32.12`, !PROHIBIDO.test(todo) && !!piles && !!body && piles.texto.includes(PILAS) && body.texto.includes(PILAS), { piles: piles?.texto.slice(0, 160) ?? null });
        }
        if (c.nombre === 'S2') {
          const opciones = await dialogo(page).locator('[data-testid="bridge-kh"] option').allTextContents();
          const vertical = opciones.find((o) => o.startsWith('Solo vertical'));
          check(`${tag}: textos: S2: el selector de k_h dice «Solo vertical (kh = 0, kv = −0,050, en el talud)»`, vertical === 'Solo vertical (kh = 0, kv = −0,050, en el talud)', { opciones: opciones.slice(0, 3) });
        }
        if (c.nombre === 'bp_deep2') await shot('textos-bp-deep2');
        await dialogo(page).getByRole('button', { name: 'Cancelar', exact: true }).click();
        await page.waitForTimeout(150);
      }
    } catch (e) {
      check(`${tag}: el flujo I termina sin excepción`, false, { error: String(e?.message ?? e).split('\n')[0] });
      await shot('excepcion-i').catch(() => {});
    } finally {
      await ctx.close();
    }
  }

  // K. HUD compacto del voladizo con el caso del mínimo (MB-E33.7, R-C-05): el chip es el mínimo de otro caso que el deslizamiento con pasivo (Rankine sin
  // pasivo o volcamiento de Rankine frente a Coulomb con pasivo): el rótulo del HUD compacto y la figura por omisión son los de Rankine.
  {
    const { ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h });
    const shot = (n) => page.screenshot({ path: path.join(OUT, `${n}-${clave}.png`) });
    const casos = [
      { nombre: 'nopass_rankine_vs_slide_coulomb', archivo: NOPASS, chip: /^Calculado · FS mín\. 1,361 · deslizamiento sin pasivo$/, compacto: 'FS mín. 1,361 sin pasivo · FS desliz. 1,395 · volc. 3,362 · Rankine', linea: 'Caso: Rankine · es el FS mínimo del muro, el del chip' },
      { nombre: 'overt_rankine_vs_slide_coulomb', archivo: OVERT, chip: /^Calculado · FS mín\. 0,947 · volcamiento$/, compacto: 'FS desliz. 1,044 · volc. 0,947 · Rankine', linea: 'Caso: Rankine' },
    ];
    try {
      for (const c of casos) {
        await abrirMuro(page);
        // El nombre del archivo abierto se ve en pantalla: con guiones, no «_» (el barrido de «_» visibles lo cuenta).
        await page.setInputFiles('[data-testid="file-open"]', { name: `${c.nombre.replace(/_/g, '-')}.ogw.json`, mimeType: 'application/json', buffer: readFileSync(c.archivo) });
        await page.waitForFunction(() => /Documento abierto/.test(document.querySelector('.ua-notices')?.textContent ?? ''), null, { timeout: 8000 }).catch(() => {});
        check(`${tag}: HUD: ${c.nombre}: el muro calcula`, (await calcular(page)) === 'current', {});
        await page.waitForTimeout(400);
        const chip = await chipDeCabecera(page);
        check(`${tag}: HUD: ${c.nombre}: el chip dice el mínimo global (${c.compacto.split(' · ')[0]})`, c.chip.test(chip.texto ?? ''), chip);
        const hud = await page.evaluate(() => {
          const h = document.querySelector('[data-testid="result-summary"]');
          return { compacto: h?.getAttribute('data-compact') === 'true', texto: (h?.textContent ?? '').replace(/\s+/g, ' ').trim() };
        });
        if (hud.compacto) {
          check(`${tag}: HUD: ${c.nombre}: la línea compacta rotula el caso del mínimo (Rankine), no el del deslizamiento con pasivo (Coulomb)`, hud.texto.startsWith(c.compacto) && !hud.texto.split('Resultado ·')[0].includes('Coulomb'), { texto: hud.texto.slice(0, 120) });
        } else {
          check(`${tag}: HUD: ${c.nombre}: las líneas del HUD dicen el caso del mínimo («${c.linea}») y el del deslizamiento con pasivo (Coulomb) en su línea`, hud.texto.includes(c.linea) && hud.texto.includes('Caso: Coulomb, estados correspondientes'), { texto: hud.texto.slice(0, 240) });
        }
        const figura = await page.evaluate(() => [...document.querySelectorAll('svg[aria-label^="Muro en voladizo"]')].map((s) => /Caso ([^.]+)\./.exec(s.getAttribute('aria-label'))?.[1] ?? null));
        check(`${tag}: HUD: ${c.nombre}: la figura por omisión dibuja el caso Rankine, no Coulomb`, figura.length >= 1 && figura.every((x) => x === 'Rankine'), { figura });
        await shot(`hud-${c.nombre}`);
        const v = await axeSerious(page);
        check(`${tag}: HUD: ${c.nombre}: axe sin violaciones serias ni críticas`, v.length === 0, { violaciones: v });
        check(`${tag}: HUD: ${c.nombre}: ningún «_» visible`, (await guionesBajos(page)).length === 0, { hits: await guionesBajos(page) });
      }
    } catch (e) {
      check(`${tag}: el flujo K termina sin excepción`, false, { error: String(e?.message ?? e).split('\n')[0] });
      await shot('excepcion-k').catch(() => {});
    } finally {
      await ctx.close();
    }
  }

  // D. Muro no factible: el ítem del menú se deshabilita (MB-E31.8).
  {
    const { ctx, page } = await open(browser, { theme: tema, w: vp.w, h: vp.h });
    const shot = (n) => page.screenshot({ path: path.join(OUT, `${n}-${clave}.png`) });
    try {
      await abrirMuro(page);
      await elegirEjemplo(page, 'fhwa_ejemplo_1');
      await page.locator('#wa-tab-muro').click();
      await page.waitForTimeout(150);
      const altura = page.locator('#wf-wall-height');
      await altura.fill('13');
      await altura.press('Tab');
      await page.waitForTimeout(200);
      check(`${tag}: no factible: con H = 13 m el muro calcula`, (await calcular(page)) === 'current', {});
      const chipN = await chipDeCabecera(page);
      check(`${tag}: no factible: el chip dice «Calculado · no factible»`, chipN.texto === 'Calculado · no factible', chipN);
      const sinPuente = await estadoDelItem(page);
      check(`${tag}: no factible: «${ITEM}» está deshabilitado, con el title «${NO_FACTIBLE}»`, sinPuente.deshabilitado && sinPuente.title === NO_FACTIBLE, sinPuente);
      await archivo(page).click(); // la captura con el menú abierto: el ítem se ve deshabilitado
      await page.waitForTimeout(150);
      await shot('no-factible');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(100);
      await altura.fill('10');
      await altura.press('Tab');
      await page.waitForTimeout(200);
      check(`${tag}: no factible: con H = 10 m (el ejemplo) vuelve a calcular y el ítem se habilita`, (await calcular(page)) === 'current' && !(await estadoDelItem(page)).deshabilitado, {});
    } catch (e) {
      check(`${tag}: el flujo D termina sin excepción`, false, { error: String(e?.message ?? e).split('\n')[0] });
      await shot('excepcion-d').catch(() => {});
    } finally {
      await ctx.close();
    }
  }
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
try {
  for (const tema of TEMAS) {
    for (const vp of ANCHOS) {
      if (SOLO !== null && !SOLO.has(`${tema}-${vp.w}`)) continue;
      await recorrido(browser, tema, vp);
      if (FLUJOS_EN.has(`${tema}-${vp.w}`)) await flujosDeEstado(browser, tema, vp);
    }
  }
} finally {
  await browser.close();
}

check('sin errores de consola ni de página', errors.length === 0, { errores: [...new Set(errors)].slice(0, 8) });
writeFileSync(path.join(OUT, 'estabilidad_global.json'), JSON.stringify({ results, failed }, null, 2));
console.log(`RESUMEN OK=${results.length - failed} FAIL=${failed}`);
process.exit(failed === 0 ? 0 : 1);
