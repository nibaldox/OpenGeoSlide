import { describe, expect, it } from 'vitest';
import { boxesOverlap, labelWidth, type Box } from './retaining';
import { chartMap, LIMIT_LABEL_GAP_PX, limitLabelSide, limitLabelText, NO_SOLUTION_GAP_PX, noSolutionLabelSide, noSolutionText, placeChartLabels, seismicChart, type SeismicChartInput } from './seismic';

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


// ── Rótulos del límite y de las filas sin solución: lado, caja y solapes (MB-WE, corrección) ──────────────────

const PLOT_LEFT = 78;
const PLOT_RIGHT = 612;
const BANDS = { plotRightPx: PLOT_RIGHT, limitBaselineY: 40, noSolutionBaselineY: 292, fontPx: 11 };

/** Geometría y rótulos de un barrido con el trazado de SeismicChart (78 a 612 px). */
function placed(input: SeismicChartInput) {
  const g = seismicChart(input);
  const x = chartMap(g.x, PLOT_LEFT, PLOT_RIGHT);
  return { g, x, labels: placeChartLabels(g, x, BANDS) };
}

const inside = (b: Box) => b.x0 >= PLOT_LEFT - 1e-9 && b.x1 <= PLOT_RIGHT + 1e-9;

const ok = (kh: number, dp = 100) => ({ kh, status: 'ok' as const, deltaPae: dp, deltaPaeHorizontal: dp * 0.9, deltaPaeSeedWhitman: dp * 0.7 });
const noSol = (kh: number) => ({ kh, status: 'no_solution' as const, deltaPae: null, deltaPaeHorizontal: null, deltaPaeSeedWhitman: 80 });

describe('limitLabelSide: el rótulo del límite cabe a la derecha de la recta o va a la izquierda', () => {
  it('cabe justo hasta el borde: lado derecho', () => {
    // 400 + 6 + 100 = 506 ≤ 506
    expect(limitLabelSide(400, 100, 506)).toBe('right');
  });

  it('un píxel más y no cabe: lado izquierdo', () => {
    expect(limitLabelSide(400, 100.5, 506)).toBe('left');
  });

  it('el margen es el de la constante', () => {
    expect(LIMIT_LABEL_GAP_PX).toBe(6);
    expect(limitLabelSide(300, 50, 356)).toBe('right');
    expect(limitLabelSide(300, 50, 355.9)).toBe('left');
  });
});

describe('placeChartLabels: el rótulo del límite no se corta y los dos no se solapan', () => {
  it('límite con sitio a la derecha: ancla de inicio, caja dentro del trazado', () => {
    // Eje hasta 0,5: el límite 0,1 cae a ~185 px y el rótulo cabe a su derecha.
    const { labels } = placed({ khLimit: 0.1, rows: [ok(0), ok(0.5)] });
    expect(labels.limit.anchor).toBe('start');
    expect(labels.noSolution).toBeNull();
    expect(inside(labels.limit.box)).toBe(true);
  });

  it('límite cerca del final del eje (una fila con solución a 0,70): el rótulo va a la izquierda de la recta', () => {
    const { g, x, labels } = placed({ khLimit: 0.7, rows: [ok(0), ok(0.7)] });
    expect(labels.limit.anchor).toBe('end');
    expect(labels.limit.box.x1).toBeLessThanOrEqual(x(g.limit));
    expect(inside(labels.limit.box)).toBe(true);
  });

  it('barrido que termina en 0,30 con el límite en 0,30: el rótulo va a la izquierda y cabe', () => {
    const { g, x, labels } = placed({ khLimit: 0.3, rows: [ok(0), ok(0.15), ok(0.3)] });
    expect(g.x.domain[1]).toBeCloseTo(0.3, 9);
    expect(labels.limit.anchor).toBe('end');
    expect(labels.limit.box.x1).toBeLessThanOrEqual(x(g.limit));
    expect(inside(labels.limit.box)).toBe(true);
  });

  it('el texto del rótulo es el de la recta (k_h,lím = 0,641 para 0,6408)', () => {
    expect(limitLabelText(0.6408)).toBe('k_h,lím = 0,641');
  });

  it('el barrido de límites de 0,05 a 0,95: ningún rótulo del límite se sale del trazado ni cruza su recta', () => {
    for (let i = 1; i <= 19; i += 1) {
      const limit = i / 20;
      const { g, x, labels } = placed({ khLimit: limit, rows: [ok(0), noSol(1)] });
      expect(inside(labels.limit.box), `límite ${limit}`).toBe(true);
      const side = limitLabelSide(x(g.limit), labelWidth(limitLabelText(g.limit), 11), PLOT_RIGHT);
      expect(labels.limit.anchor, `límite ${limit}`).toBe(side === 'right' ? 'start' : 'end');
      if (side === 'right') expect(labels.limit.box.x0).toBeGreaterThanOrEqual(x(g.limit));
      else expect(labels.limit.box.x1).toBeLessThanOrEqual(x(g.limit));
    }
  });

  it('las dos franjas no se solapan con ninguna combinación de límite y filas sin solución', () => {
    for (let i = 1; i <= 19; i += 1) {
      const limit = i / 20;
      const { labels } = placed({ khLimit: limit, rows: [ok(0), ok(limit / 2), noSol(0.9), noSol(1)] });
      expect(labels.noSolution).not.toBeNull();
      expect(boxesOverlap(labels.limit.box, labels.noSolution!.box), `límite ${limit}`).toBe(false);
    }
  });

  it('el rótulo sin solución conserva su regla: a la derecha de la marca si cabe, y a la izquierda de la recta si no', () => {
    const { g, x, labels } = placed({ khLimit: 0.62, rows: [ok(0), ok(0.6), noSol(0.65), noSol(0.7)] });
    const markerX = x(g.noSolutionLabel!.x);
    const width = labelWidth(g.noSolutionLabel!.text, 11);
    const expected = noSolutionLabelSide(markerX, x(g.limit), width, PLOT_RIGHT);
    expect(labels.noSolution?.anchor).toBe(expected === 'right' ? 'start' : 'end');
    expect(labels.noSolution?.x).toBe(expected === 'right' ? markerX + NO_SOLUTION_GAP_PX : x(g.limit) - LIMIT_LABEL_GAP_PX);
  });
});
