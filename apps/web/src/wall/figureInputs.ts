// Entradas de las figuras de la Parte 1 (MB-WD, correspondencia del informe de WA): el informe y el documento se
// convierten en los números que pide cada figura. Puro, sin DOM y sin importar tipos de `figures/`: las figuras reciben
// números simples y esta capa los arma (y la prueba los contrasta con el informe).

import { getAt, type Doc } from './form';
import type { WallReport } from './types';

/** Props de `PressureDiagram` (`input`): profundidades en m, presiones en kPa, cargas en kN/m. */
export interface PressureFigureInput {
  h: number;
  z1: number;
  z2: number;
  za: number;
  zb: number;
  pe: number;
  ps: number;
  th: [number, number];
  reaction: number;
}

/** Una fila de anclajes de `SectionDrawing`: profundidad, θ, L_f y L_b en m y grados. */
export interface SectionFigureRow {
  depth: number;
  inclination: number;
  unbonded: number;
  bond: number;
}

/** Props de `SectionDrawing` (`input`): H, D y la fila de anclajes en m; α y θ en grados. */
export interface SectionFigureInput {
  h: number;
  embedment: number;
  rows: SectionFigureRow[];
  criticalAngle: number;
  margin: number;
  shaftDiameter: number;
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** Profundidad `z` de la fila `index` del documento (`anchors.rows[index].depth`), o `null` si no es un número. */
function rowDepth(doc: Doc, index: number): number | null {
  const z = getAt(doc, `anchors.rows[${index}].depth`);
  return isNum(z) ? z : null;
}

/** α del plano crítico (MB-10), en grados: el valor de la hipótesis `critical_plane` del informe. */
export function criticalAngleOf(report: WallReport): number | null {
  const plane = report.assumptions.find((a) => a.id === 'critical_plane');
  return plane && typeof plane.value === 'number' ? plane.value : null;
}

/** Props del diagrama aparente (MB-3 a MB-6), o `null` si al documento le falta un dato de la figura. */
export function pressureFigureInput(report: WallReport, doc: Doc): PressureFigureInput | null {
  const h = getAt(doc, 'wall.height');
  const z1 = rowDepth(doc, 0);
  const z2 = rowDepth(doc, 1);
  const [za, zb] = report.pressure.breaks;
  const [t1, t2] = report.loads.th;
  if (!isNum(h) || z1 === null || z2 === null) return null;
  return {
    h,
    z1,
    z2,
    za,
    zb,
    pe: report.pressure.pe,
    ps: report.pressure.ps,
    th: [t1, t2],
    reaction: report.loads.reaction,
  };
}

/**
 * Props de la sección del muro con el diseño del documento (MB-9 a MB-16). `rows[i]` lleva la profundidad del
 * documento, la θ del diseño, y L_f y L_b de la fila `i`. `null` si falta un dato del documento o la hipótesis.
 */
export function sectionFigureInput(report: WallReport, doc: Doc): SectionFigureInput | null {
  const h = getAt(doc, 'wall.height');
  const shaft = getAt(doc, 'wall.shaft_diameter');
  const z1 = rowDepth(doc, 0);
  const z2 = rowDepth(doc, 1);
  const alpha = criticalAngleOf(report);
  if (!isNum(h) || !isNum(shaft) || z1 === null || z2 === null || alpha === null) return null;
  const d = report.design;
  const rows: SectionFigureRow[] = [z1, z2].map((depth, i) => ({
    depth,
    inclination: d.inclination,
    unbonded: d.unbonded_length[i],
    bond: d.bond_length[i],
  }));
  return {
    h,
    embedment: d.embedment_adopted,
    rows,
    criticalAngle: alpha,
    margin: d.margin,
    shaftDiameter: shaft,
  };
}
