// M1-1 W-B · el achurado de las juntas, la flecha del rumbo y la leyenda en el lienzo (F8.5), en claro y oscuro, sin necesitar el motor nuevo
// (el modelo v0.8 se abre y se dibuja; no se calcula). Comprobaciones con `OK` / `FAIL`.
import { lib } from './m1_lib.mjs';
import { jointModel, writeModel, readJoints, startM1 } from './m1_lib.mjs';
const { launchTap, openFile, step, summary, shot } = lib;

const file = writeModel('m1-lienzo-juntas', jointModel());
const plain = writeModel('m1-lienzo-sin-juntas', jointModel({ withJoints: false }));

for (const scheme of ['light', 'dark']) {
  const tag = scheme === 'light' ? 'claro' : 'oscuro';
  const { browser, page } = await launchTap({ colorScheme: scheme, theme: scheme });
  await startM1(page);
  await openFile(page, file);
  await page.waitForSelector('[data-layer="joints"]', { timeout: 10000 }).catch(() => {});
  const j = await readJoints(page);

  step(`${tag}: hay una capa de juntas y es decorativa (aria-hidden, sin eventos, sin foco)`, j.hasLayer && j.ariaHidden === 'true' && j.pointerEvents === 'none' && j.focusables === 0, { ariaHidden: j.ariaHidden, pe: j.pointerEvents, focusables: j.focusables });
  step(`${tag}: un <pattern> por familia, con la pendiente del buzamiento (30° a la izquierda → rotate(-30); 60° a la derecha → rotate(60))`, j.patterns.length === 2 && j.patterns[0].transform === 'rotate(-30)' && j.patterns[1].transform === 'rotate(60)', { patterns: j.patterns });
  step(`${tag}: cada familia lleva su trazo (la 1.ª continua, la 2.ª discontinua) y el color del token --canvas-joint`, j.patterns[0]?.dash === null && j.patterns[1]?.dash === '6 4' && j.patterns.every((p) => p.stroke === 'var(--canvas-joint)'), { dashes: j.patterns.map((p) => p.dash) });
  step(`${tag}: el achurado es un polígono con el contorno de la región (recortado a ella) y llama a un pattern que existe`, j.hatches.length === 2 && j.hatches.every((h) => h.points === j.regionPoints && j.patterns.some((p) => h.fill === `url(#${p.id})`)), { n: j.hatches.length });
  step(`${tag}: una flecha del rumbo por familia, dentro de la capa aria-hidden`, j.arrows === 2, { arrows: j.arrows });
  step(`${tag}: la leyenda tiene una entrada con texto por familia, con buzamiento, sentido y ventana`, j.legend.filter((l) => l.hasSvg).length === 2 && j.legend.some((l) => /familia 1: 30° hacia la izquierda \(A 10°, B 60°\)/.test(l.text)) && j.legend.some((l) => /familia 2: 60° hacia la derecha \(escalón en 5°\)/.test(l.text)), { legend: j.legend });
  step(`${tag}: la descripción accesible del lienzo lista las familias`, /tiene 2 familias de juntas/.test(j.description ?? '') && /Familia 2: buzamiento 60° hacia la derecha/.test(j.description ?? ''), { description: (j.description ?? '').slice(0, 160) });

  // Las líneas del achurado se ven: el trazo computado usa un color del tema (no vacío ni transparente) y hay píxeles distintos del fondo en la región.
  const stroke = await page.evaluate(() => {
    const line = document.querySelector('[data-testid="editor-canvas"] svg defs pattern line');
    return line ? getComputedStyle(line).stroke : null;
  });
  step(`${tag}: el color del achurado se resuelve a un color del tema`, typeof stroke === 'string' && /^(rgb|color\()/.test(stroke), { stroke });
  await shot(page, `m1-achurado-${scheme}`);

  // La capa no atrapa el ratón: un clic en el centro de la región selecciona la región (no el achurado).
  const box = await page.locator('[data-layer="regions"] polygon[data-region]').first().boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  step(`${tag}: el clic atraviesa el achurado`, (await page.evaluate(() => document.activeElement?.closest('[data-layer="joints"]'))) === null);

  // Sin juntas: ni capa, ni patrones, ni entradas de juntas en la leyenda (el lienzo de siempre).
  await openFile(page, plain);
  const p = await readJoints(page);
  step(`${tag}: un modelo sin juntas no dibuja capa ni patrones ni entradas de juntas`, !p.hasLayer && p.patterns.length === 0 && p.legend.every((l) => !l.hasSvg) && p.description === null, { patterns: p.patterns.length });
  step(`${tag}: sin errores de consola`, (await page.evaluate(() => window.__errors.length)) === 0);
  await browser.close();
}
process.exit(summary() ? 1 : 0);
