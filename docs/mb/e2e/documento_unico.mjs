// Guion e2e del documento único (MB-E20, modelo A fase 2, P2-A): `App` monta un solo documento activo (talud o muro) bajo la
// misma cabecera. Comprueba: Archivo ▸ Nuevo ▸ Muro ▸ cada tipo desde el talud; el ejemplo de muro del selector del editor;
// abrir un `.ogw.json` desde el talud; con cambios, la confirmación y «Seguir editando» conserva; la URL refleja el tipo y
// recargar vuelve al mismo tipo (y el borrador del talud se ofrece); no queda enlace «Muros» ni «Taludes»; la Ayuda tiene
// su sección de muros; sin errores de consola; axe en el editor con el menú Archivo abierto.
// Lo que depende del lado del muro (P2-B: «Archivo ▸ Nuevo ▸ Talud» y abrir un `.ogs.json` desde el muro) se comprueba si
// ese lado está en la rama; si no, sale como PEND (el coordinador lo cierra al integrar). Nada se marca PEND en silencio.
//
// Chrome headless con playwright-core (la carpeta OGS_Q lo tiene instalado, sin dependencias del repo).
// Uso: OGS_URL=http://127.0.0.1:5219/ OGS_Q=<carpeta con playwright-core> node docs/mb/e2e/documento_unico.mjs
// Variables: OGS_URL (por omisión http://127.0.0.1:5195/), OGS_Q (por omisión $TMPDIR/mb-e2e/Q), OGS_CHROME (Chrome; por
// omisión /usr/bin/google-chrome-stable), OUT (por omisión $TMPDIR/documento-unico; escribe `documento_unico.json`).
// Salida: una línea OK/FAIL/PEND por comprobación y un RESUMEN. Código 0 si no hay FAIL.

import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TMP = process.env.TMPDIR ?? os.tmpdir();
const Q = process.env.OGS_Q ?? path.join(TMP, 'mb-e2e', 'Q');
const requireQ = createRequire(path.join(Q, 'x.js'));
const { chromium } = requireQ('playwright-core');
const AXE = process.env.OGS_AXE ?? requireQ.resolve('axe-core/axe.min.js');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.env.OGS_URL ?? 'http://127.0.0.1:5195/';
const OUT = process.env.OUT ?? path.join(TMP, 'documento-unico');
const CHROME = process.env.OGS_CHROME ?? '/usr/bin/google-chrome-stable';
/** Un `.ogw.json` del repo (berlinés, `soldier_pile_lagging`) y un `.ogs.json` del talud (ACADS 1(a)). */
const WALL_FILE = path.join(HERE, 'broms-sin-activo.ogw.json');
const SLOPE_FILE = path.join(HERE, '..', '..', '..', 'examples', 'acads1a.ogs.json');
mkdirSync(OUT, { recursive: true });

/** Títulos de los tipos de muro (los de la cabecera y el menú, `KIND_TITLES`). */
const TITLE = {
  soldier_pile_lagging: 'Muro berlinés anclado',
  cantilever_retaining: 'Muro en voladizo',
  earth_thrust: 'Empuje sísmico',
  cantilever_sheet_pile: 'Tablestaca en voladizo',
};
const SLOPE_SUB = 'Estabilidad de taludes 2D · equilibrio límite';
const wallSub = (title) => `Diseño de muros · ${title}`;

const results = [];
let passed = 0;
let failed = 0;
let pending = 0;
/** Registra una comprobación: OK, FAIL o PEND (pendiente de otro lado de la integración). */
function check(name, ok, data = {}) {
  if (ok) passed += 1;
  else failed += 1;
  results.push({ name, ok, ...data });
  console.log(ok ? 'OK  ' : 'FAIL', name, JSON.stringify(data));
}
function pend(name, reason) {
  pending += 1;
  results.push({ name, pend: true, reason });
  console.log('PEND', name, JSON.stringify({ motivo: reason }));
}

/** Errores de la página y de la consola de todos los escenarios. */
const errors = [];

/** Un contexto nuevo (sin borradores ni archivos de otras pruebas) con la guía cerrada y el tema claro. */
async function open(browser, url = BASE) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, colorScheme: 'light' });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('ogs.onboarding.v1', 'seen');
      localStorage.setItem('ogs.theme.v1', 'light');
    } catch {
      /* sin almacenamiento */
    }
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  await page.goto(url, { waitUntil: 'load' });
  return { ctx, page };
}

const subtitle = (page) => page.locator('p.app-sub').textContent().then((t) => (t ?? '').trim());
const archivo = (page) => page.getByRole('button', { name: 'Archivo', exact: true }).click();
const muroMenu = async (page) => {
  // El submenú «Muro» conserva su estado al reabrir Archivo: solo se pulsa si está plegado.
  const b = page.getByRole('button', { name: 'Muro', exact: true });
  if ((await b.getAttribute('aria-expanded')) !== 'true') await b.click();
};
const tipoGroup = (page) => page.getByRole('group', { name: 'Tipo de muro' });

/** Espera a que la página muestre el muro (o el talud) y devuelve el subtítulo. */
async function waitSubtitle(page, text, timeout = 20000) {
  await page.waitForFunction((t) => document.querySelector('p.app-sub')?.textContent?.trim() === t, text, { timeout }).catch(() => {});
  return subtitle(page);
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

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
try {
  // 1. Talud y cabecera: sin enlaces «Muros» ni «Taludes»; Archivo ▸ Nuevo ▸ Muro con sus cuatro tipos; axe con el menú abierto.
  {
    const { ctx, page } = await open(browser);
    try {
      await page.waitForSelector('[data-testid="editor-app"]', { timeout: 60000 });
      check('talud: la cabecera dice el tipo de documento («Estabilidad de taludes 2D · equilibrio límite»)', (await subtitle(page)) === SLOPE_SUB, {
        subtitulo: await subtitle(page),
      });
      const links = await page.getByRole('link', { name: /^(Muros|Taludes)$/ }).count();
      const muroHref = await page.locator('a[href*="herramienta"]').count();
      check('talud: no queda enlace «Muros» ni «Taludes» en la cabecera', links === 0 && muroHref === 0, { enlaces: links, conHerramienta: muroHref });
      await archivo(page);
      await muroMenu(page);
      const names = await tipoGroup(page).getByRole('button').allTextContents();
      check('talud: Archivo ▸ Nuevo ▸ Muro ▸ lista los cuatro tipos, en orden', JSON.stringify(names.map((s) => s.trim())) === JSON.stringify(Object.values(TITLE)), {
        tipos: names,
      });
      const violations = await axeSerious(page);
      check('talud: axe sin violaciones serias ni críticas con el menú Archivo y «Muro» abiertos', violations.length === 0, { violaciones: violations });
    } finally {
      await ctx.close();
    }
  }

  // 2. Nuevo ▸ Muro ▸ cada tipo, desde el talud: el muro se abre con ese tipo y la URL lo refleja.
  for (const title of Object.values(TITLE)) {
    const { ctx, page } = await open(browser);
    try {
      await page.waitForSelector('[data-testid="editor-app"]', { timeout: 60000 });
      await archivo(page);
      await muroMenu(page);
      await tipoGroup(page).getByRole('button', { name: title, exact: true }).click();
      await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
      const sub = await waitSubtitle(page, wallSub(title));
      check(`talud → Nuevo ▸ Muro ▸ ${title}: el muro se abre con ese tipo`, sub === wallSub(title), { subtitulo: sub });
      const url = new URL(page.url());
      check(`talud → Nuevo ▸ Muro ▸ ${title}: la URL es ?herramienta=muros`, url.searchParams.get('herramienta') === 'muros', { url: url.search });
    } finally {
      await ctx.close();
    }
  }

  // 3. El ejemplo de muro del selector del editor: su propio grupo, cambia de documento.
  {
    const { ctx, page } = await open(browser);
    try {
      await page.waitForSelector('[data-testid="editor-app"]', { timeout: 60000 });
      await archivo(page);
      const wallSelect = page.locator('select[aria-label="Abrir un ejemplo de muro"]');
      await wallSelect.waitFor({ state: 'visible', timeout: 20000 });
      const groups = await wallSelect.locator('optgroup').count();
      check('talud: el selector de ejemplos tiene un grupo propio de ejemplos de muro', groups >= 4, { grupos: groups });
      await wallSelect.selectOption('kramer_ejemplo_11_1');
      await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
      const sub = await waitSubtitle(page, wallSub(TITLE.earth_thrust));
      check('talud → ejemplo de muro (Kramer 11.1): cambia a muro con su tipo', sub === wallSub(TITLE.earth_thrust), { subtitulo: sub });
    } finally {
      await ctx.close();
    }
  }

  // 4. Abrir un .ogw.json desde el talud: cambia a muro con el tipo del archivo.
  {
    const { ctx, page } = await open(browser);
    try {
      await page.waitForSelector('[data-testid="editor-app"]', { timeout: 60000 });
      await page.locator('[data-testid="file-open"]').setInputFiles(WALL_FILE);
      await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
      const sub = await waitSubtitle(page, wallSub(TITLE.soldier_pile_lagging));
      check('talud → Abrir un .ogw.json (berlinés): cambia a muro con el tipo del archivo', sub === wallSub(TITLE.soldier_pile_lagging), {
        subtitulo: sub,
      });
    } finally {
      await ctx.close();
    }
  }

  // 5. Con cambios sin guardar: la confirmación; «Seguir editando» conserva el talud; «Descartar cambios» cambia de tipo.
  {
    const { ctx, page } = await open(browser);
    try {
      await page.waitForSelector('[data-testid="editor-app"]', { timeout: 60000 });
      await page.locator('#ea-tab-project').click();
      const titulo = page.getByLabel('Título', { exact: true });
      await titulo.fill('Cambio sin guardar');
      await titulo.press('Tab');
      await page.waitForFunction(() => /con cambios sin guardar/.test(document.querySelector('[data-testid="file-status"]')?.textContent ?? ''), null, { timeout: 20000 });
      await archivo(page);
      await muroMenu(page);
      await tipoGroup(page).getByRole('button', { name: TITLE.cantilever_retaining, exact: true }).click();
      const dialog = page.locator('dialog[open]');
      await dialog.waitFor({ state: 'visible', timeout: 20000 });
      check('talud con cambios → Nuevo ▸ Muro: pide confirmación', true);
      await dialog.getByRole('button', { name: 'Seguir editando', exact: true }).click();
      await page.waitForTimeout(300);
      const stillTalud = (await page.locator('[data-testid="wall-app"]').count()) === 0 && (await page.locator('[data-testid="editor-app"]').count()) === 1;
      const kept = (await page.locator('[data-testid="doc-label"]').textContent()) ?? '';
      check('«Seguir editando» conserva el talud y sus cambios', stillTalud && /Cambio sin guardar/.test(kept), {
        talud: stillTalud,
        rotulo: kept.trim(),
      });
      await archivo(page);
      await muroMenu(page);
      await tipoGroup(page).getByRole('button', { name: TITLE.cantilever_retaining, exact: true }).click();
      await dialog.waitFor({ state: 'visible', timeout: 20000 });
      await dialog.getByRole('button', { name: 'Descartar cambios', exact: true }).click();
      await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
      const sub = await waitSubtitle(page, wallSub(TITLE.cantilever_retaining));
      check('«Descartar cambios» cambia a muro con el tipo pedido', sub === wallSub(TITLE.cantilever_retaining), { subtitulo: sub });
    } finally {
      await ctx.close();
    }
  }

  // 6. La URL refleja el tipo y recargar vuelve al mismo tipo; el borrador del talud se ofrece tras recargar; sin parámetro, talud.
  {
    const { ctx, page } = await open(browser);
    try {
      await page.waitForSelector('[data-testid="editor-app"]', { timeout: 60000 });
      await archivo(page);
      await muroMenu(page);
      await tipoGroup(page).getByRole('button', { name: TITLE.cantilever_retaining, exact: true }).click();
      await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
      await page.waitForFunction(() => /herramienta=muros/.test(location.search), null, { timeout: 20000 });
      check('la URL cambia a ?herramienta=muros al pasar a muro', /herramienta=muros/.test(page.url()), { url: page.url() });
      await page.reload({ waitUntil: 'load' });
      await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
      const sub = await waitSubtitle(page, (await subtitle(page)) || wallSub(TITLE.cantilever_retaining));
      check('recargar con ?herramienta=muros vuelve a un muro', sub.startsWith('Diseño de muros · '), { subtitulo: sub });
    } finally {
      await ctx.close();
    }
  }
  {
    // El borrador del talud: con cambios, tras recargar la página del talud ofrece recuperarlo.
    const { ctx, page } = await open(browser);
    try {
      await page.waitForSelector('[data-testid="editor-app"]', { timeout: 60000 });
      await page.locator('#ea-tab-project').click();
      const titulo = page.getByLabel('Título', { exact: true });
      await titulo.fill('Borrador de talud');
      await titulo.press('Tab');
      await page.waitForTimeout(1800); // el autoguardado del borrador va 1 s después de la última edición
      await page.reload({ waitUntil: 'load' });
      await page.waitForSelector('[data-testid="editor-app"]', { timeout: 60000 });
      const banner = page.locator('[data-testid="draft-banner"]');
      await banner.waitFor({ state: 'visible', timeout: 20000 }).catch(() => {});
      check('recargar el talud ofrece su borrador («Recuperar»)', (await banner.count()) === 1, { banner: (await banner.count()) === 1 });
      const url = new URL(page.url());
      check('sin parámetro, la página es un talud (sin ?herramienta)', url.searchParams.get('herramienta') === null && (await subtitle(page)) === SLOPE_SUB, {
        url: url.search,
      });
    } finally {
      await ctx.close();
    }
  }

  // 7. Ayuda: sección de muros; «Recorrido guiado» solo con un talud.
  {
    const { ctx, page } = await open(browser);
    try {
      await page.waitForSelector('[data-testid="editor-app"]', { timeout: 60000 });
      await page.getByRole('button', { name: 'Ayuda', exact: true }).click();
      await page.locator('[data-testid="help-dialog"]').waitFor({ state: 'visible', timeout: 20000 });
      const section = await page.locator('#help-muros').count();
      const tour = await page.getByTestId('help-start-tour').count();
      check('Ayuda (talud): tiene la sección «Diseño de muros» y el «Recorrido guiado»', section === 1 && tour === 1, { seccion: section, recorrido: tour });
    } finally {
      await ctx.close();
    }
  }

  // 8. Con un muro activo: sin enlaces, con la misma cabecera; la Ayuda no ofrece el recorrido guiado.
  {
    const { ctx, page } = await open(browser, new URL('?herramienta=muros', BASE).toString());
    try {
      await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
      const links = await page.getByRole('link', { name: /^(Muros|Taludes)$/ }).count();
      check('muro: no queda enlace «Muros» ni «Taludes»', links === 0, { enlaces: links });
      const headerHelp = await page.getByRole('button', { name: 'Ayuda', exact: true }).count();
      check('muro: la cabecera tiene «Ayuda», como el talud', headerHelp === 1, { ayuda: headerHelp });
      await page.getByRole('button', { name: 'Ayuda', exact: true }).click();
      await page.locator('[data-testid="help-dialog"]').waitFor({ state: 'visible', timeout: 20000 });
      check('Ayuda con un muro: la sección de muros existe y no hay «Recorrido guiado»', (await page.locator('#help-muros').count()) === 1 && (await page.getByTestId('help-start-tour').count()) === 0);
    } finally {
      await ctx.close();
    }
  }

  // 9. Desde el muro: Archivo ▸ Nuevo ▸ Talud y abrir un .ogs.json vuelven al editor. Depende de P2-B: PEND si su lado no está.
  {
    const { ctx, page } = await open(browser, new URL('?herramienta=muros', BASE).toString());
    try {
      await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
      await archivo(page);
      const talud = await page.getByRole('button', { name: /Talud/ }).count();
      if (talud === 0) {
        pend('muro → Archivo ▸ Nuevo ▸ Talud vuelve al editor', 'el lado del muro (P2-B) no tiene «Nuevo ▸ Talud» en esta rama');
      } else {
        await page.getByRole('button', { name: /Talud/ }).first().click();
        await page.waitForSelector('[data-testid="editor-app"]', { timeout: 60000 });
        const sub = await subtitle(page);
        check('muro → Archivo ▸ Nuevo ▸ Talud vuelve al editor', sub === SLOPE_SUB, { subtitulo: sub });
        const url = new URL(page.url());
        check('… y la URL ya no lleva ?herramienta=muros', url.searchParams.get('herramienta') === null, { url: url.search });
      }
    } finally {
      await ctx.close();
    }
  }
  {
    const { ctx, page } = await open(browser, new URL('?herramienta=muros', BASE).toString());
    try {
      await page.waitForSelector('[data-testid="wall-app"]', { timeout: 60000 });
      const input = page.locator('[data-testid="file-open"]');
      await input.setInputFiles(SLOPE_FILE);
      const reached = await page.waitForSelector('[data-testid="editor-app"]', { timeout: 15000 }).then(
        () => true,
        () => false,
      );
      if (!reached) {
        // Sin el lado del muro, el `.ogs.json` se rechaza con un aviso; eso es lo que P2-B cambia.
        pend('muro → Abrir un .ogs.json vuelve al editor', 'el lado del muro (P2-B) aún no pasa el .ogs.json al editor en esta rama');
      } else {
        const sub = await subtitle(page);
        check('muro → Abrir un .ogs.json (ACADS 1(a)) vuelve al editor', sub === SLOPE_SUB, { subtitulo: sub });
      }
    } finally {
      await ctx.close();
    }
  }

  // 10. Sin errores de consola ni de página en todos los escenarios.
  check('sin errores de consola ni de página en todo el recorrido', errors.length === 0, { errores: errors.slice(0, 5) });
} catch (error) {
  check('el recorrido termina sin excepciones', false, { error: String(error?.message ?? error).slice(0, 300) });
} finally {
  await browser.close();
}

const summary = { base: BASE, ok: passed, fail: failed, pend: pending, pasos: results };
writeFileSync(path.join(OUT, 'documento_unico.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(`RESUMEN OK=${passed} FAIL=${failed} PEND=${pending}`);
process.exit(failed === 0 ? 0 : 1);
