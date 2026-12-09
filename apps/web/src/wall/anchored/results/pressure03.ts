// Presiones apiladas del Lienzo de la 0.3 (MB3-E9 E-5): las tres componentes del informe (`pressure.components`: tierra, sobrecarga y agua) apiladas desde el muro
// hacia el terreno, y el total con sus escalones. Puro, sin DOM ni React: el `.tsx` solo pinta lo que sale de aquí. Ningún número se recalcula: cada capa
// es la evaluación de los tramos `[z0, p0, z1, p1]` del informe, a cada lado de cada quiebre (un escalón es un salto entre el valor de arriba y el de
// abajo), y las pruebas comparan sus áreas con `pressure.resultants`.
//
// Convenciones: `z` en m, positiva hacia abajo; `p` en kPa, positiva hacia el terreno. `side` es el lado del quiebre: -1 el valor justo encima y +1 justo debajo.

import type { AnchoredPressureReport, DiagramPiece } from '../types03';

export type Side = -1 | 1;
export interface PPt {
  /** kPa. */
  p: number;
  /** m. */
  z: number;
}

/** Valor de un diagrama por tramos en `z`, por el lado `side` (0 fuera del diagrama o en un tramo sin altura). En un escalón, `-1` da el de arriba y `1` el de abajo. */
export function pieceValue(pieces: readonly DiagramPiece[], z: number, side: Side): number {
  for (const [z0, p0, z1, p1] of pieces) {
    if (!(z1 > z0)) continue;
    const inside = side > 0 ? z >= z0 && z < z1 : z > z0 && z <= z1;
    if (inside) return p0 + ((p1 - p0) * (z - z0)) / (z1 - z0);
  }
  return 0;
}

const SETS = (p: AnchoredPressureReport): DiagramPiece[][] => [p.components.earth, p.components.surcharge, p.components.water, p.total_diagram];

/** Profundidades donde alguna componente o el total cambia de tramo, de menor a mayor y sin repetir. */
export function breakpoints(p: AnchoredPressureReport): number[] {
  const all = SETS(p).flatMap((set) => set.flatMap(([z0, , z1]) => [z0, z1]));
  const sorted = [...new Set(all)].sort((a, b) => a - b);
  return sorted.filter((z, i) => i === 0 || z - sorted[i - 1]! > 1e-12);
}

export type PressureLayerId = 'earth' | 'surcharge' | 'water';
export const LAYER_IDS: readonly PressureLayerId[] = ['earth', 'surcharge', 'water'];

export interface StackLayer {
  id: PressureLayerId;
  /** Polígono cerrado (borde de arriba hacia abajo y el de abajo de vuelta); `[]` si la componente no tiene tramos. */
  points: PPt[];
  /** kN/m: el área del polígono. */
  area: number;
  empty: boolean;
}

export interface TotalPoint extends PPt {
  side: Side;
}

export interface PressureStep {
  z: number;
  before: number;
  after: number;
}

export interface StackedPressure {
  /** Tierra, sobrecarga y agua, en el orden en que se apilan desde el muro. */
  layers: StackLayer[];
  /** El total (`total_diagram`) como poligonal, con sus escalones. */
  total: TotalPoint[];
  /** Los saltos del total (el contacto de dos estratos, por ejemplo). */
  steps: PressureStep[];
  /** kPa: el mayor valor del total. */
  pMax: number;
  /** m: hasta donde llega el diagrama. */
  zMax: number;
}

/** Área de un polígono `(p, z)` (fórmula del topógrafo). */
export function polygonArea(points: readonly PPt[]): number {
  let twice = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    twice += a.p * b.z - b.p * a.z;
  }
  return Math.abs(twice) / 2;
}

const same = (a: PPt, b: PPt): boolean => a.p === b.p && a.z === b.z;

/** Borde de una curva `value(z, side)` recorrida de arriba abajo por los intervalos entre quiebres. */
function edge(zs: readonly number[], value: (z: number, side: Side) => number): TotalPoint[] {
  const out: TotalPoint[] = [];
  const push = (pt: TotalPoint) => {
    if (out.length === 0 || !same(out[out.length - 1]!, pt)) out.push(pt);
  };
  for (let i = 0; i + 1 < zs.length; i += 1) {
    push({ p: value(zs[i]!, 1), z: zs[i]!, side: 1 });
    push({ p: value(zs[i + 1]!, -1), z: zs[i + 1]!, side: -1 });
  }
  return out;
}

export function stackedPressure(p: AnchoredPressureReport): StackedPressure {
  const zs = breakpoints(p);
  const comps = LAYER_IDS.map((id) => p.components[id]);
  const cumulative = (upTo: number) => (z: number, side: Side) => comps.slice(0, upTo + 1).reduce((s, pieces) => s + pieceValue(pieces, z, side), 0);
  const layers: StackLayer[] = LAYER_IDS.map((id, k) => {
    if (comps[k]!.length === 0) return { id, points: [], area: 0, empty: true };
    const upper = edge(zs, cumulative(k));
    const lower = edge(zs, k === 0 ? () => 0 : cumulative(k - 1)).reverse();
    const points: PPt[] = [...upper, ...lower].filter((pt, i, all) => i === 0 || !same(all[i - 1]!, pt)).map(({ p: pp, z }) => ({ p: pp, z }));
    return { id, points, area: polygonArea(points), empty: false };
  });
  const total = edge(zs, (z, side) => pieceValue(p.total_diagram, z, side));
  const steps: PressureStep[] = [];
  for (let i = 1; i < p.total_diagram.length; i += 1) {
    const a = p.total_diagram[i - 1]!;
    const b = p.total_diagram[i]!;
    if (Math.abs(a[2] - b[0]) < 1e-12 && Math.abs(a[3] - b[1]) > 1e-9) steps.push({ z: b[0], before: a[3], after: b[1] });
  }
  return {
    layers,
    total,
    steps,
    pMax: Math.max(0, ...p.total_diagram.flatMap((t) => [t[1], t[3]])),
    zMax: Math.max(0, ...p.total_diagram.map((t) => t[2])),
  };
}
