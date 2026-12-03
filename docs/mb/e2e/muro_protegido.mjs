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
//      quita el muro (sin bloqueo), deshacer lo devuelve y guardar/reabrir lo conservan. Desde MB-E35 el talud del puente trae `role: "rigid_wall"`: su tarjeta dice que es el muro
//      rígido y que lo crea el diseño de muros (`PROTEGIDO_ROL`), y el mismo guardado sin el rol (versión 0.3 o 0.4) es el fixture heredado: bloquea y su tarjeta es la de MB-E33.9.
//
//   P. la protección no se pierde por ninguna acción del editor (MB-E33.10, P3-V; hallazgos R-P-01 a R-P-07 de la revisión RMF, lente P). Con las rutas
//      del revisor, en cada una el bloqueo sigue en chip, HUD, tabla, Informe y, en dos recorridos, PDF y CSV, y coincide con el motor (`ogs analyze`
//      sobre el archivo guardado: hay bases en el material del muro si y solo si el chip bloquea):
//      - R-P-01 desde FHWA con origen vivo (Convertir a imperial, Dividir región del muro, reasignar una mitad, volver a SI) y en el modelo P1 en los
//        dos órdenes (imperial → dividir; dividir → imperial); «Dividir región» ya no copia el material protegido: las dos partes lo conservan y el
//        anuncio lo dice;
//      - R-P-02 con P2 (muro por propiedades): un clic en «Convertir los valores» a imperial y la vuelta a SI no quitan la protección;
//      - R-P-03 con P3 (muro por id y nombre) en SI puro: dividir la región no crea un material sin protección;
//      - R-P-04 con P4 (roca imperial con c′ = 5000 psf y φ′ = 45°, sin muro): editable, sin bloqueo y con su FS;
//      - R-P-05 con P6 (residual y anisotropía): la tarjeta protegida los muestra, de solo lectura, y pasa axe;
//      - R-P-07 y MB-E33.11.b/d: «Solo cambiar la etiqueta» queda deshabilitada con el muro en el modelo, sea por propiedades (P1 y P2) o por id y nombre
//        (P1 y P3, el del puente): cambiaría su resistencia sin convertirla (con su explicación, axe en el diálogo, y el resto del diálogo sigue:
//        «Convertir los valores» recomendada y con el foco); con un suelo propio con el id reservado sigue habilitada;
//      - «Nuevo material» con c′ = 5000 y φ′ = 45° se rechaza con el texto del contrato (el formulario sigue abierto) y editar un suelo a 5000/45 vuelve
//        la tarjeta a su valor; con otros valores el material entra;
//      - lo que sigue permitido: reasignar la región del muro con su anuncio, deshacer y rehacer.
//
// Chrome headless con playwright-core (la carpeta OGS_Q lo tiene instalado, con axe-core).
// Uso: OGS_URL=http://127.0.0.1:5271/ OGS_Q=<carpeta con playwright-core y axe-core> node docs/mb/e2e/muro_protegido.mjs
// Variables: OGS_SOLO (recorridos tema-ancho que se corren, p. ej. `dark-1440,light-390`; por omisión los cuatro), OGS_GRUPOS (los grupos que se
// corren: `a,suelo,b,p`; por omisión todos), OGS_RUTAS (una expresión regular sobre el rótulo de las rutas del grupo p que se corren), OGS_URL (por omisión http://127.0.0.1:5195/), OGS_Q (por omisión $TMPDIR/mb-e2e/Q), OGS_BIN (la CLI
// `ogs`, por omisión target/release/ogs del repositorio; sin ella se omite la comprobación contra el motor), OGS_CHROME, OUT (por omisión
// $TMPDIR/muro_protegido; escribe `muro_protegido.json` y las capturas). Salida: una línea OK/FAIL por comprobación y un RESUMEN. Código 0 si no hay FAIL.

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
const OUT = process.env.OUT ?? path.join(TMP, 'muro_protegido');
const CHROME = process.env.OGS_CHROME ?? '/usr/bin/google-chrome-stable';
const OGS_BIN = process.env.OGS_BIN ?? fileURLToPath(new URL('../../../target/release/ogs', import.meta.url));
const GRUPOS = new Set((process.env.OGS_GRUPOS ?? 'a,suelo,b,p').split(','));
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
// MB-E35.3: el talud que crea el puente trae el rol `rigid_wall` en el muro y su tarjeta dice que es el muro rígido y que lo crea el diseño de muros; la de arriba es la del criterio heredado
// (un archivo sin rol: el modelo del revisor, P1 a P6 y el guardado del puente sin su rol).
const PROTEGIDO_ROL =
  'Este material es el muro rígido: lo crea el diseño de muros y no se edita aquí. Para cambiar el muro, edítelo en el diseño de muros y vuelva a crear el talud.';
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

const RESERVADO =
  'c′ = 5000 kPa con φ′ = 45° (o el id «muro-rigido» con el nombre «Muro (región rígida)») está reservado al muro que crea el puente; use otro valor.';
// MB-E33.11.b: «Solo cambiar la etiqueta» la decide el invariante (`unitsLabelRefusal`) y su texto dice qué hacer (con un sistema conocido, este).
const ETIQUETA_CON_MURO = 'Cambiaría la resistencia del muro del puente sin convertirla: use «Convertir los valores».';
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

// Los modelos del revisor de la RMF, lente P (`generar_modelos_p.py`): P1 (corte de H = 6,5 m con muro de 0,6 m y polilínea fija que lo cruza a ~1 m), P2 (el
// muro solo por propiedades), P3 (solo por id y nombre, con otras propiedades), P4 (roca imperial con c′ = 5000 psf y φ′ = 45°, sin muro) y P6 (P1 con residual y
// anisotropía v0.8 en el muro).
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
const MODELO_P3 = copia(MODELO_P1);
MODELO_P3.meta = { id: 'muro-propio-p3', title: 'Corte propio P3 (muro por criterio b: id y nombre)' };
MODELO_P3.materials[2].cohesion = 3500;
MODELO_P3.materials[2].friction_angle = 40;
const MODELO_P4 = {
  format: 'opengeoslide',
  version: '0.4',
  meta: { id: 'roca-imperial-p4', title: 'Talud en roca meteorizada (imperial, c = 5000 psf, phi = 45)' },
  units: 'imperial',
  materials: [{ id: 'roca-caliza', name: 'Caliza meteorizada', model: 'mohr_coulomb', unit_weight: 135, cohesion: 5000, friction_angle: 45 }],
  regions: [{ material: 'roca-caliza', polygon: [[0, 0], [100, 0], [100, 20], [60, 20], [40, 50], [0, 50]] }],
  slope: { direction: 'left_to_right' },
  analysis: {
    methods: ['bishop', 'spencer', 'morgenstern_price'],
    slices: 40,
    search: { type: 'circular_entry_exit', entry: [10, 38], exit: [60, 85], n_entry: 8, n_exit: 8, n_radius: 6, min_width: 5 },
  },
};
const MODELO_P5 = copia(MODELO_P1);
MODELO_P5.meta = { id: 'suelo-reservado-p5', title: 'Suelo propio con id reservado muro-rigido' };
MODELO_P5.materials[2] = { id: 'muro-rigido', name: 'Grava natural compacta', model: 'mohr_coulomb', unit_weight: 19.5, cohesion: 3, friction_angle: 34 };
const MODELO_P6 = copia(MODELO_P1);
MODELO_P6.version = '0.8';
MODELO_P6.meta = { id: 'muro-v08-p6', title: 'Muro protegido con modificadores v0.8' };
MODELO_P6.materials[2].residual = { cohesion: 1000, friction_angle: 35 };
MODELO_P6.materials[2].anisotropy = [[-45, 1], [0, 0.8], [45, 1]];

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
async function tarjetaProtegida(page, textoEsperado = PROTEGIDO) {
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
  }, textoEsperado);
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
async function comprobarPanel(page, tag, captura, textoEsperado = PROTEGIDO) {
  await verMateriales(page);
  const card = await tarjetaProtegida(page, textoEsperado);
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
  const despues = await tarjetaProtegida(page, textoEsperado);
  check(`${tag}: panel: escribir otro nombre y φ′ = 42° en los campos no cambia los valores`, campoDe(despues, 'name')?.valor === NOMBRE_MURO && campoDe(despues, 'friction_angle')?.valor === '45', { nombre: campoDe(despues, 'name')?.valor, phi: campoDe(despues, 'friction_angle')?.valor });
  const violaciones = await axeSerious(page);
  check(`${tag}: panel: axe sin violaciones serias ni críticas`, violaciones.length === 0, { violaciones });
  check(`${tag}: panel: ningún texto visible con «_» fuera de code, pre y textarea`, (await guionesBajos(page)).length === 0, { hits: (await guionesBajos(page)).slice(0, 4) });
  await page.locator('fieldset[data-protected="true"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, `${captura}.png`) });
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
    await verMateriales(page);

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
    await comprobarPanel(page, tag, `b-panel-${clave}`, PROTEGIDO_ROL); // MB-E35.4: el talud del puente trae el rol: su tarjeta es la del rol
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
    const reabierta = await tarjetaProtegida(page, PROTEGIDO_ROL);
    check(`${tag}: reabierto, la tarjeta del muro sigue de solo lectura con el texto`, reabierta !== null && reabierta.textoVisible && reabierta.campos.every((c) => c.readOnly), {});
    // MB-E35: lo que dependía del criterio heredado en el documento del puente pasa a su fixture heredado (T2): el mismo guardado sin el rol sigue bloqueando y su tarjeta es la de
    // MB-E33.9; con el rol (arriba) la tarjeta es la del rol.
    const heredadoDoc = JSON.parse(readFileSync(guardado, 'utf8'));
    for (const m of heredadoDoc.materials) delete m.role;
    heredadoDoc.version = heredadoDoc.reinforcements?.length ? '0.4' : '0.3';
    const heredado = path.join(OUT, `b-heredado-${clave}.ogs.json`);
    writeFileSync(heredado, `${JSON.stringify(heredadoDoc, null, 2)}\n`);
    await abrirArchivo(page, heredado);
    check(`${tag}: el guardado sin rol (heredado) calcula y bloquea por el criterio heredado`, (await calcular(page)) === 'current' && (await chipDeCabecera(page)).texto === CHIP_BLOQUEADO, await chipDeCabecera(page));
    await comprobarPanel(page, `${tag} sin rol`, `b-panel-heredado-${clave}`);
    await abrirArchivo(page, guardado); // vuelve al guardado con rol para la reasignación de abajo
    check(`${tag}: el guardado con rol vuelve a calcular y a bloquear`, (await calcular(page)) === 'current' && (await chipDeCabecera(page)).texto === CHIP_BLOQUEADO, await chipDeCabecera(page));
    await verMateriales(page);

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

// ───────────────────────── Grupo P: la protección no se pierde por ninguna acción (MB-E33.10) ─────────────────────────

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
async function dividirRegionDelMuro(page) {
  await page.locator('#mode-edit').click();
  await page.locator('#ea-tab-geometry').click();
  await page.waitForTimeout(300);
  const indice = await page.evaluate(() => [...document.querySelectorAll('select[data-path^="/regions/"][data-path$="/material"]')].findIndex((sel) => sel.value === 'muro-rigido'));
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
async function coherenteConElMotor(page, tag, rotulo, nombre) {
  const chip = await chipDeCabecera(page);
  const ruta = await guardarModelo(page, `${nombre}.ogs.json`);
  if (!existsSync(OGS_BIN)) {
    console.log(`INFO ${tag}: ${rotulo}: sin la CLI (${OGS_BIN}) no se compara con el motor`);
    return null;
  }
  const doc = JSON.parse(readFileSync(ruta, 'utf8'));
  const motor = JSON.parse(execFileSync(OGS_BIN, ['analyze', ruta], { encoding: 'utf8', timeout: 120000, maxBuffer: 64 * 1024 * 1024 }));
  const rigidos = new Set(doc.materials.flatMap((m, i) => (esMuro(m, doc.units, doc.materials) ? [i] : [])));
  const bases = motor.results.map((r) => (r.slices ?? []).filter((x) => rigidos.has(x.material)).length);
  const enMuro = bases.some((n) => n > 0);
  const bloquea = chip.texto === CHIP_BLOQUEADO;
  check(`${tag}: ${rotulo}: el motor da ${enMuro ? 'bases en el material del muro y el chip bloquea' : 'ninguna base en el material del muro y el chip no bloquea'}`, bloquea === enMuro, { chip: chip.texto, basesPorMetodo: bases, fs: motor.results.map((r) => r.fos) });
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

/** P2 (R-P-02): el muro solo por propiedades; un clic en «Convertir los valores» a imperial y la vuelta a SI no le quitan la protección. */
async function rutaP2(page, tag, clave, conPdf) {
  await abrirModelo(page, 'muro-propio-p2.ogs.json', MODELO_P2);
  check(`${tag}: P2 calcula`, (await calcular(page)) === 'current', {});
  await comprobarBloqueo(page, tag, 'P2 en SI', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 2 });
  await exigirTarjetaProtegida(page, tag, 'P2 en SI', 'Material pantalla-hormigon');
  await convertirUnidades(page, 'imperial');
  const tarjetas = await exigirTarjetaProtegida(page, tag, 'P2 tras un clic en «Convertir los valores» a imperial (R-P-02)', 'Material pantalla-hormigon');
  check(`${tag}: P2 en imperial: la cohesión del muro se ve convertida (≈ 104 427 psf)`, Math.abs(num(tarjetas.find((t) => t.protegida)?.cohesion) - 104427.17) < 0.5, { c: tarjetas.find((t) => t.protegida)?.cohesion });
  check(`${tag}: P2 en imperial calcula`, (await calcular(page)) === 'current', {});
  await comprobarBloqueo(page, tag, 'P2 en imperial', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 2, pdf: conPdf ? `p2-imperial-${clave}` : null, csv: conPdf ? `p2-imperial-${clave}` : null });
  await coherenteConElMotor(page, tag, 'P2 en imperial', `p2-imperial-${clave}`);
  await convertirUnidades(page, 'SI');
  await exigirTarjetaProtegida(page, tag, 'P2 de vuelta en SI', 'Material pantalla-hormigon');
  check(`${tag}: P2 de vuelta en SI calcula y bloquea`, (await calcular(page)) === 'current' && (await chipDeCabecera(page)).texto === CHIP_BLOQUEADO, await chipDeCabecera(page));
}

/** P1 (R-P-01), en el orden imperial → dividir → reasignar → SI, y en el orden dividir → imperial. */
async function rutaP1(browser, tema, vp, clave, conPdf) {
  await rutaP(browser, tema, vp, 'P1 imperial → dividir región → reasignar → SI', async (page, tag) => {
    await abrirModelo(page, 'muro-propio-p1.ogs.json', MODELO_P1);
    await convertirUnidades(page, 'imperial');
    const corte = await dividirRegionDelMuro(page);
    check(`${tag}: «Dividir región» sobre el muro: el anuncio dice que las dos partes conservan el material del muro`, corte.anuncio.includes('dividida en dos') && corte.anuncio.includes(DOS_PARTES) && !corte.anuncio.includes('Material nuevo'), { anuncio: corte.anuncio });
    const regiones = await materialesDeRegiones(page);
    check(`${tag}: las dos mitades usan el material del muro (no se creó otro material): ${regiones.join(', ')}`, regiones.length === 4 && regiones.filter((m) => m === 'muro-rigido').length === 2, { regiones });
    await exigirTarjetaProtegida(page, tag, 'tras dividir', 'Material muro-rigido');
    check(`${tag}: calcula`, (await calcular(page)) === 'current', {});
    await comprobarBloqueo(page, tag, 'tras convertir a imperial y dividir (R-P-01)', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 2, pdf: conPdf ? `p1-imperial-dividido-${clave}` : null, csv: conPdf ? `p1-imperial-dividido-${clave}` : null });
    await coherenteConElMotor(page, tag, 'imperial y dividido', `p1-imperial-dividido-${clave}`);
    // Lo permitido: reasignar la mitad de arriba a un suelo (el muro sigue en la de abajo, que es donde la superficie lo cruza); el anuncio lo dice.
    const arriba = await mitadDelMuro(page, true);
    const anuncio = await asignarRegion(page, arriba, 'relleno-arena');
    check(`${tag}: reasignar la mitad de arriba anuncia que el muro sigue en el modelo`, anuncio.includes(`La región ${arriba + 1} quedó con «Relleno arenoso»`) && anuncio.includes('el muro sigue en el modelo en la región') && !anuncio.includes('ya no está'), { anuncio });
    check(`${tag}: con la mitad de arriba reasignada calcula`, (await calcular(page)) === 'current', {});
    await comprobarBloqueo(page, tag, 'con la mitad de arriba reasignada', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 2 });
    const motor = await coherenteConElMotor(page, tag, 'mitad de arriba reasignada', `p1-mitad-arriba-${clave}`);
    check(`${tag}: la superficie sigue cruzando la mitad de abajo del muro (el motor da bases en él)`, motor?.enMuro !== false, { motor });
    // Deshacer devuelve el muro entero; reasignar la mitad de abajo deja la superficie fuera del muro (FS válido) y el motor lo confirma.
    await historial(page, 'Deshacer');
    await page.waitForTimeout(300);
    const abajo = await mitadDelMuro(page, false);
    const anuncioAbajo = await asignarRegion(page, abajo, 'relleno-arena');
    check(`${tag}: reasignar la mitad de abajo anuncia dónde sigue el muro`, anuncioAbajo.includes('el muro sigue en el modelo en la región'), { anuncio: anuncioAbajo });
    check(`${tag}: con la mitad de abajo reasignada calcula`, (await calcular(page)) === 'current', {});
    await coherenteConElMotor(page, tag, 'mitad de abajo reasignada', `p1-mitad-abajo-${clave}`);
    await historial(page, 'Deshacer');
    await page.waitForTimeout(300);
    // Vuelta a SI con las dos mitades del muro: la protección y el bloqueo siguen.
    await convertirUnidades(page, 'SI');
    await exigirTarjetaProtegida(page, tag, 'de vuelta en SI', 'Material muro-rigido');
    check(`${tag}: de vuelta en SI calcula`, (await calcular(page)) === 'current', {});
    await comprobarBloqueo(page, tag, 'de vuelta en SI (R-P-01)', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 2 });
    await coherenteConElMotor(page, tag, 'de vuelta en SI', `p1-vuelta-si-${clave}`);
  });
  await rutaP(browser, tema, vp, 'P1 dividir región → imperial', async (page, tag) => {
    await abrirModelo(page, 'muro-propio-p1.ogs.json', MODELO_P1);
    const corte = await dividirRegionDelMuro(page);
    check(`${tag}: «Dividir región» en SI: las dos partes conservan el material del muro`, corte.anuncio.includes(DOS_PARTES), { anuncio: corte.anuncio });
    check(`${tag}: calcula tras dividir`, (await calcular(page)) === 'current', {});
    await comprobarBloqueo(page, tag, 'tras dividir en SI', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 2 });
    await convertirUnidades(page, 'imperial');
    await exigirTarjetaProtegida(page, tag, 'tras dividir y convertir a imperial', 'Material muro-rigido');
    check(`${tag}: calcula en imperial`, (await calcular(page)) === 'current', {});
    await comprobarBloqueo(page, tag, 'dividido y en imperial (R-P-01)', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 2 });
    await coherenteConElMotor(page, tag, 'dividido y en imperial', `p1-dividido-imperial-${clave}`);
  });
}

/** P3 (R-P-03): el muro solo por id y nombre (c′ = 3500, φ′ = 40°), en SI puro: dividir la región no crea un material sin protección. */
async function rutaP3(page, tag, clave, conPdf) {
  await abrirModelo(page, 'muro-propio-p3.ogs.json', MODELO_P3);
  check(`${tag}: P3 calcula`, (await calcular(page)) === 'current', {});
  await comprobarBloqueo(page, tag, 'P3 en SI', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 2 });
  const corte = await dividirRegionDelMuro(page);
  check(`${tag}: P3 «Dividir región» (R-P-03): el anuncio dice que las dos partes conservan el material del muro, sin material nuevo «Estrato»`, corte.anuncio.includes(DOS_PARTES) && !/Estrato \d/.test(corte.anuncio), { anuncio: corte.anuncio });
  const tarjetas = await exigirTarjetaProtegida(page, tag, 'P3 tras dividir', 'Material muro-rigido');
  check(`${tag}: P3 sin material «estrato-N»: ${tarjetas.map((t) => t.legend).join(', ')}`, tarjetas.length === 3 && !tarjetas.some((t) => /estrato-/.test(t.legend)), { tarjetas });
  check(`${tag}: P3 calcula tras dividir`, (await calcular(page)) === 'current', {});
  await comprobarBloqueo(page, tag, 'P3 dividido (R-P-03)', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: SIN_ORIGEN, metodos: 2, pdf: conPdf ? `p3-dividido-${clave}` : null, csv: conPdf ? `p3-dividido-${clave}` : null });
  await coherenteConElMotor(page, tag, 'P3 dividido', `p3-dividido-${clave}`);
}

/** P4 (R-P-04): una roca imperial con c′ = 5000 psf y φ′ = 45° no es un muro: editable, sin bloqueo y con su FS. */
async function rutaP4(page, tag, clave, conPdf) {
  await abrirModelo(page, 'roca-imperial-p4.ogs.json', MODELO_P4);
  const tarjetas = await tarjetasDeMateriales(page);
  check(`${tag}: P4: la roca imperial (c′ = 5000 psf, φ′ = 45°) no es un muro: su tarjeta es editable y sin protección`, tarjetas.length === 1 && !tarjetas[0].protegida && tarjetas[0].editable, { tarjetas });
  check(`${tag}: P4 calcula`, (await calcular(page)) === 'current', {});
  const chip = await chipDeCabecera(page);
  const hud = await hudDelLienzo(page);
  check(`${tag}: P4 (R-P-04): el chip da el FS, no bloquea y el HUD tampoco (FS ${hud?.fsMin})`, /FS mín\. \d+,\d{3}/.test(chip.texto ?? '') && !/Bloqueado/.test(chip.texto ?? '') && hud?.bloqueado !== 'true' && /^\d+,\d{3}$/.test(hud?.fsMin ?? ''), { chip: chip.texto, hud: hud?.fsMin });
  const fs = num(hud?.fsMin);
  await verResultados(page);
  const filas = await tablaDeResultados(page);
  check(`${tag}: P4: la tabla da los tres FS sin «FS no válido»`, filas.length === 3 && filas.every((f) => !f.invalido && /\d,\d{3}/.test(f.fs) && !f.fs.includes('no válido')), { filas });
  check(`${tag}: P4: el bloque «Revisión del muro» no bloquea`, (await estadoDelBloque(page)) !== 'blocked', { estado: await estadoDelBloque(page) });
  const informe = await seccionDelInforme(page);
  check(`${tag}: P4: el Informe no dice que la superficie cruza el muro`, informe === null || (informe.bloquea !== 'true' && !/cruza/.test(informe.texto)), informe ?? {});
  if (conPdf) {
    const t = await textoDelPdf(page, `p4-${clave}`);
    check(`${tag}: P4: el PDF no trae «Revisión del muro» ni «FS no válido»`, !t.includes('Bloquea') && !t.includes('FS no válido'), {});
    const csv = await textoDelCsv(page, `p4-${clave}`);
    check(`${tag}: P4: el CSV no trae la columna «fs_valido_global»`, !csv.split(/\r?\n/)[0].includes('fs_valido_global'), {});
  }
  await coherenteConElMotor(page, tag, 'P4', `p4-${clave}`);
  // Editable: c′ = 5100 psf se aplica. Convertir a SI y volver conserva la roca como suelo, con el mismo FS.
  await verMateriales(page);
  await poner(page, '/materials/0/cohesion', '5100');
  await page.waitForTimeout(300);
  check(`${tag}: P4: se puede editar c′ (5100 psf)`, (await page.locator('input[data-path="/materials/0/cohesion"]').inputValue()) === '5100', {});
  await poner(page, '/materials/0/cohesion', '5000');
  await convertirUnidades(page, 'SI');
  const enSI = await tarjetasDeMateriales(page);
  check(`${tag}: P4 en SI (≈ 239 kPa): sigue siendo un suelo editable`, !enSI[0].protegida && enSI[0].editable && Math.abs(num(enSI[0].cohesion) - 239.4) < 0.5, { enSI });
  check(`${tag}: P4 en SI calcula con el mismo FS (${fs})`, (await calcular(page)) === 'current' && Math.abs(num((await hudDelLienzo(page))?.fsMin) - fs) < 0.002, { fs, ahora: (await hudDelLienzo(page))?.fsMin });
  await convertirUnidades(page, 'imperial');
  const deVuelta = await tarjetasDeMateriales(page);
  check(`${tag}: P4 de vuelta en imperial: sigue editable y sin protección`, !deVuelta[0].protegida && deVuelta[0].editable, { deVuelta });
}

/** P6 (R-P-05): la tarjeta protegida muestra la residual y la anisotropía, de solo lectura. */
async function rutaP6(page, tag, clave) {
  await abrirModelo(page, 'muro-v08-p6.ogs.json', MODELO_P6);
  await verMateriales(page);
  const tarjeta = await page.evaluate(() => {
    const f = document.querySelector('fieldset[data-protected="true"]');
    if (!f) return null;
    const nota = f.querySelector('[data-testid="material-protected"]');
    const entradas = [...f.querySelectorAll('input')];
    const valor = (ruta) => f.querySelector(`input[data-path="${ruta}"]`)?.value ?? null;
    return {
      residual: f.querySelector('[data-testid="residual-block"]') !== null,
      anisotropia: f.querySelector('[data-testid="anisotropy-block"]') !== null,
      grafico: f.querySelector('[data-testid="anisotropy-block"] svg') !== null,
      cResidual: valor('/materials/2/residual/cohesion'),
      phiResidual: valor('/materials/2/residual/friction_angle'),
      filas: [0, 1, 2].map((i) => [valor(`/materials/2/anisotropy/${i}/0`), valor(`/materials/2/anisotropy/${i}/1`)]),
      todosDeLectura: entradas.length > 0 && entradas.every((i) => i.readOnly && i.getAttribute('aria-readonly') === 'true' && !i.disabled && (i.getAttribute('aria-describedby') ?? '').split(' ').includes(nota?.id ?? '∅')),
      sinControles: f.querySelectorAll('input[type=checkbox], select, textarea').length === 0 && [...f.querySelectorAll('button')].every((b) => /^Quitar/.test(b.textContent.trim())),
      campos: entradas.length,
    };
  });
  check(`${tag}: P6 (R-P-05): la tarjeta del muro muestra la resistencia residual (c′ 1000, φ′ 35°)`, tarjeta?.residual === true && tarjeta.cResidual === '1000' && tarjeta.phiResidual === '35', tarjeta ?? {});
  check(`${tag}: P6: la tarjeta muestra la anisotropía (tabla α–f de 3 filas y gráfico)`, tarjeta?.anisotropia === true && tarjeta.grafico === true && JSON.stringify(tarjeta.filas) === JSON.stringify([['-45', '1'], ['0', '0,8'], ['45', '1']]), { filas: tarjeta?.filas });
  check(`${tag}: P6: los ${tarjeta?.campos} campos de la tarjeta son readOnly con aria-readonly, descritos por el texto del contrato, sin casillas, listas ni botones de agregar o quitar filas`, tarjeta?.todosDeLectura === true && tarjeta.sinControles === true, tarjeta ?? {});
  // Las etiquetas «Cohesión residual c_r» y «Ángulo de fricción residual φ_r» son las del formulario de materiales del editor (M1-1), iguales en la tarjeta editable.
  const guiones = (await guionesBajos(page)).filter((t) => !/^(Cohesión residual c_r|Ángulo de fricción residual φ_r)$/.test(t));
  check(`${tag}: P6: ningún otro texto visible con «_» fuera de code, pre y textarea`, guiones.length === 0, { hits: guiones.slice(0, 4) });
  check(`${tag}: P6: axe sin violaciones serias ni críticas en el panel`, (await axeSerious(page)).length === 0, { violaciones: await axeSerious(page) });
  await page.locator('fieldset[data-protected="true"] [data-testid="anisotropy-block"]').scrollIntoViewIfNeeded();
  await captura(page, `p6-tarjeta-${clave}`);
  check(`${tag}: P6 calcula y bloquea (la superficie cruza el muro con la anisotropía)`, (await calcular(page)) === 'current' && (await chipDeCabecera(page)).texto === CHIP_BLOQUEADO, await chipDeCabecera(page));
}

/** R-P-07: «Solo cambiar la etiqueta» con el muro en el modelo; el resto del diálogo no se rompe. */
async function rutaUnidades(page, tag, clave) {
  await abrirModelo(page, 'muro-propio-p1.ogs.json', MODELO_P1);
  await abrirDialogoDeUnidades(page, 'imperial');
  const d = await page.evaluate(() => {
    const dlg = document.querySelector('[data-testid="units-dialog"]');
    const boton = (c) => dlg.querySelector(`[data-units-choice="${c}"]`);
    const descripcion = (b) => (b?.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent.trim() ?? '').join(' ');
    return {
      etiquetaDeshabilitada: boton('label')?.disabled === true,
      descripcion: descripcion(boton('label')),
      convertHabilitado: boton('convert')?.disabled === false,
      convertRecomendado: boton('convert')?.textContent.includes('(recomendado)') === true,
      cancelarHabilitado: boton('cancel')?.disabled === false,
      foco: document.activeElement?.getAttribute('data-units-choice') ?? null,
      visible: dlg.getClientRects().length > 0,
    };
  });
  check(`${tag}: units/set: «Solo cambiar la etiqueta» queda deshabilitada y el diálogo dice por qué`, d.etiquetaDeshabilitada && d.descripcion.includes(ETIQUETA_CON_MURO), d);
  check(`${tag}: el resto del diálogo no se rompe: «Convertir los valores» recomendada, habilitada y con el foco; «Cancelar» habilitada`, d.convertHabilitado && d.convertRecomendado && d.cancelarHabilitado && d.foco === 'convert' && d.visible, d);
  check(`${tag}: axe sin violaciones serias ni críticas en el diálogo de unidades`, (await axeSerious(page)).length === 0, { violaciones: await axeSerious(page) });
  check(`${tag}: ningún texto visible con «_» en el diálogo`, (await guionesBajos(page)).length === 0, { hits: (await guionesBajos(page)).slice(0, 4) });
  await captura(page, `units-dialogo-${clave}`);
  await page.locator('[data-units-choice="cancel"]').click();
  await page.waitForTimeout(300);
  check(`${tag}: «Cancelar» deja las unidades en SI`, (await page.locator('[data-path="/units"]').inputValue()) === 'SI', {});
  // El muro por propiedades (P2) y el que solo conserva el id y el nombre (P3) también la tienen deshabilitada (MB-E33.11.d: la etiqueta cambiaría su resistencia).
  for (const [nombre, modelo] of [['p2', MODELO_P2], ['p3', MODELO_P3]]) {
    await abrirModelo(page, `muro-propio-${nombre}.ogs.json`, modelo);
    await abrirDialogoDeUnidades(page, 'imperial');
    const deshabilitada = await page.evaluate(() => document.querySelector('[data-testid="units-dialog"] [data-units-choice="label"]')?.disabled === true);
    check(`${tag}: ${nombre.toUpperCase()}: «Solo cambiar la etiqueta» también queda deshabilitada (el muro cambiaría de resistencia)`, deshabilitada, {});
    await page.locator('[data-units-choice="cancel"]').click();
  }
  // Sin el muro, la etiqueta sigue pudiéndose cambiar: un suelo propio con el id reservado no es un muro.
  await abrirModelo(page, 'suelo-reservado-p5.ogs.json', MODELO_P5);
  await abrirDialogoDeUnidades(page, 'imperial');
  const libre = await page.evaluate(() => document.querySelector('[data-testid="units-dialog"] [data-units-choice="label"]')?.disabled === false);
  check(`${tag}: con un suelo propio con el id reservado (no es el muro) «Solo cambiar la etiqueta» sigue habilitada`, libre, {});
  await page.locator('[data-units-choice="cancel"]').click();
}

/** «Nuevo material» con c′ = 5000 y φ′ = 45° se rechaza (R-P-04 y la nota de diseño); con otros valores entra. */
async function rutaNuevoMaterial(page, tag, clave) {
  await abrirModelo(page, 'muro-propio-p1.ogs.json', MODELO_P1);
  const antes = (await tarjetasDeMateriales(page)).length;
  await page.getByRole('button', { name: 'Nuevo material…', exact: true }).click();
  await page.getByLabel(/^Nuevo material: Cohesión c/).fill('5000');
  await page.getByLabel(/^Nuevo material: Ángulo de fricción φ/).fill('45');
  await page.getByRole('button', { name: 'Agregar material', exact: true }).click();
  await page.waitForTimeout(250);
  const rechazo = await page.evaluate(() => ({
    mensaje: document.querySelector('[data-testid="material-reserved"]')?.textContent.trim() ?? null,
    formularioAbierto: document.querySelector('fieldset.ep-new') !== null,
    enlazado: (() => {
      const boton = [...document.querySelectorAll('fieldset.ep-new button')].find((b) => b.textContent.trim() === 'Agregar material');
      const id = boton?.getAttribute('aria-describedby');
      return id !== undefined && id !== null && document.getElementById(id)?.getAttribute('data-testid') === 'material-reserved';
    })(),
  }));
  check(`${tag}: «Nuevo material» con c′ = 5000 y φ′ = 45° se rechaza con el texto del contrato (enlazado al botón), y el formulario sigue abierto`, rechazo.mensaje === RESERVADO && rechazo.formularioAbierto && rechazo.enlazado, rechazo);
  const anuncio = await anuncioVivo(page);
  check(`${tag}: el rechazo se anuncia en la región viva`, anuncio.includes(RESERVADO), { anuncio: anuncio.slice(0, 160) });
  await page.locator('[data-testid="material-reserved"]').scrollIntoViewIfNeeded();
  check(`${tag}: axe sin violaciones serias ni críticas con el rechazo a la vista`, (await axeSerious(page)).length === 0, { violaciones: await axeSerious(page) });
  check(`${tag}: ningún texto visible con «_» con el rechazo a la vista`, (await guionesBajos(page)).length === 0, { hits: (await guionesBajos(page)).slice(0, 4) });
  await captura(page, `nuevo-material-rechazo-${clave}`);
  const aviso = await page.evaluate((t) => [...document.querySelectorAll('[data-testid="notice-list"] *, .ua-notices *, [role="region"] *')].some((e) => e.children.length === 0 && e.textContent.includes(t)), RESERVADO);
  check(`${tag}: el rechazo también se ve como aviso`, aviso || (await page.getByText(RESERVADO).count()) >= 2, {});
  await page.getByLabel(/^Nuevo material: Cohesión c/).fill('4000');
  check(`${tag}: al cambiar el valor el mensaje se quita`, (await page.locator('[data-testid="material-reserved"]').count()) === 0, {});
  await page.getByRole('button', { name: 'Agregar material', exact: true }).click();
  await page.waitForTimeout(300);
  const despues = await tarjetasDeMateriales(page);
  check(`${tag}: con c′ = 4000 el material entra (${antes} → ${despues.length} materiales), editable y sin protección`, despues.length === antes + 1 && despues.filter((t) => t.protegida).length === 1, { despues });
  // Editar un suelo a 5000/45: la primera edición (c′) entra; la segunda (φ′) vuelve a la tarjeta a su valor.
  await poner(page, '/materials/0/cohesion', '5000');
  await poner(page, '/materials/0/friction_angle', '45');
  await page.waitForTimeout(350);
  const phi = await page.locator('input[data-path="/materials/0/friction_angle"]').inputValue();
  check(`${tag}: editar un suelo a c′ = 5000 y φ′ = 45° se rechaza y la tarjeta vuelve a φ′ = ${phi} (no a 45)`, phi !== '45' && /^\d+(,\d+)?$/.test(phi), { phi });
  check(`${tag}: ese rechazo también se anuncia`, (await anuncioVivo(page)).includes(RESERVADO), {});
  await captura(page, `nuevo-material-edicion-${clave}`);
}

/** Lo que sigue permitido: reasignar la región del muro con su anuncio, deshacer y rehacer. */
async function rutaPermitido(page, tag) {
  await abrirModelo(page, 'muro-propio-p1.ogs.json', MODELO_P1);
  await calcular(page);
  const i = (await materialesDeRegiones(page)).indexOf('muro-rigido');
  const anuncio = await asignarRegion(page, i, 'relleno-arena');
  check(`${tag}: reasignar la región del muro anuncia «${REASIGNADA('Relleno arenoso')}»`, anuncio.includes(REASIGNADA('Relleno arenoso')), { anuncio });
  const aviso = await page.getByText(REASIGNADA('Relleno arenoso')).count();
  check(`${tag}: el anuncio también es un aviso visible`, aviso >= 1, { aviso });
  check(`${tag}: sin el muro calcula y no bloquea`, (await calcular(page)) === 'current' && !/Bloqueado/.test((await chipDeCabecera(page)).texto ?? ''), await chipDeCabecera(page));
  await coherenteConElMotor(page, tag, 'región del muro reasignada', 'p1-reasignada');
  await historial(page, 'Deshacer');
  await page.waitForTimeout(300);
  check(`${tag}: deshacer devuelve la región al muro`, (await materialesDeRegiones(page))[i] === 'muro-rigido', {});
  await historial(page, 'Rehacer');
  await page.waitForTimeout(300);
  check(`${tag}: rehacer la vuelve a quitar`, (await materialesDeRegiones(page))[i] === 'relleno-arena', {});
}

/** R-P-01 desde FHWA con origen vivo: la ruta del revisor, con el talud recién creado desde el muro. */
async function rutaFhwa(browser, tema, vp, clave, conPdf) {
  await rutaP(browser, tema, vp, 'FHWA con origen vivo → imperial → dividir región → reasignar → SI', async (page, tag) => {
    check(`${tag}: el muro FHWA calcula`, (await taludDesdeMuro(page, 'fhwa_ejemplo_1')) === 'current', {});
    await cruzarElMuro(page);
    check(`${tag}: con la búsqueda que cruza el muro calcula`, (await calcular(page)) === 'current', {});
    await comprobarBloqueo(page, tag, 'antes de tocar nada', { bloquea: BLOQUEA_CON_ORIGEN, metodos: 3 });
    await convertirUnidades(page, 'imperial');
    await exigirTarjetaProtegida(page, tag, 'tras convertir a imperial', 'Material muro-rigido');
    const corte = await dividirRegionDelMuro(page);
    check(`${tag}: «Dividir región» sobre el muro del talud: las dos partes conservan el material del muro`, corte.anuncio.includes('dividida en dos') && corte.anuncio.includes(DOS_PARTES), { anuncio: corte.anuncio });
    const tarjetas = await exigirTarjetaProtegida(page, tag, 'tras dividir', 'Material muro-rigido');
    check(`${tag}: sin material «estrato-N» (${tarjetas.length} materiales)`, !tarjetas.some((t) => /estrato-/.test(t.legend)), { tarjetas });
    check(`${tag}: calcula en imperial con el muro dividido`, (await calcular(page)) === 'current', {});
    await comprobarBloqueo(page, tag, 'imperial y dividido (R-P-01, origen vivo)', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: false, metodos: 3, pdf: conPdf ? `fhwa-dividido-${clave}` : null, csv: conPdf ? `fhwa-dividido-${clave}` : null });
    await coherenteConElMotor(page, tag, 'imperial y dividido', `fhwa-dividido-${clave}`);
    const arriba = await mitadDelMuro(page, true);
    await asignarRegion(page, arriba, 'suelo-retenido');
    check(`${tag}: con la mitad de arriba reasignada calcula`, (await calcular(page)) === 'current', {});
    await coherenteConElMotor(page, tag, 'mitad de arriba reasignada', `fhwa-mitad-arriba-${clave}`);
    await historial(page, 'Deshacer');
    await page.waitForTimeout(300);
    await convertirUnidades(page, 'SI');
    await exigirTarjetaProtegida(page, tag, 'de vuelta en SI', 'Material muro-rigido');
    check(`${tag}: de vuelta en SI calcula`, (await calcular(page)) === 'current', {});
    await comprobarBloqueo(page, tag, 'de vuelta en SI', { bloquea: BLOQUEA_SIN_ORIGEN, vigencia: false, metodos: 3 });
    await page.locator('#mode-edit').click();
    await page.waitForTimeout(250);
    await captura(page, `fhwa-vuelta-si-${clave}`);
  });
}

async function recorridoP(browser, tema, vp) {
  const clave = `${tema}-${vp.w}`;
  const conPdf = PDF_EN.has(clave);
  await rutaP(browser, tema, vp, 'R-P-02 · P2 (muro por propiedades)', (page, tag) => rutaP2(page, tag, clave, conPdf));
  await rutaP1(browser, tema, vp, clave, conPdf);
  await rutaP(browser, tema, vp, 'R-P-03 · P3 (muro por id y nombre)', (page, tag) => rutaP3(page, tag, clave, conPdf));
  await rutaP(browser, tema, vp, 'R-P-04 · P4 (roca imperial)', (page, tag) => rutaP4(page, tag, clave, conPdf));
  await rutaP(browser, tema, vp, 'R-P-05 · P6 (residual y anisotropía)', (page, tag) => rutaP6(page, tag, clave));
  await rutaP(browser, tema, vp, 'R-P-07 · units/set con el muro', (page, tag) => rutaUnidades(page, tag, clave));
  await rutaP(browser, tema, vp, '«Nuevo material» con 5000/45', (page, tag) => rutaNuevoMaterial(page, tag, clave));
  await rutaP(browser, tema, vp, 'lo permitido: reasignar, deshacer, rehacer', (page, tag) => rutaPermitido(page, tag));
  await rutaFhwa(browser, tema, vp, clave, conPdf);
}


const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
try {
  for (const tema of TEMAS) {
    for (const vp of ANCHOS) {
      if (SOLO !== null && !SOLO.has(`${tema}-${vp.w}`)) continue;
      if (GRUPOS.has('a')) await recorridoA(browser, tema, vp);
      if (GRUPOS.has('suelo')) await recorridoSuelo(browser, tema, vp);
      if (GRUPOS.has('b')) await recorridoB(browser, tema, vp);
      if (GRUPOS.has('p')) await recorridoP(browser, tema, vp);
    }
  }
} finally {
  await browser.close();
}

check('sin errores de consola ni de página', errors.length === 0, { errores: [...new Set(errors)].slice(0, 8) });
writeFileSync(path.join(OUT, 'muro_protegido.json'), JSON.stringify({ results, failed }, null, 2));
console.log(`RESUMEN OK=${results.length - failed} FAIL=${failed}`);
process.exit(failed === 0 ? 0 : 1);
