// M2-WB: modelos de datos de los gráficos probabilísticos (histograma, CDF, sensibilidad y tornado), sin DOM.
import { describe, expect, it } from 'vitest';
import type { SensitivityVar } from '../engine/types';
import { cdfModel, fsDomain, histogramModel, niceTicks, placeLabel, scale, sensitivityModel, tornadoModel, validFos } from './charts';

describe('histograma', () => {
  const counts = Array.from({ length: 30 }, (_, i) => (i === 0 ? 1 : i + 1));
  const h = { min: 0.9, max: 1.8, counts };
  it('30 barras con bordes min + i·(max − min)/30 y el FS = 1 dentro del dominio', () => {
    const m = histogramModel(h);
    expect(m.bars).toHaveLength(30);
    expect(m.bars[0]!.x0).toBeCloseTo(0.9, 12);
    expect(m.bars[29]!.x1).toBe(1.8);
    expect(m.bars[3]!.x0).toBeCloseTo(0.9 + 3 * 0.03, 12);
    expect(m.domain[0]).toBeLessThan(0.9);
    expect(m.domain[1]).toBeGreaterThan(1.8);
    expect(m.total).toBe(counts.reduce((a, b) => a + b, 0));
  });
  it('las clases bajo FS = 1 y la que lo cruza se distinguen', () => {
    const m = histogramModel(h);
    const below = m.bars.filter((b) => b.below);
    expect(below.length).toBe(3); // 0,9…0,99; el borde derecho de la 4ª es 1,02
    expect(m.bars.filter((b) => b.straddles)).toHaveLength(1);
  });
  it('con todas las muestras sobre 1 el dominio sigue incluyendo FS = 1', () => {
    const [a] = histogramModel({ min: 1.2, max: 1.5, counts: Array(30).fill(1) }).domain;
    expect(a).toBeLessThanOrEqual(1);
  });
  it('un FS constante (min = max) no rompe: dominio con ancho y marca degenerate', () => {
    const m = histogramModel({ min: 1.3, max: 1.3, counts: [10, ...Array(29).fill(0)] });
    expect(m.degenerate).toBe(true);
    expect(m.domain[1]).toBeGreaterThan(m.domain[0]);
  });
});

describe('CDF empírica', () => {
  it('con muestras guardadas: la exacta, creciente hasta 1, y P(FS < 1) = fracción estricta', () => {
    const fos = [0.8, 0.95, 1, 1.1, 1.2, 1.3, null, 1.5, 1.6, 1.7, 1.9];
    const m = cdfModel({ samples: { variables: ['c'], values: fos.map(() => [0]), fos, failure: fos.map((f) => (f === null ? 'x' : null)) }, n_valid: 10, histogram: undefined, pof: undefined })!;
    expect(m.source).toBe('samples');
    expect(m.n).toBe(10);
    expect(m.atOne).toBeCloseTo(2 / 10, 12); // 0,8 y 0,95; el FS = 1 no cuenta (desigualdad estricta)
    expect(m.points.at(-1)![1]).toBe(1);
    for (let i = 1; i < m.points.length; i += 1) expect(m.points[i]![0]).toBeGreaterThanOrEqual(m.points[i - 1]![0]);
  });
  it('sin muestras: acumulada en los bordes de las 30 clases y P(FS < 1) de la PoF por conteo', () => {
    const m = cdfModel({ histogram: { min: 1, max: 2, counts: [...Array(29).fill(10), 10] }, samples: undefined, pof: { count: 0, value: 0, ci_low: 0, ci_high: 0.01, upper_bound: 0.01 }, n_valid: 300 })!;
    expect(m.source).toBe('histogram');
    expect(m.points).toHaveLength(31);
    expect(m.points[0]).toEqual([1, 0]);
    expect(m.points.at(-1)).toEqual([2, 1]);
    expect(m.atOne).toBe(0);
  });
  it('sin histograma ni muestras (Taylor) no hay curva', () => {
    expect(cdfModel({ histogram: undefined, samples: undefined, pof: undefined, n_valid: 7 })).toBeNull();
  });
  it('adelgaza a 400 puntos como máximo con muchas muestras', () => {
    const fos = Array.from({ length: 5000 }, (_, i) => 1 + i / 5000);
    const m = cdfModel({ samples: { variables: [], values: [], fos, failure: [] }, n_valid: 5000, histogram: undefined, pof: undefined })!;
    expect(m.points.length).toBeLessThanOrEqual(401);
    expect(validFos({ variables: [], values: [], fos: [2, null, 1], failure: [] })).toEqual([1, 2]);
  });
});

const sv = (variable: string, fos: (number | null)[], swing: number | null, low: number | null, high: number | null): SensitivityVar => ({
  variable,
  values: fos.map((_, i) => i),
  fos,
  failure: fos.map((f) => (f === null ? 'no_lambda_root' : null)),
  fos_at_low: low,
  fos_at_high: high,
  swing,
});

describe('sensibilidad y tornado', () => {
  const vars = [sv('gamma', [1.3, 1.33, 1.36], 0.06, 1.3, 1.36), sv('c', [1.05, 1.33, 1.61], 0.56, 1.05, 1.61), sv('napa', [null, 1.33, 1.2], null, null, 1.2)];
  it('el tornado ordena por oscilación descendente y deja las nulas al final', () => {
    const t = tornadoModel(vars, 1.33);
    expect(t.rows.map((r) => r.variable)).toEqual(['c', 'gamma', 'napa']);
    expect(t.withoutBar).toEqual(['napa']);
    expect(t.base).toBe(1.33);
    expect(t.domain[0]).toBeLessThanOrEqual(1);
  });
  it('un empate de oscilación conserva el orden de entrada', () => {
    const t = tornadoModel([sv('b', [1, 1, 1], 0.1, 1, 1.1), sv('a', [1, 1, 1], 0.1, 1, 1.1)], 1);
    expect(t.rows.map((r) => r.variable)).toEqual(['b', 'a']);
  });
  it('los paneles de sensibilidad comparten el dominio vertical y llevan el FS central como base', () => {
    const m = sensitivityModel(vars);
    expect(m.panels.map((p) => p.base)).toEqual([1.33, 1.33, 1.33]);
    expect(m.yDomain[0]).toBeLessThanOrEqual(1);
    expect(m.yDomain[1]).toBeGreaterThanOrEqual(1.61);
  });
});

describe('escalas', () => {
  it('niceTicks cubre el rango con pasos redondos', () => {
    expect(niceTicks(0.9, 1.8, 5)).toEqual([0.8, 1, 1.2, 1.4, 1.6, 1.8]);
  });
  it('scale mapea y centra un dominio de ancho cero', () => {
    expect(scale(0, 10, 0, 100)(5)).toBe(50);
    expect(scale(2, 2, 0, 100)(2)).toBe(50);
  });
  it('fsDomain siempre contiene 1', () => {
    const [a, b] = fsDomain(1.4, 1.6);
    expect(a).toBeLessThan(1);
    expect(b).toBeGreaterThan(1.6);
  });
});

describe('E19d.2 y E19d.3: CDF con conteo 0 y rótulos dentro del área', () => {
  it('con conteo 0 el modelo trae la cota de la regla de tres (la del motor o 3/N)', () => {
    const h = { min: 1.2, max: 2, counts: Array(30).fill(10) };
    const a = cdfModel({ histogram: h, samples: undefined, pof: { count: 0, value: 0, ci_low: 0, ci_high: 0.01, upper_bound: 0.0099 }, n_valid: 300 })!;
    expect(a.zero).toEqual({ n: 300, bound: 0.0099 });
    const b = cdfModel({ histogram: h, samples: undefined, pof: undefined, n_valid: 300 })!;
    expect(b.zero).toEqual({ n: 300, bound: 3 / 300 });
    const fos = Array.from({ length: 500 }, (_, i) => 2 + i / 500);
    const c = cdfModel({ samples: { variables: [], values: [], fos, failure: [] }, n_valid: 500, histogram: undefined, pof: undefined })!;
    expect(c.zero).toEqual({ n: 500, bound: 3 / 500 });
  });

  it('con conteo > 0 no hay cota', () => {
    const fos = [0.8, 1.2, 1.3, 1.4];
    expect(cdfModel({ samples: { variables: [], values: [], fos, failure: [] }, n_valid: 4, histogram: undefined, pof: undefined })!.zero).toBeNull();
  });

  it('placeLabel: a la derecha de la recta si cabe; si no, a la izquierda con anclaje al final; nunca fuera de [min, max]', () => {
    expect(placeLabel(100, 80, 52, 506, 4)).toEqual({ x: 104, anchor: 'start' });
    expect(placeLabel(480, 80, 52, 506, 4)).toEqual({ x: 476, anchor: 'end' });
    expect(placeLabel(495, 78, 52, 506, 4)).toEqual({ x: 491, anchor: 'end' });
    for (const x of [52, 100, 250, 400, 450, 480, 506]) {
      const p = placeLabel(x, 120, 52, 506, 4);
      const left = p.anchor === 'start' ? p.x : p.x - 120;
      expect(left).toBeGreaterThanOrEqual(52);
      expect(left + 120).toBeLessThanOrEqual(506);
    }
  });
});
