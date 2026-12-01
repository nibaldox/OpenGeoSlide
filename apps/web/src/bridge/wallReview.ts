// Revisión del muro en el resultado del talud creado desde un muro (MB-E27.4). Lógica pura, sin React ni WASM: con el origen que el
// editor conserva en memoria (los polígonos rígidos, el pie y los anclajes) y el informe del motor, dice si la superficie crítica
// de algún método cruza el muro (entra más de 0,01 m en un polígono rígido: el FS no es el de estabilidad global y el resultado
// se bloquea) o si pasa bajo el pie, y a qué distancia, medida en la vertical del pie. Rozar la esquina es lo normal (X7a: 0,014 y
// 0,026 m), así que no hay margen mínimo bajo el pie.

import type { AnalysisReport, MethodReport, Point, Region } from '../engine/types';
import type { WallOrigin } from './wallToSlope';

/** Lo que una superficie puede entrar en la región rígida sin que se cuente como cruce, m (MB-E27.4). */
export const CROSS_TOLERANCE = 0.01;
/** Paso máximo del muestreo de la superficie, m. */
const STEP = 0.0025;
const MAX_SAMPLES = 24000;

export type WallReviewStatus = 'changed' | 'blocked' | 'under' | 'apart';

export interface WallReviewResult {
  status: WallReviewStatus;
  /** Mayor penetración en la región rígida entre los métodos, m (0 si ninguno entra). */
  penetration: number;
  /** Distancia vertical del pie a la superficie del método con menor FS, m (≥ 0), o `null` si esa superficie no llega a la vertical del pie. */
  depth: number | null;
  /** El motor avisó `reinforcement_outside_mass`: los anclajes no intervienen en la superficie crítica. */
  outsideMass: boolean;
}

export const BLOCKED_TEXT = 'La superficie crítica cruza el muro: este FS no es el de estabilidad global.';
export const APART_TEXT = 'La superficie crítica no llega a la vertical del pie del muro.';
export const CHANGED_TEXT = 'El talud cambió: la revisión del muro ya no aplica.';
export const OUTSIDE_MASS_TEXT = 'Los anclajes no intervienen en la superficie crítica.';
export const NOT_A_DESIGN_TEXT = 'Esta revisión no reemplaza el diseño estructural del muro ni la capacidad de soporte.';
export const VALIDATION_TEXT = 'Representación validada contra GEO5 (talud con muro de gravedad, ±2 %). Sin validar contra FHWA-IF-99-015, ej. 1: la fuente no da método ni superficie.';

/** «La superficie crítica pasa bajo el pie del muro (a 0,03 m).» */
export function underFootText(depth: number): string {
  return `La superficie crítica pasa bajo el pie del muro (a ${depth.toFixed(2).replace('.', ',')} m).`;
}

/** Ordenada de la superficie de un método en cada abscisa de su tramo `[x0, x1]`. */
interface Curve {
  x0: number;
  x1: number;
  y: (x: number) => number;
}

function curveOf(r: MethodReport): Curve | null {
  if (r.status !== 'converged') return null;
  const s = r.surface;
  if ('points' in s) {
    const pts = [...s.points].sort((a, b) => a[0] - b[0]);
    if (pts.length < 2) return null;
    return {
      x0: pts[0]![0],
      x1: pts[pts.length - 1]![0],
      y: (x) => {
        let k = 0;
        while (k + 2 < pts.length && pts[k + 1]![0] < x) k += 1;
        const [xa, ya] = pts[k]!;
        const [xb, yb] = pts[k + 1]!;
        return xb === xa ? ya : ya + ((x - xa) * (yb - ya)) / (xb - xa);
      },
    };
  }
  const slices = r.slices;
  if (slices.length === 0) return null;
  const x0 = Math.min(...slices.map((q) => q.x_left));
  const x1 = Math.max(...slices.map((q) => q.x_right));
  // La rama inferior del círculo: la base de las dovelas.
  return { x0, x1, y: (x) => s.yc - Math.sqrt(Math.max(0, s.r * s.r - (x - s.xc) ** 2)) };
}

/** Distancia de un punto a un segmento. */
function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Cuánto entra el punto en el polígono: su distancia al contorno si está dentro, 0 si está fuera o sobre el borde. */
export function depthInside(p: Point, polygon: readonly Point[]): number {
  let inside = false;
  let edge = Infinity;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    edge = Math.min(edge, distToSegment(p, a, b));
  }
  return inside ? edge : 0;
}

/** Mayor penetración de la superficie en los polígonos rígidos, m. */
export function penetration(curve: Curve, rigid: readonly Point[][]): number {
  const n = Math.min(MAX_SAMPLES, Math.max(2, Math.ceil((curve.x1 - curve.x0) / STEP)));
  const boxes = rigid.map((poly) => {
    const xs = poly.map((q) => q[0]);
    const ys = poly.map((q) => q[1]);
    return { poly, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  });
  let max = 0;
  for (let i = 0; i <= n; i += 1) {
    const x = curve.x0 + ((curve.x1 - curve.x0) * i) / n;
    const p: Point = [x, curve.y(x)];
    for (const box of boxes) {
      if (p[0] <= box.x0 || p[0] >= box.x1 || p[1] <= box.y0 || p[1] >= box.y1) continue;
      max = Math.max(max, depthInside(p, box.poly));
    }
  }
  return max;
}

/**
 * Revisa la superficie crítica contra el origen del muro. `regions` son las del talud actual: si cambiaron, la revisión ya no
 * aplica. Sin un método convergido con superficie, no hay revisión (`null`).
 */
export function reviewWall(origin: WallOrigin, regions: readonly Region[], report: AnalysisReport | null): WallReviewResult | null {
  if (report === null) return null;
  const outsideMass = report.results.some((r) => r.warnings.includes('reinforcement_outside_mass'));
  if (JSON.stringify(regions) !== origin.regions) return { status: 'changed', penetration: 0, depth: null, outsideMass };
  const curves = report.results.flatMap((r) => {
    const curve = curveOf(r);
    return curve ? [{ r, curve }] : [];
  });
  if (curves.length === 0) return null;
  const worst = Math.max(...curves.map(({ curve }) => penetration(curve, origin.rigid)));
  // La superficie «crítica» es la del método con el menor FS.
  const critical = curves.reduce((a, b) => ((b.r.fos ?? Infinity) < (a.r.fos ?? Infinity) ? b : a));
  const [fx, fy] = origin.foot;
  const reaches = fx >= critical.curve.x0 && fx <= critical.curve.x1;
  const depth = reaches ? Math.max(0, fy - critical.curve.y(fx)) : null;
  if (worst > CROSS_TOLERANCE) return { status: 'blocked', penetration: worst, depth, outsideMass };
  return { status: depth === null ? 'apart' : 'under', penetration: worst, depth, outsideMass };
}
