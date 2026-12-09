// Guion e2e de «Lienzo» y «Resultados» del muro continuo anclado (MB3-E-T2, E9 E-5), en Chrome headless contra `vite preview` de un build.
//
// Recorrido (cada documento en un contexto limpio, por tema y por ancho):
//   1. `tres_filas_napa_basal` (3 filas, napa, secant_pile con perfil y `basal`) y FHWA ej. 1 en 0.3 (2 filas, sin napa ni fondo): abrir, «Calcular» y mirar el Lienzo:
//      las dos figuras (perfil y presiones apiladas), cada estrato con su color en los bulbos (distinto entre estratos, igual al de su leyenda, ≥ 3:1 sobre el fondo y sobre
//      su banda en el tema activo), las tres capas de presión con patrón, el HUD («N filas · T máx = … kN/m · M diseño = … kN·m/m», con `basal` «FS fondo = 1,44 (mín. 1,5)»,
//      sin FS global), el chip (`warn` con el fondo bajo el mínimo; neutro y «Calculado» sin nada que avisar, nunca `ok`), las tablas de Resultados en el orden del contrato con
//      las cifras del informe del CLI, y el CSV descargado (encabezado y número de filas iguales a los de `ogs wall --csv`).
//   2. un caso con filas no factibles (chip `warn`, rótulo con ×, razón en texto), otro con levantamiento (chip `warn`, aviso visible en Resultados) y otro con nueve estratos
//      (la paleta de 8 colores da la vuelta: el noveno repite el color del primero con un rayado).
//   2b. (MB3-E14) Caltrans 10-2 y USS p. 116 (una sola fila no factible, sin ser un bulbo enorme) se ven completos, sin «continúa»; con bulbos enormes el rótulo «continúa» no pisa
//      flechas, anclajes ni líneas guía; la fuente de las hipótesis por estrato se ve literal.
//   3. en cada contexto: axe sin violaciones serias ni críticas (y sin `landmark-unique`), la regla de rótulos de MB-E29.2 medida con `getBBox` (ninguno pisa a otro, ninguno sale del marco ni queda a
//      menos de 4 px de un contorno), letra de 10 px o más a 390 px, sin desborde horizontal de la página, y una captura del Lienzo.
//
// Uso: OGS_URL=http://127.0.0.1:5212/ OGS_Q=<carpeta con playwright-core y axe-core> OGS_BIN=<ruta del CLI ogs> OUT=<carpeta de capturas> node docs/mb/e2e/anclado_resultados.mjs
// Variables: OGS_URL (por omisión http://127.0.0.1:5212/), OGS_Q (por omisión $TMPDIR/mb-e2e/Q), OGS_BIN (CLI `ogs`, por omisión el del PATH), OGS_CHROME (por omisión
// /usr/bin/google-chrome-stable), OUT (por omisión $TMPDIR/anclado-resultados), OGS_FAST=1 (solo 1440 claro y 390 oscuro, sin el resto de la matriz).
// Salida: una línea OK/FAIL por comprobación y un RESUMEN. Código 0 si todo pasa.

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TMP = process.env.TMPDIR ?? os.tmpdir();
const Q = process.env.OGS_Q ?? path.join(TMP, 'mb-e2e', 'Q');
const requireQ = createRequire(path.join(Q, 'x.js'));
const { chromium } = requireQ('playwright-core');
const AXE = requireQ.resolve('axe-core/axe.min.js');
const BASE = process.env.OGS_URL ?? 'http://127.0.0.1:5212/';
const CHROME = process.env.OGS_CHROME ?? '/usr/bin/google-chrome-stable';
const OGS_BIN = process.env.OGS_BIN ?? 'ogs';
const OUT = process.env.OUT ?? path.join(TMP, 'anclado-resultados');
const FAST = process.env.OGS_FAST === '1';
const WALL = new URL('?herramienta=muros', BASE).toString();
mkdirSync(OUT, { recursive: true });

const REPO = new URL('../../../', import.meta.url);
const DOCS = {
  tres_filas_napa_basal: new URL('apps/web/src/wall/anchored/fixtures/tres_filas_napa_basal.ogw.json', REPO),
  fhwa_03: new URL('crates/ogs-wall/tests/data/mb3a_fhwa_ejemplo_1.ogw.json', REPO),
  fila_no_factible: new URL('apps/web/src/wall/anchored/results/fixtures/fila_no_factible.ogw.json', REPO),
  levantamiento: new URL('apps/web/src/wall/anchored/results/fixtures/levantamiento.ogw.json', REPO),
  nueve_estratos_por_estrato: new URL('apps/web/src/wall/anchored/results/fixtures/nueve_estratos_por_estrato.ogw.json', REPO),
  bulbo_enorme_qu_1e9: new URL('apps/web/src/wall/anchored/results/fixtures/bulbo_enorme_qu_1e-9.ogw.json', REPO),
  bulbo_enorme_qu_005: new URL('apps/web/src/wall/anchored/results/fixtures/bulbo_enorme_qu_0_05.ogw.json', REPO),
  // MB3-E16 E16-5: seis filas a 45° con bulbos enormes (la sonda de C3-3): a 390 px los «continúa» sin sitio van a una lista bajo la figura.
  huge_6filas_t45: new URL('apps/web/src/wall/anchored/results/fixtures/huge_6filas_t45.ogw.json', REPO),
  // MB3-E14 C1-4: los dos ejemplos publicados con una sola fila no factible (bond_exceeds_max) que no son bulbos enormes: deben verse completos.
  caltrans_10_2: new URL('apps/web/src/wall/examples/mb3e_caltrans_ejemplo_10_2.ogw.json', REPO),
  uss_p116: new URL('apps/web/src/wall/examples/mb3e_uss_p116.ogw.json', REPO),
};
const SECTION_TITLES = {
  pressures: 'Presiones por estrato y resultantes',
  loads: 'Cargas por anclaje (tributarias y rótula)',
  rows: 'Filas de anclajes',
  beam: 'Viga y sección',
  basal: 'Estabilidad de fondo',
  warnings: 'Avisos del motor',
  assumptions: 'Hipótesis con su fuente',
};

let passed = 0;
let failed = 0;
function check(name, ok, data = {}) {
  if (ok) passed += 1;
  else failed += 1;
  console.log(ok ? 'OK  ' : 'FAIL', name, JSON.stringify(data));
}

// ── Lo que dice el motor (CLI) ───────────────────────────────────────────────────────────────────────────────────

const dec = (v, d) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : Number(v.toFixed(d)) === 0 ? (0).toFixed(d).replace('.', ',') : v.toFixed(d).replace('-', '\u2212').replace('.', ','));
const cliReport = (url) => JSON.parse(execFileSync(OGS_BIN, ['wall', fileURLToPath(url)], { encoding: 'utf8', maxBuffer: 1 << 26 }));
const cliCsv = (url) => execFileSync(OGS_BIN, ['wall', fileURLToPath(url), '--csv'], { encoding: 'utf8', maxBuffer: 1 << 26 });
const slug = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'muro';

/** El HUD compacto de E9 E-5: «N filas · T máx = … kN/m · M diseño = … kN·m/m» y, con `basal`, «FS fondo = 1,44 (mín. 1,5)». */
function expectedHud(r) {
  const n = r.rows.length;
  const parts = [n === 1 ? '1 fila' : `${n} filas`, `T máx = ${dec(Math.max(...r.loads.tributary.anchors), 1)} kN/m`, `M diseño = ${dec(r.wall.m_design, 1)} kN·m/m`];
  if (r.basal) parts.push(r.basal.fs === null ? `FS fondo: sin levantamiento neto (mín. ${dec(r.basal.fs_min, 1)})` : `FS fondo = ${dec(r.basal.fs, 2)} (mín. ${dec(r.basal.fs_min, 1)})`);
  return parts.join(' · ');
}
const expectedTone = (r) => (r.rows.some((x) => !x.feasible) || (r.basal && !r.basal.ok) || r.wall.beam.uplift ? 'warn' : 'neutral');
const expectedTitles = (r) => ['pressures', 'loads', 'rows', 'beam', ...(r.basal ? ['basal'] : []), 'warnings', 'assumptions'].map((id) => SECTION_TITLES[id]);

// ── Navegador ────────────────────────────────────────────────────────────────────────────────────────────────────

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
const errors = [];

async function open(theme, width) {
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, serviceWorkers: 'block', acceptDownloads: true, colorScheme: theme });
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

const chipOf = (page) => page.locator('[data-testid="run-status"]').evaluate((e) => ({ text: (e.textContent ?? '').trim(), tone: e.getAttribute('data-tone') }));
const goView = async (page, id) => {
  await page.locator(`#wa-view-${id}`).click();
  await page.waitForSelector(`#wa-view-${id}-panel`, { state: 'visible', timeout: 10000 });
};

async function openAndCalculate(page, name, url) {
  await page.setInputFiles('[data-testid="file-open"]', { name: `${name}.ogw.json`, mimeType: 'application/json', buffer: readFileSync(url) });
  await page.waitForFunction(() => !/Cargando el muro continuo anclado/.test(document.body.innerText) && document.querySelectorAll('#ua-side [id^="wa-tab-"]').length === 6, null, { timeout: 60000 });
  await page.getByRole('button', { name: 'Calcular', exact: true }).click();
  await page.waitForFunction(() => /^Calculado/.test(document.querySelector('[data-testid="run-status"]')?.textContent ?? ''), null, { timeout: 60000 });
}

// ── Mediciones en el navegador ───────────────────────────────────────────────────────────────────────────────────

/** Colores de los bulbos, de su leyenda y de su banda, y el fondo del lienzo, resueltos por el navegador (rgb) en el tema activo. */
const paintsOf = (page) =>
  page.evaluate(() => {
    const rgb = (s) => {
      const m = /^rgba?\(([^)]+)\)$/.exec(s.trim());
      if (m) return m[1].split(/[ ,/]+/).filter(Boolean).slice(0, 3).map(Number);
      const c = /^color\(srgb ([^)]+)\)$/.exec(s.trim());
      if (c) return c[1].split(/[ /]+/).filter(Boolean).slice(0, 3).map((v) => Math.round(Number(v) * 255));
      return null;
    };
    const probe = document.createElement('div');
    probe.style.background = 'var(--canvas-bg)';
    document.body.append(probe);
    const bg = rgb(getComputedStyle(probe).backgroundColor);
    probe.remove();
    const root = document.querySelector('[data-testid="wall-canvas"]');
    const bulbs = [...root.querySelectorAll('[data-testid="wa03-bulb"]')].map((el) => ({ stratum: Number(el.getAttribute('data-stratum')), stroke: rgb(getComputedStyle(el).stroke) }));
    const swatches = [...root.querySelectorAll('[data-testid="wa03-swatch"]')].map((el) => ({ stratum: Number(el.getAttribute('data-stratum')), stroke: rgb(getComputedStyle(el).stroke) }));
    const bands = [...root.querySelectorAll('[data-testid="wa03-band"]')].map((el) => ({ stratum: Number(el.getAttribute('data-stratum')), fill: rgb(getComputedStyle(el).fill) }));
    return { bg, bulbs, swatches, bands };
  });

const lum = ([r, g, b]) => {
  const f = (c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
const same = (a, b) => a !== null && b !== null && a.every((v, i) => Math.abs(v - b[i]) <= 1);

/** Regla de rótulos de MB-E29.2, en las figuras del Lienzo: ningún rótulo pisa a otro, ninguno sale del marco y ninguno queda a menos de 4 px de un contorno del diagrama. */
const labelProblems = (page) =>
  page.evaluate(() => {
    const NEAR = 4;
    const out = [];
    const segDist = (b, [x1, y1, x2, y2]) => {
      // Distancia de la caja `b` al segmento: 0 si lo cruza; si no, la menor entre sus extremos y las esquinas.
      const dx = x2 - x1;
      const dy = y2 - y1;
      const clip = (px, py) => Math.hypot(Math.max(b.x0 - px, 0, px - b.x1), Math.max(b.y0 - py, 0, py - b.y1));
      const pointSeg = (px, py) => {
        const l2 = dx * dx + dy * dy;
        const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
        return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
      };
      let hit = false;
      for (let i = 0; i <= 40 && !hit; i += 1) {
        const px = x1 + (dx * i) / 40;
        const py = y1 + (dy * i) / 40;
        if (px >= b.x0 && px <= b.x1 && py >= b.y0 && py <= b.y1) hit = true;
      }
      if (hit) return 0;
      return Math.min(clip(x1, y1), clip(x2, y2), pointSeg(b.x0, b.y0), pointSeg(b.x1, b.y0), pointSeg(b.x0, b.y1), pointSeg(b.x1, b.y1));
    };
    for (const svg of document.querySelectorAll('[data-testid="wall-canvas"] svg[role="img"]')) {
      const fig = svg.closest('figure')?.getAttribute('class') ?? 'fig';
      const texts = [...svg.querySelectorAll('text')].filter((t) => !t.closest('defs') && t.textContent.trim() !== '');
      const boxes = texts.map((t) => {
        const b = t.getBBox();
        return { text: t.textContent.replace(/\s+/g, ' ').trim(), x0: b.x, y0: b.y, x1: b.x + b.width, y1: b.y + b.height };
      });
      const vb = svg.viewBox.baseVal;
      boxes.forEach((a, i) => {
        if (a.x0 < -0.5 || a.y0 < -0.5 || a.x1 > vb.width + 0.5 || a.y1 > vb.height + 0.5) out.push({ fig, texto: a.text, regla: 'sale del marco de la figura' });
        for (const b of boxes.slice(i + 1)) if (a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1) out.push({ fig, texto: a.text, regla: 'se pisa con', con: b.text });
        for (const el of svg.querySelectorAll('polyline.fig-total, polygon[data-layer]')) {
          const pts = (el.getAttribute('points') ?? '').trim().split(/\s+/).map((s) => s.split(',').map(Number));
          if (el.tagName === 'polygon') pts.push(pts[0]);
          for (let k = 1; k < pts.length; k += 1) {
            const d = segDist(a, [pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1]]);
            if (d < NEAR) {
              out.push({ fig, texto: a.text, regla: 'a menos de 4 px de un contorno', libre: Math.round(d * 10) / 10 });
              break;
            }
          }
        }
      });
    }
    return out;
  });

/** Letra de las figuras del Lienzo (MB-E30.3): el `font-size` por la escala del svg; devuelve los textos bajo 10 px. */
const smallText = (page) =>
  page.evaluate(() => {
    const small = [];
    let total = 0;
    for (const svg of document.querySelectorAll('[data-testid="wall-canvas"] svg[role="img"]')) {
      for (const t of svg.querySelectorAll('text')) {
        const box = t.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) continue;
        const m = t.getScreenCTM();
        const px = parseFloat(getComputedStyle(t).fontSize) * Math.hypot(m.a, m.b);
        total += 1;
        if (px < 9.95) small.push({ texto: t.textContent.trim().slice(0, 24), px: Math.round(px * 10) / 10 });
      }
    }
    return { total, small };
  });

const overflow = (page) => page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));

async function axeSerious(page) {
  if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ path: AXE });
  const r = await page.evaluate(() => window.axe.run(document, { resultTypes: ['violations'] }).then((x) => x.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, ejemplo: v.nodes[0]?.target?.join(' ') }))));
  // MB3-E14 C1-9: `landmark-unique` (moderada) también cuenta: dos hitos con el mismo nombre confunden a un lector de pantalla.
  return r.filter((v) => v.impact === 'serious' || v.impact === 'critical' || v.id === 'landmark-unique');
}

// ── Un documento en un tema y un ancho ───────────────────────────────────────────────────────────────────────────

async function walk(name, theme, width, { csv = false, complete = false } = {}) {
  const tag = `${name} · ${theme === 'dark' ? 'oscuro' : 'claro'} ${width}px`;
  const url = DOCS[name];
  const report = cliReport(url);
  const { ctx, page } = await open(theme, width);
  try {
    await openAndCalculate(page, name, url);
    const chip = await chipOf(page);
    check(`${tag}: chip «${chip.text}» con tono ${expectedTone(report)} (nunca ok, sin FS)`, chip.tone === expectedTone(report) && chip.tone !== 'ok' && /^Calculado/.test(chip.text) && !/FS\s*=?\s*\d/.test(chip.text), chip);

    // Lienzo
    await goView(page, 'canvas');
    await page.waitForSelector('[data-testid="wall-canvas"] svg[role="img"]', { timeout: 10000 });
    await page.waitForTimeout(300);
    const figures = await page.locator('[data-testid="wall-canvas"] svg[role="img"]').count();
    check(`${tag}: Lienzo con dos figuras (perfil y presiones apiladas)`, figures === 2, { figures });

    const hudText = await page.locator('[data-testid="wall-hud-pill"]').evaluate((e) => (e.querySelector('.wall-hud-pill-text')?.textContent ?? '').replace(/\s+/g, ' ').trim());
    check(`${tag}: HUD «${expectedHud(report)}»`, hudText === expectedHud(report), { hud: hudText });
    await page.locator('[data-testid="wall-hud-pill"]').click();
    const hudBody = await page.locator('[data-testid="result-summary"]').innerText();
    check(`${tag}: el HUD no inventa un FS global`, !/FS m[ií]n|FS global/i.test(hudBody) && (report.basal ? /FS fondo/.test(hudBody) : !/\bFS\b/.test(hudBody)), { fs: /FS[^\n]*/.exec(hudBody)?.[0] });
    await page.locator('[data-testid="wall-hud-pill"]').click();
    await page.waitForTimeout(600); // el hueco recupera su alto y el Lienzo se vuelve a maquetar antes de medir los rótulos

    const paints = await paintsOf(page);
    const segments = report.rows.reduce((n, r) => n + r.bulb.segments.length, 0);
    check(`${tag}: un trazo de bulbo por segmento del informe (${segments})`, paints.bulbs.length === segments, { bulbos: paints.bulbs.length });
    const byStratum = new Map();
    for (const b of paints.bulbs) byStratum.set(b.stratum, [...(byStratum.get(b.stratum) ?? []), b.stroke]);
    const colors = [...byStratum.entries()].map(([s, list]) => ({ s, color: list[0], uniform: list.every((c) => same(c, list[0])) }));
    check(
      `${tag}: cada estrato con bulbo (${colors.map((c) => c.s + 1).join(', ')}) tiene un solo color y no lo comparte con otro estrato`,
      colors.length > 0 && colors.every((c) => c.uniform && c.color !== null) && colors.every((c, i) => colors.every((d, j) => i === j || !same(c.color, d.color))),
      { colores: colors.map((c) => c.color) },
    );
    check(
      `${tag}: el color de cada bulbo es el de su estrato en la leyenda`,
      colors.every((c) => same(c.color, paints.swatches.find((s) => s.stratum === c.s)?.stroke ?? null)),
      { leyenda: paints.swatches.length },
    );
    const minVsBg = Math.min(...colors.map((c) => contrast(c.color, paints.bg)));
    const minVsBand = Math.min(...colors.map((c) => contrast(c.color, paints.bands.find((b) => b.stratum === c.s)?.fill ?? paints.bg)));
    check(`${tag}: los colores de los estratos tienen ≥ 3:1 sobre el fondo (${minVsBg.toFixed(2)}) y sobre su banda (${minVsBand.toFixed(2)})`, minVsBg >= 3 && minVsBand >= 3, { minVsBg, minVsBand });
    const layers = await page.locator('[data-testid="wall-canvas"] polygon[data-layer]').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-layer'), fill: getComputedStyle(e).fill })));
    check(`${tag}: las capas de presión (${layers.map((l) => l.id).join(', ')}) llevan patrón, no solo color`, layers.length === (report.pressure.components.water.length > 0 ? 3 : 2) && layers.every((l) => /^url\(/.test(l.fill)), { layers });
    const problems = await labelProblems(page);
    check(`${tag}: rótulos de las figuras sin pisarse, dentro del marco y a ≥ 4 px de los contornos (MB-E29.2)`, problems.length === 0, { total: problems.length, malos: problems.slice(0, 6) });
    if (complete) {
      const cont = await page.locator('[data-testid="wall-canvas"] [data-testid="wa03-continues"]').count();
      check(`${tag}: la fila no factible se ve completa, sin «continúa» (MB3-E14 C1-4)`, cont === 0, { cont });
    }
    if (width === 390) {
      const letra = await smallText(page);
      check(`${tag}: ningún texto de las figuras queda bajo 10 px renderizados (${letra.total} textos)`, letra.total > 0 && letra.small.length === 0, { bajo: letra.small.slice(0, 4) });
    }
    const strata = JSON.parse(readFileSync(url, 'utf8')).ground.strata.length;
    const bands = await page.locator('[data-testid="wall-canvas"] [data-testid="wa03-band"]').count();
    const hatched = await page.locator('[data-testid="wall-canvas"] [data-testid="wa03-band-hatch"]').evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('data-stratum')))].length);
    check(`${tag}: una banda por estrato (${strata}) y rayado en los que repiten color (${Math.max(0, strata - 8)})`, bands === strata && hatched === Math.max(0, strata - 8), { bands, hatched });
    const o = await overflow(page);
    check(`${tag}: el Lienzo no desborda la página en horizontal`, o.scroll <= o.client + 1, o);
    await page.locator('[data-testid="wall-canvas"]').screenshot({ path: path.join(OUT, `lienzo-${name}-${theme}-${width}.png`) });
    const vc = await axeSerious(page);
    check(`${tag}: axe en el Lienzo sin violaciones serias ni críticas`, vc.length === 0, { v: vc });

    // Resultados
    await goView(page, 'results');
    await page.waitForSelector('[data-testid="wall-results"] h3', { timeout: 10000 });
    const titles = await page.locator('[data-testid="wall-results"] h3').allTextContents();
    check(`${tag}: Resultados con las secciones del contrato, en orden`, JSON.stringify(titles.map((t) => t.trim())) === JSON.stringify(expectedTitles(report)), { titles });
    const text = await page.locator('[data-testid="wall-results"]').innerText();
    if (name === 'nueve_estratos_por_estrato') {
      // MB3-E14 C1-1: la fuente de las hipótesis es texto del motor: el identificador se ve entero (sin subíndices) y en <code>.
      const source = page.locator('[data-testid="wa03-table-assumptions"] tbody tr:last-child td:last-child');
      const [shown, subs, codes] = [await source.innerText(), await source.locator('sub').count(), await source.locator('code').allInnerTexts()];
      check(`${tag}: la fuente de «Transferencia del bulbo» muestra ground.strata[].bond_ultimate_transfer literal, en <code>, sin subíndices`, /ground\.strata\[\]\.bond_ultimate_transfer/.test(shown) && subs === 0 && codes.includes('ground.strata[].bond_ultimate_transfer'), { shown, subs, codes });
    }
    const r0 = report.rows[0];
    check(`${tag}: la tabla de filas trae T de diseño (${dec(r0.design_load, 1)} kN) y el tramo libre (${dec(r0.unbonded_length, 2)} m) del informe`, text.includes(dec(r0.design_load, 1)) && text.includes(dec(r0.unbonded_length, 2)), {});
    check(`${tag}: la tabla de cargas rotula la tributaria como de diseño y la rótula como contraste`, /Tributaria, de diseño \(kN\/m\)/.test(text) && /Rótula, contraste \(kN\/m\)/.test(text), {});
    check(`${tag}: la viga trae el momento máximo y el de diseño (${dec(report.wall.m_design, 1)} kN·m/m)`, text.includes('Momento máximo de la viga') && text.includes('Momento de diseño') && text.includes(dec(report.wall.m_design, 1)), {});
    if (report.basal) check(`${tag}: el fondo trae su FS (${dec(report.basal.fs, 2)}), su mínimo (${dec(report.basal.fs_min, 1)}) y su método`, text.includes(dec(report.basal.fs, 2)) && text.includes({ das_chang: 'Das y Chang', terzaghi: 'Terzaghi', bjerrum_eide: 'Bjerrum y Eide' }[report.basal.method] ?? 'Das y Chang'), { metodo: report.basal.method });
    // MB3-E13 U-08: los avisos del motor van literales (nada de `Sub`), con sus identificadores en <code>; los códigos de razón solo en el aviso, no en tablas ni alertas propias.
    const shown = await page.locator('[data-testid="wall-results"] .wall-warnings li').evaluateAll((lis) => lis.map((li) => ({ text: li.textContent ?? '', subs: li.querySelectorAll('sub').length, codes: [...li.querySelectorAll('code')].map((c) => c.textContent) })));
    const UNICODE_SUBSCRIPT = /[\u2080-\u209c\u1d62-\u1d6a\u{1d49c}-\u{1d59f}]/u;
    check(`${tag}: ningún aviso del motor lleva subíndices (ni <sub> ni Unicode ₐ-ₜ, 𝒸…)`, shown.length === report.warnings.length && shown.every((w) => w.subs === 0 && !UNICODE_SUBSCRIPT.test(w.text)), { shown: shown.length, avisos: report.warnings.length });
    check(
      `${tag}: el texto visible de cada aviso, sin etiquetas, es el del motor carácter por carácter`,
      report.warnings.every((w, i) => shown[i]?.text === (w.path ? `${w.path} ` : '') + w.message),
      { distinto: report.warnings.map((w, i) => ({ w: (w.path ? `${w.path} ` : '') + w.message, v: shown[i]?.text })).find((x) => x.w !== x.v) },
    );
    const withCodes = report.warnings.filter((w) => /bond_exceeds_max|cover_below_min/.test(w.message));
    check(`${tag}: los códigos de razón van en <code> dentro del aviso del motor (${withCodes.length})`, withCodes.every((w) => shown[report.warnings.indexOf(w)]?.codes.some((c) => /bond_exceeds_max|cover_below_min/.test(c ?? ''))), {});
    const beforeWarnings = await page.locator('[data-testid="wall-results"] section[data-testid^="wa03-section-"]:not([data-testid="wa03-section-warnings"]):not([data-testid="wa03-section-assumptions"])').evaluateAll((sections) => sections.map((e) => e.textContent ?? '').join(' '));
    check(`${tag}: sin «_» ni códigos de razón en las tablas y alertas propias`, !/_/.test(beforeWarnings) && !/bond_exceeds_max|cover_below_min/.test(beforeWarnings), { guion: /.{12}_.{12}/.exec(beforeWarnings)?.[0] });
    if (report.warnings.some((w) => w.path !== '')) {
      const links = await page.locator('[data-testid="wall-results"] .wall-warnings .wall-path-link').count();
      check(`${tag}: los avisos con ruta traen «Ir al campo» (${links})`, links > 0, { links });
    }
    const alerts = await page.locator('[data-testid="wa03-alert"]').allTextContents();
    const infeasible = report.rows.filter((r) => !r.feasible).length;
    check(
      `${tag}: ${infeasible} filas no factibles y ${report.wall.beam.uplift ? 'con' : 'sin'} levantamiento: los avisos visibles lo dicen`,
      alerts.filter((a) => /no es factible/.test(a)).length === infeasible && alerts.some((a) => /Hay levantamiento/.test(a)) === report.wall.beam.uplift,
      { alerts },
    );
    const o2 = await overflow(page);
    check(`${tag}: Resultados no desborda la página en horizontal`, o2.scroll <= o2.client + 1, o2);
    const vr = await axeSerious(page);
    check(`${tag}: axe en Resultados sin violaciones serias ni críticas`, vr.length === 0, { v: vr });

    // CSV
    if (csv) {
      await goView(page, 'report');
      const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByRole('button', { name: 'Cargas por anclaje (CSV)' }).first().click()]);
      const got = readFileSync(await download.path(), 'utf8').trim().split('\n');
      const want = cliCsv(url).trim().split('\n');
      const id = JSON.parse(readFileSync(url, 'utf8')).meta.id;
      check(`${tag}: el CSV baja como ${slug(id)}-cargas.csv`, download.suggestedFilename() === `${slug(id)}-cargas.csv`, { archivo: download.suggestedFilename() });
      check(`${tag}: el CSV tiene el encabezado del CLI y sus ${want.length - 1} filas`, got[0] === want[0] && got.length === want.length, { encabezado: got[0], lineas: got.length, lineasCli: want.length });
    }
  } catch (error) {
    check(`${tag}: el recorrido termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 300) });
  } finally {
    await ctx.close();
  }
}

/** MB3-E13 U-09: un q_u diminuto da bulbos de 10⁴ a 10¹¹ m (el motor los acepta como filas no factibles): el Lienzo se acota, sin RangeError ni figura en blanco. */
async function huge(name, theme, width) {
  const tag = `${name} · ${theme === 'dark' ? 'oscuro' : 'claro'} ${width}px`;
  const url = DOCS[name];
  const report = cliReport(url);
  const { ctx, page } = await open(theme, width);
  try {
    await openAndCalculate(page, name, url);
    await goView(page, 'canvas');
    await page.waitForSelector('[data-testid="wall-canvas"] svg[role="img"]', { timeout: 10000 });
    await page.waitForTimeout(300);
    const m = await page.evaluate(() => {
      const root = document.querySelector('[data-testid="wall-canvas"]');
      const svgs = [...root.querySelectorAll('svg[role="img"]')].map((s) => ({ w: s.getBoundingClientRect().width, h: s.getBoundingClientRect().height }));
      const profile = root.querySelector('svg[role="img"]');
      const inView = (el) => {
        const r = el.getBoundingClientRect();
        const b = profile.getBoundingClientRect();
        return r.right > b.left && r.left < b.right && r.bottom > b.top && r.top < b.bottom;
      };
      return {
        svgs,
        texts: root.querySelectorAll('svg text').length,
        continues: [...root.querySelectorAll('[data-testid="wa03-continues"]')].map((t) => ({ text: t.textContent, visible: inView(t) })),
        list: [...root.querySelectorAll('[data-testid="wa03-continues-list"] li')].map((li) => ({ text: li.textContent, visible: li.getBoundingClientRect().width > 0 && li.getBoundingClientRect().height > 0, belowSvg: li.getBoundingClientRect().top >= profile.getBoundingClientRect().bottom - 1 })),
        free: root.querySelectorAll('[data-testid="wa03-free"]').length,
        bulbs: [...root.querySelectorAll('[data-testid="wa03-bulb"]')].filter(inView).length,
        wall: !!root.querySelector('[data-testid="wa03-wall"]'),
        warn: /no es factible|No factible/.test(document.body.innerText) || root.querySelectorAll('[data-feasible="false"]').length > 0,
      };
    });
    check(`${tag}: el Lienzo tiene sus dos figuras, de un tamaño razonable (< 20 000 px)`, m.svgs.length === 2 && m.svgs.every((v) => v.w < 20000 && v.h < 20000), { svgs: m.svgs });
    check(`${tag}: menos de 200 rótulos en las figuras`, m.texts < 200, { rotulos: m.texts });
    check(`${tag}: el muro, el tramo libre y el bulbo de cada fila están a la vista`, m.wall && m.free === report.rows.length && m.bulbs >= report.rows.length, { free: m.free, bulbos: m.bulbs, filas: report.rows.length });
    // MB3-E16 E16-5: cada fila lleva su «continúa» una sola vez, en el dibujo (con sitio libre) o en la lista bajo la figura («F1 continúa: L = … m»).
    const nums = [...m.continues.map((c) => Number(/^F(\d)/.exec(c.text ?? '')?.[1])), ...m.list.map((c) => Number(/^F(\d)/.exec(c.text ?? '')?.[1]))].sort((a, b) => a - b);
    check(`${tag}: cada fila que sale de la caja lleva su marca «continúa» una sola vez, en el dibujo o en la lista, a la vista y con su longitud`, nums.length === report.rows.length && nums.every((n, i) => n === i + 1) && m.continues.every((c) => c.visible && /^F\d continúa: \S/.test(c.text ?? '')) && m.list.every((c) => c.visible && c.belowSvg && /^F\d continúa: L = \S+ m$/.test(c.text ?? '')), { marcas: m.continues, lista: m.list });
    check(`${tag}: ${width >= 1440 ? 'en escritorio no hay lista: todos los «continúa» están en el dibujo' : 'la lista solo trae lo que no cupo en el dibujo'}`, width >= 1440 ? m.list.length === 0 : m.list.length + m.continues.length === report.rows.length, { marcas: m.continues.length, lista: m.list.length });
    check(`${tag}: las filas no factibles se marcan en el rótulo (×)`, m.warn, {});
    // MB3-E14 C1-8: el rótulo «continúa» no toca las flechas, los anclajes, las líneas guía ni los otros «continúa» (cajas de getBBox en las unidades del SVG, que se dibuja en px reales).
    const clash = await page.evaluate(() => {
      const svg = document.querySelector('[data-testid="wall-canvas"] svg[role="img"]');
      const hits = (r, [ax, ay, bx, by]) => {
        let t0 = 0;
        let t1 = 1;
        const [dx, dy] = [bx - ax, by - ay];
        for (const [p, q] of [[-dx, ax - r.x], [dx, r.x + r.width - ax], [-dy, ay - r.y], [dy, r.y + r.height - ay]]) {
          if (p === 0) {
            if (q < 0) return false;
          } else if (p < 0) t0 = Math.max(t0, q / p);
          else t1 = Math.min(t1, q / p);
        }
        return t0 <= t1;
      };
      const lines = [...svg.querySelectorAll('line.wa03-free, line.wa03-bulb, line.wa03-lead, line.fig-plane')].map((l) => ['x1', 'y1', 'x2', 'y2'].map((a) => Number(l.getAttribute(a))));
      const arrows = [...svg.querySelectorAll('[data-testid="wa03-continues-mark"]')].map((p) => p.getBBox());
      const texts = [...svg.querySelectorAll('[data-testid="wa03-continues"]')].map((t) => ({ text: t.textContent, box: t.getBBox() }));
      const over = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
      const bad = [];
      texts.forEach((t, i) => {
        if (arrows.some((a) => over(t.box, a))) bad.push(`${t.text}: flecha`);
        if (lines.some((l) => hits(t.box, l))) bad.push(`${t.text}: línea`);
        texts.forEach((o, j) => j !== i && over(t.box, o.box) && bad.push(`${t.text}: ${o.text}`));
      });
      return bad;
    });
    check(`${tag}: los rótulos «continúa» no pisan flechas, anclajes, líneas guía ni otros rótulos (MB3-E14 C1-8)`, clash.length === 0, { choques: clash.slice(0, 4) });
    if (name === 'huge_6filas_t45' && width === 390) check(`${tag}: la sonda de C3-3: hay «continúa» sin sitio y van a la lista, en un ul accesible`, m.list.length > 0 && (await page.locator('[data-testid="wa03-continues-list"]').getAttribute('aria-label')) === 'Anclajes que continúan fuera del dibujo', { lista: m.list.length });
    const o = await overflow(page);
    check(`${tag}: el Lienzo no desborda la página en horizontal`, o.scroll <= o.client + 1, o);
    const v = await axeSerious(page);
    check(`${tag}: axe en el Lienzo sin violaciones serias ni críticas`, v.length === 0, { v });
    await page.locator('[data-testid="wall-canvas"]').screenshot({ path: path.join(OUT, `lienzo-${name}-${theme}-${width}.png`) });
    // Resultados con las longitudes enormes: sin excepciones y con las tablas.
    await goView(page, 'results');
    await page.waitForSelector('[data-testid="wall-results"] h3', { timeout: 10000 });
    check(`${tag}: Resultados se pinta con el bulbo enorme`, (await page.locator('[data-testid="wall-results"] table').count()) >= 6, {});
  } catch (error) {
    check(`${tag}: el recorrido termina sin excepciones`, false, { error: String(error?.message ?? error).slice(0, 300) });
  } finally {
    await ctx.close();
  }
}

try {
  const matrix = FAST ? [['light', 1440], ['dark', 390]] : [['light', 1440], ['dark', 1440], ['light', 390], ['dark', 390]];
  for (const name of ['tres_filas_napa_basal', 'fhwa_03']) {
    for (const [theme, width] of matrix) await walk(name, theme, width, { csv: theme === 'light' && width === 1440 });
  }
  // Una fila no factible y el levantamiento: el chip, el rótulo y el aviso visible.
  await walk('fila_no_factible', 'light', 1440);
  await walk('fila_no_factible', 'dark', 390);
  await walk('levantamiento', 'light', 1440);
  await walk('levantamiento', 'dark', 390);
  await walk('nueve_estratos_por_estrato', 'light', 1440);
  await walk('nueve_estratos_por_estrato', 'dark', 390);
  // MB3-E14 C1-4: Caltrans 10-2 y USS p. 116, con su única fila no factible, se ven completos.
  for (const name of ['caltrans_10_2', 'uss_p116']) {
    await walk(name, 'light', 1440, { complete: true });
    await walk(name, 'dark', 390, { complete: true });
  }
  for (const name of ['bulbo_enorme_qu_1e9', 'bulbo_enorme_qu_005']) {
    await huge(name, 'light', 1440);
    await huge(name, 'dark', 390);
  }
  // MB3-E16 E16-5: seis filas a 45° (C3-3): a 1440 todo en el dibujo; a 390, lo que no cupo va a la lista.
  await huge('huge_6filas_t45', 'light', 1440);
  await huge('huge_6filas_t45', 'light', 390);
  await huge('huge_6filas_t45', 'dark', 390);
  check('sin errores de página ni de consola en todo el recorrido', errors.length === 0, { errores: errors.slice(0, 3) });
} catch (error) {
  check('el recorrido termina sin excepciones', false, { error: String(error?.message ?? error).slice(0, 400) });
} finally {
  await browser.close();
}
console.log(`RESUMEN OK=${passed} FAIL=${failed} (capturas en ${OUT})`);
process.exit(failed === 0 ? 0 : 1);
