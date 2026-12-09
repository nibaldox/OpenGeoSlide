// Tipos del documento .ogw.json (contrato MB §3 para la Parte 1, versión 0.1; §P2.5 para la Parte 2, versión 0.2) y del
// informe (§4 y §P2.6), y las guardas: `isWallReport` (Parte 1, sin cambios), las de cada tipo de la 0.2, `wallKind(doc)`
// y `reportKind(report)`. Sin lógica de cálculo: el motor (ogs_wall_wasm) es la autoridad. Las guardas comprueban la
// forma del informe, no sus cifras.

import type { AnchoredReport, AnchoredWarningCode } from './anchored/types03';

// ── Tipos de muro ───────────────────────────────────────────────────────────────────────────────────────────

/** Los cinco valores de `wall.type`: la Parte 1, los tres de la 0.2 y `anchored_wall` (0.3, cuyo código vive en el chunk diferido `wall/anchored/`). */
export type WallKind = 'soldier_pile_lagging' | 'cantilever_retaining' | 'earth_thrust' | 'cantilever_sheet_pile' | 'anchored_wall';
export const WALL_KINDS: readonly WallKind[] = [
  'soldier_pile_lagging',
  'cantilever_retaining',
  'earth_thrust',
  'cantilever_sheet_pile',
  'anchored_wall',
];

// ── Documento ───────────────────────────────────────────────────────────────────────────────────────────────

export type WallSoilName = 'sand_and_gravel' | 'sand' | 'sand_and_silt' | 'silt_clay_low_plasticity';
export type WallDensityName = 'loose' | 'medium_dense' | 'dense' | 'stiff' | 'hard';

export interface WallMeta {
  id: string;
  title: string;
  notes?: string;
}

export interface WallSection {
  type: 'soldier_pile_lagging';
  /** H, m. */
  height: number;
  /** b, m. */
  shaft_diameter: number;
  /** L_muro, m. */
  length: number;
}

export interface WallSoil {
  /** γ, kN/m³. */
  unit_weight: number;
  /** φ′, grados. */
  friction_angle: number;
  /** kPa; 0 en la versión 0.1. */
  cohesion: number;
}

export interface WallGround {
  retained: WallSoil;
  below_subgrade: WallSoil;
  /** q_s, kPa. Por omisión 0. */
  surcharge?: number;
  water: 'none';
}

export interface WallAnchorRow {
  /** z, m. */
  depth: number;
}

export type WallTendon = { type: 'strand'; strand_smts: number } | { type: 'bar' };

export interface WallTableTransfer {
  table: 'fhwa_table_6';
  soil: WallSoilName;
  density: WallDensityName;
  spt_n?: number;
}

export interface WallBond {
  /** kN/m, o la fila de la tabla 6. */
  ultimate_transfer: number | WallTableTransfer;
  /** FS_b. */
  factor_of_safety: number;
  /** m. */
  min_length: number;
  /** m. */
  max_length: number;
  /** m (Δ_b). */
  length_step: number;
  justification?: string;
}

export interface WallUnbonded {
  /** m. Por omisión 4,5 (torón) o 3,0 (barra). */
  min_length?: number;
  /** «auto» o m. Por omisión «auto». */
  margin?: 'auto' | number;
}

export interface WallAnchors {
  rows: WallAnchorRow[];
  /** θ, grados. */
  inclination: number;
  /** s, m. */
  spacing: number;
  tendon: WallTendon;
  bond: WallBond;
  unbonded?: WallUnbonded;
  /** c_mín, m. */
  min_cover: number;
}

export interface WallCatalogEntry {
  id: string;
  /** cm³. */
  section_modulus: number;
  /** mm. */
  depth: number;
  /** mm. */
  flange_width: number;
}

export interface WallEmbedment {
  method: 'broms';
  /** Por omisión true (D5). */
  active_pressure?: boolean;
  /** FS_p. */
  factor_of_safety: number;
  /** Δ_D, m. */
  length_step: number;
}

export interface WallPile {
  /** f_y, MPa. */
  steel_yield: number;
  /** r. */
  allowable_ratio: number;
  /** Por omisión «builtin_w_shapes». */
  catalog?: 'builtin_w_shapes' | WallCatalogEntry[];
  /** Holgura radial, m. */
  radial_clearance: number;
  embedment: WallEmbedment;
}

export interface WallGrid {
  from: number;
  to: number;
  step: number;
}

export interface WallOptimization {
  spacing: WallGrid;
  inclination: WallGrid;
  objective?: { embedment?: 'minimum' | 'adopted'; count?: 'ceil' | 'linear' };
}

/** Documento de la Parte 1 (muro berlinés anclado). La versión 0.2 también lo admite para este tipo (P2.5). */
export interface WallDocument {
  format: 'opengeoslide-wall';
  version: '0.1' | '0.2';
  units: 'SI';
  meta: WallMeta;
  wall: WallSection;
  ground: WallGround;
  anchors: WallAnchors;
  pile: WallPile;
  optimization?: WallOptimization;
}

// ── Documento 0.2 (contrato P2.5) ──────────────────────────────────────────────────────────────────────────

export type WallTheory = 'rankine' | 'coulomb';
export type WallSeismicMethod = 'mononobe_okabe' | 'seed_whitman';
export type WallPassiveDepthRule = 'to_key_bottom' | 'to_base_bottom';
export type WallCoulombCohesion = 'corresponding_states' | 'wedge_without_adhesion';
export type WallCaseId = 'rankine' | 'coulomb_corresponding_states' | 'coulomb_wedge_without_adhesion';

/** Suelo de un estrato (γ en kN/m³, φ′ en grados, c′ en kPa). */
export type WallSoilLayer = WallSoil;

/** Sismo del muro en voladizo y del empuje sísmico (P2.5). `kh` como grilla `{ from, to, step }` o como lista. */
export interface WallSeismic {
  kh: WallGrid | number[];
  /** k_v en (−1, 1). Por omisión 0. */
  kv?: number;
  /** Métodos del documento: uno o dos distintos. */
  methods: WallSeismicMethod[];
}

/** Muro en voladizo (`cantilever_retaining`, P2.5). Las longitudes en m; el peso unitario del concreto en kN/m³. */
export interface WallRetainingSection {
  type: 'cantilever_retaining';
  unit_weight: number;
  stem: { height: number; thickness: number };
  base: { thickness: number; toe: number; heel: number };
  key?: { depth: number; width: number; offset: number };
}

export interface WallRetainingDocument {
  format: 'opengeoslide-wall';
  version: '0.2';
  units: 'SI';
  meta: WallMeta;
  wall: WallRetainingSection;
  ground: {
    backfill: WallSoilLayer;
    foundation: WallSoilLayer;
    /** Recubrimiento delante del muro, m. */
    front_cover: number;
    /** q, kPa. Por omisión 0. */
    surcharge?: number;
    water: 'none';
  };
  /** Cada par, la razón o el ángulo: exactamente uno (D15). */
  interface: {
    wall_friction_ratio?: number;
    wall_friction?: number;
    base_friction_ratio?: number;
    base_friction?: number;
    /** c_a, kPa. Por omisión 0. */
    base_adhesion?: number;
  };
  stability: {
    theories: WallTheory[];
    passive?: {
      depth?: WallPassiveDepthRule | number;
      /** ρ, por omisión 1. */
      reduction?: number;
      coulomb_cohesion?: WallCoulombCohesion;
    };
  };
  seismic?: WallSeismic;
}

/** Empuje sísmico sobre un muro vertical de relleno horizontal (`earth_thrust`, P2.5). */
export interface WallEarthThrustDocument {
  format: 'opengeoslide-wall';
  version: '0.2';
  units: 'SI';
  meta: WallMeta;
  wall: { type: 'earth_thrust'; height: number };
  ground: { backfill: WallSoilLayer; water: 'none' };
  interface: { wall_friction: number };
  seismic: WallSeismic;
}

/** Tablestaca en voladizo en arena, Rankine (`cantilever_sheet_pile`, P2.5). */
export interface WallSheetPileDocument {
  format: 'opengeoslide-wall';
  version: '0.2';
  units: 'SI';
  meta: WallMeta;
  wall: { type: 'cantilever_sheet_pile'; retained_height: number };
  ground: {
    soil: { unit_weight: number; unit_weight_sat?: number; friction_angle: number; cohesion: number };
    /** `"none"`, o el nivel del agua en m bajo el coronamiento y γ_w (por omisión 9,81). */
    water: 'none' | { depth: number; unit_weight?: number };
  };
  design: {
    theory: 'rankine';
    /** FS_p, por omisión 1. */
    passive_factor_of_safety?: number;
    /** Incremento del empotramiento, por omisión 0. */
    embedment_increase?: number;
  };
}

/** Cualquier documento que lee el motor (la Parte 1 y los tres tipos 0.2). */
export type WallAnyDocument = WallDocument | WallRetainingDocument | WallEarthThrustDocument | WallSheetPileDocument;

// ── Informe ─────────────────────────────────────────────────────────────────────────────────────────────────

export type WallGovernsMoment = 'm1' | 'm23';
export type WallReason = 'bond_exceeds_max' | 'cover_below_min' | 'no_profile' | 'spacing_below_3b';
export type WallUnboundedGoverns = 'cover' | 'minimum' | 'geometry';
export type WallWarningCode =
  | 'structural_checks_not_covered'
  | 'optimum_near_tie'
  | 'inclination_below_10'
  | 'bond_density_mismatch'
  | 'embedment_governed_by_step'
  | 'coulomb_passive_with_wall_friction'
  | 'mononobe_okabe_no_solution'
  | 'seismic_near_limit'
  | 'surcharge_not_in_seismic'
  | 'base_contact_lost'
  | 'kramer_resultant_convention'
  | 'seismic_resultant_outside_wall'
  // 0.3 (`anchored_wall`): A, B, C y D, y el de la inclinación de E9 E-8 (`wall/anchored/types03.ts`).
  | AnchoredWarningCode;
export type WallAssumptionKind = 'given' | 'assumption' | 'method' | 'reference';

export interface WallAssumption {
  id: string;
  value: number | string;
  kind: WallAssumptionKind;
  source: string;
}

export interface WallWarning {
  code: WallWarningCode;
  message: string;
  /** Ruta del campo, o «» para todo el documento. */
  path: string;
}

export interface WallPressure {
  ka_retained: number;
  ka_below: number;
  kp_below: number;
  rankine_resultant: number;
  apparent_resultant: number;
  apparent_to_rankine: number;
  pe: number;
  ps: number;
  breaks: [number, number];
  diagram: [[number, number], [number, number], [number, number], [number, number]];
  equations: string[];
}

export interface WallLoads {
  th: [number, number];
  reaction: number;
  m1: number;
  m23: number;
  m_max: number;
  governs: WallGovernsMoment;
  equations: string[];
}

export interface WallAlternative {
  spacing: number;
  inclination: number;
  piles: number;
  anchors: number;
  design_load: [number, number];
  vertical_load: [number, number];
  margin: number;
  crossing_length: [number, number];
  unbonded_geometric: [number, number];
  unbonded_length: [number, number];
  unbonded_governs: [WallUnboundedGoverns, WallUnboundedGoverns];
  bond_required: [number, number];
  bond_length: [number, number];
  anchor_length: [number, number];
  cover: number;
  strands: [number, number] | null;
  pile_reaction: number;
  embedment_min: number;
  embedment_min_without_active: number;
  embedment_adopted: number;
  embedment_fs: number;
  pile_moment: number;
  section_modulus_required: number;
  profile: string | null;
  profile_section_modulus: number | null;
  profile_diagonal: number | null;
  feasible: boolean;
  reasons: WallReason[];
  drilled_anchors: number | null;
  drilled_piles: number | null;
  drilled_total: number | null;
  drilled_total_adopted: number | null;
  objective: number | null;
  equations: string[];
}

export interface WallRank {
  spacing: number;
  inclination: number;
  objective: number;
}

export interface WallOptimizationReport {
  grid: { spacing: number[]; inclination: number[] };
  objective: { embedment: 'minimum' | 'adopted'; count: 'ceil' | 'linear' };
  alternatives: WallAlternative[];
  feasible: number;
  optimum: WallAlternative | null;
  ranking: WallRank[];
  runner_up_gap: { absolute: number; relative: number } | null;
  near_tie: WallRank[];
  comparison: { savings: number; savings_ratio: number } | null;
  sensitivity: {
    rule: 'bond_unrounded';
    design_objective: number | null;
    feasible: number;
    ranking: WallRank[];
    optimum_changes: boolean;
  };
  equations: string[];
}

export interface WallReport {
  engine: string;
  document_version: string;
  wall_type: string;
  assumptions: WallAssumption[];
  pressure: WallPressure;
  loads: WallLoads;
  design: WallAlternative;
  optimization: WallOptimizationReport | null;
  warnings: WallWarning[];
}

// ── Informe 0.2 (contrato P2.6) ─────────────────────────────────────────────────────────────────────────────

export type WallWeightPart = 'stem' | 'base' | 'key' | 'soil_over_heel';

export interface WallWeightRow {
  part: WallWeightPart;
  /** kN/m. */
  weight: number;
  /** Brazo desde O, m. */
  arm: number;
  /** kN·m/m. */
  moment: number;
}

export interface WallCoefficients {
  ka_rankine: number;
  kp_rankine: number;
  ka_coulomb: number;
  kp_coulomb: number;
  kph_coulomb: number;
  delta_active: number;
  delta_base: number;
  adhesion_corresponding_states: number;
}

/** Un caso de equilibrio del muro en voladizo (MV-2 a MV-6). Fuerzas en kN/m, momentos en kN·m/m, ángulos en grados. */
export interface WallRetainingCase {
  id: WallCaseId;
  active_h: number;
  active_v: number;
  surcharge_h: number;
  surcharge_v: number;
  passive_h: number;
  passive_v: number;
  normal: number;
  /** FS al deslizamiento con pasivo (MV-5); `null` si N ≤ 0 («sin contacto en la base», MB-E16 punto 1). */
  fs_sliding: number | null;
  fs_sliding_without_passive: number;
  resisting_moment: number;
  overturning_moment: number;
  fs_overturning: number;
  /** Ángulo de la cuña (MV-4b), o `null` en los demás casos. */
  wedge_angle: number | null;
}

export type WallSeismicStatus = 'ok' | 'no_solution';

/** Una fila del barrido sísmico. Con `no_solution`, los campos de Mononobe-Okabe van `null` (MB-E9). */
export interface WallSeismicRow {
  kh: number;
  psi: number | null;
  kae: number | null;
  pae: number | null;
  delta_pae: number | null;
  delta_pae_horizontal: number | null;
  delta_pae_seed_whitman: number;
  resultant_height: number | null;
  overturning_moment: number | null;
  status: WallSeismicStatus;
}

/** Barrido sísmico (bloque `seismic`). `methods` dice qué columnas pidió el documento. */
export interface WallSeismicTable {
  height: number;
  delta: number;
  kv: number;
  static_thrust: number;
  kh_limit: number;
  rows: WallSeismicRow[];
  methods: WallSeismicMethod[];
}

export interface WallRetainingStability {
  geometry: { b: number; h: number; passive_depth: number };
  weights: WallWeightRow[];
  total_weight: number;
  resisting_moment_of_weights: number;
  coefficients: WallCoefficients;
  default_case: WallCaseId;
  cases: WallRetainingCase[];
}

export interface WallRetainingReport {
  engine: string;
  document_version: string;
  wall_type: 'cantilever_retaining';
  assumptions: WallAssumption[];
  stability: WallRetainingStability;
  seismic: WallSeismicTable | null;
  warnings: WallWarning[];
}

export interface WallEarthThrustReport {
  engine: string;
  document_version: string;
  wall_type: 'earth_thrust';
  assumptions: WallAssumption[];
  seismic: WallSeismicTable;
  warnings: WallWarning[];
}

export interface WallSheetPileBlock {
  ka: number;
  kp_design: number;
  gamma_submerged: number;
  l1: number;
  l2: number;
  sigma1: number;
  sigma2: number;
  l3: number;
  /** P, kN/m. */
  p: number;
  zbar: number;
  sigma5: number;
  a1: number;
  a2: number;
  a3: number;
  a4: number;
  l4: number;
  /** D antes del incremento de diseño, m. */
  embedment: number;
  sigma3: number;
  sigma4: number;
  l5: number;
  z_prime: number;
  /** M_máx, kN·m/m. */
  max_moment: number;
  /** Profundidad de M_máx desde el coronamiento, m. */
  max_moment_depth: number;
  embedment_adopted: number;
  total_length: number;
  /** Seis puntos [z, p] de la presión neta. */
  diagram: [[number, number], [number, number], [number, number], [number, number], [number, number], [number, number]];
  residuals: { force: number; moment_at_toe: number; shear_at_max_moment: number; max_moment_integrated: number };
}

export interface WallSheetPileReport {
  engine: string;
  document_version: string;
  wall_type: 'cantilever_sheet_pile';
  assumptions: WallAssumption[];
  sheet_pile: WallSheetPileBlock;
  warnings: WallWarning[];
}

/** Informe de cualquiera de los cinco tipos. `reportKind` dice cuál es entre los cuatro primeros; el de `anchored_wall` lo reconoce `isAnchoredReport` (`anchored/types03.ts`). */
export type WallAnyReport = WallReport | WallRetainingReport | WallEarthThrustReport | WallSheetPileReport | AnchoredReport;

// ── Guarda ──────────────────────────────────────────────────────────────────────────────────────────────────

type Obj = Record<string, unknown>;

const REASONS: readonly string[] = ['bond_exceeds_max', 'cover_below_min', 'no_profile', 'spacing_below_3b'];
const GOVERNS: readonly string[] = ['cover', 'minimum', 'geometry'];
const WARNING_CODES: readonly string[] = [
  'structural_checks_not_covered',
  'optimum_near_tie',
  'inclination_below_10',
  'bond_density_mismatch',
  'embedment_governed_by_step',
];
const KINDS: readonly string[] = ['given', 'assumption', 'method', 'reference'];

const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isNumOrNull = (x: unknown): boolean => x === null || isNum(x);
const isStr = (x: unknown): x is string => typeof x === 'string';
const isArrOf = (x: unknown, test: (v: unknown) => boolean, length?: number): boolean =>
  Array.isArray(x) && (length === undefined || x.length === length) && x.every(test);
const isPair = (x: unknown): boolean => isArrOf(x, isNum, 2);
const hasNums = (o: Obj, keys: readonly string[]): boolean => keys.every((k) => isNum(o[k]));
const hasPairs = (o: Obj, keys: readonly string[]): boolean => keys.every((k) => isPair(o[k]));

function isAlternative(x: unknown): boolean {
  if (!isObj(x)) return false;
  return (
    hasNums(x, [
      'spacing',
      'inclination',
      'piles',
      'anchors',
      'margin',
      'cover',
      'pile_reaction',
      'embedment_min',
      'embedment_min_without_active',
      'embedment_adopted',
      'embedment_fs',
      'pile_moment',
      'section_modulus_required',
    ]) &&
    hasPairs(x, ['design_load', 'vertical_load', 'crossing_length', 'unbonded_geometric', 'unbonded_length', 'bond_required', 'bond_length', 'anchor_length']) &&
    isArrOf(x.unbonded_governs, (v) => isStr(v) && GOVERNS.includes(v), 2) &&
    (x.strands === null || isArrOf(x.strands, isNum, 2)) &&
    (x.profile === null || isStr(x.profile)) &&
    isNumOrNull(x.profile_section_modulus) &&
    isNumOrNull(x.profile_diagonal) &&
    typeof x.feasible === 'boolean' &&
    isArrOf(x.reasons, (v) => isStr(v) && REASONS.includes(v)) &&
    isNumOrNull(x.drilled_anchors) &&
    isNumOrNull(x.drilled_piles) &&
    isNumOrNull(x.drilled_total) &&
    isNumOrNull(x.drilled_total_adopted) &&
    isNumOrNull(x.objective) &&
    isArrOf(x.equations, isStr)
  );
}

function isRank(x: unknown): boolean {
  return isObj(x) && hasNums(x, ['spacing', 'inclination', 'objective']);
}

function isOptimization(x: unknown): boolean {
  if (!isObj(x)) return false;
  const grid = x.grid;
  const objective = x.objective;
  const comparison = x.comparison;
  const sensitivity = x.sensitivity;
  return (
    isObj(grid) &&
    isArrOf(grid.spacing, isNum) &&
    isArrOf(grid.inclination, isNum) &&
    isObj(objective) &&
    isStr(objective.embedment) &&
    isStr(objective.count) &&
    isArrOf(x.alternatives, isAlternative) &&
    isNum(x.feasible) &&
    (x.optimum === null || isAlternative(x.optimum)) &&
    isArrOf(x.ranking, isRank) &&
    (x.runner_up_gap === null || (isObj(x.runner_up_gap) && hasNums(x.runner_up_gap, ['absolute', 'relative']))) &&
    isArrOf(x.near_tie, isRank) &&
    (comparison === null || (isObj(comparison) && hasNums(comparison, ['savings', 'savings_ratio']))) &&
    isObj(sensitivity) &&
    sensitivity.rule === 'bond_unrounded' &&
    isNumOrNull(sensitivity.design_objective) &&
    isNum(sensitivity.feasible) &&
    isArrOf(sensitivity.ranking, isRank) &&
    typeof sensitivity.optimum_changes === 'boolean' &&
    isArrOf(x.equations, isStr)
  );
}

/** Verdadero si `x` tiene la forma del informe 0.1 (`ogs_wall::design_json`). No comprueba las cifras. */
export function isWallReport(x: unknown): x is WallReport {
  if (!isObj(x)) return false;
  const pressure = x.pressure;
  const loads = x.loads;
  return (
    isStr(x.engine) &&
    isStr(x.document_version) &&
    isStr(x.wall_type) &&
    isArrOf(x.assumptions, (a) => isObj(a) && isStr(a.id) && (isNum(a.value) || isStr(a.value)) && isStr(a.kind) && KINDS.includes(a.kind) && isStr(a.source)) &&
    isObj(pressure) &&
    hasNums(pressure, ['ka_retained', 'ka_below', 'kp_below', 'rankine_resultant', 'apparent_resultant', 'apparent_to_rankine', 'pe', 'ps']) &&
    isPair(pressure.breaks) &&
    isArrOf(pressure.diagram, isPair, 4) &&
    isArrOf(pressure.equations, isStr) &&
    isObj(loads) &&
    isPair(loads.th) &&
    hasNums(loads, ['reaction', 'm1', 'm23', 'm_max']) &&
    (loads.governs === 'm1' || loads.governs === 'm23') &&
    isArrOf(loads.equations, isStr) &&
    isAlternative(x.design) &&
    (x.optimization === null || isOptimization(x.optimization)) &&
    isArrOf(x.warnings, (w) => isObj(w) && isStr(w.code) && WARNING_CODES.includes(w.code) && isStr(w.message) && isStr(w.path))
  );
}

// ── Guardas de la versión 0.2 (una por tipo; comprueban la forma, no las cifras) ─────────────────────────────

const CASE_IDS: readonly string[] = ['rankine', 'coulomb_corresponding_states', 'coulomb_wedge_without_adhesion'];
const WEIGHT_PARTS: readonly string[] = ['stem', 'base', 'key', 'soil_over_heel'];
const SEISMIC_METHODS: readonly string[] = ['mononobe_okabe', 'seed_whitman'];
const WARNING_CODES_02: readonly string[] = [
  ...WARNING_CODES,
  'coulomb_passive_with_wall_friction',
  'mononobe_okabe_no_solution',
  'seismic_near_limit',
  'surcharge_not_in_seismic',
  'base_contact_lost',
  'kramer_resultant_convention',
  'seismic_resultant_outside_wall',
];
const COEFFICIENT_KEYS = ['ka_rankine', 'kp_rankine', 'ka_coulomb', 'kp_coulomb', 'kph_coulomb', 'delta_active', 'delta_base', 'adhesion_corresponding_states'] as const;
const CASE_NUMS = ['active_h', 'active_v', 'surcharge_h', 'surcharge_v', 'passive_h', 'passive_v', 'normal', 'fs_sliding_without_passive', 'resisting_moment', 'overturning_moment', 'fs_overturning'] as const;
const SHEET_NUMS = ['ka', 'kp_design', 'gamma_submerged', 'l1', 'l2', 'sigma1', 'sigma2', 'l3', 'p', 'zbar', 'sigma5', 'a1', 'a2', 'a3', 'a4', 'l4', 'embedment', 'sigma3', 'sigma4', 'l5', 'z_prime', 'max_moment', 'max_moment_depth', 'embedment_adopted', 'total_length'] as const;

const isWarningList02 = (x: unknown): boolean => isArrOf(x, (w) => isObj(w) && isStr(w.code) && WARNING_CODES_02.includes(w.code) && isStr(w.message) && isStr(w.path));
const isAssumptionList = (x: unknown): boolean =>
  isArrOf(x, (a) => isObj(a) && isStr(a.id) && (isNum(a.value) || isStr(a.value)) && isStr(a.kind) && KINDS.includes(a.kind) && isStr(a.source));

function isCaseRow(x: unknown): boolean {
  if (!isObj(x)) return false;
  return (
    isStr(x.id) &&
    CASE_IDS.includes(x.id) &&
    hasNums(x, CASE_NUMS) &&
    isNumOrNull(x.fs_sliding) &&
    (x.wedge_angle === null || isNum(x.wedge_angle))
  );
}

function isSeismicRow(x: unknown): boolean {
  if (!isObj(x)) return false;
  return (
    isNum(x.kh) &&
    isNumOrNull(x.psi) &&
    isNumOrNull(x.kae) &&
    isNumOrNull(x.pae) &&
    isNumOrNull(x.delta_pae) &&
    isNumOrNull(x.delta_pae_horizontal) &&
    isNum(x.delta_pae_seed_whitman) &&
    isNumOrNull(x.resultant_height) &&
    isNumOrNull(x.overturning_moment) &&
    (x.status === 'ok' || x.status === 'no_solution')
  );
}

/** Barrido sísmico (`seismic` de los tipos 0.2, P2.6). */
export function isSeismicTable(x: unknown): x is WallSeismicTable {
  if (!isObj(x)) return false;
  return (
    hasNums(x, ['height', 'delta', 'kv', 'static_thrust', 'kh_limit']) &&
    isArrOf(x.rows, isSeismicRow) &&
    isArrOf(x.methods, (m) => isStr(m) && SEISMIC_METHODS.includes(m))
  );
}

function isSheetBlock(x: unknown): boolean {
  if (!isObj(x)) return false;
  const res = x.residuals;
  return (
    hasNums(x, SHEET_NUMS) &&
    isArrOf(x.diagram, isPair, 6) &&
    isObj(res) &&
    hasNums(res, ['force', 'moment_at_toe', 'shear_at_max_moment', 'max_moment_integrated'])
  );
}

function isRetainingStability(x: unknown): boolean {
  if (!isObj(x)) return false;
  const geometry = x.geometry;
  const coefficients = x.coefficients;
  return (
    isObj(geometry) &&
    hasNums(geometry, ['b', 'h', 'passive_depth']) &&
    isArrOf(x.weights, (w) => isObj(w) && isStr(w.part) && WEIGHT_PARTS.includes(w.part) && hasNums(w, ['weight', 'arm', 'moment'])) &&
    hasNums(x, ['total_weight', 'resisting_moment_of_weights']) &&
    isObj(coefficients) &&
    hasNums(coefficients, [...COEFFICIENT_KEYS]) &&
    isStr(x.default_case) &&
    CASE_IDS.includes(x.default_case) &&
    isArrOf(x.cases, isCaseRow)
  );
}

/** Verdadero si `x` tiene la forma del informe de `cantilever_retaining` (P2.6). No comprueba las cifras. */
export function isRetainingReport(x: unknown): x is WallRetainingReport {
  if (!isObj(x)) return false;
  return (
    isStr(x.engine) &&
    isStr(x.document_version) &&
    x.wall_type === 'cantilever_retaining' &&
    isAssumptionList(x.assumptions) &&
    isRetainingStability(x.stability) &&
    (x.seismic === null || isSeismicTable(x.seismic)) &&
    isWarningList02(x.warnings)
  );
}

/** Verdadero si `x` tiene la forma del informe de `earth_thrust` (P2.6). No comprueba las cifras. */
export function isEarthThrustReport(x: unknown): x is WallEarthThrustReport {
  if (!isObj(x)) return false;
  return (
    isStr(x.engine) &&
    isStr(x.document_version) &&
    x.wall_type === 'earth_thrust' &&
    isAssumptionList(x.assumptions) &&
    isSeismicTable(x.seismic) &&
    isWarningList02(x.warnings)
  );
}

/** Verdadero si `x` tiene la forma del informe de `cantilever_sheet_pile` (P2.6). No comprueba las cifras. */
export function isSheetPileReport(x: unknown): x is WallSheetPileReport {
  if (!isObj(x)) return false;
  return (
    isStr(x.engine) &&
    isStr(x.document_version) &&
    x.wall_type === 'cantilever_sheet_pile' &&
    isAssumptionList(x.assumptions) &&
    isSheetBlock(x.sheet_pile) &&
    isWarningList02(x.warnings)
  );
}

/** El tipo de muro de un documento (`wall.type`), o `null` si no es uno de los cuatro. No valida el resto. */
export function wallKind(doc: unknown): WallKind | null {
  if (!isObj(doc) || !isObj(doc.wall)) return null;
  const kind = doc.wall.type;
  return typeof kind === 'string' && (WALL_KINDS as readonly string[]).includes(kind) ? (kind as WallKind) : null;
}

/** El tipo del informe: el de la guarda que lo reconoce, o `null` si no es un informe de muros. */
export function reportKind(report: unknown): WallKind | null {
  if (isWallReport(report)) return 'soldier_pile_lagging';
  if (isRetainingReport(report)) return 'cantilever_retaining';
  if (isEarthThrustReport(report)) return 'earth_thrust';
  if (isSheetPileReport(report)) return 'cantilever_sheet_pile';
  return null;
}

