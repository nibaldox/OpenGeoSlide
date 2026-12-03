// MB-E35.2: dónde la web muestra el aviso `rigid_wall_crossed` de un resultado real, con el nombre y el «n de m» del motor: la tabla de resultados, Diagnósticos, el informe
// (la sección «Avisos y notas» del PDF, que arma `buildReportContent`) y el CSV de resultados, que lista el código. El resultado es el del WASM real sobre el modelo con rol.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { analyzeWithWasm, slopeWasmBuilt } from '../bridge/slopeWasm.testutil';
import { issuesFromReport } from '../editor/app/diagnostics';
import { buildReportInput, resultsCsv, type EngineRun } from '../editor/app/reportInput';
import { openOgsJson, saveOgsJson } from '../io/ogsJson';
import { buildReportContent } from '../report/content';
import { ResultsTable } from '../ui/ResultsTable';
import { RIGID_WALL_CROSSED, rigidWallCrossedText } from './rigidWall';
import type { AnalysisReport } from './types';

const TEXT = rigidWallCrossedText({ name: 'Muro', crossed: 36, total: 52 });
const MODEL = {
  format: 'opengeoslide',
  version: '0.9',
  units: 'SI',
  materials: [
    { id: 'soil', name: 'Soil', model: 'mohr_coulomb', unit_weight: 20, cohesion: 3, friction_angle: 19.6 },
    { id: 'muro', name: 'Muro', role: 'rigid_wall', model: 'mohr_coulomb', unit_weight: 24, cohesion: 5000, friction_angle: 45 },
  ],
  regions: [
    { material: 'muro', polygon: [[20, 20], [20, 25], [30, 25], [45, 32.5], [45, 20]] },
    { material: 'soil', polygon: [[45, 20], [45, 32.5], [50, 35], [70, 35], [70, 20]] },
  ],
  slope: { direction: 'right_to_left' },
  analysis: { methods: ['bishop', 'spencer'], slices: 50, surface: { type: 'circle', xc: 29.54334963719809, yc: 53.63784815923435, r: 28.641487934160704 } },
};

async function run(): Promise<EngineRun> {
  const opened = openOgsJson(JSON.stringify(MODEL));
  expect(opened.issues.filter((i) => i.severity === 'error')).toEqual([]);
  const doc = opened.doc!;
  const json = saveOgsJson(doc);
  const report: AnalysisReport = await analyzeWithWasm(json);
  return { revision: 1, doc, json, sha256: 'a'.repeat(64), report, elapsedMs: 1, checkedAt: '2026-12-03T00:00:00.000Z' };
}

describe.skipIf(!slopeWasmBuilt)('MB-E35.2: el aviso del muro en cada lugar donde se listan los avisos', () => {
  it('la tabla de resultados lo muestra como nota de cada método, con el nombre y el «n de m» del motor', async () => {
    const r = await run();
    const html = (materials: typeof r.doc.materials | undefined) =>
      renderToStaticMarkup(createElement(ResultsTable, { report: r.report, elapsedMs: 1, shownMethod: 'bishop', onShowMethod: () => undefined, lengthUnit: 'm', materials }));
    const withModel = html(r.doc.materials).replace(/&#x27;/g, "'");
    expect(withModel.split(TEXT).length - 1, 'una nota por método').toBe(2);
    // Sin los materiales la tabla no inventa el nombre ni las cifras.
    expect(html(undefined)).not.toContain('36 de 52');
  });

  it('Diagnósticos: una incidencia del motor por método, con la ruta a la tarjeta del muro y el nombre del método', async () => {
    const r = await run();
    const issues = issuesFromReport(r.report, r.doc.materials).filter((i) => i.code === RIGID_WALL_CROSSED);
    expect(issues).toHaveLength(2);
    expect(issues.every((i) => i.severity === 'nota' && i.path === '/materials/1/role' && i.text.endsWith(TEXT))).toBe(true);
  });

  it('el informe (PDF) lista el aviso en «Avisos y notas» con el texto completo', async () => {
    const r = await run();
    const input = buildReportInput(r);
    expect(input.warnings.filter((w) => w.code === RIGID_WALL_CROSSED).map((w) => w.text)).toEqual([TEXT, TEXT]);
    const section = buildReportContent(input).sections.find((s) => s.id === 'warnings')!;
    const list = section.blocks.find((b) => b.kind === 'list') as { items: { severity: string; label: string; text: string }[] };
    const items = list.items.filter((i) => i.text === TEXT);
    expect(items.map((i) => i.severity)).toEqual(['nota', 'nota']);
    expect(new Set(items.map((i) => i.label)).size, 'una por método').toBe(2);
  });

  it('el CSV de resultados lista el código en la columna avisos de cada método (no el texto: el CSV lleva códigos)', async () => {
    const r = await run();
    const lines = resultsCsv(r.report, r.doc.units).trim().split('\r\n');
    const avisos = lines[0]!.split(',').indexOf('avisos');
    for (const line of lines.slice(1)) expect(line.split(',')[avisos]).toContain(RIGID_WALL_CROSSED);
  });
});
