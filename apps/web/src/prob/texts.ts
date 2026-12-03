// Textos en español de la salida probabilística (M2-WB, F9.7 y F9.8): notas y avisos por código del motor, causas de las muestras
// fallidas, rótulos de variables y de métodos de confiabilidad. Es un catálogo aparte de `engine/warnings.ts`: los códigos de M2 no
// entran en la lista E6 del contrato base (la web los incorpora aquí, con el mismo patrón nota/aviso).

import { describeWarning } from '../engine/warnings';
import type { BetaOut, FailureCount, FailureSeenBy, PofBounds, TaylorFailure, TaylorNotAtMean, ProbDist, ProbMaterialParam, ProbMode, ProbTarget, ReliabilityMethod, ReportSurface, SolveStatus } from '../engine/types';
import { fixed, percent } from './format';

export type ProbSeverity = 'nota' | 'aviso';

export interface ProbWarning {
  code: string;
  severity: ProbSeverity;
  text: string;
}

/** Lo que algunos textos citan del método que emitió el código (E19b.3: las cotas de la PoF). */
export interface ProbWarningContext {
  bounds?: PofBounds;
  /** E19c.2: las variables de Taylor cuya distribución tiene otra media o desviación (`taylor.not_at_mean`). */
  notAtMean?: readonly TaylorNotAtMean[];
  /** E19e.2: las PoF por β normal y lognormal del método (`beta`), que cita `taylor_distribution_sensitive`. */
  beta?: Pick<BetaOut, 'pof_normal' | 'pof_lognormal'> | null;
}

interface Entry {
  severity: ProbSeverity;
  text: string | ((ctx: ProbWarningContext) => string);
}

/** Códigos de M2 (F9.7 y `prob_constant_fos` de E19a.9): `nota` informa, `aviso` condiciona el resultado. */
export const PROB_WARNING_CATALOG: Record<string, Entry> = {
  variables_without_source: {
    severity: 'nota',
    text: 'Alguna variable aleatoria no declara su fuente (campo «source»): documente de dónde salen su media y su desviación (ensayos, informe, literatura).',
  },
  prob_truncated_variables: {
    severity: 'nota',
    text: 'Alguna variable queda truncada por su dominio físico o por sus límites mínimo y máximo: su media y su desviación efectivas difieren de las nominales (ver la tabla de variables).',
  },
  pof_zero_count: {
    severity: 'nota',
    text: 'Ninguna muestra válida dio FS < 1: la PoF por conteo no es 0 %, solo queda acotada por 3/N (regla de tres). Use más muestras o los índices β para comparar.',
  },
  prob_constant_fos: {
    severity: 'nota',
    text: 'Todas las muestras válidas dieron el mismo FS (σ = 0): β y Φ(−β) no están definidos. Revise que las variables aleatorias afecten a la superficie analizada.',
  },
  pof_few_failures: {
    severity: 'aviso',
    text: 'Menos de 10 muestras con FS < 1: la PoF por conteo es poco precisa y su intervalo de Wilson es amplio. Aumente el número de muestras antes de concluir.',
  },
  probabilistic_failed_samples: {
    severity: 'aviso',
    text: 'Más del 1 % de las muestras fallaron (ver las causas): no entran en el denominador de la PoF, que puede quedar sesgada. Revise los rangos de las variables.',
  },
  pof_failed_sensitive: {
    severity: 'aviso',
    // E19b.3: sin las cotas (un motor que no las emitió) el texto no inventa cifras.
    text: ({ bounds }) =>
      `Las muestras que no convergieron podrían cambiar la PoF: ${bounds ? `entre ${percent(bounds.low)} y ${percent(bounds.high)}` : 'ver las cotas de la tarjeta'}. Revise las fallidas o use otro método.`,
  },
  taylor_evaluation_failed: {
    severity: 'aviso',
    text: 'Alguna de las 2n + 1 evaluaciones de Taylor no dio un FS válido: sin todas las diferencias no hay σ del FS ni índices de confiabilidad. Vea cuál falló y su causa; use Monte Carlo o LHS, que descartan las muestras fallidas.',
  },
  // E19c.2: el texto del contrato, con la lista de variables; la media y σ efectivas de cada una van en la lista que acompaña al aviso.
  taylor_not_at_mean: {
    severity: 'aviso',
    text: ({ notAtMean }) =>
      `Taylor evalúa en los valores del modelo con las desviaciones nominales (Duncan 2000). En ${notAtMean && notAtMean.length > 0 ? notAtMean.map((n) => n.variable).join(', ') : 'alguna variable'}, ` +
      'la distribución que se muestrea tiene otra media o desviación (truncamiento o distribución asimétrica): su β y su Φ(−β) pueden diferir mucho de los de Monte Carlo o LHS. Use Monte Carlo o LHS.',
  },
  // E19e.2: el texto del contrato, con las dos PoF del propio método (sin ellas, sin cifras inventadas).
  taylor_distribution_sensitive: {
    severity: 'aviso',
    text: ({ beta }) =>
      `Las PoF con β normal (${beta?.pof_normal == null ? '—' : percent(beta.pof_normal)}) y con β lognormal (${beta?.pof_lognormal == null ? '—' : percent(beta.pof_lognormal)}) difieren en más de 10 %: ` +
      'la forma supuesta de la distribución del FS domina el resultado. Taylor no la determina; use Monte Carlo o LHS.',
  },
  prob_no_valid_samples: {
    severity: 'aviso',
    text: 'Quedaron menos de 2 muestras válidas: no hay estadísticos ni índices de confiabilidad para este método.',
  },
};

/**
 * La frase de E19c.4 junto a la correlación lograda: ρ es la de los puntajes normales de la cópula, no el Pearson de los valores físicos.
 * La comparten la tarjeta y el PDF.
 */
/** E19c.7: el intervalo de Wilson supone ensayos independientes; con LHS es una aproximación (en la práctica conservadora). */
export const WILSON_LHS_NOTE = 'Con LHS el intervalo de Wilson es una aproximación: supone ensayos independientes y LHS reduce la varianza, así que en la práctica es conservador.';

export const CORRELATION_ACHIEVED_NOTE =
  'ρ es la correlación de los puntajes normales de la cópula gaussiana, no el Pearson de los valores físicos: con truncamiento o distribuciones asimétricas los valores logrados difieren ' +
  '(ρ = −0,9 con c y φ truncadas da Pearson −0,84). Pearson y Spearman se calculan con todas las muestras, válidas o no.';

/** Texto de un código de M2; uno desconocido se muestra tal cual y como aviso (nunca se oculta, como en `engine/warnings.ts`). */
export function describeProbWarning(code: string, ctx: ProbWarningContext = {}): ProbWarning {
  const entry = PROB_WARNING_CATALOG[code];
  return entry ? { code, severity: entry.severity, text: typeof entry.text === 'function' ? entry.text(ctx) : entry.text } : { code, severity: 'aviso', text: code };
}

export function describeProbWarnings(codes: readonly string[], ctx: ProbWarningContext = {}): ProbWarning[] {
  return codes.map((c) => describeProbWarning(c, ctx));
}

/** «De las 232 fallidas, 180 convergen con Bishop simplificado y 41 dan FS < 1» (E19b.2): una línea por otro método. */
export function seenByText(nFailed: number, s: FailureSeenBy, methodLabel: string): string {
  return `De las ${nFailed} fallidas, ${s.n_converged} convergen con ${methodLabel} y ${s.n_below_one} dan FS < 1`;
}

const STATUS_LABEL: Record<SolveStatus, string> = { converged: 'Convergió', not_converged: 'No convergió', invalid: 'No válida' };

const FAILURE_REASON_LABEL: Record<string, string> = {
  invalid_unit_weight_sat: 'peso unitario saturado no positivo tras desplazarlo con γ',
};

/** Causa de una muestra fallida: «No convergió: <razón en español si hay>». El código del motor queda entre paréntesis. */
export function failureText(f: Pick<FailureCount, 'status' | 'reason'>): string {
  const known = FAILURE_REASON_LABEL[f.reason] ?? safeWarningText(f.reason);
  const reason = known ? `${known} (${f.reason})` : f.reason;
  return `${STATUS_LABEL[f.status] ?? f.status}: ${reason}`;
}

function safeWarningText(code: string): string | null {
  const info = describeWarning(code);
  // `describeWarning` devuelve el código tal cual cuando no lo conoce.
  return info.text && info.text !== code ? firstSentence(info.text) : null;
}

function firstSentence(text: string): string {
  const cut = text.search(/[.;]\s/);
  const head = cut > 0 ? text.slice(0, cut) : text.replace(/[.]$/, '');
  return head.length > 140 ? `${head.slice(0, 137)}…` : head;
}

/** Una evaluación de Taylor que falló (E19c.5): «phi, un paso arriba: No convergió: …» o «En los valores del modelo: …». La causa del motor es «<estado>: <razón>». */
export function taylorFailureText(f: TaylorFailure): string {
  const m = /^(\w+): (.*)$/.exec(f.cause);
  const cause = m && m[1] && m[1] in STATUS_LABEL ? failureText({ status: m[1] as SolveStatus, reason: m[2] ?? '' }) : f.cause;
  const where = f.direction === 'model_values' ? 'En los valores del modelo' : `${f.variable ?? '—'}, un paso ${f.direction === 'plus' ? 'arriba' : 'abajo'}`;
  return `${where}: ${cause}`;
}

/** Causa guardada en `samples.failure` («<estado>: <razón>», texto del motor). */
export function sampleFailureText(cause: string): string {
  return cause;
}

export const DIST_LABEL: Record<ProbDist, string> = {
  normal: 'Normal',
  lognormal: 'Lognormal',
  uniform: 'Uniforme',
  triangular: 'Triangular',
};

export const RELIABILITY_LABEL: Record<ReliabilityMethod, string> = {
  monte_carlo: 'Monte Carlo',
  latin_hypercube: 'Hipercubo latino (LHS)',
  taylor: 'Taylor (FOSM)',
};

export const MODE_LABEL: Record<ProbMode, string> = {
  fixed_surface: 'Superficie fija (la del análisis determinista)',
  search_per_sample: 'Búsqueda en cada muestra',
};

const PARAM_LABEL: Record<ProbMaterialParam, string> = {
  unit_weight: 'peso unitario γ',
  cohesion: 'cohesión c′',
  friction_angle: 'ángulo de fricción φ′',
  ru: 'coeficiente de presión de poros ru',
  undrained_strength: 'resistencia no drenada Su',
  strength_gradient: 'gradiente de resistencia',
  ucs: 'resistencia a compresión simple σci',
  gsi: 'GSI',
  mi: 'mi',
  disturbance: 'perturbación D',
};

/** Unidad del campo apuntado según el sistema del modelo; vacía si no tiene. */
export function paramUnit(param: ProbMaterialParam, length: 'm' | 'ft'): string {
  const si = length === 'm';
  switch (param) {
    case 'unit_weight':
      return si ? 'kN/m³' : 'pcf';
    case 'cohesion':
    case 'undrained_strength':
    case 'ucs':
      return si ? 'kPa' : 'psf';
    case 'strength_gradient':
      return si ? 'kPa/m' : 'psf/ft';
    case 'friction_angle':
      return '°';
    default:
      return '';
  }
}

/** Rótulo de a qué apunta una variable: «Material arcilla: cohesión c′», «Piezométrica: desplazamiento vertical», «Sismo: kh». */
export function targetLabel(target: ProbTarget, materialName?: (id: string) => string | undefined): string {
  if ('material' in target) {
    const name = materialName?.(target.material) ?? target.material;
    return `Material ${name}: ${PARAM_LABEL[target.param] ?? target.param}`;
  }
  if ('water' in target) return 'Piezométrica: desplazamiento vertical';
  return 'Sismo: kh';
}

/** Unidad de la variable según su `target`. */
export function targetUnit(target: ProbTarget, length: 'm' | 'ft'): string {
  if ('material' in target) return paramUnit(target.param, length);
  if ('water' in target) return length;
  return '';
}

/** Superficie usada por un método: «Círculo (xc; yc) = (4,05; 19,42), R = 14,45 m» o «Polilínea (n puntos)». */
export function surfaceText(surface: ReportSurface, length: 'm' | 'ft'): string {
  if ('points' in surface) return `Polilínea (${surface.points.length} puntos)`;
  const n = (v: number): string => fixed(v, 2);
  return `Círculo (xc; yc) = (${n(surface.xc)}; ${n(surface.yc)}) ${length}, R = ${n(surface.r)} ${length}`;
}
