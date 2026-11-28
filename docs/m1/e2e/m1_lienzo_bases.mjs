// M1-1 W-B · las bases gobernadas por una junta (F8.10, t < 1) en la superficie crítica del lienzo, con el MOTOR REAL con la 0.8 (fase B):
// un trazo discontinuo con una marca hacia afuera (no depende del color) y una entrada con texto en la leyenda. Los índices que dibuja el lienzo
// deben ser los de las entradas `law: "joint"` con `rock_fraction < 1` del informe del motor. Comprobaciones con `OK` / `FAIL`.
// Necesita OGS_V08_ENGINE=1 (sin él sale con un aviso y código 0: la fase A no tiene el motor).
import { lib, HAS_ENGINE, jointModel, writeModel, startM1, governedOf } from './m1_lib.mjs';
const { launchTap, openFile, step, summary, shot, checkReport } = lib;

if (!HAS_ENGINE) {
  console.log('PENDIENTE (OGS_V08_ENGINE): este recorrido necesita el motor con la 0.8 (WASM y OGS_BIN de la fase B)');
  process.exit(0);
}
const joints = writeModel('m1-bases-juntas', jointModel({ soft: true }));
const plain = writeModel('m1-bases-sin-juntas', jointModel({ withJoints: false }));

for (const scheme of ['light', 'dark']) {
  const tag = scheme === 'light' ? 'claro' : 'oscuro';
  const { browser, page } = await launchTap({ colorScheme: scheme, theme: scheme });
  await startM1(page, { engine: true });
  await openFile(page, joints);
  const report = await checkReport(page);
  step(`${tag}: el motor devuelve un informe (sin error)`, Array.isArray(report.results) && report.results.length > 0, { error: report.error });
  const converged = (report.results ?? []).filter((r) => r.status === 'converged');
  const expected = converged.map(governedOf);
  step(`${tag}: el informe trae entradas \`joint\` con t < 1 (el modelo está hecho para que haya)`, expected.some((e) => e.length > 0), { gobernadas: expected.map((e) => e.length) });

  // Lo que dibuja el lienzo (método mostrado: el que rige el HUD).
  const dom = await page.evaluate(() => {
    const layer = document.querySelector('[data-layer="result"]');
    const marks = [...(layer?.querySelectorAll('[data-governed-base]') ?? [])].map((g) => ({
      index: Number(g.getAttribute('data-governed-base')),
      t: Number(g.getAttribute('data-rock-fraction')),
      dash: g.querySelector('line[stroke-dasharray]')?.getAttribute('stroke-dasharray') ?? null,
      lines: g.querySelectorAll('line').length,
    }));
    return { hidden: layer?.getAttribute('aria-hidden'), pe: layer?.getAttribute('pointer-events'), marks, surface: Boolean(layer?.querySelector('[data-critical-surface]')) };
  });
  const got = dom.marks.map((m) => m.index).sort((a, b) => a - b);
  step(`${tag}: la capa del resultado marca exactamente las bases gobernadas de un método del informe`, expected.some((e) => JSON.stringify(e) === JSON.stringify(got)) && got.length > 0, { dibujadas: got, esperadas: expected });
  step(`${tag}: cada marca tiene el trazo discontinuo (4 4) y su marca hacia afuera, y la fracción de roca es < 1`, dom.marks.length > 0 && dom.marks.every((m) => m.dash === '4 4' && m.lines === 3 && m.t < 1), { marcas: dom.marks.slice(0, 3) });
  step(`${tag}: la superficie crítica se dibuja y la capa sigue siendo decorativa (aria-hidden, sin eventos)`, dom.surface && dom.hidden === 'true' && dom.pe === 'none');
  const legend = await page.locator('ul.legend[aria-label="Leyenda de la sección"] li').allInnerTexts();
  step(`${tag}: la leyenda dice «Base gobernada por una junta» con su trazo en el texto, y las familias de juntas`, legend.some((t) => /Base gobernada por una junta \(superficie discontinua con una marca hacia afuera\)/.test(t)) && legend.filter((t) => /^Juntas de /.test(t.trim())).length === 2, { legend });
  await shot(page, `m1-bases-${scheme}`);

  // Un modelo sin juntas no marca nada ni agrega la entrada.
  await openFile(page, plain);
  await checkReport(page);
  const none = await page.evaluate(() => ({ marks: document.querySelectorAll('[data-governed-base]').length, legend: [...document.querySelectorAll('ul.legend[aria-label="Leyenda de la sección"] li')].map((li) => li.textContent.trim()) }));
  step(`${tag}: sin juntas no hay marcas ni entrada de base gobernada`, none.marks === 0 && none.legend.every((t) => !/gobernada|^Juntas de/.test(t)), none);
  step(`${tag}: sin errores del motor ni de consola`, (await page.evaluate(() => window.__errors.length)) === 0);
  await browser.close();
}
process.exit(summary() ? 1 : 0);
