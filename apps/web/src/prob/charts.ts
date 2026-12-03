// Datos de los gráficos probabilísticos (M2-WB, F9.8): histograma de 30 clases, CDF empírica del FS, sensibilidad y tornado.
// Lógica pura en coordenadas de datos, sin React ni DOM: la figura SVG (`ProbCharts.tsx`) y el informe PDF (`report/probPdf.ts`) dibujan
// los mismos modelos, así que lo que se ve en pantalla y en el papel sale de las mismas cifras.

import type { HistogramOut, ReliabilityMethodOut, SamplesOut, SensitivityVar } from '../engine/types';
import type { ZeroCountBound } from './format';

/** Marcas «redondas» de un eje entre `min` y `max` (alrededor de `count`). */
export function niceTicks(min: number, max: number, count = 5): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  let lo = Math.min(min, max);
  let hi = Math.max(min, max);
  if (lo === hi) {
    const pad = lo === 0 ? 1 : Math.abs(lo) * 0.5;
    lo -= pad;
    hi += pad;
  }
  const raw = (hi - lo) / Math.max(1, count);
  const power = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / power;
  const step = (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10) * power;
  const first = Math.floor(lo / step + 1e-9) * step;
  const last = Math.ceil(hi / step - 1e-9) * step;
  const out: number[] = [];
  for (let i = 0; first + i * step <= last + step * 1e-9 && i < 60; i += 1) out.push(Number((first + i * step).toPrecision(12)));
  return out;
}

/** Escala lineal de un dominio a un rango (un dominio de ancho cero se centra). */
export function scale(d0: number, d1: number, r0: number, r1: number): (v: number) => number {
  const span = d1 - d0;
  return (v) => (span === 0 ? (r0 + r1) / 2 : r0 + ((v - d0) / span) * (r1 - r0));
}

/** Dominio del FS que muestra la figura: contiene siempre el FS = 1 (aunque todas las muestras queden de un lado) y deja un 4 % de aire. */
export function fsDomain(lo: number, hi: number): [number, number] {
  let a = Math.min(lo, 1);
  let b = Math.max(hi, 1);
  if (b - a < 1e-9) {
    a -= 0.05;
    b += 0.05;
  }
  const pad = (b - a) * 0.04;
  return [a - pad, b + pad];
}

export interface HistBar {
  /** Índice de la clase (0…29). */
  index: number;
  x0: number;
  x1: number;
  count: number;
  /** Toda la clase está bajo FS = 1 (su borde derecho ≤ 1). */
  below: boolean;
  /** FS = 1 cae dentro de la clase: no se puede decir de qué lado queda toda ella. */
  straddles: boolean;
}

export interface HistogramModel {
  bars: HistBar[];
  /** Dominio horizontal (incluye FS = 1). */
  domain: [number, number];
  maxCount: number;
  total: number;
  /** El mínimo y el máximo coinciden: no hay ancho de clase. */
  degenerate: boolean;
}

/** Barras del histograma: los bordes son `min + i·(max − min)/n` (contrato F9.7). */
export function histogramModel(h: HistogramOut): HistogramModel {
  const n = h.counts.length;
  const width = n > 0 ? (h.max - h.min) / n : 0;
  const bars: HistBar[] = h.counts.map((c, i) => {
    const x0 = h.min + i * width;
    const x1 = i === n - 1 ? h.max : h.min + (i + 1) * width;
    return { index: i, x0, x1, count: c, below: x1 <= 1, straddles: x0 < 1 && x1 > 1 };
  });
  return {
    bars,
    domain: fsDomain(h.min, h.max),
    maxCount: Math.max(1, ...h.counts),
    total: h.counts.reduce((a, b) => a + b, 0),
    degenerate: !(h.max > h.min),
  };
}

/**
 * Dónde va un rótulo junto a una recta vertical en `x` (E19d.3): a la derecha si cabe entre `x` y `maxX`; si no, a la izquierda con el
 * anclaje al final; si no cabe a ningún lado, a la derecha pegado al borde. `width` es el ancho (estimado o medido) del texto, y el
 * resultado nunca lo saca de [`minX`, `maxX`] cuando `width` ≤ `maxX − minX`.
 */
export function placeLabel(x: number, width: number, minX: number, maxX: number, gap = 4): { x: number; anchor: 'start' | 'end' } {
  if (x + gap + width <= maxX) return { x: x + gap, anchor: 'start' };
  if (x - gap - width >= minX) return { x: x - gap, anchor: 'end' };
  return { x: Math.max(minX, maxX - width), anchor: 'start' };
}

/** Ancho aproximado de un texto de `fontPx` píxeles (sans, cifras y símbolos): sobreestima un poco, para que el rótulo no se corte. */
export function textWidthEstimate(text: string, fontPx: number): number {
  return text.length * fontPx * 0.56;
}

export interface CdfModel {
  /** Puntos (FS, P(FS ≤ x)) en orden creciente de FS. */
  points: [number, number][];
  /** `samples`: la empírica exacta de las muestras guardadas; `histogram`: acumulada en los bordes de las 30 clases. */
  source: 'samples' | 'histogram';
  domain: [number, number];
  /** P(FS < 1) leída de la curva (la fracción de muestras válidas con FS < 1). */
  atOne: number;
  n: number;
  /** E19d.2: ninguna muestra válida tuvo FS < 1; la CDF no dice «0 %» sino la cota 3/N. `null` con al menos una. */
  zero: ZeroCountBound | null;
}

const MAX_CDF_POINTS = 400;

/** Probabilidad acumulada de la lista ordenada `sorted` en `x`: fracción con FS < x (estricta, como la PoF). */
function fractionBelow(sorted: readonly number[], x: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if ((sorted[mid] as number) < x) lo = mid + 1;
    else hi = mid;
  }
  return sorted.length === 0 ? 0 : lo / sorted.length;
}

/** FS de las muestras válidas guardadas (`store_samples`), ordenados. */
export function validFos(samples: SamplesOut | undefined): number[] {
  if (!samples) return [];
  return samples.fos.filter((v): v is number => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
}

/** La cota de la regla de tres si la CDF no tiene muestras bajo FS = 1 (E19d.2): la `upper_bound` del motor o 3/N. */
function zeroBound(atOne: number, n: number, pof: ReliabilityMethodOut['pof'] | undefined): ZeroCountBound | null {
  if (atOne !== 0 || n <= 0) return null;
  return { n, bound: pof?.upper_bound ?? 3 / n };
}

/**
 * CDF empírica del FS. Con las muestras guardadas es la exacta (escalera de las muestras ordenadas, adelgazada a 400 puntos como
 * máximo); sin ellas, la acumulada de las 30 clases en sus bordes. Sin histograma ni muestras no hay curva (Taylor).
 */
export function cdfModel(method: Pick<ReliabilityMethodOut, 'histogram' | 'samples' | 'pof' | 'n_valid'>): CdfModel | null {
  const sorted = validFos(method.samples);
  if (sorted.length >= 2) {
    const n = sorted.length;
    const stride = Math.max(1, Math.ceil(n / MAX_CDF_POINTS));
    const points: [number, number][] = [];
    for (let i = 0; i < n; i += stride) points.push([sorted[i] as number, (i + 1) / n]);
    if (points[points.length - 1]?.[0] !== sorted[n - 1]) points.push([sorted[n - 1] as number, 1]);
    const atOne = fractionBelow(sorted, 1);
    return { points, source: 'samples', domain: fsDomain(sorted[0] as number, sorted[n - 1] as number), atOne, n, zero: zeroBound(atOne, n, method.pof) };
  }
  const h = method.histogram;
  if (!h) return null;
  const total = h.counts.reduce((a, b) => a + b, 0);
  if (total === 0) return null;
  const width = (h.max - h.min) / h.counts.length;
  const points: [number, number][] = [[h.min, 0]];
  let acc = 0;
  h.counts.forEach((c, i) => {
    acc += c;
    points.push([i === h.counts.length - 1 ? h.max : h.min + (i + 1) * width, acc / total]);
  });
  // P(FS < 1): la PoF por conteo si el motor la dio; si no, la acumulada interpolada en FS = 1.
  let atOne = method.pof?.value;
  if (atOne === undefined) {
    atOne = 0;
    for (let i = 0; i < points.length; i += 1) {
      const p = points[i] as [number, number];
      if (p[0] >= 1) {
        const q = points[i - 1];
        atOne = q ? q[1] + ((1 - q[0]) / (p[0] - q[0] || 1)) * (p[1] - q[1]) : p[1];
        break;
      }
      atOne = p[1];
    }
  }
  return { points, source: 'histogram', domain: fsDomain(h.min, h.max), atOne, n: method.n_valid, zero: zeroBound(atOne, method.n_valid, method.pof) };
}

export interface SensitivityPanel {
  variable: string;
  values: number[];
  /** `null` donde el método no convergió. */
  fos: (number | null)[];
  /** FS del punto central (el valor del modelo): la referencia del barrido. */
  base: number | null;
  swing: number | null;
}

export interface SensitivityModel {
  panels: SensitivityPanel[];
  /** Dominio vertical común de todos los paneles (incluye FS = 1). */
  yDomain: [number, number];
}

function centerFos(v: SensitivityVar): number | null {
  if (v.fos.length === 0) return null;
  const mid = v.fos[(v.fos.length - 1) >> 1];
  return typeof mid === 'number' ? mid : null;
}

/** Un panel por variable (FS contra su valor, las demás en su valor del modelo) con un dominio de FS común, para comparar las pendientes. */
export function sensitivityModel(variables: readonly SensitivityVar[]): SensitivityModel {
  const finite = variables.flatMap((v) => v.fos).filter((f): f is number => typeof f === 'number' && Number.isFinite(f));
  const [lo, hi] = fsDomain(finite.length ? Math.min(...finite) : 1, finite.length ? Math.max(...finite) : 1);
  return {
    panels: variables.map((v) => ({ variable: v.variable, values: v.values, fos: v.fos, base: centerFos(v), swing: v.swing })),
    yDomain: [lo, hi],
  };
}

export interface TornadoRow {
  variable: string;
  low: number | null;
  high: number | null;
  swing: number | null;
}

export interface TornadoModel {
  rows: TornadoRow[];
  /** FS en los valores del modelo (referencia): el FS del punto central del barrido, o el del método. */
  base: number;
  domain: [number, number];
  /** Variables cuyo barrido no convergió en algún extremo: no tienen barra. */
  withoutBar: string[];
}

/**
 * Tornado: variables ordenadas por `swing` descendente (el motor ya las entrega así; se reordena por si el modelo viene de otro lado, con
 * el orden de entrada como desempate y los `swing` nulos al final). Cada barra va de `fos_at_low` a `fos_at_high` alrededor del FS base.
 */
export function tornadoModel(variables: readonly SensitivityVar[], fallbackBase: number): TornadoModel {
  const indexed = variables.map((v, i) => ({ v, i }));
  indexed.sort((a, b) => {
    const sa = a.v.swing;
    const sb = b.v.swing;
    if (sa === null && sb === null) return a.i - b.i;
    if (sa === null) return 1;
    if (sb === null) return -1;
    return sb - sa || a.i - b.i;
  });
  const rows = indexed.map(({ v }) => ({ variable: v.variable, low: v.fos_at_low, high: v.fos_at_high, swing: v.swing }));
  const mids = variables.map(centerFos).filter((x): x is number => x !== null);
  const base = mids.length ? (mids[0] as number) : fallbackBase;
  const ends = rows.flatMap((r) => [r.low, r.high]).filter((x): x is number => x !== null && Number.isFinite(x));
  const [lo, hi] = fsDomain(ends.length ? Math.min(...ends, base) : base, ends.length ? Math.max(...ends, base) : base);
  // Aire extra a los lados: los valores de los extremos se rotulan fuera de la barra.
  const room = (hi - lo) * 0.1;
  return { rows, base, domain: [lo - room, hi + room], withoutBar: rows.filter((r) => r.swing === null).map((r) => r.variable) };
}
