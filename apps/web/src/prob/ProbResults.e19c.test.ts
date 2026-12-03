// M2-WC · E19d.5: la presentación de E19c (números del motor) con el informe real del WASM: Taylor con «FS en los valores del modelo» (nunca «media»),
// el aviso `taylor_not_at_mean` con su lista, `correlation_achieved` (tarjeta plegable y PDF) y lo que dice la ayuda.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildReportInput } from '../editor/app/reportInput';
import { buildReportContent, type ReportBlock } from '../report/content';
import { ProbResults } from './ProbResults';
import { analyzeFixture, probEngineBuilt, type Analyzed } from './fixtures.testutil';

const NOW = new Date('2026-12-02T12:00:00.000Z');
const html = (a: Analyzed): string => renderToStaticMarkup(createElement(ProbResults, { report: a.report, prob: a.report.probabilistic!, model: a.doc, current: true }));
const text = (markup: string): string =>
  markup
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
const value = (markup: string, testId: string): number | null => {
  const m = new RegExp(`data-testid="${testId}"[^>]*?data-value="([^"]*)"`).exec(markup);
  return m ? (m[1] === '' ? null : Number(m[1])) : null;
};
const section = (a: Analyzed) => buildReportContent(buildReportInput(a.run, NOW)).sections.find((s) => s.id === 'probabilistic')!;
const tables = (a: Analyzed) => section(a).blocks.filter((b): b is Extract<ReportBlock, { kind: 'table' }> => b.kind === 'table');
const paragraphs = (a: Analyzed): string[] => section(a).blocks.filter((b): b is Extract<ReportBlock, { kind: 'paragraph' }> => b.kind === 'paragraph').map((b) => b.text);

describe.skipIf(!probEngineBuilt)('E19d.5: presentación de E19c con el motor real', () => {
  let taylor: Analyzed;
  let truncada: Analyzed;
  let corr: Analyzed;
  let mc: Analyzed;
  beforeAll(async () => {
    [taylor, truncada, corr, mc] = await Promise.all(['v101_taylor', 'v101_taylor_truncada', 'v101_corr_truncada', 'v101_mc'].map(analyzeFixture));
  }, 180_000);

  it('Taylor: la tarjeta rotula «FS en los valores del modelo» con fos.at_model_values; nunca «media» ni «F(μ)»', () => {
    const h = html(taylor);
    const t = text(h);
    const rm = taylor.report.probabilistic!.reliability!.results[0]!;
    expect(rm.fos!.mean).toBeUndefined();
    expect(value(h, 'fos-at-model')).toBe(rm.fos!.at_model_values);
    expect(value(h, 'fos-at-model')).toBe(rm.taylor!.fos_at_model_values);
    expect(t).toContain('FS en los valores del modelo');
    expect(h).not.toContain('data-testid="fos-mean"');
    expect(t).not.toMatch(/μ del FS|F\(μ\)|en la media|FS \(μ/);
    expect(t).toContain('FS determinista (en los valores del modelo)');
    expect(t).toContain('FS (valor + σ)');
    expect(t).toContain('FS (valor − σ)');
    expect(h).not.toContain('taylor_not_at_mean');
    expect(h).not.toContain('data-testid="prob-not-at-mean"');
  });

  it('Monte Carlo conserva «μ del FS» (la media de las muestras) y no tiene «FS en los valores del modelo»', () => {
    const h = html(mc);
    expect(value(h, 'fos-mean')).toBe(mc.report.probabilistic!.reliability!.results[0]!.fos!.mean);
    expect(h).not.toContain('data-testid="fos-at-model"');
    expect(text(h)).toContain('μ del FS');
  });

  it('taylor_not_at_mean: el aviso del contrato con la lista de variables y su media y σ efectivas', () => {
    const h = html(truncada);
    const t = text(h);
    const rm = truncada.report.probabilistic!.reliability!.results[0]!;
    expect(rm.warnings).toContain('taylor_not_at_mean');
    expect(t).toContain(
      'Taylor evalúa en los valores del modelo con las desviaciones nominales (Duncan 2000). En c, gamma, la distribución que se muestrea tiene otra media o desviación (truncamiento o distribución asimétrica): su β y su Φ(−β) pueden diferir mucho de los de Monte Carlo o LHS. Use Monte Carlo o LHS.',
    );
    expect(h).toMatch(/<strong>Aviso:<\/strong> Taylor evalúa/);
    expect(t).not.toContain('taylor_not_at_mean');
    const list = /data-testid="prob-not-at-mean"[\s\S]*?<\/ul>/.exec(h)![0];
    expect(text(list)).toContain('c: valor del modelo 18 kPa, σ nominal 3,6 kPa; distribución con media 19,7317 kPa y σ 2,5491 kPa');
    expect(text(list)).toContain('gamma: valor del modelo 18 kN/m³, σ nominal 1,0274 kN/m³; distribución con media 18,3333 kN/m³ y σ 1,0274 kN/m³');
    expect(rm.taylor!.not_at_mean!.map((n) => n.variable)).toEqual(['c', 'gamma']);
  });

  it('correlation_achieved: detalle plegable con ρ declarado, Pearson y Spearman logrados y la frase de E19c.4', () => {
    const h = html(corr);
    const ca = corr.report.probabilistic!.reliability!.correlation_achieved!;
    const block = /<details[^>]*data-testid="prob-correlation-achieved"[\s\S]*?<\/details>/.exec(h)![0];
    expect(block).not.toMatch(/<details[^>]* open/); // plegado
    const t = text(block);
    expect(t).toContain('Correlación lograda por las muestras');
    expect(t).toContain('c ~ phi');
    expect(t).toContain('-0,9'); // ρ declarado (puntajes normales)
    expect(t).toContain(String(ca.pearson[0]![1]!.toFixed(3)).replace('.', ',')); // −0,893
    expect(t).toContain(String(ca.spearman[0]![1]!.toFixed(3)).replace('.', ','));
    expect(t).toContain('puntajes normales de la cópula gaussiana');
    expect(t).toContain('ρ = −0,9 con c y φ truncadas da Pearson −0,84');
    expect(/data-testid="ca-pearson-0-1"[^>]*data-value="([^"]*)"/.exec(block)![1]).toBe(String(ca.pearson[0]![1]));
  });

  it('E19c.7: con LHS la tarjeta dice que el intervalo de Wilson es una aproximación (supone ensayos independientes); con Monte Carlo no', async () => {
    const lhs = await analyzeFixture('v101_lhs_store');
    const t = text(html(lhs));
    expect(t).toContain('Con LHS el intervalo de Wilson es una aproximación: supone ensayos independientes y LHS reduce la varianza, así que en la práctica es conservador.');
    expect(html(lhs)).toContain('data-testid="pof-wilson-lhs"');
    expect(html(mc)).not.toContain('pof-wilson-lhs');
  });

  it('sin correlaciones declaradas no hay detalle de correlación lograda', () => {
    expect(html(truncada)).not.toContain('prob-correlation-achieved');
    expect(html(taylor)).toContain('data-testid="prob-correlations"'); // Taylor declara ρ pero no muestrea: sin correlation_achieved
    expect(html(taylor)).not.toContain('prob-correlation-achieved');
  });

  it('PDF: Taylor con «FS en los valores del modelo», el aviso con su lista y la correlación lograda', () => {
    const tt = tables(truncada);
    const fs = tt.find((t) => t.title === 'Factor de seguridad en los valores del modelo y su desviación (Taylor)')!;
    expect(fs.header).toEqual(['Método', 'FS determinista', 'FS en los valores del modelo', 'σ']);
    expect(fs.rows[0]![2]).toBe('1,334');
    const na = tt.find((t) => t.title === 'Variables de Taylor con otra media o desviación')!;
    expect(na.header).toEqual(['Variable', 'Valor del modelo', 'σ nominal', 'Media de la distribución', 'σ de la distribución']);
    expect(na.rows[0]).toEqual(['c', '18 kPa', '3,6 kPa', '19,732 kPa', '2,5491 kPa']);
    const taylorTerms = tt.find((t) => t.title === 'Términos de Taylor (FOSM)')!;
    expect(taylorTerms.header).toEqual(['Método', 'Variable', 'FS (valor + σ)', 'FS (valor − σ)', 'ΔF/2']);
    const items = (section(truncada).blocks.find((b) => b.kind === 'list') as Extract<ReportBlock, { kind: 'list' }>).items;
    expect(items.some((i) => i.severity === 'aviso' && i.text.startsWith('Taylor evalúa en los valores del modelo con las desviaciones nominales (Duncan 2000). En c, gamma,'))).toBe(true);

    const ca = tables(corr).find((t) => t.title === 'Correlación lograda por las muestras')!;
    expect(ca.header).toEqual(['Par', 'ρ declarado (puntajes normales)', 'Pearson logrado', 'Spearman logrado']);
    expect(ca.rows).toEqual([['c ~ phi', '-0,900', '-0,893', '-0,892']]);
    expect(paragraphs(corr).some((p) => p.includes('ρ = −0,9 con c y φ truncadas da Pearson −0,84'))).toBe(true);
    // Los demás informes no traen la tabla ni la frase.
    expect(tables(truncada).find((t) => t.title === 'Correlación lograda por las muestras')).toBeUndefined();
  });
});
