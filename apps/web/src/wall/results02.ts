// Resultados de los tres tipos de la versión 0.2 (MB-WD, contrato P2.6). Puro: convierte el informe en filas de tablas con
// cifras en español. Ningún número se recalcula aquí; las ecuaciones salen del contrato (§P2.2 a §P2.4), porque
// docs/empujes-y-muros.md todavía no está integrado en esta rama.

import { formatNumber, fsText, NO_VALUE, type ValueRow } from './format';
import type {
  WallAssumption,
  WallCaseId,
  WallCoefficients,
  WallEarthThrustReport,
  WallRetainingCase,
  WallRetainingStability,
  WallSeismicMethod,
  WallSeismicRow,
  WallSeismicTable,
  WallSheetPileBlock,
  WallSheetPileReport,
  WallRetainingReport,
  WallWeightRow,
} from './types';

const fmt = (value: number | null | undefined, decimals: number): string => formatNumber(value, decimals);

// ── Ecuaciones (contrato §P2.2 a §P2.4, versión corta para mostrar) ─────────────────────────────────────────

export const EQUATIONS02: Readonly<Record<string, string>> = {
  'EM-1': 'Rankine: K_A = tan²(45° − φ′/2) y K_P = tan²(45° + φ′/2)',
  'EM-2': 'Coulomb activo: K_A = cos²φ / {cos δ·[1 + √(sin(φ + δ)·sin φ / cos δ)]²}',
  'EM-3': 'Coulomb pasivo: igual, con 1 − √(…) en el corchete',
  'EM-4': 'Mononobe-Okabe: ψ = atan[k_h/(1 − k_v)]; si φ < ψ, sin solución; si no, K_AE = cos²(φ − ψ) / {cos ψ·cos(δ + ψ)·[1 + √(sin(φ + δ)·sin(φ − ψ)/cos(δ + ψ))]²} y P_AE = ½·K_AE·γ·H²·(1 − k_v)',
  'EM-5': 'P_A = ½·K_A·γ·H² (sin k_v); ΔP_AE = P_AE − P_A; horizontal ΔP_AE·cos δ; h = (P_A·H/3 + ΔP_AE·0,6H)/P_AE; momento P_AE·cos δ·h; k_h,lím = tan φ·(1 − k_v)',
  'EM-6': 'Seed y Whitman: ΔP_AE ≈ ½·γ·H²·¾·k_h (sin k_v)',
  'MV-1': 'Pesos y brazos: vástago γ_c·t·h_v en puntera + t/2; losa γ_c·B·e en B/2; llave γ_c·w_k·d_k en offset + w_k/2; suelo sobre el talón γ₁·talón·h_v en puntera + t + talón/2; W = Σ, M_W = Σ W·x',
  'MV-2': 'Activo en el plano vertical del talón, altura H. Rankine: P_Ah = ½·K_A·γ₁·H², P_Av = 0. Coulomb: P_A = ½·K_A,c(φ′₁, δ_a)·γ₁·H², P_Ah = P_A·cos δ_a, P_Av = P_A·sen δ_a, en x = B',
  'MV-2b': 'Sobrecarga q (D14): Rankine P_qh = K_A·q·H, P_qv = 0; Coulomb P_q = K_A,c·q·H, P_qh = P_q·cos δ_a, P_qv = P_q·sen δ_a en x = B; brazo de P_qh: H/2',
  'MV-3': 'Profundidad del pasivo D_p: hasta la base de la llave (recubrimiento + profundidad de la llave; sin llave, el recubrimiento), hasta la base de la losa (recubrimiento) o un número. Rankine: P_Ph = ½·K_P·γ₂·D_p² + 2·c′₂·√K_P·D_p; P_Pv = 0',
  'MV-4a': 'Coulomb, estados correspondientes: K_Ph = K_P,c(φ′₂, δ_b)·cos δ_b; P_Ph = ½·K_Ph·γ₂·D_p² + c′₂·(K_Ph − 1)/tan φ′₂·D_p; adhesión a = c′₂·tan δ_b/tan φ′₂; P_Pv = P_Ph·tan δ_b + a·D_p',
  'MV-4b': 'Coulomb, cuña plana: P_Ph = mín_θ Ph(θ), con Ph(θ) = [(W_c + a·D_p + C·sen θ)·tan(θ + φ′₂) + C·cos θ] / [1 − tan δ_b·tan(θ + φ′₂)], W_c = γ₂·D_p²/(2·tan θ), C = c′₂·D_p/sen θ, a = 0; P_Pv = P_Ph·tan δ_b',
  'MV-5': 'N = W + P_Av + P_qv − P_Pv; FS_desl = (N·tan δ_b + c_a·B + ρ·P_Ph) / (P_Ah + P_qh); sin pasivo: ((W + P_Av + P_qv)·tan δ_b + c_a·B) / (P_Ah + P_qh)',
  'MV-6': 'FS_volc = (M_W + (P_Av + P_qv)·B) / (P_Ah·H/3 + P_qh·H/2), sin pasivo (D16)',
  'TV-1': 'K_A y K_P de Rankine; K_Pd = K_P / FS_p; k = γ′·(K_Pd − K_A)',
  'TV-2': 'σ′₁ = K_A·γ·L₁; σ′₂ = K_A·(γ·L₁ + γ′·L₂)',
  'TV-3': 'L₃ = σ′₂ / k',
  'TV-4': 'P = área del diagrama hasta L₃ (por tramos); z̄ = distancia de su resultante al punto de presión nula',
  'TV-5': 'σ′₅ = (γ·L₁ + γ′·L₂)·K_Pd + γ′·L₃·(K_Pd − K_A)',
  'TV-6': 'L₄⁴ + A₁·L₄³ − A₂·L₄² − A₃·L₄ − A₄ = 0; A₁ = σ′₅/k, A₂ = 8P/k, A₃ = 6P(2z̄k + σ′₅)/k², A₄ = P(6z̄σ′₅ + 4P)/k²; D = L₃ + L₄',
  'TV-7': 'σ′₃ = k·L₄; σ′₄ = σ′₅ + k·L₄; L₅ = (σ′₃·L₄ − 2P) / (σ′₃ + σ′₄)',
  'TV-8': 'z′ = √(2P/k); M_máx = P·(z̄ + z′) − k·z′³/6, a L₁ + L₂ + L₃ + z′ del coronamiento',
  'TV-9': 'Residuos de la presión neta por tramos: fuerza y momento al pie nulos; corte en M_máx nulo; M integrado igual a M_máx',
};

/** Ecuación con su texto, para listar bajo cada bloque. Un identificador desconocido queda sin texto. */
export function equationRefs02(ids: readonly string[]): { id: string; text: string }[] {
  return ids.map((id) => ({ id, text: EQUATIONS02[id] ?? '' }));
}

// ── Muro en voladizo ────────────────────────────────────────────────────────────────────────────────────────

export const CASE_LABEL: Record<WallCaseId, string> = {
  rankine: 'Rankine',
  coulomb_corresponding_states: 'Coulomb, estados correspondientes',
  coulomb_wedge_without_adhesion: 'Coulomb, cuña sin adhesión',
};

const PART_LABEL: Record<WallWeightRow['part'], string> = {
  stem: 'Vástago',
  base: 'Losa',
  key: 'Llave',
  soil_over_heel: 'Suelo sobre el talón',
};

/** Geometría del muro (B, H, D_p), en m. */
export function geometryRows(stability: WallRetainingStability): ValueRow[] {
  const g = stability.geometry;
  return [
    { symbol: 'B', label: 'Ancho de la base (puntera + vástago + talón)', unit: 'm', value: fmt(g.b, 2) },
    { symbol: 'H', label: 'Altura del plano del talón (h_v + e)', unit: 'm', value: fmt(g.h, 2) },
    { symbol: 'D_p', label: 'Profundidad del pasivo', unit: 'm', value: fmt(g.passive_depth, 2) },
  ];
}

/** Filas de la tabla de pesos (MV-1): parte, peso, brazo y momento. */
export interface WeightTableRow {
  part: string;
  weight: string;
  arm: string;
  moment: string;
}

export function weightTableRows(stability: WallRetainingStability): WeightTableRow[] {
  return stability.weights.map((w) => ({
    part: PART_LABEL[w.part],
    weight: fmt(w.weight, 2),
    arm: fmt(w.arm, 2),
    moment: fmt(w.moment, 2),
  }));
}

/** Totales de los pesos: W y M_W (MV-1). */
export function weightTotals(stability: WallRetainingStability): ValueRow[] {
  return [
    { symbol: 'W', label: 'Peso total del muro y del suelo sobre el talón', unit: 'kN/m', value: fmt(stability.total_weight, 2) },
    { symbol: 'M_W', label: 'Momento resistente de los pesos respecto de O', unit: 'kN·m/m', value: fmt(stability.resisting_moment_of_weights, 2) },
  ];
}

/** Coeficientes (EM-1 a EM-3 y el roce de las interfaces). */
export function coefficientRows(c: WallCoefficients): ValueRow[] {
  return [
    { symbol: 'K_A', label: 'Activo de Rankine (relleno)', unit: '—', value: fmt(c.ka_rankine, 4) },
    { symbol: 'K_P', label: 'Pasivo de Rankine (cimentación)', unit: '—', value: fmt(c.kp_rankine, 4) },
    { symbol: 'K_A,c', label: 'Activo de Coulomb (con δ_a)', unit: '—', value: fmt(c.ka_coulomb, 4) },
    { symbol: 'K_P,c', label: 'Pasivo de Coulomb (con δ_b)', unit: '—', value: fmt(c.kp_coulomb, 4) },
    { symbol: 'K_Ph,c', label: 'Pasivo de Coulomb, componente horizontal (K_P,c·cos δ_b)', unit: '—', value: fmt(c.kph_coulomb, 4) },
    { symbol: 'δ_a', label: 'Roce muro–relleno', unit: '°', value: fmt(c.delta_active, 2) },
    { symbol: 'δ_b', label: 'Roce base–cimentación', unit: '°', value: fmt(c.delta_base, 2) },
    { symbol: 'a', label: 'Adhesión equivalente de la cuña, a = c′₂·tan δ_b / tan φ′₂ (MV-4a)', unit: 'kPa', value: fmt(c.adhesion_corresponding_states, 2) },
  ];
}

/** Texto de un FS al deslizamiento: `null` (N ≤ 0, sin contacto en la base) no es un número y se dice así. */
export const NO_CONTACT_TEXT = 'sin contacto (N ≤ 0)';
export function slidingText(value: number | null): string {
  return value === null ? NO_CONTACT_TEXT : fsText(value);
}

/** Una fila de la tabla de casos (una fila por caso, en el orden del informe): los FS en texto y las marcas de mínimo. */
export interface CaseRow {
  id: WallCaseId;
  label: string;
  /** FS al deslizamiento con pasivo (MV-5); «sin contacto (N ≤ 0)» si no hay contacto en la base. */
  sliding: string;
  /** FS al deslizamiento sin pasivo. */
  slidingWithoutPassive: string;
  /** FS al volcamiento (MV-6). */
  overturning: string;
  /** El caso por omisión del informe. */
  isDefault: boolean;
  /** Menor FS al deslizamiento entre los casos (el primero, si hay empate). */
  minSliding: boolean;
  /** Menor FS al volcamiento entre los casos. */
  minOverturning: boolean;
  /** Menor FS al deslizamiento sin pasivo entre los casos (MB-E16 punto 13: cada columna de FS marca su mínimo). */
  minSlidingWithout: boolean;
}

/** Índice del menor valor numérico de la fila (el primero, si hay empate); `null` si no hay ninguno. */
export function minIndexOf(values: readonly (number | null)[]): number | null {
  let best: number | null = null;
  for (let i = 0; i < values.length; i += 1) {
    const v = values[i];
    if (v === null || v === undefined || !Number.isFinite(v)) continue;
    if (best === null || v < (values[best] as number)) best = i;
  }
  return best;
}

/** Filas de la tabla de casos, en el orden del informe. Las marcas de mínimo salen de `minIndexOf`. */
export function caseRows(cases: readonly WallRetainingCase[], defaultCase: WallCaseId): CaseRow[] {
  const minSliding = minIndexOf(cases.map((c) => c.fs_sliding));
  const minOverturning = minIndexOf(cases.map((c) => c.fs_overturning));
  const minSlidingWithout = minIndexOf(cases.map((c) => c.fs_sliding_without_passive));
  return cases.map((c, i) => ({
    id: c.id,
    label: CASE_LABEL[c.id],
    sliding: slidingText(c.fs_sliding),
    slidingWithoutPassive: fsText(c.fs_sliding_without_passive),
    overturning: fsText(c.fs_overturning),
    isDefault: c.id === defaultCase,
    minSliding: minSliding === i,
    minOverturning: minOverturning === i,
    minSlidingWithout: minSlidingWithout === i,
  }));
}

/** Columnas de las fuerzas de cada caso: símbolo, unidad y campo del informe. Las fuerzas van en kN/m; los momentos, en kN·m/m. */
export const CASE_FORCE_COLUMNS: readonly { key: 'active_h' | 'active_v' | 'surcharge_h' | 'surcharge_v' | 'passive_h' | 'passive_v' | 'normal' | 'resisting_moment' | 'overturning_moment'; symbol: string; unit: string }[] = [
  { key: 'active_h', symbol: 'P_Ah', unit: 'kN/m' },
  { key: 'active_v', symbol: 'P_Av', unit: 'kN/m' },
  { key: 'surcharge_h', symbol: 'P_qh', unit: 'kN/m' },
  { key: 'surcharge_v', symbol: 'P_qv', unit: 'kN/m' },
  { key: 'passive_h', symbol: 'P_Ph', unit: 'kN/m' },
  { key: 'passive_v', symbol: 'P_Pv', unit: 'kN/m' },
  { key: 'normal', symbol: 'N', unit: 'kN/m' },
  { key: 'resisting_moment', symbol: 'M_R', unit: 'kN·m/m' },
  { key: 'overturning_moment', symbol: 'M_V', unit: 'kN·m/m' },
];

/** Las celdas de fuerzas de un caso, en el orden de `CASE_FORCE_COLUMNS` (dos decimales). */
export function caseForceCells(c: WallRetainingCase): string[] {
  return CASE_FORCE_COLUMNS.map((col) => fmt(c[col.key], 2));
}

/** Ecuaciones de los casos: las que aplican al informe (MV-2b si hay sobrecarga; MV-4a y MV-4b según los casos). */
export function caseEquations(cases: readonly WallRetainingCase[]): string[] {
  const ids = ['MV-2'];
  if (cases.some((c) => c.surcharge_h > 0 || c.surcharge_v > 0)) ids.push('MV-2b');
  ids.push('MV-3');
  if (cases.some((c) => c.id === 'coulomb_corresponding_states')) ids.push('MV-4a');
  if (cases.some((c) => c.id === 'coulomb_wedge_without_adhesion')) ids.push('MV-4b');
  ids.push('MV-5', 'MV-6');
  return ids;
}

// ── Sismo (los tres tipos) ──────────────────────────────────────────────────────────────────────────────────

/** Magnitudes del barrido que no son por fila: P_A, k_h,lím, δ, k_v y H. */
export function seismicStaticRows(table: WallSeismicTable): ValueRow[] {
  return [
    { symbol: 'H', label: 'Altura del muro', unit: 'm', value: fmt(table.height, 2) },
    { symbol: 'δ', label: 'Roce muro–relleno', unit: '°', value: fmt(table.delta, 2) },
    { symbol: 'k_v', label: 'Coeficiente vertical, positivo hacia arriba (reduce el peso efectivo)', unit: '—', value: fmt(table.kv, 3) },
    { symbol: 'P_A', label: 'Empuje activo estático (EM-5, sin k_v)', unit: 'kN/m', value: fmt(table.static_thrust, 2) },
    { symbol: 'k_h,lím', label: 'Límite de Mononobe-Okabe, tan φ·(1 − k_v)', unit: '—', value: fmt(table.kh_limit, 4) },
  ];
}

/** Nota bajo la tabla del barrido cuando k_v ≠ 0 (MB-WE): qué compara ΔP_AE con k_v distinto de cero. */
export const SEISMIC_KV_NOTE =
  'Con k_v ≠ 0, ΔP_AE = P_AE − P_A compara con el empuje estático sin k_v (P_A con k_h = k_v = 0), como Kramer (1996); por eso en k_h = 0 vale −k_v·P_A.';

/** La nota de k_v se muestra si el barrido tiene k_v distinto de cero; si no, no hay nota. */
export function seismicKvNote(kv: number): string | null {
  return kv !== 0 ? SEISMIC_KV_NOTE : null;
}

/** Columnas de la tabla del barrido. `group` dice de qué método es, o `all` si es de los dos. */
export interface SeismicColumn {
  key: 'kh' | 'psi' | 'kae' | 'pae' | 'delta' | 'delta_h' | 'height' | 'moment' | 'sw' | 'ratio' | 'status';
  label: string;
  group: 'mo' | 'sw' | 'all';
}

/** Las columnas que pide el documento (`methods`). La de estado y la razón van solo si hay los dos métodos. */
export function seismicColumns(methods: readonly WallSeismicMethod[]): SeismicColumn[] {
  const mo = methods.includes('mononobe_okabe');
  const sw = methods.includes('seed_whitman');
  const cols: SeismicColumn[] = [{ key: 'kh', label: 'k_h', group: 'all' }];
  if (mo) {
    cols.push(
      { key: 'psi', label: 'ψ (°)', group: 'mo' },
      { key: 'kae', label: 'K_AE', group: 'mo' },
      { key: 'pae', label: 'P_AE (kN/m)', group: 'mo' },
      { key: 'delta', label: 'ΔP_AE (kN/m)', group: 'mo' },
      { key: 'delta_h', label: 'ΔP_AE horiz. (kN/m)', group: 'mo' },
      { key: 'height', label: 'h (m)', group: 'mo' },
      { key: 'moment', label: 'M (kN·m/m)', group: 'mo' },
    );
  }
  if (sw) cols.push({ key: 'sw', label: 'ΔP_AE Seed y Whitman (kN/m)', group: 'sw' });
  if (mo && sw) cols.push({ key: 'ratio', label: 'Razón MO / SW', group: 'all' });
  cols.push({ key: 'status', label: 'Estado', group: 'all' });
  return cols;
}

/**
 * Razón Mononobe-Okabe / Seed y Whitman de una fila: `ΔP_AE` de MO dividido por el de SW. `null` si la fila no tiene
 * solución de MO o si el de SW es cero (no hay cociente).
 */
export function seismicRatio(row: WallSeismicRow): number | null {
  if (row.status !== 'ok' || row.delta_pae === null || row.delta_pae_seed_whitman === 0) return null;
  return row.delta_pae / row.delta_pae_seed_whitman;
}

/** Una fila del barrido ya formateada: textos por columna. Sin solución, las columnas de MO dicen «sin solución». */
export function seismicCells(row: WallSeismicRow, columns: readonly SeismicColumn[]): string[] {
  const ok = row.status === 'ok';
  const moFirst = columns.find((c) => c.group === 'mo');
  return columns.map((col) => {
    switch (col.key) {
      case 'kh':
        return fmt(row.kh, 3);
      case 'psi':
      case 'kae':
      case 'pae':
      case 'delta':
      case 'delta_h':
      case 'height':
      case 'moment': {
        if (!ok) return col === moFirst ? 'sin solución' : NO_VALUE;
        const map: Record<string, number | null> = {
          psi: row.psi,
          kae: row.kae,
          pae: row.pae,
          delta: row.delta_pae,
          delta_h: row.delta_pae_horizontal,
          height: row.resultant_height,
          moment: row.overturning_moment,
        };
        return fmt(map[col.key], col.key === 'kae' ? 4 : 2);
      }
      case 'sw':
        return fmt(row.delta_pae_seed_whitman, 2);
      case 'ratio':
        return fmt(seismicRatio(row), 3);
      case 'status':
        return ok ? 'con solución' : 'sin solución';
    }
  });
}

// ── Tablestaca ──────────────────────────────────────────────────────────────────────────────────────────────

/** Presiones (TV-1 y TV-2): K_A, K_Pd, γ′, L₁, L₂, σ′₁ y σ′₂. */
export function sheetPressureRows(b: WallSheetPileBlock): ValueRow[] {
  return [
    { symbol: 'K_A', label: 'Activo de Rankine', unit: '—', value: fmt(b.ka, 4) },
    { symbol: 'K_Pd', label: 'Pasivo de Rankine dividido por FS_p', unit: '—', value: fmt(b.kp_design, 4) },
    { symbol: 'γ′', label: 'Peso unitario sumergido', unit: 'kN/m³', value: fmt(b.gamma_submerged, 2) },
    { symbol: 'L_1', label: 'Altura sobre el nivel del agua (toda la altura retenida, sin agua)', unit: 'm', value: fmt(b.l1, 2) },
    { symbol: 'L_2', label: 'Altura retenida bajo el nivel del agua (0 sin agua)', unit: 'm', value: fmt(b.l2, 2) },
    { symbol: 'σ′_1', label: 'Presión efectiva en L₁', unit: 'kPa', value: fmt(b.sigma1, 2) },
    { symbol: 'σ′_2', label: 'Presión efectiva en el fondo de la excavación (TV-2)', unit: 'kPa', value: fmt(b.sigma2, 2) },
  ];
}

/** Empotramiento (TV-3 a TV-6): L₃, P, z̄, σ′₅, A₁ a A₄, L₄ y D. */
export function sheetEmbedmentRows(b: WallSheetPileBlock): ValueRow[] {
  return [
    { symbol: 'L_3', label: 'Tramo L₃ bajo la excavación (TV-3)', unit: 'm', value: fmt(b.l3, 3) },
    { symbol: 'P', label: 'Área del diagrama hasta L₃ (TV-4)', unit: 'kN/m', value: fmt(b.p, 2) },
    { symbol: 'z̄', label: 'Distancia de la resultante de P al punto de presión nula (TV-4)', unit: 'm', value: fmt(b.zbar, 3) },
    { symbol: 'σ′_5', label: 'Presión efectiva a la profundidad de L₃ (TV-5)', unit: 'kPa', value: fmt(b.sigma5, 2) },
    { symbol: 'A_1', label: 'Coeficiente A₁ de la cuártica (TV-6)', unit: '—', value: fmt(b.a1, 4) },
    { symbol: 'A_2', label: 'Coeficiente A₂ de la cuártica (TV-6)', unit: '—', value: fmt(b.a2, 4) },
    { symbol: 'A_3', label: 'Coeficiente A₃ de la cuártica (TV-6)', unit: '—', value: fmt(b.a3, 4) },
    { symbol: 'A_4', label: 'Coeficiente A₄ de la cuártica (TV-6)', unit: '—', value: fmt(b.a4, 4) },
    { symbol: 'L_4', label: 'Raíz positiva de la cuártica (TV-6), bajo L₃', unit: 'm', value: fmt(b.l4, 3) },
    { symbol: 'D', label: 'Ficha mínima, D = L₃ + L₄', unit: 'm', value: fmt(b.embedment, 3) },
  ];
}

/** Momento máximo (TV-7 y TV-8): σ′₃, σ′₄, L₅, z′ y M_máx con su profundidad. */
export function sheetMomentRows(b: WallSheetPileBlock): ValueRow[] {
  return [
    { symbol: 'σ′_3', label: 'σ′₃ = k·L₄ (TV-7)', unit: 'kPa', value: fmt(b.sigma3, 2) },
    { symbol: 'σ′_4', label: 'σ′₄ = σ′₅ + k·L₄ (TV-7)', unit: 'kPa', value: fmt(b.sigma4, 2) },
    { symbol: 'L_5', label: 'L₅ = (σ′₃·L₄ − 2P) / (σ′₃ + σ′₄) (TV-7)', unit: 'm', value: fmt(b.l5, 3) },
    { symbol: 'z′', label: 'z′ = √(2P/k), bajo L₁ + L₂ + L₃ (TV-8)', unit: 'm', value: fmt(b.z_prime, 3) },
    { symbol: 'z_Mmáx', label: 'Profundidad del momento máximo desde el coronamiento (TV-8)', unit: 'm', value: fmt(b.max_moment_depth, 3) },
    { symbol: 'M_máx', label: 'Momento máximo por metro de muro', unit: 'kN·m/m', value: fmt(b.max_moment, 2) },
  ];
}

/** Ficha y largo: la ficha mínima, la adoptada (con su incremento) y el largo total (TV-6 y P2.4). */
export function sheetLengthRows(b: WallSheetPileBlock): ValueRow[] {
  return [
    { symbol: 'D', label: 'Ficha mínima (TV-6)', unit: 'm', value: fmt(b.embedment, 3) },
    { symbol: 'D_adopt', label: 'Ficha adoptada, D·(1 + incremento)', unit: 'm', value: fmt(b.embedment_adopted, 3) },
    { symbol: 'largo', label: 'Largo total: altura retenida + ficha adoptada', unit: 'm', value: fmt(b.total_length, 3) },
  ];
}

/** Los seis puntos de la presión neta (diagrama), con su nombre. z en m y p en kPa. */
export function sheetDiagramRows(b: WallSheetPileBlock): { name: string; z: string; p: string }[] {
  // Orden del contrato P2.4: (0, 0); (L₁, σ′₁); (L₁ + L₂, σ′₂); (L₁ + L₂ + L₃, 0); (H + D − L₅, …); (H + D, σ′₄).
  const names = [
    'Coronamiento',
    'Nivel del agua o cambio de estrato (L₁)',
    'Fondo de la excavación (H)',
    'Presión nula (H + L₃)',
    'Quiebre en la ficha (H + D − L₅)',
    'Pie de la tablestaca (H + D)',
  ];
  return b.diagram.map(([z, p], i) => ({ name: names[i] ?? '', z: fmt(z, 3), p: fmt(p, 2) }));
}

/** Residuos (TV-9): fuerza, momento al pie, corte en M_máx y la diferencia M integrado − M_máx. Deben ser ≈ 0. */
export function sheetResidualRows(b: WallSheetPileBlock): ValueRow[] {
  return [
    { symbol: 'fuerza', label: 'Residuo de fuerza (suma de la presión neta)', unit: 'kN/m', value: fmt(b.residuals.force, 12) },
    { symbol: 'M pie', label: 'Residuo de momento al pie', unit: 'kN·m/m', value: fmt(b.residuals.moment_at_toe, 12) },
    { symbol: 'corte', label: 'Residuo de corte en M_máx', unit: 'kN/m', value: fmt(b.residuals.shear_at_max_moment, 12) },
    { symbol: 'M integrado − M_máx', label: 'Diferencia entre el momento integrado y M_máx', unit: 'kN·m/m', value: fmt(b.residuals.max_moment_integrated, 12) },
  ];
}

// ── Hipótesis (con su etiqueta en español) ──────────────────────────────────────────────────────────────────

export const ASSUMPTION_LABEL02: Record<string, string> = {
  earth_pressure: 'Teoría de empuje',
  wall_friction: 'Roce muro–relleno δ_a (°)',
  base_friction: 'Roce base–cimentación δ_b (°)',
  base_adhesion: 'Adhesión en la base c_a (kPa)',
  surcharge: 'Sobrecarga q (kPa)',
  passive_depth: 'Profundidad del pasivo D_p (m)',
  passive_reduction: 'Reducción del pasivo ρ',
  coulomb_passive_cohesion: 'Variante de Coulomb con cohesión',
  seismic_coefficients: 'Coeficientes sísmicos',
  water: 'Nivel del agua',
  passive_factor_of_safety: 'FS del pasivo',
  embedment_increase: 'Incremento de la ficha',
  method: 'Método',
};

const VALUE02: Record<string, string> = {
  rankine: 'Rankine',
  'rankine, coulomb': 'Rankine y Coulomb',
  corresponding_states: 'estados correspondientes',
  wedge_without_adhesion: 'cuña sin adhesión',
};

const KIND02: Record<string, string> = { given: 'dato', assumption: 'supuesto', method: 'método', reference: 'referencia' };

export interface AssumptionRow02 {
  id: string;
  label: string;
  value: string;
  kind: string;
  source: string;
}

/** Hipótesis del informe 0.2 con su etiqueta, su valor en español y su fuente. */
export function assumptionRows02(assumptions: readonly WallAssumption[]): AssumptionRow02[] {
  return assumptions.map((a) => ({
    id: a.id,
    label: ASSUMPTION_LABEL02[a.id] ?? a.id,
    value: typeof a.value === 'number' ? String(Number(a.value.toFixed(4))).replace('.', ',') : (VALUE02[a.value] ?? a.value),
    kind: KIND02[a.kind] ?? a.kind,
    source: a.source,
  }));
}

/** Nombre del tipo de muro del informe, para la cabecera de los resultados. */
export function reportTitle(report: WallRetainingReport | WallEarthThrustReport | WallSheetPileReport): string {
  if (report.wall_type === 'cantilever_retaining') return 'Muro en voladizo';
  if (report.wall_type === 'earth_thrust') return 'Empuje sísmico';
  return 'Tablestaca en voladizo';
}

export type { WallSheetPileReport };
