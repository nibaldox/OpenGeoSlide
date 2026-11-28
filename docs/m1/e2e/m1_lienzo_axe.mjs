// M1-1 W-B · axe (serious y critical = 0) en el lienzo con juntas, en claro y oscuro, con la plantilla de `iw_h_axe.mjs`: el achurado, las flechas y la
// leyenda con sus muestras. Sin resultado corre sin el motor nuevo; con OGS_V08_ENGINE=1 agrega el lienzo con la superficie y las bases gobernadas.
// Necesita axe-core en $TMPDIR/x8-ux/node_modules.
import { lib, HAS_ENGINE, jointModel, writeModel, startM1 } from './m1_lib.mjs';
const { launchTap, openFile, tab, step, summary, shot, axe, checkReport } = lib;

const joints = writeModel('m1-axe-juntas', jointModel({ residual: true }));
for (const scheme of ['light', 'dark']) {
  const tag = scheme === 'light' ? 'claro' : 'oscuro';
  const { browser, page } = await launchTap({ colorScheme: scheme, theme: scheme });
  await startM1(page, { engine: HAS_ENGINE });
  await openFile(page, joints);
  const vw = async (name, fn) => { await fn(); await page.waitForTimeout(250); await shot(page, `m1-axe-${scheme}-${name}`); await axe(page, `${name} (${tag})`); };
  step(`${tag}: el lienzo trae el achurado y la leyenda de juntas antes de medir`, (await page.locator('[data-layer="joints"]').count()) === 1 && (await page.locator('ul.legend[aria-label="Leyenda de la sección"] svg.hatch-joint').count()) === 2);
  await vw('lienzo-con-juntas', async () => {});
  await vw('materiales-con-juntas', async () => { await tab(page, 'Materiales'); });
  await vw('analisis-estado-residual', async () => { await tab(page, 'Análisis'); });
  if (HAS_ENGINE) {
    await vw('lienzo-con-juntas-y-resultado', async () => { await checkReport(page); await page.evaluate(() => window.scrollTo(0, 0)); });
    step(`${tag}: el resultado marca bases gobernadas por una junta`, (await page.locator('[data-governed-base]').count()) > 0);
  } else {
    console.log('PENDIENTE (OGS_V08_ENGINE): el lienzo con resultado y bases gobernadas necesita el motor con la 0.8');
  }
  step(`${tag}: sin errores del motor ni de consola`, (await page.evaluate(() => window.__errors.length)) === 0);
  await browser.close();
}
process.exit(summary() ? 1 : 0);
