// Entradas de las figuras de la Parte 1 (MB-WD, correspondencia del informe de WA): el informe y el documento se
// convierten en los números que pide cada figura. Puro, sin DOM y sin importar tipos de `figures/`: las figuras reciben
// números simples y esta capa los arma (y la prueba los contrasta con el informe).

import { getAt, type Doc } from './form';
import type {
  WallCaseId,
  WallReport,
  WallRetainingReport,
  WallSeismicTable,
  WallSheetPileReport,
  WallSheetPileBlock,
} from './types';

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

// ── Figuras de la Parte 2 (MB-WE): muro en voladizo, empuje sísmico y tablestaca ─────────────────────────────

/** Un número del documento en `path`, o `null` si no es un número finito. */
function numAt(doc: Doc, path: string): number | null {
  const v = getAt(doc, path);
  return isNum(v) ? v : null;
}

/** Props de `RetainingDrawing` (`input`), sin el nombre del caso: en m, kN/m y kPa. */
export interface CantileverFigureInput {
  stemHeight: number;
  stemThickness: number;
  baseThickness: number;
  toe: number;
  heel: number;
  key: { depth: number; width: number; offset: number } | null;
  frontCover: number;
  passiveDepth: number;
  surcharge: number;
  weights: { part: 'stem' | 'base' | 'key' | 'soil_over_heel'; weight: number }[];
  forces: {
    activeH: number;
    activeV: number;
    surchargeH: number;
    surchargeV: number;
    passiveH: number;
    passiveV: number;
    normal: number;
  };
}

/**
 * Entrada de la figura del muro en voladizo para el caso `caseId` (el del selector; por omisión, `default_case`). La
 * geometría sale del documento; el pasivo, los pesos y las fuerzas, del informe. `null` si falta un dato o el informe no
 * trae ese caso.
 */
export function cantileverFigureInput(report: WallRetainingReport, doc: Doc, caseId: WallCaseId): CantileverFigureInput | null {
  const stability = report.stability;
  const row = stability.cases.find((c) => c.id === caseId);
  const stemHeight = numAt(doc, 'wall.stem.height');
  const stemThickness = numAt(doc, 'wall.stem.thickness');
  const baseThickness = numAt(doc, 'wall.base.thickness');
  const toe = numAt(doc, 'wall.base.toe');
  const heel = numAt(doc, 'wall.base.heel');
  const frontCover = numAt(doc, 'ground.front_cover');
  const passiveDepth = stability.geometry.passive_depth;
  if (!row || [stemHeight, stemThickness, baseThickness, toe, heel, frontCover].some((v) => v === null)) return null;

  let key: CantileverFigureInput['key'] = null;
  if (getAt(doc, 'wall.key') !== undefined) {
    const depth = numAt(doc, 'wall.key.depth');
    const width = numAt(doc, 'wall.key.width');
    const offset = numAt(doc, 'wall.key.offset');
    if (depth === null || width === null || offset === null) return null;
    key = { depth, width, offset };
  }

  return {
    stemHeight: stemHeight as number,
    stemThickness: stemThickness as number,
    baseThickness: baseThickness as number,
    toe: toe as number,
    heel: heel as number,
    key,
    frontCover: frontCover as number,
    passiveDepth,
    surcharge: numAt(doc, 'ground.surcharge') ?? 0,
    weights: stability.weights.map((w) => ({ part: w.part, weight: w.weight })),
    forces: {
      activeH: row.active_h,
      activeV: row.active_v,
      surchargeH: row.surcharge_h,
      surchargeV: row.surcharge_v,
      passiveH: row.passive_h,
      passiveV: row.passive_v,
      normal: row.normal,
    },
  };
}

/** Una fila del barrido, en las unidades del gráfico (kN/m). */
export interface SeismicFigureRow {
  kh: number;
  status: 'ok' | 'no_solution';
  deltaPae: number | null;
  deltaPaeHorizontal: number | null;
  deltaPaeSeedWhitman: number;
}

/** Props de `SeismicChart` (`input`): k_h,lím y las filas del barrido. */
export interface SeismicFigureInput {
  khLimit: number;
  rows: SeismicFigureRow[];
}

/** Entrada del gráfico ΔP_AE frente a k_h, desde el barrido sísmico del informe (muro en voladizo o empuje sísmico). */
export function seismicFigureInput(table: WallSeismicTable): SeismicFigureInput {
  return {
    khLimit: table.kh_limit,
    rows: table.rows.map((r) => ({
      kh: r.kh,
      status: r.status,
      deltaPae: r.delta_pae,
      deltaPaeHorizontal: r.delta_pae_horizontal,
      deltaPaeSeedWhitman: r.delta_pae_seed_whitman,
    })),
  };
}

/** Props de `SheetPileDiagram` (`input`): en m, kPa y kN·m/m. `waterDepth` es `null` sin agua. */
export interface SheetPileFigureInput {
  retainedHeight: number;
  waterDepth: number | null;
  diagram: WallSheetPileBlock['diagram'];
  embedmentAdopted: number;
  l3: number;
  l4: number;
  l5: number;
  maxMoment: number;
  maxMomentDepth: number;
}

/** Entrada de la figura de la tablestaca: H y el nivel del agua del documento; el diagrama y las cotas, del informe. */
export function sheetPileFigureInput(report: WallSheetPileReport, doc: Doc): SheetPileFigureInput | null {
  const retainedHeight = numAt(doc, 'wall.retained_height');
  if (retainedHeight === null) return null;
  const b = report.sheet_pile;
  const water = getAt(doc, 'ground.water');
  const waterDepth = typeof water === 'object' && water !== null ? numAt(doc, 'ground.water.depth') : null;
  return {
    retainedHeight,
    waterDepth,
    diagram: b.diagram,
    embedmentAdopted: b.embedment_adopted,
    l3: b.l3,
    l4: b.l4,
    l5: b.l5,
    maxMoment: b.max_moment,
    maxMomentDepth: b.max_moment_depth,
  };
}
