import { describe, expect, it } from 'vitest';
import { labelWidth } from './retaining';
import { chartMap, NO_SOLUTION_GAP_PX, noSolutionLabelSide, noSolutionText, seismicChart } from './seismic';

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

describe('noSolutionLabelSide: el rótulo sin solución no cruza la recta del límite', () => {
  // Trazado de 78 a 612 px (como SeismicChart); la recta del límite está en 400 px y la marca, en 300 px o 500 px.
  it('cabe a la derecha de la marca y de la recta: lado derecho', () => {
    expect(noSolutionLabelSide(500, 400, 100, 612)).toBe('right');
  });

  it('a la derecha de la recta, pero sin sitio antes del borde del trazado: lado izquierdo', () => {
    expect(noSolutionLabelSide(560, 400, 100, 612)).toBe('left');
  });

  it('la marca queda a la izquierda de la recta: el rótulo a la derecha cruzaría, va a la izquierda', () => {
    expect(noSolutionLabelSide(300, 400, 60, 612)).toBe('left');
  });

  it('termina justo en el borde del trazado: cabe (lado derecho)', () => {
    // inicio = 500 + NO_SOLUTION_GAP_PX = 508; 508 + 104 = 612.
    expect(noSolutionLabelSide(500, 400, 104, 612)).toBe('right');
    expect(noSolutionLabelSide(500, 400, 104.5, 612)).toBe('left');
  });

  it('el gráfico de referencia: su rótulo va a la izquierda de la recta, y el lado derecho lo cruzaría o saldría', () => {
    const ref = seismicChart({
      khLimit: 0.62,
      rows: [
        { kh: 0.6, status: 'ok', deltaPae: 170, deltaPaeHorizontal: 150, deltaPaeSeedWhitman: 70 },
        { kh: 0.65, status: 'no_solution', deltaPae: null, deltaPaeHorizontal: null, deltaPaeSeedWhitman: 78 },
        { kh: 0.7, status: 'no_solution', deltaPae: null, deltaPaeHorizontal: null, deltaPaeSeedWhitman: 84 },
      ],
    });
    const x = chartMap(ref.x, 78, 612);
    const label = ref.noSolutionLabel;
    expect(label).not.toBeNull();
    const width = labelWidth(label!.text, 11);
    expect(noSolutionLabelSide(x(label!.x), x(ref.limit), width, 612)).toBe('left');
  });

  it('el gap es el de la constante', () => {
    expect(NO_SOLUTION_GAP_PX).toBe(8);
    expect(noSolutionLabelSide(300, 308, 10, 612)).toBe('right');
    expect(noSolutionLabelSide(300, 308.5, 10, 612)).toBe('left');
  });
});

