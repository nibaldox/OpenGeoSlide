// Avisos del motor: código estable (en inglés, contrato E6) → texto en español sin voseo.
//
// Severidad:
// - `nota`: información sobre el resultado, no un problema del cálculo. Se muestra con estilo neutro.
// - `aviso`: el resultado está condicionado o no es admisible. Se destaca.
//
// Un código que no está en el catálogo se muestra tal cual, como `aviso`: nunca se oculta.

import type { MethodKind, MethodReport } from './types';
import { isPolylineReport } from './surface';
import { RIGID_WALL_CROSSED, RIGID_WALL_CROSSED_GENERIC_TEXT, rigidWallCrossedText, rigidWallCrossing, type CrossingSlice, type RigidWallCrossing, type RoleMaterial } from './rigidWall';

export type WarningSeverity = 'nota' | 'aviso';

/**
 * Contexto de un aviso (R10B-03): la superficie y el método que lo emitió. Algunos textos sugieren otro método y la
 * sugerencia depende de la superficie: Bishop simplificado solo existe en círculos, Janbu es el contraste en polilíneas.
 * Sin contexto (el aviso no se asocia a un método) la sugerencia es genérica.
 */
export interface WarningContext {
  surface?: 'circle' | 'polyline';
  method?: MethodKind;
  /**
   * El análisis ya tiene una grieta de tracción (el resultado trae `tension_crack` con `depth > 0`; con 0 no se cortó ninguna): el aviso de normal efectiva negativa no debe
   * sugerir «considere una grieta de tracción», que ya está, sino revisar su profundidad.
   */
  tensionCrack?: boolean;
  /**
   * El resultado trae a la vez `negative_lambda` y `negative_effective_normal_major` (R15B-03, V002 / E16u): el FS puede venir de una
   * rama de equilibrio con tracción y quedar bajo el real. Es un dato derivado de la interfaz; el motor no cambia.
   */
  tractionBranchRisk?: boolean;
  /** El resultado sale de la búsqueda no circular (`search.non_circular`): el aviso combinado lo dice. */
  nonCircular?: boolean;
  /**
   * El resultado es de un modelo con Hoek-Brown (trae `strength.passes` o un aviso `hoek_brown_*`): los textos de un método sin FS orientan
   * hacia la presión de poros alta o la tracción, y no solo hacia los rangos de búsqueda (R15B-04).
   */
  hoekBrown?: boolean;
  /**
   * El cruce del muro rígido de este resultado (MB-E35.2 y .7.a): nombre, {n} y {m} calculados desde `slices[]` y los materiales con rol del modelo calculado. Solo si el
   * resultado trae `rigid_wall_crossed` y se pasaron los materiales; sin él, el texto del aviso no puede nombrar el muro.
   */
  rigidWall?: RigidWallCrossing;
  /** Los ids de las piezométricas con nombre que el motor prolongó en horizontal (`extended_piezometrics`, F10.8): el texto de `piezometric_line_extended` las nombra. */
  extendedPiezometrics?: readonly string[];
  /** Las bases que la spline de una grilla `tps` con `outside: "extrapolate"` respondió desde fuera de su envolvente (`pore_grid_extrapolated_count`, F10.4): el texto de `pore_grid_extrapolated` muestra el número. */
  poreGridExtrapolatedCount?: number;
}

type WarningResultLike = Pick<MethodReport, 'method' | 'surface'> & {
  tension_crack?: MethodReport['tension_crack'] | null;
  warnings?: readonly string[];
  search?: Pick<NonNullable<MethodReport['search']>, 'non_circular'> | null;
  strength?: Pick<NonNullable<MethodReport['strength']>, 'passes' | 'slices'> | null;
  slices?: readonly CrossingSlice[];
  extended_piezometrics?: readonly string[];
  pore_grid_extrapolated_count?: number;
};

/**
 * Contexto de los avisos de un resultado: su método, el tipo de superficie que informó y si el análisis tiene grieta de tracción. `materials` son los del modelo que se
 * calculó (`run.doc.materials`): con ellos el aviso `rigid_wall_crossed` nombra el muro y cuenta sus bases (MB-E35.7.a).
 */
export function warningContext(r: WarningResultLike, materials?: readonly RoleMaterial[]): WarningContext {
  const ctx: WarningContext = { method: r.method, surface: isPolylineReport(r.surface) ? 'polyline' : 'circle' };
  if (r.tension_crack && r.tension_crack.depth > 0) ctx.tensionCrack = true; // depth 0 = «sin grieta» (E15l-15)
  const codes = r.warnings ?? [];
  if (r.search?.non_circular) ctx.nonCircular = true;
  if (codes.includes('negative_lambda') && codes.includes('negative_effective_normal_major')) ctx.tractionBranchRisk = true;
  if (
    typeof r.strength?.passes === 'number' ||
    (r.strength?.slices ?? []).some((s) => s.law === 'hoek_brown') ||
    codes.some((c) => c.startsWith('hoek_brown_'))
  ) {
    ctx.hoekBrown = true;
  }
  if (codes.includes(RIGID_WALL_CROSSED) && materials !== undefined) {
    const crossing = rigidWallCrossing(materials, r.slices ?? []);
    if (crossing !== null) ctx.rigidWall = crossing;
  }
  if (r.extended_piezometrics !== undefined && r.extended_piezometrics.length > 0) ctx.extendedPiezometrics = r.extended_piezometrics;
  if (r.pore_grid_extrapolated_count !== undefined && r.pore_grid_extrapolated_count > 0) ctx.poreGridExtrapolatedCount = r.pore_grid_extrapolated_count;
  return ctx;
}

/**
 * Texto del aviso combinado de la rama de tracción (R15B-03, V002 / E16u): λ negativo con normal efectiva negativa en una parte importante
 * de la base. En la búsqueda no circular el FS puede salir de una raíz de equilibrio con tracción (E12e) y quedar por debajo del real.
 */
export function tractionBranchRiskText(ctx: WarningContext = {}): string {
  const where = ctx.nonCircular ? 'En la búsqueda no circular' : 'Con tracción en la base';
  return (
    `Aviso combinado: λ negativo y normal efectiva negativa en una parte importante de la base. ${where} el FS puede venir de una rama de equilibrio con tracción ` +
    `y quedar por debajo del valor real; ${compareSuggestion(ctx)} y revise λ y la normal efectiva N′ (presión de poros y grieta de tracción) antes de aceptarlo.`
  );
}

/** Orientación para un modelo Hoek-Brown sin FS (R15B-04): presión de poros alta o tracción, no solo los rangos de búsqueda. */
export function hoekBrownNoFosHint(ctx: WarningContext = {}): string {
  return ctx.hoekBrown
    ? ' En un modelo Hoek-Brown suele deberse a una presión de poros alta (ru o piezométrica) o a tracción en la base: el esfuerzo normal efectivo cae bajo la resistencia a tracción σt de la roca y esa parte de la base deja de resistir. Revise la presión de poros, la grieta de tracción y σci, GSI, mi y D antes de mover los rangos de búsqueda.'
    : '';
}

/**
 * Aviso `ito_matsui_spacing_range` (E15i-8): la fórmula de Ito-Matsui pierde validez con S/D < 2 o S/D > 8. Con `ratio` el texto cita el
 * valor («con S/D = 1,5»); sin él, el del catálogo de avisos del motor.
 */
export function itoMatsuiRangeText(ratio?: number | null): string {
  const shown = typeof ratio === 'number' && Number.isFinite(ratio) ? ` = ${String(Math.round(ratio * 100) / 100).replace('.', ',')}` : '';
  return `Pilote Ito-Matsui con S/D${shown} fuera de 2 a 8: la fórmula pierde validez (sobrestima la fuerza con S/D pequeño y la subestima con S/D grande; Ukritchon y Keawsawasvong 2017). Revise el espaciamiento.`;
}

/** ¿Está S/D fuera de 2 a 8 (E15i-8)? Con una tolerancia de 1e-9 para que 6,4/0,8 no avise por el ruido de coma flotante. */
export function itoMatsuiOutOfRange(ratio: number): boolean {
  return Number.isFinite(ratio) && (ratio < 2 - 1e-9 || ratio > 8 + 1e-9);
}

/** «compare con Bishop simplificado» (círculos), «compare con Janbu» (polilíneas) o «compare con otro método». */
export function compareSuggestion(ctx: WarningContext = {}): string {
  if (ctx.surface === 'polyline') {
    // Un resultado de Janbu no se compara con Janbu: el contraste es otro método de equilibrio.
    return ctx.method === 'janbu_simplified' || ctx.method === 'janbu_corrected'
      ? 'compare con Spencer o Morgenstern-Price'
      : 'compare con Janbu';
  }
  if (ctx.surface === 'circle') return 'compare con Bishop simplificado';
  return 'compare con otro método (Bishop simplificado en círculos, Janbu en polilíneas)';
}

export interface WarningInfo {
  /** Código tal como lo emite el motor. */
  code: string;
  severity: WarningSeverity;
  /** Texto para el usuario. */
  text: string;
}

interface CatalogEntry {
  /** Fija, o función del contexto cuando el aviso se eleva por una combinación (R15B-03). */
  severity: WarningSeverity | ((ctx: WarningContext) => WarningSeverity);
  /** Texto fijo, o función del contexto cuando incluye una sugerencia que depende de la superficie. */
  text: string | ((ctx: WarningContext) => string);
}

/**
 * Códigos de aviso que emite el motor, idénticos a la lista de E6 en briefs/00_CONTRATOS.md (§4.5).
 * Agregar uno exige actualizar esa lista, este array y CATALOG; warnings.test.ts comprueba el acuerdo.
 */
export const ENGINE_WARNING_CODES = [
  'm_alpha',
  'pole',
  'no_driving',
  'negative_effective_normal',
  'negative_effective_normal_major',
  'air_gap_thrust',
  'truncated_mass',
  'truncated_driving_mass',
  'effective_width_below_min',
  'effective_ends_outside_range',
  'load_outside_mass',
  'water_above_ground',
  'max_iterations',
  'non_finite',
  'no_slices',
  'no_lambda_root',
  'no_admissible_root',
  'negative_lambda',
  'multiple_admissible_roots',
  'polyline_no_ground_crossing',
  'polyline_outside_ground',
  'bishop_non_circular',
  'interslice_shear_exceeds_strength',
  'janbu_correction_extrapolated',
  'non_positive_fos',
  'reinforcement_outside_mass',
  'reinforcement_compression_ignored',
  'reinforcement_active_compression',
  'structural_checks_not_covered',
  'ito_matsui_spacing_range',
  'water_unit_weight_default', // E15m-6 (motor, R13): γw por defecto en un modelo imperial con agua; la web lo declara aquí y en E6 lo agrega M
  'hoek_brown_not_converged',
  'hoek_brown_low_confinement',
  'shansep_nonpositive_stress',
  'non_circular_large_change',
  'non_circular_not_refined', // E16x: búsqueda no circular sin ninguna polilínea admisible (nota)
  'non_circular_global_no_candidates', // F7.2: la búsqueda global no dio ninguna superficie elegible (nota)
  'non_circular_global_tension_rejected', // F7.2/F7.4: la guarda rechazó una superficie con un FS menor (aviso)
  'nonlinear_not_converged', // F8.10: el lazo de resistencia no lineal no convergió en 50 pasadas y alguna dovela no es de Hoek-Brown puro (aviso)
  'nonlinear_tension', // F8.10: σ′n ≤ 0 en una dovela de Barton-Bandis, de curva o de una junta no lineal (nota)
  'shear_normal_extrapolated', // F8.10: σ′n mayor que el último punto de la curva τ–σ′n (nota)
  'joint_step', // E18l §2 (F8.10): una familia con A = B gobierna parte de la base (aviso informativo)
  'joint_tie', // E18l §2 (F8.10): dos familias del mismo material empatan en δ en parte de la base (aviso informativo)
  'rigid_wall_crossed', // MB-E35.2: la superficie pasa por un material con `role: "rigid_wall"` (nota informativa; el texto lo arma la web desde `slices[]`)
  'pond_vs_material_line', // F10.2.6: agua embalsada sobre una base cuyo material toma su presión de otra fuente que la línea por defecto (nota informativa)
  'piezometric_line_extended', // F10.2.3, F10.8: una piezométrica con nombre se prolongó en horizontal al consultarla en el análisis (nota informativa; `extended_piezometrics` trae los ids)
  'pore_grid_extrapolated', // F10.4: consultas de una grilla `tps` con `outside: "extrapolate"` fuera de su envolvente (nota informativa)
  'pore_grid_outside', // F10.4: la base de una dovela queda fuera de la envolvente de una grilla con `outside: "error"` (motivo de superficie inválida)
  'rapid_drawdown_stage1_unstable', // E20b §2: la etapa 1 del desembalse rápido dio F₁ < 1 y se continúa (aviso)
  'rapid_drawdown_kc_clamped', // E20b §3: un Kc fuera de [1, Kf] se llevó al extremo, con su conteo (aviso)
  'rapid_drawdown_kc_fallback', // E20b §3, E20c §1: τff = mín(τ₁, τ_Kf) porque un denominador de G-11, de G-8 o de G-12 (Kf = 1) es ≤ 0 o Kf no es finito (aviso)
  'rapid_drawdown_u_clipped', // E20b §6: una u del desembalse con B̄ se recortó a u ≥ 0, con su conteo (aviso)
  'rapid_drawdown_no_undrained', // E20b §7: desembalse sin ningún material con `drawdown` (o `bbar`): la resistencia no cambia (nota informativa)
  'interslice_shear_not_evaluated', // E20i §2: el diagnóstico de E13k no se evalúa: una cara cruza un material con `drawdown` en la etapa 2 o 3 (nota informativa)
  'dry_unit_weight_sat_ignored', // E20r §3: un material `dry` declara `unit_weight_sat` distinto de `unit_weight`: se ignora y pesa γ (nota informativa)
] as const;

/**
 * Códigos que el motor ya tiene fijados pero que `briefs/00_CONTRATOS.md` (E6) aún no lista. Vacía desde que E6 incorporó
 * `non_circular_not_refined` (E16x). Lleva las notas de la búsqueda global (F7.2) hasta que el coordinador las agregue a la
 * lista de E6; entonces se vacía de nuevo.
 */
export const PENDING_E6_WARNING_CODES = ['non_circular_global_no_candidates', 'non_circular_global_tension_rejected'] as const;

/**
 * Códigos que el motor da como **motivo** de una superficie sin resultado (`NoValidSurface: <código>: …`), no en `warnings[]` de un resultado (F10.4, E20j §2).
 * `pore_grid_outside` también figura en `ENGINE_WARNING_CODES` porque la lista E6 lo nombra; `rapid_drawdown_non_finite_strength` no está en E6 (es solo un motivo).
 * `errors.ts` los traduce dentro del mensaje del error y `issueNav.ts` los lleva a su control.
 */
export const ENGINE_REASON_CODES = ['pore_grid_outside', 'rapid_drawdown_non_finite_strength'] as const;

/**
 * Avisos informativos del motor (contrato E5): se informan y no fallan una comprobación. Es la tercera copia de la lista de
 * `crates/ogs-core/tests/acceptance.rs::INFORMATIVE_WARNINGS` y de `verification/differential/run.py::OGS_INFORMATIVE_WARNINGS`;
 * `warnings.ag.test.ts` lee las tres como texto y exige que coincidan. Agregar un código informativo exige editar las tres.
 * La web muestra todos como `nota`, salvo `joint_step` y `joint_tie`, que destaca como `aviso` (E18l §2).
 */
export const INFORMATIVE_ENGINE_WARNINGS = [
  'negative_effective_normal',
  'truncated_mass',
  'negative_lambda',
  'load_outside_mass',
  'multiple_admissible_roots',
  'reinforcement_outside_mass',
  'reinforcement_compression_ignored',
  'reinforcement_active_compression',
  'structural_checks_not_covered',
  'water_above_ground',
  'water_unit_weight_default',
  'hoek_brown_low_confinement',
  'shansep_nonpositive_stress',
  'non_circular_large_change',
  'non_circular_not_refined',
  'nonlinear_tension',
  'shear_normal_extrapolated',
  'joint_step',
  'joint_tie',
  'pond_vs_material_line',
  'pore_grid_extrapolated',
  'piezometric_line_extended',
  'rapid_drawdown_no_undrained',
  'interslice_shear_not_evaluated',
  'dry_unit_weight_sat_ignored',
] as const;

/**
 * Texto de la nota de γw por defecto (E15m-6 adaptado a la web, E15m-9): el campo se llama «γw» y vive en la pestaña «Agua». Lo usan el
 * catálogo de avisos del motor y la nota local `editor.water_unit_weight_default`, de modo que dicen lo mismo.
 */
export const WATER_UNIT_WEIGHT_DEFAULT_TEXT =
  'El modelo usa agua y no indica γw: se toma γw = 62,4 pcf (9,81 kN/m³). Las versiones anteriores a la v0.4.0 tomaban 9,81 también en unidades imperiales; escriba el valor en la pestaña «Agua» para fijarlo.';

const CATALOG: Readonly<Record<string, CatalogEntry>> = {
  negative_effective_normal: {
    severity: 'nota',
    text: (ctx) =>
      ctx.tensionCrack
        ? 'Normal efectiva negativa en algunas dovelas (zona de tracción) a pesar de la grieta de tracción del análisis; revise su profundidad.'
        : 'Normal efectiva negativa en algunas dovelas (zona de tracción; considere una grieta de tracción).',
  },
  negative_effective_normal_major: {
    severity: 'aviso',
    text: (ctx) =>
      ctx.tensionCrack
        ? 'Normal efectiva negativa en una parte importante de la base (tracción o subpresión) a pesar de la grieta de tracción del análisis: revise la presión de poros y la profundidad de la grieta.'
        : 'Normal efectiva negativa en una parte importante de la base (tracción o subpresión): revise la presión de poros y considere grietas de tracción.',
  },
  air_gap_thrust: {
    severity: 'aviso',
    text: 'La superficie transmite empuje a través de un tramo sin suelo; revise la geometría.',
  },
  truncated_mass: {
    severity: 'nota',
    text: 'Se analizó solo el bloque principal de la superficie; las demás masas separadas por tramos aéreos se eliminaron.',
  },
  truncated_driving_mass: {
    severity: 'aviso',
    text: 'Un bloque descartado de la superficie es motriz: podría ser un mecanismo más crítico. Revise otros círculos de falla.',
  },
  effective_width_below_min: {
    severity: 'aviso',
    text: 'El bloque analizado es más angosto que el ancho mínimo pedido; revise la superficie o reduzca el ancho mínimo en «Búsqueda».',
  },
  effective_ends_outside_range: {
    severity: 'aviso',
    text: 'Los extremos reales del bloque analizado caen fuera de los rangos de entrada y salida; amplíe esos rangos en «Búsqueda» o revise la superficie.',
  },
  load_outside_mass: {
    severity: 'nota',
    text: 'Alguna carga declarada no actúa sobre la masa analizada.',
  },
  water_above_ground: {
    severity: 'nota',
    text: 'La piezométrica queda sobre el terreno: el agua embalsada se incluye con su peso y su empuje horizontal (sin sismo).',
  },
  max_iterations: {
    severity: 'aviso',
    text: 'Se alcanzó el número máximo de iteraciones sin converger. El FS no es un resultado definitivo; aumente las iteraciones máximas en «Análisis» o revise la superficie.',
  },
  m_alpha: {
    severity: 'aviso',
    text: (ctx) =>
      `Algún m_α queda por debajo del m_α mínimo: la superficie no es admisible. Revise el sentido de deslizamiento y los rangos de entrada y salida, o evite tramos de base muy inclinados.${hoekBrownNoFosHint(ctx)}`,
  },
  pole: {
    severity: 'aviso',
    text: (ctx) =>
      `El cálculo llegó a un punto singular (división por un valor casi nulo): la superficie no es admisible. Pruebe otra superficie, revise el sentido de deslizamiento o ${compareSuggestion(ctx)}.`,
  },
  no_driving: {
    severity: 'aviso',
    text: 'Las fuerzas que provocan el deslizamiento son casi nulas (Σ W·sen α ≈ 0): la superficie no es admisible. Revise el sentido de deslizamiento y que la superficie cruce el talud.',
  },
  non_finite: {
    severity: 'aviso',
    text: 'El cálculo produjo valores no finitos. Revise que los pesos unitarios, la cohesión, los ángulos y la geometría sean razonables, y que la superficie corte el terreno.',
  },
  no_lambda_root: {
    severity: 'aviso',
    text: (ctx) =>
      `El método no encontró ningún equilibrio (ningún λ lo satisface) en el rango de búsqueda. El FS no es un resultado definitivo; pruebe otra superficie o ${compareSuggestion(ctx)}.`,
  },
  no_admissible_root: {
    severity: 'aviso',
    text: (ctx) =>
      `El método halló soluciones de equilibrio, pero ninguna cumple los límites de admisibilidad (cierre de fuerzas, Φ/F y m_α): la superficie no es admisible. Revise el sentido de deslizamiento, la superficie o el m_α mínimo en «Análisis», o ${compareSuggestion(ctx)}.${hoekBrownNoFosHint(ctx)}`,
  },
  negative_lambda: {
    // R15B-03: junto con `negative_effective_normal_major` deja de ser una nota genérica y pasa a ser el aviso combinado de la rama de tracción.
    severity: (ctx) => (ctx.tractionBranchRisk ? 'aviso' : 'nota'),
    text: (ctx) =>
      ctx.tractionBranchRisk
        ? tractionBranchRiskText(ctx)
        : `El método seleccionó una raíz de equilibrio con λ negativo; revise el resultado o ${compareSuggestion(ctx)}.`,
  },
  multiple_admissible_roots: {
    severity: 'nota',
    text: (ctx) =>
      `Hay varias soluciones de equilibrio admisibles; se reporta la de menor factor de seguridad. Para contrastarla, ${compareSuggestion(ctx)}.`,
  },
  no_slices: {
    severity: 'aviso',
    text: 'La superficie no tiene dovelas de suelo: no atraviesa el terreno. Revise su centro y su radio, o los rangos de búsqueda.',
  },
  polyline_no_ground_crossing: {
    severity: 'aviso',
    text: 'La polilínea de falla, prolongada desde sus extremos, no corta el terreno dentro del modelo. Acerque sus extremos al terreno.',
  },
  polyline_outside_ground: {
    severity: 'aviso',
    text: 'La polilínea de falla pasa por encima del terreno o fuera del modelo entre sus extremos. Mueva sus vértices interiores bajo el terreno.',
  },
  bishop_non_circular: {
    severity: 'aviso',
    text: 'Bishop simplificado solo es válido en superficies circulares: en una polilínea su FS depende de un eje arbitrario. Use Spencer, Morgenstern-Price o Janbu.',
  },
  interslice_shear_exceeds_strength: {
    severity: 'aviso',
    text: 'Las fuerzas de corte entre dovelas superan la resistencia de las caras verticales (Chen y Morgenstern, 1983): este FS puede no ser físico. Compárelo con Janbu o revise la forma de la superficie.',
  },
  janbu_correction_extrapolated: {
    severity: 'nota',
    text: 'La superficie es más profunda que el rango del gráfico de Janbu (1973) (d/L mayor que su límite); el factor de corrección f₀ es una extrapolación.',
  },
  non_positive_fos: {
    severity: 'aviso',
    text: 'El método llegó a un factor de seguridad no positivo o no finito; no se informa ningún FS. Revise la superficie.',
  },
  reinforcement_outside_mass: {
    severity: 'nota',
    text: 'Un refuerzo no cruza la masa deslizante de esta superficie: no aporta fuerza.',
  },
  reinforcement_compression_ignored: {
    severity: 'nota',
    text: 'Un refuerzo pasivo quedaría comprimido por el deslizamiento y no aporta fuerza (solo trabaja a tracción; Clouterre, 1991; FHWA GEC 7).',
  },
  // E14o-8 (R11A-08): el activo comprimido se aplica con su fuerza; con φ > 0 su componente normal confina la base y puede subir el FS.
  reinforcement_active_compression: {
    severity: 'nota',
    text: 'Un refuerzo activo se aplica con su fuerza aunque el deslizamiento lo comprimiría; en suelos con fricción esa fuerza puede aumentar el FS. Verifique la orientación y la carga de bloqueo.',
  },
  structural_checks_not_covered: {
    severity: 'nota',
    text: 'El modelo tiene pilotes o tablestacas. OpenGeoSlide calcula la estabilidad global con el elemento incluido. Solo calcula el empuje del suelo en un pilote con presión del suelo (Ito-Matsui); no calcula el empotramiento, el momento flector a lo largo del elemento ni la deflexión.',
  },
  // E15i-8: el texto del contrato, sin el valor de S/D (el código es estable y no lo lleva); la tarjeta del pilote muestra el valor.
  ito_matsui_spacing_range: {
    severity: 'aviso',
    text: () => itoMatsuiRangeText(),
  },
  water_unit_weight_default: {
    severity: 'nota',
    text: WATER_UNIT_WEIGHT_DEFAULT_TEXT,
  },
  hoek_brown_not_converged: {
    severity: 'aviso',
    text: (ctx) =>
      `El cálculo con Hoek-Brown no convergió: la resistencia de la roca no se estabilizó con el factor de seguridad.${hoekBrownNoFosHint(ctx)}`,
  },
  hoek_brown_low_confinement: {
    severity: 'nota',
    text: 'En parte de la base el esfuerzo normal es muy bajo o de tracción; la resistencia de Hoek-Brown se tomó con la regla de bajo confinamiento. Revise la presión de poros y las grietas.',
  },
  nonlinear_not_converged: {
    severity: 'aviso',
    text: 'El cálculo con resistencia no lineal no convergió: la resistencia de la base no se estabilizó con el factor de seguridad, y ese FS no es fiable. Revise la presión de poros y los parámetros de la ley no lineal (Barton-Bandis, curva τ–σ′n o junta).',
  },
  nonlinear_tension: {
    severity: 'nota',
    text: 'En parte de la base el esfuerzo normal efectivo es de tracción (σ′n ≤ 0); ahí la resistencia de Barton-Bandis, de la curva τ–σ′n o de una junta no lineal se tomó sin fricción.',
  },
  shear_normal_extrapolated: {
    severity: 'nota',
    text: 'En parte de la base el esfuerzo normal supera el último punto de la curva τ–σ′n (la del material o la de una junta); ahí se extendió el último tramo. Agregue puntos a la curva hasta cubrir ese esfuerzo.',
  },
  shansep_nonpositive_stress: {
    severity: 'nota',
    text: 'En parte de la base el esfuerzo vertical efectivo es nulo o negativo; ahí la resistencia SHANSEP se tomó como cero.',
  },
  non_circular_large_change: {
    severity: 'nota',
    text: 'La superficie no circular bajó el factor de seguridad más de un 15 % respecto del mejor círculo; revise la geometría de la superficie crítica.',
  },
  non_circular_not_refined: {
    severity: 'nota',
    text: 'La búsqueda no circular no encontró ninguna polilínea admisible: el resultado es el círculo de la búsqueda circular.',
  },
  non_circular_global_no_candidates: {
    severity: 'nota',
    text: 'La búsqueda global no dio ninguna superficie elegible: el resultado es el del refinamiento de los círculos. Pruebe otro algoritmo, más candidatos u otra semilla, o revise que el modelo tenga capas o contactos débiles que el bloque pueda seguir.',
  },
  non_circular_global_tension_rejected: {
    severity: 'aviso',
    text: 'En alguna parte de la etapa global (generación, refinamiento o pulido) la búsqueda encontró una superficie con un FS menor en la rama con tracción (λ negativo o normal efectiva negativa) y no la tomó, porque ese FS no es fiable: el resultado es la mejor superficie elegible. La nota cubre toda la etapa global; «Rechazados por tracción» cuenta solo los candidatos de la generación, así que puede ser 0 aunque esta nota salga. Compare con la búsqueda circular y revise la normal efectiva N′ por dovela (presión de poros y grieta de tracción) antes de aceptarlo. Esas superficies suelen tener un FS más alto cuando otro programa las evalúa, así que el FS informado no es necesariamente un límite superior.',
  },
  // E18l §2 (RM1-B-06, RM1-C-01, RM1-A-07 y RM1-C-02): notas informativas de las juntas. No cambian el estado ni el FS; en la web son avisos.
  joint_step: {
    severity: 'aviso',
    text: 'Una familia de juntas con A = B (escalón) gobierna parte de la base. Con un escalón, el FS puede cambiar varios por ciento con el número de dovelas, y no se acerca de forma monótona. Use A < B, o compare el FS con varias particiones (por ejemplo, 50, 100, 200, 400 y 800 dovelas).',
  },
  joint_tie: {
    severity: 'aviso',
    text: 'En parte de la base, dos familias de juntas forman el mismo ángulo con la base, y gobierna la primera de la lista aunque la otra tenga otra resistencia. El FS depende del orden de las familias: si una es más débil, revise cuál corresponde y compare el resultado con las familias en el otro orden.',
  },
  // MB-E35.2 y .7.a: el motor solo trae el código; el nombre, {n} y {m} salen de `slices[]` y de los materiales (`warningContext`).
  rigid_wall_crossed: {
    severity: 'nota',
    text: (ctx) => (ctx.rigidWall ? rigidWallCrossedText(ctx.rigidWall) : RIGID_WALL_CROSSED_GENERIC_TEXT),
  },
  // F10.2.6, F10.4 y F10.8 (AG-1): la presión de poros por material y las grillas.
  pond_vs_material_line: {
    severity: 'nota',
    text: 'Hay agua embalsada sobre una base cuyo material toma su presión de otra fuente (su propia piezométrica, «seco» o una grilla). Solo la piezométrica por defecto crea agua libre, con su peso y su empuje; la presión bajo el estanque sale de la fuente del material. Si el estanque está revestido es lo esperado; si no, revise la piezométrica de ese material.',
  },
  piezometric_line_extended: {
    severity: 'nota',
    text: (ctx) => {
      const ids = ctx.extendedPiezometrics ?? [];
      const names = ids.map((id) => `«${id}»`).join(', ');
      const which = ids.length === 0 ? 'Una piezométrica con nombre' : ids.length === 1 ? `La piezométrica ${names}` : `Las piezométricas ${names}`;
      const verb = ids.length > 1 ? 'son más cortas' : 'es más corta';
      return `${which} ${verb} que la zona que cruza la superficie: fuera de su rango se prolonga en horizontal con el valor de su extremo, y esa es la presión que se usó allí. Si no es lo que se quiere, extienda la línea hasta los bordes del modelo. La piezométrica por defecto se prolonga igual, sin este aviso.`;
    },
  },
  pore_grid_extrapolated: {
    severity: 'nota',
    text: (ctx) => {
      const n = ctx.poreGridExtrapolatedCount;
      const which = n === undefined ? 'Algunas bases quedaron' : n === 1 ? '1 base quedó' : `${n} bases quedaron`;
      return `${which} fuera de la envolvente de los puntos de la grilla de presiones y su presión se extrapoló con la spline (política «extrapolar»). Fuera de los puntos el valor no tiene datos que lo respalden: agregue puntos en el borde o compare con una grilla que cubra la superficie.`;
    },
  },
  pore_grid_outside: {
    severity: 'aviso',
    text: 'La base de alguna dovela queda fuera de la envolvente de los puntos de la grilla de presiones y la política es «error»: esa superficie no es válida. Agregue puntos de la grilla en el borde, use la interpolación «tps» con la extrapolación declarada o elija una superficie que quede dentro de la grilla.',
  },
  // E20b §2, §3, §6 y §7 (AG-2): el desembalse rápido.
  rapid_drawdown_stage1_unstable: {
    severity: 'aviso',
    text: 'En el desembalse rápido, la etapa 1 (antes del descenso, con resistencia drenada) dio un factor de seguridad menor que 1. El cálculo continúa con las etapas siguientes porque descartar la superficie subiría el mínimo de la búsqueda, que es el lado no conservador; revise la resistencia del material antes del descenso.',
  },
  rapid_drawdown_kc_clamped: {
    severity: 'aviso',
    text: 'En el desembalse rápido, el coeficiente K de alguna dovela quedó fuera del rango [1, Kf] y se llevó al extremo del rango, como hace el USACE. El resultado es conservador; revise la envolvente R (c_r, φ_r) del material si el conteo de dovelas acotadas es alto.',
  },
  rapid_drawdown_kc_fallback: {
    severity: 'aviso',
    text: 'En el desembalse rápido, alguna dovela no tiene un coeficiente K calculable (la tensión efectiva de consolidación es baja, Kf no es finito o Kf = 1, el caso de un material sin cohesión ni fricción drenadas) y su resistencia no drenada se tomó como la menor entre la de K = 1 y la de K = Kf. Revise la envolvente R (c_r, φ_r) y la posición de la superficie.',
  },
  rapid_drawdown_u_clipped: {
    severity: 'aviso',
    text: 'En el desembalse rápido con B̄, la presión de poros de alguna dovela quedó por debajo de 0 al descontar B̄·γw·Δh y se recortó a 0. Revise el B̄ del material si el conteo de dovelas recortadas es alto.',
  },
  // E20j §2: motivo de una superficie sin resultado, no un aviso de un resultado; `errors.ts` lo traduce en el mensaje y aquí queda su texto.
  rapid_drawdown_non_finite_strength: {
    severity: 'aviso',
    text: 'En el desembalse rápido, la resistencia de alguna dovela no es finita y esa superficie no se puede calcular. Suele deberse a una envolvente R (c_r, φ_r) con φ_r cerca de 90° y un c_r enorme: revise esos dos valores en el material.',
  },
  rapid_drawdown_no_undrained: {
    severity: 'nota',
    text: 'El desembalse rápido no cambia la resistencia de ningún material: ningún material tiene envolvente R (métodos de 3 etapas o de 1970) o B̄ (método B̄). Las etapas dan lo mismo que el análisis con la línea de después; agregue la envolvente R o el B̄ a los materiales no drenados si el descenso debe cambiar su resistencia.',
  },
  interslice_shear_not_evaluated: {
    severity: 'nota',
    text: 'En el desembalse rápido, una cara vertical entre dovelas cruza un material con envolvente R (drawdown) en la etapa 2 o 3, y su resistencia de cara no tiene una definición respaldada (la resistencia no drenada τff se calcula en la base de cada dovela). El diagnóstico de corte entre dovelas (Chen y Morgenstern, 1983) no se evaluó: su ausencia no indica que las caras resistan. El factor de seguridad no cambia.',
  },
  // E20r §3: un material seco no tiene nivel de agua, así que pesa γ; con `unit_weight_sat` distinto de γ el campo no se usa (estático y desembalse).
  dry_unit_weight_sat_ignored: {
    severity: 'nota',
    text: 'Un material marcado seco (piezometric "dry") declara unit_weight_sat: se ignora y el material pesa unit_weight.',
  },
  mock_engine: {
    severity: 'aviso',
    text: 'Motor simulado (solo para desarrollo): el FS es una aproximación de Fellenius, no el cálculo de Bishop o Spencer del motor real.',
  },
  mock_search: {
    severity: 'nota',
    text: 'Búsqueda simulada en rejilla, sin refinamiento de patrones.',
  },
};

/**
 * Elemento del modelo donde conviene mirar para cada aviso (puntero JSON aproximado), o `null` si no hay uno claro.
 * Sirve para que el diagnóstico lleve al panel o al elemento del lienzo correspondiente.
 */
const WARNING_PATH: Readonly<Record<string, string>> = {
  water_above_ground: '/water/piezometric_line',
  negative_effective_normal_major: '/water/piezometric_line',
  load_outside_mass: '/loads',
  reinforcement_outside_mass: '/reinforcements',
  reinforcement_compression_ignored: '/reinforcements',
  reinforcement_active_compression: '/reinforcements',
  structural_checks_not_covered: '/reinforcements',
  ito_matsui_spacing_range: '/reinforcements',
  water_unit_weight_default: '/water/unit_weight',
  max_iterations: '/analysis/max_iterations',
  m_alpha: '/analysis/search',
  pole: '/analysis/search',
  no_driving: '/analysis/search',
  no_admissible_root: '/analysis/search',
  no_lambda_root: '/analysis/search',
  no_slices: '/analysis/search',
  non_finite: '/analysis',
  effective_width_below_min: '/analysis/search',
  effective_ends_outside_range: '/analysis/search',
  polyline_no_ground_crossing: '/analysis/surface',
  polyline_outside_ground: '/analysis/surface',
  bishop_non_circular: '/analysis/methods',
  interslice_shear_exceeds_strength: '/analysis/surface',
  janbu_correction_extrapolated: '/analysis/methods',
  non_positive_fos: '/analysis/methods',
  hoek_brown_not_converged: '/materials',
  hoek_brown_low_confinement: '/materials',
  shansep_nonpositive_stress: '/materials',
  nonlinear_not_converged: '/materials',
  nonlinear_tension: '/materials',
  shear_normal_extrapolated: '/materials',
  joint_step: '/materials', // E18l §2: el panel de materiales (la familia con A = B está en «Juntas»)
  joint_tie: '/materials',
  rigid_wall_crossed: '/materials',
  pond_vs_material_line: '/water',
  piezometric_line_extended: '/water', // sin panel por línea: el editor no tiene `/water/piezometrics/<i>/line`
  pore_grid_extrapolated: '/water/pore_grids',
  pore_grid_outside: '/water/pore_grids',
  rapid_drawdown_stage1_unstable: '/analysis/rapid_drawdown',
  rapid_drawdown_kc_clamped: '/analysis/rapid_drawdown',
  rapid_drawdown_kc_fallback: '/analysis/rapid_drawdown',
  rapid_drawdown_u_clipped: '/analysis/rapid_drawdown',
  rapid_drawdown_non_finite_strength: '/analysis/rapid_drawdown',
  rapid_drawdown_no_undrained: '/analysis/rapid_drawdown',
  interslice_shear_not_evaluated: '/analysis/rapid_drawdown',
  dry_unit_weight_sat_ignored: '/materials',
  non_circular_large_change: '/analysis/search',
  non_circular_not_refined: '/analysis/search',
  non_circular_global_no_candidates: '/analysis/search/non_circular/global',
  non_circular_global_tension_rejected: '/analysis/search/non_circular/global',
};

/** Puntero JSON aproximado al que apunta un aviso (`/analysis/search`, `/loads`…), o `null`. */
export function warningPath(code: string): string | null {
  return Object.prototype.hasOwnProperty.call(WARNING_PATH, code) ? (WARNING_PATH[code] as string) : null;
}

/** Describe un código de aviso. Desconocido → su propio código como texto, severidad `aviso`. `ctx` ajusta las sugerencias (R10B-03). */
export function describeWarning(code: string, ctx: WarningContext = {}): WarningInfo {
  const entry = Object.prototype.hasOwnProperty.call(CATALOG, code) ? CATALOG[code] : undefined;
  if (!entry) {
    return { code, severity: 'aviso', text: code };
  }
  return {
    code,
    severity: typeof entry.severity === 'function' ? entry.severity(ctx) : entry.severity,
    text: typeof entry.text === 'function' ? entry.text(ctx) : entry.text,
  };
}

/** Avisos sin repetir, en orden de aparición, con su descripción. */
export function describeWarnings(codes: readonly string[], ctx: WarningContext = {}): WarningInfo[] {
  return Array.from(new Set(codes), (code) => describeWarning(code, ctx));
}

/** Avisos de un resultado, con el contexto de su método y su superficie. */
export function describeResultWarnings(
  r: Pick<MethodReport, 'method' | 'surface' | 'warnings' | 'tension_crack'> & Partial<Pick<MethodReport, 'search' | 'strength' | 'extended_piezometrics' | 'pore_grid_extrapolated_count'>> & { slices?: readonly CrossingSlice[] },
  materials?: readonly RoleMaterial[],
): WarningInfo[] {
  return describeWarnings(r.warnings, warningContext(r, materials));
}
