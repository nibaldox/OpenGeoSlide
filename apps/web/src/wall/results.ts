// Resultados por pregunta (MB-WB, contrato §4). Puro: convierte el informe en filas de tablas con cifras en español.
//
// Cuatro bloques, cada uno con sus ecuaciones MB-n: 1) presiones y cargas; 2) anclajes, por fila; 3) pilas; 4) barrido
// (alternativas, óptimo, ranking, brecha y empate, sensibilidad y la comparación con el diseño del documento). Las
// hipótesis y los avisos van aparte. Ningún número se recalcula aquí: solo se formatea y se ordena.

import type { Doc } from './form';
import { DENSITY_LABELS, SOIL_LABELS, table6Row } from './form';
import { formatNumber, fsText, NO_VALUE, REASON_TEXT, type DesignRow, type ValueRow } from './format';
import type { WallAlternative, WallAssumption, WallOptimizationReport, WallRank, WallReport } from './types';

// ── Ecuaciones (contrato §2, versión corta para mostrar) ───────────────────────────────────────────────────

export const EQUATIONS: Readonly<Record<string, string>> = {
  'MB-1': 'K_A = tan²(45° − φ′/2), K_P = tan²(45° + φ′/2)',
  'MB-2': 'P_ap = 0,65·K_A1·γ₁·H²; P_R = 0,5·K_A1·γ₁·H²',
  'MB-3': 'p_e = P_ap / (H − H₁/3 − H₃/3)',
  'MB-4': 'diagrama: 0 en z = 0, sube lineal a p_e en z_a = 2H₁/3; constante hasta z_b = H − 2H₃/3; baja a 0 en z = H',
  'MB-5': 'p_s = K_A1·q_s, constante; p(z) = diagrama + p_s',
  'MB-6': 'T_H1 = ∫₀^m₁ p dz; T_H2 = ∫_m₁^m₂ p dz; R = ∫_m₂^H p dz; m₁ = (z₁ + z₂)/2, m₂ = (z₂ + H)/2',
  'MB-7': 'M₁ = (13/54)·p_e·H₁² + p_s·H₁²/2',
  'MB-8': 'M₂₃ = (p_e + p_s)·L²/10, L = máx(H₂, H₃); M_máx = máx(M₁, M₂₃)',
  'MB-9': 'DL_i = T_Hi·s / cos θ; V_i = DL_i·sin θ',
  'MB-10': 'plano crítico desde el pie de la excavación a α = 45° + φ′₁/2',
  'MB-11': 'L_cr = (H − z)·cos α / sin(α + θ)',
  'MB-12': 'χ = máx(1,5 m; H/5) con «auto», o el dato del documento',
  'MB-13': 'L_f,geom = [(H − z)·cos α + χ] / sin(α + θ); L_f = máx(L_f,mín; L_f,geom)',
  'MB-14':
    'L_b,req = DL·FS_b / q_u; L_b = máx(L_b,mín; ceil_step(L_b,req; Δ_b)); inviable si máx(L_b1; L_b2) > L_b,máx',
  'MB-15':
    'con θ > 0: L_f1 = máx(L_f1; (c_mín − z₁)/sin θ − L_b1/2) y c = z₁ + (L_f1 + L_b1/2)·sin θ; con θ = 0, c = z₁; inviable si c < c_mín',
  'MB-16': 'n = ceil_count(DL / (0,6·SMTS))',
  'MB-17': 'M_pila = M_máx·s; S_req = 1000·M_pila / (r·f_y)',
  'MB-18': 'perfil: el primero con S_x ≥ S_req y √(d² + b_f²) ≤ (b − 2·holgura)·1000 mm',
  'MB-19': 'A = (b·γ₂/2)(3·K_P2/FS_p − K_A2); B = b·K_A2·γ₁·H; D_mín = [B + √(B² + 4·A·R·s)] / (2A)',
  'MB-20': 'D_mín = √[FS_p·R·s / (1,5·K_P2·γ₂·b)] (sin empuje activo)',
  'MB-21': 'D_adopt = ceil_step(D_mín; Δ_D); FS_D = 1,5·K_P2·γ₂·b·D_adopt² / (R·s + act)',
  'MB-22': 'inviable si s < 3b',
  'MB-23': 'objetivo = N·(H + D + L_f1 + L_b1 + L_f2 + L_b2); anclajes 2N',
  'MB-24': 'brecha = (objetivo₂ − objetivo₁)/objetivo₁; empate si < 0,5 %',
  'MB-25': 'sensibilidad: el barrido se repite con L_b = máx(L_b,mín; L_b,req), sin redondeo',
};

/** Ecuación con su texto, para listar bajo cada bloque. Un identificador desconocido queda sin texto. */
export interface EquationRef {
  id: string;
  text: string;
}

export function equationRefs(ids: readonly string[]): EquationRef[] {
  return ids.map((id) => ({ id, text: EQUATIONS[id] ?? '' }));
}

// ── Formato ─────────────────────────────────────────────────────────────────────────────────────────────────

const fmt = (value: number | null | undefined, decimals: number): string => formatNumber(value, decimals);

/** Recuento: entero si lo es, con dos decimales si no (la separación lineal de `count: \"linear\"`). */
function fmtCount(value: number): string {
  return fmt(value, Number.isInteger(value) ? 0 : 2);
}

const UNBONDED_TEXT: Record<string, string> = {
  cover: 'recubrimiento (MB-15)',
  minimum: 'tramo libre mínimo',
  geometry: 'geometría (MB-13)',
};

const KIND_TEXT: Record<string, string> = {
  given: 'dato',
  assumption: 'supuesto',
  method: 'método',
  reference: 'referencia',
};

const ASSUMPTION_LABEL: Record<string, string> = {
  apparent_pressure: 'Presión aparente',
  tributary_loads: 'Cargas tributarias',
  surcharge: 'Sobrecarga',
  critical_plane: 'Plano crítico (α, grados)',
  unbonded_margin: 'Margen χ (m)',
  bond_transfer: 'Transferencia del bulbo (kN/m)',
  bond_factor_of_safety: 'FS del bulbo',
  tendon_capacity: 'Capacidad del torón',
  allowable_bending: 'Flexión admisible (r)',
  profile_catalog: 'Catálogo de perfiles',
  embedment: 'Empotramiento (Broms)',
  embedment_factor_of_safety: 'FS del pasivo',
  objective: 'Objetivo del barrido',
};

const ASSUMPTION_VALUE: Record<string, string> = {
  broms_with_active: 'Broms con empuje activo',
  broms_without_active: 'Broms sin empuje activo',
  builtin_w_shapes: 'catálogo integrado (W de AISC)',
  'catálogo del documento': 'catálogo del documento',
  'minimum/ceil': 'mínimo, N = ⌈L/s⌉',
  'minimum/linear': 'mínimo, N = L/s',
  'adopted/ceil': 'adoptado, N = ⌈L/s⌉',
  'adopted/linear': 'adoptado, N = L/s',
  'no aplica: barra': 'no aplica (barra)',
};

/** Valor de una hipótesis con formato en español (número con coma decimal, o texto traducido si lo hay). */
function assumptionValue(value: number | string): string {
  if (typeof value === 'number') return String(Number(value.toFixed(4))).replace('.', ',');
  return ASSUMPTION_VALUE[value] ?? value;
}

// ── Bloque 1: presiones y cargas ───────────────────────────────────────────────────────────────────────────

/** Presiones (MB-1 a MB-5): K, resultantes, la razón aparente/Rankine, p_e, p_s y los quiebres. */
export function pressureRows(report: WallReport): ValueRow[] {
  const p = report.pressure;
  return [
    { symbol: 'K_A1', label: 'Coeficiente activo, estrato 1 (Rankine)', unit: '—', value: fmt(p.ka_retained, 3) },
    { symbol: 'K_A2', label: 'Coeficiente activo, estrato 2', unit: '—', value: fmt(p.ka_below, 3) },
    { symbol: 'K_P2', label: 'Coeficiente pasivo, estrato 2', unit: '—', value: fmt(p.kp_below, 3) },
    { symbol: 'P_R', label: 'Resultante de Rankine', unit: 'kN/m', value: fmt(p.rankine_resultant, 1) },
    { symbol: 'P_ap', label: 'Resultante aparente', unit: 'kN/m', value: fmt(p.apparent_resultant, 1) },
    { symbol: 'P_ap/P_R', label: 'Razón aparente / Rankine (0,65 · 2 = 1,3)', unit: '—', value: fmt(p.apparent_to_rankine, 2) },
    { symbol: 'p_e', label: 'Presión máxima del diagrama aparente', unit: 'kPa', value: fmt(p.pe, 1) },
    { symbol: 'p_s', label: 'Presión por sobrecarga', unit: 'kPa', value: fmt(p.ps, 2) },
    { symbol: 'z_a', label: 'Profundidad del primer quiebre (2H₁/3)', unit: 'm', value: fmt(p.breaks[0], 2) },
    { symbol: 'z_b', label: 'Profundidad del segundo quiebre (H − 2H₃/3)', unit: 'm', value: fmt(p.breaks[1], 2) },
  ];
}

/** Puntos del diagrama (MB-4): profundidad y presión en cada vértice. */
export function diagramRows(report: WallReport): { z: string; p: string; name: string }[] {
  const names = ['Coronamiento', 'Primer quiebre', 'Segundo quiebre', 'Fondo de la excavación'];
  return report.pressure.diagram.map(([z, p], i) => ({ z: fmt(z, 2), p: fmt(p, 1), name: names[i] ?? '' }));
}

/** Cargas (MB-6 a MB-8): T_H1, T_H2, R, M₁, M₂₃ y M_máx, con el momento que gobierna. */
export function loadRowsOf(report: WallReport): ValueRow[] {
  const l = report.loads;
  const governing = l.governs === 'm1' ? 'M₁' : 'M₂₃';
  return [
    { symbol: 'T_H1', label: 'Carga horizontal, zona 1', unit: 'kN/m', value: fmt(l.th[0], 1) },
    { symbol: 'T_H2', label: 'Carga horizontal, zona 2', unit: 'kN/m', value: fmt(l.th[1], 1) },
    { symbol: 'R', label: 'Reacción bajo el fondo', unit: 'kN/m', value: fmt(l.reaction, 1) },
    { symbol: 'M_1', label: 'Momento en la zona 1', unit: 'kN·m/m', value: fmt(l.m1, 1) },
    { symbol: 'M_23', label: 'Momento en las zonas 2 y 3', unit: 'kN·m/m', value: fmt(l.m23, 1) },
    { symbol: 'M_máx', label: `Momento máximo (gobierna ${governing})`, unit: 'kN·m/m', value: fmt(l.m_max, 1) },
  ];
}

// ── Bloque 2: anclajes (por fila) ──────────────────────────────────────────────────────────────────────────

/** Anclajes por fila (MB-9 a MB-16). `doc` aporta la profundidad z de cada fila, que el informe no repite. */
export function anchorRowsOf(report: WallReport, doc: Doc): DesignRow[] {
  const d = report.design;
  const depths = (doc.anchors as { rows?: { depth?: number }[] } | undefined)?.rows ?? [];
  const perRow = (values: readonly number[], decimals: number): string[] => values.map((v) => fmt(v, decimals));
  const governs = d.unbonded_governs.map((g) => UNBONDED_TEXT[g] ?? g);
  return [
    { symbol: 'z', label: 'Profundidad de la fila', unit: 'm', values: [0, 1].map((i) => fmt(depths[i]?.depth, 2)) },
    { symbol: 'DL', label: 'Carga de diseño por anclaje (MB-9)', unit: 'kN', values: perRow(d.design_load, 1) },
    { symbol: 'V', label: 'Componente vertical por anclaje (MB-9)', unit: 'kN', values: perRow(d.vertical_load, 1) },
    { symbol: 'L_cr', label: 'Largo hasta el plano crítico (MB-11)', unit: 'm', values: perRow(d.crossing_length, 2) },
    { symbol: 'L_f,geom', label: 'Tramo libre geométrico (MB-13)', unit: 'm', values: perRow(d.unbonded_geometric, 2) },
    { symbol: 'L_f', label: 'Tramo libre adoptado (MB-13 y MB-15)', unit: 'm', values: perRow(d.unbonded_length, 2) },
    { symbol: 'origen', label: 'Qué fijó el tramo libre', unit: '', values: governs },
    { symbol: 'L_b,req', label: 'Bulbo requerido sin redondear (MB-14)', unit: 'm', values: perRow(d.bond_required, 2) },
    { symbol: 'L_b', label: 'Bulbo adoptado (MB-14)', unit: 'm', values: perRow(d.bond_length, 2) },
    { symbol: 'L', label: 'Longitud total del anclaje', unit: 'm', values: perRow(d.anchor_length, 2) },
    {
      symbol: 'torones',
      label: 'Torones por anclaje (MB-16)',
      unit: '',
      values: d.strands ? d.strands.map((n) => fmt(n, 0)) : [NO_VALUE, NO_VALUE],
    },
  ];
}

/** Magnitudes de los anclajes que no son por fila: la holgura χ y el recubrimiento c (MB-12, MB-15). */
export function anchorScalarRows(report: WallReport): ValueRow[] {
  return [
    { symbol: 'χ', label: 'Margen normal al plano crítico (MB-12)', unit: 'm', value: fmt(report.design.margin, 2) },
    { symbol: 'c', label: 'Recubrimiento del centro del bulbo superior (MB-15)', unit: 'm', value: fmt(report.design.cover, 2) },
  ];
}

// ── Bloque 3: pilas ────────────────────────────────────────────────────────────────────────────────────────

/**
 * Pilas (MB-17 a MB-22): momento, reacción, S_req, perfil, empotramiento mínimo, D_adopt y su FS. Con `activePressure`
 * (`pile.embedment.active_pressure`, por omisión true) sale una sola fila de Broms: la que se usa (MB-19 con empuje
 * activo, o MB-20 sin él). Con empuje activo, la de MB-20 va como referencia (MB-E16 punto 11).
 */
export function pileRows(report: WallReport, activePressure = true): ValueRow[] {
  const d = report.design;
  const profile = d.profile
    ? `${d.profile} (S_x ${fmt(d.profile_section_modulus, 0)} cm³, diagonal ${fmt(d.profile_diagonal, 1)} mm)`
    : NO_VALUE;
  const embedment: ValueRow[] = activePressure
    ? [
        { symbol: 'D_mín', label: 'Empotramiento mínimo con empuje activo (MB-19)', unit: 'm', value: fmt(d.embedment_min, 3) },
        {
          symbol: 'D_mín, sin activo',
          label: 'Empotramiento mínimo sin empuje activo (MB-20, referencia)',
          unit: 'm',
          value: fmt(d.embedment_min_without_active, 3),
        },
      ]
    : [
        {
          symbol: 'D_mín',
          label: 'Empotramiento mínimo (Broms sin empuje activo, MB-20)',
          unit: 'm',
          value: fmt(d.embedment_min_without_active, 3),
        },
      ];
  return [
    { symbol: 'M_pila', label: 'Momento por pila (MB-17)', unit: 'kN·m', value: fmt(d.pile_moment, 1) },
    { symbol: 'R_pila', label: 'Reacción por pila (R·s)', unit: 'kN', value: fmt(d.pile_reaction, 1) },
    { symbol: 'S_req', label: 'Módulo de sección requerido (MB-17)', unit: 'cm³', value: fmt(d.section_modulus_required, 0) },
    { symbol: 'perfil', label: 'Perfil de la pila (MB-18)', unit: '', value: profile },
    ...embedment,
    { symbol: 'D_adopt', label: 'Empotramiento adoptado (MB-21)', unit: 'm', value: fmt(d.embedment_adopted, 2) },
    { symbol: 'FS_D', label: 'Factor de seguridad del empotramiento adoptado (MB-21)', unit: '', value: fsText(d.embedment_fs) },
  ];
}

// ── Bloque 4: barrido ──────────────────────────────────────────────────────────────────────────────────────

export type SweepKey =
  | 'spacing'
  | 'inclination'
  | 'piles'
  | 'dl1'
  | 'dl2'
  | 'lf1'
  | 'lf2'
  | 'lb1'
  | 'lb2'
  | 'cover'
  | 'profile'
  | 'embedment'
  | 'objective'
  | 'feasible';

export type SortDirection = 'asc' | 'desc';

export interface SweepColumn {
  key: SweepKey;
  label: string;
  unit: string;
}

export const SWEEP_COLUMNS: readonly SweepColumn[] = [
  { key: 'spacing', label: 's', unit: 'm' },
  { key: 'inclination', label: 'θ', unit: '°' },
  { key: 'piles', label: 'Pilas N', unit: '' },
  { key: 'dl1', label: 'DL₁', unit: 'kN' },
  { key: 'dl2', label: 'DL₂', unit: 'kN' },
  { key: 'lf1', label: 'L_f1', unit: 'm' },
  { key: 'lf2', label: 'L_f2', unit: 'm' },
  { key: 'lb1', label: 'L_b1', unit: 'm' },
  { key: 'lb2', label: 'L_b2', unit: 'm' },
  { key: 'cover', label: 'c', unit: 'm' },
  { key: 'profile', label: 'Perfil', unit: '' },
  { key: 'embedment', label: 'D_mín', unit: 'm' },
  { key: 'objective', label: 'Objetivo', unit: 'm' },
  { key: 'feasible', label: 'Viabilidad', unit: '' },
];

/** Una fila del barrido: el valor de cada columna para ordenar y su texto para mostrar. */
export interface SweepRow {
  /** Posición en el orden del barrido (s exterior, θ interior). */
  index: number;
  values: Record<SweepKey, number | string | null>;
  texts: Record<SweepKey, string>;
  feasible: boolean;
  reasons: string;
}

function sweepRow(alt: WallAlternative, index: number): SweepRow {
  const values: Record<SweepKey, number | string | null> = {
    spacing: alt.spacing,
    inclination: alt.inclination,
    piles: alt.piles,
    dl1: alt.design_load[0],
    dl2: alt.design_load[1],
    lf1: alt.unbonded_length[0],
    lf2: alt.unbonded_length[1],
    lb1: alt.bond_length[0],
    lb2: alt.bond_length[1],
    cover: alt.cover,
    profile: alt.profile,
    embedment: alt.embedment_min,
    objective: alt.objective,
    feasible: alt.feasible ? 'Viable' : 'No viable',
  };
  const texts: Record<SweepKey, string> = {
    spacing: fmt(alt.spacing, 2),
    inclination: fmt(alt.inclination, 1),
    piles: fmtCount(alt.piles),
    dl1: fmt(alt.design_load[0], 1),
    dl2: fmt(alt.design_load[1], 1),
    lf1: fmt(alt.unbonded_length[0], 2),
    lf2: fmt(alt.unbonded_length[1], 2),
    lb1: fmt(alt.bond_length[0], 2),
    lb2: fmt(alt.bond_length[1], 2),
    cover: fmt(alt.cover, 2),
    profile: alt.profile ?? NO_VALUE,
    embedment: fmt(alt.embedment_min, 2),
    objective: fmt(alt.objective, 1),
    feasible: alt.feasible ? 'Viable' : 'No viable',
  };
  return {
    index,
    values,
    texts,
    feasible: alt.feasible,
    reasons: alt.feasible ? '' : alt.reasons.map((code) => REASON_TEXT[code] ?? code).join('; '),
  };
}

/** Filas del barrido en su orden. */
export function sweepRowsOf(opt: WallOptimizationReport): SweepRow[] {
  return opt.alternatives.map(sweepRow);
}

/** Filas de la tabla de alternativas que se muestran de entrada (MB-E16 punto 15). El CSV y el informe traen todas. */
export const SWEEP_VISIBLE = 200;

/** Las filas que muestra la tabla: las primeras `SWEEP_VISIBLE` del orden elegido, o todas si `showAll`. */
export function visibleSweepRows<T>(ordered: readonly T[], showAll: boolean): T[] {
  return showAll ? [...ordered] : ordered.slice(0, SWEEP_VISIBLE);
}

/**
 * Orden de una columna. Sin columna (`key` null), el orden del barrido. Un valor ausente (inviable, sin perfil) va
 * siempre al final, en los dos sentidos. Empates: el orden del barrido.
 */
export function sortSweep(rows: readonly SweepRow[], key: SweepKey | null, direction: SortDirection): SweepRow[] {
  const sorted = [...rows];
  if (key === null) return sorted.sort((a, b) => a.index - b.index);
  const sign = direction === 'asc' ? 1 : -1;
  return sorted.sort((a, b) => {
    const x = a.values[key];
    const y = b.values[key];
    if (x === null && y === null) return a.index - b.index;
    if (x === null) return 1;
    if (y === null) return -1;
    let cmp: number;
    if (typeof x === 'number' && typeof y === 'number') cmp = x - y;
    else cmp = String(x).localeCompare(String(y), 'es');
    return cmp !== 0 ? sign * cmp : a.index - b.index;
  });
}

/** Óptimo y ranking (MB-23, MB-24). */
export function optimumRows(opt: WallOptimizationReport): ValueRow[] {
  const o = opt.optimum;
  if (!o) return [{ symbol: 'óptimo', label: 'Óptimo del barrido', unit: '', value: 'ninguna alternativa es viable' }];
  return [
    { symbol: 's', label: 'Espaciamiento del óptimo', unit: 'm', value: fmt(o.spacing, 2) },
    { symbol: 'θ', label: 'Inclinación del óptimo', unit: '°', value: fmt(o.inclination, 1) },
    { symbol: 'N', label: 'Pilas del óptimo', unit: '', value: fmtCount(o.piles) },
    { symbol: 'objetivo', label: 'Objetivo del óptimo (MB-23)', unit: 'm', value: fmt(o.objective, 1) },
  ];
}

export interface RankRow {
  position: number;
  spacing: string;
  inclination: string;
  objective: string;
}

export function rankRows(ranks: readonly WallRank[]): RankRow[] {
  return ranks.map((r, i) => ({
    position: i + 1,
    spacing: fmt(r.spacing, 2),
    inclination: fmt(r.inclination, 1),
    objective: fmt(r.objective, 1),
  }));
}

/** Brecha entre el primero y el segundo del ranking (MB-24), con los dos formatos. Sin segundo, un texto. */
export function gapText(opt: WallOptimizationReport): string {
  const gap = opt.runner_up_gap;
  if (!gap) return 'sin segunda alternativa viable';
  return `${fmt(gap.absolute, 1)} m (${fmt(gap.relative * 100, 2)} %)`;
}

/** Sensibilidad al redondeo del bulbo (MB-25): el objetivo del diseño sin redondeo y si el óptimo cambia. */
export function sensitivityRows(opt: WallOptimizationReport): ValueRow[] {
  const s = opt.sensitivity;
  return [
    { symbol: 'objetivo sin redondeo', label: 'Objetivo del diseño del documento sin redondear el bulbo', unit: 'm', value: fmt(s.design_objective, 1) },
    { symbol: 'viables', label: 'Alternativas viables sin redondear', unit: '', value: fmt(s.feasible, 0) },
    { symbol: 'óptimo cambia', label: '¿Cambia el óptimo al no redondear el bulbo?', unit: '', value: s.optimum_changes ? 'sí' : 'no' },
  ];
}

/** Comparación del diseño del documento con el óptimo, por cada 100 m de muro. `length` es `wall.length` (L_muro). */
export interface CompareRow {
  symbol: string;
  label: string;
  unit: string;
  design: string;
  optimum: string;
  difference: string;
}

export function comparisonRows(report: WallReport, length: number | undefined): CompareRow[] {
  const d = report.design;
  const o = report.optimization?.optimum ?? null;
  const per100 = (count: number | null | undefined): number | null => (length && length > 0 && typeof count === 'number' ? (count / length) * 100 : null);
  type Pick = (a: WallAlternative) => number | string | null | undefined;
  const numeric = (
    symbol: string,
    label: string,
    unit: string,
    pick: Pick,
    decimals: number,
  ): CompareRow => {
    const dv = pick(d);
    const ov = o ? pick(o) : null;
    const dn = typeof dv === 'number' ? dv : null;
    const on = typeof ov === 'number' ? ov : null;
    return {
      symbol,
      label,
      unit,
      design: fmt(dn, decimals),
      optimum: o ? fmt(on, decimals) : NO_VALUE,
      difference: dn !== null && on !== null ? fmt(on - dn, decimals) : NO_VALUE,
    };
  };
  const text = (symbol: string, label: string, unit: string, pick: (a: WallAlternative) => string | null): CompareRow => {
    const dv = pick(d);
    const ov = o ? pick(o) : null;
    return {
      symbol,
      label,
      unit,
      design: dv ?? NO_VALUE,
      optimum: o ? (ov ?? NO_VALUE) : NO_VALUE,
      difference: o && dv !== null && ov !== null ? (dv === ov ? 'igual' : 'distinto') : NO_VALUE,
    };
  };
  const rowPer100 = (symbol: string, label: string, unit: string, pick: (a: WallAlternative) => number): CompareRow => {
    const dv = per100(pick(d));
    const ov = o ? per100(pick(o)) : null;
    return {
      symbol,
      label,
      unit,
      design: fmt(dv, 1),
      optimum: o ? fmt(ov, 1) : NO_VALUE,
      difference: dv !== null && ov !== null ? fmt(ov - dv, 1) : NO_VALUE,
    };
  };
  return [
    numeric('s', 'Espaciamiento de las pilas', 'm', (a) => a.spacing, 2),
    numeric('θ', 'Inclinación de los anclajes', '°', (a) => a.inclination, 1),
    rowPer100('pilas / 100 m', 'Pilas por cada 100 m de muro', '', (a) => a.piles),
    rowPer100('anclajes / 100 m', 'Anclajes por cada 100 m de muro', '', (a) => a.anchors),
    numeric('DL₁', 'Carga de diseño por anclaje, fila 1', 'kN', (a) => a.design_load[0], 1),
    numeric('DL₂', 'Carga de diseño por anclaje, fila 2', 'kN', (a) => a.design_load[1], 1),
    numeric('L_f1', 'Tramo libre, fila 1', 'm', (a) => a.unbonded_length[0], 2),
    numeric('L_f2', 'Tramo libre, fila 2', 'm', (a) => a.unbonded_length[1], 2),
    numeric('L_b1', 'Bulbo, fila 1', 'm', (a) => a.bond_length[0], 2),
    numeric('L_b2', 'Bulbo, fila 2', 'm', (a) => a.bond_length[1], 2),
    text('torones 1', 'Torones por anclaje, fila 1', '', (a) => (a.strands ? String(a.strands[0]) : null)),
    text('torones 2', 'Torones por anclaje, fila 2', '', (a) => (a.strands ? String(a.strands[1]) : null)),
    text('perfil', 'Perfil de la pila', '', (a) => a.profile),
    numeric('D_mín', 'Empotramiento mínimo', 'm', (a) => a.embedment_min, 2),
    numeric('D', 'Empotramiento adoptado', 'm', (a) => a.embedment_adopted, 2),
    numeric('perforación', 'Perforación total (objetivo MB-23 con la opción del documento)', 'm', (a) => a.drilled_total, 1),
    numeric('perforación, D adoptado', 'Perforación total con el empotramiento adoptado', 'm', (a) => a.drilled_total_adopted, 1),
  ];
}

/** Texto de la comparación: el ahorro y su proporción, o por qué no hay comparación. */
export function comparisonText(opt: WallOptimizationReport): string {
  const c = opt.comparison;
  if (!c) return 'sin comparación: el diseño del documento o el óptimo no es viable';
  return `ahorro ${fmt(c.savings, 1)} m de perforación (${fmt(c.savings_ratio * 100, 2)} % del objetivo del diseño del documento)`;
}

// ── Hipótesis y avisos ─────────────────────────────────────────────────────────────────────────────────────

export interface AssumptionRow {
  id: string;
  label: string;
  value: string;
  kind: string;
  source: string;
}

export function assumptionRows(assumptions: readonly WallAssumption[]): AssumptionRow[] {
  return assumptions.map((a) => ({
    id: a.id,
    label: ASSUMPTION_LABEL[a.id] ?? a.id,
    value: assumptionValue(a.value),
    kind: KIND_TEXT[a.kind] ?? a.kind,
    source: a.source,
  }));
}

// ── Bloque de la tabla 6 (mostrado en el formulario y en la cita de la transferencia) ──────────────────────

/** Cita de la transferencia de la tabla 6 con su suelo y densidad, para la hipótesis `bond_transfer`. */
export function table6Cite(soil: string, density: string): string {
  const row = table6Row(soil, density);
  if (!row) return 'combinación no válida de la tabla 6';
  const soilText = SOIL_LABELS[soil as keyof typeof SOIL_LABELS] ?? soil;
  const densityText = DENSITY_LABELS[density as keyof typeof DENSITY_LABELS] ?? density;
  return `${soilText}, ${densityText} (N ${row.spt[0]}–${row.spt[1]}): ${row.transfer} kN/m`;
}
