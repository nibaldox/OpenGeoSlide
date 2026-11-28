// Curvas de resistencia de la v0.8 para los gráficos del panel de materiales (briefs/07_CONTRATOS_M1.md F8.2, F8.3 y F8.4). Lógica pura.
//
// Son las leyes del contrato evaluadas en la web **solo para dibujar**: el factor de seguridad lo calcula siempre el motor. Sirven para
// que el usuario vea la forma de lo que escribió (una curva, una moduladora, la envolvente de Barton-Bandis) y note un error de magnitud
// antes de calcular, como ya hace el panel con mb, s y a de Hoek-Brown.

import type { Point } from '../../engine/types';

/** Tope del ángulo total de Barton-Bandis, en grados (F8.2: el de Slide2 5.013 y de Hoek; no es un parámetro). */
export const BARTON_BANDIS_MAX_ANGLE = 70;

/**
 * Ángulo total de Barton-Bandis en grados (F8.2): θ = φr + JRC·log10(JCS/σ′n) si σ′n < JCS y θ = φr si σ′n ≥ JCS (el término de rugosidad no
 * es negativo), con el tope de 70°. Solo tiene sentido con σ′n > 0.
 */
export function bartonBandisAngle(phiR: number, jrc: number, jcs: number, sigma: number): number {
  const roughness = sigma < jcs ? jrc * Math.log10(jcs / sigma) : 0;
  return Math.min(phiR + roughness, BARTON_BANDIS_MAX_ANGLE);
}

/** τ de Barton-Bandis (F8.2; Barton y Choubey, 1977): τ = σ′n·tan θ, y τ = 0 con σ′n ≤ 0 (la resistencia a la tracción es nula). */
export function bartonBandisTau(phiR: number, jrc: number, jcs: number, sigma: number): number {
  if (!(sigma > 0)) return 0;
  return sigma * Math.tan((bartonBandisAngle(phiR, jrc, jcs, sigma) * Math.PI) / 180);
}

/** `n` puntos (σ′n, τ) de Barton-Bandis, equiespaciados de 0 a `sigmaMax`, para el gráfico. */
export function sampleBartonBandis(phiR: number, jrc: number, jcs: number, sigmaMax: number, n = 41): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < n; i += 1) {
    const sigma = (sigmaMax * i) / (n - 1);
    out.push([sigma, bartonBandisTau(phiR, jrc, jcs, sigma)]);
  }
  return out;
}

/**
 * τ de una curva τ–σ′n (F8.3): lineal por tramos; fuera de la tabla se prolonga el primer o el último tramo, y el valor se recorta a ≥ 0.
 * En un punto de quiebre vale el tramo de la izquierda. `points` debe tener al menos 2 puntos con σ′n estrictamente creciente.
 */
export function curveTau(points: readonly Point[], sigma: number): number {
  const n = points.length;
  if (n < 2) return Number.NaN;
  let k = 1;
  while (k < n - 1 && (points[k] as Point)[0] < sigma) k += 1;
  const a = points[k - 1] as Point;
  const b = points[k] as Point;
  const slope = (b[1] - a[1]) / (b[0] - a[0]);
  return Math.max(0, a[1] + (sigma - a[0]) * slope);
}

/**
 * Factor f(α) de la moduladora (F8.4): interpolación lineal entre filas y valor constante fuera de los extremos. `points` debe tener al
 * menos 1 punto con α estrictamente creciente; α va en grados.
 */
export function modifierFactor(points: readonly Point[], alpha: number): number {
  const n = points.length;
  if (n === 0) return Number.NaN;
  const first = points[0] as Point;
  const last = points[n - 1] as Point;
  if (alpha <= first[0]) return first[1];
  if (alpha >= last[0]) return last[1];
  let k = 1;
  while (k < n - 1 && (points[k] as Point)[0] < alpha) k += 1;
  const a = points[k - 1] as Point;
  const b = points[k] as Point;
  return a[1] + ((alpha - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
}

/** Puntos numéricos de una tabla de texto: solo si **todas** las filas son números finitos (si no, `null`: no hay nada fiable que dibujar). */
export function numericPoints(rows: readonly { x: string; y: string }[], parse: (text: string) => number | null): Point[] | null {
  const out: Point[] = [];
  for (const row of rows) {
    const x = parse(row.x);
    const y = parse(row.y);
    if (x === null || y === null) return null;
    out.push([x, y]);
  }
  return out;
}

/**
 * Marcas «redondas» de un eje entre `min` y `max` (1, 2 o 5 por una potencia de 10), unas `count`. Siempre incluye los extremos redondeados
 * hacia afuera; con `min === max` abre el intervalo para que el eje no quede vacío.
 */
export function niceTicks(min: number, max: number, count = 5): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  let lo = Math.min(min, max);
  let hi = Math.max(min, max);
  if (lo === hi) {
    const pad = lo === 0 ? 1 : Math.abs(lo) * 0.5;
    lo -= lo === 0 ? 0 : pad;
    hi += pad;
  }
  const raw = (hi - lo) / Math.max(1, count);
  const power = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / power;
  const step = (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10) * power;
  const first = Math.floor(lo / step + 1e-9) * step;
  const last = Math.ceil(hi / step - 1e-9) * step;
  const out: number[] = [];
  for (let i = 0; first + i * step <= last + step * 1e-9 && i < 50; i += 1) out.push(Number((first + i * step).toPrecision(12)));
  return out;
}

/** Datos de un gráfico de resistencia: las series (continua = la ley tal como se escribió; de trazos = prolongación o referencia) y sus puntos. */
export interface ChartData {
  /** Polilíneas continuas. */
  solid: Point[][];
  /** Polilíneas de trazos. */
  dashed: Point[][];
  /** Puntos de la tabla del usuario, que se marcan uno por uno. */
  markers: Point[];
  xDomain: [number, number];
}

/**
 * Gráfico de una curva τ–σ′n válida (F8.3): los tramos de la tabla en línea continua y, de trazos, las dos prolongaciones que usa el motor (la
 * del primer tramo hasta σ′n = 0 y la del último, un 25 % más allá del último punto), recortadas a τ ≥ 0.
 */
export function curveChartData(points: readonly Point[]): ChartData {
  const first = points[0] as Point;
  const last = points[points.length - 1] as Point;
  const span = last[0] - Math.min(0, first[0]);
  const xMax = last[0] + (span > 0 ? span * 0.25 : 1);
  const dashed: Point[][] = [
    [
      [last[0], last[1]],
      [xMax, curveTau(points, xMax)],
    ],
  ];
  if (first[0] > 0) {
    dashed.push([
      [0, curveTau(points, 0)],
      [first[0], first[1]],
    ]);
  }
  return { solid: [points.map((p): Point => [p[0], p[1]])], dashed, markers: points.map((p): Point => [p[0], p[1]]), xDomain: [0, xMax] };
}

/** Gráfico de una moduladora válida (F8.4): f(α) entre −90° y 90°, con el valor constante fuera de los extremos de la tabla, de trazos. */
export function anisotropyChartData(points: readonly Point[]): ChartData {
  const first = points[0] as Point;
  const last = points[points.length - 1] as Point;
  const dashed: Point[][] = [];
  if (first[0] > -90) {
    dashed.push([
      [-90, first[1]],
      [first[0], first[1]],
    ]);
  }
  if (last[0] < 90) {
    dashed.push([
      [last[0], last[1]],
      [90, last[1]],
    ]);
  }
  return { solid: [points.map((p): Point => [p[0], p[1]])], dashed, markers: points.map((p): Point => [p[0], p[1]]), xDomain: [-90, 90] };
}

/** σ′n máximo del gráfico de Barton-Bandis: JCS/20, el orden de los esfuerzos normales de un talud frente a la resistencia de las paredes. */
export function bartonBandisChartStress(jcs: number): number {
  return jcs / 20;
}

/**
 * Gráfico de Barton-Bandis (F8.2, F8.6): la envolvente de pico en línea continua y, de trazos, la del estado «Residual» (JRC = 0, τ = σ′n·tan φr).
 * Sin marcadores: no hay tabla del usuario.
 */
export function bartonBandisChartData(phiR: number, jrc: number, jcs: number): ChartData {
  const xMax = bartonBandisChartStress(jcs);
  return {
    solid: [sampleBartonBandis(phiR, jrc, jcs, xMax)],
    dashed: [
      [
        [0, 0],
        [xMax, bartonBandisTau(phiR, 0, jcs, xMax)],
      ],
    ],
    markers: [],
    xDomain: [0, xMax],
  };
}
