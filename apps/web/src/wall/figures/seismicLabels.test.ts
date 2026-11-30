import { describe, expect, it } from 'vitest';
import { noSolutionText, seismicChart } from './seismic';

describe('noSolutionText: un solo rótulo para el grupo de filas sin solución', () => {
  it('dos filas: «k_h = 0,65 y 0,70»', () => {
    expect(noSolutionText([0.65, 0.7])).toBe('sin solución: k_h = 0,65 y 0,70');
  });

  it('una fila', () => {
    expect(noSolutionText([0.65])).toBe('sin solución: k_h = 0,65');
  });

  it('tres filas: comas y «y» al final', () => {
    expect(noSolutionText([0.6, 0.65, 0.7])).toBe('sin solución: k_h = 0,60, 0,65 y 0,70');
  });

  it('sin filas, no hay rótulo', () => {
    expect(noSolutionText([])).toBeNull();
  });
});

describe('seismicChart: el rótulo de las filas sin solución es uno solo', () => {
  const g = seismicChart({
    khLimit: 0.62,
    rows: [
      { kh: 0.6, status: 'ok', deltaPae: 170, deltaPaeHorizontal: 150, deltaPaeSeedWhitman: 70 },
      { kh: 0.65, status: 'no_solution', deltaPae: null, deltaPaeHorizontal: null, deltaPaeSeedWhitman: 78 },
      { kh: 0.7, status: 'no_solution', deltaPae: null, deltaPaeHorizontal: null, deltaPaeSeedWhitman: 84 },
    ],
  });

  it('el rótulo lleva las dos cotas una vez y se ancla en la última marca', () => {
    expect(g.noSolutionLabel).not.toBeNull();
    expect(g.noSolutionLabel?.text).toBe('sin solución: k_h = 0,65 y 0,70');
    expect(g.noSolutionLabel?.x).toBeCloseTo(0.7, 12);
  });
});
