// Tarjeta de resultados del desembalse rápido (E20b §7, E20i–E20m; briefs/AG_WEB_rd.md): una por método, con los campos de `RapidDrawdownReport`,
// y su lugar bajo la tabla de resultados. Resultados simulados (la prueba contra el motor real está en RapidDrawdownResults.engine.ag.test.ts).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AnalysisReport, MethodReport, RapidDrawdownReport } from '../engine/types';
import { RapidDrawdownTable } from './RapidDrawdownResults';
import { ResultsTable } from './ResultsTable';

const dww = (o: Partial<RapidDrawdownReport> = {}): RapidDrawdownReport => ({
  method: 'duncan_3_stage',
  stages: [
    { stage: 1, fos: 2.2237315477, status: 'converged', iterations: 12 },
    { stage: 2, fos: 1.5231975093, status: 'converged', iterations: 1 },
    { stage: 3, fos: 1.4427540958, status: 'converged', iterations: 6 },
  ],
  fos_final: 1.4427540958,
  governing_stage: 3,
  drained_slices: 3,
  kc_clamped: 0,
  kc_fallback: 0,
  u_clipped: 0,
  soil_weight_before_line: false,
  ...o,
});
const rep = (o: Partial<MethodReport> = {}): MethodReport =>
  ({ method: 'bishop', fos: 1.4427540958, status: 'converged', iterations: 6, lambda: null, surface: { xc: 169.5, yc: 210, r: 210 }, slices: [], search: null, warnings: [], rapid_drawdown: dww(), ...o }) as MethodReport;
const report = (...r: MethodReport[]): AnalysisReport => ({ engine: 'ogs-core 0.10.0', results: r });
const html = (...r: MethodReport[]): string => renderToStaticMarkup(createElement(RapidDrawdownTable, { report: report(...r) }));
const text = (h: string): string => h.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ').trim();
const base = { elapsedMs: 3, shownMethod: null, onShowMethod: () => {}, lengthUnit: 'ft' } as const;

describe('tarjeta del desembalse rápido', () => {
  it('sin `rapid_drawdown` en los resultados no pinta nada', () => {
    expect(html(rep({ rapid_drawdown: undefined }))).toBe('');
    expect(renderToStaticMarkup(createElement(ResultsTable, { ...base, report: report(rep({ rapid_drawdown: undefined })) }))).not.toContain('rapid-drawdown-results');
  });

  it('Duncan de 3 etapas: el título dice el método y una fila por etapa con FS (3 decimales), estado e iteraciones', () => {
    const h = html(rep());
    expect(h).toContain('data-testid="rapid-drawdown-results"');
    expect(text(h)).toContain('Desembalse rápido · Bishop simplificado · Duncan, Wright y Wong (3 etapas)');
    for (const th of ['Etapa', 'FS', 'Estado', 'Iteraciones']) expect(h).toContain(`>${th}<`);
    const rows = h.split('<tr').filter((r) => r.includes('data-stage='));
    expect(rows).toHaveLength(3);
    expect(text(rows[0]!)).toContain('Etapa 1');
    expect(text(rows[0]!)).toContain('2,224');
    expect(text(rows[1]!)).toContain('1,523');
    expect(text(rows[2]!)).toContain('1,443');
    expect(text(rows[2]!)).toContain('Convergió');
    expect(text(rows[0]!)).toContain('12');
  });

  it('marca la etapa que gobierna y dice FS final y etapa gobernante', () => {
    const h = html(rep());
    const rows = h.split('<tr').filter((r) => r.includes('data-stage='));
    expect(rows.map((r) => r.includes('data-governing="true"'))).toEqual([false, false, true]);
    expect(text(rows[2]!)).toContain('Gobierna');
    const t = text(h);
    expect(t).toContain('FS final 1,443');
    expect(t).toContain('Etapa que gobierna 3');
  });

  it('muestra las dovelas drenadas por la etapa 3, el Kc acotado, el recurso de Kc y la u recortada', () => {
    const t = text(html(rep({ rapid_drawdown: dww({ drained_slices: 4, kc_clamped: 42, kc_fallback: 2, u_clipped: 7 }) })));
    expect(t).toContain('Dovelas devueltas a drenadas por la etapa 3 4');
    expect(t).toContain('Dovelas con Kc acotado a [1, Kf] 42');
    expect(t).toContain('Dovelas con el recurso τff = mín(τ₁, τ_Kf) 2');
    expect(t).toContain('Dovelas con u recortada a 0 (B̄) 7');
    // Con ceros también se dicen: un cero es un dato.
    expect(text(html(rep()))).toContain('Dovelas con Kc acotado a [1, Kf] 0');
  });

  it('el peso del suelo con la línea de antes (E20m §6): sí, no y ausente', () => {
    const yes = text(html(rep({ rapid_drawdown: dww({ soil_weight_before_line: true }) })));
    expect(yes).toContain('Peso del suelo con la línea de antes Sí');
    expect(yes).toContain('con la línea de antes');
    expect(yes).toContain('γsat distinto de γ');
    const no = text(html(rep({ rapid_drawdown: dww({ soil_weight_before_line: false }) })));
    expect(no).toContain('Peso del suelo con la línea de antes No');
    expect(no).toContain('quedó inerte');
    // Informe de un motor anterior: el campo falta y no se muestra ni la fila ni la explicación.
    const old = dww();
    delete old.soil_weight_before_line;
    const absent = text(html(rep({ rapid_drawdown: old })));
    expect(absent).not.toContain('Peso del suelo');
    expect(absent).not.toContain('inerte');
  });

  it('USACE de 2 etapas: dos filas; B̄: una sola resolución', () => {
    const usace = html(rep({ rapid_drawdown: dww({ method: 'usace_2_stage', stages: dww().stages.slice(0, 2), fos_final: 1.24, governing_stage: 2, drained_slices: 0 }) }));
    expect(text(usace)).toContain('USACE (2 etapas, envolvente de 1970)');
    expect(usace.split('<tr').filter((r) => r.includes('data-stage='))).toHaveLength(2);
    const bbar = html(rep({ rapid_drawdown: dww({ method: 'bbar', stages: [{ stage: 1, fos: 1.2111, status: 'converged', iterations: 13 }], fos_final: 1.2111, governing_stage: 1, drained_slices: 0 }) }));
    expect(text(bbar)).toContain('B̄ (exceso de presión de poros)');
    expect(text(bbar)).toContain('Única resolución');
    expect(bbar.split('<tr').filter((r) => r.includes('data-stage='))).toHaveLength(1);
  });

  it('una etapa que no converge: FS final y etapa gobernante en «—», con la explicación, y el estado de cada etapa', () => {
    const h = html(
      rep({
        status: 'not_converged',
        fos: null,
        rapid_drawdown: dww({
          stages: [
            { stage: 1, fos: 2.22, status: 'converged', iterations: 12 },
            { stage: 2, fos: null, status: 'not_converged', iterations: 500 },
          ],
          fos_final: null,
          governing_stage: null,
          drained_slices: 0,
        }),
      }),
    );
    const t = text(h);
    expect(t).toContain('FS final —');
    expect(t).toContain('Etapa que gobierna —');
    expect(t).toContain('No convergió');
    expect(t).toContain('La etapa que gobierna no convergió: no hay FS final');
    expect(h).not.toContain('data-governing="true"');
  });

  it('un método por tarjeta: Bishop y Spencer', () => {
    const h = html(rep(), rep({ method: 'spencer', rapid_drawdown: dww({ fos_final: 1.5, governing_stage: 2 }) }));
    expect(text(h)).toContain('Desembalse rápido · Bishop simplificado');
    expect(text(h)).toContain('Desembalse rápido · Spencer');
    expect((h.match(/data-testid="rapid-drawdown-card-/g) ?? []).length).toBe(2);
  });

  it('ResultsTable la incluye bajo la tabla de resultados, y los avisos del desembalse salen como los demás avisos', () => {
    const out = renderToStaticMarkup(createElement(ResultsTable, { ...base, report: report(rep({ warnings: ['rapid_drawdown_stage1_unstable', 'rapid_drawdown_kc_clamped'], rapid_drawdown: dww({ kc_clamped: 42 }) })) }));
    expect(out.indexOf('data-results-table')).toBeLessThan(out.indexOf('rapid-drawdown-results'));
    expect(out.indexOf('rapid-drawdown-results')).toBeLessThan(out.indexOf('Avisos del análisis'));
    expect(text(out)).toContain('la etapa 1 (antes del descenso, con resistencia drenada) dio un factor de seguridad menor que 1');
    expect(text(out)).toContain('Dovelas con Kc acotado a [1, Kf] 42');
  });
});
