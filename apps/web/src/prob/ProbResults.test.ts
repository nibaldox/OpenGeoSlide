// M2-WB: tarjeta de resultados probabilísticos con el informe real del motor WASM (src/wasm del bloque M2) y los modelos de docs/m2/e2e/fixtures.
// Las cifras de referencia son las del CLI de este árbol (`ogs analyze`), tomadas del mismo motor: β a 1e-6 y los conteos exactos.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import type { AnalysisReport } from '../engine/types';
import { ProbResults } from './ProbResults';
import { analyzeFixture, probEngineBuilt, type Analyzed } from './fixtures.testutil';

const html = (a: Analyzed, current = true): string =>
  renderToStaticMarkup(createElement(ProbResults, { report: a.report, prob: a.report.probabilistic!, model: a.doc, current }));

/** Valor completo (`data-value`) del elemento con ese `data-testid`, dentro de la tarjeta del método. */
function value(markup: string, testId: string, nth = 0): number | null {
  const m = [...markup.matchAll(new RegExp(`data-testid="${testId}"[^>]*?data-value="([^"]*)"`, 'g'))][nth];
  return m ? (m[1] === '' ? null : Number(m[1])) : null;
}
const text = (markup: string): string =>
  markup
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');

// Un informe a mano (sin motor): los campos de E19b son opcionales, y la tarjeta los muestra cuando existen y se calla cuando no.
describe('E19b con un informe de ejemplo (sin motor)', () => {
  const minimal = (): Analyzed => {
    const doc = { units: 'SI', materials: [{ id: 'a', name: 'Arcilla' }], analysis: { probabilistic: { variables: [] } } } as unknown as Analyzed['doc'];
    const method = (m: string, extra: object) => ({
      method: m, surface: { xc: 0, yc: 10, r: 12 }, status: 'converged', n_valid: 1768, n_failed: 232,
      failures: [{ status: 'not_converged', reason: 'no_lambda_root', count: 232 }],
      fos: { mean: 1.4, sd: 0.2, min: 0.94, max: 2, p5: 1.1, p50: 1.4, p95: 1.8 },
      pof: { count: 14, value: 14 / 1768, ci_low: 0.004, ci_high: 0.013, ...extra },
      beta: { normal: 2.1, lognormal: 2.5, pof_normal: 0.018, pof_lognormal: 0.006 },
      warnings: [],
    });
    const spencer = { ...method('spencer', { bounds: { low: 14 / 2000, high: 246 / 2000 } }), warnings: ['probabilistic_failed_samples', 'pof_failed_sensitive'], failures_seen_by: [{ method: 'bishop', n_converged: 180, n_below_one: 41 }] };
    const report = {
      engine: 'ogs-core test',
      results: [],
      probabilistic: { variables: [], correlation: [], warnings: [], reliability: { method: 'latin_hypercube', mode: 'fixed_surface', samples: 2000, seed: 0, results: [spencer] } },
    } as unknown as AnalysisReport;
    return { doc, report, run: {} as Analyzed['run'] };
  };

  it('muestra las cotas junto a la PoF, la línea de fallidas y el aviso con las cotas, con data-* sin redondeo', () => {
    const a = minimal();
    const h = html(a);
    const t = text(h);
    expect(t).toContain('Cotas con las 232 fallidas (como seguras / como fallas): entre 0,7 % y 12,3 %');
    expect(t).toContain('De las 232 fallidas, 180 convergen con Bishop simplificado y 41 dan FS < 1');
    expect(t).toContain('Las muestras que no convergieron podrían cambiar la PoF: entre 0,7 % y 12,3 %. Revise las fallidas o use otro método.');
    expect(/data-testid="pof-bounds"[^>]*data-high="([^"]*)"/.exec(h)![1]).toBe(String(246 / 2000));
    expect(h).toMatch(/data-method="bishop" data-converged="180" data-below-one="41"/);
    expect(h).toMatch(/<strong>Aviso:<\/strong> Las muestras que no convergieron/);
  });

  it('si el motor emite el aviso sin las cotas, el texto no inventa cifras', () => {
    const a = minimal();
    delete (a.report.probabilistic!.reliability!.results[0]!.pof as { bounds?: unknown }).bounds;
    const t = text(html(a));
    expect(t).toContain('ver las cotas de la tarjeta');
    expect(t).not.toContain('entre 0,7 %');
  });

  it('un informe sin los campos de E19b (motor anterior) se muestra como antes', () => {
    const a = minimal();
    const m = a.report.probabilistic!.reliability!.results[0] as unknown as Record<string, unknown>;
    delete (m.pof as { bounds?: unknown }).bounds;
    delete m.failures_seen_by;
    m.warnings = [];
    const h = html(a);
    expect(h).not.toContain('pof-bounds');
    expect(h).not.toContain('prob-seen-by');
  });
});

// E19d.4 (R-U-04): un método sin estadísticos (menos de 2 válidas, o una evaluación de Taylor fallida) igual muestra sus conteos y sus causas.
describe('E19d.4: la tarjeta de un método sin estadísticos muestra válidas, fallidas y causas (informe a mano)', () => {
  const build = (method: object, rel: object = {}): Analyzed => {
    const doc = { units: 'SI', materials: [{ id: 'a', name: 'Arcilla' }], analysis: { probabilistic: { variables: [] } } } as unknown as Analyzed['doc'];
    const report = {
      engine: 'ogs-core test',
      results: [],
      probabilistic: { variables: [], correlation: [], warnings: [], reliability: { method: 'monte_carlo', mode: 'fixed_surface', samples: 20, seed: 0, ...rel, results: [method] } },
    } as unknown as AnalysisReport;
    return { doc, report, run: {} as Analyzed['run'] };
  };
  const base = { method: 'bishop', surface: { xc: 0, yc: 10, r: 12 }, status: 'not_converged', message: 'prob_no_valid_samples', warnings: [] };

  it('prob_no_valid_samples: válidas, fallidas, causas y lo que ven los otros métodos', () => {
    const a = build({
      ...base, n_valid: 0, n_failed: 20,
      failures: [{ status: 'invalid', reason: 'invalid_unit_weight_sat', count: 20 }],
      failures_seen_by: [{ method: 'spencer', n_converged: 18, n_below_one: 3 }],
      warnings: ['probabilistic_failed_samples'],
    });
    const h = html(a);
    const t = text(h);
    expect(value(h, 'n-valid')).toBe(0);
    expect(value(h, 'n-failed')).toBe(20);
    expect(t).toContain('20 · No válida: peso unitario saturado no positivo tras desplazarlo con γ (invalid_unit_weight_sat)');
    expect(t).toContain('De las 20 fallidas, 18 convergen con Spencer y 3 dan FS < 1');
    expect(t).toContain('Quedaron menos de 2 muestras válidas');
    expect(t).toContain('Muestras válidas');
    expect(t).not.toContain('β lognormal'); // sin estadísticos no hay índices
  });

  it('taylor_evaluation_failed: evaluaciones válidas y fallidas, cuál falló (variable y sentido) y su causa', () => {
    const a = build({
      ...base, message: 'taylor_evaluation_failed', n_valid: 5, n_failed: 2,
      failures: [{ status: 'not_converged', reason: 'no_lambda_root', count: 2 }],
      failed_evaluations: [
        { variable: 'phi', direction: 'plus', cause: 'not_converged: no_lambda_root' },
        { variable: 'gamma', direction: 'minus', cause: 'not_converged: no_lambda_root' },
      ],
    }, { method: 'taylor', samples: undefined, seed: undefined, mode: undefined });
    const h = html(a);
    const t = text(h);
    expect(value(h, 'n-valid')).toBe(5);
    expect(value(h, 'n-failed')).toBe(2);
    expect(t).toContain('Evaluaciones válidas (2n + 1)');
    expect(t).toContain('Evaluaciones fallidas');
    expect(h).toContain('data-testid="prob-failed-evaluations"');
    expect(t).toContain('phi, un paso arriba: No convergió');
    expect(t).toContain('gamma, un paso abajo: No convergió');
    expect(t).toContain('no_lambda_root');
    expect(t).toContain('Alguna de las 2n + 1 evaluaciones de Taylor');
    expect(t).not.toContain('taylor_evaluation_failed'); // el código se traduce
  });

  it('la evaluación en los valores del modelo se nombra como tal', () => {
    const a = build({ ...base, message: 'taylor_evaluation_failed', n_valid: 6, n_failed: 1, failures: [{ status: 'invalid', reason: 'no_valid_surface', count: 1 }], failed_evaluations: [{ direction: 'model_values', cause: 'invalid: no_valid_surface' }] }, { method: 'taylor' });
    expect(text(html(a))).toContain('En los valores del modelo: No válida');
  });
});

describe.skipIf(!probEngineBuilt)('tarjeta probabilística con el motor real', () => {
  let mc: Analyzed;
  let zero: Analyzed;
  let taylor: Analyzed;
  let rajo: Analyzed;
  let none: Analyzed;
  // El WASM calcula en un solo hilo: los cinco modelos (Monte Carlo con 2000 y 1000 muestras, el rajo con 300 y dos métodos) tardan ~10 s en una
  // máquina libre y más con la carga de otros escritores; 120 s es holgura, no el tiempo esperado.
  beforeAll(async () => {
    [mc, zero, taylor, rajo, none] = await Promise.all(['v101_mc', 'v101_pof0', 'v101_taylor', 'rajo_hb', 'v101_sin_bloque'].map(analyzeFixture));
  }, 120_000);

  it('V101 Monte Carlo: PoF por conteo con Wilson, β rotulados, μ, σ, percentiles y válidas', () => {
    const h = html(mc);
    const t = text(h);
    expect(t).toContain('5 de 2000 muestras con FS < 1: PoF = 0,25 %');
    expect(t).toContain('IC 95 % de Wilson: 0,107 % a 0,584 %');
    expect(t).toContain('PoF (β lognormal)');
    expect(t).toContain('PoF (β normal)');
    expect(value(h, 'beta-normal')).toBeCloseTo(2.569194281369461, 6);
    expect(value(h, 'beta-lognormal')).toBeCloseTo(2.918566121944441, 6);
    expect(value(h, 'pof-lognormal')).toBeCloseTo(0.0017582264429853202, 9);
    expect(value(h, 'fos-mean')).toBeCloseTo(1.3370895212412743, 6);
    expect(value(h, 'fos-sd')).toBeCloseTo(0.1312043716139657, 6);
    expect(value(h, 'fos-p5')).toBeCloseTo(1.1434433824474886, 6);
    expect(value(h, 'fos-p50')).toBeCloseTo(1.3266758759232318, 6);
    expect(value(h, 'fos-p95')).toBeCloseTo(1.5723759158701482, 6);
    expect(value(h, 'n-valid')).toBe(2000);
    expect(value(h, 'n-failed')).toBe(0);
    expect(t).toContain('Menos de 10 muestras con FS < 1'); // pof_few_failures (5 eventos)
  });

  it('PoF con conteo 0: «0 de N muestras con FS < 1: PoF < 3/N», con la nota de la regla de tres, nunca «0 %»', () => {
    const h = html(zero);
    const t = text(h);
    expect(t).toContain('0 de 1000 muestras con FS < 1: PoF < 3/1000 = 0,3 %');
    expect(t).toContain('Ninguna muestra válida dio FS < 1');
    expect(h).toMatch(/data-zero="true"/);
    expect(t).not.toMatch(/PoF = 0 %/);
    expect(value(h, 'beta-normal')).toBeCloseTo(10.297273120746649, 6);
  });

  it('E19d.2: con conteo 0 la CDF (rótulo, pie y tabla equivalente) no dice «0 %»: dice la cota 3/N', () => {
    const h = html(zero);
    const t = text(h);
    expect(t).toContain('P(FS < 1) < 3/1000 = 0,3 %');
    expect(t).toContain('En las 1000 muestras ninguna tuvo FS < 1 (cota 3/1000 = 0,3 %)');
    expect(t).not.toMatch(/= 0 %|vale 0 %/);
    const cdfTable = /data-testid="prob-cdf-table"[\s\S]*?<\/table>/.exec(h)![0];
    expect(text(cdfTable)).not.toMatch(/(^|\s)0 %/);
  });

  it('Taylor: solo β y Φ(−β), sin PoF por conteo, y la tabla de términos', () => {
    const h = html(taylor);
    const t = text(h);
    expect(t).toContain('No se calcula con Taylor');
    expect(h).not.toContain('data-zero=');
    expect(value(h, 'beta-lognormal')).toBeCloseTo(2.951996600369438, 6);
    expect(value(h, 'beta-normal')).toBeCloseTo(2.6005085884265475, 6);
    expect(h).toContain('data-testid="prob-taylor"');
    expect(h).not.toContain('data-testid="prob-histogram"');
    expect(h).not.toContain('data-testid="prob-cdf"');
    expect(h).toContain('data-testid="prob-tornado"'); // la sensibilidad sí
  });

  it('minería con Spencer: válidas y fallidas con su causa, avisos y notas en español', () => {
    const h = html(rajo);
    const t = text(h);
    expect(h).toContain('data-method="bishop"');
    expect(h).toContain('data-method="spencer"');
    expect(t).toContain('208 · No convergió');
    expect(t).toContain('no_lambda_root');
    expect(t).toContain('Más del 1 % de las muestras fallaron');
    expect(t).toContain('Ninguna muestra válida dio FS < 1');
    expect(t).toContain('gsi ~ mi = 0,40');
    // las fuentes se leen del documento
    expect(t).toContain('sonda s11');
  });

  it('E19b: Spencer con fallidas: cotas de la PoF, «De las N fallidas, M convergen con Bishop y K dan FS < 1» y el aviso con las cotas', () => {
    const t = text(html(rajo));
    expect(t).toContain('Cotas con las 208 fallidas (como seguras / como fallas): entre 0 % y 69,3 %');
    expect(t).toContain('De las 208 fallidas, 208 convergen con Bishop simplificado y 126 dan FS < 1');
    expect(t).toContain('Las muestras que no convergieron podrían cambiar la PoF: entre 0 % y 69,3 %. Revise las fallidas o use otro método.');
    const h = html(rajo);
    expect(Number(/data-testid="pof-bounds"[^>]*data-low="([^"]*)"/.exec(h)![1])).toBe(0);
    expect(Number(/data-testid="pof-bounds"[^>]*data-high="([^"]*)"/.exec(h)![1])).toBeCloseTo(208 / 300, 12);
  });

  it('E19d.9 (R-U-10): cada histograma trae su propia trama (ids únicos) y la barra bajo FS = 1 apunta a la suya', () => {
    const h = html(rajo); // Bishop y Spencer: dos histogramas
    const ids = [...h.matchAll(/<pattern id="([^"]+)"/g)].map((m) => m[1]!);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    expect(h).not.toContain('id="pr-hatch"');
    // Las clases bajo FS = 1 (hay en Spencer; en Bishop ninguna) apuntan a la trama de su propia figura.
    const used = [...h.matchAll(/fill="url\(#([^)]+)\)"/g)].map((m) => m[1]!);
    expect(used.length).toBeGreaterThan(0);
    for (const id of used) expect(ids).toContain(id);
  });

  it('E19b: sin fallidas no hay cotas ni líneas de «fallidas vistas por otros métodos»', () => {
    const h = html(mc);
    expect(h).not.toContain('data-testid="pof-bounds"');
    expect(h).not.toContain('data-testid="prob-seen-by"');
    expect(text(h)).not.toContain('podrían cambiar la PoF');
  });

  it('histograma y CDF con role="img", título, descripción y tabla equivalente; la línea FS = 1 existe', () => {
    const h = html(mc);
    expect((h.match(/role="img"/g) ?? []).length).toBeGreaterThanOrEqual(4); // histograma, CDF, sensibilidad, tornado
    expect(h).toContain('histograma del factor de seguridad');
    expect(h).toContain('distribución acumulada del factor de seguridad');
    expect((h.match(/data-testid="pr-fs-one"/g) ?? []).length).toBe(2);
    expect((h.match(/data-below=/g) ?? []).length).toBe(30);
    expect(h).toContain('data-testid="prob-histogram-table"');
    expect(h).toContain('data-testid="prob-cdf-table"');
  });

  it('el tornado va ordenado por oscilación y la sensibilidad trae un panel por variable', () => {
    const h = html(mc);
    const rows = [...h.matchAll(/data-variable="([^"]+)" data-swing="([^"]*)"/g)].map((m) => ({ v: m[1], s: Number(m[2]) }));
    expect(rows.map((r) => r.v).sort()).toEqual(['c', 'gamma', 'phi']);
    for (let i = 1; i < rows.length; i += 1) expect(rows[i]!.s).toBeLessThanOrEqual(rows[i - 1]!.s);
    expect((h.match(/data-panel="/g) ?? []).length).toBe(3);
  });

  it('un resultado desactualizado lo dice en el título', () => {
    expect(text(html(mc, false))).toContain('Análisis probabilístico (desactualizado)');
    expect(html(mc, false)).toContain('data-state="stale"');
  });

  it('sin el bloque no hay salida probabilística que mostrar', () => {
    expect(none.report.probabilistic).toBeUndefined();
  });
});
