// «Buscar también superficies no circulares» (MB-E31.5, A-03, C-06): activa en el mismo modelo la búsqueda no circular del editor y quita Bishop.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { openOgsJson } from '../../io/ogsJson';
import { createEditorStore } from '../state';
import { validateLocal } from '../state/validateLocal';
import type { ModelDoc } from '../types';
import type { AnalysisReport, MethodReport } from '../../engine/types';
import type { EngineRun } from './reportInput';
import { NON_CIRCULAR_MAX_VERTICES, NON_CIRCULAR_SEEDS, canSearchNonCircular, circularBaselineOf, circularReportFor, nonCircularCommands } from './nonCircular';

const read = (name: string): ModelDoc => {
  const opened = openOgsJson(readFileSync(new URL(`../../bridge/fixtures/${name}`, import.meta.url), 'utf8'));
  return opened.doc!;
};
const withSearch = read('geo5_cap8_restringida.ogs.json'); // búsqueda circular con Bishop, Spencer y M-P (versión 0.5)
const fixed = read('geo5_cap8_fija.ogs.json'); // superficie fija: sin búsqueda

describe('nonCircularCommands', () => {
  it('se ofrece con una búsqueda circular y no con una superficie fija ni con la no circular ya activa', () => {
    expect(canSearchNonCircular(withSearch)).toBe(true);
    expect(canSearchNonCircular(fixed)).toBe(false);
    expect(nonCircularCommands(fixed)).toEqual([]);
    const store = createEditorStore(withSearch);
    for (const c of nonCircularCommands(withSearch)) store.dispatch(c);
    expect(canSearchNonCircular(store.getState().doc)).toBe(false);
    expect(nonCircularCommands(store.getState().doc)).toEqual([]);
  });

  it('activa non_circular con las semillas y los vértices por omisión, sube la versión a 0.6 y quita Bishop; el modelo queda sin errores locales', () => {
    const store = createEditorStore(withSearch);
    store.beginGesture('Búsqueda no circular');
    for (const c of nonCircularCommands(withSearch)) store.dispatch(c);
    store.endGesture();
    const doc = store.getState().doc;
    expect(doc.analysis.search?.non_circular).toEqual({ seeds: NON_CIRCULAR_SEEDS, max_vertices: NON_CIRCULAR_MAX_VERTICES });
    expect(doc.analysis.search).toMatchObject({ entry: [19.5, 40], exit: [0, 16.5], n_entry: 30 }); // las ventanas del puente no cambian
    expect(doc.analysis.methods).toEqual(['spencer', 'morgenstern_price']);
    expect(Number(doc.version)).toBeGreaterThanOrEqual(0.6);
    expect(validateLocal(doc).filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('con Bishop como único método queda Spencer; sin Bishop los métodos no cambian', () => {
    const only = { ...withSearch, analysis: { ...withSearch.analysis, methods: ['bishop' as const] } };
    expect(nonCircularCommands(only)).toContainEqual({ type: 'analysis/patch', patch: { methods: ['spencer'] } });
    const noBishop = { ...withSearch, analysis: { ...withSearch.analysis, methods: ['morgenstern_price' as const] } };
    expect(nonCircularCommands(noBishop)).toHaveLength(1);
  });

  it('es un solo paso del historial: un Ctrl+Z repone la búsqueda circular y los tres métodos', () => {
    const store = createEditorStore(withSearch);
    const before = store.getState().history.past.length;
    store.beginGesture('Búsqueda no circular');
    for (const c of nonCircularCommands(withSearch)) store.dispatch(c);
    store.endGesture();
    expect(store.getState().history.past.length).toBe(before + 1);
    store.undo();
    expect(store.getState().doc.analysis.search?.non_circular).toBeUndefined();
    expect(store.getState().doc.analysis.methods).toEqual(['bishop', 'spencer', 'morgenstern_price']);
  });
});

describe('el resultado circular vigente se conserva al buscar también no circulares (MB-E32.2)', () => {
  const method = (m: MethodReport['method'], fos: number, over: Partial<MethodReport> = {}): MethodReport => ({
    method: m,
    fos,
    status: 'converged',
    iterations: 4,
    lambda: null,
    surface: { xc: 3, yc: 11, r: 12 },
    slices: [],
    search: null,
    warnings: [],
    ...over,
  });
  const circular: AnalysisReport = { engine: 't', results: [method('bishop', 1.526), method('spencer', 1.528), method('morgenstern_price', 1.534)] };
  const nonCircular: AnalysisReport = {
    engine: 't',
    results: [method('spencer', 1.3, { surface: { points: [[0, 0], [1, 1]] }, search: { evaluated: 1, valid: 1, non_circular: { seeds: 3, evaluated: 9, seed_fos: 1.528, polyline_fos: 1.3 } } })],
  };
  const run = (report: AnalysisReport, sha256: string): EngineRun => ({ revision: 1, doc: withSearch, json: '{}', sha256, report, elapsedMs: 1, checkedAt: '2026-12-02T00:00:00Z' });

  it('el cálculo circular de antes del botón se guarda con el hash del cálculo no circular que le sigue', () => {
    const baseline = circularBaselineOf(run(circular, 'aaa'), run(nonCircular, 'bbb'));
    expect(baseline).toEqual({ report: circular, sha256: 'bbb' });
  });

  it('solo vale para el cálculo que le sigue: otro hash (se editó algo) o ningún resultado, no', () => {
    const baseline = circularBaselineOf(run(circular, 'aaa'), run(nonCircular, 'bbb'))!;
    expect(circularReportFor(baseline, run(nonCircular, 'bbb'))).toBe(circular);
    expect(circularReportFor(baseline, run(nonCircular, 'ccc'))).toBeNull();
    expect(circularReportFor(baseline, null)).toBeNull();
    expect(circularReportFor(null, run(nonCircular, 'bbb'))).toBeNull();
  });

  it('un resultado previo que cruzaba el muro no se conserva: su FS no es válido y no puede ser «el mínimo circular»', () => {
    expect(circularBaselineOf(run(circular, 'aaa'), run(nonCircular, 'bbb'), true)).toBeNull();
    expect(circularBaselineOf(run(circular, 'aaa'), run(nonCircular, 'bbb'), false)).toEqual({ report: circular, sha256: 'bbb' });
  });

  it('sin resultado previo, con uno que ya era no circular o sin cálculo nuevo, no hay resultado circular que conservar', () => {
    expect(circularBaselineOf(null, run(nonCircular, 'bbb'))).toBeNull();
    expect(circularBaselineOf(run(nonCircular, 'aaa'), run(nonCircular, 'bbb'))).toBeNull();
    expect(circularBaselineOf(run(circular, 'aaa'), null)).toBeNull();
    expect(circularBaselineOf(run(circular, 'aaa'), run(nonCircular, 'aaa'))).toBeNull();
  });
});
