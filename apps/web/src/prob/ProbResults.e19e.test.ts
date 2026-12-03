// E19e.2 y E19e.3 (RM2-F): el aviso `taylor_distribution_sensitive` con las dos PoF, y σ y límites que no se muestran como 0 ni como iguales,
// en la tarjeta y en la sección del informe PDF. Informe a mano (sin motor): las cifras son las del motor sobre la lente.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AnalysisReport, ProbVariableOut } from '../engine/types';
import type { ModelDoc } from '../editor/types';
import { probabilisticSection } from '../report/probContent';
import type { ReportBlock } from '../report/content';
import { ProbResults } from './ProbResults';
import { describeProbWarning } from './texts';

const text = (markup: string): string =>
  markup
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');

const doc = { units: 'SI', materials: [{ id: 'soil', name: 'Arcilla' }], analysis: { probabilistic: { variables: [] } } } as unknown as ModelDoc;

/** La lognormal angosta de la lente: Su = 50 kPa con σ nominal 5,77e-6 en [49,99999; 50,00001]. */
const narrow: ProbVariableOut = {
  id: 'su',
  target: { material: 'soil', param: 'undrained_strength' },
  dist: 'lognormal',
  value: 50,
  sd: 5.773502693728714e-6,
  lower: 49.99999,
  upper: 50.00001,
  effective_mean: 50,
  effective_sd: 5.773502693728714e-6,
  truncated: true,
};

function report(beta: { pof_normal: number; pof_lognormal: number }, warnings: string[], notAtMean = true): AnalysisReport {
  const taylor = {
    method: 'bishop', surface: { xc: 0, yc: 10, r: 12 }, status: 'converged', n_valid: 3, n_failed: 0, failures: [],
    fos: { at_model_values: 0.9619916981669255, sd: 1.1107e-7 },
    beta: { normal: -0.079, lognormal: -0.318, ...beta },
    taylor: {
      fos_at_model_values: 0.9619916981669255, sd: 1.1107e-7,
      terms: [{ variable: 'su', fos_plus: 0.9619916981669256, fos_minus: 0.9619916981669254, step_plus: 5.77e-6, step_minus: 5.77e-6, half_delta: 5.55e-8 }],
      ...(notAtMean ? { not_at_mean: [{ variable: 'su', value: 50, sd: 5.773502693728714e-6, effective_mean: 50, effective_sd: 5.773502693728714e-6 }] } : {}),
    },
    warnings,
  };
  return { engine: 'ogs-core test', results: [], probabilistic: { variables: [narrow], correlation: [[1]], warnings: [], reliability: { method: 'taylor', results: [taylor] } } } as unknown as AnalysisReport;
}

const html = (r: AnalysisReport): string => renderToStaticMarkup(createElement(ProbResults, { report: r, prob: r.probabilistic!, model: doc, current: true }));
const pdfTables = (r: AnalysisReport) => probabilisticSection(r.probabilistic!, doc, []).blocks.filter((b): b is Extract<ReportBlock, { kind: 'table' }> => b.kind === 'table');

const SENSITIVE = 'Las PoF con β normal (53,1 %) y con β lognormal (62,5 %) difieren en más de 10 %: la forma supuesta de la distribución del FS domina el resultado. Taylor no la determina; use Monte Carlo o LHS.';
const BETA = { pof_normal: 0.5314916505824709, pof_lognormal: 0.624841160280952 };

describe('E19e.2: taylor_distribution_sensitive', () => {
  it('el texto del contrato con las dos PoF', () => {
    const w = describeProbWarning('taylor_distribution_sensitive', { beta: BETA });
    expect(w.severity).toBe('aviso');
    expect(w.text).toBe(SENSITIVE);
  });

  it('sin las PoF el texto no inventa cifras', () => {
    expect(describeProbWarning('taylor_distribution_sensitive').text).toContain('β normal (—) y con β lognormal (—)');
  });

  it('la tarjeta y el PDF lo dicen con el texto traducido, no con el código', () => {
    const r = report(BETA, ['taylor_not_at_mean', 'taylor_distribution_sensitive']);
    const h = html(r);
    expect(text(h)).toContain(SENSITIVE);
    expect(text(h)).not.toContain('taylor_distribution_sensitive');
    const section = probabilisticSection(r.probabilistic!, doc, []);
    const list = section.blocks.find((b) => b.kind === 'list') as Extract<ReportBlock, { kind: 'list' }>;
    expect(list.items.map((i) => i.text)).toContain(SENSITIVE);
  });
});

describe('E19e.3: σ y límites visibles', () => {
  const r = report(BETA, ['taylor_not_at_mean']);

  it('tarjeta: la tabla de variables y el detalle del aviso muestran σ positiva y límites distintos', () => {
    const t = text(html(r));
    const row = /data-variable="su"[\s\S]*?<\/tr>/.exec(html(r))![0];
    const cells = text(row);
    expect(cells).toContain('5,77e-6 kPa');
    expect(cells).not.toMatch(/ 0,0000 kPa/);
    expect(cells).toContain('[49,99999; 50,00001] trunca');
    expect(t).toContain('σ nominal 5,774e-6 kPa');
    expect(t).toContain('media 50 kPa y σ 5,774e-6 kPa');
    expect(t).not.toMatch(/σ 0 kPa|σ nominal 0 kPa/);
  });

  it('tarjeta: σ del FS y ΔF/2 de Taylor positivos tampoco salen como 0', () => {
    const t = text(html(r));
    expect(t).toContain('1,11e-7');
    expect(t).not.toMatch(/\b0,0000\b/);
  });

  it('PDF: σ y límites como en la pantalla', () => {
    const variables = pdfTables(r).find((b) => b.title === 'Variables aleatorias')!;
    const row = variables.rows[0]!.join(' | ');
    expect(row).toContain('5,7735e-6 kPa');
    expect(row).toContain('[49,99999; 50,00001] trunca');
    const fos = pdfTables(r).find((b) => b.title?.startsWith('Factor de seguridad'))!;
    expect(fos.rows[0]!.join(' | ')).toContain('1,11e-7');
    expect(fos.rows[0]!.join(' | ')).not.toContain('0,0000');
  });
});
