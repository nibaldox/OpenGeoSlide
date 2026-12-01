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
//   - con una búsqueda que obliga a cruzar el muro, el bloque dice «Bloquea» en rojo con el texto del contrato; si se cambian
//     las regiones, dice «El talud cambió…»; al deshacer, vuelve a bloquear;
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
// Variables: OGS_URL (por omisión http://127.0.0.1:5195/), OGS_Q (por omisión $TMPDIR/mb-e2e/Q), OGS_CHROME (Chrome; por
// omisión /usr/bin/google-chrome-stable), OUT (por omisión $TMPDIR/estabilidad_global; escribe `estabilidad_global.json` y las
// capturas). Salida: una línea OK/FAIL por comprobación y un RESUMEN. Código 0 si no hay FAIL.

import { createRequire } from 'node:module';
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
const CHROME = process.env.OGS_CHROME ?? '/usr/bin/google-chrome-stable';
mkdirSync(OUT, { recursive: true });

const TEMAS = ['dark', 'light'];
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
const VALIDACION = 'Representación validada contra GEO5 (talud con muro de gravedad, ±2 %). Sin validar contra FHWA-IF-99-015, ej. 1: la fuente no da método ni superficie.';

/** FS de las pruebas con el WASM (`bridge/globalStability.engine.test.ts`), que el e2e repite por la interfaz (±1 %). */
const CASOS = {
  fhwa_ejemplo_1: { nombre: 'FHWA, berlinés', fs: [2.0272, 2.0467, 2.0542], anclajes: 2 },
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
      check(`${tag}: ${nombre}: el bloque «Revisión del muro» dice a qué distancia pasa bajo el pie y no bloquea`, (await estadoDelBloque(page)) === 'under' && !!d && !/Bloquea/.test(texto), { texto: texto.slice(0, 120) });
      if (file === 'craig_ejemplo_6_4') check(`${tag}: ${nombre}: la crítica pasa bajo la losa (más de 0,5 m)`, !!d && Number(d[1].replace(',', '.')) > 0.5, { distancia: d?.[1] });
      check(`${tag}: ${nombre}: el bloque trae el texto de «no reemplaza el diseño» y la línea de validación`, texto.includes(NO_ES_DISENO) && texto.includes(VALIDACION), {});
      check(`${tag}: ${nombre}: sin anclajes que no intervengan`, !texto.includes('Los anclajes no intervienen'), {});
      const v2 = await axeSerious(page);
      check(`${tag}: ${nombre}: axe sin violaciones serias ni críticas en Resultados`, v2.length === 0, { violaciones: v2 });
      check(`${tag}: ${nombre}: ningún «_» visible en Resultados`, (await guionesBajos(page)).length === 0, { hits: await guionesBajos(page) });
      check(`${tag}: ${nombre}: la página no desborda en Resultados`, await sinDesborde(page), {});
      const g = await geometriaDelBloque(page);
      check(`${tag}: ${nombre}: el bloque «Revisión del muro» cabe en el viewport y parte sus líneas, sin texto cortado (MB-E30.1)`, bloqueCabe(g), g ?? {});
      await shot(`resultados-${file}`);

      // 3. Con FHWA: bloqueo, «El talud cambió» y deshacer.
      if (file === 'fhwa_ejemplo_1') {
        await page.locator('#mode-edit').click();
        await page.locator('#ea-tab-search').click();
        const poner = async (p, v) => {
          const campo = page.locator(`[data-path="${p}"]`);
          await campo.fill(v);
          await campo.press('Tab');
        };
        await poner('/analysis/search/entry/lo', '-8');
        await poner('/analysis/search/entry/hi', '-2');
        await poner('/analysis/search/exit/lo', '0,1');
        await poner('/analysis/search/exit/hi', '3');
        await poner('/analysis/search/max_radius_factor', '1,5');
        check(`${tag}: ${nombre}: con una búsqueda que obliga a cruzar el muro, calcula`, (await calcular(page)) === 'current', {});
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
        check(`${tag}: ${nombre}: al deshacer, el bloque vuelve a bloquear`, deshecho.includes(BLOQUEA), { texto: deshecho.slice(0, 120) });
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

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
try {
  for (const tema of TEMAS) for (const vp of ANCHOS) await recorrido(browser, tema, vp);
} finally {
  await browser.close();
}

check('sin errores de consola ni de página', errors.length === 0, { errores: [...new Set(errors)].slice(0, 8) });
writeFileSync(path.join(OUT, 'estabilidad_global.json'), JSON.stringify({ results, failed }, null, 2));
console.log(`RESUMEN OK=${results.length - failed} FAIL=${failed}`);
process.exit(failed === 0 ? 0 : 1);
