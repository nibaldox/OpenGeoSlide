// Guion e2e del verbo «Calcular» (MB-E21, P2-C): en el talud (con un ejemplo calculado y la vista Casos) y en el muro,
// en claro y en oscuro, a 1440 y a 390, ningún texto visible, nombre accesible ni `title` contiene «Comprobar» ni
// «Comprobando», y en cada estado hay exactamente un control visible con nombre «Calcular».
// Comprueba también los textos que se ven antes del cálculo (la guía de primera visita del talud).
//
// Chrome headless con playwright-core (la carpeta OGS_Q lo tiene instalado, sin dependencias del repo).
// Uso: OGS_URL=http://127.0.0.1:5221/ OGS_Q=<carpeta con playwright-core> node docs/mb/e2e/verbo.mjs
// Variables: OGS_URL (por omisión http://127.0.0.1:5195/), OGS_Q (por omisión $TMPDIR/mb-e2e/Q), OGS_CHROME (Chrome; por
// omisión /usr/bin/google-chrome-stable), OUT (por omisión $TMPDIR/verbo; capturas de cada estado del talud y del muro).
// Salida: una línea OK/FAIL por comprobación y un RESUMEN. Código 1 si hay algún FAIL (la base da FAIL: dice «Comprobar»).

import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = process.env.TMPDIR ?? os.tmpdir();
const Q = process.env.OGS_Q ?? path.join(TMP, 'mb-e2e', 'Q');
const requireQ = createRequire(path.join(Q, 'x.js'));
const { chromium } = requireQ('playwright-core');
const BASE = process.env.OGS_URL ?? 'http://127.0.0.1:5195/';
const OUT = process.env.OUT ?? path.join(TMP, 'verbo');
const CHROME = process.env.OGS_CHROME ?? '/usr/bin/google-chrome-stable';
const WALL = new URL('?herramienta=muros', BASE).toString();
/** Lo que no puede aparecer: el verbo viejo y su gerundio, en cualquier forma de mayúsculas. */
const PROHIBIDO = /comprob(ar|ando)/i;
const TEMAS = [
  { tema: 'light', tag: 'claro' },
  { tema: 'dark', tag: 'oscuro' },
];
const ANCHOS = [
  { w: 1440, h: 900 },
  { w: 390, h: 844 },
];
mkdirSync(OUT, { recursive: true });

const resultados = [];
/** Una comprobación: una línea OK o FAIL con su detalle (recortado). */
function check(id, ok, detalle = {}) {
  resultados.push({ id, ok });
  const extra = ok ? '' : ` ${JSON.stringify(detalle).slice(0, 700)}`;
  console.log(`${ok ? 'OK' : 'FAIL'} ${id}${extra}`);
}

/**
 * Se ejecuta en la página. Lee lo que se ve (texto renderizado, `title`, `aria-label`, `alt`, `placeholder`, valores y
 * opciones de los selectores visibles) y el nombre de cada control visible. `src` es el origen de PROHIBIDO.
 */
const LEER = (src) => {
  const PROHIBIDO = new RegExp(src, 'i');
  const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
  const renderizado = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const texto = (n) => {
    if (n.nodeType === 3) return n.nodeValue;
    if (n.nodeType !== 1) return '';
    if (n.getAttribute('aria-hidden') === 'true' || n.tagName.toLowerCase() === 'svg') return '';
    return [...n.childNodes].map(texto).join(' ');
  };
  const nombre = (el) => {
    const lb = el.getAttribute('aria-labelledby');
    if (lb) {
      const s = norm(lb.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' '));
      if (s) return s;
    }
    const al = norm(el.getAttribute('aria-label') ?? '');
    if (al) return al;
    if (el.tagName === 'INPUT') return norm(el.value || el.getAttribute('title') || '');
    return norm(texto(el)) || norm(el.getAttribute('title') ?? '');
  };
  const hallazgos = [];
  for (const linea of (document.body?.innerText ?? '').split('\n')) {
    if (PROHIBIDO.test(linea)) hallazgos.push(`texto visible: «${norm(linea).slice(0, 140)}»`);
  }
  for (const el of document.querySelectorAll('*')) {
    if (!renderizado(el)) continue;
    const etiqueta = el.tagName.toLowerCase();
    for (const a of ['title', 'aria-label', 'aria-description', 'alt', 'placeholder']) {
      const v = el.getAttribute(a);
      if (v && PROHIBIDO.test(v)) hallazgos.push(`${a} de <${etiqueta}>: «${norm(v).slice(0, 140)}»`);
    }
    if (el.tagName === 'INPUT' && ['button', 'submit'].includes(el.type) && PROHIBIDO.test(el.value)) {
      hallazgos.push(`value de <input>: «${el.value.slice(0, 140)}»`);
    }
  }
  for (const o of document.querySelectorAll('select option')) {
    const sel = o.closest('select');
    if (sel && renderizado(sel) && PROHIBIDO.test(o.textContent)) hallazgos.push(`opción visible: «${norm(o.textContent).slice(0, 140)}»`);
  }
  const controles = [...document.querySelectorAll('button, [role=button], a[href], summary, [role=tab], [role=menuitem], input, select, textarea')]
    .filter(renderizado);
  for (const c of controles) {
    const n = nombre(c);
    if (PROHIBIDO.test(n)) hallazgos.push(`nombre de <${c.tagName.toLowerCase()}>: «${n.slice(0, 140)}»`);
  }
  const calcular = controles
    .filter((c) => c.tagName !== 'INPUT' && c.tagName !== 'SELECT' && c.tagName !== 'TEXTAREA' && nombre(c) === 'Calcular')
    .map((c) => c.outerHTML.slice(0, 120));
  const calcularCaso = controles.filter((c) => nombre(c) === 'Calcular caso').length;
  return { hallazgos, calcular, calcularCaso };
};

/** Nombres accesibles del árbol de Chrome (lo que ve un lector de pantalla) que contienen el verbo viejo. */
async function nombresAccesibles(page) {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { nodes } = await cdp.send('Accessibility.getFullAXTree');
    return nodes
      .filter((n) => !n.ignored && n.name?.value && PROHIBIDO.test(n.name.value))
      .map((n) => `nombre accesible (${n.role?.value ?? '?'}): «${String(n.name.value).slice(0, 140)}»`);
  } finally {
    await cdp.detach().catch(() => {});
  }
}

/** Revisa un estado de la página: texto prohibido en ningún sitio y, si `calcular`, un solo «Calcular» visible. */
async function revisar(page, etiqueta, { calcular = true } = {}) {
  const dom = await page.evaluate(LEER, PROHIBIDO.source);
  const prohibidos = [...dom.hallazgos, ...(await nombresAccesibles(page))];
  check(`${etiqueta}: sin «Comprobar» ni «Comprobando» visibles, accesibles ni en title`, prohibidos.length === 0, { hallazgos: prohibidos.slice(0, 6) });
  if (calcular) {
    check(`${etiqueta}: exactamente un control visible «Calcular»`, dom.calcular.length === 1, { visibles: dom.calcular.length, controles: dom.calcular.slice(0, 3) });
  }
  return dom;
}

/** Espera al resultado vigente del talud (la cabecera de resultados queda `current`). */
const esperarTalud = (page) =>
  page.waitForFunction(() => document.querySelector('[data-testid="result-summary"]')?.getAttribute('data-state') === 'current', null, { timeout: 60000 });

/** Espera al resultado del muro: la HUD sale de «busy» con un resultado vigente o un error. */
const esperarMuro = (page) =>
  page.waitForFunction(
    () => {
      const state = document.querySelector('[data-testid="result-summary"]')?.dataset.state;
      return (state === 'current' || state === 'error') && document.querySelector('[data-testid="calc-progress"]') === null;
    },
    null,
    { timeout: 60000 },
  );

async function captura(page, nombre) {
  await page.screenshot({ path: path.join(OUT, `${nombre}.png`) });
}

/** Talud: guía, cálculo con el ejemplo abierto y vista Casos (con un caso calculado). */
async function recorridoTalud(page, tag, vp) {
  await page.goto(BASE);
  await page.waitForSelector('[data-layer="regions"] polygon', { timeout: 30000 });
  await page.waitForFunction(() => /ogs-core/.test(document.querySelector('[data-testid="engine-banner"]')?.textContent ?? ''), null, { timeout: 30000 });
  await page.evaluate(() => document.fonts.ready);
  // La primera visita abre la guía: su paso 1 nombra el botón. Se revisa antes de cerrarla.
  await revisar(page, `${tag} talud · inicio`, { calcular: false });
  const omitir = page.getByRole('button', { name: 'Omitir', exact: true });
  if ((await omitir.count()) > 0) await omitir.first().click();
  await revisar(page, `${tag} talud · inicio sin guía`);

  await page.getByRole('button', { name: 'Calcular', exact: true }).first().click();
  await revisar(page, `${tag} talud · calculando`, { calcular: false });
  await esperarTalud(page);
  await revisar(page, `${tag} talud · calculado`);
  await captura(page, `${tag.replace(/ /g, '-')}-talud-calculado`);

  // La vista Casos no tiene el pie de acción: su control de cálculo es «Calcular caso», uno por caso.
  await page.getByRole('tab', { name: 'Casos de verificación', exact: true }).click();
  await page.waitForTimeout(500);
  const casos = await revisar(page, `${tag} talud · Casos`, { calcular: false });
  check(`${tag} talud · Casos: hay un control visible «Calcular caso»`, casos.calcularCaso >= 1, { visibles: casos.calcularCaso });
  await page.getByRole('button', { name: 'Calcular caso', exact: true }).first().click();
  await revisar(page, `${tag} talud · Casos calculando`, { calcular: false });
  await page.waitForFunction(() => !/Calculando/.test(document.body.innerText), null, { timeout: 120000 });
  const tras = await revisar(page, `${tag} talud · Casos calculado`, { calcular: false });
  check(`${tag} talud · Casos calculado: sigue «Calcular caso» y no aparece «Comprobar caso»`, tras.calcularCaso >= 1, { visibles: tras.calcularCaso });
  await captura(page, `${tag.replace(/ /g, '-')}-talud-casos`);
}

/** Muro: `?herramienta=muros`, cálculo del documento que trae y el estado posterior. */
async function recorridoMuro(page, tag) {
  await page.goto(WALL);
  const calcular = page.getByRole('button', { name: 'Calcular', exact: true }).first();
  await calcular.waitFor({ state: 'visible', timeout: 30000 });
  await revisar(page, `${tag} muro · inicio`);
  await calcular.click();
  await revisar(page, `${tag} muro · calculando`, { calcular: false });
  await esperarMuro(page);
  await revisar(page, `${tag} muro · calculado`);
  await captura(page, `${tag.replace(/ /g, '-')}-muro-calculado`);
}

async function recorrido(browser, { tema, tag }, vp) {
  const etiqueta = `${tag} ${vp.w}`;
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, colorScheme: tema });
  // El tema se fija antes de cada carga, como los demás guiones (`ogs.theme.v1`).
  await ctx.addInitScript((t) => { try { localStorage.setItem('ogs.theme.v1', t); } catch { /* sin almacenamiento */ } }, tema);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  try {
    await recorridoTalud(page, etiqueta, vp);
    // El muro no ofrece la guía del talud: se marca como vista para no tapar el pie de acción.
    await ctx.addInitScript(() => { try { localStorage.setItem('ogs.onboarding.v1', 'seen'); } catch { /* sin almacenamiento */ } });
    await recorridoMuro(page, etiqueta);
  } catch (error) {
    check(`${etiqueta}: el recorrido termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 300) });
  } finally {
    await ctx.close();
  }
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
try {
  for (const t of TEMAS) {
    for (const vp of ANCHOS) await recorrido(browser, t, vp);
  }
} finally {
  await browser.close();
}
const fallos = resultados.filter((r) => !r.ok).length;
console.log(`RESUMEN ${resultados.length - fallos}/${resultados.length} OK, ${fallos} FAIL`);
process.exit(fallos > 0 ? 1 : 0);
