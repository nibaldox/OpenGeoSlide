// MB3-E15 E15-4 · la fuente de las hipótesis de la 0.2 (voladizo, empuje sísmico y tablestaca) usa el mismo `SourceText` del berlinés
// (MB3-E14 C1-1): los identificadores literales van en <code> (con `Sub` se volvían subíndices: `medium_dense` se veía «medium» y «dense» debajo) y los
// símbolos de una letra (`K_A`, `P_ap`) conservan su subíndice.

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { wallWasmBuilt } from './realWasm';
import { RetainingResults, SheetResults, ThrustResults } from './Results02';
import type { WallAssumption, WallEarthThrustReport, WallRetainingReport, WallSheetPileReport } from './types';
import { realReport } from './views/testReports';

const SOURCE = 'FHWA-IF-99-015 §5.2.4 (P_ap = 0,65·K_A·γ·H²); dato del documento (interface.base_adhesion), suelo "sand_and_gravel", densidad "medium_dense"';
const patch = (assumptions: readonly WallAssumption[]): WallAssumption[] => [{ ...assumptions[0]!, source: SOURCE }, ...assumptions.slice(1)];
const cell = (html: string): string => /<td class="wall-source">([^]*?)<\/td>/.exec(html)![1]!;
const visible = (html: string): string => html.replace(/<[^>]*>/g, '').replace(/&quot;/g, '"');

function checkCell(html: string): void {
  const c = cell(html);
  expect(c).toContain('<code>interface.base_adhesion</code>');
  expect(c).toContain('<code>sand_and_gravel</code>');
  expect(c).toContain('<code>medium_dense</code>');
  expect(c).toContain('P<sub>ap</sub> = 0,65·K<sub>A</sub>·γ·H²');
  // ningún «_» a la vista fuera de <code>
  expect(c.replace(/<code>[^<]*<\/code>/g, '')).not.toMatch(/_/);
  expect(visible(c)).toContain('medium_dense');
}

describe.skipIf(!wallWasmBuilt)('0.2: «Hipótesis» con la fuente literal (MB3-E15 E15-4)', () => {
  it('voladizo', async () => {
    const report = (await realReport('craig_ejemplo_6_4')) as WallRetainingReport;
    const html = renderToStaticMarkup(createElement(RetainingResults, { report: { ...report, assumptions: patch(report.assumptions) }, selectedCase: null, onSelectCase: () => undefined }));
    checkCell(html);
  });
  it('tablestaca en voladizo', async () => {
    const report = (await realReport('das_tablestaca')) as WallSheetPileReport;
    checkCell(renderToStaticMarkup(createElement(SheetResults, { report: { ...report, assumptions: patch(report.assumptions) } })));
  });
  it('empuje sísmico', async () => {
    const report = (await realReport('kramer_ejemplo_11_1')) as WallEarthThrustReport;
    checkCell(renderToStaticMarkup(createElement(ThrustResults, { report: { ...report, assumptions: patch(report.assumptions) } })));
  });
});

describe.skipIf(!wallWasmBuilt)('0.2: la justificación del usuario va literal (MB3-E16 E16-3)', () => {
  const JUSTIFICATION = 'ensayo_a_campo, 1_000 kPa y γ_w';
  const withJustification = (assumptions: readonly WallAssumption[]): WallAssumption[] => [{ ...assumptions[0]!, source: `${SOURCE}; justificación del documento: ${JUSTIFICATION}` }, ...assumptions.slice(1)];
  it('voladizo, tablestaca y empuje sísmico: span.wall-user-text sin <sub> ni <code>, y lo anterior sigue con SourceText', async () => {
    const retaining = (await realReport('craig_ejemplo_6_4')) as WallRetainingReport;
    const sheet = (await realReport('das_tablestaca')) as WallSheetPileReport;
    const thrust = (await realReport('kramer_ejemplo_11_1')) as WallEarthThrustReport;
    const htmls = [
      renderToStaticMarkup(createElement(RetainingResults, { report: { ...retaining, assumptions: withJustification(retaining.assumptions) }, selectedCase: null, onSelectCase: () => undefined })),
      renderToStaticMarkup(createElement(SheetResults, { report: { ...sheet, assumptions: withJustification(sheet.assumptions) } })),
      renderToStaticMarkup(createElement(ThrustResults, { report: { ...thrust, assumptions: withJustification(thrust.assumptions) } })),
    ];
    for (const html of htmls) {
      const c = cell(html);
      expect(c.endsWith(`<span class="wall-user-text">${JUSTIFICATION}</span>`), c).toBe(true);
      checkCell(html.replace(/<span class="wall-user-text">[^]*?<\/span>/, ''));
      expect(c.match(/<span class="wall-user-text">([^]*?)<\/span>/)![1]).not.toMatch(/<(sub|code)\b/);
    }
  });
});
