// Tipos del muro continuo anclado (`wall.type === "anchored_wall"`, formato 0.3, contrato MB3 y MB3-E9): el documento, tipado desde
// `schema/ogw-0.3.schema.json` (`documentoAnclado` y sus definiciones), y el informe de `ogs wall`/`wallEngine.design` (`AnchoredReport`),
// tipado desde informes reales (fixtures de `fixtures/`, generados con el CLI) y desde `crates/ogs-wall/src/report.rs`.
// Sin lógica de cálculo: el motor es la autoridad. Solo hay un tipo, constantes y una guarda de forma.
//
// El archivo es del chunk diferido de la 0.3, salvo por los tipos que `wall/types.ts` toma con `import type` (se borran al compilar: no pesan en el
// chunk principal). `types03.test.ts` amarra estos tipos al esquema, a los informes y a los `WarningCode` del motor.

import type { WallAssumption, WallDensityName, WallMeta, WallSoilName, WallTendon, WallWarning } from '../types';

// ── Documento ───────────────────────────────────────────────────────────────────────────────────────────────────

export type AnchoredConstruction = 'secant_pile' | 'diaphragm' | 'sheet_pile';

/** `wall.embedment`: `none` (por omisión) o `given` con su largo, que el motor no verifica (lo usa el puente al talud). */
export type AnchoredEmbedment = { method: 'none' } | { method: 'given'; /** D, m. */ depth: number };

export interface AnchoredWall {
  type: 'anchored_wall';
  construction: AnchoredConstruction;
  /** H, m. */
  height: number;
  /** a, m: obligatorio con `secant_pile` y prohibido con los otros dos. */
  profile_spacing?: number;
  embedment?: AnchoredEmbedment;
  /** kN/m: el motor la valida y no la usa; la usa el puente al talud. */
  shear_capacity?: number;
}

export interface AnchoredStratum {
  /** Por omisión «estrato <i+1>». */
  name?: string;
  /** m: el primero 0, los siguientes en orden creciente. */
  top_depth: number;
  /** γ, kN/m³. */
  unit_weight: number;
  /** γsat, kN/m³: obligatorio donde la napa cruza el estrato dentro de [0, H]. */
  unit_weight_sat?: number;
  /** φ′, grados. */
  friction_angle: number;
  /** Solo 0 en la 0.3. */
  cohesion?: 0;
  /** kN/m: solo con `bond.by_stratum`. */
  bond_ultimate_transfer?: number;
  /** Por omisión true. */
  bond_allowed?: boolean;
  /** c_u, kPa: obligatoria en los estratos que cruza el mecanismo de fondo si hay `basal`. */
  undrained_strength?: number;
}

export interface AnchoredWaterLevels {
  /** z_w, m. */
  table_depth: number;
  /** z_e, m: por omisión H. */
  excavation_depth?: number;
  /** γw, kN/m³: por omisión 9,81. */
  unit_weight?: number;
}
export type AnchoredWater = 'none' | AnchoredWaterLevels;

export interface AnchoredSurcharge {
  /** q, kPa. */
  pressure: number;
  /** K de la sobrecarga: obligatorio con `pressure > 0`, sin valor por omisión. */
  coefficient?: 'ka' | 'k0' | number;
}

export interface AnchoredGround {
  strata: AnchoredStratum[];
  water: AnchoredWater;
  surcharge?: AnchoredSurcharge;
}

/** Transferencia última del bulbo: kN/m, o una fila de la tabla 6 de FHWA-IF-99-015. */
export type AnchoredTransfer = number | { table: 'fhwa_table_6'; soil: WallSoilName; density: WallDensityName; spt_n?: number };

/** El bulbo común. Cada fila puede traer un `Partial` que reemplaza campo a campo. */
export interface AnchoredBond {
  /** Con `by_stratum: true` no se escribe; si no, es obligatorio. */
  ultimate_transfer?: AnchoredTransfer;
  /** Por omisión false. */
  by_stratum?: boolean;
  /** FS_b. */
  factor_of_safety: number;
  /** m. */
  min_length: number;
  /** m. */
  max_length: number;
  /** Δ_b, m. */
  length_step: number;
  justification?: string;
  /** Por omisión «plane». */
  start?: 'plane' | 'auto';
}

export interface AnchoredUnbonded {
  /** m: por omisión 4,5 (torón) o 3,0 (barra). */
  min_length?: number;
  /** «auto» (por omisión) o m. */
  margin?: 'auto' | number;
}

export interface AnchoredRow {
  /** z, m: 0 < z₁ < … < z_N < H. */
  depth: number;
  /** θ de la fila, grados; si falta, la común. */
  inclination?: number;
  /** s de la fila, m; si falta, la común. */
  spacing?: number;
  bond?: Partial<AnchoredBond>;
  unbonded?: AnchoredUnbonded;
}

export interface AnchoredAnchors {
  rows: AnchoredRow[];
  inclination?: number;
  spacing?: number;
  tendon: WallTendon;
  bond: AnchoredBond;
  unbonded?: AnchoredUnbonded;
  /** c_mín, m. */
  min_cover: number;
  /** Por omisión «min». */
  plane_phi?: 'min' | 'toe' | number;
}

export interface AnchoredProfile {
  id: string;
  /** cm³. */
  section_modulus: number;
  /** mm. */
  depth: number;
  /** mm. */
  flange_width: number;
}

export interface AnchoredStructure {
  /** f_y, MPa. */
  steel_yield: number;
  /** r, en (0, 1]. */
  allowable_ratio: number;
  /** Solo con `secant_pile`. Por omisión «builtin_w_shapes». */
  catalog?: 'builtin_w_shapes' | AnchoredProfile[];
}

export type AnchoredBasalMethod = 'das_chang' | 'terzaghi' | 'bjerrum_eide';
export type AnchoredBasalCondition = 'permanent' | 'temporary';

export interface AnchoredBasal {
  method: AnchoredBasalMethod;
  /** B, m. */
  width: number;
  /** L, m: solo con `das_chang`. */
  length?: number;
  /** Nc, en (0, 12]: obligatorio con `terzaghi` y `bjerrum_eide`, prohibido con `das_chang`. */
  nc?: number;
  /** m, mayor que H. */
  firm_depth?: number;
  condition: AnchoredBasalCondition;
}

export interface AnchoredDocument {
  format: 'opengeoslide-wall';
  version: '0.3';
  units: 'SI';
  meta: WallMeta;
  wall: AnchoredWall;
  ground: AnchoredGround;
  anchors: AnchoredAnchors;
  structure?: AnchoredStructure;
  basal?: AnchoredBasal;
}

// ── Avisos ──────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Los `code` de aviso que trae la 0.3 y no existían antes: los de A (presiones), B (anclajes), C (viga y sección) y D (fondo), y
 * `anchor_inclination_below_practice` (MB3-E9 E-8, θ < 10°; el motor lo emitirá después, la unión ya lo admite). `types03.test.ts` los compara con
 * los `WarningCode` de `crates/ogs-wall/src/report.rs`. `wall/types.ts` los suma a `WallWarningCode`.
 */
export const ANCHORED_WARNING_CODES = [
  'embedment_not_checked',
  'stability_below_subgrade_not_checked',
  'water_table_below_subgrade',
  'bond_in_weak_stratum',
  'row_not_feasible',
  'continuous_beam_uplift',
  'profile_fit_not_checked',
  'no_profile',
  'structural_design_not_covered',
  'basal_ns_above_4',
  'basal_fs_below_minimum',
  'basal_nc_outside_chart',
  'basal_no_uplift_load',
  'anchor_inclination_below_practice',
] as const;
export type AnchoredWarningCode = (typeof ANCHORED_WARNING_CODES)[number];

// ── Informe ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** Un diagrama por tramos `[z0, p0, z1, p1]` (m, kPa), de arriba abajo y con escalones. */
export type DiagramPiece = [number, number, number, number];

export interface AnchoredPressureReport {
  /** K_A de Rankine de cada estrato. */
  k_a_by_stratum: number[];
  /** K de la sobrecarga de cada estrato. */
  k_surcharge_by_stratum: number[];
  /** P_R,i, kN/m. */
  rankine_resultant_by_stratum: number[];
  rankine_resultant: number;
  apparent_resultant: number;
  /** p_e del trapecio, kPa. */
  pe: number;
  /** El mayor K·q sobre el sello, kPa. */
  ps: number;
  /** [z_a, z_b], m. */
  breaks: [number, number];
  rankine_diagram: DiagramPiece[];
  components: { earth: DiagramPiece[]; surcharge: DiagramPiece[]; /** `[]` sin agua sobre el sello. */ water: DiagramPiece[] };
  total_diagram: DiagramPiece[];
  resultants: { earth: number; surcharge: number; water: number; total: number };
  /** γw·(z_e − z_w) bajo el sello, kPa, o 0. */
  water_below_subgrade: number;
}

export interface AnchoredLoadsReport {
  /** [z₁, …, z_N, H], m. */
  supports: number[];
  total_resultant: number;
  /** Las cargas de diseño, kN/m. */
  tributary: { limits: number[]; anchors: number[]; seal: number };
  /** El método de la rótula, de contraste. */
  hinge: { anchors: number[]; seal: number };
}

export type RowGoverns = 'geometry' | 'minimum' | 'cover' | 'bond_stratum';
export type RowReason = 'bond_exceeds_max' | 'cover_below_min' | 'bulb_without_allowed_stratum' | 'bond_start_no_allowed_stratum' | 'bond_capacity_insufficient';

export interface BulbSegment {
  /** Nombre del estrato. */
  stratum: string;
  /** Posición en `ground.strata`, desde 0. */
  index: number;
  z0: number;
  z1: number;
  /** m a lo largo del anclaje. */
  length: number;
  /** kN/m; `null` si el documento no trae `bond_ultimate_transfer` en ese estrato. */
  q_u: number | null;
  bond_allowed: boolean;
}

export interface BulbReport {
  z_start: number;
  z_end: number;
  segments: BulbSegment[];
  /** m de bulbo en estratos sin adherencia. */
  weak_length: number;
  /** φ′ del plano crítico, grados. */
  plane_phi: number;
}

export interface RowReport {
  depth: number;
  inclination: number;
  spacing: number;
  /** kN por anclaje. */
  design_load: number;
  vertical_load: number;
  design_load_hinge: number;
  crossing_length: number;
  unbonded_geometric: number;
  unbonded_length: number;
  unbonded_governs: RowGoverns;
  margin: number;
  bond_required: number;
  bond_length: number;
  anchor_length: number;
  /** Solo la primera fila; `null` en las demás. */
  cover: number | null;
  bulb_center_depth: number;
  x_tip: number;
  /** `null` con barra. */
  strands: number | null;
  bulb: BulbReport;
  feasible: boolean;
  reasons: RowReason[];
}

export interface BeamReport {
  /** kN/m, una por apoyo (las filas y el sello). */
  reactions: number[];
  /** Hay una reacción negativa. */
  uplift: boolean;
  m_max: number;
  z_m_max: number;
  m_support: number[];
  sum_reactions: number;
  shear_max: number;
}

export interface MomentsReport {
  m1_cantilever: number;
  pl2_10_envelope: number;
  m_max_hinge: number;
  z_m_max_hinge: number;
  m_max_beam: number;
}

/** `wall.section`: según la construcción, con `secant_pile` (perfil, o `null` si ninguno alcanza), `sheet_pile` (solo S) o `diaphragm` (solo M y V). */
export type SectionReport =
  | { m_design_profile: number; section_modulus_required: number; profile: AnchoredProfile | null }
  | { section_modulus_required: number }
  | { m_design: number; shear_max: number };

export interface AnchoredWallReport {
  beam: BeamReport;
  moments: MomentsReport;
  /** kN·m/m. */
  m_design: number;
  /** kN·m por perfil: `null` salvo con `secant_pile`. */
  m_design_profile: number | null;
  shear_max: number;
  /** `null` sin `structure`. */
  section: SectionReport | null;
}

/** Cada método llena solo sus términos (`das_chang`, `terzaghi` o `bjerrum_eide`); los demás no salen del JSON. */
export interface BasalTerms {
  b_prime?: number;
  b_double_prime?: number;
  shape_factor?: number;
  bearing?: number;
  shear?: number;
  numerator?: number;
  block_width?: number;
  weight?: number;
  surcharge_load?: number;
  shear_resistance?: number;
  driving?: number;
  resisting?: number;
  denominator?: number;
  nc?: number;
}

export interface BasalReport {
  method: AnchoredBasalMethod;
  condition: AnchoredBasalCondition;
  /** `null` si `terzaghi` no tiene levantamiento neto (`basal_no_uplift_load`). */
  fs: number | null;
  /** 2,5 (permanente) o 1,5 (temporal). */
  fs_min: number;
  /** `fs ≥ fs_min`; `true` sin `fs`. `false` es un aviso, no un error. */
  ok: boolean;
  ns: number;
  ns_with_surcharge: number;
  sigma_v: number;
  surcharge: number;
  c_base: number;
  shear_resultant: number;
  mechanism_depth: number;
  firm: { t: number | null; governs: boolean };
  terms: BasalTerms;
}

export interface AnchoredReport {
  engine: string;
  document_version: string;
  wall_type: 'anchored_wall';
  assumptions: WallAssumption[];
  pressure: AnchoredPressureReport;
  loads: AnchoredLoadsReport;
  /** Una por fila de anclajes, en el orden del documento. */
  rows: RowReport[];
  wall: AnchoredWallReport;
  /** Solo si el documento trae `basal`. */
  basal?: BasalReport;
  /** Los mismos avisos que los demás tipos (`WallWarning`): `code`, `message` en español y `path`. */
  warnings: WallWarning[];
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Verdadero si `x` tiene la forma del informe de `anchored_wall`. No comprueba las cifras. */
export function isAnchoredReport(x: unknown): x is AnchoredReport {
  return (
    isObj(x) &&
    typeof x.engine === 'string' &&
    x.wall_type === 'anchored_wall' &&
    Array.isArray(x.assumptions) &&
    isObj(x.pressure) &&
    isObj(x.loads) &&
    Array.isArray(x.rows) &&
    isObj(x.wall) &&
    Array.isArray(x.warnings)
  );
}
