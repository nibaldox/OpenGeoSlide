// M1 W3 (E18l §2 y §5; RM1-B-06, RM1-C-01, RM1-A-07 y RM1-C-02) · los avisos de juntas desde la interfaz, con el motor WASM.
// Modelo A («Escalón de junta»): una familia con A = B. Modelo B: el mismo con una segunda familia de igual buzamiento y sentido y otra
// resistencia (la nota `joint_tie`). En cada uno:
//  1. antes de calcular, Diagnósticos muestra el aviso local (`editor.joint_step` o `editor.joint_tie`) con la ruta a la familia;
//  2. «Comprobar» calcula con el WASM: el resultado trae el aviso del motor, y la CLI del mismo archivo lo emite también;
//  3. después de calcular, Diagnósticos lista el aviso del motor (aviso, con su ruta a materiales), y «Avisos del análisis» de Resultados lo muestra;
//  4. el PDF lo trae entre sus avisos.
// Necesita OGS_V08_ENGINE=1 (el WASM y la CLI con la 0.8), pdftotext (poppler) y un vite preview. Uso: ver m1_lib.mjs.
import { lib, HAS_ENGINE, writeModel, startM1 } from './m1_lib.mjs';
import { finish } from './m1_panel_lib.mjs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const { launchTap, openFile, step, checkReport, SHOTS } = lib;

if (!HAS_ENGINE) {
  console.log('PENDIENTE (OGS_V08_ENGINE): este recorrido necesita el motor WASM con la 0.8');
  process.exit(0);
}

// El modelo de la lente B, tal cual (E18m / RM1-F W3): un talud con una familia de juntas con A = B (escalón).
const ESCALON = JSON.parse(
  '{"format":"opengeoslide","version":"0.8","meta":{"id":"clean-threshold","title":"Escalón de junta"},"units":"SI","materials":[{"id":"soil","name":"Soil","model":"mohr_coulomb","unit_weight":20,"unit_weight_sat":null,"ru":null,"cohesion":3.15,"friction_angle":20.500176060137115,"joints":[{"dip":51,"dip_direction":"left","a":3,"b":3,"strength":{"model":"mohr_coulomb","cohesion":0,"friction_angle":0}}]}],"regions":[{"material":"soil","polygon":[[20,20],[20,25],[30,25],[50,35],[70,35],[70,20]]}],"slope":{"direction":"right_to_left"},"analysis":{"methods":["bishop"],"slices":50,"tolerance":0.00001,"max_iterations":500,"min_m_alpha":0.2,"surface":{"type":"circle","xc":31.099975477662454,"yc":49.91061481259505,"r":24.934888738330855}}}',
);
// Modelo B: el mismo, con una segunda familia de igual buzamiento y sentido (51°, a la izquierda) y otra resistencia.
const EMPATE = structuredClone(ESCALON);
EMPATE.materials[0].joints.push({ dip: 51, dip_direction: 'left', a: 10, b: 30, strength: { model: 'mohr_coulomb', cohesion: 1, friction_angle: 10 } });

// Textos (E18l §2 y §5), tal como los muestra la web.
const LOCAL_STEP = 'Escalón (A = B): el FS puede cambiar varios por ciento con el número de dovelas';
const ENGINE_STEP = 'Una familia de juntas con A = B (escalón) gobierna parte de la base';
const LOCAL_TIE = 'Las familias 1 y 2 tienen la misma orientación';
const ENGINE_TIE = 'En parte de la base, dos familias de juntas forman el mismo ángulo con la base';

const issues = (page) =>
  page.$$eval('li.ep-issue-item', (l) =>
    l.map((li) => ({
      badge: li.querySelector('.ep-badge')?.textContent?.trim() ?? '',
      text: (li.textContent ?? '').replace(/\s+/g, ' ').trim(),
      detail: li.querySelector('details p')?.textContent ?? '',
    })),
  );
const warningsList = (page) => page.locator('[aria-label="Avisos del análisis"]').first().textContent().then((t) => (t ?? '').replace(/\s+/g, ' '));

// Imprime el PDF con «Informe PDF» (botón de la barra), como m1_lienzo_descargas.
const downloadPdf = async (page, name) => {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByRole('button', { name: 'Informe PDF', exact: true }).click()]);
  const file = path.join(SHOTS, `m1-escalon-${name}-${Date.now()}.pdf`);
  await dl.saveAs(file);
  return spawnSync('pdftotext', [file, '-'], { encoding: 'utf8' }).stdout ?? '';
};

/** Recorre un modelo con un aviso de juntas esperado y comprueba los cuatro puntos del encargo. */
async function recorrer(page, tag, { model, file, localText, localPath, engineCode, engineText, enginePath }) {
  await openFile(page, file);
  await page.locator('#view-results').click();
  await page.waitForSelector('li.ep-issue-item', { timeout: 20000 });

  // 1. Antes de calcular
  const before = await issues(page);
  const local = before.find((i) => i.text.includes(localText));
  step(`${tag}: antes de calcular, Diagnósticos muestra el aviso local (editor.${engineCode}) como aviso, con su ruta`, !!local && local.badge === 'Aviso' && local.detail.includes(`editor.${engineCode}`) && local.detail.includes(localPath), {
    lista: before.map((i) => i.text).slice(0, 5),
    ruta: local?.detail ?? null,
  });

  // 2. Calcular con el motor WASM y comparar con la CLI del mismo archivo
  const report = await checkReport(page);
  const avisos = (report.results ?? []).flatMap((r) => (r.warnings ?? []).map((c) => `${r.method}:${c}`));
  step(`${tag}: el motor WASM calcula y el resultado trae ${engineCode}`, !report.error && avisos.some((a) => a.endsWith(`:${engineCode}`)), { error: report.error, avisos });
  const cli = lib.cli(file);
  const cliTrae = cli.code === 0 && cli.results.some((r) => (r.warnings ?? []).includes(engineCode));
  step(`${tag}: la CLI del mismo archivo emite ${engineCode}`, cliTrae, { code: cli.code, out: cli.out.slice(0, 200) });

  // 3. Diagnósticos y «Avisos del análisis» después de calcular
  await page.locator('#view-results').click();
  await page.waitForTimeout(400);
  const after = await issues(page);
  const engine = after.find((i) => i.text.includes(engineText));
  step(`${tag}: después de calcular, Diagnósticos lista el aviso del motor (aviso, con ruta a materiales)`, !!engine && engine.badge === 'Aviso' && engine.detail.includes(engineCode) && engine.detail.includes(enginePath), {
    ruta: engine?.detail ?? null,
  });
  step(`${tag}: el aviso local sigue en Diagnósticos junto al del motor`, after.some((i) => i.text.includes(localText)));
  const wl = await warningsList(page);
  step(`${tag}: «Avisos del análisis» de Resultados muestra el texto del motor`, wl.includes(engineText), { wl: wl.slice(0, 200) });

  // 4. PDF
  const pdf = await downloadPdf(page, tag);
  const flat = pdf.replace(/\s+/g, ' ');
  step(`${tag}: el PDF trae el aviso ${engineCode} entre sus avisos`, flat.includes(engineText), { bytes: pdf.length });
}

const { browser, page } = await launchTap({ colorScheme: 'light', theme: 'light' });
await startM1(page, { engine: true });

const fileA = writeModel('m1-escalon-a', ESCALON);
const fileB = writeModel('m1-escalon-empate', EMPATE);

await recorrer(page, 'escalón', {
  model: ESCALON,
  file: fileA,
  localText: LOCAL_STEP,
  localPath: '/materials/0/joints/0/b',
  engineCode: 'joint_step',
  engineText: ENGINE_STEP,
  enginePath: '/materials',
});
await recorrer(page, 'empate', {
  model: EMPATE,
  file: fileB,
  localText: LOCAL_TIE,
  localPath: '/materials/0/joints/1/dip',
  engineCode: 'joint_tie',
  engineText: ENGINE_TIE,
  enginePath: '/materials',
});

await finish(browser, page);
