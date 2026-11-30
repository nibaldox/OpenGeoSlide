// Geometría pura del gráfico ΔP_AE frente a k_h (WC, Parte 2, ítem 2(c)): tres series (Mononobe-Okabe como magnitud,
// su componente horizontal y Seed y Whitman), la recta vertical del límite k_h,lím y las filas sin solución marcadas en
// el eje. Sin DOM ni React: el `.tsx` solo pinta lo que sale de aquí.
//
// Reglas (D11, EM-4 a EM-6, P2.6): ΔP_AE = P_AE − P_A (kN/m) y su componente horizontal ΔP_AE·cos δ; Seed y Whitman
// es ½γH²·¾·k_h (EM-6), tal como lo informa el barrido. Una fila `no_solution` no genera puntos en ninguna serie: su
// k_h se marca en el eje de k_h.

import { formatDecimal, niceTicks } from './draw';
import { labelWidth, type Box } from './retaining';

export type SeismicSeriesId = 'mononobe_okabe' | 'mononobe_okabe_horizontal' | 'seed_whitman';

export interface SeismicRowInput {
  /** Coeficiente sísmico horizontal `k_h` (—). */
  kh: number;
  /** `ok` o `no_solution`. */
  status: 'ok' | 'no_solution';
  /** `ΔP_AE` magnitud (kN/m); `null` sin solución. */
  deltaPae: number | null;
  /** `ΔP_AE · cos δ` (kN/m); `null` sin solución. */
  deltaPaeHorizontal: number | null;
  /** `ΔP_AE` de Seed y Whitman (kN/m). */
  deltaPaeSeedWhitman: number;
}

export interface SeismicChartInput {
  /** `k_h,lím = tan φ′·(1 − k_v)` (—). */
  khLimit: number;
  rows: SeismicRowInput[];
}

export interface SeismicPoint {
  x: number;
  y: number;
}

export interface SeismicSeries {
  id: SeismicSeriesId;
  points: SeismicPoint[];
}

export interface SeismicAxis {
  /** Dominio de los ticks redondos: contiene todos los puntos con solución. */
  domain: [number, number];
  ticks: number[];
  /** Paso de los ticks: 1, 2 o 5 × 10ⁿ. */
  step: number;
}

export interface SeismicChartGeometry {
  x: SeismicAxis;
  y: SeismicAxis;
  series: SeismicSeries[];
  /** `k_h,lím`: la recta vertical del límite. */
  limit: number;
  /** `k_h` de las filas sin solución, marcadas en el eje. */
  noSolution: number[];
  /** Un solo rótulo para todas las filas sin solución (en k_h, anclado en la última marca); `null` si no hay ninguna. */
  noSolutionLabel: { text: string; x: number } | null;
  /** Cero de ΔP (la horizontal de referencia). */
  zero: number;
}

/**
 * Texto único del grupo de filas sin solución: «sin solución: k_h = 0,65 y 0,70». Sin filas, `null`.
 * Las cifras van con coma decimal (dos decimales, como el eje).
 */
export function noSolutionText(ks: number[]): string | null {
  if (ks.length === 0) return null;
  const list = ks.map((k) => formatDecimal(k, 2));
  const joined = list.length === 1 ? list[0] : `${list.slice(0, -1).join(', ')} y ${list[list.length - 1]}`;
  return `sin solución: k_h = ${joined}`;
}

/**
 * Lado de la recta del límite donde va el rótulo de las filas sin solución (px, eje horizontal). Por omisión, a la derecha
 * de la marca (arrancando `NO_SOLUTION_GAP_PX` después); si ahí cruzaría la recta k_h,lím, o no cabe antes del borde del
 * trazado, va a la izquierda de la recta (terminando antes de ella).
 */
export function noSolutionLabelSide(markerPx: number, limitPx: number, widthPx: number, plotRightPx: number): 'right' | 'left' {
  const start = markerPx + NO_SOLUTION_GAP_PX;
  return start >= limitPx && start + widthPx <= plotRightPx ? 'right' : 'left';
}

/** Separación (px) entre la marca de una fila sin solución y su rótulo, cuando va a la derecha. */
export const NO_SOLUTION_GAP_PX = 8;

/** Separación (px) entre la recta del límite y su rótulo, a cada lado. */
export const LIMIT_LABEL_GAP_PX = 6;
/** Ascenso y descenso (px) de la letra de un rótulo sobre su línea base (`.fig-num`, 11 px). */
const LABEL_ASCENT_PX = 11;
const LABEL_DESCENT_PX = 3;

/** Texto del rótulo de la recta del límite. */
export function limitLabelText(limit: number): string {
  return `k_h,lím = ${formatDecimal(limit, 3)}`;
}

/** Lado del rótulo de la recta del límite: a la derecha de la recta si cabe dentro del trazado; si no, a la izquierda. */
export function limitLabelSide(limitPx: number, widthPx: number, plotRightPx: number): 'right' | 'left' {
  return limitPx + LIMIT_LABEL_GAP_PX + widthPx <= plotRightPx ? 'right' : 'left';
}

export interface ChartLabelPlacement {
  /** Ancla del texto en x (px). */
  x: number;
  anchor: 'start' | 'end';
  /** Caja del texto (px), para comprobar que cabe y que no solapa. */
  box: Box;
}

export interface ChartLabels {
  limit: ChartLabelPlacement;
  /** `null` si no hay filas sin solución. */
  noSolution: ChartLabelPlacement | null;
}

export interface ChartLabelBands {
  /** Borde derecho del trazado (px). */
  plotRightPx: number;
  /** Línea base del rótulo del límite (franja de arriba) y del de las filas sin solución (franja de abajo), en px. */
  limitBaselineY: number;
  noSolutionBaselineY: number;
  /** Tamaño de letra (px). */
  fontPx: number;
}

function placement(x: number, baselineY: number, widthPx: number, anchor: 'start' | 'end'): ChartLabelPlacement {
  const x0 = anchor === 'start' ? x : x - widthPx;
  return { x, anchor, box: { x0, x1: x0 + widthPx, y0: baselineY - LABEL_ASCENT_PX, y1: baselineY + LABEL_DESCENT_PX } };
}

/**
 * Rótulos del gráfico, cada uno con su lado, su ancla y su caja. El del límite va en la franja de arriba y el de las filas
 * sin solución, en la de abajo: por eso no pueden solaparse. Puro: lo usan el `.tsx` y las pruebas.
 */
export function placeChartLabels(g: SeismicChartGeometry, x: (v: number) => number, bands: ChartLabelBands): ChartLabels {
  const limitX = x(g.limit);
  const limitW = labelWidth(limitLabelText(g.limit), bands.fontPx);
  const limit =
    limitLabelSide(limitX, limitW, bands.plotRightPx) === 'right'
      ? placement(limitX + LIMIT_LABEL_GAP_PX, bands.limitBaselineY, limitW, 'start')
      : placement(limitX - LIMIT_LABEL_GAP_PX, bands.limitBaselineY, limitW, 'end');
  if (!g.noSolutionLabel) return { limit, noSolution: null };
  const markerX = x(g.noSolutionLabel.x);
  const nsW = labelWidth(g.noSolutionLabel.text, bands.fontPx);
  const noSolution =
    noSolutionLabelSide(markerX, limitX, nsW, bands.plotRightPx) === 'right'
      ? placement(markerX + NO_SOLUTION_GAP_PX, bands.noSolutionBaselineY, nsW, 'start')
      : placement(limitX - LIMIT_LABEL_GAP_PX, bands.noSolutionBaselineY, nsW, 'end');
  return { limit, noSolution };
}

/** Geometría del gráfico. Solo las filas con `status: "ok"` generan puntos. */
export function seismicChart(input: SeismicChartInput): SeismicChartGeometry {
  const solved = input.rows.filter((r) => r.status === 'ok');
  const noSolution = input.rows.filter((r) => r.status === 'no_solution').map((r) => r.kh);

  const series: SeismicSeries[] = [
    {
      id: 'mononobe_okabe',
      points: solved.flatMap((r) => (r.deltaPae === null ? [] : [{ x: r.kh, y: r.deltaPae }])),
    },
    {
      id: 'mononobe_okabe_horizontal',
      points: solved.flatMap((r) => (r.deltaPaeHorizontal === null ? [] : [{ x: r.kh, y: r.deltaPaeHorizontal }])),
    },
    {
      id: 'seed_whitman',
      points: solved.map((r) => ({ x: r.kh, y: r.deltaPaeSeedWhitman })),
    },
  ];

  // Eje de k_h: desde 0 hasta lo que hay que ver (puntos, filas sin solución y el límite).
  const xMax = Math.max(0, input.khLimit, ...input.rows.map((r) => r.kh));
  const xTicks = niceTicks(0, xMax, 7);

  // Eje de ΔP: desde el cero (puede ser negativo con k_v > 0) hasta el máximo de los puntos con solución.
  const ys = series.flatMap((s) => s.points.map((p) => p.y));
  const yTicks = niceTicks(Math.min(0, ...ys), Math.max(0, ...ys), 5);

  const text = noSolutionText(noSolution);
  return {
    x: { domain: xTicks.domain, ticks: xTicks.ticks, step: xTicks.step },
    y: { domain: yTicks.domain, ticks: yTicks.ticks, step: yTicks.step },
    series,
    limit: input.khLimit,
    noSolution,
    noSolutionLabel: text === null ? null : { text, x: Math.max(...noSolution) },
    zero: 0,
  };
}

/** Escala del gráfico en px: mapea `k_h` y ΔP a la caja interior (`pxWidth` × `pxHeight`). */
export function chartMap(axis: SeismicAxis, pxStart: number, pxEnd: number, invert = false): (v: number) => number {
  const [a, b] = axis.domain;
  const span = b - a;
  return (v: number) => {
    const t = span === 0 ? 0.5 : (v - a) / span;
    return invert ? pxEnd - t * (pxEnd - pxStart) : pxStart + t * (pxEnd - pxStart);
  };
}
